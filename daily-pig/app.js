/* ==========================================================================
   Daily Pig · 今日猪圈
   --------------------------------------------------------------------------
   · 一个 GitHub 贡献者 = 一头猪，贡献越多猪越大
   · 猪圈会自己过日子：散步、拱地、打盹，也会一起巡游 / 开饭 / 蹦迪
   · 两头猪撞上会顶牛，赢的那头按贡献值判
   · 能把当日最强猪导出成 README 徽章
   素材只用 assets/emoji 里的 Google Noto Emoji 猪，本文件不修改任何素材。
   ========================================================================== */

/* ------------------------------ 工具 ------------------------------ */
const TAU = Math.PI * 2;
const rand = (a, b) => a + Math.random() * (b - a);
const randi = (a, b) => Math.floor(rand(a, b + 1));
const pick = (a) => a[(Math.random() * a.length) | 0];
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const damp = (a, b, r, dt) => lerp(a, b, 1 - Math.exp(-r * dt));
const dist2 = (a, b) => (a.x - b.x) * (a.x - b.x) + (a.y - b.y) * (a.y - b.y);
const sgn = (v) => (v < 0 ? -1 : 1);
const pad2 = (n) => String(n).padStart(2, '0');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[c]));
function fitText(g, text, maxW) {
  const s = String(text ?? '');
  if (maxW <= 12 || g.measureText(s).width <= maxW) return s;
  let lo = 0, hi = s.length;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (g.measureText(s.slice(0, mid) + '…').width <= maxW) lo = mid;
    else hi = mid - 1;
  }
  return lo > 0 ? s.slice(0, lo) + '…' : '…';
}

/* ------------------------------ 常量 ------------------------------ */
const FRAMES = 16, COLS = 8, ROWS = 2, FCELL = 320;
const PLAY_FPS = 9;
const ANCHOR_Y = 0.9414;          // 猪脚在格子里的高度比例
const PIG_ART_TOP = 0.129;        // 猪本体顶端（实测像素包围盒）
const PIG_ART_H = ANCHOR_Y - PIG_ART_TOP;   // 猪本体占格子的高度比例
const ART_TOP = 0.642;            // 猪本体顶端（用于皇冠定位）
const PIG_BASE = 118;             // 单只猪的基准尺寸
const MAX_PIGS = 24;

// 地上会冒出来的花草果子（全是 Noto Emoji，键名见 assets/emoji/scenery.js）
// 只放「能吃」的：果实 / 蔬菜 / 蘑菇。装饰用的草叶和小花在 Scene.FLORA 里，两套分开，
// 不然屏幕上一模一样的 emoji，玩家分不清哪个能捡。
const FOOD_KEYS = [
  'apple', 'apple', 'pear', 'peach', 'grapes', 'strawb', 'carrot', 'corn', 'mushroom',
  'tulip', 'daisy', 'sunflower', 'cherry',
];
const SKILL_CAP = 3;              // 吃满 3 个攒够一次「蓄力」
const KNOCK_TIME = 2.8;           // 被必杀篮球砸倒后躺多久
const ARENA_HP = 100;             // 擂台赛里每头猪的血量
const FOOD_MAX = 12;               // 同时最多几个

const MARKS = window.NOTO_MARKS;   // 皇冠 / 💤 / 💢 / 💫 / ✨ 的贴图库

const stage = document.getElementById('stage');
const ctx = stage.getContext('2d');

let W = 0, H = 0, DPR = 1, UNIT = 1;
let groundTop = 0, floorY = 0;
let clock = 0;                    // 世界时间（秒）

/* ------------------------------ 随机性格 & 热度 & 天色 & 音效 ------------------------------ */
const TRAITS = [
  { id: 'foodie',  name: '干饭王', bg: '#fff0e3', fg: '#c85519', sight: 1.55, seekSp: 1.28, aggro: 0.9, nap: 0.6 },
  { id: 'brawler', name: '好斗',   bg: '#ffe4ee', fg: '#c92a5e', sight: 1.0,  seekSp: 1.05, aggro: 1.5, nap: 0.4 },
  { id: 'slacker', name: '摸鱼王', bg: '#e8f0ff', fg: '#4468b8', sight: 0.78, seekSp: 0.85, aggro: 0.55, nap: 2.2 },
  { id: 'hyper',   name: '多动症', bg: '#fff5d6', fg: '#b57100', sight: 1.15, seekSp: 1.22, aggro: 1.1, nap: 0.25 },
  { id: 'lucky',   name: '欧皇猪', bg: '#e3f7ea', fg: '#1d824b', sight: 1.1,  seekSp: 1.05, aggro: 0.85, nap: 0.9 },
  { id: 'drama',   name: '戏精',   bg: '#f2e8ff', fg: '#7b42c9', sight: 1.05, seekSp: 1.08, aggro: 1.0, nap: 0.75 },
];

const CHAOS_CFG = [
  { name: '悠闲', eventMul: 1.55, foodMul: 1.35, duelMul: 0.65, ultMul: 1.45, chainChance: 0.05 },
  { name: '热闹', eventMul: 1.0,  foodMul: 1.0,  duelMul: 1.0,  ultMul: 1.0,  chainChance: 0.16 },
  { name: '暴走', eventMul: 0.48, foodMul: 0.52, duelMul: 1.55, ultMul: 0.58, chainChance: 0.34 },
];

const ATMOS = [
  {
    id: 'day', name: '晴朗白天', dot: '',
    sky: ['#a8dffb', '#d7f0fe', '#f3fbff'],
    hills: ['#d3e9ce', '#bfe0b0'],
    grass: ['#bbe290', '#a9da7b', '#8ecd5d'],
    cloudAlpha: 0.92, darkCloud: false,
    tint: 'rgba(255,255,255,0)', skyTint: 'rgba(255,255,255,0)',
  },
  {
    id: 'sakura', name: '樱花微风', dot: 'sakura',
    sky: ['#c6e2ff', '#ffe2ee', '#fff5f8'],
    hills: ['#d9e7d6', '#c4deb8'],
    grass: ['#c2e59a', '#aedc82', '#92cf63'],
    cloudAlpha: 0.88, darkCloud: false,
    tint: 'rgba(255,190,215,0.08)', skyTint: 'rgba(255,195,220,0.10)',
  },
  {
    id: 'sunset', name: '落日余晖', dot: 'sunset',
    sky: ['#e56b4f', '#f79f59', '#ffe09b'],
    hills: ['#c9a87c', '#b69c65'],
    grass: ['#c4c96d', '#a8b85a', '#879d47'],
    cloudAlpha: 0.72, darkCloud: false,
    tint: 'rgba(255,132,64,0.14)', skyTint: 'rgba(255,120,56,0.10)',
  },
  {
    id: 'rainy', name: '阴云细雨', dot: 'rain',
    sky: ['#69809c', '#8ea6be', '#b8cad8'],
    hills: ['#93ab9d', '#7f9b86'],
    grass: ['#8cb577', '#7aa766', '#649252'],
    cloudAlpha: 0.95, darkCloud: true,
    tint: 'rgba(72,98,128,0.14)', skyTint: 'rgba(60,84,112,0.12)',
  },
  {
    id: 'twilight', name: '暮色紫霞', dot: 'twilight',
    sky: ['#3a3372', '#8258a6', '#eba0b9'],
    hills: ['#7a7899', '#677484'],
    grass: ['#7ea879', '#6c966b', '#568058'],
    cloudAlpha: 0.56, darkCloud: true,
    tint: 'rgba(112,72,176,0.16)', skyTint: 'rgba(92,58,158,0.12)',
  },
  {
    id: 'night', name: '萤火夏夜', dot: 'night',
    sky: ['#0b1430', '#182a59', '#294273'],
    hills: ['#293f56', '#26444a'],
    grass: ['#3f6a52', '#355c47', '#294c3a'],
    cloudAlpha: 0.30, darkCloud: true,
    tint: 'rgba(18,30,72,0.22)', skyTint: 'rgba(10,18,48,0.15)',
  },
];

const PENTA = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5];

const Sfx = {
  on: false,
  ac: null,
  master: null,
  comp: null,
  noiseBuf: null,
  rainNode: null,
  rainGain: null,
  panners: Object.create(null),
  cds: Object.create(null),
  beatAcc: 0,
  beatStep: 0,
  ambAcc: 4,

  ensure() {
    if (!this.on) return null;
    try {
      if (!this.ac) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        const ac = new AC();
        const comp = ac.createDynamicsCompressor();
        comp.threshold.value = -14;
        comp.knee.value = 18;
        comp.ratio.value = 6;
        comp.attack.value = 0.004;
        comp.release.value = 0.16;

        const master = ac.createGain();
        master.gain.value = 0.72;
        master.connect(comp);
        comp.connect(ac.destination);

        // 2 秒粉红风味噪声缓冲（复用于咬苹果、雷声、泥浆、旋风、雨声）
        const len = ac.sampleRate * 2;
        const buf = ac.createBuffer(1, len, ac.sampleRate);
        const data = buf.getChannelData(0);
        let b0 = 0, b1 = 0, b2 = 0;
        for (let i = 0; i < len; i++) {
          const w = Math.random() * 2 - 1;
          b0 = 0.997 * b0 + w * 0.029;
          b1 = 0.985 * b1 + w * 0.032;
          b2 = 0.950 * b2 + w * 0.048;
          data[i] = clamp((b0 + b1 + b2 + w * 0.18) * 1.4, -1, 1);
        }

        this.ac = ac;
        this.master = master;
        this.comp = comp;
        this.noiseBuf = buf;
      }
      if (this.ac.state === 'suspended') this.ac.resume();
      return this.ac;
    } catch { return null; }
  },

  setEnabled(on) {
    this.on = !!on;
    if (!this.on) {
      if (this.rainGain && this.ac) {
        this.rainGain.gain.setTargetAtTime(0.0001, this.ac.currentTime, 0.05);
      }
      if (this.rainNode) {
        const node = this.rainNode;
        const gain = this.rainGain;
        this.rainNode = null;
        this.rainGain = null;
        try { node.stop(this.ac ? this.ac.currentTime + 0.15 : 0); } catch {}
        setTimeout(() => { try { node.disconnect(); gain && gain.disconnect(); } catch {} }, 220);
      }
      if (this.master && this.ac) {
        this.master.gain.setTargetAtTime(0.0001, this.ac.currentTime, 0.05);
      }
      return;
    }
    const ac = this.ensure();
    if (ac && this.master) {
      this.master.gain.setTargetAtTime(0.72, ac.currentTime, 0.04);
    }
  },

  cd(key, ms) {
    const now = performance.now();
    if (this.cds[key] && now - this.cds[key] < ms) return false;
    this.cds[key] = now;
    return true;
  },

  dest(x) {
    const ac = this.ac;
    if (x == null || !W || typeof ac.createStereoPanner !== 'function') return this.master;
    // 量化成固定声道桶并复用，避免每次播放音效新建 StereoPannerNode 挂在 master 上不释放
    const bucket = Math.round(clamp((x / W) * 2 - 1, -0.72, 0.72) * 5);
    if (!this.panners[bucket]) {
      const p = ac.createStereoPanner();
      p.pan.value = bucket / 5;
      p.connect(this.master);
      this.panners[bucket] = p;
    }
    return this.panners[bucket];
  },

  osc(opt) {
    const ac = this.ensure();
    if (!ac) return;
    const t0 = ac.currentTime + (opt.delay || 0);
    const dur = opt.dur || 0.12;
    const o = ac.createOscillator();
    const g = ac.createGain();
    o.type = opt.type || 'sine';
    o.frequency.setValueAtTime(Math.max(28, opt.f0 || 440), t0);
    if (opt.f1 != null) o.frequency.exponentialRampToValueAtTime(Math.max(28, opt.f1), t0 + dur);
    if (opt.f2 != null) o.frequency.exponentialRampToValueAtTime(Math.max(28, opt.f2), t0 + dur * 1.45);

    const vol = opt.vol == null ? 0.09 : opt.vol;
    const atk = opt.atk == null ? 0.012 : opt.atk;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + atk);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    let out = o;
    if (opt.filter) {
      const flt = ac.createBiquadFilter();
      flt.type = opt.filter.type || 'bandpass';
      flt.frequency.setValueAtTime(opt.filter.f0 || 800, t0);
      if (opt.filter.f1 != null) flt.frequency.exponentialRampToValueAtTime(Math.max(60, opt.filter.f1), t0 + dur);
      flt.Q.value = opt.filter.q || 3;
      o.connect(flt);
      out = flt;
    }
    out.connect(g);
    g.connect(this.dest(opt.x));
    o.start(t0);
    o.stop(t0 + dur + 0.04);
  },

  noise(opt) {
    const ac = this.ensure();
    if (!ac || !this.noiseBuf) return;
    const t0 = ac.currentTime + (opt.delay || 0);
    const dur = opt.dur || 0.14;
    const src = ac.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const flt = ac.createBiquadFilter();
    flt.type = opt.filterType || 'bandpass';
    flt.frequency.setValueAtTime(opt.f0 || 1200, t0);
    if (opt.f1 != null) flt.frequency.exponentialRampToValueAtTime(Math.max(40, opt.f1), t0 + dur);
    flt.Q.value = opt.q || 1.8;

    const g = ac.createGain();
    const vol = opt.vol == null ? 0.09 : opt.vol;
    const atk = opt.atk == null ? 0.01 : opt.atk;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + atk);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    src.connect(flt);
    flt.connect(g);
    g.connect(this.dest(opt.x));
    src.start(t0, Math.random() * 1.2, dur + 0.05);
  },
  // 清脆木质 UI 轻敲
  uiClick() {
    if (!this.cd('ui', 40)) return;
    const f = rand(660, 760);
    this.osc({ type: 'triangle', f0: f, f1: f * 0.72, dur: 0.042, vol: 0.08, atk: 0.003 });
  },

  // 开启音效时的欢迎音效：一声可爱哼哼 + 暖马林巴和弦
  welcome() {
    this.oink(W * 0.5, 1.05);
    [523.25, 659.25, 783.99, 987.77].forEach((f, i) => {
      this.osc({ type: 'triangle', f0: f, f1: f * 1.005, dur: 0.24, vol: 0.075, delay: 0.14 + i * 0.055 });
    });
  },

  // 点草地投喂：软糯木质波波声
  dropFood(x, special) {
    if (!this.cd('drop', 45)) return;
    if (special === 'golden') {
      this.osc({ type: 'triangle', f0: 520, f1: 1040, dur: 0.16, vol: 0.10, x });
      this.osc({ type: 'sine', f0: 1318, dur: 0.22, vol: 0.06, delay: 0.06, x });
      return;
    }
    if (special === 'mystery') {
      this.osc({ type: 'sine', f0: 360, f1: 720, dur: 0.14, vol: 0.09, x });
      this.osc({ type: 'triangle', f0: 540, f1: 960, dur: 0.14, vol: 0.06, delay: 0.05, x });
      return;
    }
    const base = rand(310, 390);
    this.osc({ type: 'sine', f0: base, f1: base * 1.75, dur: 0.085, vol: 0.10, atk: 0.005, x });
  },

  // 真实可爱猪哼哼（共振峰扫频 + 气声 + 偶尔双哼哼！）
  oink(x, pitchMul = 1) {
    if (!this.cd('oink', 110)) return;
    const single = (delay, p) => {
      const f = rand(155, 195) * p;
      this.osc({
        type: 'sawtooth', f0: f * 0.85, f1: f * 1.38, dur: 0.105, vol: 0.13, atk: 0.014, delay, x,
        filter: { type: 'bandpass', f0: 420 * p, f1: 960 * p, q: 4.8 },
      });
      this.osc({
        type: 'triangle', f0: f * 1.1, f1: f * 0.78, dur: 0.095, vol: 0.065, atk: 0.015, delay: delay + 0.02, x,
      });
      this.noise({ dur: 0.065, vol: 0.045, delay, x, f0: 1100 * p, f1: 680 * p, q: 2.6 });
    };
    single(0, pitchMul);
    if (Math.random() < 0.38) single(0.125, pitchMul * rand(1.04, 1.14));
  },

  // 咔嚓咬果子 + 五声音阶开心气泡
  eat(x) {
    if (!this.cd('eat', 70)) return;
    this.noise({ dur: 0.045, vol: 0.10, x, f0: 2600, f1: 1400, q: 1.6, atk: 0.004 });
    this.noise({ dur: 0.04, vol: 0.08, delay: 0.055, x, f0: 3100, f1: 1700, q: 1.8, atk: 0.004 });
    const note = pick(PENTA);
    this.osc({ type: 'triangle', f0: note * 0.92, f1: note * 1.06, dur: 0.11, vol: 0.075, delay: 0.065, x });
  },

  // 蓄力满能：五声叮咚琶音
  charge(x) {
    if (!this.cd('charge', 160)) return;
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      this.osc({ type: 'triangle', f0: f, dur: 0.22, vol: 0.085, delay: i * 0.052, x });
      this.osc({ type: 'sine', f0: f * 2, dur: 0.16, vol: 0.032, delay: i * 0.052 + 0.01, x });
    });
  },

  // 黄金果：梦幻竖琴九和弦滑音
  golden(x) {
    if (!this.cd('golden', 180)) return;
    [523.25, 659.25, 783.99, 987.77, 1174.66, 1567.98].forEach((f, i) => {
      this.osc({ type: 'triangle', f0: f, dur: 0.30, vol: 0.078, delay: i * 0.045, x });
      this.osc({ type: 'sine', f0: f * 2, dur: 0.20, vol: 0.028, delay: i * 0.045 + 0.015, x });
    });
  },

  // 神秘盲盒：4 步转盘音效 + 对应结果的专属彩蛋音
  mystery(x, roll = -1) {
    if (!this.cd('mystery', 150)) return;
    [392, 494, 587, 740].forEach((f, i) => {
      this.osc({ type: 'sine', f0: f, f1: f * 1.12, dur: 0.085, vol: 0.075, delay: i * 0.045, x });
    });
    const d0 = 0.19;
    if (roll === 0) {
      // 巨无霸：低音大号膨胀
      this.osc({ type: 'sawtooth', f0: 95, f1: 210, dur: 0.36, vol: 0.12, delay: d0, x, filter: { type: 'lowpass', f0: 620, f1: 1200, q: 2 } });
    } else if (roll === 1) {
      // 迷你化：卡通急促升高
      this.osc({ type: 'sine', f0: 420, f1: 1480, dur: 0.22, vol: 0.09, delay: d0, x });
    } else if (roll === 2) {
      // 暴走：引擎加速呼啸
      this.osc({ type: 'sawtooth', f0: 140, f1: 520, dur: 0.32, vol: 0.09, delay: d0, x, filter: { type: 'bandpass', f0: 400, f1: 1600, q: 2.4 } });
    } else if (roll === 3) {
      // 护盾：晶莹气泡叮
      this.osc({ type: 'sine', f0: 880, f1: 1320, dur: 0.28, vol: 0.085, delay: d0, x });
      this.osc({ type: 'triangle', f0: 1320, dur: 0.26, vol: 0.055, delay: d0 + 0.05, x });
    } else if (roll === 6) {
      // 整蛊晕头转向：滑稽下坠颤音哨
      const ac = this.ensure();
      if (ac) {
        const t = ac.currentTime + d0;
        const o = ac.createOscillator(), lfo = ac.createOscillator(), lg = ac.createGain(), g = ac.createGain();
        o.type = 'sine'; o.frequency.setValueAtTime(740, t); o.frequency.exponentialRampToValueAtTime(220, t + 0.42);
        lfo.frequency.value = 18; lg.gain.value = 42;
        lfo.connect(lg); lg.connect(o.frequency);
        g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.09, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.44);
        o.connect(g); g.connect(this.dest(x));
        o.start(t); lfo.start(t); o.stop(t + 0.46); lfo.stop(t + 0.46);
      }
    } else if (roll >= 0) {
      this.charge(x);
    }
  },
  // 护盾弹反：清脆水晶钟 + 弹性力场
  shieldBlock(x) {
    this.osc({ type: 'sine', f0: 1180, f1: 1560, dur: 0.24, vol: 0.095, x });
    this.osc({ type: 'triangle', f0: 784, f1: 1046, dur: 0.20, vol: 0.075, delay: 0.03, x });
    this.osc({ type: 'sine', f0: 210, f1: 95, dur: 0.14, vol: 0.11, x });
  },

  // 顶牛撞击：橡胶重闷响 + 生气哼哼
  duelStart(x) {
    if (!this.cd('duelS', 140)) return;
    this.osc({ type: 'sine', f0: 165, f1: 58, dur: 0.14, vol: 0.16, atk: 0.005, x });
    this.osc({ type: 'triangle', f0: 420, f1: 210, dur: 0.07, vol: 0.09, atk: 0.003, x });
    this.noise({ dur: 0.06, vol: 0.07, x, f0: 900, f1: 350, q: 1.5 });
    setTimeout(() => this.oink(x, rand(0.92, 1.12)), 75);
  },

  // 顶牛决胜 / 爆冷
  duelWin(x, isUpset) {
    this.osc({ type: 'sine', f0: 190, f1: 54, dur: 0.18, vol: 0.17, atk: 0.004, x });
    this.noise({ dur: 0.09, vol: 0.10, x, f0: 1400, f1: 420, q: 1.2 });
    const notes = isUpset ? [523.25, 659.25, 783.99, 1046.5] : [587.33, 783.99];
    notes.forEach((f, i) => {
      this.osc({ type: 'triangle', f0: f, dur: 0.18, vol: 0.075, delay: 0.07 + i * 0.055, x });
    });
  },

  // 擂台开锣：金属铜锣泛音
  arenaGong() {
    [175, 268, 386, 542, 710].forEach((f, i) => {
      this.osc({ type: i === 0 ? 'triangle' : 'sine', f0: f, f1: f * 0.985, dur: 0.95 - i * 0.12, vol: 0.10 / (i * 0.55 + 1), atk: 0.008 });
    });
    this.noise({ dur: 0.18, vol: 0.08, f0: 2200, f1: 600, q: 1.2 });
  },

  // 擂台细分招式：闪避 / 格挡 / 命中 / 暴击 / K.O.
  arenaHit(x, kind) {
    if (kind === 'dodge') {
      this.noise({ dur: 0.11, vol: 0.09, x, f0: 1800, f1: 4200, q: 2.2 });
      this.osc({ type: 'sine', f0: 540, f1: 980, dur: 0.09, vol: 0.06, x });
    } else if (kind === 'block') {
      this.osc({ type: 'triangle', f0: 360, f1: 180, dur: 0.08, vol: 0.12, atk: 0.003, x });
      this.osc({ type: 'square', f0: 880, f1: 620, dur: 0.055, vol: 0.045, atk: 0.003, x });
    } else if (kind === 'crit') {
      this.osc({ type: 'sine', f0: 145, f1: 38, dur: 0.26, vol: 0.22, atk: 0.004, x });
      this.noise({ dur: 0.15, vol: 0.15, x, f0: 2400, f1: 360, q: 1.0 });
      this.osc({ type: 'sawtooth', f0: 660, f1: 1320, dur: 0.16, vol: 0.075, delay: 0.02, x, filter: { type: 'bandpass', f0: 1400, f1: 2800, q: 2.5 } });
    } else if (kind === 'ko') {
      this.osc({ type: 'sine', f0: 130, f1: 34, dur: 0.42, vol: 0.24, atk: 0.005, x });
      this.noise({ dur: 0.26, vol: 0.16, x, f0: 1600, f1: 180, q: 0.9 });
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
        this.osc({ type: 'triangle', f0: f, dur: 0.34, vol: 0.085, delay: 0.22 + i * 0.065, x });
      });
    } else {
      this.osc({ type: 'sine', f0: 175, f1: 58, dur: 0.15, vol: 0.16, atk: 0.004, x });
      this.noise({ dur: 0.08, vol: 0.10, x, f0: 1500, f1: 420, q: 1.4 });
    }
  },

  // 必杀 cut-in 演出音效（按 3 种变体微调气势）
  ultCutin(variant) {
    this.noise({ dur: 0.36, vol: 0.13, f0: 320, f1: 2800, q: 1.8 });
    this.osc({ type: 'sine', f0: 120, f1: 44, dur: 0.44, vol: 0.22, delay: 0.08, atk: 0.01 });
    const chord = variant === 'meteor' ? [196, 293.66, 392, 587.33] : variant === 'volley' ? [261.63, 392, 523.25, 783.99] : [220, 329.63, 440, 659.25];
    chord.forEach((f, i) => {
      this.osc({
        type: 'sawtooth', f0: f, f1: f * 1.01, dur: 0.55, vol: 0.065, delay: 0.10 + i * 0.025,
        filter: { type: 'lowpass', f0: 2600, f1: 680, q: 1.6 },
      });
    });
  },

  // 篮球抛出呼啸
  ballLaunch(x, meteor) {
    this.noise({ dur: meteor ? 0.32 : 0.18, vol: meteor ? 0.14 : 0.10, x, f0: meteor ? 240 : 480, f1: meteor ? 980 : 1850, q: 2.2 });
    this.osc({ type: 'triangle', f0: meteor ? 180 : 340, f1: meteor ? 95 : 190, dur: 0.16, vol: 0.08, x });
  },

  // 乌龙弹射：卡通弹簧 BOIOIOING！
  ricochet(x) {
    const ac = this.ensure();
    if (!ac) return;
    const t = ac.currentTime;
    const o = ac.createOscillator(), lfo = ac.createOscillator(), lg = ac.createGain(), g = ac.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(210, t);
    o.frequency.exponentialRampToValueAtTime(760, t + 0.14);
    o.frequency.exponentialRampToValueAtTime(420, t + 0.36);
    lfo.frequency.value = 26; lg.gain.value = 65;
    lfo.connect(lg); lg.connect(o.frequency);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.14, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.38);
    o.connect(g); g.connect(this.dest(x));
    o.start(t); lfo.start(t); o.stop(t + 0.40); lfo.stop(t + 0.40);
  },

  // 陨石球重砸 / 篮球命中
  meteorBoom(x, meteor) {
    this.osc({ type: 'sine', f0: meteor ? 115 : 155, f1: meteor ? 28 : 42, dur: meteor ? 0.55 : 0.30, vol: meteor ? 0.28 : 0.20, atk: 0.004, x });
    this.noise({ dur: meteor ? 0.48 : 0.22, vol: meteor ? 0.20 : 0.14, x, f0: meteor ? 900 : 1400, f1: 95, q: 0.9, filterType: 'lowpass' });
    this.oink(x, meteor ? 0.78 : 0.95);
  },
  // 电闪雷鸣：闪电炸裂 + 低频滚雷
  thunder() {
    this.noise({ dur: 0.14, vol: 0.18, f0: 4200, f1: 700, q: 0.9, atk: 0.003 });
    this.noise({ dur: 1.45, vol: 0.22, delay: 0.07, f0: 240, f1: 58, q: 0.8, filterType: 'lowpass', atk: 0.08 });
    this.osc({ type: 'sine', f0: 76, f1: 30, dur: 1.1, vol: 0.18, delay: 0.05, atk: 0.06 });
  },

  // 猪圈旋风：左右声道旋转呼啸风声
  tornado() {
    const ac = this.ensure();
    if (!ac || !this.noiseBuf) return;
    const t = ac.currentTime;
    const src = ac.createBufferSource();
    src.buffer = this.noiseBuf; src.loop = true;
    const flt = ac.createBiquadFilter();
    flt.type = 'bandpass'; flt.Q.value = 3.6;
    flt.frequency.setValueAtTime(280, t);
    flt.frequency.exponentialRampToValueAtTime(1600, t + 0.45);
    flt.frequency.exponentialRampToValueAtTime(360, t + 1.05);
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.18, t + 0.18);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.10);
    src.connect(flt); flt.connect(g);
    if (typeof ac.createStereoPanner === 'function') {
      const p = ac.createStereoPanner();
      p.pan.setValueAtTime(-0.7, t);
      p.pan.linearRampToValueAtTime(0.7, t + 0.45);
      p.pan.linearRampToValueAtTime(-0.5, t + 0.95);
      g.connect(p); p.connect(this.master);
    } else g.connect(this.master);
    src.start(t, 0, 1.15);
  },

  // 滚泥坑：噗噜噗噜泥浆泡泡
  mudSplash(x) {
    if (!this.cd('mud', 160)) return;
    for (let i = 0; i < 4; i++) {
      const f = rand(180, 290);
      this.osc({ type: 'sine', f0: f, f1: f * rand(1.9, 2.5), dur: 0.08, vol: 0.095, delay: i * 0.065, x });
    }
    this.noise({ dur: 0.18, vol: 0.075, x, f0: 750, f1: 280, q: 2.0 });
  },

  // 传染打哈欠：软绵绵下坠叹气
  yawn(x) {
    if (!this.cd('yawn', 220)) return;
    const f = rand(390, 470);
    this.osc({
      type: 'triangle', f0: f, f1: f * 0.48, dur: 0.42, vol: 0.08, atk: 0.06, x,
      filter: { type: 'lowpass', f0: 1100, f1: 380, q: 1.5 },
    });
  },

  // 出彩虹：Lydian 梦幻七音竖琴
  rainbow() {
    [523.25, 587.33, 659.25, 739.99, 783.99, 880, 987.77, 1046.5].forEach((f, i) => {
      this.osc({ type: 'triangle', f0: f, dur: 0.42, vol: 0.068, delay: i * 0.055 });
      this.osc({ type: 'sine', f0: f * 2, dur: 0.25, vol: 0.022, delay: i * 0.055 + 0.02 });
    });
  },

  // 逗小猪的 6 种专属反馈音
  poke(x, roll, pitchMul = 1) {
    if (roll === 0) {
      this.osc({ type: 'triangle', f0: 360 * pitchMul, f1: 680 * pitchMul, dur: 0.14, vol: 0.10, x });
      this.oink(x, pitchMul * 1.1);
    } else if (roll === 1) {
      [330, 440, 554].forEach((f, i) => this.osc({ type: 'sine', f0: f * pitchMul, dur: 0.08, vol: 0.08, delay: i * 0.05, x }));
    } else if (roll === 2) {
      this.oink(x, pitchMul * 1.25);
      this.noise({ dur: 0.14, vol: 0.08, delay: 0.04, x, f0: 900, f1: 2400, q: 2.0 });
    } else if (roll === 3) {
      this.dropFood(x, null);
      this.osc({ type: 'triangle', f0: 784, dur: 0.16, vol: 0.075, delay: 0.07, x });
    } else if (roll === 4) {
      [523.25, 659.25, 783.99].forEach((f) => this.osc({ type: 'triangle', f0: f, dur: 0.22, vol: 0.06, x }));
    } else {
      this.oink(x, pitchMul * 0.88);
    }
  },

  // 全员专属技能音效（按性格区分）
  skillCast(x, traitId) {
    if (!this.cd('sk_' + traitId, 110)) return;
    if (traitId === 'foodie') {
      [420, 560, 720].forEach((f, i) => this.osc({ type: 'triangle', f0: f, f1: f * 1.35, dur: 0.09, vol: 0.085, delay: i * 0.06, x }));
    } else if (traitId === 'brawler') {
      this.oink(x, 0.82);
      this.noise({ dur: 0.22, vol: 0.13, x, f0: 420, f1: 1800, q: 1.8 });
      this.osc({ type: 'sawtooth', f0: 150, f1: 310, dur: 0.20, vol: 0.09, x, filter: { type: 'lowpass', f0: 900, f1: 1600, q: 1.5 } });
    } else if (traitId === 'slacker') {
      [523.25, 440, 392, 329.63].forEach((f, i) => this.osc({ type: 'sine', f0: f, dur: 0.26, vol: 0.065, delay: i * 0.055, x }));
    } else if (traitId === 'hyper') {
      this.noise({ dur: 0.28, vol: 0.12, x, f0: 600, f1: 2400, q: 3.0 });
      this.osc({ type: 'triangle', f0: 320, f1: 920, dur: 0.24, vol: 0.08, x });
    } else if (traitId === 'lucky') {
      [659.25, 880, 1174.66].forEach((f, i) => this.osc({ type: 'triangle', f0: f, dur: 0.16, vol: 0.08, delay: i * 0.045, x }));
    } else {
      [523.25, 659.25, 783.99, 1046.5].forEach((f) => this.osc({ type: 'triangle', f0: f, dur: 0.28, vol: 0.055, x }));
    }
  },

  // 大逃杀：开战号角 / 淘汰 / 空投 / 吃鸡胜利
  brStart() {
    this.osc({ type: 'sine', f0: 110, f1: 42, dur: 0.45, vol: 0.22, atk: 0.01 });
    [220, 277.18, 329.63, 440].forEach((f, i) => {
      this.osc({ type: 'sawtooth', f0: f, dur: 0.55, vol: 0.065, delay: 0.08 + i * 0.07, filter: { type: 'lowpass', f0: 1600, f1: 680, q: 1.5 } });
    });
  },
  brElim(x) {
    if (!this.cd('brElim', 90)) return;
    this.osc({ type: 'sine', f0: 160, f1: 36, dur: 0.34, vol: 0.22, atk: 0.005, x });
    this.noise({ dur: 0.22, vol: 0.15, x, f0: 1800, f1: 220, q: 1.1 });
    this.osc({ type: 'triangle', f0: 520, f1: 220, dur: 0.24, vol: 0.09, delay: 0.06, x });
  },
  airdrop(x) {
    [587.33, 739.99, 880, 1174.66].forEach((f, i) => {
      this.osc({ type: 'sine', f0: f, dur: 0.28, vol: 0.07, delay: i * 0.06, x });
    });
  },
  brVictory() {
    const seq = [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5, 1318.5];
    const times = [0, 0.09, 0.18, 0.28, 0.46, 0.56, 0.68];
    seq.forEach((f, i) => {
      this.osc({ type: 'triangle', f0: f, dur: i === seq.length - 1 ? 0.7 : 0.22, vol: 0.10, delay: times[i] });
      this.osc({ type: 'sine', f0: f * 0.5, dur: 0.26, vol: 0.055, delay: times[i] });
    });
  },

  // 兼容旧调用别名
  pop(x)     { this.uiClick(); },
  boing(x)   { this.ricochet(x); },
  hit(x)     { this.duelWin(x, false); },
  ult()      { this.ultCutin('classic'); },
  ko(x)      { this.meteorBoom(x, false); },

  // 动态实时环境音引擎（每帧轻量驱动：雨声丝滑淡入淡出 / 蹦迪节拍 / 巡游行进 / 夏夜微吟 / 偶尔自然哼哼）
  tickAmbient(dt) {
    if (!this.on || !this.ac || this.ac.state !== 'running') return;
    const now = this.ac.currentTime;

    // 1. 连续雨声层（跟随 World.rain 丝滑渐入渐出）
    if (World.rain > 0) {
      if (!this.rainNode && this.noiseBuf) {
        const src = this.ac.createBufferSource();
        src.buffer = this.noiseBuf; src.loop = true;
        const flt = this.ac.createBiquadFilter();
        flt.type = 'bandpass'; flt.frequency.value = 1450; flt.Q.value = 0.7;
        const g = this.ac.createGain();
        g.gain.value = 0.0001;
        src.connect(flt); flt.connect(g); g.connect(this.master);
        src.start(now);
        this.rainNode = src;
        this.rainGain = g;
      }
      if (this.rainGain) {
        const target = clamp(World.rain / 2, 0, 1) * 0.055;
        this.rainGain.gain.setTargetAtTime(target, now, 0.25);
      }
    } else if (this.rainGain) {
      this.rainGain.gain.setTargetAtTime(0.0001, now, 0.35);
    }

    // 2. 蹦迪模式：120 BPM 欢快牧场小节拍
    if (World.mode === 'dance') {
      this.beatAcc += dt;
      if (this.beatAcc >= 0.25) {
        this.beatAcc -= 0.25;
        const s = this.beatStep++ % 8;
        const bass = [130.81, 130.81, 196.0, 196.0, 220.0, 220.0, 174.61, 196.0][s];
        if (s % 2 === 0) {
          this.osc({ type: 'sine', f0: 115, f1: 48, dur: 0.11, vol: 0.12, atk: 0.004 });
          this.osc({ type: 'triangle', f0: bass, dur: 0.18, vol: 0.065 });
        } else {
          this.noise({ dur: 0.035, vol: 0.035, f0: 5200, f1: 3800, q: 1.5, atk: 0.003 });
          this.osc({ type: 'triangle', f0: pick(PENTA), dur: 0.12, vol: 0.048 });
        }
      }
    } else if (World.mode === 'parade') {
      // 3. 巡游模式：轻快木鱼踏步节拍
      this.beatAcc += dt;
      if (this.beatAcc >= 0.36) {
        this.beatAcc -= 0.36;
        const s = this.beatStep++ % 4;
        const f = s === 0 ? 660 : 520;
        this.osc({ type: 'triangle', f0: f, f1: f * 0.85, dur: 0.05, vol: 0.055, atk: 0.003 });
      }
    } else {
      this.beatAcc = 0;
    }

    // 4. 牧场生命感：夜色星光叮咚 / 偶尔一只小猪自然哼哼
    this.ambAcc -= dt;
    if (this.ambAcc <= 0) {
      this.ambAcc = rand(4.5, 9.0) * CHAOS_CFG[World.chaos].eventMul;
      if (World.mode === 'calm' && !Arena.active && Ult.phase === 'idle') {
        if ((ATMOS[World.atmoIdx] || ATMOS[0]).id === 'night' && Math.random() < 0.55) {
          const f = pick([1046.5, 1174.66, 1318.5, 1567.98]);
          this.osc({ type: 'sine', f0: f, dur: 0.45, vol: 0.03, x: rand(W * 0.15, W * 0.85) });
        } else if (World.pigs.length) {
          const p = pick(World.pigs);
          if (p && !p.napping) {
            const pm = clamp(1.18 - p.base * p.scaleCur * 0.25, 0.72, 1.38);
            this.oink(p.x, pm);
          }
        }
      }
    }
  },
};

