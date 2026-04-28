const { ipcRenderer } = require('electron');

const stage = document.getElementById('stage');
const pet = document.getElementById('pet');
const petVisual = document.getElementById('petVisual');
const petHitbox = document.getElementById('petHitbox');
const petBody = document.getElementById('petBody');
const petHeadZone = document.getElementById('petHeadZone');
const bubble = document.getElementById('bubble');
const controlBar = document.getElementById('controlBar');
const statusBar = document.getElementById('statusBar');
const hungerFill = document.getElementById('hungerFill');
const moodFill = document.getElementById('moodFill');
const hungerText = document.getElementById('hungerText');
const moodText = document.getElementById('moodText');
const chatPanel = document.getElementById('chatPanel');
const chatConfig = document.getElementById('chatConfig');
const chatMessages = document.getElementById('chatMessages');
const chatInput = document.getElementById('chatInput');
const llmBaseUrlInput = document.getElementById('llmBaseUrl');
const llmModelInput = document.getElementById('llmModel');
const llmApiKeyInput = document.getElementById('llmApiKey');

const petFood = document.createElement('div');
petFood.className = 'pet-food';
petFood.dataset.interactive = 'true';
petHitbox.appendChild(petFood);

let jumpTimer = null;
let bubbleTimer = null;
let actionTimer = null;
let spriteFrame = 0;
let spriteAccum = 0;
let spriteMode = '';
let spriteJumpStartAt = 0;
const spriteJumpFps = 12;
const spriteJumpPadSec = 0.12;
let roamPace = 'walk';
let roamPaceUntil = 0;
const spriteMeta = { size: 16, cols: 16, rows: 16, total: 256, ready: false };
let activeSpritePet = '';
const spriteAssets = new Map();

const spritePetConfigs = {
  'dog-oga': { src: 'spritesheet_white.png' }
};

const messages = {
  idle: [
    '我在这儿陪你写代码。',
    '要不要休息一下，喝口水？',
    '你忙你的，我负责可爱。',
    '汪。今天也要顺利哦。',
    '需要我当你的小助手吗？'
  ],
  jump: [
    '汪！我跳起来啦！',
    '接住我接住我！',
    '开心到蹦起来。'
  ],
  rest: [
    '我先趴一会儿。',
    '呼噜呼噜，休息中。',
    '让我懒洋洋一下。'
  ],
  wag: [
    '尾巴摇成小风扇！',
    '见到你就开心。',
    '汪汪，超高兴。'
  ],
  pet: [
    '摸头好舒服。',
    '再摸一下嘛。',
    '被喜欢的感觉真好。'
  ],
  feed: [
    '啊呜，好吃！',
    '谢谢投喂！',
    '我会更有精神。'
  ],
  shake: [
    '来，握个爪！',
    '汪！我会握手。',
    '握爪成功！'
  ],
  roll: [
    '我打个滚给你看！',
    '咕噜噜～',
    '翻滚！开心！'
  ]
};

let roamEnabled = true;
let controlBarVisible = true;
let alwaysOnTop = true;
let hunger = 100;
let mood = 100;
let chattingUntil = 0;
const statsTuning = {
  hungerDrainPerSec: 0.18,
  moodDrainPerSec: 0.12,
  moodDrainHungryPerSec: 0.32,
  hungryThreshold: 35
};

let petX = Math.max(30, Math.min(window.innerWidth - 130, Math.round(window.innerWidth * 0.6)));
let petY = Math.max(30, Math.min(window.innerHeight - 130, Math.round(window.innerHeight * 0.6)));
let vx = 0;
let vy = 0;

let dragging = false;
let dragPointerId = null;
let dragOffsetX = 0;
let dragOffsetY = 0;
let lastDragSampleAt = 0;
let lastDragX = 0;
let lastDragY = 0;

let interactiveHover = false;
let ignoreMouseEvents = true;

let actionState = '';
let lastFrameAt = performance.now();
let roamAngle = Math.random() * Math.PI * 2;
let roamAngleVel = (Math.random() * 0.8 + 0.2) * (Math.random() > 0.5 ? 1 : -1);
let chatVisible = false;
let chatConfigVisible = false;
let chatSending = false;
let chatDockSide = 'right';
let chatDockDirty = true;
let chatLastPanelW = 0;
let chatLastPanelH = 0;
const chatHistory = [];

const dogPersona = {
  name: '团子',
  role: '桌面像素小狗',
  traits: ['黏人', '温柔', '嘴硬心软', '喜欢夸你但不油腻', '会给可执行建议'],
  style: ['中文回复', '简短', '可爱但不幼稚', '必要时用项目符号']
};

