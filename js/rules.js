// Turns tide, weather and light into the facts a rower needs for one outing.
// No wording or presentation lives here: assess() returns numbers, times and plain codes.
import { CONFIG } from './config.js?v=20261220215703';
import { MIN, HOUR, DAY, dayStart } from './time.js?v=20261220215703';
import { weatherAt, airBetween } from './data.js?v=20261220215703';
import { sunAltitude, sunTimes, moonPhase, moonName } from './sun.js?v=20261220215703';

const COMPASS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
export const compass = (deg) => COMPASS[Math.round((((deg % 360) + 360) % 360) / 22.5) % 16];

// Rochester tidal range percentiles from a year of predictions (tools/calibrate-tide.mjs check)
const RANGE_NEAP = 3.6, RANGE_SPRING = 5.64;

// 'in' = Incoming Tide, 'out' = Outgoing Tide, 'low' = Low Tide (Below Wood & Falling): the club's three circulation charts
function patternAt(tide, t) {
  const rising = tide.rate(t) > 0;
  if (rising) return 'in';
  return tide.height(t) < CONFIG.tide.wood ? 'low' : 'out';
}

function strengthOf(rate) {
  const r = Math.abs(rate);
  return r < CONFIG.tide.slackRate ? 'slack' : r >= CONFIG.tide.strongRate ? 'strong' : 'regular';
}

// Wind relative to the stream: 'against', 'with', 'across', or null at slack water.
function windVsTide(windFromDeg, rate, ebbTowards = CONFIG.reaches[0].ebbTowards) {
  if (Math.abs(rate) < CONFIG.tide.slackRate) return null;
  const streamTo = rate < 0 ? ebbTowards : ebbTowards + 180;
  const windTo = windFromDeg + 180;
  const c = Math.cos(((windTo - streamTo) * Math.PI) / 180);
  return c <= -0.5 ? 'against' : c >= 0.5 ? 'with' : 'across';
}

// A rough estimate of wave height on the home reach from wind, open water and the stream.
// Standard fetch-limited wave growth (JONSWAP), then the effect of a following or opposing stream on
// short waves (Longuet-Higgins & Stewart). It is an estimate, not a measurement: nothing on the river measures waves.
export function waveEstimate(windMph, windFromDeg, rate) {
  const g = 9.81, rad = Math.PI / 180;
  const U = windMph * 0.44704;
  if (U < 1.5) return { height: 0, breaking: false };
  const ebb = CONFIG.reaches[0].ebbTowards, windTo = windFromDeg + 180;
  const along = Math.cos((windTo - ebb) * rad) ** 2;
  const fetch = CONFIG.waves.fetchAcross + (CONFIG.waves.fetchAlong - CONFIG.waves.fetchAcross) * along;
  let H = 0.0016 * U * Math.sqrt(fetch / g);                       // significant wave height, still water
  const T = 0.286 * (U / g) * Math.cbrt((g * fetch) / (U * U));    // peak period, seconds
  const c0 = (g * T) / (2 * Math.PI);                              // wave speed
  const streamTo = rate < 0 ? ebb : ebb + 180;
  const Uc = CONFIG.waves.streamPerRate * Math.abs(rate) * Math.cos((windTo - streamTo) * rad); // + with the waves, − against
  const x = 1 + (4 * Uc) / c0;
  let breaking = false, c = c0;
  if (x <= 0.04) { breaking = true; c = c0 / 2; H *= 2.2; }        // the stream stops the waves: they stand up and break
  else { c = (c0 * (1 + Math.sqrt(x))) / 2; H *= Math.min(2.2, c0 / Math.sqrt(c * (c + 2 * Uc))); }
  const limit = 0.14 * c * T;                                      // steepest a wave can be before it breaks
  if (H >= 0.85 * limit) { breaking = true; H = Math.min(H, limit); }
  return { height: H, breaking: breaking && Uc < 0 };
}

/**
 * Assess an outing starting at `start` (ms).
 * ctx: { tide, wx, air, overflows, events, live, now }
 *   tide      a curve from buildTide().rochester (optionally passed through withLive)
 *   wx        fetchWeather() result or null
 *   overflows fetchOverflows() result or []
 *   events    fetchEvents() result or []
 */