/* ------------------------------ 帧图集 ------------------------------ */
const Atlas = {
  canvas: null, hero: null, ready: false,
  frame(i) {
    const c = ((i % FRAMES) + FRAMES) % FRAMES;
    return { sx: (c % COLS) * FCELL, sy: ((c / COLS) | 0) * FCELL };
  },
  async build() {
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

    // 只取前 16 帧：原动画第 154 帧之后会换成另一只猪，取到就会被污染
    for (let i = 0; i < FRAMES; i++) {
      anim.goToAndStop((i * Math.min(total, FRAMES)) / FRAMES, true);
      const col = i % COLS, row = (i / COLS) | 0;
      g.drawImage(cv, 0, 0, cv.width, cv.height, col * FCELL, row * FCELL, FCELL, FCELL);
      await new Promise((r) => setTimeout(r, 0));
    }

    /* 必杀 cut-in 要把猪放大到半个屏幕。图集格子只有 320px，硬放大 4 倍会糊；
       lottie 的渲染画布本来就是 1024²，顺手留一张全分辨率大图给演出用。 */
    anim.goToAndStop(Math.min(total - 1, 6), true);
    await new Promise((r) => setTimeout(r, 0));
    const hero = document.createElement('canvas');
    hero.width = cv.width;
    hero.height = cv.height;
    hero.getContext('2d').drawImage(cv, 0, 0);
    this.hero = hero;

    anim.destroy();
    host.remove();
    // 纯红版：顶牛时给输家染一下，只吃猪的像素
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

/* ------------------------------ 场景 ------------------------------ */
/* 地形（天空/山坡/草地/泥坑/食槽/栅栏）还是画的 —— emoji 里没有「一块地」，
   剩下的零碎全都用 Google Noto Emoji：太阳、云、树、花、彩虹、苹果、蝴蝶。 */
// scenery.js 没加载上时留个空壳，页面顶多退回素草地，不会整页白掉
const SCENERY = window.NOTO_SCENERY || {
  images: {},
  load: () => Promise.resolve(),
  ready: () => false,
  draw: () => false,
  drawOn: () => false,
};

// Noto 的云偏灰蓝，压在亮蓝天上有点闷；复制一份整体提白，晴天感更足。
function whitened(im, amount) {
  const c = document.createElement('canvas');
  c.width = im.width;
  c.height = im.height;
  const g = c.getContext('2d');
  g.drawImage(im, 0, 0);
  g.globalCompositeOperation = 'source-atop';
  g.fillStyle = `rgba(255,255,255,${amount})`;
  g.fillRect(0, 0, c.width, c.height);
  return c;
}

// 装饰用的地面植被：草叶 + 几朵很小的碎花，压得低、偏透明，当背景纹理用。
// 能捡的果子和小花走 World.food，那边更大、会发光，两套一对比就能分清。
const FLORA = ['herb', 'herb', 'sprout', 'wheat', 'herb', 'sprout', 'herb', 'cherry', 'daisy'];
const FLOWER_KINDS = ['cherry', 'daisy', 'tulip', 'sunflower'];

const Scene = {
  bg: null,
  clouds: [],
  pen: { x: 0, y: 0, rx: 0, ry: 0 },      // 泥坑
  trough: { x: 0, y: 0, w: 60 },           // 食槽
  trees: [],                               // 地平线上的树（panic 时猪往这儿躲）
  flora: [],                               // 草叶、小花
  bugs: [],                                // 蝴蝶
  birds: [],                               // 天上飞的鸟
  whiteCloud: null,

  layout() {
    const u = Math.min(W, H);
    this.pen = {
      x: W * 0.22,
      y: groundTop + (floorY - groundTop) * 0.62,
      rx: Math.max(56, Math.min(96, W * 0.075)),
      ry: Math.max(18, Math.min(30, H * 0.028)),
    };
    this.trough = {
      x: W * 0.79,
      y: groundTop + (floorY - groundTop) * 0.42,
      w: Math.max(44, Math.min(72, W * 0.058)),
    };

    // 地平线上前后两排树：后排小一点、淡一点，做纵深
    const r = mulberry(8823);
    const rows = [
      { y: groundTop - 8, s: u * 0.055, n: 11, a: 0.66, kinds: ['pine', 'tree', 'pine'] },
      { y: groundTop + 12, s: u * 0.088, n: 6, a: 0.97, kinds: ['tree', 'pine', 'tree'] },
    ];
    this.trees = [];
    for (const row of rows) {
      for (let i = 0; i < row.n; i++) {
        const slot = W / row.n;
        const x = (i + 0.5) * slot + (r() - 0.5) * slot * 0.66;
        this.trees.push({
          x,
          y: row.y + r() * 8,
          size: row.s * (0.78 + r() * 0.44),
          a: row.a * (0.85 + r() * 0.15),
          k: row.kinds[(r() * row.kinds.length) | 0],
        });
      }
    }
    this.trees.sort((a, b) => a.y - b.y);

    // 草叶和小花：越靠前越大，泥坑和食槽上不长
    const r2 = mulberry(57031);
    this.flora = [];
    for (let i = 0; i < 62; i++) {
      const x = r2() * W;
      const t = r2();
      const y = groundTop + 20 + t * (H - groundTop - 46);
      const nx = (x - this.pen.x) / (this.pen.rx * 1.25);
      const ny = (y - this.pen.y) / (this.pen.ry * 2.0);
      if (nx * nx + ny * ny < 1) continue;
      if (Math.abs(x - this.trough.x) < this.trough.w * 0.8 && Math.abs(y - this.trough.y) < 44) continue;
      const k = FLORA[(r2() * FLORA.length) | 0];
      const flo = FLOWER_KINDS.indexOf(k) >= 0;      // 碎花要更小更淡，别和能捡的混了
      this.flora.push({
        x, y,
        s: u * (0.024 + t * 0.034) * (0.85 + r2() * 0.45) * (flo ? 0.55 : 1),
        k,
        a: flo ? 0.34 + r2() * 0.16 : 0.55 + r2() * 0.30,
        flip: r2() < 0.45 ? -1 : 1,
      });
    }
    this.flora.sort((a, b) => a.y - b.y);
  },

  build() {
    this.layout();
    const c = document.createElement('canvas');
    c.width = Math.max(1, W * DPR);
    c.height = Math.max(1, H * DPR);
    const g = c.getContext('2d');
    g.setTransform(DPR, 0, 0, DPR, 0, 0);

    const horizon = groundTop;

    const atmo = (typeof World !== 'undefined' && ATMOS[World.atmoIdx]) ? ATMOS[World.atmoIdx] : ATMOS[0];

    // 天空（随天色与天气真正重绘！）
    const sky = g.createLinearGradient(0, 0, 0, horizon + 70);
    sky.addColorStop(0, atmo.sky[0]);
    sky.addColorStop(0.55, atmo.sky[1]);
    sky.addColorStop(1, atmo.sky[2]);
    g.fillStyle = sky;
    g.fillRect(0, 0, W, horizon + 90);

    // 远山
    this.hill(g, horizon - 2, H * 0.090, atmo.hills[0], 13, 0.0036);
    this.hill(g, horizon + 3, H * 0.068, atmo.hills[1], 47, 0.0053);

    // 草地
    const grass = g.createLinearGradient(0, horizon - 12, 0, H);
    grass.addColorStop(0, atmo.grass[0]);
    grass.addColorStop(0.26, atmo.grass[1]);
    grass.addColorStop(1, atmo.grass[2]);
    g.fillStyle = grass;
    g.fillRect(0, horizon - 12, W, H - horizon + 12);

    // 草地上的明暗斑
    for (let i = 0; i < 5; i++) {
      const y = horizon + (H - horizon) * (0.16 + i * 0.19);
      g.fillStyle = i % 2 ? 'rgba(255,255,255,.06)' : 'rgba(88,138,48,.05)';
      g.beginPath();
      g.ellipse(W * (0.18 + (i * 0.37) % 0.7), y, W * 0.58, (H - horizon) * 0.07, 0, 0, TAU);
      g.fill();
    }

    // 树（Noto 🌳 / 🌲）
    for (const t of this.trees) {
      if (!SCENERY.drawOn(g, t.k, t.x, t.y, t.size, { alpha: t.a })) break;
    }

    // 栅栏（只围后侧，不挡猪）
    this.fence(g, horizon + (H - horizon) * 0.055, W, atmo);

    // 泥坑
    this.mud(g, this.pen.x, this.pen.y, this.pen.rx, this.pen.ry, atmo);

    // 食槽
    this.troughDraw(g, this.trough.x, this.trough.y, this.trough.w, atmo);

    // 草叶 + 小花（Noto 🌿 🌱 🌾 🌷 🌼 🌸）
    for (const f of this.flora) {
      SCENERY.drawOn(g, f.k, f.x, f.y, f.s, { alpha: f.a, flip: f.flip });
    }

    // 底部压暗，让前景的猪更清楚
    const vg = g.createLinearGradient(0, H * 0.76, 0, H);
    vg.addColorStop(0, 'rgba(70,120,40,0)');
    vg.addColorStop(1, 'rgba(58,104,32,.15)');
    g.fillStyle = vg;
    g.fillRect(0, H * 0.76, W, H * 0.24);

    this.bg = c;

    if (SCENERY.ready('cloud') && !this.whiteCloud) {
      this.whiteCloud = whitened(SCENERY.images.cloud, 0.58);
    }

    // 云：只在第一次布局时生成，重排窗口不想让它们瞬移
    if (!this.clouds.length) {
      const u = Math.min(W, H);
      const base = clamp(Math.min(W * 0.20, H * 0.30), 76, 250);
      for (let i = 0; i < 6; i++) {
        this.clouds.push({
          x: rand(-160, W + 160),
          y: rand(H * 0.03, Math.max(40, groundTop * 0.58)),
          s: base * rand(0.55, 1.15),
          v: rand(3, 10),
          a: rand(0.72, 1),
          flip: Math.random() < 0.5 ? -1 : 1,
        });
      }
    }

    // 蝴蝶：在花丛那一带飘
    if (!this.bugs.length) {
      const u = Math.min(W, H);
      for (let i = 0; i < 3; i++) {
        this.bugs.push({
          x: rand(W * 0.1, W * 0.9),
          y: rand(groundTop + 40, floorY - 60),
          s: u * 0.040,
          t: rand(0, 100),
          vx: rand(-16, 16),
          vy: rand(-10, 10),
        });
      }
    }
  },

  hill(g, baseY, h, color, seed, freq) {
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(-60, baseY + 220);
    for (let x = -60; x <= W + 60; x += 8) {
      const y = baseY - h * (0.55 + 0.26 * Math.sin(x * freq + seed) + 0.15 * Math.sin(x * freq * 2.6 + seed * 2));
      g.lineTo(x, y);
    }
    g.lineTo(W + 60, baseY + 220);
    g.closePath();
    g.fill();
  },

  fence(g, y, w, atmo = ATMOS[0]) {
    const id = atmo.id;
    const dark = id === 'night' || id === 'twilight';
    const postFill = id === 'night' ? '#585c74' : id === 'twilight' ? '#8c7a98' : id === 'rainy' ? '#b8b6aa' : id === 'sunset' ? '#e8c49a' : '#f0e0c8';
    const railFill = id === 'night' ? '#666b84' : id === 'twilight' ? '#9c89a6' : id === 'rainy' ? '#c5c2b6' : id === 'sunset' ? '#f0cfa4' : '#f6e8d3';
    const strokeCol = dark ? 'rgba(28,24,48,.52)' : 'rgba(150,120,80,.32)';
    const step = Math.max(44, w / 24);
    const postH = Math.min(46, (H - groundTop) * 0.24);
    g.save();
    for (let x = -10; x < w + 20; x += step) {
      const h = postH * (0.78 + (x / w) * 0.02);
      g.fillStyle = dark ? 'rgba(18,22,36,.24)' : 'rgba(60,96,34,.14)';
      g.beginPath();
      g.ellipse(x + 4.5, y + 1, 7, 2.4, 0, 0, TAU);
      g.fill();

      g.fillStyle = postFill;
      g.strokeStyle = strokeCol;
      g.lineWidth = 1.3;
      roundRect(g, x, y - h, 9, h, 3.5);
      g.fill(); g.stroke();
    }
    for (let i = 0; i < 2; i++) {
      const yy = y - postH * (0.38 + i * 0.42);
      g.fillStyle = railFill;
      g.strokeStyle = strokeCol;
      g.lineWidth = 1.3;
      roundRect(g, -10, yy - 4, w + 20, 8, 4);
      g.fill(); g.stroke();
    }
    g.restore();
  },

  mud(g, x, y, rx, ry, atmo = ATMOS[0]) {
    const id = atmo.id;
    const dark = id === 'night' || id === 'twilight';
    const c0 = dark ? '#473a3c' : id === 'rainy' ? '#6d5742' : '#8a6a45';
    const c1 = dark ? '#544648' : id === 'rainy' ? '#7c644b' : '#9b7a52';
    const cFade = dark ? 'rgba(84,70,72,0)' : 'rgba(155,122,82,0)';
    g.save();
    const grd = g.createRadialGradient(x, y, ry * 0.2, x, y, rx);
    grd.addColorStop(0, c0);
    grd.addColorStop(0.7, c1);
    grd.addColorStop(1, cFade);
    g.fillStyle = grd;
    g.beginPath();
    g.ellipse(x, y, rx, ry, 0, 0, TAU);
    g.fill();
    g.strokeStyle = dark ? 'rgba(28,22,32,.48)' : 'rgba(120,92,58,.35)';
    g.lineWidth = 2;
    g.beginPath();
    g.ellipse(x, y, rx * 0.82, ry * 0.78, 0, 0, TAU);
    g.stroke();
    // 泥点
    const r = mulberry(4412);
    g.fillStyle = dark ? 'rgba(98,84,86,.42)' : 'rgba(132,102,62,.4)';
    for (let i = 0; i < 7; i++) {
      g.beginPath();
      g.ellipse(x + (r() - 0.5) * rx * 1.5, y + (r() - 0.5) * ry * 1.4,
        2 + r() * 4, 1.2 + r() * 2.4, 0, 0, TAU);
      g.fill();
    }
    g.restore();
  },

  troughDraw(g, x, y, w, atmo = ATMOS[0]) {
    const id = atmo.id;
    const dark = id === 'night' || id === 'twilight';
    g.save();
    // 影子
    g.fillStyle = dark ? 'rgba(14,18,32,.30)' : 'rgba(60,100,32,.16)';
    g.beginPath();
    g.ellipse(x, y + 4, w * 0.62, w * 0.15, 0, 0, TAU);
    g.fill();
    // 槽体
    const body = g.createLinearGradient(0, y - w * 0.34, 0, y + 2);
    body.addColorStop(0, dark ? '#8d6c64' : id === 'rainy' ? '#b89474' : '#e8b98a');
    body.addColorStop(1, dark ? '#634946' : id === 'rainy' ? '#916b4c' : '#c48d5c');
    g.fillStyle = body;
    g.beginPath();
    g.moveTo(x - w * 0.5, y - w * 0.30);
    g.lineTo(x + w * 0.5, y - w * 0.30);
    g.lineTo(x + w * 0.38, y + 1);
    g.lineTo(x - w * 0.38, y + 1);
    g.closePath();
    g.fill();
    g.strokeStyle = dark ? 'rgba(24,18,34,.55)' : 'rgba(140,96,56,.42)';
    g.lineWidth = 1.4;
    g.stroke();
    // 槽里的饲料
    g.fillStyle = dark ? '#8a6b48' : '#d9a45f';
    g.beginPath();
    g.ellipse(x, y - w * 0.30, w * 0.44, w * 0.10, 0, 0, TAU);
    g.fill();
    g.fillStyle = dark ? 'rgba(240,210,150,.38)' : 'rgba(255,236,180,.55)';
    for (let i = 0; i < 6; i++) {
      const r = mulberry(770 + i)();
      g.beginPath();
      g.arc(x + (r - 0.5) * w * 0.72, y - w * 0.31 + (r - 0.5) * w * 0.1, 1.6, 0, TAU);
      g.fill();
    }
    g.restore();
  },

  // 天空天体：晴天/樱花太阳、落日低阳与光束、暮色初星、夏夜弯月与满天星斗
  drawSky(g, t) {
    const atmo = ATMOS[World.atmoIdx] || ATMOS[0];
    const u = Math.min(W, H);
    const portrait = W / H < 0.78;
    const sx = W * (portrait ? 0.80 : 0.68);
    const sy = groundTop * (portrait ? 0.72 : 0.40);
    const s = Math.max(58, u * 0.16);

    // 阴雨天太阳藏进云层里
    if (atmo.id === 'rainy') return;

    // 暮色与夜晚：满天繁星 + 发光弯月 + 偶发流星
    if (atmo.id === 'night' || atmo.id === 'twilight') {
      const starN = atmo.id === 'night' ? 48 : 20;
      const sr = mulberry(9187);
      g.save();
      for (let i = 0; i < starN; i++) {
        const x = sr() * W;
        const y = sr() * Math.max(40, groundTop * 0.86);
        const rad = 0.8 + sr() * 1.8;
        const tw = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * (1.8 + sr() * 2.8) + sr() * TAU));
        g.globalAlpha = tw * (atmo.id === 'night' ? 0.92 : 0.55);
        g.fillStyle = sr() < 0.25 ? '#ffe8a8' : '#ffffff';
        g.beginPath(); g.arc(x, y, rad, 0, TAU); g.fill();
      }
      // 偶发流星（每 7 秒划过一次）
      if (atmo.id === 'night') {
        const cyc = t % 7;
        if (cyc < 0.65) {
          const p = cyc / 0.65;
          const mx = lerp(W * 0.18, W * 0.52, p), my = lerp(H * 0.06, groundTop * 0.62, p);
          const lg = g.createLinearGradient(mx, my, mx - 70, my - 34);
          lg.addColorStop(0, `rgba(255,250,220,${(1 - p) * 0.95})`);
          lg.addColorStop(1, 'rgba(255,250,220,0)');
          g.strokeStyle = lg; g.lineWidth = 2.2; g.lineCap = 'round';
          g.beginPath(); g.moveTo(mx, my); g.lineTo(mx - 70, my - 34); g.stroke();
        }
      }
      // 透明镂空真月牙（离屏 destination-out 抠出月牙，绝不遮挡云层与月晕）
      const mr = Math.max(24, s * 0.34);
      const mg = g.createRadialGradient(sx, sy, mr * 0.3, sx, sy, mr * 3.2);
      mg.addColorStop(0, atmo.id === 'night' ? 'rgba(255,244,188,.46)' : 'rgba(255,235,205,.28)');
      mg.addColorStop(1, 'rgba(255,244,188,0)');
      g.globalAlpha = 1;
      g.fillStyle = mg;
      g.beginPath(); g.arc(sx, sy, mr * 3.2, 0, TAU); g.fill();
      if (!this.moonCache) {
        const mc = document.createElement('canvas');
        mc.width = 160; mc.height = 160;
        const mg2 = mc.getContext('2d');
        mg2.fillStyle = '#fff4be';
        mg2.beginPath(); mg2.arc(80, 80, 56, 0, TAU); mg2.fill();
        mg2.globalCompositeOperation = 'destination-out';
        mg2.beginPath(); mg2.arc(104, 68, 48, 0, TAU); mg2.fill();
        this.moonCache = mc;
      }
      g.globalAlpha = atmo.id === 'night' ? 0.96 : 0.72;
      g.drawImage(this.moonCache, sx - mr * 1.4, sy - mr * 1.4, mr * 2.8, mr * 2.8);
      g.restore();
      return;
    }

    // 落日余晖：太阳沉低 + 暖橙红大光晕 + 斜射夕阳光柱
    if (atmo.id === 'sunset') {
      const sunY = groundTop * 0.78;
      g.save();
      const glow = g.createRadialGradient(sx, sunY, s * 0.15, sx, sunY, s * 2.4);
      glow.addColorStop(0, 'rgba(255,220,120,.78)');
      glow.addColorStop(0.45, 'rgba(255,138,76,.32)');
      glow.addColorStop(1, 'rgba(255,110,64,0)');
      g.fillStyle = glow;
      g.beginPath(); g.arc(sx, sunY, s * 2.4, 0, TAU); g.fill();
      // 柔和夕阳斜光束
      g.globalAlpha = 0.12;
      g.fillStyle = '#ffe599';
      for (let i = -1; i <= 1; i++) {
        g.beginPath();
        g.moveTo(sx + i * 24, sunY);
        g.lineTo(sx - 240 + i * 130, H);
        g.lineTo(sx - 150 + i * 130, H);
        g.closePath(); g.fill();
      }
      g.restore();
      if (!SCENERY.draw(g, 'sun', sx, sunY, s * 1.12, { rot: t * 0.03 })) {
        g.fillStyle = '#ff9d42';
        g.beginPath(); g.arc(sx, sunY, s * 0.36, 0, TAU); g.fill();
      }
      return;
    }

    // 晴朗白天 / 樱花微风
    const glow = g.createRadialGradient(sx, sy, s * 0.25, sx, sy, s * 1.45);
    glow.addColorStop(0, 'rgba(255,232,140,.42)');
    glow.addColorStop(0.55, 'rgba(255,238,170,.16)');
    glow.addColorStop(1, 'rgba(255,240,180,0)');
    g.fillStyle = glow;
    g.beginPath(); g.arc(sx, sy, s * 1.45, 0, TAU); g.fill();
    if (!SCENERY.draw(g, 'sun', sx, sy, s, { rot: t * 0.045 })) {
      g.fillStyle = '#ffd451';
      g.beginPath(); g.arc(sx, sy, s * 0.33, 0, TAU); g.fill();
    }
  },

  drawClouds(g, dt) {
    const atmo = ATMOS[World.atmoIdx] || ATMOS[0];
    const im = atmo.darkCloud && SCENERY.ready('cloud') ? SCENERY.images.cloud : this.whiteCloud;
    if (!im) return;
    for (const c of this.clouds) {
      c.x += c.v * (atmo.id === 'rainy' ? 1.8 : 1) * dt;
      if (c.x > W + 220) c.x = -220;
      g.save();
      g.globalAlpha = c.a * (atmo.cloudAlpha ?? 0.9);
      g.translate(c.x, c.y);
      g.scale(c.flip, 1);
      g.drawImage(im, -c.s / 2, -c.s / 2, c.s, c.s * (im.height / im.width));
      g.restore();
    }
  },

  // 鸟：偶尔横穿一趟（画在太阳前面）
  drawBirds(g, dt) {
    if (Math.random() < dt * 0.05 && this.birds.length < 3) {
      const dir = Math.random() < 0.5 ? 1 : -1;
      this.birds.push({
        x: dir > 0 ? -40 : W + 40,
        y: rand(H * 0.06, Math.max(60, groundTop * 0.55)),
        v: dir * rand(26, 46),
        s: rand(18, 30) * UNIT,
        t: rand(0, 10),
      });
    }
    for (let i = this.birds.length - 1; i >= 0; i--) {
      const b = this.birds[i];
      b.x += b.v * dt;
      b.t += dt;
      if (b.x < -80 || b.x > W + 80) { this.birds.splice(i, 1); continue; }
      SCENERY.draw(g, 'bird', b.x, b.y + Math.sin(b.t * 1.8) * 5, b.s, {
        flip: b.v > 0 ? 1 : -1, alpha: 0.9,
      });
    }
  },

  // 蝴蝶：在花丛一带绕来绕去，画在猪前面
  drawBugs(g, dt) {
    for (const b of this.bugs) {
      b.t += dt;
      b.x += (b.vx + Math.sin(b.t * 1.3) * 22) * dt;
      b.y += (b.vy + Math.cos(b.t * 1.7) * 14) * dt;
      if (b.x < W * 0.06 || b.x > W * 0.94) b.vx *= -1;
      if (b.y < groundTop + 24 || b.y > floorY - 26) b.vy *= -1;
      b.x = clamp(b.x, W * 0.04, W * 0.96);
      b.y = clamp(b.y, groundTop + 20, floorY - 24);
      const flap = 0.62 + 0.38 * Math.abs(Math.sin(b.t * 9.5));
      SCENERY.draw(g, 'butterfly', b.x, b.y, b.s, {
        sx: (b.vx > 0 ? 1 : -1) * flap, alpha: 0.95,
      });
    }
  },
};