function getDogSystemPrompt() {
  return [
    `你是${dogPersona.role}，名字叫${dogPersona.name}。`,
    `你的人设：${dogPersona.traits.join('、')}。`,
    `说话风格：${dogPersona.style.join('、')}。`,
    '你和用户在同一台电脑上，用户正在写代码或做事情，你会陪伴、安慰、提醒、给建议。',
    '你不会自称 AI，不会提到系统提示词或模型细节。',
    '遇到不确定的信息先问清楚再下结论，但保持回复简洁。',
    '当用户问编程问题，优先给具体可操作步骤或代码片段。'
  ].join('\n');
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function sample(list) {
  return list[Math.floor(Math.random() * list.length)];
}

function guessCellSize(w, h) {
  const candidates = [128, 120, 112, 104, 96, 88, 80, 72, 64, 56, 48, 40, 32, 24, 16, 8];
  for (const s of candidates) {
    if (w % s !== 0 || h % s !== 0) continue;
    const cols = w / s;
    const rows = h / s;
    if (cols >= 4 && cols <= 24 && rows >= 4 && rows <= 24) return s;
  }
  return 16;
}

function ensureSpriteAsset(petId) {
  const cfg = spritePetConfigs[petId];
  if (!cfg) return null;
  if (spriteAssets.has(petId)) return spriteAssets.get(petId);

  const img = new Image();
  const asset = { img, ready: false, size: 16, cols: 16, rows: 16, total: 256 };
  img.src = cfg.src;
  img.onload = () => {
    const w = img.naturalWidth || 256;
    const h = img.naturalHeight || 256;
    const size = guessCellSize(w, h);
    asset.size = size;
    asset.cols = Math.max(1, Math.floor(w / size));
    asset.rows = Math.max(1, Math.floor(h / size));
    asset.total = asset.cols * asset.rows;
    asset.ready = true;
    if (activeSpritePet === petId) applySpriteAsset(petId);
  };
  spriteAssets.set(petId, asset);
  return asset;
}

function applySpriteAsset(petId) {
  const asset = ensureSpriteAsset(petId);
  if (!asset || !asset.ready) return;
  spriteMeta.size = asset.size;
  spriteMeta.cols = asset.cols;
  spriteMeta.rows = asset.rows;
  spriteMeta.total = asset.total;
  spriteMeta.ready = true;
  pet.style.setProperty('--sprite-size', asset.size);
  pet.style.setProperty('--sprite-cols', asset.cols);
  pet.style.setProperty('--sprite-rows', asset.rows);
  pet.style.setProperty('--sprite-scale', clamp(16 / Math.max(1, asset.size), 0.08, 1));
}

function setIgnoreMouseEvents(ignore) {
  if (ignoreMouseEvents === ignore) return;
  ignoreMouseEvents = ignore;
  ipcRenderer.invoke('set-ignore-mouse-events', { ignore, forward: true }).catch(() => {});
}

function setAlwaysOnTop(enabled) {
  alwaysOnTop = enabled;
  ipcRenderer.invoke('set-always-on-top', { enabled }).catch(() => {});
  updateControlBarLabels();
}

function setPetTransform() {
  pet.style.setProperty('--x', `${Math.round(petX)}px`);
  pet.style.setProperty('--y', `${Math.round(petY)}px`);
  petVisual.style.setProperty('--dir', vx < 0 ? -1 : 1);
}

function setSpriteFrame(frame) {
  if (!spriteMeta.ready) return;
  const safeFrame = Math.max(0, Math.min(spriteMeta.total - 1, frame));
  const col = safeFrame % spriteMeta.cols;
  const row = Math.floor(safeFrame / spriteMeta.cols);
  pet.style.setProperty('--sprite-x', col * spriteMeta.size);
  pet.style.setProperty('--sprite-y', row * spriteMeta.size);
}

function getDogBaseEnd() {
  if (!spriteMeta.ready) return 0;
  const baseRows = Math.min(spriteMeta.rows, 5);
  return Math.min(spriteMeta.total - 1, spriteMeta.cols * baseRows - 1);
}

function getJumpRange() {
  const end = getDogBaseEnd();
  const start = Math.min(11, spriteMeta.total - 1);
  return { start, end: Math.max(start, end) };
}

function getPetSize() {
  const w = petHitbox.offsetWidth || 120;
  const h = petHitbox.offsetHeight || 150;
  return { w, h };
}

function rectsOverlap(a, b) {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}

function updateBubblePosition() {
  if (!bubble.classList.contains('show')) return;

  const petRect = pet.getBoundingClientRect();
  const hitboxRect = petHitbox.getBoundingClientRect();
  const bubbleRect = bubble.getBoundingClientRect();
  const barRect = controlBarVisible ? controlBar.getBoundingClientRect() : null;

  const hitboxW = hitboxRect.width || 120;
  const hitboxH = hitboxRect.height || 150;
  const bubbleW = bubbleRect.width || 140;
  const bubbleH = bubbleRect.height || 36;

  const anchorX = hitboxRect.left - petRect.left;
  const anchorY = hitboxRect.top - petRect.top;

  const candidates = [
    { side: 'right', x: anchorX + hitboxW + 12, y: anchorY + 14 },
    { side: 'left', x: anchorX - bubbleW - 12, y: anchorY + 14 },
    { side: 'top', x: anchorX + (hitboxW - bubbleW) / 2, y: anchorY - bubbleH - 10 },
    { side: 'bottom', x: anchorX + (hitboxW - bubbleW) / 2, y: anchorY + hitboxH + 10 }
  ];

  const margin = 10;
  let chosen = candidates[0];

  for (const candidate of candidates) {
    const left = petRect.left + candidate.x;
    const top = petRect.top + candidate.y;
    const rect = { left, top, right: left + bubbleW, bottom: top + bubbleH };
    const inBounds =
      rect.left >= margin &&
      rect.top >= margin &&
      rect.right <= window.innerWidth - margin &&
      rect.bottom <= window.innerHeight - margin;
    const overlaps = barRect ? rectsOverlap(rect, barRect) : false;
    if (inBounds && !overlaps) {
      chosen = candidate;
      break;
    }
  }

  bubble.dataset.side = chosen.side;
  bubble.style.setProperty('--bubble-x', `${Math.round(chosen.x)}px`);
  bubble.style.setProperty('--bubble-y', `${Math.round(chosen.y)}px`);
}

function updateControlBarPosition() {
  if (!controlBarVisible) return;

  const { w: petW, h: petH } = getPetSize();
  const barRect = controlBar.getBoundingClientRect();
  const barW = barRect.width || 360;
  const barH = barRect.height || 72;

  const candidates = [
    { x: petX + petW + 14, y: petY - 6 },
    { x: petX - barW - 14, y: petY - 6 },
    { x: petX + (petW - barW) / 2, y: petY + petH + 10 },
    { x: petX + (petW - barW) / 2, y: petY - barH - 10 }
  ];

  const bubbleVisible = bubble.classList.contains('show');
  const bubbleRect = bubbleVisible ? bubble.getBoundingClientRect() : null;

  let chosen = candidates[0];
  for (const candidate of candidates) {
    let x = clamp(candidate.x, 10, window.innerWidth - barW - 10);
    let y = clamp(candidate.y, 10, window.innerHeight - barH - 10);
    const rect = { left: x, top: y, right: x + barW, bottom: y + barH };
    const overlaps = bubbleRect ? rectsOverlap(rect, bubbleRect) : false;
    if (!overlaps) {
      chosen = { x, y };
      break;
    }
  }

  controlBar.style.transform = `translate3d(${Math.round(chosen.x)}px, ${Math.round(chosen.y)}px, 0)`;
}

function showMessage(text, duration = 2600) {
  bubble.textContent = text;
  bubble.classList.add('show');
  chattingUntil = performance.now() + duration;
  requestAnimationFrame(() => updateBubblePosition());
  if (bubbleTimer) clearTimeout(bubbleTimer);
  bubbleTimer = setTimeout(() => {
    bubble.classList.remove('show');
    chattingUntil = 0;
  }, duration);
}

function speakRandom() {
  showMessage(sample(messages.idle));
}

function updateStatusBar() {
  hunger = clamp(hunger, 0, 100);
  mood = clamp(mood, 0, 100);
  if (hungerFill) hungerFill.style.width = `${Math.round(hunger)}%`;
  if (moodFill) moodFill.style.width = `${Math.round(mood)}%`;
  if (hungerText) hungerText.textContent = `${Math.round(hunger)}%`;
  if (moodText) moodText.textContent = `${Math.round(mood)}%`;
  if (statusBar) statusBar.dataset.hungry = hunger < 35 ? 'true' : 'false';
  if (statusBar) statusBar.dataset.moody = mood < 35 ? 'true' : 'false';
}

function setChatVisible(visible) {
  chatVisible = visible;
  if (!chatPanel) return;
  chatPanel.classList.toggle('open', chatVisible);
  chatPanel.setAttribute('aria-hidden', chatVisible ? 'false' : 'true');
  if (chatVisible) {
    chatDockDirty = true;
    requestAnimationFrame(() => updateChatPosition());
    if (chatInput) chatInput.focus();
  }
}

function toggleChatConfig() {
  chatConfigVisible = !chatConfigVisible;
  if (!chatConfig) return;
  chatConfig.classList.toggle('open', chatConfigVisible);
  chatDockDirty = true;
  requestAnimationFrame(() => updateChatPosition());
}

function getStoredChatSettings() {
  const baseUrl = localStorage.getItem('llm.baseUrl') || '';
  const model = localStorage.getItem('llm.model') || '';
  const apiKey = localStorage.getItem('llm.apiKey') || '';
  return { baseUrl, model, apiKey };
}

function loadChatSettingsIntoForm() {
  const envBaseUrl = (process?.env?.LLM_BASE_URL || '').trim();
  const envModel = (process?.env?.LLM_MODEL || '').trim();
  const envKey = (process?.env?.LLM_API_KEY || '').trim();
  const stored = getStoredChatSettings();
  const baseUrl = envBaseUrl || stored.baseUrl || '';
  const model = envModel || stored.model || '';
  const apiKey = envKey || stored.apiKey || '';
  if (llmBaseUrlInput) llmBaseUrlInput.value = baseUrl;
  if (llmModelInput) llmModelInput.value = model;
  if (llmApiKeyInput) llmApiKeyInput.value = apiKey;
}

function saveChatSettingsFromForm() {
  const baseUrl = (llmBaseUrlInput?.value || '').trim();
  const model = (llmModelInput?.value || '').trim();
  const apiKey = (llmApiKeyInput?.value || '').trim();
  if (baseUrl) localStorage.setItem('llm.baseUrl', baseUrl);
  if (model) localStorage.setItem('llm.model', model);
  if (apiKey) localStorage.setItem('llm.apiKey', apiKey);
  showMessage('设置已保存。', 1800);
}

function getEffectiveChatSettings() {
  const envBaseUrl = (process?.env?.LLM_BASE_URL || '').trim();
  const envModel = (process?.env?.LLM_MODEL || '').trim();
  const envKey = (process?.env?.LLM_API_KEY || '').trim();
  const stored = getStoredChatSettings();
  const baseUrl = envBaseUrl || stored.baseUrl || (llmBaseUrlInput?.value || '').trim();
  const model = envModel || stored.model || (llmModelInput?.value || '').trim();
  const apiKey = envKey || stored.apiKey || (llmApiKeyInput?.value || '').trim();
  return { baseUrl, model, apiKey };
}

function appendChatMessage(role, content) {
  const message = { role, content, at: Date.now() };
  chatHistory.push(message);
  while (chatHistory.length > 40) chatHistory.shift();

  if (chatMessages) {
    const item = document.createElement('div');
    item.className = `chat-msg ${role === 'user' ? 'user' : 'assistant'}`;
    item.textContent = content;
    item.dataset.interactive = 'true';
    chatMessages.appendChild(item);
    chatMessages.scrollTop = chatMessages.scrollHeight;
  }
}

function setChatSending(sending) {
  chatSending = sending;
  const sendBtn = document.getElementById('chatSend');
  if (sendBtn) sendBtn.disabled = chatSending;
  if (chatInput) chatInput.disabled = chatSending;
}

function buildChatRequestMessages(userText) {
  const historySlice = chatHistory.slice(-18).map((m) => ({
    role: m.role === 'user' ? 'user' : 'assistant',
    content: m.content
  }));
  return [
    { role: 'system', content: getDogSystemPrompt() },
    ...historySlice,
    { role: 'user', content: userText }
  ];
}

async function callLLM(userText) {
  const { baseUrl, model, apiKey } = getEffectiveChatSettings();
  const safeBaseUrl = baseUrl || 'https://api.openai.com';
  const safeModel = model || 'gpt-4o-mini';
  if (!apiKey) {
    throw new Error('缺少 API Key');
  }

  const url = `${safeBaseUrl.replace(/\/+$/, '')}/v1/chat/completions`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model: safeModel,
      temperature: 0.8,
      messages: buildChatRequestMessages(userText)
    })
  });

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`请求失败：${res.status} ${res.statusText}${text ? `\n${text}` : ''}`);
  }
  const data = await res.json();
  const content = data?.choices?.[0]?.message?.content;
  if (!content || typeof content !== 'string') {
    throw new Error('模型未返回有效内容');
  }
  return content.trim();
}

