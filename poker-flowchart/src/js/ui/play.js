// Play a hand: enter the hand's details and walk the chart step by step.
import { app, scoredChildren } from '../app.js';
import { POSITIONS, POSITION_NAMES, VILLAINS, VILLAIN_NAMES, KINDS, conditionLabel, handFacts } from '../poker/conditions.js';
import { deck, parseCards } from '../poker/cards.js';
import { $, el, button, fillSelect, toast } from './dom.js';
import { createCardPicker } from './card-picker.js';
import { centerOn } from './chart-view.js';

let picker;
const cur = () => app.play.path[app.play.path.length - 1];

/** One-line summary of what the app knows about the hand. */
export function factsLine(ctx) {
  const f = handFacts(ctx);
  const bits = [];
  if (f.code) bits.push(f.code);
  if (ctx.board && !f.board) bits.push('board needs 3, 4 or 5 different cards');
  if (f.street && f.street !== 'Preflop') bits.push(f.street);
  if (f.made) {
    const extra = f.made.tags.filter((t) => ['TPTK', 'Combo draw', 'Nut flush draw', 'Flush draw', 'OESD', 'Gutshot', 'Overcards'].includes(t));
    bits.push(f.made.primary + (extra.length ? ' + ' + extra.join(', ') : ''));
  }
  if (f.boardTags) bits.push('board: ' + f.boardTags.filter((t) => !['Unpaired', 'Connected'].includes(t)).join(', '));
  return bits.join(' · ');
}

function setField(field, value) {
  app.play.ctx[field] = value;
  if (field === 'cards' || field === 'board') $('p-' + field).value = value;
  app.render();
}

function renderPlay() {
  if (app.mode !== 'play') return;
  const ctx = app.play.ctx;
  picker.sync();
  for (const f of ['position', 'villainPosition', 'villain', 'stack']) {
    const input = $('p-' + f);
    if (document.activeElement !== input) input.value = ctx[f];
  }
  const hole = parseCards(ctx.cards);
  $('p-cards-info').textContent = !ctx.cards ? 'Tap two cards below, or type them (e.g. Ah Kd).'
    : hole && hole.length === 2 ? '' : 'Need exactly two different cards.';
  $('p-facts').textContent = factsLine(ctx) || 'Add hero\'s cards (and the board after the flop) to get matches.';

  // Breadcrumb
  const pathEl = $('p-path');
  pathEl.innerHTML = '';
  app.play.path.forEach((id, i) => {
    const n = app.node(id);
    const cond = conditionLabel(n.condition);
    const li = el('li');
    li.appendChild(button(i === 0 || !cond || cond.length > 28 ? n.title : cond, 'linklike', () => {
      app.play.path = app.play.path.slice(0, i + 1);
      app.render();
    }));
    pathEl.appendChild(li);
  });

  const node = app.node(cur());
  const box = $('p-current');
  box.innerHTML = '';
  box.className = 'current k-' + node.kind;
  box.appendChild(el('div', 'cur-kind', KINDS[node.kind] || node.kind));
  box.appendChild(el('h2', null, node.title));
  if (node.recommendation) box.appendChild(el('div', 'cur-rec', '→ ' + node.recommendation));
  if (node.notes) box.appendChild(el('p', 'cur-notes', node.notes));

  const sc = scoredChildren(app.chart, node.id, ctx);
  const choices = $('p-choices');
  choices.innerHTML = '';
  $('p-next-label').textContent = sc.list.length ? 'Next: what happens?' : '';
  if (!sc.list.length) choices.appendChild(el('p', 'muted', 'End of this line. Save the hand, go back, or switch to Edit to add more branches.'));
  if (sc.needs && !sc.best) choices.appendChild(el('p', 'hint-needs', `Fill in "${sc.needs}" above to see which branch fits.`));
  for (const k of sc.list) {
    const n = app.node(k.id);
    const b = el('button', 'choice' + (k.best ? ' best' : k.match === false ? ' nomatch' : ''));
    b.type = 'button';
    b.appendChild(el('span', 'choice-cond', conditionLabel(n.condition) || '(no condition)'));
    b.appendChild(el('span', 'choice-title', n.title));
    if (n.recommendation) b.appendChild(el('span', 'choice-rec', '→ ' + n.recommendation));
    if (k.best) b.appendChild(el('span', 'badge', 'fits this hand'));
    else if (k.match === false) b.appendChild(el('span', 'badge badge-no', "doesn't fit"));
    b.addEventListener('click', () => go(k.id));
    choices.appendChild(b);
  }
  $('p-back').disabled = app.play.path.length < 2;
  $('p-auto').disabled = !sc.best;
}

