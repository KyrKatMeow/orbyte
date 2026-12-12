(() => {
  if (!window.__orbyteAdaptiveChrome) return;

  const app = document.querySelector('#app');
  const navigation = document.querySelector('#mobileBottomNav');
  if (!app || !navigation) return;

  const page = document.createElement('section');
  page.id = 'orbyteMobileMap';
  page.className = 'mobile-root-page';
  page.setAttribute('aria-label', 'Map');
  page.innerHTML = `
    <header class="mobile-page-header"><h1>Map</h1><span class="spacer"></span>
      <button type="button" class="mobile-circle-button" data-map-refresh aria-label="Refresh map">↻</button>
    </header>
    <div class="mobile-page-scroll">
      <div class="orbyte-mobile-map-canvas" aria-label="Map of friends sharing their location"></div>
      <p class="orbyte-mobile-map-status" role="status"></p>
      <section class="orbyte-mobile-map-card">
        <strong data-map-sharing>Loading location sharing…</strong>
        <form data-map-form>
          <label for="orbyte-map-audience">Share with</label>
          <select id="orbyte-map-audience" name="audience"><option value="friends">All friends</option><option value="selected">Selected friends</option></select>
          <fieldset data-map-recipients hidden><legend>Friends</legend></fieldset>
          <label for="orbyte-map-duration">Share for</label>
          <select id="orbyte-map-duration" name="hours"><option value="1">1 hour</option><option value="2" selected>2 hours</option><option value="4">4 hours</option><option value="8">8 hours</option><option value="forever">Until I stop sharing</option></select>
          <button type="submit" class="btn">Share current location</button>
        </form>
        <button type="button" class="btn secondary" data-map-stop hidden>Stop sharing</button>
      </section>
      <section class="orbyte-mobile-map-card"><strong>Friends sharing with you</strong><div data-map-friends></div></section>
    </div>`;
  navigation.before(page);

  const find = selector => page.querySelector(selector);
  const status = find('.orbyte-mobile-map-status');
  let map, markers, loadingLeaflet, sharing;

  function loadLeaflet() {
    if (window.L) return Promise.resolve(window.L);
    if (loadingLeaflet) return loadingLeaflet;
    loadingLeaflet = new Promise((resolve, reject) => {
      if (!document.querySelector('link[data-orbyte-leaflet]')) {
        const css = document.createElement('link');
        css.rel = 'stylesheet'; css.href = '/pwa/leaflet.css'; css.dataset.orbyteLeaflet = '1';
        document.head.appendChild(css);
      }
      const script = document.createElement('script');
      script.src = '/pwa/leaflet.js';
      script.onload = () => window.L ? resolve(window.L) : reject(new Error('The map could not be loaded.'));
      script.onerror = () => reject(new Error('The map could not be loaded.'));
      document.head.appendChild(script);
    }).catch(error => { loadingLeaflet = null; throw error; });
    return loadingLeaflet;
  }

  function friendsForSharing() {
    const host = find('[data-map-recipients]');
    host.replaceChildren();
    const legend = document.createElement('legend'); legend.textContent = 'Friends'; host.appendChild(legend);
    for (const friend of state.friends || []) {
      const label = document.createElement('label'); label.className = 'orbyte-mobile-map-friend';
      const input = document.createElement('input'); input.type = 'checkbox'; input.name = 'recipient_id'; input.value = friend.user_id || friend.id;
      input.checked = (sharing?.recipient_ids || []).includes(input.value);
      const name = document.createElement('span'); name.textContent = friend.display_name || friend.username || 'Friend';
      label.append(input, name); host.appendChild(label);
    }
  }

  async function refresh() {
    status.textContent = 'Loading map…';
    try {
      const [L, location, friends] = await Promise.all([loadLeaflet(), api('/api/map/location'), api('/api/map/friends')]);
      sharing = location;
      find('[data-map-sharing]').textContent = location.sharing ? 'Your location is shared' : 'Your location is not shared';
      find('[data-map-stop]').hidden = !location.sharing;
      find('[name="audience"]').value = location.audience === 'selected' ? 'selected' : 'friends';
      find('[data-map-recipients]').hidden = find('[name="audience"]').value !== 'selected';
      friendsForSharing();
      const people = Array.isArray(friends.friends) ? friends.friends : [];
      const list = find('[data-map-friends]'); list.replaceChildren();
      if (!people.length) list.textContent = 'No friends are sharing right now.';
      for (const person of people) {
        const row = document.createElement('div'); row.className = 'orbyte-mobile-map-friend';
        row.textContent = person.display_name || person.username || 'Friend'; list.appendChild(row);
      }
      if (!map) {
        map = L.map(find('.orbyte-mobile-map-canvas'), { scrollWheelZoom: false }).setView([20, 0], 2);
        L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap contributors' }).addTo(map);
        markers = L.layerGroup().addTo(map);
      }
      markers.clearLayers();
      const points = people.filter(person => person.lat != null && person.lng != null && Number.isFinite(Number(person.lat)) && Number.isFinite(Number(person.lng)));
      for (const person of points) {
        const name = document.createElement('span'); name.textContent = person.display_name || person.username || 'Friend';
        L.circleMarker([Number(person.lat), Number(person.lng)], { radius: 8, color: '#78d69a', fillOpacity: .8 }).addTo(markers).bindPopup(name);
      }
      if (points.length) map.fitBounds(points.map(person => [Number(person.lat), Number(person.lng)]), { maxZoom: 10, padding: [24, 24] });
      requestAnimationFrame(() => map.invalidateSize());
      status.textContent = 'Map tiles © OpenStreetMap contributors';
    } catch (error) { status.textContent = error.message || 'Could not load the map.'; }
  }

  find('[name="audience"]').addEventListener('change', event => { find('[data-map-recipients]').hidden = event.target.value !== 'selected'; });
  find('[data-map-refresh]').addEventListener('click', refresh);
  find('[data-map-stop]').addEventListener('click', async () => {
    try { await api('/api/map/location', { method: 'DELETE' }); await refresh(); }
    catch (error) { status.textContent = error.message || 'Could not stop sharing.'; }
  });
  find('[data-map-form]').addEventListener('submit', event => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const recipientIds = data.getAll('recipient_id').map(String);
    if (data.get('audience') === 'selected' && !recipientIds.length) { status.textContent = 'Choose at least one friend.'; return; }
    if (!navigator.geolocation) { status.textContent = 'Location is unavailable on this device.'; return; }
    const button = form.querySelector('button[type="submit"]'); button.disabled = true;
    navigator.geolocation.getCurrentPosition(async position => {
      try {
        const duration = data.get('hours');
        await api('/api/map/location', { method: 'PUT', body: { lat: position.coords.latitude, lng: position.coords.longitude, hours: duration === 'forever' ? 2 : Number(duration), forever: duration === 'forever', audience: data.get('audience'), recipient_ids: data.get('audience') === 'selected' ? recipientIds : [] } });
        await refresh();
      } catch (error) { status.textContent = error.message || 'Could not share your location.'; }
      finally { button.disabled = false; }
    }, error => { status.textContent = error.message || 'Location permission was not granted.'; button.disabled = false; }, { enableHighAccuracy: true, timeout: 15000 });
  });
  window.orbyteMobileMap = { open: refresh };
})();
