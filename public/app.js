
import { ABILITIES, CATEGORIES, FIELD, MATERIALS, OCCUPANTS, QUALITIES, RECIPES, TAGS, VERSION } from './data.js';
import { canPlace, findPlacement, normalizeAngle } from './geometry.js';
import { presetInventory, calibratedSize, registerItem, seeded } from './inventory.js';
import { cropPhoto, findPhotoMatch, readPhoto } from './photo.js';
import { describeAbility, isSmall, scoreBuild, targetsFor } from './rules.js';
import { finishBuild, persistItem, readInventory, readRecords } from './storage.js';

const $ = (selector) => document.querySelector(selector);
const field = $('#field');
const photoDialog = $('#photo');
const photoCanvas = $('#photo-canvas');
const presets = presetInventory();
const randomSeed = new URLSearchParams(location.search).get('seed');
const dev = randomSeed !== null && /^\d{1,10}$/.test(randomSeed) && Number(randomSeed) <= 0xffffffff;
const random = dev ? seeded(Number(randomSeed)) : Math.random;
const boards = new Map();
const colors = new Set(Object.keys(QUALITIES));
const knownRecipes = new Map(RECIPES.map((recipe) => [recipe.id, recipe]));
let mode = 'preset';
let selected = '';
let library = readInventory(localStorage);
let exampleIndex = 0;
let drag = null;
let noticeTimer;
let exam = null;
let loadId = 0;
let playback = null;

const escape = (value) => String(value).replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]);
const owner = () => $('#owner').value.trim();
const track = () => mode === 'preset' ? 'preset' : dev ? 'photo-dev' : 'photo';
const boardKey = () => mode === 'preset' ? mode : 'photo:' + owner();
const board = () => boards.get(boardKey()) ?? [];
const setBoard = (value) => boards.set(boardKey(), value);
const ownedItems = () => library.filter((item) => item.owner === owner() && Boolean(item.dev) === dev);
const inventory = () => mode === 'preset' ? presets : ownedItems();

const polygon = FIELD.polygon.map(([x, y]) => (x / FIELD.width * 100) + '% ' + (y / FIELD.height * 100) + '%').join(',');
field.style.setProperty('--polygon', 'polygon(' + polygon + ')');
field.style.aspectRatio = FIELD.width + ' / ' + FIELD.height;

function announce(message, type = '') {
  const notice = $('#notice');
  clearTimeout(noticeTimer);
  notice.textContent = message;
  notice.className = 'notice ' + type;
  notice.hidden = false;
  noticeTimer = setTimeout(() => { notice.hidden = true; }, 3600);
}

function option(value, label, selectedValue = '') {
  return `<option value="${escape(value)}" ${value === selectedValue ? 'selected' : ''}>${escape(label)}</option>`;
}

const scoreFormat = (value) => BigInt(value).toLocaleString('zh-CN');
const multFormat = (value) => value >= 10000 ? value.toExponential(2) : value.toFixed(2);
const art = (item) => item.image && item.image.startsWith('data:image/jpeg;base64,')
  ? `<img src="${escape(item.image)}" alt="" draggable="false">`
  : `<span aria-hidden="true" class="item-icon">${escape(item.icon)}</span>`;
const tier = (item) => colors.has(item.quality) ? item.quality : 'white';
const selectedItem = () => board().find(({ item }) => item.id === selected);

function renderHeader() {
  const { champion, journal } = readRecords(localStorage, track());
  $('#champion').innerHTML = champion
    ? `<strong>${scoreFormat(champion.score)}</strong><p>${escape(champion.owner)} <span>${champion.test ? '测试纪录' : '本机纪录'} · v${VERSION}</span></p>`
    : '<strong>—</strong><p>等待首个有效构筑</p>';
  $('#journal-count').textContent = journal.length + ' / ' + RECIPES.length;
  $('#demo').hidden = mode !== 'preset';
  document.querySelectorAll('[data-mode]').forEach((button) => {
    button.setAttribute('aria-pressed', button.dataset.mode === mode);
  });
}

