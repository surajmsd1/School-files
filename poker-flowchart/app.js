/* Poker Flowchart — UI: rendering, editing, play mode, persistence. */
(function () {
  'use strict';
  const P = window.Poker;
  const STORAGE_KEY = 'poker-flowchart-v1';
  const NODE_W = 200, NODE_H = 78, GAP_X = 28, GAP_Y = 120;

  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };

  /* ---------------- State ---------------- */
  let chart = load() || P.sampleChart();
  let selectedId = chart.rootId;
  let mode = 'edit';
  const history = [];
  const view = { x: 40, y: 40, k: 1 };
  const play = { path: [chart.rootId], ctx: { position: '', villain: '', cards: '' } };

  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const c = JSON.parse(raw);
      return validChart(c) ? c : null;
    } catch (e) { return null; }
  }
  function save() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(chart)); } catch (e) { /* storage unavailable */ }
  }
  function validChart(c) {
    return c && typeof c === 'object' && c.nodes && c.rootId && c.nodes[c.rootId] &&
      Object.values(c.nodes).every((n) => n && n.id && Array.isArray(n.children));
  }

  /** Snapshot before every change so Undo works. */
  function mutate(fn) {
    history.push(JSON.stringify(chart));
    if (history.length > 100) history.shift();
    fn();
    save();
    render();
  }
  function undo() {
    const prev = history.pop();
    if (!prev) return;
    chart = JSON.parse(prev);
    if (!chart.nodes[selectedId]) selectedId = chart.rootId;
    play.path = play.path.filter((id) => chart.nodes[id]);
    if (!play.path.length) play.path = [chart.rootId];
    save();
    render();
  }

  const node = (id) => chart.nodes[id];
  function newNode(parentId, props) {
    const id = 'n' + (chart.nextId++);
    chart.nodes[id] = Object.assign({
      id, parent: parentId, title: 'New node', kind: 'decision',
      condition: { type: 'custom', value: '' }, recommendation: '', notes: '',
      children: [], collapsed: false,
    }, props);
    node(parentId).children.push(id);
    node(parentId).collapsed = false;
    return id;
  }
  function cloneSubtree(id, parentId) {
    const src = node(id);
    const copyId = 'n' + (chart.nextId++);
    chart.nodes[copyId] = Object.assign(JSON.parse(JSON.stringify(src)), { id: copyId, parent: parentId, children: [] });
    src.children.forEach((c) => chart.nodes[copyId].children.push(cloneSubtree(c, copyId)));
    return copyId;
  }
  function deleteSubtree(id) {
    node(id).children.slice().forEach(deleteSubtree);
    delete chart.nodes[id];
  }

  /* ---------------- Condition helpers ---------------- */
  function conditionLabel(c) {
    if (!c || c.type === 'none' || !c.value) return '';
    const v = c.value.trim();
    if (c.type === 'cards') {
      const g = P.HAND_GROUPS.find((h) => h.range === v);
      if (g) return '🂠 ' + g.label;
      return '🂠 ' + (/^any$/i.test(v) ? 'Any other hand' : v);
    }
    const icon = { position: '📍 ', villain: '👤 ', action: '▶ ', street: '🃏 ', custom: '' }[c.type] || '';
    return icon + (/^any$/i.test(v) ? 'Anything else' : v);
  }

  function suggestionsFor(type) {
    switch (type) {
      case 'position': return P.POSITIONS.map((p) => [p, P.POSITION_NAMES[p]]);
      case 'villain': return P.VILLAINS.map((v) => [v, P.VILLAIN_NAMES[v]]);
      case 'cards': return P.HAND_GROUPS.map((g) => [g.range, g.label]);
      case 'action': return P.ACTIONS.map((a) => [a, '']);
      case 'street': return P.STREETS.map((s) => [s, '']);
      default: return [];
    }
  }
  const COND_HELP = {
    position: 'One or more positions, comma-separated (e.g. "CO, BTN"). Use "any" as a fallback.',
    villain: 'One or more playstyles, comma-separated (e.g. "LAG, Maniac"). Use "any" as a fallback.',
    cards: 'Hand range: QQ+, TT-77, AQs+, ATo+, A5s-A2s, KQ (both). Use "any" for "everything else".',
    action: 'What happened, e.g. "Villain 3-bets".',
    street: 'e.g. "Flop: A-high dry board".',
    custom: 'Any label you like.',
  };

  /* ---------------- Layout + render chart ---------------- */
  function layout() {
    const pos = {};
    let leaf = 0;
    (function walk(id, depth) {
      const n = node(id);
      const kids = n.collapsed ? [] : n.children;
      if (!kids.length) {
        pos[id] = { x: leaf++, depth };
      } else {
        kids.forEach((k) => walk(k, depth + 1));
        pos[id] = { x: (pos[kids[0]].x + pos[kids[kids.length - 1]].x) / 2, depth };
      }
    })(chart.rootId, 0);
    for (const id in pos) {
      pos[id].px = pos[id].x * (NODE_W + GAP_X);
      pos[id].py = pos[id].depth * (NODE_H + GAP_Y);
    }
    return { pos, width: leaf * (NODE_W + GAP_X), height: (maxDepth(pos) + 1) * (NODE_H + GAP_Y) };
  }
  const maxDepth = (pos) => Math.max(0, ...Object.values(pos).map((p) => p.depth));

  let lastLayout = null;
  function renderChart() {
    const L = layout();
    lastLayout = L;
    const svg = $('edges'), box = $('nodes');
    svg.setAttribute('width', L.width + NODE_W);
    svg.setAttribute('height', L.height);
    svg.innerHTML = '';
    box.innerHTML = '';

    const onPath = new Set(mode === 'play' ? play.path : []);
    const suggested = mode === 'play' ? new Set(scoredChildren(currentPlayId()).filter((c) => c.best).map((c) => c.id)) : new Set();
    const NS = 'http://www.w3.org/2000/svg';

    for (const id in L.pos) {
      const n = node(id), p = L.pos[id];
      if (n.parent && L.pos[n.parent]) {
        const pp = L.pos[n.parent];
        const x1 = pp.px + NODE_W / 2, y1 = pp.py + NODE_H, x2 = p.px + NODE_W / 2, y2 = p.py;
        const path = document.createElementNS(NS, 'path');
        const my = (y1 + y2) / 2;
        path.setAttribute('d', `M${x1},${y1} C${x1},${my} ${x2},${my} ${x2},${y2}`);
        path.setAttribute('class', 'edge' + (onPath.has(id) && onPath.has(n.parent) ? ' on-path' : '') +
          (suggested.has(id) ? ' suggested' : ''));
        svg.appendChild(path);

        const label = conditionLabel(n.condition);
        if (label) {
          const pill = el('div', 'cond-pill', label);
          pill.title = COND_TYPES_LABEL(n.condition.type) + ': ' + n.condition.value;
          pill.style.left = (p.px + NODE_W / 2) + 'px';
          pill.style.top = (p.py - 30) + 'px';
          box.appendChild(pill);
        }
      }

      const card = el('div', `node k-${n.kind}`);
      if (id === selectedId && mode === 'edit') card.classList.add('selected');
      if (onPath.has(id)) card.classList.add('on-path');
      if (mode === 'play' && id === currentPlayId()) card.classList.add('current');
      if (suggested.has(id)) card.classList.add('suggested');
      card.style.left = p.px + 'px';
      card.style.top = p.py + 'px';
      card.style.width = NODE_W + 'px';
      card.style.height = NODE_H + 'px';
      card.dataset.id = id;
      card.appendChild(el('div', 'node-title', n.title || '(untitled)'));
      if (n.recommendation) card.appendChild(el('div', 'node-rec', '→ ' + n.recommendation));
      if (n.notes) card.title = n.notes;
      if (n.children.length) {
        const t = el('button', 'toggle', n.collapsed ? '+' + countDesc(id) : '−');
        t.title = n.collapsed ? 'Expand' : 'Collapse';
        t.dataset.toggle = id;
        card.appendChild(t);
      }
      box.appendChild(card);
    }
    applyView();
  }
  const COND_TYPES_LABEL = (t) => P.COND_TYPES[t] || t;
  function countDesc(id) { return node(id).children.reduce((s, c) => s + 1 + countDesc(c), 0); }

  function applyView() {
    $('canvas').style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.k})`;
  }
  function fit() {
    if (!lastLayout) return;
    const vp = $('viewport').getBoundingClientRect();
    const w = lastLayout.width + 40, h = lastLayout.height + 40;
    view.k = Math.max(0.08, Math.min(1.2, Math.min(vp.width / w, (vp.height - 40) / h)));
    view.x = (vp.width - (lastLayout.width - GAP_X) * view.k) / 2;
    view.y = 50 * view.k;
    applyView();
  }
  function centerOn(id) {
    if (!lastLayout || !lastLayout.pos[id]) return;
    const vp = $('viewport').getBoundingClientRect();
    const p = lastLayout.pos[id];
    view.x = vp.width / 2 - (p.px + NODE_W / 2) * view.k;
    view.y = vp.height / 3 - p.py * view.k;
    applyView();
  }

  /* ---------------- Pan / zoom / click ---------------- */
  const clampK = (k) => Math.max(0.08, Math.min(2.5, k));
  function zoomAt(mx, my, factor) {
    const k = clampK(view.k * factor);
    view.x = mx - (mx - view.x) * (k / view.k);
    view.y = my - (my - view.y) * (k / view.k);
    view.k = k;
    applyView();
  }
  function zoomCenter(factor) {
    const r = $('viewport').getBoundingClientRect();
    zoomAt(r.width / 2, r.height / 2, factor);
  }
  (function setupViewport() {
    const vp = $('viewport');
    // Pointer-based pan (mouse or one finger) and pinch-zoom (two fingers).
    const pts = new Map();
    let drag = null, pinch = null, moved = false;
    vp.addEventListener('pointerdown', (e) => {
      if (e.target.closest('.legend') || e.target.closest('.zoombar')) return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size === 1) {
        moved = false;
        drag = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y };
      } else if (pts.size === 2) {
        const [a, b] = [...pts.values()];
        pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), k: view.k, vx: view.x, vy: view.y,
          mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
        drag = null;
      }
    });
    vp.addEventListener('pointermove', (e) => {
      if (!pts.has(e.pointerId)) return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch && pts.size >= 2) {
        const [a, b] = [...pts.values()];
        const r = vp.getBoundingClientRect();
        const k = clampK(pinch.k * Math.hypot(a.x - b.x, a.y - b.y) / pinch.d);
        const cx = pinch.mx - r.left, cy = pinch.my - r.top;
        const nx = (a.x + b.x) / 2 - r.left, ny = (a.y + b.y) / 2 - r.top;
        view.x = nx - (cx - pinch.vx) * (k / pinch.k);
        view.y = ny - (cy - pinch.vy) * (k / pinch.k);
        view.k = k;
        moved = true;
        applyView();
      } else if (drag) {
        const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
        if (!moved && Math.hypot(dx, dy) < 6) return;
        if (!moved) { moved = true; vp.setPointerCapture(e.pointerId); vp.classList.add('dragging'); }
        view.x = drag.vx + dx;
        view.y = drag.vy + dy;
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
    // A drag that ends over a node must not count as a click on it.
    vp.addEventListener('click', (e) => { if (moved) { e.stopPropagation(); moved = false; } }, true);
    vp.addEventListener('wheel', (e) => {
      e.preventDefault();
      const r = vp.getBoundingClientRect();
      zoomAt(e.clientX - r.left, e.clientY - r.top, Math.exp(-e.deltaY * 0.0015));
    }, { passive: false });
    $('zoom-in').addEventListener('click', () => zoomCenter(1.25));
    $('zoom-out').addEventListener('click', () => zoomCenter(0.8));

    $('nodes').addEventListener('click', (e) => {
      const t = e.target.closest('[data-toggle]');
      if (t) {
        const id = t.dataset.toggle;
        mutate(() => { node(id).collapsed = !node(id).collapsed; });
        return;
      }
      const card = e.target.closest('.node');
      if (!card) return;
      const id = card.dataset.id;
      if (mode === 'edit') {
        selectedId = id;
        render();
      } else {
        jumpPlayTo(id);
      }
    });
    $('nodes').addEventListener('dblclick', (e) => {
      const card = e.target.closest('.node');
      if (card && mode === 'edit') { $('f-title').focus(); $('f-title').select(); }
    });
  })();

  /* ---------------- In-page dialogs (window.confirm is not available everywhere) ---------------- */
  function openModal(id) { $(id).hidden = false; }
  function closeModal(id) { $(id).hidden = true; }
  document.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => closeModal(b.dataset.close)));
  let confirmAction = null;
  function askConfirm(message, okLabel, action) {
    $('confirm-msg').textContent = message;
    $('confirm-ok').textContent = okLabel;
    confirmAction = action;
    openModal('modal-confirm');
    $('confirm-ok').focus();
  }
  $('confirm-ok').addEventListener('click', () => {
    closeModal('modal-confirm');
    const fn = confirmAction;
    confirmAction = null;
    if (fn) fn();
  });

  /* ---------------- Edit panel ---------------- */
  function fillSelect(sel, entries, value) {
    sel.innerHTML = '';
    for (const [v, label] of entries) {
      const o = el('option', null, label);
      o.value = v;
      sel.appendChild(o);
    }
    if (value != null) sel.value = value;
  }
  fillSelect($('f-kind'), Object.entries(P.KINDS));
  fillSelect($('f-cond-type'), Object.entries(P.COND_TYPES));

  function renderEdit() {
    const n = node(selectedId);
    $('edit-empty').hidden = !!n;
    $('edit-form').hidden = !n;
    if (!n) return;
    const active = document.activeElement;
    const setIfIdle = (input, v) => { if (input !== active) input.value = v; };
    setIfIdle($('f-title'), n.title);
    setIfIdle($('f-kind'), n.kind);
    setIfIdle($('f-rec'), n.recommendation);
    setIfIdle($('f-notes'), n.notes);
    const isRoot = n.id === chart.rootId;
    $('cond-fieldset').hidden = isRoot;
    setIfIdle($('f-cond-type'), n.condition.type);
    setIfIdle($('f-cond-value'), n.condition.value);
    $('f-cond-value-wrap').hidden = n.condition.type === 'none';
    const dl = $('cond-suggestions');
    dl.innerHTML = '';
    for (const [v, label] of suggestionsFor(n.condition.type)) {
      const o = el('option');
      o.value = v;
      if (label) o.label = label;
      dl.appendChild(o);
    }
    updateCondHelp(n);
    $('btn-delete').disabled = isRoot;
    $('btn-dup').disabled = isRoot;
    const sibs = isRoot ? [] : node(n.parent).children;
    $('btn-up').disabled = isRoot || sibs.indexOf(n.id) === 0;
    $('btn-down').disabled = isRoot || sibs.indexOf(n.id) === sibs.length - 1;
  }

  function updateCondHelp(n) {
    let help = COND_HELP[n.condition.type] || '';
    if (n.condition.type === 'cards' && n.condition.value) {
      const r = P.parseRange(n.condition.value);
      if (r.errors.length) help = '⚠ Could not read: ' + r.errors.join(', ');
      else help = r.any ? 'Matches any hand (fallback branch).' : `Matches ${r.set.size} hand type${r.set.size === 1 ? '' : 's'} (${comboCount(r.set)} combos).`;
    }
    $('f-cond-help').textContent = help;
  }
  function comboCount(set) {
    let c = 0;
    for (const h of set) c += h.length === 2 ? 6 : h[2] === 's' ? 4 : 12;
    return c;
  }

  // Live field editing. Text fields coalesce into a single undo step per focus.
  function bindField(input, apply, evt) {
    let snapshotTaken = false;
    input.addEventListener('focus', () => { snapshotTaken = false; });
    input.addEventListener(evt || 'input', () => {
      const n = node(selectedId);
      if (!n) return;
      if (!snapshotTaken) { history.push(JSON.stringify(chart)); snapshotTaken = true; }
      apply(n, input.value);
      save();
      render();
    });
  }
  bindField($('f-title'), (n, v) => { n.title = v; });
  bindField($('f-rec'), (n, v) => { n.recommendation = v; });
  bindField($('f-notes'), (n, v) => { n.notes = v; });
  bindField($('f-cond-value'), (n, v) => { n.condition.value = v; });
  $('f-kind').addEventListener('change', (e) => mutate(() => { node(selectedId).kind = e.target.value; }));
  $('f-cond-type').addEventListener('change', (e) => mutate(() => {
    const n = node(selectedId);
    n.condition = { type: e.target.value, value: e.target.value === n.condition.type ? n.condition.value : '' };
  }));

  $('btn-add-child').addEventListener('click', () => mutate(() => {
    const n = node(selectedId);
    const inherit = n.children.length ? node(n.children[0]).condition.type : 'custom';
    selectedId = newNode(selectedId, { condition: { type: inherit, value: '' } });
    setTimeout(() => { $('f-title').focus(); $('f-title').select(); centerOn(selectedId); });
  }));
  $('btn-dup').addEventListener('click', () => mutate(() => {
    const n = node(selectedId);
    const copy = cloneSubtree(selectedId, n.parent);
    const sibs = node(n.parent).children;
    sibs.splice(sibs.indexOf(selectedId) + 1, 0, copy);
    node(copy).title += ' (copy)';
    selectedId = copy;
  }));
  $('btn-delete').addEventListener('click', () => {
    const n = node(selectedId);
    const count = countDesc(selectedId);
    const doDelete = () => mutate(() => {
      const parent = node(n.parent);
      parent.children = parent.children.filter((c) => c !== n.id);
      deleteSubtree(n.id);
      selectedId = parent.id;
      play.path = play.path.filter((id) => chart.nodes[id]);
    });
    if (count) askConfirm(`Delete "${n.title}" and the ${count} node(s) under it? You can undo this.`, 'Delete', doDelete);
    else doDelete();
  });
  function moveSibling(delta) {
    mutate(() => {
      const sibs = node(node(selectedId).parent).children;
      const i = sibs.indexOf(selectedId), j = i + delta;
      if (j < 0 || j >= sibs.length) return;
      [sibs[i], sibs[j]] = [sibs[j], sibs[i]];
    });
  }
  $('btn-up').addEventListener('click', () => moveSibling(-1));
  $('btn-down').addEventListener('click', () => moveSibling(1));

  // Branch generator
  function renderGenOptions() {
    const type = $('g-type').value;
    const box = $('g-options');
    box.innerHTML = '';
    let items;
    if (type === 'position') items = P.POSITIONS.map((p) => ({ value: p, label: `${p} — ${P.POSITION_NAMES[p]}`, on: ['UTG', 'HJ', 'CO', 'BTN'].includes(p) }));
    else if (type === 'villain') items = P.VILLAINS.map((v) => ({ value: v, label: P.VILLAIN_NAMES[v], on: ['Nit', 'LAG', 'Calling Station', 'Maniac'].includes(v) }));
    else if (type === 'cards') items = P.HAND_GROUPS.map((g) => ({ value: g.range, label: `${g.label} (${g.range})`, title: g.label, on: true }));
    else items = P.ACTIONS.map((a) => ({ value: a, label: a, on: ['Call', '3-Bet', 'Fold'].includes(a) }));
    for (const it of items) {
      const lab = el('label', 'check');
      const cb = el('input');
      cb.type = 'checkbox';
      cb.checked = it.on;
      cb.value = it.value;
      cb.dataset.title = it.title || it.value;
      lab.appendChild(cb);
      lab.appendChild(document.createTextNode(' ' + it.label));
      box.appendChild(lab);
    }
  }
  $('g-type').addEventListener('change', renderGenOptions);
  $('btn-generate').addEventListener('click', () => {
    const type = $('g-type').value;
    const picks = [...$('g-options').querySelectorAll('input:checked')];
    if (!picks.length) return;
    mutate(() => {
      const titlePrefix = { position: 'Hero in ', villain: 'Villain: ', cards: '', action: 'Villain: ' }[type];
      for (const cb of picks) {
        newNode(selectedId, {
          title: titlePrefix + cb.dataset.title,
          kind: type === 'cards' ? 'action' : 'decision',
          condition: { type, value: cb.value },
        });
      }
    });
  });
  renderGenOptions();

  /* ---------------- Play mode ---------------- */
  const currentPlayId = () => play.path[play.path.length - 1];

  /** Children of a node, each tagged with match (true/false/null) and best (first true match). */
  function scoredChildren(id) {
    const n = node(id);
    if (!n) return [];
    const list = n.children.map((cid) => ({ id: cid, match: P.conditionMatches(node(cid).condition, play.ctx) }));
    // "any" fallbacks only win if nothing more specific matched before them
    const best = list.find((c) => c.match === true);
    if (best) best.best = true;
    return list;
  }

  function jumpPlayTo(id) {
    const path = [];
    for (let cur = id; cur; cur = node(cur).parent) path.unshift(cur);
    play.path = path;
    // make sure the node is visible
    path.slice(0, -1).forEach((p) => { node(p).collapsed = false; });
    render();
  }

  fillSelect($('p-position'), [['', '— not set —'], ...P.POSITIONS.map((p) => [p, `${p} — ${P.POSITION_NAMES[p]}`])]);
  fillSelect($('p-villain'), [['', '— not set —'], ...P.VILLAINS.map((v) => [v, P.VILLAIN_NAMES[v]])]);
  $('p-position').addEventListener('change', (e) => { play.ctx.position = e.target.value; render(); });
  $('p-villain').addEventListener('change', (e) => { play.ctx.villain = e.target.value; render(); });
  $('p-cards').addEventListener('input', (e) => { play.ctx.cards = e.target.value; syncCardPicker(); render(); });

  // Card picker: 13 ranks × 4 suits; click two cards.
  const SUITS = [['s', '♠'], ['h', '♥'], ['d', '♦'], ['c', '♣']];
  (function buildPicker() {
    const box = $('cardpicker');
    for (const [s, sym] of SUITS) {
      const row = el('div', 'cp-row');
      for (const r of P.RANKS.split('').reverse()) {
        const b = el('button', 'cp-card suit-' + s, r + sym);
        b.type = 'button';
        b.dataset.card = r + s;
        row.appendChild(b);
      }
      box.appendChild(row);
    }
    box.addEventListener('click', (e) => {
      const b = e.target.closest('[data-card]');
      if (!b) return;
      let cards = pickedCards();
      const c = b.dataset.card;
      if (cards.includes(c)) cards = cards.filter((x) => x !== c);
      else cards = [...cards, c].slice(-2);
      play.ctx.cards = cards.join(' ');
      $('p-cards').value = play.ctx.cards;
      syncCardPicker();
      render();
    });
  })();
  function pickedCards() {
    const s = play.ctx.cards.replace(/10/g, 'T').replace(/[\s,]/g, '');
    if (s.length !== 4) return s.length === 2 && /[shdc]/i.test(s[1]) ? [s[0].toUpperCase() + s[1].toLowerCase()] : [];
    return [s[0].toUpperCase() + s[1].toLowerCase(), s[2].toUpperCase() + s[3].toLowerCase()];
  }
  function syncCardPicker() {
    const picked = new Set(pickedCards());
    document.querySelectorAll('.cp-card').forEach((b) => b.classList.toggle('picked', picked.has(b.dataset.card)));
    const code = P.handCode(play.ctx.cards);
    $('p-cards-info').textContent = !play.ctx.cards ? 'Type cards or click two below.' :
      code ? `Hand: ${code}` : 'Not a valid hand yet.';
  }

  function renderPlay() {
    const pathEl = $('p-path');
    pathEl.innerHTML = '';
    play.path.forEach((id, i) => {
      const li = el('li');
      const n = node(id);
      const cond = conditionLabel(n.condition);
      const lbl = i === 0 || !cond || cond.length > 28 ? n.title : cond;
      const a = el('button', 'linklike', lbl);
      a.type = 'button';
      a.addEventListener('click', () => { play.path = play.path.slice(0, i + 1); render(); });
      li.appendChild(a);
      pathEl.appendChild(li);
    });

    const cur = node(currentPlayId());
    const box = $('p-current');
    box.innerHTML = '';
    box.className = 'current k-' + cur.kind;
    box.appendChild(el('div', 'cur-kind', P.KINDS[cur.kind] || cur.kind));
    box.appendChild(el('h2', null, cur.title));
    if (cur.recommendation) box.appendChild(el('div', 'cur-rec', '→ ' + cur.recommendation));
    if (cur.notes) box.appendChild(el('p', 'cur-notes', cur.notes));

    const choices = $('p-choices');
    choices.innerHTML = '';
    const kids = scoredChildren(cur.id);
    if (!kids.length) choices.appendChild(el('p', 'muted', 'End of this line. Restart, go back, or switch to Edit to extend the tree.'));
    for (const k of kids) {
      const n = node(k.id);
      const b = el('button', 'choice' + (k.best ? ' best' : k.match === false ? ' nomatch' : ''));
      b.type = 'button';
      b.appendChild(el('span', 'choice-cond', conditionLabel(n.condition) || '(no condition)'));
      b.appendChild(el('span', 'choice-title', n.title));
      if (k.best) b.appendChild(el('span', 'badge', 'matches'));
      b.addEventListener('click', () => { play.path.push(k.id); node(cur.id).collapsed = false; render(); centerOn(k.id); });
      choices.appendChild(b);
    }
    $('p-back').disabled = play.path.length < 2;
  }

  $('p-back').addEventListener('click', () => { if (play.path.length > 1) { play.path.pop(); render(); } });
  $('p-restart').addEventListener('click', () => { play.path = [chart.rootId]; render(); });
  $('p-auto').addEventListener('click', () => {
    // Follow best matches until we hit a node we can't decide automatically.
    for (let guard = 0; guard < 200; guard++) {
      const best = scoredChildren(currentPlayId()).find((c) => c.best);
      if (!best) break;
      node(currentPlayId()).collapsed = false;
      play.path.push(best.id);
    }
    render();
    centerOn(currentPlayId());
  });

  /* ---------------- Tabs / toolbar ---------------- */
  document.querySelectorAll('.tab').forEach((t) => t.addEventListener('click', () => {
    mode = t.dataset.tab;
    document.querySelectorAll('.tab').forEach((x) => x.classList.toggle('active', x === t));
    $('tab-edit').hidden = mode !== 'edit';
    $('tab-play').hidden = mode !== 'play';
    render();
  }));

  $('btn-undo').addEventListener('click', undo);
  $('btn-fit').addEventListener('click', fit);
  $('btn-expand').addEventListener('click', () => mutate(() => { Object.values(chart.nodes).forEach((n) => { n.collapsed = false; }); }));
  $('btn-collapse').addEventListener('click', () => mutate(() => {
    Object.values(chart.nodes).forEach((n) => { n.collapsed = n.id !== chart.rootId && n.children.length > 0; });
    setTimeout(fit);
  }));
  // Share: copy/paste the chart as text, or load it from a file.
  $('btn-share').addEventListener('click', () => {
    $('share-out').value = JSON.stringify(chart);
    $('share-in').value = '';
    $('share-status').textContent = '';
    openModal('modal-share');
  });
  $('share-copy').addEventListener('click', () => {
    const ta = $('share-out');
    const done = () => { $('share-status').textContent = 'Copied. Paste it into a message or note to keep it.'; };
    const fallback = () => { ta.focus(); ta.select(); $('share-status').textContent = 'Text selected. Use your device\'s Copy.'; };
    try { navigator.clipboard.writeText(ta.value).then(done, fallback); } catch (e) { fallback(); }
  });
  function loadChartText(txt) {
    let c;
    try { c = JSON.parse(txt); } catch (err) { $('share-status').textContent = 'That text is not a saved chart. Paste the whole thing, starting with {.'; return; }
    if (!validChart(c)) { $('share-status').textContent = 'That text is not a poker flowchart.'; return; }
    mutate(() => { chart = c; selectedId = c.rootId; play.path = [c.rootId]; });
    closeModal('modal-share');
    setTimeout(fit);
  }
  $('share-load').addEventListener('click', () => loadChartText($('share-in').value.trim()));
  $('file-import').addEventListener('change', (e) => {
    const f = e.target.files[0];
    if (f) f.text().then(loadChartText);
    e.target.value = '';
  });
  $('btn-reset').addEventListener('click', () => askConfirm(
    'Replace the current chart with the sample chart? You can undo this.', 'Replace',
    () => { mutate(() => { chart = P.sampleChart(); selectedId = chart.rootId; play.path = [chart.rootId]; }); setTimeout(fit); }));

  document.addEventListener('keydown', (e) => {
    const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName);
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !typing) { e.preventDefault(); undo(); }
    if (e.key === 'Escape') document.querySelectorAll('.modal').forEach((m) => { m.hidden = true; });
  });
  window.addEventListener('resize', applyView);

  /* ---------------- Render ---------------- */
  function render() {
    if (!node(selectedId)) selectedId = chart.rootId;
    renderChart();
    if (mode === 'edit') renderEdit(); else renderPlay();
    $('btn-undo').disabled = !history.length;
  }

  syncCardPicker();
  render();
  // Start zoomed in on the top of the tree; "Fit" shows the whole chart.
  view.k = $('viewport').clientWidth < 600 ? 0.5 : 0.8;
  centerOn(chart.rootId);
  view.y = 40;
  applyView();

  // exposed for debugging / tests
  window.__flowchart = { get chart() { return chart; } };
})();
