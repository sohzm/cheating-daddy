import { html, css, LitElement } from '../../assets/lit-core-2.7.4.min.js';
import { unifiedPageStyles } from './sharedPageStyles.js';

export class HistoryView extends LitElement {
    static styles = [
        unifiedPageStyles,
        css`
            .stories-box {
                display: flex;
                flex-direction: column;
                gap: 8px;
                padding: 12px 14px;
                margin-bottom: 12px;
                border-radius: 12px;
                border: 1px solid rgba(63, 182, 139, 0.35);
                background: rgba(63, 182, 139, 0.07);
            }

            .stories-title {
                font-size: var(--font-size-sm);
                font-weight: 600;
                color: var(--text-primary);
            }

            .story {
                display: flex;
                gap: 8px;
                align-items: flex-start;
                font-size: var(--font-size-sm);
                line-height: 1.45;
                color: var(--text-secondary);
                cursor: pointer;
            }

            .story input {
                margin-top: 3px;
            }

            .unified-page {
                overflow-y: hidden;
            }

            .unified-wrap {
                height: 100%;
            }

            .search-wrap {
                position: relative;
                max-width: 280px;
            }

            .search-icon {
                position: absolute;
                left: 10px;
                top: 50%;
                transform: translateY(-50%);
                width: 14px;
                height: 14px;
                color: var(--text-muted);
                pointer-events: none;
            }

            .search-wrap .control {
                padding-left: 30px;
            }

            .list-shell {
                border: 1px solid var(--border);
                border-radius: var(--radius-md);
                background: var(--bg-surface);
                overflow: hidden;
                flex: 1;
                display: flex;
                flex-direction: column;
                min-height: 0;
            }

            .sessions-list {
                overflow-y: auto;
                flex: 1;
            }

            .session-card {
                width: 100%;
                border: none;
                border-bottom: 1px solid var(--border);
                background: transparent;
                text-align: left;
                padding: var(--space-sm) var(--space-md);
                cursor: pointer;
                transition: background var(--transition);
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: var(--space-sm);
            }

            .session-card:hover {
                background: var(--bg-hover);
            }

            .session-left {
                display: flex;
                flex-direction: column;
                gap: 2px;
            }

            .session-profile {
                color: var(--text-primary);
                font-size: var(--font-size-sm);
            }

            .session-date {
                color: var(--text-muted);
                font-size: var(--font-size-xs);
            }

            .session-badge {
                color: var(--text-secondary);
                font-size: var(--font-size-xs);
                background: var(--bg-elevated);
                border: 1px solid var(--border);
                border-radius: var(--radius-sm);
                padding: 2px 8px;
                white-space: nowrap;
            }

            .detail-top {
                display: flex;
                align-items: center;
                gap: var(--space-sm);
            }

            .back-btn {
                border: none;
                background: none;
                color: var(--text-muted);
                padding: 0;
                font-size: var(--font-size-sm);
                cursor: pointer;
                display: flex;
                align-items: center;
            }

            .back-btn svg {
                cursor: pointer;
            }

            .back-btn:hover {
                color: var(--text-primary);
            }

            .detail-info {
                color: var(--text-secondary);
                font-size: var(--font-size-sm);
            }

            .tab-row {
                display: flex;
                gap: 6px;
            }

            .tab-btn {
                border: 1px solid var(--border);
                border-radius: var(--radius-sm);
                background: transparent;
                color: var(--text-muted);
                padding: 6px 10px;
                cursor: pointer;
                font-size: var(--font-size-xs);
            }

            .tab-btn:hover {
                color: var(--text-secondary);
            }

            .tab-btn.active {
                color: var(--text-primary);
                border-color: var(--text-secondary);
            }

            .details-scroll {
                overflow-y: auto;
                flex: 1;
                min-height: 0;
                display: flex;
                flex-direction: column;
                gap: var(--space-sm);
                padding: var(--space-sm) 0;
            }

            .message-row {
                display: flex;
            }

            .message-row.user {
                justify-content: flex-end;
            }

            .message-row.ai,
            .message-row.screen {
                justify-content: flex-start;
            }

            .message {
                max-width: 75%;
                border-radius: 16px;
                padding: 8px 12px;
                word-break: break-word;
                user-select: text;
                cursor: text;
                font-size: var(--font-size-sm);
                line-height: 1.45;
            }

            .message-body {
                white-space: pre-wrap;
            }

            .message-meta {
                font-size: 10px;
                margin-top: 4px;
                opacity: 0.5;
            }

            .message-row.user .message {
                background: var(--accent);
                color: var(--bg-app);
                border-bottom-right-radius: 4px;
            }

            .message-row.user .message-meta {
                text-align: right;
            }

            .message-row.ai .message {
                background: var(--bg-elevated);
                color: var(--text-primary);
                border: 1px solid var(--border);
                border-bottom-left-radius: 4px;
            }

            .message-row.screen .message {
                background: var(--bg-elevated);
                color: var(--text-primary);
                border: 1px solid var(--border);
                border-bottom-left-radius: 4px;
            }

            .context-row {
                display: flex;
                align-items: flex-start;
                gap: var(--space-sm);
                padding: var(--space-sm);
                border: 1px solid var(--border);
                border-radius: var(--radius-sm);
                background: var(--bg-elevated);
            }

            .context-key {
                width: 84px;
                color: var(--text-muted);
                font-size: var(--font-size-xs);
                text-transform: uppercase;
                letter-spacing: 0.4px;
                flex-shrink: 0;
            }

            .context-value {
                color: var(--text-primary);
                font-size: var(--font-size-sm);
                line-height: 1.45;
                white-space: pre-wrap;
                word-break: break-word;
                user-select: text;
                cursor: text;
            }

            .empty {
                color: var(--text-muted);
                font-size: var(--font-size-sm);
                display: flex;
                align-items: center;
                justify-content: center;
                min-height: 120px;
                border: 1px dashed var(--border);
                border-radius: var(--radius-sm);
            }

            .ask-wrap {
                display: flex;
                flex-direction: column;
                gap: 6px;
            }

            .ask-answer,
            .notes-body {
                font-size: var(--font-size-sm);
                color: var(--text-primary);
                line-height: 1.5;
                padding: 8px 12px;
                border: 1px solid var(--border);
                border-radius: var(--radius-sm);
                background: var(--bg-surface);
                max-height: 260px;
                overflow-y: auto;
                user-select: text;
            }

            .notes-body {
                max-height: none;
            }

            .detail-actions {
                display: flex;
                align-items: center;
                gap: 8px;
                flex-wrap: wrap;
            }

            .action-btn {
                background: var(--bg-elevated);
                border: 1px solid var(--border);
                color: var(--text-primary);
                border-radius: var(--radius-sm);
                font-size: var(--font-size-xs);
                padding: 5px 10px;
                cursor: pointer;
            }

            .action-btn:hover:not(:disabled) {
                border-color: var(--accent);
            }

            .action-message {
                font-size: var(--font-size-xs);
                color: var(--text-muted);
            }

            .ask-wrap .control {
                width: 100%;
                max-width: none;
            }

            .toolbar {
                display: flex;
                gap: 6px;
                align-items: center;
                flex-wrap: wrap;
            }

            .toolbar select.control {
                width: auto;
                padding-right: 24px;
            }

            .group-label {
                font-size: 10px;
                text-transform: uppercase;
                letter-spacing: 0.6px;
                color: var(--text-muted);
                padding: 8px var(--space-md) 4px;
                background: var(--bg-surface);
                position: sticky;
                top: 0;
            }

            .session-preview {
                color: var(--text-muted);
                font-size: var(--font-size-xs);
                overflow: hidden;
                text-overflow: ellipsis;
                white-space: nowrap;
                max-width: 420px;
            }

            .session-right {
                display: flex;
                gap: 4px;
                align-items: center;
            }

            .tag {
                font-size: 10px;
                color: var(--text-secondary);
                border: 1px solid var(--border);
                border-radius: 999px;
                padding: 1px 7px;
            }

            .flag {
                font-size: 12px;
                opacity: 0.85;
            }

            .icon-btn {
                border: 1px solid var(--border);
                background: transparent;
                color: var(--text-muted);
                border-radius: var(--radius-sm);
                padding: 3px 8px;
                cursor: pointer;
                font-size: var(--font-size-xs);
            }

            .icon-btn.on {
                color: var(--text-primary);
                border-color: var(--accent);
            }

            .title-input {
                flex: 1;
                min-width: 160px;
                background: transparent;
                border: 1px solid transparent;
                color: var(--text-primary);
                font-size: var(--font-size-md, 15px);
                font-weight: 600;
                padding: 3px 6px;
                border-radius: var(--radius-sm);
            }

            .title-input:hover,
            .title-input:focus {
                border-color: var(--border);
                outline: none;
            }

            .meta-row {
                display: flex;
                gap: 6px;
                align-items: center;
                flex-wrap: wrap;
            }

            .meta-row .control {
                max-width: 260px;
            }

            .notes-editor {
                width: 100%;
                min-height: 320px;
                font-family: ui-monospace, monospace;
                font-size: var(--font-size-xs);
                line-height: 1.5;
                resize: vertical;
            }

            .preview-box {
                border: 1px dashed var(--accent);
                border-radius: var(--radius-sm);
                padding: 6px;
                display: flex;
                flex-direction: column;
                gap: 6px;
            }

            .speaker-row {
                display: flex;
                gap: 6px;
                align-items: center;
                font-size: var(--font-size-xs);
                color: var(--text-muted);
            }

            .speaker-row .control {
                max-width: 160px;
            }
        `,
    ];

