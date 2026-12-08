import { html, css, LitElement } from '../../assets/lit-core-2.7.4.min.js';
import { unifiedPageStyles } from './sharedPageStyles.js';

export class CustomizeView extends LitElement {
    static styles = [
        unifiedPageStyles,
        css`
            .danger-surface {
                border-color: var(--danger);
            }

            .warning-callout {
                position: relative;
                margin-top: 4px;
                padding: 8px 12px;
                border: 1px solid var(--danger);
                border-radius: var(--radius-sm);
                color: var(--danger);
                font-size: var(--font-size-xs);
                line-height: 1.4;
                background: rgba(239, 68, 68, 0.06);
            }

            .warning-callout::before {
                content: '';
                position: absolute;
                top: -6px;
                left: 16px;
                width: 10px;
                height: 10px;
                background: var(--bg-surface);
                border-top: 1px solid var(--danger);
                border-left: 1px solid var(--danger);
                transform: rotate(45deg);
            }

            .toggle-row {
                display: flex;
                align-items: center;
                gap: var(--space-sm);
                padding: var(--space-sm);
                border: 1px solid var(--border);
                border-radius: var(--radius-sm);
                background: var(--bg-elevated);
            }

            .toggle-input {
                width: 14px;
                height: 14px;
                accent-color: var(--text-primary);
                cursor: pointer;
            }

            .toggle-label {
                color: var(--text-primary);
                font-size: var(--font-size-sm);
                cursor: pointer;
                user-select: none;
            }

            .slider-wrap {
                display: flex;
                flex-direction: column;
                align-items: stretch;
                gap: var(--space-xs);
            }

            .slider-header {
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: var(--space-sm);
            }

            .slider-value {
                font-family: var(--font-mono);
                font-size: var(--font-size-xs);
                color: var(--text-secondary);
                background: var(--bg-elevated);
                border: 1px solid var(--border);
                border-radius: var(--radius-sm);
                padding: 2px 8px;
            }

            .slider-input {
                -webkit-appearance: none;
                appearance: none;
                width: 100%;
                height: 4px;
                border-radius: 2px;
                background: var(--border);
                outline: none;
                cursor: pointer;
            }

            .slider-input::-webkit-slider-thumb {
                -webkit-appearance: none;
                appearance: none;
                width: 14px;
                height: 14px;
                border-radius: 50%;
                background: var(--text-primary);
                border: none;
            }

            .slider-input::-moz-range-thumb {
                width: 14px;
                height: 14px;
                border-radius: 50%;
                background: var(--text-primary);
                border: none;
            }

            .keybind-row {
                display: flex;
                align-items: center;
                justify-content: space-between;
                padding: var(--space-sm) 0;
                border-bottom: 1px solid var(--border);
            }

            .keybind-row:last-of-type {
                border-bottom: none;
            }

            .keybind-name {
                color: var(--text-secondary);
                font-size: var(--font-size-sm);
            }

            .keybind-input {
                width: 140px;
                text-align: center;
                font-family: var(--font-mono);
                font-size: var(--font-size-xs);
            }

            .danger-button {
                border: 1px solid var(--danger);
                color: var(--danger);
                background: transparent;
                border-radius: var(--radius-sm);
                padding: 9px 12px;
                font-size: var(--font-size-sm);
                cursor: pointer;
                transition: background var(--transition);
            }

            .danger-button:hover {
                background: rgba(241, 76, 76, 0.11);
            }

            .meter-row {
                display: grid;
                grid-template-columns: 90px 1fr 70px;
                align-items: center;
                gap: 10px;
                font-size: var(--font-size-xs);
            }

            .meter {
                height: 8px;
                border-radius: 4px;
                background: var(--bg-elevated, rgba(255, 255, 255, 0.06));
                overflow: hidden;
            }

            .meter > div {
                height: 100%;
                background: var(--accent);
                transition: width 0.1s linear;
            }

            .meter-verdict.good {
                color: var(--success, #3fb950);
            }

            .meter-verdict.bad {
                color: var(--danger);
            }

            .danger-button:disabled {
                opacity: 0.5;
                cursor: not-allowed;
            }

            .status {
                margin-top: var(--space-sm);
                padding: var(--space-sm);
                border-radius: var(--radius-sm);
                border: 1px solid var(--border);
                font-size: var(--font-size-xs);
            }

            .status.success {
                border-color: var(--success);
                color: var(--success);
            }

            .status.error {
                border-color: var(--danger);
                color: var(--danger);
            }
        `,
    ];

