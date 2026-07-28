/**
 * pages/vault/VaultPage.js
 * ─────────────────────────────────────────────────────────────────
 * Controller for the Vault page — the student resource library.
 *
 * Milestone 3.3 (§5 — dashboard redesign): the unscoped landing view
 * is now a category-card hub (6 real categories +
 * models/resource.model.js's synthetic Archive card), not a flat
 * grid — reusing components/dashboard/ResourcesPage.js /
 * ResourceCategoryPage.js, the same components the Admin Resource
 * Manager already uses for exactly this pattern, rather than
 * designing a new one (the architecture plan's explicit
 * recommendation). Clicking a card enters that category's own
 * detail view (ResourceCategoryPage.js's shell, rendering
 * components/vault/ResourceCard.js's grid via its new
 * renderResourceList override, with a Subject/File Type/Sort-only
 * toolbar — no search, no category filter, since you're already
 * inside one category and cross-library search is the dedicated
 * Search page's job).
 *
 * The existing semester-scoped view (arriving via a homepage semester
 * card, ?semester=) is deliberately UNTOUCHED below: it keeps showing
 * its own flat, toolbar-filtered grid with the 5-category shortcut
 * chips, exactly as it did before this milestone — a different,
 * already-useful entry point into the same underlying data, per the
 * architecture plan's own "Navigation context" reasoning. The one
 * thing that changed under it is the data source (real resources now,
 * not the mock library) and the field names that follow from that.
 * `state.semester` is set once, at mount() — nothing inside this page
 * ever changes it afterwards (no toolbar control, no button) — so
 * this file simply branches once, near the top of mount(), into
 * either that mostly-unchanged flow or the new hub/category-detail
 * flow below it; the two don't need to interoperate at runtime.
 *
 * Hub nav (VAULT_HUB_LINKS/createVaultHubNav), the semester-scope
 * banner, deep-link parsing, and navigation-state persistence
 * (services/navigationState.service.js) are all unchanged in shape —
 * solid, already-working navigation infrastructure the plan
 * explicitly said not to touch. `state.category` now holds a
 * category *slug* (or the ARCHIVE_SENTINEL below) rather than the
 * retired mock's display-label constants, since that's what
 * everything downstream (services/resource.service.js,
 * ResourceCategoryPage.js, ResourceCard.js) keys on now — see
 * parseDeepLinkFilters() and filterAndSortResources() for where that
 * shows up.
 * ─────────────────────────────────────────────────────────────────
 */

import { BasePage } from '../common/BasePage.js';
import { createElement, removeChildren } from '../../utils/dom.js';
import { getCategories, getResourceCounts, getResources, getPublicUrl } from '../../services/index.js';
import { ACADEMIC_RESOURCES_BUCKET } from '../../config/storage.config.js';
import { getCategoryDisplayMeta, ARCHIVE_VIRTUAL_CATEGORY } from '../../models/resource.model.js';
import { ACADEMIC_STRUCTURE } from '../../config/academic.config.js';
import { createResourceToolbar, SORT_VALUES } from '../../components/vault/ResourceToolbar.js';
import { createResourceCard, createResourceCardSkeleton } from '../../components/vault/ResourceCard.js';
import { createResourcesPage } from '../../components/dashboard/ResourcesPage.js';
import { createResourceCategoryPage } from '../../components/dashboard/ResourceCategoryPage.js';
import { createEmptyState } from '../../components/common/EmptyState.js';
import { saveFilterState, getFilterState } from '../../services/navigationState.service.js';
import { logger } from '../../utils/logger.js';

const SKELETON_COUNT = 8;
const ARCHIVE_SENTINEL = ARCHIVE_VIRTUAL_CATEGORY.slug; // 'archive' — see this file's header

const DEFAULT_STATE = Object.freeze({
  search: '', category: '', subject: '', fileType: '', sort: 'newest',
  // semester/year: deep-link-only filters, decided once at mount() — see this file's header.
  semester: '', year: '',
});

/**
 * Vault's hub navigation — every major existing feature, one click
 * away. `current: true` marks the pill representing Vault itself.
 * href values are real, working static file paths (no server
 * rewrites exist in this project — see admin/README.md).
 */
