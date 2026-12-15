const { BrowserWindow, globalShortcut, ipcMain, screen } = require('electron');
const path = require('node:path');
const storage = require('../storage');

let mouseEventsIgnored = false;

const DEFAULT_MAIN_WINDOW_SIZE = { width: 1100, height: 800 };
const MIN_WINDOW_SIZE = { width: 700, height: 320 };

function createWindow(sendToRenderer, geminiSessionRef) {
    let windowWidth = DEFAULT_MAIN_WINDOW_SIZE.width;
    let windowHeight = DEFAULT_MAIN_WINDOW_SIZE.height;

    const mainWindow = new BrowserWindow({
        width: windowWidth,
        height: windowHeight,
        minWidth: MIN_WINDOW_SIZE.width,
        minHeight: MIN_WINDOW_SIZE.height,
        resizable: true,
        frame: false,
        transparent: true,
        hasShadow: false,
        alwaysOnTop: process.platform === 'win32',
        webPreferences: {
            nodeIntegration: true,
            contextIsolation: false, // TODO: change to true
            backgroundThrottling: false,
            enableBlinkFeatures: 'GetDisplayMedia',
            webSecurity: true,
            allowRunningInsecureContent: false,
        },
        backgroundColor: '#00000000',
    });

    const { session, desktopCapturer } = require('electron');
    session.defaultSession.setDisplayMediaRequestHandler(
        (request, callback) => {
            desktopCapturer.getSources({ types: ['screen'] }).then(sources => {
                // The monitor chosen in Settings, else the primary one
                const wanted = String(storage.getPreferences().captureDisplayId || '') || String(screen.getPrimaryDisplay().id);
                const source = sources.find(s => String(s.display_id) === wanted) || sources[0];
                callback({ video: source, audio: 'loopback' });
            });
        },
        { useSystemPicker: true }
    );

    mainWindow.setContentProtection(true);
    const savedOpacity = Number(storage.getPreferences().windowOpacity);
    if (savedOpacity >= 0.2 && savedOpacity < 1) mainWindow.setOpacity(savedOpacity);
    if (process.platform === 'win32') {
        mainWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
        mainWindow.setAlwaysOnTop(true, 'screen-saver', 1);
    }

    // Hide from Windows taskbar (user can turn this off in Home → Behavior)
    if (process.platform === 'win32') {
        try {
            mainWindow.setSkipTaskbar(storage.getPreferences().hideFromTaskbar !== false);
        } catch (error) {
            console.warn('Could not hide from taskbar:', error.message);
        }
    }

    // Hide from Mission Control on macOS
    if (process.platform === 'darwin') {
        try {
            mainWindow.setHiddenInMissionControl(true);
        } catch (error) {
            console.warn('Could not hide from Mission Control:', error.message);
        }
    }

    mainWindow.loadFile(path.join(__dirname, '../index.html'));

    // After window is created, initialize keybinds
    mainWindow.webContents.once('dom-ready', () => {
        setTimeout(() => {
            const defaultKeybinds = getDefaultKeybinds();
            let keybinds = defaultKeybinds;

            // Load keybinds from storage
            const savedKeybinds = storage.getKeybinds();
            if (savedKeybinds) {
                keybinds = { ...defaultKeybinds, ...savedKeybinds };
            }

            updateGlobalShortcuts(keybinds, mainWindow, sendToRenderer, geminiSessionRef);
        }, 150);
    });

    setupWindowIpcHandlers(mainWindow, sendToRenderer, geminiSessionRef);

    return mainWindow;
}

function getDefaultKeybinds() {
    const isMac = process.platform === 'darwin';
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
        emergencyErase: isMac ? 'Cmd+Shift+E' : 'Ctrl+Shift+E',
        regionScreenshot: isMac ? 'Cmd+Shift+Enter' : 'Ctrl+Shift+Enter',
        answerNow: isMac ? 'Cmd+Alt+Enter' : 'Ctrl+Alt+Enter',
        pushToTalk: isMac ? 'Cmd+Shift+Space' : 'Ctrl+Shift+Space',
        quickAsk: isMac ? 'Cmd+Shift+K' : 'Ctrl+Shift+K',
        opacityDown: isMac ? 'Cmd+Shift+,' : 'Ctrl+Shift+,',
        opacityUp: isMac ? 'Cmd+Shift+.' : 'Ctrl+Shift+.',
    };
}

