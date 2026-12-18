// Shared app state and the operations every panel uses.
import { loadState, saveState, uid } from './store.js';
import { conditionMatches, handFacts, AUTO_TYPES, COND_TYPES } from './poker/conditions.js';

const renderers = [];

export const app = {
  state: loadState(),
  selectedId: null,
  mode: 'edit',
  undoStack: [],
  view: { x: 40, y: 40, k: 1 },
  play: { path: [], ctx: { position: '', villainPosition: '', villain: '', stack: '100', cards: '', board: '' } },
  highlight: { path: [], target: null }, // extra path to draw (practice answers, saved hands)
  clipboard: null,
  saveFailed: false,

  get chart() { return this.state.charts[this.state.activeId]; },
  node(id) { return this.chart.nodes[id]; },

  onRender(fn) { renderers.push(fn); },
  render() {
    if (!this.node(this.selectedId)) this.selectedId = this.chart.rootId;
    this.play.path = this.play.path.filter((id) => this.chart.nodes[id]);
    if (!this.play.path.length) this.play.path = [this.chart.rootId];
    for (const fn of renderers) fn();
  },
  save() {
    this.saveFailed = !saveState(this.state);
  },
  /** Snapshot the chart for Undo, apply a change, save and redraw. */
  mutate(fn) {
    this.pushUndo();
    fn();
    this.touch();
    this.render();
  },
  pushUndo() {
    this.undoStack.push({ chartId: this.state.activeId, json: JSON.stringify(this.chart) });
    if (this.undoStack.length > 100) this.undoStack.shift();
  },
  touch() {
    this.chart.updatedAt = Date.now();
    this.save();
  },
  undo() {
    const snap = this.undoStack.pop();
    if (!snap) return;
    this.state.charts[snap.chartId] = JSON.parse(snap.json);
    this.state.activeId = snap.chartId;
    this.save();
    this.render();
  },
  switchChart(id) {
    this.state.activeId = id;
    this.selectedId = this.chart.rootId;
    this.play.path = [this.chart.rootId];
    this.highlight = { path: [], target: null };
    this.save();
    this.render();
  },
  newNode(parentId, props) {
    const chart = this.chart;
    const id = 'n' + (chart.nextId++);
    chart.nodes[id] = Object.assign({
      id, parent: parentId, title: 'New node', kind: 'decision',
      condition: { type: 'custom', value: '' }, recommendation: '', notes: '', children: [], collapsed: false,
    }, props);
    chart.nodes[parentId].children.push(id);
    chart.nodes[parentId].collapsed = false;
    return id;
  },
  /** Copy a branch (from any chart) under parentId in the active chart. */
  insertBranch(branch, parentId, index) {
    const chart = this.chart;
    const map = {};
    const walk = (id, parent) => {
      const src = branch.nodes[id];
      const nid = 'n' + (chart.nextId++);
      map[id] = nid;
      chart.nodes[nid] = Object.assign(JSON.parse(JSON.stringify(src)), { id: nid, parent, children: [] });
      chart.nodes[nid].children = src.children.map((c) => walk(c, nid));
      return nid;
    };
    const top = walk(branch.rootId, parentId);
    const kids = chart.nodes[parentId].children;
    kids.splice(index == null ? kids.length : index, 0, top);
    chart.nodes[parentId].collapsed = false;
    return top;
  },
  extractBranch(id) {
    const nodes = {};
    const walk = (nid) => { nodes[nid] = JSON.parse(JSON.stringify(this.node(nid))); this.node(nid).children.forEach(walk); };
    walk(id);
    return { rootId: id, nodes };
  },
  deleteBranch(id) {
    const n = this.node(id);
    const parent = this.node(n.parent);
    parent.children = parent.children.filter((c) => c !== id);
    const walk = (nid) => { this.node(nid).children.forEach(walk); delete this.chart.nodes[nid]; };
    walk(id);
    return parent.id;
  },
  countBelow(id) { return this.node(id).children.reduce((s, c) => s + 1 + this.countBelow(c), 0); },
  pathTo(id) {
    const path = [];
    for (let cur = id; cur; cur = this.node(cur) && this.node(cur).parent) path.unshift(cur);
    return path;
  },
  expandTo(id) { this.pathTo(id).slice(0, -1).forEach((p) => { this.node(p).collapsed = false; }); },
  newId: uid,
};

/**
 * Score a node's children against a hand.
 * Each child gets match: true / false / null. The suggested child ("best") is the first match,
 * scanning left to right; a child that needs details the user hasn't entered stops the scan,
 * so a fallback ("any") branch is never suggested ahead of a more specific one.
 * Children with manual conditions (action / custom) are left for the user to pick.
 */
export function scoredChildren(chart, id, ctx) {
  const n = chart.nodes[id];
  if (!n) return { list: [], best: null, needs: null };
  const facts = handFacts(ctx);
  const list = n.children.map((cid) => {
    const cond = chart.nodes[cid].condition;
    return { id: cid, match: conditionMatches(cond, ctx, facts), auto: AUTO_TYPES.has(cond.type) && !!(cond.value || '').trim() };
  });
  let best = null, needs = null;
  for (const c of list) {
    if (!c.auto) continue;
    if (c.match === true) { best = c; break; }
    if (c.match === null) { needs = COND_TYPES[chart.nodes[c.id].condition.type]; break; }
  }
  if (best) best.best = true;
  return { list, best, needs };
}
