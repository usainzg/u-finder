import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { strings } from '../js/i18n.js';

const races = JSON.parse(readFileSync(new URL('../data/races.json', import.meta.url)));
const isDate = (s) => /^\d{4}-\d\d-\d\d$/.test(s) && new Date(`${s}T00:00:00Z`).toISOString().startsWith(s);

test('race ids are unique and safe in links', () => {
  assert.equal(new Set(races.map((r) => r.id)).size, races.length);
  for (const r of races) assert.match(r.id, /^[a-z0-9-]+$/);
});

for (const r of races) {
  test(`${r.id} is complete`, () => {
    for (const k of ['name', 'town', 'province', 'region']) assert.ok(r[k]?.trim(), k);
    for (const k of ['start', 'end', 'checked']) assert.ok(isDate(r[k]), k);
    assert.ok(r.end >= r.start);
    for (const k of ['url', 'source']) assert.equal(new URL(r[k]).protocol, 'https:');
    assert.ok(r.lat > 27 && r.lat < 44 && r.lon > -18.5 && r.lon < 4.5, 'inside Spain or Andorra');
    for (const d of r.distances) {
      assert.ok(d.name);
      if (d.km !== undefined) assert.ok(d.km > 0 && d.km <= 400);
      if (d.up !== undefined) assert.ok(d.up > 0 && d.up / d.km < 500, 'plausible climb');
      assert.ok(d.km || d.vertical, 'only verticals may omit the distance');
    }
  });
}

test('both languages have the same texts', () => {
  assert.deepEqual(Object.keys(strings.en).sort(), Object.keys(strings.es).sort());
});
