'use strict';

/**
 * Booklit desktop shell (Windows / macOS / Linux).
 *
 * The reader talks to the same Next.js app the web build uses, so accounts,
 * tethers, sparks and reading history stay in sync across every device. Point
 * BOOKLIT_APP_URL at your deployment (defaults to the local dev server).
 */

const { app, BrowserWindow, Menu, shell, dialog, session } = require('electron');
const path = require('node:path');
const fs = require('node:fs');

const isDev = !app.isPackaged;
const APP_URL = process.env.BOOKLIT_APP_URL || (isDev ? 'http://localhost:3000' : 'https://booklit.onrender.com');
const APP_ORIGIN = (() => {
  try {
    return new URL(APP_URL).origin;
  } catch {
    return 'https://booklit.onrender.com';
  }
})();

const stateFile = () => path.join(app.getPath('userData'), 'window-state.json');

function readWindowState() {
  try {
    const raw = JSON.parse(fs.readFileSync(stateFile(), 'utf8'));
    if (typeof raw.width === 'number' && typeof raw.height === 'number') return raw;
  } catch {
    /* first launch */
  }
  return { width: 1280, height: 860 };
}

function saveWindowState(win) {
  if (!win || win.isDestroyed()) return;
  const { width, height } = win.getNormalBounds();
  try {
    fs.writeFileSync(stateFile(), JSON.stringify({ width, height, maximized: win.isMaximized() }));
  } catch {
    /* non-fatal */
  }
}

/** Only Booklit's own origin may live in the app window; everything else goes to the browser. */
function isInternal(url) {
  try {
    return new URL(url).origin === APP_ORIGIN;
  } catch {
    return false;
  }
}

let mainWindow = null;

function createWindow() {
  const state = readWindowState();
  mainWindow = new BrowserWindow({
    width: state.width,
    height: state.height,
    minWidth: 960,
    minHeight: 640,
    backgroundColor: '#0b0d10',
    show: false,
    autoHideMenuBar: true,
    title: 'Booklit',
    icon: path.join(__dirname, '..', 'electron-resources', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: true,
    },
  });

  if (state.maximized) mainWindow.maximize();

  mainWindow.once('ready-to-show', () => mainWindow.show());
  mainWindow.on('close', () => saveWindowState(mainWindow));

  // Camera + microphone are required for the live scan and voice checks.
  session.defaultSession.setPermissionRequestHandler((_wc, permission, callback) => {
    callback(['media', 'fullscreen', 'notifications', 'clipboard-sanitized-write'].includes(permission));
  });
  session.defaultSession.setPermissionCheckHandler((_wc, permission) =>
    ['media', 'fullscreen', 'notifications'].includes(permission)
  );

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isInternal(url)) return { action: 'allow' };
    shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (isInternal(url)) return;
    event.preventDefault();
    shell.openExternal(url);
  });

  mainWindow.webContents.on('did-fail-load', async (_event, errorCode, errorDescription) => {
    if (errorCode === -3) return; // aborted, not a real failure
    const { response } = await dialog.showMessageBox({
      type: 'warning',
      title: 'Booklit could not connect',
      message: 'Booklit could not reach the server.',
      detail: `${errorDescription}\n\nYour saved books are kept on this device. Check your connection and try again.`,
      buttons: ['Try again', 'Quit'],
      defaultId: 0,
      cancelId: 1,
    });
    if (response === 0) mainWindow.loadURL(APP_URL);
    else app.quit();
  });

  mainWindow.loadURL(APP_URL);
  return mainWindow;
}

function buildMenu() {
  const template = [
    ...(process.platform === 'darwin'
      ? [{ role: 'appMenu' }]
      : []),
    {
      label: 'File',
      submenu: [{ role: 'quit' }],
    },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { role: 'forceReload' },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
        ...(isDev ? [{ role: 'toggleDevTools' }] : []),
      ],
    },
    {
      label: 'Edit',
      submenu: [{ role: 'undo' }, { role: 'redo' }, { type: 'separator' }, { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }],
    },
    {
      label: 'Help',
      submenu: [
        {
          label: 'Booklit on the web',
          click: () => shell.openExternal(APP_ORIGIN),
        },
        {
          label: `Version ${app.getVersion()}`,
          enabled: false,
        },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    buildMenu();
    createWindow();
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
