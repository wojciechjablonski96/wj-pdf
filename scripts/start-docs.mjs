// Serves the documentation of wj-pdf while it is written: the examples are built again on every
// change, into the folder that the server of the site shows, so both are on one origin.
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const workspace = fileURLToPath(new URL('..', import.meta.url));
const site = join(workspace, 'projects', 'wj-pdf-docs');

/** Runs a script of Node itself, with no shell in between, so that `kill` ends it. */
const start = (cwd, ...args) => spawn(process.execPath, args, { cwd, stdio: 'inherit' });

const running = [
  start(
    workspace,
    'node_modules/@angular/cli/bin/ng.js',
    ...['build', 'examples', '--configuration', 'development', '--watch'],
  ),
  start(site, '--env-file=astro.env', 'node_modules/astro/bin/astro.mjs', 'dev'),
];

const stop = () => running.forEach((child) => child.kill());

for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  process.on(signal, stop);
}

for (const child of running) {
  // One without the other is no use: when either ends, both do.
  child.on('exit', (code) => {
    stop();
    process.exitCode ||= code ?? 1;
  });
}
