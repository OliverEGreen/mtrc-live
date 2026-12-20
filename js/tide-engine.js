// Harmonic tide prediction engine.
//   h(t) = Z0 + Σ f·H·cos(V + u − g)
// V   = equilibrium argument from Doodson multipliers (τ, s, h, p, N', p′) plus a fixed phase offset
// f,u = 18.6-year nodal corrections (Schureman)
// H,g = amplitude (m) and Greenwich phase lag (deg) for the port

const D2R = Math.PI / 180;

// Astronomical constituents: name → [ [τ, s, h, p, N', p′], phase offset (deg), nodal class ]
const BASE = {
  SA:      [[0, 0, 1, 0, 0, -1], 0, 'one'],
  SSA:     [[0, 0, 2, 0, 0, 0], 0, 'one'],
  MM:      [[0, 1, 0, -1, 0, 0], 0, 'Mm'],
  MF:      [[0, 2, 0, 0, 0, 0], 0, 'Mf'],
  '2Q1':   [[1, -3, 0, 2, 0, 0], -90, 'O1'],
  SIGMA1:  [[1, -3, 2, 0, 0, 0], -90, 'O1'],
  Q1:      [[1, -2, 0, 1, 0, 0], -90, 'O1'],
  RHO1:    [[1, -2, 2, -1, 0, 0], -90, 'O1'],
  O1:      [[1, -1, 0, 0, 0, 0], -90, 'O1'],
  P1:      [[1, 1, -2, 0, 0, 0], -90, 'one'],
  S1:      [[1, 1, -1, 0, 0, 0], 0, 'one'],
  K1:      [[1, 1, 0, 0, 0, 0], 90, 'K1'],
  J1:      [[1, 2, 0, -1, 0, 0], 90, 'J1'],
  OO1:     [[1, 3, 0, 0, 0, 0], 90, 'OO1'],
  EPS2:    [[2, -3, 2, 1, 0, 0], 0, 'M2'],
  '2N2':   [[2, -2, 0, 2, 0, 0], 0, 'M2'],
  MU2:     [[2, -2, 2, 0, 0, 0], 0, 'M2'],
  N2:      [[2, -1, 0, 1, 0, 0], 0, 'M2'],
  NU2:     [[2, -1, 2, -1, 0, 0], 0, 'M2'],
  MA2:     [[2, 0, -1, 0, 0, 0], 0, 'M2'],
  M2:      [[2, 0, 0, 0, 0, 0], 0, 'M2'],
  MB2:     [[2, 0, 1, 0, 0, 0], 0, 'M2'],
  LAMBDA2: [[2, 1, -2, 1, 0, 0], 180, 'M2'],
  L2:      [[2, 1, 0, -1, 0, 0], 180, 'L2'],
  T2:      [[2, 2, -3, 0, 0, 1], 0, 'one'],
  S2:      [[2, 2, -2, 0, 0, 0], 0, 'one'],
  R2:      [[2, 2, -1, 0, 0, -1], 180, 'one'],
  K2:      [[2, 2, 0, 0, 0, 0], 0, 'K2'],
  M3:      [[3, 0, 0, 0, 0, 0], 0, 'M3'],
};

// Shallow-water (compound) constituents: name → { base constituent: signed count }
const COMPOUND = {
  MSF: { S2: 1, M2: -1 },
  OQ2: { O1: 1, Q1: 1 }, MSK2: { M2: 1, S2: 1, K2: -1 }, MKS2: { M2: 1, K2: 1, S2: -1 },
  MSN2: { M2: 1, S2: 1, N2: -1 }, KJ2: { K1: 1, J1: 1 }, '2SM2': { S2: 2, M2: -1 },
  MO3: { M2: 1, O1: 1 }, SO3: { S2: 1, O1: 1 }, MK3: { M2: 1, K1: 1 }, SK3: { S2: 1, K1: 1 }, '2MK3': { M2: 2, K1: -1 },
  N4: { N2: 2 }, '3MS4': { M2: 3, S2: -1 }, MN4: { M2: 1, N2: 1 }, MNU4: { M2: 1, NU2: 1 }, M4: { M2: 2 },
  SN4: { S2: 1, N2: 1 }, MS4: { M2: 1, S2: 1 }, MK4: { M2: 1, K2: 1 }, '2MSN4': { M2: 2, S2: 1, N2: -1 },
  S4: { S2: 2 }, SK4: { S2: 1, K2: 1 },
  '2MO5': { M2: 2, O1: 1 }, '2MK5': { M2: 2, K1: 1 },
  '2NM6': { N2: 2, M2: 1 }, '4MS6': { M2: 4, S2: -1 }, '2MN6': { M2: 2, N2: 1 }, M6: { M2: 3 }, '4MN6': { M2: 4, N2: -1 },
  MSN6: { M2: 1, S2: 1, N2: 1 }, '2MS6': { M2: 2, S2: 1 }, '2MK6': { M2: 2, K2: 1 }, '2SM6': { S2: 2, M2: 1 }, MSK6: { M2: 1, S2: 1, K2: 1 },
  '3MK7': { M2: 3, K1: 1 },
  '2MN8': { M2: 2, N2: 2 }, '3MN8': { M2: 3, N2: 1 }, M8: { M2: 4 }, '2MSN8': { M2: 2, S2: 1, N2: 1 },
  '3MS8': { M2: 3, S2: 1 }, '2MS8': { M2: 2, S2: 2 }, '3MK8': { M2: 3, K2: 1 },
  '4MN10': { M2: 4, N2: 1 }, M10: { M2: 5 }, '3MSN10': { M2: 3, S2: 1, N2: 1 }, '4MS10': { M2: 4, S2: 1 }, '3M2S10': { M2: 3, S2: 2 },
  '5MN12': { M2: 5, N2: 1 }, M12: { M2: 6 }, '5MS12': { M2: 5, S2: 1 }, '4M2S12': { M2: 4, S2: 2 },
};

