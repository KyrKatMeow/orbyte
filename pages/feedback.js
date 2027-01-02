/* What the app shows when something is sent. In a pop-up its icon turns into a spinner, then a check or a
   cross. Anything saved outside a pop-up lights up the top edge instead. Shared by desktop and mobile. */
(() => {
  'use strict';
  const start = () => {
  const $ = (s, r = document) => r.querySelector(s);
  const el = (tag, cls, html) => { const n = document.createElement(tag); if (cls) n.className = cls; if (html) n.innerHTML = html; return n; };
  const still = matchMedia('(prefers-reduced-motion: reduce)'), wait = ms => new Promise(done => setTimeout(done, ms)), hidden = n => n.classList.contains('hidden');
  const MARK = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9.5" pathLength="100"/><path class="ok" d="M7.5 12.5l3 3 6-6.5" pathLength="100"/><path class="no" d="M8.5 8.5l7 7M15.5 8.5l-7 7" pathLength="100"/></svg>';

  /* ---------- Icon to spinner to check or cross ---------- */
  function morph(holder) {
    const before = [...holder.childNodes], started = Date.now(), mark = el('span', 'ou-morph loading', MARK); mark.setAttribute('role', 'status'); mark.setAttribute('aria-label', 'Working'); holder.replaceChildren(mark);
    // Played from script: the client's performance and motion rules switch CSS animations off.
    const art = $('svg', mark), ring = $('circle', mark), turn = art.animate([{ transform: 'rotate(0deg)' }, { transform: 'rotate(360deg)' }], { duration: 750, iterations: Infinity });
    mark.animate([{ opacity: 0, transform: 'scale(.3)' }, { opacity: 1, transform: 'scale(1)' }], { duration: 220, easing: 'ease-out' });
    return {
      restore() { if (mark.isConnected) holder.replaceChildren(...before); },
      async finish(ok) {
        // A very fast answer would otherwise make the spinner flash.
        await wait(Math.max(0, 750 - (Date.now() - started)));
        mark.className = 'ou-morph ' + (ok ? 'ok' : 'no'); mark.setAttribute('aria-label', ok ? 'Done' : 'Failed');
        // Let the circle close while it comes to rest, then draw the mark inside it.
        turn.cancel(); art.animate([{ transform: 'rotate(0deg)' }, { transform: 'rotate(360deg)' }], { duration: 420, easing: 'ease-out' }); ring.animate([{ strokeDasharray: '28 72' }, { strokeDasharray: '100 0' }], { duration: 420, easing: 'ease-out' });
        $(ok ? 'path.ok' : 'path.no', mark).animate([{ strokeDashoffset: 100, opacity: 0 }, { strokeDashoffset: 99, opacity: 1, offset: .01 }, { strokeDashoffset: 0, opacity: 1 }], { duration: 380, delay: 300, easing: 'ease-in-out', fill: 'backwards' });
        mark.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.18)' }, { transform: 'scale(1)' }], { duration: 300, delay: 560, easing: 'ease-out' });
        await wait(ok ? 1150 : 950);
      },
    };
  }
  const leave = async sheet => { if (sheet && !still.matches) await sheet.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(.86)' }], { duration: 200, easing: 'ease-in' }).finished.catch(() => {}); };

  /* ---------- Which request belongs to which pop-up ---------- */
  // Forms with a human check first wait for their own request, however long the check takes.
  const LATER = { createServerForm: /^\/api\/servers\/?$/, joinServerForm: /^\/api\/invites\/join/ };
  const QUIET = /^\/api\/(sync|presence|captcha|push|auth\/session|calls?\/(signal|ice|heartbeat)|client)|\/(typing|read|ack|seen)(\?|$)/;
  let armed = null, held = null, last = { at: 0, ok: false, error: '', morph: 0 };
  const arm = (holder, sheet, more) => { armed = { holder, sheet, at: Date.now(), ...more }; };
  document.addEventListener('submit', e => {
    if (e.target.id === 'uiDialogForm') return;
    const sheet = e.target.closest('.ou-sheet') || $('.ou-sheet', e.target), badge = sheet && $('.ou-badge', sheet); if (badge) arm(badge, sheet, { only: LATER[e.target.id] });
  }, true);
  document.addEventListener('click', e => {
    const send = e.target.closest?.('#reportSubmitBtn,[data-r86-submit]');
    if (send) { const sheet = send.closest('.ou-sheet'), badge = sheet && $('.ou-badge', sheet); if (badge) arm(badge, sheet); else { const slot = el('span', 'ou-slot'); send.prepend(slot); arm(slot, null, { empty: true }); } return; }
    const b = e.target.closest?.('.ou-actions button'), holder = b && $('svg, i[data-lucide]', b);
    // Opening a chat should stay instant, so Message is left alone.
    if (holder && b.textContent.trim() !== 'Message' && !b.classList.contains('ou-instant')) { const slot = el('span', 'ou-slot'); holder.replaceWith(slot); slot.append(holder); arm(slot, null); }
  }, true);
  const mine = (path, now) => now && (now.only ? now.only.test(path) && !hidden(now.sheet.closest('.overlay') || now.sheet) : Date.now() - now.at < 1500);

  const request = api;
  api = async function (path, options) {
    const method = String(options?.method || 'GET').toUpperCase();
    if (method === 'GET' || QUIET.test(String(path))) return request.apply(this, arguments);
    const now = mine(String(path), armed) ? armed : null;
    if (!now) { try { const r = await request.apply(this, arguments); last = { ...last, at: Date.now(), ok: true, error: '' }; return r; } catch (error) { last = { ...last, at: Date.now(), ok: false, error: error?.message || '' }; throw error; } }
    armed = null; if (now.hold) now.hold.busy = true;
    const m = morph(now.holder);
    const settle = (ok, error) => { last = { at: Date.now(), ok, error: error || '', morph: Date.now() }; };
    if (now.hold) {
      // The page behind carries on at once; only the pop-up waits for its check mark.
      try { const r = await request.apply(this, arguments); settle(true); m.finish(true).then(async () => { if (held !== now.hold) return; await leave(now.sheet); drop(now.hold); m.restore(); }); return r; }
      catch (error) { settle(false, error?.message); m.finish(false).then(() => { if (held === now.hold) failed(now.hold, error?.message); setTimeout(m.restore, 400); }); throw error; }
    }
    try { const r = await request.apply(this, arguments); await m.finish(true); settle(true); await leave(now.sheet); setTimeout(m.restore, 60); return r; }
    catch (error) { await m.finish(false); settle(false, error?.message); setTimeout(() => { m.restore(); if (now.empty) now.holder.remove(); }, 1400); throw error; }
  };

  /* ---------- Confirm and question pop-ups ---------- */
  const overlay = $('#uiDialogOverlay'), form = $('#uiDialogForm'), badge = form && $('.ou-badge', form);
  // The icon says what the button does.
  const ICONS = [[/^report/i, 'flag'], [/block/i, 'ban'], [/kick|\bban\b|remove friend/i, 'user-x'], [/^leave/i, 'door-open'], [/^close|log ?out/i, 'log-out'], [/delete|^remove/i, 'trash-2'], [/diamond/i, 'gem'], [/reset|renewal/i, 'rotate-ccw'], [/poll/i, 'chart-no-axes-column'], [/event/i, 'calendar-plus'], [/rename|edit|color|username/i, 'pencil'], [/folder/i, 'folder'], [/thread|post/i, 'messages-square'], [/bot/i, 'bot'], [/invite|link/i, 'link'], [/call|voice/i, 'phone'], [/plus/i, 'star'], [/create|^add|new/i, 'plus']];
  function dress(config = {}) {
    const title = `${config.title || ''}`, hit = ICONS.find(([re]) => re.test(title)) || ICONS.find(([re]) => re.test(config.confirmText || '')), i = el('i', 'ou-i lucide-ui-icon'); i.dataset.lucide = hit ? hit[1] : 'message-square'; i.setAttribute('aria-hidden', 'true');
    badge.replaceChildren(i); badge.classList.toggle('fb-danger', !!config.danger); window.lucide?.createIcons?.();
  }
  function drop(h) { if (held !== h) return; held = null; form.inert = false; overlay.classList.remove('fb-held'); overlay.classList.add('hidden'); }
  function failed(h, message) {
    form.inert = false; h.failed = true; $('#uiDialogError').textContent = message || 'Something went wrong. Try again.'; $('#uiDialogConfirm').classList.add('hidden');
    const close = () => { $('#uiDialogConfirm').classList.remove('hidden'); drop(h); }, cancel = $('#uiDialogCancel'); cancel.textContent = 'Close'; cancel.onclick = close; $('#uiDialogClose').onclick = close; overlay.onclick = e => { if (e.target === overlay) close(); }; cancel.focus();
  }
  if (badge && typeof uiDialog === 'function') {
    const ask = uiDialog;
    uiDialog = function (config) {
      if (held) drop(held); $('#uiDialogConfirm').classList.remove('hidden');
      const answer = ask.apply(this, arguments); dress(config);
      return answer.then(value => {
        // Stay open just long enough to see whether the answer sends something.
        if (value && hidden(overlay) && !config?.keepClosed) { const h = held = {}; overlay.classList.remove('hidden'); overlay.classList.add('fb-held'); form.inert = true; arm(badge, form, { hold: h }); setTimeout(() => { if (held === h && !h.busy) { if (armed?.hold === h) armed = null; drop(h); } }, 140); }
        return value;
      });
    };
  }

  /* ---------- Light along the top edge ---------- */
  const light = el('div', 'fb-light'); light.setAttribute('aria-hidden', 'true'); document.body.append(light); let shine = null;
  function glow(ok) {
    shine?.cancel(); light.classList.toggle('no', !ok);
    shine = light.animate(still.matches ? [{ opacity: 0 }, { opacity: 1, offset: .15 }, { opacity: 1, offset: .7 }, { opacity: 0 }] : [{ opacity: 0, transform: 'translateY(-60%) scaleX(.7)' }, { opacity: 1, transform: 'none', offset: .22, easing: 'ease-in-out' }, { opacity: 1, transform: 'none', offset: .62, easing: 'ease-in' }, { opacity: 0, transform: 'translateY(-35%)' }], { duration: 1900, easing: 'cubic-bezier(.2,.8,.2,1)' });
  }
  window.orbyteGlow = glow;
  const DONE = /\b(saved|updated|applied|created|deleted|removed|added|renamed|reset|accepted|claimed|sent|joined|assigned|uploaded|changed|linked|revoked|blocked|unblocked|submitted|shared|published|unpublished|scheduled|cancelled|generated|closed|ignored|approved|issued|edited|equipped|redeemed|refreshed|complete|active|on|off|copied|welcome|left)\b/i;
  const BAD = /\b(could not|couldn’t|can’t|cannot|failed|unavailable|not found|did not|denied|too large|too many|invalid|incorrect|expired|error|wrong|required|require|need)\b|try again|^(select|choose|enter|open|write|sign in|log in|apply|confirm|add the|add an?)\b/i;
  const tell = toast;
  toast = function (message) {
    const text = String(message ?? ''), now = Date.now(), fresh = now - last.at < 1600, afterMorph = now - last.morph < 1800;
    // The pop-up has already shown it.
    if (afterMorph && !last.ok && text === last.error && held) return;
    const r = tell.apply(this, arguments), bad = BAD.test(text) || (fresh && !last.ok && text === last.error), good = !bad && DONE.test(text), box = $('#toast');
    box?.classList.toggle('fb-top', (good || bad) && !afterMorph); box?.classList.toggle('fb-no', bad);
    if (!afterMorph && good) glow(true); else if (!afterMorph && bad && fresh && !last.ok) glow(false);
    return r;
  };
  window.orbyteFeedback = { morph, glow };
  };
  if (document.documentElement.dataset.orbyteClient === 'mobile' && !window.__orbyteStableAssetsReady) window.addEventListener('orbyte:assets-ready', () => setTimeout(start, 80), { once: true });
  else start();
})();
