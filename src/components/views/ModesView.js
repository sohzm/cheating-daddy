import { html, css, LitElement } from '../../assets/lit-core-2.7.4.min.js';
import { unifiedPageStyles } from './sharedPageStyles.js';

// Modes (call types with their own instructions and note template), custom overlay
// buttons, and skills (reusable instructions invoked with /name in the overlay).
export class ModesView extends LitElement {
    static styles = [
        unifiedPageStyles,
        css`
            .row-list {
                display: flex;
                flex-direction: column;
                gap: 6px;
            }

            .item {
                display: flex;
                gap: 8px;
                align-items: center;
                padding: 6px 10px;
                border: 1px solid var(--border);
                border-radius: var(--radius-sm);
                font-size: var(--font-size-sm);
            }

            .item-main {
                flex: 1;
                min-width: 0;
                display: flex;
                flex-direction: column;
                gap: 2px;
            }

            .item-sub {
                color: var(--text-muted);
                font-size: var(--font-size-xs);
                overflow: hidden;
                text-overflow: ellipsis;
                white-space: nowrap;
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

            .btn:hover {
                border-color: var(--accent);
            }

            .editor {
                display: flex;
                flex-direction: column;
                gap: 6px;
                padding: 8px;
                border: 1px dashed var(--accent);
                border-radius: var(--radius-sm);
            }

            .actions {
                display: flex;
                gap: 6px;
                flex-wrap: wrap;
                align-items: center;
            }

            textarea.control {
                min-height: 90px;
            }

            .badge {
                font-size: 10px;
                color: var(--text-muted);
                border: 1px solid var(--border);
                border-radius: 999px;
                padding: 1px 7px;
            }
        `,
    ];

    static properties = {
        _modes: { state: true },
        _skills: { state: true },
        _buttons: { state: true },
        _editMode: { state: true },
        _editSkill: { state: true },
        _message: { state: true },
    };

    constructor() {
        super();
        this._modes = [];
        this._skills = [];
        this._buttons = [];
        this._editMode = null;
        this._editSkill = null;
        this._message = '';
        this.load();
    }

    get api() {
        return window.cheatingDaddy.api;
    }

    async load() {
        const [modes, skills, prefs] = await Promise.all([
            this.api.invoke('modes:list'),
            this.api.invoke('skills:list'),
            cheatingDaddy.storage.getPreferences(),
        ]);
        this._modes = modes.success ? modes.data : [];
        this._skills = skills.success ? skills.data : [];
        this._buttons = Array.isArray(prefs.customButtons) ? prefs.customButtons : [];
    }

    flash(text) {
        this._message = text;
        clearTimeout(this._timer);
        this._timer = setTimeout(() => (this._message = ''), 5000);
    }

    value(id) {
        return this.shadowRoot.querySelector(id)?.value || '';
    }

    // ── Modes ──

    async saveMode() {
        const result = await this.api.invoke('modes:save', {
            id: this._editMode.id,
            name: this.value('#modeName'),
            instructions: this.value('#modeInstructions'),
            noteTemplate: this.value('#modeTemplate'),
        });
        if (!result.success) return this.flash(result.error);
        this._editMode = null;
        this.flash('Mode saved. Pick it on the Home screen.');
        this.load();
    }

    async deleteMode(id) {
        if (!confirm('Delete this mode?')) return;
        await this.api.invoke('modes:delete', id);
        this.load();
    }

    // ── Custom buttons ──

    async saveButtons(buttons) {
        this._buttons = buttons;
        await cheatingDaddy.storage.updatePreference('customButtons', buttons);
    }

    addButton() {
        const label = this.value('#buttonLabel').trim();
        const prompt = this.value('#buttonPrompt').trim();
        if (!label || !prompt) return this.flash('A button needs a label and a prompt');
        this.saveButtons([...this._buttons, { label: label.slice(0, 30), prompt: prompt.slice(0, 2000) }].slice(0, 12));
        this.shadowRoot.querySelector('#buttonLabel').value = '';
        this.shadowRoot.querySelector('#buttonPrompt').value = '';
    }

    // ── Skills ──

    async saveSkill() {
        const result = await this.api.invoke('skills:save', {
            name: this.value('#skillName'),
            description: this.value('#skillDescription'),
            instructions: this.value('#skillInstructions'),
        });
        if (!result.success) return this.flash(result.error);
        this._editSkill = null;
        this.flash(`Saved. Type /${result.data.name} in the overlay to use it.`);
        this.load();
    }

    async importSkills() {
        const result = await this.api.invoke('skills:import');
        if (result.errors?.length) this.flash('Some files failed: ' + result.errors.join('; '));
        else if (result.data?.length) this.flash(`Imported ${result.data.length} skill(s)`);
        this.load();
    }

    async deleteSkill(name) {
        await this.api.invoke('skills:delete', name);
        this.load();
    }

