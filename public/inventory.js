
import { ABILITIES, BASE_VALUES, CATEGORIES, LIMITS, MATERIALS, OCCUPANTS, PRESETS, QUALITIES, SMALL_AREA, TAGS,
  abilityCandidates } from './data.js';

export function seeded(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export function rollQuality(random) {
  const qualities = Object.entries(QUALITIES);
  let pick = random() * qualities.reduce((total, [, entry]) => total + entry.weight, 0);
  return qualities.find(([, entry]) => (pick -= entry.weight) < 0)[0];
}

export function normalizeSubject(input) {
  const name = String(input.name ?? '').trim();
  const owner = String(input.owner ?? '').trim();
  const { category, material } = input;
  const tags = Array.isArray(input.tags) ? [...new Set(input.tags)] : [];
  const width = Number(input.width);
  const height = Number(input.height);
  const kind = input.kind || '';
  if (!name || name.length > 30 || !owner || owner.length > 24 ||
      !Object.hasOwn(CATEGORIES, category) || !Object.hasOwn(MATERIALS, material) ||
      tags.length > 4 || tags.some((tag) => !Object.hasOwn(TAGS, tag)) ||
      (kind && !OCCUPANTS.some((entry) => entry.kind === kind))) throw new Error('请填写名称、队伍，并从词表选择类别、材质和最多四个标签。');
  if (!Number.isFinite(width) || !Number.isFinite(height) || width < LIMITS.minDimension ||
      height < LIMITS.minDimension || width > LIMITS.maxWidth || height > LIMITS.maxHeight) {
    throw new Error('裁剪后尺寸超出支持范围，请检查参考宽度和标记。');
  }
  if (input.image && (typeof input.image !== 'string' || !input.image.startsWith('data:image/jpeg;base64,'))) {
    throw new Error('裁剪图片格式不受支持。');
  }
  return { name, owner, category, material, tags, kind, width, height, image: input.image || null, icon: input.icon || '📦' };
}

export function registerItem(items, input, { id, random = Math.random, now = new Date().toISOString(), fixed = null } = {}) {
  if (typeof id !== 'string' || !id) throw new Error('物品需要稳定 ID。');
  const existing = items.find((item) => item.id === id);
  if (existing) return existing;
  const subject = normalizeSubject(input);
  const quality = fixed?.quality ?? rollQuality(random);
  const base = fixed?.base ?? BASE_VALUES.min + Math.floor(random() * (BASE_VALUES.max - BASE_VALUES.min + 1));
  const pool = abilityCandidates(subject.category, subject.tags, subject.width * subject.height <= SMALL_AREA);
  const ability = quality === 'white' ? null : fixed?.ability ?? pool[Math.floor(random() * pool.length)];
  if (!Object.hasOwn(QUALITIES, quality) || !Number.isInteger(base) || base < BASE_VALUES.min ||
      base > BASE_VALUES.max || (ability && !Object.hasOwn(ABILITIES, ability))) throw new Error('鉴定结果超出配置范围。');
  const key = ability && ABILITIES[ability].parameter;
  return { ...subject, id, quality, base, ability, params: key ? { [key]: subject[key] } : {},
    identifiedAt: now, source: fixed ? 'preset' : 'manual-photo' };
}

export function presetInventory() {
  return PRESETS.map((item) => registerItem([], { ...item, owner: '预设测试' },
    { id: 'preset-' + item.kind, fixed: item, now: '2026-12-08T00:00:00.000Z' }));
}

// Persist only the cropped result. A calibrated horizontal reference maps photo pixels to field units.
// One field unit represents one millimeter in the tabletop prototype.
export function calibratedSize(crop, referencePixels, referenceWidth) {
  if (![crop.width, crop.height, referencePixels, referenceWidth].every(Number.isFinite) ||
      crop.width <= 0 || crop.height <= 0 || referencePixels <= 0 || referenceWidth <= 0) {
    throw new Error('请标出同一照片中的参考宽度，再框选物品。');
  }
  const unitsPerPixel = referenceWidth / referencePixels;
  return { width: Math.round(crop.width * unitsPerPixel), height: Math.round(crop.height * unitsPerPixel) };
}