// Charts list (open / rename / copy / delete / new) and Save & share.
import { app } from '../app.js';
import { TEMPLATES } from '../poker/templates.js';
import { chartFromTemplate, parseImport, uid } from '../store.js';
import { $, el, button, openModal, closeModal, askConfirm, toast, fmtDate, copyText, shareText, fillSelect } from './dom.js';
import { fit, homeView } from './chart-view.js';
import { resetPractice } from './practice.js';

function renderTitle() {
  $('chart-name').textContent = app.chart.name;
  document.title = 'Poker Flowchart';
}

function renderLibrary() {
  const list = $('lib-list');
  list.innerHTML = '';
  const charts = Object.values(app.state.charts).sort((a, b) => b.updatedAt - a.updatedAt);
  for (const c of charts) {
    const row = el('div', 'lib-item' + (c.id === app.state.activeId ? ' active' : ''));
    row.dataset.name = c.name;
    const info = el('div', 'lib-info');
    const name = el('input', 'lib-name');
    name.value = c.name;
    name.setAttribute('aria-label', 'Chart name');
    name.addEventListener('change', () => {
      c.name = name.value.trim() || 'Untitled chart';
      c.updatedAt = Date.now();
      app.save();
      app.render();
    });
    info.appendChild(name);
    info.appendChild(el('div', 'muted small', `${Object.keys(c.nodes).length} nodes · edited ${fmtDate(c.updatedAt)}${c.id === app.state.activeId ? ' · open now' : ''}`));
    row.appendChild(info);
    const actions = el('div', 'lib-actions');
    if (c.id !== app.state.activeId) actions.appendChild(button('Open', 'small primary', () => openChart(c.id)));
    actions.appendChild(button('Copy', 'small', () => {
      const copy = JSON.parse(JSON.stringify(c));
      copy.id = uid();
      copy.name = c.name + ' (copy)';
      copy.updatedAt = Date.now();
      app.state.charts[copy.id] = copy;
      app.save();
      renderLibrary();
      toast('Chart copied');
    }));
    actions.appendChild(button('Delete', 'small danger', () => {
      if (Object.keys(app.state.charts).length === 1) { toast('Keep at least one chart. Create a new one first.'); return; }
      askConfirm(`Delete the chart "${c.name}"? This can't be undone.`, 'Delete chart', () => {
        delete app.state.charts[c.id];
        app.undoStack = app.undoStack.filter((s) => s.chartId !== c.id);
        if (app.state.activeId === c.id) app.switchChart(Object.keys(app.state.charts)[0]);
        app.save();
        renderLibrary();
        app.render();
      });
    }));
    row.appendChild(actions);
    list.appendChild(row);
  }
}

function openChart(id) {
  app.switchChart(id);
  resetPractice();
  closeModal('modal-library');
  setTimeout(homeView);
}

function addCharts(charts) {
  for (const c of charts) {
    if (app.state.charts[c.id]) c.id = uid();
    app.state.charts[c.id] = c;
  }
  return charts[charts.length - 1].id;
}

const fileName = (name) => (name.replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-') || 'chart') + '.json';

function openShare() {
  $('share-out').value = JSON.stringify(app.chart);
  $('share-in').value = '';
  $('share-status').textContent = '';
  $('share-chart-name').textContent = app.chart.name;
  openModal('modal-share');
}

export function initLibrary() {
  app.onRender(renderTitle);
  fillSelect($('lib-template'), Object.entries(TEMPLATES).map(([k, t]) => [k, t.label]));
  $('chart-name').addEventListener('click', () => { renderLibrary(); openModal('modal-library'); });
  $('menu-charts').addEventListener('click', () => { renderLibrary(); openModal('modal-library'); });
  $('lib-new').addEventListener('click', () => {
    const c = chartFromTemplate($('lib-template').value);
    c.id = uid();
    app.state.charts[c.id] = c;
    openChart(c.id);
    toast(`Created "${c.name}"`);
  });

  $('menu-share').addEventListener('click', openShare);
  $('share-copy').addEventListener('click', () => copyText($('share-out').value, $('share-out')));
  $('share-send').addEventListener('click', () => {
    const copy = () => copyText($('share-out').value, $('share-out'));
    if (!shareText(app.chart.name, $('share-out').value, fileName(app.chart.name), copy)) copy();
  });
  $('share-backup').addEventListener('click', () => {
    const backup = JSON.stringify({ app: 'poker-flowchart', version: 2, charts: app.state.charts, hands: app.state.hands });
    $('share-out').value = backup;
    const copy = () => copyText(backup, $('share-out'));
    if (!shareText('Poker Flowchart backup', backup, 'poker-flowchart-backup.json', copy)) copy();
  });
  const load = (text) => {
    try {
      const { charts, hands } = parseImport(text.trim());
      const id = addCharts(charts);
      const known = new Set(app.state.hands.map((h) => h.id));
      app.state.hands = [...hands.filter((h) => h && h.id && !known.has(h.id)), ...app.state.hands];
      openChart(id);
      closeModal('modal-share');
      toast(charts.length === 1 ? `Loaded "${charts[0].name}"` : `Loaded ${charts.length} charts`);
      setTimeout(fit, 50);
    } catch (e) {
      $('share-status').textContent = e.message;
    }
  };
  $('share-load').addEventListener('click', () => load($('share-in').value));
  $('file-import').addEventListener('change', (e) => {
    const f = e.target.files[0];
    if (f) f.text().then(load);
    e.target.value = '';
  });
}
