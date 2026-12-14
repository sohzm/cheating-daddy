// Unified chat / vision / speech-to-text provider layer.
// Every provider except Anthropic speaks the OpenAI-compatible API, so one
// streaming client covers Groq, Cerebras, OpenRouter, Gemini, Mistral,
// OpenAI, Ollama and any custom endpoint.

const { getCredentials, getPreferences } = require('../storage');

const PROVIDERS = {
    groq: {
        label: 'Groq (free, fastest)',
        baseUrl: 'https://api.groq.com/openai/v1',
        keyUrl: 'https://console.groq.com/keys',
        free: true,
        textModel: 'openai/gpt-oss-120b',
        visionModel: 'qwen/qwen3.8-27b',
        sttModel: 'whisper-large-v3-turbo',
    },
    cerebras: {
        label: 'Cerebras (free, very fast)',
        baseUrl: 'https://api.cerebras.ai/v1',
        keyUrl: 'https://cloud.cerebras.ai/',
        free: true,
        textModel: 'gpt-oss-120b',
        visionModel: '',
    },
    openrouter: {
        label: 'OpenRouter (free models)',
        baseUrl: 'https://openrouter.ai/api/v1',
        keyUrl: 'https://openrouter.ai/keys',
        free: true,
        textModel: 'meta-llama/llama-3.3-70b-instruct:free',
        visionModel: 'google/gemma-3-27b-it:free',
    },
    gemini: {
        label: 'Google Gemini API (free tier)',
        baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
        keyUrl: 'https://aistudio.google.com/apikey',
        free: true,
        textModel: 'gemini-flash-lite-latest',
        visionModel: 'gemini-flash-lite-latest',
    },
    mistral: {
        label: 'Mistral (free experiment tier)',
        baseUrl: 'https://api.mistral.ai/v1',
        keyUrl: 'https://console.mistral.ai/api-keys',
        free: true,
        textModel: 'mistral-small-latest',
        visionModel: 'mistral-small-latest',
    },
    openai: {
        label: 'OpenAI',
        baseUrl: 'https://api.openai.com/v1',
        keyUrl: 'https://platform.openai.com/api-keys',
        textModel: 'gpt-4.1-mini',
        visionModel: 'gpt-4.1-mini',
        sttModel: 'whisper-1',
    },
    anthropic: {
        label: 'Anthropic Claude',
        baseUrl: 'https://api.anthropic.com/v1',
        keyUrl: 'https://console.anthropic.com/settings/keys',
        textModel: 'claude-haiku-5-5',
        visionModel: 'claude-haiku-5-5',
    },
    ollama: {
        label: 'Ollama (local, no key)',
        baseUrl: 'http://127.0.0.1:11434/v1',
        keyUrl: 'https://ollama.com/download',
        noKey: true,
        textModel: 'llama3.2',
        visionModel: 'llama3.2-vision',
    },
    deepgram: {
        label: 'Deepgram (speech only, free credit)',
        baseUrl: 'https://api.deepgram.com/v1',
        keyUrl: 'https://console.deepgram.com/signup',
        sttOnly: true,
        textModel: '',
        visionModel: '',
        sttModel: 'nova-3',
    },
    custom: {
        label: 'Custom OpenAI-compatible',
        baseUrl: '',
        textModel: '',
        visionModel: '',
        sttModel: 'whisper-1',
    },
};

const STT_PROVIDERS = ['groq', 'deepgram', 'openai', 'custom'];

const EMBEDDING_PROVIDERS = {
    gemini: 'gemini-embedding-001',
    openai: 'text-embedding-3-small',
    ollama: 'nomic-embed-text',
    custom: 'text-embedding-3-small',
};

function usage() {
    return require('./usage');
}

function messageChars(messages) {
    return messages.reduce(
        (n, m) =>
            n + (typeof m.content === 'string' ? m.content.length : m.content.reduce((k, part) => k + (part.text ? part.text.length : 1000), 0)),
        0
    );
}

function getProviderKey(providerId) {
    const creds = getCredentials();
    const keys = creds.providerKeys || {};
    let raw = keys[providerId] || '';
    // Backwards compatibility with the original single-key fields
    if (!raw && providerId === 'groq') raw = creds.groqApiKey || '';
    if (!raw && providerId === 'gemini') raw = creds.apiKey || '';
    if (!raw && providerId === 'openai') raw = creds.openaiKey || '';
    // Key pools: several keys separated by commas/spaces rotate on rate limits
    const pool = raw.split(/[\s,;]+/).filter(Boolean);
    if (pool.length === 0) return '';
    return pool[(keyCursor[providerId] || 0) % pool.length];
}

const keyCursor = {};