const VAULT_HUB_LINKS = Object.freeze([
  { id: 'dashboard', label: 'Dashboard', icon: '🏠', href: '/pages/vault', current: true },
  { id: 'search', label: 'Search', icon: '🔎', href: '/pages/search', routerLink: true },
  { id: 'academic', label: 'Academic Manager', icon: '🎓', href: '/admin/academic' },
  { id: 'archive', label: 'Archive', icon: '🗄️', href: '/admin/archive' },
  { id: 'management-center', label: 'Management Center', icon: '🛠️', href: '/admin' },
]);

/** @returns {HTMLElement} <nav class="vault-hub-nav"> — see VAULT_HUB_LINKS above. */
function createVaultHubNav() {
  const nav = createElement('nav', {
    classNames: ['vault-hub-nav'],
    attrs: { 'aria-label': 'Vault sections' },
  });

  VAULT_HUB_LINKS.forEach((item) => {
    const link = createElement('a', {
      classNames: item.current ? ['vault-hub-link', 'is-current'] : ['vault-hub-link'],
      attrs: {
        href: item.href,
        'aria-label': item.current ? `${item.label} (current page)` : item.label,
        ...(item.current ? { 'aria-current': 'page' } : {}),
        ...(item.routerLink ? { 'data-router-link': '' } : {}),
      },
    }, [
      createElement('span', { attrs: { 'aria-hidden': 'true' }, text: item.icon }),
      createElement('span', { text: item.label }),
    ]);

    nav.appendChild(link);
  });

  return nav;
}

/**
 * The 5 category shortcuts for a semester's own page ("Books / Notes /
 * Questions / Labs / Provided Copies"). Milestone 3.3: values are now
 * real category slugs, not the retired mock's label constants — same
 * 5 categories as before, just addressed the way everything else in
 * the app addresses a category now.
 */
const SEMESTER_QUICK_CATEGORIES = Object.freeze([
  { value: 'books', label: 'Books' },
  { value: 'class_notes', label: 'Notes' },
  { value: 'semester_questions', label: 'Questions' },
  { value: 'lab', label: 'Labs' },
  { value: 'provided_copies', label: 'Provided Copies' },
]);

/**
 * Semester-scope banner — only rendered when a homepage semester card
 * linked here (state.semester is set via parseDeepLinkFilters()).
 * Gives the page a clear "you're looking at one semester" heading, a
 * way back to the semester picker, and one-click shortcuts into the 5
 * categories above. Every shortcut sets the *same* `category` the
 * toolbar's own dropdown already filters by (see
 * filterAndSortResources()) — one more entry point into the existing
 * filter, never a second filtering mechanism.
 *
 * @param {typeof DEFAULT_STATE} state
 * @param {(category: string) => void} onSelectCategory
 * @returns {HTMLElement}
 */
function createSemesterScopeBanner(state, onSelectCategory) {
  const banner = createElement('div', { classNames: ['vault-semester-scope'] });

  banner.appendChild(createElement('a', {
    classNames: ['vault-semester-back'],
    attrs: { href: '/#semesters', 'aria-label': 'Back to all semesters' },
  }, [
    createElement('span', { attrs: { 'aria-hidden': 'true' }, text: '←' }),
    createElement('span', { text: 'All Semesters' }),
  ]));

  banner.appendChild(createElement('span', {
    classNames: ['vault-semester-label'],
    text: `Viewing: ${state.semester}`,
  }));

  const chipRow = createElement('div', {
    classNames: ['vault-semester-chips'],
    attrs: { role: 'group', 'aria-label': 'Filter this semester by category' },
  });

  SEMESTER_QUICK_CATEGORIES.forEach(({ value, label }) => {
    const isActive = state.category === value;
    const chip = createElement('button', {
      classNames: isActive ? ['vault-semester-chip', 'is-active'] : ['vault-semester-chip'],
      attrs: { type: 'button', 'aria-pressed': String(isActive) },
      text: label,
    });
    chip.addEventListener('click', () => onSelectCategory(isActive ? '' : value));
    chipRow.appendChild(chip);
  });

  banner.appendChild(chipRow);
  return banner;
}

