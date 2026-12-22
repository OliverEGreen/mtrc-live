import { showWaves } from './ui/waves.js?v=20261222day';
import { showRain } from './ui/rain.js?v=20261222play';
import { chooseTime } from './ui/motion.js?v=20261222map';
import { coast } from './assets/coast.js?v=20261222map';
// 02B: every datapoint has its own panel; the main graph switches between tide, sky, rain and wind.
import * as store from './js/store.js?v=20261221185950';
import { CONFIG } from './js/config.js?v=20261221185950';
import { hhmm, shortDay, dayStart, addDays, parts, londonTime, MIN, HOUR, roundTo, floorTo } from './js/time.js?v=20261221185950';
import { sunAltitude, sunTimes, moonPhase, moonName, fullMoonName, dayLength } from './js/sun.js?v=20261221185950';
import { RIVER_LINE } from './js/river.js?v=20261221185950';
import { airBetween } from './js/data.js?v=20261221185950';
import { phasesBetween, lowLevel, rowability, storm } from './js/rules.js?v=20261222map';
import { W, m1, when, distance } from './ui/words.js?v=20261221185950';
import { openWindow, tooltips } from './ui/overlay.js?v=20261221185950';

const q = new URLSearchParams(location.search);
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const { lat, lon } = CONFIG.club;
const dark = matchMedia('(prefers-color-scheme: dark)');
const theme = () => q.get('theme') || (dark.matches ? 'dark' : 'light');   // automatic: follows the device

let start = 0, follow = true, view = 'sky', geom = null;

// ---------- the sky of the chosen hour, kept quiet behind the panels
const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const mix = (a, b, t) => { const A = hex(a), B = hex(b); return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join(''); };
const mix3 = (P, Q, t) => P.map((c, i) => mix(c, Q[i], Math.min(1, Math.max(0, t))));
const NIGHT = ['#060a17', '#0b1530', '#162446'], DUSK = ['#182247', '#3d3a63', '#8a6660'], GOLD = ['#2b5890', '#6f93be', '#c4ad98'];
const CLEAR = ['#1a5fae', '#4a8fd2', '#93bfe6'], GREY = ['#526476', '#74879a', '#a3b1bd'];
// The panels used to blur and saturate whatever was behind them. Behind them is only this sky, and blurring a smooth sky
// changes nothing, so the saturation (the same 160%) is put into the sky itself and the panels filter nothing. Sixteen
// filtered backdrops had to be redone on every scrolled frame, which made scrolling jagged on a phone (20 Dec 2026).
function vivid([r, g, b], k = 1.6) {
  const c = (x) => Math.round(Math.min(255, Math.max(0, x)));
  return [c((0.213 + 0.787 * k) * r + (0.715 - 0.715 * k) * g + (0.072 - 0.072 * k) * b), c((0.213 - 0.213 * k) * r + (0.715 + 0.285 * k) * g + (0.072 - 0.072 * k) * b), c((0.213 - 0.213 * k) * r + (0.715 - 0.715 * k) * g + (0.072 + 0.928 * k) * b)];
}
// The sky's colours and the rain are set on the page's root, so any write there makes the browser work out the style of every
// element again (some 1,300), even when the value is the one already set. They are written only when they change.
const setVar = (el, k, v) => { if (el.style.getPropertyValue(k) !== v) el.style.setProperty(k, v); };
const setData = (el, k, v) => { if (v) { if (el.dataset[k] !== v) el.dataset[k] = v; } else if (k in el.dataset) delete el.dataset[k]; };
function paintSky(o) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(q.get('sky') || ''), mid = m ? londonTime(+m[1], +m[2], +m[3], +m[4], +m[5]) : Date.now();   // ?sky= is for checking the looks only
  const wNow = store.weatherSeries(mid, mid, 15)[0], alt = sunAltitude(mid, lat, lon), cloud = wNow ? wNow.cloud / 100 : 0.4;
  const day = mix3(CLEAR, GREY, cloud);
  let pal = alt <= -7 ? NIGHT : alt <= -2 ? mix3(NIGHT, DUSK, (alt + 7) / 5) : alt <= 3 ? mix3(DUSK, GOLD, (alt + 2) / 5) : alt <= 9 ? mix3(GOLD, day, (alt - 3) / 6) : day;
  if (alt > -7 && alt <= 9) pal = mix3(pal, GREY, cloud * 0.45);
  const bright = alt > 3, low = alt > -7 && !bright, light = theme() === 'light';
  if (light && bright) pal = pal.map((c) => mix(c, '#ffffff', 0.66));
  else if (light) pal = pal.map((c) => mix(c, '#7186ad', 0.18));
  else if (bright) pal = pal.map((c) => mix(c, '#06101f', 0.34));
  const r = document.documentElement;
  setData(r, 'ink', light && bright ? 'dark' : '');
  setData(r, 'sky', bright ? 'bright' : low ? 'low' : '');
  const frac = (mid - dayStart(mid)) / (24 * HOUR);
  const glowAs = (rgb, a) => `rgba(${rgb.join(', ')}, ${a.toFixed(2)})`, warm = alt <= 4, glowRgb = warm ? [255, 176, 120] : [255, 246, 224], glowA = warm ? 0.26 * (1 - cloud * 0.5) : 0.24 * (1 - cloud * 0.7);
  const glow = alt <= -7 ? 'transparent' : glowAs(glowRgb, glowA);
  setVar(r, '--sky-a', pal[0]); setVar(r, '--sky-b', pal[1]); setVar(r, '--sky-c', pal[2]);
  ['a', 'b', 'c'].forEach((k, i) => setVar(r, `--sky-${k}-s`, `rgb(${vivid(hex(pal[i])).join(', ')})`));   // the sky as it is painted
  setVar(r, '--glow-s', alt <= -7 ? 'transparent' : glowAs(vivid(glowRgb), glowA));
  const bar = mix(pal[0], pal[1], 0.5), meta = document.querySelector('meta[name="theme-color"]');
  setVar(r, '--bar', bar); if (meta && meta.content !== bar) meta.content = bar;
  const g = hex(mix(pal[0], light && bright ? '#ffffff' : '#081428', light && bright ? 0.55 : 0.35));
  setVar(r, '--glass', alt <= -7 && !(light && bright) ? 'rgba(255, 255, 255, .09)' : `rgba(${g[0]}, ${g[1]}, ${g[2]}, ${light && bright ? 0.62 : alt <= -7 ? 0.5 : 0.6})`);   // set once: writing it twice made every element's style be worked out again
  setVar(r, '--glow', glow); setVar(r, '--glow-x', `${(8 + 84 * frac).toFixed(0)}%`); setVar(r, '--glow-y', `${Math.max(12, 66 - alt * 2.4).toFixed(0)}%`);
  // Kept for the next visit (index.html reads it before anything is drawn), so the page opens in these colours, not the stylesheet's night.
  if (!m) { const kept = JSON.stringify({ css: r.style.cssText, ink: r.dataset.ink || '', sky: r.dataset.sky || '', bar }); if (kept !== lastSky) { lastSky = kept; try { localStorage.setItem('mtrc-sky', kept); } catch { /* private browsing */ } } }
}
let lastSky = '';

// Rain falling behind the panels when the chosen hour has rain, heavier the harder it rains, and a downpour in a storm.
const rainLayers = document.querySelectorAll('.rain');
function rain(o) {
  const r = document.documentElement, level = storm(o) ? 'storm' : o.sky?.rain || '';
  setData(r, 'rain', level);
  // driven by the wind: leaning the way it blows across the screen (north up), more steeply the windier it is, up to 35°
  const w = o.wind, east = w ? -Math.sin(w.dir * Math.PI / 180) : 0, lean = w ? Math.min(35, Math.max(0, w.sustainedMax - 6) * 1.6) : 0;
  const tilt = `${(-east * lean).toFixed(1)}deg`;
  for (const el of rainLayers) setVar(el, '--tilt', tilt);   // on the rain alone: it changes with nearly every hour chosen, and set on the root it restyled the whole page
}

// ---------- time
const BACK = 7, AHEAD = 14;          // days either side of today that the date and time rows reach
const span = () => { const t = dayStart(Date.now()); return [addDays(t, -BACK), addDays(t, AHEAD + 1)]; };
const mod = (i, n) => ((i % n) + n) % n;
function setStart(t, f = false) { const [a, b] = span(); start = Math.min(b - HOUR, Math.max(a, t)); follow = f; chooseTime(draw); }   // held at either end: the rows stop there
const sameClock = (day0) => { const p = parts(start), d = parts(day0 + 12 * HOUR); return londonTime(d.y, d.m, d.d, p.hh, p.mm); };
const SKY = { 0: 'Clear', 1: 'Mostly clear', 2: 'Partly cloudy', 3: 'Cloudy', 45: 'Fog', 48: 'Fog', 51: 'Drizzle', 53: 'Drizzle', 55: 'Drizzle', 56: 'Freezing drizzle', 57: 'Freezing drizzle', 61: 'Light rain', 63: 'Rain', 65: 'Heavy rain', 66: 'Freezing rain', 67: 'Freezing rain', 71: 'Light snow', 73: 'Snow', 75: 'Heavy snow', 77: 'Snow', 80: 'Showers', 81: 'Showers', 82: 'Heavy showers', 85: 'Snow showers', 86: 'Snow showers', 95: 'Thunderstorm', 96: 'Thunderstorm', 99: 'Thunderstorm' };