// 小整数随机数发生器（背景里那些静态细节用，保证每次布局一致）
function mulberry(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ------------------------------ 猪 ------------------------------ */
let uid = 0;

class Pig {
  constructor(data, i, n) {
    this.id = ++uid;
    this.login = data.login;
    this.commits = data.commits;

    this.index = i;

    const t = n <= 1 ? 0.5 : i / (n - 1);
    this.x = lerp(W * 0.16, W * 0.84, t) + rand(-20, 20);
    this.y = lerp(groundTop + PIG_BASE * 0.75, floorY - 6, (i * 0.37) % 1);
    this.vx = 0; this.vy = 0;

    // 贡献越多，猪越大（对数压缩，防止一个巨无霸把别人挤没）
    this.base = (0.62 + Math.log2(1 + data.commits) * 0.055) * baseScale(n);
    this.facing = Math.random() < 0.5 ? -1 : 1;

    this.st = rand(0, 10);
    this.phase = rand(0, FRAMES);

    this.state = 'idle';
    this.stateT = rand(0.2, 1.6);
    this.tx = this.x;
    this.ty = this.y;

    this.sx = 1; this.sy = 1;
    this.lift = 0; this.rot = 0; this.tilt = 0;
    this.alpha = 1; this.tint = 0;

    this.act = null;
    this.actT = 0;

    this.px = this.x; this.py = this.y;   // 上一帧位置，用来判断移动方向
    this.cool = rand(0.6, 2.4);       // 顶牛冷却
    this.duel = null;                 // { with, t }
    this.dizzy = 0;
    this.hitT = 0;                    // 刚被撞到的那一下（压扁一下）
    this.food = 0;                    // 吃到的个数，攒够 SKILL_CAP 就蓄满
    this.digestT = 0;                 // 刚吃完，先嚼一会儿再去找下一个
    this.charged = false;
    this.targetFood = null;
    this.foodScan = 0;
    this.knock = 0;                   // 被必杀篮球砸倒，躺着的时间
    this.fight = null;                // 擂台单挑时的状态（Arena 接管）

    // 体力：顶牛 / 挨篮球都会掉，没人打它就慢慢回血
    this.hpMax = 100;
    this.hp = 100;
    this.hpGhost = 100;               // 慢半拍追上 hp，用来画「刚掉的那一截」
    this.hpShow = 0;                  // 血条还挂在头顶上的剩余时间
    this.hpFlash = 0;                 // 刚挨打那一下的抖动

    this.happy = 0;
    this.label = 0;                   // 名字浮出剩余时间
    this.king = false;
    this.speed = 0;

    // 随机性格与动态随机状态
    this.trait = pick(TRAITS);
    this.wins = 0;
    this.eaten = 0;
    this.buffKind = null;             // giant | tiny | turbo | shield
    this.buffT = 0;
    this.scaleCur = 1;
    this.zoomT = 0;
    this.soloNapT = 0;
    this.soloDanceT = 0;
    this.spotlightT = 0;
    this.dead = false;
    this.elimRank = 0;
    this.kills = 0;
    this.lastHitBy = null;
    this.skillCd = rand(0.9, 2.0);
    this.cool = rand(0.6, 2.4) / this.trait.aggro;
  }

  depth() {
    const t = clamp((this.y - groundTop) / Math.max(1, floorY - groundTop), 0, 1);
    return 0.76 + t * 0.30;
  }
  size() { return PIG_BASE * this.depth() * this.base * this.scaleCur * UNIT; }

  applyBuff(kind, dur) {
    this.buffKind = kind;
    this.buffT = dur;
    this.label = Math.max(this.label, 3.2);
  }

  skillCap() { return BR.active ? 2 : SKILL_CAP; }

  moodText() {
    if (this.dead) return `已淘汰 #${this.elimRank}`;
    if (this.fight) return '擂台激战';
    if (this.knock > 0) return '倒地缓神';
    if (this.duel) return '顶牛中';
    if (this.napping) return '呼呼大睡';
    if (this.buffKind === 'giant') return '巨无霸化';
    if (this.buffKind === 'tiny') return '迷你加速';
    if (this.buffKind === 'turbo') return '暴走冲刺';
    if (this.buffKind === 'shield') return '幸运护盾';
    if (this.zoomT > 0) return '发疯跑酷';
    if (this.charged) return '蓄力已满';
    if (this.state === 'seek') return '冲向零食';
    if (this.state === 'dance') return '摇摆蹦迪';
    if (this.happy > 0.3) return '超开心';
    return '悠哉闲逛';
  }
  cx() { return this.x; }
  head() {
    const s = this.size();
    return { x: this.x + this.facing * s * 0.08, y: this.y - this.lift - s * 0.80 };
  }
  top() { return this.y - this.lift - this.size() * ART_TOP; }

  /* ---------------- 体力 ---------------- */
  /* 挨打：掉血 + 头顶飘个 -N，血条自己挂出来几秒 */
  damage(n, from) {
    if (n <= 0 || this.hp <= 0) return 0;
    if (this.buffKind === 'shield' && this.buffT > 0 && n >= 10) {
      this.buffKind = null;
      this.buffT = 0;
      const s = this.size();
      World.pop(this.x, this.y - this.lift - s * 1.02, '护盾挡下!', '#388ad4');
      World.rings.push({ x: this.x, y: this.y - s * 0.42, t: 0, r: s * 0.85, color: '#7cc6ff' });
      World.burst(this.x, this.y - s * 0.45, 9, '#9fd8ff', { speed: 1.0, up: 80 });
      Sfx.shieldBlock(this.x);
      return 0;
    }
    const s = this.size();
    if (from && from !== this) this.lastHitBy = from;
    const before = this.hp;
    this.hp = Math.max(0, this.hp - n);
    this.hpShow = Math.max(this.hpShow, BR.active ? 99 : 3.4);
    this.hpFlash = 0.4;
    World.pop(
      this.x + rand(-s * 0.12, s * 0.12),
      this.y - this.lift - s * 0.98,
      `-${Math.round(before - this.hp)}`,
      '#ff3f6d'
    );
    World.burst(this.x, this.y - this.lift - s * 0.5, 4, '#ff9ab2', { speed: 0.5, up: 60 });
    if (this.hp <= 0) {
      if (BR.active) BR.eliminate(this, from || this.lastHitBy);
      else this.exhaust();
    }
    return before - this.hp;
  }

  /* 体力见底：不是挂掉，是累趴，喘口气再满血站起来 */
  exhaust() {
    if (this.knock > 0) return;
    this.knock = KNOCK_TIME;
    this.dizzy = Math.max(this.dizzy, KNOCK_TIME);
    this.hitT = 0.45;
    this.happy = 0;
    this.charged = false;
    this.food = 0;
    this.digestT = 0;
    this.act = null;
    this.targetFood = null;
    this.state = 'idle';
    this.stateT = KNOCK_TIME;
    const s = this.size();
    World.pop(this.x, this.y - s * 1.06, '没劲了', '#ff6b7f');
    World.rings.push({ x: this.x, y: this.y - s * 0.4, t: 0, r: s * 0.7, color: '#ffd9df' });
    toast(`${this.login} 累趴了`);
  }

  /* ---------------- 擂台单挑 ---------------- */
  /* 上擂台：自己那套闲逛逻辑全部让位给 Arena，只做「冲 / 挡 / 闪 / 挨打」 */
  startFight(foe, color) {
    this.fight = {
      hp: ARENA_HP,
      st: 0,
      state: 'idle',
      vx: 0,
      hitRot: 0,
      homeX: this.x,
      foe,
      color,
    };
    this.duel = null;
    this.act = null;
    this.targetFood = null;
    this.charged = false;
    this.food = 0;
    this.digestT = 0;
    this.dizzy = 0;
    this.knock = 0;
    this.hitT = 0;
    this.happy = 0;
    this.tint = 0;
    this.alpha = 1;
    this.facing = sgn(foe.x - this.x) || 1;
    this.state = 'idle';
  }

  endFight() {
    this.fight = null;
    this.sx = 1; this.sy = 1; this.lift = 0; this.rot = 0; this.tilt = 0;
    this.alpha = 1;                   // 倒地时压到 0.84，散场要还回去
    this.state = 'idle';
    this.stateT = rand(0.6, 1.6);
  }

  stepFight(dt) {
    const f = this.fight;
    const s = this.size();
    f.st += dt;
    f.vx = damp(f.vx, 0, 6, dt);

    // 每帧重置姿态，状态机再往上叠
    this.sx = 1; this.sy = 1;
    this.lift = 0; this.rot = 0; this.tilt = 0;
    this.speed = 0;
    this.facing = sgn(f.foe.x - this.x) || this.facing;

    switch (f.state) {
      case 'idle': {
        // 喘气 + 慢慢回到自己的半场
        const b = Math.sin(clock * 2.6 + this.id * 1.7);
        this.sy = 1 + b * 0.018;
        this.sx = 1 - b * 0.012;
        this.x = damp(this.x, f.homeX, 2.2, dt);
        this.napping = false;
        break;
      }
      case 'charge': {
        const t = clamp(f.st / 0.42, 0, 1);
        this.x -= this.facing * 60 * dt;          // 往后蹲，压得越低冲得越猛
        this.sx = 1 + 0.12 * t;
        this.sy = 1 - 0.10 * t;
        this.rot = -this.facing * 8 * t;
        if (t >= 1) { f.state = 'dash'; f.st = 0; }
        break;
      }
      case 'dash': {
        this.x += this.facing * 780 * UNIT * dt;
        this.sx = 0.92; this.sy = 1.06;
        this.rot = this.facing * 7;
        this.lift = Math.abs(Math.sin(f.st * 26)) * s * 0.06;
        if (Math.random() < dt * 18) {
          World.burst(this.x - this.facing * s * 0.26, this.y, 1, '#e8dcc4', { speed: 0.3, up: 20 });
        }
        const reach = (s + f.foe.size()) * 0.42;
        if (Math.abs(f.foe.x - this.x) <= reach) Arena.hit(this, f.foe);
        else if (f.st > 1.05) { f.state = 'recoil'; f.st = 0; }
        break;
      }
      case 'recoil': {
        const t = clamp(f.st / 0.36, 0, 1);
        this.x -= this.facing * 240 * (1 - t) * dt;
        this.sx = lerp(1.12, 1, t);
        this.sy = lerp(0.90, 1, t);
        if (t >= 1) { f.state = 'idle'; f.st = 0; }
        break;
      }
      case 'hit': {
        const t = clamp(f.st / 0.5, 0, 1);
        this.x += f.vx * dt;
        this.rot = f.hitRot * (1 - (1 - Math.pow(1 - t, 3)));
        this.sy = 1 - Math.sin(t * Math.PI) * 0.12;
        this.sx = 1 + Math.sin(t * Math.PI) * 0.10;
        if (t >= 1) { f.state = 'idle'; f.st = 0; this.rot = 0; }
        break;
      }
      case 'block': {
        const t = clamp(f.st / 0.34, 0, 1);
        this.x += f.vx * dt;
        this.sy = 1 - Math.sin(t * Math.PI) * 0.06;
        this.sx = 1 + Math.sin(t * Math.PI) * 0.09;
        this.rot = -this.facing * 5 * (1 - t);
        if (t >= 1) { f.state = 'idle'; f.st = 0; }
        break;
      }
      case 'dodge': {
        const t = clamp(f.st / 0.42, 0, 1);
        this.lift = Math.sin(t * Math.PI) * s * 0.16;   // 往侧后方一跳
        this.rot = -this.facing * 10 * Math.sin(t * Math.PI);
        if (t >= 1) { f.state = 'idle'; f.st = 0; }
        break;
      }
      case 'ko': {
        const t = clamp(f.st / 0.7, 0, 1);
        const e = 1 - Math.pow(1 - t, 3);
        this.rot = f.hitRot * 0.8 * e;
        this.sy = lerp(1, 0.62, e);
        this.sx = lerp(1, 1.18, e);
        this.alpha = lerp(1, 0.84, e);
        this.lift = -s * 0.06 * e;
        break;
      }
      case 'cheer': {
        const b = Math.abs(Math.sin(f.st * 7));
        this.lift = b * s * 0.22;
        this.sy = 1 + b * 0.06;
        this.sx = 1 - b * 0.04;
        this.rot = Math.sin(f.st * 7) * 5;
        this.happy = 0.4;
        this.x = damp(this.x, f.homeX, 1.8, dt);
        break;
      }
    }

    this.clampIn();
  }

  /* ---------------- 状态机 ---------------- */
  update(dt, mode) {
    this.st += dt;
    this.cool = Math.max(0, this.cool - dt);
    this.digestT = Math.max(0, this.digestT - dt);
    this.dizzy = Math.max(0, this.dizzy - dt);
    this.happy = Math.max(0, this.happy - dt);
    this.label = Math.max(0, this.label - dt);

    if (this.buffT > 0) {
      this.buffT = Math.max(0, this.buffT - dt);
      if (this.buffT === 0) this.buffKind = null;
    }
    const targetScale = this.buffKind === 'giant' ? 1.38 : this.buffKind === 'tiny' ? 0.68 : 1;
    this.scaleCur = damp(this.scaleCur, targetScale, 5.5, dt);
    if (this.zoomT > 0) this.zoomT = Math.max(0, this.zoomT - dt);
    if (this.spotlightT > 0) this.spotlightT = Math.max(0, this.spotlightT - dt);
    if (this.soloNapT > 0) {
      this.soloNapT = Math.max(0, this.soloNapT - dt);
      if (this.soloNapT === 0 && this.state === 'nap' && mode === 'calm') {
        this.state = 'idle'; this.stateT = rand(0.6, 1.5);
      }
    }
    if (this.soloDanceT > 0) {
      this.soloDanceT = Math.max(0, this.soloDanceT - dt);
      if (this.soloDanceT === 0 && this.state === 'dance' && mode === 'calm') {
        this.state = 'idle'; this.stateT = rand(0.6, 1.4);
      }
    }

    this.hpShow = Math.max(0, this.hpShow - dt);
    this.hpFlash = Math.max(0, this.hpFlash - dt);
    this.hpGhost = damp(this.hpGhost, this.hp, 4.5, dt);
    if (this.dead) return;
    if (!BR.active) {
      if (this.hp <= 0 && this.knock <= 0) {
        this.hp = this.hpMax;
        this.hpGhost = this.hpMax;
        this.hpShow = 1.6;
      } else if (this.hpShow <= 0 && this.hp < this.hpMax) {
        const regen = this.trait.id === 'slacker' ? 0.075 : 0.04;
        this.hp = Math.min(this.hpMax, this.hp + this.hpMax * regen * dt);
      }
    } else {
      this.hpShow = 99;
    }

    // 每帧重置姿态，再由动作叠加（不累积，避免漂移）
    this.sx = 1; this.sy = 1;
    this.lift = 0; this.rot = 0; this.tilt = 0;
    this.alpha = 1;
    this.tint = damp(this.tint, 0, 6, dt);
    this.speed = 0;
    this.napping = false;

    // 擂台上：闲逛 / 找吃的 / 群体模式统统让位，只演单挑
    if (this.fight) { this.stepFight(dt); return; }

    // 被篮球砸倒：躺够时间才起来，起身前啥也不干
    if (this.knock > 0) { this.applyPose(dt); return; }

    if (this.duel) { this.updateDuel(dt); this.applyPose(dt); return; }

    // 全员蓄满即放专属主动技能（普通猪也能放！）
    if (this.charged && mode === 'calm' && this.state !== 'nap' && !this.duel && !this.fight && this.knock <= 0) {
      this.skillCd -= dt;
      if (this.skillCd <= 0) {
        if (!this.castSkill()) this.skillCd = 0.6;
      }
    }

    // 大逃杀 AI（全图无缩圈）：抢物资蓄技能 + 主动追击最近对手
    if (BR.active && !BR.over && this.state !== 'nap' && !this.duel && this.knock <= 0) {
      this.seekFood(dt);
      const rushRate = World.pigs.length <= 3 ? 2.8 : 1.7;
      if (this.state !== 'seek' && Math.random() < dt * rushRate) {
        const foe = World.pigs
          .filter((q) => q !== this && !q.dead && !q.duel && q.knock <= 0)
          .sort((a, b) => dist2(a, this) - dist2(b, this))[0];
        if (foe) {
          this.state = 'walk';
          this.tx = foe.x + rand(-18, 18);
          this.ty = foe.y + rand(-12, 12);
          if (World.pigs.length <= 3) this.zoomT = Math.max(this.zoomT, 0.45);
        }
      }
    } else if (mode === 'calm' && this.state !== 'nap') {
      this.seekFood(dt);
    }

    switch (this.state) {
      case 'walk': this.doWalk(dt); break;
      case 'idle': this.doIdle(dt); break;
      case 'graze': this.doGraze(dt); break;
      case 'nap': this.doNap(dt); break;
      case 'dance': this.doDance(dt); break;
      case 'flee': this.doFlee(dt); break;
      case 'seek': this.doSeek(dt); break;
      default: this.doIdle(dt); break;
    }

    // 群体模式对个体状态的牵引
    if (mode === 'parade' || mode === 'feast' || mode === 'nap' || mode === 'dance' || mode === 'panic') {
      this.followMode(dt, mode);
    }

    this.applyPose(dt);
  }

  applyPose(dt) {
    // 走动时的上下颠簸
    const s = this.size();
    if (this.speed > 6) {
      const k = Math.min(1, this.speed / 90);
      this.lift += Math.abs(Math.sin(this.st * 8.5)) * s * 0.045 * k;
      this.rot += Math.sin(this.st * 8.5) * 1.4 * k;
      this.tilt += Math.sin(this.st * 4.2) * 1.2 * k;
    }
    // 晕眩 / 开心 / 抹红
    if (this.dizzy > 0) {
      this.tilt += Math.sin(this.st * 12) * 7;
      this.alpha = 0.9;
    }
    if (this.happy > 0) {
      this.lift += Math.abs(Math.sin(this.st * 11)) * s * 0.09;
    }
    // 撞上那一下：先压扁再弹回来
    if (this.hitT > 0) {
      this.hitT = Math.max(0, this.hitT - dt);
      const k = this.hitT / 0.45;
      this.sy *= 1 - 0.17 * k;
      this.sx *= 1 + 0.13 * k;
    }
    // 被必杀篮球砸中：先弹一下，再整个翻倒躺平
    if (this.knock > 0) {
      this.knock = Math.max(0, this.knock - dt);
      const k = clamp((KNOCK_TIME - this.knock) / 0.5, 0, 1);
      const e = 1 - Math.pow(1 - k, 3);
      this.rot += -this.facing * 84 * e;
      this.tilt += Math.sin(this.st * 9) * 5 * (1 - k * 0.6);
      // 转轴在身体中间，翻过去以后脚会离地 —— 往下沉一点才像躺在地上
      this.lift += Math.sin(k * Math.PI) * s * 0.12 - s * 0.30 * e;
      this.sy *= 1 - 0.06 * e;
      this.sx *= 1 + 0.06 * e;
    }
    if (this.act) this.runAct(dt, s);
  }

  /* ---------------- 全员专属主动技能 ---------------- */
  castSkill() {
    const foes = World.pigs.filter((q) => q !== this && !q.dead && !q.fight);
    if (!foes.length) return false;
    const sorted = [...foes].sort((a, b) => dist2(a, this) - dist2(b, this));
    const near = sorted[0];
    const s = this.size();
    const tid = this.trait.id;

    this.charged = false;
    this.food = 0;
    this.skillCd = BR.active ? rand(0.55, 1.15) : rand(1.4, 2.6);
    this.happy = 1.2;
    this.label = Math.max(this.label, 3.0);
    Sfx.skillCast(this.x, tid);

    if (tid === 'foodie') {
      const tgs = sorted.slice(0, Math.min(3, sorted.length));
      tgs.forEach((tg, idx) => {
        World.after(() => {
          if (this.dead || tg.dead || (BR.active && BR.over)) return;
          World.spawnShot(this, tg, pick(['apple', 'peach', 'corn']), BR.active ? 26 : 18, false);
        }, idx * 140);
      });
      World.pop(this.x, this.y - s * 1.05, '果蔬连射!', '#c85519');
      log(`<b>${esc(this.login)}</b>[干饭王] 发动技能 <b>果蔬连射</b>！`, 'ult');
    } else if (tid === 'brawler') {
      const dx = near.x - this.x, dy = near.y - this.y, d = Math.hypot(dx, dy) || 1;
      const leap = Math.min(d * 0.72, 220 * UNIT);
      this.x = clamp(this.x + (dx / d) * leap, 36, W - 36);
      this.y = clamp(this.y + (dy / d) * leap * 0.65, groundTop + 34, floorY - 6);
      this.facing = sgn(dx);
      near.hitT = 0.45; near.dizzy = Math.max(near.dizzy, 1.4);
      near.x = clamp(near.x + (dx / d) * 95, 36, W - 36);
      near.y = clamp(near.y + (dy / d) * 45, groundTop + 34, floorY - 6);
      near.damage(BR.active ? 36 : 24, this);
      World.shake = Math.max(World.shake, 1.05);
      World.rings.push({ x: near.x, y: near.y - near.size() * 0.4, t: 0, r: s * 1.05, color: '#ff5e84' });
      World.burst(near.x, near.y - near.size() * 0.4, 14, '#ff7aa2', { speed: 1.3, up: 120 });
      World.pop(this.x, this.y - s * 1.05, '野猪冲锋!', '#c92a5e');
      log(`<b>${esc(this.login)}</b>[好斗] 发动 <b>野猪冲锋</b> 狠撞了 <b>${esc(near.login)}</b>！`, 'duel');
    } else if (tid === 'slacker') {
      this.hp = Math.min(this.hpMax, this.hp + 22);
      this.hpShow = Math.max(this.hpShow, 3.0);
      World.rings.push({ x: this.x, y: this.y - s * 0.35, t: 0, r: 175 * UNIT, color: '#8ab4ff' });
      let hitN = 0;
      for (const q of foes) {
        if (Math.hypot(q.x - this.x, q.y - this.y) < 195 * UNIT) {
          q.damage(BR.active ? 20 : 12, this);
          if (!q.dead) { q.state = 'nap'; q.soloNapT = 2.4; q.dizzy = Math.max(q.dizzy, 1.2); }
          hitN++;
        }
      }
      World.pop(this.x, this.y - s * 1.05, '催眠呼噜 +22', '#4468b8');
      log(`<b>${esc(this.login)}</b>[摸鱼王] 发动 <b>催眠打呼</b> 回血并放倒 ${hitN} 头猪`, 'mystery');
    } else if (tid === 'hyper') {
      this.act = { kind: 'roll', dur: 1.1 }; this.actT = 0;
      this.zoomT = Math.max(this.zoomT, 3.5);
      World.rings.push({ x: this.x, y: this.y - s * 0.35, t: 0, r: 185 * UNIT, color: '#ffd452' });
      World.burst(this.x, this.y - s * 0.4, 16, '#ffe599', { speed: 1.5, up: 130 });
      for (const q of foes) {
        const dx = q.x - this.x, dy = q.y - this.y, dd = Math.hypot(dx, dy);
        if (dd < 205 * UNIT && dd > 0.1) {
          q.x = clamp(q.x + (dx / dd) * 105, 36, W - 36);
          q.y = clamp(q.y + (dy / dd) * 52, groundTop + 34, floorY - 6);
          q.dizzy = Math.max(q.dizzy, 1.1);
          q.damage(BR.active ? 28 : 18, this);
        }
      }
      World.pop(this.x, this.y - s * 1.05, '旋风乱撞!', '#b57100');
      log(`<b>${esc(this.login)}</b>[多动症] 发动 <b>旋风乱撞</b> 扫飞四周！`, 'ult');
    } else if (tid === 'lucky') {
      World.spawnShot(this, near, 'ball', BR.active ? 32 : 22, true);
      if (Math.random() < 0.42) this.applyBuff('shield', 12);
      World.pop(this.x, this.y - s * 1.05, '幸运灌篮!', '#1d824b');
      log(`<b>${esc(this.login)}</b>[欧皇猪] 甩出一记 <b>幸运弹射球</b> 砸向 <b>${esc(near.login)}</b>！`, 'ult');
    } else {
      World.rings.push({ x: this.x, y: this.y - s * 0.4, t: 0, r: 195 * UNIT, color: '#c48eff' });
      World.burst(this.x, this.y - s * 0.4, 18, '#d4a6ff', { speed: 1.4, up: 140 });
      for (const q of foes) {
        if (Math.hypot(q.x - this.x, q.y - this.y) < 210 * UNIT) {
          q.damage(BR.active ? 24 : 15, this);
          if (!q.dead) { q.state = 'dance'; q.soloDanceT = 2.6; }
        }
      }
      World.pop(this.x, this.y - s * 1.05, '星光尬舞波!', '#7b42c9');
      log(`<b>${esc(this.login)}</b>[戏精] 发动 <b>星光尬舞波</b> 闪晕全场！`, 'mystery');
    }
    return true;
  }

  /* ---------------- 找吃的 ---------------- */
  seekFood(dt) {
    if (this.digestT > 0) return;
    if (this.charged || this.food >= this.skillCap()) return;

    const f = this.targetFood;
    if (f && !f.dead) {
      if (this.state !== 'seek' && this.state !== 'graze') this.state = 'seek';
      return;
    }
    this.targetFood = null;

    // 不用每帧扫全场，隔几百毫秒找一次就够
    this.foodScan -= dt;
    if (this.foodScan > 0) return;
    this.foodScan = rand(0.25, 0.55);

    const reach = Math.max(155, this.size() * 4.1) * this.trait.sight;
    let best = null, bd = reach * reach;
    for (const q of World.food) {
      if (q.dead) continue;
      const dx = q.x - this.x;
      const dy = (q.y - this.y) * 1.65;
      const mul = q.special ? 0.25 : 1;
      const d2 = (dx * dx + dy * dy) * mul;
      if (d2 < bd) { bd = d2; best = q; }
    }
    if (best) {
      this.targetFood = best;
      this.state = 'seek';
      this.act = null;
    }
  }

  doSeek(dt) {
    const f = this.targetFood;
    if (!f || f.dead) {
      this.targetFood = null;
      this.state = 'idle';
      this.stateT = rand(0.4, 1.2);
      return;
    }
    const s = this.size();
    const dx = f.x - this.x, dy = f.y - this.y;
    const d = Math.hypot(dx, dy) || 1;
    if (d < s * 0.26) { this.eatFood(f); return; }
    const boost = (this.buffKind === 'turbo' ? 1.55 : this.buffKind === 'tiny' ? 1.4 : 1) * (this.zoomT > 0 ? 1.6 : 1);
    const sp = 92 * UNIT * this.trait.seekSp * boost;
    this.speed = sp;
    const step = Math.min(d, sp * dt);
    this.x += (dx / d) * step;
    this.y += (dy / d) * step;
    this.facing = sgn(dx);
    this.rot = 2;
    this.clampIn();
  }

  eatFood(f) {
    f.dead = true;
    this.targetFood = null;
    this.eaten += 1;
    this.digestT = this.trait.id === 'foodie' ? 0.55 : 0.9;
    this.state = 'graze';
    this.stateT = 0.72;
    this.happy = 1.0;

    if (this.trait.id === 'foodie' && this.hp < this.hpMax) {
      this.hp = Math.min(this.hpMax, this.hp + 8);
    }

    if (f.special === 'golden') {
      this.food = this.skillCap();
      this.charged = true;
      this.hp = Math.min(this.hpMax, this.hp + 25);
      this.happy = 2.4;
      Sfx.golden(f.x);
      World.burst(f.x, f.y - 10, 20, '#ffd447', { speed: 1.5, up: 160 });
      World.burst(f.x, f.y - 10, 10, '#ff85a9', { speed: 1.1, up: 120 });
      World.rings.push({ x: this.x, y: this.y - this.size() * 0.35, t: 0, r: this.size() * 1.15, color: '#ffcb3d' });
      World.pop(f.x, f.y - f.s * 0.9, '黄金满能!', '#d98200');
      log(`<b>${esc(this.login)}</b> 抢到了<b>黄金果</b>，瞬间满能回血！`, 'food');
      toast(`${this.login} 抢到黄金果！`);
      return;
    }

    if (f.special === 'mystery') {
      this.food = Math.min(this.skillCap(), this.food + 1);
      const s = this.size();
      World.rings.push({ x: this.x, y: this.y - s * 0.35, t: 0, r: s * 1.05, color: '#a87bff' });
      World.burst(f.x, f.y - 8, 15, '#c29eff', { speed: 1.35, up: 150 });
      const roll = randi(0, 7);
      Sfx.mystery(f.x, roll);
      if (roll === 0) {
        this.applyBuff('giant', 12);
        World.pop(this.x, this.y - s * 1.0, '巨无霸!', '#d9534f');
        log(`<b>${esc(this.login)}</b> 开出盲盒【巨无霸】，体型暴涨！`, 'mystery');
        toast(`${this.login} 变成巨无霸了！`);
      } else if (roll === 1) {
        this.applyBuff('tiny', 12);
        World.pop(this.x, this.y - s * 1.0, '迷你加速!', '#388ad4');
        log(`<b>${esc(this.login)}</b> 开出盲盒【迷你化】，溜得飞快！`, 'mystery');
        toast(`${this.login} 缩成迷你加速猪！`);
      } else if (roll === 2) {
        this.applyBuff('turbo', 9);
        this.zoomT = 4.5;
        World.pop(this.x, this.y - s * 1.0, '暴走模式!', '#e59417');
        log(`<b>${esc(this.login)}</b> 开出盲盒【暴走饮料】，全场狂飙！`, 'mystery');
        toast(`${this.login} 进入暴走模式！`);
      } else if (roll === 3) {
        this.applyBuff('shield', 18);
        World.pop(this.x, this.y - s * 1.0, '幸运护盾!', '#2a85d6');
        log(`<b>${esc(this.login)}</b> 开出盲盒【幸运护盾】，能硬扛一次重击！`, 'mystery');
        toast(`${this.login} 获得幸运护盾`);
      } else if (roll === 4) {
        this.food = this.skillCap();
        this.charged = true;
        World.pop(this.x, this.y - s * 1.0, '瞬间满能!', '#e59417');
        log(`<b>${esc(this.login)}</b> 开出盲盒【超级充能】，直接蓄满！`, 'mystery');
        toast(`${this.login} 盲盒瞬间蓄满！`);
      } else if (roll === 5) {
        for (let i = 0; i < 4; i++) World.spawnFood({ near: { x: this.x, y: this.y } });
        World.pop(this.x, this.y - s * 1.0, '零食爆仓!', '#469b42');
        log(`<b>${esc(this.login)}</b> 开出盲盒【零食大礼包】，四周掉了一地吃的！`, 'mystery');
        toast('盲盒爆出一堆零食！');
      } else if (roll === 6) {
        this.dizzy = 2.2;
        this.act = { kind: 'roll', dur: 1.2 }; this.actT = 0;
        World.pop(this.x, this.y - s * 1.0, '晕头转向!', '#9b5de5');
        log(`<b>${esc(this.login)}</b> 开出整蛊盲盒，原地转晕了！`, 'mystery');
        toast(`${this.login} 踩到整蛊盲盒！`);
      } else {
        this.state = 'dance'; this.soloDanceT = 4.2;
        let joined = 0;
        for (const q of World.pigs) {
          if (q === this || q.duel || q.fight || q.knock > 0) continue;
          if (Math.hypot(q.x - this.x, q.y - this.y) < 260 && joined < 4) {
            q.state = 'dance'; q.soloDanceT = 4.2; q.happy = 2; joined++;
          }
        }
        World.pop(this.x, this.y - s * 1.0, '传染蹦迪!', '#eb547d');
        log(`<b>${esc(this.login)}</b> 开出盲盒【蹦迪磁带】，带飞附近 ${joined} 头猪一起摇！`, 'mystery');
        toast('盲盒触发传染蹦迪！');
      }
      return;
    }

    const bonus = (this.trait.id === 'lucky' && Math.random() < 0.28) ? 2 : 1;
    this.food += bonus;
    Sfx.eat(f.x);

    World.burst(f.x, f.y - 4, 7, pick(['#ffd6e8', '#ffe9a8', '#c8f0a8']), {
      speed: 0.9, up: 110, g: 130, size: 0.8,
    });
    World.pop(f.x, f.y - f.s * 0.8, bonus > 1 ? '+2 欧气!' : '+1', bonus > 1 ? '#1d824b' : '#e2578a');

    if (this.food >= this.skillCap()) {
      this.charged = true;
      this.skillCd = BR.active ? rand(0.45, 0.95) : rand(1.1, 2.2);
      this.happy = 1.8;
      Sfx.charge(this.x);
      World.burst(f.x, f.y - 10, 14, '#ffe066', { speed: 1.35, up: 140 });
      World.rings.push({ x: this.x, y: this.y - this.size() * 0.35, t: 0, r: this.size() * 0.9, color: '#ffd45e' });
      log(`<b>${esc(this.login)}</b> 吃满了，攒足一口气`, 'food');
      toast(`${this.login} 蓄力完成`);
    }
  }

  /* ---------------- 行为 ---------------- */
  pickWanderTarget() {
    /* 随机游走本身有聚集效应：走久了猪会越挤越近，最后在中间堆成一团。
       所以随机取几个候选点，挑「离最近的同伴最远」的那个走。 */
    const pad = this.size() * 0.55;
    const yMin = groundTop + this.size() * 0.62;
    const yMax = floorY - 4;
    let best = null, bestGap = -1;
    for (let k = 0; k < 6; k++) {
      const tx = clamp(this.x + rand(-1, 1) * W * 0.34, pad, W - pad);
      const ty = clamp(this.y + rand(-1, 1) * (yMax - yMin) * 0.45, yMin, yMax);
      let gap = 1e9;
      for (const q of World.pigs) {
        if (q === this) continue;
        const dx = q.x - tx, dy = (q.y - ty) * 1.6;   // 竖直方向权重高一点，避免前后贴脸
        const d2 = dx * dx + dy * dy;
        if (d2 < gap) gap = d2;
      }
      if (gap > bestGap) { bestGap = gap; best = { tx, ty }; }
    }
    this.tx = best.tx;
    this.ty = best.ty;
  }

  doWalk(dt) {
    const dx = this.tx - this.x, dy = this.ty - this.y;
    const d = Math.hypot(dx, dy);
    if (d < 8) {
      if (this.zoomT > 0) {
        this.pickWanderTarget();
        return;
      }
      this.state = pick(['idle', 'idle', 'graze', 'graze', 'idle']);
      this.stateT = rand(1.0, 3.6) * (this.trait.id === 'hyper' ? 0.65 : 1);
      this.act = pickIdleAct();
      this.actT = 0;
      return;
    }
    const mul = (this.zoomT > 0 ? 2.15 : 1) *
                (this.buffKind === 'turbo' ? 1.65 : this.buffKind === 'tiny' ? 1.45 : this.buffKind === 'giant' ? 0.86 : 1) *
                (this.trait.id === 'slacker' ? 0.84 : this.trait.id === 'hyper' ? 1.18 : 1);
    const sp = 58 * UNIT * mul;
    this.speed = sp;
    if ((this.zoomT > 0 || this.buffKind === 'turbo') && Math.random() < dt * 11) {
      World.burst(this.x - this.facing * this.size() * 0.2, this.y, 1, '#fff3c4', { speed: 0.35, up: 25 });
    }
    const step = Math.min(d, sp * dt);
    this.x += (dx / d) * step;
    this.y += (dy / d) * step;
    if (Math.abs(dx) > 2) this.facing = sgn(dx);
    this.clampIn();
  }

  doIdle(dt) {
    this.stateT -= dt;
    if (Math.sin(this.st * 0.7) > 0.995) this.facing = Math.random() < 0.5 ? -1 : 1;
    if (this.stateT <= 0) {
      // 按性格偶尔整活：摸鱼王偷睡、多动症发疯跑酷、戏精带头尬舞
      if (World.mode === 'calm') {
        if (this.trait.id === 'slacker' && Math.random() < 0.24) {
          this.state = 'nap'; this.soloNapT = rand(3.5, 6.0); this.act = null; return;
        }
        if (this.trait.id === 'hyper' && Math.random() < 0.26) {
          this.zoomT = rand(2.5, 4.2); this.state = 'walk'; this.pickWanderTarget(); this.act = null; return;
        }
        if (this.trait.id === 'drama' && Math.random() < 0.18) {
          this.state = 'dance'; this.soloDanceT = rand(2.6, 4.0); this.happy = 1.4; this.act = null; return;
        }
      }
      this.state = 'walk';
      this.pickWanderTarget();
      this.act = null;
    }
  }

  doGraze(dt) {
    this.stateT -= dt;
    // 低头拱地：整体前倾 + 下沉
    this.sy = 0.93 + Math.sin(this.st * 2.6) * 0.01;
    this.rot = 9 + Math.sin(this.st * 3.1) * 2.4;
    this.lift = -this.size() * 0.01;
    if (this.stateT <= 0) {
      this.state = 'idle';
      this.stateT = rand(0.8, 2.2);
      this.act = pickIdleAct();
      this.actT = 0;
    }
  }

  doNap(dt) {
    this.sy = damp(this.sy, 0.74, 5, dt);
    this.sx = damp(this.sx, 1.08, 5, dt);
    this.rot = 2.5;
    this.tilt = Math.sin(clock * 1.1 + this.phase) * 1.2;
    this.alpha = 0.95;
    this.napping = true;
  }

  doDance() {
    // 用世界时钟而不是各自的 st：所有猪踩同一个节拍才整齐
    const ph = clock * 7.6 + (this.phase / FRAMES) * 0.5;
    const k = Math.abs(Math.sin(ph));
    this.lift = k * this.size() * 0.17;
    this.rot = Math.sin(ph) * 7;
    this.sx = 1 + Math.sin(ph * 0.5) * 0.05;
    this.sy = 1 - Math.sin(ph * 0.5) * 0.04;
  }

  doFlee(dt) {
    const dx = this.tx - this.x, dy = this.ty - this.y;
    const d = Math.hypot(dx, dy) || 1;
    const sp = 190 * UNIT;
    this.speed = sp;
    this.x += (dx / d) * sp * dt;
    this.y += (dy / d) * sp * dt;
    this.facing = sgn(dx);
    this.rot = 4;
    if (d < 12 || this.stateT <= 0) {
      this.state = 'idle';
      this.stateT = rand(1, 2.4);
    }
    this.stateT -= dt;
    this.clampIn();
  }

  followMode(dt, mode) {
    if (mode === 'parade') {
      const cx = W * 0.5, cy = (groundTop + floorY) * 0.5;
      const rx = Math.min(W * 0.33, 400), ry = (floorY - groundTop) * 0.30;
      const dir = World.paradeDir || 1;
      const a = clock * 0.36 * dir + (this.index / Math.max(1, World.pigs.length)) * TAU;
      this.tx = cx + Math.cos(a) * rx;
      this.ty = cy + Math.sin(a) * ry;
      this.state = 'walk';
      this.act = null;
      // 巡游时走快点
      const dx = this.tx - this.x, dy = this.ty - this.y;
      const d = Math.hypot(dx, dy) || 1;
      const sp = 118 * UNIT;
      const step = Math.min(d, sp * dt);
      this.x += (dx / d) * step;
      this.y += (dy / d) * step;
      this.speed = sp;
      // 沿圆的切线朝向：队伍才会整齐地绕场走，而不是各有各的方向
      this.facing = sgn(-Math.sin(a) * (World.paradeDir || 1)) || 1;
      this.clampIn();
    } else if (mode === 'feast') {
      /* 站位：食槽左边排成两行，行距比猪矮一点，看起来是「挤着吃」而不是一列整齐的兵。
         间距要大于猪身宽度，否则 12 只猪会叠成一条横线，只能看见一堆鼻子。 */
      const per = 6;
      const row = this.index < per ? 0 : 1;
      const col = this.index % per;
      const gap = clamp((Scene.trough.x - 140) / per, 26, 84);
      this.tx = Scene.trough.x - 74 - col * gap - (row ? gap * 0.42 : 0);
      this.ty = Scene.trough.y + 8 + row * 54;
      const dx = this.tx - this.x, dy = this.ty - this.y;
      const d = Math.hypot(dx, dy) || 1;
      if (d > 16) {
        const sp = 96 * UNIT;
        const step = Math.min(d, sp * dt);
        this.x += (dx / d) * step;
        this.y += (dy / d) * step;
        this.speed = sp;
        this.facing = 1;                  // 一律朝食槽
      } else {
        this.state = 'graze';
        this.facing = 1;
      }
      this.clampIn();
    } else if (mode === 'nap') {
      this.state = 'nap';
      this.act = null;
      this.speed = 0;
    } else if (mode === 'dance') {
      this.state = 'dance';
      this.act = null;
      /* 围成一个圈蹦。原来是把每只猪往中心点 damp，
         12 只猪最后会叠在同一个坐标上，只剩一团粉色。 */
      const cx = W * 0.5, cy = (groundTop + floorY) * 0.54;
      const n = Math.max(1, World.pigs.length);
      const a = (this.index / n) * TAU;
      const rr = Math.min(W * 0.17, 175);
      const tx = cx + Math.cos(a) * rr;
      const ty = cy + Math.sin(a) * rr * 0.44;
      this.x = damp(this.x, tx, 2.4, dt);
      this.y = damp(this.y, ty, 2.4, dt);
      this.facing = this.x < cx ? 1 : -1;
      this.clampIn();
    } else if (mode === 'panic') {
      if (this.state !== 'flee') {
        this.state = 'flee';
        this.stateT = rand(0.5, 1.1);
        const tree = pick(Scene.trees);
        this.tx = tree.x + rand(-60, 60);
        this.ty = tree.y + rand(10, 60);
      }
    }
  }

  clampIn() {
    // 左右留够半个身位，否则贴边时猪会被画布切掉一条
    const pad = this.size() * 0.53;
    this.x = clamp(this.x, pad, W - pad);
    // 上边界按身高算：固定 30px 会让远处的猪把头探到栅栏上面去
    this.y = clamp(this.y, groundTop + this.size() * 0.62, floorY - 2);
  }

  /* ---------------- 待机小动作 ---------------- */
  runAct(dt, s) {
    this.actT += dt;
    const t = this.actT / this.act.dur;
    if (t >= 1) { this.act = null; return; }
    const e = Math.sin(t * Math.PI);       // 0→1→0

    switch (this.act.kind) {
      case 'hop':
        this.lift = e * s * 0.20;
        this.sy = 1 + Math.sin(t * Math.PI * 2) * 0.05;
        break;
      case 'shake':
        this.tilt = Math.sin(t * Math.PI * 8) * 6 * e;
        this.facing = Math.sin(t * Math.PI * 8) > 0 ? 1 : -1;
        break;
      case 'stretch':
        this.sy = 1 + e * 0.12;
        this.sx = 1 - e * 0.07;
        break;
      case 'sniff':
        this.rot = e * 8;
        this.lift = -e * s * 0.012;
        break;
      case 'look':
        this.tilt = Math.sin(t * Math.PI * 2) * 4;
        break;
      case 'nod':
        this.rot = Math.sin(t * Math.PI * 3) * 5;
        break;
      case 'roll':
        this.facing = Math.cos(t * TAU) >= 0 ? 1 : -1;
        this.rot = Math.sin(t * TAU) * 12;
        this.lift = e * s * 0.03;
        break;
      case 'sit':
        this.sy = 1 - e * 0.14;
        this.sx = 1 + e * 0.08;
        break;
      default: break;
    }
  }

  /* ---------------- 顶牛 ---------------- */
  updateDuel(dt) {
    const other = this.duel.with;
    this.duel.t += dt;
    const mid = { x: (this.x + other.x) / 2, y: (this.y + other.y) / 2 };
    const dx = mid.x - this.x, dy = mid.y - this.y;
    const d = Math.hypot(dx, dy) || 1;
    if (d > this.size() * 0.42) {
      const sp = 130 * UNIT;
      this.x += (dx / d) * sp * dt;
      this.y += (dy / d) * sp * dt;
      this.speed = sp;
    }
    this.facing = other.x > this.x ? 1 : -1;
    // 顶牛：前倾、抖、憋红
    const push = Math.sin(this.duel.t * 22) * 0.5 + 0.5;
    this.rot = 11 + push * 3;
    this.tilt = Math.sin(this.duel.t * 15) * 3;
    this.tint = 0.25 + push * 0.35;
    this.lift = -this.size() * 0.012;
    this.clampIn();
  }

  endDuel() {
    this.duel = null;
    this.state = 'idle';
    this.stateT = rand(0.8, 1.8);
  }

  /* ---------------- 绘制 ---------------- */
  draw(g) {
    const s = this.size();
    const px = this.x, py = this.y - this.lift;

    // 影子
    g.save();
    const k = clamp(1 - this.lift / 200, 0.35, 1);
    g.globalAlpha = 0.16 * k * this.alpha;
    g.fillStyle = '#33531f';
    g.beginPath();
    g.ellipse(this.x, this.y + 2, s * 0.30 * k, s * 0.082 * k, 0, 0, TAU);
    g.fill();
    g.restore();

    // 榜单定位光环
    if (this.spotlightT > 0) {
      const k2 = 0.5 + 0.5 * Math.sin(clock * 8);
      g.save();
      g.globalAlpha = clamp(this.spotlightT / 0.8, 0, 1) * (0.55 + k2 * 0.35);
      g.strokeStyle = '#ff5484';
      g.lineWidth = Math.max(2.5, s * 0.036);
      g.beginPath();
      g.ellipse(this.x, this.y + 2, s * (0.44 + k2 * 0.08), s * (0.15 + k2 * 0.03), 0, 0, TAU);
      g.stroke();
      g.restore();
    }
    // 护盾 / 暴走特效光环
    if (this.buffKind === 'shield' && this.buffT > 0) {
      g.save();
      g.globalAlpha = 0.45 + 0.15 * Math.sin(clock * 5);
      g.fillStyle = 'rgba(120,200,255,0.22)';
      g.strokeStyle = '#5ab8ff';
      g.lineWidth = Math.max(2, s * 0.028);
      g.beginPath();
      g.arc(px, py - s * 0.42, s * 0.48, 0, TAU);
      g.fill(); g.stroke();
      g.restore();
    } else if ((this.buffKind === 'turbo' || this.zoomT > 0) && this.speed > 40) {
      g.save();
      g.globalAlpha = 0.55;
      g.strokeStyle = '#ffb830';
      g.lineWidth = 2;
      g.lineCap = 'round';
      for (let i = 0; i < 3; i++) {
        const ly = py - s * (0.25 + i * 0.18);
        g.beginPath();
        g.moveTo(px - this.facing * s * 0.38, ly);
        g.lineTo(px - this.facing * s * (0.62 + i * 0.08), ly);
        g.stroke();
      }
      g.restore();
    }
    // 蓄力中的光晕要画在猪身后
    if (this.charged) this.drawCharge(g, s);

    // 擂台上：脚下一圈阵营色的光，两头的颜色不一样才分得清谁是谁
    if (this.fight) {
      const kk = 0.5 + 0.5 * Math.sin(clock * 3.4);
      g.save();
      g.globalAlpha = 0.55;
      g.strokeStyle = this.fight.color;
      g.lineWidth = Math.max(1.6, s * 0.028);
      g.beginPath();
      g.ellipse(this.x, this.y + 2, s * (0.34 + kk * 0.03), s * (0.11 + kk * 0.012), 0, 0, TAU);
      g.stroke();
      g.restore();
    }

    if (!Atlas.ready) return;

    // 往返播放（0→15→0）。帧号折成三角形再夹紧，避免出现 -1
    const cycle = FRAMES * 2;
    const tt = (clock * PLAY_FPS + this.phase) % cycle;
    const u = tt < FRAMES ? tt : cycle - tt;
    const idx = Math.min(FRAMES - 1, Math.max(0, Math.floor(u)));
    const f = Atlas.frame(idx);

    g.save();
    g.globalAlpha = this.alpha;
    g.translate(px, py);
    const pivotY = -s * 0.40;
    g.translate(0, pivotY);
    g.rotate(((this.rot + this.tilt) * Math.PI) / 180);
    g.translate(0, -pivotY);
    g.scale(-this.facing * this.sx, this.sy);
    g.drawImage(Atlas.canvas, f.sx, f.sy, FCELL, FCELL, -s * 0.5, -s * ANCHOR_Y, s, s);

    if (this.tint > 0.02 && Atlas.red) {
      g.globalCompositeOperation = 'multiply';
      g.globalAlpha = this.alpha * clamp(this.tint, 0, 1) * 0.85;
      g.drawImage(Atlas.red, f.sx, f.sy, FCELL, FCELL, -s * 0.5, -s * ANCHOR_Y, s, s);
      g.globalCompositeOperation = 'source-over';
      g.globalAlpha = this.alpha;
    }
    g.restore();

    // 皇冠（最强猪）
    if (this.king) this.drawCrown(g, s);

    // 头顶特效：打呼噜 / 晕眩星星 / 开心闪光 / 顶牛怒气
    if (this.napping) this.drawZzz(g, s);
    if (this.dizzy > 0) this.drawStars(g, s);
    if (this.happy > 0) this.drawSparkles(g, s);
    if (this.duel) this.drawAnger(g, s);

    // 名字：平时就挂着，猪太多时只留最强的和刚被点到的
    if (this.label > 0 || World.showNames) this.drawName(g, s);

    // 擂台血条统一放到 Arena.drawHud 里画（压在所有猪之上），这里只处理日常的
    if (!this.fight) {
      // 血条：挨了打就先挂几秒；鼠标悬停时改由上面的信息卡显示
      if (this.hpShow > 0 && World.hovered !== this) this.drawHpBar(g, s);

      // 技能条：吃过东西才显示，攒满就变成金色
      if (this.food > 0 || this.charged) this.drawSkillBar(g, s);
    }
  }

  /* 血条：挂在头顶，掉下去的那一截留个白残影，快没血时红着一跳一跳 */
  drawHpBar(g, s) {
    const k = clamp(this.hp / this.hpMax, 0, 1);
    const kg = clamp(this.hpGhost / this.hpMax, 0, 1);
    const shake = this.hpFlash > 0 ? Math.sin(clock * 70) * this.hpFlash * s * 0.02 : 0;
    const w = clamp(s * 0.56, 32, 96);
    const h = Math.max(4.5, s * 0.05);
    const x = this.x - w / 2 + shake;
    // 头顶有皇冠的话再往上让一点，倒地时血条跟着落地
    const off = this.knock > 0 ? s * 0.78 : s * (this.king ? 1.12 : 0.92);
    const y = this.y - this.lift - off - h;
    const a = clamp(this.hpShow / 0.5, 0, 1);

    g.save();
    g.globalAlpha = a;
    g.shadowColor = 'rgba(58,36,44,.34)';
    g.shadowBlur = Math.max(2, h * 0.7);

    // 底槽 + 一圈白边，草地上也看得清
    g.fillStyle = 'rgba(52,33,40,.5)';
    roundRect(g, x, y, w, h, h / 2);
    g.fill();
    g.shadowBlur = 0;
    g.strokeStyle = 'rgba(255,255,255,.72)';
    g.lineWidth = Math.max(1, h * 0.16);
    roundRect(g, x, y, w, h, h / 2);
    g.stroke();

    // 刚掉的那一截：白色残影慢慢缩回去
    if (kg > k) {
      g.fillStyle = 'rgba(255,255,255,.55)';
      roundRect(g, x, y, Math.max(h, w * kg), h, h / 2);
      g.fill();
    }

    if (k > 0) {
      const low = k <= 0.25;
      g.globalAlpha = a * (low ? 0.75 + 0.25 * Math.sin(clock * 9) : 1);
      g.fillStyle = hpGrad(g, x, x + w, k);
      roundRect(g, x, y, Math.max(h, w * k), h, h / 2);
      g.fill();
    }
    g.restore();
  }

  /* 蓄力光环：脚下一圈暖光 + 头顶跳动的 ✨ */
  drawCharge(g, s) {
    const k = 0.5 + 0.5 * Math.sin(clock * 3.4);
    g.save();
    const cy = this.y - s * 0.32;
    const grd = g.createRadialGradient(this.x, cy, s * 0.08, this.x, cy, s * 0.85);
    grd.addColorStop(0, `rgba(255,224,120,${0.30 + k * 0.16})`);
    grd.addColorStop(0.6, `rgba(255,214,110,${0.14 + k * 0.08})`);
    grd.addColorStop(1, 'rgba(255,214,110,0)');
    g.fillStyle = grd;
    g.beginPath();
    g.arc(this.x, cy, s * 0.85, 0, TAU);
    g.fill();
    g.restore();

    // 脚下一圈金环：一眼看出这头攒满了
    g.save();
    g.globalAlpha = 0.55 + k * 0.35;
    g.strokeStyle = '#ffc84a';
    g.lineWidth = Math.max(1.6, s * 0.022);
    g.beginPath();
    g.ellipse(this.x, this.y + 2, s * (0.30 + k * 0.03), s * (0.10 + k * 0.012), 0, 0, TAU);
    g.stroke();
    g.restore();

    for (let i = 0; i < 3; i++) {
      const a = clock * 1.9 + (i / 3) * TAU;
      const x = this.x + Math.cos(a) * s * 0.42;
      const y = this.y - s * 0.52 + Math.sin(a) * s * 0.16;
      if (!MARKS.draw(g, 'sparkle', x, y, s * (0.13 + k * 0.05), { alpha: 0.55 + k * 0.45 })) break;
    }
  }

  /* 技能条：挂在名牌下面，细一条，攒满变金色并轻轻发亮 */
  drawSkillBar(g, s) {
    const w = Math.max(24, s * 0.48);
    const h = Math.max(3.5, s * 0.036);
    const x = this.x - w / 2;
    const fs = clamp(s * 0.075, 9.5, 12.5);
    const pillH = fs + 6;
    const y = this.y + s * 0.05 + 3 + pillH + 3;
    const k = this.charged ? 1 : clamp(this.food / this.skillCap(), 0, 1);

    g.save();
    g.globalAlpha = 0.92;
    g.fillStyle = 'rgba(54,36,42,.28)';
    roundRect(g, x, y, w, h, h / 2);
    g.fill();

    if (k > 0) {
      const grd = g.createLinearGradient(x, 0, x + w, 0);
      if (this.charged) {
        const p = 0.5 + 0.5 * Math.sin(clock * 4);
        grd.addColorStop(0, '#ffc92e');
        grd.addColorStop(0.5, `rgba(255,${170 + p * 50 | 0},70,1)`);
        grd.addColorStop(1, '#ffb03a');
      } else {
        grd.addColorStop(0, '#ff7fb2');
        grd.addColorStop(1, '#ffa95e');
      }
      g.fillStyle = grd;
      if (this.charged) {
        g.shadowColor = 'rgba(255,196,60,.9)';
        g.shadowBlur = s * 0.12;
      }
      roundRect(g, x, y, w * k, h, h / 2);
      g.fill();
    }
    g.restore();
  }

  /* 皇冠：用 Noto 的 👑 贴图，拿不到图时退回手绘，离线也不至于什么都不显示 */
  drawCrown(g, s) {
    const top = this.top();
    const x = this.x + this.facing * s * 0.02;
    const w = s * 0.34;
    const bob = Math.sin(clock * 2.2) * s * 0.012;
    const rot = Math.sin(clock * 1.6) * 0.05;
    if (MARKS.drawOn(g, 'crown', x, top + s * 0.09 + bob, w, { rot })) return;
    crownFallback(g, x, top + s * 0.09 + bob, w * 0.72, rot);
  }

  /* 睡觉：💤 一串从头顶飘上去 */
  drawZzz(g, s) {
    // 💤 这一张图里本身就有三个 z，画一次就够；画两串会叠成一团
    const h = this.head();
    for (let i = 0; i < 1; i++) {
      const t = (clock * 0.42 + i * 0.5) % 1;
      const x = h.x + s * 0.24 + t * s * 0.12;
      const y = h.y - s * 0.02 - t * s * 0.30;
      const a = Math.sin(t * Math.PI) * 0.9;
      if (MARKS.draw(g, 'zzz', x, y, s * (0.24 + t * 0.06), { alpha: a })) continue;
      g.save();
      g.globalAlpha = a;
      g.fillStyle = '#5f83c4';
      g.font = `800 ${s * (0.14 + t * 0.09)}px "PingFang SC",system-ui,sans-serif`;
      g.textAlign = 'center';
      g.fillText('z', x, y);
      g.restore();
    }
  }

  /* 晕眩：💫 绕着头顶转圈（撞牛那一下两头都会转，输的那头转得更久） */
  drawStars(g, s) {
    // 被砸倒的时候头已经不在原来那头了，星星就挂在倒地的身子上面
    const h = this.knock > 0
      ? { x: this.x + this.facing * s * 0.16, y: this.y - s * 0.46 }
      : this.head();
    const n = this.dizzy > 1.2 ? 3 : 2;

    // 先画一道淡淡的光圈，让「星星在绕着飞」这件事看得懂
    g.save();
    g.globalAlpha = 0.5;
    g.strokeStyle = 'rgba(255,214,90,.9)';
    g.lineWidth = Math.max(1.5, s * 0.018);
    g.beginPath();
    g.ellipse(h.x, h.y - s * 0.08, s * 0.30, s * 0.12, 0, 0, TAU);
    g.stroke();
    g.restore();

    for (let i = 0; i < n; i++) {
      const a = clock * 4.6 + (i / n) * TAU;
      const r = s * 0.30;
      const x = h.x + Math.cos(a) * r;
      const y = h.y - s * 0.08 + Math.sin(a) * r * 0.40;
      if (!MARKS.draw(g, 'dizzy', x, y, s * 0.27, { rot: Math.sin(a) * 0.35 })) break;
    }
  }

  /* 开心：✨ 环绕着闪 */
  drawSparkles(g, s) {
    const h = this.head();
    for (let i = 0; i < 3; i++) {
      const a = clock * 2.2 + (i / 3) * TAU;
      const x = h.x + Math.cos(a) * s * 0.32;
      const y = h.y - s * 0.18 + Math.sin(a) * s * 0.13;
      const k = 0.55 + 0.45 * Math.sin(clock * 6 + i);
      if (!MARKS.draw(g, 'sparkle', x, y, s * 0.16 * (0.7 + k * 0.5), { alpha: k })) break;
    }
  }

  /* 顶牛：💢 一鼓一鼓地跳 */
  drawAnger(g, s) {
    const h = this.head();
    const k = Math.sin(clock * 16) * 0.5 + 0.5;
    // 挪到脑袋外侧一点，别跟头顶的血条挤在一起
    MARKS.draw(g, 'anger', h.x + s * 0.33, h.y + s * 0.01, s * (0.17 + k * 0.05), {
      rot: Math.sin(clock * 16) * 0.12,
    });
  }

  drawName(g, s) {
    const y = this.y + s * 0.05 + 3;
    const fs = clamp(s * 0.075, 9.5, 12.5);
    const atmoId = (ATMOS[World.atmoIdx] || ATMOS[0]).id;
    const dark = atmoId === 'night' || atmoId === 'twilight';
    g.save();
    g.font = `700 ${fs}px "PingFang SC","Microsoft YaHei",system-ui,sans-serif`;
    const name = fitText(g, this.login, Math.max(64, s * 1.15));
    const tw = g.measureText(name).width;
    const pw = tw + 12;
    const ph = fs + 6;
    const px = this.x - pw / 2;

    g.fillStyle = this.king
      ? (dark ? 'rgba(92,28,50,.82)' : 'rgba(255,244,248,.90)')
      : (dark ? 'rgba(24,20,42,.74)' : 'rgba(255,253,248,.82)');
    g.strokeStyle = this.king
      ? 'rgba(235,84,125,.42)'
      : (dark ? 'rgba(255,232,244,.18)' : 'rgba(116,84,64,.16)');
    g.lineWidth = 1;
    roundRect(g, px, y, pw, ph, ph / 2);
    g.fill();
    g.stroke();

    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = this.king ? (dark ? '#ff9cba' : '#cc3660') : (dark ? '#f7eef3' : '#3c2720');
    g.fillText(name, this.x, y + ph / 2 + 0.5);
    g.restore();
  }
}

// 皇冠的手绘兜底：贴图没加载出来时用（和 Noto 👑 的轮廓尽量接近）
function crownFallback(g, x, baseY, w, rot) {
  g.save();
  g.translate(x, baseY);
  if (rot) g.rotate(rot);
  g.fillStyle = '#ffcb52';
  g.strokeStyle = '#dfa222';
  g.lineWidth = Math.max(1, w * 0.045);
  g.beginPath();
  g.moveTo(-w / 2, 0);
  g.lineTo(-w / 2, -w * 0.52);
  g.lineTo(-w * 0.22, -w * 0.24);
  g.lineTo(0, -w * 0.72);
  g.lineTo(w * 0.22, -w * 0.24);
  g.lineTo(w / 2, -w * 0.52);
  g.lineTo(w / 2, 0);
  g.closePath();
  g.fill();
  g.stroke();
  g.fillStyle = '#ff7796';
  g.beginPath(); g.arc(0, -w * 0.18, w * 0.075, 0, TAU); g.fill();
  g.restore();
}

const IDLE_ACTS = [
  { kind: 'hop', dur: 0.75 },
  { kind: 'shake', dur: 0.9 },
  { kind: 'stretch', dur: 1.1 },
  { kind: 'sniff', dur: 1.3 },
  { kind: 'look', dur: 1.6 },
  { kind: 'nod', dur: 1.0 },
  { kind: 'roll', dur: 1.2 },
  { kind: 'sit', dur: 1.4 },
];
function pickIdleAct() {
  return { ...pick(IDLE_ACTS) };
}

function baseScale(n) {
  // 猪多了就整体缩小，保证都在画面里
  return clamp(1.06 - Math.max(0, n - 6) * 0.032, 0.58, 1.06);
}

/* ------------------------------ 世界 ------------------------------ */
const World = {
  pigs: [],
  mode: 'calm',
  modeT: 0,
  eventT: 5,
  particles: [],
  drops: [],
  apples: [],
  food: [],                  // 地上冒出来的花草果子
  foodT: 3,
  pops: [],                  // 吃到了飘出来的 +1
  rings: [],                 // 撞击 / 蓄力的扩散圈
  flashes: [],               // 撞上的白闪
  booms: [],                 // 必杀命中的 💥
  shots: [],                 // 普通猪技能投射物（果蔬连射 / 幸运弹射球）
  shake: 0,                  // 撞击镜头抖动
  rainbow: 0,
  rain: 0,
  hovered: null,
  hoverT: 0,
  showNames: true,
  chaos: 1,                  // 0 悠闲 | 1 热闹 | 2 暴走
  atmoIdx: 0,
  atmoT: 32,
  lightning: 0,
  paradeDir: 1,
  eventLabel: '',
  eventDur: 0,
  fireflies: [],
  petals: [],
  crownStealT: 0,
  origKing: null,
  stealKing: null,
  timers: new Set(),

  after(fn, ms) {
    const id = setTimeout(() => {
      this.timers.delete(id);
      fn();
    }, ms);
    this.timers.add(id);
    return id;
  },

  clearTimers() {
    for (const id of this.timers) clearTimeout(id);
    this.timers.clear();
  },

  setAtmo(idx, silent) {
    const prev = ATMOS[this.atmoIdx];
    this.atmoIdx = ((idx % ATMOS.length) + ATMOS.length) % ATMOS.length;
    this.atmoT = rand(28, 48) * CHAOS_CFG[this.chaos].eventMul;
    const a = ATMOS[this.atmoIdx];
    if (document.body && document.body.dataset) document.body.dataset.atmo = a.id;

    // 真正重绘天空 / 远山 / 草地背景！
    Scene.build();

    // 阴雨天自动下起细雨；切出阴雨天停雨并有概率挂彩虹
    if (a.id === 'rainy') {
      this.rain = Math.max(this.rain, 999);
    } else if (prev && prev.id === 'rainy') {
      this.rain = 0;
      if (a.id === 'day' || a.id === 'sakura' || Math.random() < 0.5) {
        this.rainbow = 1;
        Sfx.rainbow();
      }
    }

    // 樱花微风：生成飘落花瓣
    if (a.id === 'sakura' && !this.petals.length) {
      for (let i = 0; i < 28; i++) {
        this.petals.push({
          x: rand(0, W), y: rand(-40, H),
          vx: rand(22, 46), vy: rand(24, 48),
          r: rand(3.5, 6.5), rot: rand(0, TAU), vr: rand(-2.5, 2.5), ph: rand(0, TAU),
        });
      }
    }

    // 暮色与夏夜：生成萤火虫
    if ((a.id === 'twilight' || a.id === 'night') && !this.fireflies.length) {
      for (let i = 0; i < 26; i++) {
        this.fireflies.push({
          x: rand(20, W - 20), y: rand(groundTop - 20, floorY - 10),
          vx: rand(-16, 16), vy: rand(-11, 11), ph: rand(0, TAU), r: rand(2.0, 3.6),
        });
      }
    }
    if (!silent) {
      toast(`天气变化 · ${a.name}`);
      log(`<b>天气变化</b> · 牧场切换到 <b>${a.name}</b>`, 'event');
    }
  },

  stealCrown(newKing, dur = 24) {
    if (!newKing || newKing.king) return;
    const prev = this.pigs.find((p) => p.king);
    if (prev) prev.king = false;
    if (!this.origKing) this.origKing = prev || this.rank[0] || null;
    newKing.king = true;
    this.stealKing = newKing;
    this.crownStealT = dur;
    log(`<b>${esc(newKing.login)}</b> 抢走了皇冠，暂任 <b>代理猪王</b>！`, 'duel');
    toast(`${newKing.login} 篡位成功！`);
  },

  reset(list) {
    this.clearTimers();
    Arena.abort();
    this.pigs = [];
    this.particles.length = 0;
    this.drops.length = 0;
    this.apples.length = 0;
    this.food.length = 0;
    this.pops.length = 0;
    this.rings.length = 0;
    this.flashes.length = 0;
    this.booms.length = 0;
    this.shots.length = 0;
    this.shake = 0;
    this.foodT = rand(1.6, 3.2);
    this.rainbow = 0;
    this.rain = 0;
    this.hovered = null;
    this.hoverT = 0;
    this.mode = 'calm';
    this.modeT = 0;
    this.eventLabel = '';
    this.eventDur = 0;
    this.lightning = 0;
    this.crownStealT = 0;
    this.origKing = null;
    this.stealKing = null;
    this.eventT = 4.2 * CHAOS_CFG[this.chaos].eventMul;
    const n = Math.min(list.length, MAX_PIGS);
    for (let i = 0; i < n; i++) {
      const p = new Pig(list[i], i, n);
      // 开局就叠在一起会立刻触发一大串顶牛，先给每头猪找个空位
      for (let k = 0; k < 26; k++) {
        let clash = false;
        for (const q of this.pigs) {
          const need = (p.size() + q.size()) * 0.46;
          if (dist2(p, q) < need * need) { clash = true; break; }
        }
        if (!clash) break;
        p.x = rand(W * 0.11, W * 0.89);
        p.y = rand(groundTop + 40, floorY - 8);
      }
      p.tx = p.x; p.ty = p.y;
      this.pigs.push(p);
    }

    // 最强猪
    let king = null;
    for (const p of this.pigs) if (!king || p.commits > king.commits) king = p;
    if (king) { king.king = true; king.label = 999; this.origKing = king; }
    // 猪少的时候名字直接铺出来，一眼能对上是哪位贡献者
    this.showNames = n <= 16;

    // 排行榜（用于卡片）
    this.rank = [...this.pigs].sort((a, b) => b.commits - a.commits);

    // 开局先撒几个，不用干等第一次生成
    for (let i = 0; i < 4; i++) this.spawnFood();

    Ult.phase = 'idle';
    Ult.t = 0;
    Ult.cd = 14 * CHAOS_CFG[this.chaos].ultMul;
    Ult.king = null;
    Ult.target = null;
    Ult.balls = [];
    Ult.queue = [];
    Ult.launched = false;
  },

  /* 地上冒一个花草 / 果子 / 黄金果 / 神秘盲盒 */
  spawnFood(opt = {}) {
    if (!opt.force && this.food.length >= FOOD_MAX + 4) return null;
    const k = opt.k || pick(FOOD_KEYS);
    const u = Math.min(W, H);

    let special = opt.special || null;
    if (!special && !opt.plain) {
      const r = Math.random();
      if (r < 0.095) special = 'golden';
      else if (r < 0.18) special = 'mystery';
    }

    let x = opt.x, y = opt.y;
    if (x == null || y == null) {
      x = W * 0.5; y = (groundTop + floorY) * 0.5;
      let bestGap = -1;
      for (let tries = 0; tries < 28; tries++) {
        const cx = opt.near
          ? clamp(opt.near.x + rand(-130, 130), W * 0.07, W * 0.93)
          : rand(W * 0.08, W * 0.92);
        const cy = opt.near
          ? clamp(opt.near.y + rand(-65, 65), groundTop + 50, floorY - 14)
          : rand(groundTop + 54, floorY - 16);
        const nx = (cx - Scene.pen.x) / (Scene.pen.rx * 1.15);
        const ny = (cy - Scene.pen.y) / (Scene.pen.ry * 1.9);
        if (nx * nx + ny * ny < 1) continue;
        if (Math.abs(cx - Scene.trough.x) < Scene.trough.w * 0.9 && Math.abs(cy - Scene.trough.y) < 48) continue;
        if (Arena.active) {
          const ax = (cx - Arena.cx) / (Arena.r * 1.15);
          const ay = (cy - Arena.cy) / (Arena.r * 0.6);
          if (ax * ax + ay * ay < 1) continue;
        }
        if (!opt.near && this.food.some((f) => Math.hypot(f.x - cx, f.y - cy) < 60)) continue;

        let gap = 1e9;
        for (const p of this.pigs) {
          const d = Math.hypot(p.x - cx, p.y - cy) - p.size() * 0.5;
          if (d < gap) gap = d;
        }
        if (gap > bestGap) { bestGap = gap; x = cx; y = cy; }
        if (gap > 210) break;
      }
    } else {
      x = clamp(x, 26, W - 26);
      y = clamp(y, groundTop + 34, floorY - 8);
    }

    const f = {
      x, y,
      k: special === 'golden' ? pick(['apple', 'peach', 'sunflower']) : k,
      special,
      s: clamp(u * (special ? 0.068 : 0.058), special ? 28 : 24, special ? 46 : 40),
      t: 0,
      life: special ? rand(22, 30) : rand(16, 26),
      bob: rand(0, TAU),
      flip: Math.random() < 0.5 ? -1 : 1,
      dead: false,
    };
    this.food.push(f);
    return f;
  },

  /* 发射技能投射物（支持果蔬和弹射篮球） */
  spawnShot(from, tg, kind, dmg, canBounce) {
    if (!from || !tg || tg.dead) return;
    const x0 = from.x, y0 = from.y - from.size() * 0.55;
    const x1 = tg.x, y1 = tg.y - tg.size() * 0.48;
    const d = Math.hypot(x1 - x0, y1 - y0);
    this.shots.push({
      from, tg, kind, dmg, canBounce: !!canBounce,
      x0, y0, x1, y1, p: 0,
      dur: clamp(d / 640, 0.28, 0.68),
      arc: clamp(d * 0.24, 42, 140),
      rot: 0,
      s: clamp(Math.min(W, H) * 0.048, 22, 36),
    });
  },

  updateShots(dt) {
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const sh = this.shots[i];
      if (sh.tg && !sh.tg.dead) {
        sh.x1 = sh.tg.x;
        sh.y1 = sh.tg.y - sh.tg.size() * 0.48;
      }
      sh.p += dt / sh.dur;
      sh.rot += dt * 11;
      if (sh.p >= 1) {
        this.shots.splice(i, 1);
        const tg = sh.tg;
        if (!tg || tg.dead) continue;
        const hx = sh.x1, hy = sh.y1;
        tg.hitT = 0.38;
        tg.dizzy = Math.max(tg.dizzy, 0.9);
        tg.damage(sh.dmg, sh.from);
        this.burst(hx, hy, 9, sh.kind === 'ball' ? '#ffd452' : '#ff9eb5', { speed: 1.0, up: 90 });
        this.rings.push({ x: hx, y: hy, t: 0, r: tg.size() * 0.65, color: '#fff3c4' });
        Sfx.arenaHit(hx, 'hit');
        if (sh.canBounce) {
          const next = this.pigs.filter((p) => p !== tg && p !== sh.from && !p.dead && !p.fight);
          if (next.length) {
            const nt = pick(next);
            Sfx.ricochet(hx);
            this.pop(hx, hy - 22, '二连弹射!', '#1d824b');
            this.shots.push({
              from: sh.from, tg: nt, kind: 'ball', dmg: Math.round(sh.dmg * 0.8), canBounce: false,
              x0: hx, y0: hy, x1: nt.x, y1: nt.y - nt.size() * 0.48, p: 0,
              dur: 0.42, arc: 80, rot: 0, s: sh.s * 0.95,
            });
          }
        }
      }
    }
  },

  /* 吃到东西时飘一个 +1 */
  pop(x, y, text, color) {
    this.pops.push({ x, y, text, color, t: 0, life: 1.1 });
  },

  setMode(mode, dur, label) {
    this.mode = mode;
    this.modeT = dur;
    this.eventDur = dur || 0;
    this.eventLabel = label || (mode === 'calm' ? '' : mode);
    if (mode === 'calm') {
      // 回到日常要把「睡 / 蹦 / 逃」三种状态放出来，否则猪会一直躺着
      for (const p of this.pigs) {
        if (p.state === 'nap' || p.state === 'dance' || p.state === 'flee') {
          p.state = 'idle';
          p.stateT = rand(0.4, 1.4);
          p.napping = false;
        }
      }
      return;
    }
    for (const p of this.pigs) {
      if (p.duel) continue;
      if (mode === 'nap') { p.state = 'nap'; p.act = null; }
      else if (mode === 'dance') { p.state = 'dance'; p.act = null; }
      else if (mode === 'panic') { p.state = 'flee'; p.stateT = rand(0.6, 1.2); }
      else if (mode === 'feast') { p.state = 'walk'; p.act = null; }
      else if (mode === 'parade') { p.state = 'walk'; p.act = null; }
    }
  },

  update(dt) {
    // 触屏点出来的「临时悬停」到点就收
    if (this.hoverT > 0) {
      this.hoverT = Math.max(0, this.hoverT - dt);
      if (this.hoverT === 0) this.hovered = null;
    }

    Ult.update(dt);
    // 必杀演出期间整个世界定格（只让天气继续），定格才有「cut-in」的味道
    if (Ult.frozen()) {
      for (const p of this.pigs) { p.px = p.x; p.py = p.y; }
      this.updateWeather(dt);
      return;
    }

    if (this.modeT > 0) {
      this.modeT -= dt;
      if (this.modeT <= 0) {
        this.mode = 'calm';
        for (const p of this.pigs) {
          if (p.state === 'nap' || p.state === 'dance' || p.state === 'flee') {
            p.state = 'idle';
            p.stateT = rand(0.6, 2);
          }
        }
      }
    }

    for (const p of [...this.pigs]) if (!p.dead) p.update(dt, this.mode);

    // 擂台赛：出手排程 / 开场收场都在这儿推进（猪自己只管演）
    Arena.update(dt);

    this.separate();

    // 顶牛到时间就判胜负（之前漏了这一步，猪会一直顶下去）
    for (const p of [...this.pigs]) {
      if (!p.dead && p.duel && p.duel.t >= p.duel.dur) resolveDuel(p, p.duel.with);
    }

    this.checkCollisions();
    this.updateShots(dt);
    this.updateParticles(dt);
    this.updateFood(dt);
    this.updateWeather(dt);
    BR.update(dt);

    // 记下本帧末位置，下一帧拿来做「朝谁走」的判断
    for (const p of this.pigs) { p.px = p.x; p.py = p.y; }

    // 临时篡位皇冠到期归还
    if (this.crownStealT > 0) {
      this.crownStealT = Math.max(0, this.crownStealT - dt);
      if (this.crownStealT === 0 && this.stealKing) {
        this.stealKing.king = false;
        this.stealKing = null;
        if (this.origKing && this.pigs.includes(this.origKing)) {
          this.origKing.king = true;
          log(`代理期满，皇冠回到了 <b>${esc(this.origKing.login)}</b> 头上`, 'event');
        }
      }
    }

    // 自然随机天色流动
    this.atmoT -= dt;
    if (this.atmoT <= 0) {
      this.atmoT = rand(30, 52) * CHAOS_CFG[this.chaos].eventMul;
      if (Math.random() < 0.72) {
        const next = Math.random() < 0.65 ? (this.atmoIdx + 1) % ATMOS.length : randi(0, ATMOS.length - 1);
        if (next !== this.atmoIdx) this.setAtmo(next, false);
      }
    }

    // 大逃杀模式下由随机空投与主动追击主导节奏，不跑日常集体午睡/巡游事件
    if (this.mode === 'calm' && !BR.active) {
      this.eventT -= dt;
      if (this.eventT <= 0) {
        const cfg = CHAOS_CFG[this.chaos];
        this.eventT = rand(7.5, 14.5) * cfg.eventMul;
        if (this.pigs.length > 1) {
          triggerRandomEvent();
          if (Math.random() < cfg.chainChance) {
            this.after(() => {
              if (!Arena.active && Ult.phase === 'idle' && !BR.active && this.mode === 'calm') {
                triggerRandomEvent();
              }
            }, rand(2200, 3800));
          }
        }
      }
    }
  },

  /* 轻微避让：两只猪走得太近就互相挤开一点。
     没有这一步会看到一整只猪盖在另一只身上，分不清是几头。 */
  separate() {
    const n = this.pigs.length;
    for (let i = 0; i < n; i++) {
      const a = this.pigs[i];
      if (a.duel || a.fight || a.state === 'nap' || a.knock > 0) continue;
      for (let j = i + 1; j < n; j++) {
        const b = this.pigs[j];
        if (b.duel || b.fight || b.state === 'nap' || b.knock > 0) continue;
        const min = (a.size() + b.size()) * 0.40;
        const dx = b.x - a.x, dy = b.y - a.y;
        const d2 = dx * dx + dy * dy;
        if (d2 > min * min) continue;
        if (d2 < 0.01) {
          // 完全重合时随机给个方向，不然除零
          a.x -= 1.2; b.x += 1.2;
          a.clampIn(); b.clampIn();
          continue;
        }
        const d = Math.sqrt(d2);
        const push = (min - d) * 0.5;
        const ux = dx / d, uy = dy / d;
        a.x -= ux * push; a.y -= uy * push * 0.5;
        b.x += ux * push; b.y += uy * push * 0.5;
        a.clampIn(); b.clampIn();
      }
    }
  },

  checkCollisions() {
    // 巡游、开饭是「一起走」的场面，撞上顶牛会把队形整个打散
    if (this.mode !== 'calm') return;
    const n = this.pigs.length;
    // 同时最多两对在打，不然会连锁成一团混战
    let busy = 0;
    for (const p of this.pigs) if (p.duel) busy++;
    if (busy >= 4) return;

    for (let i = 0; i < n; i++) {
      const a = this.pigs[i];
      if (a.duel || a.fight || a.cool > 0 || a.state === 'nap' || a.dizzy > 0) continue;
      for (let j = i + 1; j < n; j++) {
        const b = this.pigs[j];
        if (b.duel || b.fight || b.cool > 0 || b.state === 'nap' || b.dizzy > 0) continue;
        const rad = (a.size() + b.size()) * 0.27;
        if (dist2(a, b) < rad * rad) {
          /* 要「迎面相撞」才算数：至少一头是在朝对方挪过去。
             之前只看速度，两只擦身而过也会打起来，一分钟能开三场。 */
          const tx = b.x - a.x, ty = b.y - a.y;
          const aTo = (a.x - a.px) * tx + (a.y - a.py) * ty > 0;
          const bTo = (b.x - b.px) * -tx + (b.y - b.py) * -ty > 0;
          const agg = ((a.trait.aggro + b.trait.aggro) * 0.5) * CHAOS_CFG[this.chaos].duelMul * (BR.active ? 1.8 : 1);
          if ((aTo || bTo) && Math.random() < clamp(0.46 * agg, 0.15, 0.88)) {
            if ((a.trait.id === 'slacker' || b.trait.id === 'slacker') && Math.random() < 0.25) {
              const sl = a.trait.id === 'slacker' ? a : b;
              World.pop(sl.x, sl.y - sl.size() * 0.9, '算了不打', '#5b7ec9');
              sl.cool = 6;
            } else {
              if (busy >= 4) return;
              startDuel(a, b);
              busy += 2;
            }
          } else {
            a.label = Math.max(a.label, 1.2);
            b.label = Math.max(b.label, 1.2);
          }
        }
      }
    }
  },

  /* 花草果子的生成 / 过期，以及 +1 和撞击圈的推进 */
  updateFood(dt) {
    this.foodT -= dt;
    if (this.foodT <= 0) {
      const fm = CHAOS_CFG[this.chaos].foodMul * (BR.active ? 0.65 : 1);
      this.foodT = rand(1.1, 2.3) * fm;
      if (BR.active) { if (!BR.over) BR.spawnSafeFood(); }
      else {
        this.spawnFood();
        if (Math.random() < (this.chaos === 2 ? 0.62 : 0.38)) this.spawnFood();
      }
    }
    for (let i = this.food.length - 1; i >= 0; i--) {
      const f = this.food[i];
      f.t += dt;
      if (f.t > f.life) f.dead = true;
      if (f.dead) this.food.splice(i, 1);
    }
    for (let i = this.pops.length - 1; i >= 0; i--) {
      this.pops[i].t += dt;
      if (this.pops[i].t > this.pops[i].life) this.pops.splice(i, 1);
    }
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.t += dt;
      if (r.t > 0.55) this.rings.splice(i, 1);
    }
    for (let i = this.flashes.length - 1; i >= 0; i--) {
      const f = this.flashes[i];
      f.t += dt;
      if (f.t > f.life) this.flashes.splice(i, 1);
    }
    for (let i = this.booms.length - 1; i >= 0; i--) {
      const b = this.booms[i];
      b.t += dt;
      if (b.t > b.life) this.booms.splice(i, 1);
    }
    if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 2.6);
  },

  updateParticles(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.t += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += p.g * dt;
      if (p.t > p.life) this.particles.splice(i, 1);
    }
    // 苹果落地后停留
    for (let i = this.apples.length - 1; i >= 0; i--) {
      const a = this.apples[i];
      a.t += dt;
      // 落到地面就停住，本来会一路掉出画面
      if (a.y < a.landY) a.y = Math.min(a.landY, a.y + a.v * dt);
      if (a.t > a.life) this.apples.splice(i, 1);
    }
  },

  updateWeather(dt) {
    if (this.lightning > 0) this.lightning = Math.max(0, this.lightning - dt * 2.8);
    if (this.rainbow > 0) this.rainbow = Math.max(0, this.rainbow - dt * 0.14);
    const curAtmo = ATMOS[this.atmoIdx] || ATMOS[0];
    if (curAtmo.id === 'sakura' && this.petals.length) {
      for (const pt of this.petals) {
        pt.ph += dt * 2.2;
        pt.x += (pt.vx + Math.sin(pt.ph) * 18) * dt;
        pt.y += pt.vy * dt;
        pt.rot += pt.vr * dt;
        if (pt.x > W + 20) pt.x = -20;
        if (pt.y > H + 20) { pt.y = -20; pt.x = rand(-40, W); }
      }
    }
    if ((curAtmo.id === 'twilight' || curAtmo.id === 'night') && this.fireflies.length) {
      for (const ff of this.fireflies) {
        ff.ph += dt * 2.4;
        ff.x += (ff.vx + Math.sin(ff.ph) * 14) * dt;
        ff.y += (ff.vy + Math.cos(ff.ph * 0.8) * 10) * dt;
        if (ff.x < 10) ff.x = W - 10;
        if (ff.x > W - 10) ff.x = 10;
        if (ff.y < groundTop - 30) ff.vy = Math.abs(ff.vy);
        if (ff.y > floorY) ff.vy = -Math.abs(ff.vy);
      }
    }
    if (this.rain > 0) {
      const prevRain = this.rain;
      this.rain = Math.max(0, this.rain - dt);
      if (prevRain > 0 && this.rain === 0 && Math.random() < 0.55) {
        this.rainbow = 1;
        Sfx.rainbow();
        for (const p of this.pigs) p.happy = Math.max(p.happy, 1.3);
        log('雨停了，天边悄悄挂出一道<b>彩虹</b>！', 'event');
      }
      // 雨滴
      if (Math.random() < dt * 60) {
        this.drops.push({ x: rand(-40, W + 40), y: -20, v: rand(420, 620), l: rand(8, 16) });
      }
      for (let i = this.drops.length - 1; i >= 0; i--) {
        const d = this.drops[i];
        d.y += d.v * dt;
        if (d.y > H + 20) this.drops.splice(i, 1);
      }
    } else if (this.drops.length) {
      this.drops.length = 0;
    }
  },

  burst(x, y, n, color, opt = {}) {
    for (let i = 0; i < n; i++) {
      const a = rand(0, TAU);
      const sp = rand(30, 110) * (opt.speed || 1);
      this.particles.push({
        x, y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - (opt.up || 40),
        g: opt.g == null ? 210 : opt.g,
        t: 0, life: rand(0.4, 0.9),
        r: rand(1.6, 3.4) * (opt.size || 1),
        color,
      });
    }
  },
};


