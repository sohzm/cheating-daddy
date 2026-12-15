// Fast mode: free cloud pipeline that replaces Gemini Live.
//   system audio ("Them") + microphone ("You")
//     -> per-channel adaptive VAD -> speech-to-text (Groq Whisper free tier by default)
//     -> speaker-labelled transcript -> question detection (keywords or an AI judge)
//     -> a queue of "requests" answered one at a time by any chat provider.

const { getPreferences, saveSession } = require('../storage');
const { getSystemPrompt } = require('./prompts');
const { resolveRole, isProviderReady, streamChat, transcribe, findFallback, PROVIDERS } = require('./providers');
const { sendToRenderer, initializeNewSession, saveConversationTurn, getCurrentSessionData } = require('./gemini');
const { logTransportEvent } = require('./transportLogger');

const PACE = {
    instant: { silenceFrames: 4, debounceMs: 0 },
    fast: { silenceFrames: 6, debounceMs: 150 },
    balanced: { silenceFrames: 9, debounceMs: 600 },
    relaxed: { silenceFrames: 13, debounceMs: 1500 },
};

const CHANNELS = {
    them: { label: 'Them', energyThreshold: 0.008 },
    you: { label: 'You', energyThreshold: 0.012 },
};

const AUTO_MODES = ['smart', 'question', 'pause', 'manual'];
const MIN_SEGMENT_BYTES = 16000 * 2 * 0.4; // 0.4 s of 16 kHz PCM16
const MAX_SEGMENT_BYTES = 16000 * 2 * 25; // force a cut after 25 s of speech
const PREROLL_FRAMES = 4; // ~400 ms kept before speech onset so first words are not clipped
const MAX_HISTORY_MESSAGES = 16;
const MAX_REQUESTS = 200;
const FOLLOWUP_MARKER = '>>>';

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

// Profile intelligence router: how to answer each kind of question
const CATEGORY_GUIDANCE = {
    behavioral:
        "Behavioral question: answer from the user's real resume and experience with one concrete example (situation, action, measurable result).",
    coding: 'Coding question: give the approach in 2-4 bullets, time/space complexity, then complete working code.',
    system_design:
        'System design question: requirements, core components, data flow, scaling and trade-offs as short bullets. Add a ```mermaid diagram if it helps.',
    technical: 'Technical question: explain concisely and correctly, with one short example.',
    negotiation:
        'Negotiation / salary question: give the exact words to say. Anchor high with a justified range, never give the first number if avoidable, ask about the full package.',
    general: '',
};

let active = false;
let paused = false;
let profile = 'interview';
let baseSystemPrompt = '';
let language = 'en';
let pace = PACE.balanced;
let autoAnswerMode = 'smart';
let history = []; // chat messages exchanged with the model
let rollingSummary = ''; // summary of history that fell out of the window
let summarizing = false;
let transcript = []; // { speaker, text, timestamp }
let unanswered = []; // transcript entries not yet turned into a request
let debounceTimer = null;
let channelState = {};
let lastSttMs = 0;

let requests = [];
let queue = []; // request ids waiting to be answered
let processing = null; // { id, controller }
let requestCounter = 0;

function freshChannel() {
    return {
        speaking: false,
        buffers: [],
        bytes: 0,
        preroll: [],
        speechFrames: 0,
        silenceFrames: 0,
        noise: 0.003,
        remainder: Buffer.alloc(0),
        queue: Promise.resolve(),
    };
}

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

/** Speech that is never worth an answer: one or two words, the same word repeated, or a bare greeting/thanks. */
function isNoise(text) {
    const t = String(text || '')
        .toLowerCase()
        .replace(/[^\p{L}\p{N}\s?]/gu, ' ')
        .trim();
    if (!t) return true;
    const words = t.replace(/\?/g, ' ').split(/\s+/).filter(Boolean);
    if (new Set(words).size <= 2 && !t.includes('?')) return true;
    return /^(hi|hello|hey|thanks?|thank you|ok(ay)?|good|great|perfect|right|yes|no|bye|здравейте|здрасти|благодаря|мерси|добре|супер|чао)( [a-zа-я]+){0,3}$/u.test(
        t
    );
}

