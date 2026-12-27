const { app, BrowserWindow, ipcMain, globalShortcut, Tray, Menu, Notification, nativeImage, screen } = require('electron');
const fs = require('fs');
const path = require('path');
const stickers = require('./stickers');
const quick = require('./quick');
const vault = require('./vault');

// Заметки лежат в «Документах», чтобы их было легко найти и скопировать.
const dataDir = () => process.env.LISTOK_DIR || path.join(app.getPath('documents'), 'Listok');
const dataFile = () => path.join(dataDir(), 'notes.json');

const MAC = process.platform === 'darwin';
// На Mac значок в строке меню мельче, а формат .ico не поддерживается.
const trayIcon = () => (MAC ? nativeImage.createFromPath(path.join(__dirname, 'icon.png')).resize({ width: 18, height: 18 }) : path.join(__dirname, 'icon.ico'));

let win;
let tray;
let quitting = false;
const HIDDEN = '--hidden';

// Mac не передаёт аргументы автозапуску, но сообщает о нём сам.
const startHidden = () => process.argv.includes(HIDDEN) || (MAC && app.getLoginItemSettings().wasOpenedAtLogin);

/* Автозапуск включает только сам человек: кнопкой в приложении или в трее. */
function autostart(on) {
  if (!app.isPackaged) return null;
  if (typeof on === 'boolean') {
    app.setLoginItemSettings({ openAtLogin: on, args: [HIDDEN] });
    updateTray();
  }
  return app.getLoginItemSettings({ args: [HIDDEN] }).openAtLogin;
}

function newNote() {
  showWindow();
  if (win) win.webContents.send('new-note');
}

// Программа живёт у часов, чтобы Ctrl+Alt+N и листки работали и без окна.
let hotkey = false;
const shown = new Set(); // иначе сборщик мусора унесёт уведомление вместе с кликом
function remind({ id, title, body }) {
  stickers.ring(id);
  if (!Notification.isSupported()) return;
  const n = new Notification({ title, body, silent: true, ...(MAC ? {} : { icon: path.join(__dirname, 'icon.ico') }) });
  shown.add(n);
  n.on('click', () => { showWindow(); if (win) win.webContents.send('sticker-event', { id, type: 'open' }); shown.delete(n); });
  n.on('close', () => shown.delete(n));
  n.on('failed', (_e, err) => { console.error('Уведомление не показано:', err); shown.delete(n); });
  n.show();
}

function updateTray() {
  if (!tray) {
    tray = new Tray(trayIcon());
    tray.setToolTip('Листок');
    tray.on('click', showWindow);
  }
  const auto = autostart();
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Открыть Листок', click: showWindow },
    { label: 'Быстрый листок' + (hotkey ? '\tCtrl+Alt+N' : ''), click: quick.show },
    { label: 'Новая заметка', click: newNote },
    { type: 'separator' },
    { label: 'Запускать при включении компьютера', type: 'checkbox', checked: !!auto, enabled: auto !== null, click: (item) => autostart(item.checked) },
    { label: 'Выход', click: () => app.quit() }
  ]));
}

function readJson(file) {
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!Array.isArray(data.notes) || !Array.isArray(data.folders)) throw new Error('bad format');
  return data;
}

function load() {
  const file = dataFile();
  const backup = file + '.bak';
  if (fs.existsSync(file)) {
    try {
      return { data: readJson(file) };
    } catch (err) {
      // Повреждённый файл не затираем, а откладываем в сторону.
      fs.copyFileSync(file, path.join(dataDir(), `notes.damaged-${Date.now()}.json`));
    }
  }
  if (fs.existsSync(backup)) {
    try {
      return { data: readJson(backup), restored: true };
    } catch {}
  }
  return { data: null };
}

function save(json) {
  try {
    const file = dataFile();
    fs.mkdirSync(dataDir(), { recursive: true });
    vault.daily();
    fs.writeFileSync(file + '.tmp', json, 'utf8');
    if (fs.existsSync(file)) {
      try { readJson(file); fs.copyFileSync(file, file + '.bak'); } catch {}
    }
    fs.renameSync(file + '.tmp', file);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

function createWindow() {
  win = new BrowserWindow({
    width: 1240,
    height: 800,
    minWidth: 860,
    minHeight: 580,
    frame: false,
    show: false,
    backgroundColor: '#161515',
    ...(MAC ? {} : { icon: path.join(__dirname, 'icon.ico') }),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      sandbox: true,
      backgroundThrottling: false,
      spellcheck: false
    }
  });
  win.loadFile(path.join(__dirname, 'ui', 'index.html'));
  win.once('ready-to-show', () => { if (!startHidden()) win.show(); });
  // Крестик прячет окно, а «Выход» есть в меню значка у часов.
  win.on('close', (e) => {
    if (quitting) return;
    e.preventDefault();
    win.hide();
    win.webContents.send('hidden');
  });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.on('closed', () => { win = null; if (!quitting) app.quit(); });
}

function showWindow() {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

if (!process.env.LISTOK_DIR && !app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.setAppUserModelId('app.listok.notes');
  app.on('second-instance', showWindow);
  app.on('activate', showWindow); // клик по значку в Dock на Mac
  app.on('before-quit', () => { quitting = true; stickers.quit(); quick.quit(); });

  app.whenReady().then(() => {
    ipcMain.handle('load', load);
    ipcMain.handle('save', (_e, json) => save(json));
    ipcMain.on('save-sync', (e, json) => { e.returnValue = save(json); });
    ipcMain.on('window', (_e, action) => {
      if (!win) return;
      if (action === 'min') win.minimize();
      if (action === 'max') win.isMaximized() ? win.unmaximize() : win.maximize();
      if (action === 'close') win.close();
    });
    ipcMain.handle('autostart', (_e, on) => autostart(on));
    ipcMain.on('stickers', (e, list) => {
      if (!win || e.sender !== win.webContents) return;
      stickers.sync(list);
    });
    ipcMain.on('quick-info', (e, info) => { if (win && e.sender === win.webContents) quick.update(info); });
    ipcMain.on('tray-hint', () => {
      if (tray && !MAC) tray.displayBalloon({ title: 'Листок остался у часов', content: (hotkey ? 'Ctrl+Alt+N — быстрый листок поверх любой программы. ' : '') + 'Закрыть совсем: правой кнопкой по значку, «Выход».' });
    });
    ipcMain.handle('hotkey', () => hotkey);
    ipcMain.on('remind', (e, n) => { if (win && e.sender === win.webContents) remind(n); });
    ipcMain.handle('cursor-outside', () => {
      const p = screen.getCursorScreenPoint(), b = win.getBounds();
      return p.x < b.x || p.y < b.y || p.x > b.x + b.width || p.y > b.y + b.height ? p : null;
    });
    vault.init(dataDir, readJson);
    quick.init((note) => { if (win) win.webContents.send('quick-note', note); });
    stickers.init((msg) => {
      if (!win) return;
      if (msg.type === 'open') showWindow();
      win.webContents.send('sticker-event', msg);
    });
    hotkey = globalShortcut.register('Control+Alt+N', quick.show);
    updateTray();
    createWindow();
  });

  app.on('window-all-closed', () => app.quit());
}
