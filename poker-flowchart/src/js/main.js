// Entry point: wire up panels, tabs, menu, offline support and the install prompt.
import { app } from './app.js';
import { $, initDialogs, closeTopModal, openModal, toast, askConfirm } from './ui/dom.js';
import { initChartView, homeView, fit, closeSearch } from './ui/chart-view.js';
import { initEditor } from './ui/editor.js';
import { initPlay, jumpPlayTo } from './ui/play.js';
import { initPractice } from './ui/practice.js';
import { initHands } from './ui/hands.js';
import { initLibrary } from './ui/library.js';
import { chartFromTemplate } from './store.js';
import { initFocus, openFocus, focusBack, focusWasOpen } from './ui/focus.js';

const TABS = ['edit', 'play', 'practice', 'hands'];

function setMode(mode) {
  app.mode = mode;
  document.querySelectorAll('.tab').forEach((t) => {
    const on = t.dataset.tab === mode;
    t.classList.toggle('active', on);
    t.setAttribute('aria-selected', on);
  });
  TABS.forEach((t) => { $('tab-' + t).hidden = t !== mode; });
  if (mode !== 'practice') app.highlight = { path: [], target: null };
  try { localStorage.setItem('pf-tab', mode); } catch (e) { /* ignore */ }
  app.render();
}

function onNodeTap(id) {
  if (app.mode === 'play') { jumpPlayTo(id); return; }
  if (app.mode !== 'edit') setMode('edit');
  app.selectedId = id;
  app.render();
  // On phones the editor sits below the chart: show a quick way to get to it.
  if (window.matchMedia('(max-width: 800px)').matches) $('jump-edit').hidden = false;
}

function initMenu() {
  const menu = $('menu');
  const btn = $('btn-menu');
  const close = () => { menu.hidden = true; btn.setAttribute('aria-expanded', 'false'); };
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    menu.hidden = !menu.hidden;
    btn.setAttribute('aria-expanded', String(!menu.hidden));
  });
  document.addEventListener('click', (e) => { if (!menu.hidden && !menu.contains(e.target)) close(); });
  menu.addEventListener('click', (e) => { if (e.target.closest('button')) close(); });

  $('menu-expand').addEventListener('click', () => app.mutate(() => {
    Object.values(app.chart.nodes).forEach((n) => { n.collapsed = false; });
  }));
  $('menu-collapse').addEventListener('click', () => {
    app.mutate(() => {
      Object.values(app.chart.nodes).forEach((n) => { n.collapsed = n.id !== app.chart.rootId && n.children.length > 0; });
    });
    setTimeout(fit);
  });
  $('menu-help').addEventListener('click', () => openModal('modal-help'));
  $('menu-reset').addEventListener('click', () => askConfirm(
    `Replace "${app.chart.name}" with a fresh copy of the preflop sample? You can undo this.`, 'Replace', () => {
      app.mutate(() => {
        const fresh = chartFromTemplate('preflop');
        fresh.id = app.state.activeId;
        app.state.charts[fresh.id] = fresh;
      });
      app.switchChart(app.state.activeId);
      setTimeout(homeView);
    }));
}

function initInstall() {
  let deferred = null;
  const isStandalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone || window.AndroidBridge;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e;
    $('menu-install').hidden = false;
  });
  $('menu-install').addEventListener('click', async () => {
    if (!deferred) { openModal('modal-help'); return; }
    deferred.prompt();
    await deferred.userChoice.catch(() => {});
    deferred = null;
    $('menu-install').hidden = true;
  });
  // iPhone Safari has no install prompt: point people to Share → Add to Home Screen.
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  if (ios && !isStandalone) $('menu-install').hidden = false;
  window.addEventListener('appinstalled', () => toast('Installed. Open it from your home screen.'));

  // Offer the APK on Android phones when it's hosted next to the web app.
  if (/android/i.test(navigator.userAgent) && !window.AndroidBridge && /^https?:$/.test(location.protocol)) {
    fetch('poker-flowchart.apk', { method: 'HEAD' })
      .then((r) => { if (r.ok) $('menu-apk').hidden = false; })
      .catch(() => {});
  }

  const canSW = 'serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1');
  if (canSW && !window.AndroidBridge) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
}

function init() {
  initDialogs();
  initChartView(onNodeTap);
  initEditor();
  initPlay();
  initPractice();
  initHands();
  initLibrary();
  initMenu();
  initInstall();
  initFocus();

  document.querySelectorAll('.tab').forEach((t) => t.addEventListener('click', () => setMode(t.dataset.tab)));
  $('btn-undo').addEventListener('click', () => app.undo());
  app.onRender(() => { $('btn-undo').disabled = !app.undoStack.length; });
  $('jump-edit').addEventListener('click', () => {
    $('jump-edit').hidden = true;
    $('tab-edit').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  window.addEventListener('scroll', () => { if (window.scrollY > 200) $('jump-edit').hidden = true; }, { passive: true });

  document.addEventListener('keydown', (e) => {
    const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName);
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !typing) { e.preventDefault(); app.undo(); }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') { e.preventDefault(); $('btn-search').click(); }
    if (e.key === 'Escape' && !closeTopModal()) focusBack();
  });

  // Android app: the back button closes dialogs first. Returns true when handled.
  window.__handleBack = () => closeTopModal() || focusBack() || closeSearch();

  if (app.saveFailed) toast('This browser is not saving changes (private mode?). Use Save / Share to keep a copy.');

  let tab = 'edit';
  try { tab = localStorage.getItem('pf-tab') || 'edit'; } catch (e) { /* ignore */ }
  app.selectedId = app.chart.rootId;
  setMode(TABS.includes(tab) ? tab : 'edit');
  homeView();
  app.save();
  if (focusWasOpen()) openFocus(true);
}

init();
window.__flowchart = app; // for tests and debugging