function guessCategory(text) {
    const t = text.toLowerCase();
    if (/(salary|compensation|offer|expectations|package|equity|notice period|negotiat)/.test(t)) return 'negotiation';
    if (/(design a|system design|scale|architecture|rate limiter|distributed|load balanc)/.test(t)) return 'system_design';
    if (/(write a function|algorithm|complexity|leetcode|array|linked list|binary|code|implement|reverse|sort)/.test(t)) return 'coding';
    if (/(tell me about a time|describe a situation|conflict|challenge|weakness|strength|yourself|why do you want|failure|proud)/.test(t))
        return 'behavioral';
    return 'general';
}

function formatEntries(entries) {
    return entries.map(e => `[${CHANNELS[e.speaker]?.label || e.speaker}]: ${e.text}`).join('\n');
}

function recentTranscript(minutes = 3, maxEntries = 40) {
    const since = Date.now() - minutes * 60000;
    return transcript.filter(e => e.timestamp >= since).slice(-maxEntries);
}

function persistTranscript() {
    const { sessionId } = getCurrentSessionData();
    if (sessionId) saveSession(sessionId, { transcript });
}

// ── Coach nudge: remind the user to ask a question when they have not asked one for a while ──
const NUDGE_AFTER_MS = 5 * 60 * 1000;
const NO_NUDGE_PROFILES = new Set(['coding', 'exam', 'lecture', 'seminar', 'presentation']);
let lastUserQuestionAt = 0;
let nudgeTimer = null;

function checkNudge() {
    if (!active || paused || getPreferences().coachNudges === false || NO_NUDGE_PROFILES.has(profile)) return;
    const now = Date.now();
    const mine = transcript.filter(e => e.speaker === 'you' && now - e.timestamp < NUDGE_AFTER_MS);
    // Without the user's own voice in the transcript (mic off) we cannot know whether they asked anything
    if (!mine.length || now - lastUserQuestionAt < NUDGE_AFTER_MS) return;
    const lastAsk = [...requests]
        .reverse()
        .map(r => /\*{0,2}Ask:\*{0,2}\s*(.+)/i.exec(r.answer || '')?.[1])
        .find(Boolean);
    lastUserQuestionAt = now; // at most one nudge per 5 minutes
    sendToRenderer('coach-nudge', { text: "You haven't asked a question for 5 minutes.", suggestion: (lastAsk || '').replace(/\*+/g, '').trim() });
}

function addTranscript(speaker, text) {
    const entry = { speaker, text, timestamp: Date.now() };
    if (speaker === 'you' && looksLikeQuestion(text)) lastUserQuestionAt = entry.timestamp;
    transcript.push(entry);
    sendToRenderer('transcript-update', entry);
    persistTranscript();
    return entry;
}

function status(text) {
    sendToRenderer('update-status', text);
}

function providerName(id) {
    return (PROVIDERS[id]?.label || id).split(' (')[0];
}

// ── System prompt ──

function buildSystemPrompt() {
    const prefs = getPreferences();
    let prompt =
        baseSystemPrompt +
        '\n\nYou receive a live, speaker-labelled transcript. [Them] is the interviewer / other party, [You] is the user you are helping. Transcription may contain small errors; infer the intended words.';
    if (rollingSummary) prompt += `\n\nEarlier in this conversation (summary):\n${rollingSummary}`;
    if (prefs.suggestFollowups !== false) {
        prompt += `\n\nAfter your answer, on a new final line, write "${FOLLOWUP_MARKER} " followed by up to 3 very short follow-up actions the user may want next (for example: Give an example | Show the code | Shorter), separated by " | ". Never mention this line.`;
    }
    return prompt;
}

/** Splits "answer\n>>> a | b | c" into the visible answer and the follow-up chips. */
function splitFollowups(text) {
    // Models sometimes put the marker on the same line as the answer
    const index = text.lastIndexOf(FOLLOWUP_MARKER);
    if (index === -1) {
        // Hide a marker that is still being streamed
        const partial = text.match(/\n>{1,3}[^\n]*$/);
        return { answer: partial ? text.slice(0, partial.index).trimEnd() : text, followups: [] };
    }
    const followups = text
        .slice(index + FOLLOWUP_MARKER.length)
        .split('|')
        .map(s => s.trim().replace(/^[-*]\s*/, ''))
        .filter(s => s && s.length < 60)
        .slice(0, 3);
    return { answer: text.slice(0, index).trimEnd(), followups };
}

// ── Requests ──

