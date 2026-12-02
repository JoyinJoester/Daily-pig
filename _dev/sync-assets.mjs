/* 把 daily-pig 用到的素材从 pig-garden/assets 同步到 daily-pig/assets。
   为什么要有副本：有些预览器 / 内嵌浏览器只挂载页面所在目录，`../assets` 会被挡掉，
   结果 lottie、贴图、猪图集全缺，页面上「猪都不见了」。副本放在页面目录内就不会越界。
   源文件仍是 pig-garden/assets 下那一份，改了素材跑一下这个脚本即可：
     node _dev/sync-assets.mjs */
import fs from 'node:fs/promises';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const SRC = path.join(ROOT, 'assets');
const DST = path.join(ROOT, 'daily-pig', 'assets');

const FILES = [
  'lib/lottie.min.js',
  'emoji/marks.js',
  'emoji/scenery.js',
  'emoji/pig-data.js',
];

let n = 0;
for (const rel of FILES) {
  const from = path.join(SRC, rel);
  const to = path.join(DST, rel);
  await fs.mkdir(path.dirname(to), { recursive: true });
  await fs.copyFile(from, to);
  const st = await fs.stat(to);
  console.log(`  ${rel}  ${(st.size / 1024).toFixed(0)} KB`);
  n++;
}
console.log(`同步完成：${n} 个文件 → daily-pig/assets/`);
