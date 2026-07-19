/**
 * pages/search/SearchPage.js
 * ─────────────────────────────────────────────────────────────────
 * Controller for the standalone Search page (`/search`).
 *
 * BUG FIX — the page was stuck forever on the "Loading search…"
 * placeholder in pages/search/index.html. Root cause: mount() below
 * was still the original empty stub — it never touched `container`,
 * so the placeholder was never replaced. (Router, imports, and route
 * registration were all already correct; page.mount(root) *was*
 * being called successfully — it just didn't do anything.)
 *
 * Per spec this does not rebuild Search. It reuses the exact
 * search/filter/sort implementation that already works correctly in
 * pages/vault/VaultPage.js — same toolbar
 * (components/vault/ResourceToolbar.js), same card rendering
 * (components/vault/ResourceCard.js), same data source
 * (services/resourceLibrary.service.js), same empty state
 * (components/common/EmptyState.js). filterAndSortResources() below
 * is copied rather than imported only because VaultPage.js keeps it
 * as a private, unexported function and this fix must not modify any
 * other page — the algorithm itself is unchanged.
 *
 * Addendum — Milestone 2.3 (Single Page Application Conversion): Part 7
 * ("Navigation Memory") applies here the same way it does in
 * pages/vault/VaultPage.js — see that file's own Milestone 2.3 addendum
 * for the full reasoning. Search has no deep-link query params to give
 * priority to (unlike Vault's ?category=/?semester=/?year=/?sort=, this
 * page has never read any), so the restore here is unconditional: this
 * tab's remembered Search filters apply every time the page is entered,
 * under services/navigationState.service.js's OWN 'search' namespace —
 * kept separate from Vault's 'vault' namespace since the two pages
 * already keep fully independent `state` shapes (see the header note
 * above on why filterAndSortResources() is copied rather than shared).
 * Addendum — Final Stabilization & Acceptance Testing Sprint (Part 1,
 * Part 2): two fixes.
 *   1. Root-cause fix for "Vault -> Search -> Back" rendering nothing:
 *      see config/routes.config.js's field reference and
 *      services/router.service.js's header for the full chain of
 *      cause and effect — nothing in this file was the cause, so
 *      nothing here needed to change for that part.
 *   2. Dead-end fix: this page had no way back to Vault or Home in its
 *      *own* markup — pages/search/index.html's static "Back to Vault"
 *      link (see that file) only exists on a fresh document load of
 *      that exact file, and is silently absent whenever this page is
 *      reached via a client-side swap from Vault instead (the router
 *      only swaps `#library-app`'s contents; it never re-inserts a
 *      target route's surrounding static shell HTML). In that case —
 *      the very case this sprint's own repro steps describe — this
 *      page had *no* visible way out at all except the browser's Back
 *      button. SEARCH_HUB_LINKS/createSearchHubNav() below are
 *      VaultPage.js's own VAULT_HUB_LINKS/createVaultHubNav(),
 *      duplicated with 'search' marked current instead of 'dashboard'
 *      — same reasoning as filterAndSortResources() above for why this
 *      is copied rather than imported (VaultPage.js keeps its version
 *      private, and this fix must not modify that other page). The
 *      Home link is new in both files — see VaultPage.js's own mount()
 *      for that addition's full reasoning.
 * ─────────────────────────────────────────────────────────────────
 */

import { BasePage } from '../common/BasePage.js';
import { createElement, removeChildren } from '../../utils/dom.js';
import { getLibraryResources } from '../../services/resourceLibrary.service.js';
import { RESOURCE_CATEGORY_LIST } from '../../models/resource.model.js';
import { createResourceToolbar } from '../../components/vault/ResourceToolbar.js';
import { createResourceCard, createResourceCardSkeleton } from '../../components/vault/ResourceCard.js';
import { createEmptyState } from '../../components/common/EmptyState.js';
import { saveFilterState, getFilterState } from '../../services/navigationState.service.js';

const SKELETON_COUNT = 8;
const DEFAULT_STATE = Object.freeze({ search: '', category: '', subject: '', fileType: '', sort: 'newest' });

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
 * Identical to pages/vault/VaultPage.js's own (private) helper of the
 * same name — see this file's header for why it's duplicated instead
 * of imported.
 */
