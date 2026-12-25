// Pure logic: no DOM, no storage. Covered by tests/lib.test.js.

export const CATEGORIES = ['vertical', 'short', 'medium', 'long', 'ultra'];
/** One-tap area: the Basque Country and Navarre, which share a federation circuit. */
export const BASQUE = 'basque';
const BASQUE_REGIONS = ['Euskadi', 'Navarra'];
const DAY = 86400000;

/** Category of one distance, or null when its length has not been published. */
export function categoryOf(d) {
  if (d.vertical) return 'vertical';
  if (typeof d.km !== 'number') return null;
  if (d.km < 21) return 'short';
  if (d.km < 42) return 'medium';
  if (d.km < 80) return 'long';
  return 'ultra';
}

export function categoriesOf(race) {
  const found = new Set(race.distances.map(categoryOf));
  return CATEGORIES.filter((c) => found.has(c));
}

export const fold = (s) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

/** Calendar date of a Date object in the viewer's own time zone. */
export function localISO(date) {
  const p = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`;
}

export const toUTC = (iso) => Date.parse(`${iso}T00:00:00Z`);
export const daysBetween = (a, b) => Math.round((toUTC(b) - toUTC(a)) / DAY);
export const addDays = (iso, n) => new Date(toUTC(iso) + n * DAY).toISOString().slice(0, 10);

export function kmBetween(a, b) {
  const rad = Math.PI / 180;
  const h =
    Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lon - a.lon) * rad) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

/**
 * filters: { q, cats:Set, region, month:'01'..'12', radius:km, sort:'date'|'near' }
 * Races that have finished are never returned.
 */
export function filterRaces(races, filters, today, me = null) {
  const words = fold(filters.q || '').split(/\s+/).filter(Boolean);
  const cats = filters.cats || new Set();
  const out = races.filter((r) => {
    if (r.end < today) return false;
    if (filters.region === BASQUE ? !BASQUE_REGIONS.includes(r.region) : filters.region && r.region !== filters.region) return false;
    if (filters.month && (r.start.slice(5, 7) > filters.month || r.end.slice(5, 7) < filters.month)) return false;
    if (cats.size && !categoriesOf(r).some((c) => cats.has(c))) return false;
    if (me && filters.radius && kmBetween(me, r) > filters.radius) return false;
    if (words.length) {
      const text = fold([r.name, r.town, r.province, r.region].join(' '));
      if (!words.every((w) => text.includes(w))) return false;
    }
    return true;
  });
  const byDate = (a, b) => a.start.localeCompare(b.start) || a.name.localeCompare(b.name);
  if (filters.sort === 'near' && me) return out.sort((a, b) => kmBetween(me, a) - kmBetween(me, b) || byDate(a, b));
  return out.sort(byDate);
}

/** Season entries in date order, with the days of recovery since the previous race. */
export function buildSeason(races, picks) {
  const list = races
    .filter((r) => Object.hasOwn(picks, r.id))
    .sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end));
  return list.map((race, i) => ({
    race,
    distance: race.distances[picks[race.id]] ?? null,
    gap: i ? daysBetween(list[i - 1].end, race.start) : null,
  }));
}

export function seasonTotals(entries) {
  const sum = (k) => entries.reduce((n, e) => n + (e.distance?.[k] || 0), 0);
  return { races: entries.length, km: Math.round(sum('km') * 10) / 10, up: sum('up') };
}

const icsText = (s) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

/** RFC 5545: lines are at most 75 octets, continued with a leading space. */
function foldLine(line) {
  const enc = new TextEncoder();
  let out = '';
  let size = 0;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    if (size + n > 74) {
      out += '\r\n ';
      size = 1;
    }
    out += ch;
    size += n;
  }
  return out;
}

export function toICS(entries, stamp = new Date()) {
  const day = (iso) => iso.replaceAll('-', '');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//U-Finder//Races//ES', 'CALSCALE:GREGORIAN'];
  for (const { race, distance } of entries) {
    lines.push(
      'BEGIN:VEVENT',
      `UID:${race.id}-${race.start.slice(0, 4)}@u-finder`,
      `DTSTAMP:${stamp.toISOString().replace(/[-:]|\.\d+/g, '')}`,
      `DTSTART;VALUE=DATE:${day(race.start)}`,
      `DTEND;VALUE=DATE:${day(addDays(race.end, 1))}`,
      `SUMMARY:${icsText(distance ? `${race.name} (${distance.name})` : race.name)}`,
      `LOCATION:${icsText([...new Set([race.town, race.province])].join(', '))}`,
      `URL:${race.url}`,
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return lines.map(foldLine).join('\r\n') + '\r\n';
}

/** Shared seasons travel in the URL as "race-id.1,other-race" (number = chosen distance). */
export const encodeSeason = (picks) =>
  Object.entries(picks).map(([id, i]) => (Number.isInteger(i) ? `${id}.${i}` : id)).join(',');

export function decodeSeason(text, races) {
  const byId = new Map(races.map((r) => [r.id, r]));
  const picks = {};
  for (const part of (text || '').split(',')) {
    const [id, i] = part.split('.');
    const race = byId.get(id);
    if (race) picks[id] = /^\d+$/.test(i ?? '') && race.distances[+i] ? +i : null;
  }
  return picks;
}
