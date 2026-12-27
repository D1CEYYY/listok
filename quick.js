// Быстрый листок: одно маленькое окно, создаётся заранее и ждёт спрятанным, чтобы появляться сразу.
const { BrowserWindow, ipcMain, screen } = require('electron');
const path = require('path');

const SIZE = { width: 500, height: 350 };
let win = null;
let info = null; // папки, присланные главным окном
let ready = false;
let wanted = false;
let quitting = false;

function create() {
  win = new BrowserWindow({
    ...SIZE,
    title: 'Быстрый листок',
    frame: false, transparent: true, hasShadow: false, thickFrame: false,
    resizable: false, maximizable: false, minimizable: false, fullscreenable: false,
    skipTaskbar: true, alwaysOnTop: true, show: false,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, spellcheck: false, backgroundThrottling: false }
  });
  win.setAlwaysOnTop(true, 'screen-saver');
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.on('close', (e) => {
    if (quitting) return;
    e.preventDefault();
    win.webContents.send('quick-close');
  });
  win.on('blur', () => win.webContents.send('quick-blur'));
  win.loadFile(path.join(__dirname, 'ui', 'quick.html'));
}

function show() {
  if (!ready) { wanted = true; return; }
  if (!win.isVisible()) {
    const a = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
    win.setBounds({ x: Math.round(a.x + (a.width - SIZE.width) / 2), y: Math.round(a.y + Math.max(0, (a.height - SIZE.height) * 0.32)), ...SIZE });
    win.webContents.send('quick-show');
    win.show();
  }
  win.focus();
}

function init(onSave) {
  const mine = (e) => win && e.sender === win.webContents;
  ipcMain.on('quick-ready', (e) => {
    if (!mine(e)) return;
    ready = true;
    win.webContents.send('quick-info', info);
    if (wanted) { wanted = false; show(); }
  });
  ipcMain.on('quick-save', (e, note) => { if (mine(e)) onSave(note); });
  ipcMain.on('quick-hide', (e) => { if (mine(e)) win.hide(); });
}

function update(next) {
  info = next;
  if (!win) create();
  else if (ready) win.webContents.send('quick-info', info);
}

module.exports = { init, show, update, quit: () => { quitting = true; } };