function go(id) {
  app.node(cur()).collapsed = false;
  app.play.path.push(id);
  app.render();
  centerOn(id);
}

/** Load a hand into Play mode (from history or practice). */
export function loadIntoPlay(ctx, path) {
  Object.assign(app.play.ctx, ctx);
  const valid = (path || []).filter((id) => app.chart.nodes[id]);
  app.play.path = valid.length && valid[0] === app.chart.rootId ? valid : [app.chart.rootId];
  app.play.path.forEach((id) => { app.node(id).collapsed = false; });
  $('p-cards').value = app.play.ctx.cards;
  $('p-board').value = app.play.ctx.board;
}

export function jumpPlayTo(id) {
  app.expandTo(id);
  app.play.path = app.pathTo(id);
  app.render();
}

export function initPlay() {
  const posOpts = [['', 'Not set'], ...POSITIONS.map((p) => [p, `${p} (${POSITION_NAMES[p]})`])];
  fillSelect($('p-position'), posOpts);
  fillSelect($('p-villainPosition'), posOpts);
  fillSelect($('p-villain'), [['', 'Not set'], ...VILLAINS.map((v) => [v, VILLAIN_NAMES[v]])]);
  for (const f of ['position', 'villainPosition', 'villain']) {
    $('p-' + f).addEventListener('change', (e) => setField(f, e.target.value));
  }
  $('p-stack').addEventListener('input', (e) => { app.play.ctx.stack = e.target.value; app.render(); });
  $('p-cards').addEventListener('input', (e) => { app.play.ctx.cards = e.target.value; app.render(); });
  $('p-board').addEventListener('input', (e) => { app.play.ctx.board = e.target.value; app.render(); });
  picker = createCardPicker($('p-picker'), () => app.play.ctx, setField);

  $('p-random').addEventListener('click', () => {
    const d = deck(parseCards(app.play.ctx.board) || []);
    setField('cards', d.slice(0, 2).join(' '));
  });
  // New hand: clear cards, board and path; keep villain, positions and stack.
  $('p-clear').addEventListener('click', () => {
    app.play.path = [app.chart.rootId];
    app.play.ctx.cards = '';
    app.play.ctx.board = '';
    $('p-cards').value = '';
    $('p-board').value = '';
    picker.setTarget('cards');
    app.render();
  });

  $('p-back').addEventListener('click', () => { if (app.play.path.length > 1) { app.play.path.pop(); app.render(); } });
  $('p-restart').addEventListener('click', () => { app.play.path = [app.chart.rootId]; app.render(); });
  $('p-auto').addEventListener('click', () => {
    for (let guard = 0; guard < 200; guard++) {
      const sc = scoredChildren(app.chart, cur(), app.play.ctx);
      if (!sc.best) break;
      app.node(cur()).collapsed = false;
      app.play.path.push(sc.best.id);
    }
    app.render();
    centerOn(cur());
  });
  $('p-save').addEventListener('click', () => {
    const node = app.node(cur());
    app.state.hands.unshift({
      id: app.newId('h'),
      at: Date.now(),
      chartId: app.state.activeId,
      chartName: app.chart.name,
      ctx: { ...app.play.ctx },
      path: app.play.path.slice(),
      result: node.recommendation || node.title,
      note: $('p-note').value.trim(),
    });
    app.state.hands = app.state.hands.slice(0, 500);
    $('p-note').value = '';
    app.save();
    toast('Hand saved. See the Hands tab.');
  });
  app.onRender(renderPlay);
}

