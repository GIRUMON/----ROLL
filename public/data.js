
export const VERSION = '3.0.0';
export const QUALITIES = {
  white: { label: '白', weight: 450 },
  green: { label: '绿', weight: 300 },
  blue: { label: '蓝', weight: 150 },
  purple: { label: '紫', weight: 70 },
  gold: { label: '金', weight: 25 },
  red: { label: '红', weight: 5 },
};
export const CATEGORIES = {
  stationery: '文具', electronics: '电子', daily: '日用', tool: '工具',
  wear: '穿戴', container: '容器', outdoor: '户外', food: '食品',
};
export const MATERIALS = {
  metal: '金属', paper: '纸', plastic: '塑料', fabric: '织物',
  wood: '木', glass: '玻璃', rubber: '橡胶', organic: '有机物',
};
export const TAGS = {
  write: '书写', power: '供电', light: '照明', carry: '收纳', cut: '裁切',
  secure: '固定', drink: '饮用', clean: '清洁', measure: '测量', time: '计时',
  connect: '连接', reflect: '反光', snack: '零食', navigate: '导航',
};
export const BASE_VALUES = { min: 4, max: 12 };
export const SMALL_AREA = 4100;
export const LIMITS = { minDimension: 26, maxWidth: 580, maxHeight: 415 };
export const FIELD = {
  width: 620, height: 460,
  polygon: [[52, 12], [538, 12], [607, 89], [607, 340], [501, 447], [104, 447], [13, 354], [13, 76]],
};

// Multiplier parameters use integer percentage points, e.g. 15 means +0.15×.
export const ABILITIES = {
  categoryBase: { label: '同类加分', stage: 'baseAdd', parameter: 'category', amount: 3 },
  materialBase: { label: '材质加分', stage: 'baseAdd', parameter: 'material', amount: 3 },
  whiteDouble: { label: '白卡翻倍', stage: 'baseBoost', amount: 2 },
  categoryKindsBase: { label: '见多识广', stage: 'baseAdd', amount: 3 },
  smallBase: { label: '小件加分', stage: 'baseAdd', amount: 3 },
  lowEcho: { label: '小分再算', stage: 'baseEcho', amount: 1 },
  whiteAdd: { label: '白卡倍率', stage: 'add', amount: 15 },
  smallAdd: { label: '小件倍率', stage: 'add', amount: 12 },
  materialAdd: { label: '同材倍率', stage: 'add', parameter: 'material', amount: 15 },
  materialKindsAdd: { label: '材质多样', stage: 'add', amount: 12 },
  qualityKindsAdd: { label: '品质多样', stage: 'add', amount: 15 },
  recipeMult: { label: '配方增幅', stage: 'multiply', amount: 8 },
  soloRareMult: { label: '独占高光', stage: 'multiply', amount: 135 },
  categoryMult: { label: '同类专精', stage: 'multiply', parameter: 'category', minimum: 2, amount: 135 },
  repeat: { label: '再次触发', stage: 'expand' },
  copy: { label: '复制能力', stage: 'expand' },
};

const CATEGORY_POOL = {
  stationery: ['categoryBase', 'whiteDouble', 'categoryMult', 'repeat'],
  electronics: ['materialBase', 'materialAdd', 'repeat', 'copy'],
  daily: ['materialBase', 'whiteAdd', 'materialKindsAdd', 'recipeMult', 'soloRareMult'],
  tool: ['materialBase', 'categoryMult', 'categoryBase', 'repeat'],
  wear: ['materialAdd', 'qualityKindsAdd', 'soloRareMult', 'copy'],
  container: ['categoryKindsBase', 'materialKindsAdd', 'recipeMult', 'copy'],
  outdoor: ['categoryBase', 'categoryKindsBase', 'categoryMult', 'qualityKindsAdd'],
  food: ['smallBase', 'smallAdd', 'lowEcho', 'whiteAdd'],
};
const TAG_POOL = {
  write: ['whiteDouble'], power: ['repeat'], light: ['soloRareMult'], carry: ['categoryKindsBase'],
  cut: ['categoryMult'], secure: ['materialBase'], drink: ['materialKindsAdd'], clean: ['whiteAdd'],
  measure: ['lowEcho'], time: ['qualityKindsAdd'], connect: ['copy'], reflect: ['recipeMult'],
  snack: ['smallBase'], navigate: ['categoryKindsBase'],
};
export function abilityCandidates(category, tags, small) {
  return [...new Set([...CATEGORY_POOL[category], ...tags.flatMap((tag) => TAG_POOL[tag]),
    ...(small ? ['smallBase', 'smallAdd'] : [])])];
}

