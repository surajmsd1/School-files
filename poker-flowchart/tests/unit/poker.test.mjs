import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  handCode, parseCards, parseRange, rangeToString, ALL_HANDS, comboCount, gridCode, deck,
} from '../../src/js/poker/cards.js';
import { boardTags, madeHand, streetOf, bestStraight } from '../../src/js/poker/board.js';
import { conditionMatches, conditionProblems, stackMatches, conditionLabel, handFacts } from '../../src/js/poker/conditions.js';
import { TEMPLATES } from '../../src/js/poker/templates.js';
import { validChart, normalizeChart, parseImport } from '../../src/js/store.js';

const cards = (s) => parseCards(s);

test('handCode normalises many input styles', () => {
  assert.equal(handCode('Ah Kd'), 'AKo');
  assert.equal(handCode('ahkh'), 'AKs');
  assert.equal(handCode('10h 10c'), 'TT');
  assert.equal(handCode('Kd Ah'), 'AKo');
  assert.equal(handCode('76s'), '76s');
  assert.equal(handCode('67s'), '76s');
  assert.equal(handCode('aa'), 'AA');
  assert.equal(handCode(['Qs', 'Qc']), 'QQ');
  assert.equal(handCode('AhAh'), null);
  assert.equal(handCode('xx'), null);
  assert.equal(handCode('AAs'), null);
});

test('parseCards validates and rejects duplicates', () => {
  assert.deepEqual(parseCards('Qs 7h 2c'), ['Qs', '7h', '2c']);
  assert.deepEqual(parseCards('10h,9H'), ['Th', '9h']);
  assert.deepEqual(parseCards(''), []);
  assert.equal(parseCards('Qs Qs'), null);
  assert.equal(parseCards('Qx'), null);
  assert.equal(parseCards('Q'), null);
});

test('parseRange covers the usual notation', () => {
  const r = (s) => [...parseRange(s).set].sort();
  assert.deepEqual(r('QQ+'), ['AA', 'KK', 'QQ']);
  assert.deepEqual(r('TT-77'), ['77', '88', '99', 'TT']);
  assert.deepEqual(r('77-TT'), ['77', '88', '99', 'TT']);
  assert.deepEqual(r('AQs+'), ['AKs', 'AQs']);
  assert.deepEqual(r('ATo+'), ['AJo', 'AKo', 'AQo', 'ATo']);
  assert.deepEqual(r('A5s-A2s'), ['A2s', 'A3s', 'A4s', 'A5s']);
  assert.deepEqual(r('AK'), ['AKo', 'AKs']);
  assert.deepEqual(r('aks, kqo'), ['AKs', 'KQo']);
  assert.deepEqual(r('KQ+'), ['KQo', 'KQs']);
  assert.ok(parseRange('any').any);
  assert.deepEqual(parseRange('ZZ, A2s-A5s, AKs-AAs').errors, ['ZZ', 'AKs-AAs']);
});

test('grid has 169 unique hands and 1326 combos', () => {
  assert.equal(new Set(ALL_HANDS).size, 169);
  assert.equal(comboCount(new Set(ALL_HANDS)), 1326);
  assert.equal(gridCode(0, 0), 'AA');
  assert.equal(gridCode(0, 1), 'AKs');
  assert.equal(gridCode(1, 0), 'AKo');
  assert.equal(gridCode(12, 12), '22');
});

test('rangeToString produces compact, re-parseable notation', () => {
  const s = (r) => rangeToString(parseRange(r).set);
  assert.equal(s('QQ+'), 'QQ+');
  assert.equal(s('AA'), 'AA');
  assert.equal(s('KK'), 'KK');
  assert.equal(s('TT-77'), 'TT-77');
  assert.equal(s('AQs+, AQo+'), 'AQ+');
  assert.equal(s('AKs'), 'AKs');
  assert.equal(s('A5s-A2s'), 'A5s-A2s');
  assert.equal(s('KQs, KJs, KTs'), 'KTs+');
  assert.equal(rangeToString(new Set(), true), 'any');
});

test('rangeToString round-trips random ranges', () => {
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let t = 0; t < 300; t++) {
    const set = new Set(ALL_HANDS.filter(() => rnd() < rnd()));
    const str = rangeToString(set);
    const back = parseRange(str);
    assert.deepEqual(back.errors, [], str);
    assert.deepEqual([...back.set].sort(), [...set].sort(), str);
  }
});

test('deck excludes dead cards and has 52 cards', () => {
  assert.equal(deck().length, 52);
  const d = deck(['As', 'Kd']);
  assert.equal(d.length, 50);
  assert.ok(!d.includes('As'));
});

