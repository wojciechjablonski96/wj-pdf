// Serves the built site in a folder, as a static host does, and sends no Content Security Policy:
// that of the examples is in their page. node e2e/examples/serve.mjs <folder> <base> <port>
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, resolve, sep } from 'node:path';
import { pipeline } from 'node:stream/promises';

const [folder, base, port] = process.argv.slice(2);
const ROOT = resolve(folder);

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.txt': 'text/plain; charset=utf-8',
  '.json': 'application/json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
  '.pdf': 'application/pdf',
};

/** The file a path asks for, or null when it is outside the base or the folder. */
function fileOf(pathname) {
  const path = decodeURIComponent(pathname);
  if (!path.startsWith(base)) return null;
  const file = join(ROOT, path.slice(base.length), path.endsWith('/') ? 'index.html' : '');
  return file.startsWith(ROOT + sep) ? file : null;
}

async function answer(request, response) {
  const file = fileOf(new URL(request.url, 'http://localhost').pathname);
  const stats = file && (await stat(file));
  if (!stats?.isFile()) throw new Error('not found');
  response.writeHead(200, {
    'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream',
    'Content-Length': stats.size,
  });
  await pipeline(createReadStream(file), response);
}

/** Not found, or a browser that went away in the middle of a file. */
function fail(response) {
  if (response.headersSent) response.destroy();
  else response.writeHead(404).end();
}

createServer((request, response) => {
  answer(request, response).catch(() => fail(response));
}).listen(Number(port), 'localhost');
