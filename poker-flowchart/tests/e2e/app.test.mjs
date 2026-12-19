// End-to-end tests in a real browser (Chromium), desktop and phone sizes.
// Run with: npm run test:e2e   (builds first)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { startServer } from '../../scripts/serve.mjs';

const { chromium, devices } = createRequire(import.meta.url)('playwright');
const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const PORT = 8765;
const URL = `http://127.0.0.1:${PORT}/`;
let browser, server;

before(async () => {
  server = await startServer(join(root, 'dist'), PORT);
  browser = await chromium.launch();
});
after(async () => {
  await browser.close();
  server.close();
});

const DESKTOP = { viewport: { width: 1400, height: 900 } };

/** New isolated browser context + page that records errors. */
async function open(device = DESKTOP, { url = URL, init } = {}) {
  const context = await browser.newContext({ ...device, serviceWorkers: 'block' });
  if (init) await context.addInitScript(init);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    // On Android the app probes for a hosted APK; the test server has none, so that 404 is expected.
    if (m.type() === 'error' && !(m.location().url || '').endsWith('poker-flowchart.apk')) errors.push(m.text());
  });
  await page.goto(url);
  await page.waitForSelector('.node');
  const done = async () => {
    assert.deepEqual(errors, [], 'no page errors');
    await context.close();
  };
  return { page, context, errors, done };
}

const chart = (page) => page.evaluate(() => JSON.parse(JSON.stringify(window.__flowchart.chart)));
/** Select a node the way a user would: search for it, which selects and centres it. */
async function selectByTitle(page, title) {
  if (await page.isHidden('#searchbar')) await page.click('#btn-search');
  await page.fill('#search-input', title);
  // Several boxes can match; step through the matches until the exact title is selected.
  for (let i = 0; i < 60; i++) {
    const sel = await page.evaluate(() => window.__flowchart.node(window.__flowchart.selectedId).title);
    if (sel === title) break;
    await page.press('#search-input', 'Enter');
  }
  const n = await page.evaluate(() => JSON.parse(JSON.stringify(window.__flowchart.node(window.__flowchart.selectedId))));
  assert.equal(n.title, title);
  await page.click('#search-close');
  return n;
}
async function tab(page, name) { await page.click(`.tab[data-tab=${name}]`); }
async function pickCards(page, cards) { for (const c of cards) await page.click(`.cp-card[data-card="${c}"]`); }

test('loads with two starter charts and no errors', async () => {
  const { page, done } = await open();
  assert.equal(await page.title(), 'Poker Flowchart');
  const names = await page.evaluate(() => Object.values(window.__flowchart.state.charts).map((c) => c.name));
  assert.equal(names.length, 2);
  assert.match(await page.textContent('#chart-name'), /Preflop/);
  assert.ok((await page.locator('.node').count()) > 30);
  await done();
});

test('editing a node: title, recommendation, notes, undo', async () => {
  const { page, done } = await open();
  const n = await selectByTitle(page, 'Hero in the Cutoff');
  const oldNotes = n.notes;
  await page.fill('#f-title', 'CO opens');
  await page.fill('#f-rec', 'Open 2.3bb');
  await page.fill('#f-notes', 'my note');
  let now = (await chart(page)).nodes[n.id];
  assert.equal(now.title, 'CO opens');
  assert.equal(now.recommendation, 'Open 2.3bb');
  assert.ok(await page.locator('.node.selected', { hasText: 'CO opens' }).isVisible());
  // each field is one undo step
  await page.click('#btn-undo');
  await page.click('#btn-undo');
  now = (await chart(page)).nodes[n.id];
  assert.equal(now.notes, oldNotes);
  assert.equal(now.recommendation, '');
  assert.equal(now.title, 'CO opens');
  await page.click('#btn-undo');
  assert.equal((await chart(page)).nodes[n.id].title, 'Hero in the Cutoff');
  await done();
});

test('condition chips and warnings', async () => {
  const { page, done } = await open();
  const n = await selectByTitle(page, 'Hero in the Cutoff');
  assert.equal(await page.inputValue('#f-cond-type'), 'position');
  await page.click('#cond-chips .chip:text-is("BTN")');
  assert.equal((await chart(page)).nodes[n.id].condition.value, 'CO, BTN');
  await page.click('#cond-chips .chip:text-is("CO")');
  assert.equal((await chart(page)).nodes[n.id].condition.value, 'BTN');
  await page.fill('#f-cond-value', 'BTN, Dealer');
  assert.match(await page.textContent('#f-cond-warn'), /Unknown: "dealer"/);
  await page.selectOption('#f-cond-type', 'board');
  assert.equal((await chart(page)).nodes[n.id].condition.value, '');
  await page.click('#cond-chips .chip:text-is("Dry")');
  await page.click('#cond-chips .chip:text-is("Paired")');
  assert.equal((await chart(page)).nodes[n.id].condition.value, 'Dry, Paired');
  await done();
});

