// Logic sweep: walk the starter charts the way Focus mode does, for every preflop spot and many random postflop spots.
const root = process.argv[2];
const { scoredChildren } = await import(root + '/src/js/app.js');
const { preflopChart, postflopChart } = await import(root + '/src/js/poker/templates.js');
const { normalizeChart } = await import(root + '/src/js/store.js');
const { ALL_HANDS, deck } = await import(root + '/src/js/poker/cards.js');
const { handFacts, POSITIONS, VILLAINS } = await import(root + '/src/js/poker/conditions.js');

const pre = normalizeChart(preflopChart()), post = normalizeChart(postflopChart());
const cardsFor = (code) => code.length === 2 ? `${code[0]}s ${code[1]}h` : code[2] === 's' ? `${code[0]}s ${code[1]}s` : `${code[0]}s ${code[1]}h`;
const byTitle = (chart, t) => Object.values(chart.nodes).find((n) => n.title === t).id;

/** Follow automatic branches; at manual / undecided screens call pick(options, need, node). Returns how the line ended. */
function walk(chart, ctx, startPath, pick) {
  const path = startPath.slice();
  const asked = [];
  for (let g = 0; g < 60; g++) {
    const id = path[path.length - 1], node = chart.nodes[id];
    const sc = scoredChildren(chart, id, ctx);
    if (sc.best) { path.push(sc.best.id); continue; }
    const kids = sc.list.map((k) => ({ ...k, node: chart.nodes[k.id] }));
    if (!kids.length) return { end: 'leaf', node, path, asked };
    const need = sc.needs ? kids.find((k) => k.auto && k.match === null).node.condition.type : null;
    const options = kids.filter((k) => k.match !== false);
    if (!options.length) return { end: 'dead', node, path, asked, kids: kids.map((k) => k.node.title) };
    const choice = pick(options, need, node);
    asked.push({ need: need || options[0].node.condition.type, at: node.title, options: options.map((o) => o.node.title) });
    if (!choice) return { end: 'stopped', node, path, asked };
    path.push(choice.id);
  }
  return { end: 'loop', path, asked };
}

const out = { preflopOpen: {}, facingOpen: {}, postflop: {} };

// ---- 1. Folds to hero: every position arc × 169 hands × villain × stack ----
{
  const start = [pre.rootId, byTitle(pre, 'Action folds to Hero')];
  const posNode = pre.nodes[start[1]];
  const posOptions = posNode.children.map((c) => pre.nodes[c]).filter((n) => n.condition.type === 'position');
  let total = 0, dead = 0; const ends = {}; const deadEx = []; const questions = {};
  const covered = new Set();
  for (const p of POSITIONS) for (const n of posOptions) {
    const { conditionMatches } = await import(root + '/src/js/poker/conditions.js');
    if (conditionMatches(n.condition, { position: p })) covered.add(p);
  }
  for (const stack of ['12', '100']) for (const position of POSITIONS.filter((p) => covered.has(p))) for (const hand of ALL_HANDS) for (const villain of ['', ...VILLAINS]) {
    total++;
    const ctx = { position, villain, villainPosition: '', stack, cards: cardsFor(hand), board: '' };
    const r = walk(pre, ctx, start, (options, need) => {
      questions[need] = (questions[need] || 0) + 1;
      if (need === 'villain') return options.find((o) => /any/i.test(o.node.condition.value)) || options[0];
      return null; // manual villain-reaction screens: stop here, that's the preflop play
    });
    if (r.end === 'dead') { dead++; if (deadEx.length < 5) deadEx.push({ position, hand, villain, stack, at: r.node.title }); }
    const rec = r.node.recommendation || '(no recommended play: ' + r.node.title + ')';
    ends[rec] = (ends[rec] || 0) + 1;
  }
  out.preflopOpen = { total, dead, deadExamples: deadEx, positionsCovered: [...covered], positionsNotCovered: POSITIONS.filter((p) => !covered.has(p)), questions, distinctPlays: Object.keys(ends).length, noRec: Object.entries(ends).filter(([k]) => k.startsWith('(no')) };
}

