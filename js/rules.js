// Turns tide, weather and light into the facts a rower needs for one outing.
// No wording or presentation lives here: assess() returns numbers, times and plain codes.
import { CONFIG } from './config.js?v=20261221185950';
import { MIN, HOUR, DAY, dayStart, parts } from './time.js?v=20261221185950';
import { weatherAt, airBetween } from './data.js?v=20261221185950';
import { sunAltitude, sunTimes, moonPhase, moonName } from './sun.js?v=20261221185950';

const COMPASS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
export const compass = (deg) => COMPASS[Math.round((((deg % 360) + 360) % 360) / 22.5) % 16];

// Rochester tidal range percentiles from a year of predictions (tools/calibrate-tide.mjs check)
const RANGE_NEAP = 3.6, RANGE_SPRING = 5.64;

// Oliver, 20 Dec 2026: below 0.5 m is a warning, below 0.3 m is extremely low ("you basically can't row when it's 0.1").
// Judged on the height as it is shown, to one decimal place, so the flag never disagrees with the figure beside it.
export function lowLevel(h) {
  const shown = Math.round(h * 10) / 10;
  return shown < CONFIG.tide.veryLow ? 'veryLow' : shown < CONFIG.tide.low ? 'low' : null;
}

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
export function waveEstimate(windMph, windFromDeg, rate, ebb = CONFIG.reaches[0].ebbTowards) {
  const g = 9.81, rad = Math.PI / 180;
  const U = windMph * 0.44704;
  if (U < 1.5) return { height: 0, breaking: false };
  const windTo = windFromDeg + 180;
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
// Navigation pattern between two moments: [{ pattern, from }]. It can only change at a turn of the tide or where
// the falling water crosses the wood, so the changes are timed from those exact moments.
export function phasesBetween(tide, from, to) {
  const at = [...tide.events(from, to).map((k) => k.t), ...tide.crossings(CONFIG.tide.wood, from, to).filter((c) => c.dir === 'falling').map((c) => c.t)];
  const cuts = [from, ...at.filter((t) => t > from && t < to).sort((a, b) => a - b), to], phases = [];
  for (let i = 0; i < cuts.length - 1; i++) {
    const p = patternAt(tide, (cuts[i] + cuts[i + 1]) / 2);
    if (!phases.length || phases[phases.length - 1].pattern !== p) phases.push({ pattern: p, from: cuts[i] });
  }
  return phases;
}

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
  const phases = phasesBetween(tide, start, end);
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
    low: lowLevel(lowest.h),                                     // 'veryLow' below 0.3 m, 'low' below 0.5 m, else null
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
  // rain over the outing: the four quarter-hour totals that make it up
  const rates = [];
  for (let t = start; t < end; t += 15 * MIN) rates.push(weatherAt(wx, t + 7 * MIN)?.rate);
  // a gap in any series is "no forecast", never a zero
  if (rates.every(Number.isFinite) && w.every((x) => x && [x.wind, x.gust, x.dir, x.temp, x.feels, x.vis, x.cloud].every(Number.isFinite))) {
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
      vsTide: sustained >= CONFIG.wind.vsTideMin ? perReach[0].vsTide : null,
      reaches: perReach.map(({ id, from, to, vsTide }) => ({ id, from, to, vsTide })),   // the same, stretch by stretch
      againstTide: against > w.length / 3 && maxAgainst >= CONFIG.wind.againstTide,
      whiteHorses: against > w.length / 3 && maxAgainst >= CONFIG.wind.whiteHorses,
      low: sustained < CONFIG.wind.calm && Math.max(...w.map((x) => x.gust)) < CONFIG.wind.gustCalm,
    };
    const est = w.map((x, i) => waveEstimate(x.wind, x.dir, levels[i].rate));
    wind.waves = { height: Math.max(...est.map((e) => e.height)), breaking: est.filter((e) => e.breaking).length > est.length / 3 };   // an estimate
    const mm = rates.reduce((sum, r) => sum + r / 4, 0), peak = Math.max(...rates);   // the word comes from the same quarter-hours as the total
    const R = CONFIG.rain;
    const visMin = Math.min(...w.map((x) => x.vis));
    const coldest = w.reduce((a, b) => (b.feels < a.feels ? b : a));
    const V = CONFIG.visibility;
    sky = {
      rainMm: mm, rainPeak: peak, rainChance: Math.max(...w.map((x) => x.pop ?? 0)),
      rainShowery: rates.some((r) => r < R.drizzle) || w.some((x) => x.code >= 80 && x.code <= 82),   // dry spells within the hour, or the forecast calls it showers
      rain: peak < R.drizzle ? null : peak < R.light ? 'drizzle' : peak < R.moderate ? 'light' : peak < R.heavy ? 'moderate' : 'heavy',
      visibility: visMin, fog: visMin < V.dense ? 'dense' : visMin < V.fog ? 'fog' : visMin < V.mist ? 'mist' : null,
      temp: w[0].temp, feels: coldest.feels, feelsTemp: coldest.temp, cloud: w.reduce((s, x) => s + x.cloud, 0) / w.length,
      code: w[Math.floor(w.length / 2)].code,
    };
  }

  // ---- UV and pollen: present only when high
  const air = airBetween(ctx.air, start, end);
  let uv = null, pollen = null;
  if (air) {
    const u = air.uv == null ? null : Math.round(air.uv);
    if (u != null && u >= CONFIG.uv.high) uv = { index: u, level: u >= 11 ? 'extreme' : u >= 8 ? 'veryHigh' : 'high' };
    for (const type of ['grass', 'birch', 'alder']) {
      const v = air[type], [, hi, very] = CONFIG.pollen[type];
      if (v != null && v >= hi && (!pollen || v / hi > pollen.value / CONFIG.pollen[pollen.type][1])) pollen = { type, value: v, level: v >= very ? 'veryHigh' : 'high' };
    }
  }

  // ---- Sewage spills and river events (only ever present when something is actually happening)
  // A spill is kept only if we are likely to meet its water on the row. Water released at time τ from a
  // point `along` km from the club is carried by the tide to about along − k·(h(t) − h(τ)) at time t.
  // Each outfall is judged on its own start and end. `spills` are the ones we are likely to meet; `spillsAway` are
  // running at this hour but not expected to reach the row, so the page never has to say "None" over them.
  const S = CONFIG.sewage, nowMs = ctx.now ?? Date.now();
  const at = start <= nowMs && nowMs < end ? nowMs : start;   // the moment "running" is judged at: now in the present hour, else the start of the hour
  const spills = [], spillsAway = [];
  for (const o of ctx.overflows || []) {
    const stop = o.active ? Infinity : o.end;                 // with no end reported it is running until the feed says otherwise
    if (!(stop >= o.start) || (o.active && nowMs - o.start > S.stuckDays * DAY)) continue;   // a record "running" for over a week is stuck, not a spill
    const relEnd = Math.min(nowMs, stop);                     // nothing released later than now can be known
    if (start > relEnd + S.recentHours * HOUR || end < o.start) continue;
    let met = false;
    for (let t = start; t <= end && !met; t += 10 * MIN) {
      const hNow = tide.height(t);
      for (let tau = Math.max(o.start, start - S.recentHours * HOUR); tau <= Math.min(relEnd, t); tau += 20 * MIN) {   // water released over a day before the row is not counted
        const x = o.along - S.kmPerMetre * (hNow - tide.height(tau));
        if (x >= -S.rowUpriverKm - S.marginKm && x <= S.marginKm) { met = true; break; }
      }
    }
    const s = { ...o, running: o.start < end && at < stop };
    if (met) spills.push(s); else if (s.running) spillsAway.push(s);
  }
  const day = new Date(d0 + 12 * HOUR).toISOString().slice(0, 10);
  const hm = (ms) => { const p = parts(ms); return (dayStart(ms) > d0 ? 1440 : 0) + p.hh * 60 + p.mm; };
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
  let boats = null, boatsWhy = null;
  if (wind && sky) {
    const thunder = w.some((x) => x.code >= 95);
    sky.thunder = thunder;
    boats = {}; boatsWhy = {};
    for (const cls of ['single', 'double', 'quad']) {
      const lim = CONFIG.boats[cls], cm = wind.waves.height * 100;
      // Each reason is named by the very test that raises it, so the explanation can never differ from the verdict.
      const over = (l) => [wind.sustainedMax >= l.wind && 'wind', wind.gust >= l.gust && 'gust', cm >= l.waves && 'waves'];
      const caution = [...over(lim.caution), wind.againstTide && 'againstTide', sky.fog === 'fog' && 'fog', tideOut.low && 'low'].filter(Boolean);
      const warning = [tideOut.low === 'veryLow' && 'veryLow', ...over(lim.warning), wind.whiteHorses && cls !== 'quad' && 'whiteHorses', sky.fog === 'dense' && 'denseFog', thunder && 'thunder'].filter(Boolean);
      boats[cls] = warning.length ? 'warning' : caution.length ? 'caution' : 'go';
      boatsWhy[cls] = warning.length ? warning : caution;        // the reasons for the state shown: [] for 'go'
    }
  }

  const ideal = !!(wind && wind.low && !tideOut.low && !sky.rain && !sky.fog && !light.lightsNeeded && !spills.length && wind.vsTide !== 'against' && wind.waves.height < 0.03);   // never beside a line that contradicts it: dark, a spill, wind against tide, chop

  return { start, end, tide: tideOut, light, moon: { ...moon, name: moonName(moon.phase) }, wind, sky, uv, pollen, spills, spillsAway, events, live, boats, boatsWhy, ideal };
}

