// Serves a built host, and the generated documents under /fixtures/, with the Content Security
// Policy that the library supports: node e2e/serve.mjs <folder> <port>
//
// `?hold=<id>` sends half of a file, and the rest after `/release?id=<id>`, so that a test can look at
// a file that is arriving. The tests share the server: each one needs an id of its own.
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, resolve, sep } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';

const [folder, port] = process.argv.slice(2);
const HOST = resolve(folder);
const FIXTURES = fileURLToPath(new URL('./fixtures/generated', import.meta.url));
/** The one document that is in the repository: see e2e/fixtures/make-pdf.mjs. */
const ENCRYPTED = fileURLToPath(new URL('./fixtures/encrypted.pdf', import.meta.url));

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

const holds = new Map();

/** The release of an id, which can come before the file that waits for it. */
function holdOf(id) {
  if (!holds.has(id)) holds.set(id, Promise.withResolvers());
  return holds.get(id);
}

/** The file a path asks for, or null when it would be outside the two folders. */
function fileOf(pathname) {
  const path = decodeURIComponent(pathname);
  if (path === '/fixtures/encrypted.pdf') return ENCRYPTED;
  const [root, rest] = path.startsWith('/fixtures/')
    ? [FIXTURES, path.slice('/fixtures/'.length)]
    : [HOST, path === '/' ? 'index.html' : path];
  const file = join(root, rest);
  return file.startsWith(root + sep) ? file : null;
}

async function answer(request, response) {
  const { pathname, searchParams } = new URL(request.url, 'http://localhost');
  if (pathname === '/release') {
    holdOf(searchParams.get('id')).resolve();
    response.writeHead(204).end();
    return;
  }
  const file = fileOf(pathname);
  const stats = file && (await stat(file));
  if (!stats?.isFile()) throw new Error('not found');
  const { size } = stats;
  response.writeHead(200, {
    'Content-Security-Policy': CSP,
    'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream',
    'Content-Length': size,
  });
  const id = searchParams.get('hold');
  if (id === null) {
    await pipeline(createReadStream(file), response);
    return;
  }
  const half = Math.floor(size / 2);
  await pipeline(createReadStream(file, { end: half - 1 }), response, { end: false });
  await holdOf(id).promise;
  await pipeline(createReadStream(file, { start: half }), response);
}

/** Not found, or a browser that went away in the middle of a file. */
function fail(response) {
  if (response.headersSent) response.destroy();
  else response.writeHead(404).end();
}

createServer((request, response) => {
  answer(request, response).catch(() => fail(response));
}).listen(Number(port), 'localhost');
