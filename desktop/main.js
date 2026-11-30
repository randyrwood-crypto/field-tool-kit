/* Field Tool Kit desktop app.
   Opens the Field Tool Kit website in its own window. The website keeps itself on this computer
   (service worker + local storage), so after the first sign-in it opens and saves work with no internet
   and uploads when the connection comes back. */
const { app, BrowserWindow, shell, Menu, dialog } = require('electron');
const path = require('path');
const fs = require('fs');

let APP_URL = process.env.FTK_URL || '';
try { APP_URL = APP_URL || JSON.parse(fs.readFileSync(path.join(__dirname, 'config.json'), 'utf8')).url; } catch (e) { }
APP_URL = (APP_URL || 'http://localhost:3000').replace(/\/+$/, '') + '/';
const ORIGIN = new URL(APP_URL).origin;

if (!app.requestSingleInstanceLock()) app.quit();
let win = null;

function createWindow() {
  win = new BrowserWindow({
    width: 1360, height: 900, minWidth: 900, minHeight: 600, show: false, backgroundColor: '#ffffff',
    title: 'Field Tool Kit', icon: path.join(__dirname, 'build', 'icon.png'), autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: true }
  });
  win.once('ready-to-show', () => win.show());
  // pages from the Field Tool Kit site stay in the app; anything else opens in the normal browser
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url === 'about:blank' || url === '' || url.startsWith(ORIGIN)) return { action: 'allow', overrideBrowserWindowOptions: { autoHideMenuBar: true, width: 1000, height: 900 } };
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith(ORIGIN) && !url.startsWith('file:')) { e.preventDefault(); if (/^https?:/.test(url)) shell.openExternal(url); } });
  // first start with no internet (nothing saved yet), or the site can't be reached: show a friendly page
  win.webContents.on('did-fail-load', (e, code, desc, url, isMain) => {
    if (isMain && code !== -3) win.loadFile(path.join(__dirname, 'offline.html'), { query: { url: APP_URL } });
  });
  win.loadURL(APP_URL);
}

app.whenReady().then(() => {
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    ...(process.platform === 'darwin' ? [{ role: 'appMenu' }] : []),
    { label: 'File', submenu: [{ label: 'Print…', accelerator: 'CmdOrCtrl+P', click: () => win && win.webContents.print() }, { type: 'separator' }, { role: process.platform === 'darwin' ? 'close' : 'quit' }] },
    { role: 'editMenu' },
    { label: 'View', submenu: [{ label: 'Go to sign-in page', click: () => win && win.loadURL(APP_URL) }, { role: 'reload' }, { type: 'separator' }, { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { type: 'separator' }, { role: 'togglefullscreen' }] },
    { role: 'windowMenu' },
    { label: 'Help', submenu: [{ label: 'About Field Tool Kit', click: () => dialog.showMessageBox({ type: 'info', title: 'Field Tool Kit', message: 'Field Tool Kit ' + app.getVersion(), detail: 'Connected to ' + ORIGIN + '\nWork is saved on this computer and uploads when you are online.' }) }] }
  ]));
  createWindow();
  // updates: new versions published on GitHub install themselves the next time the app restarts
  try { require('electron-updater').autoUpdater.checkForUpdatesAndNotify().catch(() => { }); } catch (e) { }
});
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
