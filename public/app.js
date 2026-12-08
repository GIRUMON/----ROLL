import { ENEMIES, FIXTURES, MECHANISMS, PRESETS, ROLES, TIERS } from './data.js';
import { createRun, DIRECTIONS, enemyBoard, identify, inspectBoard, keepItems, loadPresets, moveItem,
  nextRound, pairKey, PICK_COUNT, PLAYER_HP, recordBattle, rotateItem, TICKETS } from './rules.js';
import { LIMIT, simulateBattle } from './battle.js';

const app = document.querySelector('#app');
const notice = document.querySelector('#notice');
const atlas = document.querySelector('#atlas');
const atlasCount = document.querySelector('#atlas-count');
const knownRecipes = new Map(FIXTURES.map((recipe) => [pairKey(...recipe.pair), recipe]));
const itemNames = new Map(PRESETS.flat().map((item) => [item.category, item.name]));
const outcomes = { win: '胜利', loss: '失利', draw: '平局' };
const arrows = ['↑', '→', '↓', '←'];
const edges = ['north', 'east', 'south', 'west'];

let run = newRun();
let selected = new Set();
let focusedSlot = null;
let dragFrom = null;
let noticeTimer;
let sound = false;
let audio;
let discovered = readJournal();

function newRun() {
  return createRun(crypto.getRandomValues(new Uint32Array(1))[0]);
}

function escape(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]);
}

function readJournal() {
  try {
    const entries = JSON.parse(localStorage.getItem('everything-is-loot.recipes.v1') ?? '[]');
    return new Set(Array.isArray(entries) ? entries.filter((key) => knownRecipes.has(key)) : []);
  } catch {
    return new Set();
  }
}

function announce(message, kind = '') {
  clearTimeout(noticeTimer);
  notice.textContent = message;
  notice.className = 'notice visible ' + kind;
  noticeTimer = setTimeout(() => { notice.className = 'notice'; }, 3200);
  if (kind) playSound(kind);
}

function playSound(kind) {
  if (!sound || !audio || audio.state !== 'running') return;
  const notes = kind === 'gold' ? [392, 523, 659, 784] : [440, 554, 660];
  notes.forEach((frequency, index) => {
    const start = audio.currentTime + index * 0.075;
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    oscillator.type = 'sine';
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0.001, start);
    gain.gain.exponentialRampToValueAtTime(0.08, start + 0.027);
    gain.gain.exponentialRampToValueAtTime(0.001, start + 0.18);
    oscillator.connect(gain).connect(audio.destination);
    oscillator.start(start);
    oscillator.stop(start + 0.19);
  });
}

function recipeEntry(recipe, extra = '') {
  return `<li class="recipe"><span class="recipe-icon">✦</span><div>
    <strong>${escape(recipe.name)}</strong> ${extra}
    <p>${recipe.pair.map((value) => escape(itemNames.get(value) ?? value)).join(' × ')}</p>
    <p>${escape(recipe.explanation)}${escape(MECHANISMS[recipe.mechanism].description)}</p>
  </div></li>`;
}

function refreshJournal() {
  atlasCount.textContent = discovered.size;
  document.querySelector('#atlas-content').innerHTML = discovered.size
    ? `<p class="muted">已发现的预设测试配方</p><ul class="recipes">${[...discovered].map((key) => recipeEntry(knownRecipes.get(key))).join('')}</ul>`
    : '<p class="muted">让两件物品相邻，并使至少一颗星指向对方。发现的测试配方会记录在这里。</p>';
}

function trackDiscoveries() {
  const recent = [];
  for (const recipe of inspectBoard(run.board).discovered) {
    run.found.set(recipe.key, recipe);
    if (!discovered.has(recipe.key)) {
      discovered.add(recipe.key);
      recent.push(recipe.name);
    }
  }
  if (!recent.length) return;
  try {
    localStorage.setItem('everything-is-loot.recipes.v1', JSON.stringify([...discovered]));
  } catch {
    // The current page can still keep its journal in memory.
  }
  refreshJournal();
  announce('✦ 发现预设配方 · ' + recent.join('、'), 'discovery');
}

