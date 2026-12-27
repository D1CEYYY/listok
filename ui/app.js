const $ = (s, root = document) => root.querySelector(s);
const COLORS = { cream: 'Кремовая', white: 'Белая', blue: 'Синяя', kraft: 'Крафт', coal: 'Графит' };
const RIM = 'M7 95 L.3 13 Q0 0 12 0 L82 0 Q91 0 96 7 L106 18 Q111 24 120 24 L164 24 Q176 24 175.5 36 L170 95 Q169 107 157 107 L19 107 Q8 107 7 95 Z';

let state;
let current = 'all'; // 'all' | 'trash' | id папки
let query = '';
let openId = null;

/* ---------- данные ---------- */
const uid = () => crypto.randomUUID();
const note = (id) => state.notes.find((n) => n.id === id);
const folder = (id) => state.folders.find((f) => f.id === id);
const alive = () => state.notes.filter((n) => !n.deleted);
const inFolder = (id) => (id === 'all' ? alive() : alive().filter((n) => n.folder === id));
const trashed = () => state.notes.filter((n) => n.deleted);
const hash = (s) => [...s].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7);

function firstRun() {
  const now = Date.now();
  return {
    version: 1,
    folders: [{ id: 'ideas', name: 'Идеи' }, { id: 'notes', name: 'Заметки' }],
    notes: [{
      id: uid(), folder: 'notes', color: 'cream', pinned: true, created: now, updated: now,
      title: 'С чего начать',
      body: '☐ Ctrl+N — новая заметка\n☐ Ctrl+Alt+N — быстрый листок поверх любой программы\n☐ Ctrl+V — вклеить в заметку скриншот или картинку\n☐ Перетащи лист на папку, чтобы переложить его, или за край окна, чтобы повесить на рабочий стол\n☐ Нажми на название на синей бумаге, чтобы переименовать папку\n\nСохраняется всё само.'
    }]
  };
}

let timer = null;
function save() {
  pushStickers();
  clearTimeout(timer);
  timer = setTimeout(async () => {
    timer = null;
    const res = await api.save(JSON.stringify(state));
    if (!res.ok) toast('Не удалось сохранить: ' + res.error, 'Повторить', save);
  }, 300);
}
window.addEventListener('beforeunload', () => {
  if (openId) commitEditor();
  if (timer) { clearTimeout(timer); api.saveSync(JSON.stringify(state)); }
});

/* ---------- мелочи ---------- */
function el(tag, props = {}, ...kids) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') node.className = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v);
  }
  node.append(...kids);
  return node;
}
function icon(name) {
  const t = document.createElement('template');
  t.innerHTML = `<svg aria-hidden="true"><use href="#i-${name}"/></svg>`;
  return t.content.firstChild;
}
function plural(n, one, few, many) {
  const a = n % 10, b = n % 100;
  return a === 1 && b !== 11 ? one : a >= 2 && a <= 4 && (b < 12 || b > 14) ? few : many;
}
const countText = (n) => `${n} ${plural(n, 'заметка', 'заметки', 'заметок')}`;
function when(ts) {
  const d = new Date(ts), now = new Date();
  if (d.toDateString() === now.toDateString()) return 'сегодня, ' + d.toLocaleTimeString('ru', { hour: '2-digit', minute: '2-digit' });
  const opts = { day: 'numeric', month: 'long' };
  if (d.getFullYear() !== now.getFullYear()) opts.year = 'numeric';
  return d.toLocaleDateString('ru', opts);
}

let toastTimer;
function hideToast() {
  const box = $('#toast');
  clearTimeout(toastTimer);
  if (box.hidden) return;
  if (Motion.calm()) { box.hidden = true; return; }
  box.animate([{}, { opacity: 0, translate: '0 24px', scale: 0.9 }], { duration: 220, easing: 'ease-in' })
    .finished.then(() => { box.hidden = true; }, () => {});
}
function toast(text, action, run) {
  const box = $('#toast');
  clearTimeout(toastTimer);
  box.getAnimations().forEach((a) => a.cancel());
  $('span', box).textContent = text;
  const btn = $('button', box);
  btn.hidden = !action;
  btn.textContent = action || '';
  btn.onclick = () => { hideToast(); run(); };
  box.hidden = false;
  if (!Motion.calm()) box.animate([{ opacity: 0, translate: '0 60px', scale: 0.8 }, { opacity: 1, offset: 0.4 }, { opacity: 1, translate: '0 0', scale: 1 }], Motion.bouncy);
  toastTimer = setTimeout(hideToast, 6000);
}

