import { html, css, LitElement } from '../../assets/lit-core-2.7.4.min.js';
import { unifiedPageStyles } from './sharedPageStyles.js';
import { renderSafeMarkdown, handleExternalLinks } from './safeMarkdown.js';

// "About me" (the user's own profile, used in every session) plus before-the-call tools:
// a guided context builder, Role Insight (job description vs. resume coverage) and a company research dossier.

const ME_FIELDS = [
    ['facts', 'Facts', 'Name, city, languages and levels, education, certifications, driving licence, remote or relocation...', 4],
    ['experience', 'Experience and CV highlights', 'Each job with dates and 2-4 concrete results with numbers; projects', 7],
    ['say', 'What to say about me', 'Strengths and short stories worth telling, each tied to a real fact', 5],
    ['avoid', 'What NOT to say', 'Weak spots to keep low-key, sensitive topics, things you have not done (honest limits)', 4],
    ['formalities', 'Formalities', 'Start date / notice, salary approach, location, work format, contract type', 3],
    ['style', 'How I speak', 'Tone, length, words to avoid, e.g. "simple spoken English, no buzzwords"', 2],
];
export class PrepView extends LitElement {
    static styles = [
        unifiedPageStyles,
        css`
            /* Rehearse */
            .reh,
            .reh-empty {
                display: flex;
                flex-direction: column;
                gap: 12px;
            }

            .reh-empty {
                align-items: flex-start;
            }

            .reh-title {
                font-size: 16px;
                font-weight: 600;
                color: var(--text-primary);
            }

            .reh-top {
                display: flex;
                align-items: center;
                gap: 12px;
            }

            .reh-count {
                font-size: var(--font-size-xs);
                color: var(--text-muted);
                text-transform: uppercase;
                letter-spacing: 0.06em;
            }

            .reh-dots {
                display: flex;
                gap: 6px;
                flex: 1;
            }

            .reh-dot {
                width: 10px;
                height: 10px;
                border-radius: 50%;
                border: 1px solid rgba(255, 255, 255, 0.25);
                background: transparent;
                padding: 0;
                cursor: pointer;
            }

            .reh-dot.done {
                background: var(--c-green, #3fb68b);
                border-color: var(--c-green, #3fb68b);
            }

            .reh-dot.on {
                outline: 2px solid var(--c-blue, #7aa2ff);
                outline-offset: 2px;
            }

            .reh-question {
                font-size: 18px;
                line-height: 1.45;
                font-weight: 600;
                color: var(--text-primary);
                padding: 16px 18px;
                border-radius: 12px;
                background: rgba(122, 162, 255, 0.08);
                border: 1px solid rgba(122, 162, 255, 0.25);
            }

            .reh-answer {
                resize: vertical;
                line-height: 1.5;
                user-select: text;
            }

            .reh-feedback {
                display: flex;
                flex-direction: column;
                gap: 8px;
                padding: 14px 16px;
                border-radius: 12px;
                border: 1px solid var(--border);
                background: rgba(255, 255, 255, 0.02);
            }

            .reh-score {
                font-size: 18px;
                color: #f5c26b;
                letter-spacing: 2px;
            }

            .fb {
                font-size: var(--font-size-sm);
                line-height: 1.5;
                padding-left: 10px;
                border-left: 3px solid var(--border);
                color: var(--text-secondary);
                user-select: text;
            }

            .fb b {
                color: var(--text-primary);
            }

            .fb.good {
                border-color: #3fb68b;
            }

            .fb.miss {
                border-color: #7aa2ff;
            }

            .fb.unsure {
                border-color: #b48cff;
            }

            .fb.warn {
                border-color: #f5a623;
                color: #f5c26b;
            }

            .fb.better {
                border-color: #e0e0e0;
                color: var(--text-primary);
            }

            .fb-check {
                margin-top: 4px;
                font-size: var(--font-size-xs);
                color: #f5c26b;
            }

            .reh-nav {
                justify-content: space-between;
            }

            /* About me */
            .me-page {
                display: flex;
                flex-direction: column;
                gap: 14px;
            }

            .me-grid {
                display: grid;
                grid-template-columns: repeat(2, minmax(0, 1fr));
                gap: 12px;
            }

            .me-field {
                display: flex;
                flex-direction: column;
                gap: 6px;
            }

            .me-field.wide {
                grid-column: 1 / -1;
            }

            .me-field textarea.control {
                resize: vertical;
                line-height: 1.5;
                user-select: text;
            }

            .me-files {
                display: flex;
                flex-wrap: wrap;
                align-items: center;
                gap: 8px;
            }

            .me-file {
                display: inline-flex;
                align-items: center;
                gap: 4px;
                height: 32px;
                padding: 0 6px 0 10px;
                border-radius: var(--radius-md);
                border: 1px solid rgba(255, 255, 255, 0.1);
                font-size: var(--font-size-xs);
                color: var(--text-primary);
            }

            .me-file.off {
                color: var(--text-muted);
            }

            .me-file label {
                display: inline-flex;
                align-items: center;
                gap: 6px;
                cursor: pointer;
            }

            .me-file-x {
                border: none;
                background: none;
                color: var(--text-muted);
                font-size: 16px;
                cursor: pointer;
                padding: 0 4px;
            }

            .me-file-x:hover {
                color: var(--danger);
            }

            /* Segmented switch */
            .tabs {
                display: inline-flex;
                align-self: flex-start;
                gap: 2px;
                padding: 3px;
                border: 1px solid var(--border);
                border-radius: 10px;
                background: var(--bg-surface);
            }

            .tab {
                border: none;
                border-radius: 7px;
                background: transparent;
                color: var(--text-secondary);
                height: 30px;
                padding: 0 14px;
                cursor: pointer;
                font-size: var(--font-size-sm);
                font-weight: var(--font-weight-medium);
                transition:
                    background var(--transition),
                    color var(--transition);
            }

            .tab:hover {
                color: var(--text-primary);
                background: rgba(255, 255, 255, 0.04);
            }

            .tab:focus-visible {
                outline: 2px solid var(--accent);
                outline-offset: 1px;
            }

            .tab.active {
                color: #ffffff;
                background: rgba(52, 211, 153, 0.18);
                box-shadow:
                    0 0 0 1px rgba(52, 211, 153, 0.35) inset,
                    0 1px 2px rgba(0, 0, 0, 0.4);
            }

            .btn {
                background: var(--bg-elevated);
                border: 1px solid var(--border);
                color: var(--text-primary);
                border-radius: var(--radius-sm);
                font-size: var(--font-size-xs);
                padding: 5px 10px;
                cursor: pointer;
            }

            .btn:hover:not(:disabled) {
                border-color: var(--accent);
            }

            .chat {
                display: flex;
                flex-direction: column;
                gap: 8px;
                max-height: 46vh;
                overflow-y: auto;
            }

            .bubble {
                max-width: 85%;
                padding: 8px 12px;
                border-radius: 12px;
                font-size: var(--font-size-sm);
                line-height: 1.45;
                user-select: text;
                white-space: pre-wrap;
            }

            .bubble.user {
                align-self: flex-end;
                background: var(--accent);
                color: var(--bg-app);
            }

            .bubble.assistant {
                align-self: flex-start;
                background: var(--bg-elevated);
                border: 1px solid var(--border);
                color: var(--text-primary);
            }

            .row {
                display: flex;
                gap: 6px;
                align-items: center;
                flex-wrap: wrap;
            }

            .result {
                font-size: var(--font-size-sm);
                line-height: 1.5;
                color: var(--text-primary);
                user-select: text;
            }

            .score {
                font-size: 28px;
                font-weight: 700;
            }

            table {
                width: 100%;
                border-collapse: collapse;
                font-size: var(--font-size-xs);
            }

            td,
            th {
                border-bottom: 1px solid var(--border);
                padding: 6px 4px;
                text-align: left;
                vertical-align: top;
                user-select: text;
            }

            .cov {
                font-size: 10px;
                padding: 1px 6px;
                border-radius: 999px;
                border: 1px solid currentColor;
                white-space: nowrap;
            }

            .cov.strong {
                color: var(--success, #22c55e);
            }

            .cov.partial {
                color: var(--warning, #f59e0b);
            }

            .cov.missing {
                color: var(--danger, #ef4444);
            }

            textarea.control {
                min-height: 110px;
            }
        `,
    ];

