// Packs dist/wj-pdf and installs the package in the hosts, as an app does: a file missing from the
// package fails the build of the host. Run it with `npm run build:host`.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';

const PACKED = resolve('dist/packed');
const HOSTS = ['angular'];

/** Runs the npm that started this script, by its full path: nothing is looked for in PATH. */
function npm(folder, ...args) {
  execFileSync(process.execPath, [process.env.npm_execpath, ...args], {
    cwd: folder,
    stdio: 'inherit',
  });
}

rmSync(PACKED, { recursive: true, force: true });
mkdirSync(PACKED, { recursive: true });
npm('.', 'pack', './dist/wj-pdf', '--pack-destination', PACKED);
const [tarball] = readdirSync(PACKED);

for (const host of HOSTS) {
  const folder = resolve('e2e/hosts', host);
  // npm keeps a package of the same version, even when its content is another.
  rmSync(resolve(folder, 'node_modules'), { recursive: true, force: true });
  // The peer dependencies are those of the workspace, found in the folders above.
  const options = ['--no-save', '--no-package-lock', '--legacy-peer-deps', '--no-audit'];
  npm(folder, 'install', '--prefix', folder, ...options, resolve(PACKED, tarball));
}
