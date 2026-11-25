// Post-session notes (summary, key points, action items, follow-up email),
// Markdown export, and question answering over past sessions.

const fs = require('fs');
const { ipcMain, dialog, BrowserWindow } = require('electron');
const { getSession, saveSession, getAllSessions } = require('../storage');
const { resolveRole, isProviderReady, streamChat, PROVIDERS } = require('./providers');

const MAX_SESSION_CHARS = 60000;
const MAX_HISTORY_CHARS = 45000;

function sessionToText(session, maxChars = MAX_SESSION_CHARS) {
    const lines = [];
    if (session.transcript?.length) {
        lines.push('TRANSCRIPT');
        for (const entry of session.transcript) {
            lines.push(`[${entry.speaker === 'you' ? 'You' : 'Them'}]: ${entry.text}`);
        }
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
    // Keep the beginning and the end when it is too long
    if (text.length <= maxChars) return text;
    const half = Math.floor(maxChars / 2);
    return `${text.slice(0, half)}\n...\n${text.slice(-half)}`;
}

function requireTextProvider() {
    const { providerId, model } = resolveRole('text');
    if (!isProviderReady(providerId)) {
        throw new Error(`Configure ${PROVIDERS[providerId]?.label || providerId} on the Home screen first`);
    }
    return { providerId, model };
}

async function generateNotes(sessionId) {
    const session = getSession(sessionId);
    if (!session) throw new Error('Session not found');
    const body = sessionToText(session);
    if (body.trim().length < 40) throw new Error('This session has too little content for notes');

    const { providerId, model } = requireTextProvider();
    const profile = session.profile || 'meeting';
    const prompt = `You write concise post-call notes. The call type is "${profile}". "You" is the user, "Them" is the other party.
Write in the language the conversation was held in. Use this exact Markdown structure:

## Summary
2-4 sentences.

## Key points
- bullets of what was discussed, decisions, numbers, names

## Questions asked
- each question [Them] asked, with a one-line note on how the user answered (or "not answered")

## Action items
- [ ] owner — task (only real commitments; write "None" if there are none)

## How it went
2-3 bullets of honest feedback for the user: strengths, what to improve next time.

## Follow-up email
A short, ready-to-send follow-up / thank-you email from the user. Leave placeholders like [Name] where unknown.

Session content:
${body}`;

    const notes = await streamChat({ providerId, model, messages: [{ role: 'user', content: prompt }], maxTokens: 2500, temperature: 0.3 });
    if (!notes) throw new Error('The model returned empty notes');
    saveSession(sessionId, { notes: { markdown: notes, model, createdAt: Date.now() } });
    return notes;
}

function sessionToMarkdown(session) {
    const date = new Date(session.createdAt || Number(session.sessionId)).toLocaleString();
    const parts = [`# ${session.profile ? session.profile[0].toUpperCase() + session.profile.slice(1) : 'Session'} — ${date}`, ''];
    if (session.notes?.markdown) parts.push(session.notes.markdown, '');
    if (session.transcript?.length) {
        parts.push('## Transcript', '');
        for (const e of session.transcript) {
            const time = new Date(e.timestamp).toLocaleTimeString();
            parts.push(`**${e.speaker === 'you' ? 'You' : 'Them'}** (${time}): ${e.text}  `);
        }
        parts.push('');
    }
    if (session.conversationHistory?.length) {
        parts.push('## Assistant suggestions', '');
        for (const turn of session.conversationHistory) {
            parts.push(`> ${turn.transcription.replace(/\n/g, '\n> ')}`, '', turn.ai_response, '', '---', '');
        }
    }
    if (session.screenAnalysisHistory?.length) {
        parts.push('## Screen analyses', '');
        for (const s of session.screenAnalysisHistory) parts.push(s.response, '', '---', '');
    }
    return parts.join('\n');
}

async function askHistory(question) {
    const { providerId, model } = requireTextProvider();
    const sessions = getAllSessions();
    let budget = MAX_HISTORY_CHARS;
    const blocks = [];
    for (const meta of sessions) {
        if (budget < 500) break;
        const session = getSession(meta.sessionId);
        if (!session) continue;
        const summary = session.notes?.markdown ? `NOTES:\n${session.notes.markdown}\n` : '';
        const content = summary + sessionToText(session, Math.min(12000, budget));
        if (content.trim().length < 20) continue;
        const block = `=== Session ${new Date(session.createdAt).toLocaleString()} (${session.profile || 'session'}) ===\n${content}`.slice(
            0,
            budget
        );
        budget -= block.length;
        blocks.push(block);
    }
    if (blocks.length === 0) throw new Error('No saved sessions yet');

    const prompt = `Answer the user's question using only their past session records below (most recent first). Cite the session date when relevant. If the answer is not in the records, say so.

Question: ${question}

${blocks.join('\n\n')}`;
    return streamChat({ providerId, model, messages: [{ role: 'user', content: prompt }], maxTokens: 1500, temperature: 0.2 });
}

function setupNotesIpcHandlers() {
    ipcMain.handle('notes:generate', async (event, sessionId) => {
        try {
            if (typeof sessionId !== 'string') throw new Error('Invalid session id');
            return { success: true, data: await generateNotes(sessionId) };
        } catch (error) {
            return { success: false, error: error.message };
        }
    });

    ipcMain.handle('notes:export', async (event, sessionId) => {
        try {
            if (typeof sessionId !== 'string') throw new Error('Invalid session id');
            const session = getSession(sessionId);
            if (!session) throw new Error('Session not found');
            const stamp = new Date(session.createdAt || Date.now()).toISOString().slice(0, 16).replace(/[:T]/g, '-');
            const result = await dialog.showSaveDialog(BrowserWindow.getAllWindows()[0], {
                title: 'Export session',
                defaultPath: `session-${stamp}.md`,
                filters: [{ name: 'Markdown', extensions: ['md'] }],
            });
            if (result.canceled || !result.filePath) return { success: false, canceled: true };
            fs.writeFileSync(result.filePath, sessionToMarkdown(session), 'utf8');
            return { success: true, path: result.filePath };
        } catch (error) {
            return { success: false, error: error.message };
        }
    });

    ipcMain.handle('history:ask', async (event, question) => {
        try {
            if (typeof question !== 'string' || !question.trim()) throw new Error('Question is empty');
            return { success: true, data: await askHistory(question.trim().slice(0, 2000)) };
        } catch (error) {
            return { success: false, error: error.message };
        }
    });
}

module.exports = { generateNotes, setupNotesIpcHandlers, sessionToMarkdown };
