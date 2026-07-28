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
 * ─────────────────────────────────────────────────────────────────
 */

import { BasePage } from '../common/BasePage.js';
import { createElement, removeChildren } from '../../utils/dom.js';
import { getCategories, getResources, getPublicUrl } from '../../services/index.js';
import { ACADEMIC_RESOURCES_BUCKET } from '../../config/storage.config.js';
import { ARCHIVE_VIRTUAL_CATEGORY } from '../../models/resource.model.js';
import { createResourceToolbar } from '../../components/vault/ResourceToolbar.js';
import { createResourceCard, createResourceCardSkeleton } from '../../components/vault/ResourceCard.js';
import { createEmptyState } from '../../components/common/EmptyState.js';
import { saveFilterState, getFilterState } from '../../services/navigationState.service.js';
import { logger } from '../../utils/logger.js';

const SKELETON_COUNT = 8;
const ARCHIVE_SENTINEL = ARCHIVE_VIRTUAL_CATEGORY.slug;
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
 * Identical in shape to pages/vault/VaultPage.js's own (private)
 * helper of the same name — see this file's header for why it's
 * duplicated instead of imported, and that file's own copy for the
 * full field-mapping reasoning (real resources_with_context columns,
 * ARCHIVE_SENTINEL matching is_archive instead of category_slug).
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

export class SearchPage extends BasePage {
  constructor() {
    super({ title: 'Search' });
  }

  async mount(container) {
    removeChildren(container);

    let allResources = [];
    let state = { ...DEFAULT_STATE, ...getFilterState('search') };

    function persistState() {
      saveFilterState('search', state);
    }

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
    header.appendChild(createElement('h1', { text: 'Search' }));
    header.appendChild(createElement('p', {
      classNames: ['vault-subtitle'],
      text: 'Find lecture notes, textbooks, past papers, and more from across the Vault.',
    }));

    const hubNav = createSearchHubNav();
    const headerRow = createElement('div', { classNames: ['vault-header-row'] }, [header, hubNav]);
    page.appendChild(headerRow);

    // ── Toolbar (search + filters + sort) ──
    const categoriesResult = await getCategories();
    if (!categoriesResult.success) {
      logger.warn('[SearchPage] Failed to load categories:', categoriesResult.error);
    }
    const categoryOptions = [
      ...(categoriesResult.success ? categoriesResult.data : []).map((c) => ({ value: c.slug, label: c.name })),
      { value: ARCHIVE_VIRTUAL_CATEGORY.slug, label: ARCHIVE_VIRTUAL_CATEGORY.name },
    ];

    const toolbar = createResourceToolbar({
      categoryOptions,
      onChange: (nextState) => {
        state = nextState;
        persistState();
        renderGrid();
      },
    });
    page.appendChild(toolbar.el);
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

    // ── Loading state: skeleton cards while the fetch is in flight ──
    for (let i = 0; i < SKELETON_COUNT; i += 1) {
      gridEl.appendChild(createResourceCardSkeleton());
    }

    // ── Fetch — every active resource, archived included (see this file's header) ──
    const result = await getResources({ activeOnly: true });
    if (!result.success) {
      logger.warn('[SearchPage] Failed to load resources:', result.error);
    }
    allResources = await Promise.all(
      (result.success ? result.data : []).map(async (resource) => ({
        ...resource,
        publicUrl: await getPublicUrl(ACADEMIC_RESOURCES_BUCKET, resource.storage_path),
      }))
    );
    gridEl.removeAttribute('aria-busy');

    // Subject / File Type options are derived from the actual data,
    // so a dropdown never offers a choice that would always return
    // zero results.
    const subjects = [...new Map(allResources.map((r) => [r.subject_id, r.subject_name]).filter(([id]) => id)).entries()]
      .map(([value, label]) => ({ value, label }))
      .sort((a, b) => a.label.localeCompare(b.label));
    const fileTypes = [...new Set(allResources.map((r) => r.file_type).filter(Boolean))]
      .sort((a, b) => a.localeCompare(b));
    toolbar.setFilterOptions({ subjects, fileTypes });

    renderGrid();
  }

  unmount() {
    // Nothing to tear down: no timers or subscriptions outlive mount()
    // beyond ResourceToolbar.js's own debounce, which is a plain
    // setTimeout scoped to elements discarded along with `container`.
  }
}

export default SearchPage;
