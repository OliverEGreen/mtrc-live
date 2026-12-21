// Tide predictions for Rochester (Strood Pier) and Sheerness.
//
// How it works
// 1. A harmonic curve for Sheerness built from 32 years of gauge data (TICON-4 constants)
//    gives a physically realistic tide shape.
// 2. A learned correction at each high and low water lines the turning points up with the
//    official (UKHO) Sheerness predictions, which include shallow-water adjustments.
// 3. Rochester (Strood Pier) is an Admiralty "secondary port" of Sheerness: its official
//    predictions are Sheerness plus fixed differences. Those rules are applied here.
// 4. The realistic curve is stretched between the turning points to give a continuous level.
// 5. Optionally a live correction from the Sheerness gauge shifts the curve to match what
//    the water is actually doing today.
import { makePredictor, astro } from './tide-engine.js?v=20261221180749';
import { MODEL } from './tide-model.js?v=20261221180749';
import { HOUR, MIN } from './time.js?v=20261221180749';

const D2R = Math.PI / 180;
const base = makePredictor(MODEL.base);
const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };

// Slowly varying astronomical arguments used by the turning-point correction.
export function eventFeatures(ex, i) {
  const a = astro(ex[i].t);
  const A = [
    2 * (a.s - a.h), 4 * (a.s - a.h), 6 * (a.s - a.h), a.s - a.p, 2 * (a.s - a.p),
    a.s - 2 * a.h + a.p, 3 * a.s - 2 * a.h - a.p, 2 * a.s, a.h, 2 * a.h,
    a.s + a.p - 2 * a.h, 4 * a.s - 2 * a.p - 2 * a.h,
    a.tau + a.s, a.tau - a.s, a.tau + a.s - 2 * a.h, a.tau - 2 * a.s + a.p,
    3 * a.tau, 3 * a.tau - 2 * a.s + 2 * a.h,
  ];
  const f = [1];
  for (const x of A) f.push(Math.cos(x * D2R), Math.sin(x * D2R));
  const R1 = Math.abs(ex[i].h - ex[i - 1].h) - 4.2, R2 = Math.abs(ex[i + 1].h - ex[i].h) - 4.2;
  const D1 = (ex[i].t - ex[i - 1].t) / HOUR - 6.2, D2 = (ex[i + 1].t - ex[i].t) / HOUR - 6.2;
  const hb = ex[i].h;
  f.push(R1, R1 * R1, R2, R2 * R2, R1 * R2, D1, D2, D1 * D1, D2 * D2, hb, hb * hb, R1 * D1, R2 * D2, R1 ** 3, R2 ** 3);
  return f;
}

// Raw turning points of the base curve, with enough margin to compute features.
export function baseExtremes(fromMs, toMs) {
  return base.extremes(fromMs - 30 * HOUR, toMs + 30 * HOUR);
}

// Admiralty secondary-port differences, Rochester (Strood Pier) on Sheerness.
// High water: +18 min, +0.20 m. Low water: +18 min when Sheerness LW is at 02:00/14:00 UT,
// +28 min at 07:00/19:00 UT, interpolated between; height 10/9·h − 0.367 m.
export function lowWaterLagMin(tMs) {
  const x = ((((tMs / HOUR - 2) % 12) + 12) % 12);
  return x <= 5 ? 18 + 2 * x : 28 - (x - 5) * (10 / 7);
}
function toRochester(k) {
  if (k.type === 'high') return { ...k, t: k.t + 18 * MIN, h: k.h + 0.2 };
  return { ...k, t: k.t + lowWaterLagMin(k.t) * MIN, h: k.h * (10 / 9) - 0.3667 };
}