    static properties = {
        selectedProfile: { type: String },
        selectedLanguage: { type: String },
        selectedImageQuality: { type: String },
        layoutMode: { type: String },
        keybinds: { type: Object },
        googleSearchEnabled: { type: Boolean },
        backgroundTransparency: { type: Number },
        fontSize: { type: Number },
        theme: { type: String },
        onProfileChange: { type: Function },
        onLanguageChange: { type: Function },
        onImageQualityChange: { type: Function },
        onLayoutModeChange: { type: Function },
        isClearing: { type: Boolean },
        isRestoring: { type: Boolean },
        clearStatusMessage: { type: String },
        clearStatusType: { type: String },
        _windowOpacity: { state: true },
        _displays: { state: true },
        _captureDisplayId: { state: true },
        _audioTest: { state: true },
        _autoDeleteDays: { state: true },
        _usage: { state: true },
        _memoryStatus: { state: true },
    };

    constructor() {
        super();
        this.selectedProfile = 'interview';
        this.selectedLanguage = 'en-US';
        this.selectedImageQuality = 'medium';
        this.layoutMode = 'normal';
        this.keybinds = this.getDefaultKeybinds();
        this.onProfileChange = () => {};
        this.onLanguageChange = () => {};
        this.onImageQualityChange = () => {};
        this.onLayoutModeChange = () => {};
        this.googleSearchEnabled = true;
        this.isClearing = false;
        this.isRestoring = false;
        this.clearStatusMessage = '';
        this.clearStatusType = '';
        this.backgroundTransparency = 0.8;
        this.fontSize = 20;
        this._windowOpacity = 1;
        this._displays = [];
        this._captureDisplayId = '';
        this._audioTest = null;
        this._autoDeleteDays = 'never';
        this._usage = null;
        this._memoryStatus = '';
        this._loadExtraSettings();
        this.audioMode = 'speaker_only';
        this.customPrompt = '';
        this.theme = 'dark';
        this._loadFromStorage();
    }

    getThemes() {
        return cheatingDaddy.theme.getAll();
    }

    async _loadFromStorage() {
        try {
            const [prefs, keybinds] = await Promise.all([cheatingDaddy.storage.getPreferences(), cheatingDaddy.storage.getKeybinds()]);
            this.googleSearchEnabled = prefs.googleSearchEnabled ?? true;
            this.backgroundTransparency = prefs.backgroundTransparency ?? 0.8;
            this.fontSize = prefs.fontSize ?? 20;
            this.audioMode = prefs.audioMode ?? 'speaker_only';
            this.customPrompt = prefs.customPrompt ?? '';
            this.theme = prefs.theme ?? 'dark';
            if (keybinds) {
                this.keybinds = { ...this.getDefaultKeybinds(), ...keybinds };
            }
            this.updateBackgroundAppearance();
            this.updateFontSize();
            this.requestUpdate();
        } catch (error) {
            console.error('Error loading settings:', error);
        }
    }

    getProfiles() {
        if (!this._modesRequested) {
            this._modesRequested = true;
            window.cheatingDaddy?.api
                .invoke('modes:list')
                .then(r => {
                    if (r.success) {
                        this._modeList = r.data.map(m => ({ value: m.id, name: m.label }));
                        this.requestUpdate();
                    }
                })
                .catch(() => {});
        }
        if (this._modeList?.length) return this._modeList;
        return [
            { value: 'interview', name: 'Job Interview' },
            { value: 'sales', name: 'Sales Call' },
            { value: 'meeting', name: 'Business Meeting' },
            { value: 'presentation', name: 'Presentation' },
            { value: 'negotiation', name: 'Negotiation' },
            { value: 'coding', name: 'Coding Interview' },
            { value: 'exam', name: 'Exam Assistant' },
        ];
    }

