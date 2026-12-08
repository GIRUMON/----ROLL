import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ENEMIES } from '../public/data.js';
import { LIMIT, simulateBattle } from '../public/battle.js';
import { createRun, enemyBoard, identify, inspectBoard, keepItems, loadPresets,
  moveItem, nextRound, pairKey, PLAYER_HP, recordBattle, rollItem, rotateItem } from '../public/rules.js';

const input = (name, role = 'attack', category = '') => ({ name, role, category });
const occupied = (run) => run.board.filter(Boolean).length;
const board = (...items) => Array.from({ length: 12 }, (_, index) => items[index] ?? null);
const fighter = (hp, items, mechanisms = []) => ({ board: items, hp, mechanisms });
const weapon = (power = 7, cooldown = 2200, star = 0) => ({ power, cooldown, role: 'attack', star });
const events = (battle) => battle.frames.flatMap((frame) => frame.events);

test('four tickets and exactly two kept items; thrown-away categories remain used', () => {
  const run = createRun(77);
  const candidates = loadPresets(run);
  assert.equal(candidates.length, 4);
  assert.deepEqual(loadPresets(run), []);
  assert.throws(() => identify(run, input('硬币')), /无法继续鉴定/);
  assert.throws(() => keepItems(run, [1, 1]), /两件不同/);
  assert.throws(() => keepItems(run, [1, 2, 3]), /两件不同/);
  keepItems(run, [1, 2]);
  assert.equal(occupied(run), 2);
  assert.equal(run.candidates.length, 0);
  run.stage = 'battle';
  recordBattle(run, { outcome: 'loss' });
  nextRound(run);
  assert.throws(() => identify(run, input('雨伞')), /已经鉴定/);
});

test('aliases and normalized input cannot reroll known or custom categories', () => {
  const run = createRun(99);
  identify(run, input('手电'));
  assert.throws(() => identify(run, input('手电筒')), /已经鉴定/);
  assert.throws(() => identify(run, input('手电筒', 'attack', '其他')), /已知类别/);
  identify(run, input('徽章', 'guard', 'ＢＡＤＧＥ   CASE'));
  assert.throws(() => identify(run, input('纪念章', 'guard', 'badge_case')), /已经鉴定/);
  assert.equal(run.candidates.length, 2);
});

test('rarity has bounded effects and may be outweighed by star links', () => {
  const white = rollItem(input('手电筒'), 1, () => 0);
  const gold = rollItem(input('手电筒'), 2, () => 0.999);
  const strongWhite = rollItem(input('手电筒'), 3, (() => {
    const draws = [0.1, 0.99, 0.1, 0.1];
    return () => draws.shift();
  })());
  assert.equal(white.tier, 'white');
  assert.equal(gold.tier, 'gold');
  assert.equal(gold.power, 11);
  assert.equal(strongWhite.power + 4 > gold.power, true);
});

test('rotation redraws links in four directions and swaps preserve equipment', () => {
  const run = createRun(11);
  loadPresets(run);
  keepItems(run, [1, 2]);
  const first = run.board[0];
  const second = run.board[1];
  for (let turns = 0; turns < 4; turns++) assert.ok(rotateItem(run, 0));
  assert.deepEqual(run.board[0], first);
  while (run.board[0].star !== 1) rotateItem(run, 0);
  assert.ok(inspectBoard(run.board).links.some(({ from, to }) => from === 0 && to === 1));
  assert.ok(moveItem(run, 0, 1));
  assert.equal(run.board[0], second);
  assert.equal(run.board[1].id, first.id);
  assert.equal(moveItem(run, 0, 12), false);
  assert.deepEqual(inspectBoard([null, null, null, weapon(7, 2200, 1), weapon()]).links, []);
});

