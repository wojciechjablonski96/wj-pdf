// What the unit tests ask to a server, under /wj-test/: the files of pdf.js, and documents that
// arrive well, badly or never.
import { createReadStream, existsSync, readFileSync } from 'node:fs';
import { defineConfig } from 'vitest/config';

import {
  heavyPages,
  linkPages,
  mixedPages,
  plainPages,
  smallPages,
} from '../../e2e/fixtures/make-pdf.mjs';

const PDFJS = new URL('../../node_modules/pdfjs-dist/', import.meta.url);
const STYLES = new URL('src/core/viewer.css', import.meta.url);
const ENCRYPTED = new URL('../../e2e/fixtures/encrypted.pdf', import.meta.url);

const { version } = JSON.parse(readFileSync(new URL('package.json', PDFJS), 'utf8'));
const small = Buffer.from(await smallPages());
const heavy = Buffer.from(await heavyPages(1));
const long = Buffer.from(await heavyPages(3));
const three = Buffer.from(await plainPages(3));
const fifty = Buffer.from(await plainPages(50));
const links = Buffer.from(await linkPages());
/** Slow to make: only when a test asks for it. */
let mixed;

function send(response, body, headers = {}) {
  response.writeHead(200, { 'Content-Length': body.length, ...headers });
  response.end(body);
}

/** pdf.js asks for parts of this size, or for more of them together. */
const PART = 65_536;

/** Sends the part of the file that was asked for, unless the connection is lost there. */
function sendRange(response, file, range, isLost) {
  const [from, to] = range.replace('bytes=', '').split('-').map(Number);
  if (isLost(from, to)) {
    response.destroy();
    return;
  }
  const part = file.subarray(from, to + 1);
  response.writeHead(206, {
    'Content-Length': part.length,
    'Content-Range': `bytes ${from}-${to}/${file.length}`,
  });
  response.end(part);
}

/** The address of a file of the pdfjs-dist package, or `null` when its folder has no such file. */
function pdfjsFile(path) {
  const file = new URL(path, PDFJS);
  return file.href.startsWith(PDFJS.href) && existsSync(file) ? file : null;
}

/** Sends a file of the pdfjs-dist package. */
function sendPdfjs(response, file) {
  const type = file.href.endsWith('.mjs') ? 'text/javascript' : 'application/octet-stream';
  createReadStream(file)
    .on('error', () => response.writeHead(404).end())
    .on('open', () => response.setHeader('Content-Type', type))
    .pipe(response);
}

const documents = {
  'small.pdf': (response) => send(response, small),
  'heavy.pdf': (response) => send(response, heavy),
  'three.pdf': (response) => send(response, three),
  'fifty.pdf': (response) => send(response, fifty),
  'links.pdf': (response) => send(response, links),
  'mixed.pdf': async (response) => {
    mixed ??= mixedPages();
    send(response, Buffer.from(await mixed));
  },
  'viewer.css': (response) => send(response, readFileSync(STYLES)),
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
  /**
   * Three heavy pages, of about 16 parts each. The request for the whole file is interrupted, and
   * so are those for page 2. Its last part is also the first of page 3.
   */
  'ranges.pdf': (response, request) => {
    if (request.headers.range) {
      const isLost = (from, to) => from < 32 * PART && to >= 16 * PART;
      sendRange(response, long, request.headers.range, isLost);
      return;
    }
    response.writeHead(200, { 'Content-Length': long.length, 'Accept-Ranges': 'bytes' });
    response.write(long.subarray(0, 1000));
    setTimeout(() => response.destroy(), 50);
  },
  /** The parts that are asked for come at once, and the whole file in some seconds. */
  'slow.pdf': (response, request) => {
    if (request.headers.range) {
      sendRange(response, long, request.headers.range, () => false);
      return;
    }
    response.writeHead(200, { 'Content-Length': long.length, 'Accept-Ranges': 'bytes' });
    let sent = 0;
    const timer = setInterval(() => {
      response.write(long.subarray(sent, (sent += PART)));
      if (sent >= long.length) response.end();
    }, 100);
    response.on('close', () => clearInterval(timer));
  },
  'private.pdf': (response, request) =>
    request.headers['x-key'] === 'open' ? send(response, small) : response.writeHead(401).end(),
};

const folders = {
  pdfjs: sendPdfjs,
  /** The app was updated, and the files it serves were not. */
  'old-pdfjs': (response, address) => {
    const worker = readFileSync(address, 'utf8').replaceAll(version, '6.0.0');
    send(response, Buffer.from(worker), { 'Content-Type': 'text/javascript' });
  },
  /** The render worker sends each slice of a drawing, not only what is ready every half second. */
  'eager-pdfjs': (response, address) => {
    const file = readFileSync(new URL(address.href.replace(/\.min\.mjs$/, '.mjs')), 'utf8');
    const eager = file.replace(/PARTIAL_FRAME_TIME = \d+/, 'PARTIAL_FRAME_TIME = 0');
    if (address.href.includes('renderer') && eager === file) {
      throw new Error('pdf.js no longer has PARTIAL_FRAME_TIME.');
    }
    send(response, Buffer.from(eager), { 'Content-Type': 'text/javascript' });
  },
  'no-renderer': (response, address) =>
    address.href.includes('renderer')
      ? response.writeHead(404).end()
      : sendPdfjs(response, address),
};

export default defineConfig({
  // Above the longest wait of a test, so that a slow machine fails with the reason.
  test: {
    testTimeout: 60_000,
    // When a 401 or a 404 arrives before pdf.js listens to it, pdf.js leaves its rejection
    // unhandled, and tells of the failure all the same. Without this, a run fails now and then.
    onUnhandledError: ({ name, message }) =>
      !(name === 'ResponseException' && /\/wj-test\/(none|private)\.pdf/.test(message)),
  },
  plugins: [
    {
      name: 'wj-test-files',
      configureServer({ middlewares }) {
        middlewares.use('/wj-test/', (request, response) => {
          const path = new URL(request.url, 'http://localhost').pathname.slice(1);
          const [folder] = path.split('/', 1);
          const file = folders[folder] && pdfjsFile(path.slice(folder.length + 1));
          if (documents[path]) {
            documents[path](response, request);
          } else if (file) {
            folders[folder](response, file);
          } else {
            response.writeHead(404).end();
          }
        });
      },
    },
  ],
});