// A storm: gusts at or above the do-not-boat limit, or thunder.
export const storm = (o) => !!(o && o.wind && o.sky && (o.wind.gust >= CONFIG.wind.gustSevere || o.sky.thunder));

// How rowable an outing is, 0 to 100: 100 less points for each condition, weighted by CONFIG.rowability.
// Returns null with no forecast; otherwise { score, off: [{ key, points }] }, the biggest loss first.
export function rowability(o) {
  if (!o || !o.wind || !o.sky) return null;
  const R = CONFIG.rowability, off = [];
  const ramp = ([a, b, pts], v) => pts * Math.max(0, Math.min(1, (v - a) / (b - a)));
  const take = (key, points) => { if (points > 0.5) off.push({ key, points: Math.round(points) }); };
  take('wind', ramp(R.wind, o.wind.sustainedMax));
  take('gust', ramp(R.gust, o.wind.gust));
  take('waves', ramp(R.waves, o.wind.waves.height * 100));
  take('cold', ramp(R.cold, o.sky.feels));
  if (o.wind.whiteHorses) take('whiteHorses', R.whiteHorses); else if (o.wind.againstTide) take('againstTide', R.againstTide);
  if (o.tide.low) take(o.tide.low, R[o.tide.low]); else if (o.tide.belowWood) take('belowWood', R.belowWood);
  if (o.sky.fog) take(o.sky.fog, R[o.sky.fog]);
  if (o.wind.gust >= CONFIG.wind.gustSevere) take('storm', R.storm);
  if (o.sky.thunder) take('thunder', R.storm);
  if (o.sky.rain) take('rain', R.rain[o.sky.rain]);
  if (o.light.state === 'dark') take('dark', R.dark); else if (o.light.lightsNeeded) take('dusk', R.dusk);
  if (o.spills.length) take('spill', R.spill);
  off.sort((a, b) => b.points - a.points);
  return { score: Math.max(0, 100 - off.reduce((s, x) => s + x.points, 0)), off, storm: storm(o) };
}