    static properties = {
        _stories: { state: true },
        sessions: { type: Array },
        selectedSession: { type: Object },
        selectedSessionId: { type: String },
        loading: { type: Boolean },
        activeTab: { type: String },
        searchQuery: { type: String },
        _filter: { state: true },
        _sort: { state: true },
        _notesBusy: { state: true },
        _actionMessage: { state: true },
        _askBusy: { state: true },
        _askAnswer: { state: true },
        _sessionAnswer: { state: true },
        _editing: { state: true },
        _draft: { state: true },
        _preview: { state: true },
    };

    constructor() {
        super();
        this._notesBusy = false;
        this._actionMessage = '';
        this._askBusy = false;
        this._askAnswer = '';
        this._sessionAnswer = '';
        this._editing = false;
        this._draft = '';
        this._preview = null;
        this._filter = 'active';
        this._sort = 'newest';
        this.sessions = [];
        this.selectedSession = null;
        this.selectedSessionId = null;
        this.loading = true;
        this.activeTab = 'notes';
        this.searchQuery = '';
        this.loadSessions();
    }

    get api() {
        return window.cheatingDaddy.api;
    }

    async loadSessions() {
        try {
            this.loading = true;
            this.sessions = await cheatingDaddy.storage.getAllSessions();
        } catch (error) {
            console.error('Error loading sessions:', error);
            this.sessions = [];
        } finally {
            this.loading = false;
            this.requestUpdate();
        }
    }