    static properties = {
        _tab: { state: true },
        _busy: { state: true },
        _error: { state: true },
        _chat: { state: true },
        _choices: { state: true },
        _summary: { state: true },
        _role: { state: true },
        _company: { state: true },
        _me: { state: true },
        _meMsg: { state: true },
        _meUndo: { state: true },
        _cvDocs: { state: true },
        _reh: { state: true },
    };

    constructor() {
        super();
        this._tab = 'me';
        this._me = {};
        this._meMsg = '';
        this._meUndo = null;
        this._cvDocs = [];
        this._reh = { questions: [], index: 0, bg: false, answers: {}, recording: false, busy: '' };
        this._loadMe();
        this._busy = false;
        this._error = '';
        this._chat = [];
        this._choices = [];
        this._summary = '';
        this._role = null;
        this._company = null;
    }

    get api() {
        return window.cheatingDaddy.api;
    }

    firstUpdated() {
        handleExternalLinks(this.shadowRoot);
    }

    updated() {
        const el = this.shadowRoot.querySelector('#companyBody');
        if (el && this._company) el.innerHTML = renderSafeMarkdown(this._company.markdown);
        const chat = this.shadowRoot.querySelector('.chat');
        if (chat) chat.scrollTop = chat.scrollHeight;
    }

    async run(fn) {
        this._busy = true;
        this._error = '';
        try {
            const result = await fn();
            if (!result.success) this._error = result.error;
            return result.success ? result.data : null;
        } finally {
            this._busy = false;
        }
    }

