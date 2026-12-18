// Practice: deal a random spot from the chart and quiz the right play.
import { app, scoredChildren } from '../app.js';
import { POSITIONS, POSITION_GROUPS, VILLAINS, VILLAIN_GROUPS, POSTFLOP_ORDER, conditionLabel, splitClauses } from '../poker/conditions.js';
import { deck } from '../poker/cards.js';
import { $, el, button, cardChips } from './dom.js';
import { factsLine, loadIntoPlay } from './play.js';

let quiz = null;
const pick = (arr, rnd = Math.random) => arr[Math.floor(rnd() * arr.length)];

/** Values the chart actually branches on, so dealt spots reach interesting branches. */
function usedValues(type, all, groups) {
  const out = new Set();
  for (const n of Object.values(app.chart.nodes)) {
    if (n.condition.type !== type) continue;
    for (const clause of splitClauses(n.condition.value)) for (const v of clause) {
      const g = Object.keys(groups).find((k) => k.toLowerCase() === v);
      (g ? groups[g] : [all.find((x) => x.toLowerCase() === v)]).forEach((x) => x && out.add(x));
    }
  }
  return out.size ? [...out] : all;
}
const chartUses = (types) => Object.values(app.chart.nodes).some((n) => types.includes(n.condition.type));

function dealCtx() {
  const position = pick(usedValues('position', POSITIONS, POSITION_GROUPS));
  const villainPosition = pick(POSITIONS.filter((p) => p !== position));
  const villain = pick(usedValues('villain', VILLAINS, VILLAIN_GROUPS));
  const stack = chartUses(['stack']) ? pick(['10', '25', '60', '100', '100', '100']) : '100';
  let boardN = 0;
  if (chartUses(['board', 'made', 'street'])) {
    const streets = new Set();
    for (const n of Object.values(app.chart.nodes)) {
      if (n.condition.type === 'street') splitClauses(n.condition.value).flat().forEach((s) => streets.add(s));
    }
    const options = [];
    if (streets.has('flop') || !streets.size) options.push(3);
    if (streets.has('turn')) options.push(4);
    if (streets.has('river')) options.push(5);
    if (streets.has('preflop') || chartUses(['cards'])) options.push(0);
    boardN = pick(options.length ? options : [3]);
  }
  const d = deck();
  return { position, villainPosition, villain, stack: String(stack), cards: d.slice(0, 2).join(' '), board: d.slice(2, 2 + boardN).join(' ') };
}

/** Walk the chart with a dealt hand, picking random branches where the user would choose (actions). */
function walk(ctx) {
  const chart = app.chart;
  const path = [chart.rootId];
  const events = [];
  for (let guard = 0; guard < 100; guard++) {
    const id = path[path.length - 1];
    const sc = scoredChildren(chart, id, ctx);
    if (!sc.list.length) break;
    if (sc.best) { path.push(sc.best.id); continue; }
    const manual = sc.list.filter((c) => !c.auto);
    if (!manual.length) break;
    const next = pick(manual);
    events.push(conditionLabel(chart.nodes[next.id].condition) || chart.nodes[next.id].title);
    path.push(next.id);
  }
  return { path, events };
}

function allRecs() {
  return [...new Set(Object.values(app.chart.nodes).map((n) => n.recommendation.trim()).filter(Boolean))];
}

function deal() {
  const recs = allRecs();
  let ctx, res, target;
  // Re-deal a few times so most quizzes aren't trivial folds, if the user wants that.
  for (let tries = 0; tries < 40; tries++) {
    ctx = dealCtx();
    res = walk(ctx);
    target = [...res.path].reverse().find((id) => app.node(id).recommendation) || res.path[res.path.length - 1];
    const rec = app.node(target).recommendation;
    if (!rec) continue;
    if ($('q-skipfolds').checked && /^fold\b/i.test(rec) && Math.random() < 0.8) continue;
    break;
  }
  const answer = app.node(target).recommendation;
  let options = null;
  if (answer && recs.length >= 2) {
    // Plausible wrong answers: siblings and cousins first, then anything else in the chart.
    const near = [];
    const parent = app.node(app.node(target).parent || target);
    const collect = (id) => { const n = app.node(id); if (n.recommendation) near.push(n.recommendation.trim()); n.children.forEach(collect); };
    if (parent) collect(parent.id);
    const pool = [...new Set([...shuffle(near), ...shuffle(recs)])].filter((r) => r !== answer);
    options = shuffle([answer, ...pool.slice(0, 3)]);
  }
  quiz = { ctx, path: res.path, events: res.events, target, answer, options, picked: null };
  app.highlight = { path: [], target: null };
  render();
}

function shuffle(a) {
  const arr = a.slice();
  for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; }
  return arr;
}

function answerQuiz(choice) {
  if (!quiz || quiz.picked !== null) return;
  quiz.picked = choice;
  const p = app.state.practice;
  p.played++;
  if (choice === quiz.answer) { p.correct++; p.streak++; p.best = Math.max(p.best, p.streak); } else p.streak = 0;
  app.save();
  app.highlight = { path: quiz.path.slice(0, quiz.path.indexOf(quiz.target) + 1), target: quiz.target };
  app.highlight.path.forEach((id) => { app.node(id).collapsed = false; });
  app.render();
}

