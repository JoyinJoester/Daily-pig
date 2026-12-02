/* ==========================================================================
   猪猪牧场 · Pig Garden
   猪的动画来自 Google Noto Emoji (1f416) 的 Lottie 矢量动画，
   运行时预渲染为 72 帧图集，再叠加程序化变换实现各种动作。
   ========================================================================== */
(() => {
'use strict';

/* ------------------------------ 基础工具 ------------------------------ */
const TAU = Math.PI * 2;
const rand = (a, b) => a + Math.random() * (b - a);
const randInt = (a, b) => Math.floor(rand(a, b + 1));
const pick = (arr) => arr[(Math.random() * arr.length) | 0];
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const damp = (a, b, rate, dt) => lerp(a, b, 1 - Math.exp(-rate * dt));
const sign = (v) => (v < 0 ? -1 : 1);
const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);
const seeded = (seed) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

/* ------------------------------ 常量 ------------------------------ */
const FRAMES = 16, COLS = 8, ROWS = 2, FCELL = 320;
const SAMPLE_SPAN = 16;            // 只取开头站立的 16 帧；后面猪会趴下去，不适合做待机
const PLAY_FPS = 9;                // 配合往返播放，约 3.5 秒一个来回，动作柔和
const ANCHOR_Y = 0.9414;           // Lottie 画布中猪脚底的相对位置
const PIG_BASE = 205;              // 猪的基准尺寸（像素，会乘以深度系数）

const MOVES = [
  { k: 'walk',   n: '散步',   i: '🚶' },
  { k: 'run',    n: '狂奔',   i: '💨' },
  { k: 'jump',   n: '跳跃',   i: '⤴' },
  { k: 'eat',    n: '进食',   i: '🍽' },
  { k: 'roll',   n: '打滚',   i: '🌀' },
  { k: 'spin',   n: '转圈',   i: '💫' },
  { k: 'happy',  n: '开心',   i: '✨' },
  { k: 'startle',n: '吓一跳', i: '❗' },
  { k: 'nuzzle', n: '撒娇',   i: '🥰' },
  { k: 'sleep',  n: '睡觉',   i: '😴' },
  { k: 'wake',   n: '惊醒',   i: '⏰' },
  { k: 'dance',  n: '摇摆舞', i: '🎵' },
  { k: 'heart',  n: '比心',   i: '❤' },
  { k: 'pat',    n: '摸摸头', i: '🤚' },
  { k: 'chase',  n: '追球',   i: '⚽' },
  { k: 'fat',    n: '吃胖',   i: '🎈' },
];

/* ------------------------------ 全局状态 ------------------------------ */
const stage = document.getElementById('stage');
const ctx = stage.getContext('2d');
let W = 0, H = 0, DPR = 1, UNIT = 1;
let groundTop = 0, groundBottom = 0;

const world = {
  pigs: [], foods: [], time: 0,
  eaten: 0, sound: true, mode: 'apple',
  unlocked: new Set(), pointer: { x: 0, y: 0, down: false },
};

const depthScale = (y) => {
  const t = clamp((y - groundTop) / Math.max(1, groundBottom - groundTop), 0, 1);
  return 0.72 + t * 0.46;
};

/* ------------------------------ 音效 ------------------------------ */
const Sfx = {
  ac: null,
  init() {
    if (this.ac) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (AC) this.ac = new AC();
  },
  ok() {
    if (!world.sound || !this.ac) return false;
    if (this.ac.state === 'suspended') this.ac.resume();
    return true;
  },
  oink(pitch = 1) {
    if (!this.ok()) return;
    const ac = this.ac, t0 = ac.currentTime;
    for (let i = 0; i < 2; i++) {
      const o = ac.createOscillator(), g = ac.createGain(), f = ac.createBiquadFilter();
      f.type = 'lowpass'; f.frequency.value = 1100;
      o.type = 'sawtooth';
      const base = 175 * pitch * rand(0.94, 1.1) * (i ? 1.18 : 1);
      const st = t0 + i * 0.085;
      o.frequency.setValueAtTime(base, st);
      o.frequency.exponentialRampToValueAtTime(base * 0.58, st + 0.15);
      g.gain.setValueAtTime(0.0001, st);
      g.gain.linearRampToValueAtTime(0.13, st + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, st + 0.17);
      o.connect(f); f.connect(g); g.connect(ac.destination);
      o.start(st); o.stop(st + 0.2);
    }
  },
  eat() {
    if (!this.ok()) return;
    const ac = this.ac, t0 = ac.currentTime;
    const o = ac.createOscillator(), g = ac.createGain(), f = ac.createBiquadFilter();
    f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 1.2;
    o.type = 'square';
    o.frequency.setValueAtTime(rand(200, 260), t0);
    o.frequency.exponentialRampToValueAtTime(rand(90, 130), t0 + 0.07);
    g.gain.setValueAtTime(0.07, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.1);
    o.connect(f); f.connect(g); g.connect(ac.destination);
    o.start(t0); o.stop(t0 + 0.12);
  },
  land() {
    if (!this.ok()) return;
    const ac = this.ac, t0 = ac.currentTime;
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(160, t0);
    o.frequency.exponentialRampToValueAtTime(52, t0 + 0.13);
    g.gain.setValueAtTime(0.16, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.16);
    o.connect(g); g.connect(ac.destination);
    o.start(t0); o.stop(t0 + 0.18);
  },
  happy() {
    if (!this.ok()) return;
    const ac = this.ac, t0 = ac.currentTime;
    [523, 659, 784].forEach((fq, i) => {
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = 'triangle';
      o.frequency.value = fq;
      const st = t0 + i * 0.075;
      g.gain.setValueAtTime(0.0001, st);
      g.gain.linearRampToValueAtTime(0.09, st + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, st + 0.18);
      o.connect(g); g.connect(ac.destination);
      o.start(st); o.stop(st + 0.2);
    });
  },
  pop() {
    if (!this.ok()) return;
    const ac = this.ac, t0 = ac.currentTime;
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(760, t0);
    o.frequency.exponentialRampToValueAtTime(320, t0 + 0.08);
    g.gain.setValueAtTime(0.09, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.12);
    o.connect(g); g.connect(ac.destination);
    o.start(t0); o.stop(t0 + 0.14);
  },
};

/* ------------------------------ 帧图集 ------------------------------ */
const Atlas = {
  canvas: null, ready: false,
  frame(i) {
    const c = ((i % FRAMES) + FRAMES) % FRAMES;
    return { sx: (c % COLS) * FCELL, sy: ((c / COLS) | 0) * FCELL };
  },
  async build(onProgress) {
    const host = document.createElement('div');
    host.style.cssText = 'position:fixed;left:-5000px;top:0;width:1024px;height:1024px;';
    document.body.appendChild(host);

    const anim = lottie.loadAnimation({
      container: host,
      renderer: 'canvas',
      loop: false,
      autoplay: false,
      animationData: window.NOTO_PIG_LOTTIE,
      rendererSettings: { clearCanvas: true, preserveAspectRatio: 'xMidYMid meet' },
    });

    await new Promise((res) => {
      if (anim.isLoaded) return res();
      anim.addEventListener('DOMLoaded', res);
      setTimeout(res, 6000);
    });

    anim.setSubframe(false);
    const cv = host.querySelector('canvas');
    const total = anim.totalFrames || 214;

    const atlas = document.createElement('canvas');
    atlas.width = COLS * FCELL;
    atlas.height = ROWS * FCELL;
    const g = atlas.getContext('2d');

    for (let i = 0; i < FRAMES; i++) {
      // goToAndStop 内部同步调用 renderFrame，这里不再等 rAF（虚拟时钟下会被跳过）
      anim.goToAndStop((i * Math.min(total, SAMPLE_SPAN)) / FRAMES, true);
      const col = i % COLS, row = (i / COLS) | 0;
      g.drawImage(cv, 0, 0, cv.width, cv.height, col * FCELL, row * FCELL, FCELL, FCELL);
      if (i % 6 === 0) {
        onProgress((i + 1) / FRAMES);
        await new Promise((r) => setTimeout(r, 0));
      }
    }
    onProgress(1);

    // 验证图集是否真的画上了内容
    try {
      const probe = g.getImageData(FCELL * 0.5 - 20, FCELL * 0.5, 5, 5).data;
      let sum = 0;
      for (let i = 3; i < probe.length; i += 4) sum += probe[i];
      if (sum === 0) console.warn('atlas 可能为空');
    } catch (e) { /* 忽略 */ }

    anim.destroy();
    host.remove();
    this.canvas = atlas;
    this.ready = true;
  },
};

/* ------------------------------ 场景背景 ------------------------------ */
const Scenery = {
  bg: null, clouds: [],

  build() {
    const c = document.createElement('canvas');
    c.width = Math.max(1, W * DPR);
    c.height = Math.max(1, H * DPR);
    const g = c.getContext('2d');
    g.setTransform(DPR, 0, 0, DPR, 0, 0);

    const horizon = groundTop;

    // 天空
    const sky = g.createLinearGradient(0, 0, 0, horizon + 60);
    sky.addColorStop(0, '#c6e7fb');
    sky.addColorStop(0.55, '#dcf1fd');
    sky.addColorStop(1, '#f1fbff');
    g.fillStyle = sky;
    g.fillRect(0, 0, W, horizon + 80);

    // 太阳
    const sx = W * 0.84, sy = H * 0.15, sr = Math.min(W, H) * 0.045;
    const glow = g.createRadialGradient(sx, sy, sr * 0.5, sx, sy, sr * 5);
    glow.addColorStop(0, 'rgba(255,231,150,.55)');
    glow.addColorStop(1, 'rgba(255,231,150,0)');
    g.fillStyle = glow;
    g.beginPath(); g.arc(sx, sy, sr * 5, 0, TAU); g.fill();
    g.fillStyle = '#ffe28a';
    g.beginPath(); g.arc(sx, sy, sr, 0, TAU); g.fill();

    // 远山
    this.hill(g, horizon - 4, H * 0.10, '#cfe6c8', 12, 0.0035);
    this.hill(g, horizon + 2, H * 0.075, '#bcdcaa', 41, 0.0052);

    // 草地
    const grass = g.createLinearGradient(0, horizon - 10, 0, H);
    grass.addColorStop(0, '#b7e08c');
    grass.addColorStop(0.22, '#a5d977');
    grass.addColorStop(1, '#8ecb5d');
    g.fillStyle = grass;
    g.fillRect(0, horizon - 10, W, H - horizon + 10);

    // 草地上的深浅色带（增加纵深）
    const rnd = seeded(7);
    for (let i = 0; i < 5; i++) {
      const y = horizon + (H - horizon) * (0.15 + i * 0.19);
      g.fillStyle = i % 2 ? 'rgba(255,255,255,.055)' : 'rgba(90,140,50,.045)';
      g.beginPath();
      g.ellipse(W * (0.2 + rnd() * 0.6), y, W * 0.6, (H - horizon) * 0.075, 0, 0, TAU);
      g.fill();
    }

    // 栅栏
    this.fence(g, horizon + (H - horizon) * 0.06, W);

    // 树
    this.tree(g, W * 0.10, horizon + 6, H * 0.085);
    this.tree(g, W * 0.93, horizon + 2, H * 0.065);
    this.tree(g, W * 0.055, horizon + (H - horizon) * 0.16, H * 0.11);

    // 草簇 / 小花
    const r2 = seeded(99);
    for (let i = 0; i < 170; i++) {
      const x = r2() * W;
      const t = r2();
      const y = horizon + 14 + t * (H - horizon - 30);
      const sc = 0.45 + t * 1.1;
      g.strokeStyle = `rgba(${96 + r2() * 40 | 0},${150 + r2() * 50 | 0},${60 + r2() * 30 | 0},.55)`;
      g.lineWidth = 1.6 * sc;
      g.beginPath();
      g.moveTo(x, y);
      g.quadraticCurveTo(x + 2 * sc, y - 5 * sc, x + 4.5 * sc, y - 8 * sc);
      g.stroke();
    }
    const petals = ['#fff5b8', '#ffd6e8', '#d9c8ff', '#fff', '#ffe0a3'];
    for (let i = 0; i < 26; i++) {
      const x = 30 + r2() * (W - 60);
      const t = r2();
      const y = horizon + 40 + t * (H - horizon - 70);
      const s = 2.4 + t * 3.2;
      const col = petals[(r2() * petals.length) | 0];
      g.fillStyle = col;
      for (let p = 0; p < 5; p++) {
        const a = (p / 5) * TAU + r2();
        g.beginPath();
        g.arc(x + Math.cos(a) * s * 0.9, y + Math.sin(a) * s * 0.9, s * 0.75, 0, TAU);
        g.fill();
      }
      g.fillStyle = '#f7c948';
      g.beginPath(); g.arc(x, y, s * 0.55, 0, TAU); g.fill();
    }

    // 底部渐暗，压住近景
    const vg = g.createLinearGradient(0, H * 0.78, 0, H);
    vg.addColorStop(0, 'rgba(70,120,40,0)');
    vg.addColorStop(1, 'rgba(60,110,35,.16)');
    g.fillStyle = vg;
    g.fillRect(0, H * 0.78, W, H * 0.22);

    this.bg = c;

    // 云
    this.clouds = [];
    for (let i = 0; i < 5; i++) {
      this.clouds.push({
        x: rand(-100, W + 100),
        y: rand(H * 0.05, Math.max(40, groundTop * 0.6)),
        s: rand(0.65, 1.35),
        v: rand(3, 10),
        a: rand(0.75, 1),
      });
    }
  },

  hill(g, baseY, h, color, seed, freq) {
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(-60, baseY + 200);
    for (let x = -60; x <= W + 60; x += 8) {
      const y = baseY - h * (0.55 + 0.26 * Math.sin(x * freq + seed) + 0.15 * Math.sin(x * freq * 2.6 + seed * 2));
      g.lineTo(x, y);
    }
    g.lineTo(W + 60, baseY + 200);
    g.closePath();
    g.fill();
  },

  fence(g, y, w) {
    const step = Math.max(46, w / 22);
    const postH = Math.min(52, (H - groundTop) * 0.28);
    for (let x = -10; x < w + 20; x += step) {
      const t = (x / w);
      const sc = 0.75 + t * 0.02;
      g.fillStyle = '#f0e0c8';
      g.strokeStyle = 'rgba(150,120,80,.35)';
      g.lineWidth = 1.4;
      const h = postH * sc;
      g.beginPath();
      g.roundRect ? g.roundRect(x, y - h, 9 * sc, h, 3) : g.rect(x, y - h, 9 * sc, h);
      g.fill(); g.stroke();
    }
    // 两根横木
    for (let i = 0; i < 2; i++) {
      const yy = y - postH * (0.38 + i * 0.42);
      g.fillStyle = '#f6e8d3';
      g.strokeStyle = 'rgba(150,120,80,.3)';
      g.lineWidth = 1.4;
      g.beginPath();
      g.roundRect ? g.roundRect(-10, yy - 4, w + 20, 8, 4) : g.rect(-10, yy - 4, w + 20, 8);
      g.fill(); g.stroke();
    }
  },

  tree(g, x, y, h) {
    g.fillStyle = '#c9a878';
    g.beginPath();
    g.moveTo(x - h * 0.08, y);
    g.quadraticCurveTo(x - h * 0.03, y - h * 0.45, x - h * 0.05, y - h * 0.72);
    g.lineTo(x + h * 0.05, y - h * 0.72);
    g.quadraticCurveTo(x + h * 0.03, y - h * 0.45, x + h * 0.08, y);
    g.closePath();
    g.fill();
    const layers = [
      { r: h * 0.52, cx: 0, cy: -h * 0.62, c: '#8fc86a' },
      { r: h * 0.40, cx: -h * 0.30, cy: -h * 0.50, c: '#9ed277' },
      { r: h * 0.36, cx: h * 0.32, cy: -h * 0.52, c: '#7fbc5c' },
      { r: h * 0.30, cx: h * 0.05, cy: -h * 0.85, c: '#a7d983' },
    ];
    for (const L of layers) {
      g.fillStyle = L.c;
      g.beginPath();
      g.arc(x + L.cx, y + L.cy, L.r, 0, TAU);
      g.fill();
    }
  },

  drawClouds(g, dt) {
    for (const c of this.clouds) {
      c.x += c.v * dt;
      if (c.x > W + 180) c.x = -180;
      g.save();
      g.globalAlpha = c.a;
      g.translate(c.x, c.y);
      g.scale(c.s, c.s);
      g.fillStyle = '#fff';
      g.beginPath();
      g.arc(0, 0, 26, 0, TAU);
      g.arc(30, 6, 20, 0, TAU);
      g.arc(-30, 8, 18, 0, TAU);
      g.arc(9, -15, 19, 0, TAU);
      g.fill();
      g.restore();
    }
  },
};

/* ------------------------------ 粒子 ------------------------------ */
const FX = {
  list: [],
  add(o) {
    if (this.list.length > 460) this.list.shift();
    this.list.push(Object.assign({
      vx: 0, vy: 0, g: 0, life: 1, t: 0, size: 6,
      rot: rand(0, TAU), spin: rand(-3, 3), color: '#fff', alpha: 1,
    }, o));
  },
  update(dt) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const p = this.list[i];
      p.t += dt;
      if (p.t >= p.life) { this.list.splice(i, 1); continue; }
      p.vy += p.g * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.spin * dt;
    }
  },
  draw(g) {
    for (const p of this.list) {
      const k = p.t / p.life;
      const a = p.alpha * (1 - k * k);
      if (a <= 0.01) continue;
      g.save();
      g.globalAlpha = a;
      g.translate(p.x, p.y);
      g.rotate(p.rot);
      const s = p.size * (p.grow ? 1 + k * p.grow : 1);
      switch (p.kind) {
        case 'dust':
          g.fillStyle = p.color;
          g.beginPath(); g.arc(0, 0, s, 0, TAU); g.fill();
          break;
        case 'heart':
          g.fillStyle = p.color;
          heartPath(g, s);
          break;
        case 'star':
          g.fillStyle = p.color;
          starPath(g, s, 4, 0.34);
          break;
        case 'sparkle':
          g.fillStyle = p.color;
          starPath(g, s, 4, 0.18);
          break;
        case 'crumb':
          g.fillStyle = p.color;
          g.beginPath();
          g.roundRect ? g.roundRect(-s / 2, -s / 2, s, s, s * 0.3) : g.rect(-s / 2, -s / 2, s, s);
          g.fill();
          break;
        case 'text':
          g.font = `800 ${p.size}px "PingFang SC","Microsoft YaHei",system-ui,sans-serif`;
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          g.shadowColor = 'rgba(255,255,255,.95)';
          g.shadowBlur = p.size * 0.45;
          g.fillStyle = p.color;
          g.fillText(p.text, 0, 0);
          g.shadowBlur = 0;
          g.fillText(p.text, 0, 0);
          break;
        case 'ring':
          g.strokeStyle = p.color;
          g.lineWidth = 2.4 * (1 - k);
          g.beginPath(); g.arc(0, 0, s * (0.4 + k * 1.6), 0, TAU); g.stroke();
          break;
      }
      g.restore();
    }
  },
};

