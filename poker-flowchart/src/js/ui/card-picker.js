// Card picker: tap cards into hero's hand (2) or the board (up to 5).
import { RANKS, parseCards } from '../poker/cards.js';
import { el } from './dom.js';

const SUIT_ROWS = [['s', '♠'], ['h', '♥'], ['d', '♦'], ['c', '♣']];

/**
 * Attach a picker to a container.
 * getCtx() returns { cards, board } strings; setField(field, value) stores a change.
 */
export function createCardPicker(container, getCtx, setField) {
  let target = 'cards';
  const tabs = el('div', 'seg');
  const tHero = el('button', 'seg-btn active', 'Hero cards');
  const tBoard = el('button', 'seg-btn', 'Board');
  [tHero, tBoard].forEach((b) => { b.type = 'button'; tabs.appendChild(b); });
  let api;
  const setTarget = (t) => {
    target = t;
    if (api) api.sync();
    tHero.classList.toggle('active', t === 'cards');
    tBoard.classList.toggle('active', t === 'board');
    tHero.setAttribute('aria-pressed', t === 'cards');
    tBoard.setAttribute('aria-pressed', t === 'board');
  };
  tHero.addEventListener('click', () => setTarget('cards'));
  tBoard.addEventListener('click', () => setTarget('board'));

  const grid = el('div', 'cardpicker');
  for (const [s, sym] of SUIT_ROWS) {
    const row = el('div', 'cp-row');
    for (const r of RANKS.split('').reverse()) {
      const b = el('button', 'cp-card suit-' + s, r + sym);
      b.type = 'button';
      b.dataset.card = r + s;
      b.setAttribute('aria-label', r + ' of ' + { s: 'spades', h: 'hearts', d: 'diamonds', c: 'clubs' }[s]);
      row.appendChild(b);
    }
    grid.appendChild(row);
  }
  container.appendChild(tabs);
  container.appendChild(grid);

  grid.addEventListener('click', (e) => {
    const b = e.target.closest('[data-card]');
    if (!b || b.disabled) return;
    const c = b.dataset.card;
    const ctx = getCtx();
    const hero = parseCards(ctx.cards) || [];
    const board = parseCards(ctx.board) || [];
    if (hero.includes(c)) { setField('cards', hero.filter((x) => x !== c).join(' ')); return; }
    if (board.includes(c)) { setField('board', board.filter((x) => x !== c).join(' ')); return; }
    if (target === 'cards') {
      const next = [...hero, c].slice(-2);
      setField('cards', next.join(' '));
      if (next.length === 2 && board.length === 0) setTarget('board');
    } else {
      if (board.length >= 5) return;
      setField('board', [...board, c].join(' '));
    }
  });

  api = {
    sync() {
      const ctx = getCtx();
      const hero = new Set(parseCards(ctx.cards) || []);
      const board = new Set(parseCards(ctx.board) || []);
      grid.querySelectorAll('.cp-card').forEach((b) => {
        const c = b.dataset.card;
        b.classList.toggle('picked', hero.has(c));
        b.classList.toggle('on-board', board.has(c));
        b.disabled = target === 'board' && board.size >= 5 && !board.has(c) && !hero.has(c);
      });
    },
    setTarget,
  };
  return api;
}