function pieceStyle(element, piece) {
  element.style.left = 100 * piece.x / FIELD.width + '%';
  element.style.top = 100 * piece.y / FIELD.height + '%';
  element.style.width = 100 * piece.item.width / FIELD.width + '%';
  element.style.height = 100 * piece.item.height / FIELD.height + '%';
  element.style.transform = 'translate(-50%, -50%) rotate(' + piece.angle + 'deg)';
}

function makePiece(piece, ghost = false) {
  const { item } = piece;
  const element = document.createElement(ghost ? 'div' : 'button');
  element.className = 'piece ' + tier(item) + (ghost ? ' ghost' : '');
  pieceStyle(element, piece);
  element.innerHTML = art(item) + ' <span class="piece-name">' + escape(item.name) + '</span>';
  if (!ghost) {
    element.type = 'button';
    element.dataset.piece = item.id;
    element.title = item.name + ' · ' + item.base + ' 基础分';
    element.setAttribute('aria-label', element.title);
    element.classList.toggle('selected', selected === item.id);
    element.setAttribute('aria-pressed', selected === item.id);
  }
  return element;
}

function renderBoard() {
  const pieces = board();
  $('#pieces').replaceChildren(...pieces.map((piece) => makePiece(piece)));
  $('#field-empty').hidden = pieces.length > 0;
  $('#board-count').textContent = pieces.length + ' 件上场';
  const piece = selectedItem();
  const actions = $('#controls');
  if (!piece) {
    actions.innerHTML = '<p class="muted">选中物品后旋转、微调位置或取出。</p>';
    return;
  }
  const { item } = piece;
  const choices = item.ability && ABILITIES[item.ability].stage === 'expand' ? targetsFor(pieces, item.id) : null;
  actions.innerHTML = `<div class="piece-details"><strong>${escape(item.name)}</strong><span class="muted">${item.width} × ${item.height} mm · ${piece.angle}°</span></div>
    <div class="piece-controls">
      <button class="quiet" data-rotate="-15" aria-label="逆时针旋转 15 度">↶ 15°</button>
      <button class="quiet" data-rotate="15" aria-label="顺时针旋转 15 度">↷ 15°</button>
      <div class="nudge" aria-label="位置微调">${[['←','-8,0'],['↑','0,-8'],['↓','0,8'],['→','8,0']].map(([icon, move]) =>
        `<button class="quiet" data-nudge="${move}" aria-label="移动 ${icon}">${icon}</button>`).join('')}</div>
      <button class="quiet remove" data-remove>取出</button>
    </div>
    ${choices ? `<label class="target">能力目标<select id="target" ${choices.length ? '' : 'disabled'}>
      ${option('', choices.length ? '自动 · ' + choices[0].item.name : '场上没有普通能力', piece.targetId)}
      ${piece.targetId && !choices.some(({ item }) => item.id === piece.targetId) ? option(piece.targetId, '指定目标已离场', piece.targetId) : ''}
      ${choices.map(({ item }) => option(item.id, item.name, piece.targetId)).join('')}</select></label>` : ''}`;
}

function renderInventory() {
  const available = inventory();
  const inPlay = new Set(board().map(({ item }) => item.id));
  $('#inventory-heading').textContent = mode === 'preset' ? '预设测试物品' : '已鉴定物品';
  $('#inventory-note').textContent = mode === 'preset'
    ? '固定鉴定结果 · 试试哪几件值得占住场地'
    : dev ? '种子测试模式 · 只显示该队伍的测试物品' : '队伍物品保留原品质、基础分和能力';
  $('#inventory-count').textContent = available.length + ' 件';
  $('#inventory').innerHTML = available.length ? available.map((item) => {
    const placed = inPlay.has(item.id);
    return `<article class="card ${tier(item)} ${placed ? 'in-play' : ''}">
      <button type="button" class="tray-grip" data-add="${escape(item.id)}" title="${placed ? '定位场上物品' : '拖动或点击加入'}" aria-label="${placed ? '定位 ' : '加入 '}${escape(item.name)}">
        ${art(item)}<span class="quality">${QUALITIES[tier(item)].label}</span><span class="card-points">${item.base}</span>
      </button>
      <div class="card-info"><strong>${escape(item.name)}</strong>
      <p class="sub">${CATEGORIES[item.category]} · ${MATERIALS[item.material]}${isSmall(item) ? ' · 小型' : ''}</p>
      <p>${item.ability ? escape(describeAbility(item.ability, item.params)) : '只提供基础分'}</p>
      <button type="button" class="quiet add" data-add="${escape(item.id)}">${placed ? '场上 · 定位' : '＋ 加入'}</button></div>
    </article>`;
  }).join('') : '<p class="empty-inventory">还没有物品。上传照片，校准并框选你的第一件装备。</p>';
}

