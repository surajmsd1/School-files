// Board textures and hero's made hand / draws.
import { rv } from './cards.js';

export const STREETS = ['Preflop', 'Flop', 'Turn', 'River'];

/** Street from the number of board cards (0, 3, 4, 5). null for anything else. */
export function streetOf(board) {
  return { 0: 'Preflop', 3: 'Flop', 4: 'Turn', 5: 'River' }[board.length] || null;
}

export const BOARD_TAGS = [
  'Dry', 'Wet', 'Paired', 'Unpaired', 'Rainbow', 'Two-tone', 'Monotone', 'Flush possible',
  'Straight possible', 'Connected', 'A-high', 'K-high', 'Q-high', 'J-high', 'T-high', 'Low', 'Broadway-heavy',
];

/** Rank values with the ace also counted low (−1) for wheel straights. */
function straightVals(vals) {
  const s = new Set(vals);
  if (s.has(12)) s.add(-1);
  return s;
}

/** Highest straight (top-card value, 3 for a wheel) among the ranks, or -99 if none. */
export function bestStraight(vals) {
  const s = straightVals(vals);
  for (let top = 12; top >= 3; top--) {
    let ok = true;
    for (let k = 0; k < 5; k++) if (!s.has(top - k)) { ok = false; break; }
    if (ok) return top;
  }
  return -99;
}

/** Texture tags for a board of 3–5 cards (e.g. ["Qs","7h","2c"]). */
export function boardTags(board) {
  if (board.length < 3) return [];
  const vals = board.map((c) => rv(c[0]));
  const distinct = [...new Set(vals)].sort((a, b) => b - a);
  const suitCount = {};
  board.forEach((c) => { suitCount[c[1]] = (suitCount[c[1]] || 0) + 1; });
  const maxSuit = Math.max(...Object.values(suitCount));
  const tags = [];

  const paired = distinct.length < vals.length;
  tags.push(paired ? 'Paired' : 'Unpaired');

  if (maxSuit === board.length) tags.push('Monotone');
  if (maxSuit >= 3) tags.push('Flush possible');
  else if (maxSuit === 2) tags.push('Two-tone');
  else tags.push('Rainbow');

  // 3 distinct ranks inside any 5-rank window → a straight is possible
  const sv = [...straightVals(distinct)];
  let straightPossible = false;
  for (let low = -1; low <= 8; low++) {
    if (sv.filter((v) => v >= low && v <= low + 4).length >= 3) { straightPossible = true; break; }
  }
  // any two ranks close enough to give straight draws
  let connected = false;
  for (let i = 0; i < sv.length; i++) for (let j = i + 1; j < sv.length; j++) {
    const d = Math.abs(sv[i] - sv[j]);
    if (d > 0 && d <= 3) connected = true;
  }
  if (straightPossible) tags.push('Straight possible');
  if (connected) tags.push('Connected');

  const wet = maxSuit >= 3 || straightPossible || (maxSuit === 2 && connected);
  tags.push(wet ? 'Wet' : 'Dry');

  const top = distinct[0];
  tags.push(top === 12 ? 'A-high' : top === 11 ? 'K-high' : top === 10 ? 'Q-high' : top === 9 ? 'J-high' : top === 8 ? 'T-high' : 'Low');
  if (vals.filter((v) => v >= 8).length >= 2) tags.push('Broadway-heavy');
  return tags;
}

/* ---------------- Hero's hand ---------------- */

// Strongest first. The first one that applies is the "primary" category.
export const MADE_CATEGORIES = [
  'Straight flush', 'Quads', 'Full house', 'Flush', 'Straight', 'Set', 'Trips', 'Two pair',
  'Overpair', 'Top pair', 'Middle pair', 'Underpair', 'Bottom pair', 'Ace high', 'No pair',
];
export const DRAW_TAGS = ['Combo draw', 'Nut flush draw', 'Flush draw', 'OESD', 'Gutshot', 'Overcards', 'TPTK'];
export const MADE_ALIASES = {
  'Set+': ['Straight flush', 'Quads', 'Full house', 'Flush', 'Straight', 'Set', 'Trips'],
  'Two pair+': ['Straight flush', 'Quads', 'Full house', 'Flush', 'Straight', 'Set', 'Trips', 'Two pair'],
  'Top pair+': ['Straight flush', 'Quads', 'Full house', 'Flush', 'Straight', 'Set', 'Trips', 'Two pair', 'Overpair', 'Top pair'],
  'Any pair': ['Straight flush', 'Quads', 'Full house', 'Flush', 'Straight', 'Set', 'Trips', 'Two pair',
    'Overpair', 'Top pair', 'Middle pair', 'Underpair', 'Bottom pair'],
  'Weak pair': ['Middle pair', 'Underpair', 'Bottom pair'],
  'Any draw': ['Combo draw', 'Flush draw', 'OESD', 'Gutshot'],
  'Strong draw': ['Combo draw', 'Nut flush draw', 'Flush draw', 'OESD'],
};
export const MADE_TAGS = [...MADE_CATEGORIES, ...DRAW_TAGS, ...Object.keys(MADE_ALIASES), 'Air'];

