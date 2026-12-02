/* Seasonal Harvest - a cozy gardening game, written from scratch for Make.Fun.
   Plant seeds, water the beds, chase pests, harvest in season and keep the
   garden alive through Spring, Summer, Autumn and Winter. No external assets:
   all art is drawn on canvas and all sound is synthesized with WebAudio. */
'use strict';

var W = 1280, H = 800;
var canvas = document.getElementById('game');
var ctx = canvas.getContext('2d');

/* ---------- data ---------- */
var SEASONS = [
  { name: 'Spring', color: '#7ec850', dark: '#4d8f2f', days: 3 },
  { name: 'Summer', color: '#ffc93c', dark: '#c98f00', days: 3 },
  { name: 'Autumn', color: '#e8862e', dark: '#b35c12', days: 3 },
  { name: 'Winter', color: '#9fc6e8', dark: '#5b87ad', days: 3 }
];
var CROPS = {
  radish:    { name: 'Radish',    grow: 18, price: 12, score: 40,  seedCost: 5,  season: 0, color: '#e2543e', leaf: '#3f9e4d', blurb: 'Fast and cheap' },
  tomato:    { name: 'Tomato',    grow: 30, price: 25, score: 80,  seedCost: 10, season: 1, color: '#e33f2f', leaf: '#2f7d32', blurb: 'Steady seller' },
  pumpkin:   { name: 'Pumpkin',   grow: 45, price: 45, score: 150, seedCost: 20, season: 2, color: '#f08a1d', leaf: '#2e7d32', blurb: 'Slow but pricey' },
  sunflower: { name: 'Sunflower', grow: 25, price: 20, score: 70,  seedCost: 15, season: 1, color: '#ffc93c', leaf: '#3c8c3f', blurb: 'Sunny bonus in Summer' }
};
var CROP_ORDER = ['radish', 'tomato', 'pumpkin', 'sunflower'];
var COLS = 6, ROWS = 4;
var DAY_LEN = 75;          /* seconds per day */
var RIPE_LIMIT = 12;       /* seconds a ripe crop waits before it wilts */
var PEST_TIME = 8;         /* seconds a pest has to eat a plant */
var START_CREDITS = 50;

/* layout (internal 1280x800 canvas) */
var L = {
  hud: { y: 10, h: 46 },
  cal: { x: 60, y: 66, w: 1160, h: 42 },
  grid: { x: 60, y: 120, pw: 104, ph: 92, gap: 10 },
  panel: { x: 754, y: 120, w: 466, h: 398 },
  shop: { x: 60, y: 534, w: 1160, h: 252 }
};
L.grid.w = COLS * L.grid.pw + (COLS - 1) * L.grid.gap;
L.grid.h = ROWS * L.grid.ph + (ROWS - 1) * L.grid.gap;

/* ---------- utils ---------- */
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    var t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
function lerp(a, b, t) { return a + (b - a) * t; }
function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function text(str, x, y, size, color, align, weight) {
  ctx.fillStyle = color;
  ctx.font = (weight || 'bold') + ' ' + size + 'px "Trebuchet MS", "Segoe UI", sans-serif';
  ctx.textAlign = align || 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}
function loadHi() {
  try { return parseInt(localStorage.getItem('seasonalHarvestHiScore') || '0', 10) || 0; }
  catch (e) { return 0; }
}
function saveHi(v) {
  try { localStorage.setItem('seasonalHarvestHiScore', String(v)); } catch (e) { /* storage unavailable */ }
}

/* ---------- audio (WebAudio, synthesized, no files) ---------- */
var AC = null, masterGain = null;
function audio() {
  if (AC) return AC;
  try {
    var Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return null;
    AC = new Ctor();
    masterGain = AC.createGain();
    masterGain.gain.value = 0.5;
    masterGain.connect(AC.destination);
  } catch (e) { AC = null; }
  return AC;
}
function tone(freq, dur, type, vol, slideTo) {
  if (G.muted) return;
  var ac = audio();
  if (!ac || !masterGain) return;
  try {
    if (ac.state === 'suspended') ac.resume();
    var o = ac.createOscillator(), g = ac.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, ac.currentTime);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), ac.currentTime + dur);
    g.gain.setValueAtTime(vol || 0.2, ac.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + dur);
    o.connect(g); g.connect(masterGain);
    o.start(); o.stop(ac.currentTime + dur + 0.02);
  } catch (e) { /* ignore audio errors */ }
}
function sfx(name) {
  if (G.muted) return;
  switch (name) {
    case 'click': tone(800, 0.06, 'square', 0.08); break;
    case 'plant': tone(300, 0.12, 'triangle', 0.2, 520); break;
    case 'water': tone(620, 0.28, 'sine', 0.16, 190); break;
    case 'harvest': tone(880, 0.1, 'sine', 0.22); setTimeout(function () { tone(1318, 0.14, 'sine', 0.22); }, 90); break;
    case 'coin': tone(1200, 0.09, 'square', 0.1); setTimeout(function () { tone(1600, 0.12, 'square', 0.1); }, 70); break;
    case 'squash': tone(180, 0.15, 'sawtooth', 0.22, 70); break;
    case 'bad': tone(320, 0.35, 'sawtooth', 0.2, 110); break;
    case 'pest': tone(520, 0.12, 'square', 0.12, 760); break;
    case 'day': tone(523, 0.12, 'sine', 0.2); setTimeout(function () { tone(659, 0.12, 'sine', 0.2); }, 110); setTimeout(function () { tone(784, 0.2, 'sine', 0.2); }, 220); break;
    case 'over': tone(392, 0.25, 'triangle', 0.22); setTimeout(function () { tone(311, 0.25, 'triangle', 0.22); }, 220); setTimeout(function () { tone(233, 0.5, 'triangle', 0.22); }, 440); break;
  }
}

/* ---------- state ---------- */
function emptyPlot() {
  return { crop: null, growth: 0, stage: 0, moisture: 0, ripeTime: 0, pest: null };
}
function freshState() {
  var plots = [];
  for (var i = 0; i < COLS * ROWS; i++) plots.push(emptyPlot());
  return {
    screen: 'title',           /* title | playing | paused | over */
    score: 0, credits: START_CREDITS, hiScore: loadHi(),
    lives: 3, day: 1, dayTimeLeft: DAY_LEN,
    combo: 0, bestCombo: 0, harvested: 0, harvestedByCrop: { radish: 0, tomato: 0, pumpkin: 0, sunflower: 0 },
    seeds: { radish: 5, tomato: 3, pumpkin: 2, sunflower: 2 },
    plots: plots,
    tool: 'seed', selectedSeed: 'radish',
    cursor: { col: 0, row: 0 },
    mouse: { x: -1, y: -1, down: false },
    hoverPlot: null,
    pestTimer: 9,
    watering: null,            /* {col,row,t} splash animation */
    floats: [],                /* {x,y,text,color,t} */
    message: '', messageT: 0,
    muted: false, timeScale: 1,
    rng: mulberry32((Date.now() % 2147483647) || 1),
    animT: 0,
    demo: null, demoFrozen: false,
    finalStats: null
  };
}
var G = freshState();

function seasonIndex() { return Math.floor((G.day - 1) / SEASONS[0].days) % 4; }
function dayInSeason() { return (G.day - 1) % SEASONS[0].days + 1; }
function plotXY(col, row) {
  return {
    x: L.grid.x + col * (L.grid.pw + L.grid.gap),
    y: L.grid.y + row * (L.grid.ph + L.grid.gap)
  };
}
function plotAt(x, y) {
  for (var r = 0; r < ROWS; r++) {
    for (var c = 0; c < COLS; c++) {
      var p = plotXY(c, r);
      if (x >= p.x && x < p.x + L.grid.pw && y >= p.y && y < p.y + L.grid.ph) return { col: c, row: r };
    }
  }
  return null;
}
function plotCenter(col, row) {
  var p = plotXY(col, row);
  return { x: p.x + L.grid.pw / 2, y: p.y + L.grid.ph / 2 };
}
function addFloat(x, y, str, color) {
  G.floats.push({ x: x, y: y, text: str, color: color, t: 0 });
  if (G.floats.length > 24) G.floats.shift();
}
function say(msg) { G.message = msg; G.messageT = 3.5; }
function setHi(v) {
  if (v > G.hiScore) { G.hiScore = v; saveHi(v); }
}