    async openSession(sessionId) {
        try {
            const session = await cheatingDaddy.storage.getSession(sessionId);
            if (session) {
                this.selectedSession = session;
                this.selectedSessionId = sessionId;
                this._actionMessage = '';
                this._editing = false;
                this._preview = null;
                this._sessionAnswer = '';
                this.activeTab = session.notes?.markdown ? 'notes' : session.transcript?.length ? 'transcript' : 'conversation';
            }
        } catch (error) {
            console.error('Error loading session:', error);
        }
    }

    closeSession() {
        this.selectedSession = null;
        this.selectedSessionId = null;
        this._editing = false;
        this._preview = null;
        this.loadSessions();
    }

    // LLM output is rendered as HTML in a nodeIntegration window, so strip anything executable
    renderSafeMarkdown(markdown) {
        const raw = window.marked ? window.marked.parse(markdown || '') : (markdown || '').replace(/</g, '&lt;');
        const doc = new DOMParser().parseFromString(raw, 'text/html');
        doc.querySelectorAll('script,iframe,object,embed,style,link,meta,form,base').forEach(el => el.remove());
        doc.querySelectorAll('*').forEach(el => {
            for (const attr of [...el.attributes]) {
                const value = attr.value.trim().toLowerCase();
                if (attr.name.startsWith('on') || ((attr.name === 'href' || attr.name === 'src') && /^(javascript|vbscript|data):/.test(value))) {
                    el.removeAttribute(attr.name);
                }
            }
        });
        // Links open in the system browser (handled by the click listener below)
        doc.querySelectorAll('a[href]').forEach(a => a.setAttribute('data-external', '1'));
        return doc.body.innerHTML;
    }

    firstUpdated() {
        this.shadowRoot.addEventListener('click', e => {
            const link = e.target.closest?.('a[data-external]');
            if (!link) return;
            e.preventDefault();
            const href = link.getAttribute('href') || '';
            if (/^https?:/.test(href)) require('electron').ipcRenderer.invoke('open-external', href);
        });
    }

    updated(changed) {
        super.updated?.(changed);
        const fill = (selector, markdown) => {
            const el = this.shadowRoot.querySelector(selector);
            if (el) el.innerHTML = this.renderSafeMarkdown(markdown || '');
        };
        fill('#notesBody', this.selectedSession?.notes?.markdown);
        fill('#askBody', this._askAnswer);
        fill('#sessionAskBody', this._sessionAnswer);
        fill('#previewBody', this._preview?.markdown);
    }

    flash(message) {
        this._actionMessage = message;
        clearTimeout(this._flashTimer);
        this._flashTimer = setTimeout(() => (this._actionMessage = ''), 6000);
    }

