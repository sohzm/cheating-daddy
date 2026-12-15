// Claim check: finds numbers and named tools/companies in an answer that the user's own
// material (About me, CV, call instructions) and the question itself never mention.
// It is a hint shown under the answer, not a filter: the answer is never changed.

const { listDocuments, getPreferences } = require('../storage');

// Words that are capitalised in normal speech and say nothing about experience
const COMMON = new Set(
    `i i'm i've i'd i'll ask yes no ok okay so and but or the a an my we our you your they it this that when what why how which
    hi hello thanks thank sure well also then first second third finally next monday tuesday wednesday thursday friday saturday sunday
    january february march april may june july august september october november december english bulgarian russian`.split(/\s+/)
);

function normalize(text) {
    return String(text || '')
        .toLowerCase()
        .replace(/[  ]/g, ' ');
}

function digitsOnly(text) {
    return String(text || '').replace(/[\s,.  ']/g, '');
}

/** The user's own material, as one lowercase string, cached for a few seconds. */
let cache = { at: 0, text: '' };
function userMaterial() {
    if (Date.now() - cache.at < 5000) return cache.text;
    const prefs = getPreferences();
    const about = Object.values(prefs.personalProfile || {}).join('\n');
    const resumes = listDocuments()
        .filter(d => d.kind === 'resume' && d.enabled !== false && d.text)
        .map(d => d.text)
        .join('\n');
    cache = { at: Date.now(), text: normalize([about, resumes, prefs.customPrompt || ''].join('\n')) };
    return cache.text;
}

/**
 * Returns the terms in `answer` that appear neither in the user's material nor in `context`
 * (the question / transcript the answer replies to). Max 6 terms.
 */
function unsupportedClaims(answer, context = '') {
    const material = userMaterial();
    if (!material.trim()) return []; // nothing to check against: no About me, CV or instructions
    const known = material + '\n' + normalize(context);
    const knownDigits = digitsOnly(known);
    // Code blocks are solutions, not claims about the user
    const prose = String(answer || '')
        .replace(/```[\s\S]*?```/g, ' ')
        .replace(/`[^`]*`/g, ' ');
    const found = new Set();

    for (const raw of prose.match(/\d[\d\s,.  ']*\d|\d/g) || []) {
        const n = digitsOnly(raw);
        if (n.length < 2 && !/%/.test(raw)) continue; // single digits ("2 teams") are too common to flag
        if (!knownDigits.includes(n)) found.add(raw.trim());
    }

    // Named things: words with a capital letter that are not at the start of a sentence, or all-caps acronyms
    const sentences = prose.split(/(?<=[.!?:\n])\s+/);
    for (const sentence of sentences) {
        const words = sentence.match(/[A-Za-z][A-Za-z0-9+#.\-]*[A-Za-z0-9+#]|[A-Z]/g) || [];
        words.forEach((word, i) => {
            const lower = word.toLowerCase();
            const named = /[A-Z]/.test(word.slice(1)) || (i > 0 && /^[A-Z]/.test(word));
            if (!named || word.length < 2 || COMMON.has(lower)) return;
            if (!known.includes(lower)) found.add(word);
        });
    }
    return [...found].slice(0, 6);
}

module.exports = { unsupportedClaims };
