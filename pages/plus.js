/* Get or gift Orbyte Plus. Paid plans open on Whop, which shows the price and takes the payment; the
   7-day pass is paid with Diamonds right here. Shared by desktop and mobile. */
(() => {
  'use strict';
  const start = () => {
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const icon = name => { const i = el('i', 'lucide-ui-icon'); i.dataset.lucide = name; i.setAttribute('aria-hidden', 'true'); return i; };
  const draw = () => window.lucide?.createIcons?.();
  const button = (text, cls, run) => { const b = el('button', 'btn ' + (cls || ''), text); b.type = 'button'; b.onclick = run; return b; };
  const me = () => { try { return state.me; } catch { return null; } };
  const PLANS = { monthly: ['Monthly', 'Renews every month until you cancel'], yearly: ['Yearly', 'Renews once a year until you cancel'] };
  let root, panel, data = null, gift = null, intent = 'self', pick = 'yearly', busy = false, timer = 0, waiting = null, turn = 0;
  try { localStorage.removeItem('orbyte:pending-plus-purchase:r167'); } catch {}

  /* ---------- Window ---------- */
  function shell() {
    if (root) return;
    root = el('div', 'px hidden'); root.id = 'plusWindow'; panel = el('section', 'px-panel'); panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-modal', 'true'); panel.setAttribute('aria-label', 'Orbyte Plus'); panel.tabIndex = -1; root.append(panel);
    let pressed = null; root.addEventListener('pointerdown', e => { pressed = e.target; }); root.addEventListener('click', e => { if (e.target === root && pressed === root) close(); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && !root.classList.contains('hidden') && document.querySelector('#uiDialogOverlay')?.classList.contains('hidden') !== false) { e.stopPropagation(); close(); } }, true);
    document.body.append(root);
  }
  function close() { clearTimeout(timer); waiting = null; turn++; root?.classList.add('hidden'); }
  function page(...nodes) {
    const head = el('header'), x = el('button', 'px-close'); x.type = 'button'; x.setAttribute('aria-label', 'Close'); x.append(icon('x')); x.onclick = close;
    const mark = el('img'); mark.src = '/assets/badges/plus.png'; mark.alt = ''; mark.width = mark.height = 32; head.append(mark, el('h2', '', 'Orbyte Plus'), x);
    panel.replaceChildren(head, ...nodes.filter(Boolean)); draw();
  }
  const error = text => { const n = panel.querySelector('.px-error'); if (n) n.textContent = text || ''; };

  async function open(want = 'self', plan) {
    shell(); intent = want === 'gift' ? 'gift' : 'self'; pick = plan || (intent === 'gift' ? 'gift' : 'yearly'); gift = null; waiting = null; const mine = ++turn;
    root.classList.remove('hidden'); page(el('p', 'px-wait', 'Loading…')); panel.focus({ preventScroll: true });
    try { const next = await api('/api/plus', { orbyteNoCache: true }); if (mine !== turn) return; data = next; render(); }
    catch (e) { if (mine !== turn) return; page(el('p', 'px-wait', e.message || 'Could not load Orbyte Plus.'), button('Try again', 'secondary px-main', () => open(want, plan))); return; }
    try { gift = await api('/api/plus-gifts/whop/config', { orbyteNoCache: true }); } catch { gift = {}; }
    if (mine === turn && !waiting && !busy) render();
  }

  /* ---------- Choosing ---------- */
  const week = () => ({ cost: Number(data?.diamond_week?.cost || 10), balance: Number(data?.diamond_balance ?? me()?.diamonds ?? 0), self: data?.diamond_week?.available !== false, gift: data?.diamond_week?.gift_available !== false });
  function choice(id, title, text, price) {
    const b = el('button', 'px-plan'), copy = el('span'); b.type = 'button'; b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', String(pick === id)); copy.append(el('strong', '', title), el('small', '', text)); b.append(el('i', 'px-dot'), copy);
    if (price) { const p = el('span', 'px-price'); p.append(icon('gem'), el('b', '', String(price))); p.setAttribute('aria-label', `${price} Diamonds`); b.append(p); }
    b.onclick = () => { pick = id; render(); }; return b;
  }
  function render() {
    const active = !!data?.plus?.active, sub = data?.billing?.subscription, w = week();
    const tabs = el('div', 'px-tabs'); tabs.setAttribute('role', 'tablist');
    for (const [id, text] of [['self', 'For me'], ['gift', 'As a gift']]) { const b = el('button', '', text); b.type = 'button'; b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', String(intent === id)); b.onclick = () => { intent = id; pick = id === 'gift' ? 'gift' : 'yearly'; render(); }; tabs.append(b); }
    const note = el('p', 'px-note'), list = el('div', 'px-plans'), err = el('p', 'px-error'); list.setAttribute('role', 'radiogroup'); list.setAttribute('aria-label', 'Plan'); err.setAttribute('role', 'alert');

    if (intent === 'self' && active) {
      const until = Number(data.plus.expires_at || 0), box = el('div', 'px-status'); box.append(el('strong', '', 'You have Plus'));
      if (until) { const date = new Date(until < 1e12 ? until * 1000 : until).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' }); box.append(el('span', '', sub?.active && !sub.cancel_at_period_end ? `Renews on ${date}` : `Ends on ${date}`)); }
      const main = sub?.active ? button(sub.cancel_at_period_end ? 'Turn renewal back on' : 'Cancel renewal', sub.cancel_at_period_end ? 'px-main' : 'secondary px-main', () => renewal(sub)) : null;
      page(tabs, box, main, sub?.active ? el('p', 'px-note', sub.cancel_at_period_end ? 'You keep Plus until the date above.' : 'If you cancel, you keep Plus until the date above.') : null, err); return;
    }
    const whopGift = gift?.plan?.configured !== false && gift?.plan?.available !== false && !!gift?.plan?.purchase_url;
    if (intent === 'self') { list.append(choice('yearly', ...PLANS.yearly), choice('monthly', ...PLANS.monthly)); if (w.self) list.append(choice('week', '7 days', 'Paid with Diamonds. Does not renew.', w.cost)); }
    else { if (gift === null || whopGift) list.append(choice('gift', 'Plus gift', 'One payment. You get a link to send.')); else if (pick === 'gift') pick = 'weekgift'; if (w.gift) list.append(choice('weekgift', '7-day gift', 'Paid with Diamonds. You get a link to send.', w.cost)); }
    const diamonds = pick === 'week' || pick === 'weekgift', short = diamonds && w.balance < w.cost;
    note.textContent = diamonds ? (short ? `You have ${w.balance} Diamonds. You need ${w.cost - w.balance} more.` : `You have ${w.balance} Diamonds. The 50 monthly Diamonds are not included.`) : 'You see the price on Whop before you pay.';
    const go = button(diamonds ? `Pay ${w.cost} Diamonds` : 'Continue to Whop', 'px-main', () => diamonds ? payDiamonds(go) : toWhop(go)); go.disabled = short || !list.childElementCount || (pick === 'gift' && gift === null);
    page(tabs, intent === 'self' ? perks() : null, list.childElementCount ? list : el('p', 'px-wait', 'Gifts are not available right now.'), err, go, note);
  }
  function perks() { const ul = el('ul', 'px-perks'); for (const t of ['50 MB uploads', 'Screen sharing above 1080p', 'Your own color themes', '50 Diamonds a month']) { const li = el('li'); li.append(icon('check'), el('span', '', t)); ul.append(li); } return ul; }

  /* ---------- Whop ---------- */
  function checked(value) { const url = new URL(String(value || '')); if (url.protocol !== 'https:' || !(url.hostname === 'whop.com' || url.hostname.endsWith('.whop.com'))) throw new Error('Checkout could not be opened. Try again.'); return url.href; }
  async function toWhop(go) {
    if (busy) return; busy = true; go.disabled = true; error('');
    // Safari only lets a page open a tab directly from the click, so the tab opens first and gets its address after.
    const native = window.Capacitor?.Plugins?.Browser; let tab = null; if (!native?.open) { try { tab = window.open('about:blank', '_blank'); if (tab) tab.opener = null; } catch {} }
    const mine = turn;
    try {
      const wasGift = pick === 'gift'; let before = 0;
      if (wasGift) { before = await giftTotal().catch(() => 0); }
      const result = wasGift ? { purchase_url: gift.plan.purchase_url } : await api('/api/plus/checkout', { method: 'POST', body: { plan: pick } });
      let href; try { href = checked(result.purchase_url || result.checkout_url); } catch { throw new Error('Checkout could not be opened. Try again.'); }
      if (native?.open) await native.open({ url: href }); else if (tab && !tab.closed) tab.location.replace(href); else { location.assign(href); }
      if (mine !== turn) return;
      waiting = { gift: wasGift, before, href, until: Date.now() + 20 * 60000 }; waitPage(); next();
    } catch (e) { try { tab?.close(); } catch {} if (mine === turn) { error(e.message || 'Checkout could not be opened. Try again.'); go.disabled = false; } }
    finally { busy = false; }
  }
  function waitPage() {
    const again = el('a', 'btn secondary px-main', 'Open Whop again'); again.href = waiting.href; again.target = '_blank'; again.rel = 'noopener noreferrer';
    const box = el('div', 'px-status px-pending'); box.append(el('strong', '', 'Finish paying on Whop'), el('span', '', waiting.gift ? 'Your gift link shows up here when the payment is done.' : 'Plus turns on here when the payment is done.'));
    page(box, again, button('Back to plans', 'secondary px-main', () => { clearTimeout(timer); waiting = null; render(); }));
  }
  const giftTotal = async () => { const r = await api('/api/plus-gifts/inventory?page=1', { orbyteNoCache: true }); waitGifts = r.gifts || []; return Number(r.pagination?.total ?? waitGifts.length); };
  let waitGifts = [];
  function next() { clearTimeout(timer); timer = setTimeout(check, document.hidden ? 8000 : 4000); }
  async function check() {
    if (!waiting) return; const mine = turn, w = waiting;
    try {
      if (w.gift) { const total = await giftTotal(); if (mine !== turn || waiting !== w) return; if (total > w.before) { waiting = null; return giftReady(waitGifts.find(g => g.available !== false && !g.redeemed && !g.revoked) || waitGifts[0]); } }
      else { const r = await api('/api/plus', { orbyteNoCache: true }); if (mine !== turn || waiting !== w) return; if (r?.plus?.active) { data = r; waiting = null; return activated(r.plus); } }
    } catch {}
    if (waiting && Date.now() < w.until) next();
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && waiting) { clearTimeout(timer); check(); } });

  /* ---------- Diamonds, results, renewal ---------- */
  async function payDiamonds(go) {
    if (busy) return; busy = true; go.disabled = true; error('');
    try {
      const r = await api(pick === 'weekgift' ? '/api/plus/diamond-week/gift' : '/api/plus/diamond-week', { method: 'POST', body: {} });
      if (r.balance != null) { if (data) data.diamond_balance = Number(r.balance); if (me()) me().diamonds = Number(r.balance); }
      if (pick === 'weekgift') giftReady(r.gift || r); else activated(r.plus || { active: true });
    } catch (e) { error(e.message || 'The payment did not go through. Try again.'); go.disabled = false; }
    finally { busy = false; }
  }
  function activated(plus) {
    const user = me(); if (user) { user.plus = plus; if (Array.isArray(user.badges) && !user.badges.includes('plus')) user.badges.push('plus'); }
    close(); Promise.resolve(window.orbyteShowPlusActivation?.({ kind: 'activated' })).catch(() => {}).then(refresh);
  }
  function refresh() { for (const f of ['orbyteRenderPlusHomeMain', 'orbyteRenderPlusR164', 'loadPlusPage']) try { Promise.resolve(window[f]?.()).catch(() => {}); } catch {} }
  function giftReady(g) {
    const link = g?.url ? new URL(g.url, location.origin).href : g?.code ? `${location.origin}/gifts/${encodeURIComponent(g.code)}` : '', box = el('div', 'px-status'); box.append(el('strong', '', 'Your gift is ready'), el('span', '', 'The first person to open the link and claim it gets Plus.'));
    const field = el('input', 'field'); field.readOnly = true; field.value = link; field.setAttribute('aria-label', 'Gift link'); field.onfocus = () => field.select();
    const copy = button('Copy link', 'px-main', async () => { try { await navigator.clipboard.writeText(link); toast('Link copied'); } catch { field.focus(); } });
    page(box, link ? field : null, link ? copy : null, el('p', 'px-note', 'You can also find it in Settings, under Gifts.'));
  }
  async function renewal(sub) {
    const resume = sub.cancel_at_period_end;
    if (!resume && typeof uiConfirm === 'function' && !await uiConfirm('You keep Plus until the end of the period you paid for.', { title: 'Cancel renewal?', confirmText: 'Cancel renewal' })) return;
    try { await api(`/api/plus/subscription/${resume ? 'resume' : 'cancel'}`, { method: 'POST', body: {} }); toast(resume ? 'Renewal is on' : 'Renewal is off'); open('self'); refresh(); }
    catch (e) { error(e.message || 'Could not change the renewal. Try again.'); }
  }

  /* ---------- Every button that leads here ---------- */
  window.orbyteOpenPlusCheckout = want => open(want);
  window.orbyteOpenDiamondPlusPass = () => open('self', 'week');
  window.orbyteOpenDiamondPlusGift = () => open('gift', 'weekgift');
  document.addEventListener('click', e => {
    const buy = e.target.closest?.('[data-r167-plus-buy],#plusSubscribeBtn,[data-r1992-week-pass]'); if (!buy) return;
    e.preventDefault(); e.stopImmediatePropagation(); buy.matches('[data-r1992-week-pass]') ? open('self', 'week') : open(buy.dataset.r167PlusBuy || 'self');
  }, true);
  };
  if (document.documentElement.dataset.orbyteClient === 'mobile' && !window.__orbyteStableAssetsReady) window.addEventListener('orbyte:assets-ready', () => setTimeout(start, 40), { once: true });
  else start();
})();