// The date row and the time row run from the first day the page has data for to the last, and stop at each end (Oliver,
// 21 Dec 2026: "If we only go back as far as the 14th, we only show as far back as the 14th"). Turning a row only browses;
// a tap on a day or an hour chooses it.
const ROWS = {
  days: { list: [], sel: 0, key: (v) => `data-day="${v}"`, label: (v) => { const s = shortDay(v + 12 * HOUR); return `<small>${v === dayStart(Date.now()) ? W.today : s.wd}</small><b>${s.d}</b>`; }, cls: 'day' },
  hours: { win: 72, list: [], sel: 0, nowT: 0, key: (v) => `data-t="${v}"`, label: (v) => (v === ROWS.hours.nowT ? W.now : String(parts(v).hh).padStart(2, '0')), cls: 'hour' },
};
// Puts new markup into a container, replacing only the children whose markup changed since the last time. A panel whose figures
// are the same is left as it is, so its animations run on unbroken and nothing is laid out again for it.
function patch(el, html) {
  const t = document.createElement('template');
  t.innerHTML = html;
  if (!t.content) { el.innerHTML = html; return; }            // no template support: the whole container is redrawn, as before
  const fresh = [...t.content.children], parts = fresh.map((n) => n.outerHTML), prev = el._parts;
  if (prev && prev.length === parts.length && el.children.length === parts.length) parts.forEach((p, i) => { if (p !== prev[i]) el.children[i].replaceWith(fresh[i]); });
  else el.replaceChildren(...fresh);
  el._parts = parts;
}
const itemAt = (row, i) => row.querySelector(`[data-i="${i}"]`);
function centre(row, el) { if (!el) return; const a = el.getBoundingClientRect(), b = row.getBoundingClientRect(); row._auto = performance.now(); row.scrollLeft += a.left + a.width / 2 - (b.left + b.width / 2); }
const chosenIn = (row) => { const b = row.getBoundingClientRect(), mid = b.left + b.width / 2; let best = null, gap = Infinity; for (const el of row.querySelectorAll('[aria-pressed="true"]')) { const r = el.getBoundingClientRect(), d = Math.abs(r.left + r.width / 2 - mid); if (d < gap) { gap = d; best = el; } } return best; };
const middle = (row) => { const b = row.getBoundingClientRect(), mid = b.left + b.width / 2; let best = null, gap = Infinity; for (const el of row.children) { if (el.dataset.i == null) continue; const r = el.getBoundingClientRect(), d = Math.abs(r.left + r.width / 2 - mid); if (d < gap) { gap = d; best = el; } } return best; };
// The hour row holds over 500 hours, so only those within three days either side of where it is looking (its focus) are built;
// the rest are blank stand-ins of exactly the same width, so the row scrolls and measures as if all were there, and the window
// can be moved at any time without the row shifting. The day row (22 days) is built whole.
function pitchOf(id) {
  const row = $(id);
  if (!row._pitch) {
    const p = document.createElement('button'); p.className = ROWS[id].cls; p.textContent = '00'; p.style.visibility = 'hidden';
    row.append(p);
    const w = p.getBoundingClientRect().width, gap = parseFloat(getComputedStyle(row).columnGap) || 0;
    p.remove();
    if (w) row._pitch = { w, gap };
  }
  return row._pitch || { w: 46, gap: 2 };
}
function renderRow(id) {
  const R = ROWS[id], row = $(id), n = R.list.length;
  let lo = 0, hi = n;
  if (R.win) { const f = Math.min(n - 1, Math.max(0, row._focus ?? R.sel)); lo = Math.max(0, f - R.win); hi = Math.min(n, f + R.win + 1); }
  const sig = `${R.list[0]}|${n}|${R.sel}|${R.nowT ?? ''}|${dayStart(Date.now())}|${lo}|${hi}`;
  if (row._sig === sig) return false;                          // nothing to redraw, so a finger on the row is not disturbed
  // The same items, with only the choice or the Now label moved: those few are changed where they are, not rebuilt.
  const base = `${R.list[0]}|${n}|${dayStart(Date.now())}|${lo}|${hi}`;
  if (row._base === base) {
    for (const el of row.children) {
      if (el.dataset.i == null) continue;
      const i = +el.dataset.i, on = String(i === R.sel), label = R.label(R.list[i]);
      if (el.getAttribute('aria-pressed') !== on) el.setAttribute('aria-pressed', on);
      if (el.innerHTML !== label) el.innerHTML = label;
    }
    row._sig = sig;
    return false;                                              // nothing moved, so where the row is scrolled still holds
  }
  const { w, gap } = R.win ? pitchOf(id) : { w: 0, gap: 0 }, pad = (k) => (k ? `<i class="pad" aria-hidden="true" style="flex:0 0 ${(k * (w + gap) - gap).toFixed(2)}px"></i>` : '');
  let html = pad(lo);
  for (let i = lo; i < hi; i++) { const v = R.list[i]; html += `<button class="${R.cls}" type="button" data-i="${i}" ${R.key(v)} aria-pressed="${i === R.sel}">${R.label(v)}</button>`; }
  row.innerHTML = html + pad(n - hi); row._sig = sig; row._base = base;
  return true;
}
// Which item is in the middle of the row, worked out from where it is scrolled, whether or not that item is built.
function middleIndex(id) {
  const R = ROWS[id], row = $(id), first = row.querySelector('[data-i]');
  if (!first) return R.sel;
  const { w, gap } = pitchOf(id), x0 = first.offsetLeft - (+first.dataset.i) * (w + gap);
  return Math.min(R.list.length - 1, Math.max(0, Math.round((row.scrollLeft + row.clientWidth / 2 - x0 - w / 2) / (w + gap))));
}
// Moves the hour row's window when what is in view comes near either edge of it.
function refocus(id) {
  const R = ROWS[id], row = $(id);
  if (!R.win || row._finish) return;
  const m = middleIndex(id), f = row._focus ?? R.sel;
  if (Math.abs(m - f) > R.win / 2) { const at = row.scrollLeft; row._focus = m; if (renderRow(id)) row.scrollLeft = at; }
}
// Which way the choice lies when it has been turned out of view: lights the scroll button on that side.
function mark(id) {
  const R = ROWS[id], row = $(id), el = chosenIn(row), b = row.getBoundingClientRect();
  let side = 0;
  if (el) { const r = el.getBoundingClientRect(), c = r.left + r.width / 2; side = c < b.left ? -1 : c > b.right ? 1 : 0; }
  else side = R.sel > middleIndex(id) ? 1 : -1;
  for (const btn of document.querySelectorAll(`.nav[data-row="${id}"]`)) btn.classList.toggle('away', +btn.dataset.dir === side);
}
// A tap turns the row until the item is in the middle; `done` runs when it gets there. Frames are timed by the screen
// (requestAnimationFrame), not by a timer, so the turn is even. When the tap chooses the item, the white bubble slides
// to it instead of jumping (Oliver, 20 Dec 2026). While it moves the bubble is a "lens": a strip of the same labels in
// the chosen colours, clipped to the bubble's shape, so whatever passes under it stays readable.
const easeOut = (u) => 1 - Math.pow(1 - u, 3);
const bubbleOf = (el) => el.querySelector('b') || el;          // the part that carries the bubble: a day's number, or the whole hour
function lensFor(row, old, el, sl0, sl1) {
  const rb = row.getBoundingClientRect(), W = rb.width;
  const box = (x) => { const r = bubbleOf(x).getBoundingClientRect(); return { x: r.left - rb.left + sl0, y: r.top - rb.top, w: r.width, h: r.height }; };   // in the row's own, scrolling, coordinates
  const B = box(el), s1 = B.x - sl1;                           // where the bubble ends up on screen
  // where it starts on screen: on the old choice, or just out of view on the side the old choice lies
  const side = +(document.querySelector(`.nav.away[data-row="${row.id}"]`)?.dataset.dir || 0);
  const s0 = old ? Math.min(W + 8, Math.max(-B.w - 8, box(old).x - sl0)) : side < 0 ? -B.w - 8 : side > 0 ? W + 8 : s1;
  const x0 = s0 + sl0, x1 = B.x, left = Math.min(x0, x1) - 4, width = Math.abs(x1 - x0) + B.w + 8;
  const lens = document.createElement('div');
  lens.className = 'lens'; lens.setAttribute('aria-hidden', 'true');
  lens.style.cssText = `left:${left.toFixed(2)}px;top:${B.y.toFixed(2)}px;width:${width.toFixed(2)}px;height:${B.h.toFixed(2)}px`;
  let html = '';
  for (const x of row.children) {
    if (x.dataset.i == null) continue;
    const b = box(x);
    if (b.x + b.w >= left && b.x <= left + width) html += `<span style="left:${(b.x - left).toFixed(2)}px;width:${b.w.toFixed(2)}px">${esc(bubbleOf(x).textContent)}</span>`;
  }
  lens.innerHTML = html;
  const place = (sl, e) => { const x = s0 + (s1 - s0) * e + sl - left; lens.style.clipPath = `inset(0 ${(width - x - B.w).toFixed(2)}px 0 ${x.toFixed(2)}px round ${(B.h / 2).toFixed(1)}px)`; };
  place(sl0, 0);
  row.append(lens);
  return { place, remove: () => lens.remove() };
}
function glide(row, el, done, choose = false) {
  if (!el) return;
  const a = el.getBoundingClientRect(), b = row.getBoundingClientRect(), from = row.scrollLeft;
  const to = Math.min(row.scrollWidth - row.clientWidth, Math.max(0, from + a.left + a.width / 2 - (b.left + b.width / 2))), delta = to - from;
  const old = choose ? chosenIn(row) : null, slide = choose && old !== el;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || (Math.abs(delta) < 1 && !slide)) { row._auto = performance.now(); row.scrollLeft = to; done?.(); return; }
  const lens = slide ? lensFor(row, old, el, from, to) : null;
  if (slide) {                                                 // the lens shows the bubble from here on; the items only say which is chosen
    for (const x of row.querySelectorAll('[aria-pressed="true"]')) x.setAttribute('aria-pressed', 'false');
    el.setAttribute('aria-pressed', 'true'); row.classList.add('moving');
  }
  row._drag = true; row.classList.add('dragging');
  const ms = 380;
  let t0 = 0, raf = 0, timer = 0;
  const finish = () => {
    if (row._finish !== finish) return;
    row._finish = null; cancelAnimationFrame(raf); clearTimeout(timer);
    row._auto = performance.now(); row.scrollLeft = to; row._drag = false; row.classList.remove('dragging', 'moving'); lens?.remove();
    done?.();
  };
  const step = (now) => {
    if (!t0) t0 = now;
    const u = Math.min(1, Math.max(0, (now - t0) / ms)), e = easeOut(u);
    row.scrollLeft = from + delta * e;
    lens?.place(row.scrollLeft, e);
    if (u < 1) raf = requestAnimationFrame(step); else finish();
  };
  row._finish = finish;
  timer = setTimeout(finish, ms + 400);                        // a page in the background is given no frames: end there all the same
  raf = requestAnimationFrame(step);
}
function drawWhen(o) {
  const [from, to] = span(), d0 = dayStart(start), sel = floorTo(start, 60);
  const days = [], hours = [];
  for (let d = from; d < to; d = addDays(d, 1)) days.push(d);
  for (let t = from; t < to; t += HOUR) hours.push(t);
  ROWS.days.list = days; ROWS.days.sel = Math.max(0, days.indexOf(d0));
  ROWS.hours.list = hours; ROWS.hours.sel = Math.max(0, hours.indexOf(sel)); ROWS.hours.nowT = follow ? sel : floorTo(Date.now(), 60);
  $('reset').hidden = follow;                                   // shown only away from today and now
  for (const id of ['days', 'hours']) {
    const R = ROWS[id], row = $(id), chosen = `${R.list[0]}|${R.sel}`, moved = row._chosen !== chosen;
    // The day changed without a tap on the day row (an hour the other side of midnight was chosen): if the new day is
    // already on the row, the row turns to it and the bubble slides there, like a tap, and the row is redrawn after.
    if (moved && id === 'days' && row._chosen && !row._drag && row.children.length) {
      const b = row.getBoundingClientRect(), mid = b.left + b.width / 2;
      let el = null, gap = Infinity;
      for (const c of row.querySelectorAll(`[data-day="${d0}"]`)) { const r = c.getBoundingClientRect(), d = Math.abs(r.left + r.width / 2 - mid); if (d < gap) { gap = d; el = c; } }
      if (el && gap > 1 && gap < b.width) {
        row._chosen = chosen;
        glide(row, el, () => { renderRow('days'); centre(row, itemAt(row, ROWS.days.sel)); mark('days'); }, true);
        continue;
      }
    }
    if (moved) { row._chosen = chosen; if (row._focus == null || Math.abs(R.sel - row._focus) > (R.win || 0) / 2) row._focus = R.sel; }   // a new choice goes to the middle; the hour row is rebuilt around it only when it nears the edge of what is built
    const at = row.scrollLeft;
    if (renderRow(id)) { if (moved) centre(row, itemAt(row, R.sel)); else row.scrollLeft = at; }
    else if (moved) centre(row, itemAt(row, R.sel));
    mark(id);
  }
  const notes = store.dayNote(d0);
  $('note').innerHTML = notes.length ? `<span>${esc(notes.join(' · '))}</span>` : '';
}

// ---------- conditions at a glance: only what needs attention
let actions = [];
const act = (fn) => actions.push(fn) - 1;
const para = (text) => { const p = document.createElement('p'); p.textContent = text; return p; };
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const ago = (t, ref) => { const m = Math.max(0, Math.round((ref - t) / MIN)); return m < 60 ? `${m}m ago` : m < 48 * 60 ? `${Math.round(m / 60)}h ago` : `${Math.round(m / 1440)}d ago`; };
const visText = (m) => (m >= 1000 ? `${Math.round(m / 1000)} km` : `${Math.round(m / 10) * 10} m`);
// What the feed can say about a spill at the chosen hour. Each outfall gives a start and, once one is reported, an end.
// Oliver's rule (20 Dec 2026, "Until it ends"): with no end reported it stays flagged until the feed reports one. A running
// spill is carried to hours up to a day ahead of now, and no further: what happens after that cannot be known.
// One line per place, from its outfalls taken one by one and never joined (joining them invented spills that never ran):
//   an outfall whose reported end is after the chosen moment -> "Ongoing": it was running then, and both times are known
//   otherwise an outfall with no end reported                -> "Started 05:29", flagged
//   otherwise                                                -> "Ended 3h ago" looking at now, "Ended 19:30" for any other hour
const present = (o) => o.start - 30 * MIN <= Date.now() && Date.now() < o.end;
const stamp = (t, o) => { const gap = Math.abs(dayStart(t) - dayStart(o.start)), d = shortDay(t); return `${!gap ? '' : gap < 6.5 * 24 * HOUR ? `${d.wd} ` : `${d.wd} ${d.d} ${d.mon} `}${hhmm(t)}`; };   // a weekday alone only within the week
function spillPlaces(list, o) {
  const places = new Map();
  for (const x of list) { if (!places.has(x.id)) places.set(x.id, { place: x.place, items: [] }); places.get(x.id).items.push(x); }
  return [...places.values()].map(({ place, items }) => {
    const run = items.filter((x) => x.running), open = run.filter((x) => x.active);
    if (run.length > open.length) return { place, flag: true, word: 'Ongoing' };
    if (open.length) return { place, flag: true, word: `Started ${stamp(Math.min(...open.map((x) => x.start)), o)}` };
    const end = Math.max(...items.map((x) => x.end));
    return { place, flag: false, word: present(o) ? `Ended ${ago(end, Date.now())}` : `Ended ${stamp(end, o)}` };
  });
}
// A feed whose last attempt failed and whose data is more than half an hour old is said to be old, not shown as current.
const stale = (st, k) => !!st.failed[k] && Date.now() - (st.updated[k] || 0) > 30 * MIN;
const lastRead = (st, k) => `Last read ${stamp(st.updated[k], { start: Date.now() })}`;
const evTime = (e) => (e.from ? (e.to ? `${e.from}–${e.to}` : `From ${e.from}`) : 'All day');
const hourPassed = (o) => o.end < Date.now();
// What a place with no forecast says: never "no forecast" while the forecast is still on its way.
const noWx = (st) => (!st.updated.wx && !st.failed.wx ? 'Loading.' : st.failed.wx ? W.forecastFailed : W.noForecast);
const pill = (text, kind = '') => `<span class="pill ${kind}">${esc(text)}</span>`;
function drawGlance(o) {
  const L = [];
  const add = (text, status, kind = '', open = -1) => L.push({ text, status, kind, open });
  if (storm(o)) add(hourPassed(o) ? 'Storm. It was not safe to go out.' : 'Storm warning. Do not go out.', o.sky.thunder ? 'Thunder' : `Gusts ${Math.round(o.wind.gust)} mph`, 'red');
  if (o.tide.low) add(o.tide.low === 'veryLow' ? 'Extremely low tide.' : 'Low tide.', `${m1(o.tide.lowest.h)} m`, o.tide.low === 'veryLow' ? 'red' : 'amber');
  // high or low water inside the row (counted from now when looking at the present): the stream turns while you are out
  const live = Date.now() < o.end && (follow || o.start <= Date.now()), from = live ? Math.max(Date.now(), o.start) : o.start;
  const turn = o.tide.turns.find((k) => k.t >= from && k.t < o.end);
  if (turn) add(hourPassed(o) ? 'The tide turned during the row.' : 'The tide turns during the row.', hourPassed(o) ? hhmm(turn.t) : `In ${Math.max(1, Math.floor((turn.t - from) / MIN))} min`, 'amber');
  if (o.tide.atWoodOnReturn) add(hourPassed(o) ? 'Disembarking may have been awkward.' : 'Disembarking may be awkward.', 'Water at the wood on return', 'amber');
  if (o.wind?.whiteHorses) add('White horses', 'Likely', 'amber');
  // rain, in a word for how hard it falls: drizzle, showers or steady rain, heavy, torrential; wind-driven when it comes with a fresh wind
  if (o.sky?.rain) {
    const k = o.sky.rain, torrential = o.sky.rainPeak >= CONFIG.rain.torrential, windy = o.wind && (o.wind.sustainedMax >= CONFIG.wind.fresh || o.wind.gust >= CONFIG.wind.gustFresh);
    const kind = torrential ? 'torrential rain' : k === 'heavy' ? 'heavy rain' : k === 'drizzle' ? 'drizzle' : o.sky.rainShowery ? 'showers' : 'steady rain';
    const words = `${windy ? 'wind-driven ' : ''}${kind}`, plural = kind === 'showers';
    add(hourPassed(o) ? `There ${plural ? 'were' : 'was'} ${words}.` : `${cap(words)} ${plural ? 'are' : 'is'} expected.`, `${o.sky.rainMm < 0.05 ? '<0.1' : o.sky.rainMm.toFixed(1)} mm`, torrential ? 'red' : 'amber');
  }
  if (o.wind && o.wind.gust >= CONFIG.wind.gustFresh && o.wind.gust < CONFIG.wind.gustSevere) add(hourPassed(o) ? 'There were strong gusts.' : 'Strong gusts are expected.', `${Math.round(o.wind.gust)} mph`, o.wind.gust >= CONFIG.wind.gustStrong ? 'red' : 'amber');
  if (o.tide.belowWood) { const c = o.tide.woodCross[0]; add('Water is below the wood.', c ? `${c.dir === 'falling' ? 'From' : 'Until'} ${hhmm(c.t)}` : ''); }
  // why lights are needed, first: the whole row in the dark (before sunrise or after dark), or the sun rising or setting during it
  if (o.light.lightsNeeded) {
    const why = o.light.state === 'sunsets' ? 'Sunset during the row' : o.light.state === 'sunrises' ? 'Sunrise during the row' : o.end <= o.light.sunrise ? 'Before sunrise' : 'After dark';
    add(`${why} — lights ${hourPassed(o) ? 'were' : 'are'} needed for night rowing.`, '', '', act(() => openWindow({ title: W.nightTitle, body: para(W.night) })));
  }
  if (o.sky?.fog) add('Visibility', `Reduced · ${visText(o.sky.visibility)}`, 'amber');
  for (const e of o.events) add(e.title, evTime(e), '', e.detail ? act(() => openWindow({ title: e.title, body: para(e.detail) })) : -1);
  for (const p of spillPlaces(o.spills, o)) add(`Sewage spill · ${cap(p.place.replace(/^the /, ''))}`, p.word, p.flag ? 'amber' : '', act(() => spillWindow(o.spills.filter((x) => x.place === p.place), o)));
  if (o.uv) add('UV', { high: 'High', veryHigh: 'Very high', extreme: 'Extreme' }[o.uv.level], 'amber');
  if (o.pollen) add('Pollen', o.pollen.level === 'veryHigh' ? 'Very high' : 'High', 'amber');
  if (o.ideal) add('Conditions', 'Ideal', 'ok');
  const st = store.getState();
  if (stale(st, 'wx') && st.updated.wx) add('The forecast could not be refreshed.', lastRead(st, 'wx'));
  if (stale(st, 'overflows') && st.updated.overflows) add('Sewage spills could not be refreshed.', lastRead(st, 'overflows'));
  const g = $('glance');
  g.hidden = !L.length;
  patch(g, `<h2 class="t">${W.glance}</h2>` + L.map((l) => {
    const inner = `<span>${esc(l.text)}</span><span class="v">${l.status ? pill(l.status, l.kind) : ''}</span><i class="more${l.open >= 0 ? '' : ' none'}"></i>`;
    return l.open >= 0 ? `<button class="line opens" type="button" data-open="${l.open}">${inner}</button>` : `<div class="line">${inner}</div>`;
  }).join(''));
}