function sidebar() {
  return `<aside class="sidebar" aria-label="对手与回合">
    <div class="kicker">本局路线</div>
    <ol class="route">
      ${ENEMIES.map((enemy, index) => {
        const result = run.results[index];
        const current = index === run.round;
        return `<li class="route-row ${current ? 'current' : ''}" ${current ? 'aria-current="step"' : ''}>
          <div class="route-icon" aria-hidden="true">${enemy.icon}</div>
          <div><small>回合 0${index + 1}</small><strong>${enemy.name}</strong></div>
          ${result ? `<span class="outcome ${result.outcome}">${outcomes[result.outcome]}</span>` : ''}
        </li>`;
      }).join('')}
    </ol>
    <div class="rule-note"><span aria-hidden="true">✧</span><p>现实世界就是装备商店。带上两件顺手的家伙，试试它们能擦出什么火花。</p></div>
  </aside>`;
}

const powerText = (item) => ({ attack: '伤害', guard: '护盾', support: '治疗' })[item.role];

function bag(board, { interactive = false, side = '', bonuses = false } = {}) {
  const info = inspectBoard(board);
  return `<div class="bag ${interactive ? 'interactive' : ''}" data-side="${side}">${board.map((item, index) => {
    const link = info.links.find((entry) => entry.from === index);
    const edge = item ? edges[item.star] : '';
    const name = item ? escape(item.name) : '';
    const boost = info.incoming[index] * 2;
    const label = item
      ? `${name}，${ROLES[item.role]}，${item.power} ${powerText(item)}，${item.cooldown / 1000} 秒，星标向${DIRECTIONS[item.star]}${link ? '，已连通' : ''}${boost ? '，增益 +' + boost : ''}`
      : '空格';
    const attributes = `class="slot ${item ? 'occupied ' + item.tier : 'empty'} ${interactive && focusedSlot === index ? 'picked' : ''}"
      data-slot="${index}" aria-label="第 ${index + 1} 格，${label}"`;
    const content = item ? `<span class="slot-art" aria-hidden="true">${item.icon}</span><span class="slot-name">${name}</span>
      <span class="star ${edge} ${link ? 'linked' : ''}" aria-hidden="true">✦</span>
      ${link ? `<span class="wire ${edge}" aria-hidden="true"></span>` : ''}
      ${bonuses && boost ? `<span class="boost">+${boost}</span>` : ''}
      ${side ? '<span class="cooldown" aria-hidden="true"></span>' : ''}`
      : '<span class="slot-dot" aria-hidden="true">+</span>';
    return interactive
      ? `<button type="button" ${attributes} draggable="${Boolean(item)}" ${item ? 'aria-pressed="' + (focusedSlot === index) + '"' : ''} title="${label}">${content}</button>`
      : `<div ${attributes} title="${label}">${content}</div>`;
  }).join('')}</div>`;
}

function draftPage() {
  const count = run.candidates.length;
  const left = TICKETS - count;
  return `<section class="hero">
    <div class="hero-mark" aria-hidden="true">✦</div>
    <div class="kicker"><span class="status-dot"></span> 回合 0${run.round + 1} / 03</div>
    <h1>把日常变成装备<span>。</span></h1>
    <p>鉴定最多四件物品，从中挑两件带入背包。</p>
  </section>
  <section class="panel draft-panel">
    <div class="section-head"><div><h2>鉴定台</h2><p>点击装备卡进行选择</p></div>
      <div class="tickets" aria-label="剩余 ${left} 张鉴定券">${Array.from({ length: TICKETS }, (_, index) => `<span class="ticket ${index < left ? '' : 'spent'}" aria-hidden="true">◆</span>`).join('')}<strong>${left} / ${TICKETS}</strong></div>
    </div>
    <div class="cards">
      ${Array.from({ length: TICKETS }, (_, index) => {
        const item = run.candidates[index];
        if (!item) return '<div class="candidate placeholder"><span aria-hidden="true">◇</span><small>待鉴定</small></div>';
        const tier = TIERS.find((entry) => entry.id === item.tier);
        return `<button class="candidate ${item.tier} ${selected.has(item.id) ? 'selected' : ''}" data-action="pick" data-id="${item.id}" aria-pressed="${selected.has(item.id)}">
          <div class="card-top"><span>◆ ${tier.name}</span><small>${item.source}</small></div>
          <span class="card-art" aria-hidden="true">${item.icon}</span>
          <strong>${escape(item.name)}</strong><small>${ROLES[item.role]} · ${item.power} ${powerText(item)}</small>
          <small>${item.cooldown / 1000} 秒 · ✦ ${arrows[item.star]}</small>
        </button>`;
      }).join('')}
    </div>
    <div class="action-bar">
      <div class="action-group"><button class="secondary" data-action="preset" ${!left ? 'disabled' : ''}>载入预设测试装备</button>
      <button class="quiet" data-action="manual" ${!left ? 'disabled' : ''}>＋ 手动录入</button></div>
      <button class="primary" data-action="keep" ${selected.size !== PICK_COUNT ? 'disabled' : ''}>收入背包 ${selected.size} / ${PICK_COUNT} <span>→</span></button>
    </div>
    <form id="manual" class="manual" hidden>
      <label>物品名称<input name="name" required maxlength="24" placeholder="例如：手电筒"></label>
      <label>类别（可选）<input name="category" maxlength="30" placeholder="默认使用物品名称"></label>
      <label>装备倾向<select name="role">${Object.entries(ROLES).map(([role, label]) => `<option value="${role}">${label}</option>`).join('')}</select></label>
      <button class="secondary" type="submit">鉴定</button>
    </form>
  </section>`;
}

