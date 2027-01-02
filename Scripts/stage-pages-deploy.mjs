import { cp, mkdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { packClient } from './pack-client.mjs';

const root = process.cwd();
const source = path.resolve(root, 'pages');
const outputArg = process.argv[2];

if (!outputArg) {
  throw new Error('Pass a new output directory for the staged Pages site.');
}

const destination = path.resolve(root, outputArg);
const relativeDestination = path.relative(root, destination);
if (!relativeDestination || relativeDestination.startsWith('..') || path.isAbsolute(relativeDestination)) {
  throw new Error('The staging directory must be a child directory of the repository root.');
}

try {
  await stat(destination);
  throw new Error(`Staging directory already exists: ${destination}`);
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}

const excludedAssets = new Set([
  'downloads/updates/Orbyte-1.0.1-universal-mac.zip',
  'downloads/updates/Orbyte-1.0.1-universal.dmg',
]);

await mkdir(path.dirname(destination), { recursive: true });
await cp(source, destination, {
  recursive: true,
  filter(from) {
    const relative = path.relative(source, from).split(path.sep).join('/');
    return !excludedAssets.has(relative);
  },
});

// Cloudflare Pages now deploys from `pages/`, while the complete classic
// desktop client remains the maintained root `index.html`. Overlay it into
// the Pages artifact so the Worker can serve the intended desktop experience.
await cp(path.resolve(root, 'index.html'), path.join(destination, 'index.html'));
// The maintained mobile web shell also lives at the repository root. Overlay
// it into the Pages artifact so `/mobile` can serve its current source.
await cp(path.resolve(root, 'mobile.html'), path.join(destination, 'mobile.html'));
// Move their styles and scripts to fingerprinted files that browsers can keep between visits.
for (const page of ['index.html', 'mobile.html']) await packClient({ root, destination, page });
await cp(path.resolve(root, 'sw.js'), path.join(destination, 'sw.js'));

console.log(destination);
