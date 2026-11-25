// Fast mode: free cloud pipeline that replaces Gemini Live.
//   system audio ("Them") + microphone ("You")
//     -> per-channel energy VAD -> Whisper STT (Groq free tier by default)
//     -> speaker-labelled transcript -> paced auto-answer with any chat provider.

const { getPreferences, saveSession } = require('../storage');
const { getSystemPrompt } = require('./prompts');
const { resolveRole, isProviderReady, streamChat, transcribe, findFallback, PROVIDERS } = require('./providers');
const { sendToRenderer, initializeNewSession, saveConversationTurn, getCurrentSessionData } = require('./gemini');
const { logTransportEvent } = require('./transportLogger');

const PACE = {
    fast: { silenceFrames: 6, debounceMs: 150 },
    balanced: { silenceFrames: 9, debounceMs: 600 },
    relaxed: { silenceFrames: 13, debounceMs: 1500 },
};

const CHANNELS = {
    them: { label: 'Them', energyThreshold: 0.008 },
    you: { label: 'You', energyThreshold: 0.012 },
};

const MIN_SEGMENT_BYTES = 16000 * 2 * 0.4; // 0.4 s of 16 kHz PCM16
const MAX_SEGMENT_BYTES = 16000 * 2 * 25; // force a cut after 25 s of speech
const MAX_HISTORY_MESSAGES = 16;

// Whisper tends to hallucinate these on noise / silence
const HALLUCINATIONS = new Set([
    'you',
    'thank you',
    'thank you.',
    'thanks for watching',
    'thanks for watching!',
    'thank you for watching',
    'thank you for watching.',
    'bye',
    'bye.',
    '.',
    'okay.',
    'subtitles by the amara.org community',
]);

let active = false;
let systemPrompt = '';
let language = 'en';
let pace = PACE.balanced;
let autoAnswerMode = 'question';
let history = []; // chat messages exchanged with the model
let transcript = []; // { speaker, text, timestamp }
let unanswered = []; // transcript entries not yet answered
let debounceTimer = null;
let inflight = null; // AbortController of the running answer
let channelState = {};

function freshChannel() {
    return {
        speaking: false,
        buffers: [],
        bytes: 0,
        preroll: [],
        speechFrames: 0,
        silenceFrames: 0,
        remainder: Buffer.alloc(0),
        queue: Promise.resolve(),
    };
}

const PREROLL_FRAMES = 4; // ~400 ms kept before speech onset so first words are not clipped

function resample24kTo16k(state, input) {
    const combined = Buffer.concat([state.remainder, input]);
    const inputSamples = Math.floor(combined.length / 2);
    const outputSamples = Math.floor((inputSamples * 2) / 3);
    const out = Buffer.alloc(outputSamples * 2);
    for (let i = 0; i < outputSamples; i++) {
        const pos = (i * 3) / 2;
        const idx = Math.floor(pos);
        const frac = pos - idx;
        const a = combined.readInt16LE(idx * 2);
        const b = idx + 1 < inputSamples ? combined.readInt16LE((idx + 1) * 2) : a;
        out.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(a + frac * (b - a)))), i * 2);
    }
    const consumed = Math.ceil((outputSamples * 3) / 2) * 2;
    state.remainder = consumed < combined.length ? combined.slice(consumed) : Buffer.alloc(0);
    return out;
}

function rms(pcm) {
    const n = pcm.length / 2;
    if (!n) return 0;
    let sum = 0;
    for (let i = 0; i < n; i++) {
        const s = pcm.readInt16LE(i * 2) / 32768;
        sum += s * s;
    }
    return Math.sqrt(sum / n);
}

function looksLikeQuestion(text) {
    const t = text.trim().toLowerCase();
    if (!t) return false;
    if (t.endsWith('?')) return true;
    if (
        /^(so,?\s+)?(what|why|how|when|where|who|which|whose|can|could|would|will|do|does|did|is|are|was|were|have|has|should|tell me|describe|explain|walk me|walk us|give me|talk about|share|imagine|suppose|let's say|design|write|implement|solve|compare|define)\b/.test(
            t
        )
    ) {
        return true;
    }
    return /(tell me about|walk me through|how would you|what would you|can you|could you|what is your|what are your|what's your|why do you|do you have|have you ever)/.test(
        t
    );
}

