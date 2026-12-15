// Notes workspace: post-session notes (mode-specific templates), editing, AI improve,
// regenerate with preview, organization (title, tags, favorite, archive, pin, folder,
// speaker names), manual notes, Markdown import, export (md/txt/json/pdf/email),
// pop-out windows, auto-delete, the live notepad, and questions over past sessions.

const fs = require('fs');
const path = require('path');
const { ipcMain, dialog, BrowserWindow, shell } = require('electron');

// Dialogs belong to the app window, not a popped-out notes window or a hidden PDF window
const appWindow = () => BrowserWindow.getAllWindows().find(w => !w.isDestroyed() && w.webContents.getURL().startsWith('file:')) || null;
const { getSession, saveSession, getAllSessions, deleteSession, getPreferences } = require('../storage');
const { resolveRole, isProviderReady, streamChat, PROVIDERS } = require('./providers');

const MAX_SESSION_CHARS = 60000;

function speakerName(session, speaker) {
    const names = session.speakerNames || {};
    return speaker === 'you' ? names.you || 'You' : names.them || 'Them';
}

function sessionToText(session, maxChars = MAX_SESSION_CHARS) {
    const lines = [];
    if (session.notepad) lines.push('MY OWN NOTES DURING THE CALL', session.notepad, '');
    if (session.transcript?.length) {
        lines.push('TRANSCRIPT');
        for (const entry of session.transcript) lines.push(`[${speakerName(session, entry.speaker)}]: ${entry.text}`);
    }
    if (session.conversationHistory?.length) {
        lines.push('', 'ASSISTANT SUGGESTIONS');
        for (const turn of session.conversationHistory) {
            if (!session.transcript?.length) lines.push(`[Heard]: ${turn.transcription}`);
            lines.push(`[Suggested]: ${turn.ai_response}`);
        }
    }
    if (session.screenAnalysisHistory?.length) {
        lines.push('', 'SCREEN ANALYSES');
        for (const item of session.screenAnalysisHistory) lines.push(`[Screen answer]: ${item.response}`);
    }
    const text = lines.join('\n');
    if (text.length <= maxChars) return text;
    const half = Math.floor(maxChars / 2);
    return `${text.slice(0, half)}\n...\n${text.slice(-half)}`;
}

function requireTextProvider() {
    const { providerId, model } = resolveRole('text');
    if (!isProviderReady(providerId)) throw new Error(`Configure ${PROVIDERS[providerId]?.label || providerId} on the Home screen first`);
    return { providerId, model };
}

const DEFAULT_TEMPLATE = `## Summary
2-4 sentences.
## Key points
## Questions asked
- each question with a one-line note on how the user answered (or "not answered")
## Action items
- [ ] owner — task (only real commitments; "None" if none)
## How it went
2-3 honest bullets: strengths and what to improve.
## Follow-up email
A short ready-to-send email from the user, placeholders like [Name] where unknown.`;

/** Builds notes markdown. Does not save unless save=true. */
async function writeNotes(sessionId, { focus = '' } = {}) {
    const session = getSession(sessionId);
    if (!session) throw new Error('Session not found');
    const body = sessionToText(session);
    if (body.trim().length < 40) throw new Error('This session has too little content for notes');

    const { providerId, model } = requireTextProvider();
    const profile = session.profile || 'meeting';
    let template = null;
    try {
        template = require('./modes').getNoteTemplate(profile);
    } catch {}
    const prompt = `You write concise post-call notes. The call type is "${profile}". "${speakerName(session, 'you')}" is the user, "${speakerName(session, 'them')}" is the other party.
Write in the language the conversation was held in. Scale the length to the conversation.
Only the TRANSCRIPT is what was actually said. "ASSISTANT SUGGESTIONS" and "SCREEN ANALYSES" were shown privately to the user and "MY OWN NOTES" are the user's reminders: never present them as said in the call, and never invent questions, names or numbers. If there is no transcript, say the notes are based on the assistant's suggestions only.
The FIRST line must be "# " followed by a short descriptive title (max 8 words) based on the content.
Then use these sections (Markdown):
${template || DEFAULT_TEMPLATE}
${focus ? `\nExtra focus requested by the user: ${focus}` : ''}

Session content:
${body}`;

    const notes = await streamChat({ providerId, model, messages: [{ role: 'user', content: prompt }], maxTokens: 3000, temperature: 0.3 });
    if (!notes) throw new Error('The model returned empty notes');
    const titleMatch = /^#\s+(.+)\n/.exec(notes.trim() + '\n');
    return {
        markdown: titleMatch ? notes.trim().slice(titleMatch[0].length).trim() : notes.trim(),
        title: titleMatch ? titleMatch[1].trim() : '',
        model,
    };
}

