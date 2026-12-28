/**
 * analytics.js - statistics page: filters, tag analysis, time analysis, charts and calendar heatmap.
 * All figures are derived from the live transaction list every time they render.
 */
(function () {
  'use strict';
  const FT = window.FT;
  const U = FT.Utils;
  const { icon } = FT.Icons;
  const CK = FT.ChartKit;

  const GRANULARITIES = [
    { id: 'daily', label: 'Daily' },
    { id: 'weekly', label: 'Weekly' },
    { id: 'monthly', label: 'Monthly' },
    { id: 'yearly', label: 'Yearly' },
  ];

  const nowDate = new Date();
  /** Persisted for the session so filters survive navigation / re-render. */
  const f = {
    period: 'all', // all | month | year | range
    month: `${nowDate.getFullYear()}-${U.pad(nowDate.getMonth() + 1)}`,
    year: String(nowDate.getFullYear()),
    from: '',
    to: '',
    tagIds: [],
    granularity: 'daily',
    cmpA: '',
    cmpB: '',
  };

  let ctx = null; // data for the current render (used by the time + compare sections)
  let root = null;

  /* ------------------------------ filtering ------------------------------ */
  function resolveRange() {
    switch (f.period) {
      case 'month': {
        const m = /^\d{4}-\d{2}$/.test(f.month) ? f.month : `${nowDate.getFullYear()}-${U.pad(nowDate.getMonth() + 1)}`;
        return { from: `${m}-01`, to: U.monthEnd(`${m}-01`), error: '' };
      }
      case 'year':
        return { from: `${f.year}-01-01`, to: `${f.year}-12-31`, error: '' };
      case 'range':
        if (f.from && f.to && f.from > f.to) return { from: '', to: '', error: '"From" date must be on or before the "To" date.' };
        return { from: f.from, to: f.to, error: '' };
      default:
        return { from: '', to: '', error: '' };
    }
  }

  function filteredTransactions(range) {
    return FT.Transactions.inRange(range.from, range.to).filter((t) => !f.tagIds.length || f.tagIds.includes(t.tagId));
  }

  /* ------------------------------ time buckets ------------------------------ */
  const keyOf = (iso, g) => {
    if (g === 'weekly') return U.startOfWeek(iso);
    if (g === 'monthly') return iso.slice(0, 7);
    if (g === 'yearly') return iso.slice(0, 4);
    return iso;
  };

  function bucketKeys(start, end, g) {
    const keys = [];
    if (g === 'daily') {
      for (let d = start; d <= end; d = U.addDays(d, 1)) keys.push(d);
    } else if (g === 'weekly') {
      for (let d = U.startOfWeek(start); d <= end; d = U.addDays(d, 7)) keys.push(d);
    } else if (g === 'monthly') {
      let y = Number(start.slice(0, 4));
      let m = Number(start.slice(5, 7));
      const endKey = end.slice(0, 7);
      for (;;) {
        const k = `${y}-${U.pad(m)}`;
        keys.push(k);
        if (k >= endKey) break;
        if (++m > 12) { m = 1; y++; }
      }
    } else {
      for (let y = Number(start.slice(0, 4)); y <= Number(end.slice(0, 4)); y++) keys.push(String(y));
    }
    return keys;
  }

  function bucketLabel(key, g, multiYear) {
    if (g === 'daily') return multiYear ? U.formatDate(key) : U.formatDayMonth(key);
    if (g === 'weekly') return `Wk of ${multiYear ? U.formatDate(key) : U.formatDayMonth(key)}`;
    if (g === 'monthly') return `${U.MONTHS_SHORT[Number(key.slice(5, 7)) - 1]} ${key.slice(0, 4)}`;
    return key;
  }

  function buildSeries(tx, range, g) {
    if (!tx.length) return { keys: [], labels: [], values: [] };
    const dates = tx.map((t) => t.date).sort();
    const start = range.from || dates[0];
    const end = range.to || dates[dates.length - 1];
    const keys = bucketKeys(start, end, g);
    const totals = new Map(keys.map((k) => [k, 0]));
    tx.forEach((t) => { const k = keyOf(t.date, g); totals.set(k, (totals.get(k) || 0) + t.amount); });
    const multiYear = start.slice(0, 4) !== end.slice(0, 4);
    return {
      keys,
      labels: keys.map((k) => bucketLabel(k, g, multiYear)),
      values: keys.map((k) => U.round2(totals.get(k) || 0)),
    };
  }

  /* ------------------------------ heatmap ------------------------------ */
  function heatmapHtml(tx, range) {
    const dates = tx.map((t) => t.date).sort();
    let start = range.from || dates[0];
    let end = range.to || dates[dates.length - 1];
    let capped = false;
    if (U.diffDays(start, end) > 371) { start = U.addDays(end, -371); capped = true; }

    const perDay = new Map();
    tx.forEach((t) => { if (t.date >= start && t.date <= end) perDay.set(t.date, (perDay.get(t.date) || 0) + t.amount); });
    const max = Math.max(0, ...perDay.values());

    let cols = '';
    let lastMonth = -1;
    for (let w = U.startOfWeek(start); w <= end; w = U.addDays(w, 7)) {
      let cells = '';
      let label = '';
      for (let i = 0; i < 7; i++) {
        const iso = U.addDays(w, i);
        if (iso < start || iso > end) { cells += '<span class="hm-cell hm-out"></span>'; continue; }
        const month = U.parseISO(iso).getMonth();
        if (month !== lastMonth) { label = U.MONTHS_SHORT[month]; lastMonth = month; }
        const total = U.round2(perDay.get(iso) || 0);
        const lvl = total > 0 && max > 0 ? Math.min(4, Math.max(1, Math.ceil((total / max) * 4))) : 0;
        cells += `<span class="hm-cell lvl-${lvl}" title="${U.formatDate(iso)}: ${total ? U.formatCurrency(total) : 'no spending'}"></span>`;
      }
      cols += `<div class="hm-col"><span class="hm-label"><span>${label}</span></span>${cells}</div>`;
    }
    const days = ['Mon', '', 'Wed', '', 'Fri', '', 'Sun'].map((d) => `<span class="hm-day">${d}</span>`).join('');
    return `
      <div class="heatmap-wrap">
        <div class="heatmap">
          <div class="hm-col hm-days"><span class="hm-label"></span>${days}</div>
          ${cols}
        </div>
      </div>
      <div class="hm-legend">
        <span>${capped ? 'Showing the most recent 53 weeks of the selected period. ' : ''}Less</span>
        <i class="hm-cell lvl-0"></i><i class="hm-cell lvl-1"></i><i class="hm-cell lvl-2"></i><i class="hm-cell lvl-3"></i><i class="hm-cell lvl-4"></i>
        <span>More</span>
      </div>`;
  }

  /* ------------------------------ sections ------------------------------ */
  const el = (sel) => root.querySelector(sel);

  function renderCompare() {
    const host = el('#compareBox');
    if (!host || !ctx) return;
    const tags = FT.Tags.getAll();
    const valid = (id) => tags.some((t) => t.id === id);
    const spending = ctx.rows.filter((r) => r.total > 0);
    if (!valid(f.cmpA)) f.cmpA = (spending[0] || ctx.rows[0] || {}).tag?.id || '';
    if (!valid(f.cmpB) || f.cmpB === f.cmpA) f.cmpB = (spending.find((r) => r.tag.id !== f.cmpA) || ctx.rows.find((r) => r.tag.id !== f.cmpA) || {}).tag?.id || '';

    const total = (id) => (ctx.rows.find((r) => r.tag.id === id) || { total: 0 }).total;
    const a = FT.Tags.getById(f.cmpA);
    const b = FT.Tags.getById(f.cmpB);
    const ta = total(f.cmpA);
    const tb = total(f.cmpB);
    const opts = (sel) => tags.map((t) => `<option value="${t.id}" ${t.id === sel ? 'selected' : ''}>${U.escapeHtml(t.name)}</option>`).join('');

    let verdict;
    if (!ta && !tb) verdict = 'Neither tag has spending in this selection.';
    else if (ta === tb) verdict = `${U.escapeHtml(a.name)} and ${U.escapeHtml(b.name)} are equal.`;
    else {
      const [hi, lo, th, tl] = ta > tb ? [a, b, ta, tb] : [b, a, tb, ta];
      const extra = tl > 0 ? ` (${U.formatPercent(((th - tl) / tl) * 100)} higher)` : '';
      verdict = `<strong>${U.escapeHtml(hi.name)}</strong> is higher than <strong>${U.escapeHtml(lo.name)}</strong> by <strong>${U.formatCurrency(th - tl)}</strong>${extra}.`;
    }
    const share = ta + tb > 0 ? (ta / (ta + tb)) * 100 : 50;

    host.innerHTML = `
      <div class="compare-selects">
        <select id="cmpA" class="input" aria-label="First tag">${opts(f.cmpA)}</select>
        <span class="vs">vs</span>
        <select id="cmpB" class="input" aria-label="Second tag">${opts(f.cmpB)}</select>
      </div>
      <div class="compare-bar" aria-hidden="true">
        <span style="width:${share}%;background:${a.color}"></span><span style="width:${100 - share}%;background:${b.color}"></span>
      </div>
      <div class="compare-values">
        <div><i class="dot" style="background:${a.color}"></i>${U.escapeHtml(a.name)}<strong>${U.formatCurrency(ta)}</strong></div>
        <div><i class="dot" style="background:${b.color}"></i>${U.escapeHtml(b.name)}<strong>${U.formatCurrency(tb)}</strong></div>
      </div>
      <p class="compare-verdict">${verdict}</p>`;
    host.querySelector('#cmpA').addEventListener('change', (e) => { f.cmpA = e.target.value; renderCompare(); });
    host.querySelector('#cmpB').addEventListener('change', (e) => { f.cmpB = e.target.value; renderCompare(); });
  }

  function renderTime() {
    const host = el('#timeSection');
    if (!host || !ctx) return;
    const g = f.granularity;
    const series = buildSeries(ctx.tx, ctx.range, g);
    const nonZero = series.keys.map((k, i) => ({ label: series.labels[i], value: series.values[i] })).filter((r) => r.value > 0);
    const peak = nonZero.reduce((m, r) => (r.value > m.value ? r : m), { value: 0, label: '-' });
    const avg = nonZero.length ? U.round2(U.sum(ctx.tx) / series.keys.length) : 0;
    const gName = { daily: 'day', weekly: 'week', monthly: 'month', yearly: 'year' }[g];

    host.innerHTML = `
      <header class="section-head">
        <div><h3>Spending over time</h3><p>Trend of your expenses, grouped by ${gName}.</p></div>
        <div class="segmented" role="group" aria-label="Time grouping">
          ${GRANULARITIES.map((o) => `<button type="button" class="seg ${o.id === g ? 'active' : ''}" data-gran="${o.id}" aria-pressed="${o.id === g}">${o.label}</button>`).join('')}
        </div>
      </header>
      <div class="chart-box chart-line"><canvas id="lineChart"></canvas></div>
      <div class="time-stats">
        <div><span>Average per ${gName}</span><strong>${U.formatCurrency(avg)}</strong></div>
        <div><span>Peak ${gName}</span><strong>${U.formatCurrency(peak.value)}</strong><small>${U.escapeHtml(peak.label)}</small></div>
        <div><span>${gName[0].toUpperCase() + gName.slice(1)}s with spending</span><strong>${nonZero.length}</strong><small>of ${series.keys.length}</small></div>
      </div>
      <details class="period-details">
        <summary>${GRANULARITIES.find((o) => o.id === g).label} breakdown (${nonZero.length})</summary>
        <div class="period-table">
          ${[...nonZero].reverse().map((r) => `<div class="period-row"><span>${U.escapeHtml(r.label)}</span><strong>${U.formatCurrency(r.value)}</strong></div>`).join('')}
        </div>
      </details>`;

    host.querySelectorAll('[data-gran]').forEach((b) => b.addEventListener('click', () => { f.granularity = b.dataset.gran; renderTime(); }));

    const accent = CK.cssVar('--accent');
    CK.render('line', 'lineChart', {
      type: 'line',
      data: {
        labels: series.labels,
        datasets: [{
          label: 'Spending',
          data: series.values,
          borderColor: accent,
          backgroundColor: U.hexToRgba(accent, 0.12),
          fill: true,
          tension: 0.3,
          borderWidth: 2,
          pointRadius: series.values.length > 40 ? 0 : 3,
          pointHoverRadius: 5,
          pointBackgroundColor: accent,
        }],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => ` ${U.formatCurrency(c.parsed.y)}` } } },
        scales: {
          x: { grid: { display: false }, ticks: { maxTicksLimit: 10, maxRotation: 0 } },
          y: { beginAtZero: true, ticks: { callback: (v) => U.formatCompact(v), maxTicksLimit: 6 } },
        },
      },
    });
  }

  function renderResults() {
    const host = el('#anResults');
    CK.destroyAll();
    const all = FT.Transactions.getAll();
    const range = resolveRange();
    root.querySelector('#anRangeError').textContent = range.error;

    if (!all.length) {
      host.innerHTML = FT.UI.emptyState({
        title: 'No data to analyse yet',
        text: 'Add some expenses and your analytics will appear here.',
        actionHtml: '<button type="button" class="btn btn-primary" id="anAdd">Add Expense</button>',
      });
      host.querySelector('#anAdd').addEventListener('click', () => FT.Transactions.openForm());
      ctx = null;
      return;
    }
    const tx = range.error ? [] : filteredTransactions(range);
    if (!tx.length) {
      host.innerHTML = FT.UI.emptyState({ title: 'No expenses match these filters', text: 'Try a different period or tag selection.' });
      ctx = null;
      return;
    }

    const rows = FT.Tags.totals(tx);
    const spending = rows.filter((r) => r.total > 0);
    const total = U.sum(tx);
    const top = spending[0];
    const low = spending[spending.length - 1];
    const dates = tx.map((t) => t.date).sort();
    const spanDays = U.diffDays(range.from || dates[0], range.to || dates[dates.length - 1]) + 1;
    ctx = { tx, rows, range };

    host.innerHTML = `
      <div class="stat-grid">
        ${FT.UI.statCard({ label: 'Total spent', value: U.formatCurrency(total), sub: `${tx.length} transaction${tx.length === 1 ? '' : 's'}`, iconName: 'wallet', tone: 'accent' })}
        ${FT.UI.statCard({ label: 'Average per day', value: U.formatCurrency(total / spanDays), sub: `over ${spanDays} day${spanDays === 1 ? '' : 's'}`, iconName: 'trend', tone: 'blue' })}
        ${FT.UI.statCard({ label: 'Highest spending tag', value: U.escapeHtml(top.tag.name), sub: `${U.formatCurrency(top.total)} · ${U.formatPercent(top.percent)}`, iconName: 'tag', tone: 'red' })}
        ${FT.UI.statCard({ label: 'Lowest spending tag', value: U.escapeHtml(low.tag.name), sub: `${U.formatCurrency(low.total)} · ${U.formatPercent(low.percent)}`, iconName: 'tag', tone: 'green' })}
      </div>

      <div class="grid-2">
        <section class="card chart-card">
          <header class="section-head"><div><h3>Distribution by tag</h3><p>Share of total spending</p></div></header>
          <div class="chart-box chart-donut"><canvas id="donutChart"></canvas></div>
        </section>
        <section class="card chart-card">
          <header class="section-head"><div><h3>Compare tags</h3><p>Total spending per tag</p></div></header>
          <div class="chart-box" style="height:${Math.max(240, spending.length * 38 + 40)}px"><canvas id="barChart"></canvas></div>
        </section>
      </div>

      <div class="grid-2">
        <section class="card">
          <header class="section-head"><div><h3>Tag breakdown</h3><p>Totals and percentage contribution</p></div></header>
          <div class="breakdown">
            ${spending.map((r) => `
              <div class="breakdown-row" style="--tag:${r.tag.color}">
                <div class="breakdown-top">${FT.Tags.chip(r.tag)}<span class="breakdown-amt">${U.formatCurrency(r.total)}</span><span class="breakdown-pct">${U.formatPercent(r.percent)}</span></div>
                <div class="progress"><span style="width:${r.percent.toFixed(1)}%"></span></div>
                <small>${r.count} transaction${r.count === 1 ? '' : 's'} · avg ${U.formatCurrency(r.total / r.count)}</small>
              </div>`).join('')}
          </div>
        </section>
        <section class="card">
          <header class="section-head"><div><h3>Head-to-head</h3><p>Compare any two tags</p></div></header>
          <div id="compareBox"></div>
        </section>
      </div>

      <section class="card" id="timeSection"></section>

      <section class="card">
        <header class="section-head"><div><h3>Spending heatmap</h3><p>Darker days mean higher spending</p></div></header>
        ${heatmapHtml(tx, range)}
      </section>`;

    renderCompare();
    renderTime();

    CK.render('donut', 'donutChart', {
      type: 'doughnut',
      data: {
        labels: spending.map((r) => r.tag.name),
        datasets: [{ data: spending.map((r) => r.total), backgroundColor: spending.map((r) => r.tag.color), borderColor: CK.cssVar('--surface'), borderWidth: 3, hoverOffset: 6 }],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '65%',
        plugins: {
          legend: { position: 'bottom', labels: { usePointStyle: true, boxWidth: 8, padding: 14 } },
          tooltip: { callbacks: { label: (c) => ` ${c.label}: ${U.formatCurrency(c.parsed)} (${U.formatPercent(U.percentOf(c.parsed, total))})` } },
        },
      },
    });

    CK.render('bar', 'barChart', {
      type: 'bar',
      data: {
        labels: spending.map((r) => r.tag.name),
        datasets: [{ data: spending.map((r) => r.total), backgroundColor: spending.map((r) => r.tag.color), borderRadius: 6, maxBarThickness: 26 }],
      },
      options: {
        indexAxis: 'y',
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => ` ${U.formatCurrency(c.parsed.x)}` } } },
        scales: {
          x: { beginAtZero: true, ticks: { callback: (v) => U.formatCompact(v), maxTicksLimit: 6 } },
          y: { grid: { display: false } },
        },
      },
    });
  }

  /* ------------------------------ filter bar ------------------------------ */
  function yearOptions() {
    const years = new Set(FT.Transactions.getAll().map((t) => t.date.slice(0, 4)));
    years.add(String(nowDate.getFullYear()));
    years.add(f.year);
    return [...years].sort().reverse();
  }

  function syncPeriodFields() {
    root.querySelectorAll('[data-period-field]').forEach((n) => { n.hidden = n.dataset.periodField !== f.period && !(n.dataset.periodField === 'range' && f.period === 'range'); });
  }

  function renderPage(container) {
    root = container;
    const tags = FT.Tags.getAll();
    f.tagIds = f.tagIds.filter((id) => tags.some((t) => t.id === id));

    container.innerHTML = `
      <section class="card filters-card">
        <div class="filters-grid">
          <div class="field">
            <label for="anPeriod">Period</label>
            <select id="anPeriod" class="input">
              <option value="all">All time</option>
              <option value="month">Specific month</option>
              <option value="year">Specific year</option>
              <option value="range">Custom date range</option>
            </select>
          </div>
          <div class="field" data-period-field="month" hidden>
            <label for="anMonth">Month</label>
            <input id="anMonth" class="input" type="month" value="${f.month}">
          </div>
          <div class="field" data-period-field="year" hidden>
            <label for="anYear">Year</label>
            <select id="anYear" class="input">${yearOptions().map((y) => `<option value="${y}" ${y === f.year ? 'selected' : ''}>${y}</option>`).join('')}</select>
          </div>
          <div class="field" data-period-field="range" hidden>
            <label for="anFrom">From</label>
            <input id="anFrom" class="input" type="date" value="${f.from}">
          </div>
          <div class="field" data-period-field="range" hidden>
            <label for="anTo">To</label>
            <input id="anTo" class="input" type="date" value="${f.to}">
          </div>
          <div class="field filter-actions"><button type="button" class="btn btn-ghost" id="anReset">Reset filters</button></div>
        </div>
        <div class="field">
          <label>Tags <span class="optional">(select one or more; none selected = all tags)</span></label>
          <div class="chip-filter" id="anTags">
            ${tags.map((t) => `<button type="button" class="pick-chip ${f.tagIds.includes(t.id) ? 'active' : ''}" data-tag="${t.id}" style="--tag:${t.color}" aria-pressed="${f.tagIds.includes(t.id)}"><i class="dot"></i>${U.escapeHtml(t.name)}</button>`).join('')}
          </div>
        </div>
        <small class="field-error" id="anRangeError"></small>
      </section>
      <div id="anResults"></div>`;

    const $ = (s) => container.querySelector(s);
    $('#anPeriod').value = f.period;
    syncPeriodFields();

    $('#anPeriod').addEventListener('change', (e) => { f.period = e.target.value; syncPeriodFields(); renderResults(); });
    $('#anMonth').addEventListener('change', (e) => { f.month = e.target.value; renderResults(); });
    $('#anYear').addEventListener('change', (e) => { f.year = e.target.value; renderResults(); });
    $('#anFrom').addEventListener('change', (e) => { f.from = e.target.value; renderResults(); });
    $('#anTo').addEventListener('change', (e) => { f.to = e.target.value; renderResults(); });
    $('#anReset').addEventListener('click', () => {
      Object.assign(f, { period: 'all', month: `${nowDate.getFullYear()}-${U.pad(nowDate.getMonth() + 1)}`, year: String(nowDate.getFullYear()), from: '', to: '', tagIds: [] });
      renderPage(container);
    });
    $('#anTags').querySelectorAll('[data-tag]').forEach((b) =>
      b.addEventListener('click', () => {
        const id = b.dataset.tag;
        f.tagIds = f.tagIds.includes(id) ? f.tagIds.filter((x) => x !== id) : [...f.tagIds, id];
        b.classList.toggle('active', f.tagIds.includes(id));
        b.setAttribute('aria-pressed', String(f.tagIds.includes(id)));
        renderResults();
      })
    );
    renderResults();
  }

  FT.Analytics = { renderPage, buildSeries, bucketKeys };
})();