/* ---------- actions ---------- */
function startGame() {
  var keepHi = G.hiScore, keepMuted = G.muted;
  var demo = G.demo;
  G = freshState();
  G.hiScore = keepHi; G.muted = keepMuted; G.demo = demo;
  G.screen = 'playing';
  say('Day 1 - Spring! Plant seeds, water them, harvest in season.');
  sfx('day');
}
function plantAt(col, row) {
  var p = G.plots[row * COLS + col];
  if (p.crop) return false;
  var id = G.selectedSeed;
  if (G.seeds[id] <= 0) { say('Out of ' + CROPS[id].name + ' seeds - buy more in the shop below.'); sfx('bad'); return false; }
  G.seeds[id]--;
  p.crop = id; p.growth = 0; p.stage = 0; p.ripeTime = 0;
  var c = plotCenter(col, row);
  addFloat(c.x, c.y - 20, CROPS[id].name + ' planted', '#3f7d2c');
  sfx('plant');
  return true;
}
function waterAt(col, row) {
  var p = G.plots[row * COLS + col];
  p.moisture = 100;
  G.watering = { col: col, row: row, t: 0 };
  sfx('water');
  return true;
}
function harvestAt(col, row) {
  var p = G.plots[row * COLS + col];
  if (!p.crop || p.stage < 4) return false;
  var crop = CROPS[p.crop];
  var inSeason = crop.season === seasonIndex();
  G.combo++;
  if (G.combo > G.bestCombo) G.bestCombo = G.combo;
  var mult = Math.min(5, G.combo);
  var pts = Math.round(crop.score * mult * (inSeason ? 1.5 : 1)) + (p.crop === 'sunflower' && inSeason ? 25 : 0);
  var cash = Math.round(crop.price * (inSeason ? 1.5 : 1));
  G.score += pts;
  G.credits += cash;
  G.harvested++;
  G.harvestedByCrop[p.crop]++;
  setHi(G.score);
  var c = plotCenter(col, row);
  addFloat(c.x, c.y - 26, '+' + pts + ' pts', '#c98f00');
  addFloat(c.x, c.y - 6, '+$' + cash, '#2f7d32');
  if (mult >= 2) addFloat(c.x, c.y - 46, 'COMBO x' + mult + '!', '#e2543e');
  p.crop = null; p.growth = 0; p.stage = 0; p.ripeTime = 0; p.pest = null;
  p.moisture = Math.max(0, p.moisture - 20);
  sfx('harvest'); setTimeout(function () { sfx('coin'); }, 120);
  return true;
}
function squashPest(col, row) {
  var p = G.plots[row * COLS + col];
  if (!p.pest) return false;
  p.pest = null;
  G.score += 5;
  setHi(G.score);
  var c = plotCenter(col, row);
  addFloat(c.x, c.y - 20, 'Pest squashed! +5', '#7a4a22');
  sfx('squash');
  return true;
}
function loseHeart(reason) {
  G.lives--;
  G.combo = 0;
  say(reason + ' You lost a heart!');
  sfx('bad');
  if (G.lives <= 0) gameOver();
}
function wiltPlot(col, row) {
  var p = G.plots[row * COLS + col];
  var name = p.crop ? CROPS[p.crop].name : 'Crop';
  p.crop = null; p.growth = 0; p.stage = 0; p.ripeTime = 0; p.pest = null;
  var c = plotCenter(col, row);
  addFloat(c.x, c.y - 20, name + ' wilted!', '#8a8a8a');
  loseHeart(name + ' wilted before harvest.');
}
function pestEats(col, row) {
  var p = G.plots[row * COLS + col];
  var name = p.crop ? CROPS[p.crop].name : 'Crop';
  p.crop = null; p.growth = 0; p.stage = 0; p.ripeTime = 0; p.pest = null;
  var c = plotCenter(col, row);
  addFloat(c.x, c.y - 20, 'Pest ate the ' + name + '!', '#8a2f2f');
  loseHeart('A pest ate your ' + name + '.');
}
function spawnPest() {
  var candidates = [];
  for (var i = 0; i < G.plots.length; i++) {
    var p = G.plots[i];
    if (p.crop && p.stage >= 1 && !p.pest) candidates.push(i);
  }
  if (!candidates.length) return false;
  var idx = candidates[Math.floor(G.rng() * candidates.length)];
  G.plots[idx].pest = { t: PEST_TIME };
  var col = idx % COLS, row = Math.floor(idx / COLS);
  var c = plotCenter(col, row);
  addFloat(c.x, c.y - 34, 'Pest! Click it!', '#c22');
  sfx('pest');
  return true;
}
function endDay() {
  /* moisture carries over to the next day, a little drier */
  for (var i = 0; i < G.plots.length; i++) G.plots[i].moisture = Math.round(G.plots[i].moisture * 0.6);
  var oldSeason = seasonIndex();
  G.day++;
  G.dayTimeLeft = DAY_LEN;
  G.pestTimer = 8 + G.rng() * 5;
  G.credits += 15;
  var ns = seasonIndex();
  if (ns !== oldSeason) {
    say(SEASONS[ns].name + ' has arrived! ' + seasonBonusText(ns) + ' Daily bonus +$15.');
  } else {
    say('Day ' + G.day + ' - ' + SEASONS[ns].name + '. Moisture carried over. Daily bonus +$15.');
  }
  sfx('day');
}
function seasonBonusText(s) {
  var names = [];
  for (var k = 0; k < CROP_ORDER.length; k++) {
    if (CROPS[CROP_ORDER[k]].season === s) names.push(CROPS[CROP_ORDER[k]].name);
  }
  return names.join(' and ') + ' grow faster and sell for more.';
}
function gameOver() {
  G.screen = 'over';
  G.lives = 0;
  setHi(G.score);
  G.finalStats = { score: G.score, harvested: G.harvested, bestCombo: G.bestCombo, day: G.day };
  sfx('over');
}
function applyTool(col, row) {
  var p = G.plots[row * COLS + col];
  if (p.pest) { squashPest(col, row); return; }
  if (p.crop && p.stage >= 4) { harvestAt(col, row); return; }
  if (G.tool === 'water') { waterAt(col, row); return; }
  if (G.tool === 'harvest') { say('Nothing ripe here yet - wait for the golden ring.'); return; }
  plantAt(col, row);
}

/* ---------- update ---------- */
function update(dt) {
  if (G.demoFrozen) return;
  G.animT += dt;
  for (var i = 0; i < G.floats.length; i++) {
    G.floats[i].t += dt;
    G.floats[i].y -= 22 * dt;
  }
  G.floats = G.floats.filter(function (f) { return f.t < 1.3; });
  if (G.watering) {
    G.watering.t += dt;
    if (G.watering.t > 0.6) G.watering = null;
  }
  if (G.messageT > 0) G.messageT -= dt;
  if (G.screen !== 'playing') return;

  G.dayTimeLeft -= dt;
  if (G.dayTimeLeft <= 0) { endDay(); }

  var sIdx = seasonIndex();
  for (var j = 0; j < G.plots.length; j++) {
    var p = G.plots[j];
    if (p.crop) {
      if (p.moisture > 0) {
        var rate = 1;
        if (sIdx === 3) rate *= 0.5;                    /* Winter slows growth */
        if (CROPS[p.crop].season === sIdx) rate *= 1.25; /* in-season bonus */
        p.growth += (dt * rate) / CROPS[p.crop].grow;
        p.moisture = Math.max(0, p.moisture - dt * 1.2);
      }
      if (p.growth >= 1) {
        p.growth = 1;
        p.stage = 4;
        p.ripeTime += dt;
        if (p.ripeTime > RIPE_LIMIT) {
          var col = j % COLS, row = Math.floor(j / COLS);
          wiltPlot(col, row);
          if (G.screen !== 'playing') return;
        }
      } else {
        p.stage = Math.min(3, Math.floor(p.growth * 5));
      }
      if (p.pest) {
        p.pest.t -= dt;
        if (p.pest.t <= 0) {
          var c2 = j % COLS, r2 = Math.floor(j / COLS);
          pestEats(c2, r2);
          if (G.screen !== 'playing') return;
        }
      }
    } else if (p.moisture > 0) {
      p.moisture = Math.max(0, p.moisture - dt * 0.3);
    }
  }

  G.pestTimer -= dt;
  if (G.pestTimer <= 0) {
    G.pestTimer = 8 + G.rng() * 6;
    var pests = 0;
    for (var k = 0; k < G.plots.length; k++) if (G.plots[k].pest) pests++;
    if (pests < 2) spawnPest();
  }
}

