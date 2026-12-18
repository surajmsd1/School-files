// The flowchart drawing: layout, pan / pinch-zoom, selection, search.
import { app, scoredChildren } from '../app.js';
import { conditionLabel, COND_TYPES } from '../poker/conditions.js';
import { $, el } from './dom.js';

const NODE_W = 200, NODE_H = 78, GAP_X = 28, GAP_Y = 120;
const NS = 'http://www.w3.org/2000/svg';
let lastLayout = null;
const search = { query: '', hits: [], index: -1 };

function layout() {
  const chart = app.chart;
  const pos = {};
  let leaf = 0;
  (function walk(id, depth) {
    const n = chart.nodes[id];
    const kids = n.collapsed ? [] : n.children;
    if (!kids.length) pos[id] = { x: leaf++, depth };
    else {
      kids.forEach((k) => walk(k, depth + 1));
      pos[id] = { x: (pos[kids[0]].x + pos[kids[kids.length - 1]].x) / 2, depth };
    }
  })(chart.rootId, 0);
  let maxDepth = 0;
  for (const id in pos) {
    pos[id].px = pos[id].x * (NODE_W + GAP_X);
    pos[id].py = pos[id].depth * (NODE_H + GAP_Y);
    maxDepth = Math.max(maxDepth, pos[id].depth);
  }
  return { pos, width: leaf * (NODE_W + GAP_X) - GAP_X, height: (maxDepth + 1) * (NODE_H + GAP_Y) - GAP_Y };
}

function render() {
  const chart = app.chart;
  const L = layout();
  lastLayout = L;
  const svg = $('edges'), box = $('nodes');
  svg.setAttribute('width', Math.max(L.width, NODE_W));
  svg.setAttribute('height', L.height);
  svg.innerHTML = '';
  box.innerHTML = '';

  const showPlay = app.mode === 'play';
  const onPath = new Set(showPlay ? app.play.path : app.highlight.path);
  const current = showPlay ? app.play.path[app.play.path.length - 1] : app.highlight.target;
  let suggested = null;
  if (showPlay) {
    const sc = scoredChildren(chart, current, app.play.ctx);
    suggested = sc.best && sc.best.id;
  }
  const hits = new Set(search.hits);

  for (const id in L.pos) {
    const n = chart.nodes[id], p = L.pos[id];
    if (n.parent && L.pos[n.parent]) {
      const pp = L.pos[n.parent];
      const x1 = pp.px + NODE_W / 2, y1 = pp.py + NODE_H, x2 = p.px + NODE_W / 2, y2 = p.py;
      const my = (y1 + y2) / 2;
      const path = document.createElementNS(NS, 'path');
      path.setAttribute('d', `M${x1},${y1} C${x1},${my} ${x2},${my} ${x2},${y2}`);
      path.setAttribute('class', 'edge' + (onPath.has(id) && onPath.has(n.parent) ? ' on-path' : '') + (suggested === id ? ' suggested' : ''));
      svg.appendChild(path);
      const label = conditionLabel(n.condition);
      if (label) {
        const pill = el('div', 'cond-pill', label);
        pill.title = (COND_TYPES[n.condition.type] || n.condition.type) + ': ' + n.condition.value;
        pill.style.left = (p.px + NODE_W / 2) + 'px';
        pill.style.top = (p.py - 30) + 'px';
        box.appendChild(pill);
      }
    }
    const card = el('div', `node k-${n.kind}`);
    if (id === app.selectedId && app.mode === 'edit') card.classList.add('selected');
    if (onPath.has(id)) card.classList.add('on-path');
    if (id === current && current) card.classList.add('current');
    if (suggested === id) card.classList.add('suggested');
    if (hits.has(id)) card.classList.add('hit');
    if (search.hits[search.index] === id) card.classList.add('hit-current');
    Object.assign(card.style, { left: p.px + 'px', top: p.py + 'px', width: NODE_W + 'px', height: NODE_H + 'px' });
    card.dataset.id = id;
    card.setAttribute('role', 'button');
    card.tabIndex = 0;
    card.appendChild(el('div', 'node-title', n.title || '(untitled)'));
    if (n.recommendation) card.appendChild(el('div', 'node-rec', '→ ' + n.recommendation));
    if (n.notes) card.title = n.notes;
    if (n.children.length) {
      const t = el('button', 'toggle', n.collapsed ? '+' + app.countBelow(id) : '−');
      t.type = 'button';
      t.title = n.collapsed ? 'Show branch' : 'Hide branch';
      t.setAttribute('aria-label', t.title);
      t.dataset.toggle = id;
      card.appendChild(t);
    }
    box.appendChild(card);
  }
  applyView();
}

export function applyView() {
  const v = app.view;
  $('canvas').style.transform = `translate(${v.x}px, ${v.y}px) scale(${v.k})`;
  $('zoom-level').textContent = Math.round(v.k * 100) + '%';
}

const clampK = (k) => Math.max(0.08, Math.min(2.5, k));
function zoomAt(mx, my, factor) {
  const v = app.view;
  const k = clampK(v.k * factor);
  v.x = mx - (mx - v.x) * (k / v.k);
  v.y = my - (my - v.y) * (k / v.k);
  v.k = k;
  applyView();
}

export function fit() {
  if (!lastLayout) return;
  const vp = $('viewport').getBoundingClientRect();
  const w = lastLayout.width + 60, h = lastLayout.height + 80;
  const v = app.view;
  v.k = clampK(Math.min(1.1, Math.min(vp.width / w, vp.height / h)));
  v.x = (vp.width - lastLayout.width * v.k) / 2;
  v.y = 45 * v.k + 10;
  applyView();
}

