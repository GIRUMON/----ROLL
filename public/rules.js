import { CATEGORY_ALIASES, ENEMIES, FIXTURES, PRESETS, ROLES, TIERS } from './data.js';

export const COLS = 4;
export const SIZE = 12;
export const TICKETS = 4;
export const PICK_COUNT = 2;
export const DIRECTIONS = ['上', '右', '下', '左'];
export const PLAYER_HP = [42, 70, 105];
const rolePower = { attack: [6, 8], guard: [4, 6], support: [2, 4] };
const roleCooldown = { attack: 2200, guard: 2800, support: 3000 };

export function seeded(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function cleanCategory(value) {
  return value.normalize('NFKC').trim().toLowerCase().replace(/[\s_]+/g, '-');
}

const knownItems = PRESETS.flat();
const categories = new Map(Object.entries(CATEGORY_ALIASES));
for (const entry of knownItems) {
  categories.set(entry.category, entry.category);
  categories.set(entry.name, entry.category);
}
for (const alias of ['flash-light', 'waterbottle']) {
  categories.set(alias, alias === 'flash-light' ? 'flashlight' : 'water-bottle');
}
const canonical = (value) => categories.get(cleanCategory(value)) ?? cleanCategory(value);
export const pairKey = (first, second) => JSON.stringify([first, second].sort());
const recipes = new Map(FIXTURES.map((entry) => [pairKey(...entry.pair), entry]));

export function rollItem(input, id, random) {
  const weight = TIERS.reduce((sum, tier) => sum + tier.weight, 0);
  let draw = random() * weight;
  const tier = TIERS.find((entry) => (draw -= entry.weight) < 0);
  const [low, high] = rolePower[input.role];
  return {
    ...input, id, tier: tier.id,
    power: low + Math.floor(random() * (high - low + 1)) + tier.bonus,
    cooldown: roleCooldown[input.role] + Math.floor(random() * 5) * 100,
    star: Math.floor(random() * 4),
  };
}

export function createRun(seed) {
  return {
    seed, random: seeded(seed), round: 0, stage: 'draft', board: Array(SIZE).fill(null),
    candidates: [], used: new Set(), results: [], nextId: 1, found: new Map(),
  };
}

export function identify(run, input) {
  if (run.stage !== 'draft' || run.candidates.length >= TICKETS) throw new Error('本轮已无法继续鉴定。');
  const name = input.name.trim();
  const category = canonical(input.category?.trim() || name);
  if (!name || name.length > 24 || !category || category.length > 30 || !Object.hasOwn(ROLES, input.role)) {
    throw new Error('请填写有效的物品名称、类别和装备倾向。');
  }
  const namedCategory = categories.get(cleanCategory(name));
  if (namedCategory && namedCategory !== category) {
    throw new Error('该名称属于已知类别，请清空类别栏以使用规范类别。');
  }
  if (run.used.has(category)) throw new Error('本局已经鉴定过这一类别。');
  const known = knownItems.find((entry) => entry.category === category);
  const entry = rollItem({
    name, category, role: input.role, icon: known?.icon ?? '📦',
    source: input.source === 'preset' ? '预设测试' : '手动录入',
  }, run.nextId++, run.random);
  run.used.add(category);
  run.candidates.push(entry);
  return entry;
}

export function loadPresets(run) {
  if (run.stage !== 'draft') return [];
  return PRESETS[run.round].filter((item) => !run.used.has(item.category))
    .slice(0, TICKETS - run.candidates.length)
    .map((item) => identify(run, { ...item, source: 'preset' }));
}

export function keepItems(run, ids) {
  const chosen = run.candidates.filter((entry) => ids.includes(entry.id));
  if (run.stage !== 'draft' || ids.length !== PICK_COUNT || chosen.length !== PICK_COUNT) {
    throw new Error('请选择本轮的两件不同装备。');
  }
  for (const item of chosen) run.board[run.board.indexOf(null)] = item;
  run.candidates = [];
  run.stage = 'arrange';
}

const validSlot = (index) => Number.isInteger(index) && index >= 0 && index < SIZE;

export function moveItem(run, from, to) {
  if (run.stage !== 'arrange' || !validSlot(from) || !validSlot(to) || !run.board[from]) return false;
  [run.board[from], run.board[to]] = [run.board[to], run.board[from]];
  return true;
}

export function rotateItem(run, index) {
  if (run.stage !== 'arrange' || !validSlot(index) || !run.board[index]) return false;
  run.board[index] = { ...run.board[index], star: (run.board[index].star + 1) % DIRECTIONS.length };
  return true;
}

function neighbor(index, star) {
  if (star === 0) return index - COLS;
  if (star === 1) return index % COLS === COLS - 1 ? -1 : index + 1;
  if (star === 2) return index + COLS;
  return index % COLS === 0 ? -1 : index - 1;
}

export function inspectBoard(board) {
  const links = [];
  const incoming = Array(SIZE).fill(0);
  const found = new Map();
  board.forEach((entry, from) => {
    if (!entry) return;
    const to = neighbor(from, entry.star);
    if (!validSlot(to) || !board[to]) return;
    links.push({ from, to });
    incoming[to] = Math.min(2, incoming[to] + 1);
    if (!entry.category || !board[to].category) return;
    const key = pairKey(entry.category, board[to].category);
    const recipe = recipes.get(key);
    if (recipe && !found.has(key)) found.set(key, { ...recipe, key, from, to });
  });
  const discovered = [...found.values()].sort((a, b) => a.key < b.key ? -1 : 1);
  const active = [];
  for (const recipe of discovered) {
    if (active.length < 2 && !active.some((entry) => entry.mechanism === recipe.mechanism)) active.push(recipe);
  }
  return { links, incoming, discovered, active };
}

export function enemyBoard(round) {
  const board = Array(SIZE).fill(null);
  for (const [index, item] of ENEMIES[round].items) board[index] = item;
  return board;
}

export function recordBattle(run, result) {
  if (run.stage !== 'battle') throw new Error('当前没有正在进行的战斗。');
  run.results.push(result);
  run.stage = run.round === ENEMIES.length - 1 ? 'summary' : 'result';
}

export function nextRound(run) {
  if (run.stage !== 'result') return false;
  run.round++;
  run.stage = 'draft';
  return true;
}