    // ── Context assistant ──

    async sendChat(text) {
        const content = (text || '').trim();
        if (!content || this._busy) return;
        this._chat = [...this._chat, { role: 'user', content }];
        this._choices = [];
        const data = await this.run(() => this.api.invoke('insights:context-assistant', { messages: this._chat }));
        if (!data) return;
        this._chat = [...this._chat, { role: 'assistant', content: data.reply }];
        this._choices = data.choices || [];
        if (data.ready) this._summary = data.summary;
    }

    async useSummary() {
        const prefs = await cheatingDaddy.storage.getPreferences();
        const existing = (prefs.customPrompt || '').trim();
        await cheatingDaddy.storage.updatePreference('customPrompt', existing ? `${existing}\n\n${this._summary}` : this._summary);
        this._summary = '';
        this._chat = [
            ...this._chat,
            { role: 'assistant', content: 'Saved to your custom instructions (AI Customization). It will be used in your next session.' },
        ];
    }

    renderContext() {
        return html`
            <div class="form-help">
                Answer a few short questions and get a clean context for the live assistant. Your uploaded resume is used automatically.
            </div>
            <div class="chat">
                ${this._chat.length ? '' : html`<div class="bubble assistant">What is the call about? For example: "Interview for a junior QA role at Acme on Friday".</div>`}
                ${this._chat.map(m => html`<div class="bubble ${m.role}">${m.content}</div>`)}
            </div>
            ${this._choices.length ? html`<div class="row">${this._choices.map(c => html`<button class="btn" @click=${() => this.sendChat(c)}>${c}</button>`)}</div>` : ''}
            ${this._summary ? html`<div class="row"><button class="btn primary" @click=${() => this.useSummary()}>Use this as my context</button></div>` : ''}
            <div class="row">
                <input
                    class="control"
                    style="flex:1"
                    placeholder=${this._busy ? 'Thinking...' : 'Type your answer and press Enter'}
                    ?disabled=${this._busy}
                    @keydown=${e => {
                        if (e.key === 'Enter') {
                            this.sendChat(e.target.value);
                            e.target.value = '';
                        }
                    }}
                />
                <button class="btn" @click=${() => ((this._chat = []), (this._choices = []), (this._summary = ''))}>Start over</button>
            </div>
        `;
    }