function makeCurve(knots, lift = null) {
  // knots: [{ type, t, h, tb, hb }] sorted by t; tb/hb are the matching base-curve turning points
  // lift(t): extra height added all along the curve (the live correction); the turning points handed back carry it too
  function seg(t) {
    let lo = 0, hi = knots.length - 2;
    if (t <= knots[0].t) return 0;
    if (t >= knots[hi + 1].t) return hi;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (knots[mid].t <= t) lo = mid; else hi = mid - 1; }
    return lo;
  }
  // Heights are asked for again and again at the same moments (every outing scored looks at the same ten-minute marks), so each
  // is kept once worked out. The curve is rebuilt whenever new data comes in, so nothing kept outlives the data it came from.
  const kept = new Map();
  function height(t) {
    let h = kept.get(t);
    if (h === undefined) { if (kept.size > 60000) kept.clear(); h = heightAt(t); kept.set(t, h); }
    return h;
  }
  function heightAt(t) {
    const i = seg(t), a = knots[i], b = knots[i + 1];
    const u = Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t)));
    const v = (base.height(a.tb + u * (b.tb - a.tb)) - a.hb) / (b.hb - a.hb);
    return a.h + v * (b.h - a.h) + (lift ? lift(t) : 0);
  }
  const shown = lift ? knots.map((k) => ({ ...k, h: k.h + lift(k.t) })) : knots;
  const rate = (t) => (height(t + 3 * MIN) - height(t - 3 * MIN)) / 0.1; // metres per hour
  const events = (fromMs, toMs) => shown.filter((k) => k.t >= fromMs && k.t <= toMs);
  function crossings(level, fromMs, toMs, step = 5 * MIN) {
    const out = [];
    let tPrev = fromMs, dPrev = height(tPrev) - level;
    for (let t = fromMs + step; t < toMs + step; t += step) {
      const tt = Math.min(t, toMs), d = height(tt) - level;
      if ((dPrev < 0) !== (d < 0)) {
        let a = tPrev, b = tt, fa = dPrev;
        while (b - a > 15000) { const m = (a + b) / 2, fm = height(m) - level; if ((fa < 0) === (fm < 0)) { a = m; fa = fm; } else b = m; }
        out.push({ t: (a + b) / 2, dir: d > dPrev ? 'rising' : 'falling' });
      }
      tPrev = tt; dPrev = d;
    }
    return out;
  }
  return { knots: shown, height, rate, events, crossings, from: knots[0].t, to: knots[knots.length - 1].t };
}

// Build tide tables covering [fromMs, toMs]. shiftMin/offsetM apply a live correction:
// shiftMin > 0 means the tide is running LATE by that many minutes; offsetM is extra height.
export function buildTide(fromMs, toMs) {
  const ex = baseExtremes(fromMs, toMs);
  const sheer = [];
  for (let i = 1; i < ex.length - 1; i++) {
    const c = MODEL.corr[ex[i].type], f = eventFeatures(ex, i);
    sheer.push({ type: ex[i].type, tb: ex[i].t, hb: ex[i].h, t: ex[i].t + dot(c.dt, f) * MIN, h: ex[i].h + dot(c.dh, f) });
  }
  const roch = sheer.map(toRochester);
  return { sheerness: makeCurve(sheer), rochester: makeCurve(roch) };
}

// ---- Live correction ------------------------------------------------------------------
// Back-tested on a month of Sheerness gauge data: the height the water is running above or
// below prediction over the last half hour predicts the next hour well (23 cm error down to
// 6–10 cm), and is of little use beyond about four hours. Turning TIMES cannot be forecast from
// the gauge, but once high or low water has been seen at Sheerness it reaches the club a
// consistent time later, so observed turns replace predicted ones.

