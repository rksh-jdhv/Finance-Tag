/**
 * calendar.js - interactive monthly calendar with daily totals, tag indicators and a day detail panel.
 */
(function () {
  'use strict';
  const FT = window.FT;
  const U = FT.Utils;
  const { icon } = FT.Icons;

  const now = new Date();
  const view = { year: now.getFullYear(), month: now.getMonth(), selected: U.todayISO() };

  function shiftMonth(delta) {
    const d = new Date(view.year, view.month + delta, 1);
    view.year = d.getFullYear();
    view.month = d.getMonth();
    // keep the selection inside the visible month
    const day = Math.min(U.parseISO(view.selected).getDate(), U.daysInMonth(view.year, view.month));
    view.selected = `${view.year}-${U.pad(view.month + 1)}-${U.pad(day)}`;
  }

  function goToday() {
    const t = new Date();
    view.year = t.getFullYear();
    view.month = t.getMonth();
    view.selected = U.todayISO();
  }

  /** Returns every grid cell (Monday-first, padded to full weeks) with its day data. */
  function buildGrid() {
    const first = new Date(view.year, view.month, 1);
    const lead = (first.getDay() + 6) % 7;
    const total = U.daysInMonth(view.year, view.month);
    const cells = Math.ceil((lead + total) / 7) * 7;

    const monthPrefix = `${view.year}-${U.pad(view.month + 1)}-`;
    const perDay = new Map();
    FT.Transactions.getAll().forEach((t) => {
      if (!t.date.startsWith(monthPrefix)) return;
      const e = perDay.get(t.date) || { total: 0, count: 0, tags: new Map() };
      e.total += t.amount;
      e.count++;
      e.tags.set(t.tagId, (e.tags.get(t.tagId) || 0) + t.amount);
      perDay.set(t.date, e);
    });

    const out = [];
    for (let i = 0; i < cells; i++) {
      const dayNum = i - lead + 1;
      if (dayNum < 1 || dayNum > total) { out.push(null); continue; }
      const iso = `${monthPrefix}${U.pad(dayNum)}`;
      out.push({ iso, dayNum, data: perDay.get(iso) || null });
    }
    return { cells: out, perDay };
  }

  function cellHtml(cell, today, maxTotal) {
    if (!cell) return '<div class="cal-cell cal-empty" aria-hidden="true"></div>';
    const { iso, dayNum, data } = cell;
    const cls = ['cal-cell'];
    if (iso === today) cls.push('is-today');
    if (iso === view.selected) cls.push('is-selected');
    if (data) cls.push('has-spend');

    let dots = '';
    let intensity = '';
    if (data) {
      const topTags = [...data.tags.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
      dots = `<span class="cal-dots">${topTags.map(([id]) => `<i style="background:${FT.Tags.getById(id).color}"></i>`).join('')}${data.tags.size > 4 ? '<em>+</em>' : ''}</span>`;
      intensity = `style="--intensity:${(0.08 + 0.2 * (data.total / maxTotal)).toFixed(2)}"`;
    }
    const label = `${U.formatDateLong(iso)}${data ? `, ${U.formatCurrency(data.total)} spent in ${data.count} expense${data.count === 1 ? '' : 's'}` : ', no expenses'}`;
    return `
      <button type="button" class="${cls.join(' ')}" data-date="${iso}" ${intensity} aria-label="${U.escapeHtml(label)}" aria-pressed="${iso === view.selected}">
        <span class="cal-day">${dayNum}</span>
        ${data ? `<span class="cal-total">${U.formatCompact(data.total)}</span>${dots}` : ''}
      </button>`;
  }

  function renderDetail(host) {
    const list = FT.Transactions.byDate(view.selected).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const total = U.sum(list);
    host.innerHTML = `
      <header class="detail-head">
        <div>
          <h3>${U.formatDateLong(view.selected)}</h3>
          <p>${list.length} expense${list.length === 1 ? '' : 's'}</p>
        </div>
        <div class="detail-total"><span>Day total</span><strong>${U.formatCurrency(total)}</strong></div>
      </header>
      <button type="button" class="btn btn-primary btn-block" id="calAdd">${icon('plus', 16)} Add expense on this day</button>
      <div class="detail-list">
        ${list.length
          ? list.map((t) => FT.Transactions.rowHtml(t, { showDate: false })).join('')
          : FT.UI.emptyState({ title: 'No expenses', text: 'Nothing recorded for this date.' })}
      </div>`;
    host.querySelector('#calAdd').addEventListener('click', () => FT.Transactions.openForm({ date: view.selected }));
    FT.Transactions.bindRowActions(host);
  }

  function renderPage(container) {
    const { cells, perDay } = buildGrid();
    const today = U.todayISO();
    const maxTotal = Math.max(1, ...[...perDay.values()].map((d) => d.total));
    const monthTx = [...perDay.values()];
    const monthTotal = U.round2(monthTx.reduce((s, d) => s + d.total, 0));
    const activeDays = perDay.size;

    container.innerHTML = `
      <div class="calendar-layout">
        <section class="card calendar-card">
          <header class="cal-head">
            <div class="cal-title">
              <h2>${U.MONTHS[view.month]} ${view.year}</h2>
              <p>${U.formatCurrency(monthTotal)} across ${activeDays} day${activeDays === 1 ? '' : 's'}</p>
            </div>
            <div class="cal-nav">
              <button type="button" class="btn btn-ghost btn-sm" id="calToday">Today</button>
              <button type="button" class="icon-btn" id="calPrev" aria-label="Previous month">${icon('left')}</button>
              <button type="button" class="icon-btn" id="calNext" aria-label="Next month">${icon('right')}</button>
            </div>
          </header>
          <div class="cal-weekdays">${U.WEEKDAYS_MON_FIRST.map((d) => `<span>${d}</span>`).join('')}</div>
          <div class="cal-grid" id="calGrid">${cells.map((c) => cellHtml(c, today, maxTotal)).join('')}</div>
          <p class="cal-legend">Dots show the tags used each day. Darker cells mean higher spending.</p>
        </section>
        <aside class="card day-detail" id="dayDetail"></aside>
      </div>`;

    const detail = container.querySelector('#dayDetail');
    renderDetail(detail);

    container.querySelector('#calPrev').addEventListener('click', () => { shiftMonth(-1); renderPage(container); });
    container.querySelector('#calNext').addEventListener('click', () => { shiftMonth(1); renderPage(container); });
    container.querySelector('#calToday').addEventListener('click', () => { goToday(); renderPage(container); });
    container.querySelectorAll('.cal-cell[data-date]').forEach((btn) =>
      btn.addEventListener('click', () => {
        view.selected = btn.dataset.date;
        container.querySelectorAll('.cal-cell.is-selected').forEach((c) => { c.classList.remove('is-selected'); c.setAttribute('aria-pressed', 'false'); });
        btn.classList.add('is-selected');
        btn.setAttribute('aria-pressed', 'true');
        renderDetail(detail);
        if (window.matchMedia('(max-width: 960px)').matches) detail.scrollIntoView({ behavior: 'smooth', block: 'start' });
      })
    );
  }

  /** Called when the user adds an expense while on the calendar page: default to the selected date. */
  const getSelectedDate = () => view.selected;

  FT.Calendar = { renderPage, getSelectedDate };
})();