/**
 * Pure filter + sort — takes the full resource list and the current
 * toolbar state, returns a new array. Never mutates `resources`.
 * Milestone 3.3: reads the real resources_with_context row shape
 * (category_slug/subject_id/file_type/upload_date/is_archive)
 * instead of the retired mock's camelCase shape; `state.category`
 * matching ARCHIVE_SENTINEL checks `is_archive` instead of
 * `category_slug`, for the toolbar dropdown's Archive option (the
 * semester banner's own 5 quick-chips never set this value, but the
 * toolbar's full category dropdown includes Archive as a 7th option
 * the same way it always included all categories).
 *
 * @param {object[]} resources - resources_with_context rows
 * @param {{ search: string, category: string, subject: string, fileType: string, sort: string, semester: string, year: string }} state
 * @returns {object[]}
 */
function filterAndSortResources(resources, state) {
  const query = state.search.trim().toLowerCase();

  const filtered = resources.filter((resource) => {
    if (state.category) {
      const matches = state.category === ARCHIVE_SENTINEL
        ? Boolean(resource.is_archive)
        : resource.category_slug === state.category;
      if (!matches) return false;
    }
    if (state.subject && resource.subject_id !== state.subject) return false;
    if (state.fileType && resource.file_type !== state.fileType) return false;
    // semester/year: deep-link-only, decided once at mount() — see this file's header.
    if (state.semester && resource.semester_label !== state.semester) return false;
    if (state.year && resource.academic_year_label !== state.year) return false;

    if (query) {
      const haystack = `${resource.title} ${resource.subject_name || ''} ${resource.category_name || ''}`.toLowerCase();
      if (!haystack.includes(query)) return false;
    }

    return true;
  });

  return filtered.slice().sort((a, b) => {
    switch (state.sort) {
      case 'oldest':
        return new Date(a.upload_date) - new Date(b.upload_date);
      case 'az':
        return a.title.localeCompare(b.title);
      case 'newest':
      default:
        return new Date(b.upload_date) - new Date(a.upload_date);
    }
  });
}

/**
 * Reads ?category=, ?semester=, ?year=, ?sort= off the current URL and
 * turns them into a partial state object, validated against the real
 * taxonomies the rest of the app uses — an unrecognized or malformed
 * value is dropped rather than passed through, so a bad link can
 * never leave the toolbar/grid in a broken state.
 *
 * @param {string} search - window.location.search, passed in for testability.
 * @param {string[]} validCategorySlugs - real category slugs + ARCHIVE_SENTINEL, from mount()
 * @returns {Partial<typeof DEFAULT_STATE>}
 */
function parseDeepLinkFilters(search, validCategorySlugs) {
  const params = new URLSearchParams(search);
  const next = {};

  const category = params.get('category');
  if (category && validCategorySlugs.includes(category)) {
    next.category = category;
  }

  const semesterNumber = Number(params.get('semester'));
  if (Number.isInteger(semesterNumber)) {
    const semester = ACADEMIC_STRUCTURE.getSemesterByNumber(semesterNumber);
    if (semester) next.semester = semester.label;
  }

  const yearNumber = Number(params.get('year'));
  if (Number.isInteger(yearNumber)) {
    const year = ACADEMIC_STRUCTURE.years.find((y) => y.yearNumber === yearNumber);
    if (year) next.year = year.label;
  }

  const sort = params.get('sort');
  if (sort && SORT_VALUES.includes(sort)) {
    next.sort = sort;
  }

  return next;
}

/** Merges a resource's real storage_path into a resolved public URL — shared by both branches below. */
async function withPublicUrl(resource) {
  return { ...resource, publicUrl: await getPublicUrl(ACADEMIC_RESOURCES_BUCKET, resource.storage_path) };
}

export class VaultPage extends BasePage {
  constructor() {
    super({ title: 'Vault' });
  }

