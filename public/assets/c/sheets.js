// 夢中夢: every sheet holds the next one, small and tilted; scrolling falls into it.
// The key visual is taken apart here: its hand-drawn nested frames, the tunnel they make,
// and the one warm light at the far end. The picture itself is never placed on the page.

const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---- hand-drawn frames -------------------------------------------------------------
function rnd(seed) { return () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }; }
function chalkRect(cx, cy, w, h, rot, r, j) {
  const a = rot * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  const P = [[-w/2,-h/2],[w/2,-h/2],[w/2,h/2],[-w/2,h/2],[-w/2,-h/2]].map(([x,y]) => [cx + x*c - y*s, cy + x*s + y*c]);
  let d = '';
  for (let pass = 0; pass < 2; pass++) {
    d += `M${(P[0][0] + (r()-.5)*j).toFixed(1)} ${(P[0][1] + (r()-.5)*j).toFixed(1)}`;
    for (let i = 1; i < P.length; i++) {
      const [ax, ay] = P[i-1], [bx, by] = P[i];
      d += ` Q${((ax+bx)/2 + (r()-.5)*j).toFixed(1)} ${((ay+by)/2 + (r()-.5)*j).toFixed(1)} ${(bx + (r()-.5)*j).toFixed(1)} ${(by + (r()-.5)*j).toFixed(1)}`;
    }
  }
  return d;
}
function inkFrames() {
  document.querySelectorAll('[data-sk]').forEach(el => {
    let svg = el.querySelector(':scope > svg.sk');
    if (!svg) { svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('class', 'sk'); svg.setAttribute('aria-hidden', 'true'); el.appendChild(svg); }
    if (getComputedStyle(el).position === 'static') el.style.position = 'relative';
    const w = el.offsetWidth + 20, h = el.offsetHeight + 20, r = rnd(Math.round(w * 13 + h));
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    const ink = getComputedStyle(document.documentElement).getPropertyValue('--ink').trim() || '#14120f';
    const outer = el.dataset.sk === 'photo' ? [[0, 0, 1.6, 1], [7, -.35, .9, .7]] : [[0, -.6, 1.4, 1]];
    svg.innerHTML = outer.map(([inset, rot, sw, op]) =>
      `<path d="${chalkRect(w/2, h/2, w - 8 - inset*2, h - 8 - inset*2, rot, r, 2.4)}" stroke="${ink}" stroke-width="${sw}" opacity="${op}"/>`).join('');
  });
}

// the deepest layer: frames shrinking toward the warm light
function deepFrames() {
  const svg = document.querySelector('[data-frames]'); if (!svg) return;
  const host = svg.parentElement, W = host.offsetWidth, H = host.offsetHeight, r = rnd(11);
  const glow = host.querySelector('.deep__glow'), gy = glow ? glow.offsetTop : H * .38;
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  let s = '';
  for (let i = 0; i < 9; i++) {
    const t = Math.pow(.72, i), w = W * .9 * t, h = H * .8 * t;
    const cy = H * .46 * Math.pow(t, .6) + gy * (1 - Math.pow(t, .6));
    s += `<path d="${chalkRect(W/2, cy, w, h, -i * 1.4, r, 3 * t + .6)}" fill="none" stroke="#dfe3ee" stroke-width="${(1.4 * t + .5).toFixed(2)}" opacity="${(.55 - i * .04).toFixed(2)}"/>`;
  }
  svg.innerHTML = s;
}