test('range grid: tap, drag, presets, text', async () => {
  const { page, done } = await open();
  const n = await selectByTitle(page, 'Shove');
  await page.click('#btn-grid');
  await page.click('#rg-clear');
  assert.match(await page.textContent('#rg-summary'), /^0 hand types/);
  // tap AA and KK
  await page.click('.rg-cell[data-code="AA"]');
  await page.click('.rg-cell[data-code="KK"]');
  // drag along the AKs → ATs row
  const box = async (c) => page.locator(`.rg-cell[data-code="${c}"]`).boundingBox();
  const a = await box('AKs'), b = await box('ATs');
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 8 });
  await page.mouse.up();
  assert.equal(await page.inputValue('#rg-text'), 'KK+, ATs+');
  assert.match(await page.textContent('#rg-summary'), /6 hand types · 28 combos/);
  // tapping an "on" cell removes it
  await page.click('.rg-cell[data-code="KK"]');
  assert.equal(await page.inputValue('#rg-text'), 'AA, ATs+');
  // typing updates the grid
  await page.fill('#rg-text', 'QQ+, AK');
  assert.equal(await page.locator('.rg-cell.on').count(), 5);
  await page.click('#rg-presets .chip:has-text("Small pairs")');
  assert.equal(await page.inputValue('#rg-text'), 'QQ+, 55-22, AK');
  await page.click('#rg-done');
  assert.equal((await chart(page)).nodes[n.id].condition.value, 'QQ+, 55-22, AK');
  assert.match(await page.textContent('#f-cond-help'), /9 hand types · 58 combos/);
  await done();
});

test('generate branches, add child, copy/paste, move, duplicate, delete', async () => {
  const { page, done } = await open();
  const n = await selectByTitle(page, 'Villain calls');
  await page.selectOption('#g-type', 'board');
  await page.click('#btn-generate');
  let c = await chart(page);
  const kids = c.nodes[n.id].children.map((id) => c.nodes[id]);
  assert.deepEqual(kids.map((k) => k.condition.value), ['Paired', 'Dry', 'Wet']);
  assert.deepEqual(kids.map((k) => k.title), ['Paired board', 'Dry board', 'Wet board']);

  // add a child under the first generated branch, give it a made-hand condition
  await page.click(`.node[data-id="${kids[0].id}"]`, { force: true });
  await page.click('#btn-add-child');
  assert.equal(await page.inputValue('#f-cond-type'), 'custom');
  await page.fill('#f-title', 'Full house');
  await page.selectOption('#f-cond-type', 'made');
  await page.click('#cond-chips .chip:text-is("Full house")');

  // copy the "Paired board" branch and paste it under "Wet board"
  await page.click(`.node[data-id="${kids[0].id}"]`, { force: true });
  await page.click('#btn-copy');
  await page.click(`.node[data-id="${kids[2].id}"]`, { force: true });
  await page.click('#btn-paste');
  c = await chart(page);
  const pasted = c.nodes[c.nodes[kids[2].id].children[0]];
  assert.equal(pasted.title, 'Paired board');
  assert.equal(c.nodes[pasted.children[0]].title, 'Full house');
  assert.notEqual(pasted.id, kids[0].id);

  // move Wet board left, then duplicate it
  await page.click(`.node[data-id="${kids[2].id}"]`, { force: true });
  await page.click('#btn-left');
  c = await chart(page);
  assert.deepEqual(c.nodes[n.id].children, [kids[0].id, kids[2].id, kids[1].id]);
  await page.click('#btn-dup');
  c = await chart(page);
  assert.equal(c.nodes[n.id].children.length, 4);
  assert.equal(c.nodes[c.nodes[n.id].children[2]].title, 'Wet board (copy)');

  // delete with confirmation: cancel keeps it, OK removes it and its children
  const before = Object.keys(c.nodes).length;
  await page.click('#btn-delete');
  await page.click('#modal-confirm button:text("Cancel")');
  assert.equal(Object.keys((await chart(page)).nodes).length, before);
  await page.click('#btn-delete');
  await page.click('#confirm-ok');
  assert.equal(Object.keys((await chart(page)).nodes).length, before - 3);
  await page.click('#btn-undo');
  assert.equal(Object.keys((await chart(page)).nodes).length, before);
  await done();
});