const n = (field, value, atLeast = 1) => ({ field, value, atLeast });
const kinds = (field, atLeast) => ({ field, distinct: true, atLeast });
const total = (atLeast) => ({ atLeast });
const recipe = (id, name, factor, ...all) => ({ id, name, factor, all });
export const RECIPES = [
  recipe('desk-kit', '纸上开工', 115, n('kind', 'notebook'), n('kind', 'pencil')),
  recipe('night-shift', '夜班常亮', 118, n('kind', 'flashlight'), n('kind', 'battery')),
  recipe('lock-and-key', '开锁搭档', 116, n('kind', 'lock'), n('kind', 'keys')),
  recipe('one-more-page', '装订成册', 112, n('kind', 'notebook'), n('kind', 'clips')),
  recipe('cable-power', '随身续航', 112, n('kind', 'cable'), n('kind', 'battery')),
  recipe('coffee-break', '茶歇时间', 114, n('kind', 'bottle'), n('kind', 'snack')),
  recipe('mark-the-way', '把路画下来', 117, n('kind', 'map'), n('kind', 'pencil')),
  recipe('rain-ready', '有备无患', 117, n('kind', 'umbrella'), n('kind', 'towel')),
  recipe('stationery-set', '文具小队', 110, n('category', 'stationery', 3)),
  recipe('repair-shop', '随身维修站', 116, n('category', 'tool', 2), n('category', 'electronics')),
  recipe('luggage', '轻装出门', 114, n('category', 'wear'), n('category', 'container'), n('category', 'outdoor')),
  recipe('writing-desk', '双笔流', 112, n('tag', 'write', 2)),
  recipe('lights-on', '照明工程', 110, n('tag', 'light'), n('tag', 'power')),
  recipe('double-fastener', '牢牢固定', 113, n('tag', 'secure', 2)),
  recipe('time-and-distance', '分秒必量', 115, n('tag', 'time'), n('tag', 'measure')),
  recipe('metalworks', '金属工坊', 113, n('material', 'metal', 3)),
  recipe('paper-archive', '纸上档案', 114, n('material', 'paper', 2), n('tag', 'write')),
  recipe('soft-case', '柔软护航', 115, n('material', 'fabric', 2), n('material', 'glass')),
  recipe('white-set', '白板也能赢', 117, n('quality', 'white', 3)),
  recipe('rare-pair', '双倍高光', 125, n('quality', 'gold'), n('quality', 'red')),
  recipe('full-house', '五件套', 111, total(5)),
  recipe('pocket-market', '口袋杂货铺', 116, kinds('category', 5)),
  recipe('samples', '材料样品簿', 117, kinds('material', 5)),
  recipe('palette', '调色盘', 119, kinds('quality', 4)),
];

const item = (kind, name, category, material, tags, width, height, icon, quality, base, ability) =>
  ({ kind, name, category, material, tags, width, height, icon, quality, base, ability });
export const PRESETS = [
  item('notebook', '笔记本', 'stationery', 'paper', ['write'], 260, 172, '📓', 'purple', 9, 'whiteDouble'),
  item('pencil', '铅笔', 'stationery', 'wood', ['write'], 178, 27, '✏️', 'white', 8),
  item('flashlight', '手电筒', 'electronics', 'plastic', ['light'], 155, 66, '🔦', 'gold', 8, 'soloRareMult'),
  item('battery', '电池盒', 'electronics', 'metal', ['power'], 74, 55, '🔋', 'blue', 6, 'repeat'),
  item('cable', '数据线', 'electronics', 'rubber', ['connect'], 128, 68, '🔌', 'purple', 7, 'copy'),
  item('bottle', '玻璃水瓶', 'container', 'glass', ['drink'], 216, 101, '🍶', 'green', 10, 'materialKindsAdd'),
  item('keys', '钥匙串', 'tool', 'metal', ['secure'], 101, 48, '🔑', 'blue', 7, 'materialBase'),
  item('lock', '挂锁', 'tool', 'metal', ['secure'], 79, 84, '🔒', 'white', 11),
  item('clips', '长尾夹', 'stationery', 'metal', ['secure'], 68, 54, '🖇️', 'green', 6, 'categoryBase'),
  item('scissors', '剪刀', 'tool', 'metal', ['cut'], 180, 84, '✂️', 'green', 12, 'categoryMult'),
  item('towel', '折叠毛巾', 'daily', 'fabric', ['clean'], 214, 148, '🧣', 'blue', 8, 'whiteAdd'),
  item('map', '折叠地图', 'outdoor', 'paper', ['navigate', 'write'], 219, 149, '🗺️', 'red', 5, 'categoryKindsBase'),
  item('watch', '电子表', 'wear', 'rubber', ['time'], 155, 46, '⌚', 'purple', 9, 'qualityKindsAdd'),
  item('ruler', '直尺', 'stationery', 'plastic', ['measure'], 205, 29, '📏', 'blue', 7, 'lowEcho'),
  item('umbrella', '折叠伞', 'outdoor', 'fabric', [], 311, 88, '☂️', 'white', 10),
  item('snack', '饼干包', 'food', 'organic', ['snack'], 127, 88, '🍪', 'green', 8, 'smallAdd'),
];
export const OCCUPANTS = PRESETS.map(({ kind, name }) => ({ kind, name }));
export const TEST_CHAMPION = { owner: '测试擂主', score: 120, test: true, version: VERSION };