/* ---------- папки ---------- */
function folderArt() {
  const box = el('span', { class: 'in' }, el('i', { class: 'back' }));
  for (let i = 3; i > 0; i--) box.append(el('i', { class: 'leaf l' + i }));
  box.append(el('i', { class: 'glass' }));
  const t = document.createElement('template');
  t.innerHTML = `<svg class="rim" viewBox="0 0 176 107" aria-hidden="true"><path d="${RIM}"/></svg>`;
  box.append(t.content.firstChild);
  return el('span', { class: 'art' }, box);
}

function makeFolder(id) {
  const btn = el('button', { class: 'folder', type: 'button', onclick: () => go(id) },
    folderArt(), el('span', { class: 'name' }), el('span', { class: 'num' }));
  if (id === 'all') return btn;
  btn.addEventListener('dragover', (e) => { e.preventDefault(); btn.classList.add('drop'); });
  btn.addEventListener('dragleave', (e) => { if (!btn.contains(e.relatedTarget)) btn.classList.remove('drop'); });
  btn.addEventListener('drop', (e) => {
    e.preventDefault();
    btn.classList.remove('drop');
    const n = note(e.dataTransfer.getData('text/x-note'));
    if (!n || n.folder === id) return;
    n.folder = id;
    save();
    render(false, { id: n.id, to: btn });
    toast(`Переложено в «${folder(id).name}»`);
  });
  return btn;
}

// Кнопки папок живут между отрисовками, иначе листы и стекло не смогут плавно меняться.
const folderNodes = new Map();
function renderSide() {
  const nav = $('#folders');
  const first = !folderNodes.size;
  if (first) {
    nav.append(el('button', { class: 'folder add', type: 'button', onclick: addFolder },
      el('span', { class: 'art' }, el('i', {}, icon('plus'))), el('span', { class: 'name' }, 'Новая папка')));
  }
  const list = [{ id: 'all', name: 'Все заметки' }, ...state.folders];
  for (const [id, btn] of [...folderNodes]) {
    if (!list.some((f) => f.id === id)) { btn.remove(); folderNodes.delete(id); }
  }
  list.forEach((f, i) => {
    let btn = folderNodes.get(f.id);
    const born = !btn;
    if (born) folderNodes.set(f.id, btn = makeFolder(f.id));
    if (nav.children[i] !== btn) nav.insertBefore(btn, nav.children[i]);
    const count = inFolder(f.id).length;
    btn.title = f.name;
    btn.classList.toggle('on', current === f.id);
    current === f.id ? btn.setAttribute('aria-current', 'page') : btn.removeAttribute('aria-current');
    $('.name', btn).textContent = f.name;
    $('.num', btn).textContent = countText(count);
    [1, 2, 3].forEach((k) => $('.l' + k, btn).classList.toggle('gone', count < k));
    if (born && !first && !Motion.calm()) btn.animate([{ opacity: 0, scale: 0.5 }, { opacity: 1, scale: 1 }], Motion.bouncy);
  });
  const n = trashed().length;
  $('#trash em').textContent = n || '';
  $('#trash').classList.toggle('on', current === 'trash');
}

function go(id) {
  if (id !== current && !Motion.calm()) {
    $('#banner').animate([{ opacity: 0, translate: '-46px 0', rotate: '-2.5deg' }, { opacity: 1, offset: 0.35 }, { opacity: 1, translate: '0 0', rotate: '0deg' }], Motion.bouncy);
  }
  current = id;
  query = $('#q').value = '';
  $('#scroll').scrollTop = 0;
  render(true);
}

