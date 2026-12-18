// Saved hands list.
import { app } from '../app.js';
import { POSTFLOP_ORDER } from '../poker/conditions.js';
import { parseCards } from '../poker/cards.js';
import { $, el, button, askConfirm, fmtDate, cardChips, toast } from './dom.js';
import { loadIntoPlay } from './play.js';

function render() {
  if (app.mode !== 'hands') return;
  const list = $('h-list');
  list.innerHTML = '';
  const filter = $('h-filter').value;
  const hands = app.state.hands.filter((h) => filter === 'all' || h.chartId === app.state.activeId);
  $('h-count').textContent = `${hands.length} saved hand${hands.length === 1 ? '' : 's'}`;
  $('h-clear').disabled = !hands.length;
  if (!hands.length) {
    list.appendChild(el('p', 'muted', 'No saved hands yet. In Play, walk through a hand and tap "Save hand" to keep it here with a note.'));
    return;
  }
  for (const h of hands) {
    const item = el('div', 'hand-item');
    const top = el('div', 'hand-top');
    const hole = parseCards(h.ctx.cards);
    if (hole && hole.length) top.appendChild(cardChips(hole));
    const board = parseCards(h.ctx.board);
    if (board && board.length) { top.appendChild(el('span', 'muted', 'on')); top.appendChild(cardChips(board)); }
    item.appendChild(top);
    const ctx = h.ctx;
    const bits = [ctx.position && `${ctx.position}${ctx.villainPosition ? ' vs ' + ctx.villainPosition : ''}`, ctx.villain, ctx.stack && ctx.stack !== '100' ? ctx.stack + 'bb' : ''].filter(Boolean);
    if (ctx.position && ctx.villainPosition) bits.push(POSTFLOP_ORDER.indexOf(ctx.position) > POSTFLOP_ORDER.indexOf(ctx.villainPosition) ? 'IP' : 'OOP');
    item.appendChild(el('div', 'hand-meta', bits.join(' · ')));
    item.appendChild(el('div', 'hand-result', '→ ' + h.result));
    if (h.note) item.appendChild(el('div', 'hand-note', h.note));
    const foot = el('div', 'hand-foot');
    foot.appendChild(el('span', 'muted', `${fmtDate(h.at)} · ${h.chartName || 'chart'}`));
    const actions = el('div', 'hand-actions');
    actions.appendChild(button('Open', 'small', () => {
      if (!app.state.charts[h.chartId]) { toast('That chart was deleted.'); return; }
      if (h.chartId !== app.state.activeId) app.switchChart(h.chartId);
      loadIntoPlay(h.ctx, h.path);
      document.querySelector('.tab[data-tab="play"]').click();
    }));
    actions.appendChild(button('Delete', 'small danger', () => {
      app.state.hands = app.state.hands.filter((x) => x.id !== h.id);
      app.save();
      app.render();
    }));
    foot.appendChild(actions);
    item.appendChild(foot);
    list.appendChild(item);
  }
}

export function initHands() {
  $('h-filter').addEventListener('change', render);
  $('h-clear').addEventListener('click', () => {
    const filter = $('h-filter').value;
    askConfirm(filter === 'all' ? 'Delete every saved hand?' : 'Delete all saved hands for this chart?', 'Delete', () => {
      app.state.hands = filter === 'all' ? [] : app.state.hands.filter((h) => h.chartId !== app.state.activeId);
      app.save();
      app.render();
    });
  });
  app.onRender(render);
}