function heartPath(g, s) {
  g.beginPath();
  g.moveTo(0, s * 0.42);
  g.bezierCurveTo(s * 1.0, -s * 0.35, s * 0.42, -s * 1.05, 0, -s * 0.32);
  g.bezierCurveTo(-s * 0.42, -s * 1.05, -s * 1.0, -s * 0.35, 0, s * 0.42);
  g.closePath();
  g.fill();
}

function starPath(g, s, n = 5, inner = 0.45) {
  g.beginPath();
  for (let i = 0; i < n * 2; i++) {
    const r = i % 2 ? s * inner : s;
    const a = (i / (n * 2)) * TAU - Math.PI / 2;
    const x = Math.cos(a) * r, y = Math.sin(a) * r;
    i ? g.lineTo(x, y) : g.moveTo(x, y);
  }
  g.closePath();
  g.fill();
}

function fxDust(x, y, k = 1) {
  for (let i = 0; i < 3; i++) {
    FX.add({
      kind: 'dust', x: x + rand(-8, 8), y: y - rand(0, 4),
      vx: rand(-38, 38), vy: rand(-42, -8), g: 120,
      life: rand(0.35, 0.6), size: rand(2.4, 4.6) * k,
      color: 'rgba(226,214,186,.85)', grow: 1.2,
    });
  }
}
function fxHearts(x, y, n = 3) {
  for (let i = 0; i < n; i++) {
    FX.add({
      kind: 'heart', x: x + rand(-16, 16), y: y + rand(-8, 4),
      vx: rand(-26, 26), vy: rand(-72, -38), g: 40,
      life: rand(0.8, 1.3), size: rand(4, 8),
      color: pick(['#ff6f9c', '#ff93b6', '#ffb3cd']),
    });
  }
}
function fxSparkle(x, y, n = 4) {
  for (let i = 0; i < n; i++) {
    FX.add({
      kind: 'sparkle', x: x + rand(-22, 22), y: y + rand(-24, 6),
      vx: rand(-20, 20), vy: rand(-46, -14), g: 20,
      life: rand(0.5, 0.9), size: rand(3, 7),
      color: pick(['#ffe58a', '#fff6c9', '#ffd76e']),
    });
  }
}
function fxText(x, y, text, color = '#ef4d84', size = 22) {
  FX.add({ kind: 'text', x, y, vy: -34, g: -8, life: 1.05, text, color, size, spin: 0 });
}

