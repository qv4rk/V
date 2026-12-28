import { Astronomy } from '../orrery-lab/src/atlas-cosmogram/previews/orrery-sky-eclipse/physics.mjs';
export function nextLocalEclipses(lat, lon, startISO, years = 100) {
  if (!Number.isFinite(lat) || Math.abs(lat) > 90 || !Number.isFinite(lon) || Math.abs(lon) > 180) throw new Error('Invalid coordinates');
  const start = new Date(startISO);
  if (!Number.isFinite(+start) || years < 1 || years > 200) throw new Error('Invalid search interval');
  const end = new Date(+start); end.setUTCFullYear(end.getUTCFullYear() + years);
  const observer = new Astronomy.Observer(lat, lon, 0);
  const pack = e => ({ kind: e.kind, peak: e.peak.time.date.toISOString(), jd: e.peak.time.ut + 2451545,
    obscuration: e.obscuration, altitude: e.peak.altitude,
    begin: e.partial_begin.time.date.toISOString(), end: e.partial_end.time.date.toISOString(),
    duration: e.total_begin && e.total_end ? (e.total_end.time.ut - e.total_begin.time.ut) * 86400 : null });
  let next = null, total = null;
  let e = Astronomy.SearchLocalSolarEclipse(start, observer);
  for (let i = 0; i < 600 && +e.peak.time.date <= +end; i++) {
    if (!next) next = pack(e);
    if (e.kind === 'total' && e.total_begin && Math.max(e.total_begin.altitude, e.peak.altitude, e.total_end.altitude) > 0) { total = pack(e); break; }
    e = Astronomy.NextLocalSolarEclipse(e.peak.time, observer);
  }
  return { next, total, until: end.toISOString() };
}
