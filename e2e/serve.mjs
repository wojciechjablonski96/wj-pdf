// Serves a built host, and the generated documents under /fixtures/, with the Content Security
// Policy that the library supports: node e2e/serve.mjs <folder> <port>
//
// `?hold=<id>` sends half of a file, and the rest after `/release?id=<id>`, so that a test can look at
// a file that is arriving. With `&ranges` the browser can also ask for pieces of it, which come at
// once, and `/sent?id=<id>` answers how many bytes of the file were sent. The tests share the server:
// each one needs an id of its own. `?blob=false` is for a policy that forbids the pictures made by
// code. `?locked` gives a file only to who sends the header `x-key: open`.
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

const CSP_WITHOUT_BLOB = CSP.replace(' blob:', '');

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
/** The bytes sent for each id. */
const sent = new Map();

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

/** A part of a file, whose bytes are counted for the id. */
function read(file, id, part) {
  const count = (chunk) => sent.set(id, (sent.get(id) ?? 0) + chunk.length);
  return createReadStream(file, part).on('data', count);
}

/** What a test asks the server itself, or false when it asks for a file. */
function command({ pathname, searchParams }, response) {
  const id = searchParams.get('id');
  if (pathname === '/release') {
    holdOf(id).resolve();
    response.writeHead(204).end();
    return true;
  }
  if (pathname === '/sent') {
    response.writeHead(200, { 'Content-Type': 'text/plain' }).end(String(sent.get(id) ?? 0));
    return true;
  }
  return false;
}

/** The first and the last byte that a browser asks for, or null when it asks for none that exists. */
function rangeOf(request, size) {
  const asked = /^bytes=(\d+)-(\d*)$/.exec(request.headers.range ?? '');
  if (!asked) return null;
  const [, start, end] = asked;
  const range = { start: Number(start), end: end ? Math.min(Number(end), size - 1) : size - 1 };
  return range.start <= range.end ? range : null;
}

async function answer(request, response) {
  const url = new URL(request.url, 'http://localhost');
  if (command(url, response)) return;
  const { pathname, searchParams } = url;
  if (searchParams.has('locked') && request.headers['x-key'] !== 'open') {
    response.writeHead(401).end();
    return;
  }
  const file = fileOf(pathname);
  const stats = file && (await stat(file));
  if (!stats?.isFile()) throw new Error('not found');
  const { size } = stats;
  const hasRanges = searchParams.has('ranges');
  const headers = {
    'Content-Security-Policy': searchParams.get('blob') === 'false' ? CSP_WITHOUT_BLOB : CSP,
    'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream',
    ...(hasRanges && { 'Accept-Ranges': 'bytes' }),
  };
  const id = searchParams.get('hold');
  const range = hasRanges ? rangeOf(request, size) : null;
  if (range) {
    const { start, end } = range;
    response.writeHead(206, {
      ...headers,
      'Content-Length': end - start + 1,
      'Content-Range': `bytes ${start}-${end}/${size}`,
    });
    await pipeline(read(file, id, range), response);
    return;
  }
  response.writeHead(200, { ...headers, 'Content-Length': size });
  if (id === null) {
    await pipeline(createReadStream(file), response);
    return;
  }
  const half = Math.floor(size / 2);
  await pipeline(read(file, id, { end: half - 1 }), response, { end: false });
  await holdOf(id).promise;
  await pipeline(read(file, id, { start: half }), response);
}

/** Not found, or a browser that went away in the middle of a file. */
function fail(response) {
  if (response.headersSent) response.destroy();
  else response.writeHead(404).end();
}

createServer((request, response) => {
  answer(request, response).catch(() => fail(response));
}).listen(Number(port), 'localhost');