/* ------------------------------ 食物 ------------------------------ */
const FOOD_DEF = {
  apple:  { name: '苹果',   bite: 3.4, love: 1.0 },
  carrot: { name: '胡萝卜', bite: 3.0, love: 1.1 },
  flower: { name: '小花',   bite: 2.4, love: 1.3 },
  ball:   { name: '足球',   bite: 0,   love: 0.5 },
};

class Food {
  constructor(x, y, kind) {
    this.isFood = true;
    this.x = x; this.y = y; this.kind = kind;
    this.scale = 0; this.t = 0;
    this.eaten = false;
    this.vx = 0;
    this.lift = 0;
    this.vy = 0;
    this.rot = 0;
    this.claim = null;
  }
  bite() {
    this.scale = Math.max(0, this.scale - 0.3);
  }
  update(dt) {
    this.t += dt;
    if (this.scale < 1) this.scale = Math.min(1, this.scale + dt * 5.5);
    if (this.kind === 'ball') {
      this.x += this.vx * dt;
      this.vx *= Math.exp(-2.4 * dt);
      this.rot += this.vx * dt * 0.02;
      if (this.lift > 0 || this.vy !== 0) {
        this.vy += 2400 * dt;
        this.lift -= this.vy * dt;
        if (this.lift <= 0) {
          this.lift = 0;
          if (Math.abs(this.vy) > 120) { this.vy = -this.vy * 0.42; this.lift = 0.1; }
          else this.vy = 0;
        }
      }
      this.x = clamp(this.x, 24, W - 24);
    }
  }
  hit(mx, my) {
    return dist(mx, my, this.x, this.y - 12 - this.lift) < 40;
  }
  draw(g) {
    if (this.scale <= 0.005) return;
    const sc = this.scale * (1.15 + depthScale(this.y) * 0.55);
    g.save();
    g.translate(this.x, this.y - this.lift);
    g.scale(sc, sc);
    g.rotate(this.rot);

    // 阴影
    g.save();
    g.globalAlpha = 0.16;
    g.fillStyle = '#33531f';
    g.beginPath(); g.ellipse(0, 3 + this.lift * 0.4, 15, 5, 0, 0, TAU); g.fill();
    g.restore();

    if (this.kind === 'apple') {
      g.fillStyle = '#ef4a56';
      g.beginPath(); g.arc(0, -3, 13, 0, TAU); g.fill();
      g.fillStyle = 'rgba(255,255,255,.4)';
      g.beginPath(); g.arc(-4.5, -8, 4.4, 0, TAU); g.fill();
      g.strokeStyle = '#8a5a2b'; g.lineWidth = 2.6; g.lineCap = 'round';
      g.beginPath(); g.moveTo(0, -15); g.quadraticCurveTo(1, -20, 4, -22); g.stroke();
      g.fillStyle = '#68c04a';
      g.beginPath(); g.ellipse(10, -20, 7, 3.6, -0.5, 0, TAU); g.fill();
    } else if (this.kind === 'carrot') {
      g.fillStyle = '#f0863a';
      g.beginPath();
      g.moveTo(-7, -9);
      g.quadraticCurveTo(-3, 10, 0, 19);
      g.quadraticCurveTo(3, 10, 7, -9);
      g.closePath(); g.fill();
      g.strokeStyle = 'rgba(210,110,30,.6)'; g.lineWidth = 1.4;
      for (let i = 0; i < 3; i++) {
        const yy = -3 + i * 6;
        g.beginPath(); g.moveTo(-4 + i * 0.6, yy); g.lineTo(3 - i * 0.6, yy - 2); g.stroke();
      }
      g.fillStyle = '#5fb443';
      for (let i = -1; i <= 1; i++) {
        g.beginPath(); g.ellipse(i * 4.5, -14, 3.2, 6.5, i * 0.5, 0, TAU); g.fill();
      }
    } else if (this.kind === 'flower') {
      g.fillStyle = '#f7a8d4';
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * TAU;
        g.beginPath(); g.arc(Math.cos(a) * 8, Math.sin(a) * 8 - 4, 6.4, 0, TAU); g.fill();
      }
      g.fillStyle = '#ffd75e';
      g.beginPath(); g.arc(0, -4, 5.4, 0, TAU); g.fill();
      g.strokeStyle = '#6cae4b'; g.lineWidth = 2.4; g.lineCap = 'round';
      g.beginPath(); g.moveTo(0, 3); g.quadraticCurveTo(1, 12, -1, 18); g.stroke();
    } else if (this.kind === 'ball') {
      // 外层那个 rotate 是绕贴地点转的，球应该绕自己的球心转；
      // 先抵消掉再把坐标系挪到球心，最后重新转回来，球才不会绕着地面画圈
      g.save();
      g.rotate(-this.rot);
      g.translate(0, -12);
      g.rotate(this.rot);
      BALLART.draw(g, 0, 0, 14, 0);
      g.restore();
    }
    g.restore();
  }
}

