/* 用 CDP 精确设置视口并读回布局尺寸，用来查「画面比视口宽」这类问题。
   用法：PORT=9355 VIEWPORT=390x844 node _dev/probe.mjs */
const PORT = Number(process.env.PORT || 9355);
const vw = (process.env.VIEWPORT || '390x844').split('x').map(Number);
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
const page = list.find(t => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise(r => ws.addEventListener('open', r, { once: true }));
let id = 0; const pend = new Map();
ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } });
const send = (m, p = {}) => new Promise(res => { const i = ++id; pend.set(i, res); ws.send(JSON.stringify({ id: i, method: m, params: p })); });
await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: vw[0], height: vw[1], deviceScaleFactor: 1, mobile: true });
await send('Page.reload', { ignoreCache: true });
await sleep(4200);
if (process.env.EVAL) {
  const e = await send('Runtime.evaluate', { expression: process.env.EVAL, returnByValue: true, awaitPromise: true });
  console.log('eval:', JSON.stringify(e.result?.result?.value ?? e.result?.exceptionDetails?.text ?? null));
  await sleep(Number(process.env.WAIT || 400));
}
const r = await send('Runtime.evaluate', {
  expression: `(()=>{const app=document.getElementById('app'), st=document.getElementById('stage');
    const b=document.querySelector('.acts'), lg=document.getElementById('log'), rp=document.querySelector('.repo');
    const R=e=>e?{w:Math.round(e.getBoundingClientRect().width),h:Math.round(e.getBoundingClientRect().height),right:Math.round(e.getBoundingClientRect().right)}:null;
    return {inner:[innerWidth,innerHeight], docScrollW:document.documentElement.scrollWidth,
      bodyScrollW:document.body.scrollWidth, W:window.__DP.W, H:window.__DP.H, dpr:devicePixelRatio,
      app:R(app), stage:R(st), acts:R(b), log:R(lg), repo:R(rp),
      buttons:[...document.querySelectorAll('.acts button')].map(x=>({t:x.textContent, ...R(x)})),
      logLines:lg?lg.children.length:0};})()`,
  returnByValue: true,
});
console.log(JSON.stringify(r.result?.result?.value ?? r.result, null, 1));
const shot = await send('Page.captureScreenshot', { format: 'png' });
const fs = await import('node:fs/promises');
await fs.writeFile(process.env.OUT || '_dev/tmp/probe.png', Buffer.from(shot.result.data, 'base64'));
console.log('saved', process.env.OUT || '_dev/tmp/probe.png');
ws.close();
