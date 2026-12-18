// Cards, starting-hand codes and hand-range parsing / formatting.

export const RANKS = '23456789TJQKA';
export const SUITS = 'shdc';
export const SUIT_SYMBOL = { s: '♠', h: '♥', d: '♦', c: '♣' };
export const rv = (r) => RANKS.indexOf(r);

const ANY_WORDS = new Set(['ANY', '*', 'REST', 'OTHER', 'ELSE', 'ALL']);

/** Normalise one card: "10h" / "TH" / "th" → "Th". Returns null if invalid. */
export function normCard(str) {
  const s = String(str || '').trim().replace(/^10/, 'T');
  if (s.length !== 2) return null;
  const r = s[0].toUpperCase(), su = s[1].toLowerCase();
  return rv(r) >= 0 && SUITS.includes(su) ? r + su : null;
}

/** Parse a list of cards ("Ah Kd", "AhKd", "Qs,7h,2c", "10h 9h") into ["Ah","Kd"].
 *  Returns null when anything is malformed or a card repeats. "" → []. */
export function parseCards(str) {
  const s = String(str || '').replace(/10/g, 'T').replace(/[\s,;]+/g, '');
  if (s.length % 2) return null;
  const out = [];
  for (let i = 0; i < s.length; i += 2) {
    const c = normCard(s.slice(i, i + 2));
    if (!c || out.includes(c)) return null;
    out.push(c);
  }
  return out;
}

/** Starting-hand code from cards or shorthand: "Ah Kd" → "AKo", "ahkh" → "AKs", "QQ" → "QQ", "76s" → "76s". */
export function handCode(input) {
  if (!input) return null;
  if (Array.isArray(input)) input = input.join('');
  const s = String(input).replace(/10/g, 'T').replace(/[\s,]/g, '');
  if (s.length === 4) {
    const cards = parseCards(s);
    if (!cards) return null;
    return combine(cards[0][0], cards[1][0], cards[0][1] === cards[1][1]);
  }
  if (s.length === 2 || s.length === 3) {
    const r1 = s[0].toUpperCase(), r2 = s[1].toUpperCase();
    if (rv(r1) < 0 || rv(r2) < 0) return null;
    if (r1 === r2) return s.length === 2 ? r1 + r2 : null;
    const suf = (s[2] || 'o').toLowerCase();
    if (suf !== 's' && suf !== 'o') return null;
    return combine(r1, r2, suf === 's');
  }
  return null;
}

function combine(a, b, suited) {
  if (a === b) return a + b;
  const [hi, lo] = rv(a) > rv(b) ? [a, b] : [b, a];
  return hi + lo + (suited ? 's' : 'o');
}

/** Number of card combinations for a hand code. */
export const combosOf = (code) => (code.length === 2 ? 6 : code[2] === 's' ? 4 : 12);
export const comboCount = (set) => [...set].reduce((n, h) => n + combosOf(h), 0);

/** The 13×13 starting-hand grid: row i / column j, both from A (0) down to 2 (12).
 *  Diagonal = pairs, above it = suited, below it = offsuit. */
export function gridCode(i, j) {
  const a = RANKS[12 - i], b = RANKS[12 - j];
  if (i === j) return a + a;
  return i < j ? a + b + 's' : b + a + 'o';
}
export const ALL_HANDS = [];
for (let i = 0; i < 13; i++) for (let j = 0; j < 13; j++) ALL_HANDS.push(gridCode(i, j));

