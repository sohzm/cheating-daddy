const { GoogleGenAI, Modality } = require('@google/genai');
const { BrowserWindow, ipcMain } = require('electron');
const { spawn } = require('child_process');
const { saveDebugAudio } = require('../audioUtils');
const { getSystemPrompt } = require('./prompts');
const { getAvailableModel, incrementLimitCount, getApiKey, getGroqApiKey, getOpenaiApiKey, incrementCharUsage, getConfig } = require('../storage');
const { connectCloud, sendCloudAudio, sendCloudText, sendCloudImage, closeCloud, isCloudActive, setOnTurnComplete } = require('./cloud');
const { startTransportLog, logTransportEvent, closeTransportLog } = require('./transportLogger');
const { DEFAULT_OPENAI_MODEL, sendOpenaiChatCompletion } = require('./openai');

// Lazy-loaded to avoid circular dependency (localai.js imports from gemini.js)
let _localai = null;
function getLocalAi() {
    if (!_localai) _localai = require('./localai');
    return _localai;
}

// Provider mode: 'byok', 'cloud', or 'local'
let currentProviderMode = 'byok';

// Groq conversation history for context
let groqConversationHistory = [];

// Conversation tracking variables
let currentSessionId = null;
let currentTranscription = '';
let conversationHistory = [];
let screenAnalysisHistory = [];
let currentProfile = null;
let currentCustomPrompt = null;
let isInitializingSession = false;
let currentSystemPrompt = null;

function formatSpeakerResults(results) {
    let text = '';
    for (const result of results) {
        if (result.transcript && result.speakerId) {
            const speakerLabel = result.speakerId === 1 ? 'Interviewer' : 'Candidate';
            text += `[${speakerLabel}]: ${result.transcript}\n`;
        }
    }
    return text;
}

module.exports.formatSpeakerResults = formatSpeakerResults;

// Audio capture variables
let systemAudioProc = null;
let messageBuffer = '';
let groqRequestStartedForTurn = false;
let geminiLiveUnavailable = false;
let geminiLastError = null;
let sessionGeneration = 0;
let nextRequestId = 0;
let currentLiveSessionState = null;

const GROQ_MAX_COMPLETION_TOKENS = 16384;
const GROQ_EMPTY_RESPONSE_MESSAGE =
    'Groq reached the maximum completion-token limit before returning a final answer. Disable thinking in Home → AI responses and try again.';

// Reconnection variables
let sessionParams = null;
let reconnectAttempts = 0;
const MAX_RECONNECT_ATTEMPTS = 3;
const RECONNECT_DELAY = 2000;

function isSessionGenerationActive(generation) {
    return generation === sessionGeneration;
}

function createRequestId(prefix = 'req') {
    return `${prefix}-${++nextRequestId}`;
}

function emitResponseChunk(text, isFirst, requestId, emittedRef) {
    if (!requestId) {
        sendToRenderer(isFirst ? 'new-response' : 'update-response', text);
        if (emittedRef) emittedRef.started = true;
        return;
    }

    const shouldReplace = Boolean(isFirst && emittedRef?.started);
    const channel = isFirst ? 'new-response' : 'update-response';
    sendToRenderer(channel, {
        requestId,
        text,
        replace: shouldReplace,
    });
    if (emittedRef) emittedRef.started = true;
}

function emitResponseError(errorMessage, requestId, emittedRef) {
    if (!requestId) {
        sendToRenderer('new-response', errorMessage);
        return;
    }
    sendToRenderer('new-response', {
        requestId,
        text: errorMessage,
        replace: Boolean(emittedRef?.started),
    });
    if (emittedRef) emittedRef.started = true;
}

function sendToRenderer(channel, data) {
    const windows = BrowserWindow.getAllWindows();
    if (windows.length > 0) {
        windows[0].webContents.send(channel, data);
    }
}

// Build context message for session restoration
function buildContextMessage() {
    const lastTurns = conversationHistory.slice(-20);
    const validTurns = lastTurns.filter(turn => turn.transcription?.trim() && turn.ai_response?.trim());

    if (validTurns.length === 0) return null;

    const contextLines = validTurns.map(turn => `[Interviewer]: ${turn.transcription.trim()}\n[Your answer]: ${turn.ai_response.trim()}`);

    return `Session reconnected. Here's the conversation so far:\n\n${contextLines.join('\n\n')}\n\nContinue from here.`;
}

// Conversation management functions
function initializeNewSession(profile = null, customPrompt = null) {
    sessionGeneration++;
    currentLiveSessionState = null;
    currentSessionId = Date.now().toString();
    startTransportLog(currentSessionId);
    currentTranscription = '';
    groqRequestStartedForTurn = false;
    geminiLiveUnavailable = false;
    geminiLastError = null;
    conversationHistory = [];
    screenAnalysisHistory = [];
    groqConversationHistory = [];
    currentProfile = profile;
    currentCustomPrompt = customPrompt;
    console.log('New conversation session started:', currentSessionId, 'profile:', profile);

    // Save initial session with profile context
    if (profile) {
        sendToRenderer('save-session-context', {
            sessionId: currentSessionId,
            profile: profile,
            customPrompt: customPrompt || '',
        });
    }
}

function saveConversationTurn(transcription, aiResponse) {
    if (!currentSessionId) {
        initializeNewSession();
    }

    const conversationTurn = {
        timestamp: Date.now(),
        transcription: transcription.trim(),
        ai_response: aiResponse.trim(),
    };

    conversationHistory.push(conversationTurn);
    console.log('Saved conversation turn:', conversationTurn);

    // Send to renderer to save in IndexedDB
    sendToRenderer('save-conversation-turn', {
        sessionId: currentSessionId,
        turn: conversationTurn,
        fullHistory: conversationHistory,
    });
}

function saveScreenAnalysis(prompt, response, model) {
    if (!currentSessionId) {
        initializeNewSession();
    }

    const analysisEntry = {
        timestamp: Date.now(),
        prompt: prompt,
        response: response.trim(),
        model: model,
    };

    screenAnalysisHistory.push(analysisEntry);
    console.log('Saved screen analysis:', analysisEntry);

    // Send to renderer to save
    sendToRenderer('save-screen-analysis', {
        sessionId: currentSessionId,
        analysis: analysisEntry,
        fullHistory: screenAnalysisHistory,
        profile: currentProfile,
        customPrompt: currentCustomPrompt,
    });
}

function getCurrentSessionData() {
    return {
        sessionId: currentSessionId,
        history: conversationHistory,
    };
}

async function getEnabledTools() {
    const tools = [];

    // Check if Google Search is enabled (default: true)
    const googleSearchEnabled = await getStoredSetting('googleSearchEnabled', 'true');
    console.log('Google Search enabled:', googleSearchEnabled);

    if (googleSearchEnabled === 'true') {
        tools.push({ googleSearch: {} });
        console.log('Added Google Search tool');
    } else {
        console.log('Google Search tool disabled');
    }

    return tools;
}

async function getStoredSetting(key, defaultValue) {
    try {
        const windows = BrowserWindow.getAllWindows();
        if (windows.length > 0) {
            // Wait a bit for the renderer to be ready
            await new Promise(resolve => setTimeout(resolve, 100));

            // Try to get setting from renderer process localStorage
            const value = await windows[0].webContents.executeJavaScript(`
                (function() {
                    try {
                        if (typeof localStorage === 'undefined') {
                            console.log('localStorage not available yet for ${key}');
                            return '${defaultValue}';
                        }
                        const stored = localStorage.getItem('${key}');
                        console.log('Retrieved setting ${key}:', stored);
                        return stored || '${defaultValue}';
                    } catch (e) {
                        console.error('Error accessing localStorage for ${key}:', e);
                        return '${defaultValue}';
                    }
                })()
            `);
            return value;
        }
    } catch (error) {
        console.error('Error getting stored setting for', key, ':', error.message);
    }
    console.log('Using default value for', key, ':', defaultValue);
    return defaultValue;
}

// Helpers to check which providers have been configured
function hasGeminiKey() {
    const key = getApiKey();
    return Boolean(key && key.trim() !== '');
}

function hasGroqKey() {
    const key = getGroqApiKey();
    return Boolean(key && key.trim() !== '');
}

function hasOpenaiKey() {
    const key = getOpenaiApiKey();
    return Boolean(key && key.trim() !== '');
}

function hasAnyByokKey() {
    return hasGeminiKey() || hasGroqKey() || hasOpenaiKey();
}

function sanitizeErrorMessage(message) {
    let sanitized = String(message || 'Unknown error');
    const keys = [getApiKey(), getGroqApiKey(), getOpenaiApiKey()];
    for (const rawKey of keys) {
        const key = typeof rawKey === 'string' ? rawKey.trim() : '';
        if (key && key.length >= 6 && sanitized.includes(key)) {
            sanitized = sanitized.split(key).join('[REDACTED]');
        }
    }
    return sanitized;
}