function writeScore(base, multiplier, score) {
  $('#base').textContent = scoreFormat(base);
  $('#multiplier').textContent = multFormat(multiplier);
  $('#total').textContent = score === null ? '—' : scoreFormat(score);
}

function renderPreview() {
  const result = scoreBuild(board());
  $('#scoring-title').textContent = '预计得分';
  $('#score-note').textContent = '摆放后实时计算';
  $('#total-label').textContent = '预计总分';
  $('.total').classList.remove('record');
  writeScore(result.base, result.multiplier, result.score);
  $('#effect').textContent = '';
  $('#score-actions').innerHTML = `<button id="settle" class="primary" ${board().length ? '' : 'disabled'}>开始结算 <span>→</span></button>`;
  const entries = board().filter(({ item }) => item.ability);
  const known = new Set(readRecords(localStorage, track()).journal.map(({ id }) => id));
  const recipeNames = result.recipes.filter((id) => known.has(id)).map((id) => knownRecipes.get(id).name);
  const undiscovered = result.recipes.length - recipeNames.length;
  $('#build-status').innerHTML = `<div class="recipe-meter">◇ ${result.recipes.length} 个配方已激活${undiscovered ? ' · ' + undiscovered + ' 个未发现' : ''}</div>
    ${recipeNames.length ? `<p class="muted">${recipeNames.map(escape).join('、')}</p>` : ''}
    ${entries.map(({ item }) => `<div class="status-row"><span>${escape(item.name)} · ${escape(ABILITIES[item.ability].label)}</span>
      <span class="${result.status[item.id] ? 'live' : 'muted'}">${result.status[item.id] ? '生效' : '未触发'}</span></div>`).join('')}`;
}

function render() {
  renderHeader();
  renderBoard();
  renderInventory();
  renderPreview();
}

function updateBuild(pieces) {
  setBoard(pieces);
  renderBoard();
  renderPreview();
  renderInventory();
}

function presetBuild(index) {
  const options = [['notebook', 'pencil', 'clips'], ['flashlight', 'battery', 'keys', 'lock', 'cable']];
  const pieces = [];
  for (const kind of options[index]) {
    const item = presets.find((entry) => entry.kind === kind);
    const piece = findPlacement(item, pieces);
    if (piece) pieces.push(piece);
  }
  return pieces;
}

function switchMode(next) {
  if (playback || mode === next) return;
  mode = next;
  selected = '';
  render();
}

function select(id) {
  selected = id;
  renderBoard();
  const element = [...document.querySelectorAll('[data-piece]')].find((entry) => entry.dataset.piece === id);
  element?.focus({ preventScroll: true });
}

function add(id) {
  if (playback) return;
  if (board().some(({ item }) => item.id === id)) return select(id);
  const item = inventory().find((entry) => entry.id === id);
  if (!item) return;
  const piece = findPlacement(item, board());
  if (!piece) return announce('暂时放不下。空出位置，或拖到场地试摆。');
  selected = id;
  updateBuild([...board(), piece]);
}

function moveSelected(update) {
  const current = selectedItem();
  if (!current) return;
  const candidate = { ...current, ...update };
  if (!canPlace(candidate, board())) return announce('这里会越界或与另一件物品重叠。');
  updateBuild(board().map((piece) => piece === current ? candidate : piece));
}

function fieldPoint(event) {
  const rect = field.getBoundingClientRect();
  return {
    x: (event.clientX - rect.left) * FIELD.width / rect.width,
    y: (event.clientY - rect.top) * FIELD.height / rect.height,
  };
}