// name → { d: Doodson multipliers, off: phase offset, nod: [[class, signed power], …] }
export const CONSTITUENTS = {};
for (const [name, [d, off, cls]] of Object.entries(BASE)) {
  CONSTITUENTS[name] = { d, off, nod: cls === 'one' ? [] : [[cls, 1]] };
}
for (const [name, parts] of Object.entries(COMPOUND)) {
  const d = [0, 0, 0, 0, 0, 0];
  let off = 0;
  const nod = {};
  for (const [b, k] of Object.entries(parts)) {
    const [bd, boff, bcls] = BASE[b];
    bd.forEach((v, i) => { d[i] += k * v; });
    off += k * boff;
    if (bcls !== 'one') nod[bcls] = (nod[bcls] || 0) + k;
  }
  CONSTITUENTS[name] = { d, off, nod: Object.entries(nod) };
}

// Mean astronomical longitudes (deg) at time tMs (ms since Unix epoch, UTC). Meeus.
export function astro(tMs) {
  const days = tMs / 86400000 - 10957.5; // days from J2000.0
  const T = days / 36525;
  const s = 218.3164477 + 481267.88123421 * T - 0.0015786 * T * T;
  const h = 280.4664567 + 36000.76982779 * T + 0.0003032 * T * T;
  const p = 83.3532465 + 4069.0137287 * T - 0.01032 * T * T;
  const N = 125.0445479 - 1934.1362891 * T + 0.0020754 * T * T;
  const pp = 282.93735 + 1.71946 * T + 0.00046 * T * T;
  const dayFrac = (((tMs % 86400000) + 86400000) % 86400000) / 86400000;
  const tau = 360 * dayFrac + h - s; // mean lunar time angle
  return { tau, s, h, p, N, pp };
}

// Nodal factor f and phase correction u (deg) for each nodal class.
export function nodal(a) {
  const N = a.N * D2R;
  const w = 23.452 * D2R, i = 5.145 * D2R;
  const cosI = Math.cos(w) * Math.cos(i) - Math.sin(w) * Math.sin(i) * Math.cos(N);
  const I = Math.acos(cosI);
  const sinI = Math.sin(I);
  const nu = Math.asin((Math.sin(i) * Math.sin(N)) / sinI);
  let xi = N - 2 * Math.atan2(0.64412 * Math.sin(N / 2), Math.cos(N / 2)) - nu;
  xi = Math.atan2(Math.sin(xi), Math.cos(xi));
  const nuP = Math.atan2(Math.sin(2 * I) * Math.sin(nu), Math.sin(2 * I) * Math.cos(nu) + 0.3347);
  const nuPP2 = Math.atan2(sinI * sinI * Math.sin(2 * nu), sinI * sinI * Math.cos(2 * nu) + 0.0727);
  const P = a.p * D2R - xi;
  const tanHalfI2 = Math.tan(I / 2) ** 2;
  const fM2 = Math.cos(I / 2) ** 4 / 0.91544;
  const uM2 = (2 * xi - 2 * nu) / D2R;
  const raInv = Math.sqrt(1 - 12 * tanHalfI2 * Math.cos(2 * P) + 36 * tanHalfI2 * tanHalfI2);
  const R = Math.atan2(Math.sin(2 * P), 1 / (6 * tanHalfI2) - Math.cos(2 * P));
  return {
    M2: [fM2, uM2],
    M3: [Math.cos(I / 2) ** 6 / 0.8758, (3 * xi - 3 * nu) / D2R],
    O1: [(sinI * Math.cos(I / 2) ** 2) / 0.37988, (2 * xi - nu) / D2R],
    K1: [Math.sqrt(0.8965 * Math.sin(2 * I) ** 2 + 0.6001 * Math.sin(2 * I) * Math.cos(nu) + 0.1006), -nuP / D2R],
    K2: [Math.sqrt(19.0444 * sinI ** 4 + 2.7702 * sinI * sinI * Math.cos(2 * nu) + 0.0981), -nuPP2 / D2R],
    J1: [Math.sin(2 * I) / 0.72137, -nu / D2R],
    OO1: [(sinI * Math.sin(I / 2) ** 2) / 0.016358, (-2 * xi - nu) / D2R],
    Mf: [(sinI * sinI) / 0.1578, (-2 * xi) / D2R],
    Mm: [(2 / 3 - sinI * sinI) / 0.5021, 0],
    L2: [fM2 * raInv, uM2 - R / D2R],
  };
}