/**
 * Describe hero's hand on the board.
 * hole: ["Ah","Kd"], board: 3–5 cards. Returns { primary, tags } or null if not evaluable.
 * Only counts hands hero's hole cards actually help make (a straight on the board doesn't count).
 */
export function madeHand(hole, board) {
  if (!hole || hole.length !== 2 || !board || board.length < 3) return null;
  const H = hole.map((c) => ({ v: rv(c[0]), s: c[1] }));
  const B = board.map((c) => ({ v: rv(c[0]), s: c[1] }));
  const all = [...H, ...B];
  const count = (cards) => cards.reduce((m, c) => { m[c.v] = (m[c.v] || 0) + 1; return m; }, {});
  const ac = count(all), bc = count(B);
  const [h1, h2] = H.map((c) => c.v);
  const boardDistinct = [...new Set(B.map((c) => c.v))].sort((a, b) => b - a);
  const boardTop = boardDistinct[0];
  const flags = new Set();

  // Flush / straight flush
  const suitCards = (cards, s) => cards.filter((c) => c.s === s);
  let flushSuit = null;
  for (const s of 'shdc') if (suitCards(all, s).length >= 5) flushSuit = s;
  const heroFlush = flushSuit && H.some((c) => c.s === flushSuit);
  let heroSF = false;
  if (heroFlush) {
    const sfAll = bestStraight(suitCards(all, flushSuit).map((c) => c.v));
    const sfBoard = bestStraight(suitCards(B, flushSuit).map((c) => c.v));
    heroSF = sfAll > sfBoard;
  }
  const heroStraight = bestStraight(all.map((c) => c.v)) > bestStraight(B.map((c) => c.v));

  const isFH = (cnt) => {
    const trips = Object.keys(cnt).filter((v) => cnt[v] >= 3);
    if (!trips.length) return false;
    return Object.keys(cnt).some((v) => cnt[v] >= 2 && !(trips.length === 1 && v === trips[0])) || trips.length > 1;
  };
  const quads = [h1, h2].some((v) => ac[v] === 4);
  const fullHouse = isFH(ac) && !isFH(bc) && [h1, h2].some((v) => ac[v] >= 2);

  let primary;
  if (heroSF) primary = 'Straight flush';
  else if (quads) primary = 'Quads';
  else if (fullHouse) primary = 'Full house';
  else if (heroFlush) primary = 'Flush';
  else if (heroStraight) primary = 'Straight';
  else if (h1 === h2 && bc[h1] === 1) primary = 'Set';
  else if (h1 !== h2 && (bc[h1] === 2 || bc[h2] === 2)) primary = 'Trips';
  else if (h1 !== h2 && bc[h1] && bc[h2]) primary = 'Two pair';
  else if (h1 === h2) primary = h1 > boardTop ? 'Overpair' : 'Underpair';
  else {
    const paired = [h1, h2].filter((v) => bc[v]);
    if (paired.length) {
      const v = paired[0];
      const idx = boardDistinct.indexOf(v);
      primary = idx === 0 ? 'Top pair' : idx === 1 && boardDistinct.length > 2 ? 'Middle pair' : 'Bottom pair';
      if (idx === 0) {
        const kicker = v === h1 ? h2 : h1;
        const bestKicker = [12, 11, 10, 9].find((k) => k !== v && !bc[k]);
        if (kicker === bestKicker) flags.add('TPTK');
      }
    } else {
      primary = Math.max(h1, h2) === 12 ? 'Ace high' : 'No pair';
    }
  }
  if (h1 !== h2 && Math.min(h1, h2) > boardTop) flags.add('Overcards');

  // Draws (not on the river, and only if not already made)
  if (board.length < 5) {
    const strongMade = MADE_CATEGORIES.indexOf(primary) <= MADE_CATEGORIES.indexOf('Flush');
    let fd = false;
    if (!strongMade) {
      for (const s of 'shdc') {
        const n = suitCards(all, s).length;
        const mine = H.filter((c) => c.s === s);
        if (n === 4 && mine.length) {
          fd = true;
          flags.add('Flush draw');
          const used = new Set(suitCards(all, s).map((c) => c.v));
          let nut = 12;
          while (used.has(nut) && !mine.some((c) => c.v === nut)) nut--;
          if (mine.some((c) => c.v === nut)) flags.add('Nut flush draw');
        }
      }
    }
    let sd = false;
    if (!heroStraight && MADE_CATEGORIES.indexOf(primary) > MADE_CATEGORIES.indexOf('Straight')) {
      const allVals = all.map((c) => c.v), boardVals = B.map((c) => c.v);
      let outs = 0;
      for (let x = 0; x <= 12; x++) {
        if (bestStraight([...allVals, x]) > bestStraight([...boardVals, x]) && bestStraight([...allVals, x]) > -99) outs++;
      }
      if (outs >= 2) { flags.add('OESD'); sd = true; } else if (outs === 1) { flags.add('Gutshot'); sd = true; }
    }
    if (fd && sd) flags.add('Combo draw');
  }

  const tags = new Set([primary, ...flags]);
  for (const [alias, members] of Object.entries(MADE_ALIASES)) {
    if (members.some((m) => tags.has(m))) tags.add(alias);
  }
  if ((primary === 'No pair' || primary === 'Ace high') && !tags.has('Any draw')) tags.add('Air');
  return { primary, tags: [...tags] };
}