function formatEntries(entries) {
    return entries.map(e => `[${CHANNELS[e.speaker]?.label || e.speaker}]: ${e.text}`).join('\n');
}

function persistTranscript() {
    const { sessionId } = getCurrentSessionData();
    if (sessionId) saveSession(sessionId, { transcript });
}

function addTranscript(speaker, text) {
    const entry = { speaker, text, timestamp: Date.now() };
    transcript.push(entry);
    sendToRenderer('transcript-update', entry);
    persistTranscript();
    return entry;
}

// ── Audio intake ──

function processAudio(speaker, monoChunk24k) {
    if (!active) return;
    const state = channelState[speaker];
    if (!state) return;

    const pcm = resample24kTo16k(state, monoChunk24k);
    if (!pcm.length) return;

    const voiced = rms(pcm) > CHANNELS[speaker].energyThreshold;
    if (voiced) {
        state.speechFrames += 1;
        state.silenceFrames = 0;
        if (!state.speaking && state.speechFrames >= 2) {
            state.speaking = true;
            state.buffers = state.preroll;
            state.bytes = state.preroll.reduce((n, b) => n + b.length, 0);
            state.preroll = [];
            if (speaker === 'them') sendToRenderer('update-status', 'Listening... (speech)');
        }
    } else {
        state.silenceFrames += 1;
        state.speechFrames = 0;
    }

    if (!state.speaking) {
        state.preroll.push(Buffer.from(pcm));
        if (state.preroll.length > PREROLL_FRAMES) state.preroll.shift();
    } else {
        state.buffers.push(Buffer.from(pcm));
        state.bytes += pcm.length;
        const endOfSpeech = !voiced && state.silenceFrames >= pace.silenceFrames;
        if (endOfSpeech || state.bytes >= MAX_SEGMENT_BYTES) {
            const audio = Buffer.concat(state.buffers);
            state.speaking = false;
            state.buffers = [];
            state.bytes = 0;
            // Serialize per channel so transcript order is preserved
            state.queue = state.queue.then(() => handleSegment(speaker, audio)).catch(() => {});
        }
    }
}

async function handleSegment(speaker, audio) {
    if (!active || audio.length < MIN_SEGMENT_BYTES) return;

    const { providerId, model } = resolveRole('stt');
    let text = '';
    try {
        if (speaker === 'them') sendToRenderer('update-status', 'Transcribing...');
        const recent = transcript
            .slice(-4)
            .map(e => e.text)
            .join(' ');
        text = await transcribe({ providerId, model, pcm16k: audio, language, prompt: recent });
    } catch (error) {
        console.error('[FastAI] STT error:', error.message);
        logTransportEvent('fast.stt.error', { error: error.message });
        sendToRenderer('update-status', 'Transcription error: ' + error.message.slice(0, 120));
        return;
    }

    if (!text || text.length < 2 || HALLUCINATIONS.has(text.toLowerCase())) {
        sendToRenderer('update-status', 'Listening...');
        return;
    }

    const entry = addTranscript(speaker, text);
    unanswered.push(entry);
    logTransportEvent('fast.stt.segment', { speaker, text });

    if (speaker === 'them') scheduleAutoAnswer();
    else sendToRenderer('update-status', 'Listening...');
}

function scheduleAutoAnswer() {
    if (autoAnswerMode === 'manual') {
        sendToRenderer('update-status', 'Listening... (press Answer)');
        return;
    }
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
        const themEntries = unanswered.filter(e => e.speaker === 'them');
        if (themEntries.length === 0) return;
        const lastThem = themEntries[themEntries.length - 1].text;
        if (autoAnswerMode === 'question' && !themEntries.some(e => looksLikeQuestion(e.text)) && !looksLikeQuestion(lastThem)) {
            sendToRenderer('update-status', 'Listening...');
            return;
        }
        answerPending();
    }, pace.debounceMs);
}

// ── Answering ──

function trimHistory() {
    if (history.length > MAX_HISTORY_MESSAGES) history = history.slice(-MAX_HISTORY_MESSAGES);
}

