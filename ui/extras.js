/* Картинки в открытом листе, напоминания и настройки. Подключается после app.js. */

/* ---------- картинки ---------- */
function renderPhotos(n) {
  const box = $('#n-photos');
  box.hidden = !(n.images && n.images.length);
  box.replaceChildren(...(n.images || []).map((img) => photoNode(img, {
    open: showPhoto,
    remove: (it) => {
      const at = n.images.indexOf(it);
      n.images.splice(at, 1);
      save();
      renderPhotos(n);
      toast('Картинка убрана', 'Вернуть', () => { n.images.splice(at, 0, it); save(); openId === n.id ? renderPhotos(n) : renderBoard(); });
    }
  })));
}
async function addPhotos(files) {
  const n = note(openId);
  if (!n || !files.length) return;
  for (const f of files) {
    try {
      (n.images ||= []).push(await savePhoto(f));
      n.updated = Date.now();
      save();
      if (openId !== n.id) { renderBoard(); continue; }
      renderPhotos(n);
      const last = $('#n-photos').lastElementChild;
      last.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      if (!Motion.calm()) last.animate([{ opacity: 0, scale: 1.5, rotate: '9deg' }, { opacity: 1, scale: 1, rotate: '0deg' }], Motion.bouncy);
    } catch { toast('Не получилось добавить эту картинку'); }
  }
}
function showPhoto(img) {
  const v = $('#viewer');
  $('img', v).src = photoUrl(img);
  v.hidden = false;
  if (!Motion.calm()) $('img', v).animate([{ opacity: 0, scale: 0.7 }, { opacity: 1, scale: 1 }], Motion.smooth);
}
$('#viewer').addEventListener('click', () => { $('#viewer').hidden = true; });
$('#sheet').addEventListener('paste', (e) => {
  const files = imageFiles(e.clipboardData);
  if (files.length) { e.preventDefault(); addPhotos(files); }
});
$('#n-photo').addEventListener('click', () => $('#n-file').click());
$('#n-file').addEventListener('change', (e) => { addPhotos([...e.target.files]); e.target.value = ''; });
document.addEventListener('dragover', (e) => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); });
document.addEventListener('drop', (e) => {
  if (!e.dataTransfer.types.includes('Files')) return;
  e.preventDefault();
  const files = imageFiles(e.dataTransfer);
  if (!files.length) return;
  if (!openId) newNote();
  addPhotos(files);
});

/* ---------- напоминания ---------- */
function soon(ts) {
  const d = new Date(ts), now = new Date(), next = new Date(now);
  next.setDate(now.getDate() + 1);
  const time = d.toLocaleTimeString('ru', { hour: '2-digit', minute: '2-digit' });
  if (d.toDateString() === now.toDateString()) return 'сегодня, ' + time;
  if (d.toDateString() === next.toDateString()) return 'завтра, ' + time;
  return d.toLocaleDateString('ru', { day: 'numeric', month: 'short' }) + ', ' + time;
}
const at = (days, h) => { const d = new Date(); d.setDate(d.getDate() + days); d.setHours(h, 0, 0, 0); return d.getTime(); };
const localValue = (ts) => new Date(ts - new Date(ts).getTimezoneOffset() * 60000).toISOString().slice(0, 16);