    async updateFields(fields) {
        const result = await this.api.invoke('notes:update', this.selectedSessionId, fields);
        if (result.success) this.selectedSession = result.data;
        else this.flash('Save failed: ' + result.error);
    }

    async toggleFlag(sessionId, flag, event) {
        event?.stopPropagation();
        const meta = this.sessions.find(s => s.sessionId === sessionId);
        const current = sessionId === this.selectedSessionId ? this.selectedSession?.[flag] : meta?.[flag];
        const result = await this.api.invoke('notes:update', sessionId, { [flag]: !current });
        if (!result.success) return this.flash(result.error);
        if (sessionId === this.selectedSessionId) this.selectedSession = result.data;
        if (meta) {
            meta[flag] = !current;
            this.sessions = [...this.sessions];
        }
    }

    // ── Notes actions ──

    async generateNotes(withPreview) {
        if (!this.selectedSessionId || this._notesBusy) return;
        const focus = this.shadowRoot.querySelector('#focusInput')?.value.trim() || '';
        this._notesBusy = true;
        this.flash('Writing notes...');
        if (withPreview) {
            const result = await this.api.invoke('notes:preview', this.selectedSessionId, focus);
            this._notesBusy = false;
            if (!result.success) return this.flash('Notes failed: ' + result.error);
            this._preview = { markdown: result.data.markdown, title: result.data.title, label: 'Regenerated notes' };
            this.activeTab = 'notes';
            this._actionMessage = '';
            return;
        }
        const result = await this.api.invoke('notes:generate', this.selectedSessionId, focus);
        this._notesBusy = false;
        if (!result.success) return this.flash('Notes failed: ' + result.error);
        this.selectedSession = await cheatingDaddy.storage.getSession(this.selectedSessionId);
        this.activeTab = 'notes';
        this._actionMessage = '';
    }

    async improveNotes() {
        const instruction = this.shadowRoot.querySelector('#focusInput')?.value.trim() || 'Make it clearer and more concise';
        this._notesBusy = true;
        this.flash('Improving...');
        const result = await this.api.invoke('notes:improve', this.selectedSessionId, instruction);
        this._notesBusy = false;
        if (!result.success) return this.flash('Improve failed: ' + result.error);
        this._preview = { markdown: result.data, label: `Improved: ${instruction}` };
        this._actionMessage = '';
    }

    async acceptPreview() {
        const fields = { notesMarkdown: this._preview.markdown };
        if (this._preview.title && !this.selectedSession.titleEdited) fields.title = this._preview.title;
        await this.updateFields(fields);
        this._preview = null;
    }

    startEdit() {
        this._draft = this.selectedSession.notes?.markdown || '';
        this._editing = true;
        this.activeTab = 'notes';
    }

    async saveEdit() {
        await this.updateFields({ notesMarkdown: this._draft });
        this._editing = false;
        this.flash('Saved');
    }

    async exportAs(format) {
        if (!format) return;
        const result = await this.api.invoke('notes:export', this.selectedSessionId, format);
        if (result.success && result.path) this.flash('Saved to ' + result.path);
        else if (result.success) this.flash('Opened in your email app');
        else if (!result.canceled) this.flash('Export failed: ' + result.error);
    }

    async copyNotes() {
        const result = await this.api.invoke('notes:markdown', this.selectedSessionId);
        if (!result.success) return this.flash(result.error);
        await navigator.clipboard.writeText(this.selectedSession.notes?.markdown || result.data);
        this.flash('Copied');
    }

    async popOut() {
        const result = await this.api.invoke('notes:detach', this.selectedSessionId);
        if (!result.success) this.flash(result.error);
    }

    async deleteSelected() {
        if (!confirm('Delete this session permanently? This cannot be undone.')) return;
        await cheatingDaddy.storage.deleteSession(this.selectedSessionId);
        this.closeSession();
    }

    async newNote() {
        const result = await this.api.invoke('notes:create', { title: 'Untitled note', markdown: '' });
        if (!result.success) return;
        await this.loadSessions();
        await this.openSession(result.data.sessionId);
        this.startEdit();
    }

    async importNotes() {
        const result = await this.api.invoke('notes:import');
        if (result.success && result.data) {
            this._askAnswer = '';
            await this.loadSessions();
        }
    }