function addFolder() {
  const f = { id: uid(), name: 'Новая папка' };
  state.folders.push(f);
  save();
  go(f.id);
  $('#folders').scrollTop = 1e6;
  $('#title').focus();
  $('#title').select();
}

function removeFolder() {
  const f = folder(current);
  const index = state.folders.indexOf(f);
  const moved = inFolder(f.id);
  moved.forEach((n) => { n.deleted = Date.now(); });
  state.folders.splice(index, 1);
  save();
  go('all');
  toast(moved.length ? `Папка удалена, ${countText(moved.length)} в корзине` : 'Папка удалена', 'Вернуть', () => {
    state.folders.splice(index, 0, f);
    moved.forEach((n) => { delete n.deleted; });
    save();
    go(f.id);
  });
}

/* ---------- синяя рваная бумага ---------- */
let grain;
const ruler = document.createElement('canvas').getContext('2d');
// Рваную бумагу рисовать дорого, поэтому готовые листы храним.
const strips = new Map();
function strip(id, text) {
  ruler.font = getComputedStyle($('#title')).font;
  const room = Math.max(300, window.innerWidth - 300 + 78 - 34 - 210 - 190);
  const w = Math.round(Math.min(room, Math.max(330, ruler.measureText(text).width + 120)));
  const key = `${id}:${w}:${window.devicePixelRatio}`;
  let cv = strips.get(key);
  if (!cv) {
    cv = document.createElement('canvas');
    Paper.torn(cv, w, 112, hash(id) || 1, grain);
    if (strips.size > 24) strips.delete(strips.keys().next().value);
    strips.set(key, cv);
  }
  return cv;
}
function drawBanner() {
  const cv = strip(current, $('#title').value);
  const shown = $('#banner canvas');
  if (shown !== cv) shown.replaceWith(cv);
}
// Заранее, пока приложение простаивает, чтобы папки открывались без задержки.
function warmStrips() {
  const list = [...state.folders.slice(0, 12), { id: 'trash', name: 'Корзина' }];
  const next = () => {
    const f = list.shift();
    if (!f) return;
    strip(f.id, f.name);
    requestIdleCallback(next);
  };
  setTimeout(() => requestIdleCallback(next), 900);
}
function renderBanner() {
  const input = $('#title');
  const f = folder(current);
  input.readOnly = !f || !!query;
  input.tabIndex = input.readOnly ? -1 : 0;
  input.title = input.readOnly ? '' : 'Нажми, чтобы переименовать';
  input.value = query ? 'Поиск' : f ? f.name : current === 'trash' ? 'Корзина' : 'Все заметки';
  drawBanner();

  const del = $('#folder-del');
  del.hidden = !!query || !(f || (current === 'trash' && trashed().length));
  del.textContent = f ? 'Удалить папку' : 'Очистить корзину';
  del.dataset.sure = '';
}
$('#title').addEventListener('input', (e) => {
  const f = folder(current);
  if (!f) return;
  f.name = e.target.value.trim() || 'Без названия';
  save();
  drawBanner();
  renderSide();
});
$('#title').addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === 'Escape') e.target.blur(); });
$('#title').addEventListener('blur', renderBanner);

$('#folder-del').addEventListener('click', (e) => {
  if (folder(current)) return removeFolder();
  // Очистка необратима, поэтому нужен второй клик.
  if (!e.target.dataset.sure) {
    e.target.dataset.sure = '1';
    e.target.textContent = 'Точно стереть навсегда?';
    return;
  }
  state.notes = alive();
  save();
  render();
});

/* ---------- доска ---------- */
function visible() {
  let list;
  if (query) {
    const q = query.toLowerCase();
    list = alive().filter((n) => (n.title + '\n' + n.body).toLowerCase().includes(q));
  } else if (current === 'trash') {
    return trashed().sort((a, b) => b.deleted - a.deleted);
  } else list = inFolder(current);
  return list.sort((a, b) => !!b.pinned - !!a.pinned || b.updated - a.updated);
}

