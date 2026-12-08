
import { ABILITIES, CATEGORIES, MATERIALS, RECIPES, SMALL_AREA, VERSION } from './data.js';

export const isSmall = (item) => item.width * item.height <= SMALL_AREA;
const ordered = (a, b) => a.item.id < b.item.id ? -1 : a.item.id > b.item.id ? 1 : 0;
const distinct = (items, field) => new Set(items.map((item) => item[field])).size;

function meets(items, rule) {
  if (rule.distinct) return distinct(items, rule.field) >= rule.atLeast;
  if (rule.field === 'tag') return items.filter((item) => item.tags.includes(rule.value)).length >= rule.atLeast;
  if (rule.field) return items.filter((item) => item[rule.field] === rule.value).length >= rule.atLeast;
  return items.length >= rule.atLeast;
}
export const activeRecipes = (items) => RECIPES.filter((recipe) => recipe.all.every((rule) => meets(items, rule)));

export function describeAbility(id, params = {}) {
  if (!id) return '只提供基础分';
  const { amount, minimum } = ABILITIES[id];
  const category = CATEGORIES[params.category];
  const material = MATERIALS[params.material];
  const add = '+' + (amount / 100).toFixed(2) + ' 倍率';
  return ({
    categoryBase: '每件' + category + '物品基础分 +' + amount,
    materialBase: '每件' + material + '物品基础分 +' + amount,
    whiteDouble: '每张白卡基础分 ×' + amount,
    categoryKindsBase: '每种不同类别使总基础分 +' + amount,
    smallBase: '每件小型物品基础分 +' + amount,
    lowEcho: '印刷基础分最低的一件额外计入其强化后基础分',
    whiteAdd: '每张白卡 ' + add,
    smallAdd: '每件小型物品 ' + add,
    materialAdd: '每件' + material + '物品 ' + add,
    materialKindsAdd: '每种不同材质 ' + add,
    qualityKindsAdd: '每种不同品质 ' + add,
    recipeMult: '每个激活配方使倍率 ×' + (1 + amount / 100).toFixed(2),
    soloRareMult: '场上无其他金卡或红卡时倍率 ×' + (amount / 100).toFixed(2),
    categoryMult: '至少有 ' + minimum + ' 件' + category + '物品时倍率 ×' + (amount / 100).toFixed(2),
    repeat: '指定另一件物品，其普通能力额外执行一次',
    copy: '复制另一件物品的普通能力，沿用其参数',
  })[id];
}

export function targetsFor(placements, sourceId) {
  return placements.filter(({ item }) => item.id !== sourceId && item.ability &&
    ABILITIES[item.ability]?.stage !== 'expand').sort(ordered);
}