    getLanguages() {
        return [
            { value: 'en-US', name: 'English (US)' },
            { value: 'en-GB', name: 'English (UK)' },
            { value: 'en-AU', name: 'English (Australia)' },
            { value: 'en-IN', name: 'English (India)' },
            { value: 'de-DE', name: 'German (Germany)' },
            { value: 'es-US', name: 'Spanish (US)' },
            { value: 'es-ES', name: 'Spanish (Spain)' },
            { value: 'fr-FR', name: 'French (France)' },
            { value: 'fr-CA', name: 'French (Canada)' },
            { value: 'hi-IN', name: 'Hindi (India)' },
            { value: 'pt-BR', name: 'Portuguese (Brazil)' },
            { value: 'ar-XA', name: 'Arabic (Generic)' },
            { value: 'id-ID', name: 'Indonesian (Indonesia)' },
            { value: 'it-IT', name: 'Italian (Italy)' },
            { value: 'ja-JP', name: 'Japanese (Japan)' },
            { value: 'tr-TR', name: 'Turkish (Turkey)' },
            { value: 'vi-VN', name: 'Vietnamese (Vietnam)' },
            { value: 'bn-IN', name: 'Bengali (India)' },
            { value: 'gu-IN', name: 'Gujarati (India)' },
            { value: 'kn-IN', name: 'Kannada (India)' },
            { value: 'ml-IN', name: 'Malayalam (India)' },
            { value: 'mr-IN', name: 'Marathi (India)' },
            { value: 'ta-IN', name: 'Tamil (India)' },
            { value: 'te-IN', name: 'Telugu (India)' },
            { value: 'nl-NL', name: 'Dutch (Netherlands)' },
            { value: 'ko-KR', name: 'Korean (South Korea)' },
            { value: 'cmn-CN', name: 'Mandarin Chinese (China)' },
            { value: 'pl-PL', name: 'Polish (Poland)' },
            { value: 'ru-RU', name: 'Russian (Russia)' },
            { value: 'th-TH', name: 'Thai (Thailand)' },
        ];
    }

    getDefaultKeybinds() {
        const isMac = cheatingDaddy.isMacOS || navigator.platform.includes('Mac');
        return {
            moveUp: isMac ? 'Alt+Up' : 'Ctrl+Up',
            moveDown: isMac ? 'Alt+Down' : 'Ctrl+Down',
            moveLeft: isMac ? 'Alt+Left' : 'Ctrl+Left',
            moveRight: isMac ? 'Alt+Right' : 'Ctrl+Right',
            toggleVisibility: isMac ? 'Cmd+\\' : 'Ctrl+\\',
            toggleClickThrough: isMac ? 'Cmd+M' : 'Ctrl+M',
            nextStep: isMac ? 'Cmd+Enter' : 'Ctrl+Enter',
            previousResponse: isMac ? 'Cmd+[' : 'Ctrl+[',
            nextResponse: isMac ? 'Cmd+]' : 'Ctrl+]',
            scrollUp: isMac ? 'Cmd+Shift+Up' : 'Ctrl+Shift+Up',
            scrollDown: isMac ? 'Cmd+Shift+Down' : 'Ctrl+Shift+Down',
            regionScreenshot: isMac ? 'Cmd+Shift+Enter' : 'Ctrl+Shift+Enter',
            answerNow: isMac ? 'Cmd+Alt+Enter' : 'Ctrl+Alt+Enter',
            pushToTalk: isMac ? 'Cmd+Shift+Space' : 'Ctrl+Shift+Space',
            quickAsk: isMac ? 'Cmd+Shift+K' : 'Ctrl+Shift+K',
            opacityDown: isMac ? 'Cmd+Shift+,' : 'Ctrl+Shift+,',
            opacityUp: isMac ? 'Cmd+Shift+.' : 'Ctrl+Shift+.',
        };
    }

    getKeybindActions() {
        return [
            { key: 'moveUp', name: 'Move Window Up', description: 'Move the app window up' },
            { key: 'moveDown', name: 'Move Window Down', description: 'Move the app window down' },
            { key: 'moveLeft', name: 'Move Window Left', description: 'Move the app window left' },
            { key: 'moveRight', name: 'Move Window Right', description: 'Move the app window right' },
            { key: 'toggleVisibility', name: 'Toggle Visibility', description: 'Show or hide the app window' },
            { key: 'toggleClickThrough', name: 'Toggle Click-through', description: 'Enable or disable click-through mode' },
            { key: 'nextStep', name: 'Ask Next Step', description: 'Take screenshot and ask for next step' },
            { key: 'previousResponse', name: 'Previous Response', description: 'Move to previous AI response' },
            { key: 'nextResponse', name: 'Next Response', description: 'Move to next AI response' },
            { key: 'scrollUp', name: 'Scroll Response Up', description: 'Scroll response content upward' },
            { key: 'scrollDown', name: 'Scroll Response Down', description: 'Scroll response content downward' },
            { key: 'regionScreenshot', name: 'Region Screenshot', description: 'Drag-select part of the screen and analyze it' },
            { key: 'answerNow', name: 'Answer Now', description: 'Answer what was just said (Fast mode)' },
            { key: 'pushToTalk', name: 'Ask by Voice', description: 'Press to record a question, press again to send (Fast mode)' },
            { key: 'quickAsk', name: 'Quick Ask', description: 'Show the window and focus the question box' },
            { key: 'opacityDown', name: 'More Transparent', description: 'Lower window opacity by 10%' },
            { key: 'opacityUp', name: 'Less Transparent', description: 'Raise window opacity by 10%' },
        ];
    }