test('recipes require a directed adjacency; they are order independent and capped', () => {
  const equip = (category, star) => ({ ...weapon(), category, star });
  const flashlight = equip('flashlight', 1);
  const battery = equip('battery', 3);
  const both = inspectBoard(board(flashlight, battery));
  assert.equal(both.links.length, 2);
  assert.equal(both.active.length, 1);
  assert.equal(both.active[0].key, pairKey('battery', 'flashlight'));
  assert.equal(inspectBoard(board({ ...flashlight, star: 0 }, { ...battery, star: 0 })).active.length, 0);
  const gear = board(flashlight, battery, equip('key', 1), equip('lock', 3),
    equip('map', 1), equip('compass', 3));
  const capped = inspectBoard(gear);
  assert.equal(capped.discovered.length, 3);
  assert.equal(capped.active.length, 2);
  assert.deepEqual(inspectBoard(gear).active.map(({ key }) => key), capped.active.map(({ key }) => key));
});

test('base links and limited BURST change damage and can change the outcome', () => {
  const foe = fighter(40, board(weapon(7)));
  const unlinked = fighter(40, board(weapon(5), { ...weapon(0), role: 'guard' }));
  const linked = fighter(40, board(weapon(5), { ...weapon(0, 2200, 3), role: 'guard' }));
  const burst = { ...linked, mechanisms: ['BURST'] };
  const basic = simulateBattle(unlinked, foe, 5);
  const improved = simulateBattle(linked, foe, 5);
  const combo = simulateBattle(burst, foe, 5);
  assert.equal(basic.outcome, 'loss');
  assert.ok(improved.health[1] < basic.health[1]);
  assert.equal(combo.outcome, 'win');
  assert.equal(events(combo).filter((event) => event.text.includes('攻击增伤')).length, 3);
});

test('SHIELD, HEAL, DRAIN, SLOW and CLEANSE apply their fixed effects', () => {
  const player = fighter(80, board(weapon(9)), ['SHIELD', 'HEAL', 'DRAIN', 'CLEANSE']);
  const foe = fighter(100, board(weapon(16)), ['SLOW']);
  const battle = simulateBattle(player, foe, 17);
  assert.equal(battle.frames[0].sides[0].shield, 12);
  assert.equal(events(battle).filter((event) => event.text.includes('半血恢复')).length, 1);
  assert.equal(events(battle).filter((event) => event.text.includes('吸血')).length, 3);
  assert.ok(events(battle).some((event) => event.text.includes('清除了冷却延迟')));
  const plain = simulateBattle({ ...player, mechanisms: [] }, { ...foe, mechanisms: [] }, 17);
  const slowed = simulateBattle({ ...player, mechanisms: [] }, foe, 17);
  assert.equal(slowed.frames[0].sides[0].slots[0].next - plain.frames[0].sides[0].slots[0].next, 600);
});

test('seeded combat is repeatable and empty or defensive battles terminate', () => {
  const noAttack = board({ ...weapon(10), role: 'guard' });
  const battle = simulateBattle(fighter(40, noAttack), fighter(80, board()), 5);
  assert.equal(battle.duration, LIMIT);
  assert.equal(battle.outcome, 'draw');
  assert.equal(battle.timedOut, true);
  assert.equal(battle.frames.at(-1).sides[0].shield, 30);
  assert.deepEqual(battle, simulateBattle(fighter(40, noAttack), fighter(80, board()), 5));
  const early = simulateBattle(fighter(40, board(weapon(10))), fighter(2, board()), 8);
  assert.equal(early.outcome, 'win');
  assert.ok(early.duration < LIMIT);
});

test('a run proceeds through three simulated battles, even after losing', () => {
  const run = createRun(1234);
  for (let round = 0; round < 3; round++) {
    const entries = loadPresets(run);
    const picked = round === 0 ? entries.slice(1, 3) : entries.slice(0, 2);
    keepItems(run, picked.map(({ id }) => id));
    assert.equal(occupied(run), 2 * (round + 1));
    const result = simulateBattle(
      fighter(PLAYER_HP[round], run.board, inspectBoard(run.board).active.map(({ mechanism }) => mechanism)),
      fighter(ENEMIES[round].hp, enemyBoard(round), ENEMIES[round].mechanisms), run.seed ^ (round + 1),
    );
    if (round === 0) assert.equal(result.outcome, 'loss');
    run.stage = 'battle';
    recordBattle(run, result);
    assert.equal(nextRound(run), round < 2);
  }
  assert.equal(run.stage, 'summary');
  assert.equal(run.results.length, 3);
});
