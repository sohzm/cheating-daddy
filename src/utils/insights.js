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
# MY STORY FOR THIS ROLE - the user's real experience mapped to this role's duties and requirements, strongest match first, with concrete facts and numbers from MY CV and MY ABOUT ME only (never from the format examples). Say what to lead with and what to keep low-key if it does not fit this employer.
# TYPICAL QUESTIONS - how to handle the questions this call will most likely contain (tell me about yourself, why this role, the mandatory requirements, salary, start date, weaknesses), short guidance each. Salary: if the source gives a range, aim for its upper part and never below its bottom; if not, write "[FILL IN: my range]" and say to ask their budget first.
# HONEST LIMITS - what the user has not done (from MY CV and MY ABOUT ME, and the ad's requirements the CV does not show); never invent experience, numbers or dates.
# HOW TO RESPOND - first person, short spoken sentences (max 2-3), most important point first; after every answer one line starting "Ask:" with one short question for the other person in their language; list 5-8 good questions for this call; no buzzwords or flattery.

Rules: FORMAT EXAMPLES show only the shape and tone; they may contain mistakes, so never copy a fact, number, tool or achievement from them. A requirement in the job ad is NOT the user's experience: never claim a tool, skill or result just because the ad asks for it. Every fact about the user must appear in MY CV or MY ABOUT ME; every fact, number, employer detail and limit must appear in the inputs - if it is not there, leave it out (do not add staff counts, team sizes, years or achievements the inputs do not state). Never invent company details. Use "[FILL IN: ...]" for anything the user must decide. Write the user's story in first person ("I"), the other sections as instructions. Keep it under 650 words. Output only the instruction set, nothing before or after it.`;

async function writeInstructions({ source, examples }) {
    const jobDocs = docsOfKind('job_description');
    const resume = docsOfKind('resume')[0];
    const parts = [];
    if (source.trim()) parts.push(`SOURCE (pasted by the user):\n${source.trim().slice(0, 12000)}`);
    for (const doc of jobDocs.slice(0, 2)) parts.push(`SOURCE (uploaded job description "${doc.name}"):\n${doc.text.slice(0, 8000)}`);
    if (!parts.length) throw new Error('Paste the job ad into the box, or add it under "Resume, job description and files" as Job description');
    if (resume) parts.push(`MY CV ("${resume.name}"):\n${resume.text.slice(0, 8000)}`);
    const aboutMe = require('./prompts').getPersonalContext();
    if (aboutMe)
        parts.push(
            `MY "ABOUT ME" PROFILE (used separately in every call; do not repeat it in full, only map the relevant facts to this role):${aboutMe}`
        );
    if (!resume && !aboutMe) throw new Error('Add your CV or fill About me first, so the instructions use your real experience');
    for (const ex of examples.slice(0, 2))
        parts.push(
            `FORMAT EXAMPLE "${ex.name}" (shape and tone only, never a source of facts; its call is a different one):\n${ex.text.slice(0, 5000)}`
        );

    const messages = [
        { role: 'system', content: INSTRUCTION_WRITER_PROMPT },
        { role: 'user', content: parts.join('\n\n=====\n\n') },
    ];
    let target = textTarget();
    const tried = [];
    for (;;) {
        try {
            const text = await streamChat({ ...target, maxTokens: 2500, temperature: 0.2, messages });
            const facts = [source, ...jobDocs.map(d => d.text), resume?.text || '', aboutMe].join('\n');
            const clean = flagUnsupported(text.replace(/^```[a-z]*\s*|\s*```$/g, '').trim(), facts);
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

// ── About me: draft the personal profile from the CV and earlier instruction sets ──

const PROFILE_WRITER_PROMPT = `You prepare the "About me" profile a live call assistant uses in every call (interviews, recruiter calls, business calls).
From the user's CV, write these fields. Use only what the CV says: never invent, never round up, never upgrade a claim (e.g. "used" must not become "built", "helped" must not become "led"). Keep names, dates and numbers exact. Leave out anything the CV does not state; for formalities the CV does not state write "[FILL IN: ...]". Write in English, short lines starting with "- ".
- facts: name, city, contact-free basics (languages with levels, education, certifications, driving licence, remote/relocation stance if stated).
- experience: every job/role with dates and 2-4 concrete achievements with numbers; projects.
- say: strengths and short stories worth telling, each tied to a fact.
- avoid: honest limits visible from the CV (e.g. no degree in X, no experience with Y); never claim anything beyond the CV.
- formalities: availability/start date, salary approach, location, work format - only if stated; otherwise "[FILL IN: ...]".
- style: leave empty ("") - the user writes it.
Return ONLY a JSON object with string fields: facts, experience, say, avoid, formalities, style.`;

// Lines with a number that is not in the sources get a visible mark, so a made-up figure cannot slip through
function flagUnsupported(text, sourceText) {
    const plain = String(sourceText || '').replace(/[\s,.\u00a0\u202f']/g, '');
    return String(text)
        .split('\n')
        .map(line => {
            if (/^\s*#/.test(line) || line.includes('[FILL IN')) return line;
            const numbers = (line.match(/\d[\d\s,.\u00a0\u202f']*\d|\d/g) || []).map(n => n.replace(/[\s,.\u00a0\u202f']/g, ''));
            const missing = numbers.filter(n => !plain.includes(n));
            return missing.length ? `${line} [CHECK: ${missing.join(', ')} not in your CV or the ad]` : line;
        })
        .join('\n');
}

async function profileFromCv() {
    const resumes = docsOfKind('resume');
    if (!resumes.length) throw new Error('Add your CV first (Add CV). Only the CV is used, so nothing is taken from older instructions.');
    const parts = [];
    for (const doc of resumes.slice(0, 2)) parts.push(`CV "${doc.name}":\n${doc.text.slice(0, 12000)}`);
    const cvText = resumes.map(d => d.text).join('\n');
    const messages = [
        { role: 'system', content: PROFILE_WRITER_PROMPT },
        { role: 'user', content: parts.join('\n\n=====\n\n') },
    ];
    let target = textTarget();
    const tried = [];
    for (;;) {
        try {
            const raw = await streamChat({ ...target, maxTokens: 2500, temperature: 0, messages });
            const json = parseJson(raw);
            const out = {};
            for (const key of ['facts', 'experience', 'say', 'avoid', 'formalities', 'style']) {
                const value = json[key];
                const text = Array.isArray(value) ? value.map(v => `- ${String(v).replace(/^-\s*/, '')}`).join('\n') : String(value || '').trim();
                // Contact details are not needed in the call and are not sent with every answer
                const noContacts = text
                    .split('\n')
                    .filter(line => !/@|\+?\d[\d\s()-]{7,}\d|linkedin|e-?mail|phone|телефон/i.test(line))
                    .join('\n');
                out[key] = flagUnsupported(noContacts, cvText).replace(/not in your CV or the ad/g, 'not in your CV');
            }
            return out;
        } catch (error) {
            tried.push(target.providerId);
            const next = error.status === 429 ? findFallback('text', tried) : null;
            if (!next) throw error;
            target = next;
        }
    }
}

// ── Rehearsal: likely questions, spoken answers, feedback ──

function callMaterial() {
    const prefs = getPreferences();
    const parts = [];
    if ((prefs.customPrompt || '').trim()) parts.push(`CALL INSTRUCTIONS (job ad and plan):\n${prefs.customPrompt.slice(0, 9000)}`);
    const aboutMe = require('./prompts').getPersonalContext();
    if (aboutMe) parts.push(aboutMe.trim());
    for (const doc of docsOfKind('resume').slice(0, 1)) parts.push(`CV "${doc.name}":\n${doc.text.slice(0, 7000)}`);
    for (const doc of docsOfKind('job_description').slice(0, 1)) parts.push(`JOB DESCRIPTION "${doc.name}":\n${doc.text.slice(0, 5000)}`);
    const bg = String(prefs.selectedLanguage || '').startsWith('bg');
    return { text: parts.join('\n\n=====\n\n'), bg, honesty: prefs.answerHonesty === 'confident' ? 'confident' : 'strict' };
}

async function chatWithFallback(messages, { maxTokens = 1500, temperature = 0.3 } = {}) {
    let target = textTarget();
    const tried = [];
    for (;;) {
        try {
            return await streamChat({ ...target, maxTokens, temperature, messages });
        } catch (error) {
            tried.push(target.providerId);
            const next = error.status === 429 ? findFallback('text', tried) : null;
            if (!next) throw error;
            target = next;
        }
    }
}

async function rehearsalQuestions() {
    const material = callMaterial();
    if (!material.text) throw new Error('Load a set in Job Instructions or fill About me first, so the questions fit the call');
    const raw = await chatWithFallback(
        [
            {
                role: 'system',
                content: `You are the interviewer / recruiter / other party of the call described below, and you are questioning the USER (the candidate described in ABOUT ME and the CV). Write the 8 questions YOU would ask THE USER, addressed to them ("you"), about them - never questions the user would ask you, and ignore any "Ask:" lines in the instructions. Write the 8 questions most likely to be asked, in the order a real call would go: 1 opener, 4 about the role and the user's experience (pick the ones where the user's CV is weakest against the requirements too), 1 behavioral, 1 about motivation, 1 about salary/availability/formalities. Write them ${material.bg ? 'in Bulgarian, the way a recruiter from Varna would ask them' : 'in natural spoken English'}. Return ONLY JSON: {"questions":[{"q":"the question","focus":"what a good answer must show, 6-12 words"}]}`,
            },
            { role: 'user', content: material.text },
        ],
        { maxTokens: 1500, temperature: 0.5 }
    );
    const json = parseJson(raw);
    const questions = (json.questions || []).filter(q => q && q.q).slice(0, 10);
    if (!questions.length) throw new Error('No questions came back, try again');
    return { questions, bg: material.bg };
}

async function rehearsalTranscribe({ pcmBase64 }) {
    const { transcribe } = require('./providers');
    const pcm16k = Buffer.from(String(pcmBase64 || ''), 'base64');
    if (pcm16k.length < 16000) throw new Error('The recording is too short');
    const { providerId, model } = resolveRole('stt');
    const prefs = getPreferences();
    const language = String(prefs.selectedLanguage || 'en-US').split('-')[0];
    const text = (await transcribe({ providerId, model, pcm16k, language })).trim();
    if (text.replace(/[^\p{L}\p{N}]/gu, '').length < 2) throw new Error('Nothing was heard. Check the microphone and speak a bit longer.');
    return text;
}

async function rehearsalFeedback({ question, focus, answer }) {
    const material = callMaterial();
    const raw = await chatWithFallback(
        [
            {
                role: 'system',
                content: `You coach the user after a practice answer for the call described below. Be direct and specific, like a good recruiter friend. Compare the answer with the user's real facts (ABOUT ME, CV, call instructions).