function extractHttpErrorMessage(providerName, status, rawBody) {
    let detail = '';
    if (rawBody) {
        try {
            const parsed = JSON.parse(rawBody);
            detail = parsed?.error?.message || parsed?.message || '';
        } catch {
            detail = String(rawBody).trim().slice(0, 200);
        }
    }

    if (status === 429) {
        return `${providerName} HTTP 429 rate limit/quota exceeded${detail ? ` (${sanitizeErrorMessage(detail)})` : ''}`;
    }
    if (status === 401 || status === 403) {
        return `${providerName} HTTP ${status} authentication error${detail ? ` (${sanitizeErrorMessage(detail)})` : ''}`;
    }
    if (status >= 500) {
        return `${providerName} HTTP ${status} server error${detail ? ` (${sanitizeErrorMessage(detail)})` : ''}`;
    }
    return `${providerName} HTTP ${status}${detail ? `: ${sanitizeErrorMessage(detail)}` : ''}`;
}

function formatProviderError(error) {
    if (!error) return 'Unknown error';
    const status = error.status || error.code || null;
    let rawMessage = error.message || String(error);

    try {
        const parsed = JSON.parse(rawMessage);
        if (parsed?.error?.message) {
            const code = parsed.error.code || status;
            rawMessage = code ? `HTTP ${code}: ${parsed.error.message}` : parsed.error.message;
        }
    } catch {
        if (status && !String(rawMessage).includes(String(status))) {
            rawMessage = `HTTP ${status}: ${rawMessage}`;
        }
    }

    return sanitizeErrorMessage(rawMessage);
}

function isQuotaOrErrorReason(reason) {
    if (!reason) return false;
    const text = String(reason).toLowerCase();
    return (
        text.includes('quota') ||
        text.includes('429') ||
        text.includes('rate limit') ||
        text.includes('rate_limit') ||
        text.includes('resource_exhausted') ||
        text.includes('resource exhausted') ||
        text.includes('too many requests') ||
        text.includes('exceeded') ||
        text.includes('billing') ||
        text.includes('api key') ||
        text.includes('api_key') ||
        text.includes('unauthorized') ||
        text.includes('forbidden') ||
        text.includes('401') ||
        text.includes('403') ||
        text.includes('500') ||
        text.includes('502') ||
        text.includes('503') ||
        text.includes('504') ||
        text.includes('unavailable') ||
        text.includes('internal') ||
        text.includes('econn') ||
        text.includes('enotfound') ||
        text.includes('etimedout') ||
        text.includes('fetch failed') ||
        text.includes('network')
    );
}

function summarizeProviderFailures(failures) {
    if (!failures || failures.length === 0) {
        return 'All AI providers failed: no provider is configured.';
    }
    const details = failures.map(item => `${item.provider}: ${sanitizeErrorMessage(item.reason)}`).join(' | ');
    return `All AI providers failed — ${details}`;
}

function buildHttpConversationHistory(maxMessages = 20) {
    const merged = [];
    const seenPairs = new Set();

    for (const turn of conversationHistory) {
        const userText = turn?.transcription?.trim();
        const assistantText = turn?.ai_response?.trim();
        if (!userText || !assistantText) continue;
        seenPairs.add(`${userText}\0${assistantText}`);
        merged.push({ role: 'user', content: userText });
        merged.push({ role: 'assistant', content: assistantText });
    }

    for (let i = 0; i < groqConversationHistory.length; i++) {
        const current = groqConversationHistory[i];
        const next = groqConversationHistory[i + 1];
        if (current?.role === 'user' && next?.role === 'assistant') {
            const userText = (current.content || '').trim();
            const assistantText = (next.content || '').trim();
            const pairKey = `${userText}\0${assistantText}`;
            if (userText && assistantText && !seenPairs.has(pairKey)) {
                seenPairs.add(pairKey);
                merged.push({ role: 'user', content: userText });
                merged.push({ role: 'assistant', content: assistantText });
            }
            i++;
            continue;
        }
        if (current && (current.role === 'user' || current.role === 'assistant') && typeof current.content === 'string' && current.content.trim()) {
            merged.push({ role: current.role, content: current.content.trim() });
        }
    }

    return merged.length > maxMessages ? merged.slice(-maxMessages) : merged;
}

function appendFallbackHistory(userText, assistantText) {
    groqConversationHistory.push({
        role: 'user',
        content: userText.trim(),
    });
    groqConversationHistory.push({
        role: 'assistant',
        content: assistantText.trim(),
    });
    if (groqConversationHistory.length > 20) {
        groqConversationHistory = groqConversationHistory.slice(-20);
    }
}

function sendFinalTranscriptionToGroq(liveState = null) {
    if (!hasGroqKey() || groqRequestStartedForTurn) {
        return;
    }

    const transcription = currentTranscription.trim();
    if (transcription === '') {
        return;
    }

    groqRequestStartedForTurn = true;
    const requestGeneration = liveState?.sessionGeneration ?? sessionGeneration;
    if (liveState) {
        liveState.pendingTranscription = transcription;
        liveState.fallbackTriggered = true;
    }

    sendTextWithFallback(transcription, {
        skipGemini: true,
        sessionGeneration: requestGeneration,
    }).then(result => {
        if (liveState && isSessionGenerationActive(requestGeneration) && result?.success) {
            liveState.answered = true;
            if (liveState.pendingTranscription === transcription) {
                liveState.pendingTranscription = '';
            }
        }
    });
}

function trimConversationHistoryForGemma(history, maxChars = 42000) {
    if (!history || history.length === 0) return [];
    let totalChars = 0;
    const trimmed = [];

    for (let i = history.length - 1; i >= 0; i--) {
        const turn = history[i];
        const turnChars = (turn.content || '').length;

        if (totalChars + turnChars > maxChars) break;
        totalChars += turnChars;
        trimmed.unshift(turn);
    }
    return trimmed;
}

function stripThinkingTags(text) {
    const trimmedStart = text.trimStart();
    if ('<think>'.startsWith(trimmedStart)) {
        return '';
    }

    return text.replace(/<think>[\s\S]*?(?:<\/think>|$)/gi, '').trim();
}

function getGroqReasoningOptions(model, disableThinking) {
    if (model.includes('qwen3')) {
        const options = {
            reasoning_format: 'hidden',
        };

        if (disableThinking) {
            options.reasoning_effort = 'none';
        }

        return options;
    }

    if (model.startsWith('openai/gpt-oss-')) {
        return {
            include_reasoning: false,
        };
    }

    return {};
}

async function sendTextToGeminiHttp(transcription, history = [], options = {}) {
    const isStale = typeof options.isStale === 'function' ? options.isStale : () => false;
    const requestId = options.requestId || null;
    const emittedRef = options.emittedRef || null;

    if (isStale()) {
        return { success: false, stale: true, provider: 'gemini', error: 'Session changed' };
    }

    const apiKey = getApiKey();
    if (!apiKey || apiKey.trim() === '') {
        return { success: false, skipped: true, provider: 'gemini', error: 'Gemini API key not configured' };
    }

    if (!transcription || transcription.trim() === '') {
        return { success: false, skipped: true, provider: 'gemini', error: 'Empty prompt' };
    }

    const model = getAvailableModel();
    console.log(`[AI Fallback] Attempting Gemini (${model}) for text...`);
    logTransportEvent('gemini.text.request', {
        model,
        transcription,
    });

    try {
        const ai = new GoogleGenAI({ apiKey: apiKey.trim() });
        const contents = [];

        for (const msg of history) {
            if (!msg || typeof msg.content !== 'string' || !msg.content.trim()) continue;
            contents.push({
                role: msg.role === 'assistant' ? 'model' : 'user',
                parts: [{ text: msg.content }],
            });
        }

        contents.push({
            role: 'user',
            parts: [{ text: transcription.trim() }],
        });

        const response = await ai.models.generateContentStream({
            model,
            contents,
            config: {
                systemInstruction: currentSystemPrompt || 'You are a helpful assistant.',
            },
        });

        if (isStale()) {
            return { success: false, stale: true, provider: 'gemini', model, error: 'Session changed' };
        }

        let fullText = '';
        let isFirst = true;

        for await (const chunk of response) {
            if (isStale()) {
                return { success: false, stale: true, provider: 'gemini', model, error: 'Session changed' };
            }
            const chunkText = chunk.text;
            if (chunkText) {
                fullText += chunkText;
                emitResponseChunk(fullText, isFirst, requestId, emittedRef);
                isFirst = false;
            }
        }

        if (isStale()) {
            return { success: false, stale: true, provider: 'gemini', model, error: 'Session changed' };
        }

        const cleanedResponse = fullText.trim();
        if (!cleanedResponse) {
            logTransportEvent('gemini.text.empty_response', { model });
            return { success: false, provider: 'gemini', model, error: 'Gemini returned an empty response' };
        }

        incrementLimitCount(model);
        logTransportEvent('gemini.text.completed', {
            model,
            response: cleanedResponse,
        });
        console.log(`[AI Fallback] Text response answered by Gemini (${model})`);
        return { success: true, provider: 'gemini', model, text: cleanedResponse };
    } catch (error) {
        if (isStale()) {
            return { success: false, stale: true, provider: 'gemini', model, error: 'Session changed' };
        }
        const reason = formatProviderError(error);
        console.error(`[AI Fallback] Gemini text error (${model}):`, reason);
        logTransportEvent('gemini.text.error', {
            model,
            error: reason,
        });
        return { success: false, provider: 'gemini', model, error: reason };
    }
}

