/**
 * transactions.js - expense CRUD, validation, filtering/sorting, expense form modal,
 * reusable transaction rows and the "Transactions" history page.
 */
(function () {
  'use strict';
  const FT = window.FT;
  const U = FT.Utils;
  const S = FT.Storage;
  const { icon } = FT.Icons;

  const MAX_AMOUNT = 100000000; // ₹10 crore sanity cap

  /* ------------------------------ data ------------------------------ */
  const getAll = () => S.state.transactions;
  const getById = (id) => S.state.transactions.find((t) => t.id === id);
  const byDate = (iso) => S.state.transactions.filter((t) => t.date === iso);
  const inRange = (from, to, list = S.state.transactions) =>
    list.filter((t) => (!from || t.date >= from) && (!to || t.date <= to));

  function validate(input) {
    const errors = {};
    const raw = String(input.amount ?? '').trim();
    const amount = Number(raw);
    if (raw === '') errors.amount = 'Amount is required.';
    else if (!Number.isFinite(amount)) errors.amount = 'Enter a valid number.';
    else if (amount <= 0) errors.amount = 'Amount must be greater than zero.';
    else if (amount > MAX_AMOUNT) errors.amount = 'Amount is too large.';
    else if (!/^\d+(\.\d{1,2})?$/.test(raw.replace(/^\+/, ''))) errors.amount = 'Use at most 2 decimal places.';

    const description = String(input.description ?? '').trim();
    if (!description) errors.description = 'Description is required.';
    else if (description.length > 100) errors.description = 'Keep the description under 100 characters.';

    if (!U.isValidISO(input.date)) errors.date = 'Select a valid date.';
    if (String(input.notes ?? '').length > 500) errors.notes = 'Notes must be 500 characters or fewer.';
    return errors;
  }

  function normalise(input) {
    return {
      amount: U.round2(Number(input.amount)),
      description: String(input.description).trim(),
      tagId: input.tagId,
      date: input.date,
      notes: String(input.notes ?? '').trim(),
    };
  }

  function add(input) {
    const tx = { id: U.uid(), ...normalise(input), createdAt: new Date().toISOString() };
    S.state.transactions.push(tx);
    S.saveTransactions();
    FT.Events.emit('data:changed', { scope: 'transactions' });
    return tx;
  }

  function update(id, input) {
    const tx = getById(id);
    if (!tx) return null;
    Object.assign(tx, normalise(input));
    S.saveTransactions();
    FT.Events.emit('data:changed', { scope: 'transactions' });
    return tx;
  }

  function remove(id) {
    const before = S.state.transactions.length;
    S.state.transactions = S.state.transactions.filter((t) => t.id !== id);
    if (S.state.transactions.length === before) return false;
    S.saveTransactions();
    FT.Events.emit('data:changed', { scope: 'transactions' });
    return true;
  }

  const SORTERS = {
    newest: (a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt),
    oldest: (a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt),
    highest: (a, b) => b.amount - a.amount || SORTERS.newest(a, b),
    lowest: (a, b) => a.amount - b.amount || SORTERS.newest(a, b),
  };

  /** criteria: { search, tagIds[], from, to, sort } */
  function query({ search = '', tagIds = [], from = '', to = '', sort = 'newest' } = {}) {
    const q = search.trim().toLowerCase();
    return S.state.transactions
      .filter((t) => (!q || t.description.toLowerCase().includes(q)) && (!tagIds.length || tagIds.includes(t.tagId)) && (!from || t.date >= from) && (!to || t.date <= to))
      .sort(SORTERS[sort] || SORTERS.newest);
  }

  /* ------------------------------ CSV ------------------------------ */
  function exportCSV(list = getAll()) {
    const header = ['ID', 'Date', 'Description', 'Tag', 'Amount (INR)', 'Notes', 'Created At'];
    const rows = [...list].sort(SORTERS.newest).map((t) =>
      [t.id, t.date, t.description, FT.Tags.getById(t.tagId).name, t.amount.toFixed(2), t.notes, t.createdAt].map(U.csvCell).join(',')
    );
    // BOM keeps ₹ / unicode intact when opened in Excel
    U.downloadFile(`finance-tag-expenses-${U.todayISO()}.csv`, '\ufeff' + [header.join(','), ...rows].join('\r\n'), 'text/csv;charset=utf-8');
  }

  /* ----------------------------- row UI ----------------------------- */
  function rowHtml(tx, { actions = true, showDate = true } = {}) {
    const tag = FT.Tags.getById(tx.tagId);
    return `
      <div class="tx-row" style="--tag:${tag.color}" data-tx="${tx.id}">
        <span class="tx-dot"></span>
        <div class="tx-main">
          <span class="tx-desc">${U.escapeHtml(tx.description)}</span>
          <span class="tx-meta">${showDate ? `<span>${U.formatDate(tx.date)}</span>` : ''}${FT.Tags.chip(tag)}</span>
          ${tx.notes ? `<span class="tx-notes">${U.escapeHtml(tx.notes)}</span>` : ''}
        </div>
        <strong class="tx-amount">${U.formatCurrency(tx.amount)}</strong>
        ${actions ? `<div class="row-actions">
          <button type="button" class="icon-btn sm" data-edit-tx="${tx.id}" aria-label="Edit ${U.escapeHtml(tx.description)}">${icon('edit', 16)}</button>
          <button type="button" class="icon-btn sm danger" data-delete-tx="${tx.id}" aria-label="Delete ${U.escapeHtml(tx.description)}">${icon('trash', 16)}</button>
        </div>` : ''}
      </div>`;
  }

  function bindRowActions(root) {
    root.querySelectorAll('[data-edit-tx]').forEach((b) => b.addEventListener('click', () => openForm({ id: b.dataset.editTx })));
    root.querySelectorAll('[data-delete-tx]').forEach((b) => b.addEventListener('click', () => confirmDelete(b.dataset.deleteTx)));
  }

  async function confirmDelete(id) {
    const tx = getById(id);
    if (!tx) return;
    const ok = await FT.UI.confirm({
      title: 'Delete expense?',
      message: `Delete <strong>${U.escapeHtml(tx.description)}</strong> (${U.formatCurrency(tx.amount)} on ${U.formatDate(tx.date)})? This cannot be undone.`,
      confirmText: 'Delete',
      danger: true,
    });
    if (ok && remove(id)) FT.UI.toast('Expense deleted.');
  }

  /* --------------------------- expense form --------------------------- */
  /** openForm({ id }) edits; openForm({ date }) adds with a preset date. */
  function openForm({ id = null, date = null } = {}) {
    const editing = id ? getById(id) : null;
    if (id && !editing) return;
    const v = editing || { amount: '', description: '', tagId: '', date: date || U.todayISO(), notes: '' };

    const modal = FT.UI.openModal({
      title: editing ? 'Edit Expense' : 'Add Expense',
      body: `
        <form id="expenseForm" novalidate>
          <div class="form-grid">
            <div class="field">
              <label for="exAmount">Amount (₹)</label>
              <input id="exAmount" class="input" type="number" inputmode="decimal" min="0.01" step="0.01" placeholder="0.00" value="${v.amount}" required>
              <small class="field-error" data-error="amount"></small>
            </div>
            <div class="field">
              <label for="exDate">Date</label>
              <input id="exDate" class="input" type="date" value="${v.date}" required>
              <small class="field-error" data-error="date"></small>
            </div>
          </div>
          <div class="field">
            <label for="exDesc">Description</label>
            <input id="exDesc" class="input" type="text" maxlength="100" placeholder="e.g. Lunch at office canteen" value="${U.escapeHtml(v.description)}" required>
            <small class="field-error" data-error="description"></small>
          </div>
          <div class="field">
            <label>Tag</label>
            ${FT.Tags.pickerHtml(v.tagId)}
            <small class="field-error" data-error="tag"></small>
          </div>
          <div class="field">
            <label for="exNotes">Notes <span class="optional">(optional)</span></label>
            <textarea id="exNotes" class="input" rows="2" maxlength="500" placeholder="Anything worth remembering...">${U.escapeHtml(v.notes)}</textarea>
            <small class="field-error" data-error="notes"></small>
          </div>
          <div class="modal-actions">
            <button type="button" class="btn btn-ghost" data-cancel>Cancel</button>
            <button type="submit" class="btn btn-primary">${editing ? 'Save Changes' : 'Add Expense'}</button>
          </div>
        </form>`,
    });

    const form = modal.el.querySelector('#expenseForm');
    FT.Tags.bindPicker(form);
    form.querySelector('[data-cancel]').addEventListener('click', () => modal.close());
    const showErrors = (errs) =>
      form.querySelectorAll('[data-error]').forEach((el) => { el.textContent = errs[el.dataset.error] || ''; });

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const input = {
        amount: form.querySelector('#exAmount').value,
        description: form.querySelector('#exDesc').value,
        date: form.querySelector('#exDate').value,
        notes: form.querySelector('#exNotes').value,
      };
      const errors = validate(input);
      const picked = FT.Tags.readPicker(form);
      if (picked.error) errors.tag = picked.error;
      showErrors(errors);
      if (Object.keys(errors).length) {
        const first = form.querySelector('.field-error:not(:empty)');
        if (first) first.closest('.field').querySelector('input,textarea')?.focus();
        return;
      }
      input.tagId = picked.tagId;
      if (editing) update(editing.id, input);
      else add(input);
      modal.close();
      FT.UI.toast(editing ? 'Expense updated.' : 'Expense added.');
    });
  }

  /* ------------------------ transactions page ------------------------ */
  const filters = { search: '', tagIds: [], from: '', to: '', sort: 'newest' };
  const resetFilters = () => Object.assign(filters, { search: '', tagIds: [], from: '', to: '', sort: 'newest' });

  function renderPage(container) {
    const tags = FT.Tags.getAll();
    if (filters.tagIds.length) filters.tagIds = filters.tagIds.filter((id) => tags.some((t) => t.id === id));

    container.innerHTML = `
      <section class="card filters-card">
        <div class="filters-grid">
          <div class="field grow">
            <label for="fSearch">Search description</label>
            <div class="input-icon">${icon('search', 16)}<input id="fSearch" class="input" type="search" placeholder="Search expenses..." value="${U.escapeHtml(filters.search)}"></div>
          </div>
          <div class="field">
            <label for="fTag">Tag</label>
            <select id="fTag" class="input">
              <option value="">All tags</option>
              ${tags.map((t) => `<option value="${t.id}" ${filters.tagIds[0] === t.id ? 'selected' : ''}>${U.escapeHtml(t.name)}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label for="fFrom">From</label>
            <input id="fFrom" class="input" type="date" value="${filters.from}">
          </div>
          <div class="field">
            <label for="fTo">To</label>
            <input id="fTo" class="input" type="date" value="${filters.to}">
          </div>
          <div class="field">
            <label for="fSort">Sort by</label>
            <select id="fSort" class="input">
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
              <option value="highest">Highest amount</option>
              <option value="lowest">Lowest amount</option>
            </select>
          </div>
          <div class="field filter-actions">
            <button type="button" class="btn btn-ghost" id="fClear">Clear</button>
          </div>
        </div>
        <small class="field-error" id="fError"></small>
      </section>
      <div class="summary-strip" id="txSummary"></div>
      <section class="card list-card"><div id="txList"></div></section>`;

    container.querySelector('#fSort').value = filters.sort;
    const $ = (sel) => container.querySelector(sel);

    const refresh = () => {
      const err = filters.from && filters.to && filters.from > filters.to;
      $('#fError').textContent = err ? '"From" date must be on or before the "To" date.' : '';
      const list = err ? [] : query(filters);
      const total = U.sum(list);
      const all = getAll();
      $('#txSummary').innerHTML = `
        <div class="summary-item"><span>Showing</span><strong>${list.length} of ${all.length}</strong></div>
        <div class="summary-item"><span>Total</span><strong>${U.formatCurrency(total)}</strong></div>
        <div class="summary-item"><span>Average</span><strong>${U.formatCurrency(list.length ? total / list.length : 0)}</strong></div>
        <div class="summary-item"><span>Largest</span><strong>${U.formatCurrency(list.length ? Math.max(...list.map((t) => t.amount)) : 0)}</strong></div>`;
      const host = $('#txList');
      if (!all.length) {
        host.innerHTML = FT.UI.emptyState({
          title: 'No transactions yet',
          text: 'Record your first expense to start tracking.',
          actionHtml: '<button type="button" class="btn btn-primary" id="emptyAdd">Add Expense</button>',
        });
        host.querySelector('#emptyAdd').addEventListener('click', () => openForm());
      } else if (!list.length) {
        host.innerHTML = FT.UI.emptyState({ title: 'No matching transactions', text: 'Try adjusting or clearing your filters.' });
      } else {
        host.innerHTML = list.map((t) => rowHtml(t)).join('');
        bindRowActions(host);
      }
    };

    const onSearch = U.debounce((val) => { filters.search = val; refresh(); }, 120);
    $('#fSearch').addEventListener('input', (e) => onSearch(e.target.value));
    $('#fTag').addEventListener('change', (e) => { filters.tagIds = e.target.value ? [e.target.value] : []; refresh(); });
    $('#fFrom').addEventListener('change', (e) => { filters.from = e.target.value; refresh(); });
    $('#fTo').addEventListener('change', (e) => { filters.to = e.target.value; refresh(); });
    $('#fSort').addEventListener('change', (e) => { filters.sort = e.target.value; refresh(); });
    $('#fClear').addEventListener('click', () => { resetFilters(); renderPage(container); });
    refresh();
  }

  FT.Transactions = {
    MAX_AMOUNT, getAll, getById, byDate, inRange, validate, add, update, remove, query, exportCSV,
    rowHtml, bindRowActions, confirmDelete, openForm, renderPage, resetFilters,
  };
})();
