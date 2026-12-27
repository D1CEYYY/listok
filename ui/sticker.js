(async () => {
  const $ = (s) => document.querySelector(s);
  const paper = $('.paper'), title = $('#title'), body = $('#body');
  const fibre = Paper.relief(256, [[0, 0, .45], [1, 1, 1], [3, 1, .7]], .013, .07, 11);
  document.documentElement.style.setProperty('--fibre', Paper.url(fibre));

  let shown = '';
  const toggleItem = checklist(body);
  const show = (n) => {
    paper.dataset.color = n.color;
    $('#top').setAttribute('aria-pressed', !!n.top);
    const ids = (n.images || []).map((i) => i.id).join();
    if (ids !== shown) {
      shown = ids;
      $('#photos').hidden = !ids;
      $('#photos').replaceChildren(...(n.images || []).map((i) => photoNode(i, { open: () => api.stickerSend({ type: 'open' }) })));
    }
    // Пока человек пишет здесь, его текст главнее эха из приложения.
    if (document.hasFocus()) return;
    if (title.value !== n.title) title.value = n.title;
    if (body.value !== n.body) { body.value = n.body; toggleItem.sync(); }
  };
  const first = await api.stickerLoad();
  if (!first) return;
  title.value = first.title;
  body.value = first.body;
  toggleItem.sync();
  show(first);
  api.onStickerNote(show);
  if (!Motion.calm()) {
    document.body.animate([{ opacity: 0, scale: 0.6, rotate: '-7deg' }, { opacity: 1, offset: 0.3 }, { opacity: 1, scale: 1, rotate: '0deg' }], Motion.bouncy);
    api.onStickerLeave(() => {
      document.body.animate([{}, { opacity: 0, scale: 0.6, rotate: '5deg' }], { duration: 210, easing: 'ease-in', fill: 'forwards' });
    });
  }

  const edit = () => api.stickerSend({ type: 'edit', title: title.value, body: body.value });
  title.addEventListener('input', edit);
  body.addEventListener('input', edit);
  title.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); body.focus(); } });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') document.activeElement.blur();
    if ((e.ctrlKey || e.metaKey) && !e.altKey && e.code === 'KeyL' && document.activeElement === body) { e.preventDefault(); toggleItem(); }
  });
  $('#top').addEventListener('click', () => api.stickerSend({ type: 'top' }));
  // Напоминание: листок качается, пока на него не нажмут (но не дольше минуты).
  let ring = null;
  const calmDown = () => { if (ring) ring.cancel(); ring = null; };
  api.onStickerRing(() => {
    calmDown();
    if (Motion.calm()) return;
    ring = document.body.animate([{ rotate: '0deg' }, { rotate: '3.2deg', offset: .08 }, { rotate: '-2.8deg', offset: .18 }, { rotate: '1.8deg', offset: .28 }, { rotate: '-1deg', offset: .38 }, { rotate: '0deg', offset: .48 }, { rotate: '0deg' }], { duration: 1500, iterations: 40 });
  });
  window.addEventListener('focus', calmDown);
  document.addEventListener('pointerdown', calmDown);
  api.stickerSend({ type: 'ready' });
  $('#open').addEventListener('click', () => api.stickerSend({ type: 'open' }));
  $('#off').addEventListener('click', () => api.stickerSend({ type: 'unstick' }));

  const grip = $('.grip');
  let from = null;
  const size = (e, done) => api.stickerSend({ type: 'resize', width: from.w + e.screenX - from.x, height: from.h + e.screenY - from.y, done });
  grip.addEventListener('pointerdown', (e) => {
    grip.setPointerCapture(e.pointerId);
    from = { x: e.screenX, y: e.screenY, w: window.innerWidth, h: window.innerHeight };
  });
  grip.addEventListener('pointermove', (e) => { if (from) size(e, false); });
  grip.addEventListener('pointerup', (e) => { if (from) { size(e, true); from = null; } });
  grip.addEventListener('pointercancel', () => { from = null; });
})();
