// Interview prep tools: guided context assistant, Role Insight (job-description
// requirement coverage scoring) and company research dossiers.

const { ipcMain } = require('electron');
const { listDocuments, getPreferences } = require('../storage');
const { resolveRole, isProviderReady, streamChat, getProviderKey, findFallback, PROVIDERS } = require('./providers');

function textTarget() {
    const target = resolveRole('text');
    if (!isProviderReady(target.providerId)) throw new Error(`Configure ${PROVIDERS[target.providerId]?.label} on the Home screen first`);
    return target;
}

function parseJson(raw) {
    const start = raw.indexOf('{');
    const end = raw.lastIndexOf('}');
    if (start === -1 || end === -1) throw new Error('The model did not return JSON');
    return JSON.parse(raw.slice(start, end + 1));
}

function docsOfKind(kind) {
    return listDocuments().filter(d => d.kind === kind && d.text);
}

// ── Guided context assistant ──

const CONTEXT_ASSISTANT_PROMPT = `You help the user prepare context for a live call assistant (interview, meeting, sales call...).
Collect: the situation and goal, their role/background, the company or people involved, the role or agenda, and how they want answers (tone, length).
Ask ONE short focused question at a time, only for important missing details. When a question has common answers, end your message with a line "CHOICES: option 1 | option 2 | option 3".
When you have enough, reply with "CONTEXT READY" on the first line, followed by a clean context summary (max 180 words, written in second person as instructions for the assistant). Answer in the user's language. Links: keep them in the summary but do not claim to have opened them.`;

async function contextAssistant(messages) {
    const target = textTarget();
    const resume = docsOfKind('resume')[0];
    const extra = resume
        ? `\n\nThe user's resume is already uploaded (${resume.name}); do not ask for details it contains:\n${resume.text.slice(0, 6000)}`
        : '';
    const reply = await streamChat({
        ...target,
        maxTokens: 700,
        temperature: 0.4,
        messages: [{ role: 'system', content: CONTEXT_ASSISTANT_PROMPT + extra }, ...messages.slice(-20)],
    });
    const ready = /^\s*CONTEXT READY/i.test(reply);
    let text = reply;
    let choices = [];
    const choiceMatch = /\n?CHOICES:\s*(.+)\s*$/i.exec(reply);
    if (choiceMatch) {
        choices = choiceMatch[1]
            .split('|')
            .map(c => c.trim())
            .filter(Boolean)
            .slice(0, 5);
        text = reply.slice(0, choiceMatch.index).trim();
    }
    return { reply: text, ready, summary: ready ? text.replace(/^\s*CONTEXT READY[:\s]*/i, '').trim() : '', choices };
}

// ── Instruction writer: job description (+ CV, + earlier instruction sets) -> ready custom instructions ──

const INSTRUCTION_WRITER_PROMPT = `You write "custom instructions" for a live call assistant. During the call the assistant hears the other side and suggests what the user should say.
From the SOURCE (usually a job ad or notes about the call), the user's CV and the user's earlier instruction sets, write ONE new instruction set for this specific call.

Use exactly these sections, in English, as plain text with "# " headings:
# CONTEXT - who the user is (name, city), what the call is (company, role, who calls, format if known), the key facts from the source: duties, requirements, what they offer, pay range if given. Say what is unknown (e.g. what the company sells) and that the assistant must not invent it.
# LANGUAGE - answer in the language the other person speaks; if the source is not in English, say the call is probably in that language and answers must sound natural in it, not translated.
# MY STORY FOR THIS ROLE - the user's real experience mapped to this role's duties and requirements, strongest match first, with concrete facts and numbers from the CV or earlier sets. Say what to lead with and what to keep low-key if it does not fit this employer.
# TYPICAL QUESTIONS - how to handle the questions this call will most likely contain (tell me about yourself, why this role, the mandatory requirements, salary, start date, weaknesses), short guidance each. Salary: if the source gives a range, aim for its upper part and never below its bottom; if not, write "[FILL IN: my range]" and say to ask their budget first.
# HONEST LIMITS - what the user has not done (from the CV and earlier sets); never invent experience, numbers or dates.
# HOW TO RESPOND - first person, short spoken sentences (max 2-3), most important point first; after every answer one line starting "Ask:" with one short question for the other person in their language; list 5-8 good questions for this call; no buzzwords or flattery.

Rules: every fact, number, employer detail and limit must appear in the inputs - if it is not there, leave it out (do not add staff counts, team sizes, years or achievements the inputs do not state). Never invent company details. Use "[FILL IN: ...]" for anything the user must decide. Write the user's story in first person ("I"), the other sections as instructions. Keep it under 650 words. Output only the instruction set, nothing before or after it.`;

async function writeInstructions({ source, examples }) {
    const jobDocs = docsOfKind('job_description');
    const resume = docsOfKind('resume')[0];
    const parts = [];
    if (source.trim()) parts.push(`SOURCE (pasted by the user):\n${source.trim().slice(0, 12000)}`);
    for (const doc of jobDocs.slice(0, 2)) parts.push(`SOURCE (uploaded job description "${doc.name}"):\n${doc.text.slice(0, 8000)}`);
    if (!parts.length) throw new Error('Paste the job ad into the box, or add it under "Resume, job description and files" as Job description');
    if (resume) parts.push(`MY CV ("${resume.name}"):\n${resume.text.slice(0, 8000)}`);
    for (const ex of examples.slice(0, 2))
        parts.push(`MY EARLIER INSTRUCTION SET "${ex.name}" (for my background and style; its call is a different one):\n${ex.text.slice(0, 5000)}`);

    const messages = [
        { role: 'system', content: INSTRUCTION_WRITER_PROMPT },
        { role: 'user', content: parts.join('\n\n=====\n\n') },
    ];
    let target = textTarget();
    const tried = [];
    for (;;) {
        try {
            const text = await streamChat({ ...target, maxTokens: 2500, temperature: 0.2, messages });
            const clean = text.replace(/^```[a-z]*\s*|\s*```$/g, '').trim();
            if (!clean) throw new Error('The model returned an empty answer');
            return { text: clean, provider: `${PROVIDERS[target.providerId]?.label} · ${target.model}` };
        } catch (error) {
            // Free tiers hit per-minute limits: try the next configured provider
            tried.push(target.providerId);
            const next = error.status === 429 ? findFallback('text', tried) : null;
            if (!next) throw error;
            target = next;
        }
    }
}

