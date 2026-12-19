// Starter charts. The ranges and sizings are sensible defaults to edit, not solver output.

function builder(name) {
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
  const done = (root) => ({ name, rootId: root, nodes, nextId: n + 1 });
  return { make, done };
}
const P = (v) => ({ type: 'position', value: v });
const V = (v) => ({ type: 'villain', value: v });
const C = (v) => ({ type: 'cards', value: v });
const A = (v) => ({ type: 'action', value: v });
const S = (v) => ({ type: 'stack', value: v });
const R = (v) => ({ type: 'relpos', value: v });
const B = (v) => ({ type: 'board', value: v });
const M = (v) => ({ type: 'made', value: v });
const ST = (v) => ({ type: 'street', value: v });

export function preflopChart() {
  const { make, done } = builder('Preflop 6-max (100bb)');
  // What to do after you open and the villain answers.
  const responses = (parent) => {
    make(parent, 'Villain reraises', 'action', A('3-Bet'), '4-bet QQ+, AK; call JJ-99, AQs in position; fold the rest',
      'Against Nits, fold everything but QQ+ and AK. Against Maniacs, call wider and 4-bet more.');
    make(parent, 'Villain calls', 'note', A('Call'), 'See the flop', 'In Focus mode, tap "Deal the flop". Otherwise open the Postflop chart.');
    make(parent, 'Villain goes all-in', 'action', A('All-in'), 'Call QQ+, AK; fold the rest', 'Call wider (TT+, AQ+) against a Maniac.');
  };
  const root = make(null, 'Preflop: new hand', 'situation', null, '',
    'Start here. Pick the branch that matches what happened before the action got to you.');

  // ---- Folded to hero ----
  const unopened = make(root, 'Action folds to Hero', 'decision', A('Folds to Hero'), '',
    'Nobody has entered the pot. Your stack and position decide how wide you open.');

  const short = make(unopened, 'Short stack: push or fold', 'decision', S('<=15'), '',
    'With 15bb or less, raising and folding wastes chips. Shove or fold.');
  make(short, 'Shove', 'action', C('22+, A2s+, A7o+, K9s+, KJo+, QTs+, JTs, T9s'), 'All-in');
  make(short, 'Fold', 'action', C('any'), 'Fold');

  const utg = make(unopened, 'Hero in early position', 'decision', P('Early'), '', 'Tightest range: five players act after you.');
  responses(make(utg, 'Open', 'action', C('77+, ATs+, KQs, AJo+'), 'Raise to 2.5bb'));
  make(utg, 'Fold', 'action', C('any'), 'Fold');

  const hj = make(unopened, 'Hero in middle position', 'decision', P('Middle'), '', '');
  responses(make(hj, 'Open', 'action', C('55+, A9s+, A5s-A4s, KTs+, QTs+, JTs, T9s, AJo+, KQo'), 'Raise to 2.5bb'));
  make(hj, 'Fold', 'action', C('any'), 'Fold');

  const co = make(unopened, 'Hero in the Cutoff', 'decision', P('CO'), '', 'Widen up: only the Button and blinds remain.');
  const coOpen = make(co, 'Openable hand', 'decision', C('22+, A2s+, K8s+, Q9s+, J9s+, T8s+, 97s+, 87s, 76s, 65s, ATo+, KJo+, QJo'), '',
    'Adjust to who is left to act.');
  responses(make(coOpen, 'Tight players behind', 'action', V('Tight'), 'Raise to 2.2bb (steal wider)', 'Tight players fold too often. Steal more.'));
  make(coOpen, 'Maniac / LAG behind', 'action', V('Maniac, LAG'), 'Raise to 2.5bb, fewer bluffs',
    'Expect 3-bets. Drop the weakest offsuit opens and be ready to 4-bet for value.');
  responses(make(coOpen, 'Anyone else', 'action', V('any'), 'Raise to 2.5bb'));
  make(co, 'Fold', 'action', C('any'), 'Fold');

  const btn = make(unopened, 'Hero on the Button', 'decision', P('BTN'), '', 'Widest range: you have position on everyone.');
  const btnV = make(btn, 'Who is in the blinds?', 'decision',
    C('22+, A2s+, K2s+, Q5s+, J7s+, T7s+, 96s+, 85s+, 75s+, 64s+, 54s, A2o+, K8o+, Q9o+, J9o+, T9o'), '', '');
  responses(make(btnV, 'Nit / Rock in blinds', 'action', V('Nit, Rock'), 'Raise to 2bb with your whole range', 'Steal relentlessly; fold to their 3-bets unless strong.'));
  responses(make(btnV, 'Calling Station in blinds', 'action', V('Calling Station, Fish'), 'Raise to 3bb, value-heavy',
    'They call too much: size up with value hands, cut pure bluffs and trashy offsuit hands.'));
  responses(make(btnV, 'Maniac / LAG in blinds', 'action', V('Maniac, LAG'), 'Raise to 2.5bb; 4-bet QQ+/AK for value',
    'Don\'t over-fold to 3-bets; call 3-bets in position with strong broadways and pairs.'));
  responses(make(btnV, 'Unknown / TAG', 'action', V('any'), 'Raise to 2.5bb'));
  make(btn, 'Fold', 'action', C('any'), 'Fold');

  const sb = make(unopened, 'Hero in the Small Blind', 'decision', P('SB'), '', 'Out of position against the Big Blind after the flop.');
  responses(make(sb, 'Raise', 'action', C('22+, A2s+, K5s+, Q8s+, J8s+, T8s+, 97s+, 86s+, 76s, 65s, A8o+, KTo+, QJo'), 'Raise to 3bb'));
  make(sb, 'Fold', 'action', C('any'), 'Fold');

  // ---- Facing an open raise ----
  const facing = make(root, 'Villain opens, action on Hero', 'decision', A('Open raise'), '',
    'Someone has raised before you. Branch on who they are, then your hand.');
  const vsNit = make(facing, 'Raiser is a Nit', 'decision', V('Nit, Rock'), '', 'Their range is strong. Respect it.');
  make(vsNit, '3-bet for value', 'action', C('KK+, AKs'), '3-bet to 3x');
  const setMine = make(vsNit, 'Set-mine / call', 'decision', C('QQ-22, AQs, AKo'), '', 'Calling is fine in position; be careful out of position.');
  make(setMine, 'In position', 'action', R('IP'), 'Call');
  make(setMine, 'Out of position', 'action', R('OOP'), 'Call QQ-99 and AK; fold small pairs');
  make(vsNit, 'Fold', 'action', C('any'), 'Fold');

  const vsStation = make(facing, 'Raiser is a Calling Station', 'decision', V('Calling Station, Fish'), '', 'Bluffing is useless; value-bet thin.');
  make(vsStation, '3-bet for value', 'action', C('TT+, AQs+, AQo+, KQs'), '3-bet big (4x)', 'They call 3-bets wide, so make it bigger.');
  make(vsStation, 'Call', 'action', C('99-22, AJs-ATs, KJs, QJs, JTs, T9s, 98s'), 'Call');
  make(vsStation, 'Fold', 'action', C('any'), 'Fold');

  const vsManiac = make(facing, 'Raiser is a Maniac / LAG', 'decision', V('Maniac, LAG'), '', 'Their range is wide, so widen your value hands.');
  const vmVal = make(vsManiac, '3-bet / get it in', 'decision', C('99+, AJs+, KQs, AJo+'), '3-bet to 3x', '');
  make(vmVal, 'Villain 4-bets', 'action', A('4-Bet'), 'Shove TT+, AQ+; fold the rest', 'Maniacs 4-bet light. Don\'t over-fold.');
  make(vmVal, 'Villain calls', 'note', A('Call'), 'Go to your postflop plan', 'C-bet for value; check-call with bluff catchers.');
  make(vsManiac, 'Call and trap', 'action', C('88-22, ATs-A2s, KTs+, QTs+, JTs, T9s, 98s, 87s'), 'Call');
  make(vsManiac, 'Fold', 'action', C('any'), 'Fold');

  const vsDefault = make(facing, 'Raiser is TAG / unknown', 'decision', V('any'), '', 'Play a standard range.');
  make(vsDefault, '3-bet', 'action', C('QQ+, AKs, AKo, A5s'), '3-bet to 3x');
  make(vsDefault, 'Call', 'action', C('JJ-22, AQs-ATs, KJs+, QJs, JTs, T9s, AQo'), 'Call in position');
  make(vsDefault, 'Fold', 'action', C('any'), 'Fold');

  return done(root);
}

