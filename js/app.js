import {
  CATEGORIES, BASQUE, categoryOf, categoriesOf, filterRaces, buildSeason, seasonTotals, toICS,
  encodeSeason, decodeSeason, localISO, daysBetween, kmBetween, toUTC,
} from './lib.js';
import { strings } from './i18n.js';

const REPO = 'https://github.com/usainzg/u-finder';
const $ = (id) => document.getElementById(id);

/* ---------- small DOM helper: text is always text, never markup ---------- */
const SVG = 'http://www.w3.org/2000/svg';
function h(tag, props = {}, ...kids) {
  const svg = tag === 'svg' || tag === 'path';
  const el = svg ? document.createElementNS(SVG, tag) : document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat().filter((k) => k != null && k !== false));
  return el;
}

/* ---------- saved state ---------- */
const store = {
  get(key, fallback) {
    try { return JSON.parse(localStorage.getItem(`u-finder.${key}`)) ?? fallback; } catch { return fallback; }
  },
  set(key, value) {
    try { localStorage.setItem(`u-finder.${key}`, JSON.stringify(value)); return true; } catch { return false; }
  },
};

const today = () => localISO(new Date());
let races = [];
let lang = store.get('lang', (navigator.language || 'es').startsWith('es') || /^(ca|eu|gl)/.test(navigator.language) ? 'es' : 'en');
if (!strings[lang]) lang = 'es';
let t = strings[lang];
const savedPicks = store.get('season', {});
let picks = savedPicks && typeof savedPicks === 'object' && !Array.isArray(savedPicks) ? savedPicks : {};
let me = null;
// The area is remembered between visits; every other filter starts empty.
const filters = { q: '', cats: new Set(), region: String(store.get('region', '')), month: '', radius: 0, sort: 'date' };

/* ---------- formatting ---------- */
const locale = () => (lang === 'es' ? 'es-ES' : 'en-GB');
const fmt = (iso, opts) => new Intl.DateTimeFormat(locale(), { ...opts, timeZone: 'UTC' }).format(toUTC(iso));
const num = (n) => new Intl.NumberFormat(locale(), { maximumFractionDigits: 1, useGrouping: 'always' }).format(n);
const place = (r) => [...new Set([r.town, r.province])].join(' · ');
function dateRange(r) {
  const full = { day: 'numeric', month: 'long', year: 'numeric' };
  if (r.start === r.end) return fmt(r.start, { weekday: 'long', ...full });
  return new Intl.DateTimeFormat(locale(), { ...full, timeZone: 'UTC' }).formatRange(toUTC(r.start), toUTC(r.end));
}
function countdown(r) {
  const n = daysBetween(today(), r.start);
  if (r.end < today()) return t.past;
  if (n < 0) return t.now;
  return n === 0 ? t.today : n === 1 ? t.tomorrow : t.inDays(n);
}
const mark = (cat) => h('span', { class: 'mark', 'data-c': cat, 'aria-hidden': 'true' });

let toastTimer;
function toast(text) {
  $('toast').textContent = text;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('toast').textContent = ''; }, 3500);
}

