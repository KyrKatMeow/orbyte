import { rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repositoryRoot = path.resolve(projectRoot, '..');
const outputDirectory = path.resolve(repositoryRoot, 'pages', 'rn');
const expectedRelativePath = path.join('pages', 'rn');
const actualRelativePath = path.relative(repositoryRoot, outputDirectory);

if (actualRelativePath !== expectedRelativePath) {
  throw new Error(`Refusing to clean unexpected web export path: ${outputDirectory}`);
}

await rm(outputDirectory, { recursive: true, force: true });
