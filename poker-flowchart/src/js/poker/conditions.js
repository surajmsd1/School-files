// Branch conditions: what they mean, how they're labelled, and whether a hand matches them.
import { parseCards, handCode, parseRange } from './cards.js';
import { streetOf, boardTags, madeHand, BOARD_TAGS, MADE_TAGS, STREETS } from './board.js';

export const POSITIONS = ['UTG', 'UTG+1', 'MP', 'LJ', 'HJ', 'CO', 'BTN', 'SB', 'BB'];
export const POSITION_NAMES = {
  'UTG': 'Under the Gun', 'UTG+1': 'Under the Gun +1', 'MP': 'Middle Position', 'LJ': 'Lojack',
  'HJ': 'Hijack', 'CO': 'Cutoff', 'BTN': 'Button', 'SB': 'Small Blind', 'BB': 'Big Blind',
};
export const POSITION_GROUPS = {
  'Early': ['UTG', 'UTG+1'], 'Middle': ['MP', 'LJ', 'HJ'], 'Late': ['CO', 'BTN'], 'Blinds': ['SB', 'BB'],
};
// Postflop acting order: first to act → last to act.
export const POSTFLOP_ORDER = ['SB', 'BB', 'UTG', 'UTG+1', 'MP', 'LJ', 'HJ', 'CO', 'BTN'];

export const VILLAINS = ['Nit', 'Rock', 'TAG', 'LAG', 'Calling Station', 'Maniac', 'Fish', 'Unknown'];
export const VILLAIN_NAMES = {
  'Nit': 'Nit (very tight, passive)', 'Rock': 'Rock (tight, only plays monsters)',
  'TAG': 'Tight-Aggressive', 'LAG': 'Loose-Aggressive',
  'Calling Station': 'Calling Station (calls too much)', 'Maniac': 'Maniac (bets/raises everything)',
  'Fish': 'Fish (loose-passive recreational)', 'Unknown': 'Unknown / no reads',
};
export const VILLAIN_GROUPS = {
  'Tight': ['Nit', 'Rock', 'TAG'], 'Loose': ['LAG', 'Maniac', 'Calling Station', 'Fish'],
  'Aggressive': ['TAG', 'LAG', 'Maniac'], 'Passive': ['Nit', 'Rock', 'Calling Station', 'Fish'],
};

export const ACTIONS = ['Folds to Hero', 'Limp', 'Open raise', 'Call', '3-Bet', '4-Bet', 'All-in',
  'Check', 'Bet small', 'Bet large', 'Check-raise', 'Raise', 'Fold'];

export const HAND_GROUPS = [
  { label: 'Premium', range: 'QQ+, AKs, AKo' },
  { label: 'Strong', range: 'JJ-TT, AQs-AJs, KQs, AQo' },
  { label: 'Medium pairs', range: '99-66' },
  { label: 'Broadways', range: 'ATs, KJs-KTs, QJs-QTs, JTs, AJo-ATo, KQo-KJo' },
  { label: 'Suited connectors / Axs', range: 'T9s, 98s, 87s, 76s, 65s, 54s, A9s-A2s' },
  { label: 'Small pairs', range: '55-22' },
  { label: 'Everything else', range: 'any' },
];

export const COND_TYPES = {
  none: 'None (start of chart)',
  position: 'Hero position',
  villain: 'Villain playstyle',
  relpos: 'In / out of position',
  stack: 'Effective stack (bb)',
  cards: 'Hero hole cards',
  street: 'Street',
  board: 'Board texture',
  made: 'Hero made hand / draw',
  action: 'Action',
  custom: 'Custom (manual choice)',
};
export const KINDS = { situation: 'Situation', decision: 'Decision', action: 'Action (recommendation)', note: 'Note' };

/** Condition types the app can check by itself from the hand details. */
export const AUTO_TYPES = new Set(['position', 'villain', 'relpos', 'stack', 'cards', 'street', 'board', 'made']);

export const COND_ICON = {
  position: '📍', villain: '👤', relpos: '↔', stack: '💰', cards: '🂠', street: '🃏',
  board: '▦', made: '★', action: '▶', custom: '•',
};