    async askHistory(e, sessionScoped = false) {
        if (e.key !== 'Enter' || this._askBusy) return;
        const question = e.target.value.trim();
        if (!question) return;
        this._askBusy = true;
        const key = sessionScoped ? '_sessionAnswer' : '_askAnswer';
        this[key] = '_Searching your sessions..._';
        const result = await this.api.invoke('history:ask', question, sessionScoped ? this.selectedSessionId : null);
        this._askBusy = false;
        this[key] = result.success ? result.data : `**Error:** ${result.error}`;
    }

    // ── Formatting ──

    formatDate(timestamp) {
        return new Date(timestamp).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    }

    formatTime(timestamp) {
        return new Date(timestamp).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
    }

    getProfileNames() {
        return {
            interview: 'Job Interview',
            sales: 'Sales Call',
            meeting: 'Business Meeting',
            presentation: 'Presentation',
            negotiation: 'Negotiation',
            coding: 'Coding Interview',
            exam: 'Exam Assistant',
            jobsearch: 'Job Search',
            salary: 'Salary Talk',
            recruiting: 'Recruiting',
            teammeet: 'Team Meeting',
            lecture: 'Lecture',
            seminar: 'Seminar',
            callcenter: 'Call Center',
        };
    }

    _getProfileLabel(session) {
        if (session.title) return session.title;
        if (session.kind === 'manual') return 'Note';
        if (session.profile) return this.getProfileNames()[session.profile] || session.profile;
        return 'Session';
    }

    speaker(session, who) {
        const names = session.speakerNames || {};
        return who === 'you' ? names.you || 'You' : names.them || 'Them';
    }

    getFilteredSessions() {
        let list = this.sessions.filter(s => {
            if (this._filter === 'archived') return s.archived;
            if (s.archived) return false;
            if (this._filter === 'favorites') return s.favorite;
            if (this._filter === 'pinned') return s.pinned;
            if (this._filter === 'notes') return s.hasNotes;
            if (this._filter === 'manual') return s.kind === 'manual';
            return true;
        });
        const q = this.searchQuery.trim().toLowerCase();
        if (q) {
            list = list.filter(s =>
                [this._getProfileLabel(s), s.preview, (s.tags || []).join(' '), s.profile, this.formatDate(s.createdAt)]
                    .join(' ')
                    .toLowerCase()
                    .includes(q)
            );
        }
        const sorters = {
            newest: (a, b) => b.createdAt - a.createdAt,
            oldest: (a, b) => a.createdAt - b.createdAt,
            updated: (a, b) => (b.lastUpdated || 0) - (a.lastUpdated || 0),
            title: (a, b) => this._getProfileLabel(a).localeCompare(this._getProfileLabel(b)),
        };
        return list.sort(sorters[this._sort] || sorters.newest);
    }

    groupSessions(list) {
        const groups = [];
        const add = (label, session) => {
            let group = groups.find(g => g.label === label);
            if (!group) groups.push((group = { label, items: [] }));
            group.items.push(session);
        };
        const startOfToday = new Date().setHours(0, 0, 0, 0);
        for (const s of list) {
            if (s.pinned && this._filter !== 'pinned') {
                add('Pinned', s);
                continue;
            }
            if (this._sort === 'title') {
                add('All', s);
                continue;
            }
            const t = s.createdAt;
            if (t >= startOfToday) add('Today', s);
            else if (t >= startOfToday - 86400000) add('Yesterday', s);
            else if (t >= startOfToday - 6 * 86400000) add('This week', s);
            else add(new Date(t).toLocaleDateString('en-US', { month: 'long', year: 'numeric' }), s);
        }
        return groups.sort((a, b) => (a.label === 'Pinned' ? -1 : b.label === 'Pinned' ? 1 : 0));
    }

    collectConversation(session) {
        const messages = [];
        (session.conversationHistory || []).forEach(turn => {
            if (turn.transcription) messages.push({ type: 'user', content: turn.transcription, timestamp: turn.timestamp });
            if (turn.ai_response) messages.push({ type: 'ai', content: turn.ai_response, timestamp: turn.timestamp });
        });
        return messages;
    }

    // ── Rendering ──

    async findStories() {
        const s = this.selectedSession;
        this._stories = { busy: true, items: [], picked: new Set(), msg: '' };
        const result = await cheatingDaddy.api.invoke('notes:new-stories', s.sessionId);
        if (!result.success) return (this._stories = { items: [], picked: new Set(), msg: result.error });
        const items = result.data;
        this._stories = {
            items,
            picked: new Set(items.map((_, i) => i)),
            msg: items.length ? '' : 'Nothing new: everything you said is already in About me.',
        };
    }

