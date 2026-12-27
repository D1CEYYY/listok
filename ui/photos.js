/* Картинки: уменьшаем до разумного размера, сохраняем файлом, в заметке лежит только имя. */
const photoUrl = (img) => 'listok://img/' + img.id;
const imageFiles = (data) => [...(data ? data.files : [])].filter((f) => f.type.startsWith('image/'));

async function savePhoto(file) {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, 1800 / Math.max(bmp.width, bmp.height));
  const cv = document.createElement('canvas');
  cv.width = Math.max(1, Math.round(bmp.width * k));
  cv.height = Math.max(1, Math.round(bmp.height * k));
  cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
  const blob = await new Promise((r) => cv.toBlob(r, 'image/webp', 0.9));
  const res = await api.imageSave(await blob.arrayBuffer());
  if (res.error) throw new Error(res.error);
  return { id: res.name, w: cv.width, h: cv.height };
}

function photoNode(img, { open, remove } = {}) {
  const box = document.createElement('figure');
  box.className = 'photo';
  box.style.setProperty('--tilt', ((parseInt(img.id.slice(0, 4), 16) % 50) / 10 - 2.5).toFixed(1) + 'deg');
  const pic = document.createElement('img');
  pic.src = photoUrl(img);
  pic.alt = 'Картинка из заметки';
  pic.width = img.w;
  pic.height = img.h;
  pic.draggable = false;
  if (open) pic.addEventListener('click', () => open(img));
  box.append(pic);
  if (remove) {
    const x = document.createElement('button');
    x.type = 'button';
    x.title = 'Убрать картинку';
    x.setAttribute('aria-label', 'Убрать картинку');
    x.innerHTML = '<svg viewBox="0 0 20 20"><path d="m5 5 10 10M15 5 5 15"/></svg>';
    x.addEventListener('click', () => remove(img, box));
    box.append(x);
  }
  return box;
}
