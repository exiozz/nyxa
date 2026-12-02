// Nyxa — l'œil vivant : vraies paupières, iris fibreux, reflets fixes.
// Suit le pointeur, cligne, dilate la pupille sur ce qui est cliquable, se ferme pendant la saisie d'un mot de passe.
const eyes = new Set();
let px = innerWidth / 2, py = innerHeight / 3, lastMove = 0, raf = 0, hot = false, secret = false;
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
let uidN = 0;

function onMove(x, y) { px = x; py = y; lastMove = performance.now(); }
addEventListener('pointermove', e => onMove(e.clientX, e.clientY), { passive: true });
addEventListener('touchstart', e => { const t = e.touches[0]; if (t) onMove(t.clientX, t.clientY); }, { passive: true });
addEventListener('pointerover', e => { hot = !!e.target.closest?.('button, a, .tile, input, select'); }, { passive: true });
addEventListener('focusin', e => { secret = !!e.target.matches?.('input[type=password]'); });
addEventListener('focusout', () => { setTimeout(() => { secret = !!document.activeElement?.matches?.('input[type=password]'); }, 0); });

// Géométrie (repère 200×140, coins de l'œil à x=14 et x=186, centre y=70)
const L = 14, R = 186, CY = 70;
function lids(open, look) {
  // open : 0 (fermé) → 1 (ouvert). Les paupières suivent un peu le regard vertical, comme un vrai œil.
  const up = CY - 56 * open - Math.min(0, look) * 6 * open;
  const lo = CY + 38 * (0.25 + 0.75 * open) - Math.max(0, look) * 4 * open;
  const upper = `M${L} ${CY} C${L + 34} ${up} ${R - 52} ${up - 4} ${R} ${CY}`;
  const lower = `C${R - 46} ${lo} ${L + 40} ${lo + 2} ${L} ${CY}`;
  return { shape: `${upper} ${lower}Z`, upper, up };
}
const rnd = (seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647)(42);
const FIBERS = Array.from({ length: 110 }, () => ({ a: rnd() * Math.PI * 2, r0: 9 + rnd() * 5, r1: 22 + rnd() * 11, w: .4 + rnd() * .9, o: .15 + rnd() * .45, light: rnd() < .35 }));

