import { Astronomy, AU, MOON_RADIUS, rayEllipsoid, geographical, unit } from '../orrery-lab/src/atlas-cosmogram/previews/orrery-sky-eclipse/physics.mjs';

export const WINDOW_MINUTES = 1440;
const J2000 = 2451545;
const degrees = 180 / Math.PI;
const minuteUTC = new Intl.DateTimeFormat('en-GB', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC'
});
const deviceTime = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium', timeStyle: 'short'
});
const utc = time => minuteUTC.format(time.date) + ' UTC';
const timestamp = time => utc(time) + ' · ' + deviceTime.format(time.date) + ' device time';
const title = s => s[0].toUpperCase() + s.slice(1);

export function findSupermoons(start, end) {
  const result = [];
  for (let full = Astronomy.SearchMoonPhase(180, start, 35); +full.date < +end;
    full = Astronomy.SearchMoonPhase(180, full.AddDays(1), 35)) {
    const apses = [];
    for (let a = Astronomy.SearchLunarApsis(full.AddDays(-33)); a.time.ut < full.ut + 34; a = Astronomy.NextLunarApsis(a)) {
      apses.push(a);
    }
    const perigee = apses.filter(a => a.kind === Astronomy.ApsisKind.Pericenter)
      .sort((a, b) => Math.abs(a.time.ut - full.ut) - Math.abs(b.time.ut - full.ut))[0];
    const before = full.ut < perigee.time.ut;
    const far = apses.filter(a => a.kind === Astronomy.ApsisKind.Apocenter &&
      (before ? a.time.ut < perigee.time.ut : a.time.ut > perigee.time.ut));
    const apogee = before ? far.at(-1) : far[0];
    // Within the closest 10% of the distance range for this side of perigee.
    const distance = Astronomy.GeoMoon(full).Length() * AU;
    if (distance > perigee.dist_km + 0.1 * (apogee.dist_km - perigee.dist_km)) continue;
    const lunar = Astronomy.SearchLunarEclipse(full.AddDays(-1));
    result.push({ full, jd: full.ut + J2000, perigee, distance,
      eclipse: Math.abs(lunar.peak.ut - full.ut) < 1 ? lunar : null });
  }
  return result;
}

export function submoon(state) {
  return geographical(rayEllipsoid(state.moon, unit(state.moon).map(n => -n)), state);
}

export function localSky(time, site) {
  const obs = new Astronomy.Observer(site.lat, site.lon, 0);
  const moon = Astronomy.Equator('Moon', time, obs, true, true);
  const sun = Astronomy.Equator('Sun', time, obs, true, true);
  return {
    moon: Astronomy.Horizon(time, obs, moon.ra, moon.dec),
    sun: Astronomy.Horizon(time, obs, sun.ra, sun.dec),
    diameter: 2 * Math.asin(MOON_RADIUS / (moon.dist * AU)) * degrees
  };
}

function viewingTimes(event, site) {
  const start = event.full.AddDays(-1);
  const end = event.full.AddDays(1);
  const obs = new Astronomy.Observer(site.lat, site.lon, 0);
  const crossings = [1, -1].flatMap(direction => {
    const times = [];
    for (let cursor = start; cursor.ut < end.ut;) {
      const time = Astronomy.SearchRiseSet('Moon', obs, direction, cursor, end.ut - cursor.ut);
      if (!time || time.ut > end.ut) break;
      times.push({ time, label: direction === 1 ? 'Moonrise' : 'Moonset' });
      cursor = time.AddDays(1 / 1440);
    }
    return times;
  });
  crossings.sort((a, b) => a.time.ut - b.time.ut);
  let best;
  for (let i = 0; i <= 288; i++) {
    const time = start.AddDays(i / 144);
    const { moon, sun } = localSky(time, site);
    if (sun.altitude <= -6 && moon.altitude > 0 && (!best || moon.altitude > best.alt)) {
      best = { time, alt: moon.altitude };
    }
  }
  return { crossings, best };
}

