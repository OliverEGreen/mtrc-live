// All times shown in the app are UK local time (Europe/London), whatever the phone is set to.
const TZ = 'Europe/London';
const partsFmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: TZ, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', weekday: 'short',
});

export const MIN = 60000;
export const HOUR = 3600000;
export const DAY = 86400000;

function slowParts(ms) {
  const p = {};
  for (const x of partsFmt.formatToParts(new Date(ms))) p[x.type] = x.value;
  return { y: +p.year, m: +p.month, d: +p.day, hh: +p.hour, mm: +p.minute, wd: p.weekday };
}
// The browser's date formatter is slow, and the page asks it for thousands of times on each redraw. London is a whole number
// of hours ahead of UTC, changing only at 01:00 UTC on the clock-change days, so the gap is asked for once for each UTC hour
// and kept; the date and time are then plain arithmetic, the same to the minute.
const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], gaps = new Map();
function gapAt(ms) {
  const h = Math.floor(ms / HOUR);
  let g = gaps.get(h);
  if (g === undefined) { if (gaps.size > 20000) gaps.clear(); const p = slowParts(h * HOUR); g = Date.UTC(p.y, p.m - 1, p.d, p.hh, p.mm) - h * HOUR; gaps.set(h, g); }
  return g;
}
export function parts(ms) {
  const t = new Date(Math.floor(ms / MIN) * MIN + gapAt(ms));
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate(), hh: t.getUTCHours(), mm: t.getUTCMinutes(), wd: WD[t.getUTCDay()] };
}

function offsetMs(ms) {
  const p = parts(ms);
  return Date.UTC(p.y, p.m - 1, p.d, p.hh, p.mm) - Math.floor(ms / MIN) * MIN;
}

// Epoch ms for a London wall-clock time.
export function londonTime(y, m, d, hh = 0, mm = 0) {
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  let t = guess - offsetMs(guess);
  t = guess - offsetMs(t);
  return t;
}

export function dayStart(ms) {
  const p = parts(ms);
  return londonTime(p.y, p.m, p.d);
}

export function addDays(dayStartMs, n) {
  const p = parts(dayStartMs + 12 * HOUR);
  const d = new Date(Date.UTC(p.y, p.m - 1, p.d + n));
  return londonTime(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}

export function hhmm(ms) {
  const p = parts(ms);
  return `${String(p.hh).padStart(2, '0')}:${String(p.mm).padStart(2, '0')}`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function dayLabel(ms, nowMs = Date.now()) {
  const diff = Math.round((dayStart(ms) - dayStart(nowMs)) / DAY);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  const p = parts(ms);
  return `${p.wd} ${p.d} ${MONTHS[p.m - 1]}`;
}
export function shortDay(ms) {
  const p = parts(ms);
  return { wd: p.wd, d: p.d, mon: MONTHS[p.m - 1] };
}

export const roundTo = (ms, stepMin) => Math.round(ms / (stepMin * MIN)) * stepMin * MIN;
export const floorTo = (ms, stepMin) => Math.floor(ms / (stepMin * MIN)) * stepMin * MIN;