export function centerOn(id, yFrac = 0.35) {
  if (!lastLayout || !lastLayout.pos[id]) return;
  const vp = $('viewport').getBoundingClientRect();
  const p = lastLayout.pos[id], v = app.view;
  v.x = vp.width / 2 - (p.px + NODE_W / 2) * v.k;
  v.y = vp.height * yFrac - (p.py + NODE_H / 2) * v.k;
  applyView();
}

/** Starting view: the top of the tree, zoomed so a few levels fit. */
export function homeView() {
  const vp = $('viewport');
  app.view.k = vp.clientWidth < 600 ? 0.5 : 0.8;
  centerOn(app.chart.rootId, 0);
  app.view.y = 50;
  applyView();
}

/* ---------- search ---------- */
function runSearch(q) {
  search.query = q.trim().toLowerCase();
  search.hits = [];
  search.index = -1;
  if (search.query) {
    const order = [];
    (function walk(id) { order.push(id); app.node(id).children.forEach(walk); })(app.chart.rootId);
    search.hits = order.filter((id) => {
      const n = app.node(id);
      return [n.title, n.recommendation, n.notes, n.condition.value].some((s) => String(s).toLowerCase().includes(search.query));
    });
  }
  $('search-count').textContent = search.query ? `${search.hits.length} found` : '';
  if (search.hits.length) step(1); else render();
}
function step(d) {
  if (!search.hits.length) return;
  search.index = (search.index + d + search.hits.length) % search.hits.length;
  const id = search.hits[search.index];
  app.expandTo(id);
  if (app.mode === 'edit') app.selectedId = id;
  app.render();
  centerOn(id, 0.4);
  $('search-count').textContent = `${search.index + 1} of ${search.hits.length}`;
}
export function openSearch() {
  $('searchbar').hidden = false;
  $('search-input').focus();
}
export function closeSearch() {
  if ($('searchbar').hidden) return false;
  $('searchbar').hidden = true;
  $('search-input').value = '';
  runSearch('');
  return true;
}

export function initChartView(onNodeTap) {
  app.onRender(render);
  const vp = $('viewport');
  const pts = new Map();
  let drag = null, pinch = null, moved = false;

  vp.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.overlay')) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 1) {
      moved = false;
      drag = { x: e.clientX, y: e.clientY, vx: app.view.x, vy: app.view.y };
    } else if (pts.size === 2) {
      const [a, b] = [...pts.values()];
      pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, k: app.view.k, vx: app.view.x, vy: app.view.y, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
      drag = null;
    }
  });
  vp.addEventListener('pointermove', (e) => {
    if (!pts.has(e.pointerId)) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const v = app.view;
    if (pinch && pts.size >= 2) {
      const [a, b] = [...pts.values()];
      const r = vp.getBoundingClientRect();
      const k = clampK(pinch.k * Math.hypot(a.x - b.x, a.y - b.y) / pinch.d);
      v.x = (a.x + b.x) / 2 - r.left - (pinch.mx - r.left - pinch.vx) * (k / pinch.k);
      v.y = (a.y + b.y) / 2 - r.top - (pinch.my - r.top - pinch.vy) * (k / pinch.k);
      v.k = k;
      moved = true;
      applyView();
    } else if (drag) {
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!moved && Math.hypot(dx, dy) < 6) return;
      if (!moved) { moved = true; try { vp.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ } vp.classList.add('dragging'); }
      v.x = drag.vx + dx;
      v.y = drag.vy + dy;
      applyView();
    }
  });
  const end = (e) => {
    pts.delete(e.pointerId);
    if (pts.size < 2) pinch = null;
    if (pts.size === 0) { drag = null; vp.classList.remove('dragging'); }
  };
  vp.addEventListener('pointerup', end);
  vp.addEventListener('pointercancel', end);
  // A drag that ends over a node is not a tap on it.
  vp.addEventListener('click', (e) => { if (moved) { e.stopPropagation(); moved = false; } }, true);
  vp.addEventListener('wheel', (e) => {
    e.preventDefault();
    const r = vp.getBoundingClientRect();
    zoomAt(e.clientX - r.left, e.clientY - r.top, Math.exp(-e.deltaY * 0.0015));
  }, { passive: false });

  const zoomCenter = (f) => { const r = vp.getBoundingClientRect(); zoomAt(r.width / 2, r.height / 2, f); };
  $('zoom-in').addEventListener('click', () => zoomCenter(1.25));
  $('zoom-out').addEventListener('click', () => zoomCenter(0.8));
  $('btn-fit').addEventListener('click', fit);

  const nodes = $('nodes');
  nodes.addEventListener('click', (e) => {
    const t = e.target.closest('[data-toggle]');
    if (t) {
      const n = app.node(t.dataset.toggle);
      n.collapsed = !n.collapsed;
      app.touch();
      app.render();
      return;
    }
    const card = e.target.closest('.node');
    if (card) onNodeTap(card.dataset.id);
  });
  nodes.addEventListener('keydown', (e) => {
    const card = e.target.closest('.node');
    if (card && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onNodeTap(card.dataset.id); }
  });

  $('btn-search').addEventListener('click', () => ($('searchbar').hidden ? openSearch() : closeSearch()));
  $('search-input').addEventListener('input', (e) => runSearch(e.target.value));
  $('search-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); step(e.shiftKey ? -1 : 1); }
    if (e.key === 'Escape') closeSearch();
  });
  $('search-next').addEventListener('click', () => step(1));
  $('search-prev').addEventListener('click', () => step(-1));
  $('search-close').addEventListener('click', closeSearch);
  window.addEventListener('resize', applyView);
}
