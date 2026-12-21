// Live data feeds. Everything here is free, needs no key, and can be read straight from a browser.
import { CONFIG } from './config.js?v=20261221173823';
import { HOUR, MIN } from './time.js?v=20261221173823';

const getJSON = async (url) => {
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res.json();
};

// ---- Weather: Met Office UKV 2 km model, then Met Office global, via Open-Meteo, in 15-minute steps.
// The Met Office run stops about a week out, so the last day offered is filled from Open-Meteo's
// best-match blend of other models; `wx.metOfficeUntil` says where the Met Office data ends.
export async function fetchWeather() {
  const { lat, lon } = CONFIG.club;
  const vars = 'temperature_2m,apparent_temperature,wind_speed_10m,wind_gusts_10m,wind_direction_10m,precipitation,weather_code,visibility,cloud_cover';
  const url = (model) => `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}${model}&minutely_15=${vars}&hourly=precipitation_probability&wind_speed_unit=mph&timeformat=unixtime&timezone=GMT&forecast_days=9&past_days=7`;
  const [d, fill] = await Promise.all([getJSON(url('&models=ukmo_seamless')), getJSON(url('')).catch(() => null)]);
  const m = d.minutely_15, f = fill?.minutely_15;
  let met = m.time.length;
  while (met > 0 && m.wind_speed_10m[met - 1] == null) met--;
  const sameGrid = f && f.time[0] === m.time[0] && f.time.length === m.time.length;
  const col = (k) => (sameGrid ? m[k].map((v, i) => (i < met && v != null ? v : f[k][i])) : m[k]);
  const out = {
    t0: m.time[0] * 1000, step: 15 * MIN,
    temp: col('temperature_2m'), feels: col('apparent_temperature'), wind: col('wind_speed_10m'), gust: col('wind_gusts_10m'),
    dir: col('wind_direction_10m'), precip: col('precipitation'), code: col('weather_code'), vis: col('visibility'), cloud: col('cloud_cover'),
    popT0: d.hourly.time[0] * 1000,
    pop: d.hourly.precipitation_probability.map((v, i) => v ?? fill?.hourly.precipitation_probability[i] ?? null),
    metOfficeUntil: m.time[Math.max(0, met - 1)] * 1000,
    fetchedAt: Date.now(),
  };
  let n = out.wind.length;
  while (n > 0 && out.wind[n - 1] == null) n--;
  out.n = n;
  return out;
}

const lerp = (a, b, u) => (a == null || b == null ? (a ?? b) : a + (b - a) * u);

// Weather at an instant (interpolated). Returns null outside the forecast.
export function weatherAt(wx, tMs) {
  if (!wx) return null;
  const x = (tMs - wx.t0) / wx.step;
  const i = Math.floor(x), u = x - i;
  if (i < 0 || i + 1 >= wx.n) return null;
  const rad = Math.PI / 180;
  const sx = lerp(Math.sin(wx.dir[i] * rad), Math.sin(wx.dir[i + 1] * rad), u);
  const cx = lerp(Math.cos(wx.dir[i] * rad), Math.cos(wx.dir[i + 1] * rad), u);
  const pi = Math.floor((tMs - wx.popT0) / HOUR);
  return {
    wind: lerp(wx.wind[i], wx.wind[i + 1], u),
    gust: lerp(wx.gust[i], wx.gust[i + 1], u),
    dir: (Math.atan2(sx, cx) / rad + 360) % 360,
    temp: lerp(wx.temp[i], wx.temp[i + 1], u),
    feels: lerp(wx.feels[i], wx.feels[i + 1], u),
    vis: lerp(wx.vis[i], wx.vis[i + 1], u),
    cloud: lerp(wx.cloud[i], wx.cloud[i + 1], u),
    rate: wx.precip[i + 1] == null ? null : wx.precip[i + 1] * 4,   // mm per hour over the quarter-hour containing t; null where the feed has a gap
    code: wx.code[u < 0.5 ? i : i + 1],
    pop: wx.pop[pi] ?? null,
  };
}
export const weatherEnd = (wx) => (wx ? wx.t0 + (wx.n - 1) * wx.step : 0);