function act(name, label, run) {
  return el('button', { type: 'button', title: label, 'aria-label': label, onclick: (e) => { e.stopPropagation(); run(); } }, icon(name));
}

function card(n, i) {
  const h = hash(n.id);
  const inTrash = !!n.deleted;
  const acts = inTrash
    ? [act('back', 'Вернуть', () => { restore(n); })]
    : [act('desk', n.desk ? 'Убрать с рабочего стола' : 'На рабочий стол', () => { stick(n); renderBoard(); }), act('pin', n.pinned ? 'Открепить' : 'Закрепить', () => { n.pinned = !n.pinned; save(); render(); }), act('trash', 'В корзину', () => remove(n))];
  const body = el('div', { class: 'paper', 'data-color': n.color });
  if (n.title) body.append(el('h3', {}, n.title));
  if (n.images && n.images.length) {
    body.append(el('div', { class: 'shot', style: `background-image:url(${photoUrl(n.images[0])})` }, ...(n.images.length > 1 ? [el('b', {}, '+' + (n.images.length - 1))] : [])));
  }
  const text = el('p', {}, drawLines(n.body, inTrash ? null : (line) => {
    n.body = flipLine(n.body, line);
    save();
    renderBoard();
    const row = $(`#board .note[data-id="${n.id}"] p`).children[line];
    if (row) row.classList.add('pop');
  }));
  const { total, done } = progress(n.body);
  const about = n.remind && !inTrash ? 'напомню: ' + soon(n.remind) : n.desk && !inTrash ? 'на рабочем столе' : when(n.updated);
  body.append(text, el('small', {}, (total ? `${done} из ${total} · ` : '') + about), el('div', { class: 'acts' }, ...acts));
  const box = el('div', {
    class: 'note' + (n.pinned && !inTrash ? ' pinned' : ''), 'data-id': n.id, tabindex: 0, role: 'button',
    'aria-label': n.title || n.body.slice(0, 60) || 'Заметка',
    style: `--r:${((h % 300) / 100 - 1.5).toFixed(2)}deg;--t:${((h >> 9) % 5) - 2}deg;--i:${Math.min(i, 14)}`
  }, body, el('i', { class: 'tape' }));
  const open = () => (inTrash ? toast('Заметка в корзине', 'Вернуть', () => restore(n)) : openNote(n.id, box));
  box.addEventListener('click', open);
  box.addEventListener('keydown', (e) => { if (e.target === box && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); open(); } });
  if (!inTrash) {
    box.draggable = true;
    box.addEventListener('dragstart', (e) => { e.dataTransfer.setData('text/x-note', n.id); e.dataTransfer.effectAllowed = 'move'; });
    // Отпустили за краем окна: листок остаётся на рабочем столе в этом месте.
    box.addEventListener('dragend', async (e) => {
      if (e.dataTransfer.dropEffect !== 'none' || n.desk) return;
      const p = await api.cursorOutside();
      if (p) stick(n, { x: p.x - 145, y: p.y - 36 }).then(renderBoard);
    });
  }
  return box;
}

// Карточки не перескакивают: каждая едет со старого места на новое.
const inView = (y) => y > -300 && y < innerHeight + 300;
function spots() {
  const map = new Map();
  for (const c of $('#board').children) {
    const r = c.getBoundingClientRect();
    map.set(c.dataset.id || c.className, { node: c, x: r.x + r.width / 2, y: r.y + r.height / 2, w: c.offsetWidth, h: c.offsetHeight });
  }
  return map;
}