export function postflopChart() {
  const { make, done } = builder('Postflop: I raised preflop, one caller');
  const root = make(null, 'Single-raised pot, heads-up', 'situation', null, '',
    'You raised preflop and one player called. Enter your cards, the board and both positions.');
  const flop = make(root, 'Flop: first to bet?', 'decision', ST('Flop'), '', 'Your c-bet plan depends on position, texture and your hand.');

  // ---------- In position ----------
  const ip = make(flop, 'Hero in position', 'decision', R('IP'), '', 'You act last on every street. Small bets work well.');

  const ipPaired = make(ip, 'Paired board', 'decision', B('Paired'), '', 'Paired boards rarely hit the caller. Bet small often.');
  make(ipPaired, 'Strong hand', 'action', M('Set+, Overpair'), 'Bet 33%, keep betting', 'Slow-playing is OK against Maniacs.');
  make(ipPaired, 'Everything else', 'action', M('any'), 'Bet 25% (range bet)');

  const ipDry = make(ip, 'Dry board', 'decision', B('Dry'), '', 'Rainbow, unconnected. Your range has the advantage.');
  make(ipDry, 'Top pair or better', 'action', M('Top pair+'), 'Bet 33%', 'Bet small for value and protection.');
  make(ipDry, 'Station: give up', 'action', V('Calling Station, Fish'), 'Check back', 'Don\'t bluff players who never fold.');
  make(ipDry, 'Everything else', 'action', M('any'), 'Bet 33% (range c-bet)');

  const ipWet = make(ip, 'Wet board', 'decision', B('Wet'), '', 'Draw-heavy. Bet bigger with value and good draws, check more often.');
  const ipWetValue = make(ipWet, 'Two pair or better', 'decision', M('Two pair+'), 'Bet 75%', 'Charge every draw.');
  make(ipWetValue, 'Villain check-raises', 'action', A('Check-raise'), 'Re-raise or get it in', 'Don\'t fold two pair or better here.');
  const ipWetTp = make(ipWet, 'Top pair / overpair', 'decision', M('Top pair+'), 'Bet 66%', '');
  make(ipWetTp, 'Villain check-raises: aggressive', 'action', V('Maniac, LAG'), 'Call, re-evaluate on the turn', 'Their raises include lots of draws and bluffs.');
  make(ipWetTp, 'Villain check-raises: tight', 'action', V('Tight'), 'Fold one pair', 'Tight players raise with two pair or better.');
  make(ipWet, 'Good draw', 'action', M('Strong draw'), 'Bet 66% (semi-bluff)', 'You win when they fold or when you hit.');
  make(ipWet, 'Weak pair / gutshot', 'action', M('Weak pair, Gutshot'), 'Check back', 'Showdown value. Don\'t build the pot.');
  make(ipWet, 'Nothing', 'action', M('any'), 'Check back, give up');

  // ---------- Out of position ----------
  const oop = make(flop, 'Hero out of position', 'decision', R('OOP'), '', 'You act first. Check more and protect your checking range.');
  make(oop, 'Strong hand', 'action', M('Two pair+'), 'Bet 66% or check-raise', 'Mix it up so your checks aren\'t always weak.');
  make(oop, 'Top pair / overpair', 'action', M('Top pair+'), 'Bet 50%; call one raise');
  const oopDraw = make(oop, 'Draw', 'decision', M('Any draw'), '', '');
  make(oopDraw, 'Aggressive villain', 'action', V('Aggressive'), 'Check-raise (semi-bluff)', 'They bet when checked to. Raise your draws.');
  make(oopDraw, 'Anyone else', 'action', V('any'), 'Bet 50% (semi-bluff)');
  make(oop, 'Dry board, nothing', 'action', B('Dry'), 'Bet 33% (c-bet)', 'Dry boards miss the caller too.');
  make(oop, 'Everything else', 'action', M('any'), 'Check, fold to a big bet');

  // ---------- Turn ----------
  const turn = make(root, 'Turn: your flop bet was called', 'decision', ST('Turn'), '', 'Their range is stronger now. Keep betting good hands and good draws.');
  make(turn, 'Very strong', 'action', M('Two pair+'), 'Bet 66-75%', 'Build the pot for the river.');
  const turnTp = make(turn, 'One good pair', 'decision', M('Top pair+'), '', '');
  make(turnTp, 'Flush card came', 'action', B('Flush possible'), 'Check (pot control)', 'Many draws just got there. Keep the pot small.');
  make(turnTp, 'Safe card', 'action', B('any'), 'Bet 50-66%', 'Charge draws and worse pairs.');
  const turnDraw = make(turn, 'Strong draw', 'decision', M('Strong draw'), '', '');
  make(turnDraw, 'In position', 'action', R('IP'), 'Bet 66% (semi-bluff)');
  make(turnDraw, 'Out of position', 'action', R('OOP'), 'Check-call if the price is right');
  make(turn, 'Nothing', 'action', M('any'), 'Check, give up');

  // ---------- River ----------
  const river = make(root, 'River: last decision', 'decision', ST('River'), '', 'No more cards to come. Bet good hands for value, check the rest, bluff only good spots.');
  make(river, 'Very strong', 'action', M('Two pair+'), 'Bet 66-75% for value', 'Charge everything that called the turn.');
  const riverTp = make(river, 'One good pair', 'decision', M('Top pair+'), '', '');
  make(riverTp, 'Scary river', 'action', B('Flush possible'), 'Check; call one reasonable bet', 'Missed flush draws often bluff here, but many hands beat you now.');
  make(riverTp, 'Safe river', 'action', B('any'), 'Bet 33-50% (thin value)', 'Worse pairs will call a small bet.');
  make(river, 'Weak pair', 'action', M('Weak pair'), 'Check; call small bets only', 'Showdown value. Don\'t turn it into a bluff.');
  const missed = make(river, 'Missed / nothing', 'decision', M('any'), '', '');
  make(missed, 'Villain never folds', 'action', V('Calling Station, Fish'), 'Check, give up', 'Never bluff a calling station.');
  make(missed, 'Anyone else', 'action', V('any'), 'Bluff 66% on a scare card, otherwise give up');

  return done(root);
}

export function blankChart() {
  const { make, done } = builder('New chart');
  const root = make(null, 'Start', 'situation', null, '', 'Add branches with "+ Add child" or "Generate branches".');
  return done(root);
}

export const TEMPLATES = {
  preflop: { label: 'Preflop 6-max (100bb)', make: preflopChart },
  postflop: { label: 'Postflop plan: flop, turn, river', make: postflopChart },
  blank: { label: 'Blank chart', make: blankChart },
};