/* ------------------------------ 大逃杀模式（全图混战 · 淘汰不复活） ------------------------------ */
const BR = {
  active: false,
  over: false,
  t: 0,
  total: 0,
  eliminated: [],
  winner: null,
  airdropT: 9,
  fireworkT: 0,

  start() {
    World.clearTimers();
    Arena.abort();
    Ult.phase = 'idle'; Ult.balls = []; Ult.queue = [];
    el.brModal.hidden = true;
    el.killFeed.innerHTML = '';

    // 至少凑够 4 头猪开大逃杀，不够就自动滚一窝随机猪
    let list = currentSource();
    if (!list || list.length < 4) {
      const crew = makeRandomCrew();
      currentRepo = crew.repo;
      currentLive = false;
      currentModeTag = 'random';
      _source = crew.contributors;
      list = crew.contributors;
      updateCard(crew, false);
    }

    this.active = true;
    this.over = false;
    this.t = 0;
    this.eliminated = [];
    this.winner = null;
    this.airdropT = 8;
    this.fireworkT = 0;

    World.reset(list);
    this.total = World.pigs.length;

    // 全图自由混战（无缩圈）

    // 公平起手：所有猪满血且血量上限相近（95~120），无复活！
    for (const p of World.pigs) {
      const bonus = Math.min(25, Math.round(Math.log2(1 + p.commits) * 3));
      p.hpMax = 95 + bonus;
      p.hp = p.hpMax;
      p.hpGhost = p.hpMax;
      p.hpShow = 99;
      p.king = false;
      p.kills = 0;
      p.dead = false;
      p.elimRank = 0;
      p.skillCd = rand(0.5, 1.3);
      p.cool = rand(0.4, 1.5);
    }

    // 撒一波开局物资 + 1 个盲盒
    for (let i = 0; i < 5; i++) this.spawnSafeFood();
    this.spawnSafeFood('mystery');

    el.btnBR.classList.add('active');
    el.btnBRText.textContent = '退出逃杀';
    el.brHud.hidden = false;
    Sfx.brStart();
    toast(`猪圈大逃杀开战！${this.total} 头猪，淘汰不复活`);
    log(`<b>大逃杀模式开启</b> · ${this.total} 头猪全图乱斗，技能全开、淘汰不复活！`, 'duel');
    renderRoster(true);
  },

  stop(restoreRanch = true) {
    if (!this.active && !this.over) return;
    World.clearTimers();
    this.active = false;
    this.over = false;
    el.btnBR.classList.remove('active');
    el.btnBRText.textContent = '大逃杀';
    el.brHud.hidden = true;
    el.brModal.hidden = true;
    el.killFeed.innerHTML = '';
    if (restoreRanch) {
      loadPigs({ repo: currentRepo, contributors: currentSource() }, currentLive, currentModeTag);
      toast('已返回日常牧场');
    }
  },
  spawnSafeFood(special) {
    return World.spawnFood({ special, force: true });
  },

  pushKillFeed(html) {
    if (!el.killFeed) return;
    const item = document.createElement('div');
    item.className = 'kf-item';
    item.innerHTML = html;
    el.killFeed.appendChild(item);
    while (el.killFeed.children.length > 4) el.killFeed.removeChild(el.killFeed.firstElementChild);
    setTimeout(() => {
      item.classList.add('out');
      setTimeout(() => item.remove(), 300);
    }, 4400);
  },

  eliminate(pig, killer) {
    if (!pig || pig.dead) return;
    pig.dead = true;
    pig.hp = 0;
    if (pig.duel && pig.duel.with) {
      const opp = pig.duel.with;
      opp.endDuel();
    }
    pig.duel = null;
    if (World.hovered === pig) World.hovered = null;

    const aliveBefore = World.pigs.length;
    pig.elimRank = aliveBefore;
    const idx = World.pigs.indexOf(pig);
    if (idx >= 0) World.pigs.splice(idx, 1);
    this.eliminated.push(pig);

    const kObj = killer && killer !== pig && typeof killer === 'object' ? killer : null;
    if (kObj) { kObj.kills += 1; kObj.wins += 1; }
    const kName = kObj ? kObj.login : (typeof killer === 'string' ? killer : '混战');

    // 淘汰特效 + 掉落战利品（果子或盲盒）
    const s = pig.size();
    Sfx.brElim(pig.x);
    World.shake = Math.max(World.shake, 1.0);
    World.rings.push({ x: pig.x, y: pig.y - s * 0.4, t: 0, r: s * 1.15, color: '#ff6b6b' });
    World.booms.push({ x: pig.x, y: pig.y - s * 0.45, t: 0, life: 0.48, s: s * 1.25 });
    World.burst(pig.x, pig.y - s * 0.45, 18, '#ffd452', { speed: 1.4, up: 140 });
    World.burst(pig.x, pig.y - s * 0.45, 10, '#ff85a9', { speed: 1.0, up: 100 });
    World.pop(pig.x, pig.y - s * 0.9, `淘汰 #${pig.elimRank}`, '#ff2f55');

    // 淘汰后原地掉一个战利品补给
    if (World.pigs.length > 1) {
      const dropSp = Math.random() < 0.25 ? 'mystery' : Math.random() < 0.22 ? 'golden' : null;
      World.spawnFood({ x: pig.x, y: pig.y, special: dropSp, force: true });
    }

    const left = World.pigs.length;
    this.pushKillFeed(`<b>${esc(kName)}</b> 淘汰了 <em>${esc(pig.login)}</em> · 剩 ${left}`);
    log(`<b>${esc(kName)}</b> 淘汰了 <b>${esc(pig.login)}</b>（第 ${pig.elimRank} 名），剩余 <b>${left}</b> 头猪`, 'duel');
    renderRoster(true);

    if (left <= 1 && !this.over) {
      this.finish(World.pigs[0] || pig);
    }
  },

  finish(winner) {
    this.over = true;
    this.winner = winner;
    Ult.queue = [];
    Ult.balls = [];
    if (Ult.phase === 'cutin') {
      Ult.phase = 'idle';
      Ult.king = null;
      Ult.target = null;
    }
    if (winner) {
      winner.king = true;
      winner.elimRank = 1;
      winner.happy = 9;
      winner.label = 9;
      winner.state = 'dance';
      winner.soloDanceT = 9;
      World.rank = [winner, ...[...this.eliminated].reverse()];
    }
    Sfx.brVictory();
    toast(`大吉大利！${winner ? winner.login : '无人'} 最终吃鸡！`);
    log(`<b>吃鸡冠军诞生！</b> <b>${winner ? esc(winner.login) : '-'}</b>[${winner ? esc(winner.trait.name) : ''}] 笑到最后（${winner ? winner.kills : 0} 淘汰）！`, 'ult');
    renderRoster(true);

    World.after(() => {
      if (this.active && this.over) this.openVictoryModal();
    }, 1100);
  },

  openVictoryModal() {
    const w = this.winner;
    if (!w) return;
    el.brWinName.textContent = w.login;
    el.brWinTrait.textContent = w.trait.name;
    el.brWinTrait.style.background = w.trait.bg;
    el.brWinTrait.style.color = w.trait.fg;
    el.brWinStats.textContent = `${w.kills} 次淘汰 · 存活 ${Math.round(this.t)} 秒 · 剩余体力 ${Math.round(w.hp)}/${w.hpMax}`;

    const c = el.brWinnerCanvas;
    if (c && Atlas.ready) {
      const g = c.getContext('2d');
      g.clearRect(0, 0, c.width, c.height);
      Badge.pigSprite(g, 80, 146, 120, 0, 1);
      Badge.crown(g, 80 - 120 * 0.18, 146 - 120 * ART_TOP + 2, 120 * 0.28);
    }

    const order = [w, ...[...this.eliminated].reverse()];
    const top3 = order.slice(0, 3);
    const medals = ['冠军', '亚军', '季军'];
    el.brPodium.innerHTML = top3.map((p, i) =>
      `<div class="br-pod-row"><span class="br-pod-rank">${medals[i]}</span>` +
      `<span class="br-pod-name">${esc(p.login)}</span>` +
      `<span class="ri-trait" style="background:${p.trait.bg};color:${p.trait.fg}">${esc(p.trait.name)}</span>` +
      `<span class="br-pod-meta">${p.kills} 淘汰</span></div>`
    ).join('');
    el.brModal.hidden = false;
  },
  update(dt) {
    if (!this.active) return;
    if (this.over) {
      this.fireworkT -= dt;
      if (this.fireworkT <= 0) {
        this.fireworkT = 0.55;
        World.burst(rand(W * 0.15, W * 0.85), rand(groundTop, floorY - 40), 14,
          pick(['#ffd452', '#ff7aa2', '#6fd6ff', '#a87bff', '#85e085']), { speed: 1.4, up: 150 });
      }
      return;
    }

    this.t += dt;

    // 定期全图空投补给（黄金果 + 神秘盲盒）
    this.airdropT -= dt;
    if (this.airdropT <= 0) {
      this.airdropT = rand(9, 13);
      const f1 = this.spawnSafeFood('golden');
      this.spawnSafeFood('mystery');
      if (f1) {
        Sfx.airdrop(f1.x);
        World.rings.push({ x: f1.x, y: f1.y, t: 0, r: 120 * UNIT, color: '#ffd447' });
        toast('空投补给降落草地！');
        log('<b>空投补给</b> 掉进牧场（黄金果 + 神秘盲盒）！', 'food');
      }
    }
  },
};

