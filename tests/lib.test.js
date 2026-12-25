import test from 'node:test';
import assert from 'node:assert/strict';
import * as lib from '../js/lib.js';

const race = (o) => ({ id: 'a', name: 'Añón Trail', start: '2027-05-01', end: '2027-05-02', town: 'Añón', province: 'Zaragoza', region: 'Aragón', lat: 41, lon: -1, url: 'https://x.es/', distances: [{ name: 'L', km: 42, up: 2000 }, { name: 'S', km: 10 }], ...o });
const ids = (rs) => rs.map((r) => r.id);

test('distance categories split at 21, 42 and 80 km', () => {
  const at = (km) => lib.categoryOf({ km });
  assert.deepEqual([20.9, 21, 41.9, 42, 79.9, 80].map(at), ['short', 'medium', 'medium', 'long', 'long', 'ultra']);
  assert.equal(lib.categoryOf({ km: 5, vertical: true }), 'vertical');
  assert.equal(lib.categoryOf({ name: '?' }), null);
});

test('finished races disappear, a race still under way stays', () => {
  assert.equal(lib.filterRaces([race()], {}, '2027-05-02').length, 1);
  assert.equal(lib.filterRaces([race()], {}, '2027-05-03').length, 0);
});

test('search ignores accents and word order', () => {
  for (const q of ['anon', 'zaragoza trail', 'ARAGON']) assert.equal(lib.filterRaces([race()], { q }, '2027-01-01').length, 1, q);
  assert.equal(lib.filterRaces([race()], { q: 'lugo' }, '2027-01-01').length, 0);
});

test('filters combine, and a race over two months matches both', () => {
  const rs = [race({ id: 'x', start: '2027-04-30' }), race({ id: 'y', region: 'Madrid' })];
  const run = (f) => ids(lib.filterRaces(rs, f, '2027-01-01'));
  assert.deepEqual(run({ month: '04' }), ['x']);
  assert.deepEqual(run({ month: '05' }), ['x', 'y']);
  assert.deepEqual(run({ month: '05', region: 'Madrid' }), ['y']);
  assert.deepEqual(run({ cats: new Set(['ultra']) }), []);
  assert.deepEqual(run({ cats: new Set(['ultra', 'short']) }), ['x', 'y']);
});

test('the Basque area covers Euskadi and Navarra only', () => {
  const rs = ['Euskadi', 'Navarra', 'La Rioja'].map((region) => race({ id: region, region }));
  assert.deepEqual(ids(lib.filterRaces(rs, { region: lib.BASQUE }, '2027-01-01')).sort(), ['Euskadi', 'Navarra']);
});

test('near me sorts by distance and respects the radius', () => {
  const me = { lat: 43.26, lon: -2.93 };
  const rs = [race({ id: 'madrid', lat: 40.4168, lon: -3.7038 }), race({ id: 'donostia', lat: 43.32, lon: -1.98 })];
  assert.deepEqual(ids(lib.filterRaces(rs, { sort: 'near' }, '2027-01-01', me)), ['donostia', 'madrid']);
  assert.deepEqual(ids(lib.filterRaces(rs, { radius: 100 }, '2027-01-01', me)), ['donostia']);
  assert.ok(Math.abs(lib.kmBetween(me, rs[0]) - 323) < 5);
});

test('season is in date order with rest days across the clock change', () => {
  const rs = [race({ id: 'b', start: '2027-04-03', end: '2027-04-03' }), race({ id: 'a', start: '2027-03-20', end: '2027-03-21' })];
  const s = lib.buildSeason(rs, { a: 0, b: null });
  assert.deepEqual(s.map((e) => [e.race.id, e.gap]), [['a', null], ['b', 13]]);
  assert.deepEqual(lib.seasonTotals(s), { races: 2, km: 42, up: 2000 });
});

test('calendar export: exclusive end date, escaping, folded lines', () => {
  const ics = lib.toICS([{ race: race({ name: 'Uno, dos; tres'.repeat(8) }), distance: null }], new Date('2026-12-25T10:00:00Z'));
  assert.match(ics, /DTSTART;VALUE=DATE:20270501\r\nDTEND;VALUE=DATE:20270503\r\n/);
  assert.match(ics, /DTSTAMP:20261225T100000Z/);
  assert.match(ics, /Uno\\, dos\\; tres/);
  for (const l of ics.split('\r\n')) assert.ok(Buffer.byteLength(l) <= 75, l);
});

test('shared seasons survive a round trip and ignore bad input', () => {
  const rs = [race({ id: 'a-b' }), race({ id: 'c' })];
  const picks = { 'a-b': 1, c: null };
  assert.deepEqual(lib.decodeSeason(lib.encodeSeason(picks), rs), picks);
  assert.deepEqual(lib.decodeSeason('nope,c.99,<img>', rs), { c: null });
  assert.deepEqual(lib.decodeSeason('', rs), {});
});