/**
 * Stories and facts the user told in the call (their own [You] lines only) that About me does not have yet.
 * The user picks which ones to add, so nothing goes into the profile unseen.
 */
async function findNewStories(sessionId) {
    const session = getSession(sessionId);
    if (!session) throw new Error('Session not found');
    const mine = (session.transcript || []).filter(e => e.speaker === 'you').map(e => e.text);
    if (mine.join(' ').length < 80)
        throw new Error('Your own voice is not in this transcript (use Speaker + Mic), so there is nothing of yours to add');
    const about = Object.values(getPreferences().personalProfile || {}).join('\n');
    const { providerId, model } = requireTextProvider();
    const raw = await streamChat({
        providerId,
        model,
        temperature: 0,
        maxTokens: 1200,
        messages: [
            {
                role: 'system',
                content:
                    'From what THE USER said in a call (their lines only), list facts and short stories about their own experience that are NOT already in their profile: achievements, examples, numbers, tools they used. Only what they clearly stated about themselves; never infer or embellish, keep their numbers exact. Each item one line, first person, max 30 words, in the language they spoke. Skip anything already covered by the profile. Return ONLY JSON: {"items": ["..."]} (empty list if none).',
            },
            {
                role: 'user',
                content: `PROFILE (About me):\n${about.slice(0, 8000) || '(empty)'}\n\nWHAT THE USER SAID:\n${mine.join('\n').slice(0, 12000)}`,
            },
        ],
    });
    const json = JSON.parse(raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1));
    return (json.items || []).map(String).filter(Boolean).slice(0, 12);
}

function addToAboutMe(items) {
    const prefs = getPreferences();
    const profile = { ...(prefs.personalProfile || {}) };
    const lines = items.map(i => `- ${String(i).replace(/^-\s*/, '').slice(0, 300)}`);
    profile.say = [String(profile.say || '').trim(), ...lines].filter(Boolean).join('\n');
    require('../storage').updatePreference('personalProfile', profile);
    return lines.length;
}

async function generateNotes(sessionId, options = {}) {
    const result = await writeNotes(sessionId, options);
    const session = getSession(sessionId);
    const update = { notes: { markdown: result.markdown, model: result.model, createdAt: Date.now() } };
    if (result.title && !session.titleEdited) update.title = result.title;
    saveSession(sessionId, update);
    return result.markdown;
}

async function improveNote(sessionId, instruction) {
    const session = getSession(sessionId);
    if (!session?.notes?.markdown) throw new Error('This session has no note to improve');
    const { providerId, model } = requireTextProvider();
    return streamChat({
        providerId,
        model,
        maxTokens: 3000,
        temperature: 0.3,
        messages: [
            {
                role: 'user',
                content: `Rewrite this Markdown note following the instruction. Keep facts; output only the new note.\n\nInstruction: ${instruction}\n\nNote:\n${session.notes.markdown}`,
            },
        ],
    });
}

// ── Export ──

function sessionTitle(session) {
    if (session.title) return session.title;
    const p = session.profile || 'Session';
    return p[0].toUpperCase() + p.slice(1);
}

function sessionToMarkdown(session) {
    const date = new Date(session.createdAt || Number(session.sessionId)).toLocaleString();
    const parts = [`# ${sessionTitle(session)} — ${date}`, ''];
    if (session.tags?.length) parts.push(`Tags: ${session.tags.join(', ')}`, '');
    if (session.notes?.markdown) parts.push(session.notes.markdown, '');
    if (session.notepad) parts.push('## My notes', '', session.notepad, '');
    if (session.transcript?.length) {
        parts.push('## Transcript', '');
        for (const e of session.transcript)
            parts.push(`**${speakerName(session, e.speaker)}** (${new Date(e.timestamp).toLocaleTimeString()}): ${e.text}  `);
        parts.push('');
    }
    if (session.conversationHistory?.length) {
        parts.push('## Q&A', '');
        for (const turn of session.conversationHistory)
            parts.push(`> ${turn.transcription.replace(/\n/g, '\n> ')}`, '', turn.ai_response, '', '---', '');
    }
    if (session.screenAnalysisHistory?.length) {
        parts.push('## Screen analyses', '');
        for (const s of session.screenAnalysisHistory) parts.push(s.response, '', '---', '');
    }
    return parts.join('\n');
}