    async saveKeybinds() {
        await cheatingDaddy.storage.setKeybinds(this.keybinds);
        if (window.require) {
            const { ipcRenderer } = window.require('electron');
            ipcRenderer.send('update-keybinds', this.keybinds);
        }
    }

    handleProfileSelect(e) {
        this.selectedProfile = e.target.value;
        this.onProfileChange(this.selectedProfile);
    }

    handleLanguageSelect(e) {
        this.selectedLanguage = e.target.value;
        this.onLanguageChange(this.selectedLanguage);
    }

    handleImageQualitySelect(e) {
        this.selectedImageQuality = e.target.value;
        this.onImageQualityChange(this.selectedImageQuality);
    }

    handleLayoutModeSelect(e) {
        this.layoutMode = e.target.value;
        this.onLayoutModeChange(this.layoutMode);
    }

    async handleCustomPromptInput(e) {
        this.customPrompt = e.target.value;
        await cheatingDaddy.storage.updatePreference('customPrompt', this.customPrompt);
    }

    async handleAudioModeSelect(e) {
        this.audioMode = e.target.value;
        await cheatingDaddy.storage.updatePreference('audioMode', this.audioMode);
        this.requestUpdate();
    }

    async handleThemeChange(e) {
        this.theme = e.target.value;
        await cheatingDaddy.theme.save(this.theme);
        this.updateBackgroundAppearance();
        this.requestUpdate();
    }

    async handleGoogleSearchChange(e) {
        this.googleSearchEnabled = e.target.checked;
        await cheatingDaddy.storage.updatePreference('googleSearchEnabled', this.googleSearchEnabled);
        if (window.require) {
            try {
                const { ipcRenderer } = window.require('electron');
                await ipcRenderer.invoke('update-google-search-setting', this.googleSearchEnabled);
            } catch (error) {
                console.error('Failed to notify main process:', error);
            }
        }
        this.requestUpdate();
    }

    async handleBackgroundTransparencyChange(e) {
        this.backgroundTransparency = parseFloat(e.target.value);
        await cheatingDaddy.storage.updatePreference('backgroundTransparency', this.backgroundTransparency);
        this.updateBackgroundAppearance();
        this.requestUpdate();
    }

    updateBackgroundAppearance() {
        const colors = cheatingDaddy.theme.get(this.theme);
        cheatingDaddy.theme.applyBackgrounds(colors.background, this.backgroundTransparency);
    }

    async handleFontSizeChange(e) {
        this.fontSize = parseInt(e.target.value, 10);
        await cheatingDaddy.storage.updatePreference('fontSize', this.fontSize);
        this.updateFontSize();
        this.requestUpdate();
    }

    updateFontSize() {
        document.documentElement.style.setProperty('--response-font-size', `${this.fontSize}px`);
    }

    handleKeybindChange(action, value) {
        this.keybinds = { ...this.keybinds, [action]: value };
        this.saveKeybinds();
        this.requestUpdate();
    }

    handleKeybindFocus(e) {
        e.target.placeholder = 'Press key combination...';
        e.target.select();
    }

    handleKeybindInput(e) {
        e.preventDefault();
        const modifiers = [];
        if (e.ctrlKey) modifiers.push('Ctrl');
        if (e.metaKey) modifiers.push('Cmd');
        if (e.altKey) modifiers.push('Alt');
        if (e.shiftKey) modifiers.push('Shift');
        let mainKey = e.key;

        switch (e.code) {
            case 'ArrowUp':
                mainKey = 'Up';
                break;
            case 'ArrowDown':
                mainKey = 'Down';
                break;
            case 'ArrowLeft':
                mainKey = 'Left';
                break;
            case 'ArrowRight':
                mainKey = 'Right';
                break;
            case 'Enter':
                mainKey = 'Enter';
                break;
            case 'Space':
                mainKey = 'Space';
                break;
            case 'Backslash':
                mainKey = '\\';
                break;
            default:
                if (e.key.length === 1) mainKey = e.key.toUpperCase();
                break;
        }

        if (['Control', 'Meta', 'Alt', 'Shift'].includes(e.key)) return;

        const action = e.target.dataset.action;
        const keybind = [...modifiers, mainKey].join('+');
        this.handleKeybindChange(action, keybind);
        e.target.value = keybind;
        e.target.blur();
    }