test('play preflop: matching, auto-follow, save hand, reopen from Hands', async () => {
  const { page, done } = await open();
  await tab(page, 'play');
  await page.selectOption('#p-position', 'BTN');
  await page.selectOption('#p-villain', 'Calling Station');
  await pickCards(page, ['As', 'Ks']);
  assert.equal(await page.inputValue('#p-cards'), 'As Ks');
  assert.match(await page.textContent('#p-facts'), /AKs/);
  // root branches are actions: user picks
  assert.equal(await page.locator('#p-choices .choice.best').count(), 0);
  await page.click('#p-choices .choice:has-text("Folds to Hero")');
  // stack (100) rules out push/fold; BTN branch is suggested
  assert.match(await page.textContent('#p-choices .choice.best'), /Button/);
  await page.click('#p-auto');
  assert.match(await page.textContent('#p-current'), /Raise to 3bb, value-heavy/);
  // short stack goes to push/fold instead
  await page.click('#p-restart');
  await page.fill('#p-stack', '12');
  await page.click('#p-choices .choice:has-text("Folds to Hero")');
  await page.click('#p-auto');
  assert.match(await page.textContent('#p-current'), /All-in/);
  await page.fill('#p-note', 'shoved AKs');
  await page.click('#p-save');
  await tab(page, 'hands');
  assert.equal(await page.locator('.hand-item').count(), 1);
  assert.match(await page.textContent('.hand-item'), /All-in/);
  assert.match(await page.textContent('.hand-item'), /shoved AKs/);
  // New hand resets cards, board and path but keeps the villain and position; next cards go to hero
  await tab(page, 'play');
  await page.click('#p-clear');
  assert.equal(await page.inputValue('#p-cards'), '');
  assert.equal(await page.evaluate(() => window.__flowchart.play.path.length), 1);
  assert.equal(await page.inputValue('#p-villain'), 'Calling Station');
  assert.equal(await page.inputValue('#p-position'), 'BTN');
  await pickCards(page, ['Qd', 'Qc']);
  assert.equal(await page.inputValue('#p-cards'), 'Qd Qc');
  assert.equal(await page.inputValue('#p-board'), '');
  // reopen the saved hand
  await tab(page, 'hands');
  await page.click('.hand-item button:text("Open")');
  assert.equal(await page.inputValue('#p-cards'), 'As Ks');
  assert.match(await page.textContent('#p-current'), /All-in/);
  await done();
});

test('play postflop chart: board, made hand, in position, needs-info hint', async () => {
  const { page, done } = await open();
  await page.click('#chart-name');
  await page.click('.lib-item[data-name^="Postflop"] button:text("Open")');
  assert.match(await page.textContent('#chart-name'), /Postflop/);
  await tab(page, 'play');
  await page.selectOption('#p-position', 'BTN');
  await pickCards(page, ['Ah', 'Kd', 'Ks', '7h', '2c']); // picker moves to the board after 2 cards
  assert.equal(await page.inputValue('#p-board'), 'Ks 7h 2c');
  assert.match(await page.textContent('#p-facts'), /Flop · Top pair \+ TPTK/);
  assert.match(await page.textContent('#p-facts'), /Dry/);
  await page.click('#p-auto');
  // stopped: needs villain position for IP / OOP
  assert.match(await page.textContent('#p-choices'), /Fill in "In \/ out of position"/);
  await page.selectOption('#p-villainPosition', 'BB');
  await page.click('#p-auto');
  assert.match(await page.textContent('#p-current'), /Top pair or better/);
  assert.match(await page.textContent('#p-current'), /Bet 33%/);
  // turn brings a flush card: different line
  await page.click('#p-restart');
  await page.fill('#p-board', 'Ks 7h 2h 9h');
  await page.click('#p-auto');
  assert.match(await page.textContent('#p-current'), /Check \(pot control\)/);
  // a board that clashes with hero's cards is rejected
  await page.fill('#p-board', 'Ah 7h 2c');
  assert.match(await page.textContent('#p-facts'), /board needs 3, 4 or 5 different cards/);
  await done();
});