/* ------------------------------ 猪 ------------------------------ */
let pigSeq = 0;

class Pig {
  constructor(x, y) {
    this.id = ++pigSeq;
    this.x = x; this.y = y;
    this.dir = Math.random() < 0.5 ? -1 : 1;
    this.flipX = -this.dir;
    this.flipTarget = null;
    this.base = rand(0.86, 1.06);
    this.phase = rand(0, FRAMES * 2);
    this.fat = 0;
    this.state = 'idle';
    this.st = 0;
    this.dur = rand(0.7, 2.2);
    this.tx = x; this.ty = y;
    this.rot = 0; this.rotT = 0;
    this.sx = 1; this.sxT = 1;
    this.sy = 1; this.syT = 1;
    this.lift = 0; this.liftT = 0;
    this.stepPhase = rand(0, TAU);
    this.stepTimer = 0;
    this.chewT = 0;
    this.zzzT = 0;
    this.target = null;
    this.held = false;
    this.hover = false;
    this.fallV = 0;
    this.jumpH = 60;
    this.lastX = x;
    this.vx = 0;
    this.mild = Math.random();      // 性格：0 活泼 → 1 懒散
  }

  setState(name, dur) {
    this.state = name;
    this.st = 0;
    this.dur = dur != null ? dur : {
      idle: rand(1, 2.6), walk: 6, run: 6, jump: 0.62,
      eat: 3.4, roll: 1.5, spin: 1.15, happy: 1.25,
      startle: 0.72, nuzzle: 1.7, sleep: rand(4, 8), pat: 0.85,
      dance: 2.6, heart: 1.6, chase: 5, fall: 2,
    }[name] || 1;
    this.sxT = 1; this.syT = 1; this.rotT = 0;
    this.flipTarget = null;
    if (name !== 'fall') this.liftT = 0;
    if (MOVES.some((m) => m.k === name)) world.unlock(name);
  }

  depth() { return depthScale(this.y); }
  size() { return PIG_BASE * this.depth() * this.base * (1 + this.fat * 0.3) * UNIT; }

  // 身体半宽，用来保证猪不会贴到画布边上被切掉
  edgePad() { return this.size() * 0.52 + 8; }

  speedFor(kind) {
    const base = kind === 'run' ? 235 : 92;
    return base * (1 - this.fat * 0.35) * (0.9 + (1 - this.depth()) * 0.2);
  }

  think() {
    // 1. 看到食物就去吃
    let best = null, bestD = 1e9;
    for (const f of world.foods) {
      if (f.eaten) continue;
      if (f.claim && f.claim !== this) continue;   // 已被别的猪认领
      const d = dist(this.x, this.y, f.x, f.y);
      if (d < 520 && d < bestD) { bestD = d; best = f; }
    }
    if (best) {
      this.approach(best);
      if (best.kind === 'ball' && bestD < 420) { this.setState('chase'); return; }
      this.setState(Math.random() < 0.25 ? 'run' : 'walk', 8);
      return;
    }

    const r = Math.random() + this.mild * 0.12;
    if (r < 0.30) {
      this.pickTarget();
      this.setState('walk', 8);
    } else if (r < 0.44) {
      this.setState('idle', rand(0.9, 2.6));
    } else if (r < 0.55) {
      this.setState('nuzzle');
    } else if (r < 0.64) {
      this.setState('spin');
    } else if (r < 0.72) {
      this.setState('roll');
    } else if (r < 0.80) {
      this.setState('happy');
    } else if (r < 0.88) {
      this.setState('jump');
    } else if (r < 0.95) {
      this.setState('sleep', rand(4, 8));
    } else {
      this.pickTarget();
      this.setState('run', 6);
    }
  }

  pickTarget() {
    const span = W * 0.42;
    const pad = this.edgePad() + 10;
    this.tx = clamp(this.x + rand(-span, span), pad, W - pad);
    this.ty = clamp(this.y + rand(-40, 40), groundTop + 20, groundBottom);
  }

  // 走到食物侧边，而不是踩在食物上
  approach(f) {
    const side = this.x > f.x ? 1 : -1;
    const pad = this.edgePad();
    this.target = f;
    this.tx = clamp(f.x + side * this.size() * 0.58, pad, W - pad);
    this.ty = f.y;
  }

  arrive() {
    const f = this.target;
    if (!f || f.eaten) { this.setState('idle', rand(0.6, 1.6)); return; }
    if (f.kind === 'ball') { this.setState('chase'); return; }
    if (dist(this.x, this.y, f.x, f.y) < this.size() * 0.85) this.setState('eat');
    else this.setState('idle', rand(0.5, 1.2));
  }

  pat() {
    if (this.state === 'sleep') {
      this.setState('startle');
      fxText(this.x, this.y - this.size() * 0.85, '？', '#4b8bd6', 26);
      Sfx.oink(1.35);
      world.unlock('wake');
      return;
    }
    if (this.state === 'eat') return;
    this.setState('pat', 0.9);
    fxHearts(this.x, this.y - this.size() * 0.6, 4);
    Sfx.oink(rand(0.95, 1.2));
    world.unlock('pat');
  }

  pickUp() {
    this.held = true;
    this.fallV = 0;
    this.prevPx = this.x;
  }

  release() {
    if (!this.held) return;
    this.held = false;
    this.setState('fall');
    this.fallV = 0;
  }