// ---- 2. Villain opens: villain × 169 hands ----
{
  const start = [pre.rootId, byTitle(pre, 'Villain opens, action on Hero')];
  let total = 0, dead = 0; const ends = {}; const questions = {}; const deadEx = [];
  for (const villain of ['', ...VILLAINS]) for (const hand of ALL_HANDS) {
    total++;
    const ctx = { position: '', villain, villainPosition: '', stack: '100', cards: cardsFor(hand), board: '' };
    const r = walk(pre, ctx, start, (options, need) => {
      questions[need] = (questions[need] || 0) + 1;
      if (need === 'villain') return options.find((o) => /any/i.test(o.node.condition.value));
      if (need === 'relpos') return options[0];
      return null;
    });
    if (r.end === 'dead') { dead++; if (deadEx.length < 5) deadEx.push({ hand, villain, at: r.node.title }); }
    const rec = r.node.recommendation || '(no recommended play: ' + r.node.title + ')';
    ends[rec] = (ends[rec] || 0) + 1;
  }
  out.facingOpen = { total, dead, deadExamples: deadEx, questions, plays: ends };
}

// ---- 3. Postflop: random hands and boards on each street ----
{
  let seed = 12345; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const res = {};
  for (const n of [3, 4, 5]) {
    let total = 0, dead = 0, manualStops = 0; const deadEx = []; const ends = {}; const stops = {};
    for (let i = 0; i < 6000; i++) {
      const d = deck([], rnd);
      const ctx = { position: '', villainPosition: '', relpos: rnd() < 0.5 ? 'IP' : 'OOP', villain: VILLAINS[Math.floor(rnd() * VILLAINS.length)], stack: '100', cards: d.slice(0, 2).join(' '), board: d.slice(2, 2 + n).join(' ') };
      total++;
      const r = walk(post, ctx, [post.rootId], () => null);
      if (r.end === 'dead') { dead++; if (deadEx.length < 5) deadEx.push({ ...ctx, at: r.node.title, made: handFacts(ctx).made.primary }); }
      if (r.end === 'stopped') { manualStops++; stops[r.node.title] = (stops[r.node.title] || 0) + 1; }
      const rec = r.node.recommendation || '(no recommended play: ' + r.node.title + ')';
      ends[rec] = (ends[rec] || 0) + 1;
    }
    res[{ 3: 'flop', 4: 'turn', 5: 'river' }[n]] = { total, dead, deadExamples: deadEx, endsOnVillainReactionScreen: manualStops, where: stops, noRec: Object.entries(ends).filter(([k]) => k.startsWith('(no')), plays: Object.keys(ends).length };
  }
  out.postflop = res;
}

// ---- 4. Advice that needs thinking: plays with "or", ";", "if" ----
const fuzzy = (chart) => Object.values(chart.nodes).filter((n) => /;| or |\bif\b|otherwise/i.test(n.recommendation)).map((n) => `${n.title}: ${n.recommendation}`);
out.adviceNeedingThought = { preflop: fuzzy(pre), postflop: fuzzy(post) };
out.villainReactionCoverage = {
  preflop: Object.values(pre.nodes).filter((n) => n.recommendation && /raise|3-bet|bet/i.test(n.recommendation) && !n.children.length).map((n) => `${n.title}: ${n.recommendation}`),
  postflopBetsWithNoFollowUp: Object.values(post.nodes).filter((n) => /bet|raise/i.test(n.recommendation) && !n.children.length).length,
  postflopBetsWithFollowUp: Object.values(post.nodes).filter((n) => /bet|raise/i.test(n.recommendation) && n.children.length).map((n) => `${n.title} → ${n.children.map((c) => post.nodes[c].title).join(', ')}`),
};
console.log(JSON.stringify(out, null, 1));
