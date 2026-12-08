// Reference documents (resume, job description, notes) that are injected into
// the system prompt of every session. Text is extracted locally; nothing is
// uploaded except as part of the prompt to the provider you chose.

const fs = require('fs');
const path = require('path');
const { ipcMain, dialog, BrowserWindow } = require('electron');

// Dialogs belong to the app window, not a popped-out notes window or a hidden PDF window
const appWindow = () => BrowserWindow.getAllWindows().find(w => !w.isDestroyed() && w.webContents.getURL().startsWith('file:')) || null;
const { listDocuments, getDocument, saveDocument, deleteDocument } = require('../storage');

const MAX_FILE_BYTES = 20 * 1024 * 1024;
const MAX_DOC_CHARS = 40000;
const MAX_CONTEXT_CHARS = 30000;
const DOC_KINDS = ['resume', 'job_description', 'company', 'notes', 'other'];
const TEXT_EXTENSIONS = ['.txt', '.md', '.markdown', '.csv', '.json', '.yaml', '.yml', '.html', '.htm', '.rtf', '.log'];

function guessKind(fileName) {
    const lower = fileName.toLowerCase();
    if (/(cv|resume|résumé)/.test(lower)) return 'resume';
    if (/(jd|job|position|role|vacancy|posting)/.test(lower)) return 'job_description';
    if (/(company|about)/.test(lower)) return 'company';
    return 'other';
}

function normalizeText(text) {
    return text
        .replace(/\r\n/g, '\n')
        .replace(/[ \t]+\n/g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
}

async function extractText(filePath) {
    const ext = path.extname(filePath).toLowerCase();
    const stat = fs.statSync(filePath);
    if (stat.size > MAX_FILE_BYTES) throw new Error('File is larger than 20 MB');
    const buffer = fs.readFileSync(filePath);

    if (ext === '.pdf') {
        // Require the lib entry directly: the package index runs a debug self-test.
        const pdfParse = require('pdf-parse/lib/pdf-parse.js');
        const result = await pdfParse(buffer);
        return result.text || '';
    }
    if (ext === '.docx') {
        const mammoth = require('mammoth');
        const result = await mammoth.extractRawText({ buffer });
        return result.value || '';
    }
    if (TEXT_EXTENSIONS.includes(ext)) {
        let text = buffer.toString('utf8');
        if (ext === '.html' || ext === '.htm')
            text = text.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, '').replace(/<[^>]+>/g, ' ');
        return text;
    }
    throw new Error(`Unsupported file type: ${ext || 'unknown'} (use PDF, DOCX, TXT or MD)`);
}

function createDocument({ name, text, kind, source }) {
    const clean = normalizeText(text);
    if (!clean) throw new Error('No text could be extracted from this file');
    const doc = {
        id: `${Date.now()}${Math.floor(Math.random() * 1000)}`,
        name: String(name).slice(0, 200),
        kind: DOC_KINDS.includes(kind) ? kind : 'other',
        enabled: true,
        source: source || 'paste',
        addedAt: Date.now(),
        truncated: clean.length > MAX_DOC_CHARS,
        text: clean.slice(0, MAX_DOC_CHARS),
    };
    doc.chars = doc.text.length;
    saveDocument(doc);
    return doc;
}

function summarize(doc) {
    const { text, ...meta } = doc;
    return { ...meta, preview: text.slice(0, 240) };
}

const KIND_LABELS = {
    resume: "Candidate's resume / CV",
    job_description: 'Job description',
    company: 'Company information',
    notes: 'Prep notes',
    other: 'Reference document',
};

/** Builds the reference-material block appended to system prompts. */
function buildDocumentContext() {
    const docs = listDocuments().filter(d => d.enabled && d.text);
    if (docs.length === 0) return '';

    // Resume and JD first, they matter most for answers
    const order = { resume: 0, job_description: 1, company: 2, notes: 3, other: 4 };
    docs.sort((a, b) => (order[a.kind] ?? 9) - (order[b.kind] ?? 9));

    let budget = MAX_CONTEXT_CHARS;
    const sections = [];
    for (const doc of docs) {
        if (budget <= 200) break;
        const body = doc.text.slice(0, budget);
        budget -= body.length;
        sections.push(`### ${KIND_LABELS[doc.kind] || 'Reference document'}: ${doc.name}\n${body}`);
    }

    return `\n\nREFERENCE MATERIAL (uploaded by the user; ground answers in it, use the user's real experience and the role's requirements, never invent facts that contradict it)\n=====\n${sections.join('\n\n')}\n=====\n`;
}

function setupDocumentIpcHandlers() {
    ipcMain.handle('documents:list', async () => {
        try {
            return { success: true, data: listDocuments().map(summarize) };
        } catch (error) {
            return { success: false, error: error.message };
        }
    });

    ipcMain.handle('documents:import', async () => {
        const window = appWindow();
        const result = await dialog.showOpenDialog(window, {
            title: 'Add resume, job description or reference file',
            properties: ['openFile', 'multiSelections'],
            filters: [
                { name: 'Documents', extensions: ['pdf', 'docx', 'txt', 'md', 'markdown', 'csv', 'json', 'html', 'htm'] },
                { name: 'All files', extensions: ['*'] },
            ],
        });
        if (result.canceled) return { success: true, data: [] };

        const added = [];
        const errors = [];
        for (const filePath of result.filePaths) {
            try {
                const text = await extractText(filePath);
                const name = path.basename(filePath);
                added.push(summarize(createDocument({ name, text, kind: guessKind(name), source: 'file' })));
            } catch (error) {
                errors.push(`${path.basename(filePath)}: ${error.message}`);
            }
        }
        return { success: errors.length === 0 || added.length > 0, data: added, errors };
    });

    ipcMain.handle('documents:add-text', async (event, payload) => {
        try {
            if (!payload || typeof payload.text !== 'string' || !payload.text.trim()) throw new Error('Text is empty');
            const doc = createDocument({
                name: typeof payload.name === 'string' && payload.name.trim() ? payload.name.trim() : 'Pasted text',
                text: payload.text,
                kind: payload.kind,
                source: 'paste',
            });
            return { success: true, data: summarize(doc) };
        } catch (error) {
            return { success: false, error: error.message };
        }
    });

    ipcMain.handle('documents:update', async (event, id, changes) => {
        try {
            const doc = getDocument(id);
            if (!doc) throw new Error('Document not found');
            if (changes && typeof changes.enabled === 'boolean') doc.enabled = changes.enabled;
            if (changes && DOC_KINDS.includes(changes.kind)) doc.kind = changes.kind;
            if (changes && typeof changes.name === 'string' && changes.name.trim()) doc.name = changes.name.trim().slice(0, 200);
            saveDocument(doc);
            return { success: true, data: summarize(doc) };
        } catch (error) {
            return { success: false, error: error.message };
        }
    });

    ipcMain.handle('documents:delete', async (event, id) => {
        return { success: deleteDocument(id) };
    });
}

module.exports = {
    buildDocumentContext,
    setupDocumentIpcHandlers,
    extractText,
    DOC_KINDS,
};