// ---------- the tide graph for the chosen day
// The graph is drawn at its real size: one day, the chosen hour in the middle. It does not scroll, so a thumb
// slid along it moves the reading (Oliver, 20 Dec: sideways scrolling got in the way of that).
function drawChart(o, st) {
  const box = $('chart'), VW = chartWidth || box.clientWidth || 343, VH = 150, top = 30, bot = 30, base = VH - bot, mid = (o.start + o.end) / 2, t0 = mid - 12 * HOUR, t1 = mid + 12 * HOUR;
  const X = (t) => ((t - t0) / (t1 - t0)) * VW;
  const xa = X(Math.max(o.start, t0)), xb = X(Math.min(o.end, t1));
  const pts = store.tideSeries(t0, t1, 10);
  const hi = Math.max(6, ...pts.map((p) => p.h)) + 0.25, lo = Math.min(0, ...pts.map((p) => p.h)) - 0.1;
  const Y = (h) => top + ((hi - h) / (hi - lo)) * (base - top), line = pts.map((p, i) => `${i ? 'L' : 'M'}${X(p.t).toFixed(1)} ${Y(p.h).toFixed(1)}`).join(''), yw = Y(CONFIG.tide.wood).toFixed(1);
  const flash = [];
  const marks = st.tide.events(t0, t1).map((e) => {
    const cx = X(e.t), cy = Y(e.h), ty = e.type === 'high' ? Math.max(10, cy - 19) : base + 12, tx = Math.min(VW - 18, Math.max(18, cx)).toFixed(1);
    // a low water below the warning levels flashes: amber below 0.5 m, red below 0.3 m
    const warn = e.type === 'low' ? { veryLow: 'red', low: 'amber' }[lowLevel(e.h)] : null, at = `cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}"`;
    if (warn) flash.push(`<i class="lowdot ${warn}" style="left:${cx.toFixed(1)}px;top:${cy.toFixed(1)}px"></i>`);   // drawn over the graph as its own layer
    return `${warn ? '' : `<circle ${at} r="3" fill="var(--ink)"/>`}<text x="${tx}" y="${ty.toFixed(1)}" text-anchor="middle" font-size="11" font-weight="600">${hhmm(e.t)}</text><text class="mid" x="${tx}" y="${(ty + 11).toFixed(1)}" text-anchor="middle" font-size="10">${m1(e.h)} m</text>`;
  }).join('');
  geom = { t0, t1, VW, X, base, top, valueAt: (t) => { const h = st.tide.height(t); return { y: Y(h), text: `${m1(h)} m` }; } };
  box.innerHTML = `<div class="chart-in" style="width:${VW}px"><svg width="${VW}" height="${VH}" viewBox="0 0 ${VW} ${VH}" role="img" aria-label="Tide"><defs><linearGradient id="edgeg" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="${VW}" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset="${(28 / VW).toFixed(4)}" stop-color="#fff"/><stop offset="${(1 - 28 / VW).toFixed(4)}" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient><mask id="edge" maskUnits="userSpaceOnUse" x="0" y="0" width="${VW}" height="${VH}"><rect width="${VW}" height="${VH}" fill="url(#edgeg)"/></mask><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--water)" stop-opacity=".5"/><stop offset="1" stop-color="var(--water)" stop-opacity=".04"/></linearGradient>
    <clipPath id="hr"><rect x="${xa.toFixed(1)}" y="0" width="${Math.max(0, xb - xa).toFixed(1)}" height="${VH}"/></clipPath><clipPath id="up"><rect x="0" y="0" width="${VW}" height="${yw}"/></clipPath><clipPath id="dn"><rect x="0" y="${yw}" width="${VW}" height="${VH}"/></clipPath></defs>
    <g mask="url(#edge)"><path d="${line}L${VW} ${base}L0 ${base}Z" fill="url(#g)"/>
    <rect class="slice" x="${xa.toFixed(1)}" y="4" width="${Math.max(0, xb - xa).toFixed(1)}" height="${base - 4}" rx="4" fill="var(--ink)"/>
    <path d="M0 ${yw}H${VW}" stroke="var(--ink)" stroke-width="1" stroke-dasharray="4 4" opacity=".8"/>
    <path d="${line}" fill="none" stroke="var(--water)" stroke-width="2.5" stroke-linejoin="round" clip-path="url(#up)"/><path d="${line}" fill="none" stroke="var(--water)" stroke-width="2.5" stroke-linejoin="round" opacity=".4" clip-path="url(#dn)"/>
    <path d="${line}" fill="none" stroke="var(--ink)" stroke-width="3" stroke-linejoin="round" clip-path="url(#hr)"/></g>${marks}<g class="wood-label"><text x="7" y="${(+yw - 4).toFixed(1)}" style="font-size:9px;fill:var(--ink-2)">wood</text></g>
    <g id="pinmark" opacity="0"><path id="pinline" d="" stroke="var(--ink)" stroke-width="1" opacity=".6"/><circle id="pindot" r="4.5" fill="var(--ink)"/></g></svg>${flash.join('')}<div class="pin" id="pin"></div></div>`;
}
let pinTimer = 0;
function pin(e) {
  const svg = $('chart').querySelector('svg'); if (!svg || !geom?.valueAt) return;
  const r = svg.getBoundingClientRect(), fx = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
  const t = floorTo(geom.t0 + fx * (geom.t1 - geom.t0), 5), v = geom.valueAt(t), x = geom.X(t);
  $('pinline').setAttribute('d', `M${x.toFixed(1)} ${geom.top - 8}V${geom.base}`);
  $('pindot').setAttribute('cx', x.toFixed(1)); $('pindot').setAttribute('cy', v.y.toFixed(1));
  $('pinmark').setAttribute('opacity', '1');
  const p = $('pin'); p.textContent = `${hhmm(t)} · ${v.text}`;
  p.style.left = `${Math.min(geom.VW - p.offsetWidth / 2 - 6, Math.max(p.offsetWidth / 2 + 6, x))}px`; p.classList.add('on');
  clearTimeout(pinTimer);
}
function unpin() { clearTimeout(pinTimer); pinTimer = setTimeout(() => { $('pin')?.classList.remove('on'); $('pinmark')?.setAttribute('opacity', '0'); }, 1800); }

// ---------- conditions by the hour and by the day, as the Apple Weather app lays them out:
// a title with what is shown beneath it, three icons to switch between sky, rain and wind,
// hourly columns, then one row a day whose picture changes with the view.
const VIEWS = {
  sky: ['Conditions', 'Sky and temperature each hour', '<path d="M7.5 18h9.2a3.8 3.8 0 0 0 .5-7.57A5.3 5.3 0 0 0 7 9.6 4.2 4.2 0 0 0 7.5 18z"/>'],
  rain: ['Precipitation', 'Rainfall each hour', '<path d="M12 3.5C12 3.5 6 10.4 6 14.6a6 6 0 0 0 12 0C18 10.4 12 3.5 12 3.5z"/>'],
  wind: ['Wind', 'Sustained wind speeds', '<path d="M3 9h10.2a2.4 2.4 0 1 0-2.4-2.4M3 13h14.6a2.4 2.4 0 1 1-2.4 2.4M3 17h6.5"/>'],
};
const CLOUD = 'M6.6 17.5h10.3a4.1 4.1 0 0 0 .6-8.16A5.7 5.7 0 0 0 6.2 8.6a4.5 4.5 0 0 0 .4 8.9z';
function skyIcon(code, day) {
  const cloud = (dy = 0, o = 1) => `<path transform="translate(0 ${dy})" d="${CLOUD}" fill="var(--cloud)" opacity="${o}"/>`;
  const sun = (cx, cy, r) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="var(--sun)"/>`;
  const moon = (x, y) => `<path transform="translate(${x} ${y})" d="M9.5 0.8A7 7 0 1 0 13.2 10.6 5.6 5.6 0 0 1 9.5 0.8z" fill="#e8ecf5"/>`;
  const drops = (n) => Array.from({ length: n }, (_, i) => `<path d="M${8.5 + i * 3.5} 18.6l-1.2 3" stroke="var(--rain)" stroke-width="1.6" stroke-linecap="round"/>`).join('');
  let g;
  if (code <= 1) g = day ? sun(12, 12, 6) : moon(4.5, 5);
  else if (code === 2) g = (day ? sun(8.5, 8.5, 4.5) : moon(1.5, 2)) + cloud(2);
  else if (code === 3) g = cloud(0);
  else if (code === 45 || code === 48) g = cloud(-3, 0.9) + '<path d="M5 19h14M7 22h10" stroke="var(--cloud)" stroke-width="1.6" stroke-linecap="round" opacity=".8"/>';
  else if (code >= 71 && code <= 77 || code === 85 || code === 86) g = cloud(-3) + '<circle cx="9" cy="20" r="1.1" fill="var(--cloud)"/><circle cx="13" cy="21.5" r="1.1" fill="var(--cloud)"/><circle cx="16.5" cy="19.5" r="1.1" fill="var(--cloud)"/>';
  else if (code >= 95) g = cloud(-3) + '<path d="M12.5 16.5l-2.6 3.6h2.6l-1.4 3.2" stroke="var(--sun)" stroke-width="1.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>';
  else g = cloud(-3) + drops(code === 51 || code === 53 || code === 61 || code === 80 ? 2 : 3);
  return `<svg viewBox="0 0 24 24" width="26" height="26">${g}</svg>`;
}
const DROP = '<svg class="drop" viewBox="0 0 10 12"><path d="M5 0.6C5 0.6 1.2 4.9 1.2 7.5a3.8 3.8 0 0 0 7.6 0C8.8 4.9 5 0.6 5 0.6z" fill="var(--rain)"/></svg>';
const hourOf = (t) => { const w = store.weatherSeries(t, t + 59 * MIN, 15); if (!w.length) return null; const mean = (k) => w.reduce((s, x) => s + x[k], 0) / w.length; return { temp: w[0].temp, code: w[0].code, wind: mean('wind'), gust: Math.max(...w.map((x) => x.gust)), rate: mean('rate'), pop: w[0].pop ?? 0 }; };
function drawHourly(o) {
  const [title, sub] = VIEWS[view];
  $('cond-title').innerHTML = `${title}${sub ? `<small>${sub}</small>` : ''}`;
  for (const b of $('seg').children) b.setAttribute('aria-pressed', String(b.dataset.view === view));
  const sel = floorTo(o.start, 60), first = sel - 3 * HOUR, CW = 51, cols = [];
  for (let i = 0; i < 27; i++) {
    const t = first + i * HOUR, h = hourOf(t);
    if (!h) { if (t < sel) continue; break; }
    cols.push({ t, h, sel: t === sel, label: t === sel && follow ? W.now : String(parts(t).hh).padStart(2, '0') });
    for (const d of [dayStart(t), dayStart(t + HOUR)]) { const s = sunTimes(d, lat, lon); for (const [k, v] of [['Sunrise', s.sunrise], ['Sunset', s.sunset]]) if (v > t && v <= t + HOUR && !cols.some((c) => c.sun === v)) cols.push({ sun: v, kind: k, label: hhmm(v) }); }
  }
  if (!cols.length) { $('hourly').innerHTML = `<p class="sub">${noWx(store.getState())}</p>`; return; }
  const sunPic = (k) => `<svg viewBox="0 0 24 24" width="26" height="26"><path d="M4 18h16" stroke="var(--ink)" stroke-width="1.6" stroke-linecap="round"/><path d="M6.5 18a5.5 5.5 0 0 1 11 0z" fill="var(--sun)"/><path d="M12 ${k === 'Sunset' ? '4.5v5m-2.2-2.2L12 9.5l2.2-2.2' : '9.5v-5m-2.2 2.2L12 4.5l2.2 2.2'}" stroke="var(--sun)" stroke-width="1.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  let strip = '';
  if (view === 'wind') {
    const hs = cols.filter((c) => c.h), top = Math.max(20, ...hs.map((c) => c.h.gust)) + 2, Y = (v) => 30 - (v / top) * 26, xOf = (c) => cols.indexOf(c) * CW + CW / 2;
    const speed = hs.map((c, i) => `${i ? 'L' : 'M'}${xOf(c)} ${Y(c.h.wind).toFixed(1)}`).join(''), back = [...hs].reverse().map((c) => `L${xOf(c)} ${Y(c.h.gust).toFixed(1)}`).join('');
    strip = `<svg class="strip" width="${cols.length * CW}" height="34" viewBox="0 0 ${cols.length * CW} 34"><path d="${speed}${back}Z" fill="#59d38c" opacity=".3"/><path d="${speed}" fill="none" stroke="#3fd6c6" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="${xOf(hs.find((c) => c.sel) || hs[0])}" cy="${Y((hs.find((c) => c.sel) || hs[0]).h.wind).toFixed(1)}" r="3" fill="var(--sky-b)" stroke="#fff" stroke-width="1.6"/></svg>`;
  }
  $('hourly').innerHTML = `<div class="cols" style="width:${cols.length * CW}px">` + cols.map((c) => {
    let mid, foot = '';
    if (c.sun) { mid = sunPic(c.kind); foot = view === 'sky' ? `<span class="sunl">${c.kind}</span>` : view === 'rain' ? `<span class="dimt">${c.kind}</span>` : ''; if (view === 'wind') mid = `<span class="wsun">${sunPic(c.kind)}</span>`; }
    else if (view === 'sky') { mid = skyIcon(c.h.code, sunAltitude(c.t + 30 * MIN, lat, lon) > -0.833); foot = `${Math.round(c.h.temp)}°`; }
    else if (view === 'rain') { const f = Math.min(1, c.h.rate / 4); mid = `<span class="cap"><i style="height:${(f * 100).toFixed(0)}%"></i></span>`; foot = c.h.rate >= 0.05 ? `<span class="pct">${Math.max(0.1, c.h.rate).toFixed(1)} mm</span>` : `<span class="dimt">0 mm</span>`; }
    else { mid = `<span class="wnum">${Math.round(c.h.wind)}<small>mph</small></span>`; }
    return `<div class="hcol${view === 'wind' ? ' w' : ''}${c.h && !c.sel && c.t < sel ? ' past' : ''}"><span class="hl">${c.label}</span><span class="hm">${mid}</span>${view === 'wind' ? '' : `<span class="hf">${foot}</span>`}</div>`;
  }).join('') + `</div>${strip}`;
  const si = cols.findIndex((c) => c.sel); if (si >= 0) later.push(() => { $('hourly').scrollLeft = si * CW + CW / 2 - $('hourly').clientWidth / 2 + 6; });
}
const TEMP = [[-5, '#6aa8ff'], [4, '#63c6f0'], [10, '#7fd6c0'], [16, '#b4dc6a'], [21, '#f4d548'], [27, '#f5a03c'], [33, '#e9584c']];
// ---------- panels: one per datapoint
// How hard the compass needle shakes, 0 to 1: nothing below 20 mph sustained and 35 mph gusts, rising to full at 40 mph sustained
// or 65 mph gusts. Any wind at or past either starting point shakes it a little.
const shake = (w) => (w.sustainedMax >= 20 || w.gust >= 35 ? Math.max(0.001, Math.min(1, Math.max((w.sustainedMax - 20) / 20, (w.gust - 35) / 30))) : 0);
// OpenStreetMap, upriver to downriver. The club is at (50,50).
const windRiver = 'M19.7 106.0L17.9 103.3L17.7 98.5L16.7 97.5L14.9 96.6L14.4 95.7L14.6 95.0L15.6 94.2L20.3 92.6L21.1 91.7L21.5 90.4L21.4 89.1L19.7 84.6L16.4 81.7L15.5 80.4L15.1 78.6L15.0 72.9L16.0 70.1L23.6 64.9L29.4 59.4L31.0 58.5L36.9 56.8L37.8 56.0L39.7 52.7L42.4 50.8L47.0 50.7L50.0 50.0L52.2 47.6L53.1 46.1L53.4 44.8L53.4 41.5L54.3 38.6L57.6 35.3L58.7 34.9L62.1 30.8L63.3 29.8L65.5 29.7L67.3 30.5L68.8 33.4L70.6 40.0L72.3 42.2L74.4 43.2L74.48 43.53L74.74 44.78L74.81 45.46L74.87 45.82L74.95 46.19L75.11 46.85L75.52 48.25L75.90 49.59L75.98 49.82L76.10 50.12L76.23 50.40L76.37 50.68L76.52 50.93L76.81 51.35L76.91 51.48L77.07 51.70L78.06 53.02L78.32 53.29L78.60 53.55L78.77 53.69L78.99 53.85L79.22 54.00L79.45 54.14L79.75 54.30L80.07 54.47L80.35 54.60L80.57 54.68L80.87 54.77L81.05 54.81L81.30 54.84L81.30 54.84L81.59 54.87L81.88 54.86L82.17 54.84L82.44 54.80L82.68 54.74L82.92 54.67L83.13 54.58L83.30 54.49L83.55 54.33L83.73 54.19L84.01 53.95L84.32 53.62L84.50 53.38L84.63 53.19L84.67 53.12L85.01 52.28L85.31 51.37L85.64 49.96L85.87 48.86L86.18 47.71L86.64 45.97L86.76 44.99L86.80 44.11L86.93 43.21L86.96 43.03L87.05 42.37L87.13 41.75L87.20 41.11L87.27 40.16L87.37 39.28L87.62 37.98L87.93 36.89L88.45 35.40L89.04 33.81L89.85 32.04L90.53 30.72L90.64 30.50L90.76 30.27L91.37 29.16L91.99 28.04L93.17 26.00L93.17 26.00L93.28 25.75L93.39 25.34L93.46 25.13L93.72 24.45L94.15 22.49L94.15 22.49L94.16 22.25L94.27 21.92L94.36 21.59L94.55 20.91L94.76 19.62L95.00 18.28L95.09 17.81L95.49 16.24L95.66 15.76L95.94 15.08L96.10 14.63L96.17 14.39L96.28 13.91L96.58 13.08L97.18 11.94L97.41 11.58L97.71 11.18L97.88 10.98L98.39 10.37L98.58 10.18';
const roseTicks = Array.from({ length: 120 }, (_, i) => {
  if (Math.min(i % 30, 30 - i % 30) <= 2) return '';
  return `<path transform="rotate(${i * 3})" d="M0 -89v${i % 5 ? 7 : 11}" opacity="${i % 5 ? .38 : .8}"/>`;
}).join('');

