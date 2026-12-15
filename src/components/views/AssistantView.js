import { html, css, LitElement } from '../../assets/lit-core-2.7.4.min.js';

export class AssistantView extends LitElement {
    static styles = css`
        :host {
            height: 100%;
            display: flex;
            flex-direction: column;
        }

        * {
            font-family: var(--font);
            cursor: default;
        }

        /* ── Response area ── */

        .response-container {
            flex: 1;
            overflow-y: auto;
            font-size: var(--response-font-size, 15px);
            line-height: var(--line-height);
            background: var(--bg-app);
            padding: var(--space-sm) var(--space-md);
            scroll-behavior: smooth;
            user-select: text;
            cursor: text;
            color: var(--text-primary);
        }

        /* Chat | Single switch */
        .view-switch {
            display: inline-flex;
            height: 28px;
            padding: 2px;
            gap: 2px;
            border-radius: 100px;
            border: 1px solid rgba(255, 255, 255, 0.08);
            background: rgba(255, 255, 255, 0.03);
        }

        .view-switch button {
            border: none;
            border-radius: 100px;
            padding: 0 10px;
            background: transparent;
            color: var(--text-muted);
            font-family: var(--font);
            font-size: 12px;
            font-weight: var(--font-weight-medium);
            cursor: pointer;
        }

        .view-switch button:hover {
            color: var(--text-primary);
        }

        .view-switch button.on {
            background: rgba(255, 255, 255, 0.14);
            color: var(--text-primary);
        }

        /* Coach nudge */
        .nudge {
            display: flex;
            align-items: flex-start;
            gap: 8px;
            margin: 0 0 8px;
            padding: 8px 10px;
            border-radius: 10px;
            background: rgba(122, 162, 255, 0.12);
            border: 1px solid rgba(122, 162, 255, 0.35);
            color: var(--text-primary);
            font-size: 12.5px;
            line-height: 1.45;
        }

        .nudge-text {
            flex: 1;
        }

        .nudge-x {
            border: none;
            background: none;
            color: var(--text-muted);
            font-size: 16px;
            cursor: pointer;
            padding: 0 2px;
        }

        /* Bold first line: the sentence to say right away stands out */
        .chat-msg.a > p:first-child > strong:first-child {
            font-size: 1.06em;
            color: #ffffff;
        }

        /* ── Chat view ── */
        .chat-check {
            margin-top: 8px;
            padding: 5px 9px;
            border-radius: 7px;
            background: rgba(245, 166, 35, 0.12);
            border: 1px solid rgba(245, 166, 35, 0.35);
            color: #f5c26b;
            font-size: 11.5px;
            line-height: 1.4;
        }

        .response-container.chat {
            padding: var(--space-sm) var(--space-md) var(--space-md);
        }

        .chat-list {
            display: flex;
            flex-direction: column;
            gap: 8px;
        }

        .chat-msg {
            max-width: 80%;
            padding: 8px 12px;
            border-radius: 14px;
            overflow-wrap: anywhere;
        }

        .chat-msg.q {
            align-self: flex-start;
            margin-top: 6px;
            background: rgba(110, 168, 255, 0.08);
            border: 1px solid rgba(110, 168, 255, 0.2);
            border-bottom-left-radius: 4px;
            color: var(--text-secondary);
            font-size: 0.86em;
        }

        .chat-msg.a {
            align-self: flex-end;
            background: linear-gradient(135deg, rgba(124, 108, 255, 0.16), rgba(91, 140, 255, 0.1));
            border: 1px solid rgba(124, 108, 255, 0.32);
            border-bottom-right-radius: 4px;
        }

        .chat-msg.a.live {
            border-color: rgba(124, 108, 255, 0.65);
            box-shadow: 0 0 0 3px rgba(124, 108, 255, 0.12);
        }

        .chat-msg.a > :first-child {
            margin-top: 0;
        }

        .chat-msg.a > :last-child {
            margin-bottom: 0;
        }

        .chat-who {
            font-size: 10px;
            font-weight: 600;
            letter-spacing: 0.5px;
            text-transform: uppercase;
            color: var(--c-blue);
            margin-bottom: 2px;
        }

        .chat-wait {
            color: var(--text-muted);
            font-style: italic;
        }

        .chat-empty {
            height: 100%;
            display: flex;
            align-items: center;
            justify-content: center;
            color: var(--text-muted);
            font-size: var(--font-size-sm);
        }

        .response-container * {
            user-select: text;
            cursor: text;
        }

        .response-container a {
            cursor: pointer;
        }

        .response-container [data-word] {
            display: inline-block;
        }

        /* ── Markdown ── */

        .response-container h1,
        .response-container h2,
        .response-container h3,
        .response-container h4,
        .response-container h5,
        .response-container h6 {
            margin: 1em 0 0.5em 0;
            color: var(--text-primary);
            font-weight: var(--font-weight-semibold);
        }

        .response-container h1 {
            font-size: 1.5em;
        }
        .response-container h2 {
            font-size: 1.3em;
        }
        .response-container h3 {
            font-size: 1.15em;
        }
        .response-container h4 {
            font-size: 1.05em;
        }
        .response-container h5,
        .response-container h6 {
            font-size: 1em;
        }

        .response-container p {
            margin: 0.6em 0;
            color: var(--text-primary);
        }

        .response-container ul,
        .response-container ol {
            margin: 0.6em 0;
            padding-left: 1.5em;
            color: var(--text-primary);
        }

        .response-container li {
            margin: 0.3em 0;
        }

        .response-container blockquote {
            margin: 0.8em 0;
            padding: 0.5em 1em;
            border-left: 2px solid var(--border-strong);
            background: var(--bg-surface);
            border-radius: 0 var(--radius-sm) var(--radius-sm) 0;
        }

        .response-container code {
            background: var(--bg-elevated);
            padding: 0.15em 0.4em;
            border-radius: var(--radius-sm);
            font-family: var(--font-mono);
            font-size: 0.85em;
        }

        .response-container pre {
            background: var(--bg-surface);
            border: 1px solid var(--border);
            border-radius: var(--radius-md);
            padding: var(--space-md);
            overflow-x: auto;
            margin: 0.8em 0;
        }

        .response-container pre code {
            background: none;
            padding: 0;
        }

        .response-container a {
            color: var(--accent);
            text-decoration: underline;
            text-underline-offset: 2px;
        }

        .response-container strong,
        .response-container b {
            font-weight: var(--font-weight-semibold);
        }

        .response-container hr {
            border: none;
            border-top: 1px solid var(--border);
            margin: 1.5em 0;
        }

        .response-container table {
            border-collapse: collapse;
            width: 100%;
            margin: 0.8em 0;
        }

        .response-container th,
        .response-container td {
            border: 1px solid var(--border);
            padding: var(--space-sm);
            text-align: left;
        }

        .response-container th {
            background: var(--bg-surface);
            font-weight: var(--font-weight-semibold);
        }

        .response-container::-webkit-scrollbar {
            width: 6px;
        }

        .response-container::-webkit-scrollbar-track {
            background: transparent;
        }

        .response-container::-webkit-scrollbar-thumb {
            background: var(--border-strong);
            border-radius: 3px;
        }

        .response-container::-webkit-scrollbar-thumb:hover {
            background: #444444;
        }

        /* ── Response navigation strip ── */

        .response-nav {
            display: flex;
            align-items: center;
            justify-content: center;
            gap: var(--space-sm);
            padding: var(--space-xs) var(--space-md);
            border-top: 1px solid var(--border);
            background: var(--bg-app);
        }

        .nav-btn {
            background: none;
            border: none;
            color: var(--text-muted);
            cursor: pointer;
            padding: var(--space-xs);
            border-radius: var(--radius-sm);
            display: flex;
            align-items: center;
            justify-content: center;
            transition: color var(--transition);
        }

        .nav-btn:hover:not(:disabled) {
            color: var(--text-primary);
        }

        .nav-btn:disabled {
            opacity: 0.25;
            cursor: default;
        }

        .nav-btn svg {
            width: 14px;
            height: 14px;
        }

        .response-counter {
            font-size: var(--font-size-xs);
            color: var(--text-muted);
            font-family: var(--font-mono);
            min-width: 40px;
            text-align: center;
        }

        /* ── Bottom input bar ── */

        .input-bar {
            display: flex;
            align-items: center;
            gap: var(--space-sm);
            padding: var(--space-md);
            background: var(--bg-app);
        }

        .input-bar-inner {
            display: flex;
            align-items: center;
            flex: 1;
            background: var(--bg-elevated);
            border: 1px solid var(--border);
            border-radius: 100px;
            padding: 0 var(--space-md);
            height: 32px;
            transition: border-color var(--transition);
        }

        .input-bar-inner:focus-within {
            border-color: var(--accent);
        }

        .input-bar-inner input {
            flex: 1;
            background: none;
            color: var(--text-primary);
            border: none;
            padding: 0;
            font-size: var(--font-size-sm);
            font-family: var(--font);
            height: 100%;
            outline: none;
        }

        .input-bar-inner input::placeholder {
            color: var(--text-muted);
        }

        .analyze-btn {
            position: relative;
            background: var(--bg-elevated);
            border: 1px solid var(--border);
            color: var(--text-primary);
            cursor: pointer;
            font-size: var(--font-size-xs);
            font-family: var(--font-mono);
            white-space: nowrap;
            padding: var(--space-xs) var(--space-md);
            border-radius: 100px;
            height: 32px;
            display: flex;
            align-items: center;
            gap: 4px;
            transition:
                border-color 0.4s ease,
                background var(--transition);
            flex-shrink: 0;
            overflow: hidden;
        }

        .analyze-btn:hover:not(.analyzing) {
            border-color: var(--accent);
            background: var(--bg-surface);
        }

        .analyze-btn.analyzing {
            cursor: default;
            border-color: transparent;
        }

        .analyze-btn-content {
            display: flex;
            align-items: center;
            gap: 4px;
            transition: opacity 0.4s ease;
            z-index: 1;
            position: relative;
        }

        .analyze-btn.analyzing .analyze-btn-content {
            opacity: 0;
        }

        .analyze-canvas {
            position: absolute;
            inset: -1px;
            width: calc(100% + 2px);
            height: calc(100% + 2px);
            pointer-events: none;
        }

        /* ── Live transcript strip ── */

        .transcript-strip {
            padding: 4px var(--space-md);
            font-size: var(--font-size-xs);
            color: var(--text-muted);
            border-top: 1px solid var(--border);
            max-height: 54px;
            overflow: hidden;
            cursor: pointer;
            line-height: 1.45;
        }

        .transcript-strip.expanded {
            max-height: 180px;
            overflow-y: auto;
        }

        .transcript-line {
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
        }

        .transcript-strip.expanded .transcript-line {
            white-space: normal;
        }

        .speaker {
            font-family: var(--font-mono);
            margin-right: 4px;
        }

        .speaker.them {
            color: var(--accent);
        }

        .speaker.you {
            color: var(--text-secondary);
        }

        /* ── Quick actions ── */

        .quick-actions {
            display: flex;
            gap: 6px;
            padding: 4px var(--space-md) 0;
            flex-wrap: wrap;
        }

        .chip {
            background: var(--bg-elevated);
            border: 1px solid var(--border);
            color: var(--text-secondary);
            font-size: var(--font-size-xs);
            font-family: var(--font-mono);
            border-radius: 100px;
            padding: 2px 10px;
            height: 22px;
            cursor: pointer;
        }

        .chip:hover {
            border-color: var(--accent);
            color: var(--text-primary);
        }

        .chip.primary {
            color: var(--text-primary);
            border-color: var(--accent);
        }

        .chip.recording {
            border-color: var(--danger, #ef4444);
            color: var(--danger, #ef4444);
        }

        .chip.on {
            color: var(--text-primary);
            border-color: var(--accent);
            background: var(--bg-elevated);
        }

        .latency {
            font-size: 10px;
            color: var(--text-muted);
            padding: 0 var(--space-md, 12px) 2px;
            opacity: 0.8;
        }

        .requests {
            margin: 0 var(--space-md, 12px) 4px;
            border: 1px solid var(--border);
            border-radius: var(--radius-sm, 6px);
            max-height: 150px;
            overflow-y: auto;
            font-size: 11px;
        }

        .request-row {
            display: flex;
            align-items: center;
            gap: 6px;
            padding: 4px 8px;
            border-bottom: 1px solid var(--border);
            cursor: pointer;
        }

        .request-row:last-child {
            border-bottom: none;
        }

        .request-row.viewing {
            background: var(--bg-elevated);
        }

        .request-q {
            flex: 1;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
            color: var(--text-secondary);
        }

        .request-row.followup .request-q {
            padding-left: 12px;
        }

        .state {
            font-size: 9px;
            text-transform: uppercase;
            letter-spacing: 0.4px;
            padding: 1px 5px;
            border-radius: 999px;
            border: 1px solid var(--border);
            color: var(--text-muted);
            white-space: nowrap;
        }

        .state.generating {
            color: var(--accent);
            border-color: var(--accent);
        }

        .state.answered {
            color: var(--success, #22c55e);
            border-color: var(--success, #22c55e);
        }

        .state.to_answer,
        .state.incomplete {
            color: var(--warning, #f59e0b);
            border-color: var(--warning, #f59e0b);
        }

        .mini-btn {
            font-size: 10px;
            padding: 1px 6px;
            border: 1px solid var(--border);
            border-radius: var(--radius-sm, 6px);
            background: transparent;
            color: var(--text-secondary);
            cursor: pointer;
        }

        .followup-row {
            display: flex;
            flex-wrap: wrap;
            gap: 4px;
            padding: 0 var(--space-md, 12px) 4px;
        }

        .followup-row input {
            flex: 1;
            min-width: 140px;
            font-size: 11px;
            padding: 3px 8px;
            background: var(--bg-surface);
            color: var(--text-primary);
            border: 1px solid var(--border);
            border-radius: var(--radius-sm, 6px);
        }

        .notepad {
            margin: 0 var(--space-md, 12px) 4px;
        }

        .notepad textarea {
            width: 100%;
            box-sizing: border-box;
            min-height: 70px;
            resize: vertical;
            font-size: 12px;
            background: var(--bg-surface);
            color: var(--text-primary);
            border: 1px solid var(--border);
            border-radius: var(--radius-sm, 6px);
            padding: 6px 8px;
        }

        .attachments {
            display: flex;
            gap: 6px;
            padding: 0 var(--space-md, 12px) 4px;
        }

        .thumb {
            position: relative;
            width: 54px;
            height: 34px;
            border-radius: 4px;
            border: 1px solid var(--border);
            background-size: cover;
            background-position: center;
        }

        .thumb button {
            position: absolute;
            top: -6px;
            right: -6px;
            width: 16px;
            height: 16px;
            border-radius: 50%;
            border: none;
            font-size: 10px;
            line-height: 16px;
            padding: 0;
            cursor: pointer;
            background: var(--bg-elevated);
            color: var(--text-primary);
        }

        .skill-menu {
            margin: 0 var(--space-md, 12px) 4px;
            border: 1px solid var(--border);
            border-radius: var(--radius-sm, 6px);
            background: var(--bg-elevated);
            font-size: 11px;
        }

        .skill-item {
            padding: 4px 8px;
            cursor: pointer;
            color: var(--text-secondary);
        }

        .skill-item:hover,
        .skill-item.active {
            background: var(--bg-hover);
            color: var(--text-primary);
        }

        .mermaid-diagram {
            background: #fff;
            border-radius: 6px;
            padding: 8px;
            overflow-x: auto;
            text-align: center;
        }

        .mermaid-diagram,
        .mermaid-diagram * {
            color: #1f2328 !important;
        }

        .mermaid-diagram svg {
            max-width: 100%;
            height: auto;
        }

        /* ── Polish ── */

        .chip {
            font-family: var(--font);
            font-size: 12px;
            font-weight: var(--font-weight-medium);
            height: 28px;
            padding: 0 12px;
            display: inline-flex;
            align-items: center;
            gap: 5px;
            border-color: rgba(255, 255, 255, 0.08);
            background: rgba(255, 255, 255, 0.04);
            transition:
                background var(--transition),
                border-color var(--transition),
                color var(--transition),
                transform 80ms ease;
        }

        .chip:hover {
            border-color: rgba(255, 255, 255, 0.2);
            background: rgba(255, 255, 255, 0.08);
        }

        .chip:active {
            transform: translateY(1px);
        }

        .chip:focus-visible {
            outline: 2px solid var(--accent);
            outline-offset: 2px;
        }

        .chip.primary,
        .chip.on {
            background: rgba(255, 255, 255, 0.12);
            border-color: rgba(255, 255, 255, 0.28);
            color: var(--text-primary);
        }

        .chip.recording {
            background: rgba(239, 68, 68, 0.12);
        }

        .input-bar {
            padding: 10px var(--space-md) 14px;
            gap: 8px;
        }

        .input-bar-inner {
            height: 40px;
            border-color: rgba(255, 255, 255, 0.1);
            padding: 0 16px;
        }

        .input-bar-inner:focus-within {
            border-color: rgba(255, 255, 255, 0.35);
            box-shadow: 0 0 0 3px rgba(255, 255, 255, 0.06);
        }

        .input-bar-inner input {
            font-size: var(--font-size-base);
        }

        .analyze-btn {
            height: 40px;
            border-radius: 100px;
            padding: 0 18px;
            font-family: var(--font);
            font-size: 12.5px;
            font-weight: var(--font-weight-semibold);
            transition:
                border-color var(--transition),
                transform 80ms ease;
        }

        .analyze-btn:hover {
            border-color: rgba(255, 255, 255, 0.3);
        }

        .analyze-btn:active {
            transform: translateY(1px);
        }

        .followup-row {
            gap: 6px;
            padding-bottom: 6px;
        }

        .followup-row input {
            height: 28px;
            font-size: 12px;
            padding: 0 12px;
            border-radius: 100px;
        }
    `;