    async addStories() {
        const st = this._stories;
        const items = st.items.filter((_, i) => st.picked.has(i));
        if (!items.length) return;
        const result = await cheatingDaddy.api.invoke('notes:add-to-about-me', items);
        this._stories = {
            items: [],
            picked: new Set(),
            msg: result.success ? `Added ${result.data} to About me → What to say about me` : result.error,
        };
    }

    renderStories() {
        const st = this._stories;
        if (!st) return '';
        return html`<div class="stories-box">
            <div class="stories-title">New stories from this call</div>
            ${st.busy ? html`<span class="action-message">Reading what you said...</span>` : ''}
            ${st.items.map(
                (item, i) =>
                    html`<label class="story">
                        <input
                            type="checkbox"
                            .checked=${st.picked.has(i)}
                            @change=${e => {
                                const picked = new Set(st.picked);
                                e.target.checked ? picked.add(i) : picked.delete(i);
                                this._stories = { ...st, picked };
                            }}
                        />
                        <span>${item}</span>
                    </label>`
            )}
            ${
                st.items.length
                    ? html`<div class="detail-actions">
                          <button class="action-btn primary" ?disabled=${!st.picked.size} @click=${() => this.addStories()}>
                              Add ${st.picked.size} to About me
                          </button>
                          <button class="action-btn" @click=${() => (this._stories = null)}>Close</button>
                      </div>`
                    : ''
            }
            ${st.msg ? html`<span class="action-message">${st.msg}</span>` : ''}
        </div>`;
    }

    renderNotesTab() {
        const s = this.selectedSession;
        if (this._editing) {
            return html`
                <textarea class="control notes-editor" .value=${this._draft} @input=${e => (this._draft = e.target.value)}></textarea>
                <div class="detail-actions">
                    <button class="action-btn primary" @click=${() => this.saveEdit()}>Save</button>
                    <button class="action-btn" @click=${() => (this._editing = false)}>Cancel</button>
                </div>
            `;
        }
        return html`
            ${
                this._preview
                    ? html`<div class="preview-box">
                          <span class="action-message">${this._preview.label} — preview</span>
                          <div class="notes-body" id="previewBody"></div>
                          <div class="detail-actions">
                              <button class="action-btn primary" @click=${() => this.acceptPreview()}>Replace current notes</button>
                              <button class="action-btn" @click=${() => (this._preview = null)}>Discard</button>
                          </div>
                      </div>`
                    : ''
            }
            ${this.renderStories()}
            ${s.notepad ? html`<div class="context-row"><span class="context-key">My notes</span><span class="context-value">${s.notepad}</span></div>` : ''}
            ${
                s.notes?.markdown
                    ? html`<div class="notes-body" id="notesBody"></div>`
                    : html`<div class="empty">No notes yet. Press "Generate notes" for a summary, action items and a follow-up email.</div>`
            }
        `;
    }

    renderTabContent() {
        const s = this.selectedSession;
        if (!s) return html`<div class="empty">Select a session.</div>`;

        if (this.activeTab === 'notes') return this.renderNotesTab();

        if (this.activeTab === 'ask') {
            return html`
                <input
                    class="control"
                    type="text"
                    placeholder="Ask about this session, e.g. what did they say about the team size?  (Enter)"
                    ?disabled=${this._askBusy}
                    @keydown=${e => this.askHistory(e, true)}
                />
                ${this._sessionAnswer ? html`<div class="ask-answer" id="sessionAskBody"></div>` : ''}
            `;
        }

        if (this.activeTab === 'transcript') {
            const transcript = s.transcript || [];
            if (!transcript.length) return html`<div class="empty">No transcript for this session.</div>`;
            return html`
                <div class="speaker-row">
                    Speaker names:
                    <input
                        class="control"
                        placeholder="Them"
                        .value=${s.speakerNames?.them || ''}
                        @change=${e => this.updateFields({ speakerNames: { ...(s.speakerNames || {}), them: e.target.value } })}
                    />
                    <input
                        class="control"
                        placeholder="You"
                        .value=${s.speakerNames?.you || ''}
                        @change=${e => this.updateFields({ speakerNames: { ...(s.speakerNames || {}), you: e.target.value } })}
                    />
                </div>
                ${transcript.map(
                    entry => html`
                        <div class="message-row ${entry.speaker === 'you' ? 'ai' : 'user'}">
                            <div class="message">
                                <div class="message-body"><strong>${this.speaker(s, entry.speaker)}:</strong> ${entry.text}</div>
                                <div class="message-meta">${this.formatTime(entry.timestamp)}</div>
                            </div>
                        </div>
                    `
                )}
            `;
        }

        if (this.activeTab === 'conversation') {
            const messages = this.collectConversation(s);
            if (!messages.length) return html`<div class="empty">No conversation data.</div>`;
            return messages.map(
                msg => html`
                    <div class="message-row ${msg.type}">
                        <div class="message">
                            <div class="message-body">${msg.content}</div>
                            <div class="message-meta">${this.formatTime(msg.timestamp)}</div>
                        </div>
                    </div>
                `
            );
        }

        if (this.activeTab === 'screen') {
            const screen = s.screenAnalysisHistory || [];
            if (!screen.length) return html`<div class="empty">No screen analysis data.</div>`;
            return screen.map(
                entry => html`
                    <div class="message-row screen">
                        <div class="message">
                            <div class="message-body">${entry.response || ''}</div>
                            <div class="message-meta">${this.formatTime(entry.timestamp)}</div>
                        </div>
                    </div>
                `
            );
        }

        if (!s.profile && !s.customPrompt) return html`<div class="empty">No context saved for this session.</div>`;
        return html`
            ${
                s.profile
                    ? html`<div class="context-row">
                          <span class="context-key">Mode</span><span class="context-value">${this.getProfileNames()[s.profile] || s.profile}</span>
                      </div>`
                    : ''
            }
            ${
                s.customPrompt
                    ? html`<div class="context-row"><span class="context-key">Prompt</span><span class="context-value">${s.customPrompt}</span></div>`
                    : ''
            }
        `;
    }