function sinkInto(spot, target) {
  const ghost = spot.node.cloneNode(true);
  ghost.removeAttribute('data-id');
  ghost.removeAttribute('tabindex');
  ghost.setAttribute('aria-hidden', 'true');
  ghost.classList.add('ghost');
  Object.assign(ghost.style, { left: spot.x - spot.w / 2 + 'px', top: spot.y - spot.h / 2 + 'px', width: spot.w + 'px', height: spot.h + 'px' });
  document.body.append(ghost);
  const t = target.getBoundingClientRect();
  ghost.animate([
    { translate: '0 0', scale: 1, opacity: 1 },
    { opacity: 1, offset: 0.7 },
    { translate: `${t.x + t.width / 2 - spot.x}px ${t.y + t.height / 2 - spot.y}px`, scale: 0.08, opacity: 0 }
  ], { duration: 430, easing: 'cubic-bezier(.5, 0, .25, 1)' }).finished.then(() => {
    ghost.remove();
    target.animate([{ scale: 1 }, { scale: 1.1, offset: 0.3 }, { scale: 1 }], { duration: 340, easing: 'ease-out' });
  }, () => ghost.remove());
}

// Неизменившиеся карточки остаются теми же элементами: меньше работы в первом кадре анимации.
const cardNodes = new Map();
function keptCard(n, i) {
  const sig = JSON.stringify([n.title, n.body, n.color, !!n.pinned, !!n.desk, !!n.deleted, n.remind ? soon(n.remind) : when(n.updated), n.images]);
  const had = cardNodes.get(n.id);
  if (had && had.sig === sig) return had.node;
  const node = card(n, i);
  cardNodes.set(n.id, { sig, node });
  return node;
}

function renderBoard(fresh, sink) {
  const board = $('#board');
  const old = fresh || Motion.calm() || !board.childElementCount ? null : spots();
  board.classList.toggle('fresh', !!fresh);
  const list = visible();
  const canAdd = !query && current !== 'trash';
  if (fresh) cardNodes.clear();
  const cards = list.map((n, i) => keptCard(n, i + 1));
  if (canAdd) {
    cards.unshift(!fresh && $('.new', board) || el('div', { class: 'note new', style: '--r:0deg;--i:0' },
      el('button', { class: 'blank', type: 'button', onclick: newNote }, icon('plus'), 'Новая заметка')));
  }
  if (!cards.length) {
    cards.push(el('div', { class: 'empty' }, query ? `Ничего не нашлось по запросу «${query}»` : 'В корзине пусто'));
  }
  const keep = new Set(cards);
  for (const c of [...board.children]) if (!keep.has(c)) c.remove();
  cards.forEach((c, i) => { if (board.children[i] !== c) board.insertBefore(c, board.children[i] || null); });
  if (!old) return;

  const now = spots();
  for (const [id, b] of now) {
    const a = old.get(id);
    if (!a) {
      if (inView(b.y)) b.node.animate([{ opacity: 0, scale: 0.7 }, { opacity: 1, scale: 1 }], Motion.bouncy);
    } else if (Math.hypot(a.x - b.x, a.y - b.y) > 8 && (inView(a.y) || inView(b.y))) {
      b.node.animate([{ translate: `${a.x - b.x}px ${a.y - b.y}px` }, { translate: '0 0' }], Motion.smooth);
    }
  }
  if (sink && old.has(sink.id) && !now.has(sink.id)) sinkInto(old.get(sink.id), sink.to);
}

function render(fresh, sink) {
  renderSide();
  renderBanner();
  renderBoard(fresh, sink);
}

function remove(n) {
  n.deleted = Date.now();
  save();
  render(false, { id: n.id, to: $('#trash') });
  toast('Заметка в корзине', 'Вернуть', () => restore(n));
}
function restore(n) {
  delete n.deleted;
  if (!folder(n.folder)) {
    if (!state.folders.length) state.folders.push({ id: uid(), name: 'Заметки' });
    n.folder = state.folders[0].id;
  }
  save();
  render();
}

/* ---------- открытый лист ---------- */
const sheet = $('#sheet'), overlay = $('#overlay'), nTitle = $('#n-title'), nBody = $('#n-body');

function newNote() {
  if (openId) closeNote();
  if (!state.folders.length) state.folders.push({ id: uid(), name: 'Заметки' });
  if (current === 'trash' || query) go('all');
  const now = Date.now();
  const n = { id: uid(), folder: folder(current) ? current : state.folders[0].id, title: '', body: '', color: 'cream', pinned: false, created: now, updated: now };
  state.notes.push(n);
  openNote(n.id, $('.note.new'));
}