  async mount(container) {
    removeChildren(container);

    const page = createElement('div', { classNames: ['vault-page'] });

    // ── Header ──
    const header = createElement('header', { classNames: ['vault-header'] });
    header.appendChild(createElement('a', {
      classNames: ['vault-home-link'],
      attrs: { href: '/', 'aria-label': 'ChE Vault home' },
    }, [
      createElement('span', { attrs: { 'aria-hidden': 'true' }, text: '←' }),
      createElement('span', { text: 'Home' }),
    ]));
    header.appendChild(createElement('p', { classNames: ['vault-eyebrow'], text: 'RUET · Chemical Engineering' }));
    header.appendChild(createElement('h1', { text: 'Resource Library' }));
    header.appendChild(createElement('p', {
      classNames: ['vault-subtitle'],
      text: 'Browse by category, or search the whole library in one place.',
    }));

    const hubNav = createVaultHubNav();
    const headerRow = createElement('div', { classNames: ['vault-header-row'] }, [header, hubNav]);
    page.appendChild(headerRow);

    const scopeEl = createElement('div', { classNames: ['vault-semester-scope-slot'] });
    page.appendChild(scopeEl);

    const mainEl = createElement('div', { classNames: ['vault-main'] });
    page.appendChild(mainEl);

    container.appendChild(page);

    // Categories: fetched once per page visit — every branch below
    // (deep-link validation, the hub, the semester-scoped toolbar's
    // dropdown, a category detail view) shares this one result.
    const categoriesResult = await getCategories();
    if (!categoriesResult.success) {
      logger.warn('[VaultPage] Failed to load categories:', categoriesResult.error);
    }
    const categories = categoriesResult.success ? categoriesResult.data : [];
    const categoryBySlug = new Map(categories.map((c) => [c.slug, c]));
    categoryBySlug.set(ARCHIVE_VIRTUAL_CATEGORY.slug, ARCHIVE_VIRTUAL_CATEGORY);
    const validCategorySlugs = [...categoryBySlug.keys()];

    const deepLinkFilters = parseDeepLinkFilters(window.location.search, validCategorySlugs);
    const remembered = Object.keys(deepLinkFilters).length === 0 ? getFilterState('vault') : null;
    let state = { ...DEFAULT_STATE, ...remembered, ...deepLinkFilters };
    // A remembered session value from before this milestone (or a
    // renamed/removed category) is dropped rather than trusted blindly
    // — same "validate or fall back to default" principle
    // parseDeepLinkFilters() already applies to a URL param.
    if (state.category && !categoryBySlug.has(state.category)) state.category = '';

    function persistState() {
      saveFilterState('vault', state);
    }

    if (state.semester) {
      await this._mountSemesterScopedView({ mainEl, scopeEl, state, persistState, categories });
    } else {
      await this._mountHubAndCategoryView({ mainEl, state, persistState, categories, categoryBySlug });
    }
  }