function getKeyPoolSize(providerId) {
    const creds = getCredentials();
    const raw = (creds.providerKeys || {})[providerId] || '';
    return Math.max(1, raw.split(/[\s,;]+/).filter(Boolean).length);
}

function rotateKey(providerId) {
    keyCursor[providerId] = (keyCursor[providerId] || 0) + 1;
}

function getBaseUrl(providerId) {
    if (providerId === 'custom') {
        return (getPreferences().customBaseUrl || '').replace(/\/+$/, '');
    }
    if (providerId === 'ollama') {
        const override = getPreferences().ollamaBaseUrl;
        if (override) return override.replace(/\/+$/, '');
    }
    return PROVIDERS[providerId]?.baseUrl || '';
}

function isProviderReady(providerId) {
    const provider = PROVIDERS[providerId];
    if (!provider) return false;
    if (!getBaseUrl(providerId)) return false;
    return provider.noKey || providerId === 'custom' || !!getProviderKey(providerId);
}

// Resolve the active { provider, model } for a role: 'text' | 'vision' | 'stt'
function resolveRole(role) {
    const prefs = getPreferences();
    const providerId = prefs[`${role}Provider`] || 'groq';
    const provider = PROVIDERS[providerId] || PROVIDERS.groq;
    const fallbackModel = role === 'stt' ? provider.sttModel : role === 'vision' ? provider.visionModel : provider.textModel;
    const model = (prefs[`${role}Model`] || '').trim() || fallbackModel || '';
    return { providerId, model };
}

function stripThinking(text) {
    if ('<think>'.startsWith(text.trimStart())) return '';
    return text.replace(/<think>[\s\S]*?(?:<\/think>|$)/gi, '').trim();
}

function extraParams(providerId, model) {
    if (providerId === 'groq') {
        if (model.startsWith('openai/gpt-oss-')) return { include_reasoning: false, reasoning_effort: 'low' };
        if (model.includes('qwen3')) return { reasoning_format: 'hidden', reasoning_effort: 'none' };
    }
    if (providerId === 'cerebras' && model.startsWith('gpt-oss')) {
        return { reasoning_effort: 'low' };
    }
    return {};
}

async function readSse(response, onEvent) {
    const decoder = new TextDecoder();
    let pending = '';
    const handle = line => {
        const trimmed = line.trim();
        if (!trimmed.startsWith('data:')) return;
        const data = trimmed.slice(5).trim();
        if (!data || data === '[DONE]') return;
        try {
            onEvent(JSON.parse(data));
        } catch {
            // ignore keep-alive / partial frames
        }
    };
    for await (const chunk of response.body) {
        pending += decoder.decode(chunk, { stream: true });
        const lines = pending.split('\n');
        pending = lines.pop() || '';
        lines.forEach(handle);
    }
    // The last event may arrive without a trailing newline (Gemini does this): without this the answer's end is lost
    pending += decoder.decode();
    pending.split('\n').forEach(handle);
}

function toAnthropicContent(content) {
    if (typeof content === 'string') return content;
    return content.map(part => {
        if (part.type === 'image_url') {
            const match = /^data:([^;]+);base64,(.*)$/.exec(part.image_url.url);
            return { type: 'image', source: { type: 'base64', media_type: match[1], data: match[2] } };
        }
        return { type: 'text', text: part.text };
    });
}

async function streamAnthropic({ apiKey, model, messages, maxTokens, onText, signal }) {
    const system = messages
        .filter(m => m.role === 'system')
        .map(m => m.content)
        .join('\n\n');
    const chat = messages.filter(m => m.role !== 'system').map(m => ({ role: m.role, content: toAnthropicContent(m.content) }));

    const response = await fetch(`${getBaseUrl('anthropic')}/messages`, {
        method: 'POST',
        signal,
        headers: {
            'x-api-key': apiKey,
            'anthropic-version': '2023-06-01',
            'content-type': 'application/json',
        },
        body: JSON.stringify({ model, max_tokens: maxTokens, system, messages: chat, stream: true }),
    });
    if (!response.ok || !response.body) {
        throw httpError(`Anthropic HTTP ${response.status}: ${(await response.text()).slice(0, 300)}`, response.status);
    }

    let fullText = '';
    await readSse(response, event => {
        if (event.type === 'content_block_delta' && event.delta?.type === 'text_delta') {
            fullText += event.delta.text;
            onText?.(fullText);
        }
    });
    return fullText;
}

function httpError(message, status) {
    const error = new Error(message);
    error.status = status;
    return error;
}

// Free providers to try, in order, when the chosen one is rate-limited or down
const FALLBACK_ORDER = ['groq', 'cerebras', 'gemini', 'openrouter', 'mistral', 'openai', 'anthropic'];

