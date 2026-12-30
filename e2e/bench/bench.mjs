// Compares our viewer with ng2-pdf-viewer on heavy pages and on pages of text: `npm run fixtures`, then
// `npm run bench`. Not for CI, whose machine is shared: compare only numbers of one run.
//
// The limits are for the first ink and for the scroll made by a script (docs/wj-pdf-plan.md, step 7),
// with the text over the page in both viewers (step 8). The search has its own, against ours without it
// (step 12), and so have the thumbnails (step 14).
import { spawn } from 'node:child_process';
import { setTimeout as pause } from 'node:timers/promises';
import { chromium } from 'playwright';

/** The first ink changes more from run to run, by up to a third, and is quick to measure. */
const INK_RUNS = 15;
const SCROLL_RUNS = 5;
const DOCUMENTS = ['/fixtures/heavy.pdf', '/fixtures/text.pdf'];
/** In 500 pages, ten have the needle. */
const SEARCHED = '/fixtures/mixed.pdf';
const WINDOW = { width: 1000, height: 900 };
/** As many as are in view, in a column of the host that is this wide. */
const THUMBNAILS = { count: 6, width: 156 };
/** What is left by 16 px on each side, and by a scrollbar of 15 px. */
const PAGE_WIDTH = WINDOW.width - 2 * 16 - 15;
const VIEWERS = [
  { name: 'ours', folder: 'dist/host-angular', port: 4711, scroller: '.wj-pdf-scroller' },
  { name: 'ng2', folder: 'dist/bench-ng2', port: 4712, scroller: '.ng2-pdf-viewer-container' },
];
const INK = [{ name: 'first ink', of: (run) => run, limit: 1.3 }];
const SCROLL = [
  { name: 'script, frame p95', of: (run) => p95(run.script), limit: 1.1 },
  { name: 'script, longest frame', of: (run) => Math.max(...run.script) },
  { name: 'wheel, frame p95', of: (run) => p95(run.wheel) },
  { name: 'wheel, longest frame', of: (run) => Math.max(...run.wheel) },
];

const sorted = (values) => [...values].sort((a, b) => a - b);
const p95 = (values) => sorted(values)[Math.floor(values.length * 0.95)];
const median = (values) => sorted(values)[values.length >> 1];

/**
 * Runs in the page before the app: opens the document at once, looks for the query if there is one, and
 * waits for the first dark pixel on a page of the viewer.
 */
function openAndWatch({ src, query, thumbnails }) {
  let app;
  Object.defineProperty(window, 'host', {
    configurable: true,
    get: () => app,
    set(host) {
      app = host;
      host.open({ src, thumbnails });
      // The framework adds the viewer a moment later.
      const asking = setInterval(() => {
        if (query) host.search({ query });
        if (!query || host.get().search.status !== 'idle') clearInterval(asking);
      }, 1);
    },
  });
  const copy = new OffscreenCanvas(40, 40);
  const context = copy.getContext('2d', { willReadFrequently: true });
  const timer = setInterval(() => {
    const canvas = document.querySelector('.wj-pdf-page canvas, .ng2-pdf-viewer-container canvas');
    if (!canvas?.width) return;
    context.drawImage(canvas, 0, 0, copy.width, copy.height);
    const { data } = context.getImageData(0, 0, copy.width, copy.height);
    const isDark = (i) => data[i + 3] > 0 && data[i] + data[i + 1] + data[i + 2] < 700;
    if (!data.some((_, i) => i % 4 === 0 && isDark(i))) return;
    window.firstInk = performance.now();
    clearInterval(timer);
  }, 10);
  const watchingText = setInterval(() => {
    if (!document.querySelector('.wj-pdf-text, .textLayer')) return;
    window.firstText = performance.now();
    clearInterval(watchingText);
  }, 10);
}

/** Runs in the page: 150 steps of 60 px, one for each frame. */
async function scrollByScript(selector) {
  const scroller = document.querySelector(selector);
  const frames = [];
  let last = await new Promise(requestAnimationFrame);
  for (let step = 0; step < 150; step++) {
    scroller.scrollTop += 60;
    const now = await new Promise(requestAnimationFrame);
    frames.push(now - last);
    last = now;
  }
  return { frames, top: scroller.scrollTop };
}

/** Runs in the page: collects the frames until `window.stopFrames()`. */
function collectFrames() {
  const frames = [];
  let last = performance.now();
  let request = requestAnimationFrame(function next(now) {
    frames.push(now - last);
    last = now;
    request = requestAnimationFrame(next);
  });
  window.stopFrames = () => {
    cancelAnimationFrame(request);
    // The first one began before the collection.
    return frames.slice(1);
  };
}

