// Focus mode: one decision per screen. The current spot sits in a big circle, the next
// possible actions are large curved buttons around it, and tapping one zooms to that step.
// Steps the app can decide by itself (cards, position, villain...) are skipped automatically.
import { app, scoredChildren } from '../app.js';
import {
  conditionLabel, handFacts, POSITIONS, POSITION_GROUPS, VILLAINS, VILLAIN_NAMES, VILLAIN_GROUPS,
} from '../poker/conditions.js';
import { RANKS, parseCards, handCode } from '../poker/cards.js';
import { $, el, button, openModal, closeModal, cardChips } from './dom.js';

const SESSION_KEY = 'pf-focus-session';
const OPEN_KEY = 'pf-focus-open';
const SUITS = [['s', '♠'], ['h', '♥'], ['d', '♦'], ['c', '♣']];
const BOARD_TYPES = ['street', 'board', 'made'];
const ASK = {
  action: 'What happened?', custom: 'Choose one', position: 'Your position?', villain: 'Villain style?',
  relpos: 'Are you in position?', stack: 'Your stack?', cards: 'Your cards?', board: 'Board cards?',
  street: 'Which street?', made: 'Your hand?',
};

let isOpen = false;
let stops = [];        // where the user made a choice: [{ path, ctx }] for Back
let override = null;   // a card step the user asked for (edit cards, add the turn)
let pick = null;       // card entry in progress
let current = null;    // the view on screen
let handChart = null;  // the chart each new hand starts in (usually preflop)
const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const ctx = () => app.play.ctx;
const cur = () => app.play.path[app.play.path.length - 1];
const snapshot = () => ({ chartId: app.state.activeId, path: app.play.path.slice(), ctx: { ...ctx() } });
const chartUses = (types) => Object.values(app.chart.nodes).some((n) => types.includes(n.condition.type));
const STREET_AFTER = { 0: 'flop', 3: 'turn', 4: 'river' };
const ENDS_HAND = /^(fold|all-in|shove)\b/i;

/** The chart that plays a street: this one if it branches on it, otherwise another saved chart that does. */
function chartFor(street) {
  const plays = (c) => Object.values(c.nodes).some((n) => (n.condition.type === 'street' && n.condition.value.toLowerCase().includes(street))
    || (street === 'flop' && (n.condition.type === 'board' || n.condition.type === 'made')));
  if (plays(app.chart)) return app.state.activeId;
  const other = Object.values(app.state.charts).find((c) => c.id !== app.state.activeId && plays(c));
  return other ? other.id : null;
}

/** "Deal the flop / turn / river" when this line of the chart is done but the hand isn't. */
function continueOptions(node, board) {
  const street = STREET_AFTER[board.length];
  if (!street) return [];
  if (ENDS_HAND.test((node.recommendation || node.title || '').trim())) return [];
  const chartId = chartFor(street);
  return chartId ? [{ special: street, chartId, label: `Deal the ${street}` }] : [];
}
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ---------- session (villain + stack stay set between hands and app restarts) ---------- */
function loadSession() {
  try {
    const s = JSON.parse(localStorage.getItem(SESSION_KEY) || '{}');
    if (s.villain && !ctx().villain) ctx().villain = s.villain;
    if (s.stack) ctx().stack = s.stack;
    return s;
  } catch (e) { return {}; }
}
function saveSession() {
  try { localStorage.setItem(SESSION_KEY, JSON.stringify({ villain: ctx().villain, stack: ctx().stack, chart: handChart })); } catch (e) { /* ignore */ }
}

/* ---------- walking the chart ---------- */
function settle() {
  for (let g = 0; g < 200; g++) {
    const sc = scoredChildren(app.chart, cur(), ctx());
    if (!sc.best) return;
    app.play.path.push(sc.best.id);
  }
}

/** Remember what a tapped branch tells us, so later hands skip that question. */
function remember(cond) {
  const first = (cond.value || '').split(/[,&]/)[0].trim().toLowerCase();
  if (!first || first === 'any') return;
  const fromGroup = (groups, list) => {
    const g = Object.keys(groups).find((k) => k.toLowerCase() === first);
    return g ? groups[g][0] : list.find((x) => x.toLowerCase() === first);
  };
  if (cond.type === 'position') {
    const v = fromGroup(POSITION_GROUPS, POSITIONS);
    if (v) ctx().position = v;
  } else if (cond.type === 'villain') {
    const v = fromGroup(VILLAIN_GROUPS, VILLAINS);
    if (v) { ctx().villain = v; saveSession(); }
  } else if (cond.type === 'relpos') {
    if (first === 'ip' || first === 'in position') ctx().relpos = 'IP';
    if (first === 'oop' || first === 'out of position') ctx().relpos = 'OOP';
  }
}