    async resetKeybinds() {
        this.keybinds = this.getDefaultKeybinds();
        await cheatingDaddy.storage.setKeybinds(null);
        if (window.require) {
            const { ipcRenderer } = window.require('electron');
            ipcRenderer.send('update-keybinds', this.keybinds);
        }
        this.requestUpdate();
    }

    async restoreAllSettings() {
        if (this.isRestoring) return;
        this.isRestoring = true;
        this.clearStatusMessage = '';
        this.clearStatusType = '';
        this.requestUpdate();
        try {
            // Restore all preferences to defaults
            const defaults = {
                customPrompt: '',
                selectedProfile: 'interview',
                selectedLanguage: 'en-US',
                selectedScreenshotInterval: '5',
                selectedImageQuality: 'medium',
                audioMode: 'speaker_only',
                fontSize: 20,
                backgroundTransparency: 0.8,
                googleSearchEnabled: false,
                theme: 'dark',
            };
            for (const [key, value] of Object.entries(defaults)) {
                await cheatingDaddy.storage.updatePreference(key, value);
            }

            // Restore keybinds
            this.keybinds = this.getDefaultKeybinds();
            await cheatingDaddy.storage.setKeybinds(null);
            if (window.require) {
                const { ipcRenderer } = window.require('electron');
                ipcRenderer.send('update-keybinds', this.keybinds);
            }

            // Apply to local state
            this.selectedProfile = defaults.selectedProfile;
            this.selectedLanguage = defaults.selectedLanguage;
            this.selectedImageQuality = defaults.selectedImageQuality;
            this.audioMode = defaults.audioMode;
            this.fontSize = defaults.fontSize;
            this.backgroundTransparency = defaults.backgroundTransparency;
            this.googleSearchEnabled = defaults.googleSearchEnabled;
            this.customPrompt = defaults.customPrompt;
            this.theme = defaults.theme;

            // Notify parent callbacks
            this.onProfileChange(defaults.selectedProfile);
            this.onLanguageChange(defaults.selectedLanguage);
            this.onImageQualityChange(defaults.selectedImageQuality);

            // Apply visual changes
            this.updateBackgroundAppearance();
            this.updateFontSize();
            await cheatingDaddy.theme.save(defaults.theme);

            this.clearStatusMessage = 'All settings restored to defaults';
            this.clearStatusType = 'success';
        } catch (error) {
            console.error('Error restoring settings:', error);
            this.clearStatusMessage = `Error restoring settings: ${error.message}`;
            this.clearStatusType = 'error';
        } finally {
            this.isRestoring = false;
            this.requestUpdate();
        }
    }

    async clearLocalData() {
        if (this.isClearing) return;
        this.isClearing = true;
        this.clearStatusMessage = '';
        this.clearStatusType = '';
        this.requestUpdate();
        try {
            await cheatingDaddy.storage.clearAll();
            this.clearStatusMessage = 'Successfully cleared all local data';
            this.clearStatusType = 'success';
            this.requestUpdate();
            setTimeout(() => {
                this.clearStatusMessage = 'Closing application...';
                this.requestUpdate();
                setTimeout(async () => {
                    if (window.require) {
                        const { ipcRenderer } = window.require('electron');
                        await ipcRenderer.invoke('quit-application');
                    }
                }, 1000);
            }, 2000);
        } catch (error) {
            console.error('Error clearing data:', error);
            this.clearStatusMessage = `Error clearing data: ${error.message}`;
            this.clearStatusType = 'error';
        } finally {
            this.isClearing = false;
            this.requestUpdate();
        }
    }