async function sendToGroq(transcription, options = {}) {
    const isStale = typeof options.isStale === 'function' ? options.isStale : () => false;
    const requestId = options.requestId || null;
    const emittedRef = options.emittedRef || null;

    if (isStale()) {
        return { success: false, stale: true, provider: 'groq', error: 'Session changed' };
    }

    const groqApiKey = getGroqApiKey();
    if (!groqApiKey || groqApiKey.trim() === '') {
        console.log('[AI Fallback] No Groq API key configured, skipping Groq');
        return { success: false, skipped: true, provider: 'groq', error: 'Groq API key not configured' };
    }

    if (!transcription || transcription.trim() === '') {
        console.log('[AI Fallback] Empty transcription, skipping Groq');
        return { success: false, skipped: true, provider: 'groq', error: 'Empty prompt' };
    }

    const config = getConfig();
    const modelToUse = config.groqModel;
    const history = Array.isArray(options.history) ? options.history : buildHttpConversationHistory();
    const requestMessages = [
        { role: 'system', content: currentSystemPrompt || 'You are a helpful assistant.' },
        ...history,
        { role: 'user', content: transcription.trim() },
    ];

    console.log(`[AI Fallback] Attempting Groq (${modelToUse}) for text...`);
    logTransportEvent('groq.text.request', {
        model: modelToUse,
        transcription,
    });

    try {
        const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${groqApiKey.trim()}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                model: modelToUse,
                messages: requestMessages,
                stream: true,
                temperature: 0.7,
                max_completion_tokens: GROQ_MAX_COMPLETION_TOKENS,
                ...getGroqReasoningOptions(modelToUse, config.disableGroqThinking),
            }),
        });

        if (isStale()) {
            return { success: false, stale: true, provider: 'groq', model: modelToUse, error: 'Session changed' };
        }

        if (!response.ok) {
            const errorText = await response.text().catch(() => '');
            if (isStale()) {
                return { success: false, stale: true, provider: 'groq', model: modelToUse, error: 'Session changed' };
            }
            const errorMessage = extractHttpErrorMessage('Groq', response.status, errorText);
            console.error(`[AI Fallback] Groq text error (${modelToUse}):`, errorMessage);
            logTransportEvent('groq.text.http_error', {
                status: response.status,
                body: sanitizeErrorMessage(errorText),
            });
            return { success: false, provider: 'groq', model: modelToUse, status: response.status, error: errorMessage };
        }

        logTransportEvent('groq.text.http_response', {
            status: response.status,
        });

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let pending = '';
        let fullText = '';
        let isFirst = true;
        let finishReason = null;

        while (true) {
            const { done, value } = await reader.read();
            if (isStale()) {
                try {
                    reader.cancel();
                } catch {}
                return { success: false, stale: true, provider: 'groq', model: modelToUse, error: 'Session changed' };
            }
            if (done) break;

            const chunk = decoder.decode(value, { stream: true });
            logTransportEvent('groq.text.stream_chunk', { chunk });
            pending += chunk;
            const lines = pending.split('\n');
            pending = lines.pop() || '';

            for (const rawLine of lines) {
                const line = rawLine.trim();
                if (!line.startsWith('data: ')) continue;

                const data = line.slice(6).trim();
                if (!data || data === '[DONE]') continue;

                try {
                    const json = JSON.parse(data);
                    logTransportEvent('groq.text.stream_event', json);
                    finishReason = json.choices?.[0]?.finish_reason || finishReason;
                    const token = json.choices?.[0]?.delta?.content || '';
                    if (token) {
                        fullText += token;
                        const displayText = stripThinkingTags(fullText);
                        if (displayText) {
                            emitResponseChunk(displayText, isFirst, requestId, emittedRef);
                            isFirst = false;
                        }
                    }
                } catch (parseError) {
                    logTransportEvent('groq.text.stream_parse_error', {
                        data,
                        error: parseError.message,
                    });
                }
            }
        }

        if (isStale()) {
            return { success: false, stale: true, provider: 'groq', model: modelToUse, error: 'Session changed' };
        }

        const cleanedResponse = stripThinkingTags(fullText);
        const modelKey = modelToUse.split('/').pop();

        const inputChars = requestMessages.reduce((sum, msg) => sum + (msg.content || '').length, 0);
        const outputChars = cleanedResponse.length;

        incrementCharUsage('groq', modelKey, inputChars + outputChars);

        if (!cleanedResponse) {
            console.warn(`[AI Fallback] Groq returned no final answer (${modelToUse})`);
            logTransportEvent('groq.text.empty_response', {
                model: modelToUse,
                fullText,
                finishReason,
            });
            return { success: false, provider: 'groq', model: modelToUse, error: GROQ_EMPTY_RESPONSE_MESSAGE };
        }

        if (options.saveTurn !== false) {
            appendFallbackHistory(transcription, cleanedResponse);
            saveConversationTurn(transcription, cleanedResponse);
        }

        logTransportEvent('groq.text.completed', {
            model: modelToUse,
            response: cleanedResponse,
        });
        console.log(`[AI Fallback] Text response answered by Groq (${modelToUse})`);
        return { success: true, provider: 'groq', model: modelToUse, text: cleanedResponse };
    } catch (error) {
        if (isStale()) {
            return { success: false, stale: true, provider: 'groq', model: modelToUse, error: 'Session changed' };
        }
        const reason = formatProviderError(error);
        console.error(`[AI Fallback] Error calling Groq API (${modelToUse}):`, reason);
        logTransportEvent('groq.text.error', {
            error: reason,
        });
        return { success: false, provider: 'groq', model: modelToUse, error: reason };
    }
}

async function sendToOpenai(transcription, history = [], options = {}) {
    const isStale = typeof options.isStale === 'function' ? options.isStale : () => false;
    const requestId = options.requestId || null;
    const emittedRef = options.emittedRef || null;

    if (isStale()) {
        return { success: false, stale: true, provider: 'openai', error: 'Session changed' };
    }

    const openaiApiKey = getOpenaiApiKey();
    const config = getConfig();
    const modelToUse = config.openaiModel || DEFAULT_OPENAI_MODEL;

    if (!openaiApiKey || openaiApiKey.trim() === '') {
        console.log('[AI Fallback] No OpenAI API key configured, skipping OpenAI');
        return { success: false, skipped: true, provider: 'openai', model: modelToUse, error: 'OpenAI API key not configured' };
    }

    if (!transcription || transcription.trim() === '') {
        return { success: false, skipped: true, provider: 'openai', model: modelToUse, error: 'Empty prompt' };
    }

    console.log(`[AI Fallback] Attempting OpenAI (${modelToUse}) for text...`);
    logTransportEvent('openai.text.request', {
        model: modelToUse,
        transcription,
    });

    const result = await sendOpenaiChatCompletion({
        apiKey: openaiApiKey,
        model: modelToUse,
        systemPrompt: currentSystemPrompt || 'You are a helpful assistant.',
        messages: history,
        prompt: transcription.trim(),
        stream: true,
        onChunk: (fullText, isFirst) => {
            if (isStale()) return;
            emitResponseChunk(fullText, isFirst, requestId, emittedRef);
        },
    });

    if (isStale()) {
        return { success: false, stale: true, provider: 'openai', model: modelToUse, error: 'Session changed' };
    }

    if (result.success) {
        logTransportEvent('openai.text.completed', {
            model: result.model,
            response: result.text,
        });
        console.log(`[AI Fallback] Text response answered by OpenAI (${result.model})`);
        return result;
    }

    const reason = sanitizeErrorMessage(result.error);
    console.error(`[AI Fallback] OpenAI text error (${result.model}):`, reason);
    logTransportEvent('openai.text.error', {
        model: result.model,
        status: result.status || null,
        error: reason,
    });
    return { ...result, error: reason };
}

