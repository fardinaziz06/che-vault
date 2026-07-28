/**
 * pages/admin/AdminArchivePage.js
 * ─────────────────────────────────────────────────────────────────
 * Controller for /admin/archive — the Archive Manager.
 *
 * Milestone 3.3 (§6): graduates from a bare, inherited
 * AdminPlaceholderPage ("Coming Soon") to a real, standalone page —
 * the admin-side view of resources.is_archive = TRUE, organized by
 * archive_year first (the architecture plan's own recommendation:
 * "that's the dimension archived material is naturally browsed by —
 * 'show me everything archived from 2023'"), with category as a
 * secondary filter within a year. Archive is a flag, not a database
 * category (see models/resource.model.js's header and the
 * architecture plan §2.2/§6) — this page is what makes that flag
 * browsable for admins, the same way the Archive card on the student
 * Vault's hub makes it browsable for students
 * (pages/vault/VaultPage.js), just organized by year first here
 * instead of straight into a flat, single-category-style grid.
 *
 * Deliberately its own small page rather than reusing
 * ResourceCategoryPage.js's shell the way the student Vault's
 * category-detail view does: that shell is built around exactly one
 * category (a back button, one icon/name/description header) and
 * this page's primary axis is year, with category as a secondary,
 * *optional* filter — a genuinely different shape, not a style
 * variant of the same thing. It does reuse that file's
 * createInertResourceList() (exported this same milestone) for the
 * actual resource rows, so an archived resource looks the same here
 * as it does anywhere else in the Admin Resource Manager.
 *
 * Fetches once at mount() (getResources({ isArchive: true }) already
 * returns every archived resource across all categories/subjects, a
 * small dataset by definition — "previous semesters' material," not
 * the live library) and filters entirely client-side on every
 * year/category/subject/file-type/sort change, the same pattern
 * pages/vault/VaultPage.js's semester-scoped view and
 * pages/search/SearchPage.js both use for the same reason.
 *
 * Archiving a resource is AdminResourcesPage.js's job (Sprint 1 —
 * Archive System, Phase 2: a per-row "Archive" button in the Resource
 * Manager, via ResourceCategoryPage.js's onArchiveConfirm). Restoring
 * one is this page's own job (Phase 3, immediately below): a per-row
 * "Restore" button on every archived row, wired into
 * createInertResourceList()'s `actions.onRestore` (extended for both
 * this milestone), reusing storage.service.js#restoreResourceFile()
 * end to end — see handleRestoreResource() and loadArchived() below.
 *
 * Milestone 3.3.9: this page was shipped without its stylesheet
 * linked (admin/archive/index.html only pulled in admin.css, and
 * every .vault-* class the toolbar/chips/status line below use lives
 * in vault.css — so the whole filter UI was rendering unstyled) and
 * without the "missing archive statistics" the milestone brief also
 * called for. Both fixed then: vault.css is now linked, and a
 * four-card stats row (StatCard.js, same component
 * AdminDashboardPage.js uses) sits under the header, computed
 * entirely from the archived/categories data already fetched a few
 * lines below — no new backend call.
 * ─────────────────────────────────────────────────────────────────
 */

import { BasePage } from '../common/BasePage.js';
import { createAdminLayout } from '../../layouts/AdminLayout.js';
import { createResourceToolbar } from '../../components/vault/ResourceToolbar.js';
import { createInertResourceList } from '../../components/dashboard/ResourceCategoryPage.js';
import { createEmptyResourceState } from '../../components/dashboard/EmptyResourceState.js';
import { createStatGrid } from '../../components/dashboard/StatCard.js';
import { ensureAppShellChrome } from '../../components/common/AppShellChrome.js';
import { createElement, removeChildren } from '../../utils/dom.js';
import { ROUTES } from '../../config/routes.config.js';
import { ACADEMIC_RESOURCES_BUCKET } from '../../config/storage.config.js';
import { getCategories, getResources, getPublicUrl, restoreResourceFile } from '../../services/index.js';
import { logger } from '../../utils/logger.js';

export class AdminArchivePage extends BasePage {
  constructor() {
    super({ title: 'Archive Manager' });
    this._layout = null;
  }