async function runChat(userContent, { saveAs, role = 'text', silentPrefix = null } = {}) {
    const { providerId, model } = resolveRole(role);
    if (!isProviderReady(providerId)) {
        const label = PROVIDERS[providerId]?.label || providerId;
        sendToRenderer('new-response', `**${label} is not configured.** Add its API key on the Home screen.`);
        return null;
    }

    inflight?.abort();
    const controller = new AbortController();
    inflight = controller;

    const textForHistory = typeof userContent === 'string' ? userContent : userContent.find(p => p.type === 'text')?.text || '[image]';
    // Images are token-heavy and free vision tiers have small per-minute limits: send little history with them
    const contextHistory = role === 'vision' ? history.slice(-2) : history;
    const messages = [{ role: 'system', content: systemPrompt }, ...contextHistory, { role: 'user', content: userContent }];

    sendToRenderer('update-status', 'Generating response...');
    let isFirst = true;
    try {
        let target = { providerId, model };
        const tried = [];
        let text;
        while (true) {
            tried.push(target.providerId);
            try {
                text = await streamChat({
                    ...target,
                    messages,
                    signal: controller.signal,
                    onText: partial => {
                        if (controller.signal.aborted) return;
                        if (silentPrefix && (partial.length < silentPrefix.length + 2 || partial.startsWith(silentPrefix))) return;
                        sendToRenderer(isFirst ? 'new-response' : 'update-response', partial);
                        isFirst = false;
                    },
                });
                break;
            } catch (error) {
                // Retry once per other configured provider on rate limits / outages, but never mid-stream
                const retryable = error.status === 429 || error.status >= 500 || error.name === 'TypeError';
                const fallback = retryable && isFirst ? findFallback(role, tried) : null;
                if (!fallback || controller.signal.aborted) throw error;
                console.warn(`[FastAI] ${target.providerId} failed (${error.status || error.message}); falling back to ${fallback.providerId}`);
                sendToRenderer(
                    'update-status',
                    `${PROVIDERS[target.providerId].label.split(' (')[0]} busy, using ${PROVIDERS[fallback.providerId].label.split(' (')[0]}...`
                );
                target = fallback;
            }
        }

        if (controller.signal.aborted) return null;
        if (silentPrefix && text.startsWith(silentPrefix)) {
            sendToRenderer('update-status', 'Listening...');
            return null;
        }
        if (!text) {
            sendToRenderer('new-response', '_The model returned an empty answer. Try another model._');
            return null;
        }

        history.push({ role: 'user', content: textForHistory }, { role: 'assistant', content: text });
        trimHistory();
        saveConversationTurn(saveAs || textForHistory, text);
        sendToRenderer('update-status', 'Listening...');
        return text;
    } catch (error) {
        if (error.name === 'AbortError') return null;
        console.error('[FastAI] Chat error:', error.message);
        logTransportEvent('fast.chat.error', { error: error.message });
        sendToRenderer('new-response', `**Error:** ${error.message.slice(0, 400)}`);
        sendToRenderer('update-status', 'Error');
        return null;
    } finally {
        if (inflight === controller) inflight = null;
    }
}

function answerPending() {
    const entries = unanswered.slice();
    if (entries.length === 0) {
        // Nothing new: answer the last thing they said
        const lastThem = [...transcript].reverse().find(e => e.speaker === 'them');
        if (!lastThem) {
            sendToRenderer('update-status', 'Nothing to answer yet');
            return;
        }
        entries.push(lastThem);
    }
    unanswered = [];
    const transcriptText = formatEntries(entries);
    const content = `Live transcript since your last answer ([Them] = the other party, [You] = the user):\n${transcriptText}\n\nGive the user what to say now in response to the latest question or point from [Them].`;
    return runChat(content, { saveAs: transcriptText });
}

// ── Public API ──

