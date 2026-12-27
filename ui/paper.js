// Бумага, кожа стола и рваные края рисуются кодом, без картинок.
const Paper = (() => {
  function rng(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Размытый бесшовный шум с нормированным разбросом.
  function noise(size, rx, ry, rand) {
    let src = new Float32Array(size * size).map(() => rand() - 0.5);
    const pass = (r, step, line) => {
      if (!r) return;
      const out = new Float32Array(size * size);
      for (let l = 0; l < size; l++) {
        const at = (i) => l * line + ((i + size) % size) * step;
        let sum = 0;
        for (let i = -r; i <= r; i++) sum += src[at(i)];
        for (let i = 0; i < size; i++) {
          out[at(i)] = sum;
          sum += src[at(i + r + 1)] - src[at(i - r)];
        }
      }
      src = out;
    };
    for (let k = 0; k < 2; k++) { pass(rx, 1, size); pass(ry, size, 1); }
    let sq = 0;
    for (const v of src) sq += v * v;
    const dev = Math.sqrt(sq / src.length);
    return src.map((v) => v / dev);
  }

  // Прозрачный рельеф: ложится поверх любого цвета бумаги.
  function relief(size, layers, strength, max, seed) {
    const rand = rng(seed);
    const h = new Float32Array(size * size);
    for (const [rx, ry, w] of layers) noise(size, rx, ry, rand).forEach((v, i) => { h[i] += v * w; });
    const cv = document.createElement('canvas');
    cv.width = cv.height = size;
    const ctx = cv.getContext('2d');
    const img = ctx.createImageData(size, size);
    const get = (x, y) => h[((y + size) % size) * size + ((x + size) % size)];
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const l = (get(x + 1, y + 1) - get(x - 1, y - 1)) * strength;
      const i = (y * size + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = l > 0 ? 255 : 0;
      img.data[i + 3] = Math.min(Math.abs(l), max) * 255;
    }
    ctx.putImageData(img, 0, 0);
    return cv;
  }

  function wave(rand) {
    const v = Array.from({ length: 512 }, () => rand());
    return (x) => {
      const i = Math.floor(x), f = x - i, s = f * f * (3 - 2 * f);
      return v[i & 511] * (1 - s) + v[(i + 1) & 511] * s;
    };
  }

  function torn(canvas, w, h, seed, grain) {
    const dpr = Math.max(2, window.devicePixelRatio || 1);
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    canvas.style.width = w + 'px';
    canvas.style.height = h + 'px';
    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);
    const rand = rng(seed);

    // Для каждой стороны: край сердцевины и край лицевого слоя.
    const side = (length, deep) => {
      const a = wave(rand), b = wave(rand), c = wave(rand), d = wave(rand);
      const core = [], face = [];
      for (let p = 0; p <= length; p += 1.2) {
        const edge = 3 + a(p / 58) * 9 + b(p / 13) * 4 + rand() * 0.9;
        core.push([p, edge]);
        face.push([p, edge + Math.max(0.6, (c(p / 46) - 0.42) * deep) + d(p / 6) * 1.6]);
      }
      return { core, face };
    };
    const T = side(w, 22), B = side(w, 24), L = side(h, 7), R = side(h, 12);

    const shape = (k) => {
      const pts = [
        ...T[k].filter(([p]) => p > 9 && p < w - 9).map(([p, e]) => [p, e]),
        ...R[k].filter(([p]) => p > 9 && p < h - 9).map(([p, e]) => [w - e, p]),
        ...B[k].filter(([p]) => p > 9 && p < w - 9).reverse().map(([p, e]) => [p, h - e]),
        ...L[k].filter(([p]) => p > 9 && p < h - 9).reverse().map(([p, e]) => [e, p])
      ];
      const path = new Path2D();
      pts.forEach(([x, y], i) => (i ? path.lineTo(x, y) : path.moveTo(x, y)));
      path.closePath();
      return path;
    };
    const core = shape('core'), face = shape('face');

    ctx.fillStyle = '#4a78bd';
    ctx.fill(core);
    ctx.save();
    ctx.clip(core);
    for (let i = 0; i < w * 9; i++) {
      const x = rand() * w, near = rand() < 0.5;
      const y = near ? rand() * 34 : h - rand() * 34;
      ctx.strokeStyle = rand() < 0.55 ? `rgba(190,214,246,${rand() * 0.4})` : `rgba(16,42,92,${rand() * 0.45})`;
      ctx.lineWidth = 0.5;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (rand() - 0.5) * 7, y + (rand() - 0.5) * 3);
      ctx.stroke();
    }
    ctx.shadowColor = 'rgba(4,14,38,.75)';
    ctx.shadowBlur = 5 * dpr;
    const g = ctx.createLinearGradient(0, 0, w * 0.6, h);
    g.addColorStop(0, '#23498c');
    g.addColorStop(0.5, '#1c3f7e');
    g.addColorStop(1, '#17366d');
    ctx.fillStyle = g;
    ctx.fill(face);
    ctx.restore();

    ctx.save();
    ctx.clip(core);
    const pattern = ctx.createPattern(grain, 'repeat');
    pattern.setTransform(new DOMMatrix().scale(0.6));
    ctx.fillStyle = pattern;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }

  // Короткая blob-ссылка: длинная data-строка в CSS-переменной тормозит каждую карточку.
  const url = (cv) => {
    const bytes = Uint8Array.from(atob(cv.toDataURL().split(',')[1]), (c) => c.charCodeAt(0));
    return `url(${URL.createObjectURL(new Blob([bytes], { type: 'image/png' }))})`;
  };
  return { relief, torn, url };
})();