test('practice deals spots, scores answers, and opens them in Play', async () => {
  const { page, done } = await open();
  await tab(page, 'practice');
  for (let i = 0; i < 25; i++) {
    await page.click(i === 0 ? '#q-deal' : '#q-result button:text("Next hand")');
    const opts = page.locator('#q-options .choice');
    assert.ok(await opts.count() >= 2, 'has answer options');
    await opts.nth(i % (await opts.count())).click();
    assert.match(await page.textContent('#q-result .verdict'), /Correct|Not quite/);
    assert.equal(await page.locator('#q-options .choice.best').count(), 1);
  }
  const p = await page.evaluate(() => window.__flowchart.state.practice);
  assert.equal(p.played, 25);
  assert.equal(await page.textContent('#q-played'), '25');
  // the right answer is the recommendation at the end of the highlighted path
  const ok = await page.evaluate(() => {
    const a = window.__flowchart;
    const t = a.highlight.target;
    return a.chart.nodes[t].recommendation === document.querySelector('#q-options .choice.best').textContent.trim();
  });
  assert.ok(ok);
  await page.click('#q-result button:text("Open in Play")');
  assert.ok(await page.isVisible('#tab-play'));
  await page.click('#q-reset').catch(() => {}); // hidden on this tab; fine
  // practice also works on the postflop chart
  await page.click('#chart-name');
  await page.click('.lib-item[data-name^="Postflop"] button:text("Open")');
  await tab(page, 'practice');
  for (let i = 0; i < 10; i++) {
    await page.click('#q-deal');
    assert.ok(await page.locator('.spot-group').count() >= 1);
    await page.locator('#q-options .choice').first().click();
  }
  await done();
});

test('charts library: create, rename, copy, delete, and it all persists', async () => {
  const { page, done } = await open();
  await page.click('#btn-menu');
  await page.click('#menu-charts');
  await page.selectOption('#lib-template', 'blank');
  await page.click('#lib-new');
  assert.equal(await page.textContent('#chart-name'), 'New chart');
  assert.equal(await page.locator('.node').count(), 1);
  await page.click('#chart-name');
  const active = page.locator('.lib-item.active .lib-name');
  await active.fill('Home game');
  await active.press('Enter');
  await page.locator('.lib-item.active button:text("Copy")').click();
  assert.equal(await page.locator('.lib-item').count(), 4);
  await page.locator('.lib-item[data-name="Home game (copy)"] button:text("Delete")').click();
  await page.click('#confirm-ok');
  assert.equal(await page.locator('.lib-item').count(), 3);
  await page.click('#modal-library button:text("Close")');
  assert.equal(await page.textContent('#chart-name'), 'Home game');
  // edit and reload
  await page.click('#btn-add-child');
  await page.fill('#f-title', 'Persist me');
  await page.reload();
  await page.waitForSelector('.node');
  assert.equal(await page.textContent('#chart-name'), 'Home game');
  assert.ok(await page.locator('.node', { hasText: 'Persist me' }).count());
  await done();
});

test('share: copy text, load a pasted chart and a backup, reject junk', async () => {
  const { page, context, done } = await open();
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.click('#btn-menu');
  await page.click('#menu-share');
  const text = await page.inputValue('#share-out');
  assert.equal(JSON.parse(text).name, 'Preflop 6-max (100bb)');
  await page.click('#share-copy');
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), text);
  await page.fill('#share-in', 'not a chart');
  await page.click('#share-load');
  assert.match(await page.textContent('#share-status'), /isn't a saved chart/);
  await page.fill('#share-in', text);
  await page.click('#share-load');
  assert.ok(await page.isHidden('#modal-share'));
  assert.equal(await page.evaluate(() => Object.keys(window.__flowchart.state.charts).length), 3);
  // backup of everything loads as extra charts
  const backup = await page.evaluate(() => JSON.stringify({ charts: window.__flowchart.state.charts, hands: [] }));
  await page.click('#btn-menu');
  await page.click('#menu-share');
  await page.fill('#share-in', backup);
  await page.click('#share-load');
  assert.equal(await page.evaluate(() => Object.keys(window.__flowchart.state.charts).length), 6);
  await done();
});

test('charts saved by the first version are migrated', async () => {
  const old = { rootId: 'n1', nextId: 3, nodes: {
    n1: { id: 'n1', parent: null, title: 'Old root', kind: 'situation', condition: { type: 'none', value: '' }, recommendation: '', notes: '', children: ['n2'] },
    n2: { id: 'n2', parent: 'n1', title: 'Old child', kind: 'action', condition: { type: 'position', value: 'BTN' }, recommendation: 'Raise', notes: '', children: [] },
  } };
  const { page, done } = await open(DESKTOP, {
    init: `if (!localStorage.getItem('poker-flowchart-v2')) localStorage.setItem('poker-flowchart-v1', ${JSON.stringify(JSON.stringify(old))});`,
  });
  assert.equal(await page.textContent('#chart-name'), 'My chart');
  assert.ok(await page.locator('.node', { hasText: 'Old child' }).count());
  assert.equal(await page.evaluate(() => Object.keys(window.__flowchart.state.charts).length), 3);
  await done();
});

