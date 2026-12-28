// Serves the bench on the local network and writes what the browsers send to results/. `node serve.mjs [port]`
import { createServer } from 'node:http'; import { mkdir, readFile, writeFile } from 'node:fs/promises'; import { extname } from 'node:path';
const T = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.pdf': 'application/pdf' };
const CSP = "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; connect-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; font-src 'self' data:; base-uri 'self'";
const DIST = { modern: 'dist/browser', legacy: 'dist-legacy/browser' }, workers = new Map();
export const start = (port) => new Promise((ready) => { const server = createServer(async (q, r) => {
  const path = new URL(q.url, 'http://x').pathname, who = q.socket.remoteAddress + q.headers['user-agent'];
  if (path === '/') { r.writeHead(302, { location: '/modern/?bench=start' }); return r.end(); }
  if (path === '/workers') { r.writeHead(200, { 'content-type': 'application/json' }); r.end(JSON.stringify(workers.get(who) ?? [])); workers.delete(who); return; }
  if (path === '/result' && q.method === 'POST') { let b = ''; for await (const c of q) { b += c; if (b.length > 1e6) return q.destroy(); } let s; try { s = JSON.parse(b); } catch { r.writeHead(400); return r.end(); }
    const u = String(s.env?.ua), name = /iPhone/.test(u) ? 'iphone' : /Firefox/.test(u) ? 'firefox' : /Chrome/.test(u) ? 'chromium' : 'webkit'; await mkdir('results', { recursive: true }); const f = `results/${name}-${Date.now()}.json`; await writeFile(f, JSON.stringify(s, null, 1)); console.log('RESULT', f); r.writeHead(204); return r.end(); }
  const [, a, ...rest] = path.split('/'), own = Object.hasOwn(DIST, a), file = `${own ? DIST[a] : DIST.modern}/${own ? rest.join('/') || 'index.html' : path.slice(1)}`;
  const w = path.match(/pdf\.(worker|renderer)\.min/); if (w) workers.set(who, [...(workers.get(who) ?? []), w[1]]);
  if (path.includes('..') || path.includes('%')) { r.writeHead(400); return r.end(); }
  try { const b = await readFile(file); r.writeHead(200, { 'content-type': T[extname(file)] ?? 'application/octet-stream', 'content-length': b.length, 'cache-control': 'no-store', ...(file.endsWith('.html') ? { 'content-security-policy': CSP } : {}) }); r.end(b); } catch { r.writeHead(404); r.end(); }
}).listen(port, () => ready(server)); });
if (process.argv[1]?.endsWith('serve.mjs')) { await start(+(process.argv[2] ?? 4700)); console.log('ready'); }
