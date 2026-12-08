import { html, css, LitElement } from '../../assets/lit-core-2.7.4.min.js';
import { unifiedPageStyles } from './sharedPageStyles.js';

export class AICustomizeView extends LitElement {
    static styles = [
        unifiedPageStyles,
        css`
            .unified-page {
                height: 100%;
            }
            .unified-wrap {
                height: 100%;
            }
            section.surface {
                flex: 1;
                display: flex;
                flex-direction: column;
            }
            .form-grid {
                flex: 1;
                display: flex;
                flex-direction: column;
            }
            .form-group.vertical {
                flex: 1;
                display: flex;
                flex-direction: column;
            }
            textarea.control {
                flex: 1;
                resize: none;
                overflow-y: auto;
                min-height: 0;
            }
            .docs {
                display: flex;
                flex-direction: column;
                gap: 8px;
                margin-top: 12px;
            }
            .docs-header {
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: 8px;
            }
            .doc-actions {
                display: flex;
                gap: 6px;
            }
            .doc-btn {
                background: var(--bg-elevated);
                border: 1px solid var(--border);
                color: var(--text-primary);
                border-radius: 6px;
                font-size: var(--font-size-xs);
                padding: 5px 10px;
                cursor: pointer;
            }
            .doc-btn:hover {
                border-color: var(--accent);
            }
            .doc-btn.danger:hover {
                border-color: var(--error-color, #f14c4c);
                color: var(--error-color, #f14c4c);
            }
            .doc-row {
                display: grid;
                grid-template-columns: auto 1fr auto auto;
                align-items: center;
                gap: 8px;
                padding: 6px 8px;
                border: 1px solid var(--border);
                border-radius: 6px;
                font-size: var(--font-size-xs);
            }
            .doc-name {
                overflow: hidden;
                text-overflow: ellipsis;
                white-space: nowrap;
                color: var(--text-primary);
            }
            .doc-meta {
                color: var(--text-muted);
            }
            .paste-box {
                display: flex;
                flex-direction: column;
                gap: 6px;
            }
            .paste-box textarea.control {
                flex: none;
                min-height: 90px;
                resize: vertical;
            }
            .doc-error {
                color: var(--error-color, #f14c4c);
                font-size: var(--font-size-xs);
            }
        `,
    ];

    static properties = {
        selectedProfile: { type: String },
        onProfileChange: { type: Function },
        _context: { state: true },
        _docs: { state: true },
        _pasteOpen: { state: true },
        _docError: { state: true },
        _modes: { state: true },
    };

    constructor() {
        super();
        this.selectedProfile = 'interview';
        this.onProfileChange = () => {};
        this._context = '';
        this._docs = [];
        this._pasteOpen = false;
        this._docError = '';
        this._modes = [];
        window.cheatingDaddy?.api
            .invoke('modes:list')
            .then(r => (this._modes = r.success ? r.data : []))
            .catch(() => {});
        this._loadFromStorage();
        this._loadDocs();
    }

    async _loadDocs() {
        this._docs = await cheatingDaddy.storage.listDocuments();
    }

    async _importDocs() {
        this._docError = '';
        const result = await cheatingDaddy.storage.importDocuments();
        if (result.errors?.length) this._docError = result.errors.join(' · ');
        await this._loadDocs();
    }

    async _addPasted() {
        const name = this.shadowRoot.querySelector('#pasteName').value;
        const kind = this.shadowRoot.querySelector('#pasteKind').value;
        const text = this.shadowRoot.querySelector('#pasteText').value;
        const result = await cheatingDaddy.storage.addTextDocument({ name, kind, text });
        if (!result.success) {
            this._docError = result.error;
            return;
        }
        this._docError = '';
        this._pasteOpen = false;
        await this._loadDocs();
    }

    async _updateDoc(id, changes) {
        await cheatingDaddy.storage.updateDocument(id, changes);
        await this._loadDocs();
    }

    async _deleteDoc(id) {
        await cheatingDaddy.storage.deleteDocument(id);
        await this._loadDocs();
    }

    _renderKindSelect(value, onChange, id = '') {
        const kinds = [
            ['resume', 'Resume / CV'],
            ['job_description', 'Job description'],
            ['company', 'Company info'],
            ['notes', 'Prep notes'],
            ['other', 'Other'],
        ];
        return html`<select class="control" id=${id} @change=${onChange}>
            ${kinds.map(([v, l]) => html`<option value=${v} ?selected=${v === value}>${l}</option>`)}
        </select>`;
    }

