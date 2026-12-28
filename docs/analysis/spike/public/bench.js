// Runs the measures one page load at a time and keeps the results in localStorage, so that a crash of the page is a
// result too: the browser reloads the page, the run is still marked as started, and the next one begins.
(() => {
  const q = new URLSearchParams(location.search); if (!q.has('bench')) return;
  const KEY = 'wj-bench', runs = [];
  for (const n of [1, 2, 3]) for (const build of ['modern', 'legacy']) for (const renderer of ['worker', 'main']) runs.push({ kind: 'text', build, renderer, n });
  for (const n of [1, 2]) for (const renderer of ['worker', 'main']) runs.push({ kind: 'heavy', build: 'modern', renderer, n }, { kind: 'whole', build: 'modern', renderer, n });
  runs.push({ kind: 'canvas-side' }, { kind: 'canvas-area' }, { kind: 'canvas-many' });
  const only = q.get('only'); const DOC = { text: '/real.pdf', heavy: '/heavy.pdf', whole: '/big.pdf' };
  const read = () => JSON.parse(localStorage.getItem(KEY) ?? 'null'), write = (s) => localStorage.setItem(KEY, JSON.stringify(s));
  const url = (i) => { const r = runs[i] ?? {}; return `/${r.build ?? 'modern'}/?bench=${i}&renderer=${r.renderer ?? 'main'}&src=${DOC[r.kind] ?? 'none'}${only ? '&only=' + only : ''}`; };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), frame = () => new Promise(requestAnimationFrame);
  const bar = document.createElement('div'); bar.style.cssText = 'position:fixed;inset:auto 0 0 0;z-index:9;background:#123;color:#fff;font:14px system-ui;padding:8px;pointer-events:none';
  const say = (t) => { bar.textContent = t; if (!bar.isConnected) document.body.append(bar); };
  const logs = []; for (const k of ['error', 'warn']) { const old = console[k]; console[k] = (...a) => { logs.push(a.map(String).join(' ').slice(0, 200)); old.apply(console, a); }; }
  addEventListener('error', (e) => logs.push('error: ' + e.message)); addEventListener('unhandledrejection', (e) => logs.push('rejection: ' + String(e.reason).slice(0, 200)));

  const probe = document.createElement('canvas'); probe.width = probe.height = 40; const pg = probe.getContext('2d', { willReadFrequently: true });
  const inked = (c) => { if (!c?.width) return false; pg.clearRect(0, 0, 40, 40); pg.drawImage(c, 0, 0, 40, 40); const d = pg.getImageData(0, 0, 40, 40).data; for (let i = 0; i < d.length; i += 4) if (d[i + 3] && d[i] < 245) return true; return false; };
  const until = async (test, ms, every = 16) => { const end = performance.now() + ms; while (performance.now() < end) { const v = test(); if (v) return v; await sleep(every); } return null; };
  const done = (i) => performance.getEntriesByName('wj-finished-' + i).at(-1)?.startTime;
  const gaps = (f) => { const a = [...f].sort((x, y) => x - y); return { p50: a[a.length >> 1], p95: a[Math.floor(a.length * .95)], max: a.at(-1) }; };
  const scroller = () => document.querySelector('.wj-pdf-scroller');
  /** The canvas at the middle of the window; a little lower when the middle is the space between two pages. */
  const middle = () => { const h = scroller().clientHeight / 2; for (const y of [h, h + 20]) for (const p of document.querySelectorAll('.wj-pdf-page')) { const b = p.getBoundingClientRect(); if (b.top <= y && b.bottom > y) return p.querySelector('canvas'); } return null; };

  async function viewer(r) {
    const first = await until(() => inked(document.querySelector('.surface canvas')) && performance.now(), 40000); const finished = await until(() => done(0), 40000);
    const out = { first, finished }; if (!finished) return { ...out, failed: true };
    await sleep(1500);
    const idle = []; let last = await frame(); for (let i = 0; i < 40; i++) { const t = await frame(); idle.push(t - last); last = t; } out.idle = gaps(idle).p50;
    const s = scroller(), f = []; last = performance.now();
    const step = async () => { await frame(); const t = performance.now(); f.push(t - last); last = t; };
    if (r.kind !== 'whole') { const t0 = last; while (last - t0 < 2500) { s.scrollTop = (last - t0) * (r.kind === 'heavy' ? 3.6 : 7.2); await step(); } for (let i = 0; i < 60; i++) await step(); return { ...out, ...gaps(f), pages: performance.getEntriesByType('mark').filter((m) => m.name.startsWith('wj-finished-')).length }; }
    // The whole document. Every 25th page it stops and waits for the page in the middle to have ink.
    // The speed is in pixels a second, 20 pages, so that a screen of 240 Hz does not scroll faster than one of 60. The end moves while page sizes arrive.
    const end = () => s.scrollHeight - s.clientHeight, speed = s.scrollHeight / 25000; let top = 0, next = 0, blank = 0, stops = 0; const waits = [], long = [], t0 = performance.now();
    while (s.scrollTop < end() - 2 && performance.now() - t0 < 180000) {
      top = Math.min(end(), top + speed * Math.min(100, f.at(-1) ?? 0) + .5); s.scrollTop = top; await step(); if (f.at(-1) > 150) long.push([app.page(), Math.round(f.at(-1)), Math.round(performance.now() - t0)]);
      if (s.scrollTop >= next) { say(`Page ${app.page()} of 500`); const t = performance.now(); if (await until(() => inked(middle()), 8000)) waits.push(performance.now() - t); else blank++; stops++; next += s.scrollHeight / 20; last = performance.now(); top = s.scrollTop; }
    }
    await sleep(500); const lastPage = inked(middle());
    return { ...out, ...gaps(f), stops, blank, long, slowestStop: Math.max(...waits), seconds: (performance.now() - t0) / 1000, page: app.page(), lastPage, canvases: document.querySelectorAll('canvas').length };
  }
  // A canvas works if a dot in its far corner can be read back.
  const works = (w, h) => { const c = document.createElement('canvas'); try { c.width = w; c.height = h; const g = c.getContext('2d'); if (!g) return false; g.fillStyle = '#f00'; g.fillRect(w - 1, h - 1, 1, 1); return g.getImageData(w - 1, h - 1, 1, 1).data[0] === 255; } catch { return false; } finally { c.width = c.height = 0; } };
  async function largest(label, test, from, to, save) { let ok = 0, bad = null; for (let v = from; v <= to; v = Math.round(v * 1.19)) { say(`${label} ${v}`); save({ trying: v, ok }); await sleep(60); if (test(v)) ok = v; else { bad = v; break; } } if (bad) while (bad - ok > ok / 100) { const v = (ok + bad) >> 1; save({ trying: v, ok }); await sleep(60); if (test(v)) ok = v; else bad = v; } return { ok, bad }; }
  const canvas = {
    'canvas-side': (save) => largest('Longest side', (v) => works(v, 16), 4000, 140000, save),
    'canvas-area': async (save) => { const r = await largest('Square canvas', (v) => works(v, v), 2000, 33000, save); return { ...r, megapixels: r.ok ** 2 / 1e6 }; },
    // Pages of 4 megapixels, all kept. It stops at 100 of them.
    'canvas-many': async (save) => { const kept = []; let ok = 0; for (let i = 1; i <= 100; i++) { say(`Canvases kept: ${i}`); save({ trying: i, ok }); const c = document.createElement('canvas'); c.width = c.height = 2000; const g = c.getContext('2d'); if (!g) break; g.fillStyle = '#f00'; g.fillRect(0, 0, 2000, 2000); if (g.getImageData(1999, 1999, 1, 1).data[0] !== 255) break; kept.push(c); ok = i; if (i % 5 === 0) await sleep(30); } kept.forEach((c) => (c.width = 0)); return { ok, megapixels: ok * 4 }; },
  };
  const env = () => ({ ua: navigator.userAgent, window: [innerWidth, innerHeight], dpr: devicePixelRatio, screen: [screen.width, screen.height], secure: isSecureContext,
    offscreen: typeof OffscreenCanvas !== 'undefined' && !!new OffscreenCanvas(1, 1).getContext('2d'), highlight: !!(window.CSS?.highlights && window.Highlight), longtask: !!window.PerformanceObserver?.supportedEntryTypes?.includes('longtask'),
    modern: { mapUpsert: 'getOrInsertComputed' in Map.prototype, float16: 'Float16Array' in window, hexBytes: 'toHex' in Uint8Array.prototype, promiseTry: 'try' in Promise, mathSum: 'sumPrecise' in Math, urlParse: 'parse' in URL } });

  const med = (a) => { const s = a.filter((x) => x != null).sort((x, y) => x - y); return s.length ? s[s.length >> 1] : null; }, ms = (v) => (v == null ? '–' : Math.round(v) + '');
  async function finish(state) {
    let sent = false; try { sent = (await fetch('/result', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(state) })).ok; } catch {}
    const group = {}; for (const r of state.results) if (['text', 'heavy', 'whole'].includes(r.kind)) (group[`${r.kind} · ${r.build} · ${r.renderer}`] ??= []).push(r);
    const row = (c, t) => `<tr>${c.map((x) => `<${t}>${x}</${t}>`).join('')}</tr>`;
    document.body.innerHTML = `<main style="font:15px system-ui;padding:12px"><h1 style="font-size:20px">${sent ? 'Finished: the results are on the PC' : 'Finished, but not sent: take a screenshot'}</h1><table border="1" cellpadding="4" style="border-collapse:collapse;font-size:12px">${row(['Run', 'First ink', 'Finished', 'p95', 'Longest', 'Blank', 'Errors'], 'th')}${Object.entries(group).map(([k, a]) => row([k, ...['first', 'finished', 'p95', 'max'].map((f) => ms(med(a.map((r) => r[f])))), a.map((r) => (r.crashed ? 'CRASH' : r.blank ?? '–')).join(), a.reduce((n, r) => n + (r.logs?.length ?? 0), 0)], 'td')).join('')}</table>
      <pre id="more" style="white-space:pre-wrap;font-size:11px"></pre><p><a href="/modern/?src=/real.pdf&renderer=worker">Try by hand: text document</a></p><p><a href="/modern/?src=/big.pdf&renderer=worker">Try by hand: 500 pages</a></p></main>`;
    document.getElementById('more').textContent = JSON.stringify(state.results.filter((r) => r.kind.startsWith('canvas')), null, 1); document.title = 'bench finished';
  }
  async function main() {
    const n = +q.get('bench'); let state = read();
    if (q.get('bench') === 'start' || !state) { state = { env: env(), results: [], started: null }; write(state); return location.replace(url(0)); }
    if (state.started === n) { state.results.push({ ...runs[n], ...state.partial, crashed: true }); state.started = null; write(state); return location.replace(url(n + 1)); }
    if (n >= runs.length) return finish(state);
    const r = runs[n]; if (only && !only.split(',').includes(r.kind)) return location.replace(url(n + 1));
    state.started = n; state.partial = null; write(state); say(`Run ${n + 1} of ${runs.length}: ${Object.values(r).join(' ')}. Do not touch the screen.`);
    let out; try { out = canvas[r.kind] ? await canvas[r.kind]((p) => { state.partial = p; write(state); }) : await viewer(r); } catch (e) { out = { failed: true, error: String(e).slice(0, 200) }; }
    out.logs = [...new Set(logs)].slice(0, 6); try { out.workers = await (await fetch('/workers')).json(); } catch {}
    state = read(); state.results.push({ ...r, ...out }); state.started = null; state.partial = null; write(state); location.replace(url(n + 1));
  }
  main();
})();