test('streets and straights', () => {
  assert.equal(streetOf([]), 'Preflop');
  assert.equal(streetOf(cards('Qs 7h 2c')), 'Flop');
  assert.equal(streetOf(cards('Qs 7h 2c 3d')), 'Turn');
  assert.equal(streetOf(cards('Qs 7h 2c 3d 4d')), 'River');
  assert.equal(streetOf(cards('Qs 7h')), null);
  assert.equal(bestStraight([12, 0, 1, 2, 3]), 3); // wheel
  assert.equal(bestStraight([8, 9, 10, 11, 12]), 12);
  assert.equal(bestStraight([1, 2, 3, 4, 6]), -99);
});

test('board textures', () => {
  const t = (s) => boardTags(cards(s));
  const k72 = t('Kc 7h 2d');
  for (const tag of ['Dry', 'Rainbow', 'Unpaired', 'K-high']) assert.ok(k72.includes(tag), tag);
  assert.ok(!k72.includes('Wet'));

  const jt9 = t('Jh Th 9c');
  for (const tag of ['Wet', 'Two-tone', 'Straight possible', 'Connected', 'J-high', 'Broadway-heavy']) assert.ok(jt9.includes(tag), tag);

  const mono = t('Ah 8h 3h');
  for (const tag of ['Monotone', 'Flush possible', 'Wet', 'A-high']) assert.ok(mono.includes(tag), tag);

  const paired = t('8s 8d 3c');
  assert.ok(paired.includes('Paired'));
  assert.ok(paired.includes('Low'));

  // a turn that brings the third heart
  assert.ok(t('Ah 8h 3c 2h').includes('Flush possible'));
  assert.deepEqual(t('Ah 8h'), []);
});

test('made hands: pairs', () => {
  const m = (h, b) => madeHand(cards(h), cards(b));
  assert.equal(m('Ah Kd', 'Ks 7h 2c').primary, 'Top pair');
  assert.ok(m('Ah Kd', 'Ks 7h 2c').tags.includes('TPTK'));
  assert.ok(m('Ah Kd', 'Ks 7h 2c').tags.includes('Top pair+'));
  assert.ok(!m('Qh Kd', 'Ks 7h 2c').tags.includes('TPTK'));
  assert.ok(m('Kh Ad', 'As 7h 2c').tags.includes('TPTK'));
  assert.equal(m('7d 6c', 'Ks 7h 2c').primary, 'Middle pair');
  assert.equal(m('2d 6c', 'Ks 7h 2c').primary, 'Bottom pair');
  assert.equal(m('Qd Qc', 'Js 7h 2c').primary, 'Overpair');
  assert.equal(m('5d 5c', 'Js 7h 2c').primary, 'Underpair');
  assert.ok(m('5d 5c', 'Js 7h 2c').tags.includes('Weak pair'));
  assert.equal(m('Kd 7c', 'Ks 7h 2c').primary, 'Two pair');
  assert.equal(m('7d 7c', 'Ks 7h 2c').primary, 'Set');
  assert.equal(m('Kd Qc', 'Ks 7h 7c').primary, 'Top pair');
  assert.equal(m('7d Qc', 'Ks 7h 7c').primary, 'Trips');
  assert.ok(m('7d 7c', 'Ks 7h 2c').tags.includes('Set+'));
});

test('made hands: big hands only count when hero contributes', () => {
  const m = (h, b) => madeHand(cards(h), cards(b));
  assert.equal(m('Ah 2h', 'Kh 9h 4h').primary, 'Flush');
  assert.equal(m('As 2c', 'Kh 9h 4h 5h 7h').primary, 'Ace high'); // flush on board, hero has no heart
  assert.equal(m('9c 8d', 'Th Js Qd').primary, 'Straight');
  assert.equal(m('2c 3d', '9h Ts Jd Qc Kh').primary, 'No pair'); // board straight
  assert.equal(m('Ac 2d', '3h 4s 5d').primary, 'Straight'); // wheel
  assert.equal(m('Kc Kd', 'Ks 7h 7c').primary, 'Full house');
  assert.equal(m('Ac Kd', '7s 7h 7c 7d').primary, 'Ace high'); // quads on board
  assert.equal(m('7d Kc', '7s 7h 7c').primary, 'Quads');
  assert.equal(m('9h 8h', 'Th Jh Qh').primary, 'Straight flush');
});