  /* ---------------- 各状态行为 ---------------- */
  update(dt) {
    this.st += dt;

    if (this.held) {
      this.updateHeld(dt);
    } else {
      switch (this.state) {
        case 'walk':
        case 'run':   this.updateWalk(dt); break;
        case 'jump':  this.updateJump(dt); break;
        case 'eat':   this.updateEat(dt); break;
        case 'roll':  this.updateRoll(dt); break;
        case 'spin':  this.updateSpin(dt); break;
        case 'happy': this.updateHappy(dt); break;
        case 'startle': this.updateStartle(dt); break;
        case 'nuzzle': this.updateNuzzle(dt); break;
        case 'sleep': this.updateSleep(dt); break;
        case 'pat':   this.updatePat(dt); break;
        case 'dance': this.updateDance(dt); break;
        case 'heart': this.updateHeart(dt); break;
        case 'chase': this.updateChase(dt); break;
        case 'fall':  this.updateFall(dt); break;
        default:      this.updateIdle(dt); break;
      }
      const pad = this.edgePad();
      this.x = clamp(this.x, pad, W - pad);
      this.y = clamp(this.y, groundTop + 14, groundBottom);
    }

    this.vx = (this.x - this.lastX) / Math.max(dt, 1e-4);
    this.lastX = this.x;

    const k = 13;
    this.rot = damp(this.rot, this.rotT, k, dt);
    this.sx = damp(this.sx, this.sxT, k, dt);
    this.sy = damp(this.sy, this.syT, k, dt);
    if (this.state !== 'spin') {
      this.flipX = damp(this.flipX, this.flipTarget != null ? this.flipTarget : -this.dir, 18, dt);
    }
    // fall / held 自行管理 lift，避免被阻尼覆盖
    if (!this.held && this.state !== 'fall') this.lift = damp(this.lift, this.liftT, 22, dt);
  }

  updateIdle(dt) {
    const b = Math.sin(world.time * 2.1 + this.phase * 0.4);
    this.rotT = 0;
    this.sxT = 1 - b * 0.012;
    this.syT = 1 + b * 0.018;
    this.liftT = 0;
    if (this.st > this.dur) this.think();
  }

  updateWalk(dt) {
    const dx = this.tx - this.x;
    if (Math.abs(dx) < 9) { this.arrive(); return; }

    this.dir = sign(dx);
    const sp = this.speedFor(this.state);
    this.x += this.dir * sp * dt;

    // 纵向慢慢靠近目标高度
    if (Math.abs(this.ty - this.y) > 2) {
      this.y = damp(this.y, this.ty, 1.4, dt);
    }

    const run = this.state === 'run';
    this.stepPhase += dt * (sp / 22);
    const s = Math.sin(this.stepPhase * 2);
    this.liftT = Math.abs(Math.sin(this.stepPhase * 2)) * (run ? 22 : 9);
    this.rotT = this.dir * s * (run ? 5 : 2.6);
    this.syT = 1 + Math.cos(this.stepPhase * 4) * (run ? 0.04 : 0.022);
    this.sxT = 1 - Math.abs(Math.cos(this.stepPhase * 4)) * 0.015;

    this.stepTimer -= dt;
    if (this.stepTimer <= 0) {
      this.stepTimer = run ? 0.1 : 0.22;
      fxDust(this.x - this.dir * this.size() * 0.16, this.y, run ? 1.35 : 0.8);
    }

    if (this.st > this.dur) { this.target = null; this.think(); }
  }

  updateJump(dt) {
    const t = clamp(this.st / this.dur, 0, 1);
    if (t < 0.14) {
      this.sxT = 1.18; this.syT = 0.82; this.liftT = 0;
    } else {
      const u = (t - 0.14) / 0.86;
      this.liftT = Math.sin(u * Math.PI) * this.jumpH;
      this.sxT = 0.94; this.syT = 1.07;
    }
    this.rotT = this.dir * Math.sin(t * Math.PI) * 7;
    if (t >= 1) this.land();
  }

  land() {
    this.liftT = 0;
    this.sxT = 1.16; this.syT = 0.86;
    Sfx.land();
    fxDust(this.x, this.y, 1.2);
    const nxt = Math.random();
    if (nxt < 0.3) this.setState('happy');
    else if (nxt < 0.45) this.setState('nuzzle');
    else this.setState('idle', rand(0.6, 1.4));
  }

  updateEat(dt) {
    const f = this.target;
    if (!f || f.eaten) { this.setState('idle', 0.6); return; }
    if (f.claim && f.claim !== this) { this.target = null; this.setState('idle', 0.5); return; }
    f.claim = this;

    const dx = f.x - this.x;
    this.dir = Math.abs(dx) > 4 ? sign(dx) : this.dir;

    const reach = this.size() * 0.55;
    if (Math.abs(dx) > reach) {
      this.x += this.dir * 70 * dt;
      this.stepPhase += dt * 5;
      this.liftT = Math.abs(Math.sin(this.stepPhase * 2)) * 6;
      this.rotT = this.dir * 2;
      return;
    }

    f.eater = this;
    this.liftT = 0;
    const chomp = Math.sin(this.st * 15);
    this.rotT = this.dir * (9 + chomp * 5);
    this.syT = 0.97 + chomp * 0.035;
    this.sxT = 1.02 - chomp * 0.02;

    this.chewT -= dt;
    if (this.chewT <= 0) {
      this.chewT = 0.24;
      f.bite();
      Sfx.eat();
      for (let i = 0; i < 3; i++) {
        FX.add({
          kind: 'crumb', x: this.x + this.dir * 18 + rand(-6, 6), y: this.y - 22,
          vx: rand(-50, 50) * this.dir * 0.4, vy: rand(-90, -30), g: 620,
          life: rand(0.4, 0.8), size: rand(2.4, 4.5), color: pick(['#ef4a56', '#ffb3c8', '#f0863a']),
        });
      }
      if (f.scale <= 0.06) {
        f.eaten = true;
        f.claim = null;
        world.eaten++;
        this.fat = clamp(this.fat + 0.08, 0, 1);
        this.target = null;
        fxSparkle(this.x, this.y - this.size() * 0.5, 5);
        Sfx.happy();
        this.setState('happy');
        if (Math.random() < 0.35) toast(pick(['哼哼～好吃！', '吧唧吧唧…', '还要还要！', '嗝～饱了']));
      }
    }
  }

  updateRoll(dt) {
    const t = clamp(this.st / this.dur, 0, 1);
    this.rotT = this.dir * t * 720;
    this.liftT = Math.abs(Math.sin(t * Math.PI * 2)) * 9 + 3;
    this.x += this.dir * 105 * dt;
    this.sxT = 1; this.syT = 1;
    if (Math.random() < dt * 14) fxDust(this.x, this.y, 1);
    if (t >= 1) {
      // 把角度归一到最近的等价角，避免收尾时倒着转回来
      this.rot = (((this.rot % 360) + 540) % 360) - 180;
      fxSparkle(this.x, this.y - 20, 4);
      this.setState('idle', rand(0.6, 1.3));
    }
  }

  updateSpin(dt) {
    const t = clamp(this.st / this.dur, 0, 1);
    const c = Math.cos(t * TAU * 2);
    // 绕竖直轴转身：宽度跟 |c| 一起收放，最窄保留 50%（否则会压成一条纸片）
    // 正负切换发生在最窄的那一刻，两侧轮廓几乎一样，所以看不出跳变
    const w = 0.5 + 0.5 * Math.abs(c);
    this.flipX = (c >= 0 ? -this.dir : this.dir) * w;
    this.sxT = 1; this.sx = 1;
    this.rotT = 0;
    this.liftT = Math.abs(Math.sin(t * Math.PI * 2)) * 12;
    if (Math.random() < dt * 10) fxSparkle(this.x, this.y - this.size() * 0.5, 2);
    if (t >= 1) {
      fxSparkle(this.x, this.y - this.size() * 0.4, 5);
      this.setState('idle', rand(0.5, 1.1));
    }
  }

  updateHappy(dt) {
    const t = clamp(this.st / this.dur, 0, 1);
    const bounce = Math.abs(Math.sin(t * Math.PI * 3));
    this.liftT = bounce * 42;
    this.rotT = Math.sin(t * 26) * 5;
    this.syT = 1 + bounce * 0.06;
    this.sxT = 1 - bounce * 0.04;
    if (Math.random() < dt * 6) fxHearts(this.x, this.y - this.size() * 0.85, 1);
    if (t >= 1) this.setState('idle', rand(0.5, 1.2));
  }