// readings: [{ t, h }] metres above chart datum at Sheerness, oldest first.
export function estimateLive(sheerCurve, readings, nowMs = Date.now()) {
  if (!readings || readings.length < 2) return null;
  const asOf = readings[readings.length - 1].t;
  if (nowMs - asOf > 75 * MIN) return null; // gauge is stale
  const recent = readings.filter((r) => r.t >= asOf - 40 * MIN), turns = observedTurns(readings);
  const above = (curve) => recent.reduce((s, r) => s + r.h - curve.height(r.t), 0) / recent.length;
  // offsetM: how far the gauge stands above the tables. liftM: how far it stands above the curve once the turns
  // seen on the gauge are in it. liftM is what gets added, so the corrected curve passes through the latest readings.
  // (Adding offsetM to a curve whose turn had been moved could push the present level the wrong way: found 20 Dec 2026.)
  return { offsetM: above(sheerCurve), liftM: above(makeCurve(placeTurns(sheerCurve.knots, turns, (o) => o.t))), asOf, turns };
}

// The turning points with the ones seen on the gauge moved to when they were seen (`when` gives that time for this place).
function placeTurns(knots, turns, when) {
  return knots.map((k) => {
    const seen = (turns || []).find((o) => o.type === k.type && Math.abs(when(o) - k.t) < 90 * MIN);
    return { ...k, predicted: { t: k.t, h: k.h }, ...(seen ? { t: when(seen), observed: true } : {}) };
  }).sort((a, b) => a.t - b.t);
}

// Turning points actually seen in gauge readings (15-minute data): [{ type, t, h }]
export function observedTurns(readings) {
  const out = [];
  for (let i = 3; i < readings.length - 2; i++) {
    const w = readings.slice(i - 3, i + 3);
    if (w[5].t - w[0].t > 100 * MIN) continue;
    const v = readings[i].h;
    const isMax = w.every((r) => r.h <= v) && v - readings[i + 2].h > 0.015 && v - readings[i - 3].h > 0.03;
    const isMin = w.every((r) => r.h >= v) && readings[i + 2].h - v > 0.015 && readings[i - 3].h - v > 0.03;
    if (!isMax && !isMin) continue;
    // parabola through the five points around the turn
    const pts = readings.slice(i - 2, i + 3).map((r) => [(r.t - readings[i].t) / HOUR, r.h]);
    let s0 = 0, s1 = 0, s2 = 0, s3 = 0, s4 = 0, y0 = 0, y1 = 0, y2 = 0;
    for (const [x, y] of pts) { s0++; s1 += x; s2 += x * x; s3 += x ** 3; s4 += x ** 4; y0 += y; y1 += x * y; y2 += x * x * y; }
    const det = (m) => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
    const M = [[s4, s3, s2], [s3, s2, s1], [s2, s1, s0]], Y = [y2, y1, y0];
    const col = (k) => M.map((r, ri) => r.map((c, ci) => (ci === k ? Y[ri] : c)));
    const D = det(M), a = det(col(0)) / D, b = det(col(1)) / D, c = det(col(2)) / D;
    if (Math.abs(a) < 1e-6) continue;
    const xv = Math.max(-0.4, Math.min(0.4, -b / (2 * a)));
    const turn = { type: isMax ? 'high' : 'low', t: readings[i].t + xv * HOUR, h: c - (b * b) / (4 * a) };
    const last = out[out.length - 1];
    if (last && last.type === turn.type && turn.t - last.t < 3 * HOUR) continue;
    out.push(turn);
  }
  return out;
}

// When a turn seen at Sheerness reaches the club.
export function sheernessToClub(turn) {
  return turn.t + (turn.type === 'high' ? 18 : lowWaterLagMin(turn.t)) * MIN;
}

// A copy of the Rochester curve with the live correction applied: turns seen at Sheerness are moved to when they
// reach the club, and the height the gauge stands above that curve is added all along it, at full strength within
// an hour of the latest reading and fading out by four hours.
export function withLive(curve, live) {
  if (!live) return curve;
  const w = (t) => {
    const d = Math.abs(t - live.asOf) / HOUR;
    return d <= 1 ? 1 : d >= 4 ? 0 : 1 - (d - 1) / 3;
  };
  const by = live.liftM ?? live.offsetM;
  return makeCurve(placeTurns(curve.knots, live.turns, sheernessToClub), (t) => by * w(t));
}
