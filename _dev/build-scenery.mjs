/* 把 assets/emoji/scenery/*.png 打包成 assets/emoji/scenery.js
   用法：node _dev/build-scenery.mjs
   PNG 依旧是 fonts.gstatic.com/s/e/notoemoji/latest/<codepoint>/512.png 原图。 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const MAP = {
  sun: '2600',        // ☀️
  cloud: '2601',      // ☁️
  tree: '1f333',      // 🌳
  pine: '1f332',      // 🌲
  daisy: '1f33c',     // 🌼
  cherry: '1f338',    // 🌸
  tulip: '1f337',     // 🌷
  sprout: '1f331',    // 🌱
  herb: '1f33f',      // 🌿
  wheat: '1f33e',     // 🌾
  sunflower: '1f33b', // 🌻
  mushroom: '1f344',  // 🍄
  rain: '1f327',      // 🌧️
  apple: '1f34e',     // 🍎
  butterfly: '1f98b', // 🦋
  bird: '1f426',      // 🐦
  pear: '1f350',      // 🍐
  grapes: '1f347',    // 🍇
  strawb: '1f353',    // 🍓
  peach: '1f351',     // 🍑
  carrot: '1f955',    // 🥕
  corn: '1f33d',      // 🌽
  ball: '1f3c0',      // 🏀 必杀技道具
  boom: '1f4a5',      // 💥 命中爆点
};

const lines = [];
for (const [key, cp] of Object.entries(MAP)) {
  const buf = readFileSync(resolve(root, 'assets/emoji/scenery', `${cp}.png`));
  lines.push(`    ${key}: "data:image/png;base64,${buf.toString('base64')}",`);
}

const out = `/* ==========================================================================
   Google Noto Emoji 场景贴图（太阳 / 云 / 树 / 花 / 彩虹 / 苹果 …）
   --------------------------------------------------------------------------
   和猪用的是同一套素材库：fonts.gstatic.com/s/e/notoemoji/latest/<codepoint>/512.png
   原始 PNG 在 assets/emoji/scenery/ 下，改了素材就重跑 _dev/build-scenery.mjs。

   为什么 base64 内嵌：页面要能双击 index.html 直接开，Chrome 在 file:// 下
   不放行跨目录的 <img>，外链 PNG 会一直卡在 incomplete。内嵌之后离线也能跑。

   用法：
     await SCENERY.load();
     SCENERY.draw(ctx, 'sun', x, y, 80, { rot: 0.2, alpha: 0.9, flip: -1 });
     SCENERY.drawOn(ctx, 'tree', x, groundY, 90);   // 底边贴齐 groundY
   坐标以贴图中心为准，size 是宽度，高度按原图比例算。
   ========================================================================== */
window.NOTO_SCENERY = (function () {
  const DATA = {
${lines.join('\n')}
  };

  const img = {};
  let loaded = false;

  function load() {
    if (loaded) return Promise.resolve();
    loaded = true;
    return Promise.all(Object.keys(DATA).map((k) => new Promise((res) => {
      const im = new Image();
      im.onload = () => { img[k] = im; res(); };
      im.onerror = () => res();          // 单张坏掉不影响其他
      im.src = DATA[k];
    })));
  }

  const ready = (k) => !!img[k];

  function draw(g, k, x, y, size, opt) {
    const im = img[k];
    if (!im) return false;
    const o = opt || {};
    const w = size;
    const h = size * (im.height / im.width);
    g.save();
    g.translate(x, y);
    if (o.rot) g.rotate(o.rot);
    if (o.sx || o.sy) g.scale(o.sx || 1, o.sy || 1);
    if (o.flip === -1) g.scale(-1, 1);
    if (o.alpha != null) g.globalAlpha = o.alpha;
    g.drawImage(im, -w / 2, -h / 2, w, h);
    g.restore();
    return true;
  }

  // 底边对齐（种树、种草、摆花用这个）
  function drawOn(g, k, x, baseY, size, opt) {
    const im = img[k];
    if (!im) return false;
    const h = size * (im.height / im.width);
    return draw(g, k, x, baseY - h / 2, size, opt);
  }

  return { load, ready, draw, drawOn, KEYS: DATA, get images() { return img; } };
})();
`;

writeFileSync(resolve(root, 'assets/emoji/scenery.js'), out);
console.log('scenery.js', (out.length / 1024).toFixed(0) + 'KB', Object.keys(MAP).length, '个贴图');
