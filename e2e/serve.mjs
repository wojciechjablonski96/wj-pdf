// Serves a built host, and the generated documents under /fixtures/, with the Content Security
// Policy that the library supports: node e2e/serve.mjs <folder> <port>
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const [folder, port] = process.argv.slice(2);
const HOST = resolve(folder);
const FIXTURES = fileURLToPath(new URL('./fixtures/generated', import.meta.url));

const CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "worker-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
].join('; ');

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.wasm': 'application/wasm',
  '.pdf': 'application/pdf',
};

/** The file a path asks for, or null when it would be outside the two folders. */
function fileOf(url) {
  const path = decodeURIComponent(new URL(url, 'http://localhost').pathname);
  const [root, rest] = path.startsWith('/fixtures/')
    ? [FIXTURES, path.slice('/fixtures/'.length)]
    : [HOST, path === '/' ? 'index.html' : path];
  const file = join(root, rest);
  return file.startsWith(root + sep) ? file : null;
}

async function answer(request, response) {
  const file = fileOf(request.url);
  const size = file && (await stat(file)).size;
  if (!size) throw new Error('not found');
  response.writeHead(200, {
    'Content-Security-Policy': CSP,
    'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream',
    'Content-Length': size,
  });
  createReadStream(file).pipe(response);
}

createServer((request, response) => {
  answer(request, response).catch(() => response.writeHead(404).end());
}).listen(Number(port), 'localhost');