export const COND_HELP = {
  position: 'Positions, comma-separated: "CO, BTN". Groups: Early, Middle, Late, Blinds. "any" = fallback.',
  villain: 'Playstyles, comma-separated: "LAG, Maniac". Groups: Tight, Loose, Aggressive, Passive.',
  relpos: '"IP" (hero acts last after the flop) or "OOP".',
  stack: 'Effective stack in big blinds: "<20", "20-40", ">40", "100".',
  cards: 'Hand range: QQ+, TT-77, AQs+, ATo+, A5s-A2s, KQ. "any" = everything else. Tap "Edit in grid" to pick hands.',
  street: 'Preflop, Flop, Turn or River (comma-separated).',
  board: 'Texture tags. Comma = any of, "&" = all of: "A-high & Dry, Paired".',
  made: 'Hero\'s hand on this board: "Top pair+", "Flush draw & Overcards", "Air". Comma = any of, "&" = all of.',
  action: 'What just happened, e.g. "Villain 3-bets". You pick this branch yourself while playing.',
  custom: 'Any label. You pick this branch yourself while playing.',
};

export function suggestionsFor(type) {
  switch (type) {
    case 'position': return [...POSITIONS.map((p) => [p, POSITION_NAMES[p]]), ...Object.keys(POSITION_GROUPS).map((g) => [g, POSITION_GROUPS[g].join(', ')])];
    case 'villain': return [...VILLAINS.map((v) => [v, VILLAIN_NAMES[v]]), ...Object.keys(VILLAIN_GROUPS).map((g) => [g, VILLAIN_GROUPS[g].join(', ')])];
    case 'relpos': return [['IP', 'In position'], ['OOP', 'Out of position']];
    case 'stack': return [['<15', 'Push/fold'], ['15-40', 'Short'], ['40-80', 'Medium'], ['>80', 'Deep']];
    case 'cards': return HAND_GROUPS.map((g) => [g.range, g.label]);
    case 'street': return STREETS.map((s) => [s, '']);
    case 'board': return BOARD_TAGS.map((t) => [t, '']);
    case 'made': return MADE_TAGS.map((t) => [t, '']);
    case 'action': return ACTIONS.map((a) => [a, '']);
    default: return [];
  }
}

const lc = (s) => String(s).trim().toLowerCase();

/** "a & b, c" → [["a","b"],["c"]] (lower-case). */
export function splitClauses(value) {
  return String(value || '').split(/[,/|]+/).map((item) => item.split('&').map(lc).filter(Boolean)).filter((x) => x.length);
}
const isAny = (clauses) => clauses.some((c) => c.length === 1 && c[0] === 'any');

function matchTags(value, tags) {
  const clauses = splitClauses(value);
  if (isAny(clauses)) return true;
  const have = new Set(tags.map(lc));
  return clauses.some((clause) => clause.every((t) => have.has(t)));
}

function expandGroup(groups, v) {
  const key = Object.keys(groups).find((g) => lc(g) === v);
  return key ? groups[key].map(lc) : [v];
}

/** Parse "<20", "<=20", "20-40", ">40", "40+", "100" and test a stack size. */
export function stackMatches(item, stack) {
  const s = item.replace(/bb$/i, '').replace(/\s+/g, '');
  let m;
  if ((m = s.match(/^(<=?|>=?)(\d+(?:\.\d+)?)$/))) {
    const n = +m[2];
    return { '<': stack < n, '<=': stack <= n, '>': stack > n, '>=': stack >= n }[m[1]];
  }
  if ((m = s.match(/^(\d+(?:\.\d+)?)\+$/))) return stack >= +m[1];
  if ((m = s.match(/^(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)$/))) return stack >= +m[1] && stack <= +m[2];
  if ((m = s.match(/^(\d+(?:\.\d+)?)$/))) return stack === +m[1];
  return null; // unreadable
}

/** Derived facts about the hand used for matching and display. */
export function handFacts(ctx) {
  const hole = parseCards(ctx.cards);
  const board = parseCards(ctx.board) || [];
  const validHole = hole && hole.length === 2 ? hole : null;
  const boardOk = board && (board.length === 0 || board.length >= 3) && board.length <= 5 &&
    !(validHole && board.some((c) => validHole.includes(c)));
  return {
    hole: validHole,
    code: validHole ? handCode(validHole) : null,
    board: boardOk ? board : null,
    street: boardOk ? streetOf(board) : null,
    boardTags: boardOk && board.length >= 3 ? boardTags(board) : null,
    made: boardOk && validHole && board.length >= 3 ? madeHand(validHole, board) : null,
  };
}

