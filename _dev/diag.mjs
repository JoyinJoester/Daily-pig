/* 抓页面 console / 未捕获异常 / 加载失败的资源，用来定位「猪都不见了」。
   用法：PORT=9331 node _dev/diag.mjs [等待秒数] */
const PORT = Number(process.env.PORT || 9331);
const WAIT = Number(process.argv[2] || 6);
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
const page = list.find(t => t.type === 'page');
if (!page) throw new Error('no page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise(r => ws.addEventListener('open', r, { once: true }));
let id = 0; const pend = new Map();
const logs = [];
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); return; }
  if (m.method === 'Runtime.consoleAPICalled') {
    logs.push('[' + m.params.type + '] ' + m.params.args.map(a => a.value ?? a.description ?? a.unserializableValue ?? JSON.stringify(a.preview?.properties || a.type)).join(' '));
  }
  if (m.method === 'Runtime.exceptionThrown') {
    const d = m.params.exceptionDetails;
    logs.push('[EXC] ' + (d.exception?.description || d.text));
  }
  if (m.method === 'Network.loadingFailed') {
    logs.push('[FAIL] ' + m.params.errorText + ' ' + (m.params.blockedReason || ''));
  }
  if (m.method === 'Network.responseReceived') {
    const u = m.params.response.url;
    if (m.params.response.status >= 400) logs.push('[HTTP ' + m.params.response.status + '] ' + u);
  }
});
const send = (method, params = {}) => new Promise(res => { const i = ++id; pend.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
await send('Runtime.enable');
await send('Network.enable');
await send('Page.enable');
await send('Page.reload', { ignoreCache: true });
await sleep(WAIT * 1000);
const st = await send('Runtime.evaluate', {
  expression: `(()=>{const D=window.__DP; if(!D) return {noDP:true};
    return {
      atlasReady: D.Atlas.ready,
      atlasCanvas: D.Atlas.canvas ? D.Atlas.canvas.width+'x'+D.Atlas.canvas.height : null,
      hero: D.Atlas.hero ? D.Atlas.hero.width+'x'+D.Atlas.hero.height : null,
      sceneryReady: typeof D.SCENERY?.ready === 'function' ? D.SCENERY.ready() : 'n/a',
      sceneryKeys: D.SCENERY?.images ? Object.keys(D.SCENERY.images).length : 'n/a',
      pigs: D.World.pigs.length,
      pig0: D.World.pigs[0] ? {x:Math.round(D.World.pigs[0].x), y:Math.round(D.World.pigs[0].y), size:Math.round(D.World.pigs[0].size()), state:D.World.pigs[0].state} : null,
      W: D.W, H: D.H,
      clouds: D.Scene.clouds.length,
      trees: D.Scene.trees.length,
      flora: D.Scene.flora.length,
      bg: D.Scene.bg ? D.Scene.bg.width+'x'+D.Scene.bg.height : null,
    };})()`,
  returnByValue: true,
});
console.log('--- state ---');
console.log(JSON.stringify(st.result?.result?.value ?? st.result, null, 1));
console.log('--- logs ---');
console.log(logs.slice(-40).join('\n') || '(none)');
ws.close();
