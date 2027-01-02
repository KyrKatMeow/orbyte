/* Fewer API requests: identical GETs in flight are shared, and answers that rarely change are kept briefly. */
(() => {
  'use strict';
  if (window.__orbyteRequestSaver || !window.fetch) return;
  window.__orbyteRequestSaver = true;
  const MIN = 60000;
  // path, how long an answer may be reused, whether it may outlive a reload (never for personal data)
  const KEEP = [
    [/^\/api\/server-tags$/, 10 * MIN, true], [/^\/api\/cosmetics\/catalog$/, 10 * MIN, true],
    [/^\/api\/emojis$/, 5 * MIN], [/^\/api\/plus-trials\/pending$/, 10 * MIN], [/^\/api\/feed\/sources$/, 2 * MIN], [/^\/api\/cosmetics\/me$/, 2 * MIN],
    [/^\/api\/byte\/(permissions|spaces\/.+)$/, 2 * MIN], [/^\/api\/servers\/[^/]+\/(emojis|bot-commands)$/, 2 * MIN],
    [/^\/api\/servers\/[^/]+\/members$/, 45000], [/^\/api\/channels\/[^/]+\/(background|permissions)$/, 30000], [/^\/api\/cosmetics\/loadouts$/, 2 * MIN]
  ];
  // Everyday writes that do not change any of the answers above.
  const QUIET = /^\/api\/(sync|typing|realtime|presence|notifications|auth\/device-login)(\/|$)|^\/api\/(channels|dms)\/[^/]+\/(messages|read)|^\/api\/(messages|dm-messages)\//;
  const send = window.fetch, memory = new Map(), flying = new Map(), STORE = 'orbyte_saved_gets_v1';
  const token = () => { try { return localStorage.getItem('orbyte_auth_token') || ''; } catch { return ''; } };
  const session = () => { let h = 2166136261; for (const c of token()) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return (h >>> 0).toString(36); };
  const forget = () => { memory.clear(); flying.clear(); try { sessionStorage.removeItem(STORE); } catch {} };
  try { for (const [key, row] of Object.entries(JSON.parse(sessionStorage.getItem(STORE) || '{}'))) memory.set(key, row); } catch {}
  const persist = () => {
    const out = {}; for (const [key, row] of memory) if (row.keep && row.until > Date.now()) out[key] = row;
    try { sessionStorage.setItem(STORE, JSON.stringify(out)); } catch {}
  };
  const answer = row => new Response(row.text, { status: 200, headers: { 'Content-Type': row.type } });
  window.fetch = function (input, options) {
    const url = typeof input === 'string' || input instanceof URL ? String(input) : '';
    const at = url.indexOf('/api/');
    if (at < 0) return send.apply(this, arguments);
    const full = url.slice(at), path = full.split('?')[0], method = String(options?.method || 'GET').toUpperCase();
    if (method !== 'GET') {
      if (QUIET.test(path)) return send.apply(this, arguments);
      // Anything else may have changed a saved answer, so start fresh before and after it.
      forget(); return send.apply(this, arguments).finally(forget);
    }
    const rule = KEEP.find(row => row[0].test(path));
    // These need an account; the server refuses them anyway, so do not ask while signed out.
    if (!token() && /^\/api\/(server-tags|feed\/sources|account\/2fa|cosmetics\/(me|catalog|loadouts))$/.test(path))
      return Promise.resolve(new Response('{"error":"Not authenticated"}', { status: 401, headers: { 'Content-Type': 'application/json' } }));
    if (!rule || !token()) return send.apply(this, arguments);
    // Saved per signed-in session, so another account never gets it. The token itself is never stored.
    const key = `${session()} ${full.replace(/([?&])t=\d+&?/, '$1').replace(/[?&]$/, '')}`, saved = memory.get(key);
    if (saved && saved.until > Date.now()) return Promise.resolve(answer(saved));
    let job = flying.get(key);
    if (!job) {
      const { signal, ...rest } = options || {};
      job = send.call(window, input, rest).then(async response => {
        const type = response.headers.get('content-type') || '', text = await response.text();
        if (response.ok && type.includes('application/json') && flying.get(key) === job) {
          memory.set(key, { text, type, until: Date.now() + rule[1], keep: Boolean(rule[2]) });
          if (memory.size > 120) memory.delete(memory.keys().next().value);
          if (rule[2]) persist();
        }
        return { text, type, status: response.status };
      }).finally(() => { if (flying.get(key) === job) flying.delete(key); });
      flying.set(key, job);
    }
    const signal = options?.signal;
    const result = job.then(row => new Response(row.status === 204 ? null : row.text, { status: row.status, headers: { 'Content-Type': row.type } }));
    if (!signal) return result;
    return Promise.race([result, new Promise((_, stop) => {
      const abort = () => stop(signal.reason || new DOMException('Aborted', 'AbortError'));
      if (signal.aborted) abort(); else signal.addEventListener('abort', abort, { once: true });
    })]);
  };
  window.orbyteForgetSavedGets = forget;
})();
