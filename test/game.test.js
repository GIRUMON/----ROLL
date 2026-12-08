
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ABILITIES, RECIPES, VERSION } from '../public/data.js';
import { canPlace, corners, findPlacement, normalizeAngle } from '../public/geometry.js';
import { calibratedSize, presetInventory, registerItem, rollQuality, seeded } from '../public/inventory.js';
import { findPhotoMatch } from '../public/photo.js';
import { scoreBuild } from '../public/rules.js';
import { finishBuild, persistItem, readInventory, readRecords } from '../public/storage.js';

const item = (id, overrides = {}) => ({
  id, name: id, base: 5, quality: 'white', category: 'daily', material: 'paper',
  tags: [], kind: '', width: 40, height: 40, params: {}, ...overrides,
});
const powered = (id, ability, overrides = {}) => item(id, { quality: 'green', ability, ...overrides });
const place = (item, x = 160, y = 100, angle = 0, targetId = '') => ({ item, x, y, angle, targetId });
const score = (...items) => scoreBuild(items.map((entry) => place(entry)));
const mult = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, actual + ' vs ' + expected);

test('core phases run in order; recipe and exact final score come from the engine', () => {
  const placements = [
    place(powered('a', 'categoryBase', { kind: 'notebook', params: { category: 'stationery' } })),
    place(powered('b', 'whiteDouble')),
    place(item('c', { category: 'stationery', kind: 'pencil' })),
    place(powered('d', 'whiteAdd')),
    place(powered('e', 'categoryMult', { params: { category: 'daily' } })),
  ];
  // The desk kit and five-item recipes match. Paper archive also requires a write tag.
  const result = scoreBuild(placements);
  assert.equal(result.base, '36');
  mult(result.multiplier, 1.15 * 1.35 * 1.15 * 1.11);
  assert.equal(result.score, '71');
  assert.deepEqual(result.events.map(({ stage }) => stage), [
    'base', 'base', 'base', 'base', 'base', 'baseAdd', 'baseBoost', 'add', 'multiply', 'recipe', 'recipe',
  ]);
  assert.deepEqual(result, scoreBuild([...placements].reverse()));
  assert.equal(result.version, VERSION);
});

test('base abilities apply to each matching item, then white doubling and lowest echo', () => {
  const white = item('a');
  assert.equal(score(white, powered('b', 'materialBase', { params: { material: 'paper' } })).base, '16');
  assert.equal(score(white, powered('b', 'categoryKindsBase', { category: 'tool' })).base, '16');
  assert.equal(score(white, powered('b', 'smallBase', { width: 200 })).base, '13');
  const result = score(white, powered('b', 'smallBase'), powered('c', 'whiteDouble'), powered('d', 'lowEcho'));
  // 4 × 5 + 4 × 3 + 8 extra for doubling the white card + 16 for its echo.
  assert.equal(result.base, '56');
  assert.match(result.events.find(({ stage }) => stage === 'baseEcho').detail, /^a /);
});

test('additive and conditional multipliers use exact counts and do not exclude their source', () => {
  const sample = item('a', { material: 'wood' });
  for (const [ability, params, expected] of [
    ['whiteAdd', {}, 1.15], ['smallAdd', {}, 1.24], ['materialAdd', { material: 'paper' }, 1.15],
    ['materialKindsAdd', {}, 1.24], ['qualityKindsAdd', {}, 1.30], ['soloRareMult', {}, 1.35],
    ['categoryMult', { category: 'daily' }, 1.35],
  ]) mult(score(sample, powered('b', ability, { params })).multiplier, expected);
  const veto = score(item('a', { quality: 'red' }), powered('b', 'soloRareMult', { quality: 'gold' }));
  assert.equal(veto.status.b, false);
  assert.equal(veto.multiplier, 1.25); // Only the gold/red recipe.
});

test('copy and repeat resolve to ordinary effects once per source, preserving original parameters', () => {
  const ordinary = powered('c', 'categoryBase', { params: { category: 'tool' } });
  const placements = [
    place(powered('a', 'copy'), 60, 60, 0, 'b'),
    place(powered('b', 'repeat'), 100, 100, 0, 'c'),
    place(ordinary),
    place(item('d', { category: 'tool' })),
  ];
  const loop = scoreBuild(placements);
  assert.equal(loop.base, '26');
  assert.equal(loop.status.a, false);
  assert.equal(loop.status.b, true);

  placements[0].targetId = 'c';
  const copied = scoreBuild(placements);
  assert.equal(copied.base, '29');
  assert.equal(copied.events.filter(({ stage }) => stage === 'baseAdd').length, 3);
  assert.deepEqual(copied.events.find(({ sourceIds, stage }) => sourceIds[0] === 'a' && stage === 'baseAdd').sourceIds, ['a', 'c']);
  assert.throws(() => scoreBuild([placements[0], placements[0]]), /重复/);
});