    // ── Role Insight ──

    async analyzeRole() {
        const jobText = this.shadowRoot.querySelector('#jobText')?.value || '';
        this._role = null;
        this._role = await this.run(() => this.api.invoke('insights:role', { jobText }));
    }

    renderRole() {
        const r = this._role;
        return html`
            <div class="form-help">
                Checks every requirement in the job description against your resume and suggests honest talking points. Uses your uploaded job
                description unless you paste one.
            </div>
            <textarea class="control" id="jobText" placeholder="Optional: paste a job description (otherwise your uploaded one is used)"></textarea>
            <div class="row">
                <button class="btn primary" ?disabled=${this._busy} @click=${() => this.analyzeRole()}>
                    ${this._busy ? 'Analyzing...' : 'Analyze fit'}
                </button>
            </div>
            ${
                r
                    ? html`
                          <div class="row">
                              <span class="score">${r.score ?? '?'}%</span>
                              <div class="result"><b>${r.role || ''}</b><br />${r.summary || ''}</div>
                          </div>
                          <table>
                              <tr>
                                  <th>Requirement</th>
                                  <th>Coverage</th>
                                  <th>Evidence / talking point</th>
                              </tr>
                              ${(r.requirements || []).map(
                                  q =>
                                      html`<tr>
                                          <td>${q.requirement}${q.importance === 'must' ? html` <b>*</b>` : ''}</td>
                                          <td><span class="cov ${q.coverage}">${q.coverage}</span></td>
                                          <td>${q.evidence ? html`<div class="muted">${q.evidence}</div>` : ''}${q.talkingPoint}</td>
                                      </tr>`
                              )}
                          </table>
                          ${
                              r.likelyQuestions?.length
                                  ? html`<div class="result">
                                        <b>Likely questions</b>
                                        <ul>
                                            ${r.likelyQuestions.map(q => html`<li>${q}</li>`)}
                                        </ul>
                                    </div>`
                                  : ''
                          }
                      `
                    : ''
            }
        `;
    }

    // ── Company research ──

    async research() {
        const company = this.shadowRoot.querySelector('#company')?.value || '';
        const focus = this.shadowRoot.querySelector('#focus')?.value || '';
        this._company = null;
        this._company = await this.run(() => this.api.invoke('insights:company', { company, focus }));
    }

    async saveDossier() {
        const name = this.shadowRoot.querySelector('#company')?.value.trim() || 'Company';
        const result = await cheatingDaddy.storage.addTextDocument({ name: `${name} research`, kind: 'company', text: this._company.markdown });
        this._error = result?.success === false ? result.error : '';
        if (result?.success !== false) this._company = { ...this._company, saved: true };
    }

    renderCompany() {
        return html`
            <div class="form-help">
                A short dossier for interview prep. With a Gemini key it searches the web and lists sources; otherwise it uses the model's own
                knowledge.
            </div>
            <div class="row">
                <input class="control" id="company" style="max-width:240px" placeholder="Company name" />
                <input class="control" id="focus" style="flex:1" placeholder="Optional focus, e.g. QA team, recent layoffs, products" />
                <button class="btn primary" ?disabled=${this._busy} @click=${() => this.research()}>
                    ${this._busy ? 'Researching...' : 'Research'}
                </button>
            </div>
            ${
                this._company
                    ? html`<div class="result" id="companyBody"></div>
                          <div class="row">
                              <button class="btn" ?disabled=${this._company.saved} @click=${() => this.saveDossier()}>
                                  ${this._company.saved ? 'Saved to documents' : 'Add to my documents (used live)'}
                              </button>
                          </div>`
                    : ''
            }
        `;
    }