// Keeps the window's offset inside its display when moving it to another display
function moveToDisplay(win, display) {
    const current = screen.getDisplayMatching(win.getBounds());
    if (current.id === display.id) return;
    const [x, y] = win.getPosition();
    const [w, h] = win.getSize();
    const nx = display.workArea.x + Math.min(Math.max(0, x - current.workArea.x), Math.max(0, display.workArea.width - w));
    const ny = display.workArea.y + Math.min(Math.max(0, y - current.workArea.y), Math.max(0, display.workArea.height - h));
    win.setPosition(nx, ny);
}

function setWindowOpacity(win, value) {
    const opacity = Math.round(Math.max(0.2, Math.min(1, Number(value) || 1)) * 100) / 100;
    win.setOpacity(opacity);
    try {
        storage.updatePreference('windowOpacity', opacity);
    } catch {}
    return opacity;
}

// The display the capture stream uses (Settings → monitor), else the primary one
function captureDisplay() {
    const wanted = String(storage.getPreferences().captureDisplayId || '');
    return (wanted && screen.getAllDisplays().find(d => String(d.id) === wanted)) || screen.getPrimaryDisplay();
}

function updateGlobalShortcuts(keybinds, mainWindow, sendToRenderer, geminiSessionRef) {
    console.log('Updating global shortcuts with:', keybinds);

    // Unregister all existing shortcuts
    globalShortcut.unregisterAll();

    const primaryDisplay = screen.getPrimaryDisplay();
    const { width, height } = primaryDisplay.workAreaSize;
    const moveIncrement = Math.floor(Math.min(width, height) * 0.1);

    const movementActions = {
        moveUp: () => {
            if (!mainWindow.isVisible()) return;
            const [currentX, currentY] = mainWindow.getPosition();
            mainWindow.setPosition(currentX, currentY - moveIncrement);
        },
        moveDown: () => {
            if (!mainWindow.isVisible()) return;
            const [currentX, currentY] = mainWindow.getPosition();
            mainWindow.setPosition(currentX, currentY + moveIncrement);
        },
        moveLeft: () => {
            if (!mainWindow.isVisible()) return;
            const [currentX, currentY] = mainWindow.getPosition();
            mainWindow.setPosition(currentX - moveIncrement, currentY);
        },
        moveRight: () => {
            if (!mainWindow.isVisible()) return;
            const [currentX, currentY] = mainWindow.getPosition();
            mainWindow.setPosition(currentX + moveIncrement, currentY);
        },
    };

    Object.keys(movementActions).forEach(action => {
        const keybind = keybinds[action];
        if (keybind) {
            try {
                globalShortcut.register(keybind, movementActions[action]);
                console.log(`Registered ${action}: ${keybind}`);
            } catch (error) {
                console.error(`Failed to register ${action} (${keybind}):`, error);
            }
        }
    });

    // Register toggle visibility shortcut
    if (keybinds.toggleVisibility) {
        try {
            globalShortcut.register(keybinds.toggleVisibility, () => {
                if (mainWindow.isVisible()) {
                    mainWindow.hide();
                } else {
                    // Appear on the monitor the mouse is on
                    moveToDisplay(mainWindow, screen.getDisplayNearestPoint(screen.getCursorScreenPoint()));
                    mainWindow.showInactive();
                }
            });
            console.log(`Registered toggleVisibility: ${keybinds.toggleVisibility}`);
        } catch (error) {
            console.error(`Failed to register toggleVisibility (${keybinds.toggleVisibility}):`, error);
        }
    }

    // Register toggle click-through shortcut
    if (keybinds.toggleClickThrough) {
        try {
            globalShortcut.register(keybinds.toggleClickThrough, () => {
                mouseEventsIgnored = !mouseEventsIgnored;
                if (mouseEventsIgnored) {
                    mainWindow.setIgnoreMouseEvents(true, { forward: true });
                    console.log('Mouse events ignored');
                } else {
                    mainWindow.setIgnoreMouseEvents(false);
                    console.log('Mouse events enabled');
                }
                mainWindow.webContents.send('click-through-toggled', mouseEventsIgnored);
            });
            console.log(`Registered toggleClickThrough: ${keybinds.toggleClickThrough}`);
        } catch (error) {
            console.error(`Failed to register toggleClickThrough (${keybinds.toggleClickThrough}):`, error);
        }
    }

    // Register next step shortcut (either starts session or takes screenshot based on view)
    if (keybinds.nextStep) {
        try {
            globalShortcut.register(keybinds.nextStep, async () => {
                console.log('Next step shortcut triggered');
                try {
                    // Determine the shortcut key format
                    const isMac = process.platform === 'darwin';
                    const shortcutKey = isMac ? 'cmd+enter' : 'ctrl+enter';

                    // Use the new handleShortcut function
                    mainWindow.webContents.executeJavaScript(`
                        cheatingDaddy.handleShortcut('${shortcutKey}');
                    `);
                } catch (error) {
                    console.error('Error handling next step shortcut:', error);
                }
            });
            console.log(`Registered nextStep: ${keybinds.nextStep}`);
        } catch (error) {
            console.error(`Failed to register nextStep (${keybinds.nextStep}):`, error);
        }
    }

    // Register previous response shortcut
    if (keybinds.previousResponse) {
        try {
            globalShortcut.register(keybinds.previousResponse, () => {
                console.log('Previous response shortcut triggered');
                sendToRenderer('navigate-previous-response');
            });
            console.log(`Registered previousResponse: ${keybinds.previousResponse}`);
        } catch (error) {
            console.error(`Failed to register previousResponse (${keybinds.previousResponse}):`, error);
        }
    }

    // Register next response shortcut
    if (keybinds.nextResponse) {
        try {
            globalShortcut.register(keybinds.nextResponse, () => {
                console.log('Next response shortcut triggered');
                sendToRenderer('navigate-next-response');
            });
            console.log(`Registered nextResponse: ${keybinds.nextResponse}`);
        } catch (error) {
            console.error(`Failed to register nextResponse (${keybinds.nextResponse}):`, error);
        }
    }

    // Register scroll up shortcut
    if (keybinds.scrollUp) {
        try {
            globalShortcut.register(keybinds.scrollUp, () => {
                console.log('Scroll up shortcut triggered');
                sendToRenderer('scroll-response-up');
            });
            console.log(`Registered scrollUp: ${keybinds.scrollUp}`);
        } catch (error) {
            console.error(`Failed to register scrollUp (${keybinds.scrollUp}):`, error);
        }
    }

    // Register scroll down shortcut
    if (keybinds.scrollDown) {
        try {
            globalShortcut.register(keybinds.scrollDown, () => {
                console.log('Scroll down shortcut triggered');
                sendToRenderer('scroll-response-down');
            });
            console.log(`Registered scrollDown: ${keybinds.scrollDown}`);
        } catch (error) {
            console.error(`Failed to register scrollDown (${keybinds.scrollDown}):`, error);
        }
    }

    // Renderer-handled actions (region screenshot, answer now, push-to-talk toggle)
    const rendererActions = {
        regionScreenshot: 'shortcut-region-screenshot',
        answerNow: 'shortcut-answer-now',
        pushToTalk: 'shortcut-push-to-talk',
    };
    const windowActions = {
        opacityDown: () => setWindowOpacity(mainWindow, mainWindow.getOpacity() - 0.1),
        opacityUp: () => setWindowOpacity(mainWindow, mainWindow.getOpacity() + 0.1),
        quickAsk: () => {
            if (!mainWindow.isVisible()) moveToDisplay(mainWindow, screen.getDisplayNearestPoint(screen.getCursorScreenPoint()));
            mainWindow.setIgnoreMouseEvents(false);
            mainWindow.show();
            mainWindow.focus();
            sendToRenderer('shortcut-quick-ask');
        },
    };
    for (const [action, handler] of Object.entries(windowActions)) {
        if (!keybinds[action]) continue;
        try {
            globalShortcut.register(keybinds[action], handler);
        } catch (error) {
            console.error(`Failed to register ${action} (${keybinds[action]}):`, error);
        }
    }

    for (const [action, channel] of Object.entries(rendererActions)) {
        if (!keybinds[action]) continue;
        try {
            globalShortcut.register(keybinds[action], () => sendToRenderer(channel));
            console.log(`Registered ${action}: ${keybinds[action]}`);
        } catch (error) {
            console.error(`Failed to register ${action} (${keybinds[action]}):`, error);
        }
    }

    // Register emergency erase shortcut
    if (keybinds.emergencyErase) {
        try {
            globalShortcut.register(keybinds.emergencyErase, () => {
                console.log('Emergency Erase triggered!');
                if (mainWindow && !mainWindow.isDestroyed()) {
                    mainWindow.hide();

                    if (geminiSessionRef.current) {
                        geminiSessionRef.current.close();
                        geminiSessionRef.current = null;
                    }

                    sendToRenderer('clear-sensitive-data');

                    setTimeout(() => {
                        const { app } = require('electron');
                        app.quit();
                    }, 300);
                }
            });
            console.log(`Registered emergencyErase: ${keybinds.emergencyErase}`);
        } catch (error) {
            console.error(`Failed to register emergencyErase (${keybinds.emergencyErase}):`, error);
        }
    }
}