    renderListView() {
        const groups = this.groupSessions(this.getFilteredSessions());
        return html`
            <div class="page-title">Notes & History</div>

            <div class="ask-wrap">
                <input
                    class="control"
                    type="text"
                    placeholder="Ask all your sessions, e.g. what salary did I mention last time?  (Enter)"
                    ?disabled=${this._askBusy}
                    @keydown=${e => this.askHistory(e)}
                />
                ${this._askAnswer ? html`<div class="ask-answer" id="askBody"></div>` : ''}
            </div>

            <div class="toolbar">
                <div class="search-wrap">
                    <svg
                        class="search-icon"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        stroke-width="2"
                        stroke-linecap="round"
                        stroke-linejoin="round"
                    >
                        <circle cx="11" cy="11" r="8" />
                        <line x1="21" y1="21" x2="16.65" y2="16.65" />
                    </svg>
                    <input
                        class="control"
                        type="text"
                        placeholder="Search title, tags, text..."
                        .value=${this.searchQuery}
                        @input=${e => (this.searchQuery = e.target.value)}
                    />
                </div>
                <select class="control" .value=${this._filter} @change=${e => (this._filter = e.target.value)}>
                    <option value="active">All</option>
                    <option value="favorites">Favorites</option>
                    <option value="pinned">Pinned</option>
                    <option value="notes">With notes</option>
                    <option value="manual">My notes</option>
                    <option value="archived">Archived</option>
                </select>
                <select class="control" .value=${this._sort} @change=${e => (this._sort = e.target.value)}>
                    <option value="newest">Newest</option>
                    <option value="oldest">Oldest</option>
                    <option value="updated">Recently edited</option>
                    <option value="title">Title</option>
                </select>
                <button class="action-btn primary" @click=${() => this.newNote()}>New note</button>
                <button class="action-btn" @click=${() => this.importNotes()}>Import .md</button>
            </div>

            <section class="list-shell">
                <div class="sessions-list">
                    ${this.loading ? html`<div class="empty" style="margin:var(--space-md);">Loading sessions...</div>` : ''}
                    ${!this.loading && !groups.length ? html`<div class="empty" style="margin:var(--space-md);">No matching sessions.</div>` : ''}
                    ${groups.map(
                        group => html`
                            <div class="group-label">${group.label}</div>
                            ${group.items.map(
                                session => html`
                                    <button class="session-card" @click=${() => this.openSession(session.sessionId)}>
                                        <div class="session-left">
                                            <span class="session-profile">${this._getProfileLabel(session)}</span>
                                            ${session.preview ? html`<span class="session-preview">${session.preview}</span>` : ''}
                                            <span class="session-date"
                                                >${this.formatDate(session.createdAt)} · ${this.formatTime(session.createdAt)}</span
                                            >
                                        </div>
                                        <div class="session-right">
                                            ${(session.tags || []).slice(0, 3).map(t => html`<span class="tag">${t}</span>`)}
                                            ${session.hasNotes ? html`<span class="session-badge">notes</span>` : ''}
                                            <span class="flag" title="Favorite" @click=${e => this.toggleFlag(session.sessionId, 'favorite', e)}
                                                >${session.favorite ? '★' : '☆'}</span
                                            >
                                        </div>
                                    </button>
                                `
                            )}
                        `
                    )}
                </div>
            </section>
        `;
    }