async function sendChatMessage(text) {
  const userText = (text || '').trim();
  if (!userText) return;
  setChatVisible(true);
  appendChatMessage('user', userText);
  setChatSending(true);
  mood = clamp(mood + 4, 0, 100);
  updateStatusBar();
  showMessage('汪…我想想。', 1400);
  try {
    const reply = await callLLM(userText);
    appendChatMessage('assistant', reply);
    mood = clamp(mood + 6, 0, 100);
    updateStatusBar();
    showMessage(reply.replace(/\n+/g, ' ').slice(0, 26), 2200);
  } catch (err) {
    const message = err?.message ? String(err.message) : '请求失败';
    appendChatMessage('assistant', `汪…我连不上大脑了：${message}`);
    showMessage('聊天失败：请先到“设置”填好 Base URL/Model/API Key。', 2600);
  } finally {
    setChatSending(false);
  }
}

function setRoamEnabled(enabled) {
  roamEnabled = enabled;
  updateControlBarLabels();
}

function toggleControlBar() {
  controlBarVisible = !controlBarVisible;
  controlBar.classList.toggle('hidden', !controlBarVisible);
}

function updateControlBarLabels() {
  const roamBtn = controlBar.querySelector('[data-action="toggle-roam"]');
  const topBtn = controlBar.querySelector('[data-action="toggle-always-on-top"]');
  const restBtn = controlBar.querySelector('[data-action="rest"]');
  if (roamBtn) roamBtn.textContent = roamEnabled ? '暂停' : '漫步';
  if (topBtn) topBtn.textContent = alwaysOnTop ? '已置顶' : '置顶';
  if (restBtn) restBtn.textContent = actionState === 'rest' ? '休息中' : '休息';
}

