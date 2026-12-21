// The shared tooltip and window. One of each for the whole product; a page never builds its own.
import { W } from './words.js?v=20261221100021';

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

// ---- Window: one job, over a darkened page. Close sits bottom right and Escape closes it. A window that holds a
// form has one more button, the form's own (`send`: its label and the id of the form it submits), last, after Close.
// `onOpen` is handed the window's parts. Returns the way to close it.
export function openWindow({ title, body, send, onOpen }) {
  const opener = document.activeElement;
  const scrim = document.createElement('div');
  scrim.className = 'scrim';
  scrim.innerHTML = `<div class="window" role="dialog" aria-modal="true" aria-labelledby="window-title">
    <div class="window-head"><h2 id="window-title"></h2></div>
    <div class="window-body"></div>
    <div class="window-foot"><button class="btn" type="button"></button></div>
  </div>`;
  const win = scrim.firstElementChild, box = scrim.querySelector('.window-body');
  scrim.querySelector('h2').textContent = title;
  box.append(body);
  const btn = scrim.querySelector('.btn');
  btn.textContent = W.close;
  let go = null;
  if (send) {
    go = document.createElement('button');
    go.className = 'btn go'; go.type = 'submit'; go.setAttribute('form', send.form);
    go.innerHTML = '<span></span>'; go.firstChild.textContent = send.label;
    btn.after(go);
  }
  // Content that runs past the window scrolls inside it, and fades at any edge with more beyond it.
  const edges = () => { box.classList.toggle('more-up', box.scrollTop > 1); box.classList.toggle('more-down', box.scrollTop + box.clientHeight < box.scrollHeight - 1); };
  // On a phone the keyboard covers the lower part of the screen: the window keeps to the part still in view.
  const vv = window.visualViewport;
  // The page stays darkened all over; only the room the window is centred in shrinks. Left alone while the page is pinched larger.
  const fit = () => {
    if (vv && send) {
      const plain = Math.abs(vv.scale - 1) < 0.01;
      scrim.style.setProperty('--hid-top', `${plain ? Math.max(0, vv.offsetTop) : 0}px`);
      scrim.style.setProperty('--hid-bottom', `${plain ? Math.max(0, scrim.clientHeight - vv.offsetTop - vv.height) : 0}px`);
    }
    edges();
  };
  const close = () => {
    document.removeEventListener('keydown', onKey, true);
    window.removeEventListener('resize', fit);
    if (vv) { vv.removeEventListener('resize', fit); vv.removeEventListener('scroll', fit); }
    scrim.classList.remove('on');
    let gone = false;
    const done = () => { if (gone) return; gone = true; scrim.remove(); opener?.focus?.({ preventScroll: true }); };
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) done();
    else { scrim.addEventListener('transitionend', (e) => { if (e.target === scrim) done(); }); setTimeout(done, 400); }   // the timer is for a fade that never reports its end: a see-through layer must not be left over the page
  };
  const onKey = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    if (e.key === 'Tab') {                                       // focus stays in the window
      const f = [...win.querySelectorAll('input, textarea, button')].filter((el) => !el.disabled && el.offsetParent);
      const i = f.indexOf(document.activeElement);
      e.preventDefault();
      (f[i < 0 ? 0 : (i + (e.shiftKey ? -1 : 1) + f.length) % f.length] || btn).focus();
    }
  };
  btn.addEventListener('click', close);
  scrim.addEventListener('pointerdown', (e) => { if (e.target === scrim) close(); });
  document.addEventListener('keydown', onKey, true);
  box.addEventListener('scroll', edges, { passive: true });
  window.addEventListener('resize', fit);
  if (vv) { vv.addEventListener('resize', fit); vv.addEventListener('scroll', fit); }
  document.body.append(scrim);
  fit();
  scrim.offsetWidth;            // start the fade from the hidden state
  scrim.classList.add('on');
  (box.querySelector('input, textarea') || btn).focus({ preventScroll: true });   // into the first field, where there is one
  onOpen?.({ close, send: go, win, edges });
  return close;
}
