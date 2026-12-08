
import { RECIPES, TEST_CHAMPION, VERSION } from './data.js';

const recordKey = 'everything-is-loot.v3.records';
const inventoryKey = 'everything-is-loot.v3.inventory';

function read(storage, key, fallback) {
  try { return JSON.parse(storage.getItem(key)) ?? fallback; }
  catch { return fallback; }
}

export function readInventory(storage) {
  const items = read(storage, inventoryKey, []);
  return Array.isArray(items) ? items : [];
}

export function persistItem(storage, item) {
  const items = readInventory(storage);
  if (items.some((entry) => entry.id === item.id)) return items;
  items.push(item);
  storage.setItem(inventoryKey, JSON.stringify(items));
  return items;
}

export function readRecords(storage, track) {
  const data = read(storage, recordKey, {});
  const info = data[VERSION + ':' + track] ?? {};
  const knownIds = new Set(RECIPES.map(({ id }) => id));
  return {
    champion: info.champion ?? (track === 'preset' ? TEST_CHAMPION : null),
    journal: Array.isArray(info.journal) ? info.journal.filter((entry) => knownIds.has(entry.id)) : [],
  };
}

export function finishBuild(storage, track, result, owner, now = new Date().toISOString()) {
  if (result.version !== VERSION) throw new Error('规则版本不一致。');
  const records = readRecords(storage, track);
  const previous = records.champion;
  const record = !previous || BigInt(result.score) > BigInt(previous.score);
  const discoveries = result.recipes.filter((id) => !records.journal.some((entry) => entry.id === id));
  records.journal.push(...discoveries.map((id) => ({ id, by: owner, at: now })));
  if (record) records.champion = { owner, score: result.score, version: VERSION, test: track !== 'photo' };
  const all = read(storage, recordKey, {});
  all[VERSION + ':' + track] = records;
  storage.setItem(recordKey, JSON.stringify(all));
  return { record, discoveries, ...records };
}