    renderAudioSection() {
        return html`
            <section class="surface">
                <div class="surface-title">Audio Input</div>
                <div class="form-grid">
                    <div class="form-group">
                        <label class="form-label">Audio Mode</label>
                        <select class="control" .value=${this.audioMode} @change=${this.handleAudioModeSelect}>
                            <option value="speaker_only">Speaker Only (Interviewer)</option>
                            <option value="mic_only">Microphone Only (Me)</option>
                            <option value="both">Both Speaker and Microphone</option>
                        </select>
                    </div>
                    ${
                        this.audioMode !== 'speaker_only'
                            ? html`
                                  <div class="warning-callout">May cause unexpected behavior. Only change this if you know what you're doing.</div>
                              `
                            : ''
                    }
                    ${this.renderAudioTest()}
                    <div class="form-group">
                        <label class="form-label">Image Quality</label>
                        <select class="control" .value=${this.selectedImageQuality} @change=${this.handleImageQualitySelect}>
                            <option value="high">High Quality</option>
                            <option value="medium">Medium Quality</option>
                            <option value="low">Low Quality</option>
                        </select>
                    </div>
                </div>
            </section>
        `;
    }

    async runAudioTest() {
        this._audioTest = { running: true, remaining: 15, levels: {}, result: null };
        const result = await cheatingDaddy.testAudio(15, (levels, remaining) => {
            this._audioTest = { ...this._audioTest, levels, remaining };
        });
        this._audioTest = { running: false, levels: {}, result };
    }

    _renderMeter(name, label) {
        const t = this._audioTest;
        const r = t.result?.[name];
        // Speech RMS sits around 0.01-0.2; scale so normal speech fills most of the bar
        const level = Math.min(1, Math.sqrt((t.levels[name] || 0) / 0.2));
        let verdict = '';
        let cls = '';
        if (r) {
            if (!r.ok) [verdict, cls] = ['Unavailable', 'bad'];
            else if (r.heard) [verdict, cls] = ['Heard', 'good'];
            else [verdict, cls] = ['Silent', 'bad'];
        }
        return html`<div class="meter-row">
            <span>${label}</span>
            <div class="meter"><div style="width:${r ? Math.min(100, Math.sqrt((r.peak || 0) / 0.2) * 100) : level * 100}%"></div></div>
            <span class="meter-verdict ${cls}">${verdict || (t.running ? '...' : '')}</span>
        </div>`;
    }

    renderAudioTest() {
        const t = this._audioTest;
        const result = t?.result;
        const tips = [];
        if (result && !result.success) tips.push(result.error);
        if (result?.success) {
            if (!result.system.ok) tips.push('System audio could not be opened: ' + result.system.error);
            else if (!result.system.heard)
                tips.push('No system audio heard. Check the output device and volume, and play something during the test.');
            if (!result.mic.ok) tips.push('Microphone could not be opened: ' + result.mic.error + '. Check Windows microphone privacy settings.');
            else if (!result.mic.heard) tips.push('Your microphone was silent. Check it is not muted and is the Windows default input.');
            if (result.mic.heard && this.audioMode === 'speaker_only')
                tips.push('Your mic works, but Audio Mode is Speaker Only, so your own voice is not transcribed.');
            if (!tips.length) tips.push('Both inputs work.');
        }
        return html`
            <div class="form-group">
                <label class="form-label">Test Audio</label>
                <div class="form-help">Play a video and talk for 15 seconds. Checks that the app can hear the call and your microphone.</div>
                <button class="control" style="width:auto;padding:8px 10px;" ?disabled=${t?.running} @click=${() => this.runAudioTest()}>
                    ${t?.running ? `Listening... ${t.remaining}s` : 'Test audio (15 s)'}
                </button>
                ${
                    t
                        ? html`${this._renderMeter('system', 'System audio')} ${this._renderMeter('mic', 'Microphone')}
                          ${tips.map(tip => html`<div class="form-help">${tip}</div>`)}`
                        : ''
                }
            </div>
        `;
    }

    renderLanguageSection() {
        return html`
            <section class="surface">
                <div class="surface-title">Language</div>
                <div class="form-grid">
                    <div class="form-group">
                        <label class="form-label">Speech Language</label>
                        <select class="control" .value=${this.selectedLanguage} @change=${this.handleLanguageSelect}>
                            ${this.getLanguages().map(language => html`<option value=${language.value}>${language.name}</option>`)}
                        </select>
                    </div>
                </div>
            </section>
        `;
    }

