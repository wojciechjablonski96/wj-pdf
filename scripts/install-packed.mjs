// Packs dist/wj-pdf as npm does, and puts the content of the package in the node_modules of the
// hosts: a file missing from the package fails the build of the host.
import { execFileSync, execSync } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';

const PACKED = 'dist/packed';
const HOSTS = ['angular'];

rmSync(PACKED, { recursive: true, force: true });
mkdirSync(PACKED, { recursive: true });
const [{ filename, name }] = JSON.parse(
  execSync(`npm pack ./dist/wj-pdf --json --pack-destination ${PACKED}`, { encoding: 'utf8' }),
);

for (const host of HOSTS) {
  const target = `e2e/hosts/${host}/node_modules/${name}`;
  rmSync(target, { recursive: true, force: true });
  mkdirSync(target, { recursive: true });
  // Relative paths with `/`: GNU tar takes `C:` for a remote computer, and does not know `\\`.
  execFileSync('tar', ['-xzf', `${PACKED}/${filename}`, '-C', target, '--strip-components=1']);
  console.log(`${filename} -> ${target}`);
}