  /**
   * The existing flat, toolbar-filtered grid — unchanged in shape from
   * before this milestone. `state.semester` is fixed for the page's
   * whole lifetime (see this file's header), so unlike the hub/
   * category branch below, nothing here needs to swap between
   * different top-level views at runtime — only the grid re-renders,
   * on every toolbar/chip change, exactly as before.
   */
  async _mountSemesterScopedView({ mainEl, scopeEl, state: initialState, persistState, categories }) {
    let state = initialState;
    let allResources = [];

    const categoryOptions = [
      ...categories.map((c) => ({ value: c.slug, label: c.name })),
      { value: ARCHIVE_VIRTUAL_CATEGORY.slug, label: ARCHIVE_VIRTUAL_CATEGORY.name },
    ];

    const toolbar = createResourceToolbar({
      categoryOptions,
      onChange: (nextState) => {
        state = { ...state, ...nextState };
        persistState();
        renderScope();
        renderGrid();
      },
    });
    mainEl.appendChild(toolbar.el);
    toolbar.setState(state);

    const statusEl = createElement('p', {
      classNames: ['vault-status'],
      attrs: { 'aria-live': 'polite' },
      text: 'Loading resources…',
    });
    mainEl.appendChild(statusEl);

    const gridEl = createElement('div', {
      classNames: ['vault-resource-grid'],
      attrs: { 'aria-label': 'Study resources', 'aria-busy': 'true' },
    });
    mainEl.appendChild(gridEl);

    function handleResetFilters() {
      state = { ...DEFAULT_STATE, semester: state.semester, year: state.year };
      persistState();
      toolbar.setState(state);
      renderScope();
      renderGrid();
    }

    function renderScope() {
      removeChildren(scopeEl);
      if (!state.semester) return;
      scopeEl.appendChild(createSemesterScopeBanner(state, (nextCategory) => {
        state = { ...state, category: nextCategory };
        persistState();
        toolbar.setState(state);
        renderScope();
        renderGrid();
      }));
    }

    function renderGrid() {
      const visible = filterAndSortResources(allResources, state);
      removeChildren(gridEl);

      const semesterIsEmpty = Boolean(state.semester)
        && !allResources.some((resource) => resource.semester_label === state.semester);

      if (visible.length === 0 && semesterIsEmpty) {
        gridEl.appendChild(createEmptyState({
          icon: '🚧',
          title: 'Coming soon.',
          message: `Resources for ${state.semester} haven't been added yet — check back soon.`,
          actionLabel: 'Browse All Resources',
          onAction: handleResetFilters,
        }));
      } else if (visible.length === 0) {
        gridEl.appendChild(createEmptyState({
          icon: '🔍',
          title: 'No matching resources found.',
          message: 'Try a different search term or adjust your filters.',
          actionLabel: 'Reset Filters',
          onAction: handleResetFilters,
        }));
      } else {
        visible.forEach((resource) => gridEl.appendChild(createResourceCard(resource)));
      }

      const total = allResources.length;
      const scopeNote = state.semester || state.year ? ` for ${state.semester || state.year}` : '';
      statusEl.textContent = `Showing ${visible.length} of ${total} resource${total === 1 ? '' : 's'}${scopeNote}`;
    }

    renderScope();

    for (let i = 0; i < SKELETON_COUNT; i += 1) {
      gridEl.appendChild(createResourceCardSkeleton());
    }

    const result = await getResources({ activeOnly: true });
    if (!result.success) {
      logger.warn('[VaultPage] Failed to load resources:', result.error);
    }
    allResources = await Promise.all((result.success ? result.data : []).map(withPublicUrl));
    gridEl.removeAttribute('aria-busy');

    const subjects = [...new Map(allResources.map((r) => [r.subject_id, r.subject_name]).filter(([id]) => id)).entries()]
      .map(([value, label]) => ({ value, label }))
      .sort((a, b) => a.label.localeCompare(b.label));
    const fileTypes = [...new Set(allResources.map((r) => r.file_type).filter(Boolean))]
      .sort((a, b) => a.localeCompare(b));
    toolbar.setFilterOptions({ subjects, fileTypes });

    renderGrid();
  }

  /**
   * The new (Milestone 3.3) category-card hub, and the category detail
   * view a card click enters — a dynamic pair, swapped back and forth
   * via clicks the same way pages/admin/AdminResourcesPage.js's own
   * hub/category-detail views are, reusing that exact
   * fetch-then-replace-the-active-panel pattern. Never touches
   * `state.semester` — see this file's header for why that's fixed for
   * the page's whole lifetime and doesn't need to interoperate with
   * this branch at runtime.
   */
  async _mountHubAndCategoryView({ mainEl, state: initialState, persistState, categories, categoryBySlug }) {
    let state = initialState;
    let activePanelEl = null;
    let renderToken = 0;

    const showHub = () => {
      state = { ...state, category: '' };
      persistState();
      renderActivePanel();
    };

    const showCategory = (categorySlug) => {
      state = { ...state, category: categorySlug };
      persistState();
      renderActivePanel();
    };

    const renderActivePanel = async () => {
      const thisRender = ++renderToken;
      const activeCategory = state.category ? categoryBySlug.get(state.category) : null;

      const nextPanelEl = activeCategory
        ? await this._buildStudentCategoryPanel(activeCategory, state, persistState, showHub)
        : await this._buildStudentHubPanel(categories, showCategory);

      if (thisRender !== renderToken) return;

      if (activePanelEl && activePanelEl.isConnected) {
        mainEl.replaceChild(nextPanelEl, activePanelEl);
      } else {
        mainEl.appendChild(nextPanelEl);
      }
      activePanelEl = nextPanelEl;
    };

    await renderActivePanel();
  }

  /** Hub panel: one card per real category + the synthetic Archive card, each with a live count. */
  async _buildStudentHubPanel(categories, onSelectCategory) {
    const countsResult = await getResourceCounts();
    if (!countsResult.success) {
      logger.warn('[VaultPage] Failed to load resource counts:', countsResult.error);
    }
    const counts = countsResult.success ? countsResult.data : { byCategory: {}, archive: 0, total: 0 };

    const toCard = (category, count) => {
      const displayMeta = getCategoryDisplayMeta(category.slug);
      return {
        key: category.slug,
        label: category.name,
        count,
        icon: displayMeta.icon,
        accent: displayMeta.accent,
        description: category.description,
      };
    };

    const cardCategories = [
      ...categories.map((category) => toCard(category, counts.byCategory[category.id] || 0)),
      toCard(ARCHIVE_VIRTUAL_CATEGORY, counts.archive || 0),
    ];

    // No onUpload — students don't upload; ResourcesPage.js's header
    // button is conditional on this prop as of this milestone.
    return createResourcesPage({ categories: cardCategories, onSelectCategory });
  }