    static properties = {
        responses: { type: Array },
        currentResponseIndex: { type: Number },
        selectedProfile: { type: String },
        onSendText: { type: Function },
        shouldAnimateResponse: { type: Boolean },
        transcript: { type: Array },
        providerMode: { type: String },
        pushToTalkActive: { type: Boolean },
        isAnalyzing: { type: Boolean, state: true },
        _transcriptExpanded: { state: true },
        _translateLanguage: { state: true },
        _requests: { state: true },
        _showRequests: { state: true },
        _chatView: { state: true },
        _viewRequestId: { state: true },
        _paused: { state: true },
        _nudge: { state: true },
        _latency: { state: true },
        _attachments: { state: true },
        _skills: { state: true },
        _skillQuery: { state: true },
        _customButtons: { state: true },
        _showNotepad: { state: true },
        _showMore: { state: true },
    };

    constructor() {
        super();
        this._requests = [];
        this._showRequests = false;
        // Chat view (questions left, answers right) is the default in Fast mode; the choice is remembered
        // (new key: the old single "Chat" chip was easy to switch off by accident)
        this._chatView = localStorage.getItem('cd.view') !== 'single';
        this._viewRequestId = null;
        this._paused = false;
        this._latency = null;
        this._attachments = [];
        this._skills = [];
        this._skillQuery = null;
        this._customButtons = [];
        this._showNotepad = false;
        this._showMore = false;
        this._notepad = '';
        this.transcript = [];
        this.providerMode = 'fast';
        this.pushToTalkActive = false;
        this._transcriptExpanded = false;
        this._translateLanguage = '';
        this._useTranscript = true;
        cheatingDaddy.storage
            .getPreferences()
            .then(prefs => {
                this._translateLanguage = prefs.translateLanguage || '';
                this._useTranscript = prefs.useTranscriptInAsk !== false;
                this._customButtons = Array.isArray(prefs.customButtons) ? prefs.customButtons.filter(b => b && b.label && b.prompt) : [];
            })
            .catch(() => {});
        this.responses = [];
        this.currentResponseIndex = -1;
        this.selectedProfile = 'interview';
        this.onSendText = () => {};
        this.isAnalyzing = false;
        this._animFrame = null;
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
        };
    }

    getCurrentResponse() {
        if (this._viewRequestId) {
            const request = this._requests.find(r => r.id === this._viewRequestId);
            if (request) return request.answer || `_${request.state === 'generating' ? 'Answering' : 'Waiting'}: ${request.question}_`;
        }
        const profileNames = this.getProfileNames();
        return this.responses.length > 0 && this.currentResponseIndex >= 0
            ? this.responses[this.currentResponseIndex]
            : `Listening to your ${profileNames[this.selectedProfile] || 'session'}...`;
    }

    renderMarkdown(content) {
        if (typeof window !== 'undefined' && window.marked) {
            try {
                window.marked.setOptions({
                    breaks: true,
                    gfm: true,
                    sanitize: false,
                });
                let rendered = this.sanitizeHtml(window.marked.parse(content));
                rendered = this.wrapWordsInSpans(rendered);
                return rendered;
            } catch (error) {
                console.warn('Error parsing markdown:', error);
                return content;
            }
        }
        return content;
    }

    // Model output is shown as HTML in a window with Node access, so drop anything that can run code
    sanitizeHtml(raw) {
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
        return doc.body.innerHTML;
    }

    // Mermaid (5 MB) loads only the first time an answer contains a diagram
    loadMermaid() {
        if (window.mermaid) return Promise.resolve(window.mermaid);
        if (!this.constructor._mermaidLoading) {
            this.constructor._mermaidLoading = new Promise((resolve, reject) => {
                const script = document.createElement('script');
                script.src = 'assets/mermaid-12.3.0.min.js';
                script.onload = () => {
                    window.mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', theme: 'neutral', flowchart: { htmlLabels: false } });
                    resolve(window.mermaid);
                };
                script.onerror = reject;
                document.head.appendChild(script);
            });
        }
        return this.constructor._mermaidLoading;
    }

    renderDiagrams(container) {
        const blocks = container.querySelectorAll('pre code.language-mermaid');
        if (!blocks.length) return;
        clearTimeout(this._diagramTimer);
        // Wait for streaming to settle so partial diagrams are not parsed
        this._diagramTimer = setTimeout(async () => {
            try {
                const mermaid = await this.loadMermaid();
                for (const code of container.querySelectorAll('pre code.language-mermaid')) {
                    const source = code.textContent;
                    const pre = code.closest('pre');
                    try {
                        const { svg } = await mermaid.render(`mmd${Date.now()}${Math.floor(Math.random() * 1e6)}`, source);
                        const div = document.createElement('div');
                        div.className = 'mermaid-diagram';
                        div.innerHTML = svg;
                        pre.replaceWith(div);
                    } catch (error) {
                        console.warn('Diagram did not parse:', error.message);
                    }
                }
            } catch (error) {
                console.warn('Mermaid failed to load:', error);
            }
        }, 600);
    }

    wrapWordsInSpans(html) {
        const parser = new DOMParser();
        const doc = parser.parseFromString(html, 'text/html');
        const tagsToSkip = ['PRE', 'svg'];

        function wrap(node) {
            if (node.nodeType === Node.TEXT_NODE && node.textContent.trim() && !tagsToSkip.includes(node.parentNode.tagName)) {
                const words = node.textContent.split(/(\s+)/);
                const frag = document.createDocumentFragment();
                words.forEach(word => {
                    if (word.trim()) {
                        const span = document.createElement('span');
                        span.setAttribute('data-word', '');
                        span.textContent = word;
                        frag.appendChild(span);
                    } else {
                        frag.appendChild(document.createTextNode(word));
                    }
                });
                node.parentNode.replaceChild(frag, node);
            } else if (node.nodeType === Node.ELEMENT_NODE && !tagsToSkip.includes(node.tagName)) {
                Array.from(node.childNodes).forEach(wrap);
            }
        }
        Array.from(doc.body.childNodes).forEach(wrap);
        return doc.body.innerHTML;
    }

    navigateToPreviousResponse() {
        if (this.currentResponseIndex > 0) {
            this.currentResponseIndex--;
            this.dispatchEvent(
                new CustomEvent('response-index-changed', {
                    detail: { index: this.currentResponseIndex },
                })
            );
            this.requestUpdate();
        }
    }

    navigateToNextResponse() {
        if (this.currentResponseIndex < this.responses.length - 1) {
            this.currentResponseIndex++;
            this.dispatchEvent(
                new CustomEvent('response-index-changed', {
                    detail: { index: this.currentResponseIndex },
                })
            );
            this.requestUpdate();
        }
    }

    scrollResponseUp() {
        const container = this.shadowRoot.querySelector('.response-container');
        if (container) {
            const scrollAmount = container.clientHeight * 0.3;
            container.scrollTop = Math.max(0, container.scrollTop - scrollAmount);
        }
    }

    scrollResponseDown() {
        const container = this.shadowRoot.querySelector('.response-container');
        if (container) {
            const scrollAmount = container.clientHeight * 0.3;
            container.scrollTop = Math.min(container.scrollHeight - container.clientHeight, container.scrollTop + scrollAmount);
        }
    }

    connectedCallback() {
        super.connectedCallback();

        if (window.require) {
            const { ipcRenderer } = window.require('electron');

            this.handlePreviousResponse = () => this.navigateToPreviousResponse();
            this.handleNextResponse = () => this.navigateToNextResponse();
            this.handleScrollUp = () => this.scrollResponseUp();
            this.handleScrollDown = () => this.scrollResponseDown();

            ipcRenderer.on('navigate-previous-response', this.handlePreviousResponse);
            ipcRenderer.on('navigate-next-response', this.handleNextResponse);
            ipcRenderer.on('scroll-response-up', this.handleScrollUp);
            ipcRenderer.on('scroll-response-down', this.handleScrollDown);
        }

        const api = window.cheatingDaddy?.api;
        if (api) {
            this._unsubs = [
                api.on('request-update', request => {
                    const index = this._requests.findIndex(r => r.id === request.id);
                    const list = [...this._requests];
                    if (index === -1) list.push(request);
                    else list[index] = request;
                    this._requests = list;
                    if (this._viewRequestId === request.id) this.updateResponseContent();
                }),
                api.on('request-removed', id => {
                    this._requests = this._requests.filter(r => r.id !== id);
                    if (this._viewRequestId === id) this._viewRequestId = null;
                }),
                api.on('requests-reset', () => {
                    this._requests = [];
                    this._viewRequestId = null;
                    this._latency = null;
                    this._paused = false;
                    this._notepad = '';
                }),
                api.on('pause-state', paused => (this._paused = !!paused)),
                api.on('coach-nudge', nudge => {
                    this._nudge = nudge;
                    clearTimeout(this._nudgeTimer);
                    this._nudgeTimer = setTimeout(() => (this._nudge = null), 25000);
                }),
                api.on('latency-trace', trace => (this._latency = trace)),
            ];
            api.invoke('fast-get-requests')
                .then(result => {
                    if (Array.isArray(result?.data)) this._requests = result.data;
                    else if (Array.isArray(result)) this._requests = result;
                })
                .catch(() => {});
            api.invoke('skills:list')
                .then(result => (this._skills = result.success ? result.data : []))
                .catch(() => {});
        }
    }

    disconnectedCallback() {
        super.disconnectedCallback();
        this._stopWaveformAnimation();
        (this._unsubs || []).forEach(off => off());
        this._unsubs = [];
        if (this._notepadTimer) {
            clearTimeout(this._notepadTimer);
            window.cheatingDaddy?.api.invoke('session:save-notepad', this._notepad).catch(() => {});
        }

        if (window.require) {
            const { ipcRenderer } = window.require('electron');
            if (this.handlePreviousResponse) ipcRenderer.removeListener('navigate-previous-response', this.handlePreviousResponse);
            if (this.handleNextResponse) ipcRenderer.removeListener('navigate-next-response', this.handleNextResponse);
            if (this.handleScrollUp) ipcRenderer.removeListener('scroll-response-up', this.handleScrollUp);
            if (this.handleScrollDown) ipcRenderer.removeListener('scroll-response-down', this.handleScrollDown);
        }
    }

    get isFast() {
        return this.providerMode === 'fast';
    }

    async handleSendText() {
        const textInput = this.shadowRoot.querySelector('#textInput');
        const message = textInput?.value.trim() || '';
        if (!message && !this._attachments.length) return;
        textInput.value = '';
        this._skillQuery = null;
        if (this.isFast && this._attachments.length) {
            const images = this._attachments;
            this._attachments = [];
            const result = await cheatingDaddy.api.invoke('fast-ask', { text: message, images, useTranscript: this._useTranscript });
            if (!result.success) cheatingDaddy.setStatus('Error: ' + result.error);
            this._viewRequestId = null;
            return;
        }
        this._viewRequestId = null;
        await this.onSendText(message);
    }

    filteredSkills() {
        if (this._skillQuery === null) return [];
        return this._skills.filter(s => s.name.startsWith(this._skillQuery)).slice(0, 6);
    }

    handleTextInput(e) {
        const match = this.isFast ? /^\/([a-z0-9-]*)$/.exec(e.target.value) : null;
        this._skillQuery = match ? match[1] : null;
        this._skillIndex = 0;
    }

    pickSkill(skill) {
        const input = this.shadowRoot.querySelector('#textInput');
        input.value = `/${skill.name} `;
        this._skillQuery = null;
        input.focus();
    }

    handleTextKeydown(e) {
        const skills = this.filteredSkills();
        if (skills.length && (e.key === 'Tab' || (e.key === 'Enter' && !e.target.value.includes(' ')))) {
            e.preventDefault();
            this.pickSkill(skills[Math.min(this._skillIndex || 0, skills.length - 1)]);
            return;
        }
        if (skills.length && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
            e.preventDefault();
            this._skillIndex = ((this._skillIndex || 0) + (e.key === 'ArrowDown' ? 1 : skills.length - 1)) % skills.length;
            this.requestUpdate();
            return;
        }
        if (e.key === 'Escape') this._skillQuery = null;
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            this.handleSendText();
        }
    }

    addAttachment(base64) {
        if (!base64) return;
        if (this._attachments.length >= 6) return cheatingDaddy.setStatus('Up to 6 images per question');
        this._attachments = [...this._attachments, base64];
    }

    // Whether typed questions include the live call transcript (saved, and read by the engine)
    async toggleUseTranscript() {
        this._useTranscript = !this._useTranscript;
        this.requestUpdate();
        await cheatingDaddy.storage.updatePreference('useTranscriptInAsk', this._useTranscript);
    }

    async attachScreen() {
        const data = await cheatingDaddy.grabScreenshot();
        if (!data) return cheatingDaddy.setStatus('Screen capture not ready');
        this.addAttachment(data);
    }

    // Images pasted or dropped are re-encoded as JPEG, max 1600 px wide
    readImageFile(file) {
        if (!file || !file.type.startsWith('image/') || file.size > 15 * 1024 * 1024) return;
        const url = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => {
            const scale = Math.min(1, 1600 / img.width);
            const canvas = document.createElement('canvas');
            canvas.width = Math.round(img.width * scale);
            canvas.height = Math.round(img.height * scale);
            canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
            URL.revokeObjectURL(url);
            this.addAttachment(canvas.toDataURL('image/jpeg', 0.8).split(',')[1]);
        };
        img.src = url;
    }

    handlePaste(e) {
        if (!this.isFast) return;
        for (const item of e.clipboardData?.items || []) {
            if (item.kind === 'file' && item.type.startsWith('image/')) {
                e.preventDefault();
                this.readImageFile(item.getAsFile());
            }
        }
    }

    handleDrop(e) {
        if (!this.isFast) return;
        e.preventDefault();
        for (const file of e.dataTransfer?.files || []) this.readImageFile(file);
    }

    async runAction(kind, instruction) {
        this._viewRequestId = null;
        const result = await cheatingDaddy.api.invoke('fast-action', { kind, instruction });
        if (!result.success) cheatingDaddy.setStatus('Error: ' + result.error);
    }

    async togglePause() {
        const result = await cheatingDaddy.api.invoke('fast-pause', !this._paused);
        if (result.success) this._paused = result.paused;
    }

    async answerRequest(id, e) {
        e?.stopPropagation();
        this._viewRequestId = id;
        const result = await cheatingDaddy.api.invoke('fast-answer-request', id);
        if (!result.success) cheatingDaddy.setStatus(result.error);
    }

    async sendFollowUp(parentId, text) {
        const value = (text || '').trim();
        if (!parentId || !value) return;
        const result = await cheatingDaddy.api.invoke('fast-followup', { parentId, text: value });
        if (result.success) this._viewRequestId = result.requestId || null;
        else cheatingDaddy.setStatus(result.error);
    }

    handleNotepadInput(e) {
        this._notepad = e.target.value;
        clearTimeout(this._notepadTimer);
        this._notepadTimer = setTimeout(() => {
            this._notepadTimer = null;
            cheatingDaddy.api.invoke('session:save-notepad', this._notepad).catch(() => {});
        }, 800);
    }

    // The request whose follow-ups are offered: the one being viewed, else the latest answered one
    focusRequest() {
        if (this._viewRequestId) return this._requests.find(r => r.id === this._viewRequestId);
        return [...this._requests].reverse().find(r => r.state === 'answered' && r.kind !== 'vision');
    }

    async handleScreenAnswer() {
        if (this.isAnalyzing) return;
        if (window.captureManualScreenshot) {
            this.isAnalyzing = true;
            this._responseCountWhenStarted = this.responses.length;
            window.captureManualScreenshot();
        }
    }

    _startWaveformAnimation() {
        const canvas = this.shadowRoot.querySelector('.analyze-canvas');
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        const dpr = window.devicePixelRatio || 1;

        const rect = canvas.getBoundingClientRect();
        canvas.width = rect.width * dpr;
        canvas.height = rect.height * dpr;
        ctx.scale(dpr, dpr);

        const dangerColor = getComputedStyle(this).getPropertyValue('--danger').trim() || '#EF4444';
        const startTime = performance.now();
        const FADE_IN = 0.5; // seconds
        const PARTICLE_SPREAD = 4; // px inward from border
        const PARTICLE_COUNT = 250;

        // Pill perimeter helpers
        const w = rect.width;
        const h = rect.height;
        const r = h / 2; // pill radius = half height
        const straightLen = w - 2 * r;
        const arcLen = Math.PI * r;
        const perimeter = 2 * straightLen + 2 * arcLen;

        // Given a distance along the perimeter, return {x, y, nx, ny} (position + inward normal)
        const pointOnPerimeter = d => {
            d = ((d % perimeter) + perimeter) % perimeter;
            // Top straight: left to right
            if (d < straightLen) {
                return { x: r + d, y: 0, nx: 0, ny: 1 };
            }
            d -= straightLen;
            // Right arc
            if (d < arcLen) {
                const angle = -Math.PI / 2 + (d / arcLen) * Math.PI;
                return {
                    x: w - r + Math.cos(angle) * r,
                    y: r + Math.sin(angle) * r,
                    nx: -Math.cos(angle),
                    ny: -Math.sin(angle),
                };
            }
            d -= arcLen;
            // Bottom straight: right to left
            if (d < straightLen) {
                return { x: w - r - d, y: h, nx: 0, ny: -1 };
            }
            d -= straightLen;
            // Left arc
            const angle = Math.PI / 2 + (d / arcLen) * Math.PI;
            return {
                x: r + Math.cos(angle) * r,
                y: r + Math.sin(angle) * r,
                nx: -Math.cos(angle),
                ny: -Math.sin(angle),
            };
        };

        // Pre-seed random offsets for stable particles
        const seeds = [];
        for (let i = 0; i < PARTICLE_COUNT; i++) {
            seeds.push({ pos: Math.random(), drift: Math.random(), depthSeed: Math.random() });
        }

        const draw = now => {
            const elapsed = (now - startTime) / 1000;
            const fade = Math.min(1, elapsed / FADE_IN);

            ctx.clearRect(0, 0, w, h);

            // ── Particle border ──
            ctx.fillStyle = dangerColor;
            for (let i = 0; i < PARTICLE_COUNT; i++) {
                const s = seeds[i];
                const along = (s.pos + s.drift * elapsed * 0.03) * perimeter;
                const depth = s.depthSeed * PARTICLE_SPREAD;
                const density = 1 - depth / PARTICLE_SPREAD;

                if (Math.random() > density) continue;

                const p = pointOnPerimeter(along);
                const px = p.x + p.nx * depth;
                const py = p.y + p.ny * depth;
                const size = 0.8 + density * 0.6;

                ctx.globalAlpha = fade * density * 0.85;
                ctx.beginPath();
                ctx.arc(px, py, size, 0, Math.PI * 2);
                ctx.fill();
            }

            // ── Waveform ──
            const midY = h / 2;
            const waves = [
                { freq: 3, amp: 0.35, speed: 2.5, opacity: 0.9, width: 1.8 },
                { freq: 5, amp: 0.2, speed: 3.5, opacity: 0.5, width: 1.2 },
                { freq: 7, amp: 0.12, speed: 5, opacity: 0.3, width: 0.8 },
            ];

            for (const wave of waves) {
                ctx.beginPath();
                ctx.strokeStyle = dangerColor;
                ctx.globalAlpha = wave.opacity * fade;
                ctx.lineWidth = wave.width;
                ctx.lineCap = 'round';
                ctx.lineJoin = 'round';

                for (let x = 0; x <= w; x++) {
                    const norm = x / w;
                    const envelope = Math.sin(norm * Math.PI);
                    const y = midY + Math.sin(norm * Math.PI * 2 * wave.freq + elapsed * wave.speed) * (midY * wave.amp) * envelope;
                    if (x === 0) ctx.moveTo(x, y);
                    else ctx.lineTo(x, y);
                }
                ctx.stroke();
            }

            ctx.globalAlpha = 1;
            this._animFrame = requestAnimationFrame(draw);
        };

        this._animFrame = requestAnimationFrame(draw);
    }

    _stopWaveformAnimation() {
        if (this._animFrame) {
            cancelAnimationFrame(this._animFrame);
            this._animFrame = null;
        }
        const canvas = this.shadowRoot.querySelector('.analyze-canvas');
        if (canvas) {
            const ctx = canvas.getContext('2d');
            ctx.clearRect(0, 0, canvas.width, canvas.height);
        }
    }

    scrollToBottom() {
        setTimeout(() => {
            const container = this.shadowRoot.querySelector('.response-container');
            if (container) {
                container.scrollTop = container.scrollHeight;
            }
        }, 0);
    }

    firstUpdated() {
        super.firstUpdated();
        this.updateResponseContent();
    }

    updated(changedProperties) {
        super.updated(changedProperties);
        if (
            changedProperties.has('responses') ||
            changedProperties.has('currentResponseIndex') ||
            changedProperties.has('_viewRequestId') ||
            changedProperties.has('_chatView') ||
            (this._isChat() && changedProperties.has('_requests'))
        ) {
            this.updateResponseContent();
        }
        // Following live: a newly streamed answer takes over the main view
        if (changedProperties.has('responses') && this._viewRequestId) {
            const viewed = this._requests.find(r => r.id === this._viewRequestId);
            if (!viewed || viewed.state === 'answered') this._viewRequestId = null;
        }

        if (changedProperties.has('isAnalyzing')) {
            if (this.isAnalyzing) {
                this._startWaveformAnimation();
            } else {
                this._stopWaveformAnimation();
            }
        }

        if (changedProperties.has('responses') && this.isAnalyzing) {
            if (this.responses.length > this._responseCountWhenStarted) {
                this.isAnalyzing = false;
            }
        }
    }

    _isChat() {
        return this.isFast && this._chatView;
    }

    setChatView(on) {
        this._chatView = on;
        localStorage.setItem('cd.view', on ? 'chat' : 'single');
    }

    _escape(text) {
        return String(text || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
    }

    _renderNudge() {
        const n = this._nudge;
        if (!n) return '';
        return html`<div class="nudge">
            <span class="nudge-icon">💬</span>
            <span class="nudge-text">${n.text}${n.suggestion ? html` Try: <b>${n.suggestion}</b>` : ''}</span>
            <button class="nudge-x" title="Dismiss" @click=${() => (this._nudge = null)}>×</button>
        </div>`;
    }

    _chatHtml() {
        const items = this._requests.filter(r => r.question || r.answer);
        if (!items.length) return '<div class="chat-empty">Questions and answers will appear here as a chat.</div>';
        const waiting = { waiting: 'Queued...', generating: 'Thinking...', incomplete: 'Stopped before the end' };
        return `<div class="chat-list">${items
            .map(r => {
                const who = { typed: 'You', vision: 'Screen', action: 'Follow-up', followup: 'Follow-up' }[r.kind] || 'Them';
                const answer = (r.answer || '').replace(/\s*>>>[^\n]*$/, '').trim();
                let body;
                if (answer) {
                    body = this.renderMarkdown(answer);
                    if (r.unsupported?.length && r.state === 'answered')
                        body += `<div class="chat-check" title="These words are not in your About me, CV or instructions. Check them before you say them.">⚠ Not in your CV: ${this._escape(r.unsupported.join(', '))}</div>`;
                } else if (r.state === 'to_answer') body = `<button class="chip chat-answer" data-answer="${this._escape(r.id)}">Answer</button>`;
                else body = `<span class="chat-wait">${waiting[r.state] || '...'}</span>`;
                return `<div class="chat-msg q"><div class="chat-who">${who}</div>${this._escape(r.question)}</div>
                    <div class="chat-msg a ${r.state === 'generating' ? 'live' : ''}">${body}</div>`;
            })
            .join('')}</div>`;
    }

    updateResponseContent() {
        const container = this.shadowRoot.querySelector('#responseContainer');
        if (container && this._isChat()) {
            // Stay pinned to the newest message unless the user scrolled up to read
            const pinned = container.scrollHeight - container.scrollTop - container.clientHeight < 80 || !container.classList.contains('chat');
            container.classList.add('chat');
            container.innerHTML = this._chatHtml();
            this.renderDiagrams(container);
            if (!container._chatClicks) {
                container._chatClicks = true;
                container.addEventListener('click', e => {
                    const button = e.target.closest?.('[data-answer]');
                    if (button && this._isChat()) this.answerRequest(button.dataset.answer, e);
                });
            }
            if (pinned) {
                container.style.scrollBehavior = 'auto';
                container.scrollTop = container.scrollHeight;
                container.style.scrollBehavior = '';
            }
            return;
        }
        if (container) container.classList.remove('chat');
        if (container) {
            const currentResponse = this.getCurrentResponse();
            const renderedResponse = this.renderMarkdown(currentResponse);
            container.innerHTML = renderedResponse;
            this.renderDiagrams(container);
            if (this.shouldAnimateResponse) {
                this.dispatchEvent(new CustomEvent('response-animation-complete', { bubbles: true, composed: true }));
            }
        }
    }

    _renderTranscript() {
        if (!this.transcript || this.transcript.length === 0) return '';
        const lines = this._transcriptExpanded ? this.transcript.slice(-40) : this.transcript.slice(-2);
        return html`
            <div
                class="transcript-strip ${this._transcriptExpanded ? 'expanded' : ''}"
                title="Click to expand / collapse the live transcript"
                @click=${() => (this._transcriptExpanded = !this._transcriptExpanded)}
            >
                ${lines.map(
                    entry =>
                        html`<div class="transcript-line">
                            <span class="speaker ${entry.speaker}">${entry.speaker === 'you' ? 'You' : 'Them'}:</span>${entry.text}
                        </div>`
                )}
            </div>
        `;
    }

    _renderQuickActions() {
        const isFast = this.providerMode === 'fast';
        const hasAnswer = this.responses.length > 0;
        const transform = kind => () => cheatingDaddy.transformLastResponse(kind);
        return html`
            <div class="quick-actions">
                ${isFast ? html`<button class="chip primary" title="Answer what was just said (Ctrl+Alt+Enter)" @click=${() => cheatingDaddy.answerNow()}>Answer</button>` : ''}
                ${
                    hasAnswer
                        ? html`
                              <button class="chip" @click=${transform('shorter')}>Shorter</button>
                              <button class="chip" @click=${transform('longer')}>Longer</button>
                              <button class="chip" @click=${transform('simpler')}>Simpler</button>
                              <button class="chip" @click=${transform('followups')}>Follow-ups</button>
                              ${this._translateLanguage ? html`<button class="chip" @click=${transform('translate')}>→ ${this._translateLanguage}</button>` : ''}
                          `
                        : ''
                }
                <button
                    class="chip"
                    title="Select a screen region to analyze (Ctrl+Shift+Enter)"
                    @click=${() => cheatingDaddy.captureRegionScreenshot()}
                >
                    Region
                </button>
                ${
                    isFast
                        ? html`<button
                              class="chip ${this.pushToTalkActive ? 'recording' : ''}"
                              title="Ask by voice: press to record, press again to send (Ctrl+Shift+Space)"
                              @click=${() => cheatingDaddy.togglePushToTalk()}
                          >
                              ${this.pushToTalkActive ? '● Stop & ask' : 'Ask by voice'}
                          </button>`
                        : ''
                }
                ${
                    isFast
                        ? html`
                              <button
                                  class="chip ${this._paused ? 'recording' : ''}"
                                  title="Pause automatic answers (transcript keeps running)"
                                  @click=${() => this.togglePause()}
                              >
                                  ${this._paused ? '▶ Resume' : '❚❚ Pause'}
                              </button>
                              <span class="view-switch" title="How answers are shown">
                                  <button class="${this._chatView ? 'on' : ''}" @click=${() => this.setChatView(true)}>Chat</button>
                                  <button class="${this._chatView ? '' : 'on'}" @click=${() => this.setChatView(false)}>Single</button>
                              </span>
                              <button class="chip ${this._showRequests ? 'on' : ''}" @click=${() => (this._showRequests = !this._showRequests)}>
                                  Requests${this._requests.length ? ` (${this._requests.length})` : ''}
                              </button>
                              <button class="chip ${this._showMore ? 'on' : ''}" @click=${() => (this._showMore = !this._showMore)}>Actions</button>
                              <button class="chip ${this._showNotepad ? 'on' : ''}" @click=${() => (this._showNotepad = !this._showNotepad)}>
                                  Notepad
                              </button>
                          `
                        : ''
                }
            </div>
            ${
                isFast && this._showMore
                    ? html`<div class="quick-actions">
                          <button class="chip primary" @click=${() => this.runAction('what_to_answer')}>What should I say?</button>
                          <button class="chip" @click=${() => this.runAction('missed')}>What did I miss?</button>
                          <button class="chip" @click=${() => this.runAction('recap')}>Recap</button>
                          <button class="chip" @click=${() => this.runAction('tldr')}>TL;DR</button>
                          <button class="chip" @click=${() => this.runAction('todos')}>My todos</button>
                          <button class="chip" @click=${() => this.runAction('draw')}>Draw it</button>
                          ${this._customButtons.map(b => html`<button class="chip" title=${b.prompt} @click=${() => this.runAction('custom', b.prompt)}>${b.label}</button>`)}
                      </div>`
                    : ''
            }
        `;
    }

    _renderRequests() {
        if (!this.isFast || !this._showRequests) return '';
        if (!this._requests.length)
            return html`<div class="requests">
                <div class="request-row"><span class="request-q">No requests yet</span></div>
            </div>`;
        const label = { to_answer: 'to answer', waiting: 'queued', generating: 'answering', answered: 'answered', incomplete: 'incomplete' };
        return html`
            <div class="requests">
                <div class="request-row ${this._viewRequestId ? '' : 'viewing'}" @click=${() => (this._viewRequestId = null)}>
                    <span class="state answered">live</span><span class="request-q">Follow live answers</span>
                </div>
                ${[...this._requests].reverse().map(
                    r => html`
                        <div
                            class="request-row ${r.parentId ? 'followup' : ''} ${this._viewRequestId === r.id ? 'viewing' : ''}"
                            @click=${() => (this._viewRequestId = r.id)}
                        >
                            <span class="state ${r.state}">${label[r.state] || r.state}</span>
                            <span class="request-q" title=${r.question}>${r.parentId ? '↳ ' : ''}${r.question}</span>
                            ${
                                r.state === 'to_answer' || r.state === 'incomplete'
                                    ? html`<button class="mini-btn" @click=${e => this.answerRequest(r.id, e)}>Answer</button>`
                                    : r.state === 'answered'
                                      ? html`<button class="mini-btn" title="Answer again" @click=${e => this.answerRequest(r.id, e)}>↻</button>`
                                      : ''
                            }
                        </div>
                    `
                )}
            </div>
        `;
    }

    _renderFollowUps() {
        if (!this.isFast) return '';
        const request = this.focusRequest();
        if (!request || request.state !== 'answered') return '';
        return html`
            <div class="followup-row">
                ${(request.followups || []).slice(0, 3).map(q => html`<button class="chip" @click=${() => this.sendFollowUp(request.id, q)}>${q}</button>`)}
                <input
                    placeholder="Follow up on this answer..."
                    @keydown=${e => {
                        if (e.key === 'Enter') {
                            this.sendFollowUp(request.id, e.target.value);
                            e.target.value = '';
                        }
                    }}
                />
            </div>
        `;
    }

    _renderLatency() {
        const t = this._latency;
        if (!this.isFast || !t || this._viewRequestId) return '';
        const parts = [];
        if (t.sttMs) parts.push(`speech ${t.sttMs} ms`);
        if (t.judgeMs) parts.push(`detect ${t.judgeMs} ms`);
        if (t.firstTokenMs) parts.push(`first word ${t.firstTokenMs} ms`);
        if (t.totalMs) parts.push(`done ${(t.totalMs / 1000).toFixed(1)} s`);
        if (t.provider) parts.push(t.provider);
        return parts.length ? html`<div class="latency">${parts.join(' · ')}</div>` : '';
    }

    _renderComposerExtras() {
        const skills = this.filteredSkills();
        return html`
            ${
                this._showNotepad
                    ? html`<div class="notepad">
                          <textarea
                              placeholder="Your private notes, saved with this session and used for the post-call notes"
                              .value=${this._notepad}
                              @input=${e => this.handleNotepadInput(e)}
                          ></textarea>
                      </div>`
                    : ''
            }
            ${
                skills.length
                    ? html`<div class="skill-menu">
                          ${skills.map(
                              (s, i) =>
                                  html`<div
                                      class="skill-item ${i === (this._skillIndex || 0) ? 'active' : ''}"
                                      @mousedown=${e => (e.preventDefault(), this.pickSkill(s))}
                                  >
                                      /${s.name} <span style="opacity:.6">${s.description}</span>
                                  </div>`
                          )}
                      </div>`
                    : ''
            }
            ${
                this._attachments.length
                    ? html`<div class="attachments">
                          ${this._attachments.map(
                              (data, i) =>
                                  html`<div class="thumb" style="background-image:url(data:image/jpeg;base64,${data})">
                                      <button title="Remove" @click=${() => (this._attachments = this._attachments.filter((_, j) => j !== i))}>
                                          ×
                                      </button>
                                  </div>`
                          )}
                      </div>`
                    : ''
            }
        `;
    }

    render() {
        const hasMultipleResponses = this.responses.length > 1 && !this._isChat();

        return html`
            <div class="response-container" id="responseContainer"></div>

            ${
                hasMultipleResponses
                    ? html`
                          <div class="response-nav">
                              <button
                                  class="nav-btn"
                                  @click=${this.navigateToPreviousResponse}
                                  ?disabled=${this.currentResponseIndex <= 0}
                                  title="Previous response"
                              >
                                  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor">
                                      <path
                                          fill-rule="evenodd"
                                          d="M11.78 5.22a.75.75 0 0 1 0 1.06L8.06 10l3.72 3.72a.75.75 0 1 1-1.06 1.06l-4.25-4.25a.75.75 0 0 1 0-1.06l4.25-4.25a.75.75 0 0 1 1.06 0Z"
                                          clip-rule="evenodd"
                                      />
                                  </svg>
                              </button>
                              <span class="response-counter">${this.currentResponseIndex + 1} of ${this.responses.length}</span>
                              <button
                                  class="nav-btn"
                                  @click=${this.navigateToNextResponse}
                                  ?disabled=${this.currentResponseIndex >= this.responses.length - 1}
                                  title="Next response"
                              >
                                  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor">
                                      <path
                                          fill-rule="evenodd"
                                          d="M8.22 5.22a.75.75 0 0 1 1.06 0l4.25 4.25a.75.75 0 0 1 0 1.06l-4.25 4.25a.75.75 0 0 1-1.06-1.06L11.94 10 8.22 6.28a.75.75 0 0 1 0-1.06Z"
                                          clip-rule="evenodd"
                                      />
                                  </svg>
                              </button>
                          </div>
                      `
                    : ''
            }
            ${this._renderLatency()} ${this._renderFollowUps()} ${this._renderRequests()} ${this._renderTranscript()} ${this._renderQuickActions()}
            ${this._renderComposerExtras()} ${this._renderNudge()}

            <div class="input-bar" @dragover=${e => e.preventDefault()} @drop=${e => this.handleDrop(e)}>
                ${
                    this.isFast
                        ? html`<button class="chip" title="Attach a screenshot to your next question" @click=${() => this.attachScreen()}>
                                  + Screen
                              </button>
                              <button
                                  class="chip ${this._useTranscript ? 'on' : ''}"
                                  title=${
                                      this._useTranscript
                                          ? 'Typed questions include the live call transcript. Click to ask without it.'
                                          : 'Typed questions ignore the call. Click to include the live transcript.'
                                  }
                                  @click=${() => this.toggleUseTranscript()}
                              >
                                  ${this._useTranscript ? '+ Call' : '- Call'}
                              </button>`
                        : ''
                }
                <div class="input-bar-inner">
                    <input
                        type="text"
                        id="textInput"
                        placeholder=${this.isFast ? 'Ask anything, / for skills, paste images...' : 'Type a message...'}
                        @keydown=${this.handleTextKeydown}
                        @input=${this.handleTextInput}
                        @paste=${this.handlePaste}
                    />
                </div>
                <button class="analyze-btn ${this.isAnalyzing ? 'analyzing' : ''}" @click=${this.handleScreenAnswer}>
                    <canvas class="analyze-canvas"></canvas>
                    <span class="analyze-btn-content">
                        <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24">
                            <path
                                fill="none"
                                stroke="currentColor"
                                stroke-linecap="round"
                                stroke-linejoin="round"
                                stroke-width="2"
                                d="M13 3v7h6l-8 11v-7H5z"
                            />
                        </svg>
                        Analyze Screen
                    </span>
                </button>
            </div>
        `;
    }
}

customElements.define('assistant-view', AssistantView);