    renderModeEditor() {
        const m = this._editMode;
        return html`
            <div class="editor">
                <input class="control" id="modeName" placeholder="Name, e.g. Customer onboarding call" .value=${m.label || ''} />
                <textarea
                    class="control"
                    id="modeInstructions"
                    placeholder="What the assistant should know and do in this kind of call: your role, goals, tone, what to watch for..."
                    .value=${m.instructions || ''}
                ></textarea>
                <textarea
                    class="control"
                    id="modeTemplate"
                    placeholder="Optional note template (Markdown sections), e.g. ## Summary / ## Customer needs / ## Next steps"
                    .value=${m.noteTemplate || ''}
                ></textarea>
                <div class="actions">
                    <button class="btn primary" @click=${() => this.saveMode()}>Save mode</button>
                    <button class="btn" @click=${() => (this._editMode = null)}>Cancel</button>
                </div>
            </div>
        `;
    }

    renderSkillEditor() {
        const s = this._editSkill;
        return html`
            <div class="editor">
                <input class="control" id="skillName" placeholder="name (used as /name)" .value=${s.name || ''} />
                <input class="control" id="skillDescription" placeholder="Short description" .value=${s.description || ''} />
                <textarea
                    class="control"
                    id="skillInstructions"
                    placeholder="Instructions the AI follows when you use this skill"
                    .value=${s.instructions || ''}
                ></textarea>
                <div class="actions">
                    <button class="btn primary" @click=${() => this.saveSkill()}>Save skill</button>
                    <button class="btn" @click=${() => (this._editSkill = null)}>Cancel</button>
                </div>
            </div>
        `;
    }

    render() {
        const custom = this._modes.filter(m => !m.builtIn);
        const builtIn = this._modes.filter(m => m.builtIn);
        return html`
            <div class="unified-page">
                <div class="unified-wrap">
                    <div class="page-title">Modes & Skills</div>
                    ${this._message ? html`<div class="form-help">${this._message}</div>` : ''}

                    <section class="surface">
                        <div class="surface-title">Modes</div>
                        <div class="form-help">
                            A mode sets how the assistant behaves and which note template is used afterwards. Built in:
                            ${builtIn.map(m => m.label).join(', ')}.
                        </div>
                        <div class="row-list">
                            ${custom.map(
                                m =>
                                    html`<div class="item">
                                        <div class="item-main"><span>${m.label}</span><span class="item-sub">${m.instructions}</span></div>
                                        <button class="btn" @click=${() => (this._editMode = m)}>Edit</button>
                                        <button class="btn danger" @click=${() => this.deleteMode(m.id)}>Delete</button>
                                    </div>`
                            )}
                            ${this._editMode ? this.renderModeEditor() : html`<div><button class="btn primary" @click=${() => (this._editMode = {})}>New mode</button></div>`}
                        </div>
                    </section>

                    <section class="surface">
                        <div class="surface-title">Overlay buttons</div>
                        <div class="form-help">
                            Your own one-click prompts, shown under Actions in the overlay. They use the last few minutes of transcript.
                        </div>
                        <div class="row-list">
                            ${this._buttons.map(
                                (b, i) =>
                                    html`<div class="item">
                                        <div class="item-main"><span>${b.label}</span><span class="item-sub">${b.prompt}</span></div>
                                        <button class="btn danger" @click=${() => this.saveButtons(this._buttons.filter((_, j) => j !== i))}>
                                            Remove
                                        </button>
                                    </div>`
                            )}
                            <div class="actions">
                                <input class="control" id="buttonLabel" style="max-width:160px" placeholder="Label, e.g. Objection" />
                                <input
                                    class="control"
                                    id="buttonPrompt"
                                    style="flex:1"
                                    placeholder="Prompt, e.g. Give me a strong reply to their last objection"
                                />
                                <button class="btn primary" @click=${() => this.addButton()}>Add</button>
                            </div>
                        </div>
                    </section>

                    <section class="surface">
                        <div class="surface-title">Skills</div>
                        <div class="form-help">
                            Type <b>/name</b> in the overlay chat, e.g. "/humanize" rewrites the last answer. SKILL.md files with name/description
                            frontmatter can be imported.
                        </div>
                        <div class="row-list">
                            ${this._skills.map(
                                s =>
                                    html`<div class="item">
                                        <div class="item-main">
                                            <span>/${s.name} ${s.builtIn ? html`<span class="badge">built in</span>` : ''}</span
                                            ><span class="item-sub">${s.description}</span>
                                        </div>
                                        <button class="btn" @click=${() => (this._editSkill = s)}>${s.builtIn ? 'Customize' : 'Edit'}</button>
                                        ${s.builtIn ? '' : html`<button class="btn danger" @click=${() => this.deleteSkill(s.name)}>Delete</button>`}
                                    </div>`
                            )}
                            ${
                                this._editSkill
                                    ? this.renderSkillEditor()
                                    : html`<div class="actions">
                                          <button class="btn primary" @click=${() => (this._editSkill = {})}>New skill</button>
                                          <button class="btn" @click=${() => this.importSkills()}>Import SKILL.md</button>
                                      </div>`
                            }
                        </div>
                    </section>
                </div>
            </div>
        `;
    }
}

customElements.define('modes-view', ModesView);
