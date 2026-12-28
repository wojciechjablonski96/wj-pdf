// Packs dist/wj-pdf and installs the package in the hosts, as an app does: a file missing from the
// package fails the build of the host.
import { execSync } from 'node:child_process';
import { mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';

const PACKED = 'dist/packed';
const HOSTS = ['angular'];

rmSync(PACKED, { recursive: true, force: true });
mkdirSync(PACKED, { recursive: true });
execSync(`npm pack ./dist/wj-pdf --pack-destination ${PACKED}`, { stdio: 'inherit' });
// A name without the version, for the command below.
renameSync(`${PACKED}/${readdirSync(PACKED)[0]}`, `${PACKED}/wj-pdf.tgz`);

for (const host of HOSTS) {
  const folder = resolve('e2e/hosts', host);
  // npm keeps a package of the same version, even when its content is another.
  rmSync(resolve(folder, 'node_modules'), { recursive: true, force: true });
  // The peer dependencies are those of the workspace, found in the folders above.
  execSync(
    'npm install --prefix . --no-save --no-package-lock --legacy-peer-deps --no-audit ../../../dist/packed/wj-pdf.tgz',
    { cwd: folder, stdio: 'inherit' },
  );
}
