// Dates with special significance: UK bank holidays (the government's own list) and the
// solstices and equinoxes (worked out from the sun's position). Ordinary days return nothing.
import { DAY, parts, addDays } from './time.js?v=20261220225018';

const RAD = Math.PI / 180;

// Apparent ecliptic longitude of the sun in degrees (Meeus, low precision: good to about a minute of arc).
function sunLongitude(ms) {
  const T = (ms / DAY - 10957.5) / 36525;
  const L0 = 280.46646 + 36000.76983 * T + 0.0003032 * T * T;
  const M = (357.52911 + 35999.05029 * T - 0.0001537 * T * T) * RAD;
  const C = (1.914602 - 0.004817 * T - 0.000014 * T * T) * Math.sin(M) + (0.019993 - 0.000101 * T) * Math.sin(2 * M) + 0.000289 * Math.sin(3 * M);
  const omega = (125.04 - 1934.136 * T) * RAD;
  return (((L0 + C - 0.00569 - 0.00478 * Math.sin(omega)) % 360) + 360) % 360;
}

const SEASONS = ['Spring Equinox', 'Summer Solstice', 'Autumn Equinox', 'Winter Solstice'];
function seasonNote(dayStartMs) {
  const a = Math.floor(sunLongitude(dayStartMs) / 90), b = Math.floor(sunLongitude(addDays(dayStartMs, 1)) / 90);
  return a !== b ? SEASONS[b] : null;
}

const FIXED = { '12-25': 'Christmas Day', '12-26': 'Boxing Day', '01-01': 'New Year’s Day' };

// England and Wales bank holidays as { 'YYYY-MM-DD': title }.
export async function fetchHolidays() {
  const res = await fetch('https://www.gov.uk/bank-holidays.json');
  if (!res.ok) throw new Error(`bank holidays ${res.status}`);
  const d = await res.json();
  const out = {};
  for (const e of d['england-and-wales'].events) out[e.date] = e.notes ? `${e.title} (${e.notes.toLowerCase()})` : e.title;
  return out;
}

// Notes for the UK day starting at dayStartMs: [] on an ordinary day.
export function dayNotes(dayStartMs, holidays = {}) {
  const p = parts(dayStartMs + DAY / 2);
  const md = `${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`;
  const notes = [];
  const holiday = holidays[`${p.y}-${md}`] || FIXED[md];
  if (holiday) notes.push(holiday);
  const season = seasonNote(dayStartMs);
  if (season) notes.push(season);
  return notes;
}