// ── Role Insight ──

async function roleInsight({ jobText, resumeText }) {
    const target = textTarget();
    const jd =
        jobText?.trim() ||
        docsOfKind('job_description')
            .map(d => d.text)
            .join('\n\n');
    const resume =
        resumeText?.trim() ||
        docsOfKind('resume')
            .map(d => d.text)
            .join('\n\n');
    if (!jd) throw new Error('Add a job description (upload it in AI Customization or paste it here)');
    if (!resume) throw new Error('Upload your resume in AI Customization first');

    const raw = await streamChat({
        ...target,
        maxTokens: 3000,
        temperature: 0.2,
        messages: [
            {
                role: 'user',
                content: `Extract every requirement from the job description and assess it against the resume.
Return JSON only:
{"role": "job title", "score": 0-100 overall coverage, "summary": "2 sentences",
 "requirements": [{"requirement": "...", "importance": "must|nice", "coverage": "strong|partial|missing", "evidence": "what in the resume supports it, or empty", "talkingPoint": "one sentence the candidate can say in the interview, honest about gaps"}],
 "likelyQuestions": ["5 interview questions this role will probably ask"]}

JOB DESCRIPTION:
${jd.slice(0, 15000)}

RESUME:
${resume.slice(0, 15000)}`,
            },
        ],
    });
    return parseJson(raw);
}

// ── Company research ──

async function companyResearch(company, focus) {
    const name = String(company || '').trim();
    if (!name) throw new Error('Enter a company name');
    const prompt = `Write a concise interview-prep dossier about the company "${name}"${focus ? ` (focus: ${focus})` : ''}.
Sections: ## What they do, ## Products & customers, ## Size, funding & recent news, ## Culture & values, ## Tech stack (if known), ## Smart questions to ask them, ## How to pitch myself.
Bullets, max 350 words. Say when information may be outdated.`;

    // Prefer Gemini with Google Search grounding for up-to-date facts
    const geminiKey = getProviderKey('gemini');
    if (geminiKey) {
        try {
            const { GoogleGenAI } = require('@google/genai');
            const ai = new GoogleGenAI({ apiKey: geminiKey });
            for (const model of ['gemini-flash-latest', 'gemini-flash-lite-latest']) {
                try {
                    const response = await ai.models.generateContent({ model, contents: prompt, config: { tools: [{ googleSearch: {} }] } });
                    const sources = (response.candidates?.[0]?.groundingMetadata?.groundingChunks || [])
                        .map(c => c.web)
                        .filter(Boolean)
                        .slice(0, 8);
                    const text = response.text || '';
                    if (text) {
                        const sourceList = sources.length
                            ? `\n\n**Sources:** ${sources.map(s => `[${s.title || 'link'}](${s.uri})`).join(' · ')}`
                            : '';
                        return { markdown: text + sourceList, grounded: true, model };
                    }
                } catch (error) {
                    console.warn(`[Insights] ${model} search failed:`, error.message);
                }
            }
        } catch (error) {
            console.warn('[Insights] Gemini search unavailable:', error.message);
        }
    }

    const target = textTarget();
    const text = await streamChat({ ...target, maxTokens: 1500, temperature: 0.3, messages: [{ role: 'user', content: prompt }] });
    const why = geminiKey ? 'Gemini web search was unavailable (quota or error)' : 'add a Gemini key for live search results';
    return {
        markdown: `_Written from the model's training knowledge without a web search (${why})._\n\n${text}`,
        grounded: false,
        model: target.model,
    };
}

function setupInsightsIpcHandlers() {
    const wrap = fn => async (event, payload) => {
        try {
            return { success: true, data: await fn(payload || {}) };
        } catch (error) {
            return { success: false, error: error.message };
        }
    };

    ipcMain.handle(
        'insights:context-assistant',
        wrap(({ messages }) => {
            if (!Array.isArray(messages)) throw new Error('Invalid conversation');
            const clean = messages
                .filter(m => (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
                .map(m => ({ role: m.role, content: m.content.slice(0, 6000) }));
            return contextAssistant(clean);
        })
    );
    ipcMain.handle(
        'insights:role',
        wrap(({ jobText, resumeText }) =>
            roleInsight({ jobText: typeof jobText === 'string' ? jobText : '', resumeText: typeof resumeText === 'string' ? resumeText : '' })
        )
    );
    ipcMain.handle(
        'insights:write-instructions',
        wrap(({ source, examples }) =>
            writeInstructions({
                source: typeof source === 'string' ? source : '',
                examples: (Array.isArray(examples) ? examples : [])
                    .filter(e => e && typeof e.text === 'string')
                    .map(e => ({ name: String(e.name || '').slice(0, 60), text: e.text })),
            })
        )
    );
    ipcMain.handle(
        'insights:company',
        wrap(({ company, focus }) => companyResearch(String(company || '').slice(0, 200), String(focus || '').slice(0, 300)))
    );
}

module.exports = { setupInsightsIpcHandlers, roleInsight, companyResearch, contextAssistant, writeInstructions };