document.addEventListener('pointerdown', (event) => {
  if (playback || !event.isPrimary || event.button !== 0) return;
  const control = event.target.closest('[data-piece], .tray-grip');
  if (!control) return;
  const id = control.dataset.piece || control.dataset.add;
  const existing = board().find(({ item }) => item.id === id);
  if (existing && !control.dataset.piece) return;
  const item = existing?.item ?? inventory().find((entry) => entry.id === id);
  if (!item) return;
  const point = fieldPoint(event);
  drag = {
    id: event.pointerId, item, existing, startX: event.clientX, startY: event.clientY,
    offsetX: existing ? existing.x - point.x : 0, offsetY: existing ? existing.y - point.y : 0,
    element: control,
  };
});
document.addEventListener('pointermove', (event) => {
  if (!drag || event.pointerId !== drag.id) return;
  if (!drag.ghost && Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < 5) return;
  const point = fieldPoint(event);
  drag.piece = {
    x: point.x + drag.offsetX, y: point.y + drag.offsetY, item: drag.item,
    angle: drag.existing?.angle ?? 0, targetId: drag.existing?.targetId ?? '',
  };
  if (!drag.ghost) {
    drag.element.setPointerCapture(event.pointerId);
    drag.ghost = makePiece(drag.piece, true);
    field.append(drag.ghost);
    if (drag.existing) drag.element.classList.add('drag-source');
  }
  pieceStyle(drag.ghost, drag.piece);
  drag.valid = canPlace(drag.piece, board());
  drag.ghost.classList.toggle('invalid', !drag.valid);
});
let blockClickUntil = 0;
function finishDrag(event) {
  if (!drag || event.pointerId !== drag.id) return;
  const current = drag;
  drag = null;
  if (!current.ghost) return;
  blockClickUntil = performance.now() + 180;
  current.ghost.remove();
  current.element.classList.remove('drag-source');
  if (event.type === 'pointercancel') return;
  if (!current.valid) return announce('摆放无效，物品已返回原位置。');
  selected = current.item.id;
  updateBuild(current.existing
    ? board().map((piece) => piece === current.existing ? current.piece : piece)
    : [...board(), current.piece]);
}
document.addEventListener('pointerup', finishDrag);
document.addEventListener('pointercancel', finishDrag);

function paintEvent(frame) {
  writeScore(frame.base, frame.multiplier, null);
  const effect = $('#effect');
  effect.className = 'effect ' + (frame.recipeId ? 'recipe-event' : 'normal-event');
  effect.innerHTML = `<strong>${escape(frame.name)}</strong><span>${escape(frame.detail)}</span>`;
  document.querySelectorAll('[data-piece]').forEach((piece) =>
    piece.classList.toggle('firing', frame.sourceIds.includes(piece.dataset.piece)));
}

function showFinal() {
  const state = playback;
  if (!state) return;
  clearTimeout(state.timer);
  playback = null;
  const final = state.result;
  try {
    state.commit = finishBuild(localStorage, state.track, final, state.owner);
  } catch {
    announce('浏览器存储不可用，成绩和发现未保存。');
  }
  document.querySelectorAll('[data-piece]').forEach((piece) => piece.classList.remove('firing'));
  writeScore(final.base, final.multiplier, final.score);
  $('#scoring-title').textContent = '构筑结算';
  $('#score-note').textContent = (state.track === 'photo' ? '照片成绩' : '测试成绩') + ' · 规则 v' + final.version;
  $('#total-label').textContent = state.commit?.record ? '✦ 新擂主纪录' : '最终得分';
  $('.total').classList.toggle('record', Boolean(state.commit?.record));
  const effect = $('#effect');
  effect.className = 'effect' + (state.commit?.discoveries.length ? ' recipe-event' : '');
  effect.textContent = state.commit?.discoveries.length
    ? '发现配方 · ' + state.commit.discoveries.map((id) => knownRecipes.get(id).name).join('、')
    : '本次激活 ' + final.recipes.length + ' 个配方';
  $('#score-actions').innerHTML = '<button id="edit" class="secondary">继续调整</button>';
  setPlaybackLocks(false);
  renderHeader();
}

function advance() {
  const state = playback;
  if (!state) return;
  if (state.index === state.result.events.length) return showFinal();
  const frame = state.result.events[state.index++];
  paintEvent(frame);
  state.timer = setTimeout(advance, (frame.recipeId ? 660 : 345) / state.speed);
}

function setPlaybackLocks(locked) {
  document.querySelectorAll('[data-mode], #photo-open, #owner, #demo, #clear').forEach((element) => { element.disabled = locked; });
}

