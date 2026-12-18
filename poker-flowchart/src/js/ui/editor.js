// Edit panel: change the selected node, its branch condition, and generate branches.
import { app } from '../app.js';
import {
  KINDS, COND_TYPES, COND_HELP, suggestionsFor, conditionProblems, POSITIONS, POSITION_NAMES,
  VILLAINS, VILLAIN_NAMES, HAND_GROUPS, ACTIONS,
} from '../poker/conditions.js';
import { parseRange, comboCount } from '../poker/cards.js';
import { $, el, button, fillSelect, askConfirm, toast } from './dom.js';
import { openRangeGrid } from './range-grid.js';
import { centerOn } from './chart-view.js';

// Types whose value is a list you build by tapping chips.
const LIST_TYPES = new Set(['position', 'villain', 'street', 'board', 'made', 'relpos']);

const GENERATORS = {
  position: {
    label: 'Hero position', kind: 'decision', title: (v) => `Hero in ${v}`,
    items: () => [...POSITIONS.map((p) => ({ value: p, label: `${p} (${POSITION_NAMES[p]})`, on: ['UTG', 'HJ', 'CO', 'BTN'].includes(p) }))],
  },
  villain: {
    label: 'Villain playstyle', kind: 'decision', title: (v) => `Villain is ${v}`,
    items: () => VILLAINS.map((v) => ({ value: v, label: VILLAIN_NAMES[v], on: ['Nit', 'LAG', 'Calling Station', 'Maniac'].includes(v) })),
  },
  cards: {
    label: 'Hero hole cards (hand groups)', kind: 'action', title: (v, it) => it.title,
    items: () => HAND_GROUPS.map((g) => ({ value: g.range, title: g.label, label: `${g.label} (${g.range})`, on: true })),
  },
  relpos: {
    label: 'In / out of position', kind: 'decision', title: (v) => (v === 'IP' ? 'Hero in position' : 'Hero out of position'),
    items: () => [{ value: 'IP', label: 'In position', on: true }, { value: 'OOP', label: 'Out of position', on: true }],
  },
  stack: {
    label: 'Stack depth', kind: 'decision', title: (v, it) => it.title,
    items: () => [
      { value: '<=15', title: 'Push/fold (15bb or less)', label: '15bb or less', on: true },
      { value: '15-40', title: 'Short stack (15-40bb)', label: '15-40bb', on: true },
      { value: '>40', title: 'Deep (over 40bb)', label: 'Over 40bb', on: true },
    ],
  },
  street: {
    label: 'Street', kind: 'decision', title: (v) => v,
    items: () => ['Flop', 'Turn', 'River'].map((s) => ({ value: s, label: s, on: true })),
  },
  board: {
    label: 'Board texture', kind: 'decision', title: (v, it) => it.title || `${v} board`,
    items: () => [
      { value: 'Paired', label: 'Paired', on: true }, { value: 'Monotone', label: 'Monotone (one suit)', on: false },
      { value: 'Dry', label: 'Dry', on: true }, { value: 'Wet', label: 'Wet', on: true },
      { value: 'any', title: 'Any other board', label: 'Any other board (fallback)', on: false },
    ],
  },
  made: {
    label: 'Hero made hand / draw', kind: 'action', title: (v, it) => it.title,
    items: () => [
      { value: 'Set+', title: 'Monster', label: 'Set or better', on: true },
      { value: 'Two pair+', title: 'Two pair+', label: 'Two pair or better', on: false },
      { value: 'Top pair+', title: 'Top pair / overpair', label: 'Top pair or better', on: true },
      { value: 'Strong draw', title: 'Strong draw', label: 'Flush draw / OESD / combo', on: true },
      { value: 'Weak pair', title: 'Weak pair', label: 'Middle, bottom or under-pair', on: true },
      { value: 'any', title: 'Air / everything else', label: 'Everything else (fallback)', on: true },
    ],
  },
  action: {
    label: 'Villain action', kind: 'decision', title: (v) => `Villain: ${v}`,
    items: () => ACTIONS.map((a) => ({ value: a, label: a, on: ['Call', '3-Bet', 'Fold'].includes(a) })),
  },
};

