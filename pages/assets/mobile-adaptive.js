(() => {
  let gesture = null;
  let hold = null;
  let suppressClickUntil = 0;
  document.addEventListener('contextmenu', event => {
    if (!matchMedia('(max-width: 820px)').matches) return;
    const row = event.target.closest?.('#messages .message[data-message-id]');
    const actions = row?.querySelector('.message-actions');
    const more = actions?.querySelector('button[title="More"]');
    if (!more) return;
    event.preventDefault();
    more.click();
    const menu = document.querySelector('.message-more-menu');
    if (!menu) return;
    for (const title of ['Edit', 'Reply']) {
      const original = actions.querySelector(`button[title="${title}"]`);
      if (!original) continue;
      const item = original.cloneNode(true);
      if (!item.textContent.trim()) item.append(document.createTextNode(title));
      item.addEventListener('click', e => {
        e.stopPropagation();
        menu.remove();
        original.click();
      });
      menu.prepend(item);
    }
  }, true);
  if (typeof window.uiDialog === 'function') {
    const showDialog = window.uiDialog;
    window.uiDialog = function (config = {}) {
      const result = showDialog.apply(this, arguments);
      const form = document.querySelector('#uiDialogForm');
      form?.querySelector('.orbyte-slide-confirm')?.remove();
      form?.classList.remove('orbyte-slide-dialog');
      const action = String(config.confirmText || '').toLowerCase();
      const isLeave = action === 'leave' && /leave server/i.test(String(config.title || ''));
      const isJoin = action === 'join server';
      if (!matchMedia('(max-width: 820px)').matches || (!isLeave && !isJoin) || !form) return result;

      const confirm = form.querySelector('#uiDialogConfirm');
      const actions = form.querySelector('.modal-actions');
      if (!confirm || !actions) return result;
      form.classList.add('orbyte-slide-dialog');
      const slider = document.createElement('div');
      slider.className = `orbyte-slide-confirm ${isLeave ? 'is-danger' : 'is-join'}`;
      const label = document.createElement('span');
      label.textContent = isLeave ? 'Slide to leave server' : 'Slide to join server';
      const handle = document.createElement('span');
      handle.className = 'orbyte-slide-handle';
      handle.textContent = '➜';
      handle.setAttribute('aria-hidden', 'true');
      slider.append(label, handle);
      slider.setAttribute('aria-hidden', 'true');
      actions.before(slider);

      let pointer = null;
      let start = 0;
      let distance = 0;
      const reset = () => { pointer = null; distance = 0; handle.style.transform = ''; slider.classList.remove('is-dragging'); };
      handle.addEventListener('pointerdown', event => {
        if (event.button !== 0) return;
        pointer = event.pointerId; start = event.clientX; distance = 0;
        handle.setPointerCapture(event.pointerId);
        slider.classList.add('is-dragging');
        event.preventDefault();
      });
      handle.addEventListener('pointermove', event => {
        if (event.pointerId !== pointer) return;
        const range = Math.max(0, slider.clientWidth - handle.offsetWidth - 8);
        distance = Math.min(range, Math.max(0, event.clientX - start));
        handle.style.transform = `translateX(${distance}px)`;
      });
      handle.addEventListener('pointerup', event => {
        if (event.pointerId !== pointer) return;
        const range = Math.max(0, slider.clientWidth - handle.offsetWidth - 8);
        const completed = range > 0 && distance >= range * .85;
        reset();
        if (completed) confirm.click();
      });
      handle.addEventListener('pointercancel', reset);
      return result;
    };
  }
  const cancelHold = () => {
    if (hold) clearTimeout(hold.timer);
    hold = null;
  };
  document.addEventListener('click', event => {
    if (!matchMedia('(max-width: 820px)').matches) return;
    if (event.target.closest('#homeBtn')) document.body.classList.add('mobile-home-open');
    else if (event.target.closest('#guildList .guild')) document.body.classList.remove('mobile-home-open');
  }, true);
  document.addEventListener('pointerdown', event => {
    if (event.pointerType !== 'touch' || !matchMedia('(max-width: 820px)').matches) return;
    const target = event.target.closest('.guild, .channel, .channel-category-head, .dm-channel, .member');
    if (!target || event.target.closest('input, textarea, select')) return;
    cancelHold();
    const x = event.clientX, y = event.clientY, id = event.pointerId;
    hold = { id, x, y, timer: setTimeout(() => {
      if (!target.isConnected) return;
      suppressClickUntil = Date.now() + 700;
      target.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 2 }));
      hold = null;
    }, 550) };
  }, true);
  document.addEventListener('pointermove', event => {
    if (hold && hold.id === event.pointerId && Math.hypot(event.clientX - hold.x, event.clientY - hold.y) > 12) cancelHold();
  }, { capture: true, passive: true });
  document.addEventListener('pointerup', cancelHold, true);
  document.addEventListener('pointercancel', cancelHold, true);
  document.addEventListener('scroll', cancelHold, true);
  document.addEventListener('click', event => {
    if (Date.now() < suppressClickUntil && event.target.closest('.guild, .channel, .channel-category-head, .dm-channel, .member')) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }, true);
  document.addEventListener('pointerdown', event => {
    if (event.pointerType !== 'touch' || !matchMedia('(max-width: 820px)').matches) return;
    if (event.target.closest('input, textarea, select, [contenteditable], button, a, .guild, .channel')) return;
    const panel = event.target.closest('.chat-panel, .channel-panel');
    if (!panel) return;
    gesture = { id: event.pointerId, x: event.clientX, y: event.clientY, open: document.body.classList.contains('mobile-channels-open') };
  }, { passive: true });
  document.addEventListener('pointerup', event => {
    if (!gesture || gesture.id !== event.pointerId) return;
    const dx = event.clientX - gesture.x;
    const dy = event.clientY - gesture.y;
    if (Math.abs(dx) > 85 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      if (dx > 0 && !gesture.open) document.body.classList.add('mobile-channels-open');
      if (dx < 0 && gesture.open) document.body.classList.remove('mobile-channels-open');
    }
    gesture = null;
  }, { passive: true });
  document.addEventListener('pointercancel', () => { gesture = null; }, { passive: true });
})();