/** Waits for a server, and for a document that it needs. */
async function ready(port, src) {
  for (let attempt = 0; attempt < 50; attempt++) {
    const answer = await fetch(`http://localhost:${port}${src}`, { method: 'HEAD' }).catch(
      () => null,
    );
    if (answer?.ok) return;
    if (answer) throw new Error('No document: npm run fixtures');
    await pause(100);
  }
  throw new Error(`No server on port ${port}`);
}

/** Opens the document in a new context, and gives the page to `measure` after the first ink. */
async function withDocument(setting, { port }, measure) {
  const { browser, src, renderWorker, query, thumbnails = 0 } = setting;
  const width = WINDOW.width + (thumbnails ? THUMBNAILS.width : 0);
  const context = await browser.newContext({ viewport: { ...WINDOW, width } });
  const page = await context.newPage();
  const problems = [];
  page.on('pageerror', (error) => problems.push(error.message));
  await page.addInitScript(openAndWatch, { src, query, thumbnails });
  await page.goto(`http://localhost:${port}/?renderWorker=${renderWorker}`);
  let result;
  try {
    await page.waitForFunction(() => window.firstInk);
    const pageWidth = await page.evaluate(
      () =>
        document.querySelector('.wj-pdf-page canvas, .ng2-pdf-viewer-container canvas').clientWidth,
    );
    // ng2 rounds it to an even number.
    if (Math.abs(pageWidth - PAGE_WIDTH) > 1) problems.push(`a page ${pageWidth} px wide`);
    await page.waitForSelector('.wj-pdf-text, .textLayer', { state: 'attached' });
    result = await measure(page);
  } catch (error) {
    // The errors of the page say why.
    problems.push(error.message);
  }
  // A viewer that does less work would win.
  const workers = page.workers().length;
  if (workers !== (renderWorker ? 2 : 1)) problems.push(`${workers} workers`);
  await context.close();
  if (problems.length > 0) throw new Error(problems.join('\n'));
  return result;
}

const measureInk = (setting, viewer) =>
  withDocument(setting, viewer, (page) => page.evaluate(() => window.firstInk));

const measureScroll = (setting, viewer) =>
  withDocument(setting, viewer, async (page) => {
    // The pages around the first one are drawn too.
    await page.waitForTimeout(1500);
    const { frames, top } = await page.evaluate(scrollByScript, viewer.scroller);
    if (top !== 150 * 60) throw new Error(`scrolled to ${top}`);
    await page.waitForTimeout(1500);

    await page.mouse.move(500, 450);
    await page.evaluate(collectFrames);
    for (let event = 0; event < 100; event++) await page.mouse.wheel(0, 90);
    const wheel = await page.evaluate(() => window.stopFrames());
    // The browser can still have the last event to apply.
    await page.waitForTimeout(200);
    const end = await page.locator(viewer.scroller).evaluate(({ scrollTop }) => scrollTop);
    if (end !== top + 100 * 90) throw new Error(`the wheel scrolled to ${end}`);
    return { script: frames, wheel };
  });

/** Runs in the page: goes to ten hits, one after the other, as soon as each one is on its page. */
async function goToTenHits() {
  const start = performance.now();
  let last = start;
  let longest = 0;
  let shown = 0;
  window.host.search({ query: 'the needle', move: 'next' });
  while (shown < 10 && last - start < 30_000) {
    await new Promise(requestAnimationFrame);
    const now = performance.now();
    longest = Math.max(longest, now - last);
    last = now;
    const [range] = [...(CSS.highlights.get('wj-pdf-current-hit') ?? [])];
    if (range?.startContainer.isConnected && window.host.get().search.current === shown) {
      shown++;
      window.host.search({ move: 'next' });
    }
  }
  if (shown < 10) throw new Error(`${shown} hits`);
  return { time: last - start, longest };
}

/** The search against its limits. */
async function measureSearch(browser) {
  const [ours] = VIEWERS;
  for (const src of [...DOCUMENTS, SEARCHED]) {
    const settings = [{ query: 'the needle' }, {}].map((more) => ({
      ...{ browser, src, renderWorker: true },
      ...more,
    }));
    const [searching, still] = await runsOf(INK_RUNS, settings, (setting) =>
      measureInk(setting, ours),
    );
    const ratio = median(searching) / median(still);
    console.log(
      `${src}, first ink: ${median(searching).toFixed(1)} ms searching, ${median(still).toFixed(1)} ms`,
      `without, ratio ${ratio.toFixed(2)}, limit 1.1${ratio > 1.1 ? ' MISSED' : ''}`,
    );
  }
  const setting = { browser, src: SEARCHED, renderWorker: true };
  const hits = [];
  for (let run = 0; run < SCROLL_RUNS; run++) {
    hits.push(await withDocument(setting, ours, (page) => page.evaluate(goToTenHits)));
  }
  const time = median(hits.map((run) => run.time));
  const longest = Math.max(...hits.map((run) => run.longest));
  console.log(
    `${SEARCHED}, ten hits: ${time.toFixed(0)} ms, limit 5000${time > 5000 ? ' MISSED' : ''};`,
    `longest frame ${longest.toFixed(1)} ms, limit 100${longest > 100 ? ' MISSED' : ''}`,
  );
}