// Поза, в которой лист точно накрывает карточку (или сжат в точку на другом элементе).
function pose(target) {
  if (!target || !target.isConnected) return 'translateY(70px) scale(.9)';
  const a = target.getBoundingClientRect(), b = sheet.getBoundingClientRect();
  const move = `translate(${a.x + a.width / 2 - b.x - b.width / 2}px, ${a.y + a.height / 2 - b.y - b.height / 2}px)`;
  if (!target.classList.contains('note')) return move + ' scale(.05)';
  return `${move} scale(${target.offsetWidth / b.width}, ${target.offsetHeight / b.height}) rotate(${target.style.getPropertyValue('--r') || '0deg'})`;
}
const still = (node) => node.getAnimations().forEach((a) => a.cancel());

// Стол отъезжает назад, пока открыт лист.
const FAR = 0.95;
function recede(on) {
  const app = $('#app');
  const from = getComputedStyle(app).scale;
  still(app);
  app.classList.toggle('far', on);
  return () => {
    if (!Motion.calm()) app.animate([{ scale: from === 'none' ? 1 : from }, { scale: on ? FAR : 1 }], Motion.smooth);
  };
}

function paintSheet(n) {
  sheet.dataset.color = n.color;
  sheet.classList.toggle('pinned', !!n.pinned);
  $('#n-pin').setAttribute('aria-pressed', !!n.pinned);
  $('#n-desk').setAttribute('aria-pressed', !!n.desk);
  $('#n-bell').setAttribute('aria-pressed', !!n.remind);
  $('#n-bell').title = n.remind ? 'Напомню: ' + soon(n.remind) : 'Напомнить';
  for (const b of $('#swatches').children) b.setAttribute('aria-pressed', b.dataset.color === n.color);
}

function openNote(id, from) {
  const n = note(id);
  openId = id;
  $('#app').inert = true;
  nTitle.value = n.title;
  nBody.value = n.body;
  $('#n-folder').replaceChildren(...state.folders.map((f) => {
    const o = el('option', { value: f.id }, f.name);
    o.selected = f.id === n.folder;
    return o;
  }));
  paintSheet(n);
  renderPhotos(n);
  toggleItem.sync();
  hideBell();
  still(sheet);
  overlay.classList.remove('out');
  overlay.hidden = false;
  nBody.scrollTop = 0;
  if (!Motion.calm()) {
    const start = pose(from);
    sheet.animate([{ transform: start, opacity: 0 }, { opacity: 1, offset: 0.16 }, { transform: 'none', opacity: 1 }], Motion.smooth);
  }
  recede(true)();
  if (n.title || n.body || (n.images && n.images.length)) { nBody.focus(); nBody.setSelectionRange(n.body.length, n.body.length); } else nTitle.focus();
}

function commitEditor() {
  const n = note(openId);
  if (!n || (n.title === nTitle.value && n.body === nBody.value)) return;
  n.title = nTitle.value;
  n.body = nBody.value;
  n.updated = Date.now();
  save();
}

const isBlank = (n) => !n.title.trim() && !n.body.trim() && !(n.images && n.images.length);
function closeNote(into) {
  if (!openId) return;
  commitEditor();
  const n = note(openId);
  openId = null;
  hideBell();
  const blank = isBlank(n);
  if (blank) { state.notes = state.notes.filter((x) => x !== n); save(); }
  $('#app').inert = false;
  render();
  const card = blank ? $('#board .note.new') : $(`#board .note[data-id="${n.id}"]`);
  const target = into || card;
  if (!blank && card) card.focus({ focusVisible: false, preventScroll: true });
  const done = () => { if (!openId) overlay.hidden = true; };
  // Если закрыли на полпути, лист продолжает с того места, где он сейчас.
  const now = getComputedStyle(sheet);
  const pick = { transform: now.transform, opacity: now.opacity };
  still(sheet);
  const settle = recede(false);
  const end = pose(target);
  settle();
  overlay.classList.add('out');
  if (Motion.calm()) return done();
  if (target === card && card) card.animate([{ opacity: 0 }, { opacity: 0, offset: 0.35 }, { opacity: 1, offset: 0.6 }, { opacity: 1 }], { duration: Motion.smooth.duration });
  sheet.animate([pick, { transform: end }], { ...Motion.smooth, fill: 'forwards' });
  sheet.animate([{ opacity: pick.opacity }, { opacity: 1, offset: 0.35 }, { opacity: 0, offset: 0.7 }, { opacity: 0 }], { duration: Motion.smooth.duration, fill: 'forwards' })
    .finished.then(done, done);
}