function drawHorizon(canvas, sky, zoom, eclipsed) {
  const ctx = canvas.getContext('2d');
  const { width: w, height: h } = canvas;
  const { moon, sun, diameter } = sky;
  const field = zoom ? 12 : 108;
  const scale = h / field;
  const center = zoom ? Math.max(0, moon.altitude) : 39;
  const y = alt => h / 2 - (alt - center) * scale;
  ctx.fillStyle = sun.altitude > 0 ? '#385779' : sun.altitude > -6 ? '#342b4b' : '#10152a';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#292638';
  ctx.fillRect(0, y(0), w, h);
  ctx.font = '19px system-ui';
  for (let alt = 0; alt <= 90; alt += zoom ? 2 : 15) {
    if (y(alt) < 12 || y(alt) > h - 8) continue;
    ctx.strokeStyle = alt === 0 ? '#e7c88d' : '#85819b';
    ctx.beginPath();
    ctx.moveTo(0, y(alt));
    ctx.lineTo(w, y(alt));
    ctx.stroke();
    ctx.fillStyle = '#efe9fa';
    ctx.fillText(alt === 0 ? 'Horizon' : alt + '°', 12, y(alt) - 5);
  }
  if (moon.altitude > 0) {
    // The ring locates the small apparent disk at wide field.
    ctx.beginPath();
    ctx.arc(w / 2, y(moon.altitude), Math.max(1, diameter * scale / 2), 0, Math.PI * 2);
    ctx.fillStyle = eclipsed ? '#baa99b' : '#fff4da';
    ctx.fill();
    if (!zoom) {
      ctx.beginPath();
      ctx.arc(w / 2, y(moon.altitude), 9, 0, Math.PI * 2);
      ctx.strokeStyle = '#fff4da';
      ctx.stroke();
    }
  } else {
    ctx.fillStyle = '#fff4da';
    ctx.textAlign = 'center';
    ctx.fillText('Moon below the horizon', w / 2, h - 16);
    ctx.textAlign = 'start';
  }
}

