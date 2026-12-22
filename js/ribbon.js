/* The ribbon.
   Every chart is cut from the same material as the logo: one strip of folded
   satin. It is drawn from the records, a column at a time. Where the numbers
   rise you see the lit face, where they fall you see the shaded one, and it
   turns edge-on as it changes direction. */
const TINTS = {
  ice:    ['#0a1770', '#2f4bff', '#7fa6ff', '#cfe4ff', '#ffffff'],
  ember:  ['#4a0d08', '#d2381a', '#ff8a55', '#ffd3b0', '#fff6ea'],
  violet: ['#22105f', '#6a3cff', '#a88bff', '#dccfff', '#ffffff'],
  jade:   ['#03342c', '#0c9a78', '#54dcae', '#c4f7de', '#ffffff'],
  rose:   ['#470a2c', '#d02a74', '#ff86b4', '#ffd2e2', '#ffffff'],
  mist:   ['#12254a', '#3f6fa8', '#8fc1ee', '#d7ecfb', '#ffffff'],
  pearl:  ['#6f7ca6', '#a9b6da', '#d6dff5', '#f3f6ff', '#ffffff'],
  onyx:   ['#02040c', '#0a0f22', '#161e3a', '#2c3760', '#4d5b8e'],
};
// On a pale page the lit face needs body, or it disappears into the paper.
const TINTS_LIGHT = {
  ice:    ['#0a1770', '#2340e8', '#5b86ff', '#a5c3ff', '#e4eeff'],
  ember:  ['#5c1208', '#cf3a14', '#ff7a42', '#ffb48a', '#ffe4d0'],
  violet: ['#2a1270', '#5f31ee', '#9474ff', '#c5b2ff', '#ece5ff'],
  jade:   ['#03382f', '#098467', '#2fc495', '#8ce5c2', '#dcf8ec'],
  rose:   ['#560c36', '#c4246b', '#fb6ba2', '#ffabcb', '#ffe2ed'],
  mist:   ['#152c56', '#3a689f', '#74abdc', '#b3d6f3', '#e8f4fd'],
  pearl:  ['#8794ba', '#b4c0de', '#d5def2', '#eef2fc', '#ffffff'],
  onyx:   ['#02040c', '#0a0f22', '#161e3a', '#2c3760', '#4d5b8e'],
};
const ROOM_TINT = { gym: 'ember', bjj: 'violet', career: 'ice', money: 'jade', life: 'rose', rest: 'mist', review: 'ice', sales: 'jade' };

const rbHex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
function rbRamp(stops, t) {
  const at = Math.max(0, Math.min(1, t)) * (stops.length - 1), i = Math.min(stops.length - 2, Math.floor(at));
  return stops[i].map((v, k) => v + (stops[i + 1][k] - v) * (at - i));
}
/* One small texture per tint. Across it the strip turns from its back to its
   front. Down it runs the soft shading of the satin. */
const RB_W = 128, RB_H = 48, rbCache = new Map();
function satin(tint, light = false) {
  const key = tint + light;
  if (rbCache.has(key)) return rbCache.get(key);
  const c = document.createElement('canvas');
  c.width = RB_W; c.height = RB_H;
  const x = c.getContext('2d'), image = x.createImageData(RB_W, RB_H), stops = (light ? TINTS_LIGHT : TINTS)[tint].map(rbHex);
  for (let i = 0; i < RB_W; i++) for (let j = 0; j < RB_H; j++) {
    const f = i / (RB_W - 1) * 2 - 1, v = j / (RB_H - 1);
    // The two faces meet over a narrow band, so a level stretch has no seam.
    const a = Math.abs(f), k = Math.max(0, Math.min(1, (f + .14) / .28)), lit = k * k * (3 - 2 * k);
    let t = lit * (.5 + .38 * a ** .7 - .26 * v + .1 * Math.sin(v * Math.PI)) + (1 - lit) * (.34 - .26 * a ** .8 + .22 * v);
    t += .16 * Math.exp(-(((a - .35) / .16) ** 2)) * (1 - v * .6) * (f > 0 ? 1 : .7);
    image.data.set([...rbRamp(stops, t), 255], (i + j * RB_W) * 4);
  }
  x.putImageData(image, 0, 0);
  rbCache.set(key, c);
  return c;
}

