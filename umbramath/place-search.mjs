// Photon provides typo-tolerant OSM search. Explicit submissions only, cached.
export function normalizePlaces(features) {
  return features.filter(f => f.geometry?.type === 'Point' && f.geometry.coordinates.every(Number.isFinite)).map(f => {
    const p = f.properties || {}, [lon, lat] = f.geometry.coordinates;
    return { name: [...new Set([p.name, p.city, p.state, p.country].filter(Boolean))].join(', '), lat, lon };
  }).filter(p => p.name && Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180);
}
export function mountPlaceSearch(root, onSelect) {
  const $ = id => root.querySelector(`#${id}`);
  const status = $('place-status'), results = $('place-results'), events = $('place-events');
  const cache = new Map(); let controller, worker, version = 0, lastRequest = 0;
  function clear() { version++; controller?.abort(); worker?.terminate(); events.replaceChildren(); results.replaceChildren(); }
  $('place-query').addEventListener('input', () => { clear(); status.textContent = ''; });
  root.querySelector('form').addEventListener('submit', async event => {
    event.preventDefault();
    const query = $('place-query').value.trim();
    if (query.length < 2) { status.textContent = 'Enter at least two characters.'; return; }
    if (!cache.has(query) && Date.now() - lastRequest < 1500) { status.textContent = 'Please wait a moment before searching again.'; return; }
    clear(); const ticket = version;
    status.textContent = 'Finding places…';
    try {
      let places = cache.get(query);
      if (!places) {
        lastRequest = Date.now(); controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 12000);
        try {
          const endpoint = root.dataset.geocoder || 'https://photon.komoot.io/api/';
          const url = new URL(endpoint); url.searchParams.set('q', query); url.searchParams.set('limit', '8'); url.searchParams.set('osm_tag', 'place');
          const response = await fetch(url, {signal: controller.signal});
          if (!response.ok) throw new Error(`Place search unavailable (${response.status})`);
          places = normalizePlaces((await response.json()).features || []); cache.set(query, places);
        } finally { clearTimeout(timeout); }
      }
      if (ticket !== version) return;
      status.textContent = places.length ? 'Choose your city or place:' : 'No places found. Try the city and country.';
      for (const place of places) {
        const button = document.createElement('button'); button.type = 'button'; button.className = 'ghost'; button.textContent = place.name;
        button.onclick = () => {
          worker?.terminate(); events.replaceChildren(); results.replaceChildren();
          status.textContent = `${place.name} · ${place.lat.toFixed(4)}, ${place.lon.toFixed(4)} · Calculating…`;
          try {
            worker = new Worker(new URL('./eclipse-worker.mjs', import.meta.url), {type: 'module'});
            worker.onerror = () => { status.textContent = 'Eclipse calculation failed. Select the place again to retry.'; worker.terminate(); };
            worker.onmessage = ({data}) => {
              if(ticket!==version)return;
              worker.terminate();worker=null;
              if (ticket !== version) return;
              if (data.error) { status.textContent = data.error; return; }
              status.textContent = `${place.name} · predictions at ${place.lat.toFixed(4)}, ${place.lon.toFixed(4)} (sea level).`;
              for (const [label, e] of [['Next solar eclipse', data.result.next], ['Next total eclipse', data.result.total]]) {
                if (!e) { const p = document.createElement('p'); p.className = 'note'; p.textContent = `${label}: none found here before ${data.result.until.slice(0,10)}.`; events.append(p); continue; }
                const b = document.createElement('button'); b.type = 'button'; b.className = 'ghost';
                b.textContent = `${label}: ${e.peak.slice(0,10)} · ${e.kind} · ${(e.obscuration * 100).toFixed(1)}% covered`;
                b.onclick = () => onSelect({...place, ...e}); events.append(b);
                const p = document.createElement('p'); p.className = 'note';
                p.textContent = `Peak ${e.peak.slice(11,19)} UTC · Sun altitude ${e.altitude.toFixed(1)}°${e.duration ? ` · central phase ${Math.round(e.duration)} s` : ''}${e.altitude <= 0 ? ' · peak below horizon; only part of this eclipse is visible' : ''}`; events.append(p);
              }
            };
            worker.postMessage({lat:place.lat, lon:place.lon, start:new Date().toISOString()});
          } catch (error) { status.textContent = `Eclipse calculation unavailable: ${error.message}`; }
        };
        results.append(button);
      }
    } catch (error) { if (ticket === version) status.textContent = `Could not search places. ${error.name === 'AbortError' ? 'Request timed out; retry.' : error.message}`; }
  });
  return () => {
    if(worker || controller){
      version++;controller?.abort();worker?.terminate();worker=null;controller=null;
      if(status.textContent.includes('Calculating')||status.textContent.includes('Finding places'))status.textContent='Search paused. Search again to resume.';
    }
  };
}