function publicRequest(r) {
    return {
        id: r.id,
        question: r.question,
        kind: r.kind,
        state: r.state,
        answer: r.answer,
        followups: r.followups,
        parentId: r.parentId,
        category: r.category,
        createdAt: r.createdAt,
        latency: r.latency,
        unsupported: r.unsupported || [],
    };
}

function emitRequest(r) {
    sendToRenderer('request-update', publicRequest(r));
}

function createRequest({ question, kind, content, role = 'text', category, parentId = null, saveAs, silentPrefix = null, autoState }) {
    if (requests.length >= MAX_REQUESTS) {
        status('Request limit reached for this session; start a new session to keep going');
        return null;
    }
    const request = {
        id: `r${++requestCounter}`,
        question,
        kind,
        content,
        role,
        category: category || guessCategory(question),
        parentId,
        saveAs: saveAs || question,
        silentPrefix,
        state: autoState || 'waiting',
        answer: '',
        followups: [],
        createdAt: Date.now(),
        latency: {},
    };
    requests.push(request);
    emitRequest(request);
    return request;
}

function enqueue(request, { priority = false } = {}) {
    if (!request) return;
    request.state = 'waiting';
    queue = queue.filter(id => id !== request.id);
    if (priority) queue.unshift(request.id);
    else queue.push(request.id);
    emitRequest(request);
    processQueue();
}

function blockedByPause(request) {
    return paused && (request.kind === 'auto' || request.kind === 'manual');
}

async function processQueue() {
    if (processing || !active) return;
    const nextIndex = queue.findIndex(id => {
        const r = requests.find(x => x.id === id);
        return r && !blockedByPause(r);
    });
    if (nextIndex === -1) return;
    const [id] = queue.splice(nextIndex, 1);
    const request = requests.find(r => r.id === id);
    const controller = new AbortController();
    processing = { id, controller };
    try {
        await answerRequest(request, controller);
    } finally {
        processing = null;
        processQueue();
    }
}

async function answerRequest(request, controller) {
    const prefs = getPreferences();
    const { providerId, model } = resolveRole(request.role);
    if (!isProviderReady(providerId)) {
        request.state = 'incomplete';
        request.answer = `**${providerName(providerId)} is not configured.** Add its API key on the Home screen.`;
        emitRequest(request);
        sendToRenderer('new-response', request.answer);
        return;
    }

    const guidance = request.role === 'text' ? CATEGORY_GUIDANCE[request.category] || '' : '';
    const userContent = typeof request.content === 'string' && guidance ? `${request.content}\n\n(${guidance})` : request.content;
    // Images are token-heavy and free vision tiers have small per-minute limits: send little history with them
    const contextHistory = request.role === 'vision' ? history.slice(-2) : history;
    const messages = [{ role: 'system', content: buildSystemPrompt() }, ...contextHistory, { role: 'user', content: userContent }];

    request.state = 'generating';
    request.answer = '';
    emitRequest(request);
    status('Generating response...');

    const started = Date.now();
    let isFirst = true;
    let lastEmit = 0;
    const onText = partial => {
        if (controller.signal.aborted) return;
        if (request.silentPrefix && (partial.length < request.silentPrefix.length + 2 || partial.startsWith(request.silentPrefix))) return;
        const { answer } = splitFollowups(partial);
        if (!answer) return;
        if (isFirst) request.latency.firstTokenMs = Date.now() - started;
        request.answer = answer;
        sendToRenderer(isFirst ? 'new-response' : 'update-response', answer);
        isFirst = false;
        if (Date.now() - lastEmit > 120) {
            lastEmit = Date.now();
            emitRequest(request);
        }
    };

    let target = { providerId, model };
    const tried = [];
    let text;
    try {
        while (true) {
            tried.push(target.providerId);
            try {
                text = await streamChat({
                    ...target,
                    messages,
                    signal: controller.signal,
                    onText,
                    maxTokens: prefs.answerLength === 'long' ? 4096 : 2048,
                });
                break;
            } catch (error) {
                // Retry with another configured provider on rate limits / outages, but never mid-stream
                const retryable = error.status === 429 || error.status >= 500 || error.name === 'TypeError';
                const fallback = retryable && isFirst ? findFallback(request.role, tried) : null;
                if (!fallback || controller.signal.aborted) throw error;
                console.warn(`[FastAI] ${target.providerId} failed (${error.status || error.message}); falling back to ${fallback.providerId}`);
                status(`${providerName(target.providerId)} busy, using ${providerName(fallback.providerId)}...`);
                target = fallback;
            }
        }
    } catch (error) {
        if (error.name === 'AbortError') {
            request.state = request.answer ? 'incomplete' : 'to_answer';
            emitRequest(request);
            return;
        }
        console.error('[FastAI] Chat error:', error.message);
        logTransportEvent('fast.chat.error', { error: error.message });
        request.state = 'incomplete';
        if (!request.answer) request.answer = `**Error:** ${error.message.slice(0, 400)}`;
        emitRequest(request);
        sendToRenderer(isFirst ? 'new-response' : 'update-response', request.answer);
        status('Error');
        return;
    }

    request.latency.totalMs = Date.now() - started;
    request.latency.provider = `${providerName(target.providerId)} · ${target.model}`;

    if (request.silentPrefix && text.startsWith(request.silentPrefix)) {
        // Auto screenshot without a question: drop it silently
        requests = requests.filter(r => r.id !== request.id);
        sendToRenderer('request-removed', request.id);
        status('Listening...');
        return;
    }

    const { answer, followups } = splitFollowups(text || '');
    if (!answer) {
        request.state = 'incomplete';
        request.answer = '_The model returned an empty answer. Try another model._';
        emitRequest(request);
        sendToRenderer(isFirst ? 'new-response' : 'update-response', request.answer);
        return;
    }

    request.answer = answer;
    request.followups = followups;
    request.state = 'answered';
    if (getPreferences().claimCheck !== false && request.role === 'text') {
        try {
            const context = typeof request.content === 'string' ? request.content : request.question;
            request.unsupported = require('./grounding').unsupportedClaims(answer, `${context}\n${request.question}`);
        } catch (error) {
            console.warn('[FastAI] claim check failed:', error.message);
        }
    }
    emitRequest(request);
    sendToRenderer(isFirst ? 'new-response' : 'update-response', answer);
    sendToRenderer('latency-trace', { requestId: request.id, sttMs: request.latency.sttMs, judgeMs: request.latency.judgeMs, ...request.latency });

    const historyText = typeof request.content === 'string' ? request.content : request.question;
    history.push({ role: 'user', content: historyText }, { role: 'assistant', content: answer });
    compactHistory();
    saveConversationTurn(request.saveAs, answer);
    status(paused ? 'Paused (transcript running)' : 'Listening...');
}