function view() {
  const chart = app.chart;
  const node = chart.nodes[cur()];
  if (override) return { kind: 'cards', node, ...override };
  const facts = handFacts(ctx());
  const board = parseCards(ctx().board) || [];
  // Preflop we only asked for ranks; once there's a board, the real suits matter.
  if (ctx().suitsGuessed && board.length >= 3) return { kind: 'cards', node, target: 'suits', count: 2 };
  const sc = scoredChildren(chart, node.id, ctx());
  const kids = sc.list.map((k) => ({ ...k, node: chart.nodes[k.id] }));

  if (!kids.length) {
    const extra = continueOptions(node, board);
    return { kind: 'choose', node, options: extra, ask: extra.length ? 'Hand still going?' : 'Done. Next hand?' };
  }
  let need = sc.needs ? kids.find((k) => k.auto && k.match === null).node.condition.type : null;
  const options = kids.filter((k) => k.match !== false);
  if (!need && !options.length && kids.some((k) => BOARD_TYPES.includes(k.node.condition.type)) && board.length < 5) need = 'board';
  if (need === 'cards' || (BOARD_TYPES.includes(need) && !facts.hole)) {
    return { kind: 'cards', node, target: 'cards', count: 2 };
  }
  if (BOARD_TYPES.includes(need)) {
    return { kind: 'cards', node, target: 'board', count: board.length < 3 ? 3 - board.length : 1 };
  }
  // You've made a play and the branches are only what the villain might do, none of them a call:
  // the villain can also just call, so offer the next card too.
  if (!need && node.recommendation && kids.every((k) => !k.auto) && !kids.some((k) => /call/i.test(k.node.condition.value || ''))) {
    options.push(...continueOptions(node, board));
  }
  if (!options.length) return { kind: 'choose', node, options: [], ask: 'No branch fits this hand.' };
  const type = need || (options[0].node ? options[0].node.condition.type : 'action');
  return { kind: 'choose', node, options, ask: ASK[type] || 'Choose one' };
}

/** Short name for a branch: the condition ("BTN", "Maniac, LAG"), or the box title when that reads better. */
function shortLabel(n) {
  const c = n.condition;
  if (c.type === 'action' || c.type === 'custom' || c.type === 'cards' || !c.value) return n.title;
  const label = conditionLabel(c).replace(/^\S+\s/, ''); // drop the icon
  return label.length > 24 ? n.title : label;
}
function optionLabel(o) {
  return o.special ? o.label : shortLabel(o.node);
}

/* ---------- actions ---------- */
function choose(o, origin) {
  if (o.special) {
    override = { target: 'board', count: o.special === 'flop' ? 3 : 1, restart: true, chartId: o.chartId };
    show(origin, 'forward');
    return;
  }
  stops.push(snapshot());
  remember(o.node.condition);
  app.play.path.push(o.id);
  settle();
  show(origin, 'forward');
}

function finishCards(cards, guessed = false) {
  const v = current;
  stops.push(snapshot());
  if (v.target === 'cards' || v.target === 'suits') {
    ctx().cards = cards.join(' ');
    ctx().suitsGuessed = v.target === 'cards' && guessed;
  } else {
    ctx().board = [...(parseCards(ctx().board) || []), ...cards].join(' ');
  }
  if (v.chartId && v.chartId !== app.state.activeId) app.switchChart(v.chartId);
  if (v.restart || v.chartId) app.play.path = [app.chart.rootId];
  override = null;
  if (!(ctx().suitsGuessed && (parseCards(ctx().board) || []).length >= 3)) settle(); // else: ask the suits first
  show(null, 'forward');
}

function back() {
  const s = stops.pop();
  if (!s) return false;
  if (s.chartId !== app.state.activeId && app.state.charts[s.chartId]) app.switchChart(s.chartId);
  app.play.path = s.path;
  Object.assign(ctx(), s.ctx);
  override = null;
  show(null, 'back');
  return true;
}

function nextHand() {
  if (handChart && handChart !== app.state.activeId && app.state.charts[handChart]) app.switchChart(handChart);
  Object.assign(ctx(), { cards: '', board: '', position: '', villainPosition: '', relpos: '', suitsGuessed: false });
  app.play.path = [app.chart.rootId];
  stops = [];
  override = null;
  settle();
  show(null, 'new');
}