function filterAndSortResources(resources, state) {
  const query = state.search.trim().toLowerCase();

  const filtered = resources.filter((resource) => {
    if (state.category && resource.category !== state.category) return false;
    if (state.subject && resource.subjectId !== state.subject) return false;
    if (state.fileType && resource.fileType !== state.fileType) return false;

    if (query) {
      const haystack = `${resource.title} ${resource.subjectId || ''} ${resource.category}`.toLowerCase();
      if (!haystack.includes(query)) return false;
    }

    return true;
  });

  return filtered.slice().sort((a, b) => {
    switch (state.sort) {
      case 'oldest':
        return new Date(a.uploadDate) - new Date(b.uploadDate);
      case 'az':
        return a.title.localeCompare(b.title);
      case 'newest':
      default:
        return new Date(b.uploadDate) - new Date(a.uploadDate);
    }
  });
}

export class SearchPage extends BasePage {
  constructor() {
    super({ title: 'Search' });
  }

  async mount(container) {
    removeChildren(container);

    let allResources = [];
    // Milestone 2.3 — see this file's own addendum up top.
    let state = { ...DEFAULT_STATE, ...getFilterState('search') };

    /** Milestone 2.3 — call after every `state =` reassignment below. */
    function persistState() {
      saveFilterState('search', state);
    }

    const page = createElement('div', { classNames: ['vault-page'] });

    // ── Header ──
    const header = createElement('header', { classNames: ['vault-header'] });
    // Final Stabilization sprint, Part 2 — see this file's header and
    // pages/vault/VaultPage.js's matching mount() comment.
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

    // ── Hub navigation (Final Stabilization sprint, Part 2) — see
    // SEARCH_HUB_LINKS above. Same .vault-header-row slot VaultPage.js
    // uses, so the two pages share one consistent shell layout. ──
    const hubNav = createSearchHubNav();
    const headerRow = createElement('div', { classNames: ['vault-header-row'] }, [header, hubNav]);
    page.appendChild(headerRow);

    // ── Toolbar (search + filters + sort) — the existing working Search implementation ──
    const toolbar = createResourceToolbar({
      categoryOptions: RESOURCE_CATEGORY_LIST,
      onChange: (nextState) => {
        state = nextState;
        persistState();
        renderGrid();
      },
    });
    page.appendChild(toolbar.el);
    // Milestone 2.3 — reflects a remembered filter (see above) in the
    // controls themselves; harmless no-op when state is still exactly
    // DEFAULT_STATE, same as VaultPage.js's identical call.
    toolbar.setState(state);

    // ── Status line — also the aria-live announcer for loading/result counts ──
    const statusEl = createElement('p', {
      classNames: ['vault-status'],
      attrs: { 'aria-live': 'polite' },
      text: 'Loading resources…',
    });
    page.appendChild(statusEl);

    // ── Results grid ──
    const gridEl = createElement('div', {
      classNames: ['vault-resource-grid'],
      attrs: { 'aria-label': 'Study resources', 'aria-busy': 'true' },
    });
    page.appendChild(gridEl);

    container.appendChild(page);

    function handleResetFilters() {
      state = { ...DEFAULT_STATE };
      persistState();
      toolbar.setState(state);
      renderGrid();
    }

    function renderGrid() {
      const visible = filterAndSortResources(allResources, state);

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
        visible.forEach((resource) => gridEl.appendChild(createResourceCard(resource)));
      }

      const total = allResources.length;
      statusEl.textContent = `Showing ${visible.length} of ${total} resource${total === 1 ? '' : 's'}`;
    }

    // ── Loading state: skeleton cards while the (mock) fetch is in flight ──
    for (let i = 0; i < SKELETON_COUNT; i += 1) {
      gridEl.appendChild(createResourceCardSkeleton());
    }

    // ── Fetch (mock, simulated latency — see resourceLibrary.service.js) ──
    const { data } = await getLibraryResources();
    allResources = data || [];
    gridEl.removeAttribute('aria-busy');

    // Subject / File Type options are derived from the actual data,
    // same as VaultPage.js, so a dropdown never offers a choice that
    // would always return zero results.
    const subjects = [...new Set(allResources.map((r) => r.subjectId).filter(Boolean))]
      .sort((a, b) => a.localeCompare(b));
    const fileTypes = [...new Set(allResources.map((r) => r.fileType).filter(Boolean))]
      .sort((a, b) => a.localeCompare(b));
    toolbar.setFilterOptions({ subjects, fileTypes });

    renderGrid();
  }

  unmount() {
    // Nothing to tear down: no timers or subscriptions outlive mount()
    // beyond ResourceToolbar.js's own debounce, which is a plain
    // setTimeout scoped to elements discarded along with `container`
    // — same reasoning as VaultPage.js's own unmount().
  }
}

export default SearchPage;
