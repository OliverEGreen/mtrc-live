// The shared tooltip and window. One of each for the whole product; a page never builds its own.
import { W } from './words.js?v=20261221112725';

// ---- Tooltip: a small dark label with an arrow toward its target. It shows once the pointer has rested on the target
// for 2 seconds, never on focus. `data-tip` names an icon-only control. `data-explain` holds a sentence or two about a
// word; that one also shows at once when the word is pressed (a finger, a click, Enter) and stays until the next press,
// a scroll or Escape.
const REST = 2000;
let tip = null, tipTimer = 0, shown = '', wasShown = '';
function hideTip() { clearTimeout(tipTimer); tip?.classList.remove('on'); shown = ''; }
function showTip(el, text, sentence) {
  if (!tip) { tip = document.createElement('div'); tip.setAttribute('role', 'tooltip'); document.body.append(tip); }
  tip.className = sentence ? 'tip explains' : 'tip';
  tip.textContent = text;
  const r = el.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight, vw = document.documentElement.clientWidth, gap = 9;
  const left = Math.min(vw - w - 8, Math.max(8, r.left + r.width / 2 - w / 2));
  // A sentence sits above its word, clear of the finger that pressed it; a name sits below its control. Either moves to the other side when short of room.
  const above = sentence ? r.top - h - gap >= 8 : r.bottom + gap + h > window.innerHeight;
  tip.style.left = `${Math.round(left)}px`;
  tip.style.top = `${Math.round(above ? r.top - h - gap : r.bottom + gap)}px`;
  tip.style.setProperty('--arrow', `${Math.round(Math.min(w - 14, Math.max(14, r.left + r.width / 2 - left)))}px`);
  tip.classList.toggle('up', above);
  tip.classList.add('on');
  shown = text;
}
export function tooltips(root = document) {
  const of = (e) => e.target.closest?.('[data-tip], [data-explain]');
  root.addEventListener('pointerover', (e) => {
    if (e.pointerType !== 'mouse') return;
    const el = of(e), text = el && (el.dataset.explain || el.dataset.tip);
    if (text && text === shown) return;                          // still on the word whose sentence is showing
    hideTip();
    if (el) tipTimer = setTimeout(() => showTip(el, text, 'explain' in el.dataset), REST);
  });
  root.addEventListener('click', (e) => {
    const el = e.target.closest?.('[data-explain]');
    if (!el) return;
    if (el.dataset.explain === wasShown) { wasShown = ''; return; }   // pressed while its sentence was showing: that press put it away
    showTip(el, el.dataset.explain, true);
  });
  window.addEventListener('pointerdown', (e) => { wasShown = of(e)?.dataset.explain === shown ? shown : ''; hideTip(); }, true);
  window.addEventListener('keydown', (e) => { wasShown = e.key === 'Escape' ? '' : wasShown; hideTip(); }, true);
  for (const type of ['scroll', 'pointerleave', 'resize']) window.addEventListener(type, hideTip, true);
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
  // The page stays darkened all over; only the room the window is centred in shrinks. Left alone while the page is pinched larger.
  const vv = window.visualViewport, head = scrim.querySelector('.window-head'), foot = scrim.querySelector('.window-foot');
  const fit = () => {
    if (vv && send) {
      const plain = Math.abs(vv.scale - 1) < 0.01, under = plain ? Math.max(0, scrim.clientHeight - vv.offsetTop - vv.height) : 0;
      scrim.style.setProperty('--hid-top', `${plain ? Math.max(0, vv.offsetTop) : 0}px`);
      scrim.style.setProperty('--hid-bottom', `${under}px`);
      scrim.classList.toggle('tight', under > 120);              // a keyboard is up: the window draws in, to leave its content more room
    }
    const give = box.querySelector('[data-give]');               // the part of the content that gives up height first when room is short
    if (give) {
      give.style.height = '';
      const cs = getComputedStyle(scrim), room = scrim.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
      const over = head.offsetHeight + box.scrollHeight + foot.offsetHeight - room;
      if (over > 0) give.style.height = `${Math.max(parseFloat(getComputedStyle(give).minHeight) || 0, give.offsetHeight - over)}px`;
    }
    const at = document.activeElement;                           // the field being typed in stays in view
    if (at && at !== box && box.contains(at)) {
      const a = at.getBoundingClientRect(), b = box.getBoundingClientRect();
      if (a.bottom > b.bottom - 6) box.scrollTop += a.bottom - b.bottom + 6; else if (a.top < b.top + 6) box.scrollTop -= b.top + 6 - a.top;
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
  box.addEventListener('focusin', () => setTimeout(fit, 0));
  window.addEventListener('resize', fit);
  if (vv) { vv.addEventListener('resize', fit); vv.addEventListener('scroll', fit); }
  document.body.append(scrim);
  fit();
  scrim.offsetWidth;            // start the fade from the hidden state
  scrim.classList.add('on');
  (box.querySelector('input, textarea') || btn).focus({ preventScroll: true });   // into the first field, where there is one
  onOpen?.({ close, send: go, win, fit });
  return close;
}
