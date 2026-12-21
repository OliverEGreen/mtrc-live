// Sun and moon positions from standard low-precision astronomical formulas
// (accurate to about a minute for rise/set times, which is plenty here).
import { DAY, MIN, parts } from './time.js?v=20261221180749';

const RAD = Math.PI / 180;
const OBLIQ = RAD * 23.4397;
const toDays = (ms) => ms / DAY - 0.5 + 2440588 - 2451545;

function sunCoords(d) {
  const M = RAD * (357.5291 + 0.98560028 * d);
  const C = RAD * (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M));
  const L = M + C + RAD * 102.9372 + Math.PI;
  return { L, dec: Math.asin(Math.sin(OBLIQ) * Math.sin(L)), ra: Math.atan2(Math.sin(L) * Math.cos(OBLIQ), Math.cos(L)) };
}

// The sun's longitude measured from the equinox of the day itself. sunCoords measures from the equinox of 2000, which
// suits the hour angles above (its star-time constants are tuned to match) but drifts 1.72° a century from the seasons:
// by 2026 it puts the solstices, and the moon's phases, about an hour to eleven hours out.
const sunLonOfDate = (d) => sunCoords(d).L + RAD * 0.0000470935 * d;

// Sun altitude in degrees above the horizon.
export function sunAltitude(ms, lat, lon) {
  const d = toDays(ms);
  const c = sunCoords(d);
  const H = RAD * (280.16 + 360.9856235 * d) + RAD * lon - c.ra;
  const phi = RAD * lat;
  return Math.asin(Math.sin(phi) * Math.sin(c.dec) + Math.cos(phi) * Math.cos(c.dec) * Math.cos(H)) / RAD;
}

function crossing(fromMs, toMs, lat, lon, alt, rising) {
  const f = (t) => sunAltitude(t, lat, lon) - alt;
  let prev = fromMs, fPrev = f(prev);
  for (let t = fromMs + 10 * MIN; t <= toMs; t += 10 * MIN) {
    const fNow = f(t);
    if ((rising && fPrev < 0 && fNow >= 0) || (!rising && fPrev >= 0 && fNow < 0)) {
      let a = prev, b = t;
      while (b - a > 20000) {
        const m = (a + b) / 2;
        if ((f(m) < 0) === (fPrev < 0)) a = m; else b = m;
      }
      return (a + b) / 2;
    }
    prev = t; fPrev = fNow;
  }
  return null;
}

// The length of daylight (sunrise to sunset) on the day whose local noon is given, in seconds, from the sun's
// declination at that noon. It runs smoothly from one day to the next, so two days can be compared to the second
// (the rise and set times below are each found only to about 20 seconds).
export function dayLength(noonMs, lat) {
  const dec = Math.asin(Math.sin(OBLIQ) * Math.sin(sunLonOfDate(toDays(noonMs)))), phi = RAD * lat;
  const c = (Math.sin(RAD * -0.833) - Math.sin(phi) * Math.sin(dec)) / (Math.cos(phi) * Math.cos(dec));
  return c <= -1 ? 86400 : c >= 1 ? 0 : (Math.acos(c) / Math.PI) * 86400;
}

// Sun events for the London day starting at dayStartMs. They depend on nothing else, so each day's are worked out once and
// kept: the page asks for them for every ten minutes it scores, and finding them takes some hundreds of sun positions.
const sunKept = new Map();
export function sunTimes(dayStartMs, lat, lon) {
  const key = `${dayStartMs}|${lat}|${lon}`;
  let s = sunKept.get(key);
  if (!s) { if (sunKept.size > 400) sunKept.clear(); s = Object.freeze(sunFind(dayStartMs, lat, lon)); sunKept.set(key, s); }
  return s;
}
function sunFind(dayStartMs, lat, lon) {
  const end = dayStartMs + DAY + 2 * 3600000;
  return {
    dawn: crossing(dayStartMs, end, lat, lon, -6, true),       // civil dawn
    sunrise: crossing(dayStartMs, end, lat, lon, -0.833, true),
    sunset: crossing(dayStartMs, end, lat, lon, -0.833, false),
    dusk: crossing(dayStartMs, end, lat, lon, -6, false),      // civil dusk
  };
}

// Moon phase: 0 = new, 0.25 = first quarter, 0.5 = full, 0.75 = last quarter.
export function moonPhase(ms) {
  const d = toDays(ms);
  const sunLon = sunLonOfDate(d);
  const L = RAD * (218.316 + 13.176396 * d);
  const M = RAD * (134.963 + 13.064993 * d);
  const Ms = RAD * (357.5291 + 0.98560028 * d);
  const D = RAD * (297.8502 + 12.19074912 * d);
  // main periodic terms of the moon's ecliptic longitude
  const moonLon = L + RAD * (6.289 * Math.sin(M) + 1.274 * Math.sin(2 * D - M) + 0.658 * Math.sin(2 * D) - 0.186 * Math.sin(Ms) - 0.114 * Math.sin(2 * (RAD * (93.272 + 13.22935 * d))));
  const phase = (((moonLon - sunLon) / (2 * Math.PI)) % 1 + 1) % 1;
  return { phase, illumination: (1 - Math.cos(2 * Math.PI * phase)) / 2 };
}

export function moonName(phase) {
  const p = phase * 8;
  if (p < 0.5 || p >= 7.5) return 'New moon';
  if (p < 1.5) return 'Waxing crescent';
  if (p < 2.5) return 'First quarter';
  if (p < 3.5) return 'Waxing gibbous';
  if (p < 4.5) return 'Full moon';
  if (p < 5.5) return 'Waning gibbous';
  if (p < 6.5) return 'Last quarter';
  return 'Waning crescent';
}

// Times of new and full moons between two instants: [{ t, type: 'new' | 'full' }]
export function moonEvents(fromMs, toMs) {
  const out = [];
  const step = 3 * 3600000;
  let prev = moonPhase(fromMs).phase;
  for (let t = fromMs + step; t <= toMs; t += step) {
    const now = moonPhase(t).phase;
    if (prev > 0.9 && now < 0.1) out.push({ t: t - step / 2, type: 'new' });
    if (prev < 0.5 && now >= 0.5 && now - prev < 0.2) out.push({ t: t - step / 2, type: 'full' });
    prev = now;
  }
  return out;
}

// Which traditional name the full moon in a given UK day carries (a key for the page's words), or null when no full
// moon falls in the day. One name for each month's full moon, in the list made common by almanacs; the Harvest Moon
// for the full moon nearest the September equinox, whichever of September or October it falls in; a Blue Moon for
// the second full moon in one calendar month.
const MOONS = ['wolf', 'snow', 'worm', 'pink', 'flower', 'strawberry', 'buck', 'sturgeon', 'corn', 'hunter', 'beaver', 'cold'];
const fullness = (ms) => moonPhase(ms).phase - 0.5;               // below zero before full, above it after
function fullBetween(a, b) {                                      // the instant of full moon between a and b, by halving
  for (let i = 0; i < 32; i++) { const m = (a + b) / 2; if (fullness(m) < 0) a = m; else b = m; }
  return (a + b) / 2;
}
// The September equinox of a year: the mean formula in Meeus's Astronomical Algorithms, good to a quarter of an hour.
const equinox = (y) => { const Y = (y - 2000) / 1000; return (2451810.21715 + 365242.01767 * Y - 0.11575 * Y * Y + 0.00337 * Y ** 3 + 0.00078 * Y ** 4 - 2440587.5) * DAY; };
export function fullMoonName(dayStartMs, dayEndMs) {
  const f = fullness(dayEndMs);
  if (!(fullness(dayStartMs) < 0 && f >= 0 && f < 0.2)) return null;
  const t = fullBetween(dayStartMs, dayEndMs), before = fullBetween(t - 31 * DAY, t - 28 * DAY), after = fullBetween(t + 28 * DAY, t + 31 * DAY);
  const p = parts(t), q = parts(before), e = equinox(p.y), gap = (x) => Math.abs(x - e);
  if (gap(t) < gap(before) && gap(t) <= gap(after)) return 'harvest';
  if (q.y === p.y && q.m === p.m) return 'blue';
  return MOONS[p.m - 1];
}
