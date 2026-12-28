// What the unit tests ask to a server, under /wj-test/: the files of pdf.js, and documents that
// arrive well, badly or never.
import { createReadStream, readFileSync } from 'node:fs';
import { defineConfig } from 'vitest/config';

import { heavyPages, smallPages } from '../../e2e/fixtures/make-pdf.mjs';

const PDFJS = new URL('../../node_modules/pdfjs-dist/', import.meta.url);
const ENCRYPTED = new URL('../../e2e/fixtures/encrypted.pdf', import.meta.url);

const { version } = JSON.parse(readFileSync(new URL('package.json', PDFJS), 'utf8'));
const small = Buffer.from(await smallPages());
const heavy = Buffer.from(await heavyPages(1));

function send(response, body, headers = {}) {
  response.writeHead(200, { 'Content-Length': body.length, ...headers });
  response.end(body);
}

/** Sends a file of the pdfjs-dist package. */
function sendPdfjs(response, path) {
  const type = path.endsWith('.mjs') ? 'text/javascript' : 'application/octet-stream';
  createReadStream(new URL(path, PDFJS))
    .on('error', () => response.writeHead(404).end())
    .on('open', () => response.setHeader('Content-Type', type))
    .pipe(response);
}

const documents = {
  'small.pdf': (response) => send(response, small),
  'heavy.pdf': (response) => send(response, heavy),
  'encrypted.pdf': (response) => send(response, readFileSync(ENCRYPTED)),
  'damaged.pdf': (response) => send(response, Buffer.from('%PDF-1.7\nnothing of a document\n')),
  'unsized.pdf': (response) => {
    response.write(small.subarray(0, 500));
    setTimeout(() => response.end(small.subarray(500)), 50);
  },
  'interrupted.pdf': (response) => {
    response.writeHead(200, { 'Content-Length': small.length });
    response.write(small.subarray(0, 500));
    setTimeout(() => response.destroy(), 50);
  },
  'stuck.pdf': () => undefined,
  'private.pdf': (response, request) =>
    request.headers['x-key'] === 'open' ? send(response, small) : response.writeHead(401).end(),
};

const folders = {
  pdfjs: sendPdfjs,
  /** The app was updated, and the files it serves were not. */
  'old-pdfjs': (response, path) => {
    const worker = readFileSync(new URL(path, PDFJS), 'utf8').replaceAll(version, '6.0.0');
    send(response, Buffer.from(worker), { 'Content-Type': 'text/javascript' });
  },
  /** The render worker sends each slice of a drawing, not only what is ready every half second. */
  'eager-pdfjs': (response, path) => {
    const file = readFileSync(new URL(path.replace('.min.', '.'), PDFJS), 'utf8');
    const eager = file.replace(/PARTIAL_FRAME_TIME = \d+/, 'PARTIAL_FRAME_TIME = 0');
    if (path.includes('renderer') && eager === file) {
      throw new Error('pdf.js no longer has PARTIAL_FRAME_TIME.');
    }
    send(response, Buffer.from(eager), { 'Content-Type': 'text/javascript' });
  },
  'no-renderer': (response, path) =>
    path.includes('renderer') ? response.writeHead(404).end() : sendPdfjs(response, path),
};

export default defineConfig({
  // Above the longest wait of a test, so that a slow machine fails with the reason.
  test: { testTimeout: 60_000 },
  plugins: [
    {
      name: 'wj-test-files',
      configureServer({ middlewares }) {
        middlewares.use('/wj-test/', (request, response) => {
          const path = new URL(request.url, 'http://localhost').pathname.slice(1);
          const [folder] = path.split('/', 1);
          if (documents[path]) {
            documents[path](response, request);
          } else if (folders[folder]) {
            folders[folder](response, path.slice(folder.length + 1));
          } else {
            response.writeHead(404).end();
          }
        });
      },
    },
  ],
});
