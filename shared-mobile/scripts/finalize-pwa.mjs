import { readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repositoryRoot = path.resolve(projectRoot, '..');
const outputDirectory = path.resolve(repositoryRoot, 'pages', 'rn');
const expectedRelativePath = path.join('pages', 'rn');
const actualRelativePath = path.relative(repositoryRoot, outputDirectory);

if (actualRelativePath !== expectedRelativePath) {
  throw new Error(`Refusing to finalize unexpected web export path: ${outputDirectory}`);
}

const htmlPath = path.join(outputDirectory, 'index.html');
let html = await readFile(htmlPath, 'utf8');
if (!html.includes('href="/rn/manifest.webmanifest"')) {
  throw new Error('Expo export did not include the Orbyte PWA manifest link.');
}

async function collectAssets(directory) {
  const files = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await collectAssets(absolute));
    else if (entry.isFile()) files.push(absolute);
  }
  return files;
}

const assetDirectories = ['_expo', 'assets'].map(name => path.join(outputDirectory, name));
const assetPaths = [];
for (const directory of assetDirectories) {
  try { assetPaths.push(...await collectAssets(directory)); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
}

const precache = [
  '/rn/',
  '/rn/index.html',
  '/rn/manifest.webmanifest',
  '/rn/pwa-icon-180.png',
  '/rn/pwa-icon-192.png',
  '/rn/pwa-icon-512.png',
  '/rn/favicon.ico',
  ...assetPaths.map(file => `/rn/${path.relative(outputDirectory, file).split(path.sep).join('/')}`),
];

const serviceWorkerPath = path.join(outputDirectory, 'sw.js');
let serviceWorker = await readFile(serviceWorkerPath, 'utf8');
serviceWorker = serviceWorker.replace(
  /const PRECACHE_URLS = \[[\s\S]*?\];/,
  `const PRECACHE_URLS = ${JSON.stringify([...new Set(precache)])};`,
);
await writeFile(serviceWorkerPath, serviceWorker);

console.log(`Prepared Orbyte PWA shell with ${new Set(precache).size} cached app assets.`);