test('menu actions, help, search, keyboard and the Android back hook', async () => {
  const { page, done } = await open();
  await page.click('#btn-menu');
  await page.click('#menu-collapse');
  assert.equal(await page.locator('.node').count(), 3);
  await page.click('#btn-menu');
  await page.click('#menu-expand');
  assert.ok((await page.locator('.node').count()) > 30);
  await page.click('#btn-menu');
  await page.click('#menu-help');
  assert.ok(await page.isVisible('#modal-help'));
  assert.equal(await page.evaluate(() => window.__handleBack()), true);
  assert.ok(await page.isHidden('#modal-help'));
  await page.keyboard.press('Control+f');
  await page.fill('#search-input', 'fold');
  assert.match(await page.textContent('#search-count'), /1 of \d+/);
  await page.click('#search-next');
  assert.match(await page.textContent('#search-count'), /2 of/);
  assert.equal(await page.evaluate(() => window.__handleBack()), true); // closes search
  assert.equal(await page.evaluate(() => window.__handleBack()), false); // nothing left: app may exit
  // reset to sample is undoable
  await selectByTitle(page, 'Fold');
  await page.click('#btn-delete');
  const n = Object.keys((await chart(page)).nodes).length;
  await page.click('#btn-menu');
  await page.click('#menu-reset');
  await page.click('#confirm-ok');
  assert.equal(Object.keys((await chart(page)).nodes).length, n + 1);
  await page.keyboard.press('Control+z');
  assert.equal(Object.keys((await chart(page)).nodes).length, n);
  await done();
});

for (const [name, device] of [['iPhone 13', devices['iPhone 13']], ['Pixel 7', devices['Pixel 7']], ['iPhone SE', devices['iPhone SE']]]) {
  test(`phone layout fits the screen: ${name}`, async () => {
    const { page, done } = await open(device);
    const overflow = () => page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    assert.equal(await overflow(), false, 'edit tab');
    for (const t of ['play', 'practice', 'hands', 'edit']) {
      await tab(page, t);
      assert.equal(await overflow(), false, t);
    }
    await tab(page, 'practice');
    await page.click('#q-deal');
    assert.equal(await overflow(), false, 'practice spot');
    await tab(page, 'edit');
    await selectByTitle(page, 'Open');
    await page.click('#btn-grid');
    const grid = await page.locator('#rg-grid').boundingBox();
    const vw = await page.evaluate(() => window.innerWidth);
    assert.ok(grid.x >= 0 && grid.x + grid.width <= vw, 'range grid fits');
    await page.click('#modal-range button:text("Cancel")');
    for (const m of ['menu-charts', 'menu-share', 'menu-help']) {
      await page.click('#btn-menu');
      await page.click('#' + m);
      assert.equal(await overflow(), false, m);
      await page.evaluate(() => window.__handleBack());
    }
    // tapping a node on a phone offers a shortcut down to the editor
    const visibleId = await page.evaluate(() => {
      const vp = document.getElementById('viewport').getBoundingClientRect();
      const n = [...document.querySelectorAll('.node')].find((e) => {
        const r = e.getBoundingClientRect();
        return r.left >= vp.left && r.right <= vp.right && r.top >= vp.top && r.bottom <= vp.bottom;
      });
      return n.dataset.id;
    });
    await page.locator(`.node[data-id="${visibleId}"]`).tap();
    assert.ok(await page.isVisible('#jump-edit'));
    await page.click('#jump-edit');
    await page.waitForFunction(() => window.scrollY > 100);
    await done();
  });
}

test('touch: one-finger drag pans, two-finger pinch zooms (Pixel 7)', async () => {
  const { page, context, done } = await open(devices['Pixel 7']);
  const cdp = await context.newCDPSession(page);
  const vp = await page.locator('#viewport').boundingBox();
  const cx = vp.x + vp.width / 2, cy = vp.y + vp.height / 2;
  const view = () => page.evaluate(() => ({ ...window.__flowchart.view }));
  const touch = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });

  const v0 = await view();
  await touch('touchStart', [[cx, cy]]);
  for (let i = 1; i <= 8; i++) await touch('touchMove', [[cx + i * 10, cy + i * 5]]);
  await touch('touchEnd', []);
  const v1 = await view();
  assert.ok(Math.abs(v1.x - v0.x - 80) < 2 && Math.abs(v1.y - v0.y - 40) < 2, `panned ${v1.x - v0.x},${v1.y - v0.y}`);
  assert.equal(v1.k, v0.k);

  await touch('touchStart', [[cx - 30, cy], [cx + 30, cy]]);
  for (let i = 1; i <= 8; i++) await touch('touchMove', [[cx - 30 - i * 8, cy], [cx + 30 + i * 8, cy]]);
  await touch('touchEnd', []);
  const v2 = await view();
  assert.ok(v2.k > v1.k * 1.8, `zoomed ${v1.k} → ${v2.k}`);
  // a drag that ends on a node must not select it
  const sel = await page.evaluate(() => window.__flowchart.selectedId);
  const nodeBox = await page.locator('.node').first().boundingBox();
  await touch('touchStart', [[nodeBox.x + 20, nodeBox.y + 20]]);
  for (let i = 1; i <= 5; i++) await touch('touchMove', [[nodeBox.x + 20 + i * 12, nodeBox.y + 20]]);
  await touch('touchEnd', []);
  assert.equal(await page.evaluate(() => window.__flowchart.selectedId), sel);
  await done();
});