nTitle.addEventListener('input', commitEditor);
nBody.addEventListener('input', commitEditor);
nTitle.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); nBody.focus(); } });
overlay.addEventListener('mousedown', (e) => { if (e.target === overlay) closeNote(); });
$('#n-done').addEventListener('click', () => closeNote());
$('#n-pin').addEventListener('click', () => { const n = note(openId); n.pinned = !n.pinned; paintSheet(n); save(); });
$('#n-folder').addEventListener('change', (e) => { note(openId).folder = e.target.value; save(); });
$('#n-del').addEventListener('click', () => {
  const n = note(openId);
  commitEditor();
  if (isBlank(n)) return closeNote();
  n.deleted = Date.now();
  save();
  closeNote($('#trash'));
  toast('Заметка в корзине', 'Вернуть', () => restore(n));
});
for (const [id, label] of Object.entries(COLORS)) {
  $('#swatches').append(el('button', { type: 'button', 'data-color': id, title: label, 'aria-label': label, onclick: () => { const n = note(openId); n.color = id; paintSheet(n); save(); } }));
}

const toggleItem = checklist(nBody);
$('#n-check').addEventListener('mousedown', (e) => e.preventDefault());
$('#n-check').addEventListener('click', toggleItem);

/* ---------- листки на рабочем столе ---------- */
const ideas = () => folder('ideas') || state.folders[0];
let sentInfo = '';
function pushFolders() {
  const info = { folders: state.folders.map(({ id, name }) => ({ id, name })), home: ideas() ? ideas().id : '' };
  const text = JSON.stringify(info);
  if (text === sentInfo) return;
  sentInfo = text;
  api.quickInfo(info);
}
function addQuick(q) {
  if (!state.folders.length) state.folders.push({ id: uid(), name: 'Заметки' });
  const now = Date.now();
  const n = { id: uid(), folder: (folder(q.folder) || ideas()).id, title: q.title, body: q.body, color: COLORS[q.color] ? q.color : 'cream', pinned: false, created: now, updated: now };
  if (q.desk) n.desk = {};
  if (Array.isArray(q.images) && q.images.length) n.images = q.images;
  state.notes.push(n);
  save();
  openId ? renderBoard() : render();
}
function pushStickers() {
  pushFolders();
  api.stickers(alive().filter((n) => n.desk).map(({ id, title, body, color, desk, top, images }) => ({ id, title, body, color, desk, top: !!top, images: images || [] })));
}
async function stick(n, spot = {}) {
  if (n.desk) delete n.desk; else n.desk = spot;
  save();
  if (!n.desk) return toast('Листок убран с рабочего стола');
  await offerAutostart('Листок на рабочем столе', 'Показывать его после включения ПК?');
}
$('#n-desk').addEventListener('click', () => { const n = note(openId); stick(n); paintSheet(n); });
api.onSticker((msg) => {
  const n = note(msg.id);
  if (!n) return;
  if (msg.type === 'open') {
    if (openId && openId !== n.id) closeNote();
    if (!openId) openNote(n.id);
    return;
  }
  if (msg.type === 'move') { if (n.desk) { n.desk = msg.desk; save(); } return; }
  if (msg.type === 'unstick') delete n.desk;
  if (msg.type === 'top') n.top = !n.top;
  if (msg.type === 'edit') {
    n.title = msg.title;
    n.body = msg.body;
    n.updated = Date.now();
    if (openId === n.id) { nTitle.value = n.title; nBody.value = n.body; toggleItem.sync(); }
  }
  save();
  if (openId === n.id) paintSheet(n); else renderBoard();
});

