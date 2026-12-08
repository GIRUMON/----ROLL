import { MECHANISMS } from './data.js';
import { inspectBoard, seeded } from './rules.js';

export const LIMIT = 16000;
const OPENING_DELAY = 500;
const SHIELD_LIMIT = 30;

function buildSide(input, seed) {
  const random = seeded(seed);
  const { incoming } = inspectBoard(input.board);
  return {
    hp: input.hp, maxHp: input.hp, shield: 0, burst: 0, drain: 0,
    mechanisms: new Set(input.mechanisms ?? []),
    slots: input.board.map((item, index) => item && ({
      ...item, power: item.power + incoming[index] * 2,
      next: item.cooldown + OPENING_DELAY + Math.floor(random() * 5) * 40,
      last: 0,
    })),
  };
}

export function simulateBattle(player, enemy, seed) {
  const sides = [buildSide(player, seed), buildSide(enemy, seed ^ 0x9e3779b9)];
  const frames = [];
  let time = 0;
  let events = [];
  const show = (side, text, index, kind = 'skill') => events.push({ side, index, text, kind });
  const saveFrame = () => {
    frames.push({
      time, events,
      sides: sides.map((side) => ({
        hp: side.hp, maxHp: side.maxHp, shield: side.shield,
        slots: side.slots.map((item) => item && ({ next: item.next, last: item.last })),
      })),
    });
    events = [];
  };
  for (const [index, side] of sides.entries()) {
    if (side.mechanisms.has('SHIELD')) {
      side.shield = MECHANISMS.SHIELD.amount;
      show(index, '+12 开局护盾');
    }
    if (side.mechanisms.has('SLOW')) {
      const other = sides[1 - index];
      if (other.mechanisms.has('CLEANSE')) {
        show(1 - index, '清除了冷却延迟');
      } else {
        for (const item of other.slots) if (item) item.next += MECHANISMS.SLOW.amount;
        show(index, '对方首次触发延迟');
      }
    }
  }
  saveFrame();
  while (true) {
    const scheduled = sides.flatMap((side, sideIndex) => side.slots.flatMap((item, index) =>
      item ? [{ item, sideIndex, index }] : []));
    time = Math.min(LIMIT, ...scheduled.map(({ item }) => item.next));
    for (const { item, sideIndex, index } of scheduled) {
      if (item.next !== time) continue;
      const side = sides[sideIndex];
      const other = sides[1 - sideIndex];
      // Attacks due at the same instant can trade knockouts. Healing cannot revive either side.
      item.last = time;
      item.next += item.cooldown;
      if (item.role === 'guard') {
        const amount = Math.min(item.power, SHIELD_LIMIT - side.shield);
        side.shield += amount;
        show(sideIndex, '+' + amount + ' 盾', index, 'guard');
      } else if (item.role === 'support') {
        const amount = side.hp ? Math.min(item.power, side.maxHp - side.hp) : 0;
        side.hp += amount;
        show(sideIndex, '+' + amount + ' 生命', index, 'heal');
      } else {
        let damage = item.power;
        if (side.mechanisms.has('BURST') && side.burst < MECHANISMS.BURST.limit) {
          side.burst++;
          damage += MECHANISMS.BURST.amount;
          show(sideIndex, '攻击增伤 +' + MECHANISMS.BURST.amount);
        }
        const blocked = Math.min(other.shield, damage);
        const lost = Math.min(other.hp, damage - blocked);
        other.shield -= blocked;
        other.hp -= lost;
        show(sideIndex, '−' + (lost + blocked) + (blocked ? ' · ' + blocked + ' 破盾' : ''), index, 'attack');
        if (lost && side.hp && side.mechanisms.has('DRAIN') && side.drain < MECHANISMS.DRAIN.limit) {
          side.drain++;
          const amount = Math.min(MECHANISMS.DRAIN.amount, side.maxHp - side.hp);
          side.hp += amount;
          show(sideIndex, '吸血 +' + amount);
        }
        if (other.hp > 0 && other.hp * 2 <= other.maxHp && other.mechanisms.delete('HEAL')) {
          const amount = Math.min(MECHANISMS.HEAL.amount, other.maxHp - other.hp);
          other.hp += amount;
          show(1 - sideIndex, '半血恢复 +' + amount);
        }
      }
    }
    saveFrame();
    if (time === LIMIT || sides.some((side) => side.hp === 0)) break;
  }
  const [left, right] = sides;
  const score = left.hp * right.maxHp - right.hp * left.maxHp;
  return {
    frames, duration: time, timedOut: time === LIMIT && left.hp > 0 && right.hp > 0,
    outcome: score > 0 ? 'win' : score < 0 ? 'loss' : 'draw',
    health: [left.hp, right.hp],
  };
}
