// Листки на рабочем столе: каждое окно — одна заметка.
// Данными владеет главное окно, листки только показывают их и присылают правки.
const { BrowserWindow, ipcMain, screen } = require('electron');
const path = require('path');

const SIZE = { width: 290, height: 300 };
const MIN = { width: 210, height: 190 };
const open = new Map(); // id -> { win, note }
let notify = () => {};
let quitting = false;

// «Свернуть всё» (Win+D) поднимает рабочий стол над всеми окнами, и листки прячутся под ним.
// Замечаем это и поднимаем листки, а когда человек вернулся к окнам, убираем их под активное окно.
let watchDesktop = () => {};
if (process.platform === 'win32') try {
  const koffi = require('koffi');
  const user32 = koffi.load('user32.dll');
  const Foreground = user32.func('intptr_t __stdcall GetForegroundWindow()');
  const ClassName = user32.func('int __stdcall GetClassNameW(intptr_t hwnd, _Out_ uint16_t *buf, int max)');
  const Next = user32.func('intptr_t __stdcall GetWindow(intptr_t hwnd, uint32_t cmd)');
  const Style = user32.func('intptr_t __stdcall GetWindowLongPtrW(intptr_t hwnd, int index)');
  const SetPos = user32.func('bool __stdcall SetWindowPos(intptr_t hwnd, intptr_t after, int x, int y, int w, int h, uint32_t flags)');
  const FLAGS = 0x1 | 0x2 | 0x10; // не менять размер, место и фокус
  const buf = new Uint16Array(64);
  const isDesktop = (h) => {
    const n = ClassName(h, buf, buf.length);
    const name = String.fromCharCode(...buf.subarray(0, n));
    return name === 'WorkerW' || name === 'Progman';
  };
  const isTopmost = (h) => (Number(Style(h, -20)) & 0x8) !== 0;
  const isBelow = (h, other) => {
    for (let p = Next(h, 3), i = 0; p && i < 2000; p = Next(p, 3), i++) if (p === other) return true;
    return false;
  };
  watchDesktop = () => {
    const front = Number(Foreground());
    if (!front) return;
    const items = [...open.values()].filter(({ win, note, ringing }) => !win.isDestroyed() && win.isVisible() && !note.top && !ringing);
    const own = items.map(({ win }) => Number(win.getNativeWindowHandle().readBigInt64LE(0)));
    if (own.includes(front) || [...open.values()].some(({ win }) => win.isFocused())) return;
    const desktop = isDesktop(front);
    items.forEach((item, i) => {
      if (desktop && !item.raised && isBelow(own[i], front)) {
        SetPos(own[i], -1, 0, 0, 0, 0, FLAGS);
        item.raised = true;
      } else if (!desktop && item.raised && !isTopmost(front)) {
        SetPos(own[i], front, 0, 0, 0, 0, FLAGS);
        item.raised = false;
      }
    });
  };
} catch (err) {
  console.error('Листки без слежения за рабочим столом:', err.message);
}
setInterval(() => { if (open.size) watchDesktop(); }, 250).unref();

function place(desk) {
  const width = Math.max(MIN.width, Math.round(desk.width || SIZE.width));
  const height = Math.max(MIN.height, Math.round(desk.height || SIZE.height));
  if (Number.isFinite(desk.x) && Number.isFinite(desk.y)) {
    // Монитор могли отключить: берём позицию, только если листок будет виден.
    const seen = screen.getAllDisplays().some(({ workArea: a }) =>
      desk.x + width / 2 > a.x && desk.x + width / 2 < a.x + a.width && desk.y + 20 > a.y && desk.y + 60 < a.y + a.height);
    if (seen) return { x: Math.round(desk.x), y: Math.round(desk.y), width, height };
  }
  const a = screen.getPrimaryDisplay().workArea;
  const i = open.size % 8;
  return { x: a.x + a.width - width - 30 - i * 34, y: a.y + 30 + i * 40, width, height };
}

function create(note) {
  const bounds = place(note.desk);
  const win = new BrowserWindow({
    ...bounds,
    title: 'Листок',
    frame: false, transparent: true, hasShadow: false, thickFrame: false,
    resizable: false, maximizable: false, minimizable: false, fullscreenable: false,
    skipTaskbar: true, show: false,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, spellcheck: false }
  });
  const item = { win, note, leaving: false, ready: false, ringing: false };
  if (note.top) win.setAlwaysOnTop(true);
  open.set(note.id, item);

  const moved = () => { if (!win.isDestroyed()) notify({ id: note.id, type: 'move', desk: win.getBounds() }); };
  let timer;
  win.on('focus', () => {
    if (!item.ringing) return;
    item.ringing = false;
    win.setAlwaysOnTop(!!item.note.top);
  });
  win.on('move', () => { clearTimeout(timer); timer = setTimeout(moved, 250); });
  win.on('close', (e) => {
    if (quitting || item.leaving) return;
    e.preventDefault(); // Alt+F4 на листке = убрать со стола
    notify({ id: note.id, type: 'unstick' });
  });
  win.on('closed', () => {
    clearTimeout(timer);
    if (open.get(note.id) === item) open.delete(note.id);
  });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.loadFile(path.join(__dirname, 'ui', 'sticker.html'));
  win.once('ready-to-show', () => { win.showInactive(); moved(); });
}

function sync(notes) {
  const ids = new Set(notes.map((n) => n.id));
  for (const [id, item] of [...open]) {
    if (!ids.has(id)) {
      item.leaving = true;
      open.delete(id);
      item.win.webContents.send('sticker-leave');
      setTimeout(() => { if (!item.win.isDestroyed()) item.win.close(); }, 230);
    }
  }
  for (const n of notes) {
    const item = open.get(n.id);
    if (!item) { create(n); continue; }
    const look = (x) => JSON.stringify([x.title, x.body, x.color, !!x.top, x.images]);
    const same = look(item.note) === look(n);
    if (!!item.note.top !== !!n.top) { item.raised = false; item.win.setAlwaysOnTop(!!n.top || item.ringing); }
    item.note = n;
    if (!same) item.win.webContents.send('sticker-note', n);
  }
}

// Напоминание: листок поднимается над окнами, пока человек его не тронет.
function ring(id) {
  const item = open.get(id);
  if (!item) return;
  item.ringing = true;
  item.raised = false;
  item.win.setAlwaysOnTop(true);
  if (item.ready) item.win.webContents.send('sticker-ring');
}

const bySender = (e) => [...open.values()].find((s) => s.win.webContents === e.sender);

function init(onEvent) {
  notify = onEvent;
  ipcMain.handle('sticker-load', (e) => bySender(e)?.note);
  ipcMain.on('sticker-send', (e, msg) => {
    const item = bySender(e);
    if (!item) return;
    if (msg.type === 'ready') {
      item.ready = true;
      if (item.ringing) item.win.webContents.send('sticker-ring');
      return;
    }
    if (msg.type === 'resize') {
      const b = item.win.getBounds();
      item.win.setBounds({ x: b.x, y: b.y, width: Math.max(MIN.width, Math.round(msg.width)), height: Math.max(MIN.height, Math.round(msg.height)) });
      if (msg.done) notify({ id: item.note.id, type: 'move', desk: item.win.getBounds() });
      return;
    }
    if (msg.type === 'edit') Object.assign(item.note, { title: msg.title, body: msg.body });
    notify({ ...msg, id: item.note.id });
  });
}

module.exports = { init, sync, ring, count: () => open.size, quit: () => { quitting = true; } };