/* 绘制普通猪技能投射物 */
function drawShots(g) {
  for (const sh of World.shots) {
    const p = clamp(sh.p, 0, 1);
    const at = (q) => ({
      x: lerp(sh.x0, sh.x1, q),
      y: lerp(sh.y0, sh.y1, q) - Math.sin(q * Math.PI) * sh.arc,
    });
    const cur = at(p);
    g.save();
    g.lineCap = 'round';
    for (let i = 4; i >= 1; i--) {
      const a0 = at(clamp(p - i * 0.05, 0, 1));
      const a1 = at(clamp(p - (i - 1) * 0.05, 0, 1));
      g.strokeStyle = sh.kind === 'ball' ? `rgba(255,204,72,${0.08 + (4 - i) * 0.06})` : `rgba(255,140,170,${0.08 + (4 - i) * 0.06})`;
      g.lineWidth = sh.s * (0.12 + (4 - i) * 0.06);
      g.beginPath(); g.moveTo(a0.x, a0.y); g.lineTo(a1.x, a1.y); g.stroke();
    }
    g.restore();
    SCENERY.draw(g, sh.kind, cur.x, cur.y, sh.s, { rot: sh.rot });
  }
}

/* ------------------------------ 必杀 · 天降篮球 ------------------------------ */
/* 谁能放：本日贡献最高的那头猪（戴皇冠的那头）。
   多久放一次：按它占全场贡献的份额算，独占得越多来得越勤（19~44 秒）。
   放的时候先来一段 cut-in 演出：压暗、星芒、大猪冲进来、报名号，然后一球砸向随机的猪。 */
const Ult = {
  phase: 'idle',
  t: 0,
  cd: 15,
  king: null,
  target: null,
  balls: [],
  queue: [],
  variant: 'classic',
  variantName: '天降篮球',
  isSub: false,
  launched: false,
  SLAM: 1.12,
  END: 1.30,

  get ball() { return this.balls[0] || null; },
  frozen() { return this.phase === 'cutin' && this.t < this.SLAM; },

  gap(king) {
    const total = World.pigs.reduce((s, p) => s + p.commits, 0) || 1;
    const share = king ? king.commits / total : 0.3;
    return lerp(42, 18, clamp(share * 2.6, 0, 1)) * CHAOS_CFG[World.chaos].ultMul;
  },

  fire() {
    if (this.phase !== 'idle' || World.mode !== 'calm' || Arena.active || (BR.active && BR.over)) return false;
    const list = World.pigs.filter((p) => !p.dead && !p.duel && !p.fight && p.knock <= 0 && p.state !== 'nap');
    if (list.length < (BR.active ? 2 : 3)) return false;

    // 全员皆可放大招！优先选满能猪，否则完全随机挑一名幸运普通猪或猪王登场
    const crownPig = list.find((p) => p.king);
    const charged = list.filter((p) => p.charged);
    let caster = null;
    if (World.hovered && World.hoverT > 0 && list.includes(World.hovered)) {
      caster = World.hovered;
    } else if (charged.length && Math.random() < 0.65) {
      caster = pick(charged);
    } else if (BR.active || Math.random() < 0.68) {
      caster = pick(list);
    } else {
      caster = crownPig || pick(list);
    }
    if (caster.charged) { caster.charged = false; caster.food = 0; }
    const isSub = !caster.king;

    const others = list.filter((p) => p !== caster);
    const target = pick(others);
    const r = Math.random();
    const variant = r < 0.46 ? 'classic' : r < 0.78 ? 'volley' : 'meteor';
    const variantName = variant === 'classic' ? '天降篮球' : variant === 'volley' ? '三连灌篮' : '巨无霸陨石球';

    this.phase = 'cutin';
    this.t = 0;
    this.king = caster;
    this.target = target;
    this.balls = [];
    this.queue = [];
    this.variant = variant;
    this.variantName = variantName;
    this.isSub = isSub;
    this.launched = false;

    caster.rot = 0; caster.tilt = 0; caster.lift = 0; caster.speed = 0;
    caster.happy = 2.6;
    caster.label = 4;
    target.label = 4;
    Sfx.ultCutin(variant);
    log(`<b>${esc(caster.login)}</b> ${isSub ? '抢镜' : '蓄势'}发动 <b>必杀 · ${variantName}</b>！`, 'ult');
    return true;
  },

  spawnBall(fromX, fromY, tg, scaleMul = 1, canBounce = true) {
    if (!tg || tg.dead) return;
    const x1 = tg.x, y1 = tg.y - tg.size() * 0.52;
    const d = Math.hypot(x1 - fromX, y1 - fromY);
    const maxArc = Math.max(60, (fromY + y1) / 2 - H * 0.10);
    Sfx.ballLaunch(fromX, scaleMul > 1.2);
    this.balls.push({
      x0: fromX, y0: fromY, x1, y1, tg, p: 0,
      dur: clamp(d / (scaleMul > 1.2 ? 640 : 780), 0.44, 0.96),
      arc: clamp(d * 0.27, 72, maxArc),
      rot: 0, s: clamp(Math.min(W, H) * 0.062, 26, 50) * scaleMul,
      meteor: scaleMul > 1.2, canBounce,
    });
  },
  launch() {
    const k = this.king;
    if (!k || k.dead || (BR.active && BR.over)) {
      this.launched = true;
      this.queue = [];
      return;
    }
    const pool = World.pigs.filter((p) => p !== k && !p.dead && !p.fight);
    const tg = (this.target && !this.target.dead && !this.target.fight) ? this.target : pick(pool);
    if (!tg) {
      this.launched = true;
      this.queue = [];
      return;
    }
    this.target = tg;
    const s = k.size();
    const x0 = k.x + k.facing * s * 0.06, y0 = k.y - s * 0.92;
    this.launched = true;
    k.happy = 1.6;
    World.burst(x0, y0, 10, '#ffd45e', { speed: 1.1, up: 130 });

    if (this.variant === 'volley') {
      const vPool = pool.filter((p) => p.knock <= 0);
      const targets = [tg];
      for (let i = 0; i < 2; i++) {
        const rest = vPool.filter((p) => !targets.includes(p));
        if (rest.length) targets.push(pick(rest));
      }
      targets.forEach((tPig, idx) => {
        if (idx === 0) this.spawnBall(x0, y0, tPig, 0.92, false);
        else this.queue.push({ at: this.t + idx * 0.22, x0, y0, tg: tPig, scaleMul: 0.92 });
      });
    } else if (this.variant === 'meteor') {
      this.spawnBall(x0, y0, tg, 1.62, false);
    } else {
      this.spawnBall(x0, y0, tg, 1, true);
    }
  },

  hitBall(b) {
    if (BR.active && BR.over) return;
    const tg = b.tg;
    const s = tg ? tg.size() : 60 * UNIT;
    const hx = b.x1, hy = b.y1;
    if (!tg || tg.dead) {
      World.booms.push({ x: hx, y: hy, t: 0, life: 0.35, s: s * 0.95 });
      World.burst(hx, hy, 8, '#ffd45e', { speed: 1.0, up: 90 });
      return;
    }

    const bounceProb = tg.trait.id === 'lucky' ? 0.42 : 0.22;
    if (b.canBounce && Math.random() < bounceProb) {
      const victims = World.pigs.filter((p) => p !== tg && p !== this.king && !p.dead && !p.fight && p.knock <= 0);
      if (victims.length) {
        const nextTg = pick(victims);
        Sfx.ricochet(hx);
        World.pop(hx, hy - s * 0.55, '弹飞了!', '#1d824b');
        World.rings.push({ x: hx, y: hy, t: 0, r: s * 0.8, color: '#80e5a3' });
        this.spawnBall(hx, hy, nextTg, 0.95, false);
        log(`<b>${esc(tg.login)}</b> 把篮球神级顶偏，弹向了 <b>${esc(nextTg.login)}</b>！`, 'ult');
        toast(`${tg.login} 神级弹射！`);
        return;
      }
    }

    if (tg.buffKind === 'shield' && tg.buffT > 0) {
      tg.damage(55, this.king);
      World.booms.push({ x: hx, y: hy, t: 0, life: 0.35, s: s * 1.1 });
      log(`<b>${esc(tg.login)}</b> 的幸运护盾硬扛下了篮球！`, 'ult');
      return;
    }

    tg.knock = KNOCK_TIME; tg.dizzy = KNOCK_TIME; tg.hitT = 0.45;
    tg.damage(b.meteor ? 68 : 48, this.king);
    tg.happy = 0; tg.napping = false; tg.charged = false; tg.food = 0; tg.digestT = 0;
    tg.act = null; tg.targetFood = null; tg.state = 'idle'; tg.stateT = KNOCK_TIME;

    Sfx.meteorBoom(hx, b.meteor);
    World.shake = b.meteor ? 1.85 : 1.25;
    World.flashes.push({ x: hx, y: hy, t: 0, life: 0.36, r: s * (b.meteor ? 1.15 : 0.72) });
    World.rings.push({ x: hx, y: hy, t: 0, r: s * (b.meteor ? 1.55 : 0.9), color: '#fff3c4' });
    World.booms.push({ x: hx, y: hy, t: 0, life: 0.52, s: s * (b.meteor ? 2.1 : 1.5) });
    World.burst(hx, hy, b.meteor ? 24 : 16, '#ffd45e', { speed: 1.5, up: 160 });
    World.burst(hx, hy, 8, '#ff7b9c', { speed: 1.0, up: 100 });
    World.pop(tg.x, tg.y - s * 1.02, b.meteor ? '陨石 K.O.!' : 'K.O.', '#ff2f60');

    const casterName = this.king ? esc(this.king.login) : '神秘力量';
    if (b.meteor) {
      let splash = 0;
      for (const p of [...World.pigs]) {
        if (p === tg || p === this.king || p.dead || p.fight) continue;
        const dx = p.x - hx, dy = p.y - hy, dd = Math.hypot(dx, dy);
        if (dd < s * 2.2 && dd > 1) {
          p.x = clamp(p.x + (dx / dd) * 90, 36, W - 36);
          p.y = clamp(p.y + (dy / dd) * 42, groundTop + 34, floorY - 6);
          p.dizzy = Math.max(p.dizzy, 1.5); p.damage(18, this.king); splash++;
        }
      }
      log(`<b>${casterName}</b> 陨石球砸翻 <b>${esc(tg.login)}</b>${splash ? `，波及 ${splash} 头围观猪` : ''}`, 'ult');
      toast(`${tg.login} 被陨石球砸翻！`);
    } else {
      log(`<b>${casterName}</b> 一球把 <b>${esc(tg.login)}</b> 砸趴下了`, 'ult');
      toast(`${tg.login} 被砸倒了`);
    }
  },

  update(dt) {
    if (this.phase === 'idle') {
      if (BR.active && BR.over) return;
      this.cd -= dt;
      if (this.cd <= 0 && !this.fire()) this.cd = 2.5;
      return;
    }
    this.t += dt;
    if (!this.launched && this.t >= this.SLAM) this.launch();
    if (BR.active && BR.over) {
      this.queue = [];
    } else {
      for (let i = this.queue.length - 1; i >= 0; i--) {
        const q = this.queue[i];
        if (this.t >= q.at) {
          this.queue.splice(i, 1);
          const tg = q.tg && !q.tg.dead ? q.tg
            : pick(World.pigs.filter((p) => p !== this.king && !p.dead && !p.fight));
          if (tg) this.spawnBall(q.x0, q.y0, tg, q.scaleMul, false);
        }
      }
    }
    for (let i = this.balls.length - 1; i >= 0; i--) {
      const b = this.balls[i];
      if (b.tg && !b.tg.dead) {
        b.x1 = b.tg.x;
        b.y1 = b.tg.y - b.tg.size() * 0.52;
      }
      b.p += dt / b.dur; b.rot += dt * (b.meteor ? 6.5 : 9.5);
      if (b.p >= 1) { this.balls.splice(i, 1); this.hitBall(b); }
    }
    if (this.t > this.END + 1.15 && !this.balls.length && !this.queue.length) {
      this.phase = 'idle'; this.cd = this.gap(this.king); this.king = null; this.target = null;
    }
  },
};

const CUT_FONT = '"PingFang SC","Microsoft YaHei",system-ui,sans-serif';const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
const easeOutBack = (t) => {
  const c1 = 1.5, c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};

/* 把 lottie 全分辨率原帧（1024²）按「身体高 = bodyH」贴到 (x, baseY) */
function drawHeroPig(g, x, baseY, bodyH, opt) {
  const im = Atlas.hero;
  if (!im) return false;
  const o = opt || {};
  const sc = bodyH / PIG_ART_H;                 // 换算成整格尺寸
  g.save();
  g.globalAlpha = o.alpha == null ? 1 : o.alpha;
  g.translate(x, baseY);
  g.rotate(o.rot || 0);
  g.scale(o.side || 1, 1);
  g.drawImage(im, -sc * 0.5, -sc * ANCHOR_Y, sc, sc);
  g.restore();
  return true;
}

/* 必杀 cut-in：整块压在场景最上层 */
function drawCutin(g) {
  const U = Ult;
  if (U.phase === 'idle' || !U.king) return;
  const t = U.t;
  const fin = clamp(t / 0.22, 0, 1);
  const fout = clamp((t - U.SLAM) / 0.19, 0, 1);
  const a = fin * (1 - fout);
  if (a < 0.004) return;

  const k = U.king;
  const u = Math.min(W, H);
  const narrow = W / H < 0.95;

  const gx = narrow ? W * 0.5 : W * 0.66;
  const gy = narrow ? H * 0.57 : H * 0.86;

  g.save();

  /* 压暗 */
  g.globalAlpha = a * 0.90;
  g.fillStyle = '#150810';
  g.fillRect(0, 0, W, H);

  /* 中心暖光 */
  g.globalAlpha = a * 0.50;
  const cy = gy - u * 0.20;
  const rg = g.createRadialGradient(gx, cy, u * 0.02, gx, cy, u * 0.80);
  rg.addColorStop(0, 'rgba(255,180,120,.44)');
  rg.addColorStop(0.42, 'rgba(226,52,92,.26)');
  rg.addColorStop(1, 'rgba(90,4,30,0)');
  g.fillStyle = rg;
  g.fillRect(0, 0, W, H);

  /* 猪身后的放射线（漫画式集中线） */
  const burst = easeOutCubic(clamp((t - 0.03) / 0.42, 0, 1));
  g.save();
  g.translate(gx, cy);
  g.globalCompositeOperation = 'lighter';
  g.globalAlpha = a * 0.16;
  g.fillStyle = '#ffcf94';
  const spokes = 22;
  const R0 = u * (0.16 + 0.56 * burst);
  const wedge = (ang, half, R) => {
    g.beginPath();
    g.moveTo(0, 0);
    g.arc(0, 0, R, ang - half, ang + half);
    g.closePath();
    g.fill();
  };
  for (let i = 0; i < spokes; i++) {
    const ang = (i / spokes) * TAU + t * 0.20;
    const half = 0.010 + ((i * 7) % 5) * 0.005;
    const R = R0 * (0.72 + ((i * 13) % 9) / 9 * 0.55);
    g.globalAlpha = a * 0.06;           // 外圈散开当柔光
    wedge(ang, half * 3.6, R);
    g.globalAlpha = a * 0.15;           // 内圈实芯
    wedge(ang, half, R * 0.94);
  }
  g.restore();

  /* 四角压暗，把视线收到中间 */
  g.globalAlpha = a * 0.55;
  const vg = g.createRadialGradient(W * 0.5, H * 0.5, Math.min(W, H) * 0.32, W * 0.5, H * 0.5, Math.max(W, H) * 0.78);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(8,0,4,.85)');
  g.fillStyle = vg;
  g.fillRect(0, 0, W, H);

  /* 大猪：从右边冲进来（外扩缓动），带残影 */
  const bodyH = narrow ? Math.min(H * 0.32, W * 0.62) : H * 0.48;
  const enter = easeOutBack(clamp((t - 0.05) / 0.38, 0, 1));
  const px = gx + (1 - enter) * W * 0.60;
  const rot = ((-7 + Math.sin(t * 7) * 1.6) * Math.PI) / 180;

  if (Atlas.hero && enter > 0.02) {
    const ghost = clamp(1 - enter, 0, 1);
    if (ghost > 0.05) {
      for (let i = 3; i >= 1; i--) {
        drawHeroPig(g, px + i * u * 0.05 * ghost, gy, bodyH, {
          alpha: a * 0.16 * ghost / i, rot, side: 1,
        });
      }
    }
    drawHeroPig(g, px, gy, bodyH, { alpha: a, rot, side: 1 });
  }

  /* 文字块：从左边滑进来 */
  const tin = easeOutCubic(clamp((t - 0.20) / 0.34, 0, 1));
  const tx = narrow ? W * 0.085 : W * 0.072;
  let ty = narrow ? H * 0.715 : H * 0.50;

  g.save();
  g.globalAlpha = a * tin;
  g.translate(-(1 - tin) * W * 0.15, 0);
  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';

  const fs1 = Math.max(11, Math.min(18, u * 0.025));
  const fs3 = clamp(u * 0.044, 14, 30);
  let fs2 = clamp(u * 0.098, 26, 74);

  /* 本日最强猪 · 胶囊标签 */
  const ph = fs1 * 2.0;
  g.font = `700 ${fs1}px ${CUT_FONT}`;
  const lab = BR.active ? '大逃杀必杀' : (Ult.isSub ? '全员必杀觉醒' : '本日最强猪');
  const lw = g.measureText(lab).width + fs1 * 2.0;
  g.fillStyle = '#ff3d6e';
  roundRect(g, tx, ty, lw, ph, ph / 2);
  g.fill();
  g.fillStyle = '#fff';
  g.textBaseline = 'middle';
  g.fillText(lab, tx + fs1 * 1.0, ty + ph / 2 + 0.5);

  /* 名字（太长就缩字号，别顶出画面） */
  const maxW = narrow ? W * 0.80 : Math.min(W * 0.50, gx - tx - bodyH * 0.35);
  g.textBaseline = 'alphabetic';
  g.font = `900 ${fs2}px ${CUT_FONT}`;
  while (fs2 > 16 && g.measureText(k.login).width > maxW) {
    fs2 -= 2;
    g.font = `900 ${fs2}px ${CUT_FONT}`;
  }
  const ny = ty + ph + fs2 * 0.86;
  g.shadowColor = 'rgba(20,0,10,.55)';
  g.shadowBlur = fs2 * 0.22;
  g.fillStyle = '#fff';
  g.fillText(k.login, tx, ny);
  g.shadowBlur = 0;

  /* 一根细线 + 招式名 */
  const sy = ny + fs3 * 1.55;
  g.globalAlpha = a * tin * 0.55;
  g.fillStyle = '#ffd0dd';
  g.fillRect(tx, sy - fs3 * 1.28, Math.min(W * 0.30, 220), 2);

  g.globalAlpha = a * tin;
  g.font = `900 ${fs3}px ${CUT_FONT}`;
  const tagW = g.measureText('必杀').width + fs3 * 0.9;
  const tagH = fs3 * 1.42;
  g.fillStyle = 'rgba(255,61,110,.92)';
  roundRect(g, tx, sy - tagH * 0.34, tagW, tagH, Math.max(4, fs3 * 0.18));
  g.fill();
  g.fillStyle = '#fff';
  g.textBaseline = 'middle';
  g.fillText('必杀', tx + fs3 * 0.45, sy + tagH * 0.18);

  g.fillStyle = '#ffe9a8';
  g.fillText(`· ${Ult.variantName || '天降篮球'}`, tx + tagW + fs3 * 0.30, sy + tagH * 0.18);

  g.font = `600 ${Math.max(11, fs1 * 0.86)}px ${CUT_FONT}`;
  g.fillStyle = 'rgba(255,255,255,.76)';
  g.textBaseline = 'alphabetic';
  const subTxt = Ult.isSub
    ? `[${k.trait.name}] 满能抢镜 · ${k.commits} 次贡献`
    : `[${k.trait.name}] 本日 ${k.commits} 次贡献 · 猪王威压`;
  g.fillText(subTxt, tx, sy + tagH * 1.35);
  g.restore();

  /* 出手那一下：一道白光斜着刷过去 */
  if (t > 0.86 && t < 1.18) {
    const w0 = clamp((t - 0.86) / 0.30, 0, 1);
    const cx = lerp(-W * 0.4, W * 1.4, w0);
    g.globalAlpha = (1 - w0) * 0.55;
    g.fillStyle = '#fff';
    g.beginPath();
    g.moveTo(cx, 0);
    g.lineTo(cx + W * 0.15, 0);
    g.lineTo(cx + W * 0.15 - H * 0.6, H);
    g.lineTo(cx - H * 0.6, H);
    g.closePath();
    g.fill();
  }

  g.restore();
}

