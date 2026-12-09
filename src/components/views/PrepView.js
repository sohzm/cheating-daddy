import { html, css, LitElement } from '../../assets/lit-core-2.7.4.min.js';
import { unifiedPageStyles } from './sharedPageStyles.js';
import { renderSafeMarkdown, handleExternalLinks } from './safeMarkdown.js';

// Before-the-call tools: a guided context builder, Role Insight (job description vs.
// resume coverage) and a company research dossier.
export class PrepView extends LitElement {
    static styles = [
        unifiedPageStyles,
        css`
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
                color: var(--text-primary);
                background: rgba(255, 255, 255, 0.1);
                box-shadow: 0 1px 2px rgba(0, 0, 0, 0.4);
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
    };

    constructor() {
        super();
        this._tab = 'context';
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

    render() {
        const tab = (id, label) =>
            html`<button class="tab ${this._tab === id ? 'active' : ''}" @click=${() => ((this._tab = id), (this._error = ''))}>${label}</button>`;
        return html`
            <div class="unified-page">
                <div class="unified-wrap">
                    <div class="page-title">Prep</div>
                    <div class="tabs">
                        ${tab('context', 'Context assistant')} ${tab('role', 'Role insight')} ${tab('company', 'Company research')}
                    </div>
                    ${this._error ? html`<div class="form-help danger">${this._error}</div>` : ''}
                    <section class="surface">
                        ${this._tab === 'context' ? this.renderContext() : this._tab === 'role' ? this.renderRole() : this.renderCompany()}
                    </section>
                </div>
            </div>
        `;
    }
}

customElements.define('prep-view', PrepView);