// ---- UV index (Open-Meteo forecast, 7 days) and pollen (CAMS European forecast via Open-Meteo, about 4 days), hourly
export async function fetchAir() {
  const { lat, lon } = CONFIG.club;
  const at = `latitude=${lat}&longitude=${lon}&timeformat=unixtime&timezone=GMT&past_days=7`;
  const [uv, pollen] = await Promise.all([
    getJSON(`https://api.open-meteo.com/v1/forecast?${at}&hourly=uv_index&forecast_days=8`),
    getJSON(`https://air-quality-api.open-meteo.com/v1/air-quality?${at}&hourly=grass_pollen,birch_pollen,alder_pollen&forecast_days=7`).catch(() => null),
  ]);
  return {
    uvT0: uv.hourly.time[0] * 1000, uv: uv.hourly.uv_index,
    pollenT0: pollen ? pollen.hourly.time[0] * 1000 : 0,
    grass: pollen?.hourly.grass_pollen ?? [], birch: pollen?.hourly.birch_pollen ?? [], alder: pollen?.hourly.alder_pollen ?? [],
  };
}
// Highest UV index and pollen counts (grains per cubic metre) between two times; null where there is no forecast.
export function airBetween(air, fromMs, toMs) {
  if (!air) return null;
  const peak = (arr, t0) => {
    let best = null;
    for (let i = Math.floor((fromMs - t0) / HOUR); i <= Math.floor((toMs - t0) / HOUR); i++) if (arr[i] != null && (best == null || arr[i] > best)) best = arr[i];
    return best;
  };
  return { uv: peak(air.uv, air.uvT0), grass: peak(air.grass, air.pollenT0), birch: peak(air.birch, air.pollenT0), alder: peak(air.alder, air.pollenT0) };
}

// ---- Environment Agency tide gauges (15-minute readings)
const EA = 'https://environment.data.gov.uk/flood-monitoring/id/measures/';
export const GAUGES = {
  sheerness: { id: 'E71539-level-tidal_level-Mean-15_min-mAOD', name: 'Sheerness', toChartDatum: 2.9 },
  snodland: { id: 'E170-level-tidal_level-i-15_min-mAOD', name: 'Snodland', toChartDatum: null },
};
export async function fetchGauge(key, hours = 14) {
  const g = GAUGES[key];
  // `since` on the hour and no server-side sorting: that form of the request answers in a fraction of a second,
  // where a sorted or "latest" request can take ten seconds or more. Readings are sorted below.
  const since = new Date(Math.floor((Date.now() - hours * HOUR) / HOUR) * HOUR).toISOString().slice(0, 19) + 'Z';
  const d = await getJSON(`${EA}${g.id}/readings?since=${since}&_limit=200`);
  return d.items
    .map((r) => ({ t: Date.parse(r.dateTime), h: (Array.isArray(r.value) ? r.value[0] : r.value) + (g.toChartDatum ?? 0) }))
    .filter((r) => Number.isFinite(r.h))
    .sort((a, b) => a.t - b.t);
}

