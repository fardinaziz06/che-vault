/**
 * pages/vault/VaultPage.js
 * ─────────────────────────────────────────────────────────────────
 * Controller for the Vault page — Phase 4.3 (Student Resource Library
 * Experience). Turns the Resources page into a clean browsing
 * experience: a searchable, filterable, sortable grid of resource
 * cards, with loading (skeleton) and empty states.
 *
 * This phase implements a flat browse/search/filter/sort experience,
 * not the semester → course drill-down this file's earlier stub
 * sketched (see git history) — that's what the Phase 4.3 spec asks
 * for, and it doesn't preclude layering a drill-down on top of this
 * flat view in a later phase; services/vault.service.js's
 * getSemesters()/getCoursesBySemester() are untouched and still
 * available for that.
 *
 * Scope, per the Phase 4.3 spec: browsing only. No redesign of the
 * existing architecture, no changes to admin functionality,
 * authentication, or the Academic Manager — this file, three new
 * presentation components (components/vault/ResourceCard.js,
 * components/vault/ResourceToolbar.js, components/common/EmptyState.js)
 * and one new read-only mock data service
 * (services/resourceLibrary.service.js) are the only things Phase 4.3
 * adds. See resourceLibrary.service.js's own header for why this page
 * doesn't call resourceManager.service.js (the Admin Resource
 * Manager's mock CRUD store) or resource.service.js (a real but
 * currently-unconfigured Supabase-backed service — see
 * config/supabase.config.js — that would return an empty result).
 *
 * State lives entirely inside mount() as plain local variables — the
 * same pattern pages/admin/AdminResourcesPage.js already uses for its
 * own hub/category view-state — nothing persisted past unmount().
 * Every change (search/filter/sort/reset) re-renders only the results
 * grid, not the whole page (see renderGrid() below), since a
 * full-page rebuild on every keystroke would be exactly the
 * "unnecessary DOM updates" the spec's Performance section asks to
 * avoid. For a dataset this size (a few dozen mock resources),
 * re-filtering/re-sorting the in-memory array on every change is
 * cheap enough to do plainly rather than needing memoized derived
 * state — see filterAndSortResources() below.
 *
 * Addendum — Phase 4.3 Integration Fix: added one link out to the
 * standalone Search route (pages/search/SearchPage.js), in a new
 * header row below. Nothing linked into or out of Vault before this,
 * so it's a plain <a href="/pages/search/index.html">, not a
 * data-router-link — see components/dashboard/Sidebar.js's own header
 * comment for why real full-page links are correct here (no server
 * rewrites exist; see admin/README.md). SearchPage.js itself is
 * untouched — this only adds a path to it.
 *
 * Addendum — Milestone 2.1 (Unified Navigation & Application
 * Architecture): the single Search link above is generalized into
 * VAULT_HUB_LINKS below — Vault is now the app's central hub, with
 * every major existing feature one click away (Dashboard/self,
 * Search, Academic Manager, Archive, Management Center). Same plain
 * <a href> reasoning as the Integration Fix addendum above, same
 * .vault-header-row slot, no new pages, no changes to any of the
 * pages being linked to. "Resources" (per the milestone spec's own
 * nav list) isn't a separate link: it's what this page already shows
 * — you're looking at it. "Academic Years" / "Semesters" / "Subjects"
 * are one link ("Academic Manager", -> /admin/academic) rather than
 * three, because that's how many routes actually exist for them —
 * they're client-side tabs on a single AdminAcademicPage.js, not
 * separate pages (see that file's own header) — three links to the
 * same URL would be redundant, not three new destinations.
 *
 * Addendum — Milestone 2.1 (Final Navigation Bug Sweep): the homepage's
 * semester cards and resource shortcuts need somewhere real to land.
 * Vault has no server-side routing, so "somewhere real" means this
 * same page, pre-filtered via ordinary URL query params read in
 * mount() below (?category=, ?semester=, ?year=) — see
 * parseDeepLinkFilters(). `category` reuses the existing toolbar
 * dropdown (toolbar.setState() below makes the selection visible in
 * it, same as handleResetFilters() already does). `semester`/`year`
 * have no toolbar control — Resource has semesterId/academicYearId
 * fields but Phase 4.3's toolbar spec never exposed them as filters,
 * and adding new dropdowns is a layout change this bug-fix milestone
 * doesn't call for — so they're applied the same way category/subject
 * already are, in filterAndSortResources(), just without a visible
 * control; the status line notes the active scope instead (see
 * renderGrid()). Nothing here changes what filterAndSortResources()
 * already did for search/category/subject/fileType/sort — semester
 * and year are additive filter passes alongside them.
 *
 * Addendum — Milestone 2.2 (Navigation Intelligence & Dynamic User
 * Experience):
 *   - Bug fix: the toolbar's onChange handler used to *replace*
 *     `state` wholesale with the toolbar's own state shape (search /
 *     category / subject / fileType / sort — see
 *     ResourceToolbar.js#currentState()), which doesn't include
 *     semester/year. Touching *any* toolbar control while viewing a
 *     semester deep link silently dropped the semester scope back to
 *     the full library — the opposite of Part 3's "each semester page
 *     should only display resources belonging to that semester." Now
 *     merged instead of replaced (see mount() below).
 *   - Added: a semester-scope banner (createSemesterScopeBanner()
 *     below), shown only when ?semester= is present — a way back to
 *     the semester picker plus one-click shortcuts into the 5
 *     categories Part 3 of the spec calls out for a semester's own
 *     page. Each shortcut sets the *same* `category` the toolbar's
 *     own dropdown already filters by; this is another entry point
 *     into the existing filter, not a second one.
 *   - Added: `sort` to parseDeepLinkFilters(), so the homepage's
 *     top-nav "Uploads" link (Part 1 of the spec — "Open the Recent
 *     Uploads page, show newest uploaded study materials") can link
 *     here with an explicit `?sort=newest` instead of silently
 *     depending on DEFAULT_STATE's own default. No new page: this
 *     page, unfiltered, newest-first, already *is* "recent uploads."
 *   - Added: a "Coming soon" empty state for a semester that genuinely
 *     has zero resources yet (Part 6), distinct from the existing
 *     "no results for your search" one — "Reset Filters" doesn't make
 *     sense when there's nothing in the semester to reset back to.
 *
 * Addendum — Milestone 2.3 (Single Page Application Conversion):
 *   - VAULT_HUB_LINKS' "search" entry now also carries
 *     `data-router-link` (see createVaultHubNav() below). Every other
 *     entry is untouched and still a plain real link — VAULT and
 *     SEARCH are the only pair of routes now sharing a mount point
 *     (config/routes.config.js's `rootId: 'library-app'`), so Search
 *     is the only hub-nav destination this milestone can honestly
 *     make instantaneous; "academic"/"archive"/"management-center"
 *     still land in the Admin Console's own separate shell, exactly
 *     as the comment above already explains.
 *   - `state` now also restores from services/navigationState.service.js
 *     (Part 3 "Shared Application State" / Part 7 "Navigation Memory")
 *     when the user returns with no explicit deep-link query param —
 *     see mount() below. A deep link (?category=/?semester=/?year=/
 *     ?sort=, e.g. from a homepage card) always wins outright and skips
 *     restoring anything: it's a deliberate, explicit destination someone
 *     just clicked into, and Part 4's "respect user intent" means it
 *     shouldn't silently get blended with unrelated filters left over
 *     from browsing 20 minutes earlier. Saving happens at the same three
 *     places `state` was already being reassigned (toolbar onChange,
 *     handleResetFilters(), the scope banner's category chips) — no new
 *     state-mutation path was added, this only persists the existing one.
 * ─────────────────────────────────────────────────────────────────
 */