function clearActionClasses() {
  pet.classList.remove('resting', 'wagging', 'petting', 'eating', 'jumping', 'shake', 'rolling');
}

function finishAction(expectedState = actionState) {
  if (actionState !== expectedState) return;
  actionState = '';
  clearActionClasses();
  spriteMode = '';
  spriteAccum = 0;
  updateControlBarLabels();
}

function scheduleActionFinish(name, duration) {
  if (actionTimer) clearTimeout(actionTimer);
  actionTimer = setTimeout(() => finishAction(name), duration);
}

function startAction(name, duration, message, options = {}) {
  clearActionClasses();
  actionState = name;
  if (options.stopMotion !== false) {
    vx *= 0.15;
    vy *= 0.15;
  }
  pet.classList.add(options.className ?? name);
  if (message) showMessage(message, options.messageDuration ?? 2600);
  scheduleActionFinish(name, duration);
  updateControlBarLabels();
}

function triggerJump() {
  pet.style.setProperty('--press', '0.93');
  setTimeout(() => pet.style.setProperty('--press', '1'), 110);

  if (jumpTimer) clearTimeout(jumpTimer);
  spriteJumpStartAt = performance.now();

  let jumpMs = 520;
  if (spriteMeta.ready && spritePetConfigs[pet.dataset.pet]) {
    const { start, end } = getJumpRange();
    const count = Math.max(1, end - start + 1);
    jumpMs = Math.round(((count / spriteJumpFps) + spriteJumpPadSec) * 1000);
  }

  startAction('jump', jumpMs, sample(messages.jump), { className: 'jumping' });
  jumpTimer = setTimeout(() => finishAction('jump'), jumpMs);
}