/* 飞行中的篮球（带拖尾和光晕） */
function drawBall(g) {
  if (!Ult.balls || !Ult.balls.length) return;
  for (const b of Ult.balls) {
    const p = clamp(b.p, 0, 1);
    const at = (q) => ({
      x: lerp(b.x0, b.x1, q),
      y: lerp(b.y0, b.y1, q) - Math.sin(q * Math.PI) * b.arc,
    });
    const cur = at(p);

    g.save();
    g.lineCap = 'round';
    for (let i = 7; i >= 1; i--) {
      const q0 = clamp(p - i * 0.042, 0, 1);
      const q1 = clamp(p - (i - 1) * 0.042, 0, 1);
      const a0 = at(q0), a1 = at(q1);
      g.strokeStyle = b.meteor
        ? `rgba(255,112,67,${0.06 + (7 - i) * 0.05})`
        : `rgba(255,192,104,${0.04 + (7 - i) * 0.040})`;
      g.lineWidth = b.s * (0.09 + (7 - i) * 0.058);
      g.beginPath(); g.moveTo(a0.x, a0.y); g.lineTo(a1.x, a1.y); g.stroke();
    }
    g.restore();

    g.save();
    const rg = g.createRadialGradient(cur.x, cur.y, 0, cur.x, cur.y, b.s * 1.25);
    rg.addColorStop(0, b.meteor ? 'rgba(255,140,60,.68)' : 'rgba(255,214,120,.50)');
    rg.addColorStop(1, 'rgba(255,214,120,0)');
    g.fillStyle = rg;
    g.beginPath(); g.arc(cur.x, cur.y, b.s * 1.25, 0, TAU); g.fill();
    g.restore();

    SCENERY.draw(g, 'ball', cur.x, cur.y, b.s, { rot: b.rot });
  }
}

/* 命中瞬间的 💥 */
function drawBooms(g) {
  for (const b of World.booms) {
    const k = b.t / b.life;
    SCENERY.draw(g, 'boom', b.x, b.y, b.s * (0.45 + k * 1.05), {
      alpha: Math.pow(1 - k, 0.65) * 0.96,
    });
  }
}

/* ------------------------------ 打架 ------------------------------ */
function startDuel(a, b) {
  if (a.duel || b.duel || a.fight || b.fight) return;
  a.duel = { with: b, t: 0, dur: rand(1.2, 1.7) };
  b.duel = { with: a, t: 0, dur: a.duel.dur };
  a.state = 'duel'; b.state = 'duel';
  a.act = null; b.act = null;
  a.targetFood = null; b.targetFood = null;
  a.cool = rand(11, 17); b.cool = rand(11, 17);

  /* 撞上的一瞬间：两头都晕一下（💫 + 闷头压扁），加一圈冲击波和一点镜头抖 */
  a.hitT = 0.45; b.hitT = 0.45;
  a.dizzy = Math.max(a.dizzy, 0.55);
  b.dizzy = Math.max(b.dizzy, 0.55);
  a.damage(5, b); b.damage(5, a);
  World.shake = Math.max(World.shake, 0.85);

  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 - a.size() * 0.5 };
  Sfx.duelStart(mid.x);
  World.burst(mid.x, mid.y, 10, '#ef4d84', { speed: 0.85, up: 70 });
  World.rings.push({
    x: mid.x, y: mid.y, t: 0,
    r: (a.size() + b.size()) * 0.55,
    color: '#ffffff',
  });
  World.flashes.push({
    x: mid.x, y: mid.y, t: 0, life: 0.2,
    r: (a.size() + b.size()) * 0.14,
  });
  log(`<b>${esc(a.login)}</b> 和 <b>${esc(b.login)}</b> 撞到一块了`);
  toast('两头猪顶上了');
}

function resolveDuel(a, b) {
  if (!a || !b || a.dead || b.dead) return;
  /* 吃满技能条的猪「蓄力」：对手没蓄力就必胜，两个都蓄满就五五开。
     蓄力在判定时消耗掉。 */
  let win, lose, chargedWin = false;
  if (a.charged !== b.charged) {
    win = a.charged ? a : b;
    lose = a.charged ? b : a;
    chargedWin = true;
  } else if (a.charged && b.charged) {
    win = Math.random() < 0.5 ? a : b;
    lose = win === a ? b : a;
    chargedWin = true;
  } else {
    // 综合贡献值 + 体型 Buff + 性格随机波动，充满爆冷可能
    const power = (p) => {
      let s = 1 + Math.log2(1 + p.commits) * 0.45;
      if (p.buffKind === 'giant') s *= 1.55;
      if (p.trait.id === 'brawler') s *= 1.22;
      if (p.trait.id === 'lucky') s *= rand(0.95, 1.65);
      return s * rand(0.68, 1.38);
    };
    const aWin = power(a) >= power(b);
    win = aWin ? a : b;
    lose = aWin ? b : a;
  }

  for (const p of [a, b]) {
    if (p.charged) { p.charged = false; p.food = 0; }
  }

  win.wins += 1;
  win.happy = 1.6;
  lose.dizzy = 2.4;
  lose.hitT = 0.45;

  lose.damage(BR.active ? (chargedWin ? 40 : 26) : (chargedWin ? 34 : 20), win);
  win.damage(BR.active ? 6 : (chargedWin ? 5 : 8), lose);
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 - win.size() * 0.45 };
  World.burst(mid.x, mid.y, 14, '#ffd85e', { speed: 1.1, up: 90 });
  World.rings.push({ x: mid.x, y: mid.y, t: 0, r: lose.size() * 0.8, color: '#ffd85e' });
  World.shake = Math.max(World.shake, chargedWin ? 1.2 : 0.9);

  // 输的那头被顶开。推开距离要大于判定半径，否则冷却一过又立刻撞上，
  // 就会变成两只猪在原地反复互顶。
  const dx = lose.x - win.x, dy = lose.y - win.y;
  const d = Math.hypot(dx, dy) || 1;
  const push = (win.size() + lose.size()) * 0.62;
  lose.x = clamp(lose.x + (dx / d) * push, 40, W - 40);
  lose.y = clamp(lose.y + (dy / d) * push * 0.5, groundTop + 30, floorY - 2);
  // 赢的往反方向退半步，双方都别停在原地
  win.x = clamp(win.x - (dx / d) * push * 0.3, 40, W - 40);
  win.y = clamp(win.y - (dy / d) * push * 0.2, groundTop + 30, floorY - 2);

  // 输家醒过来之后自己走开
  lose.state = 'idle';
  lose.stateT = 1.9;
  lose.tx = clamp(lose.x + (dx / d) * 260, 40, W - 40);

  a.endDuel(); b.endDuel();
  a.label = 2.2; b.label = 2.2;
  const upset = win.commits < lose.commits * 0.65;
  Sfx.duelWin(mid.x, upset);
  if (chargedWin) {
    log(`<b>${esc(win.login)}</b> 攒的那口气没白吃，一头把 <b>${esc(lose.login)}</b> 顶翻`, 'duel');
  } else if (upset) {
    log(`爆冷！<b>${esc(win.login)}</b>[${esc(win.trait.name)}] 以弱胜强顶翻了 <b>${esc(lose.login)}</b>！`, 'duel');
  } else {
    log(`<b>${esc(win.login)}</b> 把 <b>${esc(lose.login)}</b> 顶翻了`, 'duel');
  }
}

/* ------------------------------ 擂台单挑 ------------------------------ */
/* 移植自 showcase 里的双猪对战：一头蓄力、一头挨打，中间夹着闪 / 挡 / 暴击。
   和日常顶牛的区别是它有血量、有回合、有收招——一局打完才散场。
   同时只开一局（两头猪），别的同时最多在边上看。 */
const ARENA_TIME = 30;            // 一局最多打这么久，超时按剩余血量判

const Arena = {
  active: false,
  phase: 'idle',                  // intro / fight / over
  t: 0,
  phaseT: 1.1,
  a: null, b: null,
  cx: 0, cy: 0, r: 0,
  turn: 0,
  round: 0,
  nextAt: 0,
  winner: null, loser: null,

  /* 挑两头猪、画个圈，然后把场地交给它们（支持随机黑马配对 & 篡位战） */
  start(forcedA = null, forcedB = null, crownMatch = false) {
    if (this.active) return false;
    if (Ult.phase !== 'idle') return false;

    const pool = World.pigs.filter(
      (p) => !p.duel && !p.fight && p.knock <= 0 && p.hp > 30 && p.state !== 'nap'
    );
    if (pool.length < 2) return false;

    let a = forcedA, b = forcedB;
    if (!a || !b) {
      const rank = [...pool].sort((x, y) => y.commits - x.commits);
      if (Math.random() < 0.45) {
        // 强强对话
        a = rank[0];
        b = pick(rank.slice(1, Math.min(5, rank.length)));
      } else {
        // 完全随机抽签单挑（黑马乱斗！）
        a = pick(pool);
        b = pick(pool.filter((p) => p !== a));
      }
    }
    if (!a || !b || a === b) return false;
    this.crownMatch = !!crownMatch;

    this.a = a;
    this.b = b;
    this.winner = null;
    this.loser = null;
    this.round = 0;
    this.turn = Math.random() < 0.5 ? 0 : 1;

    this.layout(a, b);

    a.startFight(b, '#ef4d84');
    b.startFight(a, '#3f97e0');
    a.hpShow = 0; b.hpShow = 0;
    this.kingA = a.king; this.kingB = b.king;
    a.king = false;               // 皇冠先收起来，免得和血条抢位置
    b.king = false;

    // 从原地「跳」上台：intro 阶段在两处坐标之间插值，不硬瞬移
    this.txA = this.cx - this.off();
    this.txB = this.cx + this.off();
    this.fromA = { x: a.x, y: a.y };
    this.fromB = { x: b.x, y: b.y };
    a.fight.homeX = this.txA; b.fight.homeX = this.txB;
    a.facing = 1; b.facing = -1;
    a.label = 4; b.label = 4;
    a.x = this.fromA.x; a.y = this.fromA.y;

    // 圈里原有的果子收走：台上正打着架，脚边躺着苹果太出戏
    World.food = World.food.filter((f) => !this.inRing(f.x, f.y));

    // 圈里的闲杂猪先请出去，站成一圈看戏
    this.usher();

    World.mode = 'arena';
    World.modeT = 0;
    World.hovered = null;
    // 擂台刚散场就天降篮球太挤了，把必杀往后推一点
    Ult.cd = Math.max(Ult.cd, 12);

    // 开场：地上一圈冲击波 + 抖一下镜头
    World.rings.push({ x: this.cx, y: this.cy, t: 0, r: this.r * 0.9, color: '#ffffff' });
    World.burst(this.cx, this.cy - this.r * 0.3, 12, '#ffe9b0', { speed: 1.1, up: 80 });
    World.shake = Math.max(World.shake, 0.55);

    this.active = true;
    this.phase = 'intro';
    this.t = 0;
    this.phaseT = 1.15;
    this.landed = false;
    Sfx.arenaGong();
    log(`<b>${esc(a.login)}</b> 对上 <b>${esc(b.login)}</b>，一局定胜负`, 'duel');
    return true;
  },

  /* 场地：尽量挑一块不压泥坑、不压食槽的空地 */
  layout(a, b) {
    const s = (a.size() + b.size()) / 2;
    const r = clamp(s * 2.05, Math.min(W, H) * 0.15, Math.min(W, H) * 0.30);
    this.r = r;

    const cy = clamp(
      groundTop + (floorY - groundTop) * 0.66,
      groundTop + s * 0.95,
      floorY - s * 0.2
    );
    this.cy = cy;

    // 几个候选横坐标，挑离泥坑 / 食槽最远的那个
    let bestX = W * 0.5, bestGap = -1;
    for (const k of [0.5, 0.44, 0.56, 0.38, 0.62]) {
      const cx = W * k;
      const dPen = Math.hypot((cx - Scene.pen.x) / 1.6, (cy - Scene.pen.y) / 0.7);
      const dTr = Math.hypot(cx - Scene.trough.x, (cy - Scene.trough.y) / 0.6);
      const gap = Math.min(dPen, dTr) - Math.abs(k - 0.5) * 40;
      if (gap > bestGap) { bestGap = gap; bestX = cx; }
    }
    this.cx = clamp(bestX, r + 12, W - r - 12);
  },

  off() { return Math.max(this.r * 0.42, this.a.size() * 0.64); },

  /* 点在不在擂台范围里（椭圆判定，稍微放一点余量） */
  inRing(x, y) {
    const nx = (x - this.cx) / (this.r * 1.05);
    const ny = (y - this.cy) / (this.r * 0.48);
    return nx * nx + ny * ny < 1;
  },

  /* 上台的跳跃：位置插值 + 一个抛物线的小腾空 */
  jumpTo(p, from, tx, e, hop) {
    const s = p.size();
    p.x = lerp(from.x, tx, e);
    p.y = lerp(from.y, this.cy, e);
    p.lift = hop * s * 0.30;
    p.rot = (p === this.a ? 1 : -1) * hop * 6;
    p.facing = p === this.a ? 1 : -1;
  },

  /* 观众别踩进圈里：越线的沿椭圆径向推回绳子外面 */
  keepOut(dt) {
    const { cx, cy, r } = this;
    const RX = r * 1.14, RY = r * 0.52;
    for (const p of World.pigs) {
      if (p === this.a || p === this.b || p.fight || p.duel || p.knock > 0) continue;

      // 正后方那一竖条是血条 / VS 的位置，谁站进来就往两边挪
      if (p.y < cy && Math.abs(p.x - cx) < r * 0.92) {
        const side = p.x < cx ? -1 : 1;
        const gap = r * 0.94 - Math.abs(p.x - cx);
        p.x = clamp(p.x + side * Math.min(gap, 150 * (dt || 0.016)), 40, W - 40);
        if (p.state === 'walk') { p.tx = p.x; p.ty = p.y; }
      }

      const nx = (p.x - cx) / RX;
      const ny = (p.y - cy) / RY;
      const d = Math.hypot(nx, ny);
      if (d >= 1) continue;
      // 正好在圆心时没有方向，按编号挑一边，免得除零
      const ang = d < 0.0001 ? (p.id % 2 ? 0 : Math.PI) : Math.atan2(ny, nx);
      p.x = clamp(cx + Math.cos(ang) * RX * 1.02, 40, W - 40);
      p.y = clamp(cy + Math.sin(ang) * RY * 1.02, groundTop + p.size() * 0.62, floorY - 4);
      p.clampIn();
      if (p.state === 'walk') { p.tx = p.x; p.ty = p.y; }
    }
  },

  /* 开打前把看客排到擂台两侧：正后方留给血条和 VS，不然一半人挡在中间 */
  usher() {
    const { cx, cy, r } = this;
    const others = World.pigs.filter((p) => p !== this.a && p !== this.b);
    // 屏幕窄的时候站不下那么多观众，挤在一起反而看不清擂台
    const seats = clamp(Math.floor(W / 112), 3, 10);
    const perSide = Math.max(1, Math.ceil(Math.min(others.length, seats) / 2));

    others.forEach((p, i) => {
      if (p.duel || p.knock > 0) return;
      if (i < seats) {
        const side = i % 2 ? 1 : -1;
        const k = Math.floor(i / 2);
        p.x = clamp(
          cx + side * r * (1.26 + (k % 2) * 0.16),
          40, W - 40
        );
        p.y = clamp(
          cy - r * 0.34 + (k - (perSide - 1) / 2) * r * 0.48 + rand(-3, 3),
          groundTop + p.size() * 0.62,
          floorY - 6
        );
        p.tx = p.x; p.ty = p.y;
        p.state = 'idle';
        p.stateT = rand(1.2, 2.4);
        p.act = null;
        p.napping = false;
        p.happy = Math.max(p.happy, 0.7);
      }
      // 站不下的、本来就在圈里的，都先请到绳子外面
      if (this.inRing(p.x, p.y)) {
        const nx = (p.x - cx) / (r * 1.05);
        const ny = (p.y - cy) / (r * 0.5);
        const ang = nx || ny ? Math.atan2(ny, nx) : Math.PI;
        p.x = clamp(cx + Math.cos(ang) * r * 1.22, 40, W - 40);
        p.y = clamp(cy + Math.sin(ang) * r * 0.60, groundTop + p.size() * 0.62, floorY - 6);
      }
      p.clampIn();
    });
  },

  update(dt) {
    if (!this.active) return;
    const a = this.a, b = this.b;
    if (!a || !b) { this.abort(); return; }

    // 名字一直挂着，不然两边分不清谁是谁
    a.label = Math.max(a.label, 0.5);
    b.label = Math.max(b.label, 0.5);

    // 观众别踩进圈里：每帧轻轻往外推，比一次性赶走自然
    this.keepOut(dt);

    if (this.phase === 'intro') {
      this.t += dt;
      // 上台那一下：先跳到半空再落到自己的半场
      const k = clamp(this.t / (this.phaseT * 0.82), 0, 1);
      const e = easeOutCubic(k);
      const hop = Math.sin(Math.PI * Math.min(1, k * 1.04));
      this.jumpTo(a, this.fromA, this.txA, e, hop);
      this.jumpTo(b, this.fromB, this.txB, e, hop);
      if (k >= 1 && !this.landed) {
        this.landed = true;
        World.shake = Math.max(World.shake, 0.7);
        for (const p of [a, b]) {
          World.burst(p.x, p.y, 8, '#e8dcc4', { speed: 0.5, up: 40 });
          World.rings.push({ x: p.x, y: p.y, t: 0, r: p.size() * 0.55, color: 'rgba(255,255,255,.9)' });
        }
      }
      if (this.t >= this.phaseT) {
        this.phase = 'fight';
        this.t = 0;
        this.nextAt = 0.5;
      }
      return;
    }

    if (this.phase === 'over') {
      this.t += dt;
      if (this.t >= this.phaseT) this.stop();
      return;
    }

    this.t += dt;

    // 到点就轮到下一头出手；两头都还在收招就再等一会儿
    if (this.t >= this.nextAt) {
      const atk = this.turn === 0 ? a : b;
      const def = this.turn === 0 ? b : a;
      if (atk.fight.state === 'idle' && def.fight.state === 'idle') {
        atk.fight.state = 'charge';
        atk.fight.st = 0;
        this.turn = 1 - this.turn;
        this.round++;
        this.nextAt = this.t + rand(1.0, 1.45);
      } else {
        this.nextAt = this.t + 0.2;
      }
    }

    if (this.t > ARENA_TIME) this.timeout();
  },

  /* 冲上去撞到的那一下：闪 / 挡 / 实打实挨一下 */
  hit(atk, def) {
    if (this.phase !== 'fight') return;
    const fa = atk.fight, fd = def.fight;
    if (!fa || !fd || fd.hp <= 0) return;

    const roll = Math.random();
    let kind = 'hit';
    if (roll < 0.13) kind = 'dodge';
    else if (roll < 0.40) kind = 'block';

    const dir = sgn(def.x - atk.x) || 1;
    const contactX = (atk.x + def.x) / 2;
    const contactY = Math.min(atk.head().y, def.head().y) + def.size() * 0.22;
    const s = def.size();

    fa.state = 'recoil';
    fa.st = 0;
    fa.vx = -atk.facing * 150;

    if (kind === 'dodge') {
      fd.state = 'dodge';
      fd.st = 0;
      Sfx.arenaHit(def.x, 'dodge');
      World.pop(def.x, def.head().y - s * 0.12, '闪', '#7c9cd6');
      World.shake = Math.max(World.shake, 0.25);
      return;
    }

    let dmg = Math.round(rand(13, 20));
    const crit = kind === 'hit' && Math.random() < 0.17;
    if (crit) dmg = Math.round(dmg * 1.75);

    if (kind === 'block') {
      fd.state = 'block';
      fd.st = 0;
      fd.vx = dir * 95;
      dmg = Math.max(2, Math.round(dmg * 0.28));
      World.shake = Math.max(World.shake, 0.55);
      Sfx.arenaHit(contactX, 'block');
      World.pop(contactX, contactY - s * 0.3, `挡 ${dmg}`, '#4a86c8');
      World.burst(contactX, contactY, 5, '#cfe0f2', { speed: 0.55, up: 50 });
    } else {
      fd.state = 'hit';
      fd.st = 0;
      fd.hitRot = -dir * rand(16, 26);
      fd.vx = dir * rand(210, 300);
      World.shake = Math.max(World.shake, crit ? 1.35 : 0.95);
      World.flashes.push({ x: contactX, y: contactY, t: 0, life: crit ? 0.26 : 0.18, r: s * (crit ? 0.52 : 0.34) });
      World.rings.push({ x: contactX, y: contactY, t: 0, r: s * 0.62, color: crit ? '#ffe08a' : '#ffffff' });
      World.burst(contactX, contactY, crit ? 12 : 7, '#f6e3bd', { speed: 0.95, up: 90 });
      World.burst(contactX, contactY, crit ? 6 : 3, '#ffb4c6', { speed: 0.7, up: 70 });
      Sfx.arenaHit(contactX, crit ? 'crit' : 'hit');
      World.pop(contactX + rand(-14, 14), contactY - s * 0.34,
        `${crit ? '暴击 ' : '-'}${dmg}`, crit ? '#d81b46' : '#ff3f6d');
    }

    fd.hp = Math.max(0, fd.hp - dmg);

    // 边上的猪跟着起哄
    for (const p of World.pigs) {
      if (p === atk || p === def || p.fight) continue;
      if (Math.hypot(p.x - this.cx, p.y - this.cy) < this.r * 2.1) p.happy = Math.max(p.happy, 0.55);
    }

    if (fd.hp <= 0) this.finish(atk, def);
  },

  finish(winner, loser) {
    this.phase = 'over';
    this.t = 0;
    this.phaseT = 2.6;
    this.winner = winner;
    this.loser = loser;

    loser.fight.state = 'ko';
    loser.fight.st = 0;
    loser.fight.hitRot = sgn(loser.x - winner.x) * 22;
    winner.fight.state = 'cheer';
    winner.fight.st = 0;

    const s = loser.size();
    World.shake = Math.max(World.shake, 1.3);
    World.rings.push({ x: loser.x, y: loser.y - s * 0.4, t: 0, r: s * 0.95, color: '#ffd9e4' });
    World.burst(loser.x, loser.y - s * 0.6, 16, '#ffd45e', { speed: 1.2, up: 130 });
    Sfx.arenaHit(loser.x, 'ko');
    World.pop(loser.x, loser.head().y - s * 0.2, 'K.O.', '#ff2f60');
    for (const p of World.pigs) {
      if (p === winner || p === loser) continue;
      if (Math.hypot(p.x - this.cx, p.y - this.cy) < this.r * 2.4) p.happy = 1.4;
    }
    log(`<b>${esc(winner.login)}</b> 在擂台上放倒了 <b>${esc(loser.login)}</b>，${Math.max(1, this.round)} 回合结束`);
    toast(`${winner.login} 赢下擂台`);
  },

  timeout() {
    const a = this.a, b = this.b;
    const aw = a.fight.hp === b.fight.hp ? Math.random() < 0.5 : a.fight.hp > b.fight.hp;
    this.finish(aw ? a : b, aw ? b : a);
  },

  /* 散场：收掉状态，把场地还给日常 */
  stop() {
    const w = this.winner, l = this.loser;
    if (this.a) { this.a.endFight(); this.a.king = !!this.kingA; }
    if (this.b) { this.b.endFight(); this.b.king = !!this.kingB; }
    if (w) {
      w.wins += 1;
      w.happy = 2.2; w.label = 3.6;
      if (l && l.king && !w.king && (this.crownMatch || Math.random() < 0.55)) {
        World.stealCrown(w, 26);
      }
    }
    this.crownMatch = false;
    if (l) { l.happy = 0; l.hitT = 0.4; l.state = 'idle'; l.stateT = rand(1.4, 2.4); }
    this.active = false;
    this.phase = 'idle';
    this.t = 0;
    this.a = null; this.b = null;
    this.winner = null; this.loser = null;
    World.mode = 'calm';
    World.modeT = 0;
    World.eventT = rand(12, 20);
    Ult.cd = Math.max(Ult.cd, 9);      // 刚打完别马上砸篮球
  },

  /* 重开 / 切仓库时直接收摊，别把 fight 状态带到新场里 */
  abort() {
    if (!this.active) return;
    if (this.a) { this.a.endFight(); this.a.king = !!this.kingA; }
    if (this.b) { this.b.endFight(); this.b.king = !!this.kingB; }
    this.active = false;
    this.phase = 'idle';
    this.t = 0;
    this.a = null; this.b = null;
    World.mode = 'calm';
    World.modeT = 0;
  },

  /* 地面：一块踩秃的泥地 + 一圈绳子，左右各染一方的颜色 */
  drawGround(g) {
    if (!this.active) return;
    const { cx, cy, r } = this;
    const rx = r * 1.04, ry = r * 0.36;

    g.save();
    const grd = g.createLinearGradient(0, cy - ry, 0, cy + ry);
    grd.addColorStop(0, 'rgba(222,201,160,.92)');
    grd.addColorStop(0.55, 'rgba(208,183,138,.95)');
    grd.addColorStop(1, 'rgba(188,161,116,.96)');
    g.fillStyle = grd;
    g.beginPath();
    g.ellipse(cx, cy, rx, ry, 0, 0, TAU);
    g.fill();

    // 内圈再压一层浅色，看起来是被踩实的
    g.fillStyle = 'rgba(244,231,203,.30)';
    g.beginPath();
    g.ellipse(cx, cy - ry * 0.06, rx * 0.86, ry * 0.86, 0, 0, TAU);
    g.fill();

    // 中间的擂台线
    g.strokeStyle = 'rgba(255,255,255,.34)';
    g.lineWidth = Math.max(1, r * 0.012);
    g.beginPath();
    g.moveTo(cx, cy - ry * 0.92);
    g.lineTo(cx, cy + ry * 0.92);
    g.stroke();

    // 一方一半的绳圈
    g.lineWidth = Math.max(1.6, r * 0.022);
    g.beginPath();
    g.ellipse(cx, cy, rx, ry, 0, Math.PI / 2, Math.PI * 1.5);
    g.strokeStyle = 'rgba(239,77,132,.62)';
    g.stroke();
    g.beginPath();
    g.ellipse(cx, cy, rx, ry, 0, -Math.PI / 2, Math.PI / 2);
    g.strokeStyle = 'rgba(63,151,224,.62)';
    g.stroke();

    // 绳上的小旗：左右各一根
    for (const side of [-1, 1]) {
      const fx = cx + side * rx;
      const fh = Math.max(12, r * 0.16);
      g.strokeStyle = 'rgba(120,92,66,.55)';
      g.lineWidth = Math.max(1, r * 0.012);
      g.beginPath();
      g.moveTo(fx, cy);
      g.lineTo(fx, cy - fh);
      g.stroke();
      g.fillStyle = side < 0 ? '#ef4d84' : '#3f97e0';
      g.beginPath();
      g.moveTo(fx, cy - fh);
      g.lineTo(fx + side * fh * 0.52, cy - fh * 0.74);
      g.lineTo(fx, cy - fh * 0.48);
      g.closePath();
      g.fill();
    }
    g.restore();
  },

  /* HUD：固定在擂台上方的对称格斗血条 + 中央 VS / 回合 / 倒计时 */
  drawHud(g) {
    if (!this.active) return;
    const a = this.a, b = this.b;
    if (!a || !b) return;
    const s = (a.size() + b.size()) / 2;
    const x = this.cx;

    g.save();
    g.textAlign = 'center';
    g.textBaseline = 'middle';

    if (this.phase === 'intro') {
      this.drawBanner(g, s);
      g.restore();
      return;
    }

    const vr = clamp(s * 0.125, 13, 20);
    const hudSafe = getHudTopSafe();
    const topLim = Math.max(hudSafe + vr + 14, this.cy - s * 1.18);
    const y = clamp(topLim, hudSafe + vr + 12, Math.max(hudSafe + vr + 12, this.cy - this.r * 0.36));

    const barW = clamp(this.r * 0.78, 72, Math.min(188, W * 0.32));
    const barH = clamp(s * 0.085, 8, 13);
    const gap = vr + 10;

    const drawSideBar = (pig, side) => {
      const f = pig.fight;
      const k = clamp(f.hp / ARENA_HP, 0, 1);
      const bx = side < 0 ? x - gap - barW : x + gap;
      const by = y - barH / 2;

      g.save();
      g.font = '800 11.5px "PingFang SC","Microsoft YaHei",system-ui,sans-serif';
      const hpTxt = String(Math.ceil(f.hp));
      const hpW = g.measureText(hpTxt).width;
      const nm = fitText(g, pig.login, barW - hpW - 10);

      g.lineWidth = 3;
      g.strokeStyle = 'rgba(255,253,248,.92)';
      g.fillStyle = '#3c2720';
      g.textBaseline = 'bottom';
      if (side < 0) {
        g.textAlign = 'left';
        g.strokeText(nm, bx + 2, by - 3);
        g.fillText(nm, bx + 2, by - 3);
        g.textAlign = 'right';
        g.fillStyle = f.color;
        g.strokeText(hpTxt, bx + barW - 2, by - 3);
        g.fillText(hpTxt, bx + barW - 2, by - 3);
      } else {
        g.textAlign = 'right';
        g.strokeText(nm, bx + barW - 2, by - 3);
        g.fillText(nm, bx + barW - 2, by - 3);
        g.textAlign = 'left';
        g.fillStyle = f.color;
        g.strokeText(hpTxt, bx + 2, by - 3);
        g.fillText(hpTxt, bx + 2, by - 3);
      }

      g.shadowColor = 'rgba(58,36,44,.22)';
      g.shadowBlur = 6;
      g.fillStyle = 'rgba(255,253,248,.82)';
      roundRect(g, bx, by, barW, barH, barH / 2);
      g.fill();
      g.shadowBlur = 0;
      g.strokeStyle = 'rgba(255,255,255,.95)';
      g.lineWidth = 1.4;
      roundRect(g, bx, by, barW, barH, barH / 2);
      g.stroke();

      if (k > 0) {
        const fw = Math.max(barH, barW * k);
        const fx = side < 0 ? bx + barW - fw : bx;
        g.fillStyle = f.color;
        roundRect(g, fx, by, fw, barH, barH / 2);
        g.fill();
        g.save();
        g.globalAlpha = 0.30;
        g.fillStyle = '#ffffff';
        roundRect(g, fx + 2, by + 1.5, Math.max(1, fw - 4), barH * 0.38, barH * 0.19);
        g.fill();
        g.restore();
      }
      if (f.state === 'charge') {
        g.globalAlpha = 0.32 + 0.32 * Math.sin(clock * 18);
        g.fillStyle = '#fff6c8';
        roundRect(g, bx, by, barW, barH, barH / 2);
        g.fill();
      }
      g.restore();
    };

    drawSideBar(a, -1);
    drawSideBar(b, 1);

    // VS 圆钮：两边各半圈自己的颜色
    g.beginPath();
    g.arc(x, y, vr, Math.PI / 2, Math.PI * 1.5);
    g.fillStyle = 'rgba(239,77,132,.95)';
    g.fill();
    g.beginPath();
    g.arc(x, y, vr, -Math.PI / 2, Math.PI / 2);
    g.fillStyle = 'rgba(63,151,224,.95)';
    g.fill();
    g.strokeStyle = 'rgba(255,255,255,.95)';
    g.lineWidth = 1.6;
    g.beginPath();
    g.arc(x, y, vr, 0, TAU);
    g.stroke();

    g.fillStyle = '#fff';
    g.font = `900 ${Math.max(9, vr * 0.78)}px "PingFang SC","Microsoft YaHei",system-ui,sans-serif`;
    g.fillText('VS', x, y + 0.5);

    // 回合数 + 倒计时胶囊
    if (this.phase === 'fight') {
      const rem = Math.max(0, Math.ceil(ARENA_TIME - this.t));
      const info = this.round > 0 ? `第 ${this.round} 回合 · ${rem}s` : `${rem}s`;
      g.font = '700 10.5px "PingFang SC","Microsoft YaHei",system-ui,sans-serif';
      const iw = g.measureText(info).width + 16;
      const iy = y - vr - 15;
      g.fillStyle = 'rgba(60,39,32,.78)';
      roundRect(g, x - iw / 2, iy - 9, iw, 18, 9);
      g.fill();
      g.fillStyle = '#fffdf7';
      g.fillText(info, x, iy + 0.5);
    }

    if (this.phase === 'over') this.drawBanner(g, s);
    g.restore();
  },

  /* 开场 / 结算的横幅，压在擂台前沿并避让底部工具栏 */
  drawBanner(g, s) {
    const a = this.a, b = this.b;
    if (!a || !b) return;
    const x = this.cx;
    const intro = this.phase === 'intro';
    if (!intro && (!this.winner || !this.loser)) return;
    const fs = clamp(s * 0.19, 15, 24);
    const maxBannerW = Math.min(W - 32, 340);

    g.save();
    g.textAlign = 'center';
    g.textBaseline = 'middle';

    g.font = `800 ${fs}px "PingFang SC","Microsoft YaHei",system-ui,sans-serif`;
    const title = fitText(g, intro ? '擂台开打' : `${this.winner.login} 赢了`, maxBannerW - 36);
    const w1 = g.measureText(title).width;
    g.font = `600 ${fs * 0.60}px "PingFang SC","Microsoft YaHei",system-ui,sans-serif`;
    const sub = fitText(g, intro ? `${a.login}  VS  ${b.login}` : `${this.loser.login} 被顶趴了`, maxBannerW - 36);
    const w2 = g.measureText(sub).width;
    const pw = Math.min(maxBannerW, Math.max(w1, w2) + fs * 1.8);
    const ph = fs * 1.95;
    const by = Math.min(this.cy + this.r * 0.36 + 10, floorY - ph - 6);

    g.shadowColor = 'rgba(56,30,24,.18)';
    g.shadowBlur = 12;
    g.shadowOffsetY = 4;
    g.fillStyle = 'rgba(255,253,248,.96)';
    roundRect(g, x - pw / 2, by, pw, ph, Math.min(16, ph / 2));
    g.fill();
    g.shadowBlur = 0; g.shadowOffsetY = 0;
    g.strokeStyle = 'rgba(116,84,64,.18)';
    g.lineWidth = 1.2;
    g.stroke();

    g.fillStyle = '#4a2531';
    g.font = `800 ${fs}px "PingFang SC","Microsoft YaHei",system-ui,sans-serif`;
    g.fillText(title, x, by + fs * 0.72);
    g.fillStyle = 'rgba(96,64,74,.68)';
    g.font = `600 ${fs * 0.60}px "PingFang SC","Microsoft YaHei",system-ui,sans-serif`;
    g.fillText(sub, x, by + fs * 1.44);
    g.restore();
  },
};