async function sendTextWithFallback(text, options = {}) {
    const trimmed = typeof text === 'string' ? text.trim() : '';
    if (!trimmed) {
        return { success: false, error: 'Empty message' };
    }

    const requestGeneration = options.sessionGeneration ?? sessionGeneration;
    const isStale = () => !isSessionGenerationActive(requestGeneration);
    const requestId = options.requestId || createRequestId('text');
    const emittedRef = { started: false };
    const failures = Array.isArray(options.initialFailures) ? [...options.initialFailures] : [];
    const historySnapshot = buildHttpConversationHistory();
    const skipGemini = Boolean(options.skipGemini);

    const providerOptions = { history: historySnapshot, saveTurn: false, requestId, emittedRef, isStale };

    // 1. Gemini first (if configured and not explicitly skipped for a failed live turn)
    if (!skipGemini) {
        if (isStale()) return { success: false, stale: true, error: 'Session changed' };
        if (hasGeminiKey()) {
            sendToRenderer('update-status', 'Generating with Gemini...');
            const geminiResult = await sendTextToGeminiHttp(trimmed, historySnapshot, providerOptions);
            if (isStale() || geminiResult.stale) return { success: false, stale: true, error: 'Session changed' };
            if (geminiResult.success) {
                geminiLiveUnavailable = false;
                geminiLastError = null;
                appendFallbackHistory(trimmed, geminiResult.text);
                saveConversationTurn(trimmed, geminiResult.text);
                sendToRenderer('update-status', 'Listening...');
                return { ...geminiResult, requestId };
            }
            failures.push({ provider: 'Gemini', reason: geminiResult.error });
            console.log(`[AI Fallback] Gemini failed (${geminiResult.error}); falling back to Groq...`);
            sendToRenderer('update-status', 'Gemini failed — falling back to Groq...');
        } else {
            failures.push({ provider: 'Gemini', reason: 'not configured' });
            console.log('[AI Fallback] Gemini not configured; trying Groq...');
        }
    }

    // 2. Groq second (if configured)
    if (isStale()) return { success: false, stale: true, error: 'Session changed' };
    if (hasGroqKey()) {
        const groqResult = await sendToGroq(trimmed, providerOptions);
        if (isStale() || groqResult.stale) return { success: false, stale: true, error: 'Session changed' };
        if (groqResult.success) {
            appendFallbackHistory(trimmed, groqResult.text);
            saveConversationTurn(trimmed, groqResult.text);
            sendToRenderer('update-status', 'Listening...');
            return { ...groqResult, requestId };
        }
        failures.push({ provider: 'Groq', reason: groqResult.error });
        console.log(`[AI Fallback] Groq failed (${groqResult.error}); falling back to OpenAI...`);
        sendToRenderer('update-status', 'Groq failed — falling back to OpenAI...');
    } else {
        failures.push({ provider: 'Groq', reason: 'not configured' });
        console.log('[AI Fallback] Groq not configured; trying OpenAI...');
    }

    // 3. OpenAI third (if configured)
    if (isStale()) return { success: false, stale: true, error: 'Session changed' };
    if (hasOpenaiKey()) {
        const openaiResult = await sendToOpenai(trimmed, historySnapshot, providerOptions);
        if (isStale() || openaiResult.stale) return { success: false, stale: true, error: 'Session changed' };
        if (openaiResult.success) {
            appendFallbackHistory(trimmed, openaiResult.text);
            saveConversationTurn(trimmed, openaiResult.text);
            sendToRenderer('update-status', 'Listening...');
            return { ...openaiResult, requestId };
        }
        failures.push({ provider: 'OpenAI', reason: openaiResult.error });
        console.log(`[AI Fallback] OpenAI failed (${openaiResult.error}).`);
    } else {
        failures.push({ provider: 'OpenAI', reason: 'not configured' });
        console.log('[AI Fallback] OpenAI not configured; skipping.');
    }

    if (isStale()) return { success: false, stale: true, error: 'Session changed' };
    const errorMessage = summarizeProviderFailures(failures);
    console.error('[AI Fallback]', errorMessage);
    emitResponseError(errorMessage, requestId, emittedRef);
    sendToRenderer('update-status', 'All AI providers failed');
    return { success: false, error: errorMessage, failures, requestId };
}

async function sendImageToGroq(base64Data, prompt, options = {}) {
    const isStale = typeof options.isStale === 'function' ? options.isStale : () => false;
    const requestId = options.requestId || null;
    const emittedRef = options.emittedRef || null;

    if (isStale()) {
        return { success: false, stale: true, provider: 'groq', error: 'Session changed' };
    }

    const groqApiKey = getGroqApiKey();
    if (!groqApiKey || groqApiKey.trim() === '') {
        return { success: false, skipped: true, provider: 'groq', error: 'Groq API key not configured' };
    }

    const config = getConfig();
    const model = config.groqImageModel;

    console.log(`[AI Fallback] Attempting Groq (${model}) for image...`);
    logTransportEvent('groq.image.request', {
        model,
        prompt,
        imageBytes: Buffer.byteLength(base64Data, 'base64'),
    });

    try {
        const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${groqApiKey.trim()}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                model,
                messages: [
                    { role: 'system', content: currentSystemPrompt || 'You are a helpful assistant.' },
                    {
                        role: 'user',
                        content: [
                            { type: 'text', text: prompt },
                            {
                                type: 'image_url',
                                image_url: {
                                    url: `data:image/jpeg;base64,${base64Data}`,
                                },
                            },
                        ],
                    },
                ],
                stream: true,
                temperature: 0.7,
                max_completion_tokens: GROQ_MAX_COMPLETION_TOKENS,
                ...getGroqReasoningOptions(model, config.disableGroqThinking),
            }),
        });

        if (isStale()) {
            return { success: false, stale: true, provider: 'groq', model, error: 'Session changed' };
        }

        if (!response.ok) {
            const errorText = await response.text().catch(() => '');
            if (isStale()) {
                return { success: false, stale: true, provider: 'groq', model, error: 'Session changed' };
            }
            const errorMessage = extractHttpErrorMessage('Groq', response.status, errorText);
            console.error(`[AI Fallback] Groq image error (${model}):`, errorMessage);
            logTransportEvent('groq.image.http_error', {
                status: response.status,
                body: sanitizeErrorMessage(errorText),
            });
            return { success: false, provider: 'groq', model, status: response.status, error: errorMessage };
        }

        logTransportEvent('groq.image.http_response', {
            status: response.status,
        });

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let pending = '';
        let fullText = '';
        let isFirst = true;
        let finishReason = null;

        while (true) {
            const { done, value } = await reader.read();
            if (isStale()) {
                try {
                    reader.cancel();
                } catch {}
                return { success: false, stale: true, provider: 'groq', model, error: 'Session changed' };
            }
            if (done) break;

            const chunk = decoder.decode(value, { stream: true });
            logTransportEvent('groq.image.stream_chunk', { chunk });
            pending += chunk;
            const lines = pending.split('\n');
            pending = lines.pop() || '';

            for (const rawLine of lines) {
                const line = rawLine.trim();
                if (!line.startsWith('data: ')) continue;

                const data = line.slice(6).trim();
                if (!data || data === '[DONE]') continue;

                try {
                    const json = JSON.parse(data);
                    logTransportEvent('groq.image.stream_event', json);
                    finishReason = json.choices?.[0]?.finish_reason || finishReason;
                    const token = json.choices?.[0]?.delta?.content || '';
                    if (!token) continue;

                    fullText += token;
                    const displayText = stripThinkingTags(fullText);
                    if (displayText) {
                        emitResponseChunk(displayText, isFirst, requestId, emittedRef);
                        isFirst = false;
                    }
                } catch (parseError) {
                    logTransportEvent('groq.image.stream_parse_error', {
                        data,
                        error: parseError.message,
                    });
                }
            }
        }

        if (isStale()) {
            return { success: false, stale: true, provider: 'groq', model, error: 'Session changed' };
        }

        const cleanedResponse = stripThinkingTags(fullText);
        if (!cleanedResponse) {
            logTransportEvent('groq.image.empty_response', {
                model,
                fullText,
                finishReason,
            });
            return { success: false, provider: 'groq', model, error: GROQ_EMPTY_RESPONSE_MESSAGE };
        }

        if (options.saveAnalysis !== false) {
            saveScreenAnalysis(prompt, cleanedResponse, model);
        }
        logTransportEvent('groq.image.completed', {
            model,
            response: cleanedResponse,
        });
        console.log(`[AI Fallback] Image response answered by Groq (${model})`);
        return { success: true, provider: 'groq', text: cleanedResponse, model };
    } catch (error) {
        if (isStale()) {
            return { success: false, stale: true, provider: 'groq', model, error: 'Session changed' };
        }
        const reason = formatProviderError(error);
        console.error(`[AI Fallback] Error calling Groq image API (${model}):`, reason);
        logTransportEvent('groq.image.error', {
            error: reason,
        });
        return { success: false, provider: 'groq', model, error: reason };
    }
}