/* ---------- input ---------- */
function toGameCoords(e) {
  var r = canvas.getBoundingClientRect();
  return {
    x: (e.clientX - r.left) * (W / r.width),
    y: (e.clientY - r.top) * (H / r.height)
  };
}
function inRect(x, y, r) { return x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h; }

function shopCardRect(i) {
  return { x: L.shop.x + 14 + i * 288, y: L.shop.y + 46, w: 272, h: 150 };
}
function buyButtonRect(i) {
  var c = shopCardRect(i);
  return { x: c.x + c.w - 92, y: c.y + c.h - 38, w: 80, h: 28 };
}
function toolButtonRect(i) {
  return { x: L.panel.x + 16 + i * 148, y: 288, w: 138, h: 40 };
}
function endDayRect() { return { x: L.panel.x + 16, y: 466, w: 434, h: 38 }; }
function startButtonRect() { return { x: W / 2 - 130, y: 500, w: 260, h: 56 }; }
function againButtonRect() { return { x: W / 2 - 130, y: 520, w: 260, h: 56 }; }

canvas.addEventListener('mousemove', function (e) {
  var p = toGameCoords(e);
  G.mouse.x = p.x; G.mouse.y = p.y;
  G.hoverPlot = (G.screen === 'playing') ? plotAt(p.x, p.y) : null;
});
canvas.addEventListener('mousedown', function (e) {
  var p = toGameCoords(e);
  G.mouse.x = p.x; G.mouse.y = p.y; G.mouse.down = true;
  handleClick(p.x, p.y);
});
window.addEventListener('mouseup', function () { G.mouse.down = false; });
canvas.addEventListener('mouseleave', function () { G.mouse.x = -1; G.mouse.y = -1; G.hoverPlot = null; });

function handleClick(x, y) {
  audio();
  if (G.screen === 'title') {
    if (inRect(x, y, startButtonRect())) { sfx('click'); startGame(); }
    return;
  }
  if (G.screen === 'over') {
    if (inRect(x, y, againButtonRect())) { sfx('click'); startGame(); }
    return;
  }
  if (G.screen === 'paused') return;
  /* right panel: tool buttons and End Day */
  for (var t = 0; t < 3; t++) {
    if (inRect(x, y, toolButtonRect(t))) {
      G.tool = ['seed', 'water', 'harvest'][t];
      sfx('click');
      return;
    }
  }
  if (inRect(x, y, endDayRect())) { endDay(); return; }
  /* seed shop cards + buy buttons */
  for (var i = 0; i < CROP_ORDER.length; i++) {
    if (inRect(x, y, buyButtonRect(i))) {
      var id = CROP_ORDER[i], crop = CROPS[id];
      if (G.credits >= crop.seedCost) {
        G.credits -= crop.seedCost;
        G.seeds[id]++;
        sfx('coin');
      } else {
        say('Not enough credits for a ' + crop.name + ' seed ($' + crop.seedCost + ').');
        sfx('bad');
      }
      return;
    }
    if (inRect(x, y, shopCardRect(i))) {
      G.selectedSeed = CROP_ORDER[i];
      G.tool = 'seed';
      sfx('click');
      return;
    }
  }
  /* garden plots */
  var hit = plotAt(x, y);
  if (hit) {
    G.cursor = { col: hit.col, row: hit.row };
    applyTool(hit.col, hit.row);
  }
}

window.addEventListener('keydown', function (e) {
  var k = e.key;
  if (k === 'Enter') {
    if (G.screen === 'title' || G.screen === 'over') { audio(); sfx('click'); startGame(); }
    else if (G.screen === 'playing') applyTool(G.cursor.col, G.cursor.row);
    e.preventDefault();
    return;
  }
  if (k === ' ' ) {
    if (G.screen === 'playing') applyTool(G.cursor.col, G.cursor.row);
    e.preventDefault();
    return;
  }
  if (k === 'p' || k === 'P') {
    if (G.screen === 'playing') { G.screen = 'paused'; }
    else if (G.screen === 'paused') { G.screen = 'playing'; }
    return;
  }
  if (k === 'm' || k === 'M') { G.muted = !G.muted; say(G.muted ? 'Sound muted.' : 'Sound on.'); return; }
  if (G.screen !== 'playing') return;
  if (k === 'n' || k === 'N') { endDay(); return; }
  if (k >= '1' && k <= '4') {
    G.selectedSeed = CROP_ORDER[parseInt(k, 10) - 1];
    G.tool = 'seed';
    sfx('click');
    return;
  }
  if (k === 'q' || k === 'Q') { G.tool = 'water'; sfx('click'); return; }
  if (k === 'h' || k === 'H') { G.tool = 'harvest'; sfx('click'); return; }
  var c = G.cursor;
  if (k === 'ArrowLeft' || k === 'a' || k === 'A') { c.col = Math.max(0, c.col - 1); e.preventDefault(); }
  else if (k === 'ArrowRight' || k === 'd' || k === 'D') { c.col = Math.min(COLS - 1, c.col + 1); e.preventDefault(); }
  else if (k === 'ArrowUp' || k === 'w' || k === 'W') { c.row = Math.max(0, c.row - 1); e.preventDefault(); }
  else if (k === 'ArrowDown' || k === 's' || k === 'S') { c.row = Math.min(ROWS - 1, c.row + 1); e.preventDefault(); }
});

