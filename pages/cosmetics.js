/* The built-in cosmetic collection: avatar decorations, profile frames and nameplates drawn for Orbyte.
   Each is a normal shop item on the server, so prices, purchases and ownership work as before. The server only
   stores simple shapes, so an item that belongs to the collection is recognised by its type and name and drawn
   from /assets/cosmetics instead. In lists the still picture is used; it moves on cards, profiles and in the shop. */
(() => {
  'use strict';
  const D = 'avatar_decoration', F = 'profile_effect', N = 'nameplate';
  const ITEMS = [
    [D, 'bubbles', 'Bubbles', 0, 'standard', 'A handful of soap bubbles.'], [D, 'fireflies', 'Fireflies', 0, 'standard', 'Little lights on a warm evening.'], [D, 'orbit', 'Orbit', 0, 'standard', 'Two small planets on their way round.'],
    [D, 'halo', 'Halo', 5, 'standard', 'For good behaviour.'], [D, 'cat-ears', 'Cat Ears', 8, 'rare', 'They twitch now and then.'], [D, 'headphones', 'Headphones', 8, 'rare', 'Always in a call.'], [D, 'moonlit', 'Moonlit', 10, 'rare', 'A crescent moon and a few stars.'],
    [D, 'sakura', 'Sakura', 12, 'rare', 'A cherry branch in bloom.'], [D, 'saturn', 'Saturn', 12, 'rare', 'A ring of your own.'], [D, 'ember', 'Ember', 15, 'epic', 'A low, steady fire.'], [D, 'frost', 'Frost', 15, 'epic', 'Ice crystals and snowflakes.'], [D, 'crown', 'Crown', 20, 'epic', 'Worn slightly crooked.'],
    [F, 'corners', 'Corner Lines', 0, 'standard', 'Four clean corners around your profile.', '#9fb4ff55'], [F, 'confetti', 'Confetti', 0, 'standard', 'A small party at both ends.', ''],
    [F, 'clouds', 'Clouds', 12, 'rare', 'Your profile, above the weather.', ''], [F, 'starlight', 'Starlight', 15, 'rare', 'A moon and a sky full of stars.', '#ffe9a055'], [F, 'vines', 'Vines', 18, 'rare', 'Leaves and white flowers.', '#2f6b3e'], [F, 'frostbite', 'Frostbite', 22, 'epic', 'Icicles above, snow below.', '#a9ddf6'], [F, 'tide', 'Tide', 25, 'epic', 'Waves at the top and bottom.', '#3fb9ea'], [F, 'wildfire', 'Wildfire', 28, 'epic', 'Flames along both edges.', '#f2521e'],
    [N, 'dots', 'Dots', 0, 'standard', 'A quiet pattern.'], [N, 'ripple', 'Ripple', 0, 'standard', 'Rings on still water.'], [N, 'meadow', 'Meadow', 6, 'standard', 'Tall grass and wild flowers.'], [N, 'dunes', 'Dunes', 8, 'rare', 'Desert at sundown.'], [N, 'tide', 'Tideline', 8, 'rare', 'Waves rolling in.'], [N, 'skyline', 'Skyline', 10, 'rare', 'City windows at night.'], [N, 'koi', 'Koi', 12, 'epic', 'Two fish and a few lily pads.']
  ].map(([type, id, name, price, rarity, description, line]) => ({ type, id, name, price, rarity, description, line, file: '/assets/cosmetics/' + (type === N ? 'plate-' : '') + id }));
  const byName = new Map(ITEMS.map(i => [i.type + ':' + i.name, i]));
  const find = product => product && byName.get(product.type + ':' + product.name);

  // A plain stand-in for clients that do not know the collection.
  const ring = (w, h, colour) => Array.from({ length: 24 }, (_, i) => { const a = i / 24 * Math.PI * 2; return { id: 'o' + (i + 1), type: 'ellipse', x: Math.round(w / 2 + Math.cos(a) * (w / 2 - 6) - 3), y: Math.round(h / 2 + Math.sin(a) * (h / 2 - 6) - 3), w: 6, h: 6, color: colour, opacity: .9, rotation: 0 }; });
  const standIn = item => { const [width, height] = item.type === D ? [128, 128] : item.type === N ? [360, 64] : [320, 420], colour = (item.line || '#9fb4ff').slice(0, 7); return { version: 1, type: item.type, width, height, loop: true, frames: [{ duration: 250, objects: ring(width, height, colour) }] }; };

  const frameNode = item => {
    const box = document.createElement('div'); box.className = 'pc-frame'; box.setAttribute('aria-hidden', 'true'); box.style.setProperty('--line', item.line || 'transparent');
    for (const end of ['top', 'bottom']) { const img = document.createElement('img'); img.alt = ''; img.src = `${item.file}-${end}.svg`; img.className = end; box.append(img); }
    return box;
  };
  const spots = new WeakMap();
  window.OrbyteArt = {
    items: ITEMS, find,
    src: (product, still) => { const item = find(product); return item && item.type !== F ? item.file + (still ? '-still' : '') + '.svg' : ''; },
    still: node => !node.closest('.profile-mini, #profileCard, .ob-cosmetic-card, .ob-owned-item, #settingsOverlay'),
    // Frames reach past the card, so on the full profile, which scrolls and clips, the frame sits beside the card.
    frame(card, product) {
      const item = find(product), inside = card.classList.contains('profile-mini'), home = inside ? card : card.parentElement;
      const old = [...home.children].find(n => n.classList.contains('pc-frame'));
      if (old && old.dataset.item === item?.id) return true;
      old?.remove(); spots.get(card)?.disconnect(); spots.delete(card);
      if (!item || item.type !== F) return false;
      const node = frameNode(item); node.dataset.item = item.id; home.append(node);
      if (!inside) {
        const place = () => { node.style.cssText += `;left:${card.offsetLeft}px;top:${card.offsetTop}px;width:${card.offsetWidth}px;height:${card.offsetHeight}px;right:auto;bottom:auto`; };
        const watch = new ResizeObserver(place); watch.observe(card); watch.observe(home); spots.set(card, watch); place();
      }
      return true;
    },
    preview(host, product) {
      const item = find(product); if (!item) return false;
      host.innerHTML = ''; host.dataset.type = item.type; host.classList.add('ob-art');
      if (item.type === F) { const card = document.createElement('span'); card.className = 'ob-art-card'; card.innerHTML = '<i></i><b></b><em></em>'; card.append(frameNode(item)); host.append(card); return true; }
      if (item.type === D) { const face = document.createElement('span'); face.className = 'ob-product-avatar-core'; const img = document.createElement('img'); img.alt = ''; img.src = item.file + '.svg'; face.append(img); host.append(face); return true; }
      const plate = document.createElement('span'); plate.className = 'ob-art-plate'; const img = document.createElement('img'); img.alt = ''; img.src = item.file + '.svg'; const name = document.createElement('b'); name.textContent = 'Display name'; plate.append(img, name); host.append(plate); return true;
    }
  };

  /* ---------- Admin: add the collection to the shop with one click ---------- */
  function adminButton() {
    const bar = document.querySelector('#adminOverlay .ob-studio-topbar'); if (!bar || bar.querySelector('#obAddCollection')) return;
    const box = document.createElement('div'), button = document.createElement('button'), note = document.createElement('p');
    button.type = 'button'; button.id = 'obAddCollection'; button.className = 'btn'; button.textContent = 'Add the Orbyte collection'; note.className = 'help'; note.textContent = `${ITEMS.length} ready-made items, ${ITEMS.filter(i => !i.price).length} of them free. Items already in the shop are skipped.`;
    box.append(button, note); bar.firstElementChild.append(box);
    button.onclick = async () => {
      button.disabled = true; let added = 0;
      try {
        const now = await api('/api/admin/cosmetics', { orbyteNoCache: true }), have = new Set((now.cosmetics || now.catalog || []).map(c => c.type + ':' + c.name));
        for (const item of ITEMS) {
          if (have.has(item.type + ':' + item.name)) continue;
          note.textContent = `Adding ${item.name}…`;
          await api('/api/admin/cosmetics', { method: 'POST', body: { name: item.name, description: item.description, price: item.price, rarity: item.rarity, published: true, type: item.type, definition: standIn(item) } }); added++;
        }
        note.textContent = added ? `Added ${added} items to the shop.` : 'Everything is already in the shop.';
        document.querySelector('#obStudioRefreshLibrary')?.click(); window.OrbyteProfileFeatures?.loadCatalog?.(true);
      } catch (error) { note.textContent = `Added ${added}, then stopped: ${error.message}`; }
      button.disabled = false;
    };
  }
  document.addEventListener('click', e => { if (e.target.closest?.('#adminBtn, #adminOverlay')) setTimeout(adminButton, 120); }, true);
  document.addEventListener('change', e => { if (e.target.id === 'adminQueue') setTimeout(adminButton, 120); }, true);
})();