function stageHero(title, description) {
  return `<section class="stage-heading"><div class="kicker"><span class="status-dot"></span> 回合 0${run.round + 1} / 03</div>
    <h1>${title}</h1><p>${description}</p></section>`;
}

function arrangePage() {
  const info = inspectBoard(run.board);
  const item = focusedSlot === null ? null : run.board[focusedSlot];
  return `${stageHero('给装备找个好位置。', '让星标指向相邻装备，为目标装备的触发效果增加 2 点。')}
    <div class="arrange-grid">
      <section class="panel"><div class="section-head"><div><h2>我的背包</h2><p>拖动或点击两格移动，点击旋转按钮转向</p></div><strong class="count">${run.board.filter(Boolean).length} / 12</strong></div>
        ${bag(run.board, { interactive: true, bonuses: true })}
        <div class="action-bar"><span class="muted">${item ? escape(item.name) + ' · 星标向' + DIRECTIONS[item.star] : '选择一个装备格'} </span>
          <button class="secondary" data-action="rotate" ${item ? '' : 'disabled'}>↻ 旋转 90°</button></div>
      </section>
      <section class="panel synergy"><h2>阵容连携</h2><p class="link-stat">✦ <strong>${info.links.length}</strong> 条星标连线</p>
        <p class="muted">同一装备最多获得两份星标增益。连通的物品可能触发预设测试配方。</p>
        <h3>隐藏技能 <span class="count">${info.active.length} / 2</span></h3>
        ${info.discovered.length
          ? `<ul class="recipes">${info.discovered.map((entry) => recipeEntry(entry, info.active.includes(entry) ? '<span class="tag">生效</span>' : '<span class="tag inactive">未启用</span>')).join('')}</ul>`
          : '<p class="muted">当前没有激活的配方。</p>'}
        <button class="primary" data-action="battle">开始战斗 <span>→</span></button>
      </section>
    </div>`;
}

function fighter(name, board, side, hp) {
  return `<section class="panel fighter" data-fighter="${side}">
    <div class="section-head"><h2>${name}</h2><strong class="hp-value">${hp} / ${hp}</strong></div>
    <div class="health" role="meter" aria-label="${name}生命" aria-valuemin="0" aria-valuemax="${hp}" aria-valuenow="${hp}"><div></div></div>
    <div class="shield">护盾 0</div>${bag(board, { side })}
    <div class="fight-feed" aria-label="最近的战斗效果"></div>
  </section>`;
}

function fightPage() {
  const enemy = ENEMIES[run.round];
  return `${stageHero('交战中', '装备冷却完毕后自动触发。')}<div class="timer"><span>0.0 / ${LIMIT / 1000} 秒</span><div class="time-track"><i></i></div></div>
    <div class="fight-grid">${fighter('我的背包', run.board, 'player', PLAYER_HP[run.round])}
    ${fighter(enemy.name, enemyBoard(run.round), 'enemy', enemy.hp)}</div>`;
}

function resultPage() {
  const result = run.results.at(-1);
  return `${stageHero(outcomes[result.outcome], '对阵' + ENEMIES[run.round].name)}
    <section class="panel result">
      <strong class="result-symbol ${result.outcome}" aria-hidden="true">${result.outcome === 'win' ? '✦' : result.outcome === 'loss' ? '◇' : '◈'}</strong>
      <div><h2>${result.timedOut ? '时间到 · 按剩余生命比例结算' : '战斗结束'}</h2>
      <p>己方生命 ${result.health[0]} / ${PLAYER_HP[run.round]} · 对手生命 ${result.health[1]} / ${ENEMIES[run.round].hp}</p></div>
      <button class="primary" data-action="next">进入下一回合 <span>→</span></button>
    </section>`;
}