test('offline: installs a service worker and works with no connection', async () => {
  const context = await browser.newContext(DESKTOP);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(URL);
  await page.waitForSelector('.node');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload(); // now controlled by the service worker
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  const manifest = await page.evaluate(() => fetch('manifest.webmanifest').then((r) => r.json()));
  assert.equal(manifest.display, 'standalone');
  for (const icon of manifest.icons) {
    assert.equal(await page.evaluate((src) => fetch(src).then((r) => r.status), icon.src), 200);
  }
  await page.fill('#f-title', 'Edited before going offline');
  await context.setOffline(true);
  await page.reload();
  await page.waitForSelector('.node');
  assert.ok(await page.locator('.node', { hasText: 'Edited before going offline' }).count());
  await tab(page, 'practice');
  await page.click('#q-deal');
  assert.ok(await page.locator('#q-options .choice').count() >= 2);
  // a fresh tab opened while offline also works
  const page2 = await context.newPage();
  await page2.goto(URL);
  await page2.waitForSelector('.node');
  assert.deepEqual(errors, []);
  await context.close();
});

test('single-file build works when opened straight from a file', async () => {
  const { page, done } = await open(DESKTOP, { url: 'file://' + join(root, 'dist/single/poker-flowchart.html') });
  await tab(page, 'play');
  await pickCards(page, ['Qh', 'Qd']);
  assert.match(await page.textContent('#p-facts'), /QQ/);
  await done();
});

test('inside the Android app: native share/copy bridge, back button, no service worker', async () => {
  const { page, done } = await open(devices['Pixel 7'], {
    init: `window.__calls = []; window.AndroidBridge = {
      shareText: (t, x) => window.__calls.push(['share', t, x.length]),
      copyText: (x) => window.__calls.push(['copy', x.length]) };`,
  });
  await page.click('#btn-menu');
  await page.click('#menu-share');
  await page.click('#share-send');
  await page.click('#share-copy');
  const calls = await page.evaluate(() => window.__calls);
  assert.equal(calls[0][0], 'share');
  assert.equal(calls[0][1], 'Preflop 6-max (100bb)');
  assert.ok(calls[0][2] > 1000);
  assert.equal(calls[1][0], 'copy');
  // what MainActivity.onBackPressed runs
  const back = "(window.__handleBack && window.__handleBack()) ? 'yes' : 'no'";
  assert.equal(await page.evaluate(back), 'yes');
  assert.ok(await page.isHidden('#modal-share'));
  assert.equal(await page.evaluate(back), 'no');
  assert.equal(await page.evaluate(() => navigator.serviceWorker.getRegistrations().then((r) => r.length)), 0);
  assert.ok(await page.isHidden('#menu-install'));
  await done();
});

/* ---------- Focus mode ---------- */
const stage = '#focus-stage .fstage:last-child';
const arcLabels = (page) => page.$$eval(`${stage} .farc`, (g) => g.map((x) => x.getAttribute('aria-label')));
async function tapArc(page, label) {
  await page.locator(`${stage} .farc[aria-label="${label}"]`).tap();
  await page.waitForFunction(() => document.querySelectorAll('#focus-stage .fstage').length === 1 && !document.getAnimations().length);
}
const centre = (page) => page.textContent(`${stage} .fc-text, ${stage} .fcircle-small`);