function settle() {
  if (playback || !board().length) return;
  if (!owner()) return announce('请先填写队伍名称。');
  playback = {
    result: scoreBuild(board()), owner: owner(), track: track(), index: 0,
    speed: matchMedia('(prefers-reduced-motion: reduce)').matches ? 4 : 1,
  };
  setPlaybackLocks(true);
  $('.total').classList.remove('record');
  $('#scoring-title').textContent = '正在结算';
  $('#score-note').textContent = '基础分 → 加法倍率 → 乘法倍率';
  $('#total-label').textContent = '最终得分';
  writeScore(0, 1, null);
  $('#score-actions').innerHTML = '<button id="speed" class="secondary">加速 ×4</button><button id="skip" class="quiet">跳过演出</button>';
  advance();
}

function openJournal() {
  const { journal } = readRecords(localStorage, track());
  $('#journal-body').innerHTML = `<p>已发现 ${journal.length} / ${RECIPES.length} · 剩余 ${RECIPES.length - journal.length} 个</p>
    <p class="muted">${track() === 'photo' ? '本机照片模式 · 最近发现' : '本机测试记录 · 最近发现'}</p>
    ${journal.length ? `<ol class="journal-list">${[...journal].reverse().map((entry) => {
      const recipe = knownRecipes.get(entry.id);
      return `<li><div><strong>${escape(recipe.name)}</strong><span class="muted">首次发现 · ${escape(entry.by)}</span></div>
        <b>×${(recipe.factor / 100).toFixed(2)}</b></li>`;
    }).join('')}</ol>` : '<p class="empty-inventory">完成结算后，发现的配方会出现在这里。</p>'}`;
  $('#journal').showModal();
}

$('#journal-open').addEventListener('click', openJournal);
$('.shell').addEventListener('click', (event) => {
  const button = event.target.closest('button');
  if (!button) return;
  if (performance.now() < blockClickUntil && (button.dataset.add || button.dataset.piece)) return;
  if (button.id === 'skip') return showFinal();
  if (button.id === 'speed' && playback) {
    playback.speed = 4;
    button.disabled = true;
    clearTimeout(playback.timer);
    advance();
    return;
  }
  if (playback) return;
  if (button.dataset.mode) return switchMode(button.dataset.mode);
  if (button.dataset.add) return add(button.dataset.add);
  if (button.dataset.piece) return select(button.dataset.piece);
  if (button.id === 'settle') return settle();
  if (button.id === 'edit') return renderPreview();
  if (button.id === 'demo') {
    exampleIndex = (exampleIndex + 1) % 2;
    selected = '';
    return updateBuild(presetBuild(exampleIndex));
  }
  if (button.id === 'clear') {
    selected = '';
    return updateBuild([]);
  }
  const piece = selectedItem();
  if (!piece) return;
  if (button.dataset.rotate) return moveSelected({ angle: normalizeAngle(piece.angle + Number(button.dataset.rotate)) });
  if (button.dataset.nudge) {
    const [dx, dy] = button.dataset.nudge.split(',').map(Number);
    return moveSelected({ x: piece.x + dx, y: piece.y + dy });
  }
  if (button.hasAttribute('data-remove')) {
    selected = '';
    return updateBuild(board().filter((entry) => entry !== piece));
  }
});

$('#controls').addEventListener('change', (event) => {
  if (playback || event.target.id !== 'target' || !selectedItem()) return;
  updateBuild(board().map((piece) => piece.item.id === selected ? { ...piece, targetId: event.target.value } : piece));
});
$('#owner').addEventListener('change', () => {
  if (mode === 'photo' && !playback) { selected = ''; render(); }
});

function photoMessage(text) {
  $('#photo-message').textContent = text;
}

function setMark(mark) {
  if (exam) exam.mark = mark;
  document.querySelectorAll('[data-mark]').forEach((button) =>
    button.setAttribute('aria-pressed', button.dataset.mark === mark));
}

function renderMatches() {
  const items = ownedItems();
  $('#photo-existing').innerHTML = option('', '请选择已登记物品') + items.map((item) =>
    option(item.id, item.name + ' · ' + QUALITIES[item.quality].label + ' · 基础分 ' + item.base)).join('');
  $('#reuse').disabled = true;
}