test('made hands: draws', () => {
  const m = (h, b) => madeHand(cards(h), cards(b));
  const fd = m('Ah 5h', 'Kh 9h 2c');
  assert.ok(fd.tags.includes('Flush draw') && fd.tags.includes('Nut flush draw') && fd.tags.includes('Any draw'));
  assert.ok(!m('Qh 5h', 'Kh 9h 2c').tags.includes('Nut flush draw'));
  assert.ok(m('Qh 5h', 'Ah 9h 2c').tags.includes('Flush draw'));
  assert.ok(m('9c 8d', 'Tc Jh 2d').tags.includes('OESD'));
  assert.ok(m('9c 7d', 'Tc Jh 2d').tags.includes('Gutshot'));
  const combo = m('9h 8h', 'Th Jh 2c');
  assert.ok(combo.tags.includes('Combo draw') && combo.tags.includes('Strong draw'));
  assert.ok(m('Ac Qd', '7h 5s 2c').tags.includes('Air'));
  assert.ok(m('Ac Qd', '7h 5s 2c').tags.includes('Overcards'));
  assert.ok(!m('9c 8d', 'Tc Jh 2d 4s 5h').tags.includes('OESD')); // no draws on the river
  assert.equal(madeHand(cards('Ah Kh'), []), null);
});

test('conditions match the hand context', () => {
  const ctx = { position: 'CO', villain: 'Maniac', villainPosition: 'BB', stack: '100', cards: 'Ah Kd', board: 'Ks 7h 2c' };
  const yes = (type, value) => assert.equal(conditionMatches({ type, value }, ctx), true, `${type}: ${value}`);
  const no = (type, value) => assert.equal(conditionMatches({ type, value }, ctx), false, `${type}: ${value}`);
  yes('position', 'CO, BTN'); yes('position', 'Late'); no('position', 'Early'); yes('position', 'any');
  yes('villain', 'LAG, Maniac'); yes('villain', 'Aggressive'); no('villain', 'Tight');
  yes('relpos', 'IP'); no('relpos', 'OOP');
  yes('stack', '>80'); yes('stack', '40+'); yes('stack', '100'); no('stack', '<20'); yes('stack', '50-150');
  yes('cards', 'AK'); yes('cards', 'AKo'); no('cards', 'AKs'); yes('cards', 'any');
  yes('street', 'Flop'); no('street', 'Turn, River');
  yes('board', 'Dry'); yes('board', 'K-high & Dry'); no('board', 'A-high & Dry'); yes('board', 'A-high & Dry, Rainbow');
  yes('made', 'Top pair+'); yes('made', 'TPTK'); no('made', 'Set+'); yes('made', 'Flush draw, Top pair');
  assert.equal(conditionMatches({ type: 'action', value: 'Call' }, ctx), null);
  assert.equal(conditionMatches({ type: 'made', value: 'Set+' }, { cards: 'Ah Kd', board: '' }), null);
  assert.equal(conditionMatches({ type: 'relpos', value: 'IP' }, { position: 'BTN' }), null);
  // hero cards that clash with the board make the board unusable
  assert.equal(handFacts({ cards: 'Ks Kd', board: 'Ks 7h 2c' }).board, null);
});

test('stack parsing and condition problems', () => {
  assert.equal(stackMatches('<=15', 15), true);
  assert.equal(stackMatches('<15', 15), false);
  assert.equal(stackMatches('20bb', 20), true);
  assert.equal(stackMatches('lots', 20), null);
  assert.deepEqual(conditionProblems({ type: 'board', value: 'Dry, Sparkly' }), ['Unknown: "sparkly"']);
  assert.deepEqual(conditionProblems({ type: 'cards', value: 'AA, ZZ' }), ['Can\'t read "ZZ"']);
  assert.deepEqual(conditionProblems({ type: 'stack', value: '<20, lots' }), ['Can\'t read "lots"']);
  assert.deepEqual(conditionProblems({ type: 'position', value: 'Late, UTG' }), []);
  assert.equal(conditionLabel({ type: 'stack', value: '<=15' }), '💰 <=15bb');
  assert.equal(conditionLabel({ type: 'cards', value: 'any' }), '🂠 Any other hand');
});

test('every template is a valid chart whose conditions all parse', () => {
  for (const [key, t] of Object.entries(TEMPLATES)) {
    const c = normalizeChart(t.make());
    assert.ok(validChart(c), key);
    for (const n of Object.values(c.nodes)) {
      assert.deepEqual(conditionProblems(n.condition), [], `${key} / ${n.title}`);
      if (n.parent) assert.ok(c.nodes[n.parent].children.includes(n.id));
    }
  }
});

test('import accepts one chart or a full backup and rejects junk', () => {
  const c = normalizeChart(TEMPLATES.preflop.make());
  assert.equal(parseImport(JSON.stringify(c)).charts.length, 1);
  assert.equal(parseImport(JSON.stringify({ charts: { a: c, b: c } })).charts.length, 2);
  assert.throws(() => parseImport('hello'));
  assert.throws(() => parseImport('{"nodes":{}}'));
  // old v1 chart (no id/name) still loads
  const old = { rootId: 'n1', nodes: { n1: { id: 'n1', title: 'x', children: [] } } };
  assert.equal(parseImport(JSON.stringify(old)).charts[0].nodes.n1.kind, 'decision');
});
