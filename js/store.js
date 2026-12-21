// One place that loads the data, keeps it fresh and hands it to whatever draws the screen.
// The screen code only needs: start(), subscribe(fn), getState(), outing(startMs) and the series helpers.
import { CONFIG } from './config.js?v=20261221134144';
import { buildTide, estimateLive, withLive } from './tide.js?v=20261221134144';
import { fetchWeather, fetchGauge, fetchOverflows, fetchEvents, fetchAir, weatherAt, weatherEnd } from './data.js?v=20261221134144';
import { assess } from './rules.js?v=20261221134144';
import { DAY, MIN, dayStart, addDays } from './time.js?v=20261221134144';
import { fetchHolidays, dayNotes } from './dates.js?v=20261221134144';

const listeners = new Set();
const state = {
  now: Date.now(),
  tide: null,        // Rochester curve with the live correction applied (use this one)
  predicted: null,   // Rochester curve, prediction only
  sheerness: null,   // Sheerness curve, prediction only
  live: null,        // { offsetM, asOf, turns } from the Sheerness gauge, or null
  gauges: { sheerness: [], snodland: [] },
  wx: null,          // weather forecast, or null until loaded
  air: null,         // UV index and pollen forecast, or null until loaded
  overflows: [],     // sewage spills near the river that are running or recently ended
  events: [],        // river events from assets/events.json
  holidays: {},      // bank holidays, { 'YYYY-MM-DD': title }
  updated: {},       // { wx, gauges, overflows }: ms of the last successful load of each
  failed: {},        // { wx, gauges, overflows }: true while the last attempt failed
};

const emit = () => listeners.forEach((fn) => fn(state));
export const subscribe = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
export const getState = () => state;

let builtDay = 0;
function rebuildTide() {
  // Rebuilt each UK day, so the table always covers every day that can be picked plus the fortnight drawn round it.
  if (!state.predicted || builtDay !== dayStart(state.now)) {
    builtDay = dayStart(state.now);
    const t = buildTide(state.now - 20 * DAY, state.now + 27 * DAY);
    state.predicted = t.rochester;
    state.sheerness = t.sheerness;
  }
  state.live = estimateLive(state.sheerness, state.gauges.sheerness, state.now);
  state.tide = withLive(state.predicted, state.live);
}

// The last data read is kept on the device, so a return visit within 12 hours shows the page at once from it, marked with when
// it was read, while fresh data is fetched. Nothing leaves the device.
const KEEP = 'mtrc-data-v1', KEEP_FOR = 12 * 3600000;
function keep() {
  try { localStorage.setItem(KEEP, JSON.stringify({ updated: state.updated, wx: state.wx, air: state.air, overflows: state.overflows, events: state.events, gauges: state.gauges, holidays: state.holidays })); } catch { /* private browsing, or full */ }
}
let restored = false;
function restore() {
  try {
    const k = JSON.parse(localStorage.getItem(KEEP) || 'null');
    if (!k || !k.wx || !(Date.now() - (k.updated?.wx || 0) < KEEP_FOR)) return;
    for (const f of ['wx', 'air', 'overflows', 'events', 'gauges', 'holidays']) if (k[f] != null) state[f] = k[f];
    for (const [f, t] of Object.entries(k.updated || {})) if (Date.now() - t < KEEP_FOR) state.updated[f] = t;
    restored = true;
  } catch { /* a damaged copy is simply not used */ }
}
export const fromKept = () => restored;

// Each feed is loaded on its own and the screen is told as soon as it arrives, so a slow feed never holds the others back.
async function load(key, fn, after) {
  try { await fn(); state.updated[key] = Date.now(); state.failed[key] = false; keep(); } catch { state.failed[key] = true; }
  if (after) after();
  emit();
}

let lastOverflows = 0, lastAir = 0;
export async function refresh() {
  state.now = Date.now();
  const jobs = [
    load('wx', async () => { state.wx = await fetchWeather(); }),
    load('gauges', async () => {
      const [a, b] = await Promise.all([fetchGauge('sheerness'), fetchGauge('snodland').catch(() => [])]);
      state.gauges = { sheerness: a, snodland: b };
    }, rebuildTide),
  ];
  if (state.failed.events) jobs.push(load('events', async () => { state.events = await fetchEvents(); }));
  if (Date.now() - lastAir > 30 * MIN) {
    lastAir = Date.now();
    jobs.push(load('air', async () => { state.air = await fetchAir(); }));
  }
  if (Date.now() - lastOverflows > 5 * MIN) {
    lastOverflows = Date.now();
    jobs.push(load('overflows', async () => { state.overflows = await fetchOverflows(); }));
  }
  await Promise.all(jobs);
}

let timer = null;
export async function start() {
  restore();
  rebuildTide();
  emit();
  await load('events', async () => { state.events = await fetchEvents(); });
  fetchHolidays().then((h) => { state.holidays = h; keep(); emit(); }).catch(() => {});
  await refresh();
  clearInterval(timer);
  timer = setInterval(() => { if (!document.hidden) refresh(); }, CONFIG.live.refreshMs);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - (state.updated.wx || 0) > CONFIG.live.refreshMs) refresh(); });
}

// Everything known about an outing that starts at startMs.
export const outing = (startMs) => assess(startMs, { tide: state.tide, wx: state.wx, air: state.air, overflows: state.overflows, events: state.events, live: state.live, now: state.now });

// Start-of-day times (UK) for today and the days ahead that can be picked.
export function days() {
  const d0 = dayStart(state.now);
  return Array.from({ length: CONFIG.session.daysAhead + 1 }, (_, i) => addDays(d0, i));
}

// Notes for a day with special significance (bank holiday, solstice, equinox): [] on an ordinary day.
export const dayNote = (dayStartMs) => dayNotes(dayStartMs, state.holidays);

// Latest time the weather forecast reaches (tide has no such limit).
export const forecastEnd = () => weatherEnd(state.wx);

// [{ t, h }] tide levels between two times.
export function tideSeries(fromMs, toMs, stepMin = 10) {
  const out = [];
  for (let t = fromMs; t <= toMs; t += stepMin * MIN) out.push({ t, h: state.tide.height(t) });
  return out;
}

// [{ t, wind, gust, dir, rate, vis, temp, feels, cloud, pop, code }] weather between two times (empty where there is no forecast).
export function weatherSeries(fromMs, toMs, stepMin = 15) {
  const out = [];
  for (let t = fromMs; t <= toMs; t += stepMin * MIN) { const w = weatherAt(state.wx, t); if (w) out.push({ t, ...w }); }
  return out;
}
