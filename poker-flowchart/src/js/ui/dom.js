// Small DOM helpers and in-page dialogs (native alert/confirm aren't available in every host).

export const $ = (id) => document.getElementById(id);

export function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

export function button(label, cls, onClick, title) {
  const b = el('button', cls, label);
  b.type = 'button';
  if (title) b.title = title;
  if (onClick) b.addEventListener('click', onClick);
  return b;
}

export function fillSelect(sel, entries, value) {
  sel.innerHTML = '';
  for (const [v, label] of entries) {
    const o = el('option', null, label);
    o.value = v;
    sel.appendChild(o);
  }
  if (value != null) sel.value = value;
}

export const openModal = (id) => { $(id).hidden = false; };
export const closeModal = (id) => { $(id).hidden = true; };
export const anyModalOpen = () => [...document.querySelectorAll('.modal')].some((m) => !m.hidden);
export function closeTopModal() {
  const open = [...document.querySelectorAll('.modal')].filter((m) => !m.hidden);
  if (!open.length) return false;
  open[open.length - 1].hidden = true;
  return true;
}

let confirmAction = null;
export function askConfirm(message, okLabel, action) {
  $('confirm-msg').textContent = message;
  $('confirm-ok').textContent = okLabel;
  confirmAction = action;
  openModal('modal-confirm');
  $('confirm-ok').focus();
}

let toastTimer = null;
export function toast(msg) {
  const t = $('toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 2600);
}

/** Copy text; falls back to selecting a textarea so the user can copy by hand. */
export function copyText(text, fallbackTextarea) {
  const fallback = () => {
    if (fallbackTextarea) { fallbackTextarea.focus(); fallbackTextarea.select(); }
    toast('Text selected. Use your device\'s Copy.');
  };
  try {
    if (window.AndroidBridge && window.AndroidBridge.copyText) { window.AndroidBridge.copyText(text); toast('Copied'); return; }
    navigator.clipboard.writeText(text).then(() => toast('Copied'), fallback);
  } catch (e) { fallback(); }
}

/**
 * Use the phone's share sheet when there is one. Returns false if sharing isn't available;
 * calls onFail if the share sheet refuses (some embedded pages block it), but not if the user cancels.
 */
export function shareText(title, text, filename, onFail) {
  if (window.AndroidBridge && window.AndroidBridge.shareText) {
    window.AndroidBridge.shareText(title, text);
    return true;
  }
  const failed = (e) => { if (!(e && e.name === 'AbortError') && onFail) onFail(); };
  try {
    const file = new File([text], filename, { type: 'application/json' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      navigator.share({ title, files: [file] }).catch(failed);
      return true;
    }
    if (navigator.share) {
      navigator.share({ title, text }).catch(failed);
      return true;
    }
  } catch (e) { /* fall through */ }
  return false;
}

export function initDialogs() {
  document.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => closeModal(b.dataset.close)));
  document.querySelectorAll('.modal').forEach((m) => m.addEventListener('click', (e) => { if (e.target === m) m.hidden = true; }));
  $('confirm-ok').addEventListener('click', () => {
    closeModal('modal-confirm');
    const fn = confirmAction;
    confirmAction = null;
    if (fn) fn();
  });
}

export const fmtDate = (ms) => new Date(ms).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

/** Render cards like "A♠ K♦" as coloured chips. */
export function cardChips(cards, cls = '') {
  const wrap = el('span', 'chips ' + cls);
  for (const c of cards) {
    const sym = { s: '♠', h: '♥', d: '♦', c: '♣' }[c[1]];
    wrap.appendChild(el('span', `pcard suit-${c[1]}`, c[0] + sym));
  }
  return wrap;
}