const sel = () => app.node(app.selectedId);

function renderEdit() {
  if (app.mode !== 'edit') return;
  const n = sel();
  if (!n) return;
  const active = document.activeElement;
  const set = (input, v) => { if (input !== active) input.value = v; };
  set($('f-title'), n.title);
  set($('f-kind'), n.kind);
  set($('f-rec'), n.recommendation);
  set($('f-notes'), n.notes);
  const isRoot = n.id === app.chart.rootId;
  $('cond-fieldset').hidden = isRoot;
  set($('f-cond-type'), n.condition.type);
  set($('f-cond-value'), n.condition.value);
  $('f-cond-value-wrap').hidden = n.condition.type === 'none';
  $('btn-grid').hidden = n.condition.type !== 'cards';

  // Suggestions as tappable chips
  const chips = $('cond-chips');
  chips.innerHTML = '';
  const type = n.condition.type;
  const isList = LIST_TYPES.has(type);
  const current = n.condition.value.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  const sugg = type === 'cards' ? [] : suggestionsFor(type);
  for (const [v, hint] of sugg) {
    const on = isList ? current.includes(v.toLowerCase()) : n.condition.value.trim().toLowerCase() === v.toLowerCase();
    const c = button(v, 'chip' + (on ? ' on' : ''), () => setCondValue(type, v, isList), hint || v);
    c.setAttribute('aria-pressed', on);
    chips.appendChild(c);
  }
  if (type !== 'none' && type !== 'cards') {
    const anyOn = n.condition.value.trim().toLowerCase() === 'any';
    chips.appendChild(button('any (fallback)', 'chip chip-any' + (anyOn ? ' on' : ''), () => setCondValue(type, 'any', false)));
  }
  updateCondHelp(n);

  $('btn-delete').disabled = isRoot;
  $('btn-dup').disabled = isRoot;
  $('btn-copy').disabled = false;
  $('btn-paste').disabled = !app.clipboard;
  $('btn-paste').textContent = app.clipboard ? `Paste "${truncate(app.clipboard.nodes[app.clipboard.rootId].title, 18)}"` : 'Paste branch';
  const sibs = isRoot ? [] : app.node(n.parent).children;
  $('btn-left').disabled = isRoot || sibs.indexOf(n.id) === 0;
  $('btn-right').disabled = isRoot || sibs.indexOf(n.id) === sibs.length - 1;
  $('edit-crumbs').textContent = app.pathTo(n.id).map((id) => app.node(id).title).join(' › ');
}

const truncate = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

function setCondValue(type, v, toggle) {
  app.mutate(() => {
    const n = sel();
    if (!toggle) { n.condition.value = v; return; }
    let parts = n.condition.value.split(',').map((s) => s.trim()).filter((s) => s && s.toLowerCase() !== 'any');
    const i = parts.findIndex((p) => p.toLowerCase() === v.toLowerCase());
    if (i >= 0) parts.splice(i, 1); else parts.push(v);
    n.condition.value = parts.join(', ');
  });
}

function updateCondHelp(n) {
  let help = COND_HELP[n.condition.type] || '';
  const problems = conditionProblems(n.condition);
  if (n.condition.type === 'cards' && n.condition.value && !problems.length) {
    const r = parseRange(n.condition.value);
    const combos = comboCount(r.set);
    help = r.any ? 'Matches any hand: put this branch last.' : `${r.set.size} hand types · ${combos} combos (${(combos / 13.26).toFixed(1)}% of hands).`;
  }
  $('f-cond-help').textContent = help;
  $('f-cond-warn').textContent = problems.length ? '⚠ ' + problems.join(' · ') : '';
}

// Text fields: one undo step per focus, saved as you type.
function bindField(input, apply) {
  let snap = false;
  input.addEventListener('focus', () => { snap = false; });
  input.addEventListener('input', () => {
    const n = sel();
    if (!n) return;
    if (!snap) { app.pushUndo(); snap = true; }
    apply(n, input.value);
    app.touch();
    app.render();
  });
}

