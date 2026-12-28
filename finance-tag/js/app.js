/**
 * app.js - bootstrap, hash router, dashboard page, settings page.
 * Feature modules never call each other's render functions; they emit `data:changed`
 * and this file re-renders the active page.
 */
(function () {
  'use strict';
  const FT = window.FT;
  const U = FT.Utils;
  const S = FT.Storage;
  const { icon } = FT.Icons;
  const CK = FT.ChartKit;

  /* ------------------------------ dashboard ------------------------------ */
  function dashboardMetrics() {
    const today = U.todayISO();
    const mStart = U.monthStart(today);
    const wStart = U.startOfWeek(today);
    const all = FT.Transactions.getAll();

    const monthTx = FT.Transactions.inRange(mStart, U.monthEnd(today), all);
    const todayTx = all.filter((t) => t.date === today);
    const weekTx = FT.Transactions.inRange(wStart, U.addDays(wStart, 6), all);

    const monthTotal = U.sum(monthTx);
    const dayOfMonth = U.parseISO(today).getDate();
    const topRow = FT.Tags.totals(monthTx).find((r) => r.total > 0) || null;
    return {
      today, monthTx, monthTotal,
      todayTotal: U.sum(todayTx), todayCount: todayTx.length,
      weekTotal: U.sum(weekTx), weekCount: weekTx.length,
      avgDaily: monthTotal / dayOfMonth, dayOfMonth,
      topRow,
    };
  }

  function renderDashboard(container) {
    const m = dashboardMetrics();
    const d = U.parseISO(m.today);
    const monthName = `${U.MONTHS[d.getMonth()]} ${d.getFullYear()}`;
    const recent = [...FT.Transactions.getAll()].sort((a, b) => b.createdAt.localeCompare(a.createdAt) ).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6);
    const monthRows = FT.Tags.totals(m.monthTx).filter((r) => r.total > 0);

    container.innerHTML = `
      <div class="stat-grid stat-grid-5">
        ${FT.UI.statCard({ label: 'This month', value: U.formatCurrency(m.monthTotal), sub: `${m.monthTx.length} transaction${m.monthTx.length === 1 ? '' : 's'} in ${U.MONTHS_SHORT[d.getMonth()]}`, iconName: 'wallet', tone: 'accent' })}
        ${FT.UI.statCard({ label: 'Today', value: U.formatCurrency(m.todayTotal), sub: `${m.todayCount} transaction${m.todayCount === 1 ? '' : 's'}`, iconName: 'sunrise', tone: 'blue' })}
        ${FT.UI.statCard({ label: 'This week', value: U.formatCurrency(m.weekTotal), sub: `Mon - Sun · ${m.weekCount} transaction${m.weekCount === 1 ? '' : 's'}`, iconName: 'calendar', tone: 'purple' })}
        ${FT.UI.statCard({ label: 'Avg. daily spend', value: U.formatCurrency(m.avgDaily), sub: `this month, over ${m.dayOfMonth} day${m.dayOfMonth === 1 ? '' : 's'}`, iconName: 'trend', tone: 'green' })}
        ${m.topRow
          ? FT.UI.statCard({ label: 'Top category', value: U.escapeHtml(m.topRow.tag.name), sub: `${U.formatCurrency(m.topRow.total)} · ${U.formatPercent(m.topRow.percent)} of month`, iconName: 'tag', tone: 'red' })
          : FT.UI.statCard({ label: 'Top category', value: '-', sub: 'No spending this month', iconName: 'tag', tone: 'red' })}
      </div>

      <div class="grid-dash">
        <section class="card chart-card">
          <header class="section-head">
            <div><h3>Monthly spending overview</h3><p>Daily spending in ${monthName}</p></div>
            <strong class="head-figure">${U.formatCurrency(m.monthTotal)}</strong>
          </header>
          ${m.monthTx.length
            ? '<div class="chart-box chart-line"><canvas id="dashBar"></canvas></div>'
            : FT.UI.emptyState({ title: 'No spending this month', text: 'Add an expense to see your daily overview.', actionHtml: '<button type="button" class="btn btn-primary" id="dashEmptyAdd">Add Expense</button>' })}
        </section>
        <section class="card chart-card">
          <header class="section-head"><div><h3>By tag</h3><p>${U.MONTHS[d.getMonth()]} distribution</p></div></header>
          ${monthRows.length
            ? `<div class="chart-box chart-donut-sm"><canvas id="dashDonut"></canvas></div>
               <ul class="legend-list">${monthRows.slice(0, 5).map((r) => `<li style="--tag:${r.tag.color}"><i class="dot"></i><span>${U.escapeHtml(r.tag.name)}</span><strong>${U.formatPercent(r.percent)}</strong></li>`).join('')}</ul>`
            : FT.UI.emptyState({ title: 'Nothing to show', text: 'Tag distribution appears once you have expenses this month.' })}
        </section>
      </div>

      <section class="card list-card">
        <header class="section-head">
          <div><h3>Recent transactions</h3><p>Your latest recorded expenses</p></div>
          <a class="btn btn-ghost btn-sm" href="#transactions">View all</a>
        </header>
        ${recent.length
          ? `<div>${recent.map((t) => FT.Transactions.rowHtml(t)).join('')}</div>`
          : FT.UI.emptyState({ title: 'No transactions yet', text: 'Click "Add Expense" to record your first one.' })}
      </section>`;

    FT.Transactions.bindRowActions(container);
    const addBtn = container.querySelector('#dashEmptyAdd');
    if (addBtn) addBtn.addEventListener('click', () => FT.Transactions.openForm());

    if (m.monthTx.length) {
      const dim = U.daysInMonth(d.getFullYear(), d.getMonth());
      const prefix = `${d.getFullYear()}-${U.pad(d.getMonth() + 1)}-`;
      const perDay = new Array(dim).fill(0);
      m.monthTx.forEach((t) => { perDay[Number(t.date.slice(8)) - 1] += t.amount; });
      const accent = CK.cssVar('--accent');
      const todayIdx = d.getDate() - 1;
      CK.render('dashBar', 'dashBar', {
        type: 'bar',
        data: {
          labels: perDay.map((_, i) => String(i + 1)),
          datasets: [{
            data: perDay.map(U.round2),
            backgroundColor: perDay.map((_, i) => (i === todayIdx ? accent : U.hexToRgba(accent, 0.35))),
            borderRadius: 4,
            maxBarThickness: 18,
          }],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { display: false },
            tooltip: { callbacks: { title: (items) => U.formatDate(prefix + U.pad(Number(items[0].label))), label: (c) => ` ${U.formatCurrency(c.parsed.y)}` } },
          },
          scales: {
            x: { grid: { display: false }, ticks: { maxTicksLimit: 16, maxRotation: 0 } },
            y: { beginAtZero: true, ticks: { callback: (v) => U.formatCompact(v), maxTicksLimit: 6 } },
          },
        },
      });
    }
    if (monthRows.length) {
      CK.render('dashDonut', 'dashDonut', {
        type: 'doughnut',
        data: {
          labels: monthRows.map((r) => r.tag.name),
          datasets: [{ data: monthRows.map((r) => r.total), backgroundColor: monthRows.map((r) => r.tag.color), borderColor: CK.cssVar('--surface'), borderWidth: 3 }],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          cutout: '68%',
          plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => ` ${c.label}: ${U.formatCurrency(c.parsed)}` } } },
        },
      });
    }
  }

  /* ------------------------------ settings ------------------------------ */
  function renderSettings(container) {
    const st = S.state;
    const bytes = (() => { try { return new Blob([S.exportJSON()]).size; } catch (e) { return 0; } })();
    container.innerHTML = `
      <div class="settings-grid">
        <section class="card setting-card">
          <div class="setting-icon">${icon('file', 22)}</div>
          <div class="setting-body">
            <h3>Export expenses (CSV)</h3>
            <p>Download all ${st.transactions.length} transaction(s) as a spreadsheet-friendly CSV file.</p>
            <button type="button" class="btn btn-primary" id="setCsv">${icon('download', 16)} Export CSV</button>
          </div>
        </section>
        <section class="card setting-card">
          <div class="setting-icon">${icon('download', 22)}</div>
          <div class="setting-body">
            <h3>Backup data (JSON)</h3>
            <p>Export every tag, transaction and setting (${(bytes / 1024).toFixed(1)} KB) so you can restore it later or move it to another browser.</p>
            <button type="button" class="btn btn-primary" id="setJsonExport">${icon('download', 16)} Export JSON</button>
          </div>
        </section>
        <section class="card setting-card">
          <div class="setting-icon">${icon('upload', 22)}</div>
          <div class="setting-body">
            <h3>Import data (JSON)</h3>
            <p>Restore from a Finance Tag backup. This <strong>replaces</strong> your current tags and transactions.</p>
            <button type="button" class="btn btn-ghost" id="setJsonImport">${icon('upload', 16)} Choose JSON file</button>
            <input type="file" id="setFile" accept="application/json,.json" hidden>
          </div>
        </section>
        <section class="card setting-card">
          <div class="setting-icon">${icon(st.settings.theme === 'dark' ? 'moon' : 'sun', 22)}</div>
          <div class="setting-body">
            <h3>Appearance</h3>
            <p>Currently using the <strong>${st.settings.theme}</strong> theme. Currency is Indian Rupee (₹).</p>
            <button type="button" class="btn btn-ghost" id="setTheme">Switch to ${st.settings.theme === 'dark' ? 'light' : 'dark'} theme</button>
          </div>
        </section>
        <section class="card setting-card danger-zone">
          <div class="setting-icon">${icon('reset', 22)}</div>
          <div class="setting-body">
            <h3>Reset all data</h3>
            <p>Permanently delete every transaction and restore the default tags. Export a backup first if unsure.</p>
            <button type="button" class="btn btn-danger" id="setReset">${icon('trash', 16)} Reset data</button>
          </div>
        </section>
      </div>`;

    const $ = (s) => container.querySelector(s);
    $('#setCsv').addEventListener('click', () => {
      if (!st.transactions.length) return FT.UI.toast('There are no expenses to export yet.', 'error');
      FT.Transactions.exportCSV();
      FT.UI.toast('CSV exported.');
    });
    $('#setJsonExport').addEventListener('click', () => {
      U.downloadFile(`finance-tag-backup-${U.todayISO()}.json`, S.exportJSON(), 'application/json');
      FT.UI.toast('Backup exported.');
    });
    $('#setJsonImport').addEventListener('click', () => $('#setFile').click());
    $('#setFile').addEventListener('change', async (e) => {
      const file = e.target.files[0];
      e.target.value = '';
      if (!file) return;
      if (file.size > 10 * 1024 * 1024) return FT.UI.toast('That file is too large to be a backup.', 'error');
      const text = await file.text();
      const ok = await FT.UI.confirm({
        title: 'Import backup?',
        message: `Importing <strong>${U.escapeHtml(file.name)}</strong> will replace all current tags and transactions.`,
        confirmText: 'Import & Replace',
        danger: true,
      });
      if (!ok) return;
      const res = S.importJSON(text);
      if (res.ok) {
        applyTheme();
        FT.Transactions.resetFilters();
        FT.Events.emit('data:changed', { scope: 'import' });
      }
      FT.UI.toast(res.message, res.ok ? 'success' : 'error');
    });
    $('#setTheme').addEventListener('click', toggleTheme);
    $('#setReset').addEventListener('click', async () => {
      const ok = await FT.UI.confirm({
        title: 'Reset all data?',
        message: 'This permanently deletes <strong>all transactions</strong> and restores the default tags. This cannot be undone.',
        confirmText: 'Yes, reset everything',
        danger: true,
      });
      if (!ok) return;
      S.resetAll();
      applyTheme();
      FT.Transactions.resetFilters();
      FT.Events.emit('data:changed', { scope: 'reset' });
      FT.UI.toast('All data has been reset.');
    });
  }

  /* ------------------------------ theme ------------------------------ */
  function applyTheme() {
    const dark = S.state.settings.theme === 'dark';
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    const btn = document.getElementById('themeBtn');
    btn.innerHTML = icon(dark ? 'sun' : 'moon');
    btn.setAttribute('aria-label', dark ? 'Switch to light theme' : 'Switch to dark theme');
  }
  function toggleTheme() {
    S.state.settings.theme = S.state.settings.theme === 'dark' ? 'light' : 'dark';
    S.saveSettings();
    applyTheme();
    renderCurrent();
  }

  /* ------------------------------ router ------------------------------ */
  const PAGES = {
    dashboard: { title: 'Dashboard', subtitle: () => `Welcome back - here's your spending at a glance.`, render: renderDashboard },
    calendar: { title: 'Calendar', subtitle: () => 'Browse spending day by day.', render: (c) => FT.Calendar.renderPage(c) },
    transactions: { title: 'Transactions', subtitle: () => 'Search, filter and manage every expense.', render: (c) => FT.Transactions.renderPage(c) },
    analytics: { title: 'Analytics', subtitle: () => 'Understand your spending patterns.', render: (c) => FT.Analytics.renderPage(c) },
    tags: { title: 'Manage Tags', subtitle: () => 'Create, edit and colour-code your tags.', render: (c) => FT.Tags.renderPage(c) },
    settings: { title: 'Settings', subtitle: () => 'Export, import and manage your data.', render: renderSettings },
  };
  let currentPage = 'dashboard';

  const pageFromHash = () => {
    const h = location.hash.replace('#', '');
    return PAGES[h] ? h : 'dashboard';
  };

  function renderCurrent({ resetScroll = false } = {}) {
    const page = PAGES[currentPage];
    const view = document.getElementById('view');
    CK.destroyAll();
    const scroll = window.scrollY;
    document.getElementById('pageTitle').textContent = page.title;
    document.getElementById('pageSubtitle').textContent = page.subtitle();
    document.title = `${page.title} · Finance Tag`;
    document.querySelectorAll('.nav-item').forEach((a) => {
      const active = a.dataset.page === currentPage;
      a.classList.toggle('active', active);
      if (active) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    try {
      page.render(view);
    } catch (err) {
      console.error(err);
      view.innerHTML = FT.UI.emptyState({ title: 'Something went wrong', text: 'This page failed to render. Try reloading.' });
    }
    if (resetScroll) { window.scrollTo(0, 0); view.focus({ preventScroll: true }); }
    else window.scrollTo(0, scroll);
  }

  function navigate() {
    currentPage = pageFromHash();
    closeSidebar();
    renderCurrent({ resetScroll: true });
  }

  /* ------------------------------ sidebar (mobile) ------------------------------ */
  const closeSidebar = () => document.getElementById('app').classList.remove('sidebar-open');
  const openSidebar = () => document.getElementById('app').classList.add('sidebar-open');

  /* ------------------------------ boot ------------------------------ */
  function init() {
    S.load();
    FT.UI.hydrateIcons();
    applyTheme();

    document.getElementById('menuBtn').addEventListener('click', openSidebar);
    document.getElementById('backdrop').addEventListener('click', closeSidebar);
    document.getElementById('themeBtn').addEventListener('click', toggleTheme);
    document.getElementById('addExpenseBtn').addEventListener('click', () => {
      FT.Transactions.openForm({ date: currentPage === 'calendar' ? FT.Calendar.getSelectedDate() : null });
    });
    window.addEventListener('hashchange', navigate);

    // every add / edit / delete / tag change / import / reset flows through here
    let scheduled = false;
    FT.Events.on('data:changed', () => {
      if (scheduled) return;
      scheduled = true;
      Promise.resolve().then(() => { scheduled = false; renderCurrent(); });
    });

    navigate();
    S.state.warnings.forEach((w) => FT.UI.toast(w, 'error'));

    // offline support / installable app (needs https or localhost)
    if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
      navigator.serviceWorker.register('sw.js').catch(() => { /* app works fine without it */ });
    }

  }

  document.addEventListener('DOMContentLoaded', init);
})();
