/**
 * storage.js - LocalStorage persistence layer.
 * Transactions, tags and settings are stored under separate keys.
 * Loading is defensive: missing / corrupted / malformed data never crashes the app.
 */
(function () {
  'use strict';
  const FT = window.FT;
  const U = FT.Utils;

  const KEYS = {
    transactions: 'financeTag.transactions',
    tags: 'financeTag.tags',
    settings: 'financeTag.settings',
  };
  const OTHERS_ID = 'tag_others';

  const DEFAULT_TAGS = [
    { id: 'tag_food', name: 'Food', color: '#f97316' },
    { id: 'tag_transportation', name: 'Transportation', color: '#3b82f6' },
    { id: 'tag_shopping', name: 'Shopping', color: '#ec4899' },
    { id: 'tag_entertainment', name: 'Entertainment', color: '#8b5cf6' },
    { id: 'tag_bills', name: 'Bills', color: '#ef4444' },
    { id: 'tag_healthcare', name: 'Healthcare', color: '#10b981' },
    { id: 'tag_education', name: 'Education', color: '#0ea5e9' },
    { id: 'tag_travel', name: 'Travel', color: '#eab308' },
    { id: OTHERS_ID, name: 'Others', color: '#64748b' },
  ];
  const DEFAULT_SETTINGS = { theme: 'light' };

  const state = {
    transactions: [],
    tags: [],
    settings: { ...DEFAULT_SETTINGS },
    warnings: [], // load-time problems shown to the user once
  };

  /* ------------------------- safe read / write ------------------------- */
  function readJSON(key) {
    let raw = null;
    try {
      raw = localStorage.getItem(key);
    } catch (e) {
      state.warnings.push('Browser storage is unavailable. Changes will not be saved.');
      return null;
    }
    if (raw === null) return null;
    try {
      return JSON.parse(raw);
    } catch (e) {
      // keep the corrupted payload for manual recovery, then start fresh
      try { localStorage.setItem(key + '.corrupted', raw); } catch (_) { /* ignore */ }
      state.warnings.push(`Saved data in "${key}" was corrupted and has been reset.`);
      return null;
    }
  }

  function writeJSON(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (e) {
      FT.UI && FT.UI.toast('Could not save data - browser storage is full or blocked.', 'error');
      return false;
    }
  }

  /* ----------------------------- sanitizers ----------------------------- */
  const COLOR_RE = /^#[0-9a-f]{6}$/i;

  function sanitizeTags(raw) {
    const out = [];
    const ids = new Set();
    const names = new Set();
    (Array.isArray(raw) ? raw : []).forEach((t) => {
      if (!t || typeof t !== 'object') return;
      const name = String(t.name ?? '').trim().slice(0, 30);
      if (!name || names.has(name.toLowerCase())) return;
      let id = typeof t.id === 'string' && t.id ? t.id : U.uid();
      if (ids.has(id)) id = U.uid();
      ids.add(id);
      names.add(name.toLowerCase());
      out.push({ id, name, color: COLOR_RE.test(t.color) ? t.color.toLowerCase() : '#64748b' });
    });
    // the "Others" tag is the fallback for deleted tags, so it must always exist
    if (!ids.has(OTHERS_ID)) {
      const fallback = DEFAULT_TAGS[DEFAULT_TAGS.length - 1];
      const clash = names.has('others');
      out.push({ ...fallback, name: clash ? 'Others (default)' : fallback.name });
    }
    return out;
  }

  function sanitizeTransactions(raw, tags) {
    const tagIds = new Set(tags.map((t) => t.id));
    const ids = new Set();
    let dropped = 0;
    const out = [];
    (Array.isArray(raw) ? raw : []).forEach((t) => {
      if (!t || typeof t !== 'object') { dropped++; return; }
      const amount = U.round2(Number(t.amount));
      if (!Number.isFinite(amount) || amount <= 0 || !U.isValidISO(t.date)) { dropped++; return; }
      let id = typeof t.id === 'string' && t.id ? t.id : U.uid();
      if (ids.has(id)) id = U.uid();
      ids.add(id);
      const created = new Date(t.createdAt);
      out.push({
        id,
        amount,
        description: String(t.description ?? '').trim().slice(0, 100) || 'Untitled expense',
        tagId: tagIds.has(t.tagId) ? t.tagId : OTHERS_ID,
        date: t.date,
        notes: String(t.notes ?? '').trim().slice(0, 500),
        createdAt: isNaN(created) ? new Date().toISOString() : created.toISOString(),
      });
    });
    return { list: out, dropped };
  }

  function sanitizeSettings(raw) {
    const s = { ...DEFAULT_SETTINGS };
    if (raw && typeof raw === 'object' && (raw.theme === 'dark' || raw.theme === 'light')) s.theme = raw.theme;
    return s;
  }

  /* ------------------------------- API ------------------------------- */
  function load() {
    state.warnings = [];
    const rawTags = readJSON(KEYS.tags);
    state.tags = sanitizeTags(rawTags === null ? DEFAULT_TAGS : rawTags);
    if (!state.tags.length) state.tags = sanitizeTags(DEFAULT_TAGS);
    const tx = sanitizeTransactions(readJSON(KEYS.transactions), state.tags);
    state.transactions = tx.list;
    if (tx.dropped) state.warnings.push(`${tx.dropped} invalid transaction record(s) were skipped while loading.`);
    state.settings = sanitizeSettings(readJSON(KEYS.settings));
  }

  const saveTags = () => writeJSON(KEYS.tags, state.tags);
  const saveTransactions = () => writeJSON(KEYS.transactions, state.transactions);
  const saveSettings = () => writeJSON(KEYS.settings, state.settings);

  function exportJSON() {
    return JSON.stringify(
      {
        app: 'finance-tag',
        version: 1,
        exportedAt: new Date().toISOString(),
        tags: state.tags,
        transactions: state.transactions,
        settings: state.settings,
      },
      null,
      2
    );
  }

  /** Validates and applies a JSON backup. Returns { ok, message }. */
  function importJSON(text) {
    let data;
    try {
      data = JSON.parse(text);
    } catch (e) {
      return { ok: false, message: 'The selected file is not valid JSON.' };
    }
    if (!data || typeof data !== 'object' || !Array.isArray(data.transactions) || !Array.isArray(data.tags)) {
      return { ok: false, message: 'This file is not a Finance Tag backup (tags / transactions missing).' };
    }
    const tags = sanitizeTags(data.tags);
    const tx = sanitizeTransactions(data.transactions, tags);
    state.tags = tags;
    state.transactions = tx.list;
    if (data.settings) state.settings = sanitizeSettings(data.settings);
    saveTags();
    saveTransactions();
    saveSettings();
    const note = tx.dropped ? ` (${tx.dropped} invalid record(s) skipped)` : '';
    return { ok: true, message: `Imported ${tx.list.length} transactions and ${tags.length} tags${note}.` };
  }

  function resetAll() {
    Object.values(KEYS).forEach((k) => {
      try { localStorage.removeItem(k); } catch (e) { /* ignore */ }
    });
    state.tags = sanitizeTags(DEFAULT_TAGS);
    state.transactions = [];
    state.settings = { ...DEFAULT_SETTINGS };
    saveTags();
    saveTransactions();
    saveSettings();
  }

  FT.Storage = {
    KEYS, OTHERS_ID, DEFAULT_TAGS, state,
    load, saveTags, saveTransactions, saveSettings, exportJSON, importJSON, resetAll,
  };
})();