  /**
   * Category detail panel: ResourceCategoryPage.js's shell (back
   * button, icon, name, description) with a Subject/File Type/Sort
   * toolbar (no search, no category select — see this file's header)
   * and a ResourceCard grid via renderResourceList. `category` here is
   * either a real category row or ARCHIVE_VIRTUAL_CATEGORY; either way
   * it has an `id`/`slug`/`name`/`description`, so this function
   * doesn't need to know which.
   */
  async _buildStudentCategoryPanel(category, outerState, persistOuterState, onBack) {
    const isArchive = category.slug === ARCHIVE_SENTINEL;
    const result = isArchive
      ? await getResources({ isArchive: true, activeOnly: true })
      : await getResources({ categoryId: category.id, activeOnly: true });

    if (!result.success) {
      logger.warn(`[VaultPage] Failed to load "${category.name}" resources:`, result.error);
    }
    const resources = await Promise.all((result.success ? result.data : []).map(withPublicUrl));

    const subjects = [...new Map(resources.map((r) => [r.subject_id, r.subject_name]).filter(([id]) => id)).entries()]
      .map(([value, label]) => ({ value, label }))
      .sort((a, b) => a.label.localeCompare(b.label));
    const fileTypes = [...new Set(resources.map((r) => r.file_type).filter(Boolean))].sort((a, b) => a.localeCompare(b));

    const renderResourceList = (categoryResources) => {
      const wrap = createElement('div', { classNames: ['vault-category-detail-body'] });

      const toolbar = createResourceToolbar({
        showSearch: false,
        showCategoryFilter: false,
        onChange: (nextState) => {
          outerState.subject = nextState.subject;
          outerState.fileType = nextState.fileType;
          outerState.sort = nextState.sort;
          persistOuterState();
          renderGrid();
        },
      });
      toolbar.setFilterOptions({ subjects, fileTypes });
      toolbar.setState({ subject: outerState.subject, fileType: outerState.fileType, sort: outerState.sort });
      wrap.appendChild(toolbar.el);

      const gridEl = createElement('div', {
        classNames: ['vault-resource-grid'],
        attrs: { 'aria-label': `${category.name} resources` },
      });
      wrap.appendChild(gridEl);

      function renderGrid() {
        // Irrelevant dimensions forced neutral regardless of what's
        // lingering in outerState (e.g. a stale search query from a
        // previous hub/semester-scoped visit) — this view has no
        // search box or category select to have set them here. See
        // filterAndSortResources()'s JSDoc.
        const visible = filterAndSortResources(categoryResources, {
          ...outerState, search: '', category: '', semester: '', year: '',
        });
        removeChildren(gridEl);
        if (visible.length === 0) {
          gridEl.appendChild(createEmptyState({
            icon: '🔍',
            title: 'No matching resources found.',
            message: 'Try a different subject or file type.',
            actionLabel: 'Clear filters',
            onAction: () => {
              outerState.subject = '';
              outerState.fileType = '';
              persistOuterState();
              toolbar.setState({ subject: '', fileType: '', sort: outerState.sort });
              renderGrid();
            },
          }));
        } else {
          visible.forEach((resource) => gridEl.appendChild(createResourceCard(resource)));
        }
      }

      renderGrid();
      return wrap;
    };

    return createResourceCategoryPage({
      category: category.name,
      categorySlug: category.slug,
      meta: { ...getCategoryDisplayMeta(category.slug), description: category.description },
      resources,
      onBack,
      renderResourceList,
      // No onUpload — students don't upload.
    });
  }

  unmount() {
    // Nothing to tear down: no timers or subscriptions outlive mount()
    // beyond ResourceToolbar.js's own debounce, which is a plain
    // setTimeout scoped to elements discarded along with `container`.
  }
}

export default VaultPage;