/* ---------- drawing ---------- */
function geometry(w, h, n) {
  const gap = 8;
  // circle on the left, curved buttons on the right (like the sketch); the band is a bit wider than the circle's radius
  let R = Math.min((w - 28 - gap) / 3.15, (h / 2 - 10 - gap) / 2.15, 190);
  if (n === 0) R = Math.min(w / 2 - 24, h / 2 - 24, 200);
  R = Math.max(R, 70);
  const B = n ? R * 1.15 : 0;
  const total = 2 * R + (n ? gap + B : 0);
  return { R, B, gap, cx: (w - total) / 2 + R, cy: h / 2 };
}

function sectorPath(cx, cy, r1, r2, a0, a1) {
  const p = (r, a) => [cx + r * Math.cos(a), cy + r * Math.sin(a)].map((x) => x.toFixed(1)).join(' ');
  const large = a1 - a0 > Math.PI ? 1 : 0;
  return `M${p(r1, a0)} A${r1.toFixed(1)} ${r1.toFixed(1)} 0 ${large} 1 ${p(r1, a1)} L${p(r2, a1)} A${r2.toFixed(1)} ${r2.toFixed(1)} 0 ${large} 0 ${p(r2, a0)} Z`;
}

function centerHtml(v) {
  const n = v.node;
  if (n.recommendation) {
    return `<div class="fc-title">${esc(n.title)}</div><div class="fc-rec">${esc(n.recommendation)}</div>`;
  }
  return `<div class="fc-main">${esc(n.title)}</div>`;
}

function buildChoose(v, w, h) {
  const opts = v.options;
  const n = opts.length;
  const wrap = el('div', 'fstage');
  if (n > 8) return buildList(v, wrap);
  const { R, B, gap, cx, cy } = geometry(w, h, n);
  const spanDeg = n === 0 ? 0 : n === 1 ? 64 : n === 2 ? 104 : n === 3 ? 140 : 180;
  const span = (spanDeg * Math.PI) / 180, each = n ? span / n : 0, pad = Math.min(0.045, each * 0.08);
  const r1 = R + gap, r2 = R + gap + B, rm = (r1 + r2) / 2;
  let svg = `<svg class="fsvg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">`;
  svg += `<circle class="fcircle" cx="${cx}" cy="${cy}" r="${R}"/>`;
  const box = R * 1.45;
  svg += `<foreignObject x="${cx - box / 2}" y="${cy - box / 2}" width="${box}" height="${box}"><div xmlns="http://www.w3.org/1999/xhtml" class="fc-text">${centerHtml(v)}</div></foreignObject>`;
  opts.forEach((o, i) => {
    const a0 = -span / 2 + i * each + pad, a1 = a0 + each - 2 * pad, am = (a0 + a1) / 2;
    const arcLen = rm * (a1 - a0);
    const lw = Math.max(60, Math.min(Math.abs(Math.cos(am)) > 0.6 ? B * 0.92 : Math.min(arcLen * 0.95, B * 1.4), 240));
    const lh = Math.max(34, Math.min(Math.abs(Math.cos(am)) > 0.6 ? arcLen * 0.92 : B * 0.8, 120));
    const lx = cx + rm * Math.cos(am) - lw / 2, ly = cy + rm * Math.sin(am) - lh / 2;
    const cls = 'farc' + (o.best ? ' fits' : '') + (o.special ? ' special' : '');
    svg += `<g class="${cls}" data-i="${i}" tabindex="0" role="button" aria-label="${esc(optionLabel(o))}">`;
    svg += `<path d="${sectorPath(cx, cy, r1, r2, a0, a1)}"/>`;
    svg += `<foreignObject x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" width="${lw.toFixed(1)}" height="${lh.toFixed(1)}"><div xmlns="http://www.w3.org/1999/xhtml" class="farc-label">${esc(optionLabel(o))}</div></foreignObject></g>`;
  });
  svg += '</svg>';
  wrap.innerHTML = svg;
  wrap.querySelectorAll('.farc').forEach((g) => {
    const go = () => {
      const r = g.getBoundingClientRect(), hr = $('focus-stage').getBoundingClientRect();
      choose(opts[+g.dataset.i], { x: r.left + r.width / 2 - hr.left - w / 2, y: r.top + r.height / 2 - hr.top - h / 2 });
    };
    g.addEventListener('click', go);
    g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
  });
  return wrap;
}

