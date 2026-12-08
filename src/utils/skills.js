// Skills: reusable instruction sets invoked from the overlay chat with /name.
// Stored locally; SKILL.md files (YAML frontmatter name/description + body) can be imported.

const fs = require('fs');
const path = require('path');
const { ipcMain, dialog, BrowserWindow } = require('electron');

// Dialogs belong to the app window, not a popped-out notes window or a hidden PDF window
const appWindow = () => BrowserWindow.getAllWindows().find(w => !w.isDestroyed() && w.webContents.getURL().startsWith('file:')) || null;
const { getConfigDir } = require('../storage');

const BUILTIN_SKILLS = [
    {
        name: 'humanize',
        description: 'Rewrite text so it sounds like a real person, not an AI',
        instructions:
            'Rewrite the text so it sounds natural and human when spoken. Remove AI tells: no "Certainly", "Great question", "delve", "leverage", "In conclusion", no em-dash chains, no lists unless needed. Use plain words, contractions and varied sentence length. Keep the meaning and facts.',
        builtIn: true,
    },
    {
        name: 'star',
        description: 'Turn an answer into a STAR story (Situation, Task, Action, Result)',
        instructions: 'Restructure the answer as a short STAR story with a measurable result. Max 120 words, spoken style.',
        builtIn: true,
    },
    {
        name: 'eli5',
        description: 'Explain like I am five',
        instructions: 'Explain the topic in very simple words with one everyday analogy. Max 80 words.',
        builtIn: true,
    },
];

function skillsPath() {
    return path.join(getConfigDir(), 'skills.json');
}

function readCustom() {
    try {
        return JSON.parse(fs.readFileSync(skillsPath(), 'utf8')).skills || [];
    } catch {
        return [];
    }
}

function writeCustom(skills) {
    fs.mkdirSync(path.dirname(skillsPath()), { recursive: true });
    fs.writeFileSync(skillsPath(), JSON.stringify({ skills }, null, 2), 'utf8');
}

function slug(name) {
    return String(name)
        .toLowerCase()
        .replace(/[^a-z0-9-]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 40);
}

function listSkills() {
    const custom = readCustom();
    const customNames = new Set(custom.map(s => s.name));
    return [...BUILTIN_SKILLS.filter(s => !customNames.has(s.name)), ...custom];
}

function getSkill(name) {
    return listSkills().find(s => s.name === slug(name)) || null;
}

function parseSkillMarkdown(text, fallbackName) {
    const match = /^---\s*\n([\s\S]*?)\n---\s*\n?([\s\S]*)$/.exec(text.replace(/\r\n/g, '\n'));
    const meta = {};
    let body = text;
    if (match) {
        body = match[2];
        for (const line of match[1].split('\n')) {
            const kv = /^(\w+):\s*(.*)$/.exec(line.trim());
            if (kv) meta[kv[1].toLowerCase()] = kv[2].replace(/^["']|["']$/g, '');
        }
    }
    const name = slug(meta.name || fallbackName);
    if (!name || !body.trim()) throw new Error('A skill needs a name and instructions');
    return { name, description: (meta.description || '').slice(0, 200), instructions: body.trim().slice(0, 12000) };
}

function saveSkill(skill) {
    const name = slug(skill.name);
    if (!name || !skill.instructions?.trim()) throw new Error('Name and instructions are required');
    const entry = {
        name,
        description: String(skill.description || '').slice(0, 200),
        instructions: String(skill.instructions).trim().slice(0, 12000),
    };
    const skills = readCustom().filter(s => s.name !== name);
    skills.push(entry);
    writeCustom(skills);
    return entry;
}

function setupSkillsIpcHandlers() {
    ipcMain.handle('skills:list', async () => ({ success: true, data: listSkills() }));

    ipcMain.handle('skills:save', async (event, skill) => {
        try {
            return { success: true, data: saveSkill(skill || {}) };
        } catch (error) {
            return { success: false, error: error.message };
        }
    });

    ipcMain.handle('skills:delete', async (event, name) => {
        writeCustom(readCustom().filter(s => s.name !== slug(name)));
        return { success: true };
    });

    ipcMain.handle('skills:import', async () => {
        const result = await dialog.showOpenDialog(appWindow(), {
            title: 'Import SKILL.md',
            properties: ['openFile', 'multiSelections'],
            filters: [{ name: 'Skill', extensions: ['md', 'markdown', 'txt'] }],
        });
        if (result.canceled) return { success: true, data: [] };
        const added = [];
        const errors = [];
        for (const file of result.filePaths) {
            try {
                const fallback =
                    path.basename(file).toLowerCase() === 'skill.md' ? path.basename(path.dirname(file)) : path.basename(file, path.extname(file));
                added.push(saveSkill(parseSkillMarkdown(fs.readFileSync(file, 'utf8'), fallback)));
            } catch (error) {
                errors.push(`${path.basename(file)}: ${error.message}`);
            }
        }
        return { success: true, data: added, errors };
    });
}

module.exports = { listSkills, getSkill, parseSkillMarkdown, setupSkillsIpcHandlers };