const bell = $('#bell');
function hideBell() { bell.hidden = true; }
function showBell() {
  const n = note(openId);
  const hour = Date.now() + 36e5;
  const picks = [['Через час', hour], ['Сегодня вечером, 19:00', at(0, 19)], ['Завтра утром, 9:00', at(1, 9)], ['Через неделю, 9:00', at(7, 9)]].filter(([, t]) => t > Date.now() + 6e4);
  $('#bell-picks').replaceChildren(...picks.map(([label, t]) => el('button', { type: 'button', onclick: () => remindAt(t) }, label)));
  $('#bell-time').value = localValue(n.remind || hour);
  $('#bell-off').hidden = !n.remind;
  bell.hidden = false;
  if (!Motion.calm()) bell.animate([{ opacity: 0, scale: 0.7 }, { opacity: 1, offset: 0.4 }, { opacity: 1, scale: 1 }], Motion.bouncy);
}
function remindAt(t) {
  const n = note(openId);
  if (!t || t <= Date.now()) return toast('Это время уже прошло');
  n.remind = t;
  save();
  hideBell();
  paintSheet(n);
  offerAutostart('Напомню ' + soon(t), 'Запускать Листок при включении компьютера, чтобы не пропустить?');
}
$('#n-bell').addEventListener('click', () => (bell.hidden ? showBell() : hideBell()));
$('#bell-set').addEventListener('click', () => remindAt(new Date($('#bell-time').value).getTime()));
$('#bell-off').addEventListener('click', () => { const n = note(openId); delete n.remind; save(); hideBell(); paintSheet(n); toast('Напоминание убрано'); });
$('#sheet').addEventListener('mousedown', (e) => { if (!bell.hidden && !bell.contains(e.target) && !e.target.closest('#n-bell')) hideBell(); });

// Срабатывает и то, что пропустили, пока ПК был выключен.
function checkReminders() {
  const due = alive().filter((n) => n.remind && n.remind <= Date.now());
  if (!due.length) return;
  for (const n of due) {
    delete n.remind;
    n.desk ||= {};
  }
  save();
  due.forEach((n) => api.remind({ id: n.id, title: n.title || 'Напоминание', body: n.body.slice(0, 160) }));
  if (openId) paintSheet(note(openId));
  renderBoard();
}

async function offerAutostart(text, ask) {
  // null: программа запущена не из установленной копии
  if ((await api.autostart()) !== false) return toast(text);
  toast(`${text}. ${ask}`, 'Да', async () => {
    await api.autostart(true);
    toast('Листок будет запускаться при включении компьютера');
  });
}

/* ---------- настройки ---------- */
const panel = $('#settings');
async function showSettings() {
  panel.hidden = false;
  if (!Motion.calm()) $('article', panel).animate([{ opacity: 0, scale: 0.6 }, { opacity: 1, offset: 0.35 }, { opacity: 1, scale: 1 }], Motion.bouncy);
  const auto = await api.autostart();
  $('#set-auto').closest('label').hidden = auto === null;
  $('#set-auto').checked = !!auto;
  const list = await api.copies();
  $('#set-copies').replaceChildren(...(list.length ? list.map((c) => {
    const day = new Date(c.day + 'T12:00').toLocaleDateString('ru', { day: 'numeric', month: 'long' });
    return el('li', {}, el('span', {}, `${day}, ${c.time ? c.time + ', до возврата' : 'начало дня'}`, el('small', {}, countText(c.count))),
      el('button', { type: 'button', onclick: () => restoreCopy(c.name) }, 'Вернуть'));
  }) : [el('li', {}, 'Первая копия появится завтра')]));
}
function hideSettings() { panel.hidden = true; }
async function restoreCopy(name) {
  clearTimeout(timer);
  timer = null;
  const saved = await api.save(JSON.stringify(state));
  const res = saved.ok ? await api.copyRestore(name) : { error: saved.error };
  if (res.error) return toast('Не удалось вернуть копию: ' + res.error);
  const before = state;
  const use = (next) => { state = next; cardNodes.clear(); save(); go('all'); };
  // Напоминания из прошлого второй раз не звенят.
  res.data.notes.forEach((n) => { if (n.remind <= Date.now()) delete n.remind; });
  use(res.data);
  hideSettings();
  toast('Заметки возвращены из копии', 'Отменить', () => use(before));
}
$('#gear').addEventListener('click', showSettings);
$('#set-close').addEventListener('click', hideSettings);
panel.addEventListener('mousedown', (e) => { if (e.target === panel) hideSettings(); });
$('#set-auto').addEventListener('change', async (e) => { e.target.checked = !!(await api.autostart(e.target.checked)); });

// Esc закрывает верхнее из открытого
function closeTop() {
  for (const box of [$('#viewer'), bell, panel]) if (!box.hidden) { box.hidden = true; return true; }
  return false;
}