import { BasePage } from '../common/BasePage.js';
import { createElement, removeChildren } from '../../utils/dom.js';
import { getLibraryResources } from '../../services/resourceLibrary.service.js';
import { RESOURCE_CATEGORIES, RESOURCE_CATEGORY_LIST } from '../../models/resource.model.js';
import { ACADEMIC_STRUCTURE } from '../../config/academic.config.js';
import { createResourceToolbar, SORT_VALUES } from '../../components/vault/ResourceToolbar.js';
import { createResourceCard, createResourceCardSkeleton } from '../../components/vault/ResourceCard.js';
import { createEmptyState } from '../../components/common/EmptyState.js';
import { saveFilterState, getFilterState } from '../../services/navigationState.service.js';

const SKELETON_COUNT = 8;
const DEFAULT_STATE = Object.freeze({
  search: '', category: '', subject: '', fileType: '', sort: 'newest',
  // semester/year: deep-link-only filters, not part of the Phase 4.3
  // toolbar — see the Milestone 2.1 addendum above.
  semester: '', year: '',
});

/**
 * Vault's hub navigation (Milestone 2.1) — every major existing
 * feature, one click away. `current: true` marks the pill representing
 * Vault itself (styled + marked up the same way
 * components/dashboard/Sidebar.js marks its own active item).
 * href values are real, working static file paths (no server
 * rewrites exist in this project — see admin/README.md), not the
 * conceptual `path` field config/routes.config.js's route entries
 * use for Vault/Search (`/vault`, `/search`); the Admin Console's own
 * "Management Center" section uses that pattern already (`/admin`,
 * `/admin/academic`, ...), since those DO have a root-level file at
 * that exact path.
 */