/* ---------- season ---------- */
function setPicks(next) {
  picks = next;
  if (!store.set('season', picks)) toast(t.storeFail);
  updateBadge();
}
function toggle(id) {
  const next = { ...picks };
  if (Object.hasOwn(next, id)) delete next[id];
  else next[id] = races.find((r) => r.id === id).distances.length === 1 ? 0 : null;
  setPicks(next);
}
function updateBadge() {
  const n = races.filter((r) => Object.hasOwn(picks, r.id)).length;
  $('badge').textContent = n;
  $('badge').hidden = !n;
}
function heart(r, after) {
  const button = h('button', { class: 'heart', type: 'button', onclick: () => { toggle(r.id); sync(); after?.(); } },
    h('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, h('path', { d: 'M12 20.5S3.5 15.4 3.5 9.2A4.7 4.7 0 0 1 12 6.4a4.7 4.7 0 0 1 8.5 2.8c0 6.2-8.5 11.3-8.5 11.3z' })));
  const sync = () => {
    const on = Object.hasOwn(picks, r.id);
    button.setAttribute('aria-pressed', on);
    button.setAttribute('aria-label', `${t.save}: ${r.name}`);
    button.title = on ? t.remove : t.save;
  };
  sync();
  return button;
}

/* ---------- race list ---------- */
function distanceChips(r) {
  if (!r.distances.length) return h('p', { class: 'tbc' }, t.tbc);
  return h('ul', { class: 'dists' }, r.distances.map((d) =>
    h('li', {}, mark(categoryOf(d)), d.km ? `${num(d.km)} km` : d.name)));
}
function card(r, extra) {
  const days = r.start === r.end ? fmt(r.start, { weekday: 'short' }) : `– ${fmt(r.end, { day: 'numeric', month: 'short' })}`;
  const where = [place(r), me && filters.sort === 'near' ? t.away(num(Math.round(kmBetween(me, r)))) : null].filter(Boolean).join(' · ');
  return h('li', { class: 'race' },
    h('div', { class: 'day' }, fmt(r.start, { day: 'numeric' }), h('small', {}, days)),
    h('div', {}, h('h3', {}, h('a', { href: `#/r/${r.id}` }, r.name)), h('p', { class: 'where' }, where), extra ?? distanceChips(r)),
    heart(r, () => { if (view === 'season') renderSeason(); }));
}
const monthName = (iso) => fmt(iso, { month: 'long', year: 'numeric' });
const activeFilters = () => filters.q.trim() || filters.cats.size || filters.region || filters.month || me;

function renderList() {
  const found = filterRaces(races, filters, today(), me);
  $('count').textContent = t.count(found.length);
  $('clear').hidden = !activeFilters();
  const out = [];
  if (!found.length) {
    out.push(h('div', { class: 'empty' }, h('h2', {}, t.none), h('p', {}, t.noneHint), h('button', { class: 'btn main', type: 'button', onclick: clearFilters }, t.clear)));
  } else if (filters.sort === 'near') {
    // Sorted by proximity: the month is no longer a heading, so each card carries it.
    out.push(h('ul', { class: 'races' }, found.map((r) => {
      const item = card(r);
      item.querySelector('.day small').textContent = fmt(r.start, { month: 'short' });
      return item;
    })));
  } else {
    let key = '';
    let ul;
    for (const r of found) {
      if (r.start.slice(0, 7) !== key) {
        key = r.start.slice(0, 7);
        ul = h('ul', { class: 'races' });
        out.push(h('h2', { class: 'month' }, monthName(r.start)), ul);
      }
      ul.append(card(r));
    }
  }
  $('list').replaceChildren(...out);
  renderMap(found);
}

/* ---------- map ---------- */
let map;
let pins;
let shown = [];
function renderMap(found) {
  shown = found;
  if (!window.L) { $('map').textContent = t.mapFail; return; }
  if (!$('mapwrap').offsetWidth) return; // hidden: drawn when the view opens
  const L = window.L;
  if (!map) {
    map = L.map('map', { zoomControl: false, minZoom: 4, maxZoom: 17 }).setView([40.2, -3.6], 6);
    L.control.zoom({ position: 'topright' }).addTo(map);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(map);
    pins = L.layerGroup().addTo(map);
  }
  map.invalidateSize();
  pins.clearLayers();
  const places = Map.groupBy(found, (r) => `${r.lat},${r.lon}`);
  for (const group of places.values()) {
    const cat = categoriesOf(group[0]).at(-1);
    const label = group.length > 1 ? t.more(group.length) : group[0].name;
    const box = h('div', { class: 'pin' }, h('b', { 'data-c': cat, class: group.length > 1 ? 'n' : null }, group.length > 1 ? String(group.length) : ''));
    const popup = h('div', {}, group.map((r) => h('a', { class: 'pop', href: `#/r/${r.id}` },
      h('b', {}, r.name), h('span', {}, `${dateRange(r)} · ${r.town}`))));
    L.marker([group[0].lat, group[0].lon], { icon: L.divIcon({ html: box, className: '', iconSize: [30, 22] }), title: label, alt: label })
      .bindPopup(popup, { minWidth: 210 }).addTo(pins);
  }
  if (me) L.marker([me.lat, me.lon], { icon: L.divIcon({ className: 'me', iconSize: [18, 18] }), interactive: false }).addTo(pins);
  const points = found.map((r) => [r.lat, r.lon]);
  if (me) points.push([me.lat, me.lon]);
  if (!points.length) return;
  const fit = (list) => map.fitBounds(list, { padding: [30, 30], maxZoom: 10, animate: false });
  fit(points);
  // On a phone, the Canaries and the mainland together leave every pin on top of the next.
  const mainland = points.filter(([lat]) => lat > 35);
  if (map.getZoom() < 5 && mainland.length) fit(mainland);
}

/* ---------- filters ---------- */
function option(value, text, selected) { return h('option', { value, selected: selected || null }, text); }
function renderFilters() {
  $('q').placeholder = t.search;
  $('q').setAttribute('aria-label', t.search);
  $('cats').setAttribute('aria-label', t.distance);
  $('cats').replaceChildren(...CATEGORIES.map((c) => h('button', {
    type: 'button', 'aria-pressed': String(filters.cats.has(c)),
    onclick: (e) => {
      if (!filters.cats.delete(c)) filters.cats.add(c);
      e.currentTarget.setAttribute('aria-pressed', filters.cats.has(c));
      renderList();
    },
  }, mark(c), t[c], h('small', {}, t[`${c}H`]))));

  const upcoming = races.filter((r) => r.end >= today());
  const regions = [...new Set(upcoming.map((r) => r.region))].sort((a, b) => a.localeCompare(b, 'es'));
  $('region').setAttribute('aria-label', t.region);
  if (filters.region !== BASQUE && !regions.includes(filters.region)) filters.region = '';
  $('region').replaceChildren(option('', t.anyRegion), option(BASQUE, t.basque, filters.region === BASQUE), ...regions.map((r) => option(r, r, r === filters.region)));
  $('basque').textContent = t.basque;
  $('basque').setAttribute('aria-pressed', String(filters.region === BASQUE));
  const months = [...new Set(upcoming.flatMap((r) => [r.start.slice(5, 7), r.end.slice(5, 7)]))].sort();
  $('month').setAttribute('aria-label', t.month);
  $('month').replaceChildren(option('', t.anyMonth), ...months.map((m) => {
    const name = fmt(`2027-${m}-01`, { month: 'long' });
    return option(m, name[0].toUpperCase() + name.slice(1), m === filters.month);
  }));
  $('near').textContent = me ? t.nearOff : t.near;
  $('near').setAttribute('aria-pressed', String(!!me));
  $('radius').hidden = !me;
  $('radius').setAttribute('aria-label', t.radius);
  $('radius').replaceChildren(option('0', t.anyRadius), ...[50, 100, 200, 400].map((k) => option(k, t.within(k), k === filters.radius)));
  $('clear').textContent = t.clear;
}
function setRegion(region) {
  filters.region = region;
  store.set('region', region);
  renderFilters();
  renderList();
}
function clearFilters() {
  store.set('region', '');
  Object.assign(filters, { q: '', cats: new Set(), region: '', month: '', radius: 0, sort: 'date' });
  me = null;
  $('q').value = '';
  renderFilters();
  renderList();
}
function locate() {
  if (me) {
    me = null;
    Object.assign(filters, { radius: 0, sort: 'date' });
    renderFilters();
    renderList();
    return;
  }
  if (!navigator.geolocation) { toast(t.geoFail); return; }
  $('near').disabled = true;
  navigator.geolocation.getCurrentPosition((pos) => {
    // The position stays in this page: it is not stored or sent anywhere.
    me = { lat: pos.coords.latitude, lon: pos.coords.longitude };
    filters.sort = 'near';
    $('near').disabled = false;
    renderFilters();
    renderList();
  }, () => { $('near').disabled = false; toast(t.geoFail); }, { timeout: 10000, maximumAge: 600000 });
}

/* ---------- season view ---------- */
function shareOrCopy(title, url) {
  if (navigator.share && matchMedia('(pointer:coarse)').matches) {
    navigator.share({ title, url }).catch(() => {});
    return;
  }
  navigator.clipboard?.writeText(url).then(() => toast(t.copied), () => prompt(t.share, url)) ?? prompt(t.share, url);
}
function download(name, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/calendar;charset=utf-8' }));
  h('a', { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const appURL = (hash) => `${location.origin}${location.pathname}#${hash}`;

function renderSeason() {
  const shared = sharedText ? decodeSeason(sharedText, races) : null;
  const isShared = shared && Object.keys(shared).length > 0;
  const current = isShared ? shared : picks;
  const entries = buildSeason(races, current);
  const box = $('season');
  if (!entries.length) {
    box.replaceChildren(h('h1', {}, t.tabSeason), h('div', { class: 'empty' }, h('h2', {}, t.seasonEmpty), h('p', {}, t.seasonEmptyHint), h('a', { class: 'btn main', href: '#/' }, t.browse)));
    return;
  }
  const totals = seasonTotals(entries);
  const items = entries.flatMap(({ race, gap }) => {
    let extra;
    if (isShared) {
      const d = race.distances[shared[race.id]];
      extra = d ? h('p', { class: 'dists' }, `${d.name}${d.km ? ` · ${num(d.km)} km` : ''}`) : undefined;
    } else if (race.distances.length > 1) {
      const id = `d-${race.id}`;
      extra = h('select', {
        id, 'aria-label': `${t.pick}: ${race.name}`,
        onchange: (e) => {
          setPicks({ ...picks, [race.id]: e.target.value === '' ? null : +e.target.value });
          renderSeason();
          $(id).focus();
        },
      }, option('', t.pick), race.distances.map((d, i) => option(i, [d.name, d.km && `${num(d.km)} km`, d.up && `+${num(d.up)} m`].filter(Boolean).join(' · '), picks[race.id] === i)));
    }
    const item = card(race, extra);
    item.querySelector('.day small').textContent = fmt(race.start, { month: 'short' });
    if (isShared) item.querySelector('.heart').remove();
    return [gap == null ? null : h('li', { class: gap < 14 ? 'gap tight' : 'gap' }, t.gap(gap)), item];
  });
  const banner = isShared && h('div', { class: 'shared' }, h('h2', {}, t.sharedTitle), h('div', { class: 'actions' },
    h('button', { class: 'btn main', type: 'button', onclick: () => { setPicks({ ...shared, ...picks }); location.hash = '#/season'; } }, t.addShared),
    h('a', { class: 'btn', href: '#/season' }, t.seeMine)));
  box.replaceChildren(...[
    banner, h('h1', {}, t.tabSeason),
    h('ul', { class: 'totals' },
      h('li', {}, h('b', {}, num(totals.races)), t.count(totals.races).replace(/^\d+/, '')),
      totals.km ? h('li', {}, h('b', {}, num(totals.km)), ` ${t.km}`) : null,
      totals.up ? h('li', {}, h('b', {}, num(totals.up)), ` ${t.climb}`) : null),
    h('div', { class: 'actions' },
      h('button', { class: 'btn main', type: 'button', onclick: () => download('u-finder.ics', toICS(entries)) }, t.exportAll),
      h('button', { class: 'btn', type: 'button', onclick: () => shareOrCopy(t.tabSeason, appURL(`/season/${encodeSeason(current)}`)) }, t.shareSeason)),
    h('ol', { class: 'plan' }, items),
  ].filter(Boolean));
}

/* ---------- race detail ---------- */
function ramp(d) {
  if (!d.km || !d.up) return '–';
  const perKm = d.up / d.km;
  const top = 22 - Math.max(1.5, Math.min(22, perKm / 10)); // full height = 220 m/km
  return h('span', { class: 'ramp', 'data-c': categoryOf(d) },
    h('svg', { viewBox: '0 0 34 22', 'aria-hidden': 'true' }, h('path', { d: `M0 22 34 ${top.toFixed(1)}V22z` })), `${Math.round(perKm)} ${t.perKm}`);
}
function openRace(r) {
  const close = () => $('sheet').close();
  const rows = r.distances.map((d) => h('tr', {},
    h('td', {}, h('span', {}, mark(categoryOf(d)), d.name)),
    h('td', {}, d.km ? `${num(d.km)} km` : '–'), h('td', {}, d.up ? `${num(d.up)} m` : '–'), h('td', {}, ramp(d))));
  const issue = `${REPO}/issues/new?title=${encodeURIComponent(`Corregir: ${r.name}`)}&body=${encodeURIComponent(`${r.id}\n\n`)}`;
  const out = { target: '_blank', rel: 'noopener' };
  const entry = () => [{ race: r, distance: r.distances[picks[r.id]] ?? null }];
  const save = h('button', { class: 'btn main', type: 'button', onclick: () => { toggle(r.id); sync(); } });
  const sync = () => { const on = Object.hasOwn(picks, r.id); save.textContent = on ? `✓ ${t.saved}` : t.save; save.setAttribute('aria-pressed', on); };
  sync();
  $('sheet').replaceChildren(
    h('div', { class: 'head' }, h('h2', { id: 'sheet-title' }, r.name), h('p', {}, `${dateRange(r)} · ${countdown(r)}`), h('p', {}, `${place(r)} · ${r.region}`)),
    h('button', { class: 'x', type: 'button', 'aria-label': t.close, onclick: close }, '×'),
    h('div', { class: 'body' },
      h('div', { class: 'actions' }, save, h('a', { class: 'btn', href: r.url, ...out }, t.site)),
      rows.length
        ? h('table', {}, h('thead', {}, h('tr', {}, [t.colName, t.colKm, t.colUp, t.colRamp].map((c) => h('th', { scope: 'col' }, c)))), h('tbody', {}, rows))
        : h('p', { class: 'tbc' }, t.tbc),
      h('div', { class: 'actions' },
        h('button', { class: 'btn', type: 'button', onclick: () => download(`${r.id}.ics`, toICS(entry())) }, t.ics),
        h('a', { class: 'btn', href: `https://www.google.com/maps/dir/?api=1&destination=${r.lat},${r.lon}`, ...out }, t.route),
        h('button', { class: 'btn', type: 'button', onclick: () => shareOrCopy(r.name, appURL(`/r/${r.id}`)) }, t.share)),
      h('div', { class: 'note' },
        r.approx ? h('p', {}, t.approx) : null, r.distancesFromPreviousEdition ? h('p', {}, t.prev) : null,
        h('p', {}, `${t.source} `, h('a', { href: r.source, ...out }, new URL(r.source).hostname.replace('www.', '')), `, ${t.checked} ${fmt(r.checked, { day: 'numeric', month: 'long', year: 'numeric' })}. ${t.verify}`),
        h('p', {}, h('a', { href: issue, ...out }, t.report)))));
  if (!$('sheet').open) $('sheet').showModal();
  $('sheet').scrollTop = 0;
}

/* ---------- routing: #/  #/map  #/season  #/season/<shared>  #/r/<id> ---------- */
let view = 'races';
let sharedText = '';
let backTo = '#/';
function route() {
  const [, name = '', arg = ''] = location.hash.split('/');
  if (name === 'r') {
    const race = races.find((r) => r.id === arg);
    if (race) { openRace(race); return; }
  }
  if ($('sheet').open) $('sheet').close();
  view = name === 'map' || name === 'season' ? name : 'races';
  try { sharedText = view === 'season' ? decodeURIComponent(arg) : ''; } catch { sharedText = ''; }
  const changed = document.body.dataset.view !== view;
  backTo = location.hash || '#/';
  document.body.dataset.view = view;
  for (const a of document.querySelectorAll('#tabs a')) {
    if (a.dataset.tab === view) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  if (view === 'season') renderSeason();
  else renderList();
  if (changed) scrollTo(0, 0);
}
$('sheet').addEventListener('close', () => {
  if (!location.hash.startsWith('#/r/')) return;
  history.replaceState(null, '', backTo.startsWith('#/r/') ? '#/' : backTo);
  // Hearts may have changed while the detail was open.
  const y = scrollY;
  if (view === 'season') renderSeason();
  else for (const el of document.querySelectorAll('.race')) {
    const id = el.querySelector('h3 a').hash.slice(4);
    el.querySelector('.heart').replaceWith(heart(races.find((r) => r.id === id)));
  }
  scrollTo(0, y);
});
$('sheet').addEventListener('click', (e) => { if (e.target === $('sheet')) $('sheet').close(); });

/* ---------- language ---------- */
function applyLanguage() {
  t = strings[lang];
  document.documentElement.lang = lang;
  document.title = t.title;
  for (const el of document.querySelectorAll('[data-t]')) el.textContent = t[el.dataset.t];
  $('lang').textContent = t.lang;
  $('lang').setAttribute('aria-label', t.langLabel);
  $('add').href = `${REPO}/issues/new?template=add-race.yml`;
  renderFilters();
}

/* ---------- start ---------- */
$('lang').addEventListener('click', () => { lang = lang === 'es' ? 'en' : 'es'; store.set('lang', lang); applyLanguage(); route(); });
$('q').addEventListener('input', (e) => { filters.q = e.target.value; renderList(); });
$('region').addEventListener('change', (e) => setRegion(e.target.value));
$('basque').addEventListener('click', () => setRegion(filters.region === BASQUE ? '' : BASQUE));
$('month').addEventListener('change', (e) => { filters.month = e.target.value; renderList(); });
$('radius').addEventListener('change', (e) => { filters.radius = +e.target.value; renderList(); });
$('near').addEventListener('click', locate);
$('clear').addEventListener('click', clearFilters);
$('filters').addEventListener('submit', (e) => { e.preventDefault(); $('q').blur(); });
let lastWidth = innerWidth;
let resizeTimer;
addEventListener('resize', () => {
  if (innerWidth === lastWidth) return; // phone toolbars only change the height
  lastWidth = innerWidth;
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => { if (view !== 'season') renderMap(shown); }, 150);
});

try {
  const res = await fetch('data/races.json');
  if (!res.ok) throw new Error(res.status);
  races = await res.json();
} catch {
  $('count').textContent = t.loadFail;
}
if (races.length) {
  applyLanguage();
  updateBadge();
  // A shared race link opens over the list, so draw the list first.
  if (location.hash.startsWith('#/r/')) renderList();
  route();
  addEventListener('hashchange', route);
}
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');
