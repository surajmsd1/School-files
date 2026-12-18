// Saved state: every chart, saved hands and practice stats, kept in localStorage.
import { preflopChart, postflopChart, TEMPLATES } from './poker/templates.js';

export const STORAGE_KEY = 'poker-flowchart-v2';
const OLD_KEY = 'poker-flowchart-v1';

export const uid = (p = 'c') => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

export function validChart(c) {
  if (!c || typeof c !== 'object' || !c.nodes || typeof c.nodes !== 'object' || !c.rootId || !c.nodes[c.rootId]) return false;
  for (const [id, n] of Object.entries(c.nodes)) {
    if (!n || n.id !== id || !Array.isArray(n.children)) return false;
    if (n.children.some((k) => !c.nodes[k])) return false;
  }
  return true;
}

/** Fill in fields older or hand-edited charts may lack. */
export function normalizeChart(c, name) {
  const chart = {
    id: c.id || uid(),
    name: String(c.name || name || 'Imported chart').slice(0, 80),
    rootId: c.rootId,
    nodes: {},
    nextId: c.nextId || 1,
    updatedAt: c.updatedAt || Date.now(),
  };
  let maxNum = 0;
  for (const [id, n] of Object.entries(c.nodes)) {
    chart.nodes[id] = {
      id,
      parent: n.parent || null,
      title: String(n.title ?? ''),
      kind: ['situation', 'decision', 'action', 'note'].includes(n.kind) ? n.kind : 'decision',
      condition: n.condition && typeof n.condition === 'object'
        ? { type: String(n.condition.type || 'custom'), value: String(n.condition.value || '') }
        : { type: 'none', value: '' },
      recommendation: String(n.recommendation || ''),
      notes: String(n.notes || ''),
      children: n.children.slice(),
      collapsed: !!n.collapsed,
    };
    const num = parseInt(String(id).replace(/\D/g, ''), 10);
    if (num > maxNum) maxNum = num;
  }
  chart.nodes[chart.rootId].parent = null;
  chart.nextId = Math.max(chart.nextId, maxNum + 1);
  return chart;
}

export function chartFromTemplate(key) {
  const t = TEMPLATES[key] || TEMPLATES.blank;
  return normalizeChart(t.make());
}

function freshState() {
  const a = normalizeChart(preflopChart());
  const b = normalizeChart(postflopChart());
  return {
    version: 2,
    activeId: a.id,
    charts: { [a.id]: a, [b.id]: b },
    hands: [],
    practice: { played: 0, correct: 0, streak: 0, best: 0 },
  };
}

function storage() {
  try { return window.localStorage; } catch (e) { return null; }
}

export function loadState() {
  const ls = storage();
  try {
    const raw = ls && ls.getItem(STORAGE_KEY);
    if (raw) {
      const s = JSON.parse(raw);
      const charts = {};
      for (const c of Object.values(s.charts || {})) if (validChart(c)) charts[c.id] = normalizeChart(c);
      if (Object.keys(charts).length) {
        return {
          version: 2,
          activeId: charts[s.activeId] ? s.activeId : Object.keys(charts)[0],
          charts,
          hands: Array.isArray(s.hands) ? s.hands : [],
          practice: Object.assign({ played: 0, correct: 0, streak: 0, best: 0 }, s.practice),
        };
      }
    }
    // Migrate the single chart saved by the first version of the app.
    const old = ls && ls.getItem(OLD_KEY);
    if (old) {
      const c = JSON.parse(old);
      if (validChart(c)) {
        const s = freshState();
        const mine = normalizeChart(c, 'My chart');
        s.charts[mine.id] = mine;
        s.activeId = mine.id;
        return s;
      }
    }
  } catch (e) { /* corrupt or unavailable storage: start fresh */ }
  return freshState();
}

export function saveState(state) {
  const ls = storage();
  if (!ls) return false;
  try { ls.setItem(STORAGE_KEY, JSON.stringify(state)); return true; } catch (e) { return false; }
}

/** Parse text a user pasted or loaded: one chart, or a full backup with several. Returns charts[] or throws. */
export function parseImport(text) {
  let data;
  try { data = JSON.parse(text); } catch (e) { throw new Error('That text isn\'t a saved chart. Paste all of it, starting with {.'); }
  if (data && data.charts && typeof data.charts === 'object') {
    const list = Object.values(data.charts).filter(validChart).map((c) => normalizeChart(c));
    if (!list.length) throw new Error('No charts found in that backup.');
    return { charts: list, hands: Array.isArray(data.hands) ? data.hands : [] };
  }
  if (validChart(data)) return { charts: [normalizeChart(data)], hands: [] };
  throw new Error('That text isn\'t a poker flowchart.');
}