/* ---------- окно и клавиши ---------- */
document.querySelectorAll('[data-win]').forEach((b) => b.addEventListener('click', () => api.window(b.dataset.win)));
$('#trash').addEventListener('click', () => go('trash'));
$('#q').addEventListener('input', (e) => { query = e.target.value.trim(); renderBanner(); renderBoard(); });
$('#q').addEventListener('keydown', (e) => { if (e.key === 'Escape') { query = e.target.value = ''; e.target.blur(); render(); } });
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && closeTop()) return e.preventDefault();
  if (e.key === 'Escape' && openId) { e.preventDefault(); return closeNote(); }
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
  // code, а не key: работает и в русской раскладке
  if (e.code === 'KeyN') { e.preventDefault(); newNote(); }
  if (e.code === 'KeyF' && !openId) { e.preventDefault(); $('#q').focus(); }
  if (e.code === 'KeyL' && document.activeElement === nBody) { e.preventDefault(); toggleItem(); }
});
// Край списка пружинит, как на айфоне.
{
  const area = $('#scroll');
  let pull = 0, release;
  area.addEventListener('wheel', (e) => {
    if (e.ctrlKey || Motion.calm()) return;
    const top = area.scrollTop <= 0 && e.deltaY < 0;
    const bottom = area.scrollTop + area.clientHeight >= area.scrollHeight - 1 && e.deltaY > 0;
    if (!top && !bottom) return;
    pull = Math.max(-64, Math.min(64, pull - e.deltaY * 0.22 * (1 - Math.abs(pull) / 64)));
    area.style.transition = 'translate .14s ease-out';
    area.style.translate = `0 ${pull}px`;
    clearTimeout(release);
    release = setTimeout(() => {
      pull = 0;
      area.style.transition = 'translate var(--smooth-t) var(--smooth)';
      area.style.translate = '0 0';
    }, 110);
  }, { passive: true });
}
let resizeTimer;
window.addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(drawBanner, 80); });

function today() {
  const d = new Date();
  $('#day').textContent = d.getDate();
  $('#month').textContent = d.toLocaleDateString('ru', { month: 'long', day: 'numeric' }).replace(/^\d+\s*/, '') + ', ' + d.toLocaleDateString('ru', { weekday: 'long' });
}

(async () => {
  await new Promise((r) => document.addEventListener('DOMContentLoaded', r, { once: true }));
  const fibre = Paper.relief(256, [[0, 0, .45], [1, 1, 1], [3, 1, .7]], .013, .07, 11);
  const leather = Paper.relief(512, [[0, 0, .3], [1, 1, 1], [3, 1, 1]], .015, .07, 23);
  grain = Paper.relief(256, [[0, 0, .4], [1, 1, 1], [4, 2, 1.1]], .026, .12, 5);
  document.documentElement.style.setProperty('--fibre', Paper.url(fibre));
  document.documentElement.style.setProperty('--leather', Paper.url(leather));
  await Promise.all([document.fonts.load('700 33px Inter', 'Идеи'), document.fonts.load('700 33px Inter', 'Ideas')]);

  const { data, restored } = await api.load();
  state = data || firstRun();
  today();
  setInterval(today, 60000);
  render(true);
  api.onNewNote(newNote);
  api.onQuickNote(addQuick);
  checkReminders();
  setInterval(checkReminders, 5000);
  // Один раз объясняем, куда делось окно.
  api.onHidden(() => {
    if (state.trayHint) return;
    state.trayHint = true;
    save();
    api.trayHint();
  });
  api.hotkey().then((ok) => { if (!ok) toast('Ctrl+Alt+N занято другой программой. Быстрый листок есть в меню у часов'); });
  warmStrips();
  if (!data) save(); else pushStickers();
  if (restored) toast('Файл заметок был повреждён, открыта последняя копия');
})();
