import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const manifest = JSON.parse(await readFile(new URL('extension/manifest.json', root), 'utf8'));
const folder = `send-to-dot-${manifest.version}`;
const filename = `${folder}.zip`;
const releaseDirectory = fileURLToPath(new URL('release/', root));

await mkdir(releaseDirectory, { recursive: true });
const stagingDirectory = await mkdtemp(join(releaseDirectory, '.build-'));
try {
  const buildScript = fileURLToPath(new URL('scripts/build.mjs', root));
  execFileSync(process.execPath, [buildScript, join(stagingDirectory, folder)], { stdio: 'inherit' });
  execFileSync('zip', ['-q', '-r', '-X', filename, folder], {
    cwd: stagingDirectory,
    stdio: 'inherit'
  });
  await rename(join(stagingDirectory, filename), join(releaseDirectory, filename));
  console.log(`Created release/${filename}`);
} finally {
  await rm(stagingDirectory, { recursive: true, force: true });
}