async function initializeFastSession(profile, customPrompt, languageCode) {
    sendToRenderer('session-initializing', true);
    try {
        const prefs = getPreferences();
        const textRole = resolveRole('text');
        const sttRole = resolveRole('stt');
        if (!isProviderReady(textRole.providerId)) throw new Error(`Add an API key for ${PROVIDERS[textRole.providerId]?.label}`);
        if (!isProviderReady(sttRole.providerId)) throw new Error(`Add an API key for ${PROVIDERS[sttRole.providerId]?.label} (speech-to-text)`);

        systemPrompt =
            getSystemPrompt(profile, customPrompt, false) +
            '\n\nYou receive a live, speaker-labelled transcript. [Them] is the interviewer / other party, [You] is the user you are helping. Transcription may contain small errors; infer the intended words.';
        language = (languageCode || 'en-US').split('-')[0].replace('cmn', 'zh');
        pace = PACE[prefs.responsePace] || PACE.balanced;
        autoAnswerMode = ['question', 'pause', 'manual'].includes(prefs.autoAnswerMode) ? prefs.autoAnswerMode : 'question';
        history = [];
        transcript = [];
        unanswered = [];
        channelState = { them: freshChannel(), you: freshChannel() };

        initializeNewSession(profile, customPrompt);
        active = true;
        sendToRenderer('session-initializing', false);
        sendToRenderer('update-status', `Listening... (${PROVIDERS[textRole.providerId].label.split(' (')[0]} · ${textRole.model})`);
        return { success: true };
    } catch (error) {
        console.error('[FastAI] init error:', error.message);
        sendToRenderer('session-initializing', false);
        sendToRenderer('update-status', 'Error: ' + error.message);
        return { success: false, error: error.message };
    }
}

function updateLiveSettings() {
    const prefs = getPreferences();
    pace = PACE[prefs.responsePace] || PACE.balanced;
    autoAnswerMode = ['question', 'pause', 'manual'].includes(prefs.autoAnswerMode) ? prefs.autoAnswerMode : 'question';
}

async function sendFastText(text) {
    if (!active) return { success: false, error: 'No active session' };
    // Include anything said since the last answer so typed questions have context
    const pending = unanswered.length ? `Recent transcript:\n${formatEntries(unanswered)}\n\n` : '';
    unanswered = [];
    runChat(`${pending}${text}`, { saveAs: text });
    return { success: true };
}

async function sendFastImage(base64Data, prompt, { auto = false } = {}) {
    if (!active) return { success: false, error: 'No active session' };
    const { providerId, model } = resolveRole('vision');
    if (!model) return { success: false, error: `${PROVIDERS[providerId]?.label} has no vision model; pick another vision provider` };

    const autoPrompt =
        'This is an automatic periodic screenshot. If it shows a question, coding problem, test item or something the user clearly needs help with, answer it. Otherwise reply with exactly NO_QUESTION and nothing else.';
    const content = [
        { type: 'text', text: auto ? autoPrompt : prompt || 'Help me with what is on this screen.' },
        { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${base64Data}` } },
    ];
    const text = await runChat(content, {
        role: 'vision',
        saveAs: auto ? '[auto screenshot]' : '[screenshot] ' + (prompt || '').slice(0, 80),
        silentPrefix: auto ? 'NO_QUESTION' : null,
    });
    return { success: true, text, model, silent: auto && !text };
}

async function answerNow() {
    if (!active) return { success: false, error: 'No active session' };
    clearTimeout(debounceTimer);
    answerPending();
    return { success: true };
}

async function handlePushToTalk(base64Pcm24k) {
    if (!active) return { success: false, error: 'No active session' };
    const pcm24 = Buffer.from(base64Pcm24k, 'base64');
    const audio = resample24kTo16k(freshChannel(), pcm24);
    if (audio.length < MIN_SEGMENT_BYTES) return { success: false, error: 'Recording too short' };
    const { providerId, model } = resolveRole('stt');
    try {
        sendToRenderer('update-status', 'Transcribing your question...');
        const text = await transcribe({ providerId, model, pcm16k: audio, language });
        if (!text) return { success: false, error: 'Nothing heard' };
        addTranscript('you', `(asked assistant) ${text}`);
        runChat(text, { saveAs: text });
        return { success: true, text };
    } catch (error) {
        sendToRenderer('update-status', 'Transcription error: ' + error.message.slice(0, 120));
        return { success: false, error: error.message };
    }
}

function closeFastSession() {
    active = false;
    clearTimeout(debounceTimer);
    inflight?.abort();
    inflight = null;
    const { sessionId } = getCurrentSessionData();
    if (sessionId && transcript.length) saveSession(sessionId, { transcript });
    const closedSessionId = sessionId;
    channelState = {};
    unanswered = [];
    return closedSessionId;
}

function isFastActive() {
    return active;
}

module.exports = {
    initializeFastSession,
    processAudio,
    sendFastText,
    sendFastImage,
    answerNow,
    handlePushToTalk,
    closeFastSession,
    isFastActive,
    updateLiveSettings,
    looksLikeQuestion,
};