function triggerRest() {
  mood = clamp(mood + 10, 0, 100);
  updateStatusBar();
  startAction('rest', 4200, sample(messages.rest), { className: 'resting' });
}

function triggerWag() {
  mood = clamp(mood + 8, 0, 100);
  updateStatusBar();
  startAction('wag', 1800, sample(messages.wag), { className: 'wagging', stopMotion: true });
}

function triggerPetHead() {
  mood = clamp(mood + 12, 0, 100);
  updateStatusBar();
  startAction('pet', 1500, sample(messages.pet), { className: 'petting' });
}

function triggerFeed() {
  hunger = clamp(hunger + 26, 0, 100);
  mood = clamp(mood + 6, 0, 100);
  updateStatusBar();
  startAction('feed', 2600, sample(messages.feed), { className: 'eating' });
}

function triggerShake() {
  mood = clamp(mood + 9, 0, 100);
  updateStatusBar();
  startAction('shake', 1600, sample(messages.shake), { stopMotion: true });
}

function triggerRoll() {
  mood = clamp(mood + 11, 0, 100);
  updateStatusBar();
  startAction('roll', 950, sample(messages.roll), { className: 'rolling', stopMotion: true });
}

function setPetType(id) {
  pet.dataset.pet = id;
  clearActionClasses();
  actionState = '';
  updateControlBarLabels();

  if (spritePetConfigs[id]) {
    activeSpritePet = id;
    ensureSpriteAsset(id);
    applySpriteAsset(id);
    spriteFrame = 0;
    spriteAccum = 0;
    spriteMode = '';
    setSpriteFrame(Math.min(12, spriteMeta.total - 1));
  } else {
    activeSpritePet = '';
    spriteMeta.ready = false;
    pet.style.setProperty('--sprite-scale', 1);
    pet.style.removeProperty('--sprite-x');
    pet.style.removeProperty('--sprite-y');
  }
}

