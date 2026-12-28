/**
 * utils.js - shared helpers: dates, currency, DOM/UI helpers, events, chart helper.
 * Everything is attached to the single global namespace `FT`.
 */
(function () {
  'use strict';

  const FT = (window.FT = window.FT || {});

  /* ------------------------------------------------------------------ */
  /* Date helpers (all dates are local "YYYY-MM-DD" strings)             */
  /* ------------------------------------------------------------------ */
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const MONTHS_SHORT = MONTHS.map((m) => m.slice(0, 3));
  const WEEKDAYS_MON_FIRST = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const WEEKDAYS_BY_GETDAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  const pad = (n) => String(n).padStart(2, '0');
  const toISO = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parseISO = (s) => {
    const [y, m, d] = s.split('-').map(Number);
    return new Date(y, m - 1, d);
  };
  const todayISO = () => toISO(new Date());
  const isValidISO = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && toISO(parseISO(s)) === s;
  const addDays = (iso, n) => {
    const d = parseISO(iso);
    d.setDate(d.getDate() + n);
    return toISO(d);
  };
  const diffDays = (a, b) => Math.round((parseISO(b) - parseISO(a)) / 86400000);
  /** Weeks start on Monday. */
  const startOfWeek = (iso) => {
    const d = parseISO(iso);
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    return toISO(d);
  };
  const monthStart = (iso) => iso.slice(0, 8) + '01';
  const monthEnd = (iso) => {
    const d = parseISO(iso);
    return toISO(new Date(d.getFullYear(), d.getMonth() + 1, 0));
  };
  const daysInMonth = (year, month0) => new Date(year, month0 + 1, 0).getDate();

  const formatDate = (iso) => {
    if (!isValidISO(iso)) return '-';
    const d = parseISO(iso);
    return `${pad(d.getDate())} ${MONTHS_SHORT[d.getMonth()]} ${d.getFullYear()}`;
  };
  const formatDateLong = (iso) => {
    const d = parseISO(iso);
    return `${WEEKDAYS_BY_GETDAY[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
  };
  const formatDayMonth = (iso) => {
    const d = parseISO(iso);
    return `${d.getDate()} ${MONTHS_SHORT[d.getMonth()]}`;
  };

  /* ------------------------------------------------------------------ */
  /* Number / currency helpers (INR)                                     */
  /* ------------------------------------------------------------------ */
  const inrWhole = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 0, maximumFractionDigits: 0 });
  const inrFull = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 2, maximumFractionDigits: 2 });

  const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
  const sum = (list) => round2(list.reduce((s, t) => s + t.amount, 0));
  const formatCurrency = (n) => {
    const v = round2(Number(n) || 0);
    return (Number.isInteger(v) ? inrWhole : inrFull).format(v);
  };
  const trim1 = (x) => String(Math.round(x * 10) / 10);
  /** Short currency for tight spaces, e.g. 1.2K, 3.4L, 1.1Cr */
  const formatCompact = (n) => {
    const v = Math.abs(n);
    if (v >= 1e7) return '₹' + trim1(n / 1e7) + 'Cr';
    if (v >= 1e5) return '₹' + trim1(n / 1e5) + 'L';
    if (v >= 1e3) return '₹' + trim1(n / 1e3) + 'K';
    return '₹' + Math.round(n);
  };
  const percentOf = (part, total) => (total > 0 ? (part / total) * 100 : 0);
  const formatPercent = (p) => `${(Math.round(p * 10) / 10).toFixed(1)}%`;

  /* ------------------------------------------------------------------ */
  /* Misc helpers                                                        */
  /* ------------------------------------------------------------------ */
  const uid = () => 'id_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const escapeHtml = (v) =>
    String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const debounce = (fn, wait = 150) => {
    let t;
    return (...args) => {
      clearTimeout(t);
      t = setTimeout(() => fn(...args), wait);
    };
  };
  const hexToRgba = (hex, a) => {
    const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex || '');
    if (!m) return `rgba(100,116,139,${a})`;
    return `rgba(${parseInt(m[1], 16)},${parseInt(m[2], 16)},${parseInt(m[3], 16)},${a})`;
  };
  const csvCell = (v) => {
    let s = String(v ?? '');
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // neutralise spreadsheet formula injection
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  const downloadFile = (filename, content, mime) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  FT.Utils = {
    MONTHS, MONTHS_SHORT, WEEKDAYS_MON_FIRST,
    pad, toISO, parseISO, todayISO, isValidISO, addDays, diffDays, startOfWeek, monthStart, monthEnd, daysInMonth,
    formatDate, formatDateLong, formatDayMonth,
    round2, sum, formatCurrency, formatCompact, percentOf, formatPercent,
    uid, escapeHtml, debounce, hexToRgba, csvCell, downloadFile,
  };

  /* ------------------------------------------------------------------ */
  /* Tiny pub/sub                                                        */
  /* ------------------------------------------------------------------ */
  const handlers = {};
  FT.Events = {
    on(evt, fn) { (handlers[evt] = handlers[evt] || []).push(fn); },
    emit(evt, payload) { (handlers[evt] || []).forEach((fn) => fn(payload)); },
  };

  /* ------------------------------------------------------------------ */
  /* Icons (feather-style inline SVG)                                    */
  /* ------------------------------------------------------------------ */
  const ICONS = {
    dashboard: '<rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/>',
    calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
    list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
    chart: '<path d="M3 3v18h18"/><path d="M7 15l4-4 3 3 5-6"/>',
    tag: '<path d="M20.6 13.4l-7.2 7.2a2 2 0 0 1-2.8 0L2 12V2h10l8.6 8.6a2 2 0 0 1 0 2.8z"/><circle cx="7" cy="7" r="1.5"/>',
    settings: '<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
    trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6"/>',
    left: '<path d="M15 18l-6-6 6-6"/>',
    right: '<path d="M9 18l6-6-6-6"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>',
    upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"/>',
    menu: '<path d="M3 6h18M3 12h18M3 18h18"/>',
    x: '<path d="M18 6L6 18M6 6l12 12"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>',
    moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    trend: '<path d="M3 17l6-6 4 4 8-8M14 7h7v7"/>',
    wallet: '<path d="M20 7H5a2 2 0 0 1 0-4h13v4z"/><path d="M3 5v14a2 2 0 0 0 2 2h15V7"/><path d="M16 14h.01"/>',
    sunrise: '<path d="M17 18a5 5 0 0 0-10 0M12 2v7M4.2 10.2l1.4 1.4M1 18h2M21 18h2M18.4 11.6l1.4-1.4M23 22H1M8 6l4-4 4 4"/>',
    clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
    info: '<circle cx="12" cy="12" r="10"/><path d="M12 8v4M12 16h.01"/>',
    reset: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5"/>',
    lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
    file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h8"/>',
  };
  const icon = (name, size = 18) =>
    `<svg class="icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;
  FT.Icons = { icon };

  /** Replace every [data-icon] placeholder under `root` with its SVG. */
  const hydrateIcons = (root = document) => {
    root.querySelectorAll('[data-icon]').forEach((el) => {
      el.innerHTML = icon(el.dataset.icon, Number(el.dataset.iconSize) || 18);
      el.removeAttribute('data-icon');
    });
  };

  /* ------------------------------------------------------------------ */
  /* UI: modals, confirm dialog, toasts, shared components               */
  /* ------------------------------------------------------------------ */
  const modalStack = [];

  function openModal({ title, body, size = 'md' }) {
    const root = document.getElementById('modalRoot');
    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay';
    overlay.innerHTML = `
      <div class="modal modal-${size}" role="dialog" aria-modal="true" aria-label="${escapeHtml(title)}">
        <div class="modal-header">
          <h2>${escapeHtml(title)}</h2>
          <button type="button" class="icon-btn" data-modal-close aria-label="Close">${icon('x')}</button>
        </div>
        <div class="modal-body">${body}</div>
      </div>`;
    root.appendChild(overlay);
    document.body.classList.add('modal-open');

    const handle = {
      el: overlay,
      onClose: null,
      close() {
        const idx = modalStack.indexOf(handle);
        if (idx === -1) return;
        modalStack.splice(idx, 1);
        overlay.remove();
        if (!modalStack.length) document.body.classList.remove('modal-open');
        if (typeof handle.onClose === 'function') handle.onClose();
      },
    };
    overlay.addEventListener('mousedown', (e) => { if (e.target === overlay) handle.close(); });
    overlay.querySelector('[data-modal-close]').addEventListener('click', () => handle.close());
    modalStack.push(handle);
    requestAnimationFrame(() => overlay.classList.add('show'));

    const firstField = overlay.querySelector('input:not([type=hidden]):not([type=color]), select, textarea');
    if (firstField) setTimeout(() => firstField.focus(), 40);
    return handle;
  }

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && modalStack.length) modalStack[modalStack.length - 1].close();
  });

  /** Promise-based confirmation dialog. Resolves to true / false. */
  function confirmDialog({ title = 'Are you sure?', message = '', confirmText = 'Confirm', danger = false }) {
    return new Promise((resolve) => {
      let answered = false;
      const modal = openModal({
        title,
        size: 'sm',
        body: `
          <p class="confirm-message">${message}</p>
          <div class="modal-actions">
            <button type="button" class="btn btn-ghost" data-answer="no">Cancel</button>
            <button type="button" class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-answer="yes">${escapeHtml(confirmText)}</button>
          </div>`,
      });
      modal.onClose = () => { if (!answered) resolve(false); };
      modal.el.querySelectorAll('[data-answer]').forEach((btn) =>
        btn.addEventListener('click', () => {
          answered = true;
          resolve(btn.dataset.answer === 'yes');
          modal.close();
        })
      );
      const focusBtn = modal.el.querySelector('[data-answer="no"]');
      if (focusBtn) setTimeout(() => focusBtn.focus(), 50);
    });
  }

  function toast(message, type = 'success') {
    const root = document.getElementById('toastRoot');
    if (!root) return;
    const el = document.createElement('div');
    el.className = `toast toast-${type}`;
    el.textContent = message;
    root.appendChild(el);
    requestAnimationFrame(() => el.classList.add('show'));
    setTimeout(() => {
      el.classList.remove('show');
      setTimeout(() => el.remove(), 250);
    }, 3200);
  }

  const statCard = ({ label, value, sub = '', iconName = 'wallet', tone = 'accent' }) => `
    <div class="card stat-card">
      <div class="stat-icon tone-${tone}">${icon(iconName, 20)}</div>
      <div class="stat-body">
        <span class="stat-label">${escapeHtml(label)}</span>
        <strong class="stat-value">${value}</strong>
        ${sub ? `<span class="stat-sub">${sub}</span>` : ''}
      </div>
    </div>`;

  const emptyState = ({ title, text = '', actionHtml = '' }) => `
    <div class="empty">
      <div class="empty-icon">${icon('info', 28)}</div>
      <h3>${escapeHtml(title)}</h3>
      ${text ? `<p>${text}</p>` : ''}
      ${actionHtml}
    </div>`;

  FT.UI = { openModal, confirm: confirmDialog, toast, statCard, emptyState, hydrateIcons };

  /* ------------------------------------------------------------------ */
  /* Chart.js wrapper: keeps a registry so charts are always destroyed   */
  /* ------------------------------------------------------------------ */
  const charts = {};
  const cssVar = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

  const ChartKit = {
    cssVar,
    destroyAll() {
      Object.keys(charts).forEach((k) => { charts[k].destroy(); delete charts[k]; });
    },
    render(key, canvasId, config) {
      if (typeof Chart === 'undefined') return null;
      const canvas = document.getElementById(canvasId);
      if (!canvas) return null;
      if (charts[key]) charts[key].destroy();
      Chart.defaults.color = cssVar('--text-muted');
      Chart.defaults.borderColor = cssVar('--border');
      Chart.defaults.font.family = cssVar('--font');
      charts[key] = new Chart(canvas, config);
      return charts[key];
    },
  };
  FT.ChartKit = ChartKit;
})();
