'use strict';
// Starts a finished build with --self-test and fails if the window, title bar, page or app list do not work.
// node scripts/check-build.cjs <path to the app's executable> <result.json>
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const [, , executable, out] = process.argv;
const result = path.resolve(out);
const run = spawnSync(path.resolve(executable), [`--self-test=${result}`], { stdio: 'inherit', timeout: 120000 });
if (!fs.existsSync(result)) { console.error('The app did not start.', run.error || run.status); process.exit(1); }
const state = JSON.parse(fs.readFileSync(result, 'utf8'));
console.log(state);
const problems = [];
if (!state.window) problems.push('no window');
if (!/^Orbyte/.test(state.titleBar)) problems.push('no title bar');
if (!state.page) problems.push('Orbyte did not load');
if (state.bridge !== 'object object') problems.push('the page cannot talk to the app');
if (!state.tray) problems.push('no tray icon');
if (state.appsError) problems.push(state.appsError);
if (state.timedOut) problems.push('took too long');
if (problems.length) { console.error('Problems: ' + problems.join(', ')); process.exit(1); }
console.log('The build works on ' + state.platform + '.');