function markdownToPlain(markdown) {
    return markdown
        .replace(/```[\s\S]*?```/g, m => m.replace(/```\w*\n?/g, ''))
        .replace(/^#+\s*/gm, '')
        .replace(/\*\*([^*]+)\*\*/g, '$1')
        .replace(/[*_`>]/g, '')
        .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
}

let markedLib = null;
function renderHtml(markdown, title) {
    if (!markedLib) markedLib = require('../assets/marked-4.3.0.min.js');
    const body = markedLib.parse(markdown);
    const safeTitle = String(title).replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c]);
    return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:"><title>${safeTitle}</title>
<style>body{font:14px/1.55 system-ui,sans-serif;max-width:820px;margin:32px auto;padding:0 24px;color:#1a1a1a}h1,h2{line-height:1.25}h2{border-bottom:1px solid #ddd;padding-bottom:4px;margin-top:28px}code,pre{background:#f4f4f4;border-radius:4px}pre{padding:10px;overflow:auto}blockquote{color:#555;border-left:3px solid #ccc;margin:0;padding-left:12px}
@media (prefers-color-scheme: dark){body{background:#141414;color:#e8e8e8}code,pre{background:#222}h2{border-color:#333}}</style></head><body>${body}</body></html>`;
}

// Windows that show our own HTML with JavaScript disabled, so model output cannot run code
function htmlWindow(html, { show, title }) {
    const win = new BrowserWindow({
        width: 720,
        height: 820,
        show,
        title,
        webPreferences: { javascript: false, nodeIntegration: false, contextIsolation: true, sandbox: true },
    });
    win.setContentProtection(true);
    win.setMenuBarVisibility(false);
    win.webContents.setWindowOpenHandler(({ url }) => {
        if (/^https?:/.test(url)) shell.openExternal(url);
        return { action: 'deny' };
    });
    win.webContents.on('will-navigate', (event, url) => {
        event.preventDefault();
        if (/^https?:/.test(url)) shell.openExternal(url);
    });
    return win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html)).then(() => win);
}

async function exportSession(sessionId, format) {
    const session = getSession(sessionId);
    if (!session) throw new Error('Session not found');
    const markdown = sessionToMarkdown(session);
    const stamp = new Date(session.createdAt || Date.now()).toISOString().slice(0, 16).replace(/[:T]/g, '-');
    const baseName = `${
        sessionTitle(session)
            .replace(/[^\w -]+/g, '')
            .slice(0, 50) || 'session'
    }-${stamp}`;

    if (format === 'email') {
        const subject = encodeURIComponent(sessionTitle(session));
        const emailPart = /## Follow-up email\s*\n([\s\S]*?)(\n## |$)/i.exec(session.notes?.markdown || '');
        const body = encodeURIComponent(markdownToPlain(emailPart ? emailPart[1].trim() : session.notes?.markdown || markdown).slice(0, 1800));
        await shell.openExternal(`mailto:?subject=${subject}&body=${body}`);
        return { success: true };
    }

    const filters = {
        md: [{ name: 'Markdown', extensions: ['md'] }],
        txt: [{ name: 'Text', extensions: ['txt'] }],
        json: [{ name: 'JSON', extensions: ['json'] }],
        pdf: [{ name: 'PDF', extensions: ['pdf'] }],
    }[format];
    if (!filters) throw new Error('Unknown export format');
    const result = await dialog.showSaveDialog(appWindow(), {
        title: 'Export session',
        defaultPath: `${baseName}.${format}`,
        filters,
    });
    if (result.canceled || !result.filePath) return { success: false, canceled: true };

    if (format === 'md') fs.writeFileSync(result.filePath, markdown, 'utf8');
    if (format === 'txt') fs.writeFileSync(result.filePath, markdownToPlain(markdown), 'utf8');
    if (format === 'json') fs.writeFileSync(result.filePath, JSON.stringify(session, null, 2), 'utf8');
    if (format === 'pdf') {
        const win = await htmlWindow(renderHtml(markdown, sessionTitle(session)), { show: false, title: sessionTitle(session) });
        try {
            fs.writeFileSync(result.filePath, await win.webContents.printToPDF({ printBackground: true, pageSize: 'A4' }));
        } finally {
            win.destroy();
        }
    }
    return { success: true, path: result.filePath };
}