export function mountEye(container, { size = 240, mini = false } = {}) {
  const id = 'ey' + (++uidN);
  const h = Math.round(size * 0.7);
  const fibers = mini ? '' : FIBERS.map(f => `<line x1="${(Math.cos(f.a) * f.r0).toFixed(2)}" y1="${(Math.sin(f.a) * f.r0).toFixed(2)}" x2="${(Math.cos(f.a) * f.r1).toFixed(2)}" y2="${(Math.sin(f.a) * f.r1).toFixed(2)}" stroke="${f.light ? '#ffd2c2' : '#2a0006'}" stroke-opacity="${f.o.toFixed(2)}" stroke-width="${f.w.toFixed(2)}" stroke-linecap="round"/>`).join('');
  container.innerHTML = `
  <svg viewBox="0 0 200 140" width="${size}" height="${h}" aria-hidden="true" style="display:block;overflow:visible">
    <defs>
      <radialGradient id="${id}sc" cx="100" cy="74" r="92" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#ece2e2"/><stop offset=".5" stop-color="#d7c5c6"/><stop offset=".82" stop-color="#a27980"/><stop offset="1" stop-color="#5e3138"/></radialGradient>
      <radialGradient id="${id}ir" cx="0" cy="0" r="34" gradientUnits="userSpaceOnUse"><stop offset="0" style="stop-color:var(--eye-a, #ffcf9e)"/><stop offset=".38" style="stop-color:var(--eye-b, #ff2d4a)"/><stop offset=".86" style="stop-color:var(--eye-c, #8e0017)"/><stop offset="1" stop-color="#1c0004"/></radialGradient>
      <radialGradient id="${id}pu" cx="0" cy="0" r="1" gradientUnits="objectBoundingBox"><stop offset=".82" stop-color="#030102"/><stop offset="1" stop-color="#030102" stop-opacity="0"/></radialGradient>
      <linearGradient id="${id}lid" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity=".55"/><stop offset=".35" stop-color="#000" stop-opacity="0"/></linearGradient>
      <clipPath id="${id}c"><path class="clip"/></clipPath>
      <filter id="${id}b" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="${mini ? 2 : 4}"/></filter>
      <filter id="${id}gl" x="-30%" y="-60%" width="160%" height="220%"><feGaussianBlur stdDeviation="6"/></filter>
    </defs>
    ${mini ? '' : `<path class="glow" fill="none" style="stroke:var(--eye-b, #ff2d4a)" stroke-width="6" opacity=".35" filter="url(#${id}gl)"/>`}
    <g clip-path="url(#${id}c)">
      <rect x="0" y="0" width="200" height="140" fill="url(#${id}sc)"/>
      <g class="iris">
        <circle r="34" fill="url(#${id}ir)"/>
        ${fibers}
        <circle r="33.2" fill="none" stroke="#1a0003" stroke-width="${mini ? 3 : 2.4}" opacity=".85"/>
        <circle class="pupil" r="12" fill="url(#${id}pu)"/>
      </g>
      <path class="shade" fill="none" stroke="#2a0a10" stroke-width="${mini ? 10 : 16}" opacity=".55" filter="url(#${id}b)"/>
      <rect x="0" y="0" width="200" height="140" fill="url(#${id}lid)" class="lidshadow"/>
      <ellipse cx="116" cy="54" rx="${mini ? 6 : 7.5}" ry="${mini ? 4.5 : 5}" fill="#fff" opacity=".92" transform="rotate(-20 116 54)"/>
      ${mini ? '' : '<ellipse cx="88" cy="84" rx="3" ry="1.8" fill="#fff" opacity=".45"/>'}
    </g>
    <path class="line" fill="none" stroke="#14070a" stroke-width="${mini ? 7 : 3.2}" stroke-linejoin="round" stroke-linecap="round"/>
    <path class="rim" fill="none" style="stroke:var(--eye-b, #ff2d4a)" stroke-width="${mini ? 4 : 1.6}" stroke-linejoin="round" opacity="${mini ? 1 : .9}"/>
    ${mini ? '' : '<path class="crease" fill="none" stroke="#ffffff" stroke-opacity=".12" stroke-width="1.4" stroke-linecap="round"/><g class="lashes" style="display:none"></g>'}
  </svg>`;
  const svg = container.firstElementChild;
  const q = s => svg.querySelector(s);
  const e = { svg, mini, iris: q('.iris'), pupil: q('.pupil'), clip: q('.clip'), line: q('.line'), rim: q('.rim'), shade: q('.shade'), glow: q('.glow'), crease: q('.crease'), lashes: q('.lashes'),
    ix: 100, iy: CY, pr: 12, open: 1, look: 0, blinkAt: performance.now() + 1500 + Math.random() * 3000, blinkT: -1e9, wander: [0, 0] };
  eyes.add(e);
  update(e);
  if (!raf) loop();
  return { destroy() { eyes.delete(e); } };
}

function update(e) {
  const { shape, upper, up } = lids(e.open, e.look);
  e.clip.setAttribute('d', shape); e.line.setAttribute('d', shape); e.rim.setAttribute('d', shape); e.shade.setAttribute('d', shape);
  e.glow?.setAttribute('d', upper);
  if (e.crease) {
    const cu = up - 12 - 6 * e.open;
    e.crease.setAttribute('d', `M${L + 34} ${up + 8} C${L + 60} ${cu - 2} ${R - 66} ${cu - 4} ${R - 30} ${up + 6}`);
    e.crease.setAttribute('opacity', (0.3 + 0.7 * e.open).toFixed(2));
    // cils : petits traits le long de la paupière supérieure, orientés vers l'extérieur
    let d = '';
    for (let i = 1; i < 10; i++) {
      const t = i / 10, mt = 1 - t;
      const x = mt ** 3 * L + 3 * mt * mt * t * (L + 34) + 3 * mt * t * t * (R - 52) + t ** 3 * R;
      const y = mt ** 3 * CY + 3 * mt * mt * t * up + 3 * mt * t * t * (up - 4) + t ** 3 * CY;
      const len = 4 + 5 * Math.sin(t * Math.PI), lean = (t - .45) * 9;
      d += `M${x.toFixed(1)} ${y.toFixed(1)} q${(lean * .4).toFixed(1)} ${(-len * .6).toFixed(1)} ${lean.toFixed(1)} ${(-len).toFixed(1)}`;
    }
    e.lashes.innerHTML = `<path d="${d}"/>`;
  }
  e.iris.setAttribute('transform', `translate(${e.ix.toFixed(2)},${e.iy.toFixed(2)})`);
  e.pupil.setAttribute('r', e.pr.toFixed(2));
}