function resetPhoto() {
  loadId++;
  exam?.photo.bitmap.close();
  exam = null;
  $('#photo-file').value = '';
  $('#photo-editor').hidden = true;
  photoMessage('');
}

function openPhoto() {
  if (playback) return;
  if (!owner()) return announce('请先填写队伍名称。');
  resetPhoto();
  renderMatches();
  $('#appraise-form').reset();
  photoDialog.showModal();
}

function showItem(item, reused) {
  photoDialog.close();
  switchMode('photo');
  renderInventory();
  const result = reused ? '已复用 · ' : '鉴定成功 · ';
  announce(result + item.name + ' · ' + QUALITIES[item.quality].label + '色 · 基础分 ' + item.base,
    reused ? '' : tier(item));
  if (board().some((piece) => piece.item.id === item.id)) select(item.id);
  else [...document.querySelectorAll('.tray-grip')].find((button) => button.dataset.add === item.id)?.focus();
}

$('#photo-open').addEventListener('click', openPhoto);
photoDialog.addEventListener('close', resetPhoto);
$('#photo-existing').addEventListener('change', (event) => { $('#reuse').disabled = !event.target.value; });
$('#reuse').addEventListener('click', () => {
  const item = ownedItems().find((entry) => entry.id === $('#photo-existing').value);
  if (item) showItem(item, true);
});

const options = (entries) => entries.map(([key, label]) => option(key, label)).join('');
$('#metadata').innerHTML = `
  <label>物品名称<input name="name" maxlength="30" required placeholder="例如：我的钥匙串"></label>
  <label>类别<select name="category" required>${option('', '请选择')}${options(Object.entries(CATEGORIES))}</select></label>
  <label>主要材质<select name="material" required>${option('', '请选择')}${options(Object.entries(MATERIALS))}</select></label>
  <label>特定物品（可选）<select name="kind">${option('', '根据类别与材质判定配方')}${options(OCCUPANTS.map(({kind, name}) => [kind, name]))}</select></label>
  <fieldset class="tags"><legend>语义标签（最多四个）</legend>${Object.entries(TAGS).map(([tag, label]) =>
    `<label><input type="checkbox" name="tags" value="${tag}">${label}</label>`).join('')}</fieldset>`;

$('#photo-file').addEventListener('change', async (event) => {
  const file = event.target.files[0];
  if (!file) return;
  const job = ++loadId;
  exam?.photo.bitmap.close();
  exam = null;
  $('#photo-editor').hidden = true;
  try {
    const photo = await readPhoto(file);
    if (job !== loadId) { photo.bitmap.close(); return; }
    const scale = Math.min(1, 900 / Math.max(photo.bitmap.width, photo.bitmap.height));
    photoCanvas.width = Math.round(photo.bitmap.width * scale);
    photoCanvas.height = Math.round(photo.bitmap.height * scale);
    exam = { photo, reference: null, crop: null, mark: 'reference', pointer: null };
    $('#photo-editor').hidden = false;
    setMark('reference');
    photoMessage('');
    drawPhoto();
  } catch (error) {
    if (job === loadId) {
      photoMessage(error.message);
      event.target.value = '';
    }
  }
});

photoDialog.addEventListener('click', (event) => {
  const button = event.target.closest('[data-mark]');
  if (button) setMark(button.dataset.mark);
});
$('#reference-width').addEventListener('input', drawPhoto);
const boxFor = ({ start, end }) => ({
  x: Math.min(start.x, end.x), y: Math.min(start.y, end.y),
  width: Math.abs(start.x - end.x), height: Math.abs(start.y - end.y),
});
const distance = ({ start, end }) => Math.hypot(start.x - end.x, start.y - end.y);

function canvasPoint(event) {
  const rect = photoCanvas.getBoundingClientRect();
  return {
    x: Math.max(0, Math.min(photoCanvas.width, (event.clientX - rect.left) * photoCanvas.width / rect.width)),
    y: Math.max(0, Math.min(photoCanvas.height, (event.clientY - rect.top) * photoCanvas.height / rect.height)),
  };
}

