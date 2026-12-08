// Local long-term memory over past sessions.
// Sessions are chunked (with overlap) and indexed on this computer. Retrieval uses
// BM25 keyword search by default (fully offline) or embeddings from the provider
// chosen in settings, mixed with BM25 so exact names still match.

const fs = require('fs');
const path = require('path');
const { getConfigDir, getAllSessions, getSession } = require('../storage');
const { embed } = require('./providers');

const CHUNK_CHARS = 900;
const OVERLAP_CHARS = 150;
let index = null;
let indexing = null;

function indexPath() {
    return path.join(getConfigDir(), 'memory-index.json');
}

function loadIndex() {
    if (index) return index;
    try {
        index = JSON.parse(fs.readFileSync(indexPath(), 'utf8'));
    } catch {
        index = { sessions: {}, embeddingModel: null };
    }
    return index;
}

function saveIndex() {
    fs.mkdirSync(path.dirname(indexPath()), { recursive: true });
    fs.writeFileSync(indexPath(), JSON.stringify(index), 'utf8');
}

function sessionText(session) {
    const names = session.speakerNames || {};
    const parts = [];
    if (session.title) parts.push(`Title: ${session.title}`);
    if (session.notes?.markdown) parts.push(session.notes.markdown);
    if (session.notepad) parts.push(`My notes: ${session.notepad}`);
    for (const e of session.transcript || []) parts.push(`${e.speaker === 'you' ? names.you || 'You' : names.them || 'Them'}: ${e.text}`);
    for (const t of session.conversationHistory || []) parts.push(`Suggested answer: ${t.ai_response}`);
    if (session.kind === 'manual' && session.notes?.markdown) parts.push(session.notes.markdown);
    return parts.join('\n');
}

function chunk(text) {
    const chunks = [];
    for (let start = 0; start < text.length; start += CHUNK_CHARS - OVERLAP_CHARS) {
        // Prefer to cut on a line break near the boundary
        let end = Math.min(text.length, start + CHUNK_CHARS);
        const newline = text.lastIndexOf('\n', end);
        if (newline > start + CHUNK_CHARS * 0.6 && end < text.length) end = newline;
        chunks.push(text.slice(start, end).trim());
        if (end >= text.length) break;
    }
    return chunks.filter(c => c.length > 20);
}

const STOP = new Set(
    'the a an and or of to in on for is are was were be it that this with as at by from i you we they he she what did do does how why when about my me your our'.split(
        ' '
    )
);
function tokenize(text) {
    return text
        .toLowerCase()
        .split(/[^\p{L}\p{N}]+/u)
        .filter(t => t.length > 1 && !STOP.has(t));
}

/** Index new or changed sessions. Embeddings are optional; failures fall back to keywords. */
async function ensureIndexed(maxSessions = 60) {
    if (indexing) return indexing;
    indexing = (async () => {
        const idx = loadIndex();
        const metas = getAllSessions().slice(0, maxSessions);
        const keep = new Set(metas.map(m => m.sessionId));
        for (const id of Object.keys(idx.sessions)) if (!keep.has(id)) delete idx.sessions[id];

        for (const meta of metas) {
            const existing = idx.sessions[meta.sessionId];
            if (existing && existing.updatedAt === meta.lastUpdated) continue;
            const session = getSession(meta.sessionId);
            if (!session) continue;
            const chunks = chunk(sessionText(session));
            if (!chunks.length) continue;
            let vectors = null;
            let model = null;
            try {
                const result = await embed(chunks);
                if (result) {
                    vectors = result.vectors;
                    model = result.model;
                }
            } catch (error) {
                console.warn('[Memory] embeddings failed, keyword search only:', error.message);
            }
            idx.sessions[meta.sessionId] = {
                updatedAt: meta.lastUpdated,
                createdAt: session.createdAt,
                title: session.title || session.profile || 'Session',
                model,
                chunks: chunks.map((text, i) => ({ text, vec: vectors ? vectors[i] : null })),
            };
        }
        saveIndex();
    })().finally(() => (indexing = null));
    return indexing;
}

function cosine(a, b) {
    let dot = 0;
    let na = 0;
    let nb = 0;
    for (let i = 0; i < a.length; i++) {
        dot += a[i] * b[i];
        na += a[i] * a[i];
        nb += b[i] * b[i];
    }
    return dot / (Math.sqrt(na) * Math.sqrt(nb) || 1);
}

/**
 * Hybrid search. scope: 'all' | sessionId.
 * Returns [{ sessionId, title, createdAt, text, score }]
 */
async function search(query, k = 8, scope = 'all') {
    await ensureIndexed();
    const idx = loadIndex();
    const all = [];
    for (const [sessionId, s] of Object.entries(idx.sessions)) {
        if (scope !== 'all' && scope !== sessionId) continue;
        s.chunks.forEach(c => all.push({ sessionId, title: s.title, createdAt: s.createdAt, model: s.model, ...c }));
    }
    if (!all.length) return [];

    // BM25
    const qTokens = tokenize(query);
    const docs = all.map(c => tokenize(c.text));
    const avgLen = docs.reduce((n, d) => n + d.length, 0) / docs.length || 1;
    const df = {};
    for (const d of docs) for (const t of new Set(d)) df[t] = (df[t] || 0) + 1;
    const bm25 = docs.map(d => {
        let score = 0;
        const tf = {};
        for (const t of d) tf[t] = (tf[t] || 0) + 1;
        for (const q of qTokens) {
            if (!tf[q]) continue;
            const idf = Math.log(1 + (docs.length - df[q] + 0.5) / (df[q] + 0.5));
            score += (idf * tf[q] * 2.2) / (tf[q] + 1.2 * (0.25 + 0.75 * (d.length / avgLen)));
        }
        return score;
    });
    const maxBm = Math.max(...bm25, 1e-9);

    // Embeddings, when the index has them for the current model
    let semantic = null;
    try {
        const withVec = all.filter(c => c.vec);
        if (withVec.length) {
            const q = await embed([query]);
            if (q && withVec[0].model === q.model) semantic = all.map(c => (c.vec ? cosine(q.vectors[0], c.vec) : 0));
        }
    } catch (error) {
        console.warn('[Memory] query embedding failed:', error.message);
    }

    const recency = c => 0.05 * Math.exp(-(Date.now() - (c.createdAt || 0)) / (30 * 86400000));
    return all
        .map((c, i) => ({
            sessionId: c.sessionId,
            title: c.title,
            createdAt: c.createdAt,
            text: c.text,
            score: (semantic ? 0.65 * semantic[i] + 0.35 * (bm25[i] / maxBm) : bm25[i] / maxBm) + recency(c),
        }))
        .filter(r => r.score > 0.06)
        .sort((a, b) => b.score - a.score)
        .slice(0, k);
}

function clearIndex() {
    index = { sessions: {}, embeddingModel: null };
    try {
        fs.unlinkSync(indexPath());
    } catch {}
}

module.exports = { search, ensureIndexed, clearIndex };
