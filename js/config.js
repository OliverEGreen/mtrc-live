// Everything the club might want to tune lives here.
// Heights are metres above chart datum at Rochester (Strood Pier), the same figures tide tables use.
export const CONFIG = {
  club: {
    name: 'Medway Towns Rowing Club',
    short: 'MTRC',
    lat: 51.3796,
    lon: 0.4904,
  },

  // The club mostly rows upriver towards Wouldham. Bearing (degrees true) the EBB flows towards on each
  // stretch, measured from the river's mapped centre line (OpenStreetMap). The flood flows the opposite way.
  // Wind with / against tide is worked out per stretch; the first one is the headline.
  reaches: [
    { id: 'lower', from: 'the club', to: 'the cement works', km: 3.5, ebbTowards: 55 },
    { id: 'upper', from: 'the cement works', to: 'Wouldham', km: 1.5, ebbTowards: 340 },
  ],

  session: {
    minutes: 60,          // a normal outing
    step: 10,             // time picker step, minutes
    presets: ['09:00', '17:00', '18:00'],
    daysAhead: 7,
  },

  tide: {
    wood: 1.0,            // "below the wood"
    woodBand: 0.15,       // ± this much of the wood on return counts as "at the wood"
    low: 0.5,             // warn below this
    veryLow: 0.3,         // strong warning below this
    slackRate: 0.3,       // m/hour: slower than this is slack
    strongRate: 1.1,      // m/hour: faster than this is running strongly
    turnWindow: [-10, 25],// minutes around predicted high/low water when the stream may still be turning
  },

  wind: {                 // mph
    calm: 6,              // sustained below this (and gusts below gustCalm) is flat water
    vsTideMin: 4,         // below force 2 (4 mph) the wind raises no wavelets, so it is not said to be with or against the tide
    gustCalm: 10,
    againstTide: 9,       // sustained at or above this against the stream gets flagged
    whiteHorses: 15,      // sustained at or above this against a running stream
    fresh: 15,            // sustained: caution
    strong: 20,           // sustained: warning
    gustFresh: 22,        // gusts: caution
    gustStrong: 30,       // gusts: warning
    gustSevere: 40,       // gusts: do not boat
  },

  visibility: {           // metres
    mist: 2000,
    fog: 1000,
    dense: 300,
  },

  rain: {                 // mm per hour
    drizzle: 0.2,         // below this a forecast quarter-hour is a trace (0.03 mm in 15 minutes is 0.12 mm/h): dry, not rain
    light: 0.5,
    moderate: 2,
    heavy: 4,
    torrential: 10,       // a cloudburst: red at a glance
  },

  // Which boats can go out. PLACEHOLDER limits: the club must set its own.
  // A boat is "caution" or "warning" once sustained wind (mph), gusts (mph) or waves (cm) reach these figures.
  boats: {
    single: { caution: { wind: 10, gust: 16, waves: 7 }, warning: { wind: 15, gust: 23, waves: 12 } },
    double: { caution: { wind: 13, gust: 20, waves: 10 }, warning: { wind: 18, gust: 28, waves: 16 } },
    quad:   { caution: { wind: 16, gust: 24, waves: 13 }, warning: { wind: 22, gust: 33, waves: 20 } },
  },

  // Rowability: 100 less points for each condition, never below 0. PLACEHOLDER weights, set from the boats' limits:
  // the club should set its own. [from, to, points]: nothing below "from", rising evenly to the full points at "to".
  rowability: {
    wind: [6, 20, 40],        // sustained mph
    gust: [15, 32, 25],       // mph
    waves: [3, 15, 25],       // cm
    cold: [2, -4, 10],        // feels like, °C: from 2° down to −4°
    againstTide: 10, whiteHorses: 15,
    low: 25, veryLow: 60, belowWood: 5,
    mist: 5, fog: 25, dense: 50,
    storm: 100,             // gusts at or above wind.gustSevere, or thunder: a storm, never rowable
    rain: { drizzle: 3, light: 6, moderate: 12, heavy: 20 },
    dark: 61,               // the whole hour in the dark: never better than Poor (below 40)
    dusk: 15,               // the sun rises or sets during the hour: lights needed for part of it
    spill: 20,
  },

  waves: {                // for the wave height estimate (not a measurement)
    fetchAlong: 550,      // metres of effective open water when the wind blows along the reach (3 km long, 200 m wide)
    fetchAcross: 150,     // …and when it blows straight across the river
    streamPerRate: 0.7,   // rough stream speed in m/s for each metre per hour the level is changing
  },

  uv: { high: 6 },        // UV index at or above this is "High" on the WHO scale (8 very high, 11 extreme)

  // Pollen counts in grains per cubic metre, banded on the Met Office scale: [moderate, high, very high].
  // (Grass and birch are the Met Office's published bands; alder uses the birch bands.)
  pollen: {
    grass: [30, 50, 150],
    birch: [40, 80, 200],
    alder: [40, 80, 200],
  },

  cold: 1,                // °C feels-like at or below this gets a mention

  sewage: {
    recentHours: 24,      // stop considering a spill this long after it ends (Oliver, 20 Dec 2026)
    stuckDays: 7,         // a spill with no end reported stays flagged until the feed reports one (Oliver, 20 Dec 2026: "Until it ends"). Checked that night: all 284 spills ended in the last 72 hours had their end published. Only a record "running" for longer than this is dropped as stuck (2 of 110 were, at 68 and 83 days)
    maxUpriverKm: 4.8,    // only outfalls from Wouldham (4.4 km) down: Halling (5.2), Snodland (7.5) and beyond are out. Oliver, 21 Dec 2026:
                          // "Snodland is still quite far away from us. It's likely to be the closer ones towards Cuxton/Halling/Wouldham that hit
                          // use the worst." Asked whether Snodland should still be flagged: "Wouldham down only".
        maxDownriverKm: 2.5, // ignore outfalls further downriver than this: Chatham (3 km) and Upnor are out (Oliver, 20 Dec 2026); Rochester Bridge (1.6 km) stays
    // "If we're likely to encounter it on a row": spilled water is carried up and down the river by the tide,
    // roughly this many km for each metre the level rises (upriver) or falls (downriver). An estimate.
    kmPerMetre: 2.5,
    rowUpriverKm: 5.3,    // how far upriver a normal row goes (the club to Wouldham)
    marginKm: 1.5,        // allowance either end for spreading and for the estimate being rough
    // Rough box around the tidal Medway from Allington to Chatham: [west, south, east, north]
    bbox: [0.43, 51.285, 0.56, 51.41],
  },

  live: {
    refreshMs: 60000,     // how often to refresh while the page is open
    minShiftMin: 8,       // only mention the live correction if the tide is at least this far off…
    minOffsetM: 0.15,     // …or this far above/below prediction
  },
};