async function sendImageToOpenai(base64Data, prompt, options = {}) {
    const isStale = typeof options.isStale === 'function' ? options.isStale : () => false;
    const requestId = options.requestId || null;
    const emittedRef = options.emittedRef || null;

    if (isStale()) {
        return { success: false, stale: true, provider: 'openai', error: 'Session changed' };
    }

    const openaiApiKey = getOpenaiApiKey();
    const config = getConfig();
    const model = config.openaiModel || DEFAULT_OPENAI_MODEL;

    if (!openaiApiKey || openaiApiKey.trim() === '') {
        return { success: false, skipped: true, provider: 'openai', model, error: 'OpenAI API key not configured' };
    }

    console.log(`[AI Fallback] Attempting OpenAI (${model}) for image...`);
    logTransportEvent('openai.image.request', {
        model,
        prompt,
        imageBytes: Buffer.byteLength(base64Data, 'base64'),
    });

    const result = await sendOpenaiChatCompletion({
        apiKey: openaiApiKey,
        model,
        systemPrompt: currentSystemPrompt || 'You are a helpful assistant.',
        prompt: prompt || 'Help me with this screenshot.',
        imageBase64: base64Data,
        imageMimeType: 'image/jpeg',
        stream: true,
        onChunk: (fullText, isFirst) => {
            if (isStale()) return;
            emitResponseChunk(fullText, isFirst, requestId, emittedRef);
        },
    });

    if (isStale()) {
        return { success: false, stale: true, provider: 'openai', model, error: 'Session changed' };
    }

    if (result.success) {
        logTransportEvent('openai.image.completed', {
            model: result.model,
            response: result.text,
        });
        console.log(`[AI Fallback] Image response answered by OpenAI (${result.model})`);
        return result;
    }

    const reason = sanitizeErrorMessage(result.error);
    console.error(`[AI Fallback] OpenAI image error (${result.model}):`, reason);
    logTransportEvent('openai.image.error', {
        model: result.model,
        status: result.status || null,
        error: reason,
    });
    return { ...result, error: reason };
}

async function sendImageWithFallback(base64Data, prompt, options = {}) {
    const effectivePrompt = prompt || 'Help me with this screenshot.';
    const requestGeneration = options.sessionGeneration ?? sessionGeneration;
    const isStale = () => !isSessionGenerationActive(requestGeneration);
    const requestId = options.requestId || createRequestId('image');
    const emittedRef = { started: false };
    const failures = [];
    const providerOptions = { saveAnalysis: false, requestId, emittedRef, isStale };

    // 1. Gemini first (if configured)
    if (isStale()) return { success: false, stale: true, error: 'Session changed' };
    if (hasGeminiKey()) {
        sendToRenderer('update-status', 'Analyzing image with Gemini...');
        const geminiResult = await sendImageToGeminiHttp(base64Data, effectivePrompt, providerOptions);
        if (isStale() || geminiResult.stale) return { success: false, stale: true, error: 'Session changed' };
        if (geminiResult.success) {
            saveScreenAnalysis(effectivePrompt, geminiResult.text, geminiResult.model);
            sendToRenderer('update-status', 'Listening...');
            return { ...geminiResult, requestId };
        }
        failures.push({ provider: 'Gemini', reason: geminiResult.error });
        console.log(`[AI Fallback] Gemini image failed (${geminiResult.error}); falling back to Groq...`);
        sendToRenderer('update-status', 'Gemini failed — falling back to Groq...');
    } else {
        failures.push({ provider: 'Gemini', reason: 'not configured' });
        console.log('[AI Fallback] Gemini not configured for image; trying Groq...');
    }

    // 2. Groq second (if configured)
    if (isStale()) return { success: false, stale: true, error: 'Session changed' };
    if (hasGroqKey()) {
        const groqResult = await sendImageToGroq(base64Data, effectivePrompt, providerOptions);
        if (isStale() || groqResult.stale) return { success: false, stale: true, error: 'Session changed' };
        if (groqResult.success) {
            saveScreenAnalysis(effectivePrompt, groqResult.text, groqResult.model);
            sendToRenderer('update-status', 'Listening...');
            return { ...groqResult, requestId };
        }
        failures.push({ provider: 'Groq', reason: groqResult.error });
        console.log(`[AI Fallback] Groq image failed (${groqResult.error}); falling back to OpenAI...`);
        sendToRenderer('update-status', 'Groq failed — falling back to OpenAI...');
    } else {
        failures.push({ provider: 'Groq', reason: 'not configured' });
        console.log('[AI Fallback] Groq not configured for image; trying OpenAI...');
    }

    // 3. OpenAI third (if configured)
    if (isStale()) return { success: false, stale: true, error: 'Session changed' };
    if (hasOpenaiKey()) {
        const openaiResult = await sendImageToOpenai(base64Data, effectivePrompt, providerOptions);
        if (isStale() || openaiResult.stale) return { success: false, stale: true, error: 'Session changed' };
        if (openaiResult.success) {
            saveScreenAnalysis(effectivePrompt, openaiResult.text, openaiResult.model);
            sendToRenderer('update-status', 'Listening...');
            return { ...openaiResult, requestId };
        }
        failures.push({ provider: 'OpenAI', reason: openaiResult.error });
        console.log(`[AI Fallback] OpenAI image failed (${openaiResult.error}).`);
    } else {
        failures.push({ provider: 'OpenAI', reason: 'not configured' });
        console.log('[AI Fallback] OpenAI not configured for image; skipping.');
    }

    if (isStale()) return { success: false, stale: true, error: 'Session changed' };
    const errorMessage = summarizeProviderFailures(failures);
    console.error('[AI Fallback]', errorMessage);
    const errorAlreadyDisplayed = emittedRef.started;
    if (errorAlreadyDisplayed) {
        emitResponseError(errorMessage, requestId, emittedRef);
    }
    sendToRenderer('update-status', 'All AI providers failed');
    return { success: false, error: errorMessage, failures, requestId, errorAlreadyDisplayed };
}

async function sendToGemma(transcription) {
    const apiKey = getApiKey();
    if (!apiKey) {
        console.log('No Gemini API key configured');
        return;
    }

    if (!transcription || transcription.trim() === '') {
        console.log('Empty transcription, skipping Gemma');
        return;
    }

    console.log('Sending to Gemma:', transcription.substring(0, 100) + '...');

    groqConversationHistory.push({
        role: 'user',
        content: transcription.trim(),
    });

    const trimmedHistory = trimConversationHistoryForGemma(groqConversationHistory, 42000);

    try {
        const ai = new GoogleGenAI({ apiKey: apiKey });

        const messages = trimmedHistory.map(msg => ({
            role: msg.role === 'assistant' ? 'model' : 'user',
            parts: [{ text: msg.content }],
        }));

        const systemPrompt = currentSystemPrompt || 'You are a helpful assistant.';
        const messagesWithSystem = [
            { role: 'user', parts: [{ text: systemPrompt }] },
            { role: 'model', parts: [{ text: 'Understood. I will follow these instructions.' }] },
            ...messages,
        ];

        const response = await ai.models.generateContentStream({
            model: 'gemma-4-26b-a4b-it',
            contents: messagesWithSystem,
        });

        let fullText = '';
        let isFirst = true;

        for await (const chunk of response) {
            const chunkText = chunk.text;
            if (chunkText) {
                fullText += chunkText;
                sendToRenderer(isFirst ? 'new-response' : 'update-response', fullText);
                isFirst = false;
            }
        }

        const systemPromptChars = (currentSystemPrompt || 'You are a helpful assistant.').length;
        const historyChars = trimmedHistory.reduce((sum, msg) => sum + (msg.content || '').length, 0);
        const inputChars = systemPromptChars + historyChars;
        const outputChars = fullText.length;

        incrementCharUsage('gemini', 'gemma-4-26b-a4b-it', inputChars + outputChars);

        if (fullText.trim()) {
            groqConversationHistory.push({
                role: 'assistant',
                content: fullText.trim(),
            });

            if (groqConversationHistory.length > 40) {
                groqConversationHistory = groqConversationHistory.slice(-40);
            }

            saveConversationTurn(transcription, fullText);
        }

        console.log('Gemma response completed');
        sendToRenderer('update-status', 'Listening...');
    } catch (error) {
        console.error('Error calling Gemma API:', error);
        sendToRenderer('update-status', 'Gemma error: ' + error.message);
    }
}

