// Nyxa — graphe interactif (SVG) : forces, zoom/déplacement, glisser, survol, sélection
const NS = 'http://www.w3.org/2000/svg';
const el = (tag, attrs = {}, parent) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); parent?.append(e); return e; };

/**
 * nodes : [{ id, label, icon, color, ring, size, kind: 'ent'|'hub', data }]
 * links : [{ source, target, label, dashed, color }]
 */
export function createGraph(container, { onSelect, onOpen, height = 520 } = {}) {
  container.innerHTML = '';
  container.style.position = 'relative';
  const svg = el('svg', { class: 'graph', style: `height:${height}px` }, container);
  const defs = el('defs', {}, svg);
  defs.innerHTML = `<filter id="glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="4" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
    <marker id="arr" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="rgba(255,255,255,.35)"/></marker>`;
  const root = el('g', {}, svg);
  const gl = el('g', {}, root), gn = el('g', {}, root);
  const tools = document.createElement('div');
  tools.style.cssText = 'position:absolute;top:10px;right:10px;display:flex;gap:6px';
  tools.innerHTML = '<button class="btn sm" data-a="fit" title="Recentrer">⤢</button><button class="btn sm" data-a="in">＋</button><button class="btn sm" data-a="out">－</button><button class="btn sm" data-a="shake" title="Relancer la disposition">✺</button>';
  container.append(tools);

  let N = [], L = [], byId = new Map(), adj = new Map();
  let view = { x: 0, y: 0, k: 1 }, alpha = 1, raf = 0, selected = null, hover = null;
  const W = () => svg.clientWidth || 900, H = () => svg.clientHeight || height;
  const apply = () => root.setAttribute('transform', `translate(${view.x},${view.y}) scale(${view.k})`);

  function setData(nodes, links, keepPositions = true) {
    const old = byId;
    N = nodes.map((n, i) => {
      const o = keepPositions && old.get(n.id);
      const a = i * 2.39996, r = 40 + 18 * Math.sqrt(i);
      return { ...n, x: o ? o.x : W() / 2 + Math.cos(a) * r, y: o ? o.y : H() / 2 + Math.sin(a) * r, vx: 0, vy: 0, fixed: o?.fixed || false };
    });
    byId = new Map(N.map(n => [n.id, n]));
    // les nouveaux nœuds apparaissent à côté d'un voisin déjà placé
    for (const l of links) for (const [x, y] of [[l.source, l.target], [l.target, l.source]]) {
      const n = byId.get(x), m = old.get(y);
      if (n && m && !old.get(x) && !n._placed) { n.x = m.x + (Math.random() - .5) * 60; n.y = m.y + (Math.random() - .5) * 60; n._placed = true; }
    }
    L = links.map(l => ({ ...l, s: byId.get(l.source), t: byId.get(l.target) })).filter(l => l.s && l.t && l.s !== l.t);
    adj = new Map(N.map(n => [n.id, new Set()]));
    for (const l of L) { adj.get(l.s.id).add(l.t.id); adj.get(l.t.id).add(l.s.id); }
    for (const n of N) n.deg = adj.get(n.id).size;
    build(); alpha = 1; loop();
  }

  let nodeEls = [], linkEls = [];
  function build() {
    gl.innerHTML = ''; gn.innerHTML = '';
    linkEls = L.map(l => {
      const g = el('g', {}, gl);
      const line = el('line', { stroke: l.color || 'rgba(255,255,255,.16)', 'stroke-width': l.dashed ? 1 : 1.4, 'stroke-dasharray': l.dashed ? '4 4' : '', 'marker-end': l.arrow ? 'url(#arr)' : '' }, g);
      const tx = l.label ? el('text', { 'text-anchor': 'middle', style: 'fill:#8f8cab;font-size:9px' }, g) : null;
      if (tx) tx.textContent = l.label;
      return { g, line, tx, l };
    });
    nodeEls = N.map(n => {
      const g = el('g', { style: 'cursor:pointer' }, gn);
      const r = n.size || (n.kind === 'hub' ? 22 : 14 + Math.min(10, n.deg * 1.5));
      n.r = r;
      if (n.kind === 'hub') {
        el('rect', { x: -r * 1.3, y: -r * .8, width: r * 2.6, height: r * 1.6, rx: 10, fill: 'rgba(14,13,24,.95)', stroke: n.color || '#8b6cff', 'stroke-width': 2 }, g);
      } else {
        el('circle', { r: r + 5, fill: n.color || '#8b6cff', opacity: .12, class: 'halo' }, g);
        el('circle', { r, fill: '#12111d', stroke: n.ring || n.color || '#8b6cff', 'stroke-width': n.multi ? 3.5 : 2.2, filter: n.multi ? 'url(#glow)' : '' }, g);
      }
      const ic = el('text', { 'text-anchor': 'middle', y: 5, style: `font-size:${n.kind === 'hub' ? 15 : Math.round(r * .9)}px` }, g); ic.textContent = n.icon || '•';
      const lb = el('text', { 'text-anchor': 'middle', y: (n.kind === 'hub' ? r * .8 : r) + 15, style: `font-size:${n.kind === 'hub' ? 12 : 11}px;font-weight:${n.kind === 'hub' ? 700 : 500};paint-order:stroke;stroke:#06060b;stroke-width:3px` }, g);
      lb.textContent = n.label.length > 30 ? n.label.slice(0, 29) + '…' : n.label;
      g.addEventListener('pointerenter', () => { hover = n; paintFocus(); });
      g.addEventListener('pointerleave', () => { hover = null; paintFocus(); });
      g.addEventListener('pointerdown', e => startDrag(e, n));
      g.addEventListener('dblclick', e => { e.stopPropagation(); onOpen?.(n); });
      return { g, n };
    });
    paintFocus();
  }
  function paintFocus() {
    const f = hover || selected;
    const nb = f ? adj.get(f.id) : null;
    for (const { g, n } of nodeEls) g.style.opacity = !f || n === f || nb.has(n.id) ? 1 : .18;
    for (const { g, l } of linkEls) g.style.opacity = !f || l.s === f || l.t === f ? 1 : .08;
    for (const { g, n } of nodeEls) g.querySelector('.halo')?.setAttribute('opacity', n === selected ? .45 : .12);
  }
  function draw() {
    for (const { g, n } of nodeEls) g.setAttribute('transform', `translate(${n.x},${n.y})`);
    for (const { line, tx, l } of linkEls) {
      const dx = l.t.x - l.s.x, dy = l.t.y - l.s.y, d = Math.hypot(dx, dy) || 1;
      const ex = l.t.x - dx / d * (l.t.r + 4), ey = l.t.y - dy / d * (l.t.r + 4);
      line.setAttribute('x1', l.s.x); line.setAttribute('y1', l.s.y); line.setAttribute('x2', l.arrow ? ex : l.t.x); line.setAttribute('y2', l.arrow ? ey : l.t.y);
      if (tx) { tx.setAttribute('x', (l.s.x + l.t.x) / 2); tx.setAttribute('y', (l.s.y + l.t.y) / 2 - 4); }
    }
  }
  function tick() {
    const cx = W() / 2, cy = H() / 2;
    for (let i = 0; i < N.length; i++) for (let j = i + 1; j < N.length; j++) {
      const a = N[i], b = N[j]; let dx = a.x - b.x, dy = a.y - b.y; let d2 = dx * dx + dy * dy;
      if (d2 > 160000) continue; if (d2 < 1) { dx = Math.random(); dy = Math.random(); d2 = 1; }
      const d = Math.sqrt(d2), f = 700 * alpha / d;
      a.vx += dx / d * f; a.vy += dy / d * f; b.vx -= dx / d * f; b.vy -= dy / d * f;
    }
    for (const l of L) {
      const dx = l.t.x - l.s.x, dy = l.t.y - l.s.y, d = Math.hypot(dx, dy) || 1;
      const want = (l.s.kind === 'hub' || l.t.kind === 'hub') ? 120 : 95, f = (d - want) * .06 * alpha;
      l.s.vx += dx / d * f; l.s.vy += dy / d * f; l.t.vx -= dx / d * f; l.t.vy -= dy / d * f;
    }
    for (const n of N) {
      if (n.fixed) { n.vx = n.vy = 0; continue; }
      n.vx += (cx - n.x) * .006 * alpha; n.vy += (cy - n.y) * .006 * alpha;
      n.vx *= .6; n.vy *= .6; n.x += n.vx; n.y += n.vy;
    }
    alpha *= .985;
  }
  function loop() { cancelAnimationFrame(raf); const step = () => { tick(); draw(); if (alpha > .02 && svg.isConnected) raf = requestAnimationFrame(step); }; step(); }

  // ---- interactions
  const toWorld = (cx, cy) => { const r = svg.getBoundingClientRect(); return [(cx - r.left - view.x) / view.k, (cy - r.top - view.y) / view.k]; };
  let drag = null, pan = null, moved = false;
  const pointers = new Map(); let pinch = null;
  function startDrag(e, n) { e.stopPropagation(); drag = n; moved = false; svg.setPointerCapture(e.pointerId); }
  svg.addEventListener('pointerdown', e => {
    pointers.set(e.pointerId, [e.clientX, e.clientY]);
    if (pointers.size === 2) { const [a, b] = [...pointers.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), k: view.k }; pan = null; return; }
    if (!drag) { pan = { x: e.clientX - view.x, y: e.clientY - view.y }; moved = false; svg.setPointerCapture(e.pointerId); }
  });
  svg.addEventListener('pointermove', e => {
    if (pointers.has(e.pointerId)) pointers.set(e.pointerId, [e.clientX, e.clientY]);
    if (pinch && pointers.size === 2) { const [a, b] = [...pointers.values()]; zoomAt((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, pinch.k * Math.hypot(a[0] - b[0], a[1] - b[1]) / pinch.d / view.k); return; }
    if (drag) { moved = true; const [x, y] = toWorld(e.clientX, e.clientY); drag.x = x; drag.y = y; drag.fixed = true; alpha = Math.max(alpha, .3); loop(); }
    else if (pan) { moved = true; view.x = e.clientX - pan.x; view.y = e.clientY - pan.y; apply(); }
  });
  const end = e => {
    pointers.delete(e.pointerId); if (pointers.size < 2) pinch = null;
    if (drag && !moved) { selected = drag; paintFocus(); onSelect?.(drag); }
    else if (pan && !moved) { selected = null; paintFocus(); onSelect?.(null); }
    drag = null; pan = null;
  };
  svg.addEventListener('pointerup', end); svg.addEventListener('pointercancel', end);
  function zoomAt(cx, cy, factor) {
    const r = svg.getBoundingClientRect(), k = Math.max(.2, Math.min(4, view.k * factor));
    const px = cx - r.left, py = cy - r.top;
    view.x = px - (px - view.x) * k / view.k; view.y = py - (py - view.y) * k / view.k; view.k = k; apply();
  }
  svg.addEventListener('wheel', e => { e.preventDefault(); zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * .0015)); }, { passive: false });
  function fit() {
    if (!N.length) return;
    const xs = N.map(n => n.x), ys = N.map(n => n.y);
    const [x0, x1, y0, y1] = [Math.min(...xs) - 60, Math.max(...xs) + 60, Math.min(...ys) - 60, Math.max(...ys) + 60];
    const k = Math.min(2, W() / (x1 - x0), H() / (y1 - y0));
    view = { k, x: W() / 2 - (x0 + x1) / 2 * k, y: H() / 2 - (y0 + y1) / 2 * k }; apply();
  }
  tools.onclick = e => {
    const a = e.target.closest('[data-a]')?.dataset.a; const r = svg.getBoundingClientRect();
    if (a === 'fit') fit(); if (a === 'in') zoomAt(r.left + r.width / 2, r.top + r.height / 2, 1.3); if (a === 'out') zoomAt(r.left + r.width / 2, r.top + r.height / 2, 1 / 1.3);
    if (a === 'shake') { N.forEach(n => { n.fixed = false; n.x += (Math.random() - .5) * 80; n.y += (Math.random() - .5) * 80; }); alpha = 1; loop(); }
  };
  setTimeout(fit, 1600);
  return {
    setData, fit,
    select(id) { selected = byId.get(id) || null; paintFocus(); if (selected) { view.x = W() / 2 - selected.x * view.k; view.y = H() / 2 - selected.y * view.k; apply(); } },
    destroy() { cancelAnimationFrame(raf); },
  };
}
