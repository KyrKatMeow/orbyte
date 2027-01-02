'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { pathFromLink, safePath, isExternal, barColors, parseMacApps, parseWindowsApps, isNewer } = require('../src/links');

test('app links open the right page', () => {
  assert.equal(pathFromLink('orbyte://dm/abc-1'), '/dms/abc-1');
  assert.equal(pathFromLink('orbyte://channel/c1/'), '/channels/c1');
  assert.equal(pathFromLink('orbyte://invite/Xy9'), '/i/Xy9');
  assert.equal(pathFromLink('orbyte://post/p1'), '/#post-p1');
  assert.equal(pathFromLink('orbyte://'), '/');
  for (const bad of ['https://evil.test', 'orbyte://dm/a/b', 'orbyte://dm/<x>', 'orbyte://nope/1', 'orbyte://dm/..%2f', 'junk', null]) assert.equal(pathFromLink(bad), null, String(bad));
});
test('notification links stay on Orbyte', () => {
  const origin = 'https://orbyte.fun';
  assert.equal(safePath('/dms/1?x=2#y', origin), '/dms/1?x=2#y');
  for (const bad of ['https://evil.test/a', '//evil.test/a', 'javascript:alert(1)']) assert.equal(safePath(bad, origin), '/');
});
test('only web and mail links leave the app', () => {
  assert.ok(isExternal('https://whop.com/x')); assert.ok(isExternal('mailto:a@b.c'));
  for (const bad of ['file:///etc/passwd', 'javascript:1', 'ms-settings:', 'orbyte://dm/1', '']) assert.ok(!isExternal(bad), bad);
});
test('title bar colours', () => { assert.deepEqual(barColors([30, 28, 27, 255]), { background: '#1b1c1e', text: '#c7c7cc' }); assert.equal(barColors([250, 250, 250, 255]).text, '#3a3a3c'); assert.equal(barColors([0, 0, 0, 0]), null); });
test('running apps', () => {
  assert.deepEqual(parseWindowsApps('\uFEFF{"ProcessName":"Game","Description":"My Game","Path":"C:\\\\g.exe"}'), [{ id: 'Game', name: 'My Game', path: 'C:\\g.exe', process: 'Game' }]);
  assert.equal(parseWindowsApps('[{"ProcessName":"a","Description":null,"Path":null},{"ProcessName":"A"}]').length, 1);
  assert.deepEqual(parseWindowsApps(''), []);
  assert.equal(parseMacApps('[{"id":"com.x","name":"X"},{"name":"no id"}]').length, 1);
});
test('versions', () => { assert.ok(isNewer('1.10.0', '1.9.2')); assert.ok(!isNewer('1.1.0', '1.1.0')); assert.ok(!isNewer('1.0.9', '1.1.0')); });
