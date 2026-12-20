// Glass for the panels, as close to Apple's Liquid Glass as a web page can get.
// Apple's material is native (SwiftUI / UIKit); there is no web component for it. This does three things:
//  1. continuous corners: the CSS `corner-shape: squircle` where the browser has it, else a clip path;
//  2. a specular rim (in the stylesheet);
//  3. refraction at the edges: the backdrop is bent through a lens-shaped displacement map.
//     Only Chromium browsers can bend a backdrop this way; Safari and Firefox get the blur and the rim.
const SVG = 'http://www.w3.org/2000/svg';
const chromium = !!navigator.userAgentData?.brands?.some((b) => /Chromium/i.test(b.brand));
// Bending the backdrop is heavy work on every scrolled frame, so it is kept to desktop-class devices (a mouse or trackpad).
// Phones and tablets get the corners and the rim, and filter nothing behind the panels.
const desktop = matchMedia('(hover: hover) and (pointer: fine)').matches;
const squircleCss = CSS.supports('corner-shape', 'squircle');
const filters = new Map();
let defs = null;

// A superellipse corner, close to Apple's continuous curve.
function squircle(w, h, r) {
  const R = Math.min(r * 1.28, w / 2, h / 2), n = 5, pts = [];
  const corner = (cx, cy, sx, sy, from) => {
    for (let i = 0; i <= 12; i++) {
      const t = ((from ? i : 12 - i) / 12) * (Math.PI / 2);
      pts.push(`${(cx + sx * R * Math.cos(t) ** (2 / n)).toFixed(2)} ${(cy + sy * R * Math.sin(t) ** (2 / n)).toFixed(2)}`);
    }
  };
  corner(w - R, R, 1, -1, false); corner(w - R, h - R, 1, 1, true); corner(R, h - R, -1, 1, false); corner(R, R, -1, -1, true);
  return `M${pts.join('L')}Z`;
}

// A displacement map for a w × h panel: neutral in the middle, bending inwards across a bezel at the edge.
function lens(w, h, r) {
  const key = `${w}x${h}`;
  if (filters.has(key)) return filters.get(key);
  const bezel = 18, c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d'), img = ctx.createImageData(w, h), d = img.data;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const px = x + 0.5 - w / 2, py = y + 0.5 - h / 2, ax = Math.abs(px) - (w / 2 - r), ay = Math.abs(py) - (h / 2 - r);
      let dist, nx = 0, ny = 0;
      if (ax > 0 && ay > 0) { const m = Math.hypot(ax, ay); dist = m - r; nx = (Math.sign(px) * ax) / m; ny = (Math.sign(py) * ay) / m; }
      else if (ax > ay) { dist = ax - r; nx = Math.sign(px); }
      else { dist = ay - r; ny = Math.sign(py); }
      const inside = -dist, i = (y * w + x) * 4;
      let s = 0;
      if (inside >= 0 && inside < bezel) { const t = 1 - inside / bezel; s = t * t * t; }
      d[i] = 128 - nx * s * 127; d[i + 1] = 128 - ny * s * 127; d[i + 2] = 128; d[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  if (!defs) {
    const svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('width', '0'); svg.setAttribute('height', '0'); svg.style.position = 'absolute';
    defs = document.createElementNS(SVG, 'defs'); svg.append(defs); document.body.append(svg);
  }
  const id = `lens-${key}`, f = document.createElementNS(SVG, 'filter');
  f.setAttribute('id', id); f.setAttribute('x', '0'); f.setAttribute('y', '0'); f.setAttribute('width', '100%'); f.setAttribute('height', '100%');
  f.setAttribute('primitiveUnits', 'userSpaceOnUse'); f.setAttribute('color-interpolation-filters', 'sRGB');
  f.innerHTML = `<feImage href="${c.toDataURL()}" x="0" y="0" width="${w}" height="${h}" preserveAspectRatio="none" result="map"/>
    <feGaussianBlur in="SourceGraphic" stdDeviation="9" result="soft"/>
    <feDisplacementMap in="soft" in2="map" scale="46" xChannelSelector="R" yChannelSelector="G"/>`;
  defs.append(f);
  filters.set(key, id);
  return id;
}

export function applyGlass(root = document) {
  for (const el of root.querySelectorAll('.tile')) {
    if (el.hidden) continue;
    const w = Math.round(el.offsetWidth), h = Math.round(el.offsetHeight);
    if (!w || !h) continue;
    if (!squircleCss) el.style.clipPath = `path('${squircle(w, h, 26)}')`;
    if (chromium && desktop) el.style.backdropFilter = `url(#${lens(w, h, 30)})`;   // no saturation here: the sky behind already carries it
  }
}
