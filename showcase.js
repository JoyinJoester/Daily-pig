/* ==========================================================================
   Noto 小猪动作实验室 · Pig Lab
   同一个 Noto Emoji (1f416) Lottie 素材，预渲染成图集后，
   用一套「参数化姿态」把动作一个个演出来，外加一个双猪对战模式。
   ========================================================================== */
(() => {
'use strict';

/* ------------------------------ 工具 ------------------------------ */
const TAU = Math.PI * 2;
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[(Math.random() * arr.length) | 0];
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const damp = (a, b, rate, dt) => lerp(a, b, 1 - Math.exp(-rate * dt));
const sign = (v) => (v < 0 ? -1 : 1);
const seeded = (s) => () => (s = (s * 16807) % 2147483647) / 2147483647;
const easeOut = (t) => 1 - Math.pow(1 - t, 3);
const easeIn = (t) => t * t * t;
const easeOutBack = (t) => 1 + 2.2 * Math.pow(t - 1, 3) + 1.2 * Math.pow(t - 1, 2);
const rgba = (hex, a) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};

/* ------------------------------ 常量 ------------------------------ */
const FRAMES = 16, COLS = 8, ROWS = 2, FCELL = 320;
const PLAY_FPS = 9;
const ANCHOR_Y = 0.9414;
const ART_TOP = 0.642;             // 猪本体在格子里的顶部（实测，用于气泡定位）
const PIG_BASE = 205;

// 😡 表情（Noto 1f621）图集：32 帧，8 列
const EMOJI_FRAMES = 32, EMOJI_COLS = 8, EMOJI_CELL = 192;
const EMOJI_FPS = 11;

const stage = document.getElementById('stage');
const ctx = stage.getContext('2d');
let W = 0, H = 0, DPR = 1, UNIT = 1;
let groundTop = 0, floorY = 0;

const view = { mode: 'gallery', time: 0, sound: true, shake: 0 };

/* ------------------------------ 音效 ------------------------------ */
const Sfx = {
  ac: null,
  init() {
    if (this.ac) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (AC) this.ac = new AC();
  },
  ok() {
    if (!view.sound || !this.ac) return false;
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
      g.gain.linearRampToValueAtTime(0.12, st + 0.02);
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
    g.gain.setValueAtTime(0.06, t0);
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
    g.gain.setValueAtTime(0.15, t0);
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
      g.gain.linearRampToValueAtTime(0.085, st + 0.015);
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
    g.gain.setValueAtTime(0.08, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.12);
    o.connect(g); g.connect(ac.destination);
    o.start(t0); o.stop(t0 + 0.14);
  },
  // 撞击：低频闷响 + 一点噪声
  thud() {
    if (!this.ok()) return;
    const ac = this.ac, t0 = ac.currentTime;
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(120, t0);
    o.frequency.exponentialRampToValueAtTime(38, t0 + 0.18);
    g.gain.setValueAtTime(0.28, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.22);
    o.connect(g); g.connect(ac.destination);
    o.start(t0); o.stop(t0 + 0.24);

    const len = Math.floor(ac.sampleRate * 0.09);
    const buf = ac.createBuffer(1, len, ac.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 2;
    const src = ac.createBufferSource(), ng = ac.createGain(), nf = ac.createBiquadFilter();
    src.buffer = buf; nf.type = 'lowpass'; nf.frequency.value = 1800;
    ng.gain.value = 0.16;
    src.connect(nf); nf.connect(ng); ng.connect(ac.destination);
    src.start(t0);
  },
  // 冲撞前的蓄力
  charge() {
    if (!this.ok()) return;
    const ac = this.ac, t0 = ac.currentTime;
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(180, t0);
    o.frequency.linearRampToValueAtTime(420, t0 + 0.4);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(0.05, t0 + 0.12);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.45);
    o.connect(g); g.connect(ac.destination);
    o.start(t0); o.stop(t0 + 0.46);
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
      anim.goToAndStop((i * Math.min(total, FRAMES)) / FRAMES, true);
      const col = i % COLS, row = (i / COLS) | 0;
      g.drawImage(cv, 0, 0, cv.width, cv.height, col * FCELL, row * FCELL, FCELL, FCELL);
      onProgress((i + 1) / FRAMES);
      await new Promise((r) => setTimeout(r, 0));
    }

    anim.destroy();
    host.remove();

    // 再烘一份纯红版本：用来做「憋红了」的染色（multiply 只作用在猪身上）
    const red = document.createElement('canvas');
    red.width = atlas.width;
    red.height = atlas.height;
    const rg = red.getContext('2d');
    rg.drawImage(atlas, 0, 0);
    rg.globalCompositeOperation = 'source-atop';
    rg.fillStyle = '#e8402f';
    rg.fillRect(0, 0, red.width, red.height);

    this.canvas = atlas;
    this.red = red;
    this.ready = true;
  },
};

/* ------------------------------ 表情图集（😡） ------------------------------ */
const EmojiAtlas = {
  canvas: null, ready: false, pad: 0,
  frame(i) {
    const c = ((i % EMOJI_FRAMES) + EMOJI_FRAMES) % EMOJI_FRAMES;
    return { sx: (c % EMOJI_COLS) * EMOJI_CELL, sy: ((c / EMOJI_COLS) | 0) * EMOJI_CELL };
  },
  async build() {
    if (!window.NOTO_ANGRY_LOTTIE) return;
    const host = document.createElement('div');
    host.style.cssText = 'position:fixed;left:-6000px;top:0;width:512px;height:512px;';
    document.body.appendChild(host);

    const anim = lottie.loadAnimation({
      container: host,
      renderer: 'canvas',
      loop: false,
      autoplay: false,
      animationData: window.NOTO_ANGRY_LOTTIE,
      rendererSettings: { clearCanvas: true, preserveAspectRatio: 'xMidYMid meet' },
    });

    await new Promise((res) => {
      if (anim.isLoaded) return res();
      anim.addEventListener('DOMLoaded', res);
      setTimeout(res, 6000);
    });

    anim.setSubframe(false);
    const cv = host.querySelector('canvas');
    const total = anim.totalFrames || 180;

    const atlas = document.createElement('canvas');
    atlas.width = EMOJI_COLS * EMOJI_CELL;
    atlas.height = Math.ceil(EMOJI_FRAMES / EMOJI_COLS) * EMOJI_CELL;
    const g = atlas.getContext('2d');

    for (let i = 0; i < EMOJI_FRAMES; i++) {
      anim.goToAndStop((i * total) / EMOJI_FRAMES, true);
      const col = i % EMOJI_COLS, row = (i / EMOJI_COLS) | 0;
      g.drawImage(cv, 0, 0, cv.width, cv.height,
        col * EMOJI_CELL, row * EMOJI_CELL, EMOJI_CELL, EMOJI_CELL);
      await new Promise((r) => setTimeout(r, 0));
    }

    // 量一下实际画到的范围，气泡里就能贴边摆正
    const px = g.getImageData(0, 0, atlas.width, atlas.height).data;
    let x0 = EMOJI_CELL, x1 = 0, y0 = EMOJI_CELL, y1 = 0;
    for (let y = 0; y < EMOJI_CELL; y++) {
      for (let x = 0; x < EMOJI_CELL; x++) {
        if (px[(y * atlas.width + x) * 4 + 3] > 8) {
          if (x < x0) x0 = x; if (x > x1) x1 = x;
          if (y < y0) y0 = y; if (y > y1) y1 = y;
        }
      }
    }
    this.pad = {
      x: x0 / EMOJI_CELL, y: y0 / EMOJI_CELL,
      w: (x1 - x0 + 1) / EMOJI_CELL, h: (y1 - y0 + 1) / EMOJI_CELL,
    };

    anim.destroy();
    host.remove();
    this.canvas = atlas;
    this.ready = true;
  },
};

