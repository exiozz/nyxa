// Nyxa — l'œil vivant : suit le pointeur, cligne, se dilate, se ferme pendant la saisie d'un mot de passe
const eyes = new Set();
let px = innerWidth / 2, py = innerHeight / 3, lastMove = 0, raf = 0, hot = false, secret = false;
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
let uidN = 0;

function onMove(x, y) { px = x; py = y; lastMove = performance.now(); }
addEventListener('pointermove', e => onMove(e.clientX, e.clientY), { passive: true });
addEventListener('touchstart', e => { const t = e.touches[0]; if (t) onMove(t.clientX, t.clientY); }, { passive: true });
addEventListener('pointerover', e => { hot = !!e.target.closest?.('button, a, .tile, input'); }, { passive: true });
addEventListener('focusin', e => { secret = e.target.matches?.('input[type=password]'); });
addEventListener('focusout', () => { setTimeout(() => { secret = !!document.activeElement?.matches?.('input[type=password]'); }, 0); });

export function mountEye(container, { size = 240, mini = false } = {}) {
  const id = 'ey' + (++uidN);
  container.innerHTML = `
  <svg viewBox="0 0 200 200" width="${size}" height="${size}" aria-hidden="true" style="display:block;overflow:visible">
    <defs>
      <linearGradient id="${id}g" x1="20" y1="40" x2="180" y2="160" gradientUnits="userSpaceOnUse"><stop offset="0" style="stop-color:var(--eye-a, #ffb3b3)"/><stop offset=".5" style="stop-color:var(--eye-b, #ff2d4a)"/><stop offset="1" style="stop-color:var(--eye-c, #9b0019)"/></linearGradient>
      <radialGradient id="${id}i" cx="0" cy="0" r="40" gradientUnits="userSpaceOnUse"><stop offset="0" style="stop-color:var(--eye-a, #ffb3b3)"/><stop offset=".45" style="stop-color:var(--eye-b, #ff2d4a)"/><stop offset="1" style="stop-color:var(--eye-c, #6d0012)"/></radialGradient>
      <radialGradient id="${id}h" cx="100" cy="100" r="100" gradientUnits="userSpaceOnUse"><stop offset="0" style="stop-color:var(--eye-b, #ff2d4a)" stop-opacity=".45"/><stop offset="1" style="stop-color:var(--eye-b, #ff2d4a)" stop-opacity="0"/></radialGradient>
      <clipPath id="${id}c"><path d="M18 100C40 62 68 44 100 44s60 18 82 56c-22 38-50 56-82 56S40 138 18 100Z"/></clipPath>
      <filter id="${id}f" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="3"/></filter>
    </defs>
    ${mini ? '' : `<circle cx="100" cy="100" r="98" fill="url(#${id}h)"/>`}
    <g class="lid" style="transform-origin:100px 100px">
      <path d="M18 100C40 62 68 44 100 44s60 18 82 56c-22 38-50 56-82 56S40 138 18 100Z" fill="#0d0507"/>
      <g clip-path="url(#${id}c)">
        <g class="iris">
          <circle r="40" fill="url(#${id}i)"/>
          ${mini ? '' : Array.from({ length: 24 }, (_, i) => { const a = i / 24 * Math.PI * 2; return `<line x1="${Math.cos(a) * 18}" y1="${Math.sin(a) * 18}" x2="${Math.cos(a) * 37}" y2="${Math.sin(a) * 37}" stroke="#000" stroke-opacity=".18" stroke-width="1.2"/>`; }).join('')}
          <circle class="pupil" r="16" fill="#050203"/>
          <circle class="moon" r="13" cx="6" cy="-5" fill="#0d0507"/>
          <circle cx="12" cy="-14" r="4.5" fill="#fff" opacity=".9"/>
          <circle cx="-10" cy="12" r="2" fill="#fff" opacity=".35"/>
        </g>
      </g>
      <path d="M18 100C40 62 68 44 100 44s60 18 82 56c-22 38-50 56-82 56S40 138 18 100Z" fill="none" stroke="url(#${id}g)" stroke-width="${mini ? 9 : 5}" stroke-linejoin="round"/>
      ${mini ? '' : `<path d="M18 100C40 62 68 44 100 44s60 18 82 56" fill="none" stroke="url(#${id}g)" stroke-width="5" filter="url(#${id}f)" opacity=".7"/>`}
    </g>
  </svg>`;
  const svg = container.firstElementChild;
  const e = { svg, iris: svg.querySelector('.iris'), pupil: svg.querySelector('.pupil'), moon: svg.querySelector('.moon'), lid: svg.querySelector('.lid'), ix: 100, iy: 100, pr: 16, open: 1, blinkAt: performance.now() + 2000 + Math.random() * 3000, blinkT: 0, wander: [0, 0], mini };
  eyes.add(e);
  if (!raf) loop();
  return { destroy() { eyes.delete(e); } };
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
    if (now - lastMove > 4000 && !reduce) { // regard qui se balade quand tu ne bouges pas
      if (Math.random() < .008) e.wander = [(Math.random() - .5) * 2, (Math.random() - .5) * 1.2];
      tx = cx + e.wander[0] * 400; ty = cy + e.wander[1] * 300;
    }
    const dx = tx - cx, dy = ty - cy, d = Math.hypot(dx, dy) || 1;
    const reach = Math.min(1, d / (r.width * 2.2));
    const gx = 100 + dx / d * 34 * reach, gy = 100 + dy / d * 22 * reach;
    const k = reduce ? 1 : .18;
    e.ix += (gx - e.ix) * k; e.iy += (gy - e.iy) * k;
    // pupille : dilatée sur ce qui est cliquable, contractée de loin
    const goal = hot ? 20 : 16 - Math.min(4, d / 400);
    e.pr += (goal - e.pr) * .12;
    // clignement + fermeture pendant la saisie d'un mot de passe
    let open = 1;
    if (!reduce && now > e.blinkAt) { e.blinkT = now; e.blinkAt = now + 2500 + Math.random() * 4500; if (Math.random() < .2) e.blinkAt = now + 260; }
    const bt = (now - e.blinkT) / 180; if (bt < 2) open = Math.abs(1 - bt) ** .7;
    if (secret) open = .06;
    e.open += (open - e.open) * (secret ? .25 : .6);
    e.iris.setAttribute('transform', `translate(${e.ix.toFixed(2)},${e.iy.toFixed(2)})`);
    e.pupil.setAttribute('r', e.pr.toFixed(2));
    e.moon.setAttribute('r', (e.pr * .8).toFixed(2));
    e.lid.style.transform = `scaleY(${Math.max(.04, e.open).toFixed(3)})`;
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
