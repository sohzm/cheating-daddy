// Local usage statistics (Activity page): requests, estimated tokens and audio
// minutes per provider and model, per day. Nothing leaves the computer.

const fs = require('fs');
const path = require('path');
const { getConfigDir } = require('../storage');

const MAX_DAYS = 90;
let cache = null;
let writeTimer = null;

function usagePath() {
    return path.join(getConfigDir(), 'usage.json');
}

function load() {
    if (cache) return cache;
    try {
        cache = JSON.parse(fs.readFileSync(usagePath(), 'utf8'));
    } catch {
        cache = { days: {} };
    }
    if (!cache.days) cache.days = {};
    return cache;
}

function scheduleWrite() {
    clearTimeout(writeTimer);
    writeTimer = setTimeout(() => {
        try {
            const days = Object.keys(cache.days).sort();
            for (const old of days.slice(0, Math.max(0, days.length - MAX_DAYS))) delete cache.days[old];
            fs.mkdirSync(path.dirname(usagePath()), { recursive: true });
            fs.writeFileSync(usagePath(), JSON.stringify(cache), 'utf8');
        } catch (error) {
            console.error('Could not save usage:', error.message);
        }
    }, 1500);
}

function bucket(providerId, model) {
    const data = load();
    const day = new Date().toISOString().slice(0, 10);
    data.days[day] = data.days[day] || {};
    const key = `${providerId}|${model || 'default'}`;
    data.days[day][key] = data.days[day][key] || { requests: 0, inTokens: 0, outTokens: 0, audioSeconds: 0, errors: 0, latencyMs: 0 };
    return data.days[day][key];
}

// ~4 characters per token is a good enough estimate across providers
const estimateTokens = chars => Math.round(chars / 4);

function recordChat(providerId, model, inChars, outChars, latencyMs) {
    const b = bucket(providerId, model);
    b.requests += 1;
    b.inTokens += estimateTokens(inChars);
    b.outTokens += estimateTokens(outChars);
    b.latencyMs += latencyMs || 0;
    scheduleWrite();
}

function recordAudio(providerId, model, seconds, latencyMs) {
    const b = bucket(providerId, model);
    b.requests += 1;
    b.audioSeconds += seconds;
    b.latencyMs += latencyMs || 0;
    scheduleWrite();
}

function recordError(providerId, model) {
    bucket(providerId, model).errors += 1;
    scheduleWrite();
}

/** Summary for the Activity page: today and all-time totals per provider/model. */
function getUsageSummary() {
    const data = load();
    const today = new Date().toISOString().slice(0, 10);
    const total = {};
    for (const [day, entries] of Object.entries(data.days)) {
        for (const [key, value] of Object.entries(entries)) {
            const t = (total[key] = total[key] || {
                requests: 0,
                inTokens: 0,
                outTokens: 0,
                audioSeconds: 0,
                errors: 0,
                latencyMs: 0,
                todayRequests: 0,
                todayTokens: 0,
            });
            for (const field of ['requests', 'inTokens', 'outTokens', 'audioSeconds', 'errors', 'latencyMs']) t[field] += value[field] || 0;
            if (day === today) {
                t.todayRequests += value.requests;
                t.todayTokens += value.inTokens + value.outTokens;
            }
        }
    }
    return Object.entries(total)
        .map(([key, value]) => {
            const [providerId, model] = key.split('|');
            return { providerId, model, ...value, avgLatencyMs: value.requests ? Math.round(value.latencyMs / value.requests) : 0 };
        })
        .sort((a, b) => b.requests - a.requests);
}

module.exports = { recordChat, recordAudio, recordError, getUsageSummary };