async function detachSession(sessionId) {
    const session = getSession(sessionId);
    if (!session) throw new Error('Session not found');
    const markdown = session.notes?.markdown ? `# ${sessionTitle(session)}\n\n${session.notes.markdown}` : sessionToMarkdown(session);
    const win = await htmlWindow(renderHtml(markdown, sessionTitle(session)), { show: true, title: sessionTitle(session) });
    win.setAlwaysOnTop(true, 'floating');
    return true;
}

// ── Organization ──

function cleanTags(tags) {
    if (!Array.isArray(tags)) return undefined;
    return [...new Set(tags.map(t => String(t).trim().toLowerCase().slice(0, 30)).filter(Boolean))].slice(0, 20);
}

function updateSessionFields(sessionId, fields) {
    const session = getSession(sessionId);
    if (!session) throw new Error('Session not found');
    const update = {};
    if (typeof fields.title === 'string') {
        update.title = fields.title.trim().slice(0, 120);
        update.titleEdited = true;
    }
    const tags = cleanTags(fields.tags);
    if (tags) update.tags = tags;
    for (const flag of ['pinned', 'favorite', 'archived']) if (typeof fields[flag] === 'boolean') update[flag] = fields[flag];
    if (typeof fields.folder === 'string') update.folder = fields.folder.trim().slice(0, 60);
    if (fields.speakerNames && typeof fields.speakerNames === 'object') {
        update.speakerNames = {
            them: String(fields.speakerNames.them || '').slice(0, 40),
            you: String(fields.speakerNames.you || '').slice(0, 40),
        };
    }
    if (typeof fields.notesMarkdown === 'string') {
        update.notes = { ...(session.notes || {}), markdown: fields.notesMarkdown.slice(0, 200000), editedAt: Date.now() };
    }
    saveSession(sessionId, update);
    return getSession(sessionId);
}

function createManualNote({ title, tags, markdown }) {
    const sessionId = `${Date.now()}`;
    saveSession(sessionId, {
        kind: 'manual',
        title: String(title || 'Untitled note').slice(0, 120),
        titleEdited: true,
        tags: cleanTags(tags) || [],
        notes: { markdown: String(markdown || '').slice(0, 200000), createdAt: Date.now() },
    });
    return getSession(sessionId);
}

async function importMarkdown() {
    const result = await dialog.showOpenDialog(appWindow(), {
        title: 'Import notes',
        properties: ['openFile', 'multiSelections'],
        filters: [{ name: 'Markdown', extensions: ['md', 'mdx', 'markdown'] }],
    });
    if (result.canceled) return 0;
    let count = 0;
    for (const file of result.filePaths) {
        const text = fs.readFileSync(file, 'utf8');
        const heading = /^#\s+(.+)$/m.exec(text);
        createManualNote({ title: heading ? heading[1] : path.basename(file, path.extname(file)), tags: ['imported'], markdown: text });
        count += 1;
        // Distinct ids for files imported in the same millisecond
        await new Promise(r => setTimeout(r, 2));
    }
    return count;
}

function purgeOldSessions() {
    const days = parseInt(getPreferences().autoDeleteDays, 10);
    if (!days) return 0;
    const cutoff = Date.now() - days * 86400000;
    let removed = 0;
    for (const meta of getAllSessions()) {
        if ((meta.createdAt || 0) < cutoff && !meta.pinned && !meta.favorite) {
            deleteSession(meta.sessionId);
            removed += 1;
        }
    }
    if (removed) console.log(`Auto-deleted ${removed} sessions older than ${days} days`);
    return removed;
}

// ── Questions over past sessions (RAG) ──