// ---- the dives --------------------------------------------------------------------------
const sheets = [...document.querySelectorAll('main > section.sheet, body > footer.deep')];
const dives = [];
const DIVES = false; // the frame-tunnel transition between sheets is switched off
for (let i = 0; DIVES && i < sheets.length - 1; i++) {
  const from = sheets[i], to = sheets[i + 1], deep = to.classList.contains('deep');
  const dive = document.createElement('div');
  dive.className = 'dive'; dive.setAttribute('aria-hidden', 'true');
  dive.style.setProperty('--from', getComputedStyle(from).backgroundColor);
  const win = document.createElement('div');
  win.className = 'dive__win' + (deep ? ' dive__win--deep' : '');
  if (!deep) {
    win.style.setProperty('--to', getComputedStyle(to).backgroundColor);
    const head = to.querySelector('.head');
    if (head) { const c = head.cloneNode(true); c.querySelectorAll('[id]').forEach(n => n.removeAttribute('id')); win.appendChild(c); }
  }
  const stage = document.createElement('div'); stage.className = 'dive__stage';
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('class', 'dive__frames');
  stage.append(svg, win); dive.appendChild(stage);
  from.after(dive);
  dives.push({ dive, stage, svg, win, seed: 5 + i * 3, rot: -(5 + i * 1.2) });
}

const S0 = .2, N = 5;
function ease(t) { return t < .5 ? 4*t*t*t : 1 - Math.pow(-2*t + 2, 3) / 2; }
function drawDive(o, p) {
  const W = o.stage.offsetWidth, H = o.stage.offsetHeight, e = ease(p);
  const s = S0 + (1 - S0) * e, rot = o.rot * (1 - e), dy = H * .06 * (1 - e);
  o.win.style.width = W + 'px'; o.win.style.height = H + 'px';
  o.win.style.transform = `translate(0, ${dy.toFixed(1)}px) rotate(${rot.toFixed(2)}deg) scale(${s.toFixed(4)})`;
  // frames sit between the window and the edge; they grow with the window and pass out of view
  const zoom = s / S0, r = rnd(o.seed); let d = '';
  for (let k = 1; k <= N; k++) {
    const base = S0 * Math.pow(1 / S0, k / (N + 1)), sc = base * zoom;
    if (sc > 1.6) continue;
    const op = Math.max(0, Math.min(1, (1.6 - sc) / .6)) * .85;
    d += `<path d="${chalkRect(W/2, H/2 + dy * (1 - k/(N+1)), W * sc, H * sc, o.rot * (1 - k/(N+1)) * (1 - e), r, 3)}" stroke-width="${(1.5 - k*.12).toFixed(2)}" opacity="${op.toFixed(2)}"/>`;
  }
  o.svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  o.svg.innerHTML = d;
}

// ---- the bar: which layer you are on -----------------------------------------------------
const bar = document.getElementById('bar'), label = document.getElementById('layer'), actionbar = document.getElementById('actionbar');
function current() {
  let cur = sheets[0];
  for (const s of sheets) if (s.getBoundingClientRect().top <= innerHeight * .35) cur = s;
  return cur;
}

let ticking = false;
function frame() {
  ticking = false;
  for (const o of dives) {
    const r = o.dive.getBoundingClientRect();
    if (r.bottom < -50 || r.top > innerHeight + 50) continue;
    const run = Math.max(1, r.height - innerHeight);
    drawDive(o, reduce ? .42 : Math.min(1, Math.max(0, -r.top / run)));
  }
  const cur = current();
  if (label && cur.dataset.name) label.textContent = cur.dataset.name;
  const deep = cur.classList.contains('deep');
  bar.classList.toggle('is-deep', deep);
  if (!deep) bar.style.setProperty('--bar-bg', getComputedStyle(cur).backgroundColor);
  else bar.style.removeProperty('--bar-bg');
  if (actionbar) actionbar.classList.toggle('is-hidden', deep);
}
function req() { if (!ticking) { ticking = true; requestAnimationFrame(frame); } }
addEventListener('scroll', req, { passive: true });
addEventListener('resize', () => { inkFrames(); deepFrames(); req(); });
inkFrames(); deepFrames(); frame();
document.fonts && document.fonts.ready.then(() => { inkFrames(); deepFrames(); });
addEventListener('load', () => { inkFrames(); deepFrames(); });
