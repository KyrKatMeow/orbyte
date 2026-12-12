import assert from 'node:assert/strict';
import test from 'node:test';
import worker from '../pages/_worker.js';

const assets = {
  async fetch(request) {
    const path = new URL(request.url).pathname;
    if (path === '/' || path === '/index.html') {
      return new Response('<!doctype html><html><body>Desktop app fixture</body></html>', { headers: { 'Content-Type': 'text/html' } });
    }
    if (path === '/pwa/leaflet.js') return new Response('/* map library */', { headers: { 'Content-Type': 'application/javascript' } });
    if (path === '/rn/' || path === '/rn/index.html') return new Response('<!doctype html><html>React client</html>', { headers: { 'Content-Type': 'text/html' } });
    return new Response('Not found', { status: 404 });
  }
};

function request(path, { beta = true, mobile = true } = {}) {
  return new Request(`https://${beta ? 'beta.orbyte.fun' : 'orbyte.fun'}${path}`, {
    headers: { accept: 'text/html', 'user-agent': mobile ? 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile' : 'Mozilla/5.0 desktop' }
  });
}

test('beta root and application deep links serve the desktop shell on mobile', async () => {
  for (const path of ['/', '/index.html', '/friends', '/feed', '/map', '/dms/test', '/channels/test']) {
    const response = await worker.fetch(request(path), { ASSETS: assets });
    assert.equal(response.status, 200, path);
    assert.match(await response.text(), /Desktop app fixture/, path);
    assert.notEqual(response.headers.get('location'), '/rn/', path);
  }
});

test('old beta mobile entry points redirect to the shared client while map assets remain available', async () => {
  for (const path of ['/mobile?tab=map', '/mobile.html?tab=map', '/pwa/?tab=map']) {
    const response = await worker.fetch(request(path), { ASSETS: assets });
    assert.equal(response.status, 302);
    assert.equal(response.headers.get('location'), '/rn/?tab=map');
  }
  const asset = await worker.fetch(request('/pwa/leaflet.js'), { ASSETS: assets });
  assert.equal(asset.status, 200);
  assert.match(await asset.text(), /map library/);
});

test('production mobile entry continues to use the existing production path', async () => {
  const response = await worker.fetch(request('/mobile', { beta: false }), { ASSETS: assets });
  assert.equal(response.status, 302);
  assert.equal(response.headers.get('location'), '/pwa/');
});

test('beta React Native deep links return its SPA shell', async () => {
  const response = await worker.fetch(request('/rn/user/fixture?view=posts'), { ASSETS: assets });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('x-orbyte-client'), 'react-native-web');
  assert.match(await response.text(), /React client/);
});

test('invite entry uses the confirmation shell and is never cached', async () => {
  for (const beta of [true, false]) {
    for (const mobile of [true, false]) {
      for (const path of ['/invites', '/invites/?code=demo_1', '/invites/demo_1', '/invites/demo_1/']) {
        const response = await worker.fetch(request(path, { beta, mobile }), { ASSETS: assets });
        assert.equal(response.status, 200, path);
        assert.equal(response.headers.get('cache-control'), 'no-store', path);
        assert.equal(response.headers.get('x-orbyte-desktop-shell'), 'classic', path);
        assert.match(await response.text(), /Desktop app fixture/, path);
      }
    }
  }
});