  updateStartle(dt) {
    const t = clamp(this.st / this.dur, 0, 1);
    this.liftT = Math.sin(t * Math.PI) * 54;
    this.sxT = 1 + Math.sin(t * Math.PI * 4) * 0.11;
    this.syT = 1 - Math.sin(t * Math.PI * 4) * 0.09;
    this.rotT = Math.sin(t * 44) * 9;
    if (t >= 1) this.setState('nuzzle');
  }

  updateNuzzle(dt) {
    this.rotT = Math.sin(this.st * 7) * 8 * this.dir;
    this.sxT = 1 + Math.sin(this.st * 7) * 0.02;
    this.syT = 1 - Math.abs(Math.sin(this.st * 3.5)) * 0.02;
    this.x += Math.sin(this.st * 5) * 26 * dt * this.dir;
    if (Math.random() < dt * 2.2) fxHearts(this.x, this.y - this.size() * 0.5, 1);
    if (this.st > this.dur) this.setState('idle', rand(0.6, 1.6));
  }

  updateSleep(dt) {
    this.rotT = this.dir * -12;
    this.sxT = 1.13;
    this.syT = 0.72 + Math.sin(world.time * 1.2 + this.phase) * 0.016;
    this.liftT = 0;
    this.zzzT -= dt;
    if (this.zzzT <= 0) {
      this.zzzT = 0.95;
      FX.add({
        kind: 'text', x: this.x + this.dir * -8 + rand(-10, 10), y: this.y - this.size() * 0.62,
        vx: rand(-10, 10), vy: -34, g: 0, life: 1.7,
        text: 'z', color: '#5b7fc4', size: rand(20, 28), spin: 0,
      });
    }
    if (this.st > this.dur) {
      this.setState('startle', 0.6);
      fxText(this.x, this.y - this.size() * 0.85, '？', '#7c9cd6', 24);
      world.unlock('wake');
    }
  }

  updatePat(dt) {
    const t = clamp(this.st / this.dur, 0, 1);
    this.syT = 1 - Math.abs(Math.sin(t * Math.PI * 4)) * 0.05;
    this.sxT = 1 + Math.abs(Math.sin(t * Math.PI * 4)) * 0.03;
    this.rotT = Math.sin(t * Math.PI * 4) * 4 * this.dir;
    if (Math.random() < dt * 5) fxHearts(this.x, this.y - this.size() * 0.9, 1);
    if (t >= 1) this.setState('nuzzle', 1.4);
  }

  updateDance(dt) {
    this.rotT = Math.sin(this.st * 8) * 11;
    this.liftT = Math.abs(Math.sin(this.st * 8)) * 15;
    this.x += Math.sin(this.st * 4) * 70 * dt * this.dir;
    this.sxT = 1 + Math.sin(this.st * 8) * 0.03;
    if (Math.random() < dt * 4) {
      FX.add({
        kind: 'text', x: this.x + rand(-20, 20), y: this.y - this.size() * 0.95,
        vx: rand(-14, 14), vy: -30, g: 0, life: 1.2,
        text: pick(['♪', '♫', '♬']), color: pick(['#ef4d84', '#6aa9e8', '#f0a63a']), size: rand(14, 20), spin: rand(-1, 1),
      });
    }
    if (this.st > this.dur) this.setState('happy');
  }

  updateHeart(dt) {
    this.rotT = Math.sin(this.st * 10) * 5;
    const p = 1 + Math.sin(this.st * 10) * 0.05;
    this.sxT = p; this.syT = p;
    if (Math.random() < dt * 9) fxHearts(this.x, this.y - this.size() * 0.8, 1);
    if (this.st > this.dur) this.setState('idle', rand(0.6, 1.4));
  }

  updateChase(dt) {
    const ball = world.foods.find((f) => f.kind === 'ball');
    if (!ball) { this.setState('idle', 0.8); return; }
    const dx = ball.x - this.x;
    this.dir = sign(dx);
    const sp = 250 * (1 - this.fat * 0.3);
    if (Math.abs(dx) > this.size() * 0.45) {
      this.x += this.dir * sp * dt;
      this.y = damp(this.y, ball.y, 2, dt);
      this.stepPhase += dt * (sp / 24);
      this.liftT = Math.abs(Math.sin(this.stepPhase * 2)) * 17;
      this.rotT = this.dir * Math.sin(this.stepPhase * 2) * 5;
      this.syT = 1 + Math.cos(this.stepPhase * 4) * 0.04;
      this.stepTimer -= dt;
      if (this.stepTimer <= 0) { this.stepTimer = 0.1; fxDust(this.x - this.dir * 20, this.y, 1.3); }
    } else {
      // 顶球
      ball.vx = this.dir * rand(320, 460);
      ball.vy = rand(260, 400);
      ball.lift = 2;
      Sfx.pop();
      fxSparkle(ball.x, ball.y - 30, 4);
      this.setState('happy');
    }
    if (this.st > this.dur) { this.setState('idle', 0.8); }
  }

  updateFall(dt) {
    this.fallV += 2300 * dt;
    this.lift -= this.fallV * dt;
    this.rotT = clamp(-this.vx * 0.06, -22, 22);
    this.sxT = 1.05; this.syT = 0.95;
    if (this.lift <= 0) {
      this.lift = 0;
      this.liftT = 0;
      this.sxT = 1.2; this.syT = 0.8;
      Sfx.land();
      fxDust(this.x, this.y, 1.6);
      this.setState('startle', 0.55);
    }
  }

  updateHeld(dt) {
    const p = world.pointer;
    const gy = this.y;
    this.x = damp(this.x, p.x, 18, dt);
    // 让猪身中心（而不是脚底）落在指针上
    const want = clamp(gy - p.y - this.size() * 0.42, 0, H * 0.82);
    this.lift = damp(this.lift, want, 20, dt);
    this.sxT = 1; this.syT = 1;
    this.rotT = clamp(-this.vx * 0.05, -26, 26);
    if (Math.random() < dt * 3) {
      FX.add({
        kind: 'text', x: this.x + rand(-14, 14), y: this.y - this.lift - 10,
        vx: rand(-10, 10), vy: -20, g: 0, life: 0.9,
        text: pick(['！', '呀', '哼']), color: '#ef4d84', size: 18, spin: 0,
      });
    }
  }

  /* ---------------- 绘制 ---------------- */
  hit(mx, my) {
    const s = this.size();
    const cy = this.y - this.lift;
    return mx > this.x - s * 0.44 && mx < this.x + s * 0.44 &&
           my > cy - s * 0.74 && my < cy + s * 0.10;
  }

  // 图集不可用时的兜底：手绘一只粉猪，保证游戏仍可玩
  drawFallback(g, s) {
    const u = s / 200;
    g.save();
    g.translate(this.x, this.y - this.lift);
    g.rotate((this.rot * Math.PI) / 180);
    g.scale(this.flipX * this.sx, this.sy);

    // 腿
    g.fillStyle = '#fbc79f';
    for (const lx of [-46, -22, 30, 58]) {
      g.beginPath();
      if (g.roundRect) g.roundRect(lx * u - 8 * u, -22 * u, 17 * u, 24 * u, 7 * u);
      else g.rect(lx * u - 8 * u, -22 * u, 17 * u, 24 * u);
      g.fill();
    }
    // 尾巴
    g.strokeStyle = '#fbc79f'; g.lineWidth = 7 * u; g.lineCap = 'round';
    g.beginPath();
    g.moveTo(84 * u, -62 * u);
    g.bezierCurveTo(104 * u, -78 * u, 96 * u, -44 * u, 82 * u, -52 * u);
    g.stroke();
    // 身体
    g.fillStyle = '#fdd0a9';
    g.beginPath(); g.ellipse(0, -56 * u, 88 * u, 48 * u, 0, 0, TAU); g.fill();
    // 耳朵
    g.fillStyle = '#e8478b';
    g.beginPath();
    g.moveTo(-62 * u, -92 * u); g.lineTo(-40 * u, -100 * u); g.lineTo(-48 * u, -74 * u);
    g.closePath(); g.fill();
    // 鼻子
    g.fillStyle = '#f9a8bd';
    g.beginPath(); g.ellipse(-80 * u, -50 * u, 20 * u, 15 * u, 0, 0, TAU); g.fill();
    g.fillStyle = '#3a2a2a';
    g.beginPath(); g.ellipse(-84 * u, -50 * u, 3.4 * u, 4.4 * u, 0, 0, TAU); g.fill();
    g.beginPath(); g.ellipse(-75 * u, -50 * u, 3.4 * u, 4.4 * u, 0, 0, TAU); g.fill();
    // 眼睛
    g.fillStyle = '#2b2b2b';
    g.beginPath(); g.arc(-56 * u, -74 * u, 5.2 * u, 0, TAU); g.fill();
    g.beginPath(); g.arc(-30 * u, -76 * u, 4.6 * u, 0, TAU); g.fill();

    g.restore();
  }

