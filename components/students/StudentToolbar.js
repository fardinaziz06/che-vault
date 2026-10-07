/**
 * components/students/StudentToolbar.js
 * ─────────────────────────────────────────────────────────────────
 * Search + batch filter controls for the public Student Directory
 * (Sprint 2 Phase 2). Same shape as components/vault/ResourceToolbar.js
 * — purely presentational, owns its own DOM and native <input>/
 * <select> events, reports "here is the full current state" via a
 * single onChange(state) call — just trimmed down to the two controls
 * this sprint actually asks for (search, batch). No sort control:
 * getStudents() already orders by full_name, and nothing in this
 * sprint's scope asks for a user-facing sort choice, so one isn't
 * added.
 *
 * The Batch select's options are supplied by the caller as
 * `{value, label}` pairs from students.service.js#getBatches() (real
 * batch id + label) — this toolbar has no fixed batch vocabulary of
 * its own. Unlike ResourceToolbar's Subject/File Type (which can only
 * be known after the resource list itself loads, so they're filled in
 * later via setFilterOptions()), batches come from their own
 * lookup table and are known before the student list ever loads, so
 * they're passed in once at creation instead.
 *
 * The search input is debounced (utils/dom.js#debounce) — same
 * SEARCH_DEBOUNCE_MS as ResourceToolbar.js — so typing doesn't
 * re-render the grid on every keystroke. The batch select fires on
 * `change` immediately, a discrete choice rather than a keystroke
 * stream.
 *
 * Follows the same convention as every other components/ file: a
 * factory function returning a handle object, content-agnostic, no
 * services/*.service.js imports.
 * ─────────────────────────────────────────────────────────────────
 */

import { createElement, debounce } from '../../utils/dom.js';

const ALL_VALUE = ''; // "no batch selected" sentinel, same convention as ResourceToolbar.js's ALL_VALUE
const SEARCH_DEBOUNCE_MS = 200;

/** Replaces the Batch <select>'s options after the "All Batches" placeholder (kept as option 0). */
function setBatchOptions(select, options) {
  while (select.options.length > 1) select.remove(1);
  options.forEach(({ value, label }) => {
    select.appendChild(createElement('option', { attrs: { value }, text: label }));
  });
}

/**
 * @param {{
 *   batchOptions?: { value: string, label: string }[],
 *   onChange: (state: { search: string, batchId: string }) => void,
 * }} props
 * @returns {{
 *   el: HTMLElement,
 *   setState: (state: { search?: string, batchId?: string }) => void,
 * }}
 */
export function createStudentToolbar({ batchOptions = [], onChange } = {}) {
  const root = createElement('div', { classNames: ['student-toolbar'] });

  // ── Search ──
  const searchField = createElement('div', { classNames: ['student-search-field'] });
  searchField.appendChild(createElement('label', {
    classNames: ['sr-only'],
    attrs: { for: 'student-search-input' },
    text: 'Search students by name or nickname',
  }));
  searchField.appendChild(createElement('span', {
    classNames: ['student-search-icon'],
    attrs: { 'aria-hidden': 'true' },
    text: '🔎',
  }));
  const searchInput = createElement('input', {
    classNames: ['student-search-input'],
    attrs: {
      id: 'student-search-input',
      type: 'text',
      placeholder: 'Search by name or nickname…',
      autocomplete: 'off',
    },
  });
  const clearBtn = createElement('button', {
    classNames: ['student-search-clear'],
    attrs: { type: 'button', 'aria-label': 'Clear search' },
    text: '×',
  });
  clearBtn.hidden = true;
  searchField.appendChild(searchInput);
  searchField.appendChild(clearBtn);
  root.appendChild(searchField);

  // ── Batch filter ──
  const filterRow = createElement('div', { classNames: ['student-filters'] });
  const batchField = createElement('div', { classNames: ['student-filter-field'] });
  batchField.appendChild(createElement('label', { attrs: { for: 'student-filter-batch' }, text: 'Batch' }));
  const batchSelect = createElement('select', {
    classNames: ['student-filter-select'],
    attrs: { id: 'student-filter-batch' },
  });
  batchSelect.appendChild(createElement('option', { attrs: { value: ALL_VALUE }, text: 'All Batches' }));
  setBatchOptions(batchSelect, batchOptions);
  batchField.appendChild(batchSelect);
  filterRow.appendChild(batchField);
  root.appendChild(filterRow);

  // ── State + events ──
  function currentState() {
    return { search: searchInput.value, batchId: batchSelect.value };
  }

  function emitChange() {
    onChange?.(currentState());
  }

  const emitSearchChange = debounce(emitChange, SEARCH_DEBOUNCE_MS);

  searchInput.addEventListener('input', () => {
    clearBtn.hidden = searchInput.value.length === 0;
    emitSearchChange();
  });
  clearBtn.addEventListener('click', () => {
    searchInput.value = '';
    clearBtn.hidden = true;
    searchInput.focus();
    emitChange(); // a discrete click, not a keystroke — no need to debounce
  });
  batchSelect.addEventListener('change', emitChange);

  return {
    el: root,

    /**
     * Programmatically resets the visible controls (used by the
     * empty-state "Reset Filters" / "Show All Batches" actions).
     * Deliberately does NOT call onChange itself — the caller updates
     * its own state and re-renders right after, so there's exactly one
     * re-render, not two — same contract as ResourceToolbar.js#setState().
     */
    setState({ search = '', batchId = ALL_VALUE } = {}) {
      searchInput.value = search;
      clearBtn.hidden = search.length === 0;
      batchSelect.value = batchId;
    },
  };
}

export default createStudentToolbar;