function summaryPage() {
  const counts = run.results.reduce((total, result) => ({ ...total, [result.outcome]: total[result.outcome] + 1 }), { win: 0, loss: 0, draw: 0 });
  return `${stageHero('本局结束', `${counts.win} 胜 · ${counts.loss} 负 · ${counts.draw} 平`)}
    <div class="arrange-grid">
      <section class="panel"><div class="section-head"><div><h2>最终阵容</h2><p>三轮留下的六件装备</p></div><strong class="count">6 / 12</strong></div>
        ${bag(run.board, { bonuses: true })}
        <div class="action-bar"><span class="muted">种子 ${run.seed}</span><button class="primary" data-action="restart">再来一局 <span>→</span></button></div>
      </section>
      <section class="panel synergy"><h2>本局发现</h2>${run.found.size
        ? `<ul class="recipes">${[...run.found.values()].map((recipe) => recipeEntry(recipe)).join('')}</ul>`
        : '<p class="muted">本局尚未发现隐藏配方。</p>'}
        <p class="muted">第三回合 · ${outcomes[run.results[2].outcome]} · 己方剩余 ${run.results[2].health[0]} 生命</p>
      </section>
    </div>`;
}

const pages = { draft: draftPage, arrange: arrangePage, battle: fightPage, result: resultPage, summary: summaryPage };

function render(focusSelector) {
  app.innerHTML = `${sidebar()}<div class="content">${pages[run.stage]()}</div>`;
  if (focusSelector) app.querySelector(focusSelector)?.focus({ preventScroll: true });
}

function startBattle() {
  const enemy = ENEMIES[run.round];
  const result = simulateBattle(
    { board: run.board, hp: PLAYER_HP[run.round], mechanisms: inspectBoard(run.board).active.map((entry) => entry.mechanism) },
    { board: enemyBoard(run.round), hp: enemy.hp, mechanisms: enemy.mechanisms },
    run.seed ^ (run.round + 1),
  );
  run.stage = 'battle';
  render();
  const fighters = [...app.querySelectorAll('.fighter')].map((element) => ({
    hp: element.querySelector('.hp-value'),
    meter: element.querySelector('.health'),
    shield: element.querySelector('.shield'),
    feed: element.querySelector('.fight-feed'),
    slots: [...element.querySelectorAll('.slot')],
  }));
  const timer = app.querySelector('.timer span');
  const track = app.querySelector('.time-track i');
  let index = 0;
  const recent = [[], []];
  const started = performance.now();
  function draw(now) {
    const elapsed = Math.min(result.duration, now - started);
    while (index < result.frames.length && result.frames[index].time <= elapsed) {
      const frame = result.frames[index++];
      for (const event of frame.events) {
        const fighter = fighters[event.side];
        recent[event.side].unshift({ ...event, time: frame.time });
        if (event.kind === 'skill' && elapsed - frame.time < 250) playSound('discovery');
      }
    }
    const frame = result.frames[Math.max(0, index - 1)];
    frame.sides.forEach((state, side) => {
      const fighter = fighters[side];
      fighter.hp.textContent = state.hp + ' / ' + state.maxHp;
      fighter.meter.setAttribute('aria-valuenow', state.hp);
      fighter.meter.firstElementChild.style.width = (100 * state.hp / state.maxHp) + '%';
      fighter.shield.textContent = '护盾 ' + state.shield;
      state.slots.forEach((slot, position) => {
        if (!slot) return;
        const cell = fighter.slots[position];
        cell.querySelector('.cooldown').style.width = (100 * (elapsed - slot.last) / (slot.next - slot.last)) + '%';
        cell.classList.toggle('firing', slot.last > 0 && elapsed - slot.last < 270);
      });
      recent[side] = recent[side].filter((event) => elapsed - event.time < 2000).slice(0, 4);
      const feed = recent[side].map((event) => `<span class="event ${event.kind}">${escape(event.text)}</span>`).join('');
      if (fighter.feed.innerHTML !== feed) fighter.feed.innerHTML = feed;
    });
    timer.textContent = (elapsed / 1000).toFixed(1) + ' / ' + LIMIT / 1000 + ' 秒';
    track.style.width = (100 * elapsed / LIMIT) + '%';
    if (elapsed < result.duration) {
      requestAnimationFrame(draw);
    } else {
      setTimeout(() => {
        const { outcome, timedOut, health } = result;
        recordBattle(run, { outcome, timedOut, health });
        render('[data-action="next"], [data-action="restart"]');
      }, 800);
    }
  }
  requestAnimationFrame(draw);
}