// ── Rolling memory: summarize what falls out of the history window ──

function fastModelFor(providerId) {
    const prefs = getPreferences();
    if (prefs.judgeModel) return { providerId, model: prefs.judgeModel };
    if (providerId === 'groq') return { providerId, model: 'openai/gpt-oss-20b' };
    if (providerId === 'gemini') return { providerId, model: 'gemini-flash-lite-latest' };
    return resolveRole('text');
}

function compactHistory() {
    if (history.length <= MAX_HISTORY_MESSAGES || summarizing) return;
    const old = history.slice(0, 8);
    history = history.slice(8);
    summarizing = true;
    const target = fastModelFor(resolveRole('text').providerId);
    const text = old
        .map(m => `${m.role === 'user' ? 'Context' : 'Suggested answer'}: ${typeof m.content === 'string' ? m.content : '[image]'}`)
        .join('\n');
    streamChat({
        ...target,
        maxTokens: 400,
        temperature: 0.2,
        messages: [
            {
                role: 'user',
                content: `Update this running summary of a live conversation. Keep names, numbers, decisions, questions already answered and what the user said about themselves. Max 150 words.\n\nCurrent summary:\n${rollingSummary || '(none)'}\n\nNew part:\n${text}`,
            },
        ],
    })
        .then(summary => {
            if (summary) rollingSummary = summary;
        })
        .catch(error => console.warn('[FastAI] summary failed:', error.message))
        .finally(() => (summarizing = false));
}

// ── Audio intake ──