async function initializeGeminiSession(apiKey, customPrompt = '', profile = 'interview', language = 'en-US', isReconnect = false) {
    if (isInitializingSession) {
        console.log('Session initialization already in progress');
        return false;
    }

    isInitializingSession = true;
    if (!isReconnect) {
        sendToRenderer('session-initializing', true);
    }

    // Store params for reconnection
    if (!isReconnect) {
        sessionParams = { apiKey, customPrompt, profile, language };
        reconnectAttempts = 0;
    }

    const client = new GoogleGenAI({
        vertexai: false,
        apiKey: apiKey,
        httpOptions: { apiVersion: 'v1alpha' },
    });

    // Get enabled tools first to determine Google Search status
    const enabledTools = await getEnabledTools();
    const googleSearchEnabled = enabledTools.some(tool => tool.googleSearch);

    const systemPrompt = getSystemPrompt(profile, customPrompt, googleSearchEnabled);
    currentSystemPrompt = systemPrompt; // Store for Groq

    // Initialize new conversation session only on first connect
    if (!isReconnect) {
        initializeNewSession(profile, customPrompt);
    }

    const liveState = {
        sessionGeneration,
        pendingTranscription: '',
        answered: false,
        fallbackTriggered: false,
        isUserClosing: false,
    };
    currentLiveSessionState = liveState;

    try {
        const session = await client.live.connect({
            model: getConfig().geminiLiveModel,
            callbacks: {
                onopen: function () {
                    if (!isSessionGenerationActive(liveState.sessionGeneration)) return;
                    logTransportEvent('gemini.live.opened', {});
                    sendToRenderer('update-status', 'Live session connected');
                },
                onmessage: function (message) {
                    if (!isSessionGenerationActive(liveState.sessionGeneration)) return;
                    console.log('----------------', message);
                    logTransportEvent('gemini.live.message', message);

                    // Handle input transcription (what was spoken)
                    if (message.serverContent?.inputTranscription?.results) {
                        currentTranscription += formatSpeakerResults(message.serverContent.inputTranscription.results);
                        liveState.pendingTranscription = currentTranscription.trim();
                    } else if (message.serverContent?.inputTranscription?.text) {
                        const text = message.serverContent.inputTranscription.text;
                        if (text.trim() !== '') {
                            currentTranscription += text;
                            liveState.pendingTranscription = currentTranscription.trim();
                        }
                    }

                    if (message.serverContent?.inputTranscription) {
                        sendFinalTranscriptionToGroq(liveState);
                    }

                    if (!hasGroqKey() && message.serverContent?.outputTranscription?.text) {
                        const isFirstChunk = messageBuffer === '';
                        messageBuffer += message.serverContent.outputTranscription.text;
                        liveState.answered = true;
                        sendToRenderer(isFirstChunk ? 'new-response' : 'update-response', messageBuffer);
                    }

                    if (message.serverContent?.generationComplete) {
                        if (currentTranscription.trim() !== '') {
                            if (!hasGroqKey() && messageBuffer.trim() !== '') {
                                saveConversationTurn(currentTranscription, messageBuffer);
                                liveState.answered = true;
                            }
                            currentTranscription = '';
                            if (liveState.answered) {
                                liveState.pendingTranscription = '';
                            }
                        }
                        messageBuffer = '';
                    }

                    if (message.serverContent?.turnComplete) {
                        currentTranscription = '';
                        messageBuffer = '';
                        groqRequestStartedForTurn = false;
                        liveState.pendingTranscription = '';
                        liveState.answered = false;
                        liveState.fallbackTriggered = false;
                        sendToRenderer('update-status', 'Listening...');
                    }
                },
                onerror: function (e) {
                    const errorMessage = sanitizeErrorMessage(e?.message || 'Gemini session error');
                    console.log('Session error:', errorMessage);
                    if (!isSessionGenerationActive(liveState.sessionGeneration)) return;
                    logTransportEvent('gemini.live.error', {
                        error: errorMessage,
                    });
                    if (isQuotaOrErrorReason(errorMessage)) {
                        geminiLiveUnavailable = true;
                        geminiLastError = errorMessage;
                    }
                    sendToRenderer('update-status', 'Error: ' + errorMessage);
                },
                onclose: function (e) {
                    const reason = sanitizeErrorMessage(e?.reason || '');
                    console.log('Session closed:', reason);

                    // Don't reconnect or trigger fallback if user intentionally closed this Live session
                    if (liveState.isUserClosing) {
                        if (currentLiveSessionState === liveState) {
                            currentLiveSessionState = null;
                        }
                        if (isSessionGenerationActive(liveState.sessionGeneration)) {
                            closeTransportLog();
                            sendToRenderer('update-status', 'Session closed');
                        }
                        return;
                    }

                    // Ignore stale close events from a superseded session
                    if (!isSessionGenerationActive(liveState.sessionGeneration)) {
                        return;
                    }

                    logTransportEvent('gemini.live.closed', {
                        reason,
                    });

                    // On quota/auth/provider error close, trigger fallback instead of looping reconnects
                    if (isQuotaOrErrorReason(reason)) {
                        geminiLiveUnavailable = true;
                        geminiLastError = reason;
                        if (currentLiveSessionState === liveState) {
                            currentLiveSessionState = null;
                        }
                        console.warn(`[AI Fallback] Gemini Live closed with provider/quota error: ${reason}`);

                        const pendingText = liveState.pendingTranscription.trim();
                        if (pendingText && !liveState.answered && !liveState.fallbackTriggered && !groqRequestStartedForTurn) {
                            liveState.fallbackTriggered = true;
                            liveState.pendingTranscription = '';
                            sendTextWithFallback(pendingText, {
                                skipGemini: true,
                                sessionGeneration: liveState.sessionGeneration,
                                initialFailures: [{ provider: 'Gemini', reason }],
                            });
                        }

                        if (hasGroqKey() || hasOpenaiKey()) {
                            closeTransportLog();
                            sendToRenderer('update-status', `Gemini unavailable (${reason}) — fallback active (text/screenshot only)`);
                            return;
                        }

                        closeTransportLog();
                        const errorMsg = summarizeProviderFailures([
                            { provider: 'Gemini', reason },
                            { provider: 'Groq', reason: 'not configured' },
                            { provider: 'OpenAI', reason: 'not configured' },
                        ]);
                        sendToRenderer('new-response', errorMsg);
                        sendToRenderer('update-status', 'All AI providers failed');
                        return;
                    }

                    // Attempt reconnection for transient closes
                    if (sessionParams && reconnectAttempts < MAX_RECONNECT_ATTEMPTS) {
                        attemptReconnect();
                    } else {
                        if (currentLiveSessionState === liveState) {
                            currentLiveSessionState = null;
                        }
                        closeTransportLog();
                        sendToRenderer('update-status', 'Session closed');
                    }
                },
            },
            config: {
                responseModalities: [Modality.AUDIO],
                proactivity: { proactiveAudio: true },
                outputAudioTranscription: {},
                tools: enabledTools,
                // Enable speaker diarization
                inputAudioTranscription: {
                    enableSpeakerDiarization: true,
                    minSpeakerCount: 2,
                    maxSpeakerCount: 2,
                },
                contextWindowCompression: { slidingWindow: {} },
                speechConfig: { languageCode: language },
                systemInstruction: {
                    parts: [{ text: systemPrompt }],
                },
            },
        });

        isInitializingSession = false;
        if (!isReconnect) {
            sendToRenderer('session-initializing', false);
        }
        return session;
    } catch (error) {
        console.error('Failed to initialize Gemini session:', error);
        isInitializingSession = false;
        if (!isReconnect) {
            sendToRenderer('session-initializing', false);
        }
        return null;
    }
}

async function attemptReconnect() {
    reconnectAttempts++;
    console.log(`Reconnection attempt ${reconnectAttempts}/${MAX_RECONNECT_ATTEMPTS}`);

    // Clear stale buffers
    messageBuffer = '';
    currentTranscription = '';
    // Don't reset groqConversationHistory to preserve context across reconnects

    sendToRenderer('update-status', `Reconnecting... (${reconnectAttempts}/${MAX_RECONNECT_ATTEMPTS})`);

    // Wait before attempting
    await new Promise(resolve => setTimeout(resolve, RECONNECT_DELAY));

    try {
        const session = await initializeGeminiSession(
            sessionParams.apiKey,
            sessionParams.customPrompt,
            sessionParams.profile,
            sessionParams.language,
            true // isReconnect
        );

        if (session && global.geminiSessionRef) {
            global.geminiSessionRef.current = session;

            // Restore context from conversation history via text message
            const contextMessage = buildContextMessage();
            if (contextMessage) {
                try {
                    console.log('Restoring conversation context...');
                    await session.sendRealtimeInput({ text: contextMessage });
                } catch (contextError) {
                    console.error('Failed to restore context:', contextError);
                    // Continue without context - better than failing
                }
            }

            // Don't reset reconnectAttempts here - let it reset on next fresh session
            sendToRenderer('update-status', 'Reconnected! Listening...');
            console.log('Session reconnected successfully');
            return true;
        }
    } catch (error) {
        console.error(`Reconnection attempt ${reconnectAttempts} failed:`, error);
    }

    // If we still have attempts left, try again
    if (reconnectAttempts < MAX_RECONNECT_ATTEMPTS) {
        return attemptReconnect();
    }

    // Max attempts reached - notify frontend
    console.log('Max reconnection attempts reached');
    sendToRenderer('reconnect-failed', {
        message: 'Tried 3 times to reconnect. Must be upstream/network issues. Try restarting or download updated app from site.',
    });
    sessionParams = null;
    return false;
}

function killExistingSystemAudioDump() {
    return new Promise(resolve => {
        console.log('Checking for existing SystemAudioDump processes...');

        // Kill any existing SystemAudioDump processes
        const killProc = spawn('pkill', ['-f', 'SystemAudioDump'], {
            stdio: 'ignore',
        });

        killProc.on('close', code => {
            if (code === 0) {
                console.log('Killed existing SystemAudioDump processes');
            } else {
                console.log('No existing SystemAudioDump processes found');
            }
            resolve();
        });

        killProc.on('error', err => {
            console.log('Error checking for existing processes (this is normal):', err.message);
            resolve();
        });

        // Timeout after 2 seconds
        setTimeout(() => {
            killProc.kill();
            resolve();
        }, 2000);
    });
}