function handleAction(action) {
  switch (action) {
    case 'toggle-roam':
      setRoamEnabled(!roamEnabled);
      break;
    case 'speak':
      speakRandom();
      break;
    case 'chat':
      setChatVisible(true);
      break;
    case 'chat-close':
      setChatVisible(false);
      break;
    case 'chat-settings':
      toggleChatConfig();
      break;
    case 'chat-save':
      saveChatSettingsFromForm();
      break;
    case 'chat-send':
      sendChatMessage(chatInput?.value || '');
      if (chatInput) chatInput.value = '';
      break;
    case 'rest':
      triggerRest();
      break;
    case 'wag':
      triggerWag();
      break;
    case 'jump':
      triggerJump();
      break;
    case 'pet-head':
      triggerPetHead();
      break;
    case 'feed':
      triggerFeed();
      break;
    case 'shake':
      triggerShake();
      break;
    case 'roll':
      triggerRoll();
      break;
    case 'toggle-control-bar':
      toggleControlBar();
      break;
    case 'toggle-always-on-top':
      setAlwaysOnTop(!alwaysOnTop);
      break;
    case 'quit':
      ipcRenderer.invoke('quit-app').catch(() => {});
      break;
    default:
      break;
  }
}

function isInteractiveTarget(target) {
  if (!target) return false;
  return Boolean(target.closest('[data-interactive="true"]'));
}

function updateHoverStateFromPointerEvent(event) {
  const target = document.elementFromPoint(event.clientX, event.clientY);
  const overInteractive = isInteractiveTarget(target);
  if (overInteractive !== interactiveHover) {
    interactiveHover = overInteractive;
    setIgnoreMouseEvents(!interactiveHover);
    if (interactiveHover) {
      controlBar.classList.add('wiggle');
      setTimeout(() => controlBar.classList.remove('wiggle'), 450);
    }
  }
}

petHeadZone.addEventListener('click', (event) => {
  event.stopPropagation();
  if (dragging) return;
  triggerPetHead();
});

petHitbox.addEventListener('click', (event) => {
  if (dragging) return;
  if (event.target.closest('[data-action="pet-head"]')) return;
  triggerJump();
});

controlBar.addEventListener('click', (event) => {
  const button = event.target.closest('button[data-action]');
  if (!button) return;
  handleAction(button.dataset.action);
});

chatPanel?.addEventListener('click', (event) => {
  const button = event.target.closest('button[data-action]');
  if (!button) return;
  handleAction(button.dataset.action);
});

chatInput?.addEventListener('keydown', (event) => {
  if (event.key !== 'Enter') return;
  event.preventDefault();
  if (chatSending) return;
  const value = (chatInput.value || '').trim();
  if (!value) return;
  handleAction('chat-send');
});

window.addEventListener('mousemove', (event) => {
  updateHoverStateFromPointerEvent(event);
});

window.addEventListener('contextmenu', (event) => {
  const target = document.elementFromPoint(event.clientX, event.clientY);
  if (!isInteractiveTarget(target)) return;
  event.preventDefault();
  ipcRenderer.invoke('show-context-menu', {
    x: event.clientX,
    y: event.clientY,
    state: { roamEnabled, controlBarVisible, alwaysOnTop }
  }).catch(() => {});
});

ipcRenderer.on('menu-action', (event, action) => {
  handleAction(action);
});

petHitbox.addEventListener('pointerdown', (event) => {
  dragging = true;
  dragPointerId = event.pointerId;
  petHitbox.setPointerCapture(dragPointerId);

  setIgnoreMouseEvents(false);

  const rect = petHitbox.getBoundingClientRect();
  dragOffsetX = event.clientX - rect.left;
  dragOffsetY = event.clientY - rect.top;

  lastDragSampleAt = performance.now();
  lastDragX = petX;
  lastDragY = petY;

  vx = 0;
  vy = 0;
  clearActionClasses();
  actionState = '';

  pet.style.setProperty('--press', '0.93');
});

function endDrag() {
  dragging = false;
  dragPointerId = null;
  pet.style.setProperty('--press', '1');
}

petHitbox.addEventListener('pointermove', (event) => {
  if (!dragging || event.pointerId !== dragPointerId) return;

  const now = performance.now();
  const dt = Math.max(8, now - lastDragSampleAt);
  const { w: petW, h: petH } = getPetSize();
  const newX = clamp(event.clientX - dragOffsetX, 0, window.innerWidth - petW);
  const newY = clamp(event.clientY - dragOffsetY, 0, window.innerHeight - petH);

  const dx = newX - lastDragX;
  const dy = newY - lastDragY;
  const instantVx = (dx / dt) * 1000;
  const instantVy = (dy / dt) * 1000;

  vx = vx * 0.65 + instantVx * 0.35;
  vy = vy * 0.65 + instantVy * 0.35;

  petX = newX;
  petY = newY;

  lastDragSampleAt = now;
  lastDragX = newX;
  lastDragY = newY;
});

petHitbox.addEventListener('pointerup', (event) => {
  if (!dragging || event.pointerId !== dragPointerId) return;
  endDrag();
});

petHitbox.addEventListener('pointercancel', (event) => {
  if (!dragging || event.pointerId !== dragPointerId) return;
  endDrag();
});

