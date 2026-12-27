// Картинки заметок и копии по дням. Всё лежит рядом с notes.json.
const { protocol, ipcMain } = require('electron');
const fs = require('fs');
const path = require('path');
const { randomUUID } = require('crypto');

const IMAGE = /^[0-9a-f-]{36}\.webp$/;
const COPY = /^\d{4}-\d{2}-\d{2}(_\d{2}-\d{2}-\d{2})?\.json$/;
const DAYS = 14, EXTRA = 6;
const p2 = (n) => String(n).padStart(2, '0');

let root, readJson;
const images = () => path.join(root(), 'images');
const copies = () => path.join(root(), 'backups');
const current = () => path.join(root(), 'notes.json');

protocol.registerSchemesAsPrivileged([{ scheme: 'listok', privileges: { standard: true, secure: true } }]);

function stamp(withTime) {
  const d = new Date();
  const day = `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
  return withTime ? `${day}_${p2(d.getHours())}-${p2(d.getMinutes())}-${p2(d.getSeconds())}` : day;
}

const list = () => {
  try { return fs.readdirSync(copies()).filter((f) => COPY.test(f)).sort().reverse(); } catch { return []; }
};

function keep(withTime) {
  const target = path.join(copies(), stamp(withTime) + '.json');
  if (!fs.existsSync(current()) || fs.existsSync(target)) return;
  readJson(current()); // повреждённый файл в копии не берём
  fs.mkdirSync(copies(), { recursive: true });
  fs.copyFileSync(current(), target);
  const all = list();
  const old = [...all.filter((f) => f.length === 15).slice(DAYS), ...all.filter((f) => f.length !== 15).slice(EXTRA)];
  old.forEach((f) => fs.unlinkSync(path.join(copies(), f)));
}

// Первая запись за день сначала откладывает то, что было до неё.
let kept = '';
function daily() {
  if (kept === stamp()) return;
  try { keep(false); kept = stamp(); } catch (err) { console.error('Копия дня не сделана:', err.message); }
}

function info(name) {
  try {
    const data = readJson(path.join(copies(), name));
    const [day, time] = name.slice(0, -5).split('_');
    return { name, day, time: time ? time.slice(0, 5).replace('-', ':') : '', count: data.notes.filter((n) => !n.deleted).length };
  } catch { return null; }
}

// Картинки, которых нет ни в заметках, ни в одной копии, больше не нужны.
function clean() {
  try {
    const texts = [current(), current() + '.bak', ...list().map((f) => path.join(copies(), f))]
      .filter((f) => fs.existsSync(f)).map((f) => fs.readFileSync(f, 'utf8'));
    readJson(current());
    for (const f of fs.readdirSync(images())) {
      const file = path.join(images(), f);
      if (IMAGE.test(f) && !texts.some((t) => t.includes(f)) && Date.now() - fs.statSync(file).mtimeMs > 864e5) fs.unlinkSync(file);
    }
  } catch {}
}

function init(dataDir, parse) {
  root = dataDir;
  readJson = parse;
  protocol.handle('listok', (req) => {
    const name = new URL(req.url).pathname.slice(1);
    if (!IMAGE.test(name)) return new Response('', { status: 404 });
    try {
      return new Response(fs.readFileSync(path.join(images(), name)), { headers: { 'content-type': 'image/webp', 'cache-control': 'max-age=31536000' } });
    } catch { return new Response('', { status: 404 }); }
  });
  ipcMain.handle('image-save', (_e, data) => {
    try {
      const buf = Buffer.from(data);
      if (buf.toString('latin1', 0, 4) !== 'RIFF' || buf.toString('latin1', 8, 12) !== 'WEBP') throw new Error('не картинка');
      fs.mkdirSync(images(), { recursive: true });
      const name = randomUUID() + '.webp';
      fs.writeFileSync(path.join(images(), name), buf);
      return { name };
    } catch (err) { return { error: err.message }; }
  });
  ipcMain.handle('copies', () => list().map(info).filter(Boolean));
  ipcMain.handle('copy-restore', (_e, name) => {
    try {
      if (!COPY.test(name)) throw new Error('нет такой копии');
      const data = readJson(path.join(copies(), name));
      keep(true); // то, что было до возврата, тоже остаётся
      return { data };
    } catch (err) { return { error: err.message }; }
  });
  setTimeout(clean, 20000).unref();
}

module.exports = { init, daily };