/** Does a branch condition match the hand? true / false, or null when it can't be decided. */
export function conditionMatches(cond, ctx, facts = handFacts(ctx)) {
  if (!cond || !cond.type || cond.type === 'none') return null;
  const value = (cond.value || '').trim();
  if (!value) return null;
  const clauses = splitClauses(value);
  switch (cond.type) {
    case 'position': {
      if (!ctx.position) return null;
      const me = lc(ctx.position);
      return clauses.some((c) => c.every((v) => v === 'any' || expandGroup(POSITION_GROUPS, v).includes(me)));
    }
    case 'villain': {
      if (!ctx.villain) return null;
      const me = lc(ctx.villain);
      return clauses.some((c) => c.every((v) => v === 'any' || expandGroup(VILLAIN_GROUPS, v).includes(me)));
    }
    case 'relpos': {
      let ip;
      if (ctx.relpos === 'IP' || ctx.relpos === 'OOP') ip = ctx.relpos === 'IP'; // answered directly
      else if (!ctx.position || !ctx.villainPosition || ctx.position === ctx.villainPosition) return null;
      else ip = POSTFLOP_ORDER.indexOf(ctx.position) > POSTFLOP_ORDER.indexOf(ctx.villainPosition);
      const mine = ip ? ['ip', 'in position'] : ['oop', 'out of position'];
      return clauses.some((c) => c.every((v) => v === 'any' || mine.includes(v)));
    }
    case 'stack': {
      const st = parseFloat(ctx.stack);
      if (!isFinite(st)) return null;
      return clauses.some((c) => c.every((v) => v === 'any' || stackMatches(v, st) === true));
    }
    case 'cards': {
      if (!facts.code) return null;
      const r = parseRange(value);
      return r.any || r.set.has(facts.code);
    }
    case 'street':
      if (!facts.street) return null;
      return matchTags(value, [facts.street]);
    case 'board':
      if (!facts.boardTags) return null;
      return matchTags(value, facts.boardTags);
    case 'made':
      if (!facts.made) return null;
      return matchTags(value, facts.made.tags);
    default:
      return null;
  }
}

/** Problems with a condition value, for the editor ("unknown tag: Foo"). */
export function conditionProblems(cond) {
  const v = (cond.value || '').trim();
  if (!v || !AUTO_TYPES.has(cond.type)) return [];
  if (cond.type === 'cards') return parseRange(v).errors.map((e) => `Can't read "${e}"`);
  const known = {
    position: [...POSITIONS, ...Object.keys(POSITION_GROUPS)],
    villain: [...VILLAINS, ...Object.keys(VILLAIN_GROUPS)],
    relpos: ['IP', 'OOP', 'In position', 'Out of position'],
    street: STREETS, board: BOARD_TAGS, made: MADE_TAGS,
  }[cond.type];
  const out = [];
  for (const clause of splitClauses(v)) for (const t of clause) {
    if (t === 'any') continue;
    if (cond.type === 'stack') { if (stackMatches(t, 0) === null) out.push(`Can't read "${t}"`); continue; }
    if (!known.some((k) => lc(k) === t)) out.push(`Unknown: "${t}"`);
  }
  return out;
}

/** Short label shown on the chart line, e.g. "📍 CO, BTN". */
export function conditionLabel(c) {
  if (!c || c.type === 'none' || !c.value) return '';
  const v = c.value.trim();
  const icon = COND_ICON[c.type] ? COND_ICON[c.type] + ' ' : '';
  if (/^any$/i.test(v)) return icon + (c.type === 'cards' ? 'Any other hand' : 'Anything else');
  if (c.type === 'cards') {
    const g = HAND_GROUPS.find((h) => h.range === v);
    if (g) return icon + g.label;
  }
  if (c.type === 'stack') return icon + v + (/\d$/.test(v) ? 'bb' : '');
  return icon + v;
}