for (const [name, device] of [['iPhone 13', devices['iPhone 13']], ['Pixel 7', devices['Pixel 7']], ['iPhone SE', devices['iPhone SE']]]) {
  test(`focus mode: a preflop hand in a few big taps (${name})`, async () => {
    const { page, done } = await open(device);
    await page.click('#btn-focus');
    assert.ok(await page.isVisible('#focus'));
    assert.equal(await page.textContent('#focus-ask'), 'What happened?');
    assert.deepEqual(await arcLabels(page), ['Action folds to Hero', 'Villain opens, action on Hero']);
    await tapArc(page, 'Action folds to Hero');
    assert.equal(await page.textContent('#focus-ask'), 'Your position?');
    assert.deepEqual(await arcLabels(page), ['Early', 'Middle', 'CO', 'BTN', 'SB']); // 100bb: push/fold is skipped
    await tapArc(page, 'BTN');
    assert.equal(await page.textContent('#focus-ask'), 'Tap your two cards');
    await page.locator('.frank[data-r="A"]').tap();
    await page.locator('.frank[data-r="J"]').tap();
    await page.locator('.fso button:text("Suited")').tap();
    await page.waitForFunction(() => document.querySelectorAll('#focus-stage .fstage').length === 1);
    assert.equal(await page.textContent('#focus-ask'), 'Villain style?');
    await tapArc(page, 'Calling Station, Fish');
    assert.match(await centre(page), /Raise to 3bb, value-heavy/);
    // the follow-ups from the sketch: what the villain does next
    assert.deepEqual(await arcLabels(page), ['Villain reraises', 'Villain calls', 'Villain goes all-in']);
    await tapArc(page, 'Villain reraises');
    assert.match(await centre(page), /4-bet QQ\+/);
    assert.equal(await page.textContent('#focus-ask'), 'Hand still going?'); // if he calls your 4-bet, there's a flop
    assert.deepEqual(await arcLabels(page), ['Deal the flop']);
    // nothing spills off the screen; every curved button is fully visible and big enough to tap
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false);
    // Back goes one choice at a time
    await page.locator('#focus-back').tap();
    await page.waitForFunction(() => document.querySelectorAll('#focus-stage .fstage').length === 1 && !document.getAnimations().length);
    assert.deepEqual(await arcLabels(page), ['Villain reraises', 'Villain calls', 'Villain goes all-in']);
    const vw = await page.evaluate(() => innerWidth);
    for (const g of await page.locator(`${stage} .farc`).all()) {
      const b = await g.boundingBox();
      assert.ok(b.x >= 0 && b.x + b.width <= vw + 1, 'arc inside the screen');
      assert.ok(b.width >= 44 && b.height >= 44, 'arc is a big target');
    }
    // next hand: villain remembered, so it's position + 3 card taps to the play
    await page.locator('#focus-next').tap();
    await tapArc(page, 'Action folds to Hero');
    await tapArc(page, 'BTN');
    await page.locator('.frank[data-r="K"]').tap();
    await page.locator('.frank[data-r="K"]').tap(); // a pair needs no suited/offsuit step
    await page.waitForFunction(() => document.querySelectorAll('#focus-stage .fstage').length === 1);
    assert.match(await centre(page), /Raise to 3bb, value-heavy/);
    assert.match(await page.textContent('#fchip-villain'), /Calling Station/);
    // leaving and reopening keeps you in focus mode (it reopens there after a reload)
    await page.reload();
    await page.waitForSelector('#focus:not([hidden])');
    assert.equal(await page.evaluate(() => window.__handleBack()), true); // back on a fresh hand: leaves focus
    assert.ok(await page.isHidden('#focus'));
    await done();
  });
}

test('focus mode: flop chart asks for cards with suits, the board, then position', async () => {
  const { page, done } = await open(devices['Pixel 7']);
  await page.click('#chart-name');
  await page.click('.lib-item[data-name^="Postflop"] button:text("Open")');
  await page.click('#btn-focus');
  assert.equal(await page.textContent('#focus-ask'), 'Tap your two cards');
  const card = async (r, s) => { await page.locator(`.frank[data-r="${r}"]`).tap(); await page.locator(`.fsuit[data-s="${s}"]`).tap(); };
  await card('A', 'h'); await card('K', 'd');
  await page.waitForFunction(() => document.querySelectorAll('#focus-stage .fstage').length === 1);
  assert.equal(await page.textContent('#focus-ask'), 'Tap the board cards');
  assert.match(await page.textContent('.fpick-title'), /Flop cards/);
  // cards already used can't be picked again
  await page.locator('.frank[data-r="A"]').tap();
  assert.ok(await page.locator('.fsuit[data-s="h"]').isDisabled());
  await page.locator('.fsuit[data-s="s"]').tap(); // A♠ on the board
  await card('7', 'h'); await card('2', 'c');
  await page.waitForFunction(() => document.querySelectorAll('#focus-stage .fstage').length === 1);
  assert.equal(await page.textContent('#focus-ask'), 'Are you in position?');
  await tapArc(page, 'IP');
  assert.match(await centre(page), /Bet 33%/);
  // add the turn: a flush card changes the advice
  assert.deepEqual(await arcLabels(page), ['Deal the turn']);
  await tapArc(page, 'Deal the turn');
  await card('9', 'h');
  await page.waitForFunction(() => document.querySelectorAll('#focus-stage .fstage').length === 1);
  assert.match(await page.textContent('#focus-cards'), /A♥K♦A♠7♥2♣9♥/);
  // the turn chart needs IP/OOP again for draws; with top pair it goes straight to the play
  assert.match(await centre(page), /Bet 50-66%|Check \(pot control\)|Bet 66-75%/);
  // session chips: change the stack and villain in big buttons
  await page.locator('#fchip-stack').tap();
  await page.locator('#fs-body .fbig:text-is("20")').tap();
  await page.locator('#fs-body .fbig:text-is("Maniac")').tap();
  await page.locator('#fs-done').tap();
  assert.equal(await page.textContent('#fchip-stack'), '20bb');
  assert.equal(await page.textContent('#fchip-villain'), 'vs Maniac');
  await done();
});