app.addEventListener('click', (event) => {
  const button = event.target.closest('button');
  if (!button) return;
  const { action } = button.dataset;
  if (button.hasAttribute('data-slot') && run.stage === 'arrange') {
    const slot = Number(button.dataset.slot);
    if (focusedSlot === null || focusedSlot === slot) {
      focusedSlot = focusedSlot === slot || !run.board[slot] ? null : slot;
    } else {
      moveItem(run, focusedSlot, slot);
      focusedSlot = slot;
      trackDiscoveries();
    }
    render('[data-slot="' + slot + '"]');
    return;
  }
  try {
    if (action === 'preset') {
      const entries = loadPresets(run);
      if (entries.some((entry) => entry.tier === 'gold')) announce('✦ 金色装备出现！', 'gold');
      if (!entries.length) announce('本回合的预设类别已用完，请手动录入物品。');
      if (entries.length) render('[data-action="pick"]');
    }
    if (action === 'manual') {
      const form = app.querySelector('#manual');
      form.hidden = !form.hidden;
      if (!form.hidden) form.elements.name.focus();
    }
    if (action === 'pick') {
      const id = Number(button.dataset.id);
      if (selected.has(id)) selected.delete(id);
      else if (selected.size < PICK_COUNT) selected.add(id);
      else return announce('已选两件装备。点击已选装备可取消。');
      button.classList.toggle('selected', selected.has(id));
      button.setAttribute('aria-pressed', selected.has(id));
      const keep = app.querySelector('[data-action="keep"]');
      keep.disabled = selected.size !== PICK_COUNT;
      keep.firstChild.textContent = `收入背包 ${selected.size} / ${PICK_COUNT} `;
    }
    if (action === 'keep') {
      keepItems(run, [...selected]);
      selected = new Set();
      trackDiscoveries();
      render('.interactive .occupied');
    }
    if (action === 'rotate' && rotateItem(run, focusedSlot)) {
      trackDiscoveries();
      render('[data-action="rotate"]');
    }
    if (action === 'battle') startBattle();
    if (action === 'next' && nextRound(run)) {
      focusedSlot = null;
      render('[data-action="preset"]');
    }
    if (action === 'restart') {
      run = newRun();
      focusedSlot = null;
      render('[data-action="preset"]');
    }
  } catch (error) {
    announce(error.message);
  }
});

app.addEventListener('submit', (event) => {
  if (event.target.id !== 'manual') return;
  event.preventDefault();
  const data = Object.fromEntries(new FormData(event.target));
  try {
    const entry = identify(run, data);
    if (entry.tier === 'gold') announce('✦ 金色装备出现 · ' + entry.name, 'gold');
    render();
    if (run.candidates.length < TICKETS) {
      const form = app.querySelector('#manual');
      form.hidden = false;
      form.elements.role.value = data.role;
      form.elements.name.focus();
    } else {
      app.querySelector('[data-action="pick"]').focus();
    }
  } catch (error) {
    announce(error.message);
  }
});

app.addEventListener('dragstart', (event) => {
  const cell = event.target.closest('.interactive .occupied');
  if (!cell) return;
  dragFrom = Number(cell.dataset.slot);
  event.dataTransfer.setData('text/plain', String(dragFrom));
  event.dataTransfer.effectAllowed = 'move';
});
app.addEventListener('dragover', (event) => {
  if (dragFrom !== null && event.target.closest('.interactive .slot')) event.preventDefault();
});
app.addEventListener('drop', (event) => {
  const cell = event.target.closest('.interactive .slot');
  if (!cell || dragFrom === null) return;
  event.preventDefault();
  const to = Number(cell.dataset.slot);
  if (moveItem(run, dragFrom, to)) {
    focusedSlot = to;
    trackDiscoveries();
    render('[data-slot="' + to + '"]');
  }
  dragFrom = null;
});
app.addEventListener('dragend', () => { dragFrom = null; });

document.querySelector('#atlas-button').addEventListener('click', () => atlas.showModal());
document.querySelector('#sound-button').addEventListener('click', async (event) => {
  const button = event.currentTarget;
  sound = !sound;
  if (sound) {
    try {
      audio ??= new AudioContext();
      await audio.resume();
      playSound('discovery');
    } catch {
      sound = false;
    }
  }
  button.textContent = sound ? '♪ 声音开启' : '♪ 声音关闭';
  button.setAttribute('aria-pressed', sound);
});

refreshJournal();
render();