    renderAppearanceSection() {
        return html`
            <section class="surface">
                <div class="surface-title">Appearance</div>
                <div class="form-grid">
                    <div class="form-group">
                        <label class="form-label">Theme</label>
                        <select class="control" .value=${this.theme} @change=${this.handleThemeChange}>
                            ${this.getThemes().map(theme => html`<option value=${theme.value}>${theme.name}</option>`)}
                        </select>
                    </div>
                    <div class="form-group slider-wrap">
                        <div class="slider-header">
                            <label class="form-label">Background Transparency</label>
                            <span class="slider-value">${Math.round(this.backgroundTransparency * 100)}%</span>
                        </div>
                        <input
                            class="slider-input"
                            type="range"
                            min="0"
                            max="1"
                            step="0.01"
                            .value=${this.backgroundTransparency}
                            @input=${this.handleBackgroundTransparencyChange}
                        />
                    </div>
                    <div class="form-group slider-wrap">
                        <div class="slider-header">
                            <label class="form-label">Response Font Size</label>
                            <span class="slider-value">${this.fontSize}px</span>
                        </div>
                        <input
                            class="slider-input"
                            type="range"
                            min="12"
                            max="32"
                            step="1"
                            .value=${this.fontSize}
                            @input=${this.handleFontSizeChange}
                        />
                    </div>
                </div>
            </section>
        `;
    }

    async _loadExtraSettings() {
        try {
            const prefs = await cheatingDaddy.storage.getPreferences();
            this._windowOpacity = Number(prefs.windowOpacity) || 1;
            this._captureDisplayId = prefs.captureDisplayId || '';
            this._autoDeleteDays = String(prefs.autoDeleteDays || 'never');
            const displays = await cheatingDaddy.api.invoke('window:list-displays');
            this._displays = displays.success ? displays.data : [];
            const usage = await cheatingDaddy.api.invoke('usage:summary');
            this._usage = usage.success ? usage.data : null;
        } catch (error) {
            console.warn('Could not load settings:', error);
        }
    }

    async _setOpacity(value) {
        const result = await cheatingDaddy.api.invoke('window:set-opacity', value);
        if (result.success) this._windowOpacity = result.opacity;
    }

    async _setExtraPref(key, value, field) {
        this[field] = value;
        await cheatingDaddy.storage.updatePreference(key, value);
    }

    async _reindexMemory() {
        this._memoryStatus = 'Rebuilding...';
        const result = await cheatingDaddy.api.invoke('memory:reindex');
        this._memoryStatus = result.success ? 'Memory index rebuilt' : 'Failed: ' + result.error;
    }

    renderWindowSection() {
        return html`
            <section class="surface">
                <div class="surface-title">Window & Capture</div>
                <div class="form-grid">
                    <div class="form-group slider-wrap">
                        <div class="slider-header">
                            <label class="form-label">Window Opacity</label>
                            <span class="slider-value">${Math.round(this._windowOpacity * 100)}%</span>
                        </div>
                        <input
                            class="slider-input"
                            type="range"
                            min="0.2"
                            max="1"
                            step="0.05"
                            .value=${this._windowOpacity}
                            @input=${e => this._setOpacity(parseFloat(e.target.value))}
                        />
                        <div class="form-help">Also with Ctrl+Shift+, and Ctrl+Shift+. while the window is open.</div>
                    </div>
                    <div class="form-group">
                        <label class="form-label">Monitor to capture</label>
                        <select
                            class="control"
                            .value=${this._captureDisplayId}
                            @change=${e => this._setExtraPref('captureDisplayId', e.target.value, '_captureDisplayId')}
                        >
                            <option value="" ?selected=${!this._captureDisplayId}>Primary display</option>
                            ${this._displays.map(d => html`<option value=${d.id} ?selected=${d.id === this._captureDisplayId}>${d.label}</option>`)}
                        </select>
                        <div class="form-help">Used for screenshots and screen answers. Takes effect on the next session.</div>
                    </div>
                </div>
            </section>
        `;
    }