async function askHistory(question, sessionId = null) {
    const { providerId, model } = requireTextProvider();
    const memory = require('./memory');
    const latest = getAllSessions()[0];
    // Smart scope: "this meeting / today's call" means the latest session
    const scope =
        sessionId || (/(this|current|today'?s?|last) (meeting|call|interview|session)/i.test(question) && latest ? latest.sessionId : 'all');
    const hits = await memory.search(question, 12, scope);
    if (!hits.length) throw new Error('Nothing relevant found in your saved sessions');
    const context = hits.map(h => `=== ${h.title} · ${new Date(h.createdAt).toLocaleString()} ===\n${h.text}`).join('\n\n');
    const prompt = `Answer the user's question using only these excerpts from their past sessions. Cite the session title and date. If the answer is not in them, say so.

Question: ${question}

${context}`;
    return streamChat({ providerId, model, messages: [{ role: 'user', content: prompt }], maxTokens: 1500, temperature: 0.2 });
}

function setupNotesIpcHandlers() {
    const wrap =
        fn =>
        async (event, ...args) => {
            try {
                return { success: true, data: await fn(...args) };
            } catch (error) {
                return { success: false, error: error.message };
            }
        };
    const id = value => {
        if (typeof value !== 'string' || !/^\d+$/.test(value)) throw new Error('Invalid session id');
        return value;
    };

    ipcMain.handle(
        'notes:generate',
        wrap((sessionId, focus) => generateNotes(id(sessionId), { focus: typeof focus === 'string' ? focus.slice(0, 500) : '' }))
    );
    ipcMain.handle(
        'notes:new-stories',
        wrap(sessionId => findNewStories(id(sessionId)))
    );
    ipcMain.handle(
        'notes:add-to-about-me',
        wrap(items => addToAboutMe((Array.isArray(items) ? items : []).filter(i => typeof i === 'string').slice(0, 12)))
    );
    ipcMain.handle(
        'notes:preview',
        wrap((sessionId, focus) => writeNotes(id(sessionId), { focus: typeof focus === 'string' ? focus.slice(0, 500) : '' }))
    );
    ipcMain.handle(
        'notes:improve',
        wrap((sessionId, instruction) => improveNote(id(sessionId), String(instruction || 'Make it more concise').slice(0, 500)))
    );
    ipcMain.handle(
        'notes:update',
        wrap((sessionId, fields) => updateSessionFields(id(sessionId), fields || {}))
    );
    ipcMain.handle(
        'notes:create',
        wrap(payload => createManualNote(payload || {}))
    );
    ipcMain.handle(
        'notes:import',
        wrap(() => importMarkdown())
    );
    ipcMain.handle(
        'notes:detach',
        wrap(sessionId => detachSession(id(sessionId)))
    );
    ipcMain.handle('notes:export', async (event, sessionId, format = 'md') => {
        try {
            return await exportSession(id(sessionId), ['md', 'txt', 'json', 'pdf', 'email'].includes(format) ? format : 'md');
        } catch (error) {
            return { success: false, error: error.message };
        }
    });
    ipcMain.handle(
        'notes:markdown',
        wrap(sessionId => sessionToMarkdown(getSession(id(sessionId))))
    );
    ipcMain.handle(
        'history:ask',
        wrap((question, sessionId) => {
            if (typeof question !== 'string' || !question.trim()) throw new Error('Question is empty');
            return askHistory(question.trim().slice(0, 2000), sessionId ? id(sessionId) : null);
        })
    );
    ipcMain.handle(
        'session:save-notepad',
        wrap(text => {
            const { sessionId } = require('./gemini').getCurrentSessionData();
            if (!sessionId) throw new Error('No active session');
            saveSession(sessionId, { notepad: String(text || '').slice(0, 100000) });
            return true;
        })
    );
    ipcMain.handle(
        'memory:reindex',
        wrap(async () => {
            const memory = require('./memory');
            memory.clearIndex();
            await memory.ensureIndexed();
            return true;
        })
    );
    ipcMain.handle(
        'usage:summary',
        wrap(() => require('./usage').getUsageSummary())
    );
}

module.exports = { generateNotes, setupNotesIpcHandlers, sessionToMarkdown, purgeOldSessions };