    _renderDocs() {
        const totalChars = this._docs.filter(d => d.enabled).reduce((n, d) => n + (d.chars || 0), 0);
        const kChars = n => Math.round(n / 100) / 10;
        return html`
            <div class="docs">
                <div class="docs-header">
                    <label class="form-label">Resume, job description and files</label>
                    <div class="doc-actions">
                        <button class="doc-btn" @click=${() => this._importDocs()}>Add file</button>
                        <button class="doc-btn" @click=${() => (this._pasteOpen = !this._pasteOpen)}>
                            ${this._pasteOpen ? 'Cancel' : 'Paste text'}
                        </button>
                    </div>
                </div>
                ${
                    this._pasteOpen
                        ? html`<div class="paste-box">
                              <input class="control" id="pasteName" placeholder="Name (e.g. Acme QA Engineer JD)" />
                              ${this._renderKindSelect('job_description', () => {}, 'pasteKind')}
                              <textarea class="control" id="pasteText" placeholder="Paste the job description, resume or notes here"></textarea>
                              <button class="doc-btn" @click=${() => this._addPasted()}>Save</button>
                          </div>`
                        : ''
                }
                ${this._docError ? html`<div class="doc-error">${this._docError}</div>` : ''}
                ${this._docs.map(
                    doc => html`
                        <div class="doc-row" title=${doc.preview || ''}>
                            <input type="checkbox" .checked=${doc.enabled} @change=${e => this._updateDoc(doc.id, { enabled: e.target.checked })} />
                            <span class="doc-name"
                                >${doc.name}
                                <span class="doc-meta">· ${kChars(doc.chars || 0)}k chars${doc.truncated ? ' (truncated)' : ''}</span></span
                            >
                            ${this._renderKindSelect(doc.kind, e => this._updateDoc(doc.id, { kind: e.target.value }))}
                            <button class="doc-btn danger" @click=${() => this._deleteDoc(doc.id)}>Remove</button>
                        </div>
                    `
                )}
                <div class="form-help">
                    PDF, DOCX, TXT, MD. Text is extracted on this computer and added to the AI context in every mode (${kChars(totalChars)}k chars
                    active, up to 30k used).
                </div>
            </div>
        `;
    }

    async _loadFromStorage() {
        try {
            const prefs = await cheatingDaddy.storage.getPreferences();
            this._context = prefs.customPrompt || '';
            this.requestUpdate();
        } catch (error) {
            console.error('Error loading AI customize storage:', error);
        }
    }

    _handleProfileChange(e) {
        this.onProfileChange(e.target.value);
    }

    async _saveContext(val) {
        this._context = val;
        await cheatingDaddy.storage.updatePreference('customPrompt', val);
    }

    _getProfileName(profile) {
        const names = {
            interview: 'Job Interview',
            sales: 'Sales Call',
            meeting: 'Business Meeting',
            presentation: 'Presentation',
            negotiation: 'Negotiation',
            coding: 'Coding Interview',
            exam: 'Exam Assistant',
        };
        return names[profile] || profile;
    }

    render() {
        const fallback = [
            { value: 'interview', label: 'Job Interview' },
            { value: 'sales', label: 'Sales Call' },
            { value: 'meeting', label: 'Business Meeting' },
            { value: 'presentation', label: 'Presentation' },
            { value: 'negotiation', label: 'Negotiation' },
            { value: 'coding', label: 'Coding Interview' },
            { value: 'exam', label: 'Exam Assistant' },
        ];
        const profiles = this._modes.length ? this._modes.map(m => ({ value: m.id, label: m.label })) : fallback;

        return html`
            <div class="unified-page">
                <div class="unified-wrap">
                    <div>
                        <div class="page-title">AI Context</div>
                    </div>

                    <section class="surface">
                        <div class="form-grid">
                            <div class="form-group">
                                <label class="form-label">Profile</label>
                                <select class="control" .value=${this.selectedProfile} @change=${this._handleProfileChange}>
                                    ${profiles.map(profile => html`<option value=${profile.value}>${profile.label}</option>`)}
                                </select>
                            </div>
                            <div class="form-group vertical">
                                <label class="form-label">Custom Instructions</label>
                                <textarea
                                    class="control"
                                    placeholder="Resume details, role requirements, constraints..."
                                    .value=${this._context}
                                    @input=${e => this._saveContext(e.target.value)}
                                ></textarea>
                                <div class="form-help">Sent as context at session start. Keep it short.</div>
                            </div>
                            ${this._renderDocs()}
                        </div>
                    </section>
                </div>
            </div>
        `;
    }
}

customElements.define('ai-customize-view', AICustomizeView);