function drawPhoto() {
  if (!exam) return;
  const context = photoCanvas.getContext('2d');
  context.drawImage(exam.photo.bitmap, 0, 0, photoCanvas.width, photoCanvas.height);
  const reference = exam.pointer?.mark === 'reference' ? exam.pointer : exam.reference;
  const crop = exam.pointer?.mark === 'crop' ? boxFor(exam.pointer) : exam.crop;
  context.lineWidth = Math.max(2, photoCanvas.width / 240);
  if (crop) {
    context.fillStyle = '#191d1f65';
    context.beginPath();
    context.rect(0, 0, photoCanvas.width, photoCanvas.height);
    context.rect(crop.x, crop.y, crop.width, crop.height);
    context.fill('evenodd');
    context.strokeStyle = '#91f5d3';
    context.strokeRect(crop.x, crop.y, crop.width, crop.height);
  }
  if (reference) {
    context.strokeStyle = '#f8bf79';
    context.beginPath();
    context.moveTo(reference.start.x, reference.start.y);
    context.lineTo(reference.end.x, reference.end.y);
    context.stroke();
  }
  let info = '先拖出参考线，再拖框选物品。';
  if (exam.reference && !exam.crop) info = '参照已标记。点击「拖框选物品」，画出裁剪区域。';
  if (exam.reference && exam.crop) {
    const ref = Number($('#reference-width').value);
    if (ref > 0) {
      const { width, height } = calibratedSize(exam.crop, distance(exam.reference), ref);
      info = '估算尺寸 ' + width + ' × ' + height + ' mm · 矩形近似';
    }
  }
  $('#crop-info').textContent = info;
}

photoCanvas.addEventListener('pointerdown', (event) => {
  if (!exam || event.button !== 0 || !event.isPrimary) return;
  const start = canvasPoint(event);
  exam.pointer = { id: event.pointerId, mark: exam.mark, start, end: start };
  photoCanvas.setPointerCapture(event.pointerId);
  drawPhoto();
});
photoCanvas.addEventListener('pointermove', (event) => {
  if (exam?.pointer?.id !== event.pointerId) return;
  exam.pointer.end = canvasPoint(event);
  drawPhoto();
});
function finishMark(event) {
  if (exam?.pointer?.id !== event.pointerId) return;
  const pointer = exam.pointer;
  exam.pointer = null;
  if (event.type === 'pointerup') {
    pointer.end = canvasPoint(event);
    if (pointer.mark === 'reference' && distance(pointer) >= 5) exam.reference = pointer;
    if (pointer.mark === 'crop') {
      const box = boxFor(pointer);
      if (Math.min(box.width, box.height) >= 5) exam.crop = box;
    }
  }
  drawPhoto();
}
photoCanvas.addEventListener('pointerup', finishMark);
photoCanvas.addEventListener('pointercancel', finishMark);

$('#appraise-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const entry = exam;
  if (!entry?.reference || !entry.crop) return photoMessage('需要参考线和物品裁剪框。');
  const data = new FormData(event.currentTarget);
  const button = event.submitter;
  button.disabled = true;
  try {
    const crop = await cropPhoto(entry.photo, entry.crop, photoCanvas.width,
      distance(entry.reference), Number($('#reference-width').value));
    if (exam !== entry) return;
    library = readInventory(localStorage);
    const matched = findPhotoMatch(library.filter((item) => Boolean(item.dev) === dev), crop);
    if (matched) {
      if (matched.owner !== owner()) return photoMessage('这张照片里的物品已由其他队伍登记。请换回原队伍后复用。');
      return showItem(matched, true);
    }
    const item = registerItem(library, {
      name: data.get('name'), owner: owner(), category: data.get('category'), material: data.get('material'),
      tags: data.getAll('tags'), kind: data.get('kind'), width: crop.width, height: crop.height, image: crop.image,
    }, { id: 'photo-' + crypto.randomUUID(), random });
    item.dev = dev;
    item.photo = { source: crop.source, region: crop.region, fingerprint: crop.fingerprint };
    try { library = persistItem(localStorage, item); }
    catch { throw new Error('浏览器无法保存裁剪图，存储空间可能已满。物品未登记。'); }
    showItem(item, false);
  } catch (error) {
    if (exam === entry) photoMessage(error.message);
  } finally {
    button.disabled = false;
  }
});

setBoard(presetBuild(exampleIndex));
render();
