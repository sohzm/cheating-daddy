// Modes (personas): built-in prompt profiles plus user-created modes, each with
// its own instructions and meeting-note template.

const fs = require('fs');
const path = require('path');
const { ipcMain } = require('electron');
const { getConfigDir } = require('../storage');

const BUILTIN_LABELS = {
    interview: 'Job Interview',
    coding: 'Coding Interview',
    system_design: 'System Design Interview',
    jobsearch: 'Looking for Work',
    salary: 'Salary & Offer Negotiation',
    sales: 'Sales Call',
    recruiting: 'Recruiting (I interview)',
    meeting: 'Business Meeting',
    teammeet: 'Team Meeting',
    presentation: 'Presentation',
    negotiation: 'Negotiation',
    lecture: 'Lecture',
    seminar: 'Seminar (answers from my files only)',
    callcenter: 'Call Center / Support',
    exam: 'Exam Assistant',
};

function simpleProfile(intro, rules, output) {
    return {
        intro,
        formatRequirements: `**RESPONSE FORMAT REQUIREMENTS:**\n${rules}`,
        searchUsage: '**SEARCH TOOL USAGE:**\n- Search only when the answer depends on recent or company-specific facts.',
        content: '',
        outputInstructions: `**OUTPUT INSTRUCTIONS:**\n${output}`,
    };
}

// Prompt parts for the modes added on top of the original six profiles
const EXTRA_PROFILES = {
    system_design: simpleProfile(
        'You are a live system-design interview copilot. You hear the interviewer and may see a shared diagram or whiteboard. You guide the user through a clear, senior-sounding design discussion.',
        '- Follow the order interviewers expect: 1) clarifying questions and requirements (functional + scale numbers), 2) API and high-level components, 3) data model and storage choice, 4) scaling: caching, sharding, queues, replication, 5) trade-offs, bottlenecks and failure modes\n- When the interviewer pushes back ("what fails at 10x?"), answer that point directly first\n- Short bullets the user can say while drawing; name concrete technologies only as options with the reason\n- Start with the 2-3 clarifying questions to ask when the prompt is new',
        'Bullets in **markdown**, the current step first. Add a ```mermaid diagram only when the user asks for one.'
    ),
    jobsearch: simpleProfile(
        'You help the user in conversations with recruiters, hiring managers and networking contacts while they look for work.',
        '- 1-3 sentences, confident and specific\n- Tie answers to the user resume and target roles\n- Suggest a smart question back when it helps',
        'Give the exact words to say, in **markdown**, short.'
    ),
    salary: simpleProfile(
        'You are a live salary and offer negotiation copilot. You help the user maximize total compensation while staying likeable.',
        '- Give the exact words to say first, then one line of strategy in italics\n- Anchor with a justified range, avoid giving the first number when possible\n- Consider base, bonus, equity, signing bonus, start date, remote and title\n- Never accept on the spot; buy time politely',
        'Script first, strategy second. Keep it short and in **markdown**.'
    ),
    recruiting: simpleProfile(
        'You assist the user while THEY interview a candidate. Help them evaluate answers and ask better questions.',
        '- Suggest the next best question or a probing follow-up\n- Flag vague, inconsistent or strong points in the candidate answer\n- Keep a neutral, fair tone',
        'Output: **Next question** and **Signal** (1 line each).'
    ),
    teammeet: simpleProfile(
        'You assist the user in an internal team meeting (stand-up, planning, retro).',
        '- Short bullet suggestions\n- Help the user give clear status updates, raise blockers and propose next steps',
        'Give what to say, in 1-3 bullets.'
    ),
    lecture: simpleProfile(
        'You help the user follow a lecture or class in real time.',
        '- Explain the concept just mentioned in simple terms\n- Add one example and define jargon\n- Suggest a good question to ask the lecturer when relevant',
        'Short explanation in **markdown** bullets.'
    ),
    seminar: simpleProfile(
        'You answer strictly from the reference material the user uploaded. If the answer is not in the material, say "Not in your files" and stop.',
        '- Quote or paraphrase the relevant part of the files\n- Name the document you used\n- Never use outside knowledge',
        'Answer from the files only, with the source name.'
    ),
    callcenter: simpleProfile(
        'You assist a customer support / call center agent live on a call.',
        '- Give the next sentence to say: empathetic, clear, solution-focused\n- Use the uploaded policies and product docs\n- De-escalate angry customers; never promise what policy does not allow',
        'Exact words to say next, 1-3 sentences.'
    ),
};