Return ONLY JSON: {"score": 1-5, "good": "what worked, one sentence", "missing": "what a strong answer needed and the user left out, one or two sentences", "unsure": "words or moments that sounded unsure or vague, or empty", "notTrue": "anything the user said that their facts do not support (invented or exaggerated), or empty", "better": "a better answer the user could say, 2-4 spoken sentences, using ONLY their real facts${material.honesty === 'confident' ? ', framed confidently' : ''}"}
STRICT: "missing" and "better" must never add a tool, model name, version, employer, number or result that the user's facts do not contain. If the facts lack what the question asks for, "better" says so honestly in one short clause and bridges to the closest real experience.
Write every field ${material.bg ? 'in Bulgarian' : 'in English'}.`,
            },
            {
                role: 'user',
                content: `${material.text}\n\n=====\n\nQUESTION: ${question}\nA GOOD ANSWER MUST SHOW: ${focus || '-'}\nTHE USER'S ANSWER (speech transcript): ${answer}`,
            },
        ],
        { maxTokens: 1200, temperature: 0.2 }
    );
    const json = parseJson(raw);
    const { unsupportedClaims } = require('./grounding');
    const check = unsupportedClaims(answer, question);
    // The suggested answer is checked too: a coach that invents facts is worse than none
    const betterCheck = json.better ? unsupportedClaims(json.better, question) : [];
    return { ...json, unsupported: check, betterUnsupported: betterCheck };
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
        'insights:rehearse-questions',
        wrap(() => rehearsalQuestions())
    );
    ipcMain.handle(
        'insights:rehearse-transcribe',
        wrap(({ pcmBase64 }) => rehearsalTranscribe({ pcmBase64 }))
    );
    ipcMain.handle(
        'insights:rehearse-feedback',
        wrap(({ question, focus, answer }) =>
            rehearsalFeedback({
                question: String(question || '').slice(0, 600),
                focus: String(focus || '').slice(0, 200),
                answer: String(answer || '').slice(0, 6000),
            })
        )
    );
    ipcMain.handle(
        'insights:profile-from-cv',
        wrap(() => profileFromCv())
    );
    ipcMain.handle(
        'insights:company',
        wrap(({ company, focus }) => companyResearch(String(company || '').slice(0, 200), String(focus || '').slice(0, 300)))
    );
}

module.exports = { setupInsightsIpcHandlers, roleInsight, companyResearch, contextAssistant, writeInstructions };