function rose(o, rate) {
  const flow = Math.abs(rate) < CONFIG.tide.slackRate ? 'Slack water' : rate > 0 ? 'Incoming tide' : 'Outgoing tide';
  const sh = o.wind ? shake(o.wind) : 0;
  // The ring points downwind. Only the ring moves in gusts.
  const ring = o.wind ? `<svg class="rose-needle${sh ? ' gusty' : ''}" viewBox="-117 -117 234 234" aria-hidden="true" style="--amp:${(3 + 13 * sh).toFixed(1)}deg;--dur:${(1.1 - .7 * sh).toFixed(2)}s">
    <path transform="rotate(${o.wind.dir + 90})" fill="var(--ink)" fill-rule="evenodd" d="M97.63 -27.75 A101.5 101.5 0 1 0 97.63 27.75 L114 0Z M98.5 0 A98.5 98.5 0 1 0 -98.5 0 A98.5 98.5 0 1 0 98.5 0Z"/></svg>` : '';
  const current = Math.abs(rate) < CONFIG.tide.slackRate ? '' :
    `<use href="#wind-river" class="tidal-flow" style="animation-direction:${rate > 0 ? 'normal' : 'reverse'};animation-duration:${(Math.max(4, 3 / Math.abs(rate)) * (document.documentElement.dataset.ink==="dark" ? .4 : 1)).toFixed(2)}s"/>`;
  return `<div class="rose"><svg class="rose-face" viewBox="-117 -117 234 234" role="img" aria-label="${o.wind ? 'Wind from ' + o.wind.compass + '. ' : ''}${flow}" fill="var(--ink)">
    <g stroke="var(--ink)" stroke-width="1.35">${roseTicks}</g>
    <g font-size="16" font-weight="700" text-anchor="middle"><text y="-77">N</text><text y="89">S</text><text x="-83" y="6">W</text><text x="83" y="6">E</text></g>
    <g transform="scale(1.05) translate(-50 -50)">
      <defs><path id="wind-river" d="${windRiver}"/></defs>
      <g fill="none" stroke-linejoin="round" stroke-linecap="round"><use href="#wind-river" stroke="var(--water)" stroke-width="3.2"/>${current}</g>
      <circle cx="50" cy="50" r="4" stroke="var(--bar)" stroke-width="1.6"/>
    </g></svg>${ring}</div>`;
}
function sunArc(o) {
  const VW = 170, VH = 58, mid = 30, A = 17, t0 = dayStart(o.start), t1 = addDays(t0, 1), noon = (o.light.sunrise + o.light.sunset) / 2;
  const X = (t) => ((t - t0) / (t1 - t0)) * VW, Y = (t) => mid - A * Math.cos(((t - noon) / (24 * HOUR)) * 2 * Math.PI);
  const seg = (a, b) => { let d = ''; for (let t = a; t <= b + 1; t += 10 * MIN) d += `${d ? 'L' : 'M'}${X(Math.min(t, b)).toFixed(1)} ${Y(Math.min(t, b)).toFixed(1)}`; return d; };
  const hor = Y(o.light.sunrise), t = Math.min(t1, Math.max(t0, (o.start + o.end) / 2)), ns = 'fill="none" stroke-width="3" stroke-linecap="round" vector-effect="non-scaling-stroke"';
  return `<div class="wavebox"><svg viewBox="0 0 ${VW} ${VH}" preserveAspectRatio="none" role="img" aria-label="${W.sun}">
    <path d="${seg(t0, o.light.sunrise)}" ${ns} stroke="var(--under)"/><path d="${seg(o.light.sunset, t1)}" ${ns} stroke="var(--under)"/>
    <path d="${seg(o.light.sunrise, o.light.sunset)}" ${ns} stroke="var(--ink)" opacity=".75"/>
    <path d="M0 ${hor.toFixed(1)}H${VW}" stroke="var(--ink)" stroke-width="1" opacity=".55" vector-effect="non-scaling-stroke"/></svg><i style="left:${((X(t) / VW) * 100).toFixed(2)}%;top:${((Y(t) / VH) * 100).toFixed(2)}%"></i></div>`;
}
function moonPath(cx, cy, r, phase) {
  const k = Math.cos(2 * Math.PI * phase), waxing = phase < 0.5, rx = (Math.abs(k) * r).toFixed(2);
  return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="var(--moon-dark)"/><path d="M${cx} ${cy - r}A${r} ${r} 0 0 ${waxing ? 1 : 0} ${cx} ${cy + r}A${rx} ${r} 0 0 ${(k > 0) === waxing ? 0 : 1} ${cx} ${cy - r}Z" fill="var(--moon-lit)"/><circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="var(--moon-edge)" stroke-width=".8"/>`;
}
// What springs and neaps are, shown when either word is pressed or the pointer rests on it.
const TIDE_SAY = {
  springs: 'Spring tides are the biggest: the highest high water, the lowest low water and the fastest flow. They come a day or two after a full or new moon.',
  neaps: 'Neap tides are the smallest: high and low water are closest together and the flow is slowest. They come a day or two after a first or last quarter moon.',
};
// A small extra: pressing "Full moon" gives that moon's traditional name and what it is named after.
const american = (name, month, after) => `The ${name}: the traditional North American name for ${month}'s full moon, after ${after}.`;
const MOON_SAY = {
  wolf: american('Wolf Moon', 'January', 'the wolves heard howling in midwinter'),
  snow: american('Snow Moon', 'February', "the month's heavy snow"),
  worm: american('Worm Moon', 'March', 'the worms that appear as the ground thaws'),
  pink: american('Pink Moon', 'April', 'the pink phlox that flowers in spring'),
  flower: american('Flower Moon', 'May', 'the flowers of late spring'),
  strawberry: american('Strawberry Moon', 'June', 'the strawberry harvest'),
  buck: american('Buck Moon', 'July', 'the new antlers bucks grow in summer'),
  sturgeon: american('Sturgeon Moon', 'August', 'the sturgeon once caught in the Great Lakes in late summer'),
  corn: american('Corn Moon', 'September', 'the corn harvest'),
  beaver: american('Beaver Moon', 'November', 'the beavers building their winter dams'),
  cold: american('Cold Moon', 'December', 'the long, cold nights of midwinter'),
  harvest: 'The Harvest Moon: the full moon nearest the autumn equinox. Its light let farmers work late bringing in the harvest.',
  hunter: "The Hunter's Moon: the full moon after the Harvest Moon, named for the hunting done by its light before winter.",
  blue: 'A Blue Moon: the second full moon in one calendar month.',
};
function cycle(o, st) {
  // The chosen day sits in the middle, a week either side. Built from page elements, not one scaled picture,
  // so its lettering is the same size as everywhere else. Each new, quarter and full moon in view is named over its
  // picture, with a short line down to it: in nearly every fortnight that is the last one before the chosen day and the next one after.
  const n = 15, d0 = dayStart(o.start), first = addDays(d0, -7);
  const rangeOf = (d) => { const ev = (st.predicted || st.tide).events(d, addDays(d, 1)),   // the tables alone: springs and neaps are the moon's doing, not today's weather
    hs = ev.filter((e) => e.type === 'high').map((e) => e.h), ls = ev.filter((e) => e.type === 'low').map((e) => e.h); return hs.length && ls.length ? Math.max(...hs) - Math.min(...ls) : 0; };
  const wide = Array.from({ length: n + 6 }, (_, i) => rangeOf(addDays(first, i - 3)));   // three days beyond each end, so an edge is never mistaken for a peak
  const days = Array.from({ length: n }, (_, i) => { const d = addDays(first, i); return { d, range: wide[i + 3], phase: moonPhase(d + 12 * HOUR).phase }; });
  const turnOf = (i, pick) => { const near = wide.slice(i, i + 7); return near.every((v) => v > 0) && near.indexOf(pick(...near)) === 3; };   // the largest (or smallest) range of the week centred on it
  const named = days.map((x) => {                                // the day on which the moon reaches new, a quarter or full
    const a = moonPhase(x.d).phase, b = moonPhase(addDays(x.d, 1)).phase;
    return a > 0.9 && b < 0.1 ? 'New moon' : a < 0.25 && b >= 0.25 ? 'First quarter' : a < 0.5 && b >= 0.5 ? 'Full moon' : a < 0.75 && b >= 0.75 ? 'Last quarter' : '';
  });
  const H = (r) => Math.max(6, 8 + ((r - 2.6) / (6.4 - 2.6)) * 40), edge = (i) => (i < 2 ? ' at-start' : i > n - 3 ? ' at-end' : '');
  const word = (w) => `<button class="cyc-word" type="button" data-explain="${esc(TIDE_SAY[w])}" aria-label="${cap(w)}. ${esc(TIDE_SAY[w])}">${w}</button>`;
  const label = (x, name) => { const say = name === 'Full moon' && MOON_SAY[fullMoonName(x.d, addDays(x.d, 1))]; return say ? `<button class="cyc-word" type="button" data-explain="${esc(say)}" aria-label="${name}. ${esc(say)}">${name}</button>` : `<em>${name}</em>`; };
  return `<div class="cyc" role="group" aria-label="${W.moon}">` + days.map((x, i) => `<div class="cyc-col${x.d === d0 ? ' sel' : ''}${named[i] ? ' named' : ''}">
      <span class="cyc-tag${edge(i)}">${named[i] ? label(x, named[i]) : ''}</span>
      <svg class="cyc-moon" viewBox="0 0 16 16">${moonPath(8, 8, 6.5, x.phase)}</svg>
      <span class="cyc-bar"><span class="cyc-tag${edge(i)}">${turnOf(i, Math.max) ? word('springs') : turnOf(i, Math.min) ? word('neaps') : ''}</span><i style="height:${H(x.range).toFixed(0)}px"></i></span>
      <span class="cyc-day">${x.d === dayStart(Date.now()) ? `<span class="today">${W.today}</span>` : `<span>${shortDay(x.d + 12 * HOUR).d}</span>`}</span></div>`).join('') + `</div>`;
}
const card = (title, big, sub = '', cls = '', extra = '') => `<section class="tile card ${cls}"><h2 class="t">${title}</h2>${extra}${big !== '' ? `<p class="big">${big}</p>` : ''}${sub ? `<p class="sub">${sub}</p>` : ''}</section>`;
const BOAT = { single: [44, [36]], double: [54, [29, 43]], quad: [66, [16, 29, 43, 56]] };
// A sculling boat from above: a slim shell, a head for each rower and a pair of sculls with blades.
function boatIcon(cls) {
  const [len, seats] = BOAT[cls], a = 36 - len / 2, b = 36 + len / 2;
  const crew = seats.map((x) => `<path d="M${x + 3} 14L${x - 1} 3.5M${x + 3} 14L${x - 1} 24.5" stroke-width="1.4"/><path d="M${x - 0.4} 4.6l-1.6 -3.4M${x - 0.4} 23.4l-1.6 3.4" stroke-width="2.6"/><circle cx="${x}" cy="14" r="2.3" fill="currentColor" stroke="none"/>`).join('');
  return `<svg viewBox="0 0 72 28" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M${a} 14Q36 10.4 ${b} 14Q36 17.6 ${a} 14Z" fill="currentColor" fill-opacity=".3" stroke-width="1.3"/>${crew}</svg>`;
}
const STATE = { go: ['ok', 'Go'], caution: ['amber', 'Caution'], warning: ['red', 'Not recommended'] };
function drawBoats(o) {
  const b = $('boats');
  b.hidden = !o.boats;
  if (!o.boats) return;
  // Each boat's row opens a window that says why, in the figures the rule itself used.
  patch(b, `<h2 class="t">Boats</h2><div class="boatrow">` + Object.entries(o.boats).map(([cls, state]) => `<button class="boat" type="button" data-open="${act(() => boatWindow(o, cls, state))}">${boatIcon(cls)}<b>${cap(cls)}</b>${pill(STATE[state][1], STATE[state][0])}<i class="more"></i></button>`).join('') + `</div>`);
}
// The reasons a boat is at Caution or Not recommended, as one sentence: they come from the very tests that set the verdict.
function boatWhy(o, cls) {
  const say = {
    wind: `wind up to ${Math.round(o.wind.sustainedMax)} mph`, gust: `gusts of ${Math.round(o.wind.gust)} mph`, waves: `waves of about ${Math.round(o.wind.waves.height * 100)} cm`,
    againstTide: 'wind against the tide', whiteHorses: 'white horses likely', fog: `fog (visibility ${visText(o.sky.visibility)})`, denseFog: `dense fog (visibility ${visText(o.sky.visibility)})`, thunder: 'thunder',
    low: `low tide (${m1(o.tide.lowest.h)} m)`, veryLow: `extremely low tide (${m1(o.tide.lowest.h)} m)`,
  };
  const l = o.boatsWhy[cls].map((k) => say[k]);
  return l.length ? `${cap(l.length > 1 ? `${l.slice(0, -1).join(', ')} and ${l[l.length - 1]}` : l[0])}.` : '';
}
function boatWindow(o, cls, state) {
  const lim = CONFIG.boats[cls], d = document.createElement('div');
  d.className = 'sources boat-meters';
  function meter(label, key, raw, unit) {
    const amber=lim.caution[key], red=lim.warning[key]
    const high=Math.max(red*1.25,raw*1.04)
    const pct=n=>(100*n/high).toFixed(2)+'%'
    const value=Math.round(raw*10)/10
    return `<div class="reading">
      <div class="reading-title"><span>${label}</span></div>
      <div class="reading-scale" style="--caution:${pct(amber)};--warning:${pct(red)};--value:${pct(raw)}" role="meter" aria-label="${label}" aria-valuemin="0" aria-valuemax="${high}" aria-valuenow="${raw}" aria-valuetext="${value} ${unit}, caution from ${amber}, not recommended from ${red}">
        <b>${value} ${unit}</b><i></i><span>${amber}</span><span>${red}</span>
      </div></div>`
  }
  d.innerHTML = `<p>${esc(state === 'go' ? `Nothing ${hourPassed(o) ? 'was' : 'is'} over the limits for a ${cls} in this hour.` : boatWhy(o, cls))}</p>
    ${meter('Wind','wind',o.wind.sustainedMax,'mph')}
    ${meter('Gusts','gust',o.wind.gust,'mph')}
    ${meter('Waves','waves',o.wind.waves.height*100,'cm')}
    <p><b>Caution</b> Also when a wind of ${CONFIG.wind.againstTide} mph or more is against the tide, in fog, or at a low tide (below 0.5 m).</p>
    <p><b>Not recommended</b> Also ${cls === 'quad' ? '' : 'with white horses, '}in dense fog, in thunder, or at an extremely low tide (below 0.3 m).</p>`;
  openWindow({title:`${cap(cls)}: ${STATE[state][1]}`, body:d})
  const placeReadings = () => {
    if(!d.isConnected){observer.disconnect();return}
    for(const scale of d.querySelectorAll('.reading-scale')){
      const marker=scale.querySelector('b')
      const half=Math.ceil(marker.offsetWidth/2)
      marker.style.left='clamp('+(half-5)+'px,var(--value),calc(100% - '+(half-5)+'px))'
      scale.classList.toggle('low',marker.offsetLeft-half<scale.previousElementSibling.firstElementChild.offsetWidth+4)
    }
  }
  const observer=new ResizeObserver(placeReadings)
  observer.observe(d)
  requestAnimationFrame(placeReadings)
}

// ---------- a sewage spill, in its window: where it is on the river, and which way the tide carries it
const KX = 69.4, KY = 111.2;                                      // kilometres to a degree of longitude, and of latitude, here
const mapXY = (la, lo) => [(lo - lon) * KX, (lat - la) * KY];     // kilometres east and south of the club
const LINE_XY = RIVER_LINE.map(([la, lo]) => mapXY(la, lo));
const LINE_KM = LINE_XY.reduce((acc, p, i) => { acc.push(i ? acc[i - 1] + Math.hypot(p[0] - LINE_XY[i - 1][0], p[1] - LINE_XY[i - 1][1]) : 0); return acc; }, []);
function onRiver(x, y) {                                          // the nearest point of the river's centre line, and how far along the line it is
  let best = { off: Infinity };
  for (let i = 1; i < LINE_XY.length; i++) {
    const [ax, ay] = LINE_XY[i - 1], [bx, by] = LINE_XY[i], vx = bx - ax, vy = by - ay;
    const t = Math.max(0, Math.min(1, ((x - ax) * vx + (y - ay) * vy) / (vx * vx + vy * vy))), px = ax + t * vx, py = ay + t * vy, off = Math.hypot(x - px, y - py);
    if (off < best.off) best = { off, x: px, y: py, km: LINE_KM[i - 1] + t * (LINE_KM[i] - LINE_KM[i - 1]), turn: Math.atan2(vy, vx) * 180 / Math.PI };
  }
  return best;
}
const CLUB_AT = onRiver(0, 0);
const riverKm = (o) => onRiver(...mapXY(o.lat, o.lon)).km - CLUB_AT.km;   // by river from the club: below zero is upriver
// The way the water moves through the hour: [{ up, from }], one entry unless the tide turns in it.
function flows(o) {
  const live = Date.now() < o.end && (follow || o.start <= Date.now());
  const ph = live ? phasesBetween(store.getState().tide, Math.max(Date.now(), o.start), o.end) : o.tide.phases, out = [];
  for (const p of ph) { const up = p.pattern === 'in'; if (!out.length || out[out.length - 1].up !== up) out.push({ up, from: p.from }); }
  return out;
}
function spillMap(items, up) {
  const xs = LINE_XY.map((p) => p[0]), ys = LINE_XY.map((p) => p[1]);
  const H = Math.max(...ys) - Math.min(...ys) + 1.4, Wd = H * 1.26, x0 = (Math.min(...xs) + Math.max(...xs)) / 2 - Wd / 2, y0 = Math.min(...ys) - 0.7, u = H / 240;   // u: one pixel, in kilometres
  const f = (n) => n.toFixed(3);
  const label = (x, y, text, cls, left) => `<text class="${cls}" x="${f(x + (left ? -9 : 9) * u)}" y="${f(y)}" text-anchor="${left ? 'end' : 'start'}" dominant-baseline="central" font-size="${f((cls === 'ref' ? 11 : 12) * u)}">${esc(text)}</text>`;
  const marks = items.map((o) => ({ ...o, xy: mapXY(o.lat, o.lon) })), named = new Set();
  // a few places to read the map by; one that names a spill gives way to the spill's own label
  const refs = [['Snodland', 51.329, 0.452, false], ['Wouldham', 51.355, 0.455, false], ['The pylons', 51.3677, 0.4538, false], ['Rochester Bridge', 51.3925, 0.4995, true]]
    .filter(([name]) => !marks.some((m) => cap(m.place.replace(/^the /, '')) === name))
    .map(([name, la, lo, left]) => { const p = onRiver(...mapXY(la, lo)); return `<circle cx="${f(p.x)}" cy="${f(p.y)}" r="${f(1.8 * u)}" class="refdot"/>${label(p.x, p.y, name, 'ref', left)}`; }).join('');
  // arrowheads on the river for the way the water is moving
  let arrows = '';
  for (let k = 1.4; k < LINE_KM[LINE_KM.length - 1] - 0.6; k += 2.3) {
    const i = LINE_KM.findIndex((d) => d >= k), [ax, ay] = LINE_XY[i - 1], [bx, by] = LINE_XY[i], t = (k - LINE_KM[i - 1]) / (LINE_KM[i] - LINE_KM[i - 1]);
    const x = ax + t * (bx - ax), y = ay + t * (by - ay), turn = Math.atan2(by - ay, bx - ax) * 180 / Math.PI + (up ? 180 : 0);
    if (marks.some((m) => Math.hypot(m.xy[0] - x, m.xy[1] - y) < 0.5) || Math.hypot(x, y) < 0.5) continue;
    arrows += `<path class="flow" d="M${f(-3.2 * u)} ${f(-3.8 * u)}L${f(2.2 * u)} 0L${f(-3.2 * u)} ${f(3.8 * u)}" transform="translate(${f(x)} ${f(y)}) rotate(${turn.toFixed(1)})" stroke-width="${f(1.6 * u)}"/>`;
  }
  const spills = marks.map((m) => {
    const key = m.place, first = !named.has(key); named.add(key);
    const nearClub = Math.hypot(m.xy[0], m.xy[1]) < 1.2, left = nearClub || m.xy[0] > 1.5;
    return `<circle cx="${f(m.xy[0])}" cy="${f(m.xy[1])}" r="${f(9 * u)}" class="spillhalo"/><circle cx="${f(m.xy[0])}" cy="${f(m.xy[1])}" r="${f(4.5 * u)}" class="spilldot"/>${first ? label(m.xy[0], m.xy[1], cap(m.place.replace(/^the /, '')), 'spillname', left) : ''}`;
  }).join('');
  return `<svg class="spillmap" viewBox="${f(x0)} ${f(y0)} ${f(Wd)} ${f(H)}" role="img" aria-label="The river from Snodland to Rochester Bridge, with the club and the spill marked">
    <path class="river" d="M${LINE_XY.map((p) => `${f(p[0])} ${f(p[1])}`).join('L')}" stroke-width="${f(3.4 * u)}"/>${arrows}${refs}
    <circle cx="${f(CLUB_AT.x)}" cy="${f(CLUB_AT.y)}" r="${f(4.5 * u)}" class="clubdot" stroke-width="${f(2 * u)}"/>${label(CLUB_AT.x, CLUB_AT.y, 'Club', 'clubname', false)}${spills}</svg>`;
}
function spillWindow(items, o) {
  const fl = flows(o), when = hourPassed(o) ? 'past' : o.start > Date.now() ? 'ahead' : 'now';
  const is = { past: 'was', now: 'is', ahead: 'will be' }[when], dir = (f) => (f.up ? 'coming in' : 'going out');
  const then = (f) => ({ past: f.up ? 'It then came in' : 'It then went out', now: f.up ? 'It then comes in' : 'It then goes out', ahead: f.up ? 'It will then come in' : 'It will then go out' }[when]);
  const carried = (up, km) => (km < -0.3 ? (up ? 'away from the club' : 'towards the club') : km > 0.3 ? (up ? 'towards the club' : 'away from the club') : up ? 'upriver, along the stretch rowed' : 'downriver, away from the stretch rowed');
  const count = (n) => ['', '', 'Two', 'Three', 'Four'][n] || String(n);
  const places = new Map();
  for (const x of items) { if (!places.has(x.place)) places.set(x.place, []); places.get(x.place).push(x); }
  const text = [...places].map(([place, list]) => {
    const km = riverKm(list[0]), met = list.some((x) => o.spills.includes(x));
    const where = Math.abs(km) < 0.3 ? 'At the club.' : `About ${Math.abs(km) < 10 ? Math.abs(km).toFixed(1) : Math.round(Math.abs(km))} km ${km < 0 ? 'upriver' : 'downriver'} of the club.`;
    const times = list.map((x) => (x.active ? `Started ${stamp(x.start, o)}; no end reported.` : `Ran from ${stamp(x.start, o)} to ${stamp(x.end, o)}.`)).join(' ');
    const tide = fl[1] ? `The tide ${is} ${dir(fl[0])} until ${hhmm(fl[1].from)}, carrying it ${carried(fl[0].up, km)}. ${then(fl[1])}, carrying it ${carried(fl[1].up, km)}.` : `The tide ${is} ${dir(fl[0])}, carrying it ${carried(fl[0].up, km)}.`;
    const reach = met ? `${when === 'past' ? 'Was likely' : 'Likely'} to be met on this row.` : `${when === 'past' ? 'Was not' : 'Not'} expected to reach this row.`;
    const lead = places.size > 1 ? `<b>${esc(cap(place.replace(/^the /, '')))}</b> ` : '';
    return `<p>${lead}${where} ${list.length > 1 ? `${count(list.length)} outfalls. ` : ''}${times}</p><p>${tide}</p><p>${reach}</p>`;
  }).join('');
  const d = document.createElement('div');
  d.className = 'sources spill';
  d.innerHTML = spillMap(items, fl[0].up) + text;
  const names = [...places.keys()];
  openWindow({ title: names.length === 1 ? `Sewage spill · ${cap(names[0].replace(/^the /, ''))}` : 'Sewage spills', body: d });
}
// ---------- Rowability: the chosen hour's score, then the day as a bar every 10 minutes, each the score of an hour's row starting there
const ROW_WORD = { wind: 'wind', gust: 'gusts', waves: 'waves', cold: 'cold', againstTide: 'wind against the tide', whiteHorses: 'white horses',
  low: 'low tide', veryLow: 'extremely low tide', belowWood: 'water below the wood', mist: 'mist', fog: 'fog', dense: 'dense fog',
  thunder: 'thunder', storm: 'storm-force gusts', rain: 'rain', dark: 'darkness', dusk: 'darkness for part of the hour', spill: 'a sewage spill' };
// the biggest few reasons, in words; darkness is always among them when it counts at all
const why = (r, n) => { const top = r.off.slice(0, n), d = r.off.find((x) => x.key === 'dark' || x.key === 'dusk'); if (d && !top.includes(d)) top[n - 1] = d; return andList(top.map((x) => ROW_WORD[x.key])); };
// a word for a score: a storm is dangerous whatever the number
const rating = (r) => (r.storm ? 'Dangerous' : r.score >= 90 ? 'Ideal' : r.score >= 85 ? 'Excellent' : r.score >= 70 ? 'Good' : r.score >= 55 ? 'Acceptable' : r.score >= 40 ? 'Fair' : r.score >= 20 ? 'Poor' : 'Very poor');
// red at 0, amber at 50, green at 100
const rowColour = (n) => { const [a, b, t] = n < 50 ? ['#ff6b5e', '#ffc04d', n / 50] : ['#ffc04d', '#4fd18b', (n - 50) / 50]; return mix(a, b, t); };
// what lowered a score, in words only: the weights themselves are not given
const andList = (l) => (l.length > 1 ? `${l.slice(0, -1).join(', ')} and ${l[l.length - 1]}` : l[0]);
const rowExplain = (r, label) => !r ? `${label}: no forecast for this time.`
  : `${label}: ${rating(r)} conditions for rowing${r.storm ? '. Do not go out' : ''}. ${r.score} out of 100.${!r.storm && r.score >= 90 ? '' : ` ${r.off.length ? `Lowered mostly by ${why(r, 3)}.` : 'Nothing is holding it back.'}`}`;   // 90 or more: ideal, nothing to explain
// Every slot of a day, each an hour's row starting there. Scoring a day's 144 slots is the heaviest work on the page, so each
// day's scores are kept until new data comes in or ten minutes pass, and the days either side of the chosen one are scored
// ahead, a few slots at a time while the page is idle, so a tap on the next or last day finds them ready.
const rowKept = new Map();
let rowShown = null;
const rowKey = (d0, step) => { const st = store.getState(); return `${d0}|${step}|${st.updated.wx}|${st.updated.overflows}|${st.updated.gauges}|${Math.floor(Date.now() / (10 * MIN))}`; };
function slotsFor(d0, step, budget = Infinity) {                  // as far as the time budget allows; null if not finished
  const key = rowKey(d0, step);
  let k = rowKept.get(key);
  if (!k) { if (rowKept.size > 16) rowKept.clear(); k = { list: [], next: d0 }; rowKept.set(key, k); }
  const end = addDays(d0, 1), stop = performance.now() + budget;
  while (k.next < end && performance.now() < stop) { k.list.push({ t: k.next, r: rowability(store.outing(k.next)) }); k.next += step * MIN; }
  return k.next >= end ? k.list : null;
}
const rowSlots = (o, step) => slotsFor(dayStart(o.start), step);
const idle = window.requestIdleCallback || ((f) => setTimeout(() => f({ timeRemaining: () => 8 }), 60));
let warming = 0;
function warmRows() {
  const ask = ++warming, d0 = dayStart(start), [a, b] = span(), todo = [addDays(d0, 1), addDays(d0, -1), dayStart(Date.now())].filter((d) => d >= a && d < b);
  const work = (dl) => {
    if (ask !== warming || !store.getState().tide) return;      // a newer choice has taken over
    while (todo.length && slotsFor(todo[0], 10, Math.max(2, Math.min(10, dl.timeRemaining() - 1)))) todo.shift();
    if (todo.length) idle(work);
  };
  idle(work);
}
function drawRowability(o) {
  const el = $('rowability');
  el.hidden = false;
  const r = rowability(o), step = 10, slots = rowSlots(o, step), h0 = floorTo(o.start, 60), inHour = (t) => t >= h0 && t < h0 + HOUR,
    nowSlot = dayStart(Date.now()) === dayStart(o.start) ? floorTo(Date.now(), 10) : null;   // the clock hour the chosen time falls in, so the picked-out bars line up with the hour groups
  const head = r ? `<button class="rowscore" type="button" data-explain="${esc(rowExplain(r, 'This hour'))}"><span class="big">${r.score}</span><span class="of">/100</span></button>
      <p class="say">${r.storm ? pill(hourPassed(o) ? 'Dangerous. It was not safe to go out.' : 'Dangerous. Do not go out.', 'red') : r.score >= 90 ? '<b class="rate">Ideal conditions.</b>' : `<b class="rate">${rating(r)}.</b> ${r.off.length ? `Lowered mostly by ${why(r, 2)}.` : 'Nothing is holding it back.'}`}</p>` : `<p class="say">${noWx(store.getState())}</p>`;
  const cells = slots.map(({ t, r: s }) => {
    const tip = esc(rowExplain(s, hhmm(t))), sel = inHour(t) ? ' sel' : '';
    // each hour labelled under its first bar; Now under the 10 minutes that hold the present, on today's strip. The two fit side by side
    // (Now spills about 3 px into each neighbour), so an hour label is dropped only where Now sits on that same bar.
    const hourMark = t === nowSlot ? `<em class="now">${W.now}</em>` : parts(t).mm === 0 ? `<em>${hhmm(t).slice(0, 2)}</em>` : '<em></em>';
    return `<button class="rb${sel}${parts(t).mm === 0 ? ' hr' : ''}" type="button" data-explain="${tip}"><i style="height:${s ? 4 + s.score * 0.6 : 2}px;background:${s ? rowColour(s.score) : 'var(--hover)'}"></i><small>${s ? s.score : '–'}</small>${hourMark}</button>`;
  }).join('');
  patch($('rowhead'), head);
  const strip = $('rowstrip'), left = stripLeft;
  strip.className = `hscroll rowstrip bars-row${nowSlot != null ? ' hasnow' : ''}`;   // with Now on the strip, the hour labels stay plain
  patch(strip, cells);
  // Centred on Now while following the present (moving along as the minutes pass), otherwise on the chosen hour; between those moments
  // the strip stays where it was scrolled.
  const key = follow ? `now ${nowSlot}` : `at ${o.start}`;
  if (rowShown !== key) {
    rowShown = key;
    later.push(() => {
      const now = follow && strip.querySelector('.now')?.parentElement, sels = strip.querySelectorAll('.sel');
      if (now) strip.scrollLeft = now.offsetLeft + now.offsetWidth / 2 - strip.clientWidth / 2;
      else if (sels.length) { const a = sels[0].offsetLeft, b = sels[sels.length - 1].offsetLeft + sels[sels.length - 1].offsetWidth; strip.scrollLeft = (a + b) / 2 - strip.clientWidth / 2; }
    });
  } else later.push(() => { strip.scrollLeft = left; });
}

const waveTile = `<section class="tile card wave"><div class="chart-head"><h2 class="t">Waves</h2><div class="seg"><button>Now</button><button>+30</button><button>+60</button><button>+90</button></div></div><p class="big"><span id="cm"></span>&#8239;cm <small>at the club</small></p><div class="wave-track"><svg id="profile" role="slider" tabindex="0" aria-label="Estimated wave height along the river" aria-valuemin="0" aria-valuemax="100" aria-valuenow="50"></svg><svg id="probe" aria-hidden="true"><path stroke="var(--ink)" opacity=".6"/><circle r="4.5" fill="var(--ink)"/></svg><div class="pin" id="wavepin"></div></div><p class="say" id="noteWave"></p></section>`;
const rainMap = `<div class="radar estuary"><svg viewBox="48.4 68.2 317 387.5" preserveAspectRatio="xMidYMid slice" role="img" aria-label="Rain over the Thames Estuary. The white dot marks the club.">
<defs><path id="coast"/></defs>
<rect width="512" height="512" fill="#142b50"/>
<use href="#coast" fill-rule="evenodd" fill="#42577c"/>
<foreignObject x="46.46" y="65.84" width="320.92" height="392.24"><canvas xmlns="http://www.w3.org/1999/xhtml" width="180" height="220" style="position:static;display:block;width:100%;height:100%;filter:none"></canvas></foreignObject>
<use href="#coast" fill="none" stroke="#d3ecff" stroke-opacity=".86" stroke-linejoin="round" stroke-width="1.55"/>
<circle cx="206.9" cy="261.95" r="13" fill="#fff5"/><circle cx="206.9" cy="261.95" r="7" stroke="#17264a" stroke-width="3" fill="#fff"/>
</svg></div>`;
const tile = (title, body, say = '', cls = '') => `<section class="tile card ${cls}"><h2 class="t">${title}</h2>${body}${say ? `<p class="say">${say}</p>` : ''}</section>`;
function drawPanels(o, st) {
  // A change of pattern is only worth saying if it falls inside the rowing hour (Oliver, 20 Dec 2026: "It's only relevant
  // information if the tide changes in the middle of your rowing hour"). So the pattern runs from the start of the hour,
  // or from this minute once the hour is under way, and never from before the hour begins.
  const live = Date.now() < o.end && (follow || o.start <= Date.now());   // looking at the present
  const T = o.tide, ph = live ? phasesBetween(st.tide, Math.max(Date.now(), o.start), o.end) : T.phases, first = ph[0].pattern;
  const air = airBetween(st.air, o.start, o.end), uv = air?.uv == null ? null : Math.round(air.uv), band = (v) => (v >= 11 ? 'Extreme' : v >= 8 ? 'Very high' : v >= 6 ? 'High' : v >= 3 ? 'Moderate' : 'Low');
  let uvSay = '';
  if (uv != null && st.air) {
    const dayEnd = addDays(dayStart(o.start), 1), rest = [];
    for (let t = floorTo(o.start, 60); t < dayEnd; t += HOUR) { const v = st.air.uv[Math.floor((t - st.air.uvT0) / HOUR)]; if (v != null) rest.push({ t, v }); }
    const need = rest.filter((x) => Math.round(x.v) >= 3);
    uvSay = !need.length ? 'Stays low today.' : uv >= 3 ? `Use sun protection until ${hhmm(need[need.length - 1].t + HOUR)}.` : `Use sun protection ${hhmm(need[0].t)}–${hhmm(need[need.length - 1].t + HOUR)}.`;
  }
  const uvBar = uv == null ? '' : `<div class="uvbar"><i style="left:${(Math.min(1, uv / 11) * 100).toFixed(1)}%"></i></div>`;
  // pollen on the Met Office scale: low, moderate, high, very high
  const POLLEN = ['Low', 'Moderate', 'High', 'Very high'];
  const pollenLevel = (v) => { let lv = -1, type = ''; for (const k of ['grass', 'birch', 'alder']) { if (v[k] == null) continue; const lim = CONFIG.pollen[k], l = v[k] >= lim[2] ? 3 : v[k] >= lim[1] ? 2 : v[k] >= lim[0] ? 1 : 0; if (l > lv) { lv = l; type = k; } } return { lv, type }; };
  const pl = air ? pollenLevel(air) : { lv: -1 };
  let pollenSay = '';
  if (pl.lv > 0) pollenSay = `${cap(pl.type)} pollen`;
  else if (pl.lv === 0) { const rest = airBetween(st.air, o.start, addDays(dayStart(o.start), 1) - 1); if (rest && pollenLevel(rest).lv === 0) pollenSay = 'Stays low today.'; }
  const pollenBar = pl.lv < 0 ? '' : `<div class="uvbar pollen"><i style="left:${((pl.lv + 0.5) / 4 * 100).toFixed(1)}%"></i></div>`;
  const vis = o.sky?.visibility, visSay = vis == null ? '' : `Visibility is ${vis < 1000 ? 'very poor' : vis < 4000 ? 'poor' : vis < 10000 ? 'moderate' : vis < 20000 ? 'good' : vis < 40000 ? 'very good' : 'excellent'}.`;   // the Met Office's visibility bands
  const dR = o.sky ? Math.round(o.sky.feels) - Math.round(o.sky.feelsTemp) : 0, fr = Math.min(1, Math.abs(dR) / 8);
  const feelsBar = !o.sky ? '' : (!dR ? '' : `<div class="fbar ${dR < 0 ? 'cold' : 'hot'}" style="--f:${fr.toFixed(3)}"><i class="run"></i><i class="tick"></i><b><svg viewBox="0 0 18 18" aria-hidden="true"><path transform="rotate(${dR < 0 ? 0 : 180} 9 9)" d="M9 1.6V16M2.9 10L9 16.1 15.1 10" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/></svg>${Math.abs(dR)}°</b></div>`) + `<p class="word">Actual ${Math.round(o.sky.feelsTemp)}°</p>`;
  const d0 = dayStart(o.start), dayIso = new Date(d0 + 12 * HOUR).toISOString().slice(0, 10);
  const todays = st.events.filter((e) => e.date === dayIso), nextEv = st.events.filter((e) => e.date > dayIso).sort((a, b) => (a.date < b.date ? -1 : 1))[0];
  const evDate = (e) => { const s = shortDay(Date.parse(e.date + 'T12:00:00Z')); return `${s.wd} ${s.d} ${s.mon}`; };
  const sunNext = sunTimes(addDays(dayStart(o.start), 1), lat, lon);
  // how the chosen day's daylight compares with the day before it: to the second under a minute, to the minute above
  const noon = dayStart(o.start) + 12 * HOUR, gain = Math.round(dayLength(noon, lat) - dayLength(noon - 24 * HOUR, lat));
  const nth = (n) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'}`;
  const than = dayStart(o.start) === dayStart(Date.now()) ? 'yesterday' : `the ${nth(shortDay(noon - 24 * HOUR).d)}`;
  const span = (n) => (n < 60 ? `${n}s` : `${Math.round(n / 60)} min`);
  const daySay = gain ? `${span(Math.abs(gain))} ${gain > 0 ? 'more' : 'less'} daylight than ${than}.` : `The same daylight as ${than}.`;
  const sun = o.start < o.light.sunrise ? ['Sunrise', o.light.sunrise, `Sunset: ${hhmm(o.light.sunset)}`] : o.start < o.light.sunset ? ['Sunset', o.light.sunset, `Sunrise: ${hhmm(sunNext.sunrise)}`] : ['Sunrise', sunNext.sunrise, `Sunset: ${hhmm(sunNext.sunset)}`];
  const gustKind = !o.wind ? '' : o.wind.gust >= CONFIG.wind.gustStrong ? 'red' : o.wind.gust >= CONFIG.wind.gustFresh ? 'amber' : '';
  // Oliver's sentence: "Quite windy - sustained 12mph winds with 24mph gusts." Only "Quite windy" is his so far; other strengths open without a word.
  let windSay = '';
  if (o.wind) {
    windSay = `<b>${Math.round(o.wind.sustained)} mph</b> winds<br><b>${Math.round(o.wind.gust)} mph</b> gusts`;
  }
  // Sewage spills: "None" is only said when the feed is fresh and holds nothing running on our stretch at this hour
  const places = spillPlaces(o.spills, o), flagged = places.filter((p) => p.flag), away = spillPlaces(o.spillsAway, o);
  const lower = (x) => x.charAt(0).toLowerCase() + x.slice(1);
  const down = (k) => (!st.updated[k] ? (st.failed[k] ? 'Could not be loaded.' : 'Loading.') : stale(st, k) ? `Could not be refreshed. ${lastRead(st, k)}.` : '');
  let sewFig = '', sewSay = '';
  if (places.length) {
    sewFig = flagged.length ? `<p class="word top">${pill(flagged.some((p) => p.word === 'Ongoing') ? 'Ongoing' : flagged[0].word, 'amber')}</p>` : `<p class="big">Ended</p>`;
    sewSay = places.map((p) => esc(places.length === 1 && p.flag ? cap(p.place) : `${cap(p.place)}, ${lower(p.word)}`)).join('<br>');
  } else if (away.length) sewSay = `${away.map((p) => esc(`${cap(p.place)}, ${lower(p.word)}.`)).join('<br>')}<br>${hourPassed(o) ? 'Was not' : 'Not'} expected to reach this row.`;
  else if (hourPassed(o)) sewSay = 'No record for this time.';
  else if (o.start - Date.now() > HOUR) sewSay = "Spills can't be known in advance.";
  else if (down('overflows')) sewSay = down('overflows');
  else sewFig = `<p class="big">None</p>`;
  // "Tide changes direction in 25 minutes" (Oliver, 20 Dec 2026: better than a clock time). Counted from now when looking
  // at the present, and from the start of the chosen hour otherwise, to the nearest five minutes.
  const turnSay = (p) => `${p.pattern === 'low' ? 'Tide drops below the wood' : 'Tide changes direction'} in ${Math.max(1, Math.floor((p.from - (live ? Date.now() : o.start)) / MIN))} minute${Math.max(1, Math.floor((p.from - (live ? Date.now() : o.start)) / MIN)) === 1 ? '' : 's'}`;   // whole minutes, as at a glance and on the tide graph
  const big = (x) => `<p class="big">${x}</p>`, none = !st.updated.wx && !st.failed.wx ? 'Loading.' : st.failed.wx || st.failed.air ? W.forecastFailed : W.noForecast;   // a tile with nothing to show says so
  let rainSay = '';
  if (o.sky && !o.sky.rain) {
    const next = store.weatherSeries(o.end, store.forecastEnd(), 15).find((x) => x.rate >= CONFIG.rain.drizzle);
    const s = next && shortDay(next.t);
    const daysLeft = Math.floor((store.forecastEnd() - o.end) / (24 * HOUR));
    rainSay = hourPassed(o) ? '' : next ? `Next expected ${dayStart(next.t) === d0 ? 'at' : next.t - d0 < 7 * 24 * HOUR ? s.wd : `${s.wd} ${s.d} ${s.mon}`} ${hhmm(floorTo(next.t, 60))}.` : daysLeft >= 1 ? `None expected in the next ${daysLeft === 1 ? 'day' : `${daysLeft} days`}.` : '';
  }
  patch($('pattern-slot'),
    `<button class="tile card wide" id="pattern" type="button"><h2 class="t">${W.pattern}</h2><span class="pattern"><span class="name"><b>${esc(W.patterns[first])}</b>${ph[1] ? `<span class="turns">${ph.slice(1).map((p) => pill(turnSay(p), 'amber')).join('')}</span>` : `<small>${esc(W.patternNotes[first])}</small>`}</span><i class="more"></i></span></button>`);
  patch($('panels'),
    `<section class="tile card windt"><h2 class="t">${W.wind}</h2>${rose(o, st.tide.rate(live ? Math.max(Date.now(), o.start) : o.start))}${o.wind ? `<p class="fact">${windSay}</p>${o.wind.vsTide === 'against' ? `<p class="fact">${pill('Wind against tide', 'amber')}</p>` : o.wind.vsTide === 'with' ? `<p class="say">The wind is moving with the tide.</p>` : ''}` : `<p class="say">${noWx(st)}</p>`}</section>` +
    `<section class="tile card forecast"><h2 class="t">Rain</h2>
      <span class="rain-when" hidden></span><button class="play-rain" aria-label="Play rain" aria-pressed="false" hidden></button>
      ${o.sky ? big(`${!o.sky.rain ? '0' : o.sky.rainMm < 0.05 ? '&lt;0.1' : o.sky.rainMm.toFixed(1)}&#8239;mm`) : ''}${rainMap}
      <div class="rain-progress" hidden aria-hidden="true"><i></i></div>
      <p class="say">${!o.sky ? none : o.sky.rain ? W.rain[o.sky.rain] : rainSay}</p></section>` +
    waveTile +
    tile('Feels like', o.sky ? big(`${Math.round(o.sky.feels)}°`) + feelsBar : '', o.sky ? '' : none, 'feels') +
    tile('Visibility', vis == null ? '' : big(visText(vis)), vis == null ? none : visSay) +
    tile('UV index', uv == null ? '' : big(`${Math.round(uv)}`) + `<p class="word">${band(uv)}</p>${uvBar}`, uv == null ? none : uvSay) +
    tile(sun[0], big(hhmm(sun[1])) + sunArc(o), `<span class="sun-time">${sun[2]}</span><br>${daySay}${o.light.lightsNeeded ? `<br>${pill('Lights needed')}` : ''}`) +

    tile('Pollen', pl.lv < 0 ? '' : big(POLLEN[pl.lv]) + pollenBar, pl.lv < 0 ? none : pollenSay) +
    (o.spills.length || o.spillsAway.length ? `<button class="tile card presses" type="button" data-open="${act(() => spillWindow([...o.spills, ...o.spillsAway], o))}"><h2 class="t">Sewage spills</h2>${sewFig}<p class="say">${sewSay}</p></button>` : tile('Sewage spills', sewFig, sewSay)) +   // pressable for the same window as its row in Conditions at a glance; the chevron is on that row only
    tile('River events', todays.length ? todays.map((e) => `<p class="word top">${esc(e.title)}</p>`).join('') : nextEv ? `<p class="word top">${esc(nextEv.title)}</p>` : down('events') ? '' : big('None'), todays.length ? todays.map(evTime).join('<br>') : nextEv ? evDate(nextEv) : down('events')));
  patch($('moon'), `<h2 class="t">Moon and tides</h2>${cycle(o, st)}`);
  $('pattern').onclick = () => {
    // Oliver's own sheet for the pattern in force at the start of the chosen hour, whole and as supplied: never cropped
    const img = new Image();
    img.className = 'sheet'; img.alt = W.patterns[first];
    img.src = `./assets/club/pattern-${{ in: 'tide-coming-in', out: 'tide-going-out', low: 'low-water' }[first]}.webp`;
    openWindow({ title: W.patterns[first], body: img });
  };


}

// ---------- the foot of the page: where the data comes from, and a way to write to the author
function sources() {
  const st = store.getState(), today = dayStart(Date.now());
  const read = (k) => (st.failed[k] ? (st.updated[k] ? `Could not be refreshed. ${lastRead(st, k)}.` : 'Could not be loaded.') : st.updated[k] ? `Last read ${st.updated[k] >= today ? hhmm(st.updated[k]) : `${shortDay(st.updated[k]).wd} ${hhmm(st.updated[k])}`}.` : 'Loading.');
  const d = document.createElement('div');
  d.className = 'sources';
  d.innerHTML = `<p><b>Weather</b> The Met Office forecast, through Open-Meteo${st.wx && st.wx.metOfficeUntil < store.forecastEnd() - HOUR ? `; after ${(({ wd, d, mon }) => `${wd} ${d} ${mon}`)(shortDay(st.wx.metOfficeUntil))} ${hhmm(st.wx.metOfficeUntil)}, Open-Meteo's own blend of forecasts` : ''}. ${read('wx')}</p>
    <p><b>Tide</b> Worked out on this page from tidal constants for Sheerness (TICON-4) and moved to Rochester. ${st.live ? `Corrected by the Environment Agency's gauge at Sheerness: latest reading ${stamp(st.live.asOf, { start: Date.now() })}.` : `Not corrected at present: the Environment Agency's gauge at Sheerness ${st.failed.gauges ? 'could not be read' : st.updated.gauges ? 'has no recent reading' : 'is loading'}.`}</p>
    <p><b>Rain</b> The map shows hourly precipitation forecasts from the Met Office via <a href="https://open-meteo.com/">Open-Meteo</a> (CC BY 4.0), interpolated from a 6 km grid. Playback moves the one-hour window forward in 15-minute steps. The club reading uses the selected outing. A plain coastline means the map is unavailable or dry.</p>
    <p><b>Coastline</b> <a href="https://github.com/martinjc/UK-GeoJSON">UK GeoJSON</a>. Contains OS data © Crown copyright and database right 2013. <a href="https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/">Open Government Licence</a>.</p>
    <p><b>Waves</b> Estimates use the club wind, tidal rate and direction of each stretch of river. Local conditions can differ. The chart shows individual times. Boat limits use the highest estimate at the club during the outing.</p>
    <p><b>Sewage spills</b> Southern Water's storm overflow feed. ${read('overflows')}</p>
    <p><b>UV and pollen</b> Open-Meteo. ${read('air')}</p>
    <p>River outline © OpenStreetMap contributors. Bank holidays from GOV.UK. Contains Environment Agency data under the Open Government Licence.</p>`;
  return d;
}

// The contact form works as the one on the author's own site does: the page posts the three fields to a form
// service, which passes them on, so no address is written anywhere in the page.
const CONTACT = 'https://formspree.io/f/xwvgrezq';
const isEmail = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
let draft = null, busy = false, ui = null;                     // the form as it was left, until it is sent; a send in flight; the open window
function contactForm() {
  const f = document.createElement('form');
  f.id = 'contact'; f.className = 'form'; f.noValidate = true;
  f.innerHTML = `<label for="cf-email">Your email</label>
    <input id="cf-email" name="email" type="email" inputmode="email" autocomplete="email" autocapitalize="off" autocorrect="off" spellcheck="false" maxlength="254" aria-describedby="cf-email-say">
    <p class="field-say" id="cf-email-say" role="alert" hidden>This is not an email address.</p>
    <label for="cf-subject">Subject</label>
    <input id="cf-subject" name="_subject" type="text" autocomplete="off" maxlength="120">
    <label for="cf-message">Message</label>
    <textarea id="cf-message" name="message" rows="5" maxlength="5000" data-give></textarea>
    <p class="form-say" role="alert" hidden>The message could not be sent.</p>`;
  const v = (n) => f.elements[n].value.trim();
  const mail = f.elements.email, mailSay = f.querySelector('.field-say');
  let left = false;                                            // the email field is judged once it has been left, then as it is typed
  f.ready = () => isEmail(v('email')) && v('_subject') && v('message');
  f.check = () => {
    const wrong = left && v('email') !== '' && !isEmail(v('email'));
    mailSay.hidden = !wrong; mail.classList.toggle('wrong', wrong); mail.setAttribute('aria-invalid', wrong);
    if (ui?.send) ui.send.disabled = busy || !f.ready();
    ui?.fit();
  };
  f.addEventListener('input', f.check);
  mail.addEventListener('blur', () => { left = true; f.check(); });
  f.addEventListener('submit', (e) => {
    e.preventDefault();
    if (busy || !f.ready()) return;
    const data = new FormData(f), say = f.querySelector('.form-say');
    data.set('_subject', `MTRC Live: ${v('_subject')}`);         // so the author can tell this page's messages from those of the other site
    busy = true; say.hidden = true; showBusy();
    fetch(CONTACT, { method: 'POST', headers: { Accept: 'application/json' }, body: data })
      .then((r) => { if (!r.ok) throw new Error('not sent'); })
      .then(() => {
        busy = false; draft = null;
        if (!f.isConnected) return;                              // the window was closed meanwhile: closing never cancels a message already sent
        const done = document.createElement('div');
        done.className = 'done'; done.setAttribute('role', 'status');
        done.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg><p>Message sent.</p>';
        f.replaceWith(done); ui.send.remove(); ui.fit();
        ui.win.querySelector('.btn').focus({ preventScroll: true });
      }, () => { busy = false; say.hidden = false; showBusy(); f.check(); });
  });
  return f;
}
function showBusy() {
  const b = ui?.send;
  if (!b) return;
  b.classList.toggle('busy', busy); b.setAttribute('aria-busy', busy);
  if (busy) b.setAttribute('aria-label', 'Sending'); else b.removeAttribute('aria-label');
}
// Report conditions: what can be seen from the club now, sent the same way as the contact form, with what the page shows for
// the same moment, so the two can be compared and the page's thresholds tuned.
const REPORT = {
  rain: ['Dry', 'Drizzle', 'Rain', 'Heavy rain'],
  wind: ['Calm', 'Light', 'Breezy', 'Windy', 'Very windy'],
  water: ['Flat', 'Rippled', 'Choppy', 'Rough', 'White horses'],
};
let reportBusy = false, reportUi = null;
function reportForm() {
  const f = document.createElement('form');
  f.id = 'report'; f.className = 'form'; f.noValidate = true;
  const group = (k, label) => `<span class="label" id="rf-${k}">${label}</span><div class="choice" role="radiogroup" aria-labelledby="rf-${k}">${REPORT[k].map((v) => `<label><input type="radio" name="${k}" value="${v}"><span>${v}</span></label>`).join('')}</div>`;
  f.innerHTML = `${group('rain', 'Rain')}${group('wind', 'Wind')}${group('water', 'The water')}
    <label for="rf-note">Anything else</label>
    <textarea id="rf-note" name="note" rows="3" maxlength="2000" data-give></textarea>
    <p class="form-say" role="alert" hidden>The report could not be sent.</p>`;
  const ready = () => ['rain', 'wind', 'water'].some((k) => f.elements[k].value) || f.elements.note.value.trim();
  f.check = () => { if (reportUi?.send) reportUi.send.disabled = reportBusy || !ready(); reportUi?.fit(); };
  f.addEventListener('input', f.check); f.addEventListener('change', f.check);
  f.addEventListener('submit', (e) => {
    e.preventDefault();
    if (reportBusy || !ready()) return;
    const now = Date.now(), o = store.outing(floorTo(now, 10)), st = store.getState(), r = rowability(o), say = f.querySelector('.form-say');
    const data = new FormData();
    data.set('_subject', `MTRC Live report: ${shortDay(now).wd} ${shortDay(now).d} ${shortDay(now).mon} ${hhmm(now)}`);
    for (const k of ['rain', 'wind', 'water']) data.set(`Seen: ${k}`, f.elements[k].value || '(not given)');
    data.set('Seen: note', f.elements.note.value.trim() || '(none)');
    const page = {
      'Page: time': `${hhmm(now)}`,
      'Page: wind': o.wind ? `${Math.round(o.wind.sustained)} mph (up to ${Math.round(o.wind.sustainedMax)}), gusts ${Math.round(o.wind.gust)} mph, from ${o.wind.compass}` : 'no forecast',
      'Page: rain': o.sky ? `${o.sky.rain || 'none'}, ${o.sky.rainMm.toFixed(2)} mm in the hour` : 'no forecast',
      'Page: waves': o.wind ? `${Math.round(o.wind.waves.height * 100)} cm${o.wind.whiteHorses ? ', white horses' : ''}${o.wind.vsTide ? `, wind ${o.wind.vsTide} the tide` : ''}` : 'no forecast',
      'Page: visibility': o.sky ? visText(o.sky.visibility) : 'no forecast',
      'Page: tide': `${m1(st.tide.height(now))} m, ${o.tide.phases[0].pattern === 'in' ? 'coming in' : 'going out'}`,
      'Page: rowability': r ? `${r.score} (${rating(r)})` : 'no forecast',
      'Page: forecast read': st.updated.wx ? hhmm(st.updated.wx) : 'never',
    };
    for (const [k, v] of Object.entries(page)) data.set(k, v);
    reportBusy = true; say.hidden = true; reportUi.send.classList.add('busy');
    fetch(CONTACT, { method: 'POST', headers: { Accept: 'application/json' }, body: data })
      .then((res) => { if (!res.ok) throw new Error('not sent'); })
      .then(() => {
        reportBusy = false; reportDraft = null;
        if (!f.isConnected) return;
        const done = document.createElement('div');
        done.className = 'done'; done.setAttribute('role', 'status');
        done.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg><p>Report sent. Thank you.</p>';
        f.replaceWith(done); reportUi.send.remove(); reportUi.fit();
        reportUi.win.querySelector('.btn').focus({ preventScroll: true });
      }, () => { reportBusy = false; reportUi.send.classList.remove('busy'); say.hidden = false; f.check(); });
  });
  return f;
}
let reportDraft = null;
function openReport() {
  const f = reportDraft || (reportDraft = reportForm());
  openWindow({ title: 'Report conditions', body: f, send: { label: 'Send', form: f.id }, onOpen: (parts) => { reportUi = parts; reportUi.send.classList.toggle('busy', reportBusy); f.check(); } });
}

function openContact() {
  const f = draft || (draft = contactForm());
  openWindow({ title: 'Contact author', body: f, send: { label: 'Send', form: f.id }, onOpen: (parts) => { ui = parts; showBusy(); f.check(); } });
}

// The front copy of the rain is cut off at the bar's lower edge, which moves while the title above it scrolls away.
const frontRain = document.querySelector('.rain.front');
// The bar sits straight under the title until it reaches the top and sticks there, so its lower edge follows from how far the
// page is scrolled alone. Asking the browser where the bar is made it lay the page out on every scrolled frame; it is now
// measured only when the page is drawn or resized.
let barAt = '', barTop = 0, barH = 0;
function measureBar() {
  const t = document.querySelector('#app .title'), p = document.querySelector('#app .pick');
  if (t && p) { barTop = t.getBoundingClientRect().bottom + window.scrollY; barH = p.offsetHeight; }
}
function barEdge() {
  if (!frontRain || !barH) return;
  const v = `${Math.round(Math.max(0, barTop - window.scrollY) + barH)}px`;
  if (v !== barAt) { barAt = v; frontRain.style.setProperty('--bar-bottom', v); }   // set on the rain alone, so nothing else is restyled
}
let barQueued = false;
window.addEventListener('scroll', () => { if (!barQueued) { barQueued = true; requestAnimationFrame(() => { barQueued = false; barEdge(); }); } }, { passive: true });
window.addEventListener('resize', () => { measureBar(); barEdge(); });
// Each splash and each drop on the glass lands somewhere new every time it comes round, so the rain never repeats itself.
for (const box of document.querySelectorAll('.splash, .drops')) box.addEventListener('animationiteration', (e) => {
  if (!document.documentElement.dataset.rain) return;   // nothing to move while it is dry
  e.target.style.left = `${(3 + Math.random() * 92).toFixed(1)}%`;
  if (box.classList.contains('splash')) e.target.style.top = `${(8 + Math.random() * 88).toFixed(1)}%`;
});

// The waves and the compass needle move only while they are on the screen: off it they are paused, to spare the phone.
const sight = 'IntersectionObserver' in window ? new IntersectionObserver((list) => { for (const e of list) e.target.classList.toggle('paused', !e.isIntersecting); }) : null;
function watchMotion() {
  if (!sight) return;
  sight.disconnect();
  for (const el of document.querySelectorAll('#app .seabox, #app .rose')) sight.observe(el);
}

// ---------- everything
let chartWidth = 0, stripLeft = 0, later = [];
function draw() {
  const st = store.getState();
  if (!st.tide) return;
  if (!follow) { const [a, b] = span(); if (!(start >= a && start < b)) follow = true; }   // a chosen hour that has dropped out of the range goes back to now
  if (follow) start = roundTo(Date.now(), 30);                 // the default time sits on the nearest half-hour
  actions = [];
  const o = store.outing(start);
  // Measuring the page makes the browser lay it out, so each measurement taken between two changes lays it out again (four or
  // five times a redraw). What is needed is measured first, every panel is then written, and what needs the new layout (the
  // rows centred, the strips scrolled) is done at the end, after a single layout.
  chartWidth = $('chart').clientWidth; stripLeft = $('rowstrip').scrollLeft; later = [];
  paintSky(o); rain(o); drawGlance(o); drawBoats(o); drawRowability(o); drawChart(o, st); drawHourly(o); drawPanels(o, st);
  drawWhen(o);                                                 // the rows are centred, which needs the new layout
  for (const f of later) f();
  later = [];
  watchMotion();
  const shore = document.getElementById('coast'); if (shore && !shore.hasAttribute('d')) shore.setAttribute('d', coast);
  showRain(o.start, st.wx, follow);
  showWaves(o.start, st, windRiver, follow);
  fitCards(); measureBar(); barEdge();
  warmRows();
}

$('app').innerHTML = `
  <h1 class="title">MTRC Weather Dashboard</h1>
  <div class="pick"><div class="pick-in">
    <div class="rowwrap"><button class="nav" type="button" data-row="days" data-dir="-1" aria-label="Earlier day"><svg viewBox="0 0 24 24"><path d="M14.5 5.5L8 12l6.5 6.5"/></svg></button><div class="days" id="days" role="group" aria-label="${W.dayGroup}"></div><button class="nav" type="button" data-row="days" data-dir="1" aria-label="Later day"><svg viewBox="0 0 24 24"><path d="M9.5 5.5L16 12l-6.5 6.5"/></svg></button></div>
    <div class="note" id="note"></div>
    <hr class="sep">
    <div class="rowwrap"><button class="nav" type="button" data-row="hours" data-dir="-1" aria-label="Earlier hour"><svg viewBox="0 0 24 24"><path d="M14.5 5.5L8 12l6.5 6.5"/></svg></button><div class="hours" id="hours" role="group" aria-label="${W.hourGroup}"></div><button class="nav" type="button" data-row="hours" data-dir="1" aria-label="Later hour"><svg viewBox="0 0 24 24"><path d="M9.5 5.5L16 12l-6.5 6.5"/></svg></button></div>
  </div><button class="reset" id="reset" type="button" hidden>Reset</button></div>
  <div class="board">
  <div class="col">
    <section class="tile" id="glance" hidden></section>
    <section class="tile tide"><h2 class="t">Tide</h2><div id="chart"></div></section>
    <div id="pattern-slot"></div>
    <section class="tile cond">
      <div class="chart-head"><h2 class="t" id="cond-title"></h2><div class="seg" id="seg" role="group">${Object.entries(VIEWS).map(([k, v]) => `<button type="button" data-view="${k}" aria-label="${v[0]}"><svg viewBox="0 0 24 24">${v[2]}</svg></button>`).join('')}</div></div>
      <div class="hscroll" id="hourly"></div>
    </section>
  </div>
  <div class="col"><section class="tile" id="boats" hidden></section><section class="tile card wide" id="rowability" hidden><h2 class="t">Rowability</h2><div class="rowhead" id="rowhead"></div><div class="hscroll rowstrip" id="rowstrip"></div></section><div class="grid full" id="panels"></div><section class="tile card wide cycle" id="moon"></section></div>
  </div>
  <footer class="about"><button class="footbtn report" type="button" id="report-conditions">Report conditions</button><button class="footbtn" type="button" id="see-sources">See data sources</button><button class="footbtn" type="button" id="contact-author">Contact author</button></footer>`;

const pickHour = (b) => { if (b.textContent === W.now) setStart(roundTo(Date.now(), 30), true); else setStart(+b.dataset.t); };
const pickDay = (b) => {
  const day = +b.dataset.day;
  if (dayStart(start) === dayStart(day)) return;
  setStart(sameClock(day));
};
// A tap while the row is still turning: that turn is taken to its end (which redraws the row), then the tapped item is found again.
function tapped(row, attr, e) {
  let b = e.target.closest(`[${attr}]`);
  if (!b || !row._finish) return b;
  const key = b.getAttribute(attr); row._finish(); b = null;
  let gap = Infinity;
  for (const c of row.querySelectorAll(`[${attr}="${key}"]`)) { const r = c.getBoundingClientRect(), d = Math.abs(r.left + r.width / 2 - e.clientX); if (d < gap) { gap = d; b = c; } }
  return b;
}
$('days').onclick = (e) => { const b = tapped($('days'), 'data-day', e); if (b) glide($('days'), b, () => pickDay(b), true); };
$('hours').onclick = (e) => { const b = tapped($('hours'), 'data-t', e); if (b) glide($('hours'), b, () => pickHour(b), true); };
// The scroll buttons turn the row three places without choosing anything. When the choice has been turned out of
// view, the button on its side is lit and takes the row back to it.
for (const b of document.querySelectorAll('.nav')) b.onclick = () => {
  const id = b.dataset.row, row = $(id), dir = +b.dataset.dir;
  if (row._drag) return;
  if (b.classList.contains('away')) {
    const el = chosenIn(row);
    if (el) glide(row, el, () => settle(id));
    else { row._focus = ROWS[id].sel; renderRow(id); centre(row, itemAt(row, ROWS[id].sel)); mark(id); }
    return;
  }
  let el = middle(row);
  for (let k = 0; k < 3 && el; k++) el = (dir > 0 ? el.nextElementSibling : el.previousElementSibling) || el;
  glide(row, el, () => settle(id));
};
tooltips();
// The order of the full-width panels (Oliver, 21 Dec 2026): Conditions at a glance, then Rowability, Boats, Circulation pattern,
// Tide, Conditions and finally Moon and tides. On a wide screen they make the left column and the small paired tiles keep the right
// to themselves; on a phone it is one column, the paired tiles coming before Moon and tides.
const wideScreen = matchMedia('(min-width: 720px)');
function arrange() {
  const [left, right] = document.querySelectorAll('#app .board > .col');
  if (!left || !right) return;
  left.append($('glance'), $('rowability'), $('boats'), $('pattern-slot'), document.querySelector('#app .tile.tide'), document.querySelector('#app .tile.cond'));
  if (wideScreen.matches) left.append($('moon')); else right.append($('panels'), $('moon'));
}
arrange();
let wasWide = wideScreen.matches;   // also checked on resize: some browsers and emulators do not report the change
const rearrange = () => { if (wideScreen.matches === wasWide) return; wasWide = wideScreen.matches; arrange(); queueDraw(); };
wideScreen.addEventListener('change', rearrange);
window.addEventListener('resize', rearrange);
$('reset').onclick = () => setStart(roundTo(Date.now(), 30), true);   // back to today and now
$('see-sources').onclick = () => openWindow({ title: 'Data sources', body: sources() });
$('contact-author').onclick = openContact;
$('report-conditions').onclick = openReport;
$('seg').onclick = (e) => { const b = e.target.closest('[data-view]'); if (b) { view = b.dataset.view; draw(); } };
for (const id of ['glance', 'boats', 'panels']) $(id).addEventListener('click', (e) => { const b = e.target.closest('[data-open]'); if (b) actions[+b.dataset.open]?.(); });
function mouseScroll(el, wheel) {
  let down = null, moved = false, wheeling = 0;
  el.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse' && !e.button) { down = { x: e.clientX, left: el.scrollLeft }; moved = false; } });
  window.addEventListener('pointermove', (e) => { if (!down) return; const dx = e.clientX - down.x; if (Math.abs(dx) > 4 && !moved) { moved = true; el._drag = true; el.classList.add('dragging'); } if (moved) el.scrollLeft = down.left - dx; });
  window.addEventListener('pointerup', () => { if (!down) return; down = null; if (moved) { el._drag = false; el.classList.remove('dragging'); el.dispatchEvent(new Event('scroll')); } setTimeout(() => { moved = false; }, 0); });
  el.addEventListener('click', (e) => { if (moved) { e.stopPropagation(); e.preventDefault(); } }, true);
  if (wheel) el.addEventListener('wheel', (e) => {
    if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;                              // a sideways swipe scrolls the row by itself
    const max = el.scrollWidth - el.clientWidth, next = Math.min(max, Math.max(0, el.scrollLeft + e.deltaY));
    if (next === el.scrollLeft) return;                                                // at either end the page scrolls as usual
    el.classList.add('dragging'); clearTimeout(wheeling); wheeling = setTimeout(() => el.classList.remove('dragging'), 180);
    el.scrollLeft = next; e.preventDefault();
  }, { passive: false });
}
// After a row has been turned: move the hour row's window if need be, and light the scroll button if the choice is out of view.
function settle(id) {
  refocus(id);
  mark(id);
}
function carousel(id) {
  const row = $(id);
  let timer = 0;
  let busy = false;
  row.addEventListener('scroll', () => {
    if (ROWS[id].win && !busy) { busy = true; requestAnimationFrame(() => { busy = false; refocus(id); }); }   // keep built hours under the eye while it is turned
    clearTimeout(timer);
    timer = setTimeout(() => { if (!row._drag) settle(id); }, 140);
  }, { passive: true });
}
mouseScroll($('hours'), true); mouseScroll($('days'), true); mouseScroll($('hourly'), false); mouseScroll($('rowstrip'), false);
carousel('hours'); carousel('days');
const chart = $('chart');
chart.addEventListener('pointerdown', pin); chart.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' || e.buttons || e.pressure > 0) pin(e); });
for (const type of ['pointerup', 'pointerleave', 'pointercancel']) chart.addEventListener(type, unpin);

const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(q.get('at') || '');
if (m) { start = londonTime(+m[1], +m[2], +m[3], +m[4], +m[5]); follow = false; }
window.addEventListener('mtrc:show', (e) => { if (e.detail?.start) { start = e.detail.start; follow = false; } draw(); });   // lets a tool outside this file ask for a redraw
dark.addEventListener('change', draw);
// Only a change of width redraws, once the window has stopped changing: on a phone the browser's toolbar shrinking as the
// page scrolls also counts as a resize, and redrawing every panel then made scrolling stutter.
let resizing = 0, drawnWidth = window.innerWidth;
window.addEventListener('resize', () => {
  clearTimeout(resizing);
  resizing = setTimeout(() => {
    if (window.innerWidth === drawnWidth) return;
    drawnWidth = window.innerWidth;
    // A new width (a phone turned on its side) lays the rows and strips out afresh, so a scroll position kept in pixels points at
    // some other time. The day and hour rows are rebuilt and centred on the choice, and the Rowability strip on the chosen hour.
    rowShown = null;
    for (const id of ['days', 'hours']) { const row = $(id); row._chosen = row._sig = row._base = row._pitch = null; }
    draw();
  }, 250);
});
// Feeds arriving and the clock ticking redraw the page. Several feeds land within a second of each other, so they are
// gathered into one redraw, and a redraw waits while the page is being scrolled, touched or a row is turning, so it
// never lands in the middle of a movement (each one rebuilds every panel). A tap still redraws at once.
let drawn = false, queued = 0, lastMove = 0, touching = false;
window.addEventListener('scroll', () => { lastMove = performance.now(); }, { passive: true, capture: true });
window.addEventListener('touchstart', () => { touching = true; }, { passive: true });
for (const type of ['touchend', 'touchcancel']) window.addEventListener(type, () => { touching = false; lastMove = performance.now(); }, { passive: true });
function queueDraw() {
  if (!drawn) { drawn = !!store.getState().tide; draw(); return; }
  if (queued) return;
  const since = performance.now();
  const go = () => {
    const busy = touching || performance.now() - lastMove < 300 || $('days')._drag || $('hours')._drag;
    if (busy && performance.now() - since < 8000) { queued = setTimeout(go, 200); return; }
    queued = 0; draw();
  };
  queued = setTimeout(go, 250);
}
store.subscribe(queueDraw);
// The page is drawn out of sight behind an outline of itself (index.html) and shown whole once the first feeds have
// all arrived or failed, so nothing jumps as they come in one by one. After 6 seconds it is shown with whatever has arrived.
// A return visit within 12 hours is shown at once, from the data kept on the device (store.js).
let revealed = false;
function reveal() {
  if (revealed) return;
  revealed = true;
  try { draw(); } finally { document.documentElement.classList.add('ready'); }   // shown even if a drawing fails, as it was before the outline
  setTimeout(() => $('skel')?.remove?.(), 400);
}
store.start().then(reveal, reveal);
if (store.fromKept()) reveal();   // the last data read is on the device: the page is shown from it at once, and updated as fresh data comes
setTimeout(reveal, 6000);
setInterval(() => { if (follow && !document.hidden) queueDraw(); }, 30000);

// Match nearby bottom edges without forcing the two stacks to share a row.
function fitCards() {
  const board=document.querySelector('#app .board'), panels=document.querySelector('#panels')
  const pairs=[
    [document.querySelector('#rowability'),panels.children[0]],
    [document.querySelector('#pattern-slot'),panels.children[2]],
    [document.querySelector('.tide'),panels.children[3]],
    [document.querySelector('.cond'),panels.children[5]],
    [document.querySelector('#moon'),panels.children[9]]
  ]
  for(const node of board.querySelectorAll('[data-fitted]')){
    node.style.removeProperty('min-height')
    node.removeAttribute('data-fitted')
  }
  if(!matchMedia('(min-width:720px)').matches)return
  let shift=0
  const changes=[]
  for(const [a,b] of pairs){
    if(!a||!b||!a.offsetHeight||!b.offsetHeight)continue
    const diff=a.getBoundingClientRect().bottom-b.getBoundingClientRect().bottom+shift
    const node=diff>0?b:a
    if(Math.abs(diff)<1||Math.abs(diff)>node.offsetHeight*.15)continue
    changes.push([node,node.offsetHeight+Math.abs(diff)])
    shift-=diff
  }
  for(const [node,h] of changes){
    node.style.minHeight=h+'px'
    node.dataset.fitted=''
  }
}