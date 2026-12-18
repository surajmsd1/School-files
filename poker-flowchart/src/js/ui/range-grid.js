// 13×13 starting-hand grid for editing a hole-card range by tapping / dragging.
import { gridCode, parseRange, rangeToString, comboCount } from '../poker/cards.js';
import { HAND_GROUPS } from '../poker/conditions.js';
import { $, el, button, openModal, closeModal } from './dom.js';

let set = new Set();
let any = false;
let onDone = null;
let built = false;

function build() {
  const grid = $('rg-grid');
  for (let i = 0; i < 13; i++) for (let j = 0; j < 13; j++) {
    const code = gridCode(i, j);
    const c = el('div', 'rg-cell ' + (i === j ? 'pair' : i < j ? 'suited' : 'offsuit'), code);
    c.dataset.code = code;
    grid.appendChild(c);
  }
  // Paint mode: the first cell touched decides whether the drag adds or removes.
  let painting = null;
  const cellAt = (e) => {
    const t = document.elementFromPoint(e.clientX, e.clientY);
    return t && t.closest ? t.closest('.rg-cell') : null;
  };
  grid.addEventListener('pointerdown', (e) => {
    const c = cellAt(e);
    if (!c) return;
    e.preventDefault();
    painting = !set.has(c.dataset.code);
    apply(c);
  });
  grid.addEventListener('pointermove', (e) => {
    if (painting === null) return;
    const c = cellAt(e);
    if (c) apply(c);
  });
  const stop = () => { painting = null; };
  window.addEventListener('pointerup', stop);
  window.addEventListener('pointercancel', stop);
  function apply(c) {
    if (painting) set.add(c.dataset.code); else set.delete(c.dataset.code);
    if (set.size) any = false;
    refresh();
  }

  const presets = $('rg-presets');
  for (const g of HAND_GROUPS.filter((h) => h.range !== 'any')) {
    presets.appendChild(button('+ ' + g.label, 'chip', () => {
      parseRange(g.range).set.forEach((h) => set.add(h));
      any = false;
      refresh();
    }, g.range));
  }
  $('rg-clear').addEventListener('click', () => { set.clear(); any = false; refresh(); });
  $('rg-any').addEventListener('change', (e) => { any = e.target.checked; if (any) set.clear(); refresh(); });
  $('rg-text').addEventListener('input', (e) => {
    const r = parseRange(e.target.value);
    set = r.set;
    any = r.any;
    refresh(false);
  });
  $('rg-done').addEventListener('click', () => {
    closeModal('modal-range');
    if (onDone) onDone(rangeToString(set, any));
  });
  built = true;
}

function refresh(updateText = true) {
  document.querySelectorAll('#rg-grid .rg-cell').forEach((c) => c.classList.toggle('on', any || set.has(c.dataset.code)));
  $('rg-any').checked = any;
  const combos = any ? 1326 : comboCount(set);
  $('rg-summary').textContent = any
    ? 'Every hand (use this as the last, fallback branch).'
    : `${set.size} hand types · ${combos} combos · ${(combos / 13.26).toFixed(1)}% of all hands`;
  if (updateText) $('rg-text').value = rangeToString(set, any);
  const r = parseRange($('rg-text').value);
  $('rg-error').textContent = r.errors.length ? `Can't read: ${r.errors.join(', ')}` : '';
}

export function openRangeGrid(value, done) {
  if (!built) build();
  const r = parseRange(value);
  set = r.set;
  any = r.any;
  onDone = done;
  refresh();
  $('rg-text').value = value || '';
  refresh(false);
  openModal('modal-range');
}
