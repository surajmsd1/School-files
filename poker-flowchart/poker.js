/* Poker domain logic: positions, villain types, hand parsing, range matching
 * and the sample flowchart. No DOM code here so it can be unit-tested in Node. */
(function (root) {
  'use strict';

  const POSITIONS = ['UTG', 'UTG+1', 'MP', 'LJ', 'HJ', 'CO', 'BTN', 'SB', 'BB'];
  const POSITION_NAMES = {
    'UTG': 'Under the Gun', 'UTG+1': 'Under the Gun +1', 'MP': 'Middle Position',
    'LJ': 'Lojack', 'HJ': 'Hijack', 'CO': 'Cutoff', 'BTN': 'Button',
    'SB': 'Small Blind', 'BB': 'Big Blind',
  };
  const VILLAINS = ['Nit', 'Rock', 'TAG', 'LAG', 'Calling Station', 'Maniac', 'Fish', 'Unknown'];
  const VILLAIN_NAMES = {
    'Nit': 'Nit (very tight, passive)', 'Rock': 'Rock (tight, only plays monsters)',
    'TAG': 'Tight-Aggressive', 'LAG': 'Loose-Aggressive',
    'Calling Station': 'Calling Station (calls too much)', 'Maniac': 'Maniac (bets/raises everything)',
    'Fish': 'Fish (loose-passive recreational)', 'Unknown': 'Unknown / no reads',
  };
  const ACTIONS = ['Folds to Hero', 'Limp', 'Open raise', 'Call', '3-Bet', '4-Bet', 'All-in',
    'Check', 'Bet small', 'Bet large', 'Check-raise', 'Fold'];
  const STREETS = ['Preflop', 'Flop', 'Turn', 'River'];

  const HAND_GROUPS = [
    { label: 'Premium', range: 'QQ+, AKs, AKo' },
    { label: 'Strong', range: 'JJ-TT, AQs-AJs, KQs, AQo' },
    { label: 'Medium pairs', range: '99-66' },
    { label: 'Broadways', range: 'ATs, KJs-KTs, QJs-QTs, JTs, AJo-ATo, KQo-KJo' },
    { label: 'Suited connectors / Axs', range: 'T9s, 98s, 87s, 76s, 65s, 54s, A9s-A2s' },
    { label: 'Small pairs', range: '55-22' },
    { label: 'Everything else', range: 'any' },
  ];

  const COND_TYPES = {
    none: 'None (root)', position: 'Hero position', villain: 'Villain playstyle',
    cards: 'Hero hole cards', action: 'Action', street: 'Street / board', custom: 'Custom',
  };
  const KINDS = { situation: 'Situation', decision: 'Decision', action: 'Action (recommendation)', note: 'Note' };

  const RANKS = '23456789TJQKA';
  const rv = (r) => RANKS.indexOf(r);
  const ANY_WORDS = new Set(['ANY', '*', 'REST', 'OTHER', 'ELSE', 'ALL']);

  /** Normalise "Ah Kd", "ahkd", "10h 10c", "AKs", "aa" → canonical code ("AKo", "TT", "AKs").
   *  Returns null if it can't be parsed. */
  function handCode(input) {
    if (!input) return null;
    let s = String(input).replace(/10/g, 'T').replace(/[\s,]/g, '');
    if (s.length === 4) {
      const r1 = s[0].toUpperCase(), s1 = s[1].toLowerCase();
      const r2 = s[2].toUpperCase(), s2 = s[3].toLowerCase();
      if (rv(r1) < 0 || rv(r2) < 0 || !'shdc'.includes(s1) || !'shdc'.includes(s2)) return null;
      if (r1 === r2 && s1 === s2) return null; // same card twice
      return combine(r1, r2, s1 === s2);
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

  /** Expand a range string like "QQ+, AQs+, KTo-K8o, 76s, AK" into a Set of hand codes.
   *  The special word "any" yields { any: true }. Unparseable tokens are reported in .errors. */
  function parseRange(str) {
    const set = new Set();
    const errors = [];
    let any = false;
    for (const raw of String(str || '').split(/[,;\s]+/)) {
      if (!raw) continue;
      const t = raw.replace(/10/g, 'T');
      if (ANY_WORDS.has(t.toUpperCase())) { any = true; continue; }
      // Uppercase ranks, lowercase the suited/offsuit marker: "aks" → "AKs".
      const up = t.toUpperCase().replace(/([2-9TJQKA])([SO])/g, (m, r, so) => r + so.toLowerCase());
      let m;
      if ((m = up.match(/^([2-9TJQKA])\1(\+?)$/))) {               // QQ, QQ+
        const lo = rv(m[1]);
        const hi = m[2] ? 12 : lo;
        for (let i = lo; i <= hi; i++) set.add(RANKS[i] + RANKS[i]);
      } else if ((m = up.match(/^([2-9TJQKA])\1-([2-9TJQKA])\2$/))) { // TT-77
        const [a, b] = [rv(m[1]), rv(m[2])].sort((x, y) => x - y);
        for (let i = a; i <= b; i++) set.add(RANKS[i] + RANKS[i]);
      } else if ((m = up.match(/^([2-9TJQKA])([2-9TJQKA])([so]?)(\+?)$/)) && m[1] !== m[2]) { // AKs, ATo+, AK
        const hi = Math.max(rv(m[1]), rv(m[2])), lo = Math.min(rv(m[1]), rv(m[2]));
        const top = m[4] ? hi - 1 : lo;
        for (let i = lo; i <= top; i++) addSuits(set, RANKS[hi], RANKS[i], m[3]);
      } else if ((m = up.match(/^([2-9TJQKA])([2-9TJQKA])([so]?)-([2-9TJQKA])([2-9TJQKA])([so]?)$/))
                 && m[1] === m[4] && m[3] === m[6]) {             // A5s-A2s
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

  function splitList(v) {
    return String(v || '').split(/[,/|]+/).map((x) => x.trim().toLowerCase()).filter(Boolean);
  }

  /** Does a node's branch condition match the hand context?
   *  Returns true / false, or null when it can't be decided automatically. */
  function conditionMatches(cond, ctx) {
    if (!cond || !cond.type || cond.type === 'none') return null;
    const value = (cond.value || '').trim();
    if (!value) return null;
    switch (cond.type) {
      case 'position':
        if (!ctx.position) return null;
        return splitList(value).some((v) => v === 'any' || v === ctx.position.toLowerCase());
      case 'villain':
        if (!ctx.villain) return null;
        return splitList(value).some((v) => v === 'any' || v === ctx.villain.toLowerCase());
      case 'cards': {
        const code = handCode(ctx.cards);
        if (!code) return null;
        const r = parseRange(value);
        return r.any || r.set.has(code);
      }
      default:
        return null;
    }
  }

  /* ---------------- Sample chart ---------------- */
  function sampleChart() {
    let n = 0;
    const nodes = {};
    const make = (parent, title, kind, cond, rec, notes) => {
      const id = 'n' + (++n);
      nodes[id] = {
        id, parent: parent || null, title, kind,
        condition: cond || { type: 'none', value: '' },
        recommendation: rec || '', notes: notes || '', children: [], collapsed: false,
      };
      if (parent) nodes[parent].children.push(id);
      return id;
    };
    const P = (v) => ({ type: 'position', value: v });
    const V = (v) => ({ type: 'villain', value: v });
    const C = (v) => ({ type: 'cards', value: v });
    const A = (v) => ({ type: 'action', value: v });

    const root = make(null, 'Preflop: new hand (6-max, 100bb)', 'situation', null, '',
      'Start here. Pick the branch that matches what happened before the action got to you.');

    // ---- Folded to hero ----
    const unopened = make(root, 'Action folds to Hero', 'decision', A('Folds to Hero'), '',
      'Nobody has entered the pot. Your position decides how wide you open.');

    const utg = make(unopened, 'Hero in UTG', 'decision', P('UTG, UTG+1'), '', 'Tightest opening range — 5 players act after you.');
    make(utg, 'Open', 'action', C('77+, ATs+, KQs, AJo+'), 'Raise to 2.5bb');
    make(utg, 'Fold', 'action', C('any'), 'Fold');

    const hj = make(unopened, 'Hero in Hijack', 'decision', P('MP, LJ, HJ'), '', '');
    make(hj, 'Open', 'action', C('55+, A9s+, A5s-A4s, KTs+, QTs+, JTs, T9s, AJo+, KQo'), 'Raise to 2.5bb');
    make(hj, 'Fold', 'action', C('any'), 'Fold');

    const co = make(unopened, 'Hero in Cutoff', 'decision', P('CO'), '', 'Widen up — only the BTN and blinds remain.');
    const coOpen = make(co, 'Openable hand', 'decision', C('22+, A2s+, K8s+, Q9s+, J9s+, T8s+, 97s+, 87s, 76s, 65s, ATo+, KJo+, QJo'), '',
      'Adjust to who is on the button / in the blinds.');
    make(coOpen, 'Nits behind', 'action', V('Nit, Rock'), 'Raise to 2.2bb (steal wider)', 'Tight blinds over-fold — exploit with more steals.');
    make(coOpen, 'Maniac behind', 'action', V('Maniac, LAG'), 'Raise to 2.5bb, tighten bluffs',
      'Expect 3-bets. Drop the weakest offsuit opens and be ready to 4-bet value.');
    make(coOpen, 'Anyone else', 'action', V('any'), 'Raise to 2.5bb');
    make(co, 'Fold', 'action', C('any'), 'Fold');

    const btn = make(unopened, 'Hero on the Button', 'decision', P('BTN'), '', 'Widest opening range — you have position on everyone.');
    const btnV = make(btn, 'Who is in the blinds?', 'decision', C('22+, A2s+, K2s+, Q5s+, J7s+, T7s+, 96s+, 85s+, 75s+, 64s+, 54s, A2o+, K8o+, Q9o+, J9o+, T9o'), '', '');
    make(btnV, 'Nit / Rock in blinds', 'action', V('Nit, Rock'), 'Raise to 2bb with your whole range', 'Steal relentlessly; fold to their 3-bets unless strong.');
    make(btnV, 'Calling Station in blinds', 'action', V('Calling Station, Fish'), 'Raise to 3bb, value-heavy',
      'They call too much: size up with value hands, cut pure bluffs and trashy offsuit hands.');
    make(btnV, 'Maniac / LAG in blinds', 'action', V('Maniac, LAG'), 'Raise to 2.5bb; 4-bet QQ+/AK for value',
      'Don\'t fold too much to 3-bets; call 3-bets in position with strong broadways and pairs.');
    make(btnV, 'Unknown / TAG', 'action', V('any'), 'Raise to 2.5bb');
    make(btn, 'Fold', 'action', C('any'), 'Fold');

    const sb = make(unopened, 'Hero in Small Blind', 'decision', P('SB'), '', 'Out of position vs the BB postflop.');
    make(sb, 'Raise', 'action', C('22+, A2s+, K5s+, Q8s+, J8s+, T8s+, 97s+, 86s+, 76s, 65s, A8o+, KTo+, QJo'), 'Raise to 3bb');
    make(sb, 'Fold', 'action', C('any'), 'Fold');

    // ---- Facing an open raise ----
    const facing = make(root, 'Villain opens, action on Hero', 'decision', A('Open raise'), '',
      'Someone has raised before you. Branch on who they are, then your hand.');
    const vsNit = make(facing, 'Raiser is a Nit', 'decision', V('Nit, Rock'), '', 'Their range is strong — respect it.');
    make(vsNit, '3-bet for value', 'action', C('KK+, AKs'), '3-bet to 3x');
    make(vsNit, 'Set-mine / call', 'action', C('QQ-22, AQs, AKo'), 'Call (in position) — fold OOP with small pairs');
    make(vsNit, 'Fold', 'action', C('any'), 'Fold');

    const vsStation = make(facing, 'Raiser is a Calling Station', 'decision', V('Calling Station, Fish'), '', 'Bluffing is useless; value-bet thin.');
    make(vsStation, '3-bet for value', 'action', C('TT+, AQs+, AQo+, KQs'), '3-bet big (4x)', 'They call 3-bets wide — make it bigger.');
    make(vsStation, 'Call', 'action', C('99-22, AJs-ATs, KJs, QJs, JTs, T9s, 98s'), 'Call');
    make(vsStation, 'Fold', 'action', C('any'), 'Fold');

    const vsManiac = make(facing, 'Raiser is a Maniac / LAG', 'decision', V('Maniac, LAG'), '', 'Their range is wide — widen value.');
    const vmVal = make(vsManiac, '3-bet / get it in', 'decision', C('99+, AJs+, KQs, AJo+'), '3-bet to 3x', '');
    make(vmVal, 'Villain 4-bets', 'action', A('4-Bet'), 'Jam with TT+, AQ+', 'Maniacs 4-bet light — do not over-fold.');
    make(vmVal, 'Villain calls', 'note', A('Call'), 'Go to postflop plan', 'C-bet for value; check-call bluff catchers.');
    make(vsManiac, 'Call and trap', 'action', C('88-22, ATs-A2s, KTs+, QTs+, JTs, T9s, 98s, 87s'), 'Call');
    make(vsManiac, 'Fold', 'action', C('any'), 'Fold');

    const vsDefault = make(facing, 'Raiser is TAG / unknown', 'decision', V('any'), '', 'Play a standard range.');
    make(vsDefault, '3-bet', 'action', C('QQ+, AKs, AKo, A5s'), '3-bet to 3x');
    make(vsDefault, 'Call', 'action', C('JJ-22, AQs-ATs, KJs+, QJs, JTs, T9s, AQo'), 'Call in position');
    make(vsDefault, 'Fold', 'action', C('any'), 'Fold');

    return { rootId: root, nodes, nextId: n + 1 };
  }

  const api = {
    POSITIONS, POSITION_NAMES, VILLAINS, VILLAIN_NAMES, ACTIONS, STREETS, HAND_GROUPS,
    COND_TYPES, KINDS, RANKS, handCode, parseRange, conditionMatches, sampleChart,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Poker = api;
})(this);
