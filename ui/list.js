/* Списки: ☐ в начале строки, клик по кружку ставит галочку.
   Поле ввода прозрачное, под ним лежит тот же текст с кружками и зачёркиванием. */
const isTask = (line) => /^[☐☑] /.test(line);
const progress = (body) => {
  const tasks = body.split('\n').filter(isTask);
  return { total: tasks.length, done: tasks.filter((l) => l[0] === '☑').length };
};

function drawLines(body, onTick) {
  const out = document.createDocumentFragment();
  body.split('\n').forEach((line, i) => {
    const row = document.createElement('div');
    row.className = 'ln';
    if (isTask(line)) {
      const done = line[0] === '☑';
      row.classList.toggle('done', done);
      const box = document.createElement('span');
      box.className = 'ck';
      box.textContent = line[0];
      if (onTick) {
        box.setAttribute('role', 'checkbox');
        box.setAttribute('aria-checked', done);
        box.addEventListener('click', (e) => { e.stopPropagation(); onTick(i); });
      }
      const text = document.createElement('span');
      text.className = 'tx';
      text.textContent = line.slice(2);
      row.append(box, ' ', text);
    } else if (line) row.textContent = line;
    else row.append(document.createElement('br'));
    out.append(row);
  });
  return out;
}

const flipLine = (body, i) => body.split('\n').map((l, k) => (k === i && isTask(l) ? (l[0] === '☐' ? '☑' : '☐') + l.slice(1) : l)).join('\n');

function checklist(area) {
  const wrap = document.createElement('div');
  wrap.className = 'lined';
  const mirror = document.createElement('div');
  mirror.className = 'mirror';
  mirror.id = area.id + '-mirror';
  mirror.setAttribute('aria-hidden', 'true');
  area.replaceWith(wrap);
  wrap.append(mirror, area);
  const css = getComputedStyle(area);
  mirror.style.font = css.font;
  mirror.style.letterSpacing = css.letterSpacing;

  const scroll = () => { mirror.style.transform = `translateY(${-area.scrollTop}px)`; };
  const sync = () => {
    mirror.style.width = area.clientWidth + 'px';
    mirror.replaceChildren(drawLines(area.value));
    scroll();
  };
  area.addEventListener('input', sync);
  area.addEventListener('scroll', scroll);
  new ResizeObserver(sync).observe(area);

  const lineStart = (pos) => area.value.lastIndexOf('\n', pos - 1) + 1;
  const isItem = (s) => isTask(area.value.slice(s, s + 2));
  const type = (text, from, to) => {
    // execCommand сохраняет отмену по Ctrl+Z
    area.focus();
    area.setSelectionRange(from, to);
    document.execCommand(text ? 'insertText' : 'delete', false, text);
  };
  area.addEventListener('click', () => {
    const pos = area.selectionStart;
    if (pos !== area.selectionEnd) return;
    const s = lineStart(pos), box = area.value[s];
    if (pos - s > 1 || !isItem(s)) return;
    type(box === '☐' ? '☑' : '☐', s, s + 1);
    const row = mirror.children[area.value.slice(0, s).split('\n').length - 1];
    if (row) row.classList.add('pop');
  });
  area.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
    const pos = area.selectionStart, s = lineStart(pos);
    if (pos !== area.selectionEnd || pos - s < 2 || !isItem(s)) return;
    e.preventDefault();
    // Enter на пустом пункте заканчивает список
    area.value.slice(s + 2, pos).trim() ? type('\n☐ ', pos, pos) : type('', s, pos);
  });
  function toggleItem() {
    const pos = area.selectionStart, s = lineStart(pos);
    if (isItem(s)) {
      type('', s, s + 2);
      const p = Math.max(s, pos - 2);
      area.setSelectionRange(p, p);
    } else {
      type('☐ ', s, s);
      area.setSelectionRange(pos + 2, pos + 2);
    }
  }
  toggleItem.sync = sync;
  return toggleItem;
}