function renderStats() {
  const p = app.state.practice;
  $('q-played').textContent = p.played;
  $('q-acc').textContent = p.played ? Math.round((100 * p.correct) / p.played) + '%' : '–';
  $('q-streak').textContent = p.streak;
  $('q-best').textContent = p.best;
}

function render() {
  if (app.mode !== 'practice') return;
  renderStats();
  const box = $('q-spot');
  box.innerHTML = '';
  $('q-result').innerHTML = '';
  $('q-options').innerHTML = '';
  if (!quiz) {
    box.appendChild(el('p', 'muted', 'Tap "Deal a hand". You get a random spot from this chart and pick the right play. Branches like "Villain 3-bets" are picked at random to set up the spot.'));
    return;
  }
  const c = quiz.ctx;
  // Only show details the chart looked at on the way to this spot.
  const used = new Set();
  for (const id of quiz.path.slice(0, quiz.path.indexOf(quiz.target))) {
    app.node(id).children.forEach((k) => used.add(app.node(k).condition.type));
  }
  const head = el('div', 'spot-head');
  if (used.has('position') || used.has('relpos')) head.appendChild(el('span', 'spot-tag', `You: ${c.position}`));
  if (used.has('relpos')) {
    const ip = POSTFLOP_ORDER.indexOf(c.position) > POSTFLOP_ORDER.indexOf(c.villainPosition);
    head.appendChild(el('span', 'spot-tag', `Villain: ${c.villainPosition} (you're ${ip ? 'in' : 'out of'} position)`));
  }
  if (used.has('villain')) head.appendChild(el('span', 'spot-tag', `Villain: ${c.villain}`));
  if (used.has('stack')) head.appendChild(el('span', 'spot-tag', `${c.stack}bb deep`));
  box.appendChild(head);

  const hands = el('div', 'spot-cards');
  const hero = el('div', 'spot-group');
  hero.appendChild(el('div', 'spot-label', 'Your hand'));
  hero.appendChild(cardChips(c.cards.split(' '), 'big'));
  hands.appendChild(hero);
  if (c.board) {
    const b = el('div', 'spot-group');
    b.appendChild(el('div', 'spot-label', 'Board'));
    b.appendChild(cardChips(c.board.split(' '), 'big'));
    hands.appendChild(b);
  }
  box.appendChild(hands);
  if (quiz.events.length) box.appendChild(el('p', 'spot-events', 'What happened: ' + quiz.events.join(' → ')));

  const opts = $('q-options');
  if (!quiz.answer) {
    opts.appendChild(el('p', 'muted', 'This spot has no recommended play in the chart yet. Deal again, or add recommendations in Edit.'));
    return;
  }
  if (!quiz.options) {
    if (quiz.picked === null) opts.appendChild(button('Show the answer', 'primary', () => answerQuiz(quiz.answer)));
  } else {
    opts.appendChild(el('h3', 'sub', "What's your play?"));
    for (const o of quiz.options) {
      let cls = 'choice';
      if (quiz.picked !== null) cls += o === quiz.answer ? ' best' : o === quiz.picked ? ' wrong' : ' nomatch';
      const b = button('', cls, () => answerQuiz(o));
      b.appendChild(el('span', 'choice-title', o));
      b.disabled = quiz.picked !== null;
      opts.appendChild(b);
    }
  }
  if (quiz.picked !== null) {
    const res = $('q-result');
    const right = quiz.picked === quiz.answer;
    const t = app.node(quiz.target);
    res.appendChild(el('div', 'verdict ' + (right ? 'good' : 'bad'), quiz.options ? (right ? '✓ Correct' : '✗ Not quite') : 'Answer'));
    res.appendChild(el('div', 'cur-rec', '→ ' + quiz.answer));
    res.appendChild(el('p', 'muted', factsLine(c)));
    res.appendChild(el('p', null, 'Chart path: ' + quiz.path.slice(1, quiz.path.indexOf(quiz.target) + 1).map((id) => app.node(id).title).join(' › ')));
    if (t.notes) res.appendChild(el('p', 'cur-notes', t.notes));
    const row = el('div', 'btnrow');
    row.appendChild(button('Open in Play', null, () => {
      loadIntoPlay(c, quiz.path.slice(0, quiz.path.indexOf(quiz.target) + 1));
      document.querySelector('.tab[data-tab="play"]').click();
    }));
    row.appendChild(button('Next hand →', 'primary', deal));
    res.appendChild(row);
  }
}

export function initPractice() {
  $('q-deal').addEventListener('click', deal);
  $('q-reset').addEventListener('click', () => {
    app.state.practice = { played: 0, correct: 0, streak: 0, best: 0 };
    app.save();
    render();
  });
  app.onRender(render);
}

export function resetPractice() { quiz = null; }