  draw(g) {
    const s = this.size();
    const px = this.x, py = this.y - this.lift;

    // 地面阴影
    g.save();
    const k = clamp(1 - this.lift / 220, 0.32, 1);
    g.globalAlpha = 0.15 * k;
    g.fillStyle = '#33531f';
    g.beginPath();
    g.ellipse(this.x, this.y + 2, s * 0.30 * k * (0.55 + 0.45 * Math.abs(this.flipX)), s * 0.085 * k, 0, 0, TAU);
    g.fill();
    g.restore();

    // 高亮轮廓（悬停/被抓起）
    if (this.hover && !this.held) {
      g.save();
      g.globalAlpha = 0.35;
      g.strokeStyle = '#ef4d84';
      g.lineWidth = 2;
      g.beginPath();
      g.ellipse(this.x, this.y - s * 0.34, s * 0.44, s * 0.4, 0, 0, TAU);
      g.stroke();
      g.restore();
    }

    if (!Atlas.ready) { this.drawFallback(g, s); return; }

    // 往返播放（0→15→0），这样没有循环接缝。
    // 折成三角形后再夹紧：老写法 `floor(cycle - tt - 1)` 在 tt 落进 (31,32) 时会算出 -1。
    const cycle = FRAMES * 2;
    const tt = (world.time * PLAY_FPS + this.phase) % cycle;
    const u = tt < FRAMES ? tt : cycle - tt;      // 0→16→0
    const idx = Math.min(FRAMES - 1, Math.max(0, Math.floor(u)));
    const f = Atlas.frame(idx);

    g.save();
    g.translate(px, py);
    // 绕身体中心旋转，而不是绕脚底，动作更自然
    const pivotY = -s * 0.40;
    g.translate(0, pivotY);
    g.rotate((this.rot * Math.PI) / 180);
    g.translate(0, -pivotY);
    g.scale(this.flipX * this.sx, this.sy);
    g.drawImage(
      Atlas.canvas,
      f.sx, f.sy, FCELL, FCELL,
      -s * 0.5, -s * ANCHOR_Y, s, s
    );
    g.restore();
  }
}

/* ------------------------------ 界面 ------------------------------ */
const el = {
  pigs: document.getElementById('statPigs'),
  eat: document.getElementById('statEat'),
  moves: document.getElementById('statMoves'),
  moveGrid: document.getElementById('moveGrid'),
  moveCount: document.getElementById('moveCount'),
  movePanel: document.getElementById('movePanel'),
  moveToggle: document.getElementById('moveToggle'),
  loader: document.getElementById('loader'),
  loadBar: document.getElementById('loadBar'),
  toast: document.getElementById('toast'),
  toolGroup: document.getElementById('toolGroup'),
  btnAdd: document.getElementById('btnAdd'),
  btnSound: document.getElementById('btnSound'),
};

let toastTimer = 0;
function toast(msg) {
  el.toast.textContent = msg;
  el.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.toast.classList.remove('show'), 1900);
}

world.unlock = (key) => {
  if (world.unlocked.has(key)) return;
  world.unlocked.add(key);
  const b = el.moveGrid.querySelector(`[data-move="${key}"]`);
  if (b) b.classList.add('done');
  refreshStats();
};

let statTimer = 0;
function refreshStats() {
  el.pigs.textContent = world.pigs.length;
  el.eat.textContent = world.eaten;
  el.moves.textContent = world.unlocked.size;
  el.moveCount.textContent = `${world.unlocked.size}/${MOVES.length}`;
}

function buildMoveGrid() {
  el.moveGrid.innerHTML = '';
  for (const m of MOVES) {
    const b = document.createElement('button');
    b.className = 'move';
    b.dataset.move = m.k;
    b.innerHTML = `<span class="ico">${m.i}</span><span>${m.n}</span>`;
    b.addEventListener('click', () => perform(m.k));
    el.moveGrid.appendChild(b);
  }
}

function perform(key) {
  Sfx.init();
  const pigs = world.pigs;
  if (!pigs.length) { toast('还没有小猪，先召唤一只吧'); return; }

  const stateOf = { wake: 'startle' }[key] || key;

  for (const p of pigs) {
    switch (key) {
      case 'eat': {
        if (!world.foods.some((f) => !f.eaten && f.kind !== 'ball')) {
          const f = new Food(clamp(p.x + rand(-60, 60), 40, W - 40), p.y, pick(['apple', 'carrot', 'flower']));
          world.foods.push(f);
        }
        p.target = world.foods.find((f) => !f.eaten && f.kind !== 'ball') || null;
        if (p.target) p.approach(p.target);
        p.setState('walk', 8);
        break;
      }
      case 'chase': {
        if (!world.foods.some((f) => f.kind === 'ball')) {
          world.foods.push(new Food(W / 2 + rand(-160, 160), clamp(p.y, groundTop + 30, groundBottom), 'ball'));
        }
        p.setState('chase');
        break;
      }
      case 'walk':
      case 'run':
        p.pickTarget();
        p.setState(key, 8);
        break;
      case 'fat':
        p.fat = clamp(p.fat + 0.28, 0, 1);
        p.setState('happy');
        fxSparkle(p.x, p.y - p.size() * 0.5, 6);
        break;
      case 'sleep':
        p.setState('sleep', rand(5, 9));
        break;
      case 'heart':
        p.setState('heart');
        break;
      case 'dance':
        p.setState('dance');
        break;
      default:
        p.setState(stateOf);
    }
    p.target = p.target || null;
  }
  world.unlock(key);
  Sfx.oink(1.05);
}

/* ------------------------------ 输入 ------------------------------ */
let dragPig = null, dragStart = null, dragging = false, hoverPig = null;

function toLocal(e) {
  const r = stage.getBoundingClientRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top };
}

function pigAt(x, y) {
  let best = null;
  for (const p of world.pigs) {
    if (p.hit(x, y)) {
      if (!best || p.y > best.y) best = p;
    }
  }
  return best;
}

stage.addEventListener('pointerdown', (e) => {
  Sfx.init();
  const { x, y } = toLocal(e);
  world.pointer.x = x; world.pointer.y = y; world.pointer.down = true;
  try { stage.setPointerCapture(e.pointerId); } catch (_) { /* 合成事件可能没有有效 pointerId */ }

  const p = pigAt(x, y);
  if (p) {
    dragPig = p;
    dragStart = { x, y, px: p.x, py: p.y };
    dragging = false;
    p.pat();
    return;
  }

  // 点空白：放置食物
  if (world.mode !== 'hand' && y > groundTop - 10) {
    placeFood(x, clamp(y, groundTop + 14, groundBottom), world.mode);
  } else if (world.mode === 'hand') {
    // 摸空气：最近的猪过来撒娇
    const near = world.pigs.slice().sort((a, b) => dist(a.x, a.y, x, y) - dist(b.x, b.y, x, y))[0];
    if (near) { near.tx = x; near.ty = y; near.setState('walk', 8); }
  }
});

