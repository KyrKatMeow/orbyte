import { cp, mkdir, stat } from 'node:fs/promises';
import path from 'node:path';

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

console.log(destination);