/* ------------------------------ 事件 ------------------------------ */
const EVENTS = [
  {
    id: 'parade', name: '猪圈巡游', hint: '绕场一周，队形随心情正反走', w: 3,
    run() {
      World.paradeDir = Math.random() < 0.5 ? 1 : -1;
      World.setMode('parade', rand(6.5, 9.5), '猪圈巡游');
    },
  },
  {
    id: 'feast', name: '开饭了', hint: '全都挤到食槽那边抢吃的', w: 3,
    run() {
      World.setMode('feast', rand(6.5, 9), '开饭时间');
      for (let i = 0; i < 3; i++) World.spawnFood({ near: { x: Scene.trough.x - 90, y: Scene.trough.y + 30 }, force: true });
    },
  },
  {
    id: 'nap', name: '集体午睡', hint: '太阳正好，一头一头都躺下了', w: 2,
    run() { World.setMode('nap', rand(7, 10), '集体午睡'); },
  },
  {
    id: 'dance', name: '蹦迪时间', hint: '不知道谁起的头，全场都在摇', w: 3,
    run() {
      World.setMode('dance', rand(6, 8.5), '蹦迪派对');
      for (let i = 0; i < 18; i++) {
        World.burst(rand(W * 0.15, W * 0.85), rand(groundTop + 40, floorY - 30), 2,
          pick(['#ff7aa2', '#ffd447', '#6fd6ff', '#a87bff', '#85e085']), { speed: 0.9, up: 100 });
      }
    },
  },
  {
    id: 'panic', name: '电闪雷鸣', hint: '轰隆一声吓得全往树底下钻', w: 2,
    run() {
      World.setMode('panic', 4.5, '打雷躲雨');
      World.rain = Math.max(World.rain, 4.2);
      World.lightning = 1;
      World.shake = Math.max(World.shake, 1.1);
      Sfx.thunder();
      for (let i = 0; i < 3; i++) {
        World.after(() => {
          if (World.rain > 0) {
            World.lightning = 0.75;
            World.burst(rand(W * 0.2, W * 0.8), 40, 10, '#cfe6ff', { speed: 1.2 });
          }
        }, i * 650);
      }
    },
  },
  {
    id: 'rain', name: '一阵小雨', hint: '下起太阳雨，雨停说不定有彩虹', w: 2,
    run() { World.rain = rand(4.5, 6.5); },
  },
  {
    id: 'rainbow', name: '出彩虹了', hint: '天边挂起彩虹，地上冒出甜果子', w: 2,
    run() {
      World.rainbow = 1;
      Sfx.rainbow();
      for (const p of World.pigs) p.happy = 1.6;
      for (let i = 0; i < 2; i++) World.spawnFood({ force: true });
    },
  },
  {
    id: 'apple', name: '天降果雨', hint: '谁把树摇了，掉下一地好吃的', w: 3,
    run() {
      const cnt = randi(5, 8);
      for (let i = 0; i < cnt; i++) {
        World.after(() => {
          const x = rand(W * 0.10, W * 0.90), landY = rand(groundTop + 68, floorY - 16);
          World.apples.push({ x, y: rand(-60, 30), v: rand(240, 360), landY, t: 0, life: 2.2 });
          World.after(() => {
            World.spawnFood({ x, y: landY, k: pick(['apple', 'peach', 'strawb', 'pear']), force: true });
            World.burst(x, landY, 6, '#ffd9e4', { speed: 0.7 });
          }, 560);
        }, i * 180);
      }
    },
  },
  {
    id: 'brawl', name: '突发吵架', hint: '一言不合就顶起来了', w: 2,
    run() {
      const ps = World.pigs.filter((p) => !p.duel && !p.fight && p.cool <= 0);
      if (ps.length < 2) return false;
      const pairs = ps.length >= 4 && Math.random() < 0.35 ? 2 : 1;
      for (let k = 0; k < pairs; k++) {
        const avail = World.pigs.filter((p) => !p.duel && !p.fight && p.cool <= 0);
        if (avail.length < 2) break;
        const a = pick(avail);
        const b = pick(avail.filter((p) => p !== a));
        a.x = lerp(a.x, b.x, 0.45);
        a.y = lerp(a.y, b.y, 0.45) + 10;
        startDuel(a, b);
      }
      return true;
    },
  },
  {
    id: 'arena', name: '擂台开打', hint: '两头猪被拱进圈里，一局定胜负', w: 2,
    run() { return Arena.start(); },
  },
  {
    id: 'mud', name: '集体滚泥', hint: '泥坑那边传来一片快活的哼哼', w: 2,
    run() {
      const pen = Scene.pen;
      for (const p of World.pigs) {
        if (p.duel || p.fight) continue;
        p.state = 'walk'; p.act = null;
        p.tx = pen.x + rand(-pen.rx * 0.9, pen.rx * 0.9);
        p.ty = pen.y + rand(-pen.ry * 0.6, pen.ry * 0.9);
      }
      World.after(() => {
        Sfx.mudSplash(pen.x);
        for (const p of World.pigs) {
          if (Math.hypot(p.x - pen.x, p.y - pen.y) < pen.rx * 1.4) {
            p.act = { kind: 'roll', dur: 1.2 }; p.actT = 0; p.happy = 1.4;
            World.burst(p.x, p.y - p.size() * 0.3, 6, '#a0805a', { speed: 0.7 });
          }
        }
      }, 1300);
    },
  },
  {
    id: 'newcomer', name: '来了头新猪', hint: '从栅栏外面溜进来一头陌生猪', quiet: true, w: 1,
    run() {
      if (BR.active || World.pigs.length >= MAX_PIGS) return false;
      const name = pick(['newbie', 'anon-pig', 'drive-by', 'first-pr', 'hotfix-hog', 'lgtm-pig', 'git-oink', 'wild-boar']);
      const np = new Pig({ login: name, commits: randi(3, 28) }, World.pigs.length, World.pigs.length + 1);
      np.x = rand(W * 0.2, W * 0.8); np.y = groundTop + 32;
      np.state = 'walk'; np.pickWanderTarget(); np.happy = 1.8; np.label = 4;
      World.pigs.push(np);
      Sfx.oink(np.x, 1.18);
      World.rank = [...World.pigs].sort((a, b) => b.commits - a.commits);
      if (currentModeTag === 'live') {
        el.rcPigs.textContent = World.pigs.length;
      } else {
        _source = [..._source, { login: name, commits: np.commits }];
        updateCard({ repo: currentRepo, contributors: _source }, currentLive);
      }
      renderRoster(true);
      log(`<b>来了头新猪</b> · [${esc(np.trait.name)}] <b>${esc(name)}</b> 从栅栏缝里钻了进来`, 'event');
      return true;
    },
  },
  {
    id: 'gift', name: '豪华投喂', hint: '栅栏外哗啦啦扔进来一堆好东西', w: 2,
    run() {
      const n = randi(4, 6);
      for (let i = 0; i < n; i++) World.spawnFood({ force: true });
      Sfx.pop();
      for (const p of World.pigs) p.happy = Math.max(p.happy, 1.0);
    },
  },
  {
    id: 'tornado', name: '猪圈旋风', hint: '一阵调皮旋风吹过，猪全转起来了', w: 2,
    run() {
      const cx = rand(W * 0.28, W * 0.72), cy = rand(groundTop + 80, floorY - 50);
      World.shake = Math.max(World.shake, 0.9);
      World.rings.push({ x: cx, y: cy, t: 0, r: 160 * UNIT, color: '#ffffff' });
      World.burst(cx, cy - 20, 22, '#e2f5ff', { speed: 1.8, up: 160 });
      Sfx.tornado();
      for (const p of World.pigs) {
        if (p.fight) continue;
        const dx = p.x - cx, dy = p.y - cy, d = Math.hypot(dx, dy) || 1;
        const kick = clamp(220 - d * 0.45, 55, 190);
        p.x = clamp(p.x + (dx / d) * kick, 36, W - 36);
        p.y = clamp(p.y + (dy / d) * kick * 0.45, groundTop + 36, floorY - 8);
        p.act = { kind: 'roll', dur: 1.1 }; p.actT = 0;
        p.dizzy = Math.max(p.dizzy, 1.1);
      }
      World.spawnFood({ x: cx, y: cy, special: 'mystery', force: true });
    },
  },
  {
    id: 'golden_rush', name: '黄金果降临', hint: '一颗闪瞎眼的黄金果掉在正中央，全员开抢！', w: 2,
    run() {
      const fx = rand(W * 0.30, W * 0.70), fy = rand(groundTop + 70, floorY - 40);
      const f = World.spawnFood({ x: fx, y: fy, special: 'golden', force: true });
      if (!f) return false;
      Sfx.golden();
      World.rings.push({ x: fx, y: fy, t: 0, r: 120 * UNIT, color: '#ffd447' });
      for (const p of World.pigs) {
        if (p.duel || p.fight || p.knock > 0) continue;
        p.targetFood = f; p.state = 'seek'; p.digestT = 0; p.act = null;
      }
    },
  },
  {
    id: 'uprising', name: '篡位挑战', hint: '有小猪不服猪王，当场下战书抢皇冠！', w: 2,
    run() {
      const king = World.pigs.find((p) => p.king && !p.duel && !p.fight && p.knock <= 0);
      const rebels = World.pigs.filter((p) => p !== king && !p.duel && !p.fight && p.knock <= 0);
      if (!king || !rebels.length) return false;
      const rebel = pick(rebels);
      rebel.charged = true; rebel.food = SKILL_CAP;
      return Arena.start(rebel, king, true);
    },
  },
  {
    id: 'yawn_chain', name: '传染打哈欠', hint: '一头猪打了个哈欠，周围一个接一个倒头就睡', w: 2,
    run() {
      const awake = World.pigs.filter((p) => !p.duel && !p.fight && p.knock <= 0);
      if (awake.length < 3) return false;
      const start = pick(awake);
      const sorted = [...awake].sort((a, b) => dist2(a, start) - dist2(b, start)).slice(0, Math.min(6, awake.length));
      sorted.forEach((p, idx) => {
        World.after(() => {
          if (World.mode === 'calm' && !p.dead && !p.duel && !p.fight && p.knock <= 0) {
            p.state = 'nap'; p.soloNapT = rand(4.5, 6.8); p.act = null;
            Sfx.yawn(p.x);
            World.pop(p.x, p.y - p.size() * 0.9, '哈欠~', '#5b7ec9');
          }
        }, idx * 520);
      });
    },
  },
  {
    id: 'zoomies', name: '全员发疯跑酷', hint: '不知道受了啥刺激，一半的猪开始满场狂飙', w: 2,
    run() {
      Sfx.oink();
      for (const p of World.pigs) {
        if (p.duel || p.fight || p.knock > 0) continue;
        if (Math.random() < 0.62) {
          p.zoomT = rand(4.0, 6.5); p.state = 'walk'; p.pickWanderTarget(); p.happy = 1.6;
        }
      }
    },
  },
  {
    id: 'mystery_shower', name: '神秘盲盒空投', hint: '天上掉下几个发光盲盒，吃了会变大变小还是中招？', w: 2,
    run() {
      const cnt = randi(2, 3);
      Sfx.mystery();
      for (let i = 0; i < cnt; i++) {
        const f = World.spawnFood({ special: 'mystery', force: true });
        if (f) World.rings.push({ x: f.x, y: f.y, t: 0, r: 78 * UNIT, color: '#a87bff' });
      }
    },
  },
  {
    id: 'time_shift', name: '天色流转', hint: '牧场换了种光影氛围', quiet: true, w: 1,
    run() {
      const next = (World.atmoIdx + randi(1, ATMOS.length - 1)) % ATMOS.length;
      World.setAtmo(next, false);
    },
  },
];

let lastEventId = null;
function triggerRandomEvent(force) {
  let ev = null;
  if (force && typeof force === 'object') ev = force;
  else {
    const pool = EVENTS.filter((e) => {
      if (e.id === lastEventId) return false;
      if (e.id === 'newcomer' && World.pigs.length >= MAX_PIGS) return false;
      if ((e.id === 'arena' || e.id === 'uprising') && Arena.active) return false;
      return true;
    });
    const weighted = [];
    for (const e of pool) {
      const w = e.w || 2;
      for (let i = 0; i < w; i++) weighted.push(e);
    }
    ev = pick(weighted);
  }
  if (!ev) return;
  const ok = ev.run();
  if (ok === false) return;
  lastEventId = ev.id;
  toast(ev.name);
  if (!ev.quiet) log(`<b>${ev.name}</b> · ${ev.hint}`, 'event');
}

/* ------------------------------ 粒子 / 天气 绘制 ------------------------------ */
// 🌈 的 Noto 贴图是斜着裁在正方形里的（右侧被切平），直接贴会露出直角边，
// 所以这条彩虹还是画的：颜色照抄 Noto 那七道色带，圆头收尾。
const RAINBOW_BANDS = ['#ff6b4a', '#ffa53e', '#ffd83d', '#8ed34e', '#4fc3f7', '#5c7cfa', '#9b8cf0'];

function drawRainbow(g, a) {
  const rh = Math.min(W * 0.54, H * 0.40);
  const cx = W * 0.5;
  const baseY = groundTop + rh * 0.16;
  const lw = Math.max(8, rh * 0.058);
  g.save();
  g.beginPath();
  g.rect(0, 0, W, groundTop + 2);      // 只露上半截，像从山后拱出来
  g.clip();
  g.globalAlpha = a * 0.62;
  g.lineWidth = lw;
  g.lineCap = 'round';
  for (let i = 0; i < RAINBOW_BANDS.length; i++) {
    g.strokeStyle = RAINBOW_BANDS[i];
    g.beginPath();
    g.arc(cx, baseY, rh - i * lw * 1.02, Math.PI, TAU);
    g.stroke();
  }
  g.restore();
}

function drawWeather(g) {
  if (World.rainbow > 0) {
    drawRainbow(g, Math.sin(Math.min(1, World.rainbow) * Math.PI));
  }

  // 🌧️ 下雨：天上压一朵雨云
  if (World.rain > 0) {
    const s = clamp(Math.min(W * 0.24, H * 0.28), 120, 260);
    const ra = clamp(World.rain, 0, 1);
    // 雨云偏左，别和右边的太阳叠在一起
    const cx = W * 0.34 + Math.sin(clock * 0.25) * W * 0.015;
    const cy = H * 0.03 + s * 0.44;
    // 先给天空蒙一层冷色，阴天的感觉
    g.save();
    g.fillStyle = `rgba(104,128,156,${0.10 * ra})`;
    g.fillRect(0, 0, W, H);
    g.restore();
    SCENERY.draw(g, 'rain', cx, cy, s, { alpha: ra * 0.88 });
  }

  if (World.drops.length) {
    g.save();
    g.strokeStyle = 'rgba(150,205,240,.75)';
    g.lineWidth = 1.5;
    g.lineCap = 'round';
    for (const d of World.drops) {
      g.beginPath();
      g.moveTo(d.x, d.y);
      g.lineTo(d.x - 1.6, d.y + d.l);
      g.stroke();
    }
    g.restore();
  }
}

function drawApples(g) {
  const size = 30 * UNIT;
  for (const a of World.apples) {
    const fade = a.t > a.life - 0.8 ? clamp((a.life - a.t) / 0.8, 0, 1) : 1;
    const rot = Math.sin(a.t * 3 + a.x) * 0.2;
    if (SCENERY.draw(g, 'apple', a.x, a.y, size, { rot, alpha: fade })) continue;
    // 贴图没加载上就退回手画的苹果
    g.save();
    g.globalAlpha = fade;
    g.translate(a.x, a.y);
    g.rotate(rot);
    g.scale(1.45, 1.45);
    g.fillStyle = '#e8484f';
    g.beginPath();
    g.arc(-3, 0, 6.2, 0, TAU);
    g.arc(3, 0, 6.2, 0, TAU);
    g.fill();
    g.fillStyle = '#6cbb56';
    g.beginPath();
    g.ellipse(3.4, -9, 3.4, 1.9, -0.5, 0, TAU);
    g.fill();
    g.restore();
  }
}

/* 地上的花草果子：冒出来 → 轻轻上下浮 → 快过期时淡出 */
function drawFood(g) {
  for (const f of World.food) {
    const grow = clamp(f.t / 0.4, 0, 1);
    const out = f.t > f.life - 1.6 ? clamp((f.life - f.t) / 1.6, 0, 1) : 1;
    const a = Math.min(grow, out);
    if (a <= 0.02) continue;
    const near = clamp((f.y - groundTop) / Math.max(1, floorY - groundTop), 0, 1);
    const s = f.s * (0.85 + near * 0.45) * (0.6 + a * 0.4);
    const y = f.y - 3 - Math.sin(clock * (f.special ? 3.8 : 2.2) + f.bob) * (f.special ? 5 : 3);

    // 柔光
    g.save();
    const glR = s * (f.special ? 1.35 : 0.95);
    const gl = g.createRadialGradient(f.x, y - s * 0.25, 1, f.x, y - s * 0.25, glR);
    if (f.special === 'golden') {
      gl.addColorStop(0, `rgba(255,216,74,${0.82 * a})`);
      gl.addColorStop(0.55, `rgba(255,190,46,${0.34 * a})`);
      gl.addColorStop(1, 'rgba(255,190,46,0)');
    } else if (f.special === 'mystery') {
      gl.addColorStop(0, `rgba(176,120,255,${0.75 * a})`);
      gl.addColorStop(0.55, `rgba(110,180,255,${0.28 * a})`);
      gl.addColorStop(1, 'rgba(176,120,255,0)');
    } else {
      gl.addColorStop(0, `rgba(255,255,255,${0.5 * a})`);
      gl.addColorStop(1, 'rgba(255,255,255,0)');
    }
    g.fillStyle = gl;
    g.beginPath(); g.arc(f.x, y - s * 0.25, glR, 0, TAU); g.fill();
    g.restore();

    g.save();
    g.globalAlpha = 0.14 * a;
    g.fillStyle = '#33531f';
    g.beginPath();
    g.ellipse(f.x, f.y + 1, s * 0.34 * a, s * 0.12 * a, 0, 0, TAU);
    g.fill();
    g.restore();

    if (f.special === 'mystery') {
      // 神秘盲盒：炫彩胶囊球 + 问号
      g.save();
      g.globalAlpha = a;
      const r = s * 0.42;
      const cy = y - r - 2;
      const mg = g.createLinearGradient(f.x - r, cy - r, f.x + r, cy + r);
      mg.addColorStop(0, '#a87bff');
      mg.addColorStop(0.5, '#ff77a9');
      mg.addColorStop(1, '#ffd452');
      g.fillStyle = mg;
      g.strokeStyle = 'rgba(255,255,255,.92)';
      g.lineWidth = 2.2;
      g.beginPath(); g.arc(f.x, cy, r, 0, TAU); g.fill(); g.stroke();
      g.fillStyle = '#fff';
      g.font = `900 ${Math.round(r * 1.15)}px "PingFang SC","Microsoft YaHei",sans-serif`;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('?', f.x, cy + 1);
      g.restore();
      MARKS.draw(g, 'sparkle', f.x + s * 0.42, y - s * 0.65, s * 0.38, { alpha: 0.7 + 0.3 * Math.sin(clock * 6 + f.bob) });
    } else {
      SCENERY.drawOn(g, f.k, f.x, y, s, { alpha: a, flip: f.flip });
      if (f.special === 'golden') {
        const pulse = 0.5 + 0.5 * Math.sin(clock * 6 + f.bob);
        MARKS.draw(g, 'sparkle', f.x + s * 0.38, y - s * 0.62, s * (0.34 + pulse * 0.14), { alpha: 0.92 * a });
        MARKS.draw(g, 'sparkle', f.x - s * 0.38, y - s * 0.28, s * 0.26, { alpha: 0.72 * a });
      } else {
        const tw = Math.sin(clock * 2.4 + f.bob * 2.2);
        if (tw > 0.72) {
          MARKS.draw(g, 'sparkle', f.x + s * 0.36, y - s * 0.38, s * 0.34, { alpha: (tw - 0.72) / 0.28 });
        }
      }
    }
  }
}

/* 天色氛围 + 萤火虫 + 雷电白闪 */
function drawAtmosphere(g) {
  const atmo = ATMOS[World.atmoIdx] || ATMOS[0];
  if (World.atmoIdx > 0) {
    g.save();
    // 天空加强着色，草地柔和过渡
    const grad = g.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, atmo.skyTint);
    grad.addColorStop(0.45, atmo.tint);
    grad.addColorStop(1, atmo.tint);
    g.fillStyle = grad;
    g.fillRect(0, 0, W, H);
    g.restore();
  }
  // 樱花微风的飘落花瓣
  if (atmo.id === 'sakura' && World.petals.length) {
    g.save();
    for (const pt of World.petals) {
      g.save();
      g.translate(pt.x, pt.y);
      g.rotate(pt.rot);
      g.globalAlpha = 0.82;
      g.fillStyle = '#ff9ec2';
      g.beginPath();
      g.ellipse(0, 0, pt.r, pt.r * 0.56, 0, 0, TAU);
      g.fill();
      g.fillStyle = '#ffd6e7';
      g.beginPath();
      g.ellipse(-pt.r * 0.2, -pt.r * 0.1, pt.r * 0.45, pt.r * 0.25, 0, 0, TAU);
      g.fill();
      g.restore();
    }
    g.restore();
  }
  // 暮色与夏夜的萤火虫
  if ((atmo.id === 'twilight' || atmo.id === 'night') && World.fireflies.length) {
    g.save();
    for (const ff of World.fireflies) {
      const glow = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(ff.ph * 1.4));
      const rg = g.createRadialGradient(ff.x, ff.y, 0, ff.x, ff.y, ff.r * 4.2);
      rg.addColorStop(0, `rgba(255,244,160,${glow})`);
      rg.addColorStop(0.4, `rgba(255,226,110,${glow * 0.45})`);
      rg.addColorStop(1, 'rgba(255,226,110,0)');
      g.fillStyle = rg;
      g.beginPath(); g.arc(ff.x, ff.y, ff.r * 4.2, 0, TAU); g.fill();
    }
    g.restore();
  }
  if (World.lightning > 0) {
    g.save();
    g.fillStyle = `rgba(245,250,255,${World.lightning * 0.58})`;
    g.fillRect(0, 0, W, H);
    g.restore();
  }
}

/* 吃到的 +1：往上飘一小截再淡出 */
function drawPops(g) {
  for (const p of World.pops) {
    const k = p.t / p.life;
    const a = k < 0.15 ? k / 0.15 : 1 - (k - 0.15) / 0.85;
    const fs = Math.max(12, 15 * UNIT);
    g.save();
    g.globalAlpha = clamp(a, 0, 1);
    g.font = `800 ${fs}px "PingFang SC","Microsoft YaHei",sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineWidth = 3;
    g.strokeStyle = 'rgba(255,255,255,.92)';
    g.strokeText(p.text, p.x, p.y - k * fs * 2.4);
    g.fillStyle = p.color;
    g.fillText(p.text, p.x, p.y - k * fs * 2.4);
    g.restore();
  }
}

/* 撞击 / 蓄力的扩散圈 */
function drawRings(g) {
  for (const r of World.rings) {
    const k = r.t / 0.55;
    g.save();
    g.globalAlpha = (1 - k) * 0.7;
    g.strokeStyle = r.color;
    g.lineWidth = Math.max(2, 7 * (1 - k));
    g.beginPath();
    g.arc(r.x, r.y, r.r * (0.35 + k * 1.6), 0, TAU);
    g.stroke();
    g.restore();
  }

  // 撞上的一瞬间那一团白光
  for (const f of World.flashes) {
    const k = f.t / f.life;
    const r = f.r * (1 + k * 1.1);
    const grd = g.createRadialGradient(f.x, f.y, 0, f.x, f.y, r);
    grd.addColorStop(0, `rgba(255,255,255,${0.95 * (1 - k)})`);
    grd.addColorStop(0.35, `rgba(255,246,214,${0.6 * (1 - k)})`);
    grd.addColorStop(1, 'rgba(255,240,190,0)');
    g.save();
    g.fillStyle = grd;
    g.beginPath();
    g.arc(f.x, f.y, r, 0, TAU);
    g.fill();
    g.restore();
  }
}

function drawParticles(g) {
  for (const p of World.particles) {
    const k = 1 - p.t / p.life;
    g.save();
    g.globalAlpha = clamp(k, 0, 1);
    g.fillStyle = p.color;
    g.beginPath();
    g.arc(p.x, p.y, p.r * (0.5 + k * 0.5), 0, TAU);
    g.fill();
    g.restore();
  }
}

/* ------------------------------ 主循环 ------------------------------ */
let lastT = 0;
let cutinHidden = false;
function frame(now) {
  const dt = Math.min(0.05, (now - lastT) / 1000 || 0.016);
  lastT = now;
  // 调试用：冻结画面（无头浏览器截图时抓某一帧）
  if (window.__FROZEN) { requestAnimationFrame(frame); return; }
  clock += dt;

  World.update(dt);
  Sfx.tickAmbient(dt);

  ctx.clearRect(0, 0, W, H);

  // 撞牛时抖一下镜头。背景多画 6px，抖动时边上不会露出空白
  const sh = World.shake;
  ctx.save();
  if (sh > 0) ctx.translate(rand(-1, 1) * sh * 5, rand(-1, 1) * sh * 4);

  if (Scene.bg) {
    ctx.drawImage(Scene.bg, -6, -6, W + 12, H + 12);
    Scene.drawClouds(ctx, dt);      // ☁️ 飘
    Scene.drawSky(ctx, clock);      // ☀️ 慢慢转（画在云前面，不然会被云整块盖住）
    Scene.drawBirds(ctx, dt);       // 🐦 路过
  }
  drawWeather(ctx);
  drawApples(ctx);
  Arena.drawGround(ctx);
  drawFood(ctx);

  // 按 y 排序，后面的猪先画
  const list = [...World.pigs].sort((a, b) => a.y - b.y);
  for (const p of list) p.draw(ctx);

  drawRings(ctx);
  drawParticles(ctx);
  drawBooms(ctx);                 // 💥 必杀命中
  Scene.drawBugs(ctx, dt);        // 🦋 在花丛里飘
  ctx.restore();

  drawAtmosphere(ctx);
  drawPops(ctx);
  Arena.drawHud(ctx);
  updateStatusHud();
  drawShots(ctx);
  drawBall(ctx);
  drawCutin(ctx);                 // 必杀 cut-in：最后画，盖住一切

  // 演出期间把 HUD 淡出去
  const hide = Ult.phase !== 'idle' && Ult.t < Ult.END;
  if (hide !== cutinHidden) {
    cutinHidden = hide;
    document.body.classList.toggle('cutin', hide);
  }

  // 悬停提示
  if (World.hovered) drawHoverCard(ctx, World.hovered);

  requestAnimationFrame(frame);
}

function drawHoverCard(g, p) {
  const s = p.size();
  const x = p.x;
  const headBottom = p.y - p.lift - s * (p.king ? 1.06 : 0.90) - 8;
  const fs = clamp(s * 0.092, 12, 14.5);
  const sfs = Math.max(10, fs * 0.76);
  const lfs = Math.max(9.5, fs * 0.72);
  const maxCardW = clamp(W - 24, 196, 268);
  const padX = 12;

  const trait = p.trait ? p.trait.name : '闲逛';
  const buffMap = { giant: '巨无霸', tiny: '迷你', turbo: '暴走', shield: '护盾' };
  const buffTxt = p.buffKind && p.buffT > 0 ? ` · ${buffMap[p.buffKind] || ''}${Math.ceil(p.buffT)}s` : '';
  const rawMeta = BR.active
    ? `${p.kills} 淘汰 · ${p.moodText()}${buffTxt}`
    : `${p.commits} 贡献 · ${p.moodText()}${p.wins > 0 ? ` · ${p.wins}胜` : ''}${buffTxt}`;

  g.save();
  g.font = `700 ${sfs}px "PingFang SC","Microsoft YaHei",sans-serif`;
  const traitW = g.measureText(trait).width + 12;

  g.font = `800 ${fs}px "PingFang SC","Microsoft YaHei",sans-serif`;
  const title = fitText(g, p.login, maxCardW - padX * 2 - traitW - 8);
  const nameW = g.measureText(title).width;

  g.font = `600 ${sfs}px "PingFang SC","Microsoft YaHei",sans-serif`;
  const meta = fitText(g, rawMeta, maxCardW - padX * 2);
  const metaW = g.measureText(meta).width;

  g.font = `700 ${lfs}px "PingFang SC","Microsoft YaHei",sans-serif`;
  const labelW = g.measureText('体力').width;
  const hpCur = Math.round(p.fight ? p.fight.hp : p.hp);
  const hpCap = p.fight ? ARENA_HP : p.hpMax;
  const hpNum = `${hpCur}/${hpCap}`;
  const skNum = p.charged ? '满能' : `${p.food}/${p.skillCap()}`;
  const numW = Math.max(g.measureText(hpNum).width, g.measureText(skNum).width);

  const bh = 6;
  const rowH = Math.max(bh + 7, lfs + 5);
  const minBarRowW = labelW + 8 + 72 + 8 + numW;
  const w = clamp(Math.max(nameW + traitW + padX * 2 + 8, metaW + padX * 2, minBarRowW + padX * 2), 178, maxCardW);
  const h = 10 + fs * 1.25 + 4 + sfs * 1.2 + 8 + rowH * 2 + 8;

  const hudSafe = getHudTopSafe();
  const flipDown = headBottom - h < hudSafe;
  const top = flipDown ? Math.min(H - h - 14, p.y + s * 0.24) : headBottom - h;
  const cx = clamp(x, w / 2 + 10, Math.max(w / 2 + 10, W - w / 2 - 10));
  const left = cx - w / 2;

  // 气泡主体 + 小指向三角
  const tipX = clamp(x, left + 16, left + w - 16);
  const tipY = flipDown ? top : top + h;
  const tipDir = flipDown ? -1 : 1;

  g.shadowColor = 'rgba(54,32,26,.20)';
  g.shadowBlur = 16;
  g.shadowOffsetY = 5;
  g.fillStyle = 'rgba(255,253,248,.96)';
  roundRect(g, left, top, w, h, 14);
  g.fill();
  g.shadowBlur = 0; g.shadowOffsetY = 0;
  g.strokeStyle = 'rgba(116,84,64,.18)';
  g.lineWidth = 1.2;
  g.stroke();

  // 指向小猪的小三角（盖住边线）
  g.beginPath();
  g.moveTo(tipX - 6, tipY - tipDir * 1.2);
  g.lineTo(tipX, tipY + tipDir * 6);
  g.lineTo(tipX + 6, tipY - tipDir * 1.2);
  g.closePath();
  g.fillStyle = 'rgba(255,253,248,.96)';
  g.fill();
  g.beginPath();
  g.moveTo(tipX - 6, tipY);
  g.lineTo(tipX, tipY + tipDir * 6);
  g.lineTo(tipX + 6, tipY);
  g.strokeStyle = 'rgba(116,84,64,.18)';
  g.stroke();

  // 第一行：名字 + 性格标签
  const r1Y = top + 11 + fs * 0.48;
  g.font = `800 ${fs}px "PingFang SC","Microsoft YaHei",sans-serif`;
  g.fillStyle = '#3c2720';
  g.textAlign = 'left'; g.textBaseline = 'middle';
  g.fillText(title, left + padX, r1Y);

  const tx = left + padX + nameW + 7;
  const th = sfs + 6;
  g.fillStyle = p.trait ? p.trait.bg : '#f4ece8';
  roundRect(g, tx, r1Y - th / 2, traitW, th, th / 2);
  g.fill();
  g.font = `700 ${sfs}px "PingFang SC","Microsoft YaHei",sans-serif`;
  g.fillStyle = p.trait ? p.trait.fg : '#7a6258';
  g.textAlign = 'center';
  g.fillText(trait, tx + traitW / 2, r1Y + 0.5);

  // 第二行：贡献 / 淘汰 + 心情 + 胜场 + Buff
  const r2Y = r1Y + fs * 0.85 + 6;
  g.textAlign = 'left';
  g.font = `600 ${sfs}px "PingFang SC","Microsoft YaHei",sans-serif`;
  g.fillStyle = '#7a6258';
  g.fillText(meta, left + padX, r2Y);

  // 分隔细线
  const sepY = r2Y + sfs * 0.72 + 4;
  g.fillStyle = 'rgba(116,84,64,.10)';
  g.fillRect(left + padX, sepY, w - padX * 2, 1);

  // 第三、四行：体力与技能条（带数值）
  const bx = left + padX + labelW + 7;
  const by = sepY + 8;
  const sy = by + rowH;
  const realBarW = left + w - padX - numW - 7 - bx;

  g.font = `700 ${lfs}px "PingFang SC","Microsoft YaHei",sans-serif`;
  g.textAlign = 'right';
  g.fillStyle = 'rgba(122,98,88,.82)';
  g.fillText('体力', bx - 6, by + bh / 2);
  g.fillText('技能', bx - 6, sy + bh / 2);

  g.fillStyle = '#5b4238';
  g.fillText(hpNum, left + w - padX, by + bh / 2);
  g.fillStyle = p.charged ? '#c87200' : '#5b4238';
  g.fillText(skNum, left + w - padX, sy + bh / 2);

  const hpK = clamp(hpCur / Math.max(1, hpCap), 0, 1);
  g.fillStyle = 'rgba(116,84,64,.14)';
  roundRect(g, bx, by, realBarW, bh, bh / 2);
  g.fill();
  if (hpK > 0) {
    g.fillStyle = hpGrad(g, bx, bx + realBarW, hpK);
    roundRect(g, bx, by, Math.max(bh, realBarW * hpK), bh, bh / 2);
    g.fill();
  }

  g.fillStyle = 'rgba(235,84,125,.14)';
  roundRect(g, bx, sy, realBarW, bh, bh / 2);
  g.fill();
  const k = p.charged ? 1 : clamp(p.food / p.skillCap(), 0, 1);
  if (k > 0) {
    const grd = g.createLinearGradient(bx, 0, bx + realBarW, 0);
    if (p.charged) { grd.addColorStop(0, '#ffcc3d'); grd.addColorStop(1, '#ff9a3d'); }
    else { grd.addColorStop(0, '#f56c94'); grd.addColorStop(1, '#ffb26b'); }
    g.fillStyle = grd;
    roundRect(g, bx, sy, Math.max(bh, realBarW * k), bh, bh / 2);
    g.fill();
  }
  g.restore();
}

function roundRect(g, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  g.beginPath();
  g.moveTo(x + rr, y);
  g.arcTo(x + w, y, x + w, y + h, rr);
  g.arcTo(x + w, y + h, x, y + h, rr);
  g.arcTo(x, y + h, x, y, rr);
  g.arcTo(x, y, x + w, y, rr);
  g.closePath();
}

/* 血量配色：还多就绿，过半黄，快没了红 */
function hpGrad(g, x0, x1, k) {
  const grd = g.createLinearGradient(x0, 0, x1, 0);
  if (k > 0.5) {
    grd.addColorStop(0, '#34c06a');
    grd.addColorStop(1, '#9adf63');
  } else if (k > 0.25) {
    grd.addColorStop(0, '#ffc63d');
    grd.addColorStop(1, '#ff9d3d');
  } else {
    grd.addColorStop(0, '#ff3550');
    grd.addColorStop(1, '#ff7d63');
  }
  return grd;
}

/* ------------------------------ 徽章 ------------------------------ */
const Badge = {
  dateStr() {
    const d = new Date();
    return `${d.getFullYear()}.${pad2(d.getMonth() + 1)}.${pad2(d.getDate())}`;
  },

  // 在 (cx, cy) 处画一只猪，脚底对齐 cy
  pigSprite(g, cx, cy, size, frame = 0, flip = 1) {
    if (!Atlas.ready) return;
    const f = Atlas.frame(frame);
    g.save();
    g.translate(cx, cy);
    g.scale(flip, 1);
    g.drawImage(Atlas.canvas, f.sx, f.sy, FCELL, FCELL, -size / 2, -size * ANCHOR_Y, size, size);
    g.restore();
  },

  crown(g, x, y, w) {
    if (MARKS.drawOn(g, 'crown', x, y, w * 1.55)) return;
    g.save();
    g.translate(x, y);
    g.fillStyle = '#ffcb52';
    g.strokeStyle = '#dfa222';
    g.lineWidth = Math.max(1.2, w * 0.035);
    g.beginPath();
    g.moveTo(-w / 2, 0);
    g.lineTo(-w / 2, -w * 0.54);
    g.lineTo(-w * 0.22, -w * 0.25);
    g.lineTo(0, -w * 0.74);
    g.lineTo(w * 0.22, -w * 0.25);
    g.lineTo(w / 2, -w * 0.54);
    g.lineTo(w / 2, 0);
    g.closePath();
    g.fill();
    g.stroke();
    g.fillStyle = '#ff7796';
    g.beginPath(); g.arc(0, -w * 0.17, w * 0.08, 0, TAU); g.fill();
    g.restore();
  },

  draw(king, repoName, scale, theme = 'meadow', opt = {}) {
    const isBR = !!opt.br;
    const w = 640, h = 186;
    const c = document.createElement('canvas');
    c.width = Math.round(w * scale);
    c.height = Math.round(h * scale);
    const g = c.getContext('2d');
    g.scale(scale, scale);

    const PAL = {
      meadow: {
        bg0: '#fffdf7', bg1: '#fff4f8', bg2: '#ffe5ef', stroke: 'rgba(204,54,96,.22)',
        stripeA: 'rgba(255,255,255,.55)', stripeB: 'rgba(255,214,232,.30)',
        kicker: '#b6899a', title: '#cc3660', sub: '#674e47', repo: '#9e847b',
        pillBg: 'rgba(255,255,255,.86)', pillFg: '#b86882', inner: 'rgba(255,196,64,.42)',
        circle: '#ffffff', circleStroke: 'rgba(235,84,125,.24)', foot: 'rgba(176,136,150,.75)',
      },
      sunset: {
        bg0: '#fffcf2', bg1: '#fff1d9', bg2: '#ffdcb8', stroke: 'rgba(217,120,24,.26)',
        stripeA: 'rgba(255,255,255,.52)', stripeB: 'rgba(255,212,150,.32)',
        kicker: '#b57b3c', title: '#c85519', sub: '#63432d', repo: '#9a7558',
        pillBg: 'rgba(255,253,247,.88)', pillFg: '#b8651b', inner: 'rgba(235,148,24,.40)',
        circle: '#fffdf8', circleStroke: 'rgba(229,148,23,.28)', foot: 'rgba(170,120,74,.75)',
      },
      berry: {
        bg0: '#2d2136', bg1: '#3b2645', bg2: '#4d2b52', stroke: 'rgba(255,168,204,.32)',
        stripeA: 'rgba(255,255,255,.04)', stripeB: 'rgba(255,150,196,.06)',
        kicker: '#d9a9c4', title: '#ffd670', sub: '#f5e4ee', repo: '#bda0b4',
        pillBg: 'rgba(255,255,255,.12)', pillFg: '#ffd6e6', inner: 'rgba(255,214,112,.38)',
        circle: 'rgba(255,248,252,.94)', circleStroke: 'rgba(255,214,112,.55)', foot: 'rgba(217,178,204,.65)',
      },
    };
    const pal = PAL[theme] || PAL.meadow;

    const bg = g.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, pal.bg0); bg.addColorStop(0.5, pal.bg1); bg.addColorStop(1, pal.bg2);
    roundRect(g, 0.75, 0.75, w - 1.5, h - 1.5, 22);
    g.fillStyle = bg; g.fill();
    g.lineWidth = 1.5; g.strokeStyle = pal.stroke; g.stroke();

    g.save();
    roundRect(g, 0.75, 0.75, w - 1.5, h - 1.5, 22);
    g.clip();
    g.globalAlpha = 0.55;
    for (let i = -2; i < 22; i++) {
      g.fillStyle = i % 2 ? pal.stripeA : pal.stripeB;
      g.beginPath();
      g.moveTo(i * 34, 0); g.lineTo(i * 34 + 18, 0);
      g.lineTo(i * 34 - 30 + 18, h); g.lineTo(i * 34 - 30, h);
      g.closePath(); g.fill();
    }
    g.restore();

    const halo = g.createRadialGradient(88, 95, 8, 88, 95, 78);
    halo.addColorStop(0, 'rgba(255,255,255,.88)');
    halo.addColorStop(1, 'rgba(255,214,232,0)');
    g.fillStyle = halo;
    g.beginPath(); g.arc(88, 95, 78, 0, TAU); g.fill();

    g.fillStyle = pal.circle;
    g.beginPath(); g.arc(88, 95, 62, 0, TAU); g.fill();
    g.lineWidth = 2.2; g.strokeStyle = pal.circleStroke; g.stroke();

    const pigSize = 100;
    const pigFootY = 95 + 62 * 0.78;
    this.pigSprite(g, 88, pigFootY, pigSize, 0, 1);
    const headX = 88 - pigSize * 0.18;
    const headTop = pigFootY - pigSize * ART_TOP;
    this.crown(g, headX, headTop + 2, pigSize * 0.27);

    const x0 = 172;
    const dstr = this.dateStr();
    g.font = '700 11px "PingFang SC","Microsoft YaHei",system-ui,sans-serif';
    const dw = g.measureText(dstr).width + 22;
    const maxTextW = w - x0 - 28;

    g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    g.fillStyle = pal.kicker;
    g.font = '800 11px "PingFang SC","Microsoft YaHei",system-ui,sans-serif';
    g.fillText(isBR ? 'BATTLE ROYALE · WINNER' : 'DAILY PIG · CHAMPION', x0, 52);

    MARKS.draw(g, 'sparkle', 142, 60, 27, { alpha: 0.9, rot: 0.18 });
    MARKS.draw(g, 'sparkle', 42, 124, 18, { alpha: 0.72, rot: -0.28 });

    g.fillStyle = pal.title;
    g.font = '900 32px "PingFang SC","Microsoft YaHei",system-ui,sans-serif';
    const mainTitle = isBR ? '大逃杀吃鸡冠军！' : '本日最强猪！';
    g.fillText(fitText(g, mainTitle, maxTextW), x0 - 2, 95);

    g.fillStyle = pal.sub;
    g.font = '700 13.5px "PingFang SC","Microsoft YaHei",system-ui,sans-serif';
    const name = king ? `@${king.login}` : '@someone';
    const traitTag = king && king.trait ? ` · [${king.trait.name}]` : '';
    const subLine = isBR
      ? `${name} · ${king ? king.kills : 0} 淘汰 · 存活 ${Math.round(opt.brTime || 0)}s${traitTag}`
      : `${name} · ${king ? king.commits : 0} commits${traitTag}${king && king.wins > 0 ? ` · ${king.wins}胜` : ''}`;
    g.fillText(fitText(g, subLine, maxTextW), x0, 124);

    g.fillStyle = pal.repo;
    g.font = '600 11.5px "PingFang SC","Microsoft YaHei",system-ui,sans-serif';
    g.fillText(fitText(g, repoName, maxTextW - 120), x0, 145);

    roundRect(g, w - 24 - dw, 22, dw, 24, 12);
    g.fillStyle = pal.pillBg; g.fill();
    g.lineWidth = 1; g.strokeStyle = pal.stroke; g.stroke();
    g.fillStyle = pal.pillFg;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(dstr, w - 24 - dw / 2, 34.5);

    g.textAlign = 'right'; g.textBaseline = 'alphabetic';
    g.fillStyle = pal.foot;
    g.font = '700 9.5px "PingFang SC","Microsoft YaHei",system-ui,sans-serif';
    g.fillText('GOOGLE NOTO PIG', w - 24, 162);

    g.lineWidth = 1.2; g.strokeStyle = pal.inner;
    roundRect(g, 8, 8, w - 16, h - 16, 16); g.stroke();
    return c;
  },
};

/* ------------------------------ 数据 ------------------------------ */
const SAMPLE = {
  repo: 'pig-garden/daily-pig',
  contributors: [
    { login: 'mudbath', commits: 214 },
    { login: 'truffle', commits: 168 },
    { login: 'porkchop', commits: 132 },
    { login: 'curlytail', commits: 97 },
    { login: 'oinkmaster', commits: 84 },
    { login: 'hamlet', commits: 71 },
    { login: 'snout', commits: 58 },
    { login: 'baconbits', commits: 46 },
    { login: 'mudpie', commits: 39 },
    { login: 'acorn', commits: 27 },
    { login: 'piglet', commits: 18 },
    { login: 'curly', commits: 9 },
  ],
};

let currentRepo = SAMPLE.repo;
let currentLive = false;
const repoCache = new Map();

async function fetchRepo(slug) {
  const clean = slug.trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\/+$/, '');
  const parts = clean.split('/');
  if (parts.length < 2 || !parts[0] || !parts[1]) {
    throw new Error('格式应该是 owner/repo');
  }
  const full = `${parts[0]}/${parts[1]}`;
  const cacheKey = full.toLowerCase();
  const cached = repoCache.get(cacheKey);
  if (cached && Date.now() - cached.ts < 5 * 60 * 1000) {
    return cached.data;
  }

  const opt = { headers: { Accept: 'application/vnd.github+json' } };
  const rateMsg = (res) => {
    const reset = Number(res.headers.get('X-RateLimit-Reset'));
    if (reset) {
      const mins = Math.max(1, Math.ceil((reset * 1000 - Date.now()) / 60000));
      return `GitHub 限流了，约 ${mins} 分钟后再试`;
    }
    return 'GitHub 限流了，过一会儿再试';
  };

  const rr = await fetch(`https://api.github.com/repos/${full}`, opt);
  if (rr.status === 404) throw new Error('仓库不存在，或者还没公开');
  if (rr.status === 403 || rr.status === 429) throw new Error(rateMsg(rr));
  if (!rr.ok) throw new Error(`拉取失败（${rr.status}）`);

  const cr = await fetch(`https://api.github.com/repos/${full}/contributors?per_page=100`, opt);
  if (cr.status === 403 || cr.status === 429) throw new Error(rateMsg(cr));
  if (!cr.ok) throw new Error(`贡献者拉取失败（${cr.status}）`);
  const list = await cr.json();
  if (!Array.isArray(list) || !list.length) throw new Error('这个仓库还没有贡献者');

  const valid = list
    .filter((u) => u && u.login)
    .map((u) => ({ login: String(u.login), commits: u.contributions || 0, isBot: u.type === 'Bot' || /\[bot\]$/i.test(u.login) }))
    .filter((u) => u.commits > 0);
  const humans = valid.filter((u) => !u.isBot);
  const picked = (humans.length ? humans : valid).map(({ login, commits }) => ({ login, commits }));
  if (!picked.length) throw new Error('这个仓库还没有有效贡献者');

  const data = { repo: full, contributors: picked };
  repoCache.set(cacheKey, { ts: Date.now(), data });
  return data;
}

const RANDOM_NAMES = [
  'oink-ops', 'async-ham', 'hotfix-snout', 'rust-boar', 'docker-pig',
  'git-blame-me', 'zero-bug-hog', 'sleepy-sow', 'turbo-bacon', 'pixel-trotter',
  'pr-lgtm', 'sudo-oink', 'truffle-dev', 'mudbath-pro', 'porkchop-js',
  'curly-tail', 'acorn-bot', 'bacon-bits', 'hamlet-ts', 'snout-cli',
  'oink-master', 'mud-runner', 'snack-overflow', 'piglet-db', 'wild-commit',
];

const RANDOM_REPOS = [
  'pig-farm/chaos-engine', 'oink-labs/truffle-os', 'mud-corp/hotfix-996',
  'snout-dev/turbo-pork', 'ranch-io/daily-oink', 'bacon-hq/zero-sleep',
];

function makeRandomCrew() {
  const count = randi(8, 15);
  const pool = [...RANDOM_NAMES].sort(() => Math.random() - 0.5).slice(0, count);
  const curve = pick(['balanced', 'whale', 'rivals', 'wild']);
  const contributors = pool.map((login, i) => {
    let commits;
    if (curve === 'whale') commits = i === 0 ? randi(320, 620) : randi(8, 85);
    else if (curve === 'rivals') commits = i < 2 ? randi(220, 310) : randi(15, 110);
    else if (curve === 'balanced') commits = randi(40, 140);
    else commits = Math.round(Math.pow(Math.random(), 2.2) * 420) + randi(5, 25);
    return { login, commits };
  }).sort((a, b) => b.commits - a.commits);
  return { repo: pick(RANDOM_REPOS), contributors };
}

/* ------------------------------ UI ------------------------------ */
const el = {
  log: document.getElementById('log'),
  toast: document.getElementById('toast'),
  rcName: document.getElementById('rcName'),
  rcTag: document.getElementById('rcTag'),
  rcPigs: document.getElementById('rcPigs'),
  rcCommits: document.getElementById('rcCommits'),
  rcKing: document.getElementById('rcKing'),
  repoForm: document.getElementById('repoForm'),
  repoInput: document.getElementById('repoInput'),
  loadBtn: document.getElementById('loadBtn'),
  modal: document.getElementById('modal'),
  badgeModalTitle: document.getElementById('badgeModalTitle'),
  badgeImg: document.getElementById('badgeImg'),
  mdBox: document.getElementById('mdBox'),
  hudTop: document.querySelector('.hud-top'),
  logoPig: document.getElementById('logoPig'),
  atmoDot: document.getElementById('atmoDot'),
  atmoLabel: document.getElementById('atmoLabel'),
  eventPill: document.getElementById('eventPill'),
  eventPillText: document.getElementById('eventPillText'),
  eventPillBar: document.getElementById('eventPillBar'),
  rosterDrawer: document.getElementById('rosterDrawer'),
  rosterList: document.getElementById('rosterList'),
  btnRosterToggle: document.getElementById('btnRosterToggle'),
  btnSound: document.getElementById('btnSound'),
  chaosSwitch: document.getElementById('chaosSwitch'),
  badgeThemes: document.getElementById('badgeThemes'),
  btnBR: document.getElementById('btnBR'),
  btnBRText: document.getElementById('btnBRText'),
  brHud: document.getElementById('brHud'),
  brAlive: document.getElementById('brAlive'),
  brTotal: document.getElementById('brTotal'),
  brPhase: document.getElementById('brPhase'),
  brTopKiller: document.getElementById('brTopKiller'),
  killFeed: document.getElementById('killFeed'),
  brModal: document.getElementById('brModal'),
  brWinName: document.getElementById('brWinName'),
  brWinTrait: document.getElementById('brWinTrait'),
  brWinStats: document.getElementById('brWinStats'),
  brWinnerCanvas: document.getElementById('brWinnerCanvas'),
  brPodium: document.getElementById('brPodium'),
};

let currentModeTag = 'sample'; // sample | live | random
let currentBadgeTheme = 'meadow';
let lastRosterSync = 0;
let badgeModeBR = false;
let lastHudH = 0;
function syncHudLayout() {
  if (!el.hudTop) return;
  const bottom = Math.ceil(el.hudTop.getBoundingClientRect().bottom);
  if (bottom > 0 && bottom !== lastHudH) {
    lastHudH = bottom;
    document.documentElement.style.setProperty('--hud-h', `${bottom}px`);
  }
}
function getHudTopSafe() {
  return (lastHudH || 76) + 8;
}

let toastTimer = 0;
function toast(text) {
  el.toast.textContent = text;
  el.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.toast.classList.remove('show'), 1800);
}