/** Next ready provider (with a model for this role) other than the ones already tried. */
function findFallback(role, triedIds) {
    for (const id of FALLBACK_ORDER) {
        if (triedIds.includes(id) || !isProviderReady(id)) continue;
        const model = role === 'vision' ? PROVIDERS[id].visionModel : PROVIDERS[id].textModel;
        if (model) return { providerId: id, model };
    }
    return null;
}

/**
 * Stream a chat completion. messages use OpenAI format (content may be a
 * string or an array of {type:'text'|'image_url'} parts).
 * Returns the final cleaned text.
 */
async function streamChat(options) {
    // Rotate through a key pool on 429 before giving up on this provider
    const attempts = getKeyPoolSize(options.providerId);
    const started = Date.now();
    for (let attempt = 1; ; attempt++) {
        try {
            const text = await streamChatOnce(options);
            usage().recordChat(options.providerId, options.model, messageChars(options.messages), text.length, Date.now() - started);
            return text;
        } catch (error) {
            if (error.status !== 429 || attempt >= attempts) {
                if (error.name !== 'AbortError') usage().recordError(options.providerId, options.model);
                throw error;
            }
            rotateKey(options.providerId);
        }
    }
}

async function streamChatOnce({ providerId, model, messages, onText, maxTokens = 4096, temperature = 0.6, signal }) {
    const provider = PROVIDERS[providerId];
    if (!provider) throw new Error(`Unknown provider: ${providerId}`);
    if (!model) throw new Error(`No model configured for ${provider.label}`);

    const apiKey = getProviderKey(providerId);
    if (!provider.noKey && providerId !== 'custom' && !apiKey) {
        throw new Error(`Missing API key for ${provider.label}`);
    }

    const emit = text => {
        const clean = stripThinking(text);
        if (clean) onText?.(clean);
    };

    if (providerId === 'anthropic') {
        const text = await streamAnthropic({ apiKey, model, messages, maxTokens, onText: emit, signal });
        return stripThinking(text);
    }

    const headers = { 'Content-Type': 'application/json' };
    if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
    if (providerId === 'openrouter') {
        headers['X-Title'] = 'Desktop Assistant';
    }

    const tokenField = providerId === 'openai' ? 'max_completion_tokens' : 'max_tokens';
    const response = await fetch(`${getBaseUrl(providerId)}/chat/completions`, {
        method: 'POST',
        signal,
        headers,
        body: JSON.stringify({
            model,
            messages,
            stream: true,
            temperature,
            [tokenField]: maxTokens,
            ...extraParams(providerId, model),
        }),
    });

    if (!response.ok || !response.body) {
        const body = (await response.text()).slice(0, 400);
        const hint = response.status === 429 ? ' (free-tier rate limit reached; wait a moment or switch provider)' : '';
        throw httpError(`${provider.label} HTTP ${response.status}${hint}: ${body}`, response.status);
    }

    let fullText = '';
    await readSse(response, event => {
        const token = event.choices?.[0]?.delta?.content || '';
        if (token) {
            fullText += token;
            emit(fullText);
        }
    });
    return stripThinking(fullText);
}

function createWavBuffer(pcm16Buffer, sampleRate = 16000) {
    const header = Buffer.alloc(44);
    header.write('RIFF', 0);
    header.writeUInt32LE(36 + pcm16Buffer.length, 4);
    header.write('WAVE', 8);
    header.write('fmt ', 12);
    header.writeUInt32LE(16, 16);
    header.writeUInt16LE(1, 20);
    header.writeUInt16LE(1, 22);
    header.writeUInt32LE(sampleRate, 24);
    header.writeUInt32LE(sampleRate * 2, 28);
    header.writeUInt16LE(2, 32);
    header.writeUInt16LE(16, 34);
    header.write('data', 36);
    header.writeUInt32LE(pcm16Buffer.length, 40);
    return Buffer.concat([header, pcm16Buffer]);
}

/** Transcribe 16 kHz mono PCM16 audio with an OpenAI-compatible /audio/transcriptions endpoint. */
async function transcribe(options) {
    const started = Date.now();
    const text = await transcribeOnce(options);
    usage().recordAudio(options.providerId, options.model, options.pcm16k.length / 32000, Date.now() - started);
    return text;
}

async function transcribeDeepgram({ model, pcm16k, language }) {
    const params = new URLSearchParams({ model: model || 'nova-3', smart_format: 'true', punctuate: 'true' });
    if (language) params.set('language', language);
    else params.set('detect_language', 'true');
    const response = await fetch(`${getBaseUrl('deepgram')}/listen?${params}`, {
        method: 'POST',
        headers: { Authorization: `Token ${getProviderKey('deepgram')}`, 'Content-Type': 'audio/wav' },
        body: createWavBuffer(pcm16k),
    });
    if (!response.ok) throw httpError(`Deepgram HTTP ${response.status}: ${(await response.text()).slice(0, 300)}`, response.status);
    const json = await response.json();
    return (json.results?.channels?.[0]?.alternatives?.[0]?.transcript || '').trim();
}

