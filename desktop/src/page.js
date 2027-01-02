// Runs in the Orbyte page after it loads. Tells the window when its look changes and how many unread messages there are.
(() => {
  if (window.__orbyteAppPage) return;
  window.__orbyteAppPage = true;
  const app = window.OrbyteDesktop;
  const shown = element => element && element.getClientRects().length > 0;

  let last = '', lastCount = -1;
  function update() {
    const rail = document.querySelector('.guild-rail'), auth = document.querySelector('#authScreen');
    const look = element => { const style = getComputedStyle(element); return style.backgroundColor + style.backgroundImage; };
    const corner = document.elementFromPoint(5, 2);
    const next = [corner ? corner.id + corner.className + look(corner) : '', document.documentElement.className, document.body.className, look(document.body), rail ? look(rail) : '', shown(auth), innerWidth].join('|');
    if (next !== last) { last = next; app.looksChanged(); }

    let count = 0;
    try {
      // `state` is the web client's own store.
      for (const dm of state.dms || []) if (!dm.muted) count += Number(dm.unread_count || 0);
      for (const server of state.servers || []) if (server.notification_level !== 'mute') count += Number(server.mention_count || 0);
      if (!state.me) count = 0;
    } catch { count = 0; }
    if (count !== lastCount) { lastCount = count; app.badge(count); }
  }
  update();
  setInterval(update, 1500);
  new MutationObserver(() => requestAnimationFrame(update)).observe(document.documentElement, { attributes: true });

  // The website's introduction is for visitors. In the app, people go straight to the sign-in form.
  const auth = document.querySelector('#authScreen'), login = document.querySelector('#publicLoginBtn');
  if (auth && login) {
    const skip = () => { if (auth.classList.contains('public-home-mode') && !auth.classList.contains('hidden')) login.click(); };
    new MutationObserver(skip).observe(auth, { attributes: true, attributeFilter: ['class'] });
    skip();
  }
})();