    // ── About me ──

    async _loadMe() {
        const prefs = await cheatingDaddy.storage.getPreferences();
        this._me = { ...(prefs.personalProfile || {}) };
        await this._loadCvDocs();
    }

    async _loadCvDocs() {
        const docs = await cheatingDaddy.storage.listDocuments();
        this._cvDocs = (docs || []).filter(d => d.kind === 'resume');
    }

    _setMe(key, value) {
        this._me = { ...this._me, [key]: value };
        clearTimeout(this._meTimer);
        this._meTimer = setTimeout(() => this._saveMe(), 400);
    }

    async _saveMe() {
        clearTimeout(this._meTimer);
        await cheatingDaddy.storage.updatePreference('personalProfile', this._me);
    }

    _meFlash(text) {
        this._meMsg = text;
        clearTimeout(this._meMsgTimer);
        this._meMsgTimer = setTimeout(() => (this._meMsg = ''), 4000);
    }

    async _addCv() {
        const before = new Set(this._cvDocs.map(d => d.id));
        const all = new Set((await cheatingDaddy.storage.listDocuments()).map(d => d.id));
        const result = await cheatingDaddy.storage.importDocuments();
        if (result && result.success === false && result.error) return this._meFlash(result.error);
        // Whatever was just imported here is a CV
        for (const doc of await cheatingDaddy.storage.listDocuments()) {
            if (!all.has(doc.id) && !before.has(doc.id) && doc.kind !== 'resume')
                await cheatingDaddy.storage.updateDocument(doc.id, { kind: 'resume' });
        }
        await this._loadCvDocs();
    }

    async _toggleCv(doc) {
        await cheatingDaddy.storage.updateDocument(doc.id, { enabled: !doc.enabled });
        await this._loadCvDocs();
    }

    async _removeCv(doc) {
        if (!window.confirm(`Remove "${doc.name}" from the app? The file on your disk stays.`)) return;
        await cheatingDaddy.storage.deleteDocument(doc.id);
        await this._loadCvDocs();
    }

    async _fillFromCv() {
        if (this._busy) return;
        const filled = ME_FIELDS.filter(([key]) => String(this._me[key] || '').trim()).length;
        this._busy = true;
        this._meFlash('Reading your CV...');
        try {
            const result = await cheatingDaddy.api.invoke('insights:profile-from-cv', {});
            if (!result.success) throw new Error(result.error);
            this._meUndo = { ...this._me };
            const next = { ...this._me };
            // Only empty fields are filled, so nothing you wrote is overwritten
            for (const [key] of ME_FIELDS) if (!String(next[key] || '').trim() && result.data[key]) next[key] = result.data[key];
            this._me = next;
            await this._saveMe();
            this._meFlash(
                filled
                    ? 'Filled the empty fields. Fields you had written were kept.'
                    : 'Filled from your CV. Check every line and fix anything wrong.'
            );
        } catch (error) {
            this._meFlash(`Could not fill: ${String(error.message || error).slice(0, 200)}`);
        } finally {
            this._busy = false;
        }
    }

    async _undoFill() {
        if (!this._meUndo) return;
        this._me = this._meUndo;
        this._meUndo = null;
        await this._saveMe();
        this._meFlash('Restored');
    }