async function startMacOSAudioCapture(geminiSessionRef) {
    if (process.platform !== 'darwin') return false;

    // Kill any existing SystemAudioDump processes first
    await killExistingSystemAudioDump();

    console.log('Starting macOS audio capture with SystemAudioDump...');

    const { app } = require('electron');
    const path = require('path');

    let systemAudioPath;
    if (app.isPackaged) {
        systemAudioPath =
            process.arch === 'x64' ? path.join(process.resourcesPath, 'SystemAudioDump-x86_64') : path.join(process.resourcesPath, 'SystemAudioDump');
    } else {
        systemAudioPath =
            process.arch === 'x64'
                ? path.join(__dirname, '../assets', 'SystemAudioDump-x86_64')
                : path.join(__dirname, '../assets', 'SystemAudioDump');
    }

    console.log('SystemAudioDump path:', systemAudioPath);

    const spawnOptions = {
        stdio: ['ignore', 'pipe', 'pipe'],
        env: {
            ...process.env,
        },
    };

    systemAudioProc = spawn(systemAudioPath, [], spawnOptions);

    if (!systemAudioProc.pid) {
        console.error('Failed to start SystemAudioDump');
        return false;
    }

    console.log('SystemAudioDump started with PID:', systemAudioProc.pid);

    const CHUNK_DURATION = 0.1;
    const SAMPLE_RATE = 24000;
    const BYTES_PER_SAMPLE = 2;
    const CHANNELS = 2;
    const CHUNK_SIZE = SAMPLE_RATE * BYTES_PER_SAMPLE * CHANNELS * CHUNK_DURATION;

    let audioBuffer = Buffer.alloc(0);

    systemAudioProc.stdout.on('data', data => {
        audioBuffer = Buffer.concat([audioBuffer, data]);

        while (audioBuffer.length >= CHUNK_SIZE) {
            const chunk = audioBuffer.slice(0, CHUNK_SIZE);
            audioBuffer = audioBuffer.slice(CHUNK_SIZE);

            const monoChunk = CHANNELS === 2 ? convertStereoToMono(chunk) : chunk;

            if (currentProviderMode === 'cloud') {
                sendCloudAudio(monoChunk);
            } else if (currentProviderMode === 'local') {
                getLocalAi().processLocalAudio(monoChunk);
            } else {
                const base64Data = monoChunk.toString('base64');
                sendAudioToGemini(base64Data, geminiSessionRef);
            }

            if (process.env.DEBUG_AUDIO) {
                console.log(`Processed audio chunk: ${chunk.length} bytes`);
                saveDebugAudio(monoChunk, 'system_audio');
            }
        }

        const maxBufferSize = SAMPLE_RATE * BYTES_PER_SAMPLE * 1;
        if (audioBuffer.length > maxBufferSize) {
            audioBuffer = audioBuffer.slice(-maxBufferSize);
        }
    });

    systemAudioProc.stderr.on('data', data => {
        console.error('SystemAudioDump stderr:', data.toString());
    });

    systemAudioProc.on('close', code => {
        console.log('SystemAudioDump process closed with code:', code);
        systemAudioProc = null;
    });

    systemAudioProc.on('error', err => {
        console.error('SystemAudioDump process error:', err);
        systemAudioProc = null;
    });

    return true;
}

function convertStereoToMono(stereoBuffer) {
    const samples = stereoBuffer.length / 4;
    const monoBuffer = Buffer.alloc(samples * 2);

    for (let i = 0; i < samples; i++) {
        const leftSample = stereoBuffer.readInt16LE(i * 4);
        monoBuffer.writeInt16LE(leftSample, i * 2);
    }

    return monoBuffer;
}

function stopMacOSAudioCapture() {
    if (systemAudioProc) {
        console.log('Stopping SystemAudioDump...');
        systemAudioProc.kill('SIGTERM');
        systemAudioProc = null;
    }
}

async function sendAudioToGemini(base64Data, geminiSessionRef) {
    if (!geminiSessionRef.current) return;

    try {
        process.stdout.write('.');
        await geminiSessionRef.current.sendRealtimeInput({
            audio: {
                data: base64Data,
                mimeType: 'audio/pcm;rate=24000',
            },
        });
    } catch (error) {
        console.error('Error sending audio to Gemini:', error);
    }
}

async function sendImageToGeminiHttp(base64Data, prompt, options = {}) {
    const isStale = typeof options.isStale === 'function' ? options.isStale : () => false;
    const requestId = options.requestId || null;
    const emittedRef = options.emittedRef || null;

    if (isStale()) {
        return { success: false, stale: true, provider: 'gemini', error: 'Session changed' };
    }

    // Get available model based on rate limits
    const model = getAvailableModel();

    const apiKey = getApiKey();
    if (!apiKey || apiKey.trim() === '') {
        return { success: false, skipped: true, provider: 'gemini', model, error: 'Gemini API key not configured' };
    }

    try {
        const ai = new GoogleGenAI({ apiKey: apiKey.trim() });

        const contents = [
            {
                inlineData: {
                    mimeType: 'image/jpeg',
                    data: base64Data,
                },
            },
            { text: prompt },
        ];

        console.log(`[AI Fallback] Attempting Gemini (${model}) for image...`);
        const response = await ai.models.generateContentStream({
            model: model,
            contents: contents,
            config: currentSystemPrompt ? { systemInstruction: currentSystemPrompt } : undefined,
        });

        if (isStale()) {
            return { success: false, stale: true, provider: 'gemini', model, error: 'Session changed' };
        }

        // Stream the response
        let fullText = '';
        let isFirst = true;
        for await (const chunk of response) {
            if (isStale()) {
                return { success: false, stale: true, provider: 'gemini', model, error: 'Session changed' };
            }
            const chunkText = chunk.text;
            if (chunkText) {
                fullText += chunkText;
                emitResponseChunk(fullText, isFirst, requestId, emittedRef);
                isFirst = false;
            }
        }

        if (isStale()) {
            return { success: false, stale: true, provider: 'gemini', model, error: 'Session changed' };
        }

        const cleanedText = fullText.trim();
        if (!cleanedText) {
            return { success: false, provider: 'gemini', model, error: 'Gemini returned an empty response' };
        }

        // Increment count after successful call
        incrementLimitCount(model);

        console.log(`[AI Fallback] Image response answered by Gemini (${model})`);

        if (options.saveAnalysis !== false) {
            // Save screen analysis to history
            saveScreenAnalysis(prompt, cleanedText, model);
        }

        return { success: true, provider: 'gemini', text: cleanedText, model: model };
    } catch (error) {
        if (isStale()) {
            return { success: false, stale: true, provider: 'gemini', model, error: 'Session changed' };
        }
        const reason = formatProviderError(error);
        console.error(`[AI Fallback] Error sending image to Gemini HTTP (${model}):`, reason);
        return { success: false, provider: 'gemini', model, error: reason };
    }
}