/** Expand "QQ+, AQs+, KTo-K8o, 76s, AK, any" into { set, any, errors }. */
export function parseRange(str) {
  const set = new Set();
  const errors = [];
  let any = false;
  for (const raw of String(str || '').split(/[,;\s]+/)) {
    if (!raw) continue;
    const t = raw.replace(/10/g, 'T');
    if (ANY_WORDS.has(t.toUpperCase())) { any = true; continue; }
    const up = t.toUpperCase().replace(/([2-9TJQKA])([SO])/g, (m, r, so) => r + so.toLowerCase());
    let m;
    if ((m = up.match(/^([2-9TJQKA])\1(\+?)$/))) {                       // QQ, QQ+
      const lo = rv(m[1]);
      for (let i = lo; i <= (m[2] ? 12 : lo); i++) set.add(RANKS[i] + RANKS[i]);
    } else if ((m = up.match(/^([2-9TJQKA])\1-([2-9TJQKA])\2$/))) {      // TT-77
      const [a, b] = [rv(m[1]), rv(m[2])].sort((x, y) => x - y);
      for (let i = a; i <= b; i++) set.add(RANKS[i] + RANKS[i]);
    } else if ((m = up.match(/^([2-9TJQKA])([2-9TJQKA])([so]?)(\+?)$/)) && m[1] !== m[2]) { // AKs, ATo+, AK
      const hi = Math.max(rv(m[1]), rv(m[2])), lo = Math.min(rv(m[1]), rv(m[2]));
      for (let i = lo; i <= (m[4] ? hi - 1 : lo); i++) addSuits(set, RANKS[hi], RANKS[i], m[3]);
    } else if ((m = up.match(/^([2-9TJQKA])([2-9TJQKA])([so]?)-([2-9TJQKA])([2-9TJQKA])([so]?)$/))
               && m[1] === m[4] && m[3] === m[6]) {                       // A5s-A2s
      const hi = rv(m[1]);
      const [a, b] = [rv(m[2]), rv(m[5])].sort((x, y) => x - y);
      if (b >= hi) { errors.push(raw); continue; }
      for (let i = a; i <= b; i++) addSuits(set, RANKS[hi], RANKS[i], m[3]);
    } else {
      errors.push(raw);
    }
  }
  return { set, any, errors };
}

function addSuits(set, hi, lo, suf) {
  if (suf !== 'o') set.add(hi + lo + 's');
  if (suf !== 's') set.add(hi + lo + 'o');
}

/** Turn a set of hand codes back into the shortest usual notation ("TT+, AJs+, KQ"). */
export function rangeToString(set, any = false) {
  if (any) return 'any';
  const parts = [];
  // Pairs
  for (let i = 12; i >= 0;) {
    if (!set.has(RANKS[i] + RANKS[i])) { i--; continue; }
    let j = i;
    while (j > 0 && set.has(RANKS[j - 1] + RANKS[j - 1])) j--;
    const top = RANKS[i] + RANKS[i], bot = RANKS[j] + RANKS[j];
    parts.push(i === 12 && j < 12 ? bot + '+' : i === j ? top : `${top}-${bot}`);
    i = j - 1;
  }
  // Non-pairs, grouped by high card; suited and offsuit merged when identical.
  const runsFor = (h, suf) => {
    const out = [];
    for (let k = h - 1; k >= 0;) {
      if (!set.has(RANKS[h] + RANKS[k] + suf)) { k--; continue; }
      let m = k;
      while (m > 0 && set.has(RANKS[h] + RANKS[m - 1] + suf)) m--;
      out.push([k, m]);
      k = m - 1;
    }
    return out;
  };
  const emit = (h, runs, suf) => {
    const H = RANKS[h];
    for (const [top, bot] of runs) {
      if (top === h - 1 && bot < top) parts.push(H + RANKS[bot] + suf + '+');
      else if (top === bot) parts.push(H + RANKS[top] + suf);
      else parts.push(`${H}${RANKS[top]}${suf}-${H}${RANKS[bot]}${suf}`);
    }
  };
  for (let h = 12; h >= 1; h--) {
    const s = runsFor(h, 's'), o = runsFor(h, 'o');
    if (s.length && JSON.stringify(s) === JSON.stringify(o)) emit(h, s, '');
    else { emit(h, s, 's'); emit(h, o, 'o'); }
  }
  return parts.join(', ');
}

/** A shuffled 52-card deck minus the given dead cards. */
export function deck(dead = [], rnd = Math.random) {
  const d = [];
  for (const r of RANKS) for (const s of SUITS) if (!dead.includes(r + s)) d.push(r + s);
  for (let i = d.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [d[i], d[j]] = [d[j], d[i]];
  }
  return d;
}