/* ---------- rendering ---------- */
function drawBackground() {
  var g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#a8dcf5');
  g.addColorStop(0.45, '#d8f0c0');
  g.addColorStop(1, '#ffe9a8');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  drawSun(1150, 52, 34);
  drawCloud(180 + Math.sin(G.animT * 0.05) * 20, 44, 1);
  drawCloud(560 + Math.sin(G.animT * 0.04 + 2) * 26, 78, 0.8);
  drawCloud(900 + Math.sin(G.animT * 0.06 + 4) * 18, 36, 0.7);
  /* grass */
  ctx.fillStyle = '#79c94f';
  ctx.fillRect(0, 108, W, H - 108);
  ctx.fillStyle = '#6db844';
  for (var i = 0; i < 40; i++) {
    var gx = (i * 137) % W, gy = 540 + ((i * 53) % 240);
    ctx.fillRect(gx, gy, 26, 4);
  }
  /* wooden fence along the back of the garden */
  ctx.fillStyle = '#a9804f';
  ctx.fillRect(48, 96, L.grid.w + 24, 8);
  ctx.fillStyle = '#8b5e34';
  for (var f = 0; f <= 6; f++) ctx.fillRect(52 + f * 112, 84, 10, 26);
}
function drawSun(x, y, r) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = '#ffd94d';
  for (var i = 0; i < 12; i++) {
    ctx.rotate(Math.PI / 6);
    ctx.beginPath();
    ctx.moveTo(0, -r - 14);
    ctx.lineTo(5, -r - 2);
    ctx.lineTo(-5, -r - 2);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
  ctx.fillStyle = '#ffdf6b';
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#fff3b0';
  ctx.beginPath(); ctx.arc(x, y, r - 8, 0, Math.PI * 2); ctx.fill();
}
function drawCloud(x, y, s) {
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.beginPath();
  ctx.arc(x, y, 20 * s, 0, Math.PI * 2);
  ctx.arc(x + 22 * s, y - 6 * s, 24 * s, 0, Math.PI * 2);
  ctx.arc(x + 46 * s, y, 18 * s, 0, Math.PI * 2);
  ctx.fill();
}
function drawHeart(x, y, s, filled) {
  ctx.save();
  ctx.translate(x, y); ctx.scale(s, s);
  ctx.beginPath();
  ctx.moveTo(0, 6);
  ctx.bezierCurveTo(-11, -4, -6, -12, 0, -5);
  ctx.bezierCurveTo(6, -12, 11, -4, 0, 6);
  ctx.closePath();
  ctx.fillStyle = filled ? '#e33f5f' : '#c9b8a8';
  ctx.fill();
  ctx.strokeStyle = '#8a2f3f';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.restore();
}
function soilColor(moist) {
  var t = clamp(moist / 100, 0, 1);
  var r = Math.round(lerp(176, 122, t)), g = Math.round(lerp(122, 74, t)), b = Math.round(lerp(69, 34, t));
  return 'rgb(' + r + ',' + g + ',' + b + ')';
}
function drawPlant(cropId, stage, cx, baseY, t) {
  var crop = CROPS[cropId];
  var bob = Math.sin(t * 2 + cx) * 1.2;
  ctx.save();
  ctx.translate(cx, baseY);
  if (stage === 0) {
    ctx.fillStyle = '#5b3a1a';
    ctx.beginPath(); ctx.arc(-8, -2, 2.5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(0, -4, 2.5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(8, -2, 2.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#8b5e34';
    ctx.beginPath(); ctx.ellipse(0, 0, 12, 3, 0, 0, Math.PI * 2); ctx.fill();
  } else if (stage === 1) {
    ctx.strokeStyle = crop.leaf; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(0, -8, 0, -12); ctx.stroke();
    ctx.fillStyle = crop.leaf;
    ctx.beginPath(); ctx.ellipse(-5, -11, 6, 3, -0.6, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(5, -11, 6, 3, 0.6, 0, Math.PI * 2); ctx.fill();
  } else if (stage === 2) {
    ctx.strokeStyle = crop.leaf; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(2, -14, 0, -24); ctx.stroke();
    ctx.fillStyle = crop.leaf;
    for (var i = 0; i < 4; i++) {
      var a = -0.9 + i * 0.6;
      ctx.beginPath(); ctx.ellipse(Math.sin(a) * 9, -12 - Math.abs(i - 1.5) * 4, 8, 4, a, 0, Math.PI * 2); ctx.fill();
    }
  } else if (stage === 3) {
    ctx.strokeStyle = crop.leaf; ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(3, -18, 0, -32); ctx.stroke();
    ctx.fillStyle = crop.leaf;
    for (var j = 0; j < 5; j++) {
      var a2 = -1.1 + j * 0.55;
      ctx.beginPath(); ctx.ellipse(Math.sin(a2) * 13, -16 - Math.abs(j - 2) * 5, 10, 5, a2, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = crop.color;
    ctx.beginPath(); ctx.arc(-7, -22, 4, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(7, -26, 4, 0, Math.PI * 2); ctx.fill();
  } else {
    drawRipePlant(cropId, crop, bob);
  }
  ctx.restore();
}
function drawRipePlant(cropId, crop, bob) {
  ctx.save();
  ctx.translate(0, bob * 0.4);
  if (cropId === 'radish') {
    ctx.strokeStyle = crop.leaf; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(0, -6); ctx.lineTo(-6, -26); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, -6); ctx.lineTo(6, -26); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, -6); ctx.lineTo(0, -30); ctx.stroke();
    ctx.fillStyle = crop.leaf;
    ctx.beginPath(); ctx.ellipse(-7, -26, 7, 3.5, -0.7, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(7, -26, 7, 3.5, 0.7, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = crop.color;
    ctx.beginPath(); ctx.arc(0, -4, 12, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#f2826f';
    ctx.beginPath(); ctx.arc(-4, -8, 4, 0, Math.PI * 2); ctx.fill();
  } else if (cropId === 'tomato') {
    ctx.fillStyle = crop.leaf;
    ctx.beginPath(); ctx.arc(0, -16, 20, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(-12, -8, 12, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(12, -8, 12, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = crop.color;
    ctx.beginPath(); ctx.arc(-10, -14, 7, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(9, -18, 7, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(2, -6, 7, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ff7a6b';
    ctx.beginPath(); ctx.arc(-12, -16, 2.5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(7, -20, 2.5, 0, Math.PI * 2); ctx.fill();
  } else if (cropId === 'pumpkin') {
    ctx.fillStyle = crop.leaf;
    ctx.beginPath(); ctx.ellipse(-16, -4, 14, 6, -0.3, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(16, -4, 14, 6, 0.3, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = crop.color;
    ctx.beginPath(); ctx.arc(0, -10, 17, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#d96f0d'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(0, -10, 11, -1.2, 1.2); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, -10, 5, -1.2, 1.2); ctx.stroke();
    ctx.strokeStyle = crop.leaf; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(0, -26); ctx.quadraticCurveTo(4, -32, 8, -30); ctx.stroke();
  } else if (cropId === 'sunflower') {
    ctx.strokeStyle = crop.leaf; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(2, -26, 0, -48); ctx.stroke();
    ctx.fillStyle = crop.leaf;
    ctx.beginPath(); ctx.ellipse(-8, -24, 9, 4, -0.5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(9, -34, 9, 4, 0.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = crop.color;
    for (var p = 0; p < 10; p++) {
      var ang = p * Math.PI / 5;
      ctx.beginPath();
      ctx.ellipse(Math.cos(ang) * 14, -52 + Math.sin(ang) * 14, 7, 4, ang, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#6b4423';
    ctx.beginPath(); ctx.arc(0, -52, 11, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#8a5e34';
    ctx.beginPath(); ctx.arc(-3, -55, 2, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(4, -50, 2, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}
function drawPest(cx, cy, t) {
  var wig = Math.sin(t * 10) * 0.15;
  ctx.save();
  ctx.translate(cx, cy); ctx.rotate(wig);
  ctx.strokeStyle = '#3a2a1a'; ctx.lineWidth = 2;
  for (var l = -1; l <= 1; l++) {
    ctx.beginPath(); ctx.moveTo(-4, l * 4); ctx.lineTo(-11, l * 6 - 3); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(4, l * 4); ctx.lineTo(11, l * 6 - 3); ctx.stroke();
  }
  ctx.fillStyle = '#4a3220';
  ctx.beginPath(); ctx.ellipse(0, 0, 10, 7, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#6b4423';
  ctx.beginPath(); ctx.arc(9, 0, 5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.beginPath(); ctx.arc(10, -2, 1.6, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  /* red alert bubble */
  ctx.fillStyle = '#e33f2f';
  ctx.beginPath(); ctx.arc(cx + 14, cy - 20, 9, 0, Math.PI * 2); ctx.fill();
  text('!', cx + 14, cy - 19, 13, '#fff', 'center');
}
function drawWateringCan(x, y, tilt, scale) {
  ctx.save();
  ctx.translate(x, y); ctx.rotate(tilt); ctx.scale(scale, scale);
  /* spout */
  ctx.strokeStyle = '#2f7d9e'; ctx.lineWidth = 7; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-22, -2); ctx.lineTo(-40, -16); ctx.stroke();
  ctx.fillStyle = '#2f7d9e';
  ctx.beginPath(); ctx.arc(-42, -18, 5, 0, Math.PI * 2); ctx.fill();
  /* body */
  ctx.fillStyle = '#3fa7c9';
  roundRect(-22, -16, 44, 34, 8); ctx.fill();
  ctx.fillStyle = '#7ecbe8';
  roundRect(-18, -12, 36, 10, 5); ctx.fill();
  /* handle */
  ctx.strokeStyle = '#2f7d9e'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.arc(26, 2, 12, -1.4, 1.4); ctx.stroke();
  ctx.restore();
}
function drawDrops(x, y, t) {
  ctx.fillStyle = '#4db2e8';
  for (var i = 0; i < 4; i++) {
    var dy = ((t * 90 + i * 14) % 46);
    var dx = -34 + i * 7;
    ctx.beginPath();
    ctx.ellipse(x + dx, y + dy, 2.5, 4.5, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}
function drawGardener(x, y, s) {
  ctx.save();
  ctx.translate(x, y); ctx.scale(s, s);
  /* body: overalls */
  ctx.fillStyle = '#4d7dd1';
  roundRect(-16, -2, 32, 40, 8); ctx.fill();
  ctx.fillStyle = '#f2c14e';
  ctx.fillRect(-16, 12, 32, 6);
  /* arms holding the can out front */
  ctx.strokeStyle = '#f2c48d'; ctx.lineWidth = 7; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-12, 6); ctx.lineTo(14, 14); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(12, 6); ctx.lineTo(20, 14); ctx.stroke();
  /* head + straw hat */
  ctx.fillStyle = '#f2c48d';
  ctx.beginPath(); ctx.arc(0, -16, 13, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#e8c96a';
  ctx.beginPath(); ctx.ellipse(0, -24, 20, 6, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(0, -26, 11, Math.PI, 0); ctx.fill();
  ctx.fillStyle = '#c98f2e';
  ctx.fillRect(-11, -28, 22, 4);
  /* eyes + smile */
  ctx.fillStyle = '#2e2118';
  ctx.beginPath(); ctx.arc(-5, -17, 1.6, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(5, -17, 1.6, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#2e2118'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(0, -12, 4, 0.15, Math.PI - 0.15); ctx.stroke();
  /* the can in hand */
  drawWateringCan(30, 18, -0.25, 0.62);
  ctx.restore();
}

/* ---------- HUD / panels ---------- */
function panel(x, y, w, h, fill) {
  ctx.fillStyle = fill || 'rgba(255,248,231,0.95)';
  roundRect(x, y, w, h, 10); ctx.fill();
  ctx.strokeStyle = '#8b5e34'; ctx.lineWidth = 2;
  roundRect(x, y, w, h, 10); ctx.stroke();
}
function drawHUD() {
  var y = L.hud.y, h = L.hud.h;
  /* left: score */
  panel(60, y, 320, h);
  text('SCORE', 76, y + 14, 12, '#8b5e34');
  text(String(G.score), 76, y + 33, 22, '#4a2f18');
  /* center: day / season / hi-score */
  panel(400, y, 480, h);
  var s = SEASONS[seasonIndex()];
  text('DAY ' + G.day, 420, y + 14, 12, '#8b5e34');
  text(s.name + '  -  Day ' + dayInSeason() + ' of 3', 420, y + 33, 20, s.dark);
  text('HI-SCORE', 700, y + 14, 12, '#8b5e34');
  text(String(Math.max(G.hiScore, G.score)), 700, y + 33, 22, '#4a2f18');
  /* right: lives + credits */
  panel(900, y, 320, h);
  text('LIVES', 916, y + 14, 12, '#8b5e34');
  for (var i = 0; i < 3; i++) drawHeart(930 + i * 30, y + 33, 1.15, i < G.lives);
  text('CREDITS', 1040, y + 14, 12, '#8b5e34');
  text('$' + G.credits, 1040, y + 33, 22, '#2f7d32');
}
function drawSeasonIcon(idx, x, y, s) {
  ctx.save();
  ctx.translate(x, y); ctx.scale(s, s);
  if (idx === 0) { /* flower */
    ctx.fillStyle = '#ff8fb0';
    for (var p = 0; p < 5; p++) {
      var a = p * Math.PI * 2 / 5 - Math.PI / 2;
      ctx.beginPath(); ctx.arc(Math.cos(a) * 7, Math.sin(a) * 7, 5, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = '#ffc93c';
    ctx.beginPath(); ctx.arc(0, 0, 5, 0, Math.PI * 2); ctx.fill();
  } else if (idx === 1) { /* sun */
    ctx.fillStyle = '#ffc93c';
    ctx.beginPath(); ctx.arc(0, 0, 8, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#e8a800'; ctx.lineWidth = 2;
    for (var r = 0; r < 8; r++) {
      var a2 = r * Math.PI / 4;
      ctx.beginPath(); ctx.moveTo(Math.cos(a2) * 10, Math.sin(a2) * 10); ctx.lineTo(Math.cos(a2) * 14, Math.sin(a2) * 14); ctx.stroke();
    }
  } else if (idx === 2) { /* leaf */
    ctx.fillStyle = '#e8862e';
    ctx.beginPath(); ctx.ellipse(0, 0, 11, 6, -0.6, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#b35c12'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(-9, 5); ctx.lineTo(9, -5); ctx.stroke();
  } else { /* snowflake */
    ctx.strokeStyle = '#5b87ad'; ctx.lineWidth = 2.5;
    for (var k = 0; k < 3; k++) {
      var a3 = k * Math.PI / 3;
      ctx.beginPath(); ctx.moveTo(Math.cos(a3) * -11, Math.sin(a3) * -11); ctx.lineTo(Math.cos(a3) * 11, Math.sin(a3) * 11); ctx.stroke();
    }
  }
  ctx.restore();
}
function drawCalendar() {
  var c = L.cal;
  panel(c.x, c.y, c.w, c.h);
  text('SEASON CALENDAR', c.x + 16, c.y + c.h / 2, 13, '#8b5e34');
  var boxW = 200, gap = 14, startX = c.x + 190;
  for (var i = 0; i < 4; i++) {
    var bx = startX + i * (boxW + gap);
    var cur = i === seasonIndex();
    ctx.fillStyle = cur ? SEASONS[i].color : '#f3e6c8';
    roundRect(bx, c.y + 6, boxW, c.h - 12, 8); ctx.fill();
    ctx.strokeStyle = cur ? '#4a2f18' : '#c9b08a';
    ctx.lineWidth = cur ? 3 : 1.5;
    roundRect(bx, c.y + 6, boxW, c.h - 12, 8); ctx.stroke();
    drawSeasonIcon(i, bx + 20, c.y + c.h / 2, 0.9);
    text(SEASONS[i].name.toUpperCase(), bx + 38, c.y + c.h / 2, 13, cur ? '#4a2f18' : '#7a5c38');
    /* 3 day dots */
    for (var d = 0; d < 3; d++) {
      var dx = bx + boxW - 62 + d * 20;
      var done = false, today = false;
      if (G.day > 1) {
        var pastDay = (G.day - 1);
        var seasonOf = Math.floor(pastDay / 3) % 4;
        var dayOf = pastDay % 3;
        if (i < seasonOf || (i === seasonOf && d < dayOf)) done = true;
        if (i === seasonIndex() && d === dayInSeason() - 1) today = true;
      } else if (i === 0 && d === 0) today = true;
      ctx.fillStyle = today ? '#e33f2f' : (done ? '#4d8f2f' : '#fff');
      ctx.beginPath(); ctx.arc(dx, c.y + c.h / 2, 6, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#8b5e34'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(dx, c.y + c.h / 2, 6, 0, Math.PI * 2); ctx.stroke();
    }
  }
}
function drawGarden() {
  var pulse = 0.5 + 0.5 * Math.sin(G.animT * 4);
  for (var r = 0; r < ROWS; r++) {
    for (var c = 0; c < COLS; c++) {
      var p = plotXY(c, r);
      var plot = G.plots[r * COLS + c];
      ctx.fillStyle = soilColor(plot.moisture);
      roundRect(p.x, p.y, L.grid.pw, L.grid.ph, 10); ctx.fill();
      ctx.strokeStyle = '#5b3a1a'; ctx.lineWidth = 2;
      roundRect(p.x, p.y, L.grid.pw, L.grid.ph, 10); ctx.stroke();
      /* furrow lines */
      ctx.strokeStyle = 'rgba(0,0,0,0.12)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(p.x + 8, p.y + 30); ctx.lineTo(p.x + L.grid.pw - 8, p.y + 30); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(p.x + 8, p.y + 58); ctx.lineTo(p.x + L.grid.pw - 8, p.y + 58); ctx.stroke();
      var cx = p.x + L.grid.pw / 2, baseY = p.y + L.grid.ph - 26;
      if (plot.crop) drawPlant(plot.crop, plot.stage, cx, baseY, G.animT);
      if (plot.pest) drawPest(cx + 18, baseY - 30, G.animT);
      /* moisture bar */
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.fillRect(p.x + 8, p.y + L.grid.ph - 10, L.grid.pw - 16, 5);
      ctx.fillStyle = '#2f8fd1';
      ctx.fillRect(p.x + 8, p.y + L.grid.ph - 10, (L.grid.pw - 16) * plot.moisture / 100, 5);
      /* ripe glow */
      if (plot.crop && plot.stage === 4) {
        ctx.strokeStyle = 'rgba(255,201,60,' + (0.5 + 0.5 * pulse) + ')';
        ctx.lineWidth = 4;
        roundRect(p.x + 2, p.y + 2, L.grid.pw - 4, L.grid.ph - 4, 9); ctx.stroke();
        text('READY', cx, p.y + 13, 11, '#7a4a00');
      }
      /* dry warning */
      if (plot.crop && plot.stage < 4 && plot.moisture <= 0) {
        text('DRY!', cx, p.y + 13, 11, '#c22');
      }
      /* keyboard cursor */
      if (G.screen === 'playing' && G.cursor.col === c && G.cursor.row === r) {
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 2.5;
        ctx.setLineDash([6, 4]);
        roundRect(p.x + 4, p.y + 4, L.grid.pw - 8, L.grid.ph - 8, 8); ctx.stroke();
        ctx.setLineDash([]);
      }
    }
  }
  /* hover highlight */
  if (G.hoverPlot && G.screen === 'playing') {
    var hp = plotXY(G.hoverPlot.col, G.hoverPlot.row);
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 2.5;
    roundRect(hp.x + 1, hp.y + 1, L.grid.pw - 2, L.grid.ph - 2, 9); ctx.stroke();
  }
  /* watering splash */
  if (G.watering) {
    var wc = plotCenter(G.watering.col, G.watering.row);
    drawWateringCan(wc.x + 30, wc.y - 52, -0.5, 0.9);
    drawDrops(wc.x - 8, wc.y - 62, G.watering.t);
  }
}
function drawPanel() {
  var P = L.panel;
  panel(P.x, P.y, P.w, P.h);
  /* gardener with the watering can */
  drawGardener(P.x + 74, P.y + 76, 1.0);
  text('Your Gardener', P.x + 140, P.y + 34, 17, '#4a2f18');
  text('holds the watering can,', P.x + 140, P.y + 58, 13, '#7a5c38');
  text('ready when you are.', P.x + 140, P.y + 78, 13, '#7a5c38');
  text(G.muted ? 'Sound: OFF (M)' : 'Sound: ON (M)', P.x + 140, P.y + 100, 12, '#8b5e34');
  /* day timer */
  var ty = P.y + 128;
  text('DAY TIMER', P.x + 16, ty, 12, '#8b5e34');
  var frac = clamp(G.dayTimeLeft / DAY_LEN, 0, 1);
  ctx.fillStyle = '#e8dcc0';
  roundRect(P.x + 16, ty + 12, P.w - 32, 16, 8); ctx.fill();
  ctx.fillStyle = frac < 0.15 ? '#e33f2f' : '#ffc93c';
  if (frac > 0) { roundRect(P.x + 16, ty + 12, (P.w - 32) * frac, 16, 8); ctx.fill(); }
  drawSun(P.x + 16 + (P.w - 32) * frac, ty + 20, 9);
  text(Math.ceil(G.dayTimeLeft) + 's left', P.x + P.w - 16, ty, 12, '#4a2f18', 'right');
  /* tool buttons */
  var tools = [
    { id: 'seed', label: 'SEED (1-4)' },
    { id: 'water', label: 'WATER (Q)' },
    { id: 'harvest', label: 'HARVEST (H)' }
  ];
  for (var i = 0; i < 3; i++) {
    var b = toolButtonRect(i);
    var active = G.tool === tools[i].id;
    ctx.fillStyle = active ? '#4d8f2f' : '#f3e6c8';
    roundRect(b.x, b.y, b.w, b.h, 9); ctx.fill();
    ctx.strokeStyle = active ? '#2f5c1a' : '#8b5e34'; ctx.lineWidth = 2;
    roundRect(b.x, b.y, b.w, b.h, 9); ctx.stroke();
    text(tools[i].label, b.x + b.w / 2, b.y + b.h / 2 + 1, 14, active ? '#fff' : '#4a2f18', 'center');
  }
  /* harvest basket */
  var hy = 344;
  text('HARVEST BASKET', P.x + 16, hy, 12, '#8b5e34');
  text('Total: ' + G.harvested + ' crops', P.x + P.w - 16, hy, 12, '#4a2f18', 'right');
  var bx0 = P.x + 16;
  for (var k = 0; k < CROP_ORDER.length; k++) {
    var id = CROP_ORDER[k], crop = CROPS[id];
    var cx = bx0 + k * 108;
    ctx.fillStyle = '#f3e6c8';
    roundRect(cx, hy + 12, 100, 52, 8); ctx.fill();
    ctx.strokeStyle = '#c9b08a'; ctx.lineWidth = 1.5;
    roundRect(cx, hy + 12, 100, 52, 8); ctx.stroke();
    ctx.fillStyle = crop.color;
    ctx.beginPath(); ctx.arc(cx + 18, hy + 38, 10, 0, Math.PI * 2); ctx.fill();
    text(crop.name, cx + 34, hy + 28, 12, '#4a2f18');
    text('x ' + G.harvestedByCrop[id], cx + 34, hy + 48, 15, '#2f7d32');
  }
  /* message line / combo badge */
  if (G.combo >= 2 && G.screen === 'playing') {
    var bx = P.x + P.w / 2, by = 436;
    ctx.fillStyle = '#e2543e';
    roundRect(bx - 74, by - 16, 148, 32, 16); ctx.fill();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
    roundRect(bx - 74, by - 16, 148, 32, 16); ctx.stroke();
    text('COMBO x' + Math.min(5, G.combo), bx, by + 1, 18, '#fff', 'center');
  } else if (G.messageT > 0) {
    text(G.message, P.x + P.w / 2, 436, 13, '#4a2f18', 'center');
  }
  /* End Day */
  var e = endDayRect();
  ctx.fillStyle = '#e8862e';
  roundRect(e.x, e.y, e.w, e.h, 9); ctx.fill();
  ctx.strokeStyle = '#b35c12'; ctx.lineWidth = 2;
  roundRect(e.x, e.y, e.w, e.h, 9); ctx.stroke();
  text('END DAY  (N)  -  moisture carries over', e.x + e.w / 2, e.y + e.h / 2 + 1, 15, '#fff', 'center');
}
function drawShop() {
  var S = L.shop;
  panel(S.x, S.y, S.w, S.h);
  text('SEED SHOP  -  click a card to pick it, then click an empty bed', S.x + 16, S.y + 24, 15, '#4a2f18');
  text('Seeds cost credits. Harvests pay credits back.', S.x + S.w - 16, S.y + 24, 12, '#8b5e34', 'right');
  for (var i = 0; i < CROP_ORDER.length; i++) {
    var id = CROP_ORDER[i], crop = CROPS[id];
    var c = shopCardRect(i);
    var sel = G.selectedSeed === id && G.tool === 'seed';
    ctx.fillStyle = sel ? '#dff0c8' : '#fbf3dd';
    roundRect(c.x, c.y, c.w, c.h, 10); ctx.fill();
    ctx.strokeStyle = sel ? '#4d8f2f' : '#c9b08a'; ctx.lineWidth = sel ? 3 : 1.5;
    roundRect(c.x, c.y, c.w, c.h, 10); ctx.stroke();
    drawPlant(id, 4, c.x + 34, c.y + 66, G.animT);
    text(crop.name, c.x + 62, c.y + 22, 17, '#4a2f18');
    var inSeason = crop.season === seasonIndex();
    text(inSeason ? 'IN SEASON!' : SEASONS[crop.season].name, c.x + 62, c.y + 44, 12, inSeason ? '#c98f00' : '#8b5e34');
    text('Grows ' + crop.grow + 's  -  sells $' + crop.price, c.x + 16, c.y + 92, 13, '#4a2f18');
    text('Score ' + crop.score + '  -  ' + crop.blurb, c.x + 16, c.y + 112, 12, '#7a5c38');
    text('Seeds in stock: ' + G.seeds[id], c.x + 16, c.y + 134, 13, '#2f7d32');
    var b = buyButtonRect(i);
    ctx.fillStyle = '#4d8f2f';
    roundRect(b.x, b.y, b.w, b.h, 7); ctx.fill();
    text('BUY $' + crop.seedCost, b.x + b.w / 2, b.y + b.h / 2 + 1, 12, '#fff', 'center');
  }
  text('Controls: click a bed to plant / water / harvest  -  Arrows or WASD move the cursor, Space or Enter uses the tool  -  P pause, M mute, N end day', S.x + 16, S.y + S.h - 22, 12, '#8b5e34');
  text('Ripe crops wilt after ' + RIPE_LIMIT + 's. Pests eat crops in ' + PEST_TIME + 's - click them!', S.x + 16, S.y + S.h - 40, 12, '#8b5e34');
}
function drawCursorCan() {
  if (G.screen !== 'playing') return;
  if (G.mouse.x < 0) return;
  if (G.watering) return; /* the splash can is already showing */
  if (G.tool === 'water' && G.hoverPlot) {
    var c = plotCenter(G.hoverPlot.col, G.hoverPlot.row);
    drawWateringCan(G.mouse.x + 26, G.mouse.y - 18, -0.45, 0.85);
    if (G.mouse.down) drawDrops(G.mouse.x - 6, G.mouse.y - 8, G.animT);
    void c;
  }
}
function drawFloats() {
  for (var i = 0; i < G.floats.length; i++) {
    var f = G.floats[i];
    ctx.globalAlpha = clamp(1.3 - f.t, 0, 1);
    text(f.text, f.x, f.y, 15, f.color, 'center');
    ctx.globalAlpha = 1;
  }
}
function drawTitle() {
  ctx.fillStyle = 'rgba(46,33,24,0.45)';
  ctx.fillRect(0, 0, W, H);
  var px = W / 2 - 330, py = 120, pw = 660, ph = 540;
  panel(px, py, pw, ph);
  text('SEASONAL HARVEST', W / 2, py + 58, 50, '#4a2f18', 'center');
  text('a cozy gardening game', W / 2, py + 102, 21, '#8b5e34', 'center');
  text('Plant seeds. Water the beds. Chase the pests.', W / 2, py + 158, 18, '#4a2f18', 'center');
  text('Harvest in season for bonus points -', W / 2, py + 186, 18, '#4a2f18', 'center');
  text('and do not let ripe crops wilt!', W / 2, py + 214, 18, '#4a2f18', 'center');
  text('Radish is fast, Tomato is steady, Pumpkin pays best,', W / 2, py + 262, 15, '#7a5c38', 'center');
  text('Sunflower loves Summer. Winter slows everything down.', W / 2, py + 286, 15, '#7a5c38', 'center');
  text('3 hearts: lose one when a crop wilts or a pest eats it.', W / 2, py + 314, 15, '#7a5c38', 'center');
  text('Harvest in a row to build a combo up to x5.', W / 2, py + 338, 15, '#7a5c38', 'center');
  var b = startButtonRect();
  ctx.fillStyle = '#4d8f2f';
  roundRect(b.x, b.y, b.w, b.h, 12); ctx.fill();
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 3;
  roundRect(b.x, b.y, b.w, b.h, 12); ctx.stroke();
  text('START GARDENING', b.x + b.w / 2, b.y + b.h / 2 + 1, 20, '#fff', 'center');
  text('or press ENTER', W / 2, b.y + b.h + 24, 14, '#8b5e34', 'center');
  text('HI-SCORE: ' + G.hiScore, W / 2, b.y + b.h + 52, 16, '#2f7d32', 'center');
  text('Mouse: click beds and shop cards  -  Keys: 1-4 seeds, Q water,', W / 2, py + ph - 34, 12, '#8b5e34', 'center');
  text('H harvest, Arrows/WASD move, Space use tool, P pause, M mute', W / 2, py + ph - 14, 12, '#8b5e34', 'center');
}
function drawPaused() {
  ctx.fillStyle = 'rgba(46,33,24,0.55)';
  ctx.fillRect(0, 0, W, H);
  text('PAUSED', W / 2, 360, 54, '#fff', 'center');
  text('Press P to keep gardening', W / 2, 420, 20, '#ffe9a8', 'center');
}
function drawGameOver() {
  ctx.fillStyle = 'rgba(46,33,24,0.6)';
  ctx.fillRect(0, 0, W, H);
  var px = W / 2 - 300, py = 150, pw = 600, ph = 470;
  panel(px, py, pw, ph);
  text('GAME OVER', W / 2, py + 52, 40, '#4a2f18', 'center');
  text('The garden has gone quiet...', W / 2, py + 94, 16, '#8b5e34', 'center');
  var st = G.finalStats || { score: G.score, harvested: G.harvested, bestCombo: G.bestCombo, day: G.day };
  text('FINAL SCORE', W / 2, py + 150, 14, '#8b5e34', 'center');
  text(String(st.score), W / 2, py + 192, 52, '#c98f00', 'center');
  text('Crops harvested: ' + st.harvested, W / 2, py + 252, 19, '#4a2f18', 'center');
  text('Best combo: x' + Math.min(5, st.bestCombo), W / 2, py + 284, 19, '#4a2f18', 'center');
  text('Days survived: ' + st.day, W / 2, py + 316, 19, '#4a2f18', 'center');
  text('HI-SCORE: ' + Math.max(G.hiScore, st.score), W / 2, py + 348, 16, '#2f7d32', 'center');
  var b = againButtonRect();
  ctx.fillStyle = '#4d8f2f';
  roundRect(b.x, b.y, b.w, b.h, 12); ctx.fill();
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 3;
  roundRect(b.x, b.y, b.w, b.h, 12); ctx.stroke();
  text('PLAY AGAIN', b.x + b.w / 2, b.y + b.h / 2 + 1, 20, '#fff', 'center');
  text('or press ENTER', W / 2, b.y + b.h + 26, 14, '#8b5e34', 'center');
}
function render() {
  ctx.clearRect(0, 0, W, H);
  drawBackground();
  drawGarden();
  drawHUD();
  drawCalendar();
  drawPanel();
  drawShop();
  drawCursorCan();
  drawFloats();
  if (G.screen === 'title') drawTitle();
  else if (G.screen === 'paused') drawPaused();
  else if (G.screen === 'over') drawGameOver();
  var st = document.getElementById('status');
  if (st) st.textContent = 'Seasonal Harvest. Score ' + G.score + ', day ' + G.day + ', ' + SEASONS[seasonIndex()].name + ', lives ' + G.lives + ', credits $' + G.credits + '.';
}

/* ---------- main loop ---------- */
var lastT = 0;
function frame(ts) {
  var dt = lastT ? Math.min(0.05, (ts - lastT) / 1000) : 0.016;
  lastT = ts;
  update(dt * G.timeScale);
  render();
  requestAnimationFrame(frame);
}
function fitCanvas() {
  var s = Math.min(window.innerWidth / W, window.innerHeight / H);
  canvas.style.width = Math.floor(W * s) + 'px';
  canvas.style.height = Math.floor(H * s) + 'px';
}
window.addEventListener('resize', fitCanvas);
fitCanvas();

/* ---------- demo states for screenshots (fixed, frozen, deterministic) ---------- */
function demoPlant(col, row, id, growth, moisture, pest) {
  var p = G.plots[row * COLS + col];
  p.crop = id; p.growth = growth;
  p.stage = growth >= 1 ? 4 : Math.min(3, Math.floor(growth * 5));
  p.moisture = moisture; p.ripeTime = 0;
  p.pest = pest ? { t: 6 } : null;
}
function applyDemo(name) {
  var keepHi = G.hiScore;
  G = freshState();
  G.hiScore = keepHi;
  G.demo = name;
  G.demoFrozen = true;
  G.animT = 0.7;
  G.rng = mulberry32(12345);
  if (name === 'start') {
    G.screen = 'title';
    G.hiScore = 1250;
    demoPlant(0, 0, 'radish', 0.35, 80, false);
    demoPlant(2, 1, 'tomato', 0.62, 65, false);
    demoPlant(4, 2, 'pumpkin', 0.85, 90, false);
    demoPlant(1, 3, 'sunflower', 1, 70, false);
    demoPlant(3, 0, 'radish', 0.1, 40, false);
  } else if (name === 'mid') {
    G.screen = 'playing';
    G.day = 5; G.dayTimeLeft = 48;
    G.score = 320; G.credits = 85; G.lives = 3;
    G.combo = 2; G.bestCombo = 2; G.harvested = 4;
    G.harvestedByCrop = { radish: 2, tomato: 1, pumpkin: 0, sunflower: 1 };
    G.seeds = { radish: 4, tomato: 2, pumpkin: 2, sunflower: 1 };
    G.tool = 'water'; G.selectedSeed = 'tomato';
    demoPlant(0, 0, 'radish', 0.05, 90, false);
    demoPlant(1, 0, 'radish', 0.42, 75, false);
    demoPlant(2, 0, 'tomato', 0.68, 80, false);
    demoPlant(3, 0, 'tomato', 1, 60, false);
    demoPlant(4, 0, 'pumpkin', 0.3, 55, false);
    demoPlant(5, 0, 'sunflower', 0.85, 85, false);
    demoPlant(0, 1, 'sunflower', 1, 70, false);
    demoPlant(1, 1, 'radish', 0.9, 45, false);
    demoPlant(2, 1, 'tomato', 0.5, 95, true);
    demoPlant(3, 1, 'pumpkin', 0.15, 30, false);
    demoPlant(4, 1, 'radish', 0.6, 65, false);
    demoPlant(0, 2, 'tomato', 0.25, 50, false);
    demoPlant(2, 2, 'pumpkin', 0.55, 70, false);
    demoPlant(5, 2, 'radish', 1, 40, false);
    demoPlant(1, 3, 'sunflower', 0.35, 88, false);
    demoPlant(4, 3, 'tomato', 0.78, 60, false);
    G.watering = { col: 2, row: 0, t: 0.3 };
    G.mouse = { x: 380, y: 200, down: true };
    G.hoverPlot = { col: 2, row: 0 };
    say('Watering the tomatoes - Summer bonus is on!');
    G.messageT = 99;
  } else if (name === 'combo') {
    G.screen = 'playing';
    G.day = 5; G.dayTimeLeft = 30;
    G.score = 1250; G.credits = 210; G.lives = 2;
    G.combo = 4; G.bestCombo = 4; G.harvested = 11;
    G.harvestedByCrop = { radish: 4, tomato: 3, pumpkin: 1, sunflower: 3 };
    G.seeds = { radish: 2, tomato: 1, pumpkin: 1, sunflower: 2 };
    G.tool = 'harvest'; G.selectedSeed = 'sunflower';
    demoPlant(0, 0, 'sunflower', 1, 55, false);
    demoPlant(1, 0, 'tomato', 1, 50, false);
    demoPlant(2, 0, 'sunflower', 1, 60, false);
    demoPlant(3, 0, 'pumpkin', 1, 45, false);
    demoPlant(4, 0, 'tomato', 1, 55, false);
    demoPlant(5, 0, 'sunflower', 0.9, 80, false);
    demoPlant(0, 1, 'radish', 1, 40, false);
    demoPlant(1, 1, 'tomato', 0.7, 70, false);
    demoPlant(2, 1, 'pumpkin', 0.6, 65, false);
    demoPlant(3, 1, 'sunflower', 1, 50, false);
    demoPlant(4, 1, 'radish', 0.45, 75, false);
    demoPlant(5, 1, 'tomato', 1, 35, false);
    demoPlant(0, 2, 'pumpkin', 0.35, 60, false);
    demoPlant(1, 2, 'sunflower', 0.8, 85, false);
    demoPlant(2, 2, 'radish', 1, 45, false);
    demoPlant(3, 2, 'tomato', 0.55, 70, false);
    demoPlant(0, 3, 'radish', 0.2, 90, false);
    demoPlant(2, 3, 'sunflower', 0.65, 75, false);
    demoPlant(4, 3, 'pumpkin', 0.95, 55, false);
    demoPlant(5, 3, 'tomato', 0.3, 80, false);
    say('Summer peak! Sunflowers and Tomatoes pay double in season.');
    G.messageT = 99;
  } else if (name === 'over') {
    G.screen = 'over';
    G.day = 6; G.lives = 0;
    G.score = 980; G.credits = 120;
    G.harvested = 14; G.bestCombo = 4;
    G.finalStats = { score: 980, harvested: 14, bestCombo: 4, day: 6 };
    demoPlant(0, 0, 'radish', 0.4, 30, false);
    demoPlant(2, 1, 'tomato', 0.7, 20, false);
    demoPlant(4, 2, 'pumpkin', 0.2, 10, false);
  }
  setHi(G.score);
}

/* ---------- boot ---------- */
(function boot() {
  var q = new URLSearchParams(window.location.search);
  var demo = q.get('demo');
  if (demo) applyDemo(demo);
  requestAnimationFrame(frame);
})();

/* test hooks for the Playwright smoke test (not part of gameplay) */
window.__game = {
  get state() { return G.screen; },
  get score() { return G.score; },
  get credits() { return G.credits; },
  get lives() { return G.lives; },
  get day() { return G.day; },
  get season() { return SEASONS[seasonIndex()].name; },
  get combo() { return G.combo; },
  get bestCombo() { return G.bestCombo; },
  get harvested() { return G.harvested; },
  get plots() { return G.plots.map(function (p) { return { crop: p.crop, stage: p.stage, moisture: Math.round(p.moisture), pest: !!p.pest, ripeTime: Math.round(p.ripeTime * 10) / 10 }; }); },
  get seeds() { return G.seeds; },
  get tool() { return G.tool; },
  get selectedSeed() { return G.selectedSeed; },
  setTimeScale: function (n) { G.timeScale = n; },
  start: function () { if (G.screen === 'title' || G.screen === 'over') startGame(); },
  plantAt: function (c, r) { return plantAt(c, r); },
  waterAt: function (c, r) { return waterAt(c, r); },
  harvestAt: function (c, r) { return harvestAt(c, r); },
  spawnPest: function () { return spawnPest(); },
  endDay: function () { endDay(); },
  selectSeed: function (id) { G.selectedSeed = id; G.tool = 'seed'; }
};