stage.addEventListener('pointermove', (e) => {
  const { x, y } = toLocal(e);
  world.pointer.x = x; world.pointer.y = y;

  if (dragPig) {
    if (!dragging && dist(x, y, dragStart.x, dragStart.y) > 10) {
      dragging = true;
      dragPig.pickUp();
    }
    if (dragging) dragPig.held = true;
  } else {
    const h = pigAt(x, y);
    if (h !== hoverPig) {
      if (hoverPig) hoverPig.hover = false;
      hoverPig = h;
      if (h) h.hover = true;
      stage.style.cursor = h ? 'grab' : 'crosshair';
    }
  }
});

function endPointer(e) {
  world.pointer.down = false;
  if (dragPig && dragging) dragPig.release();
  dragPig = null; dragStart = null; dragging = false;
}
stage.addEventListener('pointerup', endPointer);
stage.addEventListener('pointercancel', endPointer);
stage.addEventListener('pointerleave', () => { if (!dragPig) return; });

function placeFood(x, y, kind) {
  if (kind === 'hand') return;
  if (world.foods.length > 40) {
    const i = world.foods.findIndex((f) => f.eaten);
    if (i >= 0) world.foods.splice(i, 1); else world.foods.shift();
  }
  const f = new Food(x, y, kind);
  world.foods.push(f);
  if (kind === 'ball') {
    f.vy = -260; f.lift = 40;
    Sfx.pop();
  } else {
    Sfx.pop();
    fxSparkle(x, y - 10, 3);
  }
  // 附近的猪被吸引（最多两只，避免叠在一起）
  const eager = world.pigs
    .filter((p) => !p.held && p.state !== 'eat')
    .sort((a, b) => dist(a.x, a.y, x, y) - dist(b.x, b.y, x, y))
    .slice(0, 2);
  for (const p of eager) {
    if (dist(p.x, p.y, x, y) < 520) {
      p.approach(f);
      p.setState(Math.random() < 0.3 ? 'run' : 'walk', 9);
    }
  }
}

el.toolGroup.addEventListener('click', (e) => {
  const b = e.target.closest('.tool');
  if (!b) return;
  [...el.toolGroup.children].forEach((n) => n.classList.remove('active'));
  b.classList.add('active');
  world.mode = b.dataset.tool;
  stage.style.cursor = world.mode === 'hand' ? 'grab' : 'crosshair';
});

el.btnAdd.addEventListener('click', () => {
  Sfx.init();
  if (world.pigs.length >= 26) { toast('牧场装不下了 😵'); return; }
  addPig();
  Sfx.oink(1.2);
});

el.btnSound.addEventListener('click', () => {
  world.sound = !world.sound;
  el.btnSound.textContent = world.sound ? '🔊' : '🔇';
  if (world.sound) { Sfx.init(); Sfx.pop(); }
});

el.moveToggle.addEventListener('click', () => {
  el.movePanel.classList.toggle('open');
});

/* ------------------------------ 世界 ------------------------------ */
function addPig(x, y) {
  let px = x, py = y;
  if (px == null) {
    // 挑一个离现有猪最远的位置，避免叠成一堆
    let bestScore = -1;
    for (let i = 0; i < 14; i++) {
      const cx = rand(W * 0.10, W * 0.90);
      const cy = rand(groundTop + (groundBottom - groundTop) * 0.12, groundBottom - 12);
      let nearest = 1e9;
      for (const p of world.pigs) nearest = Math.min(nearest, dist(cx, cy, p.x, p.y));
      if (nearest > bestScore) { bestScore = nearest; px = cx; py = cy; }
    }
  }
  const p = new Pig(px, py);
  const pad = p.edgePad();
  p.x = clamp(p.x, pad, Math.max(pad, W - pad));
  p.y = clamp(p.y, groundTop + 14, groundBottom);
  world.pigs.push(p);
  fxSparkle(px, py - 40, 5);
  refreshStats();
  return p;
}

function resize() {
  DPR = Math.min(window.devicePixelRatio || 1, 2);
  W = stage.clientWidth || window.innerWidth;
  H = stage.clientHeight || window.innerHeight;
  stage.width = Math.round(W * DPR);
  stage.height = Math.round(H * DPR);
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  groundTop = H * 0.40;
  groundBottom = H * 0.89;
  UNIT = clamp(Math.min(W / 1280, H / 780), 0.62, 1.3);
  Scenery.build();
  for (const p of world.pigs) {
    const pad = p.edgePad();
    p.x = clamp(p.x, pad, W - pad);
    p.y = clamp(p.y, groundTop + 14, groundBottom);
  }
}

/* ------------------------------ 主循环 ------------------------------ */
// 猪之间的软性避让，避免叠成一团
function separatePigs() {
  const pigs = world.pigs;
  for (let i = 0; i < pigs.length; i++) {
    const a = pigs[i];
    if (a.held || a.state === 'eat' || a.state === 'sleep') continue;
    for (let j = i + 1; j < pigs.length; j++) {
      const b = pigs[j];
      if (b.held || b.state === 'eat' || b.state === 'sleep') continue;
      const dx = b.x - a.x;
      const dy = (b.y - a.y) * 1.7;
      const d = Math.hypot(dx, dy);
      const minD = (a.size() + b.size()) * 0.34;
      if (d > 0.6 && d < minD) {
        const push = ((minD - d) / d) * 0.5;
        a.x -= dx * push * 0.5; a.y -= dy * push * 0.22;
        b.x += dx * push * 0.5; b.y += dy * push * 0.22;
      }
    }
    const padA = a.edgePad();
    a.x = clamp(a.x, padA, W - padA);
    a.y = clamp(a.y, groundTop + 14, groundBottom);
  }
}

let lastT = 0;
function loop(now) {
  const dt = Math.min(0.05, Math.max(0.0005, (now - lastT) / 1000));
  lastT = now;
  world.time += dt;

  // 更新
  for (const f of world.foods) f.update(dt);
  for (const p of world.pigs) p.update(dt);
  separatePigs();
  FX.update(dt);

  // 清理：被吃光或过量的食物
  if (world.foods.length) {
    world.foods = world.foods.filter((f) => !f.eaten);
    if (world.foods.length > 48) world.foods.splice(0, world.foods.length - 48);
  }

  // 绘制
  ctx.clearRect(0, 0, W, H);
  if (Scenery.bg) ctx.drawImage(Scenery.bg, 0, 0, W, H);
  Scenery.drawClouds(ctx, dt);

  const ents = world.foods.concat(world.pigs);
  // 食物永远画在猪上面，否则被夹在两只猪中间时完全看不见
  // （排序是从远到近依次绘制，排到最后的才在最上层，所以食物给一个大值）
  const zOf = (e) => (e.isFood ? 1e6 + e.y : e.y + (e.held ? 9999 : 0));
  ents.sort((a, b) => zOf(a) - zOf(b));
  for (const e of ents) e.draw(ctx);

  FX.draw(ctx);

  // 统计刷新
  statTimer += dt;
  if (statTimer > 0.4) { statTimer = 0; refreshStats(); }

  requestAnimationFrame(loop);
}

/* ------------------------------ 启动 ------------------------------ */
async function boot() {
  resize();
  buildMoveGrid();
  refreshStats();

  window.addEventListener('resize', () => {
    clearTimeout(window.__rz);
    window.__rz = setTimeout(resize, 120);
  });

  try {
    await Atlas.build((p) => { el.loadBar.style.width = `${Math.round(p * 100)}%`; });
  } catch (err) {
    console.error(err);
    toast('动画加载失败，但牧场还能玩');
  }

  addPig(W * 0.20, groundBottom - 20);
  addPig(W * 0.40, groundTop + (groundBottom - groundTop) * 0.42);
  addPig(W * 0.62, groundBottom - 60);
  addPig(W * 0.82, groundTop + (groundBottom - groundTop) * 0.55);

  el.loader.classList.add('hidden');
  setTimeout(() => el.loader.remove(), 700);

  lastT = performance.now();
  requestAnimationFrame(loop);

  // 调试接口
  window.__PIG = { world, Atlas, addPig, FX, perform };

  setTimeout(() => toast('点草地投喂 · 拖小猪可以把它拎起来'), 900);
}

boot();
})();