    renderMe() {
        return html`
            <div class="me-page">
                <div class="form-help">
                    Written once, used in every session and every mode. Put the call-specific part (the job ad, the company) in Job Instructions.
                </div>
                <div class="row">
                    <button class="btn primary" ?disabled=${this._busy} @click=${() => this._fillFromCv()}>
                        ${this._busy ? 'Reading...' : '✨ Fill from my CV'}
                    </button>
                    ${this._meUndo && !this._busy ? html`<button class="btn" @click=${() => this._undoFill()}>Undo</button>` : ''}
                    <span class="form-help"
                        >${this._meMsg || 'Uses only your CV and fills only empty fields. Lines marked [CHECK] have a number the CV does not have.'}</span
                    >
                </div>
                <div class="me-files">
                    <span class="form-label">My CV files</span>
                    ${
                        this._cvDocs.length
                            ? this._cvDocs.map(
                                  doc =>
                                      html`<span class="me-file ${doc.enabled ? '' : 'off'}">
                                          <label
                                              ><input type="checkbox" .checked=${doc.enabled} @change=${() => this._toggleCv(doc)} />
                                              ${doc.name}</label
                                          >
                                          <button class="me-file-x" title="Remove" @click=${() => this._removeCv(doc)}>×</button>
                                      </span>`
                              )
                            : html`<span class="form-help">No CV yet</span>`
                    }
                    <button class="btn" @click=${() => this._addCv()}>Add CV</button>
                </div>
                <div class="me-grid">
                    ${ME_FIELDS.map(
                        ([key, label, hint, rows]) => html`
                            <label class="me-field ${key === 'avoid' || key === 'formalities' ? '' : 'wide'}">
                                <span class="form-label">${label}</span>
                                <textarea
                                    class="control"
                                    rows=${rows}
                                    placeholder=${hint}
                                    .value=${this._me[key] || ''}
                                    @input=${e => this._setMe(key, e.target.value)}
                                    @blur=${() => this._saveMe()}
                                ></textarea>
                            </label>
                        `
                    )}
                </div>
            </div>
        `;
    }

    // ── Rehearsal ──

    _rehSet(patch) {
        this._reh = { ...this._reh, ...patch };
    }

    _rehAnswer(index, patch) {
        const answers = { ...this._reh.answers, [index]: { ...(this._reh.answers[index] || {}), ...patch } };
        this._rehSet({ answers });
    }

    async _rehGenerate() {
        this._rehSet({ busy: 'Writing the questions...' });
        this._error = '';
        try {
            const result = await cheatingDaddy.api.invoke('insights:rehearse-questions', {});
            if (!result.success) throw new Error(result.error);
            this._rehSet({ questions: result.data.questions, bg: result.data.bg, index: 0, answers: {} });
            this._rehSpeak();
        } catch (error) {
            this._error = String(error.message || error);
        } finally {
            this._rehSet({ busy: '' });
        }
    }

    _rehSpeak() {
        const q = this._reh.questions[this._reh.index];
        if (!q || !window.speechSynthesis) return;
        speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(q.q);
        const lang = this._reh.bg ? 'bg' : 'en';
        const voice = speechSynthesis.getVoices().find(v => v.lang.toLowerCase().startsWith(lang));
        if (voice) utterance.voice = voice;
        utterance.lang = this._reh.bg ? 'bg-BG' : 'en-US';
        speechSynthesis.speak(utterance);
    }

    _rehGo(delta) {
        const index = Math.max(0, Math.min(this._reh.questions.length - 1, this._reh.index + delta));
        if (index === this._reh.index) return;
        this._rehStopRecording(true);
        this._rehSet({ index });
        this._rehSpeak();
    }

    async _rehRecord() {
        if (this._reh.recording) return this._rehStopRecording();
        window.speechSynthesis?.cancel();
        try {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
            const ctx = new AudioContext({ sampleRate: 16000 });
            const source = ctx.createMediaStreamSource(stream);
            const node = ctx.createScriptProcessor(4096, 1, 1);
            const chunks = [];
            node.onaudioprocess = e => chunks.push(new Float32Array(e.inputBuffer.getChannelData(0)));
            source.connect(node);
            node.connect(ctx.destination);
            this._rec = { stream, ctx, node, chunks, index: this._reh.index, started: Date.now() };
            this._rehSet({ recording: true });
            this._recTick = setInterval(() => this.requestUpdate(), 500);
        } catch (error) {
            this._error = `Microphone: ${error.message}`;
        }
    }