async function transcribeOnce({ providerId, model, pcm16k, language, prompt }) {
    const provider = PROVIDERS[providerId];
    if (!STT_PROVIDERS.includes(providerId)) throw new Error(`${provider?.label || providerId} does not offer speech-to-text`);
    if (providerId === 'deepgram') return transcribeDeepgram({ model, pcm16k, language });

    const apiKey = getProviderKey(providerId);
    const form = new FormData();
    form.append('file', new Blob([createWavBuffer(pcm16k)], { type: 'audio/wav' }), 'speech.wav');
    form.append('model', model || provider.sttModel);
    form.append('response_format', 'json');
    form.append('temperature', '0');
    if (language) form.append('language', language);
    if (prompt) form.append('prompt', prompt.slice(-800));

    const headers = {};
    if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

    const response = await fetch(`${getBaseUrl(providerId)}/audio/transcriptions`, { method: 'POST', headers, body: form });
    if (!response.ok) {
        const hint = response.status === 429 ? ' (free-tier rate limit reached)' : '';
        throw new Error(`STT HTTP ${response.status}${hint}: ${(await response.text()).slice(0, 300)}`);
    }
    const result = await response.json();
    return (result.text || '').trim();
}

/** Embed texts with the configured embeddings provider. Returns null when set to local keyword search. */
async function embed(texts) {
    const prefs = getPreferences();
    const providerId = prefs.embeddingProvider || 'local';
    if (providerId === 'local' || !EMBEDDING_PROVIDERS[providerId]) return null;
    if (!isProviderReady(providerId)) throw new Error(`Embeddings provider ${PROVIDERS[providerId].label} is not configured`);
    const model = (prefs.embeddingModel || '').trim() || EMBEDDING_PROVIDERS[providerId];
    const headers = { 'Content-Type': 'application/json' };
    const apiKey = getProviderKey(providerId);
    if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
    const vectors = [];
    // Small batches keep free tiers happy
    for (let i = 0; i < texts.length; i += 32) {
        const batch = texts.slice(i, i + 32);
        const response = await fetch(`${getBaseUrl(providerId)}/embeddings`, {
            method: 'POST',
            headers,
            body: JSON.stringify({ model, input: batch }),
        });
        if (!response.ok) throw httpError(`Embeddings HTTP ${response.status}: ${(await response.text()).slice(0, 200)}`, response.status);
        const json = await response.json();
        for (const item of json.data) vectors.push(item.embedding);
    }
    usage().recordChat(providerId, model, texts.join('').length, 0, 0);
    return { model: `${providerId}/${model}`, vectors };
}

async function listModels(providerId) {
    const provider = PROVIDERS[providerId];
    if (!provider) throw new Error(`Unknown provider: ${providerId}`);
    const apiKey = getProviderKey(providerId);
    const headers = {};
    if (providerId === 'anthropic') {
        headers['x-api-key'] = apiKey;
        headers['anthropic-version'] = '2023-06-01';
    } else if (apiKey) {
        headers.Authorization = `Bearer ${apiKey}`;
    }
    const response = await fetch(`${getBaseUrl(providerId)}/models`, { headers });
    if (!response.ok) throw new Error(`HTTP ${response.status}: ${(await response.text()).slice(0, 200)}`);
    const json = await response.json();
    const items = json.data || json.models || [];
    return items
        .map(m => (typeof m === 'string' ? m : m.id || m.name || ''))
        .map(id => id.replace(/^models\//, ''))
        .filter(Boolean)
        .sort();
}

function getProviderCatalog() {
    return Object.entries(PROVIDERS).map(([id, p]) => ({
        id,
        label: p.label,
        keyUrl: p.keyUrl || '',
        free: !!p.free,
        noKey: !!p.noKey,
        textModel: p.textModel,
        visionModel: p.visionModel,
        sttModel: p.sttModel || '',
        supportsStt: STT_PROVIDERS.includes(id),
        sttOnly: !!p.sttOnly,
        supportsEmbeddings: !!EMBEDDING_PROVIDERS[id],
    }));
}

module.exports = {
    PROVIDERS,
    STT_PROVIDERS,
    getProviderKey,
    isProviderReady,
    resolveRole,
    findFallback,
    streamChat,
    transcribe,
    embed,
    listModels,
    getProviderCatalog,
    stripThinking,
};