// ---- Southern Water storm overflows (near real time)
const SW = 'https://services-eu1.arcgis.com/6qJmARkS2dt2IjVA/arcgis/rest/services/SouthernWater_StormOverflowActivity_PROD_view/FeatureServer/0/query';
// Rough centre line of the tidal Medway, upriver to downriver: [id, name, lat, lon]
const RIVER = [
  ['allington', 'Allington', 51.2952, 0.5072], ['aylesford', 'Aylesford', 51.3035, 0.479], ['new-hythe', 'New Hythe', 51.315, 0.458],
  ['snodland', 'Snodland', 51.329, 0.452], ['halling', 'Halling', 51.35, 0.448], ['wouldham', 'Wouldham', 51.355, 0.455],
  ['cement-works', 'the cement works', 51.362, 0.45], ['pylons', 'the pylons', 51.3677, 0.4538], ['cuxton', 'Cuxton', 51.372, 0.46],   // the pylons: the power line crossing about 3 km up (Oliver, 21 Dec 2026), as on the club's circulation sheets ['m2-bridge', 'the M2 bridge', 51.3755, 0.476],
  ['club', 'the club', 51.3796, 0.4904], ['rochester-bridge', 'Rochester Bridge', 51.3925, 0.4995], ['chatham', 'Chatham', 51.39, 0.52],
  ['upnor', 'Upnor', 51.407, 0.527], ['gillingham', 'Gillingham', 51.4, 0.56],
];
const km = (aLat, aLon, bLat, bLon) => Math.hypot((aLat - bLat) * 111.2, (aLon - bLon) * 69.4);
const CHAIN = RIVER.reduce((acc, p, i) => { acc.push(i ? acc[i - 1] + km(p[2], p[3], RIVER[i - 1][2], RIVER[i - 1][3]) : 0); return acc; }, []);
const CLUB_CHAIN = CHAIN[RIVER.findIndex((p) => p[0] === 'club')];
function locate(lat, lon) {
  let best = 0;
  RIVER.forEach((p, i) => { if (km(lat, lon, p[2], p[3]) < km(lat, lon, RIVER[best][2], RIVER[best][3])) best = i; });
  return { id: RIVER[best][0], place: RIVER[best][1], offRiver: km(lat, lon, RIVER[best][2], RIVER[best][3]), along: CHAIN[best] - CLUB_CHAIN };
}

// Sewage spills near the river that are running or ended recently, one entry per outfall:
// [{ outfall, lat, lon, id (the place), place, along (km from the club, negative = upriver), active, start, end (null with no end reported) }]
// sorted running first, then nearest the club.
export async function fetchOverflows() {
  const [w, s, e, n] = CONFIG.sewage.bbox;
  const q = new URLSearchParams({
    where: '1=1', geometry: `${w},${s},${e},${n}`, geometryType: 'esriGeometryEnvelope', inSR: '4326',
    spatialRel: 'esriSpatialRelIntersects', outFields: 'Id,Status,LatestEventStart,LatestEventEnd,Latitude,Longitude,ReceivingWaterCourse', returnGeometry: 'false', f: 'json',
  });
  const d = await getJSON(`${SW}?${q}`);
  const cutoff = Date.now() - CONFIG.sewage.recentHours * HOUR;
  const outfalls = (d.features || [])
    .map((f) => f.attributes)
    .filter((a) => /MEDWAY/i.test(a.ReceivingWaterCourse || ''))
    .map((a) => ({ outfall: a.Id, lat: a.Latitude, lon: a.Longitude, active: a.Status === 1, start: a.LatestEventStart, end: a.Status === 1 ? null : a.LatestEventEnd, ...locate(a.Latitude, a.Longitude) }))
    .filter((o) => o.offRiver < 2.5 && o.along <= CONFIG.sewage.maxDownriverKm && o.along >= -CONFIG.sewage.maxUpriverKm && o.start && (o.active || (o.end && o.end > cutoff)));
  // One entry per outfall. They are not merged here: two outfalls at one place have their own starts and ends,
  // and joining them (earliest start, latest end) invented spills that never ran. The page groups by place per hour.
  return outfalls.map(({ offRiver, ...o }) => o).sort((a, b) => (b.active - a.active) || Math.abs(a.along) - Math.abs(b.along));
}

// ---- River events: a hand-kept list (assets/events.json) the club can edit
export async function fetchEvents() {
  return getJSON(new URL('../assets/events.json', import.meta.url));   // a failure is the caller's to report: an empty list would read as "no events"
}