function setupWindowIpcHandlers(mainWindow, sendToRenderer, geminiSessionRef) {
    ipcMain.on('view-changed', (event, view) => {
        if (!mainWindow.isDestroyed()) {
            const isLiveMode = view === 'assistant';

            if (process.platform !== 'win32') {
                mainWindow.setAlwaysOnTop(isLiveMode);
                mainWindow.setVisibleOnAllWorkspaces(isLiveMode, { visibleOnFullScreen: isLiveMode });
            }

            if (!isLiveMode) {
                mainWindow.setIgnoreMouseEvents(false);
            }
        }
    });

    ipcMain.handle('set-skip-taskbar', (event, skip) => {
        if (process.platform === 'win32' && !mainWindow.isDestroyed()) {
            mainWindow.setSkipTaskbar(skip === true);
        }
        return { success: true };
    });

    // Region screenshot: show a fullscreen selector over a frozen frame and return the
    // selected rectangle as fractions of the frame.
    ipcMain.handle('select-screen-region', async (event, imageDataUrl) => {
        if (typeof imageDataUrl !== 'string' || !imageDataUrl.startsWith('data:image/')) return { success: false, error: 'Invalid image' };
        // Select on the display the capture stream uses
        const display = captureDisplay();
        const selector = new BrowserWindow({
            x: display.bounds.x,
            y: display.bounds.y,
            width: display.bounds.width,
            height: display.bounds.height,
            frame: false,
            transparent: false,
            resizable: false,
            movable: false,
            skipTaskbar: true,
            alwaysOnTop: true,
            fullscreenable: false,
            show: false,
            webPreferences: { nodeIntegration: true, contextIsolation: false },
        });
        selector.setContentProtection(true);
        selector.setAlwaysOnTop(true, 'screen-saver', 2);

        return new Promise(resolve => {
            let settled = false;
            const finish = result => {
                if (settled) return;
                settled = true;
                ipcMain.removeListener('region-selected', onSelected);
                if (!selector.isDestroyed()) selector.close();
                resolve(result);
            };
            const onSelected = (selEvent, rect) => {
                if (selEvent.sender !== selector.webContents) return;
                if (!rect) return finish({ success: false, canceled: true });
                const clamp = v => Math.max(0, Math.min(1, Number(v) || 0));
                finish({ success: true, rect: { x: clamp(rect.x), y: clamp(rect.y), w: clamp(rect.w), h: clamp(rect.h) } });
            };
            ipcMain.on('region-selected', onSelected);
            selector.on('closed', () => finish({ success: false, canceled: true }));
            selector.loadFile(path.join(__dirname, '../region.html')).then(() => {
                selector.webContents.send('region-image', imageDataUrl);
                selector.show();
                selector.focus();
            });
        });
    });

    ipcMain.handle('window:set-opacity', (event, value) => {
        if (mainWindow.isDestroyed()) return { success: false };
        return { success: true, opacity: setWindowOpacity(mainWindow, value) };
    });

    ipcMain.handle('window:list-displays', () => {
        const primary = screen.getPrimaryDisplay().id;
        return {
            success: true,
            data: screen.getAllDisplays().map((d, i) => ({
                id: String(d.id),
                label: `${d.label || `Display ${i + 1}`} (${d.size.width}x${d.size.height})${d.id === primary ? ' · primary' : ''}`,
            })),
        };
    });

    ipcMain.handle('window-minimize', () => {
        if (!mainWindow.isDestroyed()) {
            mainWindow.minimize();
        }
    });

    ipcMain.handle('window-maximize-toggle', () => {
        if (mainWindow.isDestroyed()) return;
        if (mainWindow.isMaximized()) mainWindow.unmaximize();
        else mainWindow.maximize();
    });

    ipcMain.on('update-keybinds', (event, newKeybinds) => {
        if (!mainWindow.isDestroyed()) {
            updateGlobalShortcuts(newKeybinds, mainWindow, sendToRenderer, geminiSessionRef);
        }
    });

    ipcMain.handle('toggle-window-visibility', async event => {
        try {
            if (mainWindow.isDestroyed()) {
                return { success: false, error: 'Window has been destroyed' };
            }

            if (mainWindow.isVisible()) {
                mainWindow.hide();
            } else {
                mainWindow.showInactive();
            }
            return { success: true };
        } catch (error) {
            console.error('Error toggling window visibility:', error);
            return { success: false, error: error.message };
        }
    });
}

module.exports = {
    createWindow,
    getDefaultKeybinds,
    updateGlobalShortcuts,
    setupWindowIpcHandlers,
};
