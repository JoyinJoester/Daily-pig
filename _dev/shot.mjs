const PORT = Number(process.env.PORT || 9333);
const [out, script, waitMs] = process.argv.slice(2);
const WAIT = Number(waitMs || 1200);
const vw = (process.env.VIEWPORT || '1440x900').split('x').map(Number);
const fs = await import('node:fs/promises');
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
const page = list.find(t => t.type === 'page');
if (!page) throw new Error('no page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise(r => ws.addEventListener('open', r, { once: true }));
let id = 0; const pend = new Map();
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); }
});
const send = (method, params = {}) => new Promise(res => { const i = ++id; pend.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
await send('Emulation.setDeviceMetricsOverride', { width: vw[0], height: vw[1], deviceScaleFactor: 1, mobile: vw[0] < 600 });
await send('Page.enable');
if (!process.env.NORELOAD) { await send('Page.reload', { ignoreCache: true }); await sleep(3200); }
else await sleep(300);
if (script) {
  const r = await send('Runtime.evaluate', { expression: script, returnByValue: true, awaitPromise: true });
  const v = r.result?.result?.value;
  if (typeof v === 'string' && v.startsWith('data:image')) {
    await fs.writeFile(out, Buffer.from(v.split(',')[1], 'base64'));
    console.log('saved dataurl', out);
    ws.close();
    process.exit(0);
  } else console.log('script:', JSON.stringify(v ?? r.result?.exceptionDetails?.text ?? null));
}
await sleep(WAIT);
if (!(script || '').includes('data:image')) {
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  await fs.writeFile(out, Buffer.from(shot.result.data, 'base64'));
  console.log('saved', out);
}
ws.close();