test('recipe catalog is fixed and each match is counted once with explicit amplification', () => {
  assert.equal(Object.keys(ABILITIES).length, 16);
  assert.equal(new Set(RECIPES.map(({ id }) => id)).size, 24);
  const result = score(
    powered('a', 'recipeMult', { kind: 'notebook' }),
    item('b', { kind: 'pencil' }),
    powered('c', 'categoryBase', { kind: 'pencil', params: { category: 'food' } }),
  );
  assert.deepEqual(result.recipes, ['desk-kit']);
  assert.equal(result.events.filter(({ recipeId }) => recipeId === 'desk-kit').length, 1);
  mult(result.multiplier, 1.08 * 1.15);
});

test('six quality cutoffs match the configured probabilities; white cards have no ability', () => {
  const expected = { white: 450, green: 300, blue: 150, purple: 70, gold: 25, red: 5 };
  const counts = {};
  for (let i = 0; i < 1000; i++) {
    const key = rollQuality(() => (i + 0.5) / 1000);
    counts[key] = (counts[key] ?? 0) + 1;
  }
  assert.deepEqual(counts, expected);
  const subject = { name: '收纳盒', category: 'container', material: 'plastic', owner: '队伍', width: 50, height: 70 };
  const white = registerItem([], subject, { id: 'a', random: () => 0 });
  const rare = registerItem([], subject, { id: 'b', random: () => 0.999 });
  assert.equal(white.ability, null);
  assert.equal(white.base, 4);
  assert.equal(rare.quality, 'red');
  assert.ok(rare.ability);
  assert.equal(rare.base, 12);
  assert.deepEqual(registerItem([], subject, { id: 'a', now: 'fixed', random: seeded(123) }),
    registerItem([], subject, { id: 'a', now: 'fixed', random: seeded(123) }));
  assert.equal(registerItem([rare], {}, { id: 'b', random: () => { throw new Error('rerolled'); } }), rare);
  assert.throws(() => registerItem([], { ...subject, tags: ['invented'] }, { id: 'bad' }), /词表/);
});

test('rotation, polygon edge and exact rectangle overlap are checked with continuous coordinates', () => {
  const a = item('a', { width: 100, height: 60 });
  const b = item('b', { width: 100, height: 60 });
  const fixed = place(a, 180, 120);
  assert.equal(canPlace(fixed, []), true);
  assert.equal(canPlace(place(b, 280, 120), [fixed]), true);
  assert.equal(canPlace(place(b, 279.95, 120), [fixed]), false);
  assert.equal(canPlace(place(b, 205, 120, 64), [fixed]), false);
  assert.equal(canPlace(place(b, 62, 48, 40), []), false);
  assert.equal(canPlace(place(b, NaN, 120), []), false);
  assert.equal(normalizeAngle(-15), 345);
  assert.equal(corners(place(a, 180, 120, 90)).length, 4);
  const limit = presetInventory().map((item) => findPlacement(item, []));
  assert.ok(limit.every(Boolean));
});

test('photo calibration yields different sizes and equivalent submissions resolve to the same registration', () => {
  assert.deepEqual(calibratedSize({ width: 140, height: 50 }, 310, 620), { width: 280, height: 100 });
  assert.deepEqual(calibratedSize({ width: 70, height: 50 }, 310, 620), { width: 140, height: 100 });
  assert.throws(() => calibratedSize({ width: 140, height: 50 }, 0, 620), /参考宽度/);
  const photo = { source: 'image', region: { x: 0, y: 0, width: 0.2, height: 0.3 }, fingerprint: 'first-crop' };
  const saved = { id: 'stable', photo };
  assert.equal(findPhotoMatch([saved], { ...photo, region: { ...photo.region, x: 0.02 }, fingerprint: 'second-crop' }), saved);
  assert.equal(findPhotoMatch([saved], { ...photo, region: { ...photo.region, x: 0.7 }, fingerprint: 'third-crop' }), undefined);
});

test('browser persistence keeps first discoverers, separates scores, and excludes other rule versions', () => {
  const fields = new Map();
  const storage = { getItem: (key) => fields.get(key), setItem: (key, entry) => fields.set(key, entry) };
  const result = { version: VERSION, score: '123', recipes: ['desk-kit'] };
  assert.equal(readRecords(storage, 'preset').champion.test, true);
  assert.equal(readRecords(storage, 'photo').champion, null);
  assert.equal(finishBuild(storage, 'photo', result, '第一组').record, true);
  assert.deepEqual(finishBuild(storage, 'photo', result, '第二组').discoveries, []);
  assert.equal(readRecords(storage, 'photo').journal[0].by, '第一组');
  assert.equal(readRecords(storage, 'photo').champion.owner, '第一组');
  assert.equal(readRecords(storage, 'photo-dev').champion, null);
  assert.deepEqual(readRecords(storage, 'preset').journal, []);
  assert.throws(() => finishBuild(storage, 'photo', { ...result, version: '2' }, '某组'), /版本/);
  const entry = presetInventory()[0];
  persistItem(storage, entry);
  persistItem(storage, { ...entry, base: 0 });
  assert.deepEqual(readInventory(storage), [entry]);
});
