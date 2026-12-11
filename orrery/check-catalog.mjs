import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseCatalog, selectEvents, eventLabel } from './eclipse-catalog.mjs';
const events = parseCatalog(JSON.parse(readFileSync(new URL('../data/eclipses.json', import.meta.url))));
assert.equal(events.length, 23992);
assert(events.every((e, i) => !i || e.jd >= events[i - 1].jd));
const april = selectEvents(events, '2024', 'S', 'total');
assert.equal(april.length, 1);
assert(april[0].iso.startsWith('2024-04-08'));
assert(Math.abs(april[0].jd - 2460409.262) < 0.01);
for (const [iso, year, jd] of [['0000-01-01T12:00:00Z', 0, 1721060], ['0099-01-01T12:00:00Z', 99, 1757220], ['2000-01-01T12:00:00Z', 2000, 2451545]]) {
 const [e] = parseCatalog([['S', 'partial', iso, null, null]]);
 assert.equal(e.year, year); assert.equal(e.jd, jd);
}
assert(eventLabel(events[0]).startsWith('2002 BCE'));
assert.equal(selectEvents(events, '', '', '').length, 23992);
assert.equal(selectEvents(events, '9999', '', '').length, 0);
assert(selectEvents(events, '0', '', '').every(e => e.year === 0));
console.log('PASS: all 23,992 rows, chronological order, 2024 totality, BCE/year 0/year 99, J2000, filters and empty results');