    renderDetailView() {
        const s = this.selectedSession;
        const conversationCount = this.collectConversation(s).length;
        const screenCount = s.screenAnalysisHistory?.length || 0;
        const tab = (id, label) =>
            html`<button class="tab-btn ${this.activeTab === id ? 'active' : ''}" @click=${() => (this.activeTab = id)}>${label}</button>`;

        return html`
            <div class="detail-top">
                <button class="back-btn" @click=${this.closeSession} title="Back">
                    <svg
                        width="20"
                        height="20"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        stroke-width="2"
                        stroke-linecap="round"
                        stroke-linejoin="round"
                    >
                        <polyline points="15 18 9 12 15 6" />
                    </svg>
                </button>
                <input
                    class="title-input"
                    .value=${s.title || this._getProfileLabel(s)}
                    @change=${e => this.updateFields({ title: e.target.value })}
                    title="Click to rename"
                />
                <button class="icon-btn ${s.favorite ? 'on' : ''}" @click=${() => this.toggleFlag(this.selectedSessionId, 'favorite')}>
                    ${s.favorite ? '★' : '☆'} Favorite
                </button>
                <button class="icon-btn ${s.pinned ? 'on' : ''}" @click=${() => this.toggleFlag(this.selectedSessionId, 'pinned')}>Pin</button>
                <button class="icon-btn ${s.archived ? 'on' : ''}" @click=${() => this.toggleFlag(this.selectedSessionId, 'archived')}>
                    ${s.archived ? 'Unarchive' : 'Archive'}
                </button>
            </div>
            <div class="meta-row">
                <span class="detail-info">${this.formatDate(s.createdAt)} · ${this.formatTime(s.createdAt)}</span>
                <input
                    class="control"
                    placeholder="Tags, comma separated"
                    .value=${(s.tags || []).join(', ')}
                    @change=${e => this.updateFields({ tags: e.target.value.split(',') })}
                />
            </div>
            <div class="detail-actions">
                ${
                    s.kind !== 'manual'
                        ? html`<button
                              class="action-btn primary"
                              ?disabled=${this._notesBusy}
                              @click=${() => this.generateNotes(!!s.notes?.markdown)}
                          >
                              ${this._notesBusy ? 'Working...' : s.notes?.markdown ? 'Regenerate' : 'Generate notes'}
                          </button>`
                        : ''
                }
                ${s.notes?.markdown ? html`<button class="action-btn" ?disabled=${this._notesBusy} @click=${() => this.improveNotes()}>Improve with AI</button>` : ''}
                ${
                    s.kind !== 'manual'
                        ? html`<button
                              class="action-btn"
                              title="Facts and stories you told in this call that About me does not have yet"
                              @click=${() => this.findStories()}
                          >
                              New stories → About me
                          </button>`
                        : ''
                }
                <input class="control" id="focusInput" style="max-width:220px" placeholder="Focus / instruction (optional)" />
                <button class="action-btn" @click=${() => this.startEdit()}>Edit</button>
                <button class="action-btn" @click=${() => this.copyNotes()}>Copy</button>
                <select class="control" style="width:auto" @change=${e => (this.exportAs(e.target.value), (e.target.value = ''))}>
                    <option value="">Export...</option>
                    <option value="md">Markdown</option>
                    <option value="pdf">PDF</option>
                    <option value="txt">Text</option>
                    <option value="json">JSON</option>
                    <option value="email">Email draft</option>
                </select>
                <button class="action-btn" @click=${() => this.popOut()}>Pop out</button>
                <button class="action-btn danger" @click=${() => this.deleteSelected()}>Delete</button>
                ${this._actionMessage ? html`<span class="action-message">${this._actionMessage}</span>` : ''}
            </div>
            <div class="tab-row">
                ${tab('notes', 'Notes')} ${tab('ask', 'Ask')}
                ${s.kind !== 'manual' ? tab('transcript', `Transcript (${s.transcript?.length || 0})`) : ''}
                ${conversationCount ? tab('conversation', `Answers (${conversationCount})`) : ''}
                ${screenCount ? tab('screen', `Screen (${screenCount})`) : ''} ${s.kind !== 'manual' ? tab('context', 'Context') : ''}
            </div>
            <section class="details-scroll">${this.renderTabContent()}</section>
        `;
    }

    render() {
        return html`
            <div class="unified-page">
                <div class="unified-wrap">${this.selectedSession ? this.renderDetailView() : this.renderListView()}</div>
            </div>
        `;
    }
}

customElements.define('history-view', HistoryView);