function setupGeminiIpcHandlers(geminiSessionRef) {
    // Store the geminiSessionRef globally for reconnection access
    global.geminiSessionRef = geminiSessionRef;

    ipcMain.handle('initialize-cloud', async (event, token, profile, userContext) => {
        try {
            currentProviderMode = 'cloud';
            initializeNewSession(profile);
            setOnTurnComplete((transcription, response) => {
                saveConversationTurn(transcription, response);
            });
            sendToRenderer('session-initializing', true);
            await connectCloud(token, profile, userContext);
            sendToRenderer('session-initializing', false);
            return true;
        } catch (err) {
            console.error('[Cloud] Init error:', err);
            currentProviderMode = 'byok';
            sendToRenderer('session-initializing', false);
            return false;
        }
    });

    ipcMain.handle('initialize-gemini', async (event, apiKey, customPrompt, profile = 'interview', language = 'en-US') => {
        currentProviderMode = 'byok';
        const hasGemini = Boolean(apiKey && apiKey.trim() !== '') || hasGeminiKey();

        if (!hasGemini) {
            const enabledTools = await getEnabledTools();
            const googleSearchEnabled = enabledTools.some(tool => tool.googleSearch);
            currentSystemPrompt = getSystemPrompt(profile, customPrompt, googleSearchEnabled);
            initializeNewSession(profile, customPrompt);

            if (hasGroqKey() || hasOpenaiKey()) {
                geminiLiveUnavailable = true;
                geminiLastError = 'Gemini API key not configured';
                console.log('[AI Fallback] Gemini key not configured; starting BYOK session in text/screenshot-only Groq/OpenAI fallback mode');
                sendToRenderer('update-status', 'Fallback active — text/screenshot only (no live audio)');
                return { success: true, mode: 'fallback', audioAvailable: false, reason: geminiLastError };
            }
            return { success: false, mode: 'none', audioAvailable: false, error: 'No AI provider API key configured' };
        }

        const session = await initializeGeminiSession(apiKey || getApiKey(), customPrompt, profile, language);
        if (session) {
            geminiSessionRef.current = session;
            geminiLiveUnavailable = false;
            geminiLastError = null;
            return { success: true, mode: 'live', audioAvailable: true };
        }

        geminiLiveUnavailable = true;
        geminiLastError = 'Failed to initialize Gemini Live session';
        if (hasGroqKey() || hasOpenaiKey()) {
            console.warn('[AI Fallback] Gemini Live failed to initialize; keeping session open in text/screenshot-only Groq/OpenAI fallback mode');
            sendToRenderer('update-status', 'Gemini unavailable — text/screenshot only (Groq/OpenAI fallback)');
            return { success: true, mode: 'fallback', audioAvailable: false, reason: geminiLastError };
        }
        return { success: false, mode: 'none', audioAvailable: false, error: geminiLastError };
    });

    ipcMain.handle('initialize-local', async (event, localLlmModel, whisperModel, profile, customPrompt) => {
        currentProviderMode = 'local';
        const success = await getLocalAi().initializeLocalSession(localLlmModel, whisperModel, profile, customPrompt);
        if (!success) {
            currentProviderMode = 'byok';
        }
        return success;
    });

    ipcMain.handle('cancel-local-initialization', async () => {
        const cancelled = await getLocalAi().cancelLocalInitialization();
        if (cancelled) {
            currentProviderMode = 'byok';
        }
        return cancelled;
    });

    ipcMain.handle('send-audio-content', async (event, { data, mimeType }) => {
        if (currentProviderMode === 'cloud') {
            try {
                const pcmBuffer = Buffer.from(data, 'base64');
                sendCloudAudio(pcmBuffer);
                return { success: true };
            } catch (error) {
                console.error('Error sending cloud audio:', error);
                return { success: false, error: error.message };
            }
        }
        if (currentProviderMode === 'local') {
            try {
                const pcmBuffer = Buffer.from(data, 'base64');
                getLocalAi().processLocalAudio(pcmBuffer);
                return { success: true };
            } catch (error) {
                console.error('Error sending local audio:', error);
                return { success: false, error: error.message };
            }
        }
        if (!geminiSessionRef.current) return { success: false, error: 'No active Gemini session' };
        try {
            process.stdout.write('.');
            await geminiSessionRef.current.sendRealtimeInput({
                audio: { data: data, mimeType: mimeType },
            });
            return { success: true };
        } catch (error) {
            console.error('Error sending system audio:', error);
            return { success: false, error: error.message };
        }
    });

    // Handle microphone audio on a separate channel
    ipcMain.handle('send-mic-audio-content', async (event, { data, mimeType }) => {
        if (currentProviderMode === 'cloud') {
            try {
                const pcmBuffer = Buffer.from(data, 'base64');
                sendCloudAudio(pcmBuffer);
                return { success: true };
            } catch (error) {
                console.error('Error sending cloud mic audio:', error);
                return { success: false, error: error.message };
            }
        }
        if (currentProviderMode === 'local') {
            try {
                const pcmBuffer = Buffer.from(data, 'base64');
                getLocalAi().processLocalAudio(pcmBuffer);
                return { success: true };
            } catch (error) {
                console.error('Error sending local mic audio:', error);
                return { success: false, error: error.message };
            }
        }
        if (!geminiSessionRef.current) return { success: false, error: 'No active Gemini session' };
        try {
            process.stdout.write(',');
            await geminiSessionRef.current.sendRealtimeInput({
                audio: { data: data, mimeType: mimeType },
            });
            return { success: true };
        } catch (error) {
            console.error('Error sending mic audio:', error);
            return { success: false, error: error.message };
        }
    });

    ipcMain.handle('send-image-content', async (event, { data, prompt }) => {
        try {
            if (!data || typeof data !== 'string') {
                console.error('Invalid image data received');
                return { success: false, error: 'Invalid image data' };
            }

            const buffer = Buffer.from(data, 'base64');

            if (buffer.length < 1000) {
                console.error(`Image buffer too small: ${buffer.length} bytes`);
                return { success: false, error: 'Image buffer too small' };
            }

            process.stdout.write('!');

            if (currentProviderMode === 'cloud') {
                const sent = sendCloudImage(data);
                if (!sent) {
                    return { success: false, error: 'Cloud connection not active' };
                }
                return { success: true, model: 'cloud' };
            }

            if (currentProviderMode === 'local') {
                const result = await getLocalAi().sendLocalImage(data, prompt);
                return result;
            }

            const result = await sendImageWithFallback(data, prompt);
            return result;
        } catch (error) {
            console.error('Error sending image:', error);
            return { success: false, error: error.message };
        }
    });

    ipcMain.handle('send-text-message', async (event, text) => {
        if (!text || typeof text !== 'string' || text.trim().length === 0) {
            return { success: false, error: 'Invalid text message' };
        }

        if (currentProviderMode === 'cloud') {
            try {
                console.log('Sending text to cloud:', text);
                sendCloudText(text.trim());
                return { success: true };
            } catch (error) {
                console.error('Error sending cloud text:', error);
                return { success: false, error: error.message };
            }
        }

        if (currentProviderMode === 'local') {
            try {
                console.log('Sending text to local Llama:', text);
                return await getLocalAi().sendLocalText(text.trim());
            } catch (error) {
                console.error('Error sending local text:', error);
                return { success: false, error: error.message };
            }
        }

        if (!hasAnyByokKey()) {
            return { success: false, error: 'No AI provider API key configured (Gemini, Groq, or OpenAI).' };
        }

        try {
            const trimmed = text.trim();
            console.log('[AI Fallback] Routing text message through Gemini -> Groq -> OpenAI fallback chain');
            return await sendTextWithFallback(trimmed);
        } catch (error) {
            const reason = sanitizeErrorMessage(error?.message || String(error));
            console.error('Error sending text:', reason);
            return { success: false, error: reason };
        }
    });

    ipcMain.handle('start-macos-audio', async event => {
        if (process.platform !== 'darwin') {
            return {
                success: false,
                error: 'macOS audio capture only available on macOS',
            };
        }

        try {
            const success = await startMacOSAudioCapture(geminiSessionRef);
            return { success };
        } catch (error) {
            console.error('Error starting macOS audio capture:', error);
            return { success: false, error: error.message };
        }
    });

    ipcMain.handle('stop-macos-audio', async event => {
        try {
            stopMacOSAudioCapture();
            return { success: true };
        } catch (error) {
            console.error('Error stopping macOS audio capture:', error);
            return { success: false, error: error.message };
        }
    });

    ipcMain.handle('close-session', async event => {
        try {
            stopMacOSAudioCapture();

            if (currentProviderMode === 'cloud') {
                closeCloud();
                currentProviderMode = 'byok';
                closeTransportLog();
                return { success: true };
            }

            if (currentProviderMode === 'local') {
                getLocalAi().closeLocalSession();
                currentProviderMode = 'byok';
                closeTransportLog();
                return { success: true };
            }

            // Invalidate in-flight requests from this session
            sessionGeneration++;
            sessionParams = null;
            geminiLiveUnavailable = false;
            geminiLastError = null;

            // Cleanup active Live session (scoping close flag strictly to this Live session)
            if (geminiSessionRef.current) {
                const activeLiveState = currentLiveSessionState;
                if (activeLiveState) {
                    activeLiveState.isUserClosing = true;
                }
                currentLiveSessionState = null;
                await geminiSessionRef.current.close();
                geminiSessionRef.current = null;
                closeTransportLog();
                sendToRenderer('update-status', 'Session closed');
            } else {
                currentLiveSessionState = null;
                closeTransportLog();
            }

            return { success: true };
        } catch (error) {
            console.error('Error closing session:', error);
            return { success: false, error: error.message };
        }
    });

    // Conversation history IPC handlers
    ipcMain.handle('get-current-session', async event => {
        try {
            return { success: true, data: getCurrentSessionData() };
        } catch (error) {
            console.error('Error getting current session:', error);
            return { success: false, error: error.message };
        }
    });

    ipcMain.handle('start-new-session', async event => {
        try {
            initializeNewSession();
            return { success: true, sessionId: currentSessionId };
        } catch (error) {
            console.error('Error starting new session:', error);
            return { success: false, error: error.message };
        }
    });

    ipcMain.handle('update-google-search-setting', async (event, enabled) => {
        try {
            console.log('Google Search setting updated to:', enabled);
            // The setting is already saved in localStorage by the renderer
            // This is just for logging/confirmation
            return { success: true };
        } catch (error) {
            console.error('Error updating Google Search setting:', error);
            return { success: false, error: error.message };
        }
    });
}

module.exports = {
    initializeGeminiSession,
    getEnabledTools,
    getStoredSetting,
    sendToRenderer,
    initializeNewSession,
    saveConversationTurn,
    getCurrentSessionData,
    killExistingSystemAudioDump,
    startMacOSAudioCapture,
    convertStereoToMono,
    stopMacOSAudioCapture,
    sendAudioToGemini,
    sendImageToGeminiHttp,
    sendTextWithFallback,
    sendImageWithFallback,
    isQuotaOrErrorReason,
    summarizeProviderFailures,
    setupGeminiIpcHandlers,
    formatSpeakerResults,
};