const VAULT_HUB_LINKS = Object.freeze([
  { id: 'dashboard', label: 'Dashboard', icon: '🏠', href: '/pages/vault', current: true },
  // Milestone 2.3 — the only entry marked routerLink: true. See the
  // Milestone 2.3 addendum in this file's header for why: VAULT and
  // SEARCH are the only pair sharing a rootId today.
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
 * The 5 category shortcuts Part 3 of the Milestone 2.2 spec calls out
 * for a semester's own page ("Books / Notes / Questions / Labs /
 * Provided Copies"). "Notes" -> Class Notes and "Labs" -> Lab Reports
 * are the obvious full names; "Questions" -> Semester Questions
 * rather than CT Questions, since Part 2 of the same spec separately
 * names "Semester Questions" as a required homepage shortcut and
 * never mentions CT Questions at all — Semester Questions is the one
 * the spec is actually referring to.
 */
const SEMESTER_QUICK_CATEGORIES = Object.freeze([
  { value: RESOURCE_CATEGORIES.BOOKS, label: 'Books' },
  { value: RESOURCE_CATEGORIES.CLASS_NOTES, label: 'Notes' },
  { value: RESOURCE_CATEGORIES.SEMESTER_QUESTIONS, label: 'Questions' },
  { value: RESOURCE_CATEGORIES.LAB_REPORTS, label: 'Labs' },
  { value: RESOURCE_CATEGORIES.PROVIDED_COPIES, label: 'Provided Copies' },
]);

/**
 * Semester-scope banner (Milestone 2.2, Part 3) — only rendered when
 * a homepage semester card linked here (state.semester is set via
 * parseDeepLinkFilters()). Gives the page a clear "you're looking at
 * one semester" heading, a way back to the semester picker, and
 * one-click shortcuts into the 5 categories above. Every shortcut
 * sets the *same* `category` the toolbar's own dropdown already
 * filters by (see filterAndSortResources()) — this is one more entry
 * point into the existing filter, never a second filtering mechanism.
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
    // Clicking the already-active chip clears it back to "All" —
    // standard toggle-chip behaviour, and cheap since onSelectCategory
    // just re-runs the same filter path a fresh pick would.
    chip.addEventListener('click', () => onSelectCategory(isActive ? '' : value));
    chipRow.appendChild(chip);
  });

  banner.appendChild(chipRow);
  return banner;
}

/**
 * Pure filter + sort — takes the full resource list and the current
 * toolbar state, returns a new array. Never mutates `resources`.
 *
 * @param {import('../../models/resource.model.js').Resource[]} resources
 * @param {{ search: string, category: string, subject: string, fileType: string, sort: string, semester: string, year: string }} state
 * @returns {import('../../models/resource.model.js').Resource[]}
 */
function filterAndSortResources(resources, state) {
  const query = state.search.trim().toLowerCase();

  const filtered = resources.filter((resource) => {
    if (state.category && resource.category !== state.category) return false;
    if (state.subject && resource.subjectId !== state.subject) return false;
    if (state.fileType && resource.fileType !== state.fileType) return false;
    // semester/year: deep-link-only, see the Milestone 2.1 addendum
    // in this file's header and parseDeepLinkFilters() below.
    if (state.semester && resource.semesterId !== state.semester) return false;
    if (state.year && resource.academicYearId !== state.year) return false;

    if (query) {
      // Search covers Title, Subject, and Category, per the Phase 4.3 spec.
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

/**
 * Reads ?category=, ?semester=, ?year= off the current URL and turns
 * them into a partial state object, validated against the same real
 * taxonomies the rest of the app uses — an unrecognized or malformed
 * value is dropped rather than passed through, so a bad link can
 * never leave the toolbar/grid in a broken state; it just falls back
 * to DEFAULT_STATE for that field. See the Milestone 2.1 addendum in
 * this file's header for why these three params exist and why
 * semester/year don't have toolbar controls the way category does.
 *
 * @param {string} search - window.location.search, passed in for testability.
 * @returns {Partial<typeof DEFAULT_STATE>}
 */
function parseDeepLinkFilters(search) {
  const params = new URLSearchParams(search);
  const next = {};

  const category = params.get('category');
  if (category && RESOURCE_CATEGORY_LIST.includes(category)) {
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

  // Milestone 2.2 — lets the homepage's top-nav "Uploads" link land
  // here with an explicit, self-documenting `?sort=newest` instead of
  // silently depending on DEFAULT_STATE's own default. Same
  // validate-or-drop shape as the filters above.
  const sort = params.get('sort');
  if (sort && SORT_VALUES.includes(sort)) {
    next.sort = sort;
  }

  return next;
}

export class VaultPage extends BasePage {
  constructor() {
    super({ title: 'Vault' });
  }

  async mount(container) {
    removeChildren(container);

    let allResources = [];
    // ?category=/?semester=/?year=/?sort= from a homepage link, if any
    // — see parseDeepLinkFilters() and the Milestone 2.1 addendum
    // above. Milestone 2.3: when NONE of those are present, fall back
    // to whatever this tab last had open this session (Part 7,
    // "Navigation Memory") — see this file's own Milestone 2.3
    // addendum up top for why a deep link always wins outright instead
    // of blending with it.
    const deepLinkFilters = parseDeepLinkFilters(window.location.search);
    const remembered = Object.keys(deepLinkFilters).length === 0 ? getFilterState('vault') : null;
    let state = { ...DEFAULT_STATE, ...remembered, ...deepLinkFilters };

    /** Milestone 2.3 — call after every `state =` reassignment below. */
    function persistState() {
      saveFilterState('vault', state);
    }

    const page = createElement('div', { classNames: ['vault-page'] });

    // ── Header ──
    const header = createElement('header', { classNames: ['vault-header'] });
    // Final Stabilization sprint, Part 2 ("no page should become a dead
    // end" / "the ChE Vault logo should always return Home... include a
    // Home button inside the Vault shell"). Vault had no way back to the
    // marketing homepage at all before this — VAULT_HUB_LINKS below is
    // lateral navigation *within* the app (Dashboard/Search/Academic/
    // Archive/Management Center), a different concept from leaving the
    // app entirely, so this is deliberately its own small link rather
    // than a 6th hub pill — same split components/dashboard/Sidebar.js
    // already makes between its own "Back to Vault" link and its six
    // SIDEBAR_NAV_ITEMS. Visually reuses .vault-semester-back's existing
    // arrow+label treatment (styles/pages/vault.css) under a new class
    // name, rather than inventing a new pattern.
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
      text: 'Search, filter, and browse every study resource in one place.',
    }));

    // ── Hub navigation (Milestone 2.1) — see VAULT_HUB_LINKS above ──
    const hubNav = createVaultHubNav();

    const headerRow = createElement('div', { classNames: ['vault-header-row'] }, [header, hubNav]);
    page.appendChild(headerRow);

    // ── Semester scope banner (Milestone 2.2, Part 3) — hidden unless
    // ?semester= is present; renderScope() below fills or empties it. ──
    const scopeEl = createElement('div', { classNames: ['vault-semester-scope-slot'] });
    page.appendChild(scopeEl);

    // ── Toolbar (search + filters + sort) ──
    const toolbar = createResourceToolbar({
      categoryOptions: RESOURCE_CATEGORY_LIST,
      onChange: (nextState) => {
        // Milestone 2.2 bug fix: merge, don't replace. nextState is
        // ResourceToolbar's own state shape (search/category/subject/
        // fileType/sort — see its currentState()) and has no
        // semester/year keys at all. Replacing `state` wholesale here
        // used to silently erase a deep-linked semester/year scope
        // the instant the user touched *any* toolbar control — the
        // opposite of Part 3's "each semester page should only show
        // that semester's resources." Merging keeps semester/year
        // untouched since only the toolbar's own fields ever appear
        // in nextState.
        state = { ...state, ...nextState };
        persistState();
        renderScope();
        renderGrid();
      },
    });
    page.appendChild(toolbar.el);
    // Reflects a deep-linked ?category= (or a remembered filter, see
    // above) in the dropdown itself — no-op if `state` is still
    // exactly DEFAULT_STATE, since setState() just re-applies it as-is.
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
      renderScope();
      renderGrid();
    }

    // ── Semester scope banner (Milestone 2.2, Part 3) ──
    function renderScope() {
      removeChildren(scopeEl);
      if (!state.semester) return; // no deep-linked semester — banner stays empty/hidden
      scopeEl.appendChild(createSemesterScopeBanner(state, (nextCategory) => {
        state = { ...state, category: nextCategory };
        persistState();
        toolbar.setState(state); // keeps the toolbar's own dropdown in sync with a chip click
        renderScope();
        renderGrid();
      }));
    }

    function renderGrid() {
      const visible = filterAndSortResources(allResources, state);

      removeChildren(gridEl);

      // Milestone 2.2, Part 6: a semester that genuinely has no
      // resources yet (independent of any category/search the user
      // may have layered on top) gets a distinct "Coming soon" state
      // — "Reset Filters" doesn't help when there's nothing in the
      // semester to reset back to.
      const semesterIsEmpty = Boolean(state.semester)
        && !allResources.some((resource) => resource.semesterId === state.semester);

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
      // semester/year have no toolbar control (see the Milestone 2.1
      // addendum above), so this is the only visible confirmation of
      // *why* the grid is scoped when a homepage card/shortcut linked
      // here with one applied. Doesn't fire for category — the
      // dropdown itself already shows that (toolbar.setState() above).
      const scopeNote = state.semester || state.year ? ` for ${state.semester || state.year}` : '';
      statusEl.textContent = `Showing ${visible.length} of ${total} resource${total === 1 ? '' : 's'}${scopeNote}`;
    }

    renderScope();

    // ── Loading state: skeleton cards while the (mock) fetch is in flight ──
    for (let i = 0; i < SKELETON_COUNT; i += 1) {
      gridEl.appendChild(createResourceCardSkeleton());
    }

    // ── Fetch (mock, simulated latency — see resourceLibrary.service.js) ──
    const { data } = await getLibraryResources();
    allResources = data || [];
    gridEl.removeAttribute('aria-busy');

    // Subject / File Type options are derived from the actual data
    // rather than hardcoded, so the dropdowns never offer a choice
    // that would always return zero results.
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
    // setTimeout scoped to elements discarded along with `container`.
    // Documented explicitly (rather than just inheriting BasePage's
    // no-op silently) so a future edit that *does* add a subscription
    // doesn't forget to clean it up here.
  }
}

export default VaultPage;