function renderGenerator() {
  const g = GENERATORS[$('g-type').value];
  const box = $('g-options');
  box.innerHTML = '';
  for (const it of g.items()) {
    const lab = el('label', 'check');
    const cb = el('input');
    cb.type = 'checkbox';
    cb.checked = it.on;
    cb.value = it.value;
    cb.dataset.title = it.title || it.value;
    lab.appendChild(cb);
    lab.appendChild(document.createTextNode(' ' + it.label));
    box.appendChild(lab);
  }
}

export function initEditor() {
  fillSelect($('f-kind'), Object.entries(KINDS));
  fillSelect($('f-cond-type'), Object.entries(COND_TYPES));
  fillSelect($('g-type'), Object.entries(GENERATORS).map(([k, g]) => [k, g.label]));
  app.onRender(renderEdit);

  bindField($('f-title'), (n, v) => { n.title = v; });
  bindField($('f-rec'), (n, v) => { n.recommendation = v; });
  bindField($('f-notes'), (n, v) => { n.notes = v; });
  bindField($('f-cond-value'), (n, v) => { n.condition.value = v; });
  $('f-kind').addEventListener('change', (e) => app.mutate(() => { sel().kind = e.target.value; }));
  $('f-cond-type').addEventListener('change', (e) => app.mutate(() => {
    const n = sel();
    n.condition = { type: e.target.value, value: '' };
  }));
  $('btn-grid').addEventListener('click', () => {
    openRangeGrid(sel().condition.value, (v) => app.mutate(() => { sel().condition.value = v; }));
  });

  $('btn-add-child').addEventListener('click', () => {
    app.mutate(() => {
      const n = sel();
      const inherit = n.children.length ? app.node(n.children[0]).condition.type : 'custom';
      app.selectedId = app.newNode(n.id, { condition: { type: inherit, value: '' } });
    });
    centerOn(app.selectedId);
    $('f-title').focus();
    $('f-title').select();
  });
  $('btn-dup').addEventListener('click', () => app.mutate(() => {
    const n = sel();
    const sibs = app.node(n.parent).children;
    const copy = app.insertBranch(app.extractBranch(n.id), n.parent, sibs.indexOf(n.id) + 1);
    app.node(copy).title += ' (copy)';
    app.selectedId = copy;
  }));
  $('btn-copy').addEventListener('click', () => {
    app.clipboard = app.extractBranch(app.selectedId);
    toast(`Copied "${sel().title}" and ${app.countBelow(app.selectedId)} node(s) below it`);
    app.render();
  });
  $('btn-paste').addEventListener('click', () => {
    if (!app.clipboard) return;
    app.mutate(() => { app.selectedId = app.insertBranch(app.clipboard, app.selectedId); });
    toast('Pasted as a new branch');
  });
  $('btn-delete').addEventListener('click', () => {
    const n = sel();
    const count = app.countBelow(n.id);
    const doDelete = () => app.mutate(() => { app.selectedId = app.deleteBranch(n.id); });
    if (count) askConfirm(`Delete "${n.title}" and the ${count} node(s) under it? You can undo this.`, 'Delete', doDelete);
    else doDelete();
  });
  const move = (d) => app.mutate(() => {
    const sibs = app.node(sel().parent).children;
    const i = sibs.indexOf(app.selectedId), j = i + d;
    if (j >= 0 && j < sibs.length) [sibs[i], sibs[j]] = [sibs[j], sibs[i]];
  });
  $('btn-left').addEventListener('click', () => move(-1));
  $('btn-right').addEventListener('click', () => move(1));

  $('g-type').addEventListener('change', renderGenerator);
  $('btn-generate').addEventListener('click', () => {
    const key = $('g-type').value;
    const g = GENERATORS[key];
    const picks = [...$('g-options').querySelectorAll('input:checked')];
    if (!picks.length) { toast('Tick at least one option'); return; }
    const items = g.items();
    app.mutate(() => {
      for (const cb of picks) {
        const it = items.find((x) => x.value === cb.value) || {};
        app.newNode(app.selectedId, { title: g.title(cb.value, it), kind: g.kind, condition: { type: key, value: cb.value } });
      }
    });
    toast(`Added ${picks.length} branch${picks.length === 1 ? '' : 'es'}`);
  });
  renderGenerator();
}
