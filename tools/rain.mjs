// One shared forecast for the whole club, 19 x 25 cells at 6 km spacing.
import { writeFile } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';

const points = Array.from({ length: 475 }, (_, i) => [
  (51.3796 - (Math.floor(i / 19) - 12) * 6 / 111.2).toFixed(5),
  (0.4904 + (i % 19 - 9) * 6 / 69.4).toFixed(5)
]);

async function batch(group) {
  const params = new URLSearchParams({
    latitude: group.map(p => p[0]).join(','),
    longitude: group.map(p => p[1]).join(','),
    minutely_15: 'precipitation', models: 'ukmo_seamless', timeformat: 'unixtime',
    past_days: 5, forecast_days: 9, cell_selection: 'nearest'
  });
  const response = await fetch('https://api.open-meteo.com/v1/forecast?' + params, {signal: AbortSignal.timeout(60000)});
  if (!response.ok) throw new Error('Forecast service returned ' + response.status);
  const result = await response.json();
  if (result.length !== group.length) throw new Error('Incomplete grid');
  return result;
}

const cells = [];
for (let i = 0; i < points.length; i += 95) {
  if (i) await sleep(1800);
  cells.push(...await batch(points.slice(i, i + 95)));
}
const times = cells[0].minutely_15.time;
const xy = cells.map(({latitude, longitude, minutely_15: series}) => {
  if (series.time[0] !== times[0] || series.time.length !== times.length) throw new Error('Mismatched runs');
  return [+((longitude - .4904) * 69.4).toFixed(2), +((51.3796 - latitude) * 111.2).toFixed(2)];
});
// Each time is the end of an hour of rain. Advance by 15 minutes per frame.
const frames = {};
times.forEach((end, i) => {
  if (i < 3) return;
  const rain = cells.map(c => {
    const values = c.minutely_15.precipitation.slice(i - 3, i + 1);
    if (values.length !== 4 || !values.every(n => Number.isFinite(n) && n >= 0)) return null;
    return values.reduce((sum, n) => sum + n, 0);
  });
  if (rain.every(n => Number.isFinite(n) && n >= 0)) {
    frames[end] = Buffer.from(rain.map(n => Math.min(255, Math.round(n * 10)))).toString('base64');
  }
});
const first = (Math.round(Date.now() / 900000) + 4) * 900;
for (let i = 0; i <= 4; i++) if (!frames[first + i * 900]) throw new Error('Incomplete current forecast');
await writeFile('rain.json', JSON.stringify({updated: Date.now(), xy, frames}));
console.log('Complete 15-minute steps:', Object.keys(frames).length);
