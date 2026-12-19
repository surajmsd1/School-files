// Plays scripted hands through Focus mode the way a lazy player would, logging every screen.
const { chromium, devices } = require('playwright');
const fs = require('fs');
const [S, url] = process.argv.slice(2);
const GROUP = { UTG: 'Early', 'UTG+1': 'Early', MP: 'Middle', LJ: 'Middle', HJ: 'Middle' };

const HANDS = [
  { id: 'A', what: 'Button, AJ suited vs a calling station; he calls; full board', first: 'Action folds to Hero', position: 'BTN', hole: 'AJ', suited: true, suits: ['h'], villain: 'Calling Station', reactions: ['Villain calls'], relpos: 'IP', board: ['Kd', '7c', '2s', 'Jd', '3h'] },
  { id: 'B', what: 'Under the gun with 7-2 offsuit (should be an instant fold)', first: 'Action folds to Hero', position: 'UTG', hole: '72', suited: false, villain: 'Calling Station' },
  { id: 'C', what: 'Cutoff, KQ suited, villain reraises (3-bets)', first: 'Action folds to Hero', position: 'CO', hole: 'KQ', suited: true, villain: 'TAG', reactions: ['Villain reraises'] },
  { id: 'D', what: 'Button, pocket queens, villain shoves all-in', first: 'Action folds to Hero', position: 'BTN', hole: 'QQ', villain: 'Maniac', reactions: ['Villain goes all-in'] },
  { id: 'E', what: 'Hijack (HJ) with ATs: is there an HJ button?', first: 'Action folds to Hero', position: 'HJ', hole: 'AT', suited: true, villain: 'TAG', reactions: ['Villain calls'], relpos: 'OOP', board: ['Th', '9h', '4c'], suits: ['s'] },
  { id: 'F', what: 'Villain opens, I have JT suited and call; then a flop', first: 'Villain opens, action on Hero', hole: 'JT', suited: true, suits: ['c'], villain: 'TAG', relpos: 'IP', board: ['Js', '8d', '3h', 'Kc'] },
  { id: 'G', what: 'Villain (a nit) opens, I have 77', first: 'Villain opens, action on Hero', hole: '77', suits: ['s', 'd'], villain: 'Nit', relpos: 'IP', board: ['7h', 'Kd', '2c'] },
  { id: 'H', what: 'Wet flop, top pair, in position vs a Maniac (he just calls)', first: 'Action folds to Hero', position: 'BTN', hole: 'KQ', suited: false, suits: ['s', 'd'], villain: 'Maniac', reactions: ['Villain calls'], relpos: 'IP', board: ['Kh', 'Jh', 'Tc', '2d', '5s'] },
  { id: 'I', what: 'Wet flop, top pair, in position vs a Nit (he just calls)', first: 'Action folds to Hero', position: 'CO', hole: 'AK', suited: false, suits: ['s', 'd'], villain: 'Nit', reactions: ['Villain calls'], relpos: 'IP', board: ['Kh', 'Jh', 'Tc'] },
  { id: 'J', what: 'Wet flop, top pair, in position vs an unknown player', first: 'Action folds to Hero', position: 'CO', hole: 'AK', suited: false, suits: ['s', 'd'], villain: 'Unknown', reactions: ['Villain calls'], relpos: 'IP', board: ['Kh', 'Jh', 'Tc'] },
  { id: 'K', what: 'Small blind opens, big blind calls (SB is always out of position)', first: 'Action folds to Hero', position: 'SB', hole: 'A9', suited: true, suits: ['d'], villain: 'TAG', reactions: ['Villain calls'], relpos: 'OOP', board: ['9c', '5d', '2h', 'Qs', '9s'] },
  { id: 'L', what: 'Flopped a set out of position', first: 'Action folds to Hero', position: 'UTG', hole: '88', suits: ['s', 'd'], villain: 'LAG', reactions: ['Villain calls'], relpos: 'OOP', board: ['8h', 'Kc', '3d', 'Ac', '2c'] },
  { id: 'M', what: 'Villain limps in front of me (is there a button for that?)', first: 'Villain limps', position: 'CO', hole: 'AQ', suited: false, villain: 'Fish' },
  { id: 'N', what: 'I bet the flop and the villain RAISES (dry board, top pair)', first: 'Action folds to Hero', position: 'BTN', hole: 'AK', suited: false, suits: ['s', 'd'], villain: 'TAG', reactions: ['Villain calls', 'Villain raises'], relpos: 'IP', board: ['Kh', '7c', '2d'] },
];

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['iPhone 13'], serviceWorkers: 'block' });
  const p = await ctx.newPage();
  const errors = []; p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(url); await p.waitForSelector('.node');
  await p.click('#btn-focus');
  const settle = () => p.waitForFunction(() => document.querySelectorAll('#focus-stage .fstage').length === 1 && !document.getAnimations().length);
  const results = [];
  let lastVillain = null;

  for (const h of HANDS) {
    const log = []; const notes = []; let taps = 0; const board = (h.board || []).slice(); const reactions = (h.reactions || []).slice();
    const tap = async (loc) => { await loc.tap(); taps++; };
    const t0 = Date.now();
    const perStreet = { preflop: 0, flop: 0, turn: 0, river: 0 }; let street = 'preflop';
    const countStreet = (before) => { perStreet[street] += taps - before; };
    let end = 'max steps';
    for (let step = 0; step < 45; step++) {
      await settle();
      const s = await p.evaluate(() => {
        const st = document.querySelector('#focus-stage .fstage:last-child');
        const txt = st.querySelector('.fc-text, .fcircle-small');
        const clip = (e) => e && (e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1);
        return {
          ask: document.getElementById('focus-ask').textContent,
          centre: txt ? txt.innerText.replace(/\s+/g, ' ').trim() : null,
          centreClipped: clip(txt),
          arcs: [...st.querySelectorAll('.farc')].map((g) => g.getAttribute('aria-label')),
          arcsClipped: [...st.querySelectorAll('.farc-label')].filter(clip).map((e) => e.textContent),
          picker: st.querySelector('.fpick-title') ? st.querySelector('.fpick-title').textContent : null,
          quick: !!st.querySelector('.franks') && st.querySelector('.fsuits') && st.querySelector('.fsuits').hidden,
          slots: st.querySelectorAll('.fslot').length,
          villainChip: document.getElementById('fchip-villain').textContent,
          chart: document.getElementById('fchip-chart').textContent,
          cards: document.getElementById('focus-cards').innerText.replace(/\s+/g, ' '),
        };
      });
      log.push(s);
      const before = taps;
      const arc = (l) => p.locator(`#focus-stage .fstage:last-child .farc[aria-label="${l}"]`);
      if (s.picker && /suit/i.test(s.picker) && !/cards/i.test(s.picker)) {
        for (const x of h.suits) { if (await p.locator(`.fsuit[data-s="${x}"]`).isDisabled()) { notes.push(`suit ${x} blocked`); break; } await tap(p.locator(`.fsuit[data-s="${x}"]`)); }
      } else if (s.picker === 'Your cards') {
        if (s.quick) {
          await tap(p.locator(`.frank[data-r="${h.hole[0]}"]`)); await tap(p.locator(`.frank[data-r="${h.hole[1]}"]`));
          if (h.hole[0] !== h.hole[1]) await tap(p.locator(`.fso button:text("${h.suited ? 'Suited' : 'Offsuit'}")`));
        } else {
          const su = h.suited ? [h.suits[0], h.suits[0]] : h.suits;
          for (let i = 0; i < 2; i++) { await tap(p.locator(`.frank[data-r="${h.hole[i]}"]`)); await tap(p.locator(`.fsuit[data-s="${su[i]}"]`)); }
        }
      } else if (s.picker) {
        street = /Flop/.test(s.picker) ? 'flop' : /Turn/.test(s.picker) ? 'turn' : 'river';
        for (let i = 0; i < s.slots; i++) { const c = board.shift(); await tap(p.locator(`.frank[data-r="${c[0]}"]`)); await tap(p.locator(`.fsuit[data-s="${c[1]}"]`)); }
      } else if (/^Done/.test(s.ask)) { end = 'done: ' + s.centre; break; }
      else if (/No branch fits/.test(s.ask)) { end = 'DEAD END at: ' + s.centre; break; }
      else if (s.arcs.includes('Action folds to Hero')) {
        if (!s.arcs.includes(h.first)) { end = `MISSING OPTION "${h.first}" (choices: ${s.arcs.join(' / ')})`; break; }
        await tap(arc(h.first));
      } else if (s.ask === 'Your position?') {
        const label = s.arcs.includes(h.position) ? h.position : GROUP[h.position];
        if (label !== h.position) notes.push(`no "${h.position}" button; had to know it means "${label}" (choices: ${s.arcs.join(' / ')})`);
        if (!s.arcs.includes(label)) { end = `MISSING position ${h.position}`; break; }
        await tap(arc(label));
      } else if (s.ask === 'Villain style?') {
        const label = s.arcs.find((a) => a.split(', ').includes(h.villain)) || s.arcs.find((a) => /anything else/i.test(a));
        if (!s.arcs.some((a) => a.split(', ').includes(h.villain))) notes.push(`no "${h.villain}" button; picked "${label}" (choices: ${s.arcs.join(' / ')})`);
        await tap(arc(label));
      } else if (s.ask === 'Are you in position?') {
        notes.push(`asked "in position?" (hero ${h.position || 'position never asked'})`);
        await tap(arc(h.relpos));
      } else {
        // a play is on screen with villain reactions and/or "Deal the ..."
        const deal = s.arcs.find((a) => /^Deal the/.test(a));
        const want = reactions[0];
        if (want && s.arcs.includes(want)) { reactions.shift(); await tap(arc(want)); }
        else if (want && !deal) { end = `MISSING OPTION "${want}" after "${s.centre}" (choices: ${s.arcs.join(' / ') || 'none'})`; break; }
        else if (want && deal && !/calls/i.test(want)) { end = `MISSING OPTION "${want}" after "${s.centre}" (choices: ${s.arcs.join(' / ')})`; break; }
        else if (deal && board.length) { if (s.arcs.length === 1) notes.push(`extra tap: a screen whose only button is "${deal}" (after "${s.centre}")`); await tap(arc(deal)); }
        else { end = 'stopped at: ' + s.centre + (s.arcs.length ? ` (choices: ${s.arcs.join(' / ')})` : ''); break; }
      }
      countStreet(before);
    }
    const ms = Date.now() - t0;
    if (lastVillain && h.villain !== lastVillain && !log.some((s) => s.ask === 'Villain style?')) notes.push(`villain changed (${lastVillain} → ${h.villain}) but the app never asked; it used "${log[log.length - 1].villainChip}"`);
    lastVillain = (log[log.length - 1].villainChip || '').replace(/^vs /, '') || lastVillain;
    for (const s of log) {
      if (s.centreClipped) notes.push(`text cut off in the circle: "${s.centre}"`);
      for (const a of s.arcsClipped) notes.push(`button label cut off: "${a}"`);
    }
    await p.screenshot({ path: `${S}/audit/hand-${h.id}.png` });
    results.push({ id: h.id, what: h.what, end, taps, perStreet, seconds: +(ms / 1000).toFixed(1), plays: log.filter((s) => s.centre && !s.picker).map((s) => s.centre).filter((v, i, a) => a.indexOf(v) === i), questions: log.map((s) => s.picker || s.ask), notes: [...new Set(notes)], finalChart: log[log.length - 1].chart, cards: log[log.length - 1].cards });
    await p.locator('#focus-next').tap(); await settle();
  }
  // Mistake recovery: tap a wrong first rank, then try to fix it
  const fix = {};
  await p.locator('#focus-stage .farc[aria-label="Action folds to Hero"]').tap(); await settle();
  await p.locator('#focus-stage .farc[aria-label="BTN"]').tap(); await settle();
  await p.locator('.frank[data-r="K"]').tap();
  fix.undoButtonOnCardScreen = await p.locator('#focus-stage button:text-matches("undo|clear|⌫", "i")').count();
  await p.locator('#focus-back').tap(); await settle();
  fix.afterBack = await p.textContent('#focus-ask');
  fs.writeFileSync(`${S}/audit/hands.json`, JSON.stringify({ results, mistake: fix, errors }, null, 1));
  await b.close();
})();