/* ---------- geometry ---------- */
function rbSpline(v) {
  const n = v.length, d = [], m = [];
  if (n < 2) return () => v[0] || 0;
  for (let i = 0; i < n - 1; i++) d[i] = v[i + 1] - v[i];
  m[0] = d[0]; m[n - 1] = d[n - 2];
  // A monotone curve never invents a peak between two records.
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : 2 * d[i - 1] * d[i] / (d[i - 1] + d[i]);
  return t => {
    const i = Math.max(0, Math.min(n - 2, Math.floor(t))), s = Math.max(0, Math.min(1, t - i)), h = s * s * (3 - 2 * s);
    return v[i] * (1 - h) + v[i + 1] * h + s * (1 - s) * (1 - s) * m[i] - s * s * (1 - s) * m[i + 1];
  };
}
function rbBlur(a, r) {
  r = Math.max(0, Math.round(r));
  if (!r) return a;
  const out = new Float32Array(a.length), last = a.length - 1, get = i => a[Math.max(0, Math.min(last, i))];
  let s = 0;
  for (let i = -r; i <= r; i++) s += get(i);
  for (let i = 0; i <= last; i++) { out[i] = s / (2 * r + 1); s += get(i + r + 1) - get(i - r); }
  return out;
}
/* Lengths are in CSS pixels, one sample per pixel. Painting scales them up. */
function ribbonShape(values, { w, h, top = 26, bottom = 26, left = 0, right = 0, thick = 40, max = null, min = null, gain = 1.1, floor = .17, soft = 1 } = {}) {
  const n = values.length, N = Math.max(2, Math.round(w)), span = Math.max(1, w - left - right), seg = span / Math.max(1, n - 1);
  const hi = max ?? Math.max(...values, 1e-9), lo = min ?? 0, f = rbSpline(values);
  const inner = h - top - bottom, y = new Float32Array(N + 1);
  for (let i = 0; i <= N; i++) {
    const t = n > 1 ? (i - left) / seg : 0, k = Math.max(0, Math.min(n - 1, t));
    y[i] = top + inner * (1 - Math.max(0, Math.min(1.08, (f(k) - lo) / (hi - lo || 1))));
  }
  const line = rbBlur(rbBlur(y, Math.max(4, Math.min(15, seg * .2)) * soft), Math.max(2, Math.min(9, seg * .1)) * soft);
  let face = new Float32Array(N + 1);
  for (let i = 0; i <= N; i++) {
    const a = Math.max(0, i - 1), b = Math.min(N, i + 1);
    face[i] = Math.tanh((line[a] - line[b]) / (b - a) * gain);
  }
  const turn = Math.max(9, Math.min(26, seg * .42)) * soft;
  face = rbBlur(rbBlur(face, turn), turn * .6);
  let peak = .3;
  for (const v of face) peak = Math.max(peak, Math.abs(v));
  for (let i = 0; i <= N; i++) face[i] /= peak;
  const at = i => left + (n > 1 ? i * seg : span);
  return { y: line, face, N, w, h, thick, floor, at, yAt: x => line[Math.max(0, Math.min(N, Math.round(x)))] };
}
/* paint: tint is a name, or a function of x that returns [name, name, mix].
   Cloth never turns its back, which is what a wide belt needs. */
function paintRibbon(c, shape, { scale = 1, tint = 'ice', light = false, alpha = null, until = 1, swap = false, dy = 0, cloth = false } = {}) {
  const { y, face, N, thick, floor } = shape, D = scale, cols = Math.round(N * D * until), pick = typeof tint === 'function' ? tint : null;
  const flat = pick ? null : satin(tint, light);
  c.save();
  if (swap) c.transform(0, 1, 1, 0, 0, 0);
  for (let i = 0; i < cols; i++) {
    const x = i / D, k = Math.min(N - 1, Math.floor(x)), s = x - k;
    const f = face[k] + (face[k + 1] - face[k]) * s, py = y[k] + (y[k + 1] - y[k]) * s + dy;
    const th = thick * Math.sqrt(floor * floor + (1 - floor * floor) * f * f), sx = Math.round((cloth ? .76 + .22 * f : f * .5 + .5) * (RB_W - 1));
    const a = alpha ? alpha(x) : 1;
    if (a <= 0) continue;
    const put = (img, o) => { c.globalAlpha = o; c.drawImage(img, sx, 0, 1, RB_H, i, (py - th / 2) * D, 1.6, th * D); };
    if (flat) put(flat, a);
    else {
      const [one, two, mix = 0] = pick(x, shape.w);
      put(satin(one, light), a);
      if (two && mix > 0) put(satin(two, light), a * mix);
    }
  }
  c.restore();
}

