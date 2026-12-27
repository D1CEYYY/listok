// Запускает программу на отдельной папке данных и проверяет главное.
// node test/smoke.js            — из исходников
// node test/smoke.js <путь>     — собранную программу
const { _electron } = require('playwright-core');
const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');

const exe = process.argv[2];
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'listok-'));
const disk = () => JSON.parse(fs.readFileSync(path.join(dir, 'notes.json'), 'utf8'));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(what, check) {
  for (let i = 0; i < 60; i++) {
    try { if (await check()) return console.log('ok', what); } catch {}
    await wait(250);
  }
  throw new Error('не дождались: ' + what);
}

(async () => {
  const errors = [];
  const app = await _electron.launch({ ...(exe ? { executablePath: exe } : { args: [path.join(__dirname, '..')] }), env: { ...process.env, LISTOK_DIR: dir } });
  app.on('window', (w) => w.on('pageerror', (e) => errors.push(e.message)));
  const page = await app.firstWindow();
  page.on('pageerror', (e) => errors.push(e.message));
  await page.waitForSelector('#board .note');
  const find = (name) => app.windows().find((w) => w.url().endsWith(name));

  await page.click('.note.new .blank');
  await page.fill('#n-title', 'Проверка');
  await page.fill('#n-body', '☐ раз');
  await page.click('#n-desk');
  await until('заметка сохранилась', () => disk().notes.some((n) => n.title === 'Проверка' && n.body === '☐ раз'));
  await until('листок на столе открылся', async () => (await find('sticker.html').inputValue('#title')) === 'Проверка');
  await page.click('#n-done');
  await until('лист закрылся', () => page.isHidden('#overlay'));
  await until('быстрый листок готов', async () => (await find('quick.html').locator('#folder option').count()) === 2);
  const gone = new Promise((r) => app.process().once('exit', r));
  await app.evaluate(({ app: a }) => a.quit()).catch(() => {});
  await Promise.race([gone, wait(8000).then(() => { throw new Error('программа не закрылась'); })]);
  assert.deepEqual(errors, []);
  console.log('SMOKE OK', process.platform, process.arch);
})().catch((e) => { console.error(e); process.exit(1); });
