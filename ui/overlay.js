// The shared tooltip and window. One of each for the whole product; a page never builds its own.
import { W } from './words.js?v=20261220222456';

// ---- Tooltip: names an icon-only control after the pointer has rested on it for 2 seconds. Never on focus.
const REST = 2000;
let tip = null, tipTimer = 0;
function hideTip() { clearTimeout(tipTimer); tip?.classList.remove('on'); }
export function tooltips(root = document) {
  tip = document.createElement('div');
  tip.className = 'tip';
  tip.setAttribute('role', 'tooltip');
  document.body.append(tip);
  root.addEventListener('pointerover', (e) => {
    if (e.pointerType !== 'mouse') return;
    const el = e.target.closest?.('[data-tip]');
    hideTip();
    if (!el) return;
    tipTimer = setTimeout(() => {
      tip.textContent = el.dataset.tip;
      const r = el.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight;
      const left = Math.min(window.innerWidth - w - 8, Math.max(8, r.left + r.width / 2 - w / 2));
      const top = r.bottom + 6 + h > window.innerHeight ? r.top - h - 6 : r.bottom + 6;
      tip.style.left = `${Math.round(left)}px`;
      tip.style.top = `${Math.round(top)}px`;
      tip.classList.add('on');
    }, REST);
  });
  for (const type of ['pointerdown', 'keydown', 'scroll', 'pointerleave']) window.addEventListener(type, hideTip, true);
}

// ---- Window: one job, over a darkened page. Close is its only button, bottom right. Escape closes it.
export function openWindow({ title, body }) {
  const opener = document.activeElement;
  const scrim = document.createElement('div');
  scrim.className = 'scrim';
  scrim.innerHTML = `<div class="window" role="dialog" aria-modal="true" aria-labelledby="window-title">
    <div class="window-head"><h2 id="window-title"></h2></div>
    <div class="window-body"></div>
    <div class="window-foot"><button class="btn" type="button"></button></div>
  </div>`;
  scrim.querySelector('h2').textContent = title;
  scrim.querySelector('.window-body').append(body);
  const btn = scrim.querySelector('.btn');
  btn.textContent = W.close;
  const close = () => {
    document.removeEventListener('keydown', onKey, true);
    scrim.classList.remove('on');
    const done = () => { scrim.remove(); opener?.focus?.(); };
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) done(); else scrim.addEventListener('transitionend', done, { once: true });
  };
  const onKey = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    if (e.key === 'Tab') { e.preventDefault(); btn.focus(); }   // one control: focus stays in the window
  };
  btn.addEventListener('click', close);
  scrim.addEventListener('pointerdown', (e) => { if (e.target === scrim) close(); });
  document.addEventListener('keydown', onKey, true);
  document.body.append(scrim);
  scrim.offsetWidth;            // start the fade from the hidden state
  scrim.classList.add('on');
  btn.focus({ preventScroll: true });
  return close;
}