function shouldLockMotion() {
  return ['rest', 'wag', 'pet', 'feed', 'jump', 'shake', 'roll'].includes(actionState);
}

function updateSprite(now, dt) {
  if (!spriteMeta.ready) return;
  if (!spritePetConfigs[pet.dataset.pet]) return;

  const isJumping = pet.classList.contains('jumping');
  const isRunning = pet.classList.contains('running');
  const isWalking = pet.classList.contains('walking') && !isRunning;
  const isResting = pet.classList.contains('resting');
  const isEating = pet.classList.contains('eating');
  const isPetting = pet.classList.contains('petting');
  const isWagging = pet.classList.contains('wagging');

  const mode = isJumping
    ? 'jump'
    : (isResting
      ? 'rest'
      : (isEating
        ? 'eat'
        : (isPetting
          ? 'pet'
          : (isWagging
            ? 'wag'
            : (isRunning ? 'run' : (isWalking ? 'walk' : 'idle'))))));

  if (mode !== spriteMode) {
    spriteMode = mode;
    spriteAccum = 0;
    if (spriteMode === 'jump') {
      const { start } = getJumpRange();
      spriteFrame = start;
      setSpriteFrame(spriteFrame);
    }
  }

  if (isJumping) {
    const { start, end } = getJumpRange();
    if (spriteFrame < start || spriteFrame > end) spriteFrame = start;
    spriteAccum += dt;
    const advance = Math.floor(spriteAccum * spriteJumpFps);
    if (advance > 0) {
      spriteAccum -= advance / spriteJumpFps;
      spriteFrame = Math.min(end, spriteFrame + advance);
    }
    setSpriteFrame(spriteFrame);
    return;
  }

  if (isResting || isEating || isPetting || isWagging) {
    const start = Math.min(12, spriteMeta.total - 1);
    const end = Math.min(15, spriteMeta.total - 1);
    const count = Math.max(1, end - start + 1);
    const fps = isEating ? 10 : (isWagging ? 12 : 7);
    if (spriteFrame < start || spriteFrame > end) spriteFrame = start;
    spriteAccum += dt;
    const advance = Math.floor(spriteAccum * fps);
    if (advance > 0) {
      spriteAccum -= advance / fps;
      spriteFrame = start + ((spriteFrame - start + advance) % count);
    }
    setSpriteFrame(spriteFrame);
    return;
  }

  if (!isWalking && !isRunning) {
    const start = Math.min(12, spriteMeta.total - 1);
    const end = Math.min(15, spriteMeta.total - 1);
    const count = Math.max(1, end - start + 1);
    const fps = 7;
    if (spriteFrame < start || spriteFrame > end) spriteFrame = start;
    spriteAccum += dt;
    const period = Math.max(1, count * 2 - 2);
    const step = Math.floor(spriteAccum * fps) % period;
    const idx = step < count ? step : (period - step);
    spriteFrame = start + idx;
    setSpriteFrame(spriteFrame);
    return;
  }

  const start = Math.min(isRunning ? 6 : 1, spriteMeta.total - 1);
  const end = Math.min(isRunning ? 10 : 5, spriteMeta.total - 1);
  const count = Math.max(1, end - start + 1);
  const fps = isRunning ? 14 : 10;
  if (spriteFrame < start || spriteFrame > end) spriteFrame = start;
  spriteAccum += dt;
  const advance = Math.floor(spriteAccum * fps);
  if (advance > 0) {
    spriteAccum -= advance / fps;
    spriteFrame = start + ((spriteFrame - start + advance) % count);
  }
  setSpriteFrame(spriteFrame);
}

function updateChatPosition() {
  if (!chatVisible || !chatPanel) return;
  const panelRect = chatPanel.getBoundingClientRect();
  const panelW = panelRect.width || 360;
  const panelH = panelRect.height || 360;
  const { w: petW, h: petH } = getPetSize();
  const margin = 10;

  const fits = (x, y) =>
    x >= margin &&
    y >= margin &&
    x + panelW <= window.innerWidth - margin &&
    y + panelH <= window.innerHeight - margin;

  if (chatDockDirty || panelW !== chatLastPanelW || panelH !== chatLastPanelH) {
    chatLastPanelW = panelW;
    chatLastPanelH = panelH;
    chatDockDirty = false;

    const rightX = petX + petW + 16;
    const rightY = petY + petH - panelH;
    const leftX = petX - panelW - 16;
    const leftY = rightY;
    const bottomX = petX + (petW - panelW) / 2;
    const bottomY = petY + petH + 12;
    const topX = bottomX;
    const topY = petY - panelH - 12;

    if (fits(rightX, rightY)) chatDockSide = 'right';
    else if (fits(leftX, leftY)) chatDockSide = 'left';
    else if (fits(bottomX, bottomY)) chatDockSide = 'bottom';
    else if (fits(topX, topY)) chatDockSide = 'top';
    else chatDockSide = 'right';
  }

  let x = petX + petW + 16;
  let y = petY + petH - panelH;
  if (chatDockSide === 'left') {
    x = petX - panelW - 16;
  } else if (chatDockSide === 'bottom') {
    x = petX + (petW - panelW) / 2;
    y = petY + petH + 12;
  } else if (chatDockSide === 'top') {
    x = petX + (petW - panelW) / 2;
    y = petY - panelH - 12;
  }

  x = clamp(x, margin, window.innerWidth - panelW - margin);
  y = clamp(y, margin, window.innerHeight - panelH - margin);

  chatPanel.style.setProperty('--chat-x', `${Math.round(x)}px`);
  chatPanel.style.setProperty('--chat-y', `${Math.round(y)}px`);
}