/* ---------- ribbons on the page ----------
   Markup carries only an id. The drawing itself waits until the element has a
   size, then unrolls once. Logging something reshapes it in place. */
const ribbons = new Map(), rbLast = new Map();
let rbSeen = null;
const calmMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
function ribbonBox(id, spec, inner = '', attrs = '') {
  ribbons.set(id, spec);
  return `<div class="ribbon ${spec.cls || ''}" data-ribbon="${esc(id)}" ${attrs}><canvas class="rb-glow" aria-hidden="true"></canvas><canvas class="rb" aria-hidden="true"></canvas>${inner}</div>`;
}
function rbLerp(a, b, t) {
  if (!a || a.N !== b.N) return b;
  const mix = (p, q) => q.map((v, i) => p[i] + (v - p[i]) * t);
  return { ...b, y: mix(a.y, b.y), face: mix(a.face, b.face) };
}
function mountRibbons(root = document, still = false) {
  const light = document.documentElement.dataset.theme === 'light';
  const seen = document.querySelector('.screen.active')?.id + [ui.train, ui.money, ui.reviewKind, ui.goals], fresh = seen !== rbSeen;
  rbSeen = seen;
  for (const el of root.querySelectorAll('[data-ribbon]')) {
    const spec = ribbons.get(el.dataset.ribbon), w = el.clientWidth, h = el.clientHeight;
    if (!spec || !w || !h) continue;
    const upright = !!spec.upright, shape = ribbonShape(spec.values, { ...spec, w: upright ? h : w, h: upright ? w : h });
    if (spec.shape) spec.shape(shape);
    const [glow, main] = el.querySelectorAll('canvas'), D = Math.min(3, Math.max(2, devicePixelRatio || 1));
    const draw = (s, until) => {
      main.width = w * D; main.height = h * D;
      paintRibbon(main.getContext('2d'), s, { ...spec, scale: D, light, until, swap: upright });
    };
    const shade = () => {
      if (spec.glow === false) return;
      glow.width = Math.round(w * .5); glow.height = Math.round(h * .5);
      paintRibbon(glow.getContext('2d'), shape, { ...spec, scale: .5, light, swap: upright });
    };
    const key = el.dataset.ribbon, before = rbLast.get(key);
    rbLast.set(key, shape);
    skySettle(el, shape);
    shade();
    if (still || calmMotion() || document.hidden) { draw(shape, 1); continue; }
    const start = performance.now(), unroll = fresh || root.id === 'story' || !before, length = unroll ? 950 : 520;
    let done = false;
    const step = now => {
      if (!main.isConnected) return;
      const p = Math.min(1, Math.max(0, (now - start) / length)), e = 1 - (1 - p) ** 3;
      draw(unroll ? shape : rbLerp(before, shape, e), unroll ? e : 1);
      if (p < 1) requestAnimationFrame(step); else done = true;
    };
    draw(unroll ? shape : before, unroll ? 0 : 1);
    requestAnimationFrame(step);
    // Frames can stop in a page that is not on show. Never leave it half drawn.
    setTimeout(() => { if (!done && main.isConnected) draw(shape, 1); }, length + 400);
  }
}

/* One strip that runs through all five areas. Used wherever a year is summed up. */
const ALL_TINTS = ['ember', 'violet', 'ice', 'jade', 'rose'];
function acrossAreas(x, w) {
  const t = Math.max(0, Math.min(ALL_TINTS.length - 1, x / w * (ALL_TINTS.length - 1))), i = Math.min(ALL_TINTS.length - 2, Math.floor(t));
  const k = Math.max(0, Math.min(1, (t - i - .2) / .6));
  return [ALL_TINTS[i], ALL_TINTS[i + 1], k * k * (3 - 2 * k)];
}