function buildList(v, wrap) {
  wrap.classList.add('fstage-list');
  const top = el('div', 'fcircle-small');
  top.innerHTML = centerHtml(v);
  wrap.appendChild(top);
  const list = el('div', 'flist');
  v.options.forEach((o) => list.appendChild(button(optionLabel(o), 'fbig' + (o.best ? ' fits' : ''), () => choose(o, null))));
  wrap.appendChild(list);
  return wrap;
}

function buildCards(v) {
  if (v.target === 'suits') return buildSuits();
  const wrap = el('div', 'fstage fstage-cards');
  const usesSuits = v.target === 'board' || chartUses(BOARD_TYPES);
  // Hero's suits aren't known yet if we only asked for ranks, so they don't block board cards.
  const heroKnown = v.target === 'board' && !ctx().suitsGuessed;
  const used = new Set([...(parseCards(ctx().board) || []), ...(heroKnown ? parseCards(ctx().cards) || [] : [])]);
  pick = { cards: [], rank: null, ranks: [] };

  const head = el('div', 'fpick-head');
  const slots = el('div', 'fslots');
  head.appendChild(el('div', 'fpick-title', v.target === 'cards' ? 'Your cards' : v.count === 3 ? 'Flop cards' : v.count === 1 && (parseCards(ctx().board) || []).length === 4 ? 'River card' : (parseCards(ctx().board) || []).length === 3 ? 'Turn card' : 'Board cards'));
  head.appendChild(slots);
  wrap.appendChild(head);
  const ranks = el('div', 'franks');
  const suits = el('div', 'fsuits');
  const so = el('div', 'fso');
  wrap.appendChild(ranks);
  wrap.appendChild(suits);
  wrap.appendChild(so);

  const taken = () => new Set([...used, ...pick.cards]);
  const drawSlots = () => {
    slots.innerHTML = '';
    for (let i = 0; i < v.count; i++) {
      const c = pick.cards[i];
      const r = !c && pick.ranks[i];
      const s = el('div', 'fslot' + (c ? ' filled suit-' + c[1] : ''), c ? c[0] + SUITS.find((x) => x[0] === c[1])[1] : r || (pick.rank && i === pick.cards.length ? pick.rank : ''));
      slots.appendChild(s);
    }
  };
  const refresh = () => {
    const t = taken();
    ranks.querySelectorAll('button').forEach((b) => {
      const r = b.dataset.r;
      b.classList.toggle('on', pick.rank === r || pick.ranks.includes(r) && !usesSuits);
      b.disabled = usesSuits ? SUITS.every(([s]) => t.has(r + s)) : false;
    });
    suits.hidden = !usesSuits;
    suits.querySelectorAll('button').forEach((b) => { b.disabled = !pick.rank || t.has(pick.rank + b.dataset.s); });
    so.hidden = !(!usesSuits && pick.ranks.length === 2 && pick.ranks[0] !== pick.ranks[1]);
    ranks.hidden = !so.hidden;
    drawSlots();
  };

  for (const r of RANKS.split('').reverse()) {
    const b = button(r, 'frank', () => {
      if (usesSuits) { pick.rank = r; refresh(); return; }
      pick.ranks.push(r);
      if (pick.ranks.length === 2 && pick.ranks[0] === pick.ranks[1]) finishCards([r + 's', r + 'h'], true);
      else refresh();
    });
    b.dataset.r = r;
    b.setAttribute('aria-label', 'Rank ' + r);
    ranks.appendChild(b);
  }
  for (const [s, sym] of SUITS) {
    const b = button(sym, 'fsuit suit-' + s, () => {
      if (!pick.rank) return;
      pick.cards.push(pick.rank + s);
      pick.rank = null;
      if (pick.cards.length === v.count) finishCards(pick.cards);
      else refresh();
    });
    b.dataset.s = s;
    b.setAttribute('aria-label', { s: 'Spades', h: 'Hearts', d: 'Diamonds', c: 'Clubs' }[s]);
    suits.appendChild(b);
  }
  so.appendChild(button('Suited', 'fbig', () => finishCards([pick.ranks[0] + 's', pick.ranks[1] + 's'], true)));
  so.appendChild(button('Offsuit', 'fbig', () => finishCards([pick.ranks[0] + 's', pick.ranks[1] + 'h'], true)));
  refresh();
  return wrap;
}

