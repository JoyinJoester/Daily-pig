/* 截取页面的一块并放大，用来检查小元素（技能条、特效）的像素。
   用法：PORT=9347 node _dev/clip.mjs out.png x y w h [scale]
   可选：EVAL="表达式" WAIT=毫秒  —— 先跑一段脚本，等一会儿再截 */
const PORT = Number(process.env.PORT || 9333);
const [out, x, y, w, h, scale] = process.argv.slice(2);
const fs = await import('node:fs/promises');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
const page = list.find((t) => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r, { once: true }));
let id = 0;
const pend = new Map();
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); }
});
const send = (method, params = {}) => new Promise((res) => {
  const i = ++id; pend.set(i, res); ws.send(JSON.stringify({ id: i, method, params }));
});
await send('Page.enable');
if (process.env.RELOAD) { await send('Page.reload', { ignoreCache: true }); await sleep(3600); }
if (process.env.EVAL) {
  await send('Runtime.evaluate', { expression: process.env.EVAL, awaitPromise: true, returnByValue: true });
  await sleep(Number(process.env.WAIT || 250));
}
const shot = await send('Page.captureScreenshot', {  format: 'png',
  clip: { x: +x, y: +y, width: +w, height: +h, scale: Number(scale || 3) },
});
await fs.writeFile(out, Buffer.from(shot.result.data, 'base64'));
console.log('saved', out);
ws.close();