test('focus mode: one hand all the way from preflop to the river', async () => {
  const { page, done } = await open(devices['iPhone 13']);
  const settle = () => page.waitForFunction(() => document.querySelectorAll('#focus-stage .fstage').length === 1 && !document.getAnimations().length);
  const card = async (r, s) => { await page.locator(`.frank[data-r="${r}"]`).tap(); await page.locator(`.fsuit[data-s="${s}"]`).tap(); };
  await page.click('#btn-focus');
  // Preflop: 2 arc taps + 3 card taps + villain
  await tapArc(page, 'Action folds to Hero');
  await tapArc(page, 'BTN');
  await page.locator('.frank[data-r="A"]').tap();
  await page.locator('.frank[data-r="J"]').tap();
  await page.locator('.fso button:text("Suited")').tap();
  await settle();
  await tapArc(page, 'Calling Station, Fish');
  assert.match(await centre(page), /Raise to 3bb/);
  assert.match(await page.textContent('#focus-cards'), /AJs/); // suits not asked yet
  await tapArc(page, 'Villain calls');
  assert.match(await centre(page), /See the flop/);
  assert.deepEqual(await arcLabels(page), ['Deal the flop']);
  await tapArc(page, 'Deal the flop');
  // Flop: three board cards, then the suits of AJ (suited = one tap)
  assert.match(await page.textContent('.fpick-title'), /Flop cards/);
  await card('K', 'd'); await card('7', 'c'); await card('2', 's');
  await settle();
  assert.equal(await page.textContent('#focus-ask'), 'Tap your suits');
  // no A or J is on the board, so every suit is possible
  for (const x of ['s', 'h', 'd', 'c']) assert.equal(await page.locator(`.fsuit[data-s="${x}"]`).isDisabled(), false);
  await page.locator('.fsuit[data-s="h"]').tap();
  await settle();
  assert.match(await page.textContent('#fchip-chart'), /Postflop/);
  assert.match(await page.textContent('#focus-cards'), /A♥J♥K♦7♣2♠/);
  assert.equal(await page.textContent('#focus-ask'), 'Are you in position?');
  await tapArc(page, 'IP');
  assert.match(await centre(page), /Check back/); // dry board, nothing, vs a calling station
  assert.deepEqual(await arcLabels(page), ['Deal the turn']);
  // Turn: one card; IP is remembered
  await tapArc(page, 'Deal the turn');
  await card('J', 'd');
  await settle();
  assert.match(await centre(page), /Check, give up/); // middle pair, no draw
  await tapArc(page, 'Deal the river');
  await card('3', 'h');
  await settle();
  assert.match(await centre(page), /Check; call small bets only/); // weak pair on the river
  assert.equal(await page.textContent('#focus-ask'), 'Done. Next hand?');
  assert.equal(await page.locator(`${stage} .farc`).count(), 0);
  // Back steps through the streets, then Next hand returns to the preflop chart
  await page.locator('#focus-back').tap();
  await settle();
  assert.match(await centre(page), /Check, give up/); // back on the turn's play
  assert.deepEqual(await arcLabels(page), ['Deal the river']);
  await page.locator('#focus-next').tap();
  await settle();
  assert.match(await page.textContent('#fchip-chart'), /Preflop/);
  assert.deepEqual(await arcLabels(page), ['Action folds to Hero', 'Villain opens, action on Hero']);
  assert.equal(await page.isHidden('#focus-cards'), true);
  // a folded hand ends there: no "Deal the flop"
  await tapArc(page, 'Action folds to Hero');
  await tapArc(page, 'Early');
  await page.locator('.frank[data-r="7"]').tap();
  await page.locator('.frank[data-r="2"]').tap();
  await page.locator('.fso button:text("Offsuit")').tap();
  await settle();
  assert.match(await centre(page), /Fold/);
  assert.equal(await page.textContent('#focus-ask'), 'Done. Next hand?');
  await done();
});
