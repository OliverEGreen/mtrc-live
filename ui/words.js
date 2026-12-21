// Every word the screen shows, in one place. Wording comes from Oliver's brief, his sketch or the club's own
// site; where each came from is noted beside it. Nothing here is decided by the screen code.
import { hhmm, parts, dayStart, DAY } from '../js/time.js?v=20261221112459';

export const W = {
  title: 'MTRC',                                   // brief 1.1 "known as MTRC"
  crestAlt: 'Medway Towns Rowing Club',
  earlier: '10 minutes earlier',                   // brief 1.1 "navigate between 10 minute segments"
  later: '10 minutes later',
  toDark: 'Switch to dark',                        // brief 1.7 "dark/light mode toggle"
  toLight: 'Switch to light',
  today: 'Today',
  now: 'Now',                                      // brief 1.1 "current conditions"
  dayGroup: 'Day',
  hourGroup: 'Start hour',

  glance: 'Conditions at a glance',                // brief 1.2
  veryLow: 'Very low tide',                        // brief 1.2 "very low tidal conditions"
  low: (m) => `Tide below ${m} m`,                 // brief 1.2 "If the tide goes below 0.5m"
  atWood: 'At the wood on return',                 // brief 1.1 "coming back to the club when the water is at the wood"
  waterOff: (m, above) => `Water ${m} m ${above ? 'above' : 'below'} the tables`,   // brief 1.11 "Say so"
  turnOff: (type, min) => `${type === 'high' ? 'High' : 'Low'} water ${Math.abs(min)} minutes ${min < 0 ? 'early' : 'late'}`,
  lights: 'Lights needed',                         // brief 1.1 "lights are needed"
  // The club safety plan, "Rowing and Sculling at Night", word for word (brief section 4; 1.11 "Show the wording")
  night: 'All rowing/sculling boats must show lights after sunset. A white light, mounted on the boat to both bow and stern, must be shown. LED lights are permitted. Flashing lights are not to be used as main lights. Lights should not be fixed to the riggers as they can be obscured when negotiating bends and turning.',
  whiteHorses: 'White horses likely',              // brief 1.1, 1.16
  visibility: 'Reduced visibility',                // brief 1.1 "foggy with reduced visibility"
  rain: { drizzle: 'Drizzle', light: 'Light rain', moderate: 'Moderate rain', heavy: 'Heavy rain' },   // brief 1.1 "raining or drizzly"
  uv: { high: 'High UV', veryHigh: 'Very high UV', extreme: 'Extreme UV' },          // brief 1.15, WHO band names
  uvIndex: (n) => `Index ${n}`,
  pollen: (level, type) => `${level === 'veryHigh' ? 'Very high' : 'High'} ${type} pollen`,   // brief 1.15
  spill: (place) => `Sewage spill at ${place}`,    // brief 1.4 "sewage spills"
  spillRunning: (when) => `Since ${when}`,
  spillEnded: (when) => `Ended ${when}`,
  asOf: (t) => `at ${t}`,
  ideal: 'Ideal conditions',                       // brief 1.1 "conditions are ideal"

  tide: 'Tide',                                    // brief 1.1
  station: 'Rochester (Strood Pier)',              // his sketch's title
  axis: 'Height (m CD)',                           // his sketch
  wood: (m) => `the wood ${m} m`,                  // his sketch
  rowingHour: 'rowing hour',                       // his sketch
  legend: 'red band = below the wood + still falling · ▼ = enter that zone',   // his sketch, word for word
  notForNavigation: 'Not for navigation',          // his sketch's footer
  hw: 'HW', lw: 'LW',                              // his sketch
  pattern: 'Circulation pattern',                  // the club's own heading
  patterns: {                                      // the club's three chart titles (brief section 4)
    in: 'Tide coming in (flooding)',          // Oliver, 20 Dec: "Incoming tide = Tide coming in (flooding)"
    out: 'Tide going out (ebbing)',           // Oliver, 20 Dec: "Outgoing tide = Tide going out (ebbing)"
    low: 'Low water',                         // the title on Oliver's diagram (brief 1.20)
  },
  // Stand-ins for the one-liners Oliver has yet to write (brief 1.11): each is a note from his own diagram (brief 1.20)
  patternNotes: {
    in: 'Follow middle of river when rowing with the tide.',
    out: 'Follow middle of river when rowing with the tide.',
    low: 'Turn at cement works.',
  },
  from: (t) => `from ${t}`,
  flow: 'Tidal flow',                              // brief 1.1 "tidal flow"
  strength: { slack: 'Slack', regular: 'Regular', strong: 'Moving strongly' },   // brief 1.1
  then: (a, b) => `${a}, then ${b.charAt(0).toLowerCase()}${b.slice(1)}`,

  wind: 'Wind',                                    // brief 1.1
  sustained: 'Sustained', gust: 'Gust',            // brief 1.1 "sustained and gust"
  mph: (n) => `${n} mph`,
  vsTide: { with: 'With tide', against: 'Against tide' },   // brief 1.1 "with tide or against"
  noForecast: 'No forecast for this time.',
  forecastFailed: 'The forecast could not be loaded.',

  sun: 'Sun',                                      // brief 1.1 "the sun sets or rises"
  light: { light: 'Light', dark: 'Dark' },         // brief 1.1 "dark or light"
  sunsets: (t) => `Sun sets ${t}`,
  sunrises: (t) => `Sun rises ${t}`,

  moon: 'Moon',                                    // brief 1.1 "phase of the moon"
  springNeap: { spring: 'Spring tides', neap: 'Neap tides' },   // brief 1.1 "neap or spring tides"

  // 01B
  nightTitle: 'Rowing and Sculling at Night',      // the safety plan's own heading (brief section 4)
  spills: (n) => (n > 1 ? 'Sewage spills' : 'Sewage spill'),
  spillSince: (place, when) => `${place}, since ${when}`,
  spillEnded: (place, when) => `${place}, ended ${when}`,
  sunset: (t) => `Sunset ${t}`,                    // brief 1.1 "the sun sets or rises"; 1.14 "the sunrise widget"
  sunrise: (t) => `Sunrise ${t}`,
  gusts: (n) => `Gusts ${n} mph`,
  date: (d, mon, y, zone) => `${d} ${mon} ${y} (${zone})`,   // his sketch's title
  close: 'Close',
};

// Heights with a true minus sign below chart datum
export const m2 = (h) => h.toFixed(2).replace('-', '−');
export const m1 = (h) => (Math.round(h * 10) / 10 || 0).toFixed(1).replace('-', '−');   // never "−0.0"

// "400 m" under a kilometre, "1.8 km" above
export function distance(metres) {
  return metres < 1000 ? `${Math.round(metres / 10) * 10} m` : `${(metres / 1000).toFixed(1)} km`;
}

// A time, with its day when that is not the day being looked at: "08:12" or "Sat 08:12"
export function when(ms, refMs) {
  if (dayStart(ms) === dayStart(refMs)) return hhmm(ms);
  return `${parts(ms).wd} ${hhmm(ms)}`;
}

// GMT or BST for a UK day
export function zone(dayStartMs) {
  const noon = dayStartMs + DAY / 2;
  return parts(noon).hh === new Date(noon).getUTCHours() ? 'GMT' : 'BST';
}