// f and u for one constituent given the class table from nodal().
export function nodalOf(def, classes) {
  let f = 1, u = 0;
  for (const [cls, k] of def.nod) {
    f *= classes[cls][0] ** Math.abs(k);
    u += k * classes[cls][1];
  }
  return [f, u];
}

const SPEEDS = [14.4920521, 0.5490165, 0.0410686, 0.0046418, 0.0022064, 0.000002];
// Angular speed in degrees per hour.
export function speedOf(name) {
  return CONSTITUENTS[name].d.reduce((sum, k, idx) => sum + k * SPEEDS[idx], 0);
}

// Build a predictor for a port: { z0, constituents: { NAME: [H metres, g deg] } }
export function makePredictor(port) {
  const names = Object.keys(port.constituents).filter((n) => CONSTITUENTS[n]);
  const n = names.length;
  const H = names.map((k) => port.constituents[k][0]);
  const g = names.map((k) => port.constituents[k][1]);
  const defs = names.map((k) => CONSTITUENTS[k]);
  let cacheDay = null;
  const cf = new Float64Array(n), cu = new Float64Array(n);

  function height(tMs) {
    const day = Math.floor(tMs / 86400000);
    if (day !== cacheDay) {
      const classes = nodal(astro((day + 0.5) * 86400000));
      for (let k = 0; k < n; k++) { const [f, u] = nodalOf(defs[k], classes); cf[k] = f * H[k]; cu[k] = u - g[k] + defs[k].off; }
      cacheDay = day;
    }
    const a = astro(tMs);
    const mN = -a.N;
    let sum = port.z0;
    for (let k = 0; k < n; k++) {
      const d = defs[k].d;
      const V = d[0] * a.tau + d[1] * a.s + d[2] * a.h + d[3] * a.p + d[4] * mN + d[5] * a.pp;
      sum += cf[k] * Math.cos((V + cu[k]) * D2R);
    }
    return sum;
  }

  // High and low waters between two times: [{ t, h, type: 'high' | 'low' }]
  function extremes(fromMs, toMs) {
    const out = [];
    const step = 600000;
    let t0 = fromMs - step, h0 = height(t0), t1 = fromMs, h1 = height(t1);
    for (let t2 = fromMs + step; t2 <= toMs + step; t2 += step) {
      const h2 = height(t2);
      const isHigh = h1 > h0 && h1 >= h2, isLow = h1 < h0 && h1 <= h2;
      if (isHigh || isLow) {
        const sign = isHigh ? -1 : 1, gr = 0.6180339887;
        let a = t0, b = t2, c = b - gr * (b - a), d = a + gr * (b - a);
        let fc = sign * height(c), fd = sign * height(d);
        while (b - a > 10000) {
          if (fc < fd) { b = d; d = c; fd = fc; c = b - gr * (b - a); fc = sign * height(c); }
          else { a = c; c = d; fc = fd; d = a + gr * (b - a); fd = sign * height(d); }
        }
        const t = (a + b) / 2;
        if (t >= fromMs && t <= toMs) out.push({ t, h: height(t), type: isHigh ? 'high' : 'low' });
      }
      t0 = t1; h0 = h1; t1 = t2; h1 = h2;
    }
    // collapse small wiggles (stands and double highs) to the dominant turning point
    for (let i = 1; i < out.length - 1; i++) {
      if (out[i + 1].t - out[i - 1].t < 4 * 3600000 && out[i - 1].type === out[i + 1].type) {
        const keepFirst = out[i - 1].type === 'high' ? out[i - 1].h >= out[i + 1].h : out[i - 1].h <= out[i + 1].h;
        out.splice(keepFirst ? i : i - 1, 2);
        i = Math.max(0, i - 2);
      }
    }
    return out;
  }

  return { height, extremes, names };
}
