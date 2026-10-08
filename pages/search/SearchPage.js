/**
 * pages/search/SearchPage.js
 * ─────────────────────────────────────────────────────────────────
 * Controller for the standalone Search page (`/search`) — a flat,
 * cross-library, toolbar-filtered grid, deliberately NOT the
 * category-card hub pages/vault/VaultPage.js's unscoped landing view
 * became this milestone (see that file's header): this page's whole
 * purpose is browsing/searching *across* every category and subject
 * at once, so a per-category drill-down would work against that,
 * not with it.
 *
 * Milestone 3.3 (§7 — search preparation): the data source is real
 * now (services/resource.service.js#getResources()) instead of
 * services/resourceLibrary.service.js's mock — same "fetch the full
 * (real) set once, then filter/sort entirely client-side on every
 * toolbar change" pattern this page already had, and the same one
 * VaultPage.js's own semester-scoped view kept for the same reasons
 * (see that file's filterAndSortResources() doc comment). Includes
 * archived resources (no is_archive filter on the fetch) — a search
 * page searching only *part* of the library would be a worse search
 * page.
 *
 * services/search.service.js's real, FTS-backed searchResources() —
 * shipped this same milestone, see that file's own header — is
 * deliberately NOT called from here yet. Wiring a network search
 * call to fire per keystroke (debounced or not) is a real UX
 * redesign (loading states mid-search, request races on fast typing,
 * losing the instant client-side responsiveness this page already
 * has), not a drop-in swap, and the milestone's own scope names this
 * "search *preparation*" — the database column and the service
 * function existing and being correct, ready for a future milestone
 * to design that UI around. Recorded as deliberately deferred, not
 * silently skipped — see the architecture plan §7 and this
 * milestone's final report for the full reasoning.
 *
 * filterAndSortResources() below and the one in VaultPage.js are
 * still two independent copies (not shared/imported), same as
 * before this milestone — same file-scoped-privacy reasoning that
 * file's own doc comment already gives, now updated for the real
 * resources_with_context field names both copies read.
 *
 * Vault semester deep-links use `?semester=<semester-id>`. The same value
 * now appears in the visible Semester filter, so deep-linked navigation and
 * manual Search filtering share one state field.
 *
 * Failure handling (blank-screen fix, 2026-10-08): mount() attaches the
 * page shell — header, hub navigation and a "Loading search…" status
 * line — before its first await, then runs everything else inside one
 * try/catch. A rejection from auth, the membership check, the filter
 * metadata or the resource fetch (or a `success: false` result for any
 * of them) ends in a visible "Search could not be loaded." state with a
 * Reload Search button — never in an empty `library-app`. The saved-
 * filter restore is null-safe (see restoreSearchState()): getFilterState()
 * returns null on a fresh session, and dereferencing that null was the
 * original blank screen.
 * ─────────────────────────────────────────────────────────────────
 */

import { BasePage } from '../common/BasePage.js';
import { createElement, removeChildren } from '../../utils/dom.js';
import {
  getCategories, getResources, getResourceFileUrl, getFolderCatalog, getFullAcademicStructure,
  getCurrentUser, getMyClaimedStudent, permissions,
} from '../../services/index.js';
import { ARCHIVE_VIRTUAL_CATEGORY } from '../../models/resource.model.js';
import { createResourceToolbar, SORT_VALUES } from '../../components/vault/ResourceToolbar.js';
import { createResourceCard, createResourceCardSkeleton } from '../../components/vault/ResourceCard.js';
import { createResourceAccessGate } from '../../components/vault/ResourceAccessGate.js';
import { createEmptyState } from '../../components/common/EmptyState.js';
import { saveFilterState, getFilterState } from '../../services/navigationState.service.js';
import { logger } from '../../utils/logger.js';
import { getYearDisplayLabel, getSemesterDisplayLabel } from '../../config/academic.config.js';

const SKELETON_COUNT = 8;
const ARCHIVE_SENTINEL = ARCHIVE_VIRTUAL_CATEGORY.slug;
const DEFAULT_STATE = Object.freeze({ search: '', category: '', folder: '', semester: '', sort: 'newest' });