export function mountSupermoon(panel, actions) {
  const el = id => panel.querySelector('#sm-' + id);
  const year = el('year'), list = el('event');
  const detail = el('detail'), lat = el('lat'), lon = el('lon');
  let events = [], event = null, site = null, zoom = false, lastFrame = 0;
  function showCatalog() {
    if (!year.checkValidity() || !year.value) return;
    events = findSupermoons(new Date(Date.UTC(+year.value, 0, 1)), new Date(Date.UTC(+year.value + 1, 0, 1)));
    list.replaceChildren(new Option('Choose a supermoon', ''));
    events.forEach((e, i) => list.add(new Option(utc(e.full) + (e.eclipse ? ' · ' + e.eclipse.kind + ' eclipse' : ''), i)));
    list.disabled = !events.length;
    if (!events.length) el('catalog-status').textContent = 'No full Moons met this distance threshold this year.';
    else el('catalog-status').textContent = '';
  }
  function addTime(label, time) {
    const button = document.createElement('button');
    button.className = 'ghost';
    button.type = 'button';
    button.textContent = label + ' · ' + utc(time);
    button.onclick = () => actions.seek(time.ut + J2000);
    el('times').append(button);
  }
  function refreshTimes() {
    el('times').replaceChildren();
    if (!site || !event) return;
    const { crossings, best } = viewingTimes(event, site);
    if (best) addTime('Highest in dark sky ≈ ' + Math.round(best.alt) + '°', best.time);
    for (const { label, time } of crossings) addTime(label, time);
    el('window').textContent = best ? 'Viewing times within 24 hours either side of full Moon.'
      : 'No above-horizon Moon with the Sun 6° below the horizon in this window.';
  }
  function select(next) {
    event = next;
    lastFrame = 0;
    const eclipse = next.eclipse;
    detail.textContent = 'Full Moon ' + timestamp(next.full) + ' · ' +
      Math.round(next.distance).toLocaleString() + ' km from Earth’s center. ' +
      (eclipse ? title(eclipse.kind) + ' lunar eclipse peaks ' + timestamp(eclipse.peak) + '.'
        : 'No lunar eclipse at this full Moon.');
    el('eclipse').hidden = !eclipse;
    el('tools').hidden = false;
    refreshTimes();
    actions.choose(next);
  }
  function setSite(point) {
    site = point;
    lat.value = point.lat.toFixed(4);
    lon.value = point.lon.toFixed(4);
    el('surface').disabled = false;
    el('site').textContent = 'Observer ' + Math.abs(point.lat).toFixed(2) + '° ' + (point.lat < 0 ? 'S' : 'N') +
      ', ' + Math.abs(point.lon).toFixed(2) + '° ' + (point.lon < 0 ? 'W' : 'E');
    refreshTimes();
    actions.frame(point);
    lastFrame = 0;
    actions.redraw();
  }
  panel.addEventListener('toggle', () => {
    if (!panel.open || year.value) return;
    year.value = new Date().getUTCFullYear();
    showCatalog();
  });
  year.addEventListener('change', showCatalog);
  list.onchange = () => {
    if (list.value !== '') select(events[Number(list.value)]);
  };
  el('next').onclick = () => {
    const now = new Date();
    const candidates = findSupermoons(now, new Date(Date.UTC(now.getUTCFullYear() + 2, 0, 1)));
    if (!candidates.length) return;
    year.value = candidates[0].full.date.getUTCFullYear();
    showCatalog();
    list.value = events.findIndex(e => Math.abs(e.jd - candidates[0].jd) < 1 / 86400);
    select(candidates[0]);
  };
  el('form').onsubmit = e => {
    e.preventDefault();
    setSite({ lat: lat.valueAsNumber, lon: lon.valueAsNumber });
  };
  el('best').onclick = () => {
    const point = actions.best();
    if (point) setSite(point);
  };
  el('bronx').onclick = () => setSite({ lat: 40.8448, lon: -73.8648 });
  el('eclipse').onclick = () => actions.seek(event.eclipse.peak.ut + J2000);
  const dialog = el('dialog');
  el('surface').onclick = () => {
    dialog.showModal();
    lastFrame = 0;
    actions.redraw();
  };
  el('zoom').onclick = () => {
    zoom = !zoom;
    el('zoom').textContent = zoom ? 'Wide view' : 'Zoom in';
    lastFrame = 0;
    actions.redraw();
  };
  el('pov-back').onclick = () => actions.step(-30);
  el('pov-forward').onclick = () => actions.step(30);
  return {
    setSite,
    snapshot(){return event ? {jd:event.jd,site} : null;},
    restore(saved){
      if(!Number.isFinite(saved?.jd))return;
      year.value=String(new Date((saved.jd-2440587.5)*86400000).getUTCFullYear());
      showCatalog();
      const index=events.findIndex(next=>Math.abs(next.jd-saved.jd)<1e-5);
      if(index<0)return;
      list.value=String(index);
      select(events[index]);
      if(Number.isFinite(saved.site?.lat)&&Math.abs(saved.site.lat)<=90 &&
        Number.isFinite(saved.site?.lon)&&Math.abs(saved.site.lon)<=180) setSite(saved.site);
    },
    reset() {
      event = null;
      list.value = '';
      detail.textContent = '';
      el('tools').hidden = true;
      if (dialog.open) dialog.close();
    },
    update(state) {
      if (!event || (lastFrame && performance.now() - lastFrame < 90)) return;
      lastFrame = performance.now();
      const best = submoon(state);
      const inWindow = Math.abs(state.jd - event.jd) <= 1.00001;
      el('overhead').textContent = (inWindow ? '' : 'Outside the ±24-hour visibility window. ') + 'Moon overhead near ' + Math.abs(best.lat).toFixed(1) + '° ' + (best.lat < 0 ? 'S' : 'N') +
        ', ' + Math.abs(best.lon).toFixed(1) + '° ' + (best.lon < 0 ? 'W' : 'E') + '.';
      if (!site) return;
      const sky = localSky(state.time, site);
      const { moon, sun } = sky;
      const azimuth = Math.round(moon.azimuth) % 360;
      const compass = ['N','NE','E','SE','S','SW','W','NW'][Math.round(moon.azimuth / 45) % 8];
      const eclipsed = event.eclipse && Math.abs(state.time.ut - event.eclipse.peak.ut) <= event.eclipse.sd_penum / 1440;
      const summary = (moon.altitude > 0 ? 'Above' : 'Below') + ' horizon · elevation ' +
        moon.altitude.toFixed(1) + '° · azimuth ' + azimuth + '° ' + compass + ' · Moon width ' +
        (sky.diameter * 60).toFixed(1) + '′ · ' + (sun.altitude <= -6 ? 'Dark sky' : sun.altitude <= 0 ? 'Twilight' : 'Daylight') +
        (eclipsed && moon.altitude > 0 ? ' · Lunar eclipse in progress' : '');
      el('angles').textContent = summary;
      if (dialog.open) {
        el('pov-status').textContent = timestamp(state.time) + ' · ' + summary;
        drawHorizon(el('horizon'), sky, zoom, eclipsed);
      }
    }
  };
}