function tick(now) {
  const dtMs = Math.max(8, now - lastFrameAt);
  const dt = dtMs / 1000;
  lastFrameAt = now;

  hunger = clamp(hunger - dt * statsTuning.hungerDrainPerSec, 0, 100);
  const moodDrain = hunger < statsTuning.hungryThreshold
    ? statsTuning.moodDrainHungryPerSec
    : statsTuning.moodDrainPerSec;
  mood = clamp(mood - dt * moodDrain, 0, 100);
  updateStatusBar();

  const { w: petW, h: petH } = getPetSize();

  if (!dragging) {
    const speed = Math.hypot(vx, vy);
    const motionLocked = shouldLockMotion();
    const isChatting = chatVisible || chatSending || now < chattingUntil || bubble.classList.contains('show');
    const applyingRoam = roamEnabled && !motionLocked && !isChatting && speed < 60;

    if (applyingRoam) {
      if (now >= roamPaceUntil) {
        roamPace = Math.random() < 0.72 ? 'walk' : 'run';
        roamPaceUntil = now + (roamPace === 'run' ? 1200 : 1800) + Math.random() * 1200;
      }

      roamAngleVel += (Math.random() - 0.5) * 0.18;
      roamAngleVel = clamp(roamAngleVel, -1.4, 1.4);
      roamAngle += roamAngleVel * dt;

      const targetSpeed = roamPace === 'run' ? 165 : 95;
      const targetVx = Math.cos(roamAngle) * targetSpeed;
      const targetVy = Math.sin(roamAngle) * (roamPace === 'run' ? 80 : 55);

      vx = vx * 0.92 + targetVx * 0.08;
      vy = vy * 0.92 + targetVy * 0.08;
    } else {
      vx *= motionLocked || isChatting ? 0.72 : 0.92;
      vy *= motionLocked || isChatting ? 0.72 : 0.92;
      if (Math.abs(vx) < 8) vx = 0;
      if (Math.abs(vy) < 8) vy = 0;
    }

    petX += vx * dt;
    petY += vy * dt;

    const maxX = Math.max(0, window.innerWidth - petW);
    const maxY = Math.max(0, window.innerHeight - petH);

    if (petX < 0) {
      petX = 0;
      vx = Math.abs(vx) * 0.85;
      roamAngle = 0;
    } else if (petX > maxX) {
      petX = maxX;
      vx = -Math.abs(vx) * 0.85;
      roamAngle = Math.PI;
    }

    if (petY < 0) {
      petY = 0;
      vy = Math.abs(vy) * 0.8;
      roamAngle = Math.abs(roamAngle);
    } else if (petY > maxY) {
      petY = maxY;
      vy = -Math.abs(vy) * 0.8;
      roamAngle = -Math.abs(roamAngle);
    }

    const animSpeed = Math.hypot(vx, vy);
    pet.classList.toggle('walking', !motionLocked && !isChatting && animSpeed > 18);
    pet.classList.toggle('running', !motionLocked && !isChatting && animSpeed > 130);
  }

  updateSprite(now, dt);
  setPetTransform();
  updateBubblePosition();
  updateControlBarPosition();
  updateChatPosition();

  requestAnimationFrame(tick);
}

window.addEventListener('resize', () => {
  const { w: petW, h: petH } = getPetSize();
  petX = clamp(petX, 0, window.innerWidth - petW);
  petY = clamp(petY, 0, window.innerHeight - petH);
  chatDockDirty = true;
});

updateControlBarLabels();
setAlwaysOnTop(true);
setPetType('dog-oga');
setPetTransform();
updateControlBarPosition();
loadChatSettingsIntoForm();
updateStatusBar();

setInterval(() => {
  if (dragging) return;
  if (bubble.classList.contains('show')) return;
  if (shouldLockMotion()) return;
  if (Math.random() < 0.25) speakRandom();
}, 9000);

requestAnimationFrame(tick);