/** After the flop: which suits are your two cards? One tap if suited, two otherwise. */
function buildSuits() {
  const wrap = el('div', 'fstage fstage-cards');
  const hole = parseCards(ctx().cards);
  const board = new Set(parseCards(ctx().board) || []);
  const [r1, r2] = [hole[0][0], hole[1][0]];
  const suited = hole[0][1] === hole[1][1];
  const chosen = [];
  const head = el('div', 'fpick-head');
  const hint = el('div', 'fpick-title');
  const slots = el('div', 'fslots');
  head.appendChild(hint);
  head.appendChild(slots);
  wrap.appendChild(head);
  const row = el('div', 'fsuits');
  wrap.appendChild(row);
  const sym = (s) => SUITS.find((x) => x[0] === s)[1];
  const refresh = () => {
    hint.textContent = suited ? `Your ${r1}${r2} suited: which suit?` : `Suit of your ${chosen.length ? r2 : r1}?`;
    slots.innerHTML = '';
    [r1, r2].forEach((r, i) => {
      const s = suited ? chosen[0] : chosen[i];
      slots.appendChild(el('div', 'fslot' + (s ? ' filled suit-' + s : ''), r + (s ? sym(s) : '')));
    });
    row.querySelectorAll('button').forEach((b) => {
      const s = b.dataset.s;
      b.disabled = suited ? board.has(r1 + s) || board.has(r2 + s)
        : board.has((chosen.length ? r2 : r1) + s) || (chosen.length === 1 && chosen[0] === s);
    });
  };
  for (const [s, symbol] of SUITS) {
    const b = button(symbol, 'fsuit suit-' + s, () => {
      if (suited) { finishCards([r1 + s, r2 + s]); return; }
      chosen.push(s);
      if (chosen.length === 2) finishCards([r1 + chosen[0], r2 + chosen[1]]);
      else refresh();
    });
    b.dataset.s = s;
    b.setAttribute('aria-label', { s: 'Spades', h: 'Hearts', d: 'Diamonds', c: 'Clubs' }[s]);
    row.appendChild(b);
  }
  refresh();
  return wrap;
}

function chrome(v) {
  const c = ctx();
  $('focus-ask').textContent = v.kind === 'cards' ? { cards: 'Tap your two cards', board: 'Tap the board cards', suits: 'Tap your suits' }[v.target] : v.ask;
  $('fchip-villain').textContent = c.villain ? 'vs ' + c.villain : 'Villain: not set';
  $('fchip-stack').textContent = (c.stack || '100') + 'bb';
  $('fchip-chart').textContent = app.chart.name;
  const strip = $('focus-cards');
  strip.innerHTML = '';
  const hole = parseCards(c.cards), board = parseCards(c.board);
  if (c.position) strip.appendChild(el('span', 'fpos', c.position));
  if (hole && hole.length === 2 && c.suitsGuessed) strip.appendChild(el('span', 'fcode', handCode(hole)));
  else if (hole && hole.length) strip.appendChild(cardChips(hole));
  if (board && board.length) strip.appendChild(cardChips(board));
  strip.hidden = !strip.childElementCount;
  // the last few steps, so it's clear how you got here
  const trail = app.play.path.slice(1).map((id) => shortLabel(app.node(id)));
  $('focus-trail').textContent = trail.slice(-3).join(' › ');
  $('focus-back').disabled = !stops.length;
}

function show(origin, dir) {
  const host = $('focus-stage');
  const w = host.clientWidth, h = host.clientHeight;
  current = view();
  const stage = current.kind === 'cards' ? buildCards(current) : buildChoose(current, w, h);
  const old = [...host.children];
  host.appendChild(stage);
  chrome(current);
  const animate = dir && !reduceMotion() && typeof stage.animate === 'function';
  old.forEach((o) => {
    o.style.pointerEvents = 'none';
    if (!animate) { o.remove(); return; }
    const dx = origin ? origin.x : 0, dy = origin ? origin.y : 0;
    const out = dir === 'forward' ? [{ transform: 'none', opacity: 1 }, { transform: `translate(${-dx * 1.4}px, ${-dy * 1.4}px) scale(2.2)`, opacity: 0 }]
      : dir === 'back' ? [{ transform: 'none', opacity: 1 }, { transform: 'scale(.45)', opacity: 0 }]
        : [{ transform: 'none', opacity: 1 }, { transform: 'translateX(-45%)', opacity: 0 }];
    o.animate(out, { duration: 280, easing: 'ease-in', fill: 'forwards' }).onfinish = () => o.remove();
  });
  if (animate) {
    const dx = origin ? origin.x : 0, dy = origin ? origin.y : 0;
    const inn = dir === 'forward' ? [{ transform: `translate(${dx}px, ${dy}px) scale(.22)`, opacity: 0 }, { transform: 'none', opacity: 1 }]
      : dir === 'back' ? [{ transform: 'scale(1.7)', opacity: 0 }, { transform: 'none', opacity: 1 }]
        : [{ transform: 'translateX(45%)', opacity: 0 }, { transform: 'none', opacity: 1 }];
    stage.animate(inn, { duration: 360, easing: 'cubic-bezier(.2,.8,.2,1)' });
  }
}

