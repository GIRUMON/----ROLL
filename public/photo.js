
import { calibratedSize } from './inventory.js';

async function digest(data) {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', data));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export async function readPhoto(file) {
  if (!file || file.size > 25 * 1024 * 1024) throw new Error('请选择不超过 25 MB 的图片。');
  const source = await digest(await file.arrayBuffer());
  let bitmap;
  try { bitmap = await createImageBitmap(file); }
  catch { throw new Error('无法读取该图片，请使用 JPEG、PNG 或 WebP。'); }
  return { bitmap, source };
}

export async function cropPhoto(photo, box, viewWidth, referencePixels, referenceWidth) {
  const size = calibratedSize(box, referencePixels, referenceWidth);
  const scale = photo.bitmap.width / viewWidth;
  const ratio = Math.min(1, 440 / Math.max(box.width * scale, box.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(box.width * scale * ratio));
  canvas.height = Math.max(1, Math.round(box.height * scale * ratio));
  const context = canvas.getContext('2d');
  context.fillStyle = 'white';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(photo.bitmap, box.x * scale, box.y * scale, box.width * scale, box.height * scale,
    0, 0, canvas.width, canvas.height);
  const image = canvas.toDataURL('image/jpeg', 0.8);
  const fingerprint = await digest(new TextEncoder().encode(image));
  return { ...size, image, fingerprint, source: photo.source,
    region: { x: box.x / viewWidth, y: box.y / viewWidth, width: box.width / viewWidth, height: box.height / viewWidth } };
}

function sameRegion(a, b) {
  const width = Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x));
  const height = Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));
  const intersection = width * height;
  return intersection / (a.width * a.height + b.width * b.height - intersection) >= 0.55;
}

export function findPhotoMatch(items, crop) {
  return items.find((item) => item.photo && (item.photo.fingerprint === crop.fingerprint ||
    (item.photo.source === crop.source && sameRegion(item.photo.region, crop.region))));
}