export function assess(start, ctx) {
  const { tide, wx } = ctx;
  const end = start + CONFIG.session.minutes * MIN;
  const { lat, lon } = CONFIG.club;
  const samples = [];
  for (let t = start; t <= end; t += 5 * MIN) samples.push(t);

  // ---- Tide
  const levels = samples.map((t) => ({ t, h: tide.height(t), rate: tide.rate(t) }));
  const turns = tide.events(start, end);                       // high / low water during the outing
  // lowest and highest are the turning point itself when one falls inside the outing, so its time is exact
  const pick = (a, b, lower) => ((lower ? b.h < a.h : b.h > a.h) ? b : a);
  const lowest = [...levels, ...turns.filter((k) => k.type === 'low')].reduce((a, b) => pick(a, b, true));
  const highest = [...levels, ...turns.filter((k) => k.type === 'high')].reduce((a, b) => pick(a, b, false));
  const before = tide.events(start - 14 * HOUR, start);
  const after = tide.events(end, end + 14 * HOUR);
  const prev = before[before.length - 1] || null;
  const next = (turns[0] || after[0]) ?? null;
  const upcoming = [...turns, ...after].slice(0, 2);            // next two turning points from the start
  const strongest = levels.reduce((a, b) => (Math.abs(b.rate) > Math.abs(a.rate) ? b : a));
  // How strongly the tide is moving through the outing, to the minute: [{ strength, from }]
  const flow = [];
  for (let t = start; t <= end; t += MIN) {
    const g = strengthOf(tide.rate(t));
    if (!flow.length || flow[flow.length - 1].strength !== g) flow.push({ strength: g, from: t });
  }
  const wood = CONFIG.tide.wood;
  const woodCross = tide.crossings(wood, start, end);           // [{ t, dir }]
  // Navigation pattern through the outing. It can only change at a turn of the tide or where the falling
  // water crosses the wood, so the changes are timed from those exact moments.
  const cuts = [start, ...[...turns.map((k) => k.t), ...woodCross.filter((c) => c.dir === 'falling').map((c) => c.t)].filter((t) => t > start && t < end).sort((a, b) => a - b), end];
  const phases = [];
  for (let i = 0; i < cuts.length - 1; i++) {
    const p = patternAt(tide, (cuts[i] + cuts[i + 1]) / 2);
    if (!phases.length || phases[phases.length - 1].pattern !== p) phases.push({ pattern: p, from: cuts[i] });
  }
  const belowWood = lowest.h < wood;
  const hEnd = levels[levels.length - 1].h;
  const cycle = prev && next ? Math.abs(next.h - prev.h) : null;
  const springness = cycle == null ? null : Math.min(1, Math.max(0, (cycle - RANGE_NEAP) / (RANGE_SPRING - RANGE_NEAP)));
  const laterTurns = tide.events(start + 20 * HOUR, start + 36 * HOUR);
  const laterRange = laterTurns.length > 1 ? Math.abs(laterTurns[1].h - laterTurns[0].h) : null;

  const tideOut = {
    atStart: { h: levels[0].h, rate: levels[0].rate, direction: levels[0].rate > 0 ? 'in' : 'out', strength: strengthOf(levels[0].rate) },
    atEnd: { h: hEnd, rate: levels[levels.length - 1].rate, direction: levels[levels.length - 1].rate > 0 ? 'in' : 'out', strength: strengthOf(levels[levels.length - 1].rate) },
    strongest: { t: strongest.t, rate: strongest.rate, strength: strengthOf(strongest.rate) },
    flow,                                                        // [{ strength: 'slack' | 'regular' | 'strong', from }]
    lowest: { t: lowest.t, h: lowest.h }, highest: { t: highest.t, h: highest.h }, turns, prev, next, upcoming,
    belowWood, woodCross,
    atWoodOnReturn: Math.abs(hEnd - wood) <= CONFIG.tide.woodBand,
    low: lowest.h < CONFIG.tide.veryLow ? 'veryLow' : lowest.h < CONFIG.tide.low ? 'low' : null,
    phases,                                                      // [{ pattern: 'in' | 'out' | 'low', from }]
    range: cycle, springness,
    springNeap: springness == null ? null : springness >= 0.72 ? 'spring' : springness <= 0.28 ? 'neap' : 'between',
    trend: cycle != null && laterRange != null ? (laterRange > cycle + 0.05 ? 'building' : laterRange < cycle - 0.05 ? 'easing' : 'steady') : null,
  };

  // ---- Light
  const d0 = dayStart(start);
  const sun = sunTimes(d0, lat, lon);
  const altStart = sunAltitude(start, lat, lon), altEnd = sunAltitude(end, lat, lon);
  const upAtStart = altStart > -0.833, upAtEnd = altEnd > -0.833;
  const light = {
    ...sun,
    state: upAtStart && upAtEnd ? 'light' : !upAtStart && !upAtEnd ? 'dark' : upAtStart ? 'sunsets' : 'sunrises',
    changesAt: upAtStart && !upAtEnd ? sun.sunset : !upAtStart && upAtEnd ? sun.sunrise : null,
    lightsNeeded: !(upAtStart && upAtEnd),
  };
  const moon = moonPhase(start + 30 * MIN);

  // ---- Weather
  let wind = null, sky = null;
  const w = samples.map((t) => weatherAt(wx, t));
  if (w.every(Boolean)) {
    const rad = Math.PI / 180;
    const sx = w.reduce((s, x) => s + Math.sin(x.dir * rad), 0), cx = w.reduce((s, x) => s + Math.cos(x.dir * rad), 0);
    const dir = (Math.atan2(sx, cx) / rad + 360) % 360;
    const sustained = w.reduce((s, x) => s + x.wind, 0) / w.length;
    const perReach = CONFIG.reaches.map((reach) => {
      const r = w.map((x, i) => windVsTide(x.dir, levels[i].rate, reach.ebbTowards));
      const n = (k) => r.filter((v) => v === k).length;
      return { id: reach.id, from: reach.from, to: reach.to, rel: r, vsTide: n('against') > w.length / 3 ? 'against' : n('with') > w.length / 3 ? 'with' : n(null) > w.length / 2 ? null : 'across' };
    });
    const rel = perReach[0].rel;
    const count = (k) => rel.filter((r) => r === k).length;
    const against = count('against'), withTide = count('with');
    const maxAgainst = Math.max(0, ...w.filter((_, i) => rel[i] === 'against').map((x) => x.wind));
    wind = {
      sustained, sustainedMax: Math.max(...w.map((x) => x.wind)), gust: Math.max(...w.map((x) => x.gust)),
      dir, compass: compass(dir),
      vsTide: perReach[0].vsTide,
      reaches: perReach.map(({ id, from, to, vsTide }) => ({ id, from, to, vsTide })),   // the same, stretch by stretch
      againstTide: against > w.length / 3 && maxAgainst >= CONFIG.wind.againstTide,
      whiteHorses: against > w.length / 3 && maxAgainst >= CONFIG.wind.whiteHorses,
      low: sustained < CONFIG.wind.calm && Math.max(...w.map((x) => x.gust)) < CONFIG.wind.gustCalm,
    };
    const est = w.map((x, i) => waveEstimate(x.wind, x.dir, levels[i].rate));
    wind.waves = { height: Math.max(...est.map((e) => e.height)), breaking: est.filter((e) => e.breaking).length > est.length / 3 };   // an estimate
    // rain over the outing: quarter-hour totals that overlap it
    let mm = 0;
    for (let t = start; t < end; t += 15 * MIN) mm += (weatherAt(wx, t + 7 * MIN)?.rate ?? 0) / 4;
    const peak = Math.max(...w.map((x) => x.rate));
    const R = CONFIG.rain;
    const visMin = Math.min(...w.map((x) => x.vis));
    const V = CONFIG.visibility;
    sky = {
      rainMm: mm, rainPeak: peak, rainChance: Math.max(...w.map((x) => x.pop ?? 0)),
      rain: peak < R.drizzle ? null : peak < R.light ? 'drizzle' : peak < R.moderate ? 'light' : peak < R.heavy ? 'moderate' : 'heavy',
      visibility: visMin, fog: visMin < V.dense ? 'dense' : visMin < V.fog ? 'fog' : visMin < V.mist ? 'mist' : null,
      temp: w[0].temp, feels: Math.min(...w.map((x) => x.feels)), cloud: w.reduce((s, x) => s + x.cloud, 0) / w.length,
      code: w[Math.floor(w.length / 2)].code,
    };
  }

  // ---- UV and pollen: present only when high
  const air = airBetween(ctx.air, start, end);
  let uv = null, pollen = null;
  if (air) {
    if (air.uv != null && air.uv >= CONFIG.uv.high) uv = { index: air.uv, level: air.uv >= 11 ? 'extreme' : air.uv >= 8 ? 'veryHigh' : 'high' };
    for (const type of ['grass', 'birch', 'alder']) {
      const v = air[type], [, hi, very] = CONFIG.pollen[type];
      if (v != null && v >= hi && (!pollen || v / hi > pollen.value / CONFIG.pollen[pollen.type][1])) pollen = { type, value: v, level: v >= very ? 'veryHigh' : 'high' };
    }
  }

  // ---- Sewage spills and river events (only ever present when something is actually happening)
  // A spill is kept only if we are likely to meet its water on the row. Water released at time τ from a
  // point `along` km from the club is carried by the tide to about along − k·(h(t) − h(τ)) at time t.
  const S = CONFIG.sewage, nowMs = ctx.now ?? Date.now();
  const spills = (ctx.overflows || []).filter((o) => {
    const relEnd = o.active ? Math.min(nowMs, o.start + S.assumeStopHours * HOUR) : o.end;   // no end reported: taken to run no longer than CONFIG.sewage.assumeStopHours after it started, and never later than now
    if (o.active && start >= o.start + S.assumeStopHours * HOUR) return false;   // no end reported: not carried past 24 hours from its start
    if (start > relEnd + S.recentHours * HOUR || end < o.start) return false;
    for (let t = start; t <= end; t += 10 * MIN) {
      const hNow = tide.height(t);
      for (let tau = o.start; tau <= Math.min(relEnd, t); tau += 20 * MIN) {
        const x = o.along - S.kmPerMetre * (hNow - tide.height(tau));
        if (x >= -S.rowUpriverKm - S.marginKm && x <= S.marginKm) return true;
      }
    }
    return false;
  });
  const day = new Date(d0 + 12 * HOUR).toISOString().slice(0, 10);
  const hm = (ms) => { const p = new Date(ms - d0); return p.getUTCHours() * 60 + p.getUTCMinutes(); };
  const toMin = (s) => +s.slice(0, 2) * 60 + +s.slice(3, 5);
  const events = (ctx.events || []).filter((e) => e.date === day && (!e.from || (hm(end) > toMin(e.from) && hm(start) < toMin(e.to ?? '23:59'))));

  // ---- Live gauge: present only when the real water differs from the tables by enough to matter
  let live = null;
  if (ctx.live) {
    const L = CONFIG.live;
    const near = start - ctx.live.asOf <= 4 * HOUR && ctx.live.asOf - end <= 4 * HOUR;
    const offsetM = near && Math.abs(ctx.live.offsetM) >= L.minOffsetM ? ctx.live.offsetM : null;
    const recent = prev && start - prev.t <= 6 * HOUR ? [prev] : [];
    const seen = [...recent, ...turns]
      .filter((k) => k.observed && Math.abs(k.t - k.predicted.t) >= L.minShiftMin * MIN)
      .map((k) => ({ type: k.type, t: k.t, tableTime: k.predicted.t, minutes: Math.round((k.t - k.predicted.t) / MIN) })); // minutes < 0 = early
    if (offsetM != null || seen.length) live = { offsetM, asOf: ctx.live.asOf, turns: seen };
  }

  // ---- Which boats can go out: 'go' | 'caution' | 'warning' for a single, a double and a quad
  let boats = null;
  if (wind && sky) {
    const thunder = w.some((x) => x.code >= 95);
    sky.thunder = thunder;
    boats = {};
    for (const cls of ['single', 'double', 'quad']) {
      const lim = CONFIG.boats[cls], cm = wind.waves.height * 100;
      const over = (l) => wind.sustainedMax >= l.wind || wind.gust >= l.gust || cm >= l.waves;
      let state = 'go';
      if (over(lim.caution) || wind.againstTide || sky.fog === 'fog' || tideOut.low === 'veryLow') state = 'caution';
      if (over(lim.warning) || (wind.whiteHorses && cls !== 'quad') || sky.fog === 'dense' || thunder) state = 'warning';
      boats[cls] = state;
    }
  }

  const ideal = !!(wind && wind.low && !tideOut.low && !sky.rain && !sky.fog);

  return { start, end, tide: tideOut, light, moon: { ...moon, name: moonName(moon.phase) }, wind, sky, uv, pollen, spills, events, live, boats, ideal };
}