    async _rehStopRecording(discard = false) {
        const rec = this._rec;
        if (!rec) return;
        this._rec = null;
        clearInterval(this._recTick);
        rec.node.disconnect();
        rec.stream.getTracks().forEach(t => t.stop());
        await rec.ctx.close();
        this._rehSet({ recording: false });
        if (discard) return;
        const length = rec.chunks.reduce((n, c) => n + c.length, 0);
        const pcm = new Int16Array(length);
        let offset = 0;
        for (const chunk of rec.chunks) {
            for (let i = 0; i < chunk.length; i++) pcm[offset++] = Math.max(-1, Math.min(1, chunk[i])) * 0x7fff;
        }
        const bytes = new Uint8Array(pcm.buffer);
        let binary = '';
        for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
        this._rehSet({ busy: 'Transcribing your answer...' });
        try {
            const result = await cheatingDaddy.api.invoke('insights:rehearse-transcribe', { pcmBase64: btoa(binary) });
            if (!result.success) throw new Error(result.error);
            const before = this._reh.answers[rec.index]?.text || '';
            this._rehAnswer(rec.index, { text: (before ? before + ' ' : '') + result.data, feedback: null });
        } catch (error) {
            this._error = String(error.message || error);
        } finally {
            this._rehSet({ busy: '' });
        }
    }

    async _rehFeedback() {
        const index = this._reh.index;
        const q = this._reh.questions[index];
        const answer = (this._reh.answers[index]?.text || '').trim();
        if (!q || !answer) return;
        this._rehSet({ busy: 'Checking your answer...' });
        try {
            const result = await cheatingDaddy.api.invoke('insights:rehearse-feedback', { question: q.q, focus: q.focus, answer });
            if (!result.success) throw new Error(result.error);
            this._rehAnswer(index, { feedback: result.data });
        } catch (error) {
            this._error = String(error.message || error);
        } finally {
            this._rehSet({ busy: '' });
        }
    }