/**
 * pages/vault/VaultPage.js's own VAULT_HUB_LINKS, duplicated with
 * 'search' (not 'dashboard') marked current — see this file's header
 * for why. `routerLink: true` moves to the 'dashboard' (Vault) entry
 * here: VAULT and SEARCH share rootId 'library-app'
 * (config/routes.config.js), so *this* page's client-side-swappable
 * neighbor is Vault, the mirror image of VaultPage.js's own list.
 */
const SEARCH_HUB_LINKS = Object.freeze([
  { id: 'dashboard', label: 'Dashboard', icon: '🏠', href: '/pages/vault', routerLink: true },
  { id: 'search', label: 'Search', icon: '🔎', href: '/pages/search', current: true },
  { id: 'academic', label: 'Academic Manager', icon: '🎓', href: '/admin/academic' },
  { id: 'archive', label: 'Archive', icon: '🗄️', href: '/admin/archive' },
  { id: 'management-center', label: 'Management Center', icon: '🛠️', href: '/admin' },
]);

/**
 * Identical to VaultPage.js's own (private) createVaultHubNav() —
 * duplicated for the same reason as SEARCH_HUB_LINKS above.
 * @returns {HTMLElement} <nav class="vault-hub-nav">
 */
function createSearchHubNav() {
  const nav = createElement('nav', {
    classNames: ['vault-hub-nav'],
    attrs: { 'aria-label': 'Vault sections' },
  });

  SEARCH_HUB_LINKS.forEach((item) => {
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
 * Identical in shape to pages/vault/VaultPage.js's own (private)
 * helper of the same name — see this file's header for why it's
 * duplicated instead of imported, and that file's own copy for the
 * full field-mapping reasoning (real resources_with_context columns,
 * ARCHIVE_SENTINEL matching is_archive instead of category_slug).
 */
function filterAndSortResources(resources, state, folderCatalog = []) {
  const query = String(state.search ?? '').trim().toLowerCase();
  const folderById = new Map(folderCatalog.map((folder) => [folder.id, folder]));

  function getFolderScope(folderId) {
    const scope = new Set();
    if (!folderId) return scope;
    const queue = [folderId];
    while (queue.length) {
      const currentId = queue.shift();
      if (scope.has(currentId)) continue;
      scope.add(currentId);
      folderCatalog.forEach((folder) => {
        if ((folder.parent_folder_id ?? null) === currentId) queue.push(folder.id);
      });
    }
    return scope;
  }

  const selectedFolderScope = state.folder ? getFolderScope(state.folder) : null;

  const filtered = resources.filter((resource) => {
    if (state.category) {
      const matches = state.category === ARCHIVE_SENTINEL
        ? Boolean(resource.is_archive)
        : resource.category_slug === state.category;
      if (!matches) return false;
    }
    if (state.folder) {
      // Live Vault resources use folder_id. Folderless Lab resources retain
      // lab_section_id, so the fixed Lab section folders still find those
      // direct semester uploads.
      const matchesFolder = selectedFolderScope?.has(resource.folder_id);
      const matchesLabSection = resource.lab_section_id === state.folder
        && folderById.get(state.folder)?.is_system_folder;
      if (!matchesFolder && !matchesLabSection) return false;
    }
    if (state.semester && resource.semester_id !== state.semester) return false;

    if (query) {
      const haystack = [resource.title, resource.subject_name, resource.category_name, resource.folder_name]
        .filter(Boolean).join(' ').toLowerCase();
      if (!haystack.includes(query)) return false;
    }

    return true;
  });

  return filtered.slice().sort((a, b) => {
    switch (state.sort) {
      case 'oldest':
        return new Date(a.upload_date) - new Date(b.upload_date);
      case 'az':
        return String(a.title ?? '').localeCompare(String(b.title ?? ''));
      case 'newest':
      default:
        return new Date(b.upload_date) - new Date(a.upload_date);
    }
  });
}

/** Copy for the load-failure state (rendered through the shared EmptyState card). */
const LOAD_ERROR = Object.freeze({
  icon: '⚠️',
  title: 'Search could not be loaded.',
  message: 'Something went wrong while loading Search. Check your connection, then reload the page.',
  actionLabel: 'Reload Search',
});

/**
 * Restores the remembered Search filters without ever throwing.
 *
 * `getFilterState('search')` returns `null` for a fresh session (nothing
 * saved yet) and for unreadable/corrupt storage; reading `.search` off that
 * null used to abort mount() after the page was cleared and before anything
 * was drawn — the blank screen. Anything that is not a plain object of the
 * expected string fields falls back to the defaults.
 *
 * @param {unknown} saved - value returned by getFilterState('search')
 * @param {string} [urlSearch] - window.location.search (carries ?semester=)
 * @returns {{search:string, category:string, folder:string, semester:string, sort:string}}
 */
export function restoreSearchState(saved, urlSearch = '') {
  const source = saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {};
  const text = (value) => (typeof value === 'string' ? value : '');
  const next = {
    ...DEFAULT_STATE,
    search: text(source.search),
    category: text(source.category),
    folder: text(source.folder),
    semester: text(source.semester),
    sort: SORT_VALUES.includes(source.sort) ? source.sort : DEFAULT_STATE.sort,
  };
  let semesterQuery = '';
  try {
    semesterQuery = new URLSearchParams(urlSearch).get('semester') || '';
  } catch {
    semesterQuery = ''; // malformed query string — ignore the deep link
  }
  if (semesterQuery) next.semester = semesterQuery;
  return next;
}

/**
 * The part of the page that needs no data: header, hub navigation and a
 * status line. Built and attached before any network call so it can never
 * be lost to a Supabase/auth/metadata/resource failure.
 */
function createSearchShell() {
  const page = createElement('div', { classNames: ['vault-page'] });

  const header = createElement('header', { classNames: ['vault-header'] });
  header.appendChild(createElement('a', {
    classNames: ['vault-home-link'],
    attrs: { href: '/', 'aria-label': 'ChE Vault home' },
  }, [
    createElement('span', { attrs: { 'aria-hidden': 'true' }, text: '←' }),
    createElement('span', { text: 'Home' }),
  ]));
  header.appendChild(createElement('p', { classNames: ['vault-eyebrow'], text: 'RUET · Chemical Engineering' }));
  header.appendChild(createElement('h1', { text: 'Search' }));
  header.appendChild(createElement('p', {
    classNames: ['vault-subtitle'],
    text: 'Find lecture notes, textbooks, past papers, and more from across the Vault.',
  }));

  const headerRow = createElement('div', { classNames: ['vault-header-row'] }, [header, createSearchHubNav()]);
  page.appendChild(headerRow);

  // Status line — also the aria-live announcer for loading/result counts.
  const statusEl = createElement('p', {
    classNames: ['vault-status'],
    attrs: { 'aria-live': 'polite' },
    text: 'Loading search…',
  });
  page.appendChild(statusEl);

  return { page, headerRow, statusEl };
}

/** A full reload also recovers from a CDN/module import the browser has cached as failed. */
function reloadSearch() {
  window.location.reload();
}

/**
 * Replaces everything below the header with the load-failure state. Uses
 * the same grid + EmptyState markup as "No matching resources found." so
 * it inherits the existing styling. Cannot itself leave the page blank:
 * if the component path throws, plain elements are used instead.
 */
function renderSearchLoadError({ page, headerRow }) {
  try {
    Array.from(page.childNodes).forEach((node) => {
      if (node !== headerRow) page.removeChild(node);
    });
    const panel = createElement('div', {
      classNames: ['vault-resource-grid'],
      attrs: { role: 'alert', 'aria-label': 'Search status' },
    });
    panel.appendChild(createEmptyState({ ...LOAD_ERROR, onAction: reloadSearch }));
    page.appendChild(panel);
  } catch (renderError) {
    logger.error('[SearchPage] Could not render the load-error state:', renderError);
    const message = document.createElement('p');
    message.textContent = LOAD_ERROR.title;
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = LOAD_ERROR.actionLabel;
    button.addEventListener('click', reloadSearch);
    page.appendChild(message);
    page.appendChild(button);
  }
}

export class SearchPage extends BasePage {
  constructor() {
    super({ title: 'Search' });
  }

  /**
   * Never rejects. The shell is attached synchronously (before the first
   * await); everything that can fail runs inside one boundary that ends in
   * the visible "Search could not be loaded." state.
   */
  async mount(container) {
    removeChildren(container);

    const shell = createSearchShell();
    container.appendChild(shell.page);

    try {
      await this._load(shell);
    } catch (error) {
      logger.error('[SearchPage] Search could not be loaded:', error);
      renderSearchLoadError(shell);
    }
  }

  /** Auth gate, filter metadata, resources and the interactive toolbar/grid. Throws on any load failure. */
  async _load({ page, statusEl }) {
    let allResources = [];
    let state = restoreSearchState(getFilterState('search'), window.location.search);

    function persistState() {
      saveFilterState('search', state);
    }

    // ── Membership gate (019_academic_resources_members_only.sql) ──
    // Academic resources are members-only: a claimed student or an
    // Admin/Super Admin. Checked before the metadata fetch the toolbar
    // needs, so an unauthorized visitor never triggers that or the
    // resources fetch below — pages/vault/VaultPage.js's mount() applies
    // the identical rule, and components/vault/ResourceAccessGate.js is
    // the one gate component both pages share. A *failed* membership
    // check is an error, not "not a member": it must not tell a real
    // member to create a profile.
    const user = await getCurrentUser();
    let authorized = permissions.isAdmin(user);
    if (!authorized && user) {
      const claimedResult = await getMyClaimedStudent();
      if (!claimedResult?.success) {
        throw new Error(`Membership check failed: ${claimedResult?.error || 'unknown error'}`);
      }
      authorized = Boolean(claimedResult.data);
    }
    if (!authorized) {
      page.removeChild(statusEl);
      page.appendChild(createResourceAccessGate({ signedIn: Boolean(user) }));
      return;
    }

    // ── Filter metadata (categories, folders, academic structure) ──
    const [categoriesResult, folderCatalogResult, structureResult] = await Promise.all([
      getCategories(),
      getFolderCatalog(),
      getFullAcademicStructure(),
    ]);
    const failedMetadata = [
      ['categories', categoriesResult],
      ['folders', folderCatalogResult],
      ['academic structure', structureResult],
    ].filter(([, result]) => !result?.success);
    if (failedMetadata.length) {
      const detail = failedMetadata.map(([name, result]) => `${name}: ${result?.error || 'unknown error'}`).join('; ');
      throw new Error(`Search filters could not be loaded (${detail})`);
    }
    const categories = categoriesResult.data ?? [];
    const folderCatalog = folderCatalogResult.data ?? [];
    const academicStructure = structureResult.data ?? [];
    const categoriesBySlug = new Map(categories.map((category) => [category.slug, category]));
    const folderById = new Map(folderCatalog.map((folder) => [folder.id, folder]));
    const yearById = new Map(academicStructure.map((year) => [year.id, year]));
    const semesterById = new Map(academicStructure.flatMap((year) => (year.semesters ?? []).map((semester) => [semester.id, { ...semester, year_number: year.year_number }])));

    function folderPath(folderId) {
      const parts = [];
      const seen = new Set();
      let current = folderById.get(folderId);
      while (current && !seen.has(current.id)) {
        seen.add(current.id);
        parts.unshift(current.name);
        current = folderById.get(current.parent_folder_id);
      }
      return parts.join(' / ');
    }

    function getFolderOptions(categorySlug) {
      if (categorySlug === ARCHIVE_SENTINEL) return [];
      const categoryId = categoriesBySlug.get(categorySlug)?.id ?? null;
      return folderCatalog
        .filter((folder) => !categoryId || folder.category_id === categoryId)
        .map((folder) => {
          const year = yearById.get(folder.academic_year_id);
          const semester = semesterById.get(folder.semester_id);
          const context = [
            year ? getYearDisplayLabel(year.year_number) : '',
            semester ? getSemesterDisplayLabel(semester) : '',
          ].filter(Boolean).join(' · ');
          const path = folderPath(folder.id) || folder.name;
          return { value: folder.id, label: context ? `${path} · ${context}` : path };
        })
        .sort((a, b) => a.label.localeCompare(b.label));
    }

    const semesterOptions = academicStructure.flatMap((year) => (year.semesters ?? []).map((semester) => ({
      value: semester.id,
      label: getSemesterDisplayLabel({ ...semester, year_number: year.year_number }),
    })));

    const categoryOptions = [
      ...categories.map((c) => ({ value: c.slug, label: c.name })),
      { value: ARCHIVE_VIRTUAL_CATEGORY.slug, label: ARCHIVE_VIRTUAL_CATEGORY.name },
    ];

    // ── Toolbar (search + filters + sort) — inserted above the status line ──
    const toolbar = createResourceToolbar({
      categoryOptions,
      onChange: (nextState) => {
        const categoryChanged = nextState.category !== state.category;
        state = { ...state, ...nextState };
        if (categoryChanged) {
          const validFolderIds = new Set(getFolderOptions(state.category).map((folder) => folder.value));
          if (state.folder && !validFolderIds.has(state.folder)) state.folder = '';
          toolbar.setFilterOptions({ folders: getFolderOptions(state.category), semesters: semesterOptions });
          if (!state.folder) toolbar.setState(state);
        }
        persistState();
        renderGrid();
      },
    });
    page.insertBefore(toolbar.el, statusEl);
    statusEl.textContent = 'Loading resources…';

    // ── Results grid ──
    const gridEl = createElement('div', {
      classNames: ['vault-resource-grid'],
      attrs: { 'aria-label': 'Study resources', 'aria-busy': 'true' },
    });
    page.appendChild(gridEl);

    function handleResetFilters() {
      state = { ...DEFAULT_STATE };
      persistState();
      toolbar.setFilterOptions({ folders: getFolderOptions(state.category), semesters: semesterOptions });
      toolbar.setState(state);
      renderGrid();
    }

    function renderGrid() {
      const visible = filterAndSortResources(allResources, state, folderCatalog);

      removeChildren(gridEl);

      if (visible.length === 0) {
        gridEl.appendChild(createEmptyState({
          icon: '🔍',
          title: 'No matching resources found.',
          message: 'Try a different search term or adjust your filters.',
          actionLabel: 'Reset Filters',
          onAction: handleResetFilters,
        }));
      } else {
        visible.forEach((resource) => {
          try {
            gridEl.appendChild(createResourceCard(resource));
          } catch (cardError) {
            // One malformed row must not take the whole grid down.
            logger.warn('[SearchPage] Skipped a resource that could not be rendered:', resource?.id, cardError);
          }
        });
      }

      const total = allResources.length;
      statusEl.textContent = `Showing ${visible.length} of ${total} resource${total === 1 ? '' : 's'}`;
    }

    // ── Loading state: skeleton cards while the fetch is in flight ──
    for (let i = 0; i < SKELETON_COUNT; i += 1) {
      gridEl.appendChild(createResourceCardSkeleton());
    }

    // ── Fetch — every active resource, archived included (see this file's header) ──
    const result = await getResources({ activeOnly: true });
    if (!result?.success) {
      throw new Error(`Resources could not be loaded: ${result?.error || 'unknown error'}`);
    }
    // publicUrl resolves to a short-lived signed URL (the 'resources' bucket
    // is private — 019_academic_resources_members_only.sql). Signed per
    // resource so one failed signature leaves that card without a link
    // instead of failing the whole page.
    const rows = Array.isArray(result.data) ? result.data : [];
    allResources = await Promise.all(rows.map(async (resource) => {
      let publicUrl = null;
      try {
        publicUrl = await getResourceFileUrl(resource.storage_path);
      } catch (urlError) {
        logger.warn('[SearchPage] Could not sign a file URL; showing the resource without a link:', resource?.id, urlError);
      }
      return { ...resource, publicUrl };
    }));
    gridEl.removeAttribute('aria-busy');

    // Folder options are category-scoped, while semester options come from
    // the live academic structure. Subject remains searchable as metadata.
    toolbar.setFilterOptions({ folders: getFolderOptions(state.category), semesters: semesterOptions });
    toolbar.setState(state);

    renderGrid();
  }

  unmount() {
    // Nothing to tear down: no timers or subscriptions outlive mount()
    // beyond ResourceToolbar.js's own debounce, which is a plain
    // setTimeout scoped to elements discarded along with `container`.
  }
}

export default SearchPage;