export function scoreBuild(placements) {
  if (new Set(placements.map(({ item }) => item.id)).size !== placements.length) {
    throw new Error('构筑包含重复物品。');
  }
  const slots = [...placements].sort(ordered);
  const items = slots.map(({ item }) => item);
  const recipes = activeRecipes(items);
  const events = [];
  const instances = [];
  const points = new Map(items.map((item) => [item.id, BigInt(item.base)]));
  const lowest = [...items].sort((a, b) => a.base - b.base)[0];
  const status = Object.fromEntries(items.filter((item) => item.ability).map((item) => [item.id, false]));
  const labels = new Map(items.map((item) => [item.id, item.name]));
  let base = 0n;
  let numerator = 100n;
  let denominator = 100n;
  let multiplier = 1;

  function emit(stage, sourceIds, name, detail, originId = null, recipeId = null) {
    events.push({ stage, sourceIds, originId, recipeId, name, detail,
      base: base.toString(), multiplier });
  }

  for (const item of items) {
    base += BigInt(item.base);
    emit('base', [item.id], item.name, '基础分 +' + item.base);
  }
  for (const { item, targetId } of slots) {
    if (!item.ability) continue;
    if (ABILITIES[item.ability].stage !== 'expand') {
      instances.push({ source: item, origin: item });
      continue;
    }
    const targets = targetsFor(slots, item.id);
    const target = targetId ? targets.find((entry) => entry.item.id === targetId) : targets[0];
    if (target) instances.push({ source: item, origin: target.item });
  }

  function apply(stage, { source, origin }) {
    const ability = origin.ability;
    const config = ABILITIES[ability];
    const amount = config.amount;
    const params = origin.params;
    const relayed = source.id !== origin.id;
    const name = relayed ? ABILITIES[source.ability].label + ' · ' + config.label : config.label;
    const prefix = relayed ? origin.name + '　' : '';
    const sourceIds = relayed ? [source.id, origin.id] : [source.id];
    function change(detail) {
      status[source.id] = true;
      emit(stage, sourceIds, name, prefix + detail, origin.id);
    }
    if (stage === 'baseAdd') {
      const filters = {
        categoryBase: (item) => item.category === params.category,
        materialBase: (item) => item.material === params.material,
        smallBase: isSmall,
      };
      if (ability === 'categoryKindsBase') {
        const gain = distinct(items, 'category') * amount;
        if (gain) { base += BigInt(gain); change('基础分 +' + gain); }
      } else {
        const matched = items.filter(filters[ability]);
        for (const item of matched) points.set(item.id, points.get(item.id) + BigInt(amount));
        if (matched.length) {
          base += BigInt(matched.length * amount);
          change(matched.map((item) => item.name).join('、') + ' 各 +' + amount);
        }
      }
    }
    if (stage === 'baseBoost') {
      const matched = items.filter((item) => item.quality === 'white');
      for (const item of matched) {
        const previous = points.get(item.id);
        points.set(item.id, previous * BigInt(amount));
        base += previous * BigInt(amount - 1);
      }
      if (matched.length) change(matched.map((item) => item.name).join('、') + ' 各 ×' + amount);
    }
    if (stage === 'baseEcho' && lowest) {
      const gain = points.get(lowest.id) * BigInt(amount);
      base += gain;
      change(labels.get(lowest.id) + ' 额外 +' + gain);
    }
    if (stage === 'add') {
      const counts = {
        whiteAdd: () => items.filter((item) => item.quality === 'white').length,
        smallAdd: () => items.filter(isSmall).length,
        materialAdd: () => items.filter((item) => item.material === params.material).length,
        materialKindsAdd: () => distinct(items, 'material'),
        qualityKindsAdd: () => distinct(items, 'quality'),
      };
      const gain = counts[ability]() * amount;
      if (gain) {
        numerator += BigInt(gain);
        multiplier = Number(numerator) / 100;
        change('倍率 +' + (gain / 100).toFixed(2));
      }
    }
    if (stage === 'multiply') {
      const otherRare = items.some((item) => item.id !== source.id && ['gold', 'red'].includes(item.quality));
      const qualifies = ability === 'soloRareMult' ? !otherRare :
        ability === 'categoryMult' && items.filter((item) => item.category === params.category).length >= config.minimum;
      const count = ability === 'recipeMult' ? recipes.length : Number(qualifies);
      const factor = ability === 'recipeMult' ? 100 + amount : amount;
      for (let index = 0; index < count; index++) {
        numerator *= BigInt(factor);
        denominator *= 100n;
        multiplier *= factor / 100;
        change((ability === 'recipeMult' ? recipes[index].name + '　' : '') + '倍率 ×' + (factor / 100).toFixed(2));
      }
    }
  }

  for (const stage of ['baseAdd', 'baseBoost', 'baseEcho', 'add', 'multiply']) {
    for (const instance of instances) if (ABILITIES[instance.origin.ability].stage === stage) apply(stage, instance);
  }

  for (const recipe of recipes) {
    const sources = new Set();
    for (const rule of recipe.all) {
      const matches = rule.field === 'tag' ? items.filter((item) => item.tags.includes(rule.value)) :
        rule.field && !rule.distinct ? items.filter((item) => item[rule.field] === rule.value) : items;
      for (const item of matches) sources.add(item.id);
    }
    numerator *= BigInt(recipe.factor);
    denominator *= 100n;
    multiplier *= recipe.factor / 100;
    emit('recipe', [...sources], recipe.name, '秘密配方 · 倍率 ×' + (recipe.factor / 100).toFixed(2), null, recipe.id);
  }

  // Convert to a whole score using exact integer arithmetic, with ties rounded up.
  // BigInt intermediate values may exceed safe integer range even on a legal build.
  const exact = (base * numerator * 2n + denominator) / (denominator * 2n);
  return { version: VERSION, base: base.toString(), multiplier,
    score: exact.toString(), events, recipes: recipes.map(({ id }) => id), status };
}