/* ---------- settings sheet ---------- */
function openSettings() {
  const box = $('fs-body');
  box.innerHTML = '';
  const section = (title, items, isOn, onPick) => {
    box.appendChild(el('h3', 'sub', title));
    const grid = el('div', 'fgrid');
    items.forEach(([v, label]) => grid.appendChild(button(label, 'fbig' + (isOn(v) ? ' on' : ''), () => { onPick(v); openSettings(); })));
    box.appendChild(grid);
  };
  section('Villain style', [['', 'Not set'], ...VILLAINS.map((v) => [v, v])], (v) => ctx().villain === v, (v) => { ctx().villain = v; saveSession(); });
  section('Your stack (bb)', ['10', '15', '20', '30', '40', '60', '100', '150', '200'].map((s) => [s, s]), (v) => String(ctx().stack) === v, (v) => { ctx().stack = v; saveSession(); });
  section('Chart', Object.values(app.state.charts).map((c) => [c.id, c.name]), (v) => v === app.state.activeId, (v) => {
    if (v !== app.state.activeId) app.switchChart(v);
    handChart = v;
    saveSession();
  });
  box.querySelectorAll('.fbig').forEach((b) => { b.title = VILLAIN_NAMES[b.textContent] || ''; });
  openModal('modal-focus');
}

/* ---------- open / close ---------- */
export function openFocus(resume = false) {
  isOpen = true;
  $('focus').hidden = false;
  document.body.classList.add('focus-open');
  try { localStorage.setItem(OPEN_KEY, '1'); } catch (e) { /* ignore */ }
  const session = loadSession();
  // Reopening the app mid-session: start from the chart hands begin in, not a later street's chart.
  if (resume === true && session.chart && session.chart !== app.state.activeId && app.state.charts[session.chart]) {
    app.switchChart(session.chart);
    Object.assign(ctx(), { cards: '', board: '', relpos: '', suitsGuessed: false });
  }
  handChart = app.state.activeId;
  saveSession();
  stops = [];
  override = null;
  if (!app.play.path.length || !app.chart.nodes[app.play.path[0]]) app.play.path = [app.chart.rootId];
  settle();
  show(null, null);
}

export function closeFocus() {
  if (!isOpen) return false;
  isOpen = false;
  $('focus').hidden = true;
  document.body.classList.remove('focus-open');
  try { localStorage.removeItem(OPEN_KEY); } catch (e) { /* ignore */ }
  app.render();
  return true;
}

/** Android back button / Escape: step back, then leave focus mode. */
export function focusBack() {
  if (!isOpen) return false;
  if (!back()) closeFocus();
  return true;
}

export const focusWasOpen = () => { try { return localStorage.getItem(OPEN_KEY) === '1'; } catch (e) { return false; } };

export function initFocus() {
  $('btn-focus').addEventListener('click', () => openFocus());
  $('p-focus').addEventListener('click', () => openFocus());
  $('focus-exit').addEventListener('click', closeFocus);
  $('focus-back').addEventListener('click', back);
  $('focus-next').addEventListener('click', nextHand);
  $('focus-cards').addEventListener('click', () => {
    override = { target: 'cards', count: 2, restart: true };
    show(null, 'forward');
  });
  ['fchip-villain', 'fchip-stack', 'fchip-chart'].forEach((id) => $(id).addEventListener('click', openSettings));
  $('fs-done').addEventListener('click', () => {
    closeModal('modal-focus');
    // settings changed: replay this hand from the start with what we know
    app.play.path = [app.chart.rootId];
    stops = [];
    override = null;
    settle();
    show(null, 'new');
  });
  let t = null;
  window.addEventListener('resize', () => {
    if (!isOpen) return;
    clearTimeout(t);
    t = setTimeout(() => show(null, null), 120);
  });
}
