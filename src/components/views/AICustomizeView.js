import { html, css, LitElement } from '../../assets/lit-core-2.7.4.min.js';
import { unifiedPageStyles } from './sharedPageStyles.js';

const sameText = (a, b) => (a || '').trim() === (b || '').trim();

export class AICustomizeView extends LitElement {
    static styles = [
        unifiedPageStyles,
        css`
            .pack-grid {
                display: grid;
                grid-template-columns: 1.3fr 1.3fr 1fr;
                gap: 12px;
            }

            .pack-grid .form-group {
                gap: 6px;
                min-width: 0;
            }

            .pack-grid select.control {
                width: 100%;
            }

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
            .saved-row {
                display: flex;
                gap: 8px;
                align-items: center;
            }

            .saved-hint {
                font-size: var(--font-size-xs);
                color: var(--text-muted);
            }

            .saved-row .saved-select,
            .saved-row input.control {
                flex: 1;
                min-width: 0;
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
        onLanguageChange: { type: Function },
        onApplyPack: { type: Function },
        selectedLanguage: { type: String },
        _honesty: { state: true },
        _context: { state: true },
        _docs: { state: true },
        _pasteOpen: { state: true },
        _docError: { state: true },
        _modes: { state: true },
        _saved: { state: true },
        _savedSel: { state: true },
        _saveOpen: { state: true },
        _saveMsg: { state: true },
        _writing: { state: true },
        _undoText: { state: true },
    };

    constructor() {
        super();
        this.selectedProfile = 'interview';
        this.onProfileChange = () => {};
        this.onLanguageChange = () => {};
        this.onApplyPack = null;
        this.selectedLanguage = 'en-US';
        this._honesty = 'strict';
        this._context = '';
        this._docs = [];
        this._pasteOpen = false;
        this._docError = '';
        this._modes = [];
        this._saved = [];
        this._savedSel = '';
        this._saveOpen = false;
        this._saveMsg = '';
        this._writing = false;
        this._undoText = null;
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
                    <label class="form-label">Job description and files (your CV is in About me)</label>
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
            this._honesty = prefs.answerHonesty === 'confident' ? 'confident' : 'strict';
            this._saved = Array.isArray(prefs.savedInstructions) ? prefs.savedInstructions : [];
            const current = this._saved.find(item => sameText(item.text, this._context));
            this._savedSel = current ? current.name : '';
            this._loadedName = this._savedSel;
            this.requestUpdate();
        } catch (error) {
            console.error('Error loading AI customize storage:', error);
        }
    }

    _languages() {
        const view = customElements.get('customize-view');
        try {
            return view.prototype.getLanguages.call({});
        } catch {
            return [
                { value: 'en-US', name: 'English (US)' },
                { value: 'bg-BG', name: 'Bulgarian (Fast mode)' },
            ];
        }
    }

    async _setHonesty(value) {
        this._honesty = value;
        await cheatingDaddy.storage.updatePreference('answerHonesty', value);
    }

    _handleProfileChange(e) {
        this.onProfileChange(e.target.value);
    }

    async _saveContext(val) {
        this._context = val;
        await cheatingDaddy.storage.updatePreference('customPrompt', val);
    }

    // ── Saved instruction sets: keep one per call or company and switch between them ──

    async _storeSaved(list) {
        this._saved = list;
        await cheatingDaddy.storage.updatePreference('savedInstructions', list);
    }

    _flash(message) {
        this._saveMsg = message;
        clearTimeout(this._flashTimer);
        this._flashTimer = setTimeout(() => (this._saveMsg = ''), 2500);
    }

    async _saveAs() {
        const input = this.shadowRoot.querySelector('#saveName');
        const name = (input?.value || '').trim().slice(0, 60);
        if (!name) return input?.focus();
        const exists = this._saved.some(item => item.name === name);
        if (exists && !window.confirm(`Replace the saved set "${name}"?`)) return;
        const entry = {
            name,
            text: this._context,
            savedAt: Date.now(),
            pack: { profile: this.selectedProfile, language: this.selectedLanguage, answerHonesty: this._honesty },
        };
        await this._storeSaved([...this._saved.filter(item => item.name !== name), entry].sort((a, b) => a.name.localeCompare(b.name)));
        this._savedSel = name;
        this._loadedName = name;
        this._saveOpen = false;
        this._flash(`Saved as "${name}"`);
    }

    async _loadSaved() {
        const entry = this._saved.find(item => item.name === this._savedSel);
        if (!entry || sameText(entry.text, this._context)) return;
        const unsaved = this._context.trim() && !this._saved.some(item => sameText(item.text, this._context));
        if (unsaved && !window.confirm('The current instructions are not saved. Replace them anyway?')) return;
        this._context = entry.text;
        if (this.onApplyPack) await this.onApplyPack(entry);
        else await this._saveContext(entry.text);
        if (entry.pack?.answerHonesty) this._honesty = entry.pack.answerHonesty;
        this._loadedName = entry.name;
        const p = entry.pack;
        this._flash(
            p
                ? `Loaded "${entry.name}": ${p.profile} · ${p.language} · ${p.answerHonesty === 'confident' ? 'Confident' : 'Honest'}`
                : `Loaded "${entry.name}"`
        );
    }

    // Any .txt or .md file becomes a saved set named after the file; no rebuild needed
    async _importFiles(e) {
        const files = [...(e.target.files || [])];
        e.target.value = '';
        if (!files.length) return;
        let list = [...this._saved];
        const names = [];
        for (const file of files) {
            const text = (await file.text()).replace(/^\uFEFF/, '').trim();
            if (!text) continue;
            const name = file.name.replace(/\.(txt|md)$/i, '').slice(0, 60);
            if (list.some(item => item.name === name) && !window.confirm(`Replace the saved set "${name}" with the file?`)) continue;
            list = [...list.filter(item => item.name !== name), { name, text, savedAt: Date.now() }];
            names.push(name);
        }
        if (!names.length) return;
        await this._storeSaved(list.sort((a, b) => a.name.localeCompare(b.name)));
        this._savedSel = names[names.length - 1];
        this._flash(`Imported ${names.map(n => `"${n}"`).join(', ')}. Press Load to use it.`);
    }

    // Turns the pasted job ad (or an uploaded Job description file) into a full instruction set
    async _writeFromAd() {
        if (this._writing) return;
        const current = this._context;
        const isSavedSet = this._saved.some(item => sameText(item.text, current));
        const source = isSavedSet ? '' : current;
        const examples = this._saved.filter(item => !sameText(item.text, source)).sort((a, b) => b.savedAt - a.savedAt);
        this._writing = true;
        this._flash('Writing instructions from the job ad...');
        clearTimeout(this._flashTimer);
        try {
            const result = await cheatingDaddy.api.invoke('insights:write-instructions', { source, examples });
            if (!result.success) throw new Error(result.error);
            this._undoText = current;
            await this._saveContext(result.data.text);
            this._savedSel = '';
            this._loadedName = '';
            this._flash(`Written by ${result.data.provider}. Check the [FILL IN] parts, then Save as... to keep it.`);
            clearTimeout(this._flashTimer);
        } catch (error) {
            this._flash(`Could not write instructions: ${String(error.message || error).slice(0, 200)}`);
        } finally {
            this._writing = false;
        }
    }

    async _undoWrite() {
        if (this._undoText === null) return;
        await this._saveContext(this._undoText);
        this._undoText = null;
        const current = this._saved.find(item => sameText(item.text, this._context));
        this._savedSel = current ? current.name : '';
        this._loadedName = this._savedSel;
        this._flash('Restored the previous text');
    }

    async _deleteSaved() {
        const name = this._savedSel;
        if (!name || !window.confirm(`Delete the saved set "${name}"? The current instructions stay as they are.`)) return;
        await this._storeSaved(this._saved.filter(item => item.name !== name));
        this._savedSel = '';
        this._flash(`Deleted "${name}"`);
    }

    _renderSaved() {
        const selected = this._saved.find(item => item.name === this._savedSel);
        const inUse = selected && sameText(selected.text, this._context);
        const edited = selected && !inUse && this._loadedName === selected.name;
        return html`
            <div class="saved-row">
                <select class="control saved-select" .value=${this._savedSel} @change=${e => (this._savedSel = e.target.value)}>
                    <option value="" ?selected=${!this._savedSel}>
                        ${this._saved.length ? 'Saved instructions...' : 'No saved instructions yet'}
                    </option>
                    ${this._saved.map(item => html`<option value=${item.name} ?selected=${item.name === this._savedSel}>${item.name}</option>`)}
                </select>
                <button class="btn primary" ?disabled=${!selected || inUse} @click=${() => this._loadSaved()}>Load</button>
                <button class="btn" @click=${() => (this._saveOpen = !this._saveOpen)}>Save as...</button>
                <button class="btn" @click=${() => this.shadowRoot.querySelector('#importInstr').click()}>Import .txt</button>
                <button class="btn danger" ?disabled=${!selected} @click=${() => this._deleteSaved()}>Delete</button>
                <input id="importInstr" type="file" accept=".txt,.md,text/plain" multiple hidden @change=${e => this._importFiles(e)} />
            </div>
            ${
                this._saveOpen
                    ? html`<div class="saved-row">
                          <input
                              id="saveName"
                              class="control"
                              placeholder="Name, e.g. Sales call - Acme, or Recruiter - Bulgarian"
                              .value=${this._savedSel}
                              @keydown=${e => {
                                  if (e.key === 'Enter') this._saveAs();
                                  if (e.key === 'Escape') this._saveOpen = false;
                              }}
                          />
                          <button class="btn primary" @click=${() => this._saveAs()}>Save</button>
                      </div>`
                    : ''
            }
            <div class="saved-row">
                <button
                    class="btn primary"
                    ?disabled=${this._writing}
                    title="Paste a job ad below (or add it as a Job description file) and the AI writes the instructions for that call"
                    @click=${() => this._writeFromAd()}
                >
                    ${this._writing ? 'Writing...' : '✨ Write from job ad'}
                </button>
                ${this._undoText !== null && !this._writing ? html`<button class="btn" @click=${() => this._undoWrite()}>Undo</button>` : ''}
                <span class="saved-hint">Paste the job ad in the box below or add it as a Job description file, then press.</span>
            </div>
            <div class="form-help">
                ${
                    this._saveMsg ||
                    (inUse
                        ? html`Using "${selected.name}".`
                        : edited
                          ? html`Edited since you loaded "${selected.name}". Use Save as... with the same name to update it.`
                          : selected
                            ? html`Press Load to switch to "${selected.name}".`
                            : 'Save the text below under a name, or import a .txt file, then switch between calls with Load.')
                }
            </div>
        `;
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
                        <div class="page-title">Job Instructions</div>
                        <div class="form-help">
                            For one call: the job ad, the company, who calls and what you want from it. Facts about you that never change go in About
                            me & Prep.
                        </div>
                    </div>

                    <section class="surface">
                        <div class="form-grid">
                            <div class="pack-grid">
                                <div class="form-group vertical">
                                    <label class="form-label">Profile</label>
                                    <select class="control" .value=${this.selectedProfile} @change=${this._handleProfileChange}>
                                        ${profiles.map(profile => html`<option value=${profile.value} ?selected=${profile.value === this.selectedProfile}>${profile.label}</option>`)}
                                    </select>
                                </div>
                                <div class="form-group vertical">
                                    <label class="form-label">Language</label>
                                    <select class="control" @change=${e => this.onLanguageChange(e.target.value)}>
                                        ${this._languages().map(l => html`<option value=${l.value} ?selected=${l.value === this.selectedLanguage}>${l.name}</option>`)}
                                    </select>
                                </div>
                                <div class="form-group vertical">
                                    <label class="form-label">About my experience</label>
                                    <select class="control" @change=${e => this._setHonesty(e.target.value)}>
                                        <option value="strict" ?selected=${this._honesty !== 'confident'}>Honest</option>
                                        <option value="confident" ?selected=${this._honesty === 'confident'}>Confident</option>
                                    </select>
                                </div>
                            </div>
                            <div class="form-help">
                                Profile, language and this mode are saved with the instructions ("Save as"), so loading a set switches all of them.
                            </div>
                            <div class="form-group vertical">
                                <label class="form-label">Instructions for this call</label>
                                ${this._renderSaved()}
                                <textarea
                                    class="control"
                                    placeholder="Role, company, who calls, what to stress for this job, questions to ask..."
                                    .value=${this._context}
                                    @input=${e => this._saveContext(e.target.value)}
                                ></textarea>
                                <div class="form-help">
                                    Sent as context at session start. Changes save automatically and apply to the next session.
                                </div>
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
