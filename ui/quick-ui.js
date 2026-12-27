(() => {
  const $ = (s) => document.querySelector(s);
  const paper = $('.paper'), text = $('#text'), folder = $('#folder'), desk = $('#stick');
  const COLORS = { cream: 'Кремовая', white: 'Белая', blue: 'Синяя', kraft: 'Крафт', coal: 'Графит' };
  const fibre = Paper.relief(256, [[0, 0, .45], [1, 1, 1], [3, 1, .7]], .013, .07, 11);
  document.documentElement.style.setProperty('--fibre', Paper.url(fibre));

  let home = '';
  let open = false;
  let images = [];
  const toggleItem = checklist(text);
  const blank = () => !text.value.trim() && !images.length;
  function paintPhotos() {
    $('#photos').hidden = !images.length;
    $('#photos').replaceChildren(...images.map((i) => photoNode(i, { remove: (it) => { images = images.filter((x) => x !== it); paintPhotos(); } })));
  }
  document.addEventListener('paste', async (e) => {
    const files = imageFiles(e.clipboardData);
    if (!files.length) return;
    e.preventDefault();
    for (const f of files) { try { images.push(await savePhoto(f)); } catch {} }
    paintPhotos();
  });

  const paint = (id) => {
    paper.dataset.color = id;
    for (const b of $('#swatches').children) b.setAttribute('aria-pressed', b.dataset.color === id);
  };
  for (const [id, label] of Object.entries(COLORS)) {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.color = id;
    b.title = label;
    b.setAttribute('aria-label', label);
    b.addEventListener('click', () => { paint(id); text.focus(); });
    $('#swatches').append(b);
  }

  function reset() {
    text.value = '';
    toggleItem.sync();
    images = [];
    paintPhotos();
    localStorage.removeItem('draft');
    paint('cream');
    desk.setAttribute('aria-pressed', 'false');
    folder.value = home;
  }

  // Короткая первая строка становится названием, как в «Заметках» на айфоне.
  function split(raw) {
    const value = raw.replace(/^\s*\n/, '').trimEnd();
    const cut = value.indexOf('\n');
    const first = (cut < 0 ? value : value.slice(0, cut)).trim();
    if (first.length > 60 || /^[☐☑]/.test(first)) return { title: '', body: value };
    return { title: first, body: cut < 0 ? '' : value.slice(cut + 1).replace(/^\n+/, '') };
  }

  async function close(keep) {
    if (!open) return;
    open = false;
    if (keep && !blank()) {
      api.quickSave({ ...split(text.value), color: paper.dataset.color, folder: folder.value, images, desk: desk.getAttribute('aria-pressed') === 'true' });
    }
    if (!Motion.calm()) {
      const to = keep ? { opacity: 0, scale: 0.55, translate: '0 -40px' } : { opacity: 0, scale: 0.8, translate: '0 50px', rotate: '5deg' };
      await document.body.animate([{}, to], { duration: 190, easing: 'ease-in' }).finished.catch(() => {});
    }
    if (open) return; // успели открыть снова
    document.body.classList.remove('on');
    reset();
    api.quickHide();
  }

  api.onQuick('show', () => {
    open = true;
    document.body.classList.add('on');
    text.focus();
    text.setSelectionRange(text.value.length, text.value.length);
    if (!Motion.calm()) {
      document.body.animate([{ opacity: 0, scale: 0.6, translate: '0 -50px' }, { opacity: 1, offset: 0.25 }, { opacity: 1, scale: 1, translate: '0 0' }], Motion.bouncy);
    }
  });
  api.onQuick('close', () => close(true));
  // Пустой листок уходит сам, начатый остаётся поверх окон.
  api.onQuick('blur', () => { if (blank()) close(false); });
  api.onQuick('info', (info) => {
    const chosen = open ? folder.value : '';
    home = info.home;
    folder.replaceChildren(...info.folders.map((f) => new Option(f.name, f.id)));
    folder.value = info.folders.some((f) => f.id === chosen) ? chosen : home;
  });

  // Черновик переживает выключение программы.
  text.value = localStorage.getItem('draft') || '';
  toggleItem.sync();
  text.addEventListener('input', () => localStorage.setItem('draft', text.value));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) { e.preventDefault(); close(true); }
    if ((e.ctrlKey || e.metaKey) && !e.altKey && e.code === 'KeyL') { e.preventDefault(); toggleItem(); }
  });
  $('#done').addEventListener('click', () => close(true));
  $('#drop').addEventListener('click', () => close(false));
  desk.addEventListener('click', () => {
    desk.setAttribute('aria-pressed', desk.getAttribute('aria-pressed') !== 'true');
    text.focus();
  });
  paint('cream');
  document.fonts.load('17px Inter', 'Идея').finally(() => api.quickReady());
})();
