/**
 * components/alumni/AlumniToolbar.js
 * ─────────────────────────────────────────────────────────────────
 * Search + batch filter for the public Alumni Directory. Same shape
 * and contract as components/students/StudentToolbar.js (purely
 * presentational; owns its DOM and native <input>/<select> events;
 * reports the full current state through one onChange(state) call;
 * debounced search, immediate select) — kept to the two controls a
 * directory this size needs. Sorting is fixed (newest batch first, by
 * name — services/alumni.service.js#getAlumni()), and the structure
 * leaves room to add more filters (field, location) later without
 * touching the page.
 *
 * The batch options are supplied by the caller as `{ value, label }`
 * pairs (the page derives them from the loaded records), so this
 * toolbar has no vocabulary of its own. No services/*.service.js
 * imports.
 */

import { createElement, debounce } from '../../utils/dom.js';

const ALL_VALUE = ''; // "no batch selected" sentinel, same convention as StudentToolbar.js
const SEARCH_DEBOUNCE_MS = 200;

function setBatchOptions(select, options) {
  while (select.options.length > 1) select.remove(1);
  options.forEach(({ value, label }) => {
    select.appendChild(createElement('option', { attrs: { value }, text: label }));
  });
}

/**
 * @param {{
 *   batchOptions?: { value: string, label: string }[],
 *   onChange: (state: { search: string, year: string }) => void,
 * }} props
 * @returns {{ el: HTMLElement, setState: (state?: { search?: string, year?: string }) => void }}
 */
export function createAlumniToolbar({ batchOptions = [], onChange } = {}) {
  const root = createElement('div', { classNames: ['alumni-toolbar'] });

  // ── Search ──
  const searchField = createElement('div', { classNames: ['alumni-search-field'] });
  searchField.appendChild(createElement('label', {
    classNames: ['sr-only'],
    attrs: { for: 'alumni-search-input' },
    text: 'Search alumni by name, organization, position, field or location',
  }));
  searchField.appendChild(createElement('span', {
    classNames: ['alumni-search-icon'],
    attrs: { 'aria-hidden': 'true' },
    text: '🔎',
  }));
  const searchInput = createElement('input', {
    classNames: ['alumni-search-input'],
    attrs: {
      id: 'alumni-search-input',
      type: 'text',
      placeholder: 'Search by name, organization, position, field or location…',
      autocomplete: 'off',
    },
  });
  const clearBtn = createElement('button', {
    classNames: ['alumni-search-clear'],
    attrs: { type: 'button', 'aria-label': 'Clear search' },
    text: '×',
  });
  clearBtn.hidden = true;
  searchField.appendChild(searchInput);
  searchField.appendChild(clearBtn);
  root.appendChild(searchField);

  // ── Batch filter ──
  const filterRow = createElement('div', { classNames: ['alumni-filters'] });
  const batchField = createElement('div', { classNames: ['alumni-filter-field'] });
  batchField.appendChild(createElement('label', { attrs: { for: 'alumni-filter-batch' }, text: 'Batch' }));
  const batchSelect = createElement('select', {
    classNames: ['alumni-filter-select'],
    attrs: { id: 'alumni-filter-batch' },
  });
  batchSelect.appendChild(createElement('option', { attrs: { value: ALL_VALUE }, text: 'All Batches' }));
  setBatchOptions(batchSelect, batchOptions);
  batchField.appendChild(batchSelect);
  filterRow.appendChild(batchField);
  root.appendChild(filterRow);

  // ── State + events ──
  function currentState() {
    return { search: searchInput.value, year: batchSelect.value };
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
    emitChange();
  });
  batchSelect.addEventListener('change', emitChange);

  return {
    el: root,

    /**
     * Programmatically resets the visible controls (empty-state "Reset
     * Filters"). Deliberately does NOT call onChange — the caller
     * updates its own state and re-renders once, same contract as
     * StudentToolbar.js#setState().
     */
    setState({ search = '', year = ALL_VALUE } = {}) {
      searchInput.value = search;
      clearBtn.hidden = search.length === 0;
      batchSelect.value = year;
    },
  };
}

export default createAlumniToolbar;