/** Runs in the page: goes far away at once, and waits for the drawing of that page. */
async function jumpFarAway() {
  const start = performance.now();
  const { pageCount } = window.host.get();
  window.host.goTo(Math.ceil(pageCount / 2));
  const edge = document.querySelector('.wj-pdf-scroller').getBoundingClientRect();
  const isThere = () =>
    [...document.querySelectorAll('.wj-pdf-page')].some((page) => {
      const { top, bottom } = page.getBoundingClientRect();
      const isInView = top < edge.top + 100 && bottom > edge.top + 100;
      return isInView && page.querySelector('canvas')?.width > 0;
    });
  // The first look is a frame later: the page of before is still in view now.
  do await new Promise(requestAnimationFrame);
  while (window.host.get().page === 1 || !isThere());
  return performance.now() - start;
}

/** The first page with thumbnails beside it, against the same page without them. */
async function measureThumbnails(browser) {
  const [ours] = VIEWERS;
  const measure = (setting) =>
    withDocument(setting, ours, async (page) => {
      await page.waitForFunction(() => window.firstText);
      const jump = await page.evaluate(jumpFarAway);
      const { ink, text } = await page.evaluate(() => ({
        ink: window.firstInk,
        text: window.firstText,
      }));
      await page.waitForTimeout(500);
      const { frames } = await page.evaluate(scrollByScript, ours.scroller);
      return { ink, text, jump, frames };
    });
  const measures = [
    { name: 'first ink', of: (run) => run.ink, limit: 1.1 },
    { name: 'text of the first page', of: (run) => run.text },
    { name: 'jump to a far page', of: (run) => run.jump },
    { name: 'script, frame p95', of: (run) => p95(run.frames) },
  ];
  for (const src of [...DOCUMENTS, SEARCHED]) {
    for (const renderWorker of [true, false]) {
      const settings = [THUMBNAILS.count, 0].map((thumbnails) => ({
        ...{ browser, src, renderWorker, thumbnails },
      }));
      const runs = await runsOf(INK_RUNS, settings, measure);
      console.log(`\n${src}, render worker ${renderWorker ? 'on' : 'off'}, medians in ms`);
      console.table(Object.fromEntries(rows(measures, runs, ['with', 'without'])));
    }
  }
}

/** The runs of each of two. In turn each one goes first. */
async function runsOf(count, two, measure) {
  const runs = two.map(() => []);
  for (let run = 0; run < count; run++) {
    for (const i of run % 2 ? [1, 0] : [0, 1]) runs[i].push(await measure(two[i]));
  }
  return runs;
}

function rows(measures, two, names = ['ours', 'ng2']) {
  return measures.map(({ name, of, limit }) => {
    const [first, second] = two.map((runs) => median(runs.map(of)));
    const ratio = first / second;
    return [
      name,
      {
        runs: two[0].length,
        [names[0]]: first.toFixed(1),
        [names[1]]: second.toFixed(1),
        ratio: ratio.toFixed(2),
        limit: limit === undefined ? '' : `${limit}${ratio > limit ? ' MISSED' : ''}`,
      },
    ];
  });
}

const servers = VIEWERS.map(({ folder, port }) =>
  spawn(process.execPath, ['e2e/serve.mjs', folder, String(port)], { stdio: 'inherit' }),
);
let browser;
try {
  browser = await chromium.launch();
  await Promise.all(
    VIEWERS.flatMap(({ port }) => [...DOCUMENTS, SEARCHED].map((src) => ready(port, src))),
  );
  const settings = DOCUMENTS.flatMap((src) =>
    [true, false].map((renderWorker) => ({ browser, src, renderWorker })),
  );
  // The first run of all is slower, for reasons that are not of a viewer.
  for (const viewer of VIEWERS) await measureInk(settings[0], viewer);
  // Only one part: `npm run bench -- search`, or `npm run bench -- thumbnails`.
  const only = process.argv[2];
  if (only !== 'thumbnails') await measureSearch(browser);
  if (only !== 'search') await measureThumbnails(browser);
  for (const setting of only ? [] : settings) {
    const ink = await runsOf(INK_RUNS, VIEWERS, (viewer) => measureInk(setting, viewer));
    const scroll = await runsOf(SCROLL_RUNS, VIEWERS, (viewer) => measureScroll(setting, viewer));
    const { src, renderWorker } = setting;
    console.log(`\n${src}, render worker ${renderWorker ? 'on' : 'off'}, medians in ms`);
    console.table(Object.fromEntries([...rows(INK, ink), ...rows(SCROLL, scroll)]));
  }
} finally {
  await browser?.close();
  servers.forEach((server) => server.kill());
}