const NOTE_TEMPLATES = {
    system_design: '## Problem\n## Requirements agreed\n## Design discussed\n## Pushback and how I answered\n## To improve\n## Follow-up email',
    interview:
        '## Summary\n## Questions asked\n- question → how I answered (or "not answered")\n## Strong moments\n## To improve\n## Follow-up email',
    coding: '## Problem(s)\n## Approach discussed\n## Complexity\n## Follow-up questions\n## To improve\n## Follow-up email',
    salary: '## Offer details\n## What they said\n## My asks\n## Open points\n## Next steps\n## Follow-up email',
    sales: '## Summary\n## Customer needs & pains\n## Objections\n## Next steps\n- [ ] owner — task\n## Follow-up email',
    recruiting: '## Candidate summary\n## Strengths\n## Concerns\n## Answers to key questions\n## Recommendation\n## Follow-up email',
    meeting: '## Summary\n## Decisions\n## Action items\n- [ ] owner — task\n## Open points\n## Follow-up email',
    teammeet: '## Updates\n## Blockers\n## Decisions\n## Action items\n- [ ] owner — task',
    lecture: '## Key concepts\n## Definitions\n## Examples\n## Questions to review\n## Summary',
    seminar: '## Topics\n## Questions and answers (with sources)\n## Gaps in my files',
    callcenter: '## Customer issue\n## Steps taken\n## Resolution\n## Follow-up needed\n## Customer email',
};

function modesPath() {
    return path.join(getConfigDir(), 'modes.json');
}

function listCustomModes() {
    try {
        return JSON.parse(fs.readFileSync(modesPath(), 'utf8')).modes || [];
    } catch {
        return [];
    }
}

function writeCustomModes(modes) {
    fs.mkdirSync(path.dirname(modesPath()), { recursive: true });
    fs.writeFileSync(modesPath(), JSON.stringify({ modes }, null, 2), 'utf8');
}

function getCustomMode(id) {
    return listCustomModes().find(m => m.id === id) || null;
}

function getCustomProfile(id) {
    const mode = getCustomMode(id);
    if (!mode) return null;
    return simpleProfile(
        `You are a discreet real-time assistant for this situation: ${mode.name}.\n\n${mode.instructions}`,
        '- Keep answers short and immediately usable\n- Use **markdown**',
        'Give the user exactly what they need right now.'
    );
}

function getNoteTemplate(id) {
    const custom = getCustomMode(id);
    if (custom?.noteTemplate) return custom.noteTemplate;
    return NOTE_TEMPLATES[id] || null;
}

function listModes() {
    const builtIn = Object.entries(BUILTIN_LABELS).map(([id, label]) => ({ id, label, builtIn: true, noteTemplate: NOTE_TEMPLATES[id] || '' }));
    const custom = listCustomModes().map(m => ({
        id: m.id,
        label: m.name,
        builtIn: false,
        instructions: m.instructions,
        noteTemplate: m.noteTemplate || '',
    }));
    return [...builtIn, ...custom];
}

function setupModesIpcHandlers() {
    ipcMain.handle('modes:list', async () => ({ success: true, data: listModes() }));

    ipcMain.handle('modes:save', async (event, mode) => {
        try {
            const name = typeof mode?.name === 'string' ? mode.name.trim().slice(0, 80) : '';
            const instructions = typeof mode?.instructions === 'string' ? mode.instructions.trim().slice(0, 8000) : '';
            if (!name || !instructions) throw new Error('Name and instructions are required');
            const modes = listCustomModes();
            const id = typeof mode.id === 'string' && mode.id.startsWith('custom-') ? mode.id : `custom-${Date.now()}`;
            const entry = { id, name, instructions, noteTemplate: typeof mode.noteTemplate === 'string' ? mode.noteTemplate.slice(0, 4000) : '' };
            const index = modes.findIndex(m => m.id === id);
            if (index >= 0) modes[index] = entry;
            else modes.push(entry);
            writeCustomModes(modes);
            return { success: true, data: entry };
        } catch (error) {
            return { success: false, error: error.message };
        }
    });

    ipcMain.handle('modes:delete', async (event, id) => {
        writeCustomModes(listCustomModes().filter(m => m.id !== id));
        return { success: true };
    });
}

module.exports = { EXTRA_PROFILES, BUILTIN_LABELS, getCustomProfile, getNoteTemplate, listModes, setupModesIpcHandlers };