    renderActivitySection() {
        const u = this._usage;
        const fmt = n => (n >= 1000000 ? `${(n / 1000000).toFixed(1)}M` : n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n || 0));
        const rows = Array.isArray(u) ? u : [];
        const sum = field => rows.reduce((n, r) => n + (r[field] || 0), 0);
        return html`
            <section class="surface">
                <div class="surface-title">Activity</div>
                <div class="form-help">Counted on this computer only. Tokens are estimated (about 4 characters per token).</div>
                ${
                    !rows.length
                        ? html`<div class="form-help">No usage recorded yet.</div>`
                        : html`
                              <div class="form-help">
                                  Today: <b>${fmt(sum('todayRequests'))}</b> requests · ${fmt(sum('todayTokens'))} tokens. All time:
                                  <b>${fmt(sum('requests'))}</b> requests · ${Math.round(sum('audioSeconds') / 60)} min audio transcribed.
                              </div>
                              ${
                                  rows.length
                                      ? html`<table style="width:100%;font-size:var(--font-size-xs);border-collapse:collapse;">
                                            <tr style="text-align:left;color:var(--text-muted)">
                                                <th>Provider · model</th>
                                                <th>Requests</th>
                                                <th>Tokens in/out</th>
                                                <th>Audio</th>
                                                <th>Errors</th>
                                                <th>Avg time</th>
                                            </tr>
                                            ${rows.map(
                                                r =>
                                                    html`<tr>
                                                        <td>${r.providerId} · ${r.model}</td>
                                                        <td>${fmt(r.requests)}</td>
                                                        <td>${fmt(r.inTokens)} / ${fmt(r.outTokens)}</td>
                                                        <td>${Math.round((r.audioSeconds || 0) / 60)} min</td>
                                                        <td>${r.errors || 0}</td>
                                                        <td>${r.avgLatencyMs ? `${r.avgLatencyMs} ms` : '-'}</td>
                                                    </tr>`
                                            )}
                                        </table>`
                                      : ''
                              }
                          `
                }
            </section>
        `;
    }

    renderKeyboardSection() {
        return html`
            <section class="surface">
                <div class="surface-title">Keyboard Shortcuts</div>
                ${this.getKeybindActions().map(
                    action => html`
                        <div class="keybind-row">
                            <span class="keybind-name">${action.name}</span>
                            <input
                                type="text"
                                class="control keybind-input"
                                .value=${this.keybinds[action.key]}
                                data-action=${action.key}
                                @keydown=${this.handleKeybindInput}
                                @focus=${this.handleKeybindFocus}
                                readonly
                            />
                        </div>
                    `
                )}
                <div style="margin-top: var(--space-sm);">
                    <button class="control" style="width:auto;padding:8px 10px;" @click=${this.resetKeybinds}>Reset to defaults</button>
                </div>
            </section>
        `;
    }

    renderPrivacySection() {
        return html`
            <section class="surface danger-surface">
                <div class="surface-title danger">Privacy and Data</div>
                <div class="form-group" style="margin-bottom:var(--space-sm)">
                    <label class="form-label">Delete sessions automatically</label>
                    <select
                        class="control"
                        .value=${this._autoDeleteDays}
                        @change=${e => this._setExtraPref('autoDeleteDays', e.target.value, '_autoDeleteDays')}
                    >
                        ${[
                            ['never', 'Never'],
                            ['7', 'After 7 days'],
                            ['30', 'After 30 days'],
                            ['90', 'After 90 days'],
                        ].map(([v, l]) => html`<option value=${v} ?selected=${this._autoDeleteDays === v}>${l}</option>`)}
                    </select>
                    <div class="form-help">Pinned and favorite sessions are kept. Everything is stored only on this computer.</div>
                </div>
                <div style="display:flex;gap:var(--space-sm);flex-wrap:wrap;margin-bottom:var(--space-sm)">
                    <button class="control" style="width:auto;padding:8px 10px;" @click=${() => this._reindexMemory()}>Rebuild memory index</button>
                    ${this._memoryStatus ? html`<span class="form-help">${this._memoryStatus}</span>` : ''}
                </div>
                <div style="display:flex;gap:var(--space-sm);flex-wrap:wrap;">
                    <button class="danger-button" @click=${this.restoreAllSettings} ?disabled=${this.isRestoring}>
                        ${this.isRestoring ? 'Restoring...' : 'Restore all settings'}
                    </button>
                    <button class="danger-button" @click=${this.clearLocalData} ?disabled=${this.isClearing}>
                        ${this.isClearing ? 'Clearing...' : 'Delete all data'}
                    </button>
                </div>
                ${
                    this.clearStatusMessage
                        ? html` <div class="status ${this.clearStatusType === 'success' ? 'success' : 'error'}">${this.clearStatusMessage}</div> `
                        : ''
                }
            </section>
        `;
    }

    render() {
        return html`
            <div class="unified-page">
                <div class="unified-wrap">
                    <div class="page-title">Settings</div>
                    ${this.renderAudioSection()} ${this.renderLanguageSection()} ${this.renderAppearanceSection()} ${this.renderWindowSection()}
                    ${this.renderKeyboardSection()} ${this.renderActivitySection()} ${this.renderPrivacySection()}
                </div>
            </div>
        `;
    }
}

customElements.define('customize-view', CustomizeView);