function loop() {
  raf = requestAnimationFrame(loop);
  const now = performance.now();
  for (const e of [...eyes]) {
    if (!e.svg.isConnected) { eyes.delete(e); continue; }
    const r = e.svg.getBoundingClientRect();
    if (!r.width) continue;
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    let tx = px, ty = py;
    if (now - lastMove > 4000 && !reduce) {
      if (Math.random() < .006) e.wander = [(Math.random() - .5) * 2, (Math.random() - .5) * 1.2];
      tx = cx + e.wander[0] * 400; ty = cy + e.wander[1] * 300;
    }
    const dx = tx - cx, dy = ty - cy, d = Math.hypot(dx, dy) || 1;
    const reach = Math.min(1, d / (r.width * 1.6));
    const gx = 100 + dx / d * 30 * reach, gy = CY + dy / d * 11 * reach;
    const k = reduce ? 1 : .16;
    e.ix += (gx - e.ix) * k; e.iy += (gy - e.iy) * k;
    e.look += ((dy / d) * reach - e.look) * .1;
    const goal = secret ? 8 : hot ? 15.5 : 12 - Math.min(3, d / 500);
    e.pr += (goal - e.pr) * .1;
    let open = 1;
    if (!reduce && now > e.blinkAt) { e.blinkT = now; e.blinkAt = now + 2600 + Math.random() * 4800; if (Math.random() < .18) e.blinkAt = now + 300; }
    const bt = (now - e.blinkT) / 110; // fermeture rapide, réouverture plus lente
    if (bt < 1) open = 1 - bt; else if (bt < 3.2) open = (bt - 1) / 2.2;
    if (secret) open = 0;
    e.open += (open - e.open) * (secret ? .22 : .55);
    update(e);
  }
  if (!eyes.size) { cancelAnimationFrame(raf); raf = 0; }
}

// Fond « constellation » discret
export function stars() {
  if (document.getElementById('stars')) return;
  const c = Object.assign(document.createElement('canvas'), { id: 'stars' });
  document.body.prepend(c);
  const ctx = c.getContext('2d');
  let W, H, P = [];
  const col = () => getComputedStyle(document.documentElement).getPropertyValue('--glow').trim() || '255, 45, 74';
  const size = () => { W = c.width = innerWidth * devicePixelRatio; H = c.height = innerHeight * devicePixelRatio; c.style.width = innerWidth + 'px'; c.style.height = innerHeight + 'px'; const n = Math.min(90, Math.round(innerWidth * innerHeight / 16000)); P = Array.from({ length: n }, () => ({ x: Math.random() * W, y: Math.random() * H, vx: (Math.random() - .5) * .15, vy: (Math.random() - .5) * .15, r: Math.random() * 1.4 + .4 })); };
  size(); addEventListener('resize', size);
  let last = 0;
  const draw = t => {
    requestAnimationFrame(draw);
    if (document.hidden || t - last < 40) return; last = t;
    const g = col(), dpr = devicePixelRatio, lim = 130 * dpr;
    ctx.clearRect(0, 0, W, H);
    for (const p of P) { if (!reduce) { p.x = (p.x + p.vx * dpr + W) % W; p.y = (p.y + p.vy * dpr + H) % H; } }
    for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) {
      const a = P[i], b = P[j], d = Math.hypot(a.x - b.x, a.y - b.y);
      if (d < lim) { ctx.strokeStyle = `rgba(${g},${(1 - d / lim) * .22})`; ctx.lineWidth = dpr * .6; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
    }
    for (const p of P) { ctx.fillStyle = `rgba(${g},.8)`; ctx.beginPath(); ctx.arc(p.x, p.y, p.r * dpr, 0, 7); ctx.fill(); }
  };
  requestAnimationFrame(draw);
}