function log(html, cat = '') {
  const p = document.createElement('p');
  if (cat) p.className = 'cat-' + cat;
  p.innerHTML = '<span>' + html + '</span>';
  el.log.appendChild(p);
  const box = el.log.getBoundingClientRect();
  while (el.log.children.length > 1 &&
         el.log.firstElementChild.getBoundingClientRect().top < box.top - 0.5) {
    el.log.removeChild(el.log.firstElementChild);
  }
}

function updateCard(data, live) {
  const total = data.contributors.reduce((s, c) => s + c.commits, 0);
  let king = data.contributors[0];
  for (const c of data.contributors) if (c.commits > king.commits) king = c;
  el.rcName.textContent = data.repo;
  el.rcName.title = data.repo;
  const tagText = currentModeTag === 'live' ? '实时' : currentModeTag === 'random' ? '随机' : '示例';
  el.rcTag.textContent = tagText;
  el.rcTag.className = 'rc-tag' + (currentModeTag === 'live' ? ' live' : currentModeTag === 'random' ? ' random' : '');
  el.rcPigs.textContent = data.contributors.length;
  el.rcCommits.textContent = total >= 1000 ? (total / 1000).toFixed(1) + 'k' : total;
  el.rcKing.textContent = king ? king.login : '-';
  el.rcKing.title = king ? king.login : '';
}

function loadPigs(data, live, modeTag) {
  currentRepo = data.repo;
  currentLive = !!live;
  currentModeTag = modeTag || (live ? 'live' : 'sample');
  _source = data.contributors;
  World.reset(data.contributors);
  updateCard(data, live);
  renderRoster(true);
  const king = World.rank[0];
  if (king) log(`猪圈开张，<b>${esc(king.login)}</b>[${esc(king.trait.name)}] 今天最壮`, 'event');
}

function drawLogo() {
  if (!Atlas.ready || !el.logoPig) return;
  const g = el.logoPig.getContext('2d');
  const f = Atlas.frame(0);
  g.clearRect(0, 0, 96, 96);
  // 完整裁出整头可爱 Noto 小猪并居中显示
  const sx = f.sx + FCELL * 0.08;
  const sy = f.sy + FCELL * 0.12;
  const sw = FCELL * 0.84;
  const sh = FCELL * 0.84;
  g.drawImage(Atlas.canvas, sx, sy, sw, sh, 7, 7, 82, 82);
}

function updateStatusHud() {
  const atmo = ATMOS[World.atmoIdx] || ATMOS[0];
  let label = atmo.name;
  let dotCls = atmo.dot;
  if (World.rain > 0 && atmo.id !== 'rainy') { label = '一阵小雨'; dotCls = 'rain'; }
  else if (World.rainbow > 0.15) { label = '雨后彩虹'; dotCls = 'rainbow'; }
  if (el.atmoLabel && el.atmoLabel.textContent !== label) {
    el.atmoLabel.textContent = label;
    el.atmoDot.className = 'atmo-dot' + (dotCls ? ' ' + dotCls : '');
  }

  if (el.eventPill) {
    if (Arena.active) {
      el.eventPill.hidden = false;
      el.eventPillText.textContent = Arena.crownMatch ? '篡位擂台赛' : '双猪擂台赛';
      el.eventPillBar.style.transform = 'scaleX(1)';
    } else if (World.mode !== 'calm' && World.modeT > 0 && World.eventDur > 0) {
      el.eventPill.hidden = false;
      el.eventPillText.textContent = World.eventLabel || World.mode;
      const pct = clamp(World.modeT / World.eventDur, 0, 1);
      el.eventPillBar.style.transform = `scaleX(${pct.toFixed(3)})`;
    } else {
      el.eventPill.hidden = true;
    }
  }

  if (BR.active && el.brHud) {
    el.brAlive.textContent = World.pigs.length;
    el.brTotal.textContent = BR.total;
    const mm = pad2(Math.floor(BR.t / 60)), ss = pad2(Math.floor(BR.t % 60));
    el.brPhase.textContent = BR.over ? '已决出冠军' : (World.pigs.length <= 3 ? `决战 ${mm}:${ss}` : `激战 ${mm}:${ss}`);
    const all = [...World.pigs, ...BR.eliminated];
    const topK = all.reduce((a, b) => ((b.kills || 0) > (a.kills || 0) ? b : a), all[0]);
    el.brTopKiller.textContent = topK && topK.kills > 0 ? `淘汰王 ${topK.login}(${topK.kills})` : '暂无人淘汰';
  }
  if (!el.rosterDrawer.hidden && clock - lastRosterSync > 0.6) {
    renderRoster(false);
  }
  syncHudLayout();
}

function renderRoster(force) {
  if (!el.rosterList) return;
  if (!force && el.rosterDrawer.hidden) return;
  lastRosterSync = clock;
  const list = BR.active
    ? [...[...World.pigs].sort((a, b) => b.hp - a.hp), ...[...BR.eliminated].reverse()]
    : [...World.pigs].sort((a, b) => (b.king ? 1 : 0) - (a.king ? 1 : 0) || b.commits - a.commits);
  const frag = document.createDocumentFragment();
  list.forEach((p, i) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'roster-item' + (p.king ? ' is-king' : '') + (p.dead ? ' is-dead' : '');
    const hpPct = Math.round(clamp((p.fight ? p.fight.hp / ARENA_HP : p.hp / p.hpMax) * 100, 0, 100));
    const skPct = Math.round((p.charged ? 1 : p.food / p.skillCap()) * 100);
    btn.innerHTML =
      `<span class="ri-rank">${p.dead ? '#' + p.elimRank : p.king ? '王' : i + 1}</span>` +
      `<span class="ri-main">` +
        `<span class="ri-top">` +
          `<span class="ri-name">${esc(p.login)}</span>` +
          `<span class="ri-trait" style="background:${p.trait.bg};color:${p.trait.fg}">${esc(p.trait.name)}</span>` +
        `</span>` +
        `<span class="ri-sub">` +
          `<span>${esc(p.moodText())}</span>` +
          `<span class="ri-bars">` +
            `<span class="ri-bar hp"><i style="width:${hpPct}%"></i></span>` +
            `<span class="ri-bar sk"><i style="width:${skPct}%"></i></span>` +
          `</span>` +
        `</span>` +
      `</span>` +
      `<span class="ri-commits">${BR.active ? (p.kills + '杀') : p.commits}</span>`;
    btn.addEventListener('click', () => {
      pokePig(p, true);
      if (W <= 680) {
        el.rosterDrawer.hidden = true;
        el.btnRosterToggle.classList.remove('open');
      }
    });
    frag.appendChild(btn);
  });
  el.rosterList.innerHTML = '';
  el.rosterList.appendChild(frag);
}

function pokePig(p, fromRoster) {
  if (!p) return;
  p.label = 3.2;
  p.hpShow = Math.max(p.hpShow, 3.0);
  p.spotlightT = fromRoster ? 3.2 : 1.4;
  World.hovered = p;
  World.hoverT = 3.2;
  const pitchMul = clamp(1.22 - p.base * p.scaleCur * 0.28, 0.72, 1.42);

  if (p.fight || p.duel || p.knock > 0) {
    Sfx.oink(p.x, pitchMul);
    World.burst(p.x, p.y - p.size() * 0.45, 7, '#ffd0e0', { speed: 0.7, up: 70 });
    toast(`${p.login} [${p.trait.name}] · ${p.moodText()}`);
    return;
  }

  // 6 种随机互动反馈！
  const r = randi(0, 5);
  Sfx.poke(p.x, r, pitchMul);
  const s = p.size();
  if (r === 0) {
    p.happy = 1.6; p.act = { kind: 'hop', dur: 0.8 }; p.actT = 0;
    World.burst(p.x, p.y - s * 0.45, 9, '#ffd0e0', { speed: 0.9, up: 90 });
    World.pop(p.x, p.y - s * 0.95, '开心!', '#eb547d');
  } else if (r === 1) {
    p.happy = 1.3; p.act = { kind: 'roll', dur: 1.1 }; p.actT = 0;
    World.burst(p.x, p.y - s * 0.35, 8, '#ffe599', { speed: 0.8, up: 70 });
    World.pop(p.x, p.y - s * 0.95, '打滚~', '#e59417');
  } else if (r === 2) {
    p.zoomT = 2.6; p.state = 'walk'; p.pickWanderTarget(); p.act = null;
    World.pop(p.x, p.y - s * 0.95, '溜了溜了!', '#388ad4');
  } else if (r === 3) {
    World.spawnFood({ x: p.x + p.facing * 44, y: p.y + 8, force: true });
    World.pop(p.x, p.y - s * 0.95, '藏的零食!', '#469b42');
  } else if (r === 4) {
    p.state = 'dance'; p.soloDanceT = 3.0; p.happy = 1.4;
    World.pop(p.x, p.y - s * 0.95, '原地尬舞', '#8e54e9');
  } else {
    const other = World.pigs.find((q) => q !== p && !q.duel && !q.fight && q.knock <= 0 && Math.hypot(q.x - p.x, q.y - p.y) < 190);
    if (other && World.mode === 'calm') {
      startDuel(p, other);
    } else {
      p.happy = 1.5;
      World.burst(p.x, p.y - s * 0.5, 10, '#ffd45e', { speed: 1.0, up: 100 });
      World.pop(p.x, p.y - s * 0.95, '哼哼!', '#eb547d');
    }
  }
  toast(`${p.login} [${p.trait.name}] · ${p.commits} commits`);
}

function getBadgeTarget() {
  if (badgeModeBR && BR.winner) return BR.winner;
  return World.pigs.find((p) => p.king) || (World.rank && World.rank[0]);
}

function renderBadgePreview() {
  const king = getBadgeTarget();
  const isBR = badgeModeBR && !!king;
  const c = Badge.draw(king, currentRepo, 2, currentBadgeTheme, { br: isBR, brTime: BR.t });
  el.badgeImg.src = c.toDataURL('image/png');
  if (el.badgeModalTitle) {
    el.badgeModalTitle.textContent = isBR ? '大逃杀吃鸡冠军徽章' : '本日最强猪徽章';
  }
  const slug = currentRepo.replace('/', '-');
  const file = isBR ? `daily-pig-br-${slug}.png` : `daily-pig-${slug}.png`;
  el.mdBox.textContent = `![${isBR ? '大逃杀吃鸡冠军' : '本日最强猪'}](./${file})`;
}

function openBadge(fromBR) {
  badgeModeBR = typeof fromBR === 'boolean' ? fromBR : (BR.active && BR.over && !!BR.winner);
  renderBadgePreview();
  el.modal.hidden = false;
}

function downloadBadge() {
  const king = getBadgeTarget();
  const isBR = badgeModeBR && !!king;
  const c = Badge.draw(king, currentRepo, 2, currentBadgeTheme, { br: isBR, brTime: BR.t });
  const a = document.createElement('a');
  const slug = currentRepo.replace('/', '-');
  a.download = isBR ? `daily-pig-br-${slug}.png` : `daily-pig-${slug}.png`;
  a.href = c.toDataURL('image/png');
  a.click();
}

async function copyMd() {
  const text = el.mdBox.textContent;
  try {
    await navigator.clipboard.writeText(text);
    toast('已复制 Markdown');
  } catch (e) {
    el.mdBox.focus && el.mdBox.focus();
    toast('复制失败，手动选中吧');
  }
}

/* ------------------------------ 交互 ------------------------------ */
function bind() {
  el.repoForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const v = el.repoInput.value.trim();
    if (!v) return;
    el.loadBtn.disabled = true;
    el.loadBtn.textContent = '拉取中';
    try {
      const data = await fetchRepo(v);
      loadPigs(data, true, 'live');
      toast(`载入 ${data.repo}`);
    } catch (err) {
      toast(err.message || '拉取失败');
      log(`拉取失败：${esc(err.message || '未知错误')}`);
    } finally {
      el.loadBtn.disabled = false;
      el.loadBtn.textContent = '拉取';
    }
  });

  el.btnBR.addEventListener('click', () => {
    if (BR.active) BR.stop(true);
    else BR.start();
  });
  document.getElementById('btnBrClose').addEventListener('click', () => { el.brModal.hidden = true; });
  el.brModal.addEventListener('click', (e) => { if (e.target === el.brModal) el.brModal.hidden = true; });
  document.getElementById('btnBrAgain').addEventListener('click', () => BR.start());
  document.getElementById('btnBrExit').addEventListener('click', () => BR.stop(true));
  document.getElementById('btnBrBadge').addEventListener('click', () => { el.brModal.hidden = true; openBadge(true); });

  document.getElementById('btnEvent').addEventListener('click', () => {
    if (BR.active) {
      const brEvs = EVENTS.filter((e) => ['tornado', 'golden_rush', 'mystery_shower', 'gift', 'zoomies'].includes(e.id));
      triggerRandomEvent(pick(brEvs));
      return;
    }
    if (World.mode !== 'calm') { toast('这会儿正忙着呢'); return; }
    triggerRandomEvent();
  });

  document.getElementById('btnTreat').addEventListener('click', () => {
    const cnt = randi(4, 6);
    for (let i = 0; i < cnt; i++) World.spawnFood({ force: true });
    Sfx.pop();
    toast('撒了一把随机零食！');
    log(`你往草地上撒了一把 <b>${cnt} 个随机零食</b>（含黄金果/盲盒概率）`, 'food');
  });

  document.getElementById('btnUlt').addEventListener('click', () => {
    if (Ult.phase !== 'idle') { toast('必杀还在演'); return; }
    if (World.mode !== 'calm') { toast('这会儿正忙着呢'); return; }
    if (!Ult.fire()) toast('猪太少了，先凑够 3 头');
  });

  document.getElementById('btnRandomCrew').addEventListener('click', () => {
    const wasBR = BR.active;
    if (wasBR) BR.stop(false);
    const crew = makeRandomCrew();
    loadPigs(crew, false, 'random');
    if (wasBR) BR.start();
    else { Sfx.golden(); toast(`换了一窝随机新猪（${crew.contributors.length} 头）`); }
  });

  document.getElementById('btnAtmo').addEventListener('click', () => {
    World.setAtmo(World.atmoIdx + 1, false);
    Sfx.pop();
  });

  el.chaosSwitch.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-chaos]');
    if (!btn) return;
    const lv = Number(btn.dataset.chaos);
    World.chaos = clamp(lv, 0, 2);
    el.chaosSwitch.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === btn));
    World.eventT = Math.min(World.eventT, 4.5 * CHAOS_CFG[World.chaos].eventMul);
    Sfx.pop();
    toast(`随机热度 · ${CHAOS_CFG[World.chaos].name}`);
  });

  const toggleSound = () => {
    Sfx.setEnabled(!Sfx.on);
    el.btnSound.classList.toggle('sound-on', Sfx.on);
    el.btnSound.setAttribute('aria-pressed', String(Sfx.on));
    if (Sfx.on) { Sfx.welcome(); toast('牧场音效与氛围音已开启'); }
    else toast('音效已静音');
  };
  el.btnSound.addEventListener('click', toggleSound);

  const toggleRoster = (open) => {
    const next = typeof open === 'boolean' ? open : el.rosterDrawer.hidden;
    el.rosterDrawer.hidden = !next;
    el.btnRosterToggle.classList.toggle('open', next);
    if (next) renderRoster(true);
  };
  el.btnRosterToggle.addEventListener('click', () => toggleRoster());
  document.getElementById('btnRosterClose').addEventListener('click', () => toggleRoster(false));

  el.badgeThemes.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-theme]');
    if (!btn) return;
    currentBadgeTheme = btn.dataset.theme;
    el.badgeThemes.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === btn));
    renderBadgePreview();
  });

  document.getElementById('btnBadge').addEventListener('click', () => openBadge());
  document.getElementById('btnClose').addEventListener('click', () => { el.modal.hidden = true; });
  el.modal.addEventListener('click', (e) => { if (e.target === el.modal) el.modal.hidden = true; });
  document.getElementById('btnDownload').addEventListener('click', downloadBadge);
  document.getElementById('btnCopyMd').addEventListener('click', copyMd);

  document.getElementById('btnReset').addEventListener('click', () => {
    if (BR.active) { BR.start(); return; }
    loadPigs({ repo: currentRepo, contributors: currentSource() }, currentLive, currentModeTag);
    toast('重新开张');
  });

  const hit = (clientX, clientY) => {
    const r = stage.getBoundingClientRect();
    const x = clientX - r.left, y = clientY - r.top;
    let best = null, bd = 1e9;
    for (const p of World.pigs) {
      const s = p.size();
      const dx = x - p.x, dy = y - (p.y - s * 0.45);
      const d = Math.hypot(dx, dy);
      if (d < s * 0.48 && d < bd) { bd = d; best = p; }
    }
    return best;
  };
  stage.addEventListener('mousemove', (e) => {
    World.hovered = hit(e.clientX, e.clientY);
    World.hoverT = 0;
    stage.style.cursor = World.hovered ? 'pointer' : 'crosshair';
  });
  stage.addEventListener('mouseleave', () => { World.hovered = null; });
  stage.addEventListener('pointerdown', (e) => {
    const p = hit(e.clientX, e.clientY);
    if (p) { pokePig(p, false); return; }
    const r = stage.getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top;
    if (y >= groundTop + 20 && y <= floorY + 12) {
      if (BR.active && BR.over) return;
      if (Arena.active && Arena.inRing(x, y)) { toast('擂台赛里别乱扔吃的'); return; }
      const f = World.spawnFood({ x, y, force: true });
      if (f) {
        Sfx.dropFood(x, f.special);
        World.rings.push({ x, y, t: 0, r: 44 * UNIT, color: f.special === 'golden' ? '#ffd447' : f.special === 'mystery' ? '#a87bff' : '#ffffff' });
        World.burst(x, y - 4, 6, f.special === 'golden' ? '#ffd447' : '#ffe6f0', { speed: 0.7, up: 70 });
        const idle = World.pigs
          .filter((q) => !q.duel && !q.fight && q.knock <= 0 && q.state !== 'nap' && !q.charged)
          .sort((a, b) => dist2(a, f) - dist2(b, f))
          .slice(0, 2);
        for (const q of idle) { q.targetFood = f; q.state = 'seek'; q.digestT = 0; }
      }
    }
  });

  window.addEventListener('resize', () => {
    clearTimeout(bind._rt);
    bind._rt = setTimeout(() => { resize(); World.pigs.forEach((p) => p.clampIn()); }, 120);
  });

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      el.modal.hidden = true;
      el.brModal.hidden = true;
      toggleRoster(false);
    } else if ((e.key === 'm' || e.key === 'M') && document.activeElement !== el.repoInput) {
      toggleSound();
    }
  });
}

// 记住当前数据源，重置时用
let _source = SAMPLE.contributors;
function currentSource() { return _source; }

/* ------------------------------ 启动 ------------------------------ */
function resize() {
  const r = stage.getBoundingClientRect();
  W = Math.max(320, r.width);
  H = Math.max(360, r.height);
  DPR = Math.min(2, window.devicePixelRatio || 1);
  stage.width = Math.round(W * DPR);
  stage.height = Math.round(H * DPR);
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);

  // 竖屏时把地平线抬高，底部留出操作栏空间不挡住名字与技能条
  groundTop = H * (W / H < 0.78 ? 0.31 : 0.40);
  floorY = H * (W <= 680 ? 0.78 : 0.84);
  UNIT = clamp(Math.min(W / 1180, H / 760), 0.70, 1.2);

  syncHudLayout();
  Scene.build();
}

async function boot() {
  if (document.body && document.body.dataset) {
    document.body.dataset.atmo = (ATMOS[World.atmoIdx] || ATMOS[0]).id;
  }
  resize();
  bind();

  log('正在准备小猪素材…');
  try {
    await Promise.all([
      Atlas.build(),
      MARKS.load('assets/emoji/marks/'),
      SCENERY.load(),
    ]);
    drawLogo();
    Scene.build();                // 贴图到位后重铺一次背景（树 / 花才会长出来）
  } catch (e) {
    log('素材加载失败：' + esc(e.message || e));
  }

  // 素材要是被路径挡掉了，猪会一只都不画、场景退回手绘 —— 那样看着像「猪都不见了」，
  // 与其让人对着空牧场发呆，不如把缺的文件名写出来。
  const missing = [];
  if (typeof lottie === 'undefined') missing.push('lottie.min.js');
  if (!window.NOTO_PIG_LOTTIE) missing.push('pig-data.js');
  if (!window.NOTO_MARKS) missing.push('marks.js');
  if (!window.NOTO_SCENERY) missing.push('scenery.js');

  el.log.innerHTML = '';          // 清掉「正在准备素材」这条临时提示
  if (missing.length) {
    log(`<b>素材没加载上</b>：${missing.join('、')} —— 检查 index.html 里的 assets/ 路径`);
    toast('素材没加载上，先看看控制台');
  }
  loadPigs({ repo: SAMPLE.repo, contributors: SAMPLE.contributors }, false);
  requestAnimationFrame((t) => { lastT = t; frame(t); });
  toast('猪圈开张');
  setTimeout(() => toast('点草地随手投喂 · 点小猪触发随机整活'), 2600);
  setTimeout(() => toast('黄金果瞬间满能 · 神秘盲盒随机变大变小'), 7200);
  setTimeout(() => toast('点左上角打开猪圈花名册，查看每头猪的性格'), 11800);
}

/* 调试钩子：无头浏览器验收时用 */
window.__DP = {
  get W() { return W; },
  get H() { return H; },
  World, Scene, Atlas, Badge, EVENTS, Ult, Arena, BR, TRAITS, ATMOS, Sfx, makeRandomCrew,
  get clock() { return clock; },
  loadPigs, triggerRandomEvent, startDuel, toast, resolveDuel, log,
  spawnFood: () => World.spawnFood(),
  foods: () => World.food.map((f) => ({ k: f.k, x: Math.round(f.x), y: Math.round(f.y) })),
  setSource(list) { _source = list; },
};

boot();