    renderRehearse() {
        const { questions, index, answers, recording, busy } = this._reh;
        if (!questions.length) {
            return html`
                <div class="reh-empty">
                    <div class="reh-title">Practice the call before it happens</div>
                    <div class="form-help">
                        Uses the set loaded in Job Instructions and your About me. You hear 8 likely questions, answer out loud, and get feedback:
                        what was missing, what sounded unsure, and anything your facts do not support.
                    </div>
                    <button class="btn primary" ?disabled=${!!busy} @click=${() => this._rehGenerate()}>${busy || '▶ Start rehearsal'}</button>
                </div>
            `;
        }
        const q = questions[index];
        const a = answers[index] || {};
        const f = a.feedback;
        const score = Math.max(0, Math.min(5, Number(f?.score) || 0));
        const seconds = recording && this._rec ? Math.round((Date.now() - this._rec.started) / 1000) : 0;
        const done = Object.values(answers).filter(x => x.feedback).length;
        return html`
            <div class="reh">
                <div class="reh-top">
                    <span class="reh-count">Question ${index + 1} of ${questions.length}</span>
                    <span class="reh-dots">
                        ${questions.map(
                            (_, i) =>
                                html`<button
                                    class="reh-dot ${i === index ? 'on' : ''} ${answers[i]?.feedback ? 'done' : ''}"
                                    title="Question ${i + 1}"
                                    @click=${() => this._rehGo(i - index)}
                                ></button>`
                        )}
                    </span>
                    <button class="btn" ?disabled=${!!busy} @click=${() => this._rehGenerate()}>New questions</button>
                </div>
                <div class="reh-question">${q.q}</div>
                <div class="form-help">A good answer shows: ${q.focus}</div>
                <div class="row">
                    <button class="btn" @click=${() => this._rehSpeak()}>🔊 Read it again</button>
                    <button class="btn ${recording ? 'danger' : 'primary'}" ?disabled=${!!busy && !recording} @click=${() => this._rehRecord()}>
                        ${recording ? `■ Stop (${seconds}s)` : a.text ? '● Record more' : '● Answer out loud'}
                    </button>
                    <button class="btn" ?disabled=${!a.text || !!busy || recording} @click=${() => this._rehFeedback()}>Get feedback</button>
                    <span class="form-help">${busy}</span>
                </div>
                <textarea
                    class="control reh-answer"
                    rows="4"
                    placeholder="Your answer appears here after you stop recording. You can also type it."
                    .value=${a.text || ''}
                    @input=${e => this._rehAnswer(index, { text: e.target.value, feedback: null })}
                ></textarea>
                ${
                    f
                        ? html`
                              <div class="reh-feedback">
                                  <div class="reh-score">${'★'.repeat(score)}${'☆'.repeat(5 - score)}</div>
                                  ${f.good ? html`<div class="fb good"><b>Worked:</b> ${f.good}</div>` : ''}
                                  ${f.missing ? html`<div class="fb miss"><b>Missing:</b> ${f.missing}</div>` : ''}
                                  ${f.unsure ? html`<div class="fb unsure"><b>Sounded unsure:</b> ${f.unsure}</div>` : ''}
                                  ${
                                      f.notTrue || f.unsupported?.length
                                          ? html`<div class="fb warn">
                                                <b>⚠ Not in your facts:</b>
                                                ${f.notTrue || ''}${f.unsupported?.length ? ` (${f.unsupported.join(', ')})` : ''}
                                            </div>`
                                          : ''
                                  }
                                  ${
                                      f.better
                                          ? html`<div class="fb better">
                                                <b>Say it like this:</b> ${f.better}
                                                ${
                                                    f.betterUnsupported?.length
                                                        ? html`<div class="fb-check">
                                                              ⚠ Check before you use it: ${f.betterUnsupported.join(', ')} not in your facts
                                                          </div>`
                                                        : ''
                                                }
                                            </div>`
                                          : ''
                                  }
                              </div>
                          `
                        : ''
                }
                <div class="row reh-nav">
                    <button class="btn" ?disabled=${index === 0} @click=${() => this._rehGo(-1)}>← Previous</button>
                    <span class="form-help">${done} of ${questions.length} checked</span>
                    <button class="btn primary" ?disabled=${index === questions.length - 1} @click=${() => this._rehGo(1)}>Next →</button>
                </div>
            </div>
        `;
    }

    render() {
        const tab = (id, label) =>
            html`<button class="tab ${this._tab === id ? 'active' : ''}" @click=${() => ((this._tab = id), (this._error = ''))}>${label}</button>`;
        return html`
            <div class="unified-page">
                <div class="unified-wrap">
                    <div class="page-title">About me & Prep</div>
                    <div class="tabs">
                        ${tab('me', 'About me')} ${tab('rehearse', 'Rehearse')} ${tab('context', 'Context assistant')} ${tab('role', 'Role insight')}
                        ${tab('company', 'Company research')}
                    </div>
                    ${this._error ? html`<div class="form-help danger">${this._error}</div>` : ''}
                    <section class="surface">
                        ${
                            this._tab === 'me'
                                ? this.renderMe()
                                : this._tab === 'rehearse'
                                  ? this.renderRehearse()
                                  : this._tab === 'context'
                                    ? this.renderContext()
                                    : this._tab === 'role'
                                      ? this.renderRole()
                                      : this.renderCompany()
                        }
                    </section>
                </div>
            </div>
        `;
    }
}

customElements.define('prep-view', PrepView);
