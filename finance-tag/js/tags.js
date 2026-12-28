/**
 * tags.js - tag data operations, tag picker component and the "Manage Tags" page.
 */
(function () {
  'use strict';
  const FT = window.FT;
  const U = FT.Utils;
  const S = FT.Storage;
  const { icon } = FT.Icons;

  const PALETTE = ['#f97316', '#3b82f6', '#ec4899', '#8b5cf6', '#ef4444', '#10b981', '#0ea5e9', '#eab308', '#64748b', '#14b8a6', '#84cc16', '#f43f5e', '#6366f1', '#a855f7', '#d97706', '#0d9488'];
  const UNKNOWN = { id: '', name: 'Unknown', color: '#94a3b8' };

  /* ------------------------------ data ------------------------------ */
  const getAll = () => S.state.tags;
  const getById = (id) => S.state.tags.find((t) => t.id === id) || UNKNOWN;
  const isProtected = (id) => id === S.OTHERS_ID;

  function validate({ name, color }, ignoreId = null) {
    const errors = {};
    const clean = String(name || '').trim();
    if (!clean) errors.name = 'Tag name is required.';
    else if (clean.length > 30) errors.name = 'Tag name must be 30 characters or fewer.';
    else if (S.state.tags.some((t) => t.id !== ignoreId && t.name.toLowerCase() === clean.toLowerCase()))
      errors.name = 'A tag with this name already exists.';
    if (!/^#[0-9a-f]{6}$/i.test(color || '')) errors.color = 'Pick a valid colour.';
    return errors;
  }

  /** First palette colour not yet used, falling back to a generated hue. */
  function nextColor() {
    const used = new Set(S.state.tags.map((t) => t.color.toLowerCase()));
    const free = PALETTE.find((c) => !used.has(c));
    if (free) return free;
    const h = (S.state.tags.length * 47) % 360;
    const hsl = (h, s, l) => {
      s /= 100; l /= 100;
      const k = (n) => (n + h / 30) % 12;
      const a = s * Math.min(l, 1 - l);
      const f = (n) => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)))));
      return '#' + [f(0), f(8), f(4)].map((x) => x.toString(16).padStart(2, '0')).join('');
    };
    return hsl(h, 65, 50);
  }

  function create({ name, color }) {
    const errors = validate({ name, color });
    if (Object.keys(errors).length) return { ok: false, errors };
    const tag = { id: U.uid(), name: name.trim(), color: color.toLowerCase() };
    S.state.tags.push(tag);
    S.saveTags();
    FT.Events.emit('data:changed', { scope: 'tags' });
    return { ok: true, tag };
  }

  function update(id, { name, color }) {
    const tag = S.state.tags.find((t) => t.id === id);
    if (!tag) return { ok: false, errors: { name: 'Tag not found.' } };
    const errors = validate({ name, color }, id);
    if (Object.keys(errors).length) return { ok: false, errors };
    tag.name = name.trim();
    tag.color = color.toLowerCase();
    S.saveTags();
    FT.Events.emit('data:changed', { scope: 'tags' });
    return { ok: true, tag };
  }

  /** Deleting a tag moves its transactions to "Others" so no data is lost. */
  function remove(id) {
    if (isProtected(id)) return { ok: false };
    const before = S.state.tags.length;
    S.state.tags = S.state.tags.filter((t) => t.id !== id);
    if (S.state.tags.length === before) return { ok: false };
    let moved = 0;
    S.state.transactions.forEach((t) => {
      if (t.tagId === id) { t.tagId = S.OTHERS_ID; moved++; }
    });
    S.saveTags();
    if (moved) S.saveTransactions();
    FT.Events.emit('data:changed', { scope: 'tags' });
    return { ok: true, moved };
  }

  /** Totals per tag for a list of transactions (every tag included, sorted high to low). */
  function totals(transactions) {
    const grand = U.sum(transactions);
    const map = new Map(S.state.tags.map((t) => [t.id, { tag: t, total: 0, count: 0 }]));
    transactions.forEach((tx) => {
      const row = map.get(tx.tagId) || map.get(S.OTHERS_ID);
      if (row) { row.total += tx.amount; row.count++; }
    });
    return [...map.values()]
      .map((r) => ({ ...r, total: U.round2(r.total), percent: U.percentOf(r.total, grand) }))
      .sort((a, b) => b.total - a.total || a.tag.name.localeCompare(b.tag.name));
  }

  /* ---------------------------- components ---------------------------- */
  const chip = (tag) =>
    `<span class="tag-chip" style="--tag:${tag.color}"><i class="dot"></i>${U.escapeHtml(tag.name)}</span>`;

  const colorSwatches = (selected, name) =>
    PALETTE.map(
      (c) => `<label class="swatch" title="${c}">
        <input type="radio" name="${name}" value="${c}" ${c.toLowerCase() === (selected || '').toLowerCase() ? 'checked' : ''}>
        <span style="background:${c}"></span>
      </label>`
    ).join('');

  /**
   * Tag picker used by the expense form: choose an existing tag or create a new one inline.
   * Returns HTML; call `bindPicker(root)` afterwards. Read the result with `readPicker(root)`.
   */
  function pickerHtml(selectedId) {
    const chips = getAll()
      .map(
        (t) => `<button type="button" class="pick-chip ${t.id === selectedId ? 'active' : ''}" data-tag-id="${t.id}" style="--tag:${t.color}">
          <i class="dot"></i>${U.escapeHtml(t.name)}</button>`
      )
      .join('');
    return `
      <div class="tag-picker" data-picker>
        <div class="pick-list">${chips}
          <button type="button" class="pick-chip pick-new" data-new-tag>${icon('plus', 14)} New tag</button>
        </div>
        <div class="new-tag-box" hidden>
          <div class="new-tag-row">
            <input type="text" class="input" data-new-name maxlength="30" placeholder="New tag name" aria-label="New tag name">
            <input type="color" class="color-input" data-new-color value="${nextColor()}" aria-label="New tag colour">
          </div>
        </div>
        <input type="hidden" data-selected value="${selectedId || ''}">
      </div>`;
  }

  function bindPicker(root) {
    const picker = root.querySelector('[data-picker]');
    const hidden = picker.querySelector('[data-selected]');
    const box = picker.querySelector('.new-tag-box');
    const newBtn = picker.querySelector('[data-new-tag]');
    const select = (id) => {
      hidden.value = id;
      picker.querySelectorAll('[data-tag-id]').forEach((b) => b.classList.toggle('active', b.dataset.tagId === id));
    };
    picker.querySelectorAll('[data-tag-id]').forEach((b) =>
      b.addEventListener('click', () => {
        select(b.dataset.tagId);
        box.hidden = true;
        newBtn.classList.remove('active');
        picker.dataset.creating = '';
      })
    );
    newBtn.addEventListener('click', () => {
      const opening = box.hidden;
      box.hidden = !opening;
      newBtn.classList.toggle('active', opening);
      picker.dataset.creating = opening ? '1' : '';
      if (opening) {
        picker.querySelectorAll('[data-tag-id]').forEach((b) => b.classList.remove('active'));
        hidden.value = '';
        picker.querySelector('[data-new-name]').focus();
      }
    });
  }

  /**
   * Resolves the picker into a tag id, creating the new tag when needed.
   * Returns { tagId } or { error }.
   */
  function readPicker(root) {
    const picker = root.querySelector('[data-picker]');
    if (picker.dataset.creating) {
      const name = picker.querySelector('[data-new-name]').value;
      const color = picker.querySelector('[data-new-color]').value;
      const existing = getAll().find((t) => t.name.toLowerCase() === name.trim().toLowerCase());
      if (existing) return { tagId: existing.id };
      const res = create({ name, color });
      return res.ok ? { tagId: res.tag.id, created: true } : { error: res.errors.name || res.errors.color };
    }
    const id = picker.querySelector('[data-selected]').value;
    return id && S.state.tags.some((t) => t.id === id) ? { tagId: id } : { error: 'Please select or create a tag.' };
  }

  /* --------------------------- tag form modal --------------------------- */
  function openForm(tagId) {
    const editing = tagId ? S.state.tags.find((t) => t.id === tagId) : null;
    const color = editing ? editing.color : nextColor();
    const modal = FT.UI.openModal({
      title: editing ? 'Edit Tag' : 'Create Tag',
      size: 'sm',
      body: `
        <form id="tagForm" novalidate>
          <div class="field">
            <label for="tagName">Tag name</label>
            <input id="tagName" class="input" type="text" maxlength="30" required value="${U.escapeHtml(editing ? editing.name : '')}" placeholder="e.g. Groceries">
            <small class="field-error" data-error="name"></small>
          </div>
          <div class="field">
            <label>Colour</label>
            <div class="swatches">${colorSwatches(color, 'tagColor')}</div>
            <div class="custom-color">
              <label for="tagCustomColor">Custom</label>
              <input id="tagCustomColor" class="color-input" type="color" value="${color}">
              <span class="tag-preview" id="tagPreview"></span>
            </div>
            <small class="field-error" data-error="color"></small>
          </div>
          <div class="modal-actions">
            <button type="button" class="btn btn-ghost" data-modal-close>Cancel</button>
            <button type="submit" class="btn btn-primary">${editing ? 'Save Changes' : 'Create Tag'}</button>
          </div>
        </form>`,
    });
    const form = modal.el.querySelector('#tagForm');
    const nameInput = form.querySelector('#tagName');
    const custom = form.querySelector('#tagCustomColor');
    const preview = form.querySelector('#tagPreview');
    let current = color;

    const refresh = () => { preview.innerHTML = chip({ name: nameInput.value.trim() || 'Preview', color: current }); };
    refresh();
    nameInput.addEventListener('input', refresh);
    form.querySelectorAll('input[name=tagColor]').forEach((r) =>
      r.addEventListener('change', () => { current = r.value; custom.value = r.value; refresh(); })
    );
    custom.addEventListener('input', () => {
      current = custom.value;
      form.querySelectorAll('input[name=tagColor]').forEach((r) => { r.checked = r.value.toLowerCase() === current.toLowerCase(); });
      refresh();
    });
    modal.el.querySelectorAll('[data-modal-close]').forEach((b) => b.addEventListener('click', () => modal.close()));

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const payload = { name: nameInput.value, color: current };
      const res = editing ? update(editing.id, payload) : create(payload);
      form.querySelectorAll('[data-error]').forEach((el) => { el.textContent = (res.errors && res.errors[el.dataset.error]) || ''; });
      if (!res.ok) return;
      modal.close();
      FT.UI.toast(editing ? 'Tag updated.' : 'Tag created.');
    });
  }

  async function confirmDelete(tagId) {
    const tag = getById(tagId);
    const count = S.state.transactions.filter((t) => t.tagId === tagId).length;
    const ok = await FT.UI.confirm({
      title: 'Delete tag?',
      message: `Delete <strong>${U.escapeHtml(tag.name)}</strong>? ${
        count ? `${count} transaction(s) using it will be moved to <strong>Others</strong>.` : 'No transactions use this tag.'
      }`,
      confirmText: 'Delete Tag',
      danger: true,
    });
    if (!ok) return;
    const res = remove(tagId);
    if (res.ok) FT.UI.toast('Tag deleted.');
  }

  /* ------------------------------ page ------------------------------ */
  function renderPage(container) {
    const rows = totals(S.state.transactions);
    const grand = U.sum(S.state.transactions);

    container.innerHTML = `
      <div class="page-intro">
        <p>Tags organise your spending. Each tag shows its total and its share of all expenses.</p>
        <button type="button" class="btn btn-primary" id="newTagBtn">${icon('plus', 16)} Create Tag</button>
      </div>
      <div class="tag-grid">
        ${rows.map(({ tag, total, count, percent }) => `
          <article class="card tag-card" style="--tag:${tag.color}">
            <header class="tag-card-head">
              <span class="tag-swatch"></span>
              <h3>${U.escapeHtml(tag.name)}</h3>
              <div class="row-actions">
                <button type="button" class="icon-btn sm" data-edit-tag="${tag.id}" aria-label="Edit ${U.escapeHtml(tag.name)}">${icon('edit', 16)}</button>
                ${isProtected(tag.id)
                  ? `<button type="button" class="icon-btn sm" disabled title="The default 'Others' tag cannot be deleted" aria-label="Others tag cannot be deleted">${icon('lock', 16)}</button>`
                  : `<button type="button" class="icon-btn sm danger" data-delete-tag="${tag.id}" aria-label="Delete ${U.escapeHtml(tag.name)}">${icon('trash', 16)}</button>`}
              </div>
            </header>
            <div class="tag-card-total">${U.formatCurrency(total)}</div>
            <div class="progress"><span style="width:${Math.min(100, percent).toFixed(1)}%"></span></div>
            <footer class="tag-card-foot">
              <span>${U.formatPercent(percent)} of total</span>
              <span>${count} transaction${count === 1 ? '' : 's'}</span>
            </footer>
          </article>`).join('')}
      </div>
      <p class="muted-note">Total across all tags: <strong>${U.formatCurrency(grand)}</strong></p>`;

    container.querySelector('#newTagBtn').addEventListener('click', () => openForm());
    container.querySelectorAll('[data-edit-tag]').forEach((b) => b.addEventListener('click', () => openForm(b.dataset.editTag)));
    container.querySelectorAll('[data-delete-tag]').forEach((b) => b.addEventListener('click', () => confirmDelete(b.dataset.deleteTag)));
  }

  FT.Tags = {
    PALETTE, getAll, getById, isProtected, create, update, remove, totals, nextColor,
    chip, pickerHtml, bindPicker, readPicker, openForm, confirmDelete, renderPage,
  };
})();
