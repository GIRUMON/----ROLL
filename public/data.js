export const ROLES = { attack: '输出', guard: '防御', support: '辅助' };

export const TIERS = [
  { id: 'white', name: '白色', weight: 52, bonus: 0 },
  { id: 'blue', name: '蓝色', weight: 30, bonus: 1 },
  { id: 'purple', name: '紫色', weight: 14, bonus: 2 },
  { id: 'gold', name: '金色', weight: 4, bonus: 3 },
];

const item = (category, name, role, icon) => ({ category, name, role, icon });

export const PRESETS = [
  [
    item('flashlight', '手电筒', 'attack', '🔦'),
    item('battery', '电池', 'support', '🔋'),
    item('umbrella', '雨伞', 'guard', '☂️'),
    item('scissors', '剪刀', 'attack', '✂️'),
  ],
  [
    item('water-bottle', '水瓶', 'support', '💧'),
    item('towel', '毛巾', 'guard', '🧣'),
    item('key', '钥匙', 'attack', '🔑'),
    item('lock', '挂锁', 'guard', '🔒'),
  ],
  [
    item('map', '地图', 'support', '🗺️'),
    item('compass', '指南针', 'attack', '🧭'),
    item('pencil', '铅笔', 'attack', '✏️'),
    item('eraser', '橡皮', 'support', '🟪'),
  ],
];

export const CATEGORY_ALIASES = {
  手电: 'flashlight', 电筒: 'flashlight', 雨傘: 'umbrella', 水壶: 'water-bottle',
  水杯: 'water-bottle', 水瓶子: 'water-bottle', 锁头: 'lock', 橡皮擦: 'eraser',
  鉛筆: 'pencil', 钥匙串: 'key',
};

export const MECHANISMS = {
  SHIELD: { description: '开局获得 12 点护盾。', amount: 12 },
  HEAL: { description: '首次降至半血时恢复 10 点生命。', amount: 10 },
  BURST: { description: '前 3 次攻击各增加 4 点伤害。', amount: 4, limit: 3 },
  DRAIN: { description: '前 3 次打掉对方生命的攻击各恢复 3 点生命。', amount: 3, limit: 3 },
  SLOW: { description: '开局延迟对方全部装备首次触发 0.6 秒。', amount: 600 },
  CLEANSE: { description: '开局抵消一次施加给己方的冷却延迟。' },
};

export const FIXTURES = [
  { pair: ['flashlight', 'battery'], name: '满格强光', mechanism: 'BURST', explanation: '电池为手电筒供电，让它发出明亮的光。' },
  { pair: ['water-bottle', 'towel'], name: '场边补给', mechanism: 'HEAL', explanation: '运动间隙喝水补给，再用毛巾擦汗。' },
  { pair: ['key', 'lock'], name: '一键上锁', mechanism: 'SHIELD', explanation: '钥匙和挂锁配合，保护背包里的东西。' },
  { pair: ['map', 'compass'], name: '捷径导航', mechanism: 'SLOW', explanation: '用指南针确定方向，再沿地图找到捷径。' },
  { pair: ['pencil', 'eraser'], name: '擦掉重来', mechanism: 'CLEANSE', explanation: '橡皮能擦掉铅笔笔迹，让纸面恢复干净。' },
];

const gear = (name, role, icon, power, cooldown, star, tier = 'white') =>
  ({ name, role, icon, power, cooldown, star, tier });

export const ENEMIES = [
  { name: '拾荒哨兵', icon: '♜', hp: 42, items: [
    [1, gear('生锈齿轮', 'attack', '⚙️', 6, 2200, 1)],
    [2, gear('旧护板', 'guard', '🛡️', 4, 3000, 2)],
  ] },
  { name: '工具箱守卫', icon: '♞', hp: 70, items: [
    [1, gear('发条锤', 'attack', '🔨', 8, 2300, 1, 'blue')],
    [2, gear('便携扳手', 'attack', '🔧', 6, 2400, 2)],
    [5, gear('折叠护板', 'guard', '🛡️', 6, 3100, 0, 'blue')],
    [6, gear('备用药箱', 'support', '🧰', 3, 2900, 3)],
  ] },
  { name: '仓库管理员', icon: '♛', hp: 105, items: [
    [1, gear('冲击钻', 'attack', '🛠️', 9, 2200, 1, 'purple')],
    [2, gear('重型扳手', 'attack', '🔧', 7, 2000, 2, 'blue')],
    [3, gear('机械臂', 'attack', '🦾', 7, 2500, 3, 'blue')],
    [5, gear('绝缘板', 'guard', '🛡️', 6, 2850, 0, 'blue')],
    [6, gear('应急套件', 'support', '🧰', 4, 3200, 1)],
    [7, gear('弹簧盾', 'guard', '⚙️', 5, 3000, 0)],
  ], mechanisms: ['SLOW'] },
];