/* ------------------------------ 粒子 ------------------------------ */
const FX = {
  list: [],
  add(o) {
    if (this.list.length > 420) this.list.shift();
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
  clear() { this.list.length = 0; },
  draw(g) {
    for (const p of this.list) {
      const k = p.t / p.life;
      const a = p.alpha * (1 - k * k);
      if (a <= 0.01) continue;
      g.save();
      g.globalAlpha = a;
      g.translate(p.x, p.y);
      if (p.kind !== 'text') g.rotate(p.rot);
      const s = p.size * (p.grow ? 1 + k * p.grow : 1);
      switch (p.kind) {
        case 'dust':
          g.fillStyle = p.color;
          g.beginPath(); g.arc(0, 0, s, 0, TAU); g.fill();
          break;
        case 'heart':
          g.fillStyle = p.color; heartPath(g, s); break;
        case 'star':
          g.fillStyle = p.color; starPath(g, s, 4, 0.34); break;
        case 'sparkle':
          g.fillStyle = p.color; starPath(g, s, 4, 0.18); break;
        case 'confetti':
          g.fillStyle = p.color;
          g.fillRect(-s * 0.5, -s * 0.28, s, s * 0.56);
          break;
        case 'text':
          g.font = `800 ${p.size}px "PingFang SC","Microsoft YaHei",system-ui,sans-serif`;
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          g.lineJoin = 'round';
          g.lineWidth = Math.max(2, p.size * 0.22);
          g.strokeStyle = 'rgba(255,255,255,.96)';
          g.strokeText(p.text, 0, 0);
          g.fillStyle = p.color;
          g.fillText(p.text, 0, 0);
          break;
        case 'ring':
          g.strokeStyle = p.color;
          g.lineWidth = Math.max(1, 3 * (1 - k));
          g.beginPath(); g.arc(0, 0, s * (0.4 + k * 1.7), 0, TAU); g.stroke();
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

const fxDust = (x, y, k = 1) => {
  for (let i = 0; i < 3; i++) {
    FX.add({
      kind: 'dust', x: x + rand(-8, 8), y: y - rand(0, 4),
      vx: rand(-38, 38), vy: rand(-42, -8), g: 120,
      life: rand(0.35, 0.6), size: rand(2.4, 4.6) * k,
      color: 'rgba(226,214,186,.85)', grow: 1.2,
    });
  }
};
const fxHearts = (x, y, n = 3, k = 1) => {
  for (let i = 0; i < n; i++) {
    FX.add({
      kind: 'heart', x: x + rand(-16, 16) * k, y: y + rand(-8, 4),
      vx: rand(-26, 26), vy: rand(-72, -38), g: 40,
      life: rand(0.8, 1.3), size: rand(4, 8) * k,
      color: pick(['#ff6f9c', '#ff93b6', '#ffb3cd']),
    });
  }
};
const fxSparkle = (x, y, n = 4) => {
  for (let i = 0; i < n; i++) {
    FX.add({
      kind: 'sparkle', x: x + rand(-22, 22), y: y + rand(-24, 6),
      vx: rand(-20, 20), vy: rand(-46, -14), g: 20,
      life: rand(0.5, 0.9), size: rand(3, 7),
      color: pick(['#ffe58a', '#fff6c9', '#ffd76e']),
    });
  }
};
const fxText = (x, y, text, color = '#ef4d84', size = 22) => {
  FX.add({ kind: 'text', x, y, vy: -34, g: -8, life: 1.05, text, color, size, spin: 0 });
};
const fxRing = (x, y, color = 'rgba(255,255,255,.9)', size = 34) => {
  FX.add({ kind: 'ring', x, y, life: 0.45, size, color, spin: 0 });
};

/* ------------------------------ 场景 ------------------------------ */
const Scenery = {
  bg: null, clouds: [],
  build() {
    const c = document.createElement('canvas');
    c.width = Math.max(1, W * DPR);
    c.height = Math.max(1, H * DPR);
    const g = c.getContext('2d');
    g.setTransform(DPR, 0, 0, DPR, 0, 0);
    const horizon = groundTop;

    const sky = g.createLinearGradient(0, 0, 0, horizon + 60);
    sky.addColorStop(0, '#c6e7fb');
    sky.addColorStop(0.55, '#dcf1fd');
    sky.addColorStop(1, '#f1fbff');
    g.fillStyle = sky;
    g.fillRect(0, 0, W, horizon + 80);

    const sx = W * 0.84, sy = H * 0.15, sr = Math.min(W, H) * 0.045;
    const glow = g.createRadialGradient(sx, sy, sr * 0.5, sx, sy, sr * 5);
    glow.addColorStop(0, 'rgba(255,231,150,.55)');
    glow.addColorStop(1, 'rgba(255,231,150,0)');
    g.fillStyle = glow;
    g.beginPath(); g.arc(sx, sy, sr * 5, 0, TAU); g.fill();
    g.fillStyle = '#ffe28a';
    g.beginPath(); g.arc(sx, sy, sr, 0, TAU); g.fill();

    this.hill(g, horizon - 4, H * 0.10, '#cfe6c8', 12, 0.0035);
    this.hill(g, horizon + 2, H * 0.075, '#bcdcaa', 41, 0.0052);

    const grass = g.createLinearGradient(0, horizon - 10, 0, H);
    grass.addColorStop(0, '#b7e08c');
    grass.addColorStop(0.22, '#a5d977');
    grass.addColorStop(1, '#8ecb5d');
    g.fillStyle = grass;
    g.fillRect(0, horizon - 10, W, H - horizon + 10);

    const rnd = seeded(7);
    for (let i = 0; i < 5; i++) {
      const y = horizon + (H - horizon) * (0.15 + i * 0.19);
      g.fillStyle = i % 2 ? 'rgba(255,255,255,.055)' : 'rgba(90,140,50,.045)';
      g.beginPath();
      g.ellipse(W * (0.2 + rnd() * 0.6), y, W * 0.6, (H - horizon) * 0.075, 0, 0, TAU);
      g.fill();
    }

    this.fence(g, horizon + (H - horizon) * 0.06, W);
    this.tree(g, W * 0.10, horizon + 6, H * 0.085);
    this.tree(g, W * 0.93, horizon + 2, H * 0.065);
    this.tree(g, W * 0.05, horizon + (H - horizon) * 0.17, H * 0.11);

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
      g.fillStyle = petals[(r2() * petals.length) | 0];
      for (let p = 0; p < 5; p++) {
        const a = (p / 5) * TAU + r2();
        g.beginPath();
        g.arc(x + Math.cos(a) * s * 0.9, y + Math.sin(a) * s * 0.9, s * 0.75, 0, TAU);
        g.fill();
      }
      g.fillStyle = '#f7c948';
      g.beginPath(); g.arc(x, y, s * 0.55, 0, TAU); g.fill();
    }

    const vg = g.createLinearGradient(0, H * 0.78, 0, H);
    vg.addColorStop(0, 'rgba(70,120,40,0)');
    vg.addColorStop(1, 'rgba(60,110,35,.16)');
    g.fillStyle = vg;
    g.fillRect(0, H * 0.78, W, H * 0.22);

    this.bg = c;

    this.clouds = [];
    for (let i = 0; i < 5; i++) {
      this.clouds.push({
        x: rand(-100, W + 100),
        y: rand(H * 0.06, Math.max(40, groundTop * 0.62)),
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
      const sc = 0.75 + (x / w) * 0.02;
      g.fillStyle = '#f0e0c8';
      g.strokeStyle = 'rgba(150,120,80,.35)';
      g.lineWidth = 1.4;
      const h = postH * sc;
      g.beginPath();
      g.roundRect ? g.roundRect(x, y - h, 9 * sc, h, 3) : g.rect(x, y - h, 9 * sc, h);
      g.fill(); g.stroke();
    }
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

/* ------------------------------ 演员 ------------------------------ */
class Actor {
  constructor(opts = {}) {
    this.x = 0; this.y = 0;
    this.ox = 0; this.oy = 0;
    this.lift = 0; this.rot = 0;
    this.sx = 1; this.sy = 1;
    this.facing = -1;          // -1 朝左，1 朝右
    this.flipMul = 1;          // 额外镜像系数（转圈时用来做绕 Y 轴翻转）
    this.base = 1;
    this.grow = 1;
    this.alpha = 1;
    this.tilt = 0;             // 倾斜（不影响碰撞判定）
    this.tint = 0;             // 0→1，越红越生气
    this.brow = 0;             // 0→1，\ / 眉毛画出来的比例
    this.expr = null;          // 表情 key（见 FACES），null = 用原装脸
    this.exprK = 1;            // 表情出现进度 0→1
    this.st = 0;
    this.step = 0;
    this.phase = rand(0, FRAMES);
    this.f = {};
    this.tag = opts.tag || null;
    this.tagColor = opts.tagColor || '#ef4d84';
    this.ring = opts.ring || null;
    this.travel = 0;
  }

  reset() {
    this.ox = 0; this.oy = 0;
    this.lift = 0; this.rot = 0;
    this.sx = 1; this.sy = 1;
    this.grow = 1;
    this.alpha = 1;
    this.tilt = 0;
    this.tint = 0;
    this.brow = 0;
    this.expr = null;
    this.exprK = 1;
    this.flipMul = 1;
    this.st = 0;
    this.step = 0;
    this.f = {};
    this.facing = -1;
    // 注意：travel（左右活动半径）属于「场景参数」而不是「姿态参数」，
    // 不能在这里清零——清零后 walk/run/roll 每帧都会判定越界并翻转朝向，
    // 猪会以 60fps 在左右两个朝向之间闪，看起来就像有两只猪。
  }

  resetPose() {
    this.lift = 0; this.rot = 0;
    this.sx = 1; this.sy = 1;
    this.oy = 0; this.grow = 1;
    this.alpha = 1; this.tilt = 0;
    this.tint = 0; this.brow = 0;
    this.expr = null; this.exprK = 1;
    this.flipMul = 1;
  }

  depth() {
    const t = clamp((this.y - groundTop) / Math.max(1, floorY - groundTop), 0, 1);
    return 0.78 + t * 0.3;
  }
  size() { return PIG_BASE * this.depth() * this.base * this.grow * UNIT; }

  // 嘴部在世界坐标里的位置（用于食物、心的落点）
  mouth() {
    const s = this.size();
    return { x: this.x + this.ox + this.facing * s * 0.3, y: this.y + this.oy - this.lift - s * 0.4 };
  }
  head() {
    const s = this.size();
    return { x: this.x + this.ox + this.facing * s * 0.08, y: this.y + this.oy - this.lift - s * 0.82 };
  }
  // 猪本体轮廓的顶端（气泡从这里往上长）
  top() {
    return this.y + this.oy - this.lift - this.size() * ART_TOP;
  }
  cx() { return this.x + this.ox; }

  draw(g) {
    const s = this.size();
    const px = this.x + this.ox;
    const py = this.y + this.oy - this.lift;

    // 战斗时的阵营色地光
    if (this.ring) {
      const cx = this.x + this.ox, cy = this.y + this.oy;
      const grd = g.createRadialGradient(cx, cy, 2, cx, cy, s * 0.55);
      grd.addColorStop(0, rgba(this.ring, 0.34));
      grd.addColorStop(0.55, rgba(this.ring, 0.12));
      grd.addColorStop(1, rgba(this.ring, 0));
      g.save();
      g.fillStyle = grd;
      g.beginPath();
      g.ellipse(cx, cy, s * 0.55, s * 0.19, 0, 0, TAU);
      g.fill();
      g.restore();
    }

    // 影子
    g.save();
    const k = clamp(1 - this.lift / 260, 0.3, 1);
    g.globalAlpha = 0.16 * k * this.alpha;
    g.fillStyle = '#33531f';
    g.beginPath();
    g.ellipse(this.x + this.ox, this.y + this.oy + 2,
      s * 0.30 * k * (0.6 + 0.4 * Math.abs(this.sx)), s * 0.085 * k, 0, 0, TAU);
    g.fill();
    g.restore();

    if (!Atlas.ready) return;

    // 往返播放（0→15→0），这样没有循环接缝。
    // 折成三角形后再夹紧：老写法 `floor(cycle - tt - 1)` 在 tt 落进 (31,32) 时会算出 -1，
    // 猪照常画（Atlas.frame 取模成第 15 格，正好是往下蹲的那一格），
    // 表情层却按 -1 查不到数据、退回默认坐标，于是遮罩没跟着蹲下去，露出一截黑眼珠。
    const cycle = FRAMES * 2;
    const tt = (view.time * PLAY_FPS + this.phase) % cycle;
    const u = tt < FRAMES ? tt : cycle - tt;      // 0→16→0
    const idx = Math.min(FRAMES - 1, Math.max(0, Math.floor(u)));
    const f = Atlas.frame(idx);

    g.save();
    g.globalAlpha = this.alpha;
    g.translate(px, py);
    const pivotY = -s * 0.40;
    g.translate(0, pivotY);
    g.rotate(((this.rot + this.tilt) * Math.PI) / 180);
    g.translate(0, -pivotY);
    g.scale(-this.facing * this.flipMul * this.sx, this.sy);
    g.drawImage(Atlas.canvas, f.sx, f.sy, FCELL, FCELL, -s * 0.5, -s * ANCHOR_Y, s, s);

    // 憋红：把纯红版本用 multiply 叠上去，只吃猪的像素，背景不受影响
    if (this.tint > 0.01 && Atlas.red) {
      g.globalCompositeOperation = 'multiply';
      g.globalAlpha = this.alpha * clamp(this.tint, 0, 1) * 0.88;
      g.drawImage(Atlas.red, f.sx, f.sy, FCELL, FCELL, -s * 0.5, -s * ANCHOR_Y, s, s);
      g.globalCompositeOperation = 'source-over';
      g.globalAlpha = this.alpha;
    }

    // 表情层：眉毛 / 眼睛 / 腮红都画在猪自己的局部坐标里，跟着挤压、翻转一起变形
    if (this.expr && this.expr !== 'none') {
      drawFace(g, s, this.expr, this.exprK == null ? 1 : this.exprK, this.st, idx);
    } else if (this.brow > 0.01) {
      // 25 号「生气」动作自己带的一套：进度直接吃 brow
      drawFace(g, s, 'angry', clamp(this.brow, 0, 1), this.st, idx);
    }
    g.restore();

    if (this.tag) this.drawTag(g, s);
  }

  // 战斗时头顶的悬浮名牌：白色胶囊 + 描边 + 小尾巴
  drawTag(g, s) {
    const hx = this.cx();
    const hy = this.y + this.oy - this.lift - s * 0.78;
    const fs = Math.max(11, s * 0.072);
    g.save();
    g.font = `800 ${fs}px "PingFang SC","Microsoft YaHei",system-ui,sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const tw = g.measureText(this.tag).width;
    const w = tw + fs * 2.1;
    const h = fs * 1.75;
    const x = hx - w / 2, y = hy - h / 2;

    g.shadowColor = 'rgba(40,70,40,.18)';
    g.shadowBlur = 8;
    g.shadowOffsetY = 2;
    g.fillStyle = 'rgba(255,255,255,.94)';
    g.beginPath();
    if (g.roundRect) g.roundRect(x, y, w, h, h / 2);
    else g.rect(x, y, w, h);
    g.fill();
    g.shadowColor = 'transparent';
    g.shadowBlur = 0;
    g.shadowOffsetY = 0;

    g.strokeStyle = this.tagColor;
    g.lineWidth = Math.max(1.4, s * 0.012);
    g.stroke();

    // 下方小尖角
    g.fillStyle = 'rgba(255,255,255,.94)';
    g.beginPath();
    g.moveTo(hx - fs * 0.34, y + h - 1);
    g.lineTo(hx + fs * 0.34, y + h - 1);
    g.lineTo(hx, y + h + fs * 0.42);
    g.closePath();
    g.fill();

    g.fillStyle = this.tagColor;
    g.fillText(this.tag, hx, y + h / 2);
    g.restore();
  }
}

/* ------------------------------ 生气对话框 ------------------------------ */
/* 白泡 + 尾巴 + 里面那个会动的 Noto 😡（1f621 的 Lottie 逐帧烘的图集） */
function drawAngryBubble(g, p, t) {
  if (!EmojiAtlas.ready) return;
  const DUR = 4.8, IN = 1.98, OUT = 4.22;
  const tt = t * DUR;
  if (tt < IN || tt > OUT + 0.34) return;

  const open = clamp((tt - IN) / 0.20, 0, 1);
  const close = clamp((tt - OUT) / 0.30, 0, 1);
  const k = easeOutBack(open) * (1 - easeIn(close));
  if (k <= 0.01) return;

  const s = p.size();
  const b = s * 0.66;
  const h = b * 0.94;
  const cx = p.cx() + p.facing * s * 0.24;
  // 让尾巴尖正好落在头顶上方一点，泡身整个浮在空中
  const cy = p.top() - h * 0.86 + Math.sin(tt * 3.4) * 2.4;

  g.save();
  g.globalAlpha = p.alpha * clamp(1 - close * 1.15, 0, 1);
  g.translate(cx, cy);
  g.rotate((1 - open) * -0.18 + Math.sin(tt * 2.7) * 0.03);
  g.scale(k, k);

  const border = 'rgba(226,84,78,.9)';
  const lw = Math.max(2, s * 0.016);
  const tipX = p.facing * b * 0.06;
  const tipY = h * 0.5 + h * 0.30;

  // 尾巴：先填白，再描两条侧边，最后泡身盖住接缝
  g.fillStyle = '#fffdfa';
  g.beginPath();
  g.moveTo(tipX - b * 0.16, h * 0.5 - 6);
  g.lineTo(tipX + b * 0.17, h * 0.5 - 6);
  g.lineTo(tipX + p.facing * b * 0.09, tipY);
  g.closePath();
  g.fill();

  g.strokeStyle = border;
  g.lineWidth = lw;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(tipX - b * 0.16, h * 0.5 - 3);
  g.lineTo(tipX + p.facing * b * 0.09, tipY);
  g.lineTo(tipX + b * 0.17, h * 0.5 - 3);
  g.stroke();

  // 泡身
  const rr = h * 0.34;
  g.shadowColor = 'rgba(120,50,30,.20)';
  g.shadowBlur = s * 0.075;
  g.shadowOffsetY = s * 0.018;
  g.fillStyle = '#fffdfa';
  g.beginPath();
  if (g.roundRect) g.roundRect(-b / 2, -h / 2, b, h, rr);
  else g.rect(-b / 2, -h / 2, b, h);
  g.fill();
  g.shadowColor = 'transparent';
  g.shadowBlur = 0;
  g.shadowOffsetY = 0;
  g.strokeStyle = border;
  g.lineWidth = lw;
  g.stroke();

  // 表情：按实测的内容范围贴边摆正
  const pd = EmojiAtlas.pad && EmojiAtlas.pad.w > 0.2
    ? EmojiAtlas.pad : { x: 0, y: 0, w: 1, h: 1 };
  const es = (b * 0.62) / pd.w;
  const ex = -(pd.x + pd.w / 2) * es;
  const ey = -h * 0.045 - (pd.y + pd.h / 2) * es;
  const ef = EmojiAtlas.frame(Math.floor(view.time * EMOJI_FPS));
  g.drawImage(EmojiAtlas.canvas, ef.sx, ef.sy, EMOJI_CELL, EMOJI_CELL, ex, ey, es, es);

  g.restore();
}

/* ------------------------------ 表情层 ------------------------------ */
/* 猪脸很小（眼珠直径不到 10px），做不了复杂五官，所以表情靠四样东西叠加：
   ① 眉毛  ② 眼睛（先用肤色盖掉原来的黑眼珠，再重画）  ③ 腮红  ④ 小道具（汗滴/眼泪/蚊香圈）
   全部画在演员的局部坐标系里：单位是 s，原点在脚底中心，y 向上为负。
   F = 靠脸那一侧的眼睛（前眼），B = 后面那只。镜像翻转时整层会跟着翻，不用特殊处理。 */

const FACE = {
  key: 'none',
  t: 0,
  eyes: { f: { x: -0.297, y: -0.414 }, b: { x: -0.082, y: -0.376 } },
  eyeR: 0.028,          // 眼珠半径（相对 s）
  cover: 0.042,         // 盖住原眼珠的半径
  skin: { f: '#f6c7c0', b: '#f6c7c0' },
  measured: false,

  set(key) {
    if (this.key === key) return;
    this.key = key;
    this.t = 0;
  },

  /* 从图集里量出眼睛的真实位置、眼珠半径、脸部肤色，还有每一帧的位移。
     猪一直在一呼一吸地动，眼珠会跟着上下飘几像素；位置写死的话表情层
     就会和原装眼珠错开，盖不干净就露出一弯黑边（看起来像半只眼睛）。 */
  measure() {
    if (this.measured || !Atlas.ready) return;
    this.measured = true;
    const N = FCELL;
    const ctx = Atlas.canvas.getContext('2d', { willReadFrequently: true });
    const dark = new Uint8Array(N * N);
    const seen = new Uint8Array(N * N);

    // 某一帧里两只黑眼珠的局部坐标
    const eyesIn = (i) => {
      const f = Atlas.frame(i);
      let px;
      try { px = ctx.getImageData(f.sx, f.sy, N, N).data; } catch (e) { return null; }
      dark.fill(0); seen.fill(0);
      for (let k = 0; k < N * N; k++) {
        if (px[k * 4 + 3] > 160 && px[k * 4] + px[k * 4 + 1] + px[k * 4 + 2] < 290) dark[k] = 1;
      }
      const st = [], blobs = [];
      for (let k = 0; k < N * N; k++) {
        if (!dark[k] || seen[k]) continue;
        st.length = 0; st.push(k); seen[k] = 1;
        let n = 0, sx = 0, sy = 0;
        while (st.length) {
          const p = st.pop(), x = p % N, y = (p / N) | 0;
          n++; sx += x; sy += y;
          if (x > 0 && dark[p - 1] && !seen[p - 1]) { seen[p - 1] = 1; st.push(p - 1); }
          if (x < N - 1 && dark[p + 1] && !seen[p + 1]) { seen[p + 1] = 1; st.push(p + 1); }
          if (y > 0 && dark[p - N] && !seen[p - N]) { seen[p - N] = 1; st.push(p - N); }
          if (y < N - 1 && dark[p + N] && !seen[p + N]) { seen[p + N] = 1; st.push(p + N); }
        }
        if (n > 60 && n < 2000) blobs.push({ n, x: sx / n / N - 0.5, y: sy / n / N - ANCHOR_Y });
      }
      const eyes = blobs
        .filter((b) => b.y > -0.64 && b.y < -0.26 && b.x > -0.48 && b.x < 0.14)
        .sort((a, b) => b.n - a.n).slice(0, 2).sort((a, b) => a.x - b.x);
      return { eyes, px };
    };

    const f0 = eyesIn(0);
    if (!f0 || f0.eyes.length < 2) return;
    this.eyes.f = { x: f0.eyes[0].x, y: f0.eyes[0].y };
    this.eyes.b = { x: f0.eyes[1].x, y: f0.eyes[1].y };
    const r0 = Math.sqrt(f0.eyes[0].n / Math.PI) / N;
    if (r0 > 0.012 && r0 < 0.06) this.eyeR = r0;
    this.cover = Math.max(0.042, this.eyeR * 1.85);

    /* 逐帧存两只眼睛各自的真实位置。
       之前只存「两眼中点相对第 0 帧挪了多少」，整层一起平移——猪偶尔往下一蹲时，
       头不只是整体下沉，还会缩一点、歪一点，两只眼睛挪的量并不相等，
       用中点去补就会有一只盖偏，露出一弯黑边（看起来像原来的眼睛还在）。
       所以这里改成每帧每只眼睛各量各的，画的时候直接按当帧坐标盖。 */
    const base = { f: this.eyes.f, b: this.eyes.b };
    const pairOf = (r) => (r && r.eyes.length === 2
      ? { f: { x: r.eyes[0].x, y: r.eyes[0].y }, b: { x: r.eyes[1].x, y: r.eyes[1].y } }
      : null);

    // 误检排除：两眼间距、两眼中点都应该和基准帧接近，差太多说明把鼻孔之类当成了眼睛
    const sep0 = base.b.x - base.f.x;
    const midx0 = (base.f.x + base.b.x) / 2, midy0 = (base.f.y + base.b.y) / 2;
    const sane = (a) => {
      if (!a) return false;
      const sep = a.b.x - a.f.x;
      const mx = (a.f.x + a.b.x) / 2, my = (a.f.y + a.b.y) / 2;
      return Math.abs(sep - sep0) < 0.07 &&
        Math.abs(mx - midx0) < 0.12 && Math.abs(my - midy0) < 0.18;
    };

    const raw = [];
    for (let i = 0; i < FRAMES; i++) {
      const a = pairOf(i === 0 ? f0 : eyesIn(i));
      raw[i] = sane(a) ? a : null;
    }

    // 量失败的帧：按前后最近的有效帧线性补，避免那一帧表情突然错位
    const at = raw.slice();
    for (let i = 0; i < FRAMES; i++) {
      if (at[i]) continue;
      let pv = -1, nv = -1;
      for (let j = i - 1; j >= 0; j--) if (at[j]) { pv = j; break; }
      for (let j = i + 1; j < FRAMES; j++) if (at[j]) { nv = j; break; }
      if (pv < 0 && nv < 0) { at[i] = base; continue; }
      if (pv < 0) { at[i] = at[nv]; continue; }
      if (nv < 0) { at[i] = at[pv]; continue; }
      const u = (i - pv) / (nv - pv);
      const mix = (k) => ({
        x: lerp(at[pv][k].x, at[nv][k].x, u),
        y: lerp(at[pv][k].y, at[nv][k].y, u),
      });
      at[i] = { f: mix('f'), b: mix('b') };
    }
    this.at = at;

    // 肤色：眼睛上方那片额头里出现次数最多的颜色
    // （取平均会被洋红色耳朵卷和深色描边带偏，盖出来的补丁就偏色）
    const px = f0.px;
    const skinOf = (e) => {
      const hist = new Map();
      const x0 = Math.max(0, Math.round((e.x - 0.10 + 0.5) * N));
      const x1 = Math.min(N, Math.round((e.x + 0.10 + 0.5) * N));
      const y0 = Math.max(0, Math.round((e.y - 0.17 + ANCHOR_Y) * N));
      const y1 = Math.min(N, Math.round((e.y + 0.01 + ANCHOR_Y) * N));
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const i = (y * N + x) * 4;
          if (px[i + 3] < 200) continue;
          const r = px[i], gg = px[i + 1], b = px[i + 2];
          if (r + gg + b < 340) continue;            // 描边、暗部
          if (r - gg > 90 || gg - b > 75) continue;  // 洋红色的耳朵卷
          const key = ((r >> 3) << 10) | ((gg >> 3) << 5) | (b >> 3);
          const cur = hist.get(key) || { n: 0, r: 0, g: 0, b: 0 };
          cur.n++; cur.r += r; cur.g += gg; cur.b += b;
          hist.set(key, cur);
        }
      }
      let best = null;
      for (const v of hist.values()) if (!best || v.n > best.n) best = v;
      if (!best) return null;
      const h = (v) => Math.round(v / best.n).toString(16).padStart(2, '0');
      return `#${h(best.r)}${h(best.g)}${h(best.b)}`;
    };
    this.skin.f = skinOf(this.eyes.f) || this.skin.f;
    this.skin.b = skinOf(this.eyes.b) || this.skin.b;
  },
};

/* 把表情画在猪脸上。key 见 FACES；k 是 0→1 的出现进度，st 是动作内的秒数，
   fidx 是当前用的是图集第几帧（用来对齐这一帧眼珠的位置） */
function drawFace(g, s, key, k, st, fidx) {
  if (!key || key === 'none') return;
  FACE.measure();
  // 用「当帧」两只眼睛各自的真实位置，蹲下/抬头时整张脸跟着头走
  const fi = (((fidx | 0) % FRAMES) + FRAMES) % FRAMES;
  const here = (FACE.at && FACE.at[fi]) || null;
  const F = here ? here.f : FACE.eyes.f;
  const B = here ? here.b : FACE.eyes.b;
  const R = FACE.eyeR, C = FACE.cover;
  const ink = '#3b2529';
  const lw = Math.max(1.1, s * 0.020);
  const a = clamp(k, 0, 1);

  g.save();
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.strokeStyle = ink;
  g.globalAlpha = a;

  const cover = (x, y, col) => {
    g.fillStyle = col;
    g.beginPath(); g.ellipse(x * s, y * s, C * s, C * s * 0.96, 0, 0, TAU); g.fill();
  };
  const seg = (x1, y1, x2, y2, w = lw) => {
    g.lineWidth = w;
    g.beginPath(); g.moveTo(x1 * s, y1 * s); g.lineTo(x2 * s, y2 * s); g.stroke();
  };
  const arc = (x1, y1, cx, cy, x2, y2, w = lw) => {
    g.lineWidth = w;
    g.beginPath();
    g.moveTo(x1 * s, y1 * s);
    g.quadraticCurveTo(cx * s, cy * s, x2 * s, y2 * s);
    g.stroke();
  };
  const blush = (x, y, rx, ry, alpha) => {
    const grd = g.createRadialGradient(x * s, y * s, 0, x * s, y * s, rx * s);
    grd.addColorStop(0, `rgba(242,122,138,${alpha})`);
    grd.addColorStop(1, 'rgba(242,122,138,0)');
    g.fillStyle = grd;
    g.beginPath(); g.ellipse(x * s, y * s, rx * s, ry * s, 0, 0, TAU); g.fill();
  };
  const spiral = (x, y, rr) => {
    g.lineWidth = lw * 0.8;
    g.beginPath();
    const turns = 2.15, steps = 34;
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      const ang = u * turns * TAU - 0.6;
      const rad = (1 - u * 0.84) * rr;
      const px2 = x + Math.cos(ang) * rad, py2 = y + Math.sin(ang) * rad;
      if (!i) g.moveTo(px2 * s, py2 * s); else g.lineTo(px2 * s, py2 * s);
    }
    g.stroke();
  };

  switch (key) {
    // 微笑：只加两道软腮红，原装的黑眼珠留着反而更自然
    case 'smile': {
      blush(F.x - 0.012, F.y + 0.030, 0.072, 0.044, 0.34);
      blush(B.x + 0.030, B.y + 0.034, 0.080, 0.046, 0.30);
      break;
    }
    // 大笑：眼睛换成两道向上拱的弧，眉毛抬高，腮红最重
    case 'grin': {
      cover(F.x, F.y, FACE.skin.f);
      cover(B.x, B.y, FACE.skin.b);
      arc(F.x - 0.048, F.y + 0.008, F.x, F.y - 0.046, F.x + 0.048, F.y + 0.008, lw * 1.15);
      arc(B.x - 0.046, B.y + 0.008, B.x, B.y - 0.044, B.x + 0.046, B.y + 0.008, lw * 1.15);
      arc(F.x - 0.052, F.y - 0.058, F.x, F.y - 0.088, F.x + 0.048, F.y - 0.062, lw * 1.1);
      arc(B.x + 0.052, B.y - 0.056, B.x, B.y - 0.086, B.x - 0.048, B.y - 0.060, lw * 1.1);
      blush(F.x - 0.010, F.y + 0.034, 0.080, 0.048, 0.44);
      blush(B.x + 0.032, B.y + 0.038, 0.084, 0.050, 0.40);
      break;
    }
    // 惊讶：眼睛瞪成白圆圈 + 瞳孔，眉毛飞高，额头挂一滴汗
    case 'shock': {
      cover(F.x, F.y, FACE.skin.f);
      cover(B.x, B.y, FACE.skin.b);
      for (const e of [F, B]) {
        g.fillStyle = '#fffdfa';
        g.beginPath(); g.arc(e.x * s, e.y * s, C * 0.92 * s, 0, TAU); g.fill();
        g.lineWidth = lw * 0.7; g.strokeStyle = ink; g.stroke();
        g.fillStyle = ink;
        g.beginPath(); g.arc(e.x * s, (e.y - 0.004) * s, R * 0.6 * s, 0, TAU); g.fill();
      }
      g.strokeStyle = ink;
      // 汗滴
      const hx = F.x - 0.058, hy = F.y - 0.064 + Math.sin(st * 3) * 0.004;
      g.fillStyle = 'rgba(120,196,245,.92)';
      g.beginPath();
      g.moveTo(hx * s, (hy - 0.030) * s);
      g.quadraticCurveTo((hx + 0.028) * s, (hy + 0.006) * s, hx * s, (hy + 0.018) * s);
      g.quadraticCurveTo((hx - 0.028) * s, (hy + 0.006) * s, hx * s, (hy - 0.030) * s);
      g.fill();
      break;
    }
    // 难过：眉毛内高外塌，外眼角挂一滴泪往下滑
    case 'sad': {
      seg(F.x + 0.048, F.y - 0.084, F.x - 0.056, F.y - 0.046, lw * 1.3);
      seg(B.x - 0.048, B.y - 0.080, B.x + 0.056, B.y - 0.042, lw * 1.3);
      // 泪从后眼（离猪鼻远的那只）挂下来，落在脸颊上才看得见
      const fall = (st * 0.55) % 1;
      const tx = B.x + 0.006;
      const ty = B.y + 0.050 + fall * 0.15;
      g.fillStyle = `rgba(120,196,245,${0.9 - fall * 0.35})`;
      g.beginPath();
      g.moveTo(tx * s, (ty - 0.032) * s);
      g.quadraticCurveTo((tx + 0.026) * s, (ty + 0.004) * s, tx * s, (ty + 0.017) * s);
      g.quadraticCurveTo((tx - 0.026) * s, (ty + 0.004) * s, tx * s, (ty - 0.032) * s);
      g.fill();
      break;
    }
    // 生气：内端压在眼睛上、外端挑起来，从里往外一点点压下来
    case 'angry': {
      const e = 1 - Math.pow(1 - a, 2);
      seg(F.x + 0.050, F.y - 0.042,
        lerp(F.x + 0.050, F.x - 0.054, e), lerp(F.y - 0.042, F.y - 0.080, e), lw * 1.65);
      seg(B.x - 0.050, B.y - 0.040,
        lerp(B.x - 0.050, B.x + 0.054, e), lerp(B.y - 0.040, B.y - 0.076, e), lw * 1.65);
      break;
    }
    // 困倦：眼睛闭成两道往下垂的弧，还会一点点往下沉
    case 'sleepy': {
      cover(F.x, F.y, FACE.skin.f);
      cover(B.x, B.y, FACE.skin.b);
      const droop = 0.006 + Math.sin(st * 1.6) * 0.004;
      arc(F.x - 0.048, F.y - 0.012, F.x, F.y + 0.030 + droop, F.x + 0.048, F.y - 0.012, lw);
      arc(B.x - 0.046, B.y - 0.012, B.x, B.y + 0.028 + droop, B.x + 0.046, B.y - 0.012, lw);
      break;
    }
    // 晕眩：两只蚊香眼慢慢转
    case 'dizzy': {
      cover(F.x, F.y, FACE.skin.f);
      cover(B.x, B.y, FACE.skin.b);
      for (const e of [F, B]) {
        g.save();
        g.translate(e.x * s, e.y * s);
        g.rotate(st * 2.4);
        g.translate(-e.x * s, -e.y * s);
        spiral(e.x, e.y, R * 1.8);
        g.restore();
      }
      break;
    }
    default: break;
  }
  g.restore();
}

/* 可选表情一览（底部那排粉色按钮就是从这来的） */
const FACES = [
  { k: 'none', n: '原装' },
  { k: 'smile', n: '微笑' },
  { k: 'grin', n: '大笑' },
  { k: 'shock', n: '惊讶' },
  { k: 'sad', n: '难过' },
  { k: 'angry', n: '生气' },
  { k: 'sleepy', n: '困倦' },
  { k: 'dizzy', n: '晕眩' },
];

/* ------------------------------ 动作注册表 ------------------------------ */
/* pose(t, p, dt)  t: 0→1 的本轮进度；p: 演员；dt: 帧间隔
   layer(g, p, t)  可选，在演员之后画世界坐标的附加物（苹果、球、呼啦圈…）    */
const MOVES = [
  {
    k: 'idle', n: '待机', en: 'IDLE', dur: 2.4, gap: 0.2,
    desc: 'Noto 原始呼吸循环，身体轻微起伏，什么也不做。',
    pose(t, p, dt) {
      const b = Math.sin(p.st * 2.1);
      p.sx = 1 - b * 0.012;
      p.sy = 1 + b * 0.018;
    },
  },
  {
    k: 'walk', n: '散步', en: 'WALK', dur: 4, gap: 0,
    desc: '四条小短腿交替倒腾，身体一起一伏，脚下会扬起一点尘土。',
    pose(t, p, dt) {
      const sp = 108, tr = Math.max(40, p.travel);
      p.ox += p.facing * sp * dt;
      if (Math.abs(p.ox) > tr) { p.facing *= -1; p.ox = clamp(p.ox, -tr, tr); }
      p.step += dt * (sp / 22);
      const s = Math.sin(p.step * 2);
      p.lift = Math.abs(s) * 9;
      p.rot = p.facing * s * 2.6;
      p.sy = 1 + Math.cos(p.step * 4) * 0.022;
      p.sx = 1 - Math.abs(Math.cos(p.step * 4)) * 0.015;
      if (Math.random() < dt * 5) fxDust(p.cx() - p.facing * p.size() * 0.16, p.y, 0.8);
    },
  },
  {
    k: 'run', n: '狂奔', en: 'RUN', dur: 3.2, gap: 0,
    desc: '前倾、加速、四蹄翻飞，落地时会把草地踩出小土块。',
    pose(t, p, dt) {
      const sp = 300, tr = Math.max(46, p.travel) * 1.15;
      p.ox += p.facing * sp * dt;
      if (Math.abs(p.ox) > tr) { p.facing *= -1; p.ox = clamp(p.ox, -tr, tr); }
      p.step += dt * (sp / 22);
      const s = Math.sin(p.step * 2);
      p.lift = Math.abs(s) * 24;
      p.rot = p.facing * (6 + s * 5);
      p.sy = 1 + Math.cos(p.step * 4) * 0.045;
      p.sx = 1 - Math.abs(Math.cos(p.step * 4)) * 0.03;
      if (Math.random() < dt * 12) fxDust(p.cx() - p.facing * p.size() * 0.2, p.y, 1.3);
    },
  },
  {
    k: 'jump', n: '跳跃', en: 'JUMP', dur: 1.35, gap: 0.45,
    desc: '先蹲下去把身体压扁蓄力，再蹬地弹起，落地压出一下回弹。',
    pose(t, p, dt) {
      if (t < 0.18) {
        const u = t / 0.18;
        p.sx = 1 + 0.17 * u; p.sy = 1 - 0.17 * u;
        p.f.jumped = false;
      } else {
        const u = (t - 0.18) / 0.82;
        p.lift = Math.sin(u * Math.PI) * 118;
        p.sx = 0.94; p.sy = 1.07;
        if (u > 0.82 && !p.f.landed) {
          p.f.landed = true;
          Sfx.land(); fxDust(p.cx(), p.y, 1.4);
        }
        if (u < 0.6) p.f.landed = false;
      }
      p.rot = p.facing * Math.sin(t * Math.PI) * 6;
      if (t > 0.88) { p.sx = 1.14; p.sy = 0.87; }
    },
  },
  {
    k: 'startle', n: '吓一跳', en: 'STARTLE', dur: 1.1, gap: 0.3,
    desc: '被吓到整只猪弹起来，身体剧烈抖动，落地还没缓过来。',
    pose(t, p, dt) {
      p.lift = Math.sin(t * Math.PI) * 72;
      p.sx = 1 + Math.sin(t * Math.PI * 5) * 0.12;
      p.sy = 1 - Math.sin(t * Math.PI * 5) * 0.1;
      p.rot = Math.sin(t * 52) * 10;
      if (t > 0.06 && !p.f.yell) { p.f.yell = true; fxText(p.head().x, p.head().y - 10, '！', '#ef4d84', 26); Sfx.oink(1.4); }
      if (t < 0.05) p.f.yell = false;
    },
  },
  {
    k: 'happy', n: '开心', en: 'HAPPY', dur: 1.3, gap: 0.3,
    desc: '原地连蹦三下，一边蹦一边冒爱心。',
    pose(t, p, dt) {
      const b = Math.abs(Math.sin(t * Math.PI * 3));
      p.lift = b * 46;
      p.rot = Math.sin(t * 26) * 5;
      p.sy = 1 + b * 0.06;
      p.sx = 1 - b * 0.04;
      if (Math.random() < dt * 7) fxHearts(p.head().x, p.head().y + 10, 1);
    },
  },
  {
    k: 'dance', n: '摇摆舞', en: 'DANCE', dur: 3.2, gap: 0,
    desc: '左右摇摆着挪步，节拍一起一落，头顶飘出音符。',
    pose(t, p, dt) {
      p.rot = Math.sin(p.st * 8) * 11;
      p.lift = Math.abs(Math.sin(p.st * 8)) * 15;
      p.ox += Math.sin(p.st * 4) * 62 * dt;
      p.sx = 1 + Math.sin(p.st * 8) * 0.03;
      if (Math.random() < dt * 3.5) {
        FX.add({
          kind: 'text', x: p.cx() + rand(-22, 22), y: p.y - p.size() * 0.95,
          vx: rand(-14, 14), vy: -30, g: 0, life: 1.2,
          text: pick(['♪', '♫', '♬']), color: pick(['#ef4d84', '#6aa9e8', '#f0a63a']),
          size: rand(15, 21), spin: rand(-1, 1),
        });
      }
    },
  },
  {
    k: 'spin', n: '转圈', en: 'SPIN', dur: 1.4, gap: 0.35,
    desc: '绕竖直轴转两整圈，宽度跟着收放，转完冒一圈星星。',
    pose(t, p, dt) {
      const c = Math.cos(t * TAU * 2);
      const w = 0.5 + 0.5 * Math.abs(c);
      // 最窄时切换到另一侧，轮廓对称所以看不出跳变
      p.flipMul = -p.facing * (c >= 0 ? 1 : -1) * w;
      p.sx = 1; p.sy = 1;
      p.lift = Math.abs(Math.sin(t * Math.PI * 2)) * 12;
      if (Math.random() < dt * 9) fxSparkle(p.cx(), p.y - p.size() * 0.5, 2);
      if (t > 0.94 && !p.f.done) {
        p.f.done = true;
        fxSparkle(p.cx(), p.y - p.size() * 0.4, 6);
        Sfx.pop();
      }
      if (t < 0.05) p.f.done = false;
    },
  },
  {
    k: 'roll', n: '打滚', en: 'ROLL', dur: 1.5, gap: 0.4,
    desc: '整只猪翻过去滚两圈，边滚边往前挪，落地时归位。',
    pose(t, p, dt) {
      p.rot = p.facing * t * 720;
      p.lift = Math.abs(Math.sin(t * Math.PI * 2)) * 10 + 4;
      const tr = Math.max(40, p.travel);
      p.ox += p.facing * 96 * dt;
      if (Math.abs(p.ox) > tr) { p.facing *= -1; p.ox = clamp(p.ox, -tr, tr); }
      if (Math.random() < dt * 12) fxDust(p.cx(), p.y, 1);
      if (t > 0.96 && !p.f.done) { p.f.done = true; fxSparkle(p.cx(), p.y - 20, 5); }
      if (t < 0.05) p.f.done = false;
    },
  },
  {
    k: 'shake', n: '甩头', en: 'SHAKE', dur: 1.5, gap: 0.3,
    desc: '像刚洗完澡一样快速甩头，把水甩得到处都是。',
    pose(t, p, dt) {
      const d = Math.sin(p.st * 30) * Math.exp(-p.st * 0.8);
      p.rot = d * 16;
      p.sx = 1 + Math.abs(d) * 0.05;
      p.sy = 1 - Math.abs(d) * 0.03;
      if (Math.abs(d) > 0.4 && Math.random() < dt * 18) {
        FX.add({
          kind: 'dust', x: p.head().x, y: p.head().y + 16,
          vx: rand(-90, 90), vy: rand(-70, -10), g: 420,
          life: rand(0.3, 0.5), size: rand(1.6, 3),
          color: 'rgba(150,210,245,.8)',
        });
      }
    },
  },
  {
    k: 'nuzzle', n: '撒娇', en: 'NUZZLE', dur: 2.4, gap: 0.3,
    desc: '一边左右蹭一边小幅挪动，像在蹭人的手心。',
    pose(t, p, dt) {
      p.rot = Math.sin(p.st * 7) * 9;
      p.sx = 1 + Math.sin(p.st * 7) * 0.02;
      p.sy = 1 - Math.abs(Math.sin(p.st * 3.5)) * 0.02;
      p.ox += Math.sin(p.st * 5) * 24 * dt;
      if (Math.random() < dt * 2.2) fxHearts(p.head().x, p.head().y + 10, 1);
    },
  },
  {
    k: 'pat', n: '摸摸头', en: 'PAT', dur: 1.8, gap: 0.3,
    desc: '被摸头时舒服地眯起来，身体一压一压，还冒爱心。',
    pose(t, p, dt) {
      const s = Math.abs(Math.sin(t * Math.PI * 4));
      p.sy = 1 - s * 0.06;
      p.sx = 1 + s * 0.04;
      p.rot = Math.sin(t * Math.PI * 4) * 4;
      if (Math.random() < dt * 5) fxHearts(p.head().x, p.head().y, 1);
      if (t > 0.5 && !p.f.oink) { p.f.oink = true; Sfx.oink(0.85); }
      if (t < 0.05) p.f.oink = false;
    },
  },
  {
    k: 'heart', n: '比心', en: 'HEART', dur: 2, gap: 0.3,
    desc: '鼓起腮帮子憋一下，然后一口气把爱心全喷出来。',
    pose(t, p, dt) {
      if (t < 0.45) {
        const u = t / 0.45;
        p.sy = 1 - u * 0.08;
        p.sx = 1 + u * 0.06;
      } else {
        const u = (t - 0.45) / 0.55;
        p.sy = 1 + Math.sin(u * Math.PI) * 0.07;
        p.sx = 1 - Math.sin(u * Math.PI) * 0.05;
        if (!p.f.burst) {
          p.f.burst = true;
          fxHearts(p.head().x, p.head().y + 26, 14, 1.7);
          Sfx.happy();
        }
      }
      if (t < 0.1) p.f.burst = false;
    },
  },
  {
    k: 'eat', n: '进食', en: 'EAT', dur: 3.6, gap: 0.6,
    desc: '低头对着苹果一口一口啃，苹果越变越小，最后只剩果核。',
    enter(p) { p.f.bites = 0; p.f.left = 1; },
    pose(t, p, dt) {
      p.rot = p.facing * (17 + Math.sin(p.st * 14) * 5);
      p.sy = 1 - Math.abs(Math.sin(p.st * 14)) * 0.022;
      const bites = Math.floor(p.st / 0.52);
      if (bites !== p.f.bites && p.f.left > 0) {
        p.f.bites = bites;
        p.f.left = Math.max(0, p.f.left - 0.22);
        Sfx.eat();
        const m = p.mouth();
        for (let i = 0; i < 3; i++) {
          FX.add({
            kind: 'dust', x: m.x + rand(-6, 6), y: p.y - 14,
            vx: rand(-60, 60), vy: rand(-90, -30), g: 620,
            life: rand(0.4, 0.8), size: rand(2.2, 4.2),
            color: pick(['#ef4a56', '#ffb3c8', '#f0863a']),
          });
        }
      }
    },
    layer(g, p, t) {
      if (p.f.left <= 0.02) return;
      const s = p.size();
      const ax = p.cx() + p.facing * s * 0.46;
      const ay = p.y + 2;
      const r = s * 0.16 * (0.45 + 0.55 * p.f.left);
      g.save();
      g.translate(ax, ay - r * 0.75);
      g.fillStyle = '#e8484f';
      g.beginPath(); g.arc(-r * 0.16, 0, r * 0.95, 0, TAU); g.fill();
      g.beginPath(); g.arc(r * 0.16, 0, r * 0.95, 0, TAU); g.fill();
      g.fillStyle = 'rgba(255,255,255,.5)';
      g.beginPath(); g.ellipse(-r * 0.4, -r * 0.3, r * 0.28, r * 0.18, -0.5, 0, TAU); g.fill();
      g.strokeStyle = '#6b4a2a'; g.lineWidth = Math.max(1.4, r * 0.16); g.lineCap = 'round';
      g.beginPath(); g.moveTo(0, -r * 0.7); g.quadraticCurveTo(r * 0.1, -r * 1.25, r * 0.3, -r * 1.35); g.stroke();
      g.fillStyle = '#7cbb58';
      g.beginPath(); g.ellipse(r * 0.42, -r * 1.32, r * 0.34, r * 0.2, -0.5, 0, TAU); g.fill();
      g.restore();
    },
  },
  {
    k: 'fat', n: '吃胖', en: 'FAT', dur: 3, gap: 0.5,
    desc: '越吃越圆，身体一圈圈撑起来，最后圆得站不稳。',
    pose(t, p, dt) {
      p.grow = 1 + easeOut(t) * 0.42;
      const w = Math.sin(p.st * 5) * 0.03 * t;
      p.sx = 1 + w;
      p.sy = 1 - w;
      p.lift = Math.abs(Math.sin(p.st * 5)) * 3 * t;
      if (Math.random() < dt * 3) fxSparkle(p.cx() + rand(-40, 40), p.y - rand(10, 60), 1);
      if (t > 0.9 && !p.f.burp) { p.f.burp = true; Sfx.oink(0.7); fxText(p.head().x, p.head().y - 6, '嗝', '#8a9bb4', 20); }
      if (t < 0.1) p.f.burp = false;
    },
  },
  {
    k: 'hiccup', n: '打嗝', en: 'HICCUP', dur: 2.4, gap: 0.3,
    desc: '隔一会儿猛地抽一下，整只猪弹一下，甩出一声「嗝」。',
    pose(t, p, dt) {
      const beat = p.st % 0.75;
      const k = beat < 0.14 ? 1 - beat / 0.14 : 0;
      p.lift = k * 16;
      p.sy = 1 + k * 0.12;
      p.sx = 1 - k * 0.08;
      p.rot = p.facing * k * 5;
      if (k > 0.75 && !p.f.h) {
        p.f.h = true;
        Sfx.pop();
        fxText(p.head().x + p.facing * 10, p.head().y - 6, '嗝', '#8a9bb4', rand(17, 22));
      }
      if (k < 0.2) p.f.h = false;
    },
  },
  {
    k: 'scratch', n: '蹭痒', en: 'SCRATCH', dur: 2.6, gap: 0.3,
    desc: '后背痒得受不了，贴着地面左右蹭，蹭出一片土。',
    pose(t, p, dt) {
      p.rot = p.facing * (-9 + Math.sin(p.st * 9) * 6);
      p.ox += Math.sin(p.st * 9) * 46 * dt;
      p.sy = 1 - Math.abs(Math.sin(p.st * 9)) * 0.04;
      p.lift = Math.abs(Math.sin(p.st * 9)) * 4;
      if (Math.random() < dt * 8) fxDust(p.cx() + rand(-30, 30), p.y, 1);
    },
  },
  {
    k: 'sleep', n: '睡觉', en: 'SLEEP', dur: 4.4, gap: 0.4,
    desc: '趴下去摊成一张饼，肚皮缓慢起伏，头顶飘出 z。',
    pose(t, p, dt) {
      const u = clamp(p.st / 0.9, 0, 1);
      p.rot = p.facing * lerp(0, -13, u);
      p.sx = lerp(1, 1.14, u);
      p.sy = lerp(1, 0.72, u) + Math.sin(view.time * 1.3) * 0.014 * u;
      p.oy = lerp(0, 4, u);
      if (u > 0.7 && Math.random() < dt * 1.2) {
        FX.add({
          kind: 'text', x: p.head().x + rand(-12, 12), y: p.head().y,
          vx: rand(-10, 10), vy: -34, g: 0, life: 1.7,
          text: 'z', color: '#5b7fc4', size: rand(19, 27), spin: 0,
        });
      }
    },
  },
  {
    k: 'wake', n: '惊醒', en: 'WAKE', dur: 1.6, gap: 0.4,
    desc: '从睡姿猛地弹起来，先愣一下，再抖一抖彻底清醒。',
    pose(t, p, dt) {
      const u = clamp(t / 0.22, 0, 1);
      if (t < 0.5) {
        p.rot = p.facing * lerp(-13, 0, easeOut(u));
        p.sx = lerp(1.14, 1, easeOut(u));
        p.sy = lerp(0.72, 1, easeOut(u));
      }
      const pop = t > 0.18 && t < 0.42 ? Math.sin(((t - 0.18) / 0.24) * Math.PI) : 0;
      p.lift += pop * 46;
      p.sx += pop * 0.1;
      p.sy -= pop * 0.08;
      if (t > 0.3 && !p.f.q) { p.f.q = true; fxText(p.head().x, p.head().y - 12, '？', '#7c9cd6', 24); Sfx.oink(1.25); }
      if (t < 0.08) p.f.q = false;
      if (t > 0.6) p.rot = Math.sin((t - 0.6) * 34) * 6;
    },
  },
  {
    k: 'dizzy', n: '眩晕', en: 'DIZZY', dur: 3, gap: 0.3,
    desc: '站都站不直，左右打晃，头顶一圈小星星转啊转。',
    pose(t, p, dt) {
      p.rot = Math.sin(p.st * 4.2) * 13;
      p.ox += Math.sin(p.st * 4.2) * 30 * dt;
      p.sy = 1 - Math.abs(Math.sin(p.st * 4.2)) * 0.03;
      p.tilt = Math.sin(p.st * 4.2 + 1) * 4;
    },
    layer(g, p, t) {
      const s = p.size();
      const r = s * 0.34;
      const cy = p.y - s * 0.72;
      for (let i = 0; i < 3; i++) {
        const a = p.st * 2.4 + (i / 3) * TAU;
        const x = p.cx() + Math.cos(a) * r;
        const y = cy + Math.sin(a) * r * 0.34;
        g.save();
        g.translate(x, y);
        g.rotate(a);
        g.fillStyle = '#ffd75e';
        starPath(g, s * 0.075, 5, 0.45);
        g.restore();
      }
    },
  },
  {
    k: 'chase', n: '追球', en: 'CHASE', dur: 4, gap: 0,
    desc: '追着一个滚动的足球跑，鼻子几乎要顶到球上。',
    pose(t, p, dt) {
      const s = p.size();
      const ballX = p.cx() + p.facing * s * 0.75;
      p.step += dt * 11;
      p.lift = Math.abs(Math.sin(p.step * 2)) * 20;
      p.rot = p.facing * (5 + Math.sin(p.step * 2) * 4);
      p.sy = 1 + Math.cos(p.step * 4) * 0.04;
      p.ox += p.facing * 120 * dt;
      if (Math.abs(p.ox) > p.travel) { p.facing *= -1; p.ox = clamp(p.ox, -p.travel, p.travel); }
      p.f.ballX = p.cx() + p.facing * s * 0.72;
      // 滚动角按朝向累加：猪掉头时球跟着反向转，不会突然反着滚一下
      p.f.ballRot = ((p.f.ballRot || 0) + p.facing * 7.5 * dt) % TAU;
      if (Math.random() < dt * 8) fxDust(p.cx() - p.facing * s * 0.2, p.y, 1.1);
      if (Math.random() < dt * 0.9) Sfx.oink(rand(1.1, 1.3));
    },
    layer(g, p, t) {
      if (p.f.ballX == null) return;
      const s = p.size();
      const r = s * 0.17;
      const bx = p.f.ballX, by = p.y - r;
      // 球是贴地滚的，给个小影子才不像浮在半空
      g.save();
      g.globalAlpha = 0.15;
      g.fillStyle = '#33531f';
      g.beginPath();
      g.ellipse(bx, p.y + 2, r * 0.92, r * 0.30, 0, 0, TAU);
      g.fill();
      g.restore();
      BALLART.draw(g, bx, by, r, p.f.ballRot || 0);
    },
  },
  {
    k: 'bonk', n: '被球砸', en: 'BONK', dur: 2.2, gap: 0.4,
    desc: '一个足球从天而降正中脑门，被砸得原地转半圈。',
    pose(t, p, dt) {
      if (t < 0.34) {
        p.sy = 1 + Math.sin(t * 40) * 0.01;
      } else if (t < 0.62) {
        const u = (t - 0.34) / 0.28;
        p.rot = -p.facing * easeOut(u) * 110;
        p.ox -= p.facing * easeOut(u) * 26;
        p.sy = 1 - u * 0.14;
        p.sx = 1 + u * 0.1;
        if (!p.f.hit) {
          p.f.hit = true;
          Sfx.thud();
          FX.add({ kind: 'text', x: p.head().x, y: p.head().y - 6, vx: 0, vy: -50, g: 30, life: 0.9, text: '咚', color: '#ef4d84', size: 30, spin: 0 });
          fxSparkle(p.head().x, p.head().y, 8);
          FX.add({ kind: 'ring', x: p.head().x, y: p.head().y, life: 0.4, size: 30, color: 'rgba(255,255,255,.95)', spin: 0 });
        }
      } else {
        const u = clamp((t - 0.62) / 0.38, 0, 1);
        p.rot = -p.facing * lerp(110, 0, easeOutBack(u));
        p.sy = lerp(0.86, 1, u);
      }
      if (t < 0.05) p.f.hit = false;
    },
    layer(g, p, t) {
      const s = p.size();
      const r = s * 0.19;
      // 抛物线：从右上角砸下来
      const t0 = clamp(t / 0.34, 0, 1);
      let bx, by, rot = t * 14;
      if (t < 0.34) {
        bx = p.head().x + lerp(s * 1.6, 8, t0 * t0);
        by = p.head().y - lerp(s * 2.4, 0, t0 * t0) - Math.sin(t0 * Math.PI) * s * 0.2;
      } else if (t < 0.62) {
        const u = (t - 0.34) / 0.28;
        bx = p.head().x + 8 + u * s * 0.9;
        by = p.head().y - Math.sin(u * Math.PI) * s * 0.5;
      } else {
        const u = (t - 0.62) / 0.38;
        bx = p.head().x + 8 + s * 0.9 + u * s * 1.4;
        by = p.head().y + u * u * s * 2.2;
      }
      BALLART.draw(g, bx, by, r, rot);
    },
  },
  {
    k: 'hula', n: '呼啦圈', en: 'HULA', dur: 3.6, gap: 0,
    desc: '腰上套个圈一直转，身体跟着圈的方向扭。',
    pose(t, p, dt) {
      const a = p.st * 5.5;
      p.rot = Math.sin(a) * 8;
      p.ox += Math.sin(a) * 26 * dt;
      p.sx = 1 + Math.sin(a * 2) * 0.025;
      p.lift = Math.abs(Math.sin(a)) * 4;
      if (Math.random() < dt * 2) fxSparkle(p.cx() + Math.cos(a) * 40, p.y - p.size() * 0.3, 1);
    },
    layer(g, p, t) {
      const s = p.size();
      const a = p.st * 5.5;
      const cy = p.y - s * 0.40 + Math.sin(a) * s * 0.03;
      g.save();
      // 圈套在身体上（猪头在左侧偏低，所以往身后偏一点）
      g.translate(p.cx() - p.facing * s * 0.11, cy);
      // 用椭圆 + 线宽变化模拟一个正在旋转的圈
      const rx = s * 0.29, ry = s * 0.13;
      const grad = g.createLinearGradient(-rx, 0, rx, 0);
      grad.addColorStop(0, '#ff9ec4');
      grad.addColorStop(0.5, '#ffd166');
      grad.addColorStop(1, '#7fd3f0');
      g.strokeStyle = grad;
      g.lineWidth = Math.max(3, s * 0.035);
      g.beginPath();
      g.ellipse(0, 0, rx, ry, Math.sin(a) * 0.12, 0, TAU);
      g.stroke();
      // 转向时圈会左右错开，制造 3D 感
      const ox = Math.sin(a) * rx * 0.5;
      g.globalAlpha = 0.55;
      g.beginPath();
      g.ellipse(ox, -Math.abs(Math.cos(a)) * s * 0.02, rx * 0.96, ry * 0.5, 0, 0, TAU);
      g.stroke();
      g.restore();
    },
  },
  {
    k: 'trampoline', n: '蹦床', en: 'BOUNCE', dur: 3.2, gap: 0,
    desc: '站在弹网上一直弹，越高越兴奋，落地把网压出个坑。',
    pose(t, p, dt) {
      const ph = p.st * 2.6;
      const h = Math.abs(Math.sin(ph));
      p.lift = h * 150;
      const sq = clamp(1 - h * 1.4, 0, 1);
      p.sx = 1 + sq * 0.14;
      p.sy = 1 - sq * 0.13;
      p.rot = Math.sin(ph * 2) * 4;
      if (h < 0.06 && !p.f.down) { p.f.down = true; fxDust(p.cx(), p.y, 1.2); Sfx.land(); }
      if (h > 0.3) p.f.down = false;
      if (Math.random() < dt * 2) fxSparkle(p.cx() + rand(-30, 30), p.y - 40, 1);
    },
    layer(g, p, t) {
      const s = p.size();
      const w = s * 0.72;
      g.save();
      g.translate(p.cx(), p.y + 2);
      // 弹网
      g.fillStyle = '#3c6fb5';
      g.beginPath();
      g.ellipse(0, 0, w, w * 0.16, 0, 0, TAU);
      g.fill();
      g.fillStyle = '#5b93d6';
      g.beginPath();
      g.ellipse(0, -2, w * 0.9, w * 0.13, 0, 0, TAU);
      g.fill();
      g.strokeStyle = 'rgba(255,255,255,.45)';
      g.lineWidth = 1.6;
      for (let i = 1; i < 4; i++) {
        g.beginPath();
        g.ellipse(0, -2, w * 0.9 * (i / 4), w * 0.13 * (i / 4), 0, 0, TAU);
        g.stroke();
      }
      g.restore();
    },
  },
  {
    k: 'angry', n: '生气', en: 'ANGRY', dur: 4.8, gap: 0.7,
    desc: '越憋越红，眉毛一点点压下来，脑袋旁边炸开一个对话泡——😡 还在动。',
    pose(t, p, dt) {
      const heat = Math.pow(clamp((t - 0.04) / 0.34, 0, 1), 1.45);  // 从粉到红，前段更慢
      const calm = clamp((t - 0.90) / 0.10, 0, 1);       // 消气
      const rage = clamp((t - 0.30) / 0.10, 0, 1) * (1 - calm);
      // 红了之后还在一下一下往上顶，像血往头上涌
      const pulse = 0.82 + 0.18 * Math.sin(p.st * 17);
      p.tint = heat * (t > 0.34 ? pulse : 1) * (1 - calm * 0.92);

      // 吸气鼓起来 + 高频小抖
      const br = Math.sin(p.st * (5 + 9 * heat));
      p.sx = 1 + br * 0.012 + rage * 0.05;
      p.sy = 1 - br * 0.010 + rage * 0.035;
      p.ox = Math.sin(p.st * 53) * 3.2 * rage;
      p.rot = Math.sin(p.st * 47) * 2.6 * rage - heat * 2;
      p.lift = Math.abs(Math.sin(p.st * 9)) * 3.5 * rage;

      // 眉毛：先一点点长出来，最后跟着消气一起退
      p.brow = easeOutBack(clamp((t - 0.20) / 0.16, 0, 1)) * (1 - calm);

      if (t > 0.22 && !p.f.grr) { p.f.grr = true; Sfx.oink(0.62); }
      if (t > 0.36 && !p.f.gr2) { p.f.gr2 = true; Sfx.oink(0.52); }
      if (t > 0.42 && !p.f.pop) {
        p.f.pop = true;
        Sfx.pop();
        const s = p.size();
        fxRing(p.cx() + p.facing * s * 0.24, p.top() - s * 0.10, 'rgba(238,86,76,.7)', 30);
      }

      // 脑门边冒白汽（压在脸上方，不糊在后背上）
      if (rage > 0.15 && Math.random() < dt * 8) {
        const s = p.size();
        FX.add({
          kind: 'dust',
          x: p.cx() + p.facing * s * rand(0.18, 0.44),
          y: p.top() + s * rand(0.16, 0.30),
          vx: rand(-16, 26) + p.facing * 10, vy: rand(-86, -54), g: -12,
          life: rand(0.55, 0.9), size: rand(2.6, 4.6),
          color: 'rgba(255,255,255,.44)', grow: 2.4,
        });
      }
    },
    layer(g, p, t) { drawAngryBubble(g, p, t); },
  },
];

/* ------------------------------ 舞台 ------------------------------ */
const gallery = {
  idx: 0, st: 0, cycle: -1,
  actor: new Actor(),
  get move() { return MOVES[this.idx]; },
  select(i) {
    this.idx = clamp(i, 0, MOVES.length - 1);
    this.st = 0;
    this.cycle = -1;
    this.actor.reset();
    this.actor.resetPose();
    this.actor.travel = Math.min(W * 0.16, 150);   // reset() 不再管 travel，这里补上
    FX.clear();
    const m = this.move;
    if (m.enter) m.enter(this.actor);
    updateInfo();
    markStrip();
  },
  update(dt) {
    const m = this.move;
    const cyc = m.dur + (m.gap || 0);
    this.st += dt;
    const n = Math.floor(this.st / cyc);
    if (n !== this.cycle) {
      this.cycle = n;
      // 有间隔的是「一次性动作」，每轮从头再来；没有间隔的是连续动作，不能重置位移
      if (m.gap > 0) {
        this.actor.reset();
        this.actor.resetPose();
        if (m.enter) m.enter(this.actor);
      }
    }
    const t = clamp((this.st - n * cyc) / m.dur, 0, 1);
    this.actor.st = this.st - n * cyc;
    this.actor.resetPose();
    m.pose(t, this.actor, dt);

    // 表情层：用户挑的表情盖在动作之上（动作自己不设表情时才生效）
    FACE.t += dt;
    if (FACE.key !== 'none') {
      const a = this.actor;
      a.expr = FACE.key;
      a.exprK = easeOutBack(clamp(FACE.t / 0.18, 0, 1));
      // 「生气」这个表达光有眉毛不够，顺手把脸也憋红一点
      if (FACE.key === 'angry' && m.k !== 'angry') {
        a.tint = Math.max(a.tint, 0.44 * clamp(FACE.t / 0.45, 0, 1));
      }
    }
    this.t = t;
  },
};

/* ------------------------------ 对战 ------------------------------ */
const CFG = {
  maxHp: 100,
  dashSpeed: 760,
  interval: 0.65,
};

const Battle = {
  on: false, started: false, over: false,
  t: 0, nextAt: 1, turn: 0,
  winner: null, round: 0,
  a: null, b: null,
  log: { hit: 0, block: 0, dodge: 0, miss: 0 },

  init() {
    this.a = this.makeFighter(-1, '#ef4d84', '团团');
    this.b = this.makeFighter(1, '#3f97e0', '圆圆');
  },

  makeFighter(side, color, name) {
    const f = new Actor({ tag: name, tagColor: color, ring: color });
    f.side = side;
    f.color = color;
    f.name = name;
    f.hp = CFG.maxHp;
    f.state = 'idle';
    f.st = 0;
    f.vx = 0;
    f.flash = 0;
    f.target = null;
    f.base = 1;
    return f;
  },

  layout() {
    // 窄屏要单独收一收，否则两只猪会顶到屏幕边上
    const bs = clamp(W / 1180, 0.58, 1);
    if (this.a) this.a.base = bs;
    if (this.b) this.b.base = bs;
    const s = PIG_BASE * bs * UNIT;
    const off = Math.min(Math.max(W * 0.17, s * 0.95), W * 0.34);
    this.a.x = W / 2 - off;
    this.b.x = W / 2 + off;
    this.a.y = this.b.y = floorY + 4;
    this.a.facing = 1;
    this.b.facing = -1;
  },

  reset() {
    const a = this.a, b = this.b;
    a.hp = b.hp = CFG.maxHp;
    a.reset(); b.reset();
    a.base = b.base = 1;
    a.state = b.state = 'idle';
    a.vx = b.vx = 0;
    a.ox = b.ox = 0;
    a.oy = b.oy = 0;
    a.facing = 1; b.facing = -1;
    a.target = b; b.target = a;
    this.layout();
    this.t = 0; this.nextAt = 1.1; this.turn = 0;
    this.over = false; this.started = false; this.winner = null; this.round = 0;
    this.log = { hit: 0, block: 0, dodge: 0, miss: 0 };
    this.syncHp(true);
    setRound('准备开始');
    hideBanner();
    FX.clear();
  },

  start() {
    if (this.started && !this.over) return;
    this.reset();
    this.started = true;
    this.on = true;
    Sfx.oink(1.05);
    setRound('第 1 回合');
  },

  syncHp(instant) {
    const a = clamp(this.a.hp / CFG.maxHp, 0, 1) * 100;
    const b = clamp(this.b.hp / CFG.maxHp, 0, 1) * 100;
    hpA.style.width = a + '%';
    hpB.style.width = b + '%';
    if (instant) { hpA.style.transition = 'none'; hpB.style.transition = 'none'; void hpA.offsetWidth; hpA.style.transition = ''; hpB.style.transition = ''; }
  },

  update(dt) {
    if (!this.on) return;
    this.t += dt;

    if (!this.over && this.started && this.t >= this.nextAt) {
      const atk = this.turn === 0 ? this.a : this.b;
      const def = this.turn === 0 ? this.b : this.a;
      if (atk.state === 'idle' && def.state === 'idle') {
        atk.target = def;
        atk.state = 'charge';
        atk.st = 0;
        this.turn = 1 - this.turn;
        this.round++;
        setRound(`第 ${this.round} 回合`);
        Sfx.charge();
      }
      this.nextAt = this.t + CFG.interval;
    }

    this.stepFighter(this.a, dt);
    this.stepFighter(this.b, dt);
    this.syncHp();

    // 影子/穿插修正：不让两只猪叠在一起
    const s = (this.a.size() + this.b.size()) * 0.40;
    const d = this.b.x - this.a.x;
    if (Math.abs(d) < s) {
      const push = (s - Math.abs(d)) * 0.5 * sign(d || 1);
      this.a.x -= push; this.b.x += push;
    }
  },

  stepFighter(f, dt) {
    f.st += dt;

    switch (f.state) {
      case 'idle': {
        const b = Math.sin(view.time * 2.4 + (f.side === 1 ? 1.6 : 0));
        f.sx = 1 - b * 0.014;
        f.sy = 1 + b * 0.02;
        f.rot = 0;
        f.lift = 0;
        // 一回合打完慢慢退回原位，而不是瞬间归零
        f.ox = damp(f.ox, 0, 3.2, dt);
        f.vx = damp(f.vx, 0, 8, dt);
        break;
      }
      case 'charge': {
        const t = clamp(f.st / 0.45, 0, 1);
        // 往后压，压得越低冲得越猛
        f.ox -= f.facing * 60 * dt;
        f.sx = 1 + 0.12 * t;
        f.sy = 1 - 0.1 * t;
        f.rot = -f.facing * 8 * t;
        f.vx = 0;
        if (t >= 1) { f.state = 'dash'; f.st = 0; }
        break;
      }
      case 'dash': {
        f.ox += f.facing * CFG.dashSpeed * dt;
        f.sx = 0.92; f.sy = 1.06;
        f.rot = f.facing * 7;
        f.lift = Math.abs(Math.sin(f.st * 26)) * 8;
        if (Math.random() < dt * 20) fxDust(f.cx() - f.facing * f.size() * 0.22, f.y, 1.2);
        const tgt = f.target;
        const reach = (f.size() + tgt.size()) * 0.42;
        const gap = Math.abs(tgt.cx() - f.cx());
        if (gap <= reach) this.resolve(f, tgt);
        else if (f.st > 1.1) { this.log.miss++; f.state = 'recoil'; f.st = 0; }
        break;
      }
      case 'recoil': {
        const t = clamp(f.st / 0.4, 0, 1);
        f.ox -= f.facing * 40 * (1 - t) * dt * 8;
        f.sx = lerp(1.12, 1, t);
        f.sy = lerp(0.9, 1, t);
        if (t >= 1) { f.state = 'idle'; f.st = 0; }
        break;
      }
      case 'hit': {
        const t = clamp(f.st / 0.5, 0, 1);
        f.ox += f.vx * dt;
        f.vx = damp(f.vx, 0, 5, dt);
        f.rot = f.hitRot * (1 - easeOut(t));
        f.sy = 1 - Math.sin(t * Math.PI) * 0.12;
        f.sx = 1 + Math.sin(t * Math.PI) * 0.1;
        if (t >= 1) { f.state = 'idle'; f.st = 0; f.rot = 0; }
        break;
      }
      case 'block': {
        const t = clamp(f.st / 0.34, 0, 1);
        f.ox += f.vx * dt;
        f.vx = damp(f.vx, 0, 9, dt);
        f.sy = 1 - Math.sin(t * Math.PI) * 0.06;
        f.sx = 1 + Math.sin(t * Math.PI) * 0.09;
        f.rot = -f.facing * 5 * (1 - t);
        if (t >= 1) { f.state = 'idle'; f.st = 0; }
        break;
      }
      case 'dodge': {
        const t = clamp(f.st / 0.42, 0, 1);
        // 往侧面闪一下（用 oy 表现纵深躲闪）
        f.oy = -Math.sin(t * Math.PI) * f.size() * 0.16;
        f.rot = -f.facing * 10 * Math.sin(t * Math.PI);
        f.lift = Math.sin(t * Math.PI) * 26;
        if (t >= 1) { f.state = 'idle'; f.st = 0; f.oy = 0; }
        break;
      }
      case 'ko': {
        const t = clamp(f.st / 0.7, 0, 1);
        f.ox = damp(f.ox, 0, 1.6, dt);
        // 瘫下去而不是翻个跟头：压扁、往一侧塌、颜色变淡
        const e = easeOut(t);
        f.rot = f.koDir * 15 * e;
        f.oy = 7 * e;
        f.sy = lerp(1, 0.6, e);
        f.sx = lerp(1, 1.2, e);
        f.alpha = lerp(1, 0.82, e);
        f.lift = 0;
        if (Math.random() < dt * 1.2) {
          FX.add({
            kind: 'text', x: f.head().x + rand(-14, 14), y: f.head().y,
            vx: rand(-10, 10), vy: -30, g: 0, life: 1.6,
            text: pick(['z', 'z', '×']), color: '#8fa4c0', size: rand(16, 24), spin: 0,
          });
        }
        break;
      }
      case 'cheer': {
        f.ox = damp(f.ox, 0, 1.8, dt);
        const b = Math.abs(Math.sin(f.st * 7));
        f.lift = b * 46;
        f.sy = 1 + b * 0.06;
        f.sx = 1 - b * 0.04;
        f.rot = Math.sin(f.st * 7) * 5;
        if (Math.random() < dt * 3) fxSparkle(f.cx() + rand(-40, 40), f.y - rand(20, 90), 1);
        break;
      }
    }

    // 位移阻尼
    f.ox = clamp(f.ox, -W * 0.35, W * 0.35);
    f.x = f.side === -1 ? Math.max(f.x, 0) : f.x;
    f.flash = Math.max(0, f.flash - dt * 3);
  },

  resolve(atk, def) {
    const roll = Math.random();
    let kind = 'hit';
    if (roll < 0.15 && def.hp > 0) kind = 'dodge';
    else if (roll < 0.42) kind = 'block';

    const dir = sign(def.cx() - atk.cx()) || 1;
    const contactX = (atk.cx() + def.cx()) / 2;
    const contactY = Math.min(atk.head().y, def.head().y) + def.size() * 0.22;

    atk.state = 'recoil'; atk.st = 0;
    atk.vx = -atk.facing * 160;
    this.log[kind] = (this.log[kind] || 0) + 1;
    this.log.lastMover = atk.name;

    if (kind === 'dodge') {
      def.state = 'dodge'; def.st = 0;
      fxText(def.head().x, def.head().y - 16, '闪', '#7c9cd6', 20);
      Sfx.pop();
      view.shake = 2;
      return;
    }

    let dmg = Math.round(rand(16, 26));
    const crit = Math.random() < 0.16;
    if (crit) dmg = Math.round(dmg * 1.7);

    if (kind === 'block') {
      def.state = 'block'; def.st = 0;
      def.vx = dir * 90;
      dmg = Math.max(2, Math.round(dmg * 0.3));
      Sfx.thud();
      view.shake = 5;
    } else {
      def.state = 'hit'; def.st = 0;
      def.hitRot = -dir * rand(16, 26);
      def.vx = dir * rand(220, 320);
      Sfx.thud();
      Sfx.oink(rand(0.9, 1.1));
      view.shake = crit ? 14 : 9;
      FX.add({ kind: 'ring', x: contactX, y: contactY, life: 0.42, size: 26, color: 'rgba(255,255,255,.95)', spin: 0 });
      fxSparkle(contactX, contactY, crit ? 12 : 7);
      for (let i = 0; i < 6; i++) {
        FX.add({
          kind: 'dust', x: contactX, y: contactY,
          vx: rand(-160, 160), vy: rand(-150, -30), g: 620,
          life: rand(0.35, 0.6), size: rand(2, 4.2),
          color: 'rgba(232,220,196,.9)', grow: 1,
        });
      }
    }

    def.hp = Math.max(0, def.hp - dmg);
    if (kind === 'block') {
      fxText(contactX, contactY - 26, `挡 ${dmg}`, '#3f7fc4', 20);
    } else {
      fxText(contactX + rand(-16, 16), contactY - 30, (crit ? '暴击 ' : '-') + dmg,
        crit ? '#c62828' : '#e0413f', crit ? 30 : 24);
    }

    if (def.hp <= 0) this.finish(atk, def);
  },

  finish(winner, loser) {
    this.over = true;
    this.winner = winner;
    loser.state = 'ko';
    loser.st = 0;
    loser.koDir = sign(loser.cx() - winner.cx()) || 1;
    winner.state = 'cheer';
    winner.st = 0;
    setRound('结束');

    // 落败方飘一圈星星
    for (let i = 0; i < 6; i++) {
      FX.add({
        kind: 'star', x: loser.head().x + rand(-30, 30), y: loser.head().y - rand(10, 60),
        vx: rand(-20, 20), vy: -40, g: 20, life: 1.4, size: rand(3, 6),
        color: '#ffd75e',
      });
    }
    for (let i = 0; i < 60; i++) {
      FX.add({
        kind: 'confetti',
        x: winner.cx() + rand(-W * 0.3, W * 0.3),
        y: winner.y - rand(120, 320),
        vx: rand(-40, 40), vy: rand(20, 90), g: 120,
        life: rand(1.4, 2.4), size: rand(4, 9),
        color: pick(['#ef4d84', '#ffd166', '#7fd3f0', '#9be07a', '#c9a2ff']),
        spin: rand(-6, 6),
      });
    }

    Sfx.happy();
    showBanner(`${winner.name} 获胜！`, `用时 ${this.round} 个回合 · 剩余 ${Math.round(winner.hp)} 血`);
    btnFight.textContent = '再来一局';
  },
};

/* ------------------------------ DOM ------------------------------ */
const el = {
  info: document.getElementById('info'),
  infoIdx: document.getElementById('infoIdx'),
  infoName: document.getElementById('infoName'),
  infoEn: document.getElementById('infoEn'),
  infoDesc: document.getElementById('infoDesc'),
  progBar: document.getElementById('progBar'),
  strip: document.getElementById('strip'),
  faceList: document.getElementById('faceList'),
  battleBar: document.getElementById('battleBar'),
  roundInfo: document.getElementById('roundInfo'),
  banner: document.getElementById('banner'),
  bannerText: document.getElementById('bannerText'),
  bannerSub: document.getElementById('bannerSub'),
  loader: document.getElementById('loader'),
  loadBar: document.getElementById('loadBar'),
  btnSound: document.getElementById('btnSound'),
  btnFight: document.getElementById('btnFight'),
  btnReset: document.getElementById('btnReset'),
};
const hpA = document.getElementById('hpA');
const hpB = document.getElementById('hpB');
const btnFight = el.btnFight;

function setRound(txt) { el.roundInfo.textContent = txt; }
function showBanner(title, sub) {
  el.bannerText.textContent = title;
  el.bannerSub.textContent = sub;
  el.banner.classList.add('show');
}
function hideBanner() { el.banner.classList.remove('show'); }

function buildStrip() {
  el.strip.innerHTML = '';
  MOVES.forEach((m, i) => {
    const b = document.createElement('button');
    b.className = 'chip';
    b.dataset.i = i;
    b.innerHTML = `<i>${String(i + 1).padStart(2, '0')}</i><span>${m.n}</span>`;
    b.addEventListener('click', () => { gallery.select(i); Sfx.init(); Sfx.pop(); });
    el.strip.appendChild(b);
  });
}

function markStrip() {
  [...el.strip.children].forEach((c, i) => c.classList.toggle('on', i === gallery.idx));
  const cur = el.strip.children[gallery.idx];
  if (cur) {
    const r = cur.getBoundingClientRect();
    const sr = el.strip.getBoundingClientRect();
    if (r.left < sr.left + 8) el.strip.scrollLeft -= (sr.left + 8 - r.left);
    else if (r.right > sr.right - 8) el.strip.scrollLeft += (r.right - sr.right + 8);
  }
}

function buildFaceStrip() {
  el.faceList.innerHTML = '';
  FACES.forEach((f) => {
    const b = document.createElement('button');
    b.className = 'fchip' + (f.k === FACE.key ? ' on' : '');
    b.dataset.k = f.k;
    b.textContent = f.n;
    b.addEventListener('click', () => {
      FACE.set(f.k);
      markFace();
      Sfx.init();
      Sfx.pop();
    });
    el.faceList.appendChild(b);
  });
}

function markFace() {
  [...el.faceList.children].forEach((c) => c.classList.toggle('on', c.dataset.k === FACE.key));
  const cur = el.faceList.querySelector('.fchip.on');
  if (cur) {
    const r = cur.getBoundingClientRect();
    const sr = el.faceList.getBoundingClientRect();
    if (r.left < sr.left + 4) el.faceList.scrollLeft -= (sr.left + 4 - r.left);
    else if (r.right > sr.right - 4) el.faceList.scrollLeft += (r.right - sr.right + 4);
  }
}

function updateInfo() {
  const m = gallery.move;
  el.infoIdx.textContent = String(gallery.idx + 1).padStart(2, '0');
  el.infoName.textContent = m.n;
  el.infoEn.textContent = m.en;
  el.infoDesc.textContent = m.desc;
}

/* ------------------------------ 交互 ------------------------------ */
document.querySelectorAll('.tab[data-mode]').forEach((b) => {
  b.addEventListener('click', () => setMode(b.dataset.mode));
});

function setMode(mode) {
  view.mode = mode;
  document.body.classList.toggle('is-battle', mode === 'battle');
  document.querySelectorAll('.tab[data-mode]').forEach((b) => b.classList.toggle('on', b.dataset.mode === mode));
  Sfx.init();
  FX.clear();
  if (mode === 'battle') {
    Battle.on = true;
    if (!Battle.started) Battle.reset();
  } else {
    Battle.on = false;
    hideBanner();
    btnFight.textContent = '开始对战';
    gallery.select(gallery.idx);
  }
}

el.btnFight.addEventListener('click', () => { Sfx.init(); Battle.start(); });
el.btnReset.addEventListener('click', () => { Battle.reset(); Battle.on = true; btnFight.textContent = '开始对战'; });

el.btnSound.addEventListener('click', () => {
  view.sound = !view.sound;
  el.btnSound.classList.toggle('off', !view.sound);
  if (view.sound) { Sfx.init(); Sfx.pop(); }
});

window.addEventListener('keydown', (e) => {
  if (view.mode !== 'gallery') return;
  if (e.key === 'ArrowRight') { gallery.select(gallery.idx + 1); Sfx.init(); Sfx.pop(); }
  if (e.key === 'ArrowLeft') { gallery.select(gallery.idx - 1); Sfx.init(); Sfx.pop(); }
  if (e.key === ' ') { e.preventDefault(); }
});

// 点一下猪，让它叫一声
stage.addEventListener('pointerdown', (e) => {
  Sfx.init();
  const r = stage.getBoundingClientRect();
  const x = e.clientX - r.left, y = e.clientY - r.top;
  const list = view.mode === 'battle' ? [Battle.a, Battle.b] : [gallery.actor];
  for (const p of list) {
    if (!p) continue;
    const s = p.size();
    if (Math.abs(x - p.cx()) < s * 0.45 && y > p.y - s * 0.95 && y < p.y + 10) {
      Sfx.oink(rand(0.95, 1.2));
      fxHearts(p.head().x, p.head().y + 10, 3);
      return;
    }
  }
  if (view.mode === 'gallery') { Sfx.pop(); fxSparkle(x, y, 4); }
});

/* ------------------------------ 渲染 ------------------------------ */
let lastT = 0;

function resize() {
  DPR = Math.min(window.devicePixelRatio || 1, 2);
  W = stage.clientWidth || window.innerWidth;
  H = stage.clientHeight || window.innerHeight;
  stage.width = Math.round(W * DPR);
  stage.height = Math.round(H * DPR);
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  groundTop = H * 0.40;
  floorY = H * 0.87;
  UNIT = clamp(Math.min(W / 1180, H / 760), 0.72, 1.25);
  Scenery.build();

  gallery.actor.x = W / 2;
  gallery.actor.y = floorY - 2;
  gallery.actor.base = 0.98;
  gallery.actor.travel = Math.min(W * 0.16, 150);

  Battle.layout();
}

function drawGalleryActor() {
  const p = gallery.actor;
  const m = gallery.move;
  p.draw(ctx);
  if (m.layer) m.layer(ctx, p, gallery.t || 0);
}

function loop(now) {
  if (!lastT) lastT = now;
  const dt = Math.min(0.05, Math.max(0.0005, (now - lastT) / 1000));
  lastT = now;
  view.time += dt;

  // 更新
  if (view.mode === 'gallery') {
    gallery.update(dt);
    el.progBar.style.width = (gallery.t * 100).toFixed(1) + '%';
  } else {
    Battle.update(dt);
  }
  FX.update(dt);
  view.shake = Math.max(0, view.shake - dt * 60);

  // 绘制
  ctx.clearRect(0, 0, W, H);
  if (Scenery.bg) ctx.drawImage(Scenery.bg, 0, 0, W, H);
  Scenery.drawClouds(ctx, dt);

  const sx = view.shake ? rand(-view.shake, view.shake) : 0;
  const sy = view.shake ? rand(-view.shake, view.shake) : 0;
  ctx.save();
  ctx.translate(sx, sy);

  if (view.mode === 'gallery') {
    drawGalleryActor();
  } else {
    const list = [Battle.a, Battle.b].filter(Boolean).sort((p, q) => (p.oy + p.y) - (q.oy + q.y));
    for (const p of list) p.draw(ctx);
  }
  FX.draw(ctx);
  ctx.restore();

  requestAnimationFrame(loop);
}

/* ------------------------------ 启动 ------------------------------ */
async function boot() {
  buildStrip();
  buildFaceStrip();
  gallery.actor.facing = -1;
  gallery.select(0);
  Battle.init();
  resize();
  window.addEventListener('resize', () => { resize(); Battle.layout(); });

  try {
    await Atlas.build((k) => { el.loadBar.style.width = (k * 92).toFixed(0) + '%'; });
    await EmojiAtlas.build();
    el.loadBar.style.width = '100%';
  } catch (e) {
    console.warn('图集构建失败', e);
  }

  el.loader.classList.add('hide');
  setTimeout(() => { el.loader.style.display = 'none'; }, 450);
  requestAnimationFrame(loop);
}

boot();

window.__LAB = { gallery, Battle, MOVES, FACES, FACE, view, get actor() { return gallery.actor; } };
})();