function processAudio(speaker, monoChunk24k) {
    if (!active) return;
    const state = channelState[speaker];
    if (!state) return;

    const pcm = resample24kTo16k(state, monoChunk24k);
    if (!pcm.length) return;

    // Adaptive threshold: stays above the room / fan noise floor
    const level = rms(pcm);
    const threshold = Math.max(CHANNELS[speaker].energyThreshold, state.noise * 2.5);
    const voiced = level > threshold;
    if (!voiced && !state.speaking) state.noise = state.noise * 0.95 + level * 0.05;

    if (voiced) {
        state.speechFrames += 1;
        state.silenceFrames = 0;
        if (!state.speaking && state.speechFrames >= 2) {
            state.speaking = true;
            state.buffers = state.preroll;
            state.bytes = state.preroll.reduce((n, b) => n + b.length, 0);
            state.preroll = [];
            if (speaker === 'them') status('Listening... (speech)');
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

function sttLanguage() {
    return getPreferences().sttLanguageMode === 'auto' ? undefined : language;
}

async function handleSegment(speaker, audio) {
    if (!active || audio.length < MIN_SEGMENT_BYTES) return;

    const { providerId, model } = resolveRole('stt');
    let text = '';
    const started = Date.now();
    try {
        if (speaker === 'them') status('Transcribing...');
        const recent = transcript
            .slice(-4)
            .map(e => e.text)
            .join(' ');
        text = await transcribe({ providerId, model, pcm16k: audio, language: sttLanguage(), prompt: recent });
    } catch (error) {
        console.error('[FastAI] STT error:', error.message);
        logTransportEvent('fast.stt.error', { error: error.message });
        status('Transcription error: ' + error.message.slice(0, 120));
        return;
    }
    lastSttMs = Date.now() - started;

    if (!text || text.length < 2 || HALLUCINATIONS.has(text.toLowerCase())) {
        status(paused ? 'Paused (transcript running)' : 'Listening...');
        return;
    }

    const entry = addTranscript(speaker, text);
    unanswered.push(entry);
    logTransportEvent('fast.stt.segment', { speaker, text });

    if (speaker === 'them' && !paused) scheduleAutoAnswer();
    else status(paused ? 'Paused (transcript running)' : 'Listening...');
}

function scheduleAutoAnswer(extraDelay = 0, retriesLeft = 1) {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => detectRequest(retriesLeft), pace.debounceMs + extraDelay);
}

async function judgeWithAi(themEntries) {
    const target = fastModelFor(resolveRole('text').providerId);
    const context = formatEntries(recentTranscript(3, 14));
    const latest = formatEntries(themEntries);
    const started = Date.now();
    const raw = await streamChat({
        ...target,
        maxTokens: 300,
        temperature: 0,
        messages: [
            {
                role: 'system',
                content:
                    'You decide whether the latest speech from [Them] in a live call contains a question or task that [You] (the user) should answer now. Ignore small talk, rhetorical asides, statements, questions aimed at someone else, and things already answered. Also answer false for: noise or garbled fragments (a lone word or name, repeated words, unclear audio); greetings and thanks; sound or microphone checks; and procedural instructions from an automated or AI interviewer that need an action rather than an answer ("please read the words on your screen", "finish the next step", "click continue", "we will now begin"). A practice or warm-up question that asks for an answer (e.g. "say your name and the role") is a question. If [Them] is clearly mid-thought (announced a list or scenario and has not asked yet), set incomplete to true. Reply with JSON only: {"answer": boolean, "incomplete": boolean, "question": "the question rewritten clearly, merging back-to-back questions", "category": "behavioral|coding|system_design|technical|negotiation|general"}',
            },
            { role: 'user', content: `Recent conversation:\n${context}\n\nLatest from [Them]:\n${latest}` },
        ],
    });
    const json = JSON.parse(raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1));
    return { ...json, judgeMs: Date.now() - started };
}

async function detectRequest(retriesLeft) {
    if (!active || paused) return;
    const entries = unanswered.slice();
    const themEntries = entries.filter(e => e.speaker === 'them');
    if (themEntries.length === 0) return;
    const combined = themEntries.map(e => e.text).join(' ');
    if (isNoise(combined)) {
        unanswered = unanswered.filter(e => !entries.includes(e));
        status('Listening...');
        return;
    }

    let question = combined;
    let category = guessCategory(combined);
    let judgeMs;

    if (autoAnswerMode === 'smart') {
        try {
            status('Checking if this is for you...');
            const verdict = await judgeWithAi(themEntries);
            judgeMs = verdict.judgeMs;
            if (verdict.incomplete && retriesLeft > 0) {
                status('Listening... (waiting for the full question)');
                scheduleAutoAnswer(2500, retriesLeft - 1);
                return;
            }
            if (!verdict.answer) {
                unanswered = unanswered.filter(e => !entries.includes(e));
                status('Listening...');
                return;
            }
            question = verdict.question || combined;
            if (CATEGORY_GUIDANCE[verdict.category] !== undefined) category = verdict.category;
        } catch (error) {
            // Judge unavailable: fall back to keyword detection
            console.warn('[FastAI] judge failed, using keywords:', error.message);
            if (!themEntries.some(e => looksLikeQuestion(e.text))) {
                status('Listening...');
                return;
            }
        }
    } else if (autoAnswerMode === 'question' && !themEntries.some(e => looksLikeQuestion(e.text))) {
        status('Listening...');
        return;
    }

    // A newer segment may have arrived while the judge was thinking: take everything up to now
    const taken = unanswered.slice();
    unanswered = [];
    const transcriptText = formatEntries(taken);
    const request = createRequest({
        question,
        kind: autoAnswerMode === 'manual' ? 'manual' : 'auto',
        category,
        saveAs: transcriptText,
        content: `Live transcript since your last answer ([Them] = the other party, [You] = the user):\n${transcriptText}\n\nGive the user what to say now in response to: "${question}"`,
        autoState: autoAnswerMode === 'manual' ? 'to_answer' : 'waiting',
    });
    if (!request) return;
    request.latency.sttMs = lastSttMs;
    request.latency.judgeMs = judgeMs;
    if (autoAnswerMode !== 'manual') enqueue(request);
    else status('New question detected: press Answer');
}

// ── Public API ──

async function initializeFastSession(sessionProfile, customPrompt, languageCode) {
    sendToRenderer('session-initializing', true);
    try {
        const prefs = getPreferences();
        const textRole = resolveRole('text');
        const sttRole = resolveRole('stt');
        if (!isProviderReady(textRole.providerId)) throw new Error(`Add an API key for ${PROVIDERS[textRole.providerId]?.label}`);
        if (!isProviderReady(sttRole.providerId)) throw new Error(`Add an API key for ${PROVIDERS[sttRole.providerId]?.label} (speech-to-text)`);

        profile = sessionProfile;
        baseSystemPrompt = getSystemPrompt(sessionProfile, customPrompt, false);
        language = (languageCode || 'en-US').split('-')[0].replace('cmn', 'zh');
        updateLiveSettings();
        history = [];
        rollingSummary = '';
        transcript = [];
        unanswered = [];
        requests = [];
        queue = [];
        paused = false;
        channelState = { them: freshChannel(), you: freshChannel() };
        lastUserQuestionAt = Date.now();
        clearInterval(nudgeTimer);
        nudgeTimer = setInterval(checkNudge, 30 * 1000);

        initializeNewSession(sessionProfile, customPrompt);
        active = true;
        sendToRenderer('requests-reset');
        sendToRenderer('session-initializing', false);
        status(`Listening... (${providerName(textRole.providerId)} · ${textRole.model})`);
        return { success: true };
    } catch (error) {
        console.error('[FastAI] init error:', error.message);
        sendToRenderer('session-initializing', false);
        status('Error: ' + error.message);
        return { success: false, error: error.message };
    }
}

function updateLiveSettings() {
    const prefs = getPreferences();
    pace = PACE[prefs.responsePace] || PACE.balanced;
    autoAnswerMode = AUTO_MODES.includes(prefs.autoAnswerMode) ? prefs.autoAnswerMode : 'smart';
}

function looksLikePastQuestion(text) {
    return /(last time|last week|last month|previous (meeting|call|interview|session)|earlier (meeting|call|session)|before today|in the past|what did .* say)/i.test(
        text
    );
}

async function memoryContext(text) {
    if (!looksLikePastQuestion(text)) return '';
    try {
        const hits = await require('./memory').search(text, 4);
        if (!hits.length) return '';
        return `Relevant notes from past sessions:\n${hits.map(h => `- (${new Date(h.createdAt).toLocaleDateString()}) ${h.text}`).join('\n')}\n\n`;
    } catch {
        return '';
    }
}

function resolveSkill(text) {
    const match = /^[/$]([\w-]+)\s*([\s\S]*)$/.exec(text.trim());
    if (!match) return null;
    try {
        const skill = require('./skills').getSkill(match[1]);
        return skill ? { skill, rest: match[2].trim() } : null;
    } catch {
        return null;
    }
}

/** Typed question / voice question / quick action. images = array of base64 JPEGs. */
async function ask(text, { useTranscript = true, images = [], kind = 'typed', label } = {}) {
    if (!active) return { success: false, error: 'No active session' };
    let question = (text || '').trim();
    let instructions = question;

    const skillUse = resolveSkill(question);
    if (skillUse) {
        const target = skillUse.rest || 'Apply it to your last answer.';
        instructions = `Use this skill:\n${skillUse.skill.instructions}\n\nRequest: ${target}`;
        question = `/${skillUse.skill.name} ${skillUse.rest}`.trim();
    }

    // Typed and spoken questions follow the "+ Call" switch; quick actions always use the call
    if (kind === 'typed' && getPreferences().useTranscriptInAsk === false) useTranscript = false;

    let prefix = '';
    if (useTranscript) {
        // The last two minutes of the call, plus anything older that was never answered
        const recent = recentTranscript(2, 12);
        const older = unanswered.filter(e => !recent.includes(e));
        const entries = [...older, ...recent].sort((a, b) => a.timestamp - b.timestamp);
        if (entries.length) prefix = `Recent transcript:\n${formatEntries(entries)}\n\n`;
        unanswered = [];
    }
    prefix = (await memoryContext(question)) + prefix;

    const hasImages = Array.isArray(images) && images.length > 0;
    let content = `${prefix}${instructions || 'Help me with this.'}`;
    if (hasImages) {
        content = [
            { type: 'text', text: content },
            ...images.slice(0, 6).map(data => ({ type: 'image_url', image_url: { url: `data:image/jpeg;base64,${data}` } })),
        ];
    }
    const request = createRequest({
        question: label || question || `[${images.length} image${images.length === 1 ? '' : 's'}]`,
        kind,
        content,
        role: hasImages ? 'vision' : 'text',
        saveAs: question || '[image]',
    });
    enqueue(request, { priority: true });
    return { success: true, requestId: request?.id };
}

const ACTIONS = {
    what_to_answer: { label: 'What should I answer?', minutes: 3, prompt: 'Based on the conversation, tell me exactly what to say right now.' },
    recap: { label: 'Recap', minutes: 120, prompt: 'Recap the conversation so far in 5 short bullets: topics, decisions, open questions.' },
    missed: {
        label: 'What did I miss?',
        minutes: 5,
        prompt: 'Summarize what was said in the last few minutes that I might have missed, in 3 bullets.',
    },
    todos: { label: 'My todos', minutes: 120, prompt: 'List the action items and commitments for me from this conversation as a checklist.' },
    tldr: { label: 'TL;DR', minutes: 120, prompt: 'Give a 2-sentence TL;DR of this conversation.' },
    draw: {
        label: 'Draw it',
        minutes: 10,
        prompt: 'Draw what we discussed as a ```mermaid diagram (flowchart or sequence), then one line of explanation.',
    },
};

async function runAction(kind, instruction) {
    if (!active) return { success: false, error: 'No active session' };
    const action = ACTIONS[kind];
    const prompt = action ? action.prompt : String(instruction || '').slice(0, 4000);
    if (!prompt) return { success: false, error: 'Empty action' };
    const minutes = action ? action.minutes : 5;
    const window = recentTranscript(minutes, 400);
    const transcriptText = window.length ? `Transcript of the last ${minutes} minutes:\n${formatEntries(window)}\n\n` : '';
    unanswered = [];
    const request = createRequest({
        question: action ? action.label : prompt.slice(0, 80),
        kind: 'action',
        content: `${transcriptText}${prompt}`,
        saveAs: action?.label || prompt,
    });
    enqueue(request, { priority: true });
    return { success: true, requestId: request?.id };
}

async function sendFastImage(base64Data, prompt, { auto = false } = {}) {
    if (!active) return { success: false, error: 'No active session' };
    const { providerId, model } = resolveRole('vision');
    if (!model) return { success: false, error: `${PROVIDERS[providerId]?.label} has no vision model; pick another vision provider` };

    const autoPrompt =
        'This is an automatic periodic screenshot. If it shows a question, coding problem, test item or something the user clearly needs help with, answer it. Otherwise reply with exactly NO_QUESTION and nothing else.';
    const customPrompt = (getPreferences().screenshotPrompt || '').trim();
    const request = createRequest({
        question: auto ? 'Screen check' : 'Screenshot',
        kind: 'vision',
        role: 'vision',
        content: [
            { type: 'text', text: auto ? autoPrompt : customPrompt || prompt || 'Help me with what is on this screen.' },
            { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${base64Data}` } },
        ],
        saveAs: auto ? '[auto screenshot]' : '[screenshot]',
        silentPrefix: auto ? 'NO_QUESTION' : null,
    });
    enqueue(request, { priority: !auto });
    return { success: true, model, requestId: request?.id };
}

function findRequest(id) {
    return requests.find(r => r.id === id);
}

function answerRequestNow(id) {
    const request = findRequest(id);
    if (!request) return { success: false, error: 'Unknown request' };
    if (paused && (request.kind === 'auto' || request.kind === 'manual')) return { success: false, error: 'Resume first' };
    enqueue(request, { priority: true });
    return { success: true };
}

function followUp(parentId, text) {
    const parent = findRequest(parentId);
    if (!parent || !text) return { success: false, error: 'Unknown request' };
    const request = createRequest({
        question: text,
        kind: 'followup',
        parentId,
        category: parent.category,
        content: `Earlier question: ${parent.question}\nYour answer: ${parent.answer}\n\nFollow-up: ${text}`,
        saveAs: `${parent.question} → ${text}`,
    });
    enqueue(request, { priority: true });
    return { success: true, requestId: request?.id };
}

async function answerNow() {
    if (!active) return { success: false, error: 'No active session' };
    if (paused) return { success: false, error: 'Paused: resume to answer' };
    clearTimeout(debounceTimer);
    // Oldest unanswered manual request first, else whatever was said last
    const pending = requests.find(r => r.state === 'to_answer');
    if (pending) return answerRequestNow(pending.id);
    let entries = unanswered.slice();
    if (!entries.length) {
        const lastThem = [...transcript].reverse().find(e => e.speaker === 'them');
        if (!lastThem) return { success: false, error: 'Nothing to answer yet' };
        entries = [lastThem];
    }
    unanswered = [];
    const transcriptText = formatEntries(entries);
    const question =
        entries
            .filter(e => e.speaker === 'them')
            .map(e => e.text)
            .join(' ') || transcriptText;
    const request = createRequest({
        question,
        kind: 'manual',
        saveAs: transcriptText,
        content: `Live transcript since your last answer ([Them] = the other party, [You] = the user):\n${transcriptText}\n\nGive the user what to say now in response to the latest question or point from [Them].`,
    });
    enqueue(request, { priority: true });
    return { success: true };
}

function setPaused(value) {
    paused = !!value;
    if (paused) {
        clearTimeout(debounceTimer);
        // Stop an automatic answer that is running; typed asks keep going
        const running = processing && findRequest(processing.id);
        if (running && (running.kind === 'auto' || running.kind === 'manual')) processing.controller.abort();
    }
    status(paused ? 'Paused (transcript running)' : 'Listening...');
    sendToRenderer('pause-state', paused);
    if (!paused) processQueue();
    return { success: true, paused };
}

async function handlePushToTalk(base64Pcm24k) {
    if (!active) return { success: false, error: 'No active session' };
    const pcm24 = Buffer.from(base64Pcm24k, 'base64');
    const audio = resample24kTo16k(freshChannel(), pcm24);
    if (audio.length < MIN_SEGMENT_BYTES) return { success: false, error: 'Recording too short' };
    const { providerId, model } = resolveRole('stt');
    try {
        status('Transcribing your question...');
        const text = await transcribe({ providerId, model, pcm16k: audio, language: sttLanguage() });
        if (!text) return { success: false, error: 'Nothing heard' };
        addTranscript('you', `(asked assistant) ${text}`);
        return ask(text, { useTranscript: true, kind: 'typed' });
    } catch (error) {
        status('Transcription error: ' + error.message.slice(0, 120));
        return { success: false, error: error.message };
    }
}

function getRequests() {
    return requests.map(publicRequest);
}

function closeFastSession() {
    active = false;
    clearInterval(nudgeTimer);
    paused = false;
    clearTimeout(debounceTimer);
    processing?.controller.abort();
    queue = [];
    const { sessionId } = getCurrentSessionData();
    if (sessionId && transcript.length) saveSession(sessionId, { transcript });
    channelState = {};
    unanswered = [];
    return sessionId;
}

function isFastActive() {
    return active;
}

module.exports = {
    initializeFastSession,
    processAudio,
    ask,
    runAction,
    sendFastImage,
    answerNow,
    answerRequestNow,
    followUp,
    setPaused,
    getRequests,
    handlePushToTalk,
    closeFastSession,
    isFastActive,
    updateLiveSettings,
    looksLikeQuestion,
    splitFollowups,
    ACTIONS,
};