  async mount(container) {
    const layout = await createAdminLayout({
      route: ROUTES.ADMIN_ARCHIVE,
      activeRouteId: 'admin-archive',
    });

    if (!layout) return; // unauthorized — already redirected to "/"
    this._layout = layout;

    removeChildren(container);
    container.appendChild(layout.el);

    const header = createElement('div', { classNames: ['admin-page-header'] });
    header.appendChild(createElement('h1', { text: 'Archive Manager' }));
    header.appendChild(createElement('p', {
      text: 'Browse resources from previous semesters and academic years, organized by year.',
    }));
    layout.contentEl.appendChild(header);

    // Categories: fetched once per page visit, not re-fetched by
    // loadArchived() below — six fixed, database-seeded rows that
    // Restore can't change, same "rarely changes within a session"
    // reasoning AdminResourcesPage.js already uses for its own
    // categories/academicStructure fetch.
    const categoriesResult = await getCategories();
    if (!categoriesResult.success) {
      logger.warn('[AdminArchivePage] Failed to load categories:', categoriesResult.error);
    }
    const categories = categoriesResult.success ? categoriesResult.data : [];

    // Everything below, by contrast, IS refreshed — by loadArchived(),
    // both once at the bottom of mount() and again by
    // handleRestoreResource() after a successful restore (Sprint 1,
    // Phase 3) — since restoring a resource can change any of these:
    // the stats row's four numbers, which years/subjects/file-types
    // still have an archived resource at all, and the list itself.
    let archived = [];
    let years = [];
    let subjects = [];
    let fileTypes = [];
    let state = { year: '', category: '', subject: '', fileType: '', sort: 'newest' };

    // ── Stats row — Milestone 3.3.9, refreshed in place by
    // loadArchived() below (replaceChild, since StatCard.js's grid has
    // no update-in-place API of its own). Matches the 24px bottom
    // margin AdminAcademicPage.js's own header-adjacent control row
    // (.academic-subnav) already uses — stat-grid has no trailing
    // margin of its own since AdminDashboardPage.js never needs one
    // (it's that page's last element), so this page sets it inline
    // rather than adding a margin to the shared component that
    // Dashboard would inherit too. ──
    let statsGridEl = createStatGrid([
      { label: 'Archived Resources', value: 0, icon: '🗄️', note: 'Loading…' },
      { label: 'Years Covered', value: 0, icon: '📅', note: 'Loading…' },
      { label: 'Categories', value: 0, icon: '🏷️', note: 'Loading…' },
      { label: 'Most Recent Year', value: '—', icon: '🕓', note: 'Loading…' },
    ]);
    statsGridEl.style.marginBottom = '24px';
    layout.contentEl.appendChild(statsGridEl);

    // ── Year pills — the primary filter, per the architecture plan §6 ──
    const yearRow = createElement('div', {
      classNames: ['vault-semester-chips'],
      attrs: { role: 'group', 'aria-label': 'Filter by archive year' },
    });
    layout.contentEl.appendChild(yearRow);

    function renderYearPills() {
      removeChildren(yearRow);
      const allChip = createElement('button', {
        classNames: state.year === '' ? ['vault-semester-chip', 'is-active'] : ['vault-semester-chip'],
        attrs: { type: 'button', 'aria-pressed': String(state.year === '') },
        text: 'All Years',
      });
      allChip.addEventListener('click', () => { state = { ...state, year: '' }; renderYearPills(); renderList(); });
      yearRow.appendChild(allChip);

      years.forEach((year) => {
        const isActive = String(state.year) === String(year);
        const chip = createElement('button', {
          classNames: isActive ? ['vault-semester-chip', 'is-active'] : ['vault-semester-chip'],
          attrs: { type: 'button', 'aria-pressed': String(isActive) },
          text: String(year),
        });
        chip.addEventListener('click', () => { state = { ...state, year: isActive ? '' : year }; renderYearPills(); renderList(); });
        yearRow.appendChild(chip);
      });
    }

    // ── Toolbar: Category (secondary filter, per §6) / Subject / File
    // Type / Sort — no search. categoryOptions is a constructor-only
    // prop (ResourceToolbar.js has no setter for it), which is exactly
    // right here since `categories` above is itself never refreshed;
    // Subject/File Type options ARE refreshed, via setFilterOptions()
    // inside loadArchived() below. ──
    const toolbar = createResourceToolbar({
      categoryOptions: categories.map((c) => ({ value: c.slug, label: c.name })),
      showSearch: false,
      onChange: (nextState) => {
        state = { ...state, category: nextState.category, subject: nextState.subject, fileType: nextState.fileType, sort: nextState.sort };
        renderList();
      },
    });
    layout.contentEl.appendChild(toolbar.el);

    const statusEl = createElement('p', {
      classNames: ['vault-status'],
      attrs: { 'aria-live': 'polite' },
    });
    layout.contentEl.appendChild(statusEl);

    const listSlot = createElement('div');
    layout.contentEl.appendChild(listSlot);

    function renderList() {
      const visible = archived.filter((resource) => {
        if (state.year !== '' && String(resource.archive_year) !== String(state.year)) return false;
        if (state.category && resource.category_slug !== state.category) return false;
        if (state.subject && resource.subject_id !== state.subject) return false;
        if (state.fileType && resource.file_type !== state.fileType) return false;
        return true;
      }).sort((a, b) => {
        switch (state.sort) {
          case 'oldest': return new Date(a.upload_date) - new Date(b.upload_date);
          case 'az': return a.title.localeCompare(b.title);
          case 'newest':
          default: return new Date(b.upload_date) - new Date(a.upload_date);
        }
      });

      removeChildren(listSlot);
      if (visible.length === 0) {
        listSlot.appendChild(createEmptyResourceState());
      } else {
        // Sprint 1 (Archive System), Phase 3: onRestore only —
        // createInertResourceList() (ResourceCategoryPage.js) never
        // gets onDelete/onArchive here, so an archived row still shows
        // no Delete or Archive button, only "Open" + "Restore".
        listSlot.appendChild(createInertResourceList(visible, undefined, { onRestore: handleRestoreResource }));
      }
      statusEl.textContent = `Showing ${visible.length} of ${archived.length} archived resource${archived.length === 1 ? '' : 's'}`;
    }

    /**
     * Fetches every archived resource fresh and rebuilds everything
     * derived from it — the stats row, the year-pill set, the
     * Subject/File Type filter options, and the list itself. Called
     * once at the bottom of mount() and again by
     * handleRestoreResource() below after a successful restore, since
     * restoring can change any of these (e.g. restoring the only
     * resource archived under 2022 should drop the "2022" pill and
     * update "Years Covered"/"Most Recent Year", not just remove that
     * one row from the list).
     */
    async function loadArchived() {
      const archivedResult = await getResources({ isArchive: true, activeOnly: true });
      if (!archivedResult.success) {
        logger.warn('[AdminArchivePage] Failed to load archived resources:', archivedResult.error);
      }
      archived = await Promise.all(
        (archivedResult.success ? archivedResult.data : []).map(async (resource) => ({
          ...resource,
          publicUrl: await getPublicUrl(ACADEMIC_RESOURCES_BUCKET, resource.storage_path),
        }))
      );

      // Shared by both the stats row directly below and the year-pill
      // filter above — computed once so "years covered" and "which
      // years get a pill" can never quietly drift apart.
      years = [...new Set(archived.map((r) => r.archive_year).filter((y) => y != null))].sort((a, b) => b - a);
      subjects = [...new Map(archived.map((r) => [r.subject_id, r.subject_name]).filter(([id]) => id)).entries()]
        .map(([value, label]) => ({ value, label }))
        .sort((a, b) => a.label.localeCompare(b.label));
      fileTypes = [...new Set(archived.map((r) => r.file_type).filter(Boolean))].sort((a, b) => a.localeCompare(b));

      // A restore can make the currently-selected year/subject/
      // file-type filter stop matching anything (e.g. restoring the
      // only resource archived under 2022, or the only PDF) — clear
      // any filter that's no longer valid rather than leaving the UI
      // stuck showing "0 of N" against a pill/option that's gone.
      // `category` is never reset this way since `categories` itself
      // is never refreshed (see above).
      if (state.year !== '' && !years.some((year) => String(year) === String(state.year))) {
        state = { ...state, year: '' };
      }
      if (state.subject && !subjects.some((s) => s.value === state.subject)) {
        state = { ...state, subject: '' };
      }
      if (state.fileType && !fileTypes.some((fileType) => fileType === state.fileType)) {
        state = { ...state, fileType: '' };
      }

      // ── Stats row — same four numbers/note convention as before,
      // just rebuilt (StatCard.js's grid has no update-in-place API)
      // and swapped in for the previous one. ──
      const statsNote = archivedResult.success ? 'Live' : "Couldn't load";
      const categoryCount = new Set(archived.map((r) => r.category_slug).filter(Boolean)).size;
      const nextStatsGridEl = createStatGrid([
        { label: 'Archived Resources', value: archived.length, icon: '🗄️', note: statsNote },
        { label: 'Years Covered', value: years.length, icon: '📅', note: statsNote },
        { label: 'Categories', value: categoryCount, icon: '🏷️', note: statsNote },
        { label: 'Most Recent Year', value: years[0] ?? '—', icon: '🕓', note: statsNote },
      ]);
      nextStatsGridEl.style.marginBottom = '24px';
      layout.contentEl.replaceChild(nextStatsGridEl, statsGridEl);
      statsGridEl = nextStatsGridEl;

      // Subject/File Type options refreshed in place; year pills and
      // the list itself re-rendered against the (possibly just-reset)
      // state above.
      toolbar.setFilterOptions({ subjects, fileTypes });
      renderYearPills();
      renderList();
    }

    /**
     * Handles a resource row's "Restore" button — Sprint 1 (Archive
     * System), Phase 3. Reuses services/storage.service.js#restoreResourceFile()
     * end to end (moves the Storage object back into that subject's
     * "current" folder and, since a resourceId is passed, flips
     * is_archive/archive_year back off on the resources row in the
     * same call) rather than duplicating any of that logic here — same
     * boundary AdminResourcesPage.js's handleDeleteResource()/
     * handleArchiveResource() keep for their own writes.
     *
     * Same guard as handleArchiveResource(): restoreResourceFile()
     * reports success as soon as the Storage move itself succeeds —
     * a failed *database* sync afterwards (resourceId given but
     * syncResourceRecord() couldn't update the row) still comes back
     * with `success: true`, just `data.dbSynced === false`. Left
     * unchecked, that would silently leave the file back in
     * "current" while the row still says archived — so this only
     * refreshes (Storage AND database both confirmed in sync) once
     * `dbSynced` is explicitly checked, giving the drift case its own
     * more urgent toast instead.
     *
     * @param {import('../../services/resource.service.js').Resource} resource
     */
    async function handleRestoreResource(resource) {
      const result = await restoreResourceFile(resource.storage_path, { resourceId: resource.id });

      if (!result.success) {
        logger.warn(`[AdminArchivePage] "Restore" failed for "${resource.title}":`, result.error);
        ensureAppShellChrome().notify(
          `Couldn't restore "${resource.title}": ${result.error || 'please try again.'}`,
          { type: 'error' }
        );
        return; // nothing moved (or the move was rolled back by moveResourceFile itself) — the list stays correct as-is
      }

      if (!result.data?.dbSynced) {
        logger.error(`[AdminArchivePage] "Restore": "${resource.title}" was moved back to Storage's current folder, but its resources row couldn't be updated to match:`, result.data?.syncError);
        ensureAppShellChrome().notify(
          `"${resource.title}" was moved back to Storage's current folder, but its record couldn't be updated. Please tell a Super Admin so it can be corrected.`,
          { type: 'error', duration: 8000 }
        );
        return; // Storage and the DB now disagree — don't refresh over that until it's fixed
      }

      logger.info(`[AdminArchivePage] Resource "${resource.title}" restored.`);
      ensureAppShellChrome().notify(`"${resource.title}" was restored.`, { type: 'info' });

      // Full refresh — stats/years/subjects/file-types/list all
      // recomputed from a fresh fetch, since a restore can change any
      // of them, not just drop one row from the list. The Resource
      // Manager's own list picks up a restored resource independently
      // the next time it's opened (buildCategoryPanel() there always
      // fetches fresh — see AdminResourcesPage.js) since these are two
      // separate page mounts with no shared in-memory state to push
      // this into directly.
      await loadArchived();
    }

    await loadArchived();
  }

  unmount() {
    this._layout?.destroy();
    this._layout = null;
  }
}

export default AdminArchivePage;
