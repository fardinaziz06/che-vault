/**
 * components/vault/ResourceToolbar.js
 * ─────────────────────────────────────────────────────────────────
 * Search + filter + sort controls for the student Vault. Purely
 * presentational: it owns its own DOM and wires up native <input>/
 * <select> events, but every filter/sort decision is made by the
 * caller (pages/vault/VaultPage.js, pages/search/SearchPage.js) —
 * this component only reports "here is the full current state" via a
 * single onChange(state) call, the same "collect everything, hand it
 * back once" shape components/dashboard/UploadResourceDialog.js's own
 * onSubmit(values) uses, just fired on every change instead of once
 * on submit.
 *
 * The Category select's options are supplied by the caller as
 * `{value, label}` pairs (real category id/slug + name from
 * services/resource.service.js#getCategories(), merged with
 * models/resource.model.js's icon/accent elsewhere in the UI, though
 * this toolbar itself only needs the name) — this component has no
 * fixed category vocabulary of its own, same as Subject and File
 * Type, whose options are supplied by the caller via
 * setFilterOptions() once the real resource list is known.
 *
 * Milestone 3.3 (§5): `showSearch` and `showCategoryFilter` (both
 * default `true`) let a caller omit either control while reusing
 * everything else here unchanged — used by VaultPage.js's new
 * category-detail view, which drops both (you're already inside one
 * category, and free-text search across the whole library is the
 * dedicated Search page's job, not this one's — see the architecture
 * plan §5's "Navigation context" discussion). The two fields are
 * still always created either way, just not appended to the DOM when
 * hidden, so currentState()/setState() need no special-casing.
 *
 * The search input is debounced (utils/dom.js#debounce) so typing
 * doesn't re-render the results grid on every keystroke. Filters and
 * sort fire on `change` immediately, since those are discrete,
 * infrequent choices rather than a keystroke stream.
 *
 * Follows the same convention as every other components/ file: a
 * factory function returning a handle object (not just a bare
 * HTMLElement, since callers also need setFilterOptions()/setState()),
 * content-agnostic, no services/*.service.js imports.
 * ─────────────────────────────────────────────────────────────────
 */

import { createElement, debounce } from '../../utils/dom.js';

const SORT_OPTIONS = Object.freeze([
  { value: 'newest', label: 'Newest' },
  { value: 'oldest', label: 'Oldest' },
  { value: 'az', label: 'Alphabetical (A–Z)' },
]);

/**
 * Just the valid `sort` values, e.g. for validating a deep-linked
 * `?sort=` query param elsewhere (see pages/vault/VaultPage.js's
 * parseDeepLinkFilters(), Milestone 2.2) without hardcoding the list
 * a second time.
 */
export const SORT_VALUES = Object.freeze(SORT_OPTIONS.map((opt) => opt.value));

const ALL_VALUE = ''; // shared "no filter selected" sentinel for every <select>
const SEARCH_DEBOUNCE_MS = 200;

/** Builds a labeled <select> filter field. Returns the wrapping <div> plus the <select> itself. */
function createFilterField({ id, label, allLabel }) {
  const field = createElement('div', { classNames: ['vault-filter-field'] });
  field.appendChild(createElement('label', { attrs: { for: id }, text: label }));

  const select = createElement('select', {
    classNames: ['vault-filter-select'],
    attrs: { id },
  });
  select.appendChild(createElement('option', { attrs: { value: ALL_VALUE }, text: allLabel }));

  field.appendChild(select);
  return { field, select };
}

/**
 * Replaces a <select>'s options after the "All …" placeholder (kept
 * as option 0). `options` may be plain strings (value === label) or
 * `{ value, label }` pairs. Preserves the current selection when it's
 * still valid; otherwise falls back to "All".
 */
function setSelectOptions(select, options) {
  const toPair = (opt) => (typeof opt === 'string' ? { value: opt, label: opt } : opt);
  const pairs = options.map(toPair);
  const previousValue = select.value;

  while (select.options.length > 1) select.remove(1);
  pairs.forEach(({ value, label }) => {
    select.appendChild(createElement('option', { attrs: { value }, text: label }));
  });

  select.value = pairs.some((pair) => pair.value === previousValue) ? previousValue : ALL_VALUE;
}

/**
 * @param {{
 *   categoryOptions?: (string|{value: string, label: string})[],
 *   showSearch?: boolean,
 *   showCategoryFilter?: boolean,
 *   onChange: (state: { search: string, category: string, subject: string, fileType: string, sort: string }) => void,
 * }} props
 * @returns {{
 *   el: HTMLElement,
 *   setFilterOptions: (opts: { subjects?: string[], fileTypes?: string[] }) => void,
 *   setState: (state: { search?: string, category?: string, subject?: string, fileType?: string, sort?: string }) => void,
 * }}
 */
export function createResourceToolbar({ categoryOptions = [], showSearch = true, showCategoryFilter = true, onChange } = {}) {
  const root = createElement('div', { classNames: ['vault-toolbar'] });

  // ── Search ──
  const searchField = createElement('div', { classNames: ['vault-search-field'] });
  searchField.appendChild(createElement('label', {
    classNames: ['sr-only'],
    attrs: { for: 'vault-search-input' },
    text: 'Search resources by title, subject, or category',
  }));
  searchField.appendChild(createElement('span', {
    classNames: ['vault-search-icon'],
    attrs: { 'aria-hidden': 'true' },
    text: '🔎',
  }));
  const searchInput = createElement('input', {
    classNames: ['vault-search-input'],
    attrs: {
      id: 'vault-search-input',
      type: 'text',
      placeholder: 'Search by title, subject, or category…',
      autocomplete: 'off',
    },
  });
  const clearBtn = createElement('button', {
    classNames: ['vault-search-clear'],
    attrs: { type: 'button', 'aria-label': 'Clear search' },
    text: '×',
  });
  clearBtn.hidden = true;
  searchField.appendChild(searchInput);
  searchField.appendChild(clearBtn);
  if (showSearch) root.appendChild(searchField);

  // ── Filters + sort ──
  const filterRow = createElement('div', { classNames: ['vault-filters'] });

  const categoryField = createFilterField({ id: 'vault-filter-category', label: 'Category', allLabel: 'All Categories' });
  setSelectOptions(categoryField.select, categoryOptions);
  if (showCategoryFilter) filterRow.appendChild(categoryField.field);

  const subjectField = createFilterField({ id: 'vault-filter-subject', label: 'Subject', allLabel: 'All Subjects' });
  filterRow.appendChild(subjectField.field);

  const fileTypeField = createFilterField({ id: 'vault-filter-type', label: 'File Type', allLabel: 'All File Types' });
  filterRow.appendChild(fileTypeField.field);

  const sortField = createElement('div', { classNames: ['vault-filter-field'] });
  sortField.appendChild(createElement('label', { attrs: { for: 'vault-sort' }, text: 'Sort by' }));
  const sortSelect = createElement('select', { classNames: ['vault-filter-select'], attrs: { id: 'vault-sort' } });
  SORT_OPTIONS.forEach(({ value, label }) => {
    sortSelect.appendChild(createElement('option', { attrs: { value }, text: label }));
  });
  sortField.appendChild(sortSelect);
  filterRow.appendChild(sortField);

  root.appendChild(filterRow);

  // ── State + events ──
  function currentState() {
    return {
      search: searchInput.value,
      category: categoryField.select.value,
      subject: subjectField.select.value,
      fileType: fileTypeField.select.value,
      sort: sortSelect.value,
    };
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
  [categoryField.select, subjectField.select, fileTypeField.select, sortSelect].forEach((select) => {
    select.addEventListener('change', emitChange);
  });

  return {
    el: root,

    /** Populates the Subject / File Type selects once the real resource list is known. */
    setFilterOptions({ subjects = [], fileTypes = [] } = {}) {
      setSelectOptions(subjectField.select, subjects);
      setSelectOptions(fileTypeField.select, fileTypes.map((fileType) => ({ value: fileType, label: fileType.toUpperCase() })));
    },

    /**
     * Programmatically resets the visible controls (used by the
     * "Reset Filters" empty-state action). Deliberately does NOT call
     * onChange itself — the caller updates its own state and
     * re-renders right after, so there's exactly one re-render, not
     * two.
     */
    setState({ search = '', category = ALL_VALUE, subject = ALL_VALUE, fileType = ALL_VALUE, sort = 'newest' } = {}) {
      searchInput.value = search;
      clearBtn.hidden = search.length === 0;
      categoryField.select.value = category;
      subjectField.select.value = subject;
      fileTypeField.select.value = fileType;
      sortSelect.value = sort;
    },
  };
}

export default createResourceToolbar;
