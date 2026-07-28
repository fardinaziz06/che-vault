/**
 * pages/admin/AdminResourcesPage.js
 * ─────────────────────────────────────────────────────────────────
 * Controller for /admin/resources — the Resource Manager page.
 *
 * Milestone 3.3: the hub <-> category-detail flow, and the Upload
 * Resource dialog's lifecycle, are unchanged in shape from earlier
 * milestones — what changed is what's behind them. Every read/write
 * here is now real:
 *
 *   - Categories: services/resource.service.js#getCategories() (the
 *     six fixed, database-seeded rows — see that file's own header
 *     for why there's no create/edit/delete for categories at all).
 *   - Per-category counts: getResourceCounts(), refetched on every
 *     panel render (cheap — one lightweight query) so a just-uploaded
 *     resource's count is correct the moment you're back at the hub.
 *   - A category's resources: getResourcesByCategory(category.id),
 *     via resources_with_context (subject/semester/year names
 *     pre-joined — see that view's own comment).
 *   - The Upload Resource dialog's Academic Year -> Semester ->
 *     Subject cascade: services/academic.service.js#getFullAcademicStructure()
 *     — fetched once per page visit (mount()), not once per dialog
 *     open, since it rarely changes within a session.
 *   - A submitted upload: services/storage.service.js#uploadResourceFile()
 *     first (the actual file, into the subject's real storage path),
 *     then services/resource.service.js#createResource() (the DB
 *     row) — see handleUploadSubmit() below for what happens if the
 *     first succeeds and the second doesn't.
 *
 * models/resource.model.js's RESOURCE_CATEGORY_LIST/RESOURCE_CATEGORY_META
 * (a fixed, 7-category mock vocabulary including Archive as its own
 * category) and services/resourceManager.service.js (the mock CRUD
 * layer behind every read/write above) are both gone — see this
 * milestone's architecture plan §2.2/§6 for why the database's
 * 6-fixed-categories-plus-is_archive-flag model won, and
 * models/resource.model.js's own header for what it kept (icon/accent
 * display metadata only, now keyed by real slug).
 *
 * Route protection, sidebar, and topbar are unchanged — handled by
 * layouts/AdminLayout.js exactly as before.
 * ─────────────────────────────────────────────────────────────────
 */

import { BasePage } from '../common/BasePage.js';
import { createAdminLayout } from '../../layouts/AdminLayout.js';
import { createResourcesPage } from '../../components/dashboard/ResourcesPage.js';
import { createResourceCategoryPage } from '../../components/dashboard/ResourceCategoryPage.js';
import { createUploadResourceDialog } from '../../components/dashboard/UploadResourceDialog.js';
import { ensureAppShellChrome } from '../../components/common/AppShellChrome.js';
import { createElement, removeChildren } from '../../utils/dom.js';
import { ROUTES } from '../../config/routes.config.js';
import { ALLOWED_RESOURCE_EXTENSIONS, ACADEMIC_RESOURCES_BUCKET } from '../../config/storage.config.js';
import { getCategoryDisplayMeta } from '../../models/resource.model.js';
import {
  getCategories,
  getResourceCounts,
  getResourcesByCategory,
  createResource,
  deleteResourceCompletely,
  getFullAcademicStructure,
  uploadResourceFile,
  deleteResourceFile,
  archiveResourceFile,
  getPublicUrl,
} from '../../services/index.js';
import { logger } from '../../utils/logger.js';

/**
 * Builds the hub view: one card per real category, each with a live
 * resource count.
 *
 * @param {object[]} categories - full category rows, fetched once by mount()
 * @param {(categorySlug: string) => void} onSelectCategory
 * @param {(presetCategorySlug?: string) => void} onUpload
 * @returns {Promise<HTMLElement>}
 */
async function buildHubPanel(categories, onSelectCategory, onUpload) {
  const countsResult = await getResourceCounts();
  if (!countsResult.success) {
    logger.warn('[AdminResourcesPage] Failed to load resource counts:', countsResult.error);
  }
  const counts = countsResult.success ? countsResult.data : { byCategory: {}, archive: 0, total: 0 };

  const cardCategories = categories.map((category) => {
    const displayMeta = getCategoryDisplayMeta(category.slug);
    return {
      key: category.slug,
      label: category.name,
      count: counts.byCategory[category.id] || 0,
      icon: displayMeta.icon,
      accent: displayMeta.accent,
      description: category.description,
    };
  });

  return createResourcesPage({ categories: cardCategories, onSelectCategory, onUpload });
}

/**
 * Builds one category's detail view. Each resource's `publicUrl` is
 * resolved here (storage.service.js#getPublicUrl()) and merged onto
 * the row before it reaches ResourceCategoryPage.js, so that file
 * itself never needs to import a service — see its own header.
 *
 * @param {{ id: string, name: string, slug: string, description?: string }} category
 * @param {() => void} onBack
 * @param {(presetCategorySlug?: string) => void} onUpload
 * @param {(resource: object) => Promise<void>} [onDeleteConfirm] - forwarded to
 *   ResourceCategoryPage.js, which turns it into a per-row "Delete" button.
 * @param {(resource: object, archiveYear: number) => Promise<void>} [onArchiveConfirm] - forwarded to
 *   ResourceCategoryPage.js, which turns it into a per-row "Archive" button.
 * @returns {Promise<HTMLElement>}
 */
async function buildCategoryPanel(category, onBack, onUpload, onDeleteConfirm, onArchiveConfirm) {
  // Sprint 1 (Archive System), Phase 1 investigation: this previously
  // called getResourcesByCategory(category.id) with no options, so
  // getResources()'s `isArchive` filter (services/resource.service.js)
  // was never applied (it only runs `if (typeof isArchive ===
  // 'boolean')`) and an archived resource kept showing up here — the
  // Resource Manager must only ever show what's still active.
  const { success, data: resources, error } = await getResourcesByCategory(category.id, { isArchive: false });

  if (!success) {
    logger.warn(`[AdminResourcesPage] Failed to load "${category.name}" resources:`, error);
  }

  const resourcesWithLinks = await Promise.all(
    (resources ?? []).map(async (resource) => ({
      ...resource,
      publicUrl: await getPublicUrl(ACADEMIC_RESOURCES_BUCKET, resource.storage_path),
    }))
  );

  return createResourceCategoryPage({
    category: category.name,
    categorySlug: category.slug,
    meta: { ...getCategoryDisplayMeta(category.slug), description: category.description },
    resources: resourcesWithLinks,
    onBack,
    onUpload,
    onDeleteConfirm,
    onArchiveConfirm,
  });
}

export class AdminResourcesPage extends BasePage {
  constructor() {
    super({ title: 'Resource Manager' });
    this._layout = null;
  }

  async mount(container) {
    const layout = await createAdminLayout({
      route: ROUTES.ADMIN_RESOURCES,
      activeRouteId: 'admin-resources',
    });

    if (!layout) return; // unauthorized — already redirected to "/"
    this._layout = layout;

    removeChildren(container);
    container.appendChild(layout.el);

    const header = createElement('div', { classNames: ['admin-page-header'] });
    header.appendChild(createElement('h1', { text: 'Resource Manager' }));
    header.appendChild(createElement('p', {
      text: 'Browse resources by category, or upload a new one.',
    }));
    layout.contentEl.appendChild(header);

    // Categories (six, fixed) and the full Academic Year -> Semester ->
    // Subject tree are both fetched exactly once per page visit — the
    // hub/category-detail swap below and every dialog open reuse these
    // same two results rather than refetching. Counts and per-category
    // resource lists, which DO change (e.g. right after an upload), are
    // fetched fresh inside buildHubPanel()/buildCategoryPanel() instead.
    const [categoriesResult, structureResult] = await Promise.all([
      getCategories(),
      getFullAcademicStructure(),
    ]);
    if (!categoriesResult.success) {
      logger.warn('[AdminResourcesPage] Failed to load categories:', categoriesResult.error);
    }
    if (!structureResult.success) {
      logger.warn('[AdminResourcesPage] Failed to load the academic structure for the upload dialog:', structureResult.error);
    }
    const categories = categoriesResult.success ? categoriesResult.data : [];
    const academicStructure = structureResult.success ? structureResult.data : [];
    const categoryOptions = categories.map((c) => ({ value: c.id, label: c.name, slug: c.slug }));
    const categoryBySlug = new Map(categories.map((c) => [c.slug, c]));
    const categoryById = new Map(categories.map((c) => [c.id, c]));

    // Hub <-> category-detail, both local state inside this mount()
    // call — no routing, nothing persisted past unmount().
    let activeCategorySlug = null; // null = hub
    let activePanelEl = null;

    // renderActivePanel() awaits a service call before it can build the
    // next panel. A render "token" guards against a stale response
    // clobbering a newer one if the user clicks a second card before
    // the first click's panel finishes building.
    let renderToken = 0;

    const showHub = () => {
      activeCategorySlug = null;
      renderActivePanel();
    };

    const showCategory = (categorySlug) => {
      activeCategorySlug = categorySlug;
      renderActivePanel();
    };

    const renderActivePanel = async () => {
      const thisRender = ++renderToken;
      const activeCategory = activeCategorySlug ? categoryBySlug.get(activeCategorySlug) : null;

      const nextPanelEl = activeCategory
        ? await buildCategoryPanel(activeCategory, showHub, openUploadDialog, handleDeleteResource, handleArchiveResource)
        : await buildHubPanel(categories, showCategory, openUploadDialog);

      if (thisRender !== renderToken) return; // a newer render started meanwhile — drop this one

      if (activePanelEl && activePanelEl.isConnected) {
        layout.contentEl.replaceChild(nextPanelEl, activePanelEl);
      } else {
        layout.contentEl.appendChild(nextPanelEl);
      }
      activePanelEl = nextPanelEl;
    };

    /**
     * Opens the Upload Resource dialog. `presetCategorySlug` pre-selects
     * a category when opened from a category detail page's own "Upload
     * Resource" button (undefined when opened from the hub header, which
     * leaves the dialog's Category field on its placeholder). Appended
     * to layout.contentEl (a sibling of `header` and whichever panel is
     * active) rather than the panel itself, so the dialog survives — and
     * stays on top of — a panel swap while it's open.
     *
     * @param {string} [presetCategorySlug]
     */
    const openUploadDialog = (presetCategorySlug) => {
      const dialog = createUploadResourceDialog({
        categoryOptions,
        academicStructure,
        presetCategorySlug,
        allowedExtensions: ALLOWED_RESOURCE_EXTENSIONS,
        onSubmit: handleUploadSubmit,
      });
      layout.contentEl.appendChild(dialog);
    };

    /**
     * The dialog has already validated (title, category, subject, file
     * + supported type) and closed itself by the time this runs — see
     * UploadResourceDialog.js. Two real writes, in order: the file
     * (storage.service.js#uploadResourceFile(), into the chosen
     * subject's real storage path) and then the resources row
     * (resource.service.js#createResource()). Both failure branches now
     * surface a toast (ensureAppShellChrome().notify(), the same
     * notification channel services/router.service.js already uses) —
     * previously a console.warn only, with no on-screen sign anything
     * had gone wrong. If the first write succeeds and the second fails,
     * this also actively rolls the upload back
     * (storage.service.js#deleteResourceFile()) instead of leaving an
     * orphaned storage object with no DB row pointing at it — unlike
     * resource.service.js#deleteResourceCompletely()'s failure mode (a
     * dangling, visibly-404 row), an orphan in the other direction has
     * no self-announcing symptom for an admin to notice on their own.
     * If the rollback delete itself fails too (e.g. a dropped
     * connection), that residual orphan can't be fully ruled out from
     * the client alone — so that case gets its own, more urgent toast
     * naming the file, instead of failing the same quiet way.
     *
     * @param {{
     *   title: string, description: string, subjectId: string, categoryId: string,
     *   file: File, fileType: string, fileSize: number,
     * }} values
     */
    const handleUploadSubmit = async (values) => {
      const uploadResult = await uploadResourceFile(values.file, { subjectId: values.subjectId });
      if (!uploadResult.success) {
        logger.warn('[AdminResourcesPage] "Upload Resource": file upload failed, no resource was created:', uploadResult.error);
        ensureAppShellChrome().notify(
          `Upload failed: ${uploadResult.error || 'the file could not be uploaded.'}`,
          { type: 'error' }
        );
        return;
      }

      const createResult = await createResource({
        title: values.title,
        description: values.description || null,
        category_id: values.categoryId,
        subject_id: values.subjectId,
        storage_path: uploadResult.data.path,
        file_name: uploadResult.data.fileName,
        file_type: uploadResult.data.fileType,
        file_size: uploadResult.data.fileSize,
        uploaded_by: layout.user?.id ?? null,
      });

      if (!createResult.success) {
        logger.warn(`[AdminResourcesPage] "Upload Resource": file uploaded to "${uploadResult.data.path}" but createResource() failed — rolling the upload back:`, createResult.error);

        const rollbackResult = await deleteResourceFile(uploadResult.data.path);
        if (!rollbackResult.success) {
          logger.error(`[AdminResourcesPage] "Upload Resource": rollback ALSO failed — "${uploadResult.data.path}" may be orphaned in Storage and needs manual cleanup:`, rollbackResult.error);
          ensureAppShellChrome().notify(
            `Upload failed, and the uploaded file "${uploadResult.data.fileName}" couldn't be removed automatically. Please tell a Super Admin so it can be cleaned up from Storage.`,
            { type: 'error', duration: 8000 }
          );
        } else {
          logger.info(`[AdminResourcesPage] "Upload Resource": rollback succeeded — "${uploadResult.data.path}" removed from Storage.`);
          ensureAppShellChrome().notify(
            `Upload failed: ${createResult.error || 'the resource record could not be saved.'} The uploaded file was removed, so nothing was left behind.`,
            { type: 'error' }
          );
        }
        return;
      }

      logger.info(`[AdminResourcesPage] "Upload Resource" submitted: "${createResult.data.title}".`);

      // Jump straight to the new resource's own category so it's visible
      // immediately, whether the dialog was opened from the hub or from
      // a (possibly different) category's detail view.
      showCategory(categoryById.get(values.categoryId)?.slug ?? null);
    };

    /**
     * Handles ResourceCategoryPage.js's Delete confirmation dialog being
     * confirmed for one resource. The dialog has already closed itself
     * by the time this runs — see that file's handleDeleteClick(). Reuses
     * resource.service.js#deleteResourceCompletely() end to end rather
     * than deleting the Storage object and the DB row separately here,
     * so this page still owns no storage logic of its own — the same
     * boundary handleUploadSubmit() above keeps for uploads. That
     * service function already does the Storage-object-then-DB-row
     * delete in the safe order and stops after a Storage failure —
     * including "the file was already missing" (storage.service.js#
     * deleteResourceFile()'s own not-found check) — leaving the DB row
     * untouched either way; this handler only needs to turn its
     * success/failure into a toast and, on success, a refresh.
     *
     * @param {import('../../services/resource.service.js').Resource} resource
     */
    const handleDeleteResource = async (resource) => {
      const result = await deleteResourceCompletely(resource.id);

      if (!result.success) {
        logger.warn(`[AdminResourcesPage] "Delete Resource" failed for "${resource.title}":`, result.error);
        ensureAppShellChrome().notify(
          `Couldn't delete "${resource.title}": ${result.error || 'please try again.'}`,
          { type: 'error' }
        );
        return; // DB row untouched — the list already showing it stays correct as-is
      }

      logger.info(`[AdminResourcesPage] Resource "${resource.title}" deleted.`);
      ensureAppShellChrome().notify(`"${resource.title}" was deleted.`, { type: 'info' });

      // Re-fetches this category's resource list (drops the deleted
      // row) — the same "controller re-fetches, panel just re-renders"
      // pattern showCategory() above uses. Per-category counts on the
      // hub (buildHubPanel()'s getResourceCounts() call) are refetched
      // fresh the next time that panel renders, so they're correct the
      // moment the user goes back to it — no separate counter to update
      // here.
      await renderActivePanel();
    };

    /**
     * Handles ResourceCategoryPage.js's Archive Year prompt being
     * confirmed for one resource — Sprint 1 (Archive System), Phase 2.
     * The dialog has already closed itself and validated the year by
     * the time this runs — see ArchiveYearDialog.js. Reuses
     * services/storage.service.js#archiveResourceFile() end to end
     * (moves the Storage object into that subject's "archive" folder
     * and, since a resourceId is passed, flips is_archive/archive_year
     * on the resources row in the same call) rather than duplicating
     * any of that logic here — same boundary handleDeleteResource()
     * above and handleUploadSubmit() further up keep for their own
     * writes.
     *
     * archiveResourceFile() reports success as soon as the Storage
     * move itself succeeds — a failed *database* sync afterwards
     * (resourceId given but syncResourceRecord() couldn't update the
     * row) still comes back with `success: true`, just `data.dbSynced
     * === false` (see that function's own _maybeSyncAndReturn()
     * helper). Left unchecked, that would silently leave the file
     * sitting in Storage's archive folder while the resources row
     * still says it's active — the exact same class of Storage/DB
     * drift handleUploadSubmit() already guards against for uploads —
     * so this checks `dbSynced` explicitly and gives that case its own
     * more urgent toast instead of a routine refresh.
     *
     * @param {import('../../services/resource.service.js').Resource} resource
     * @param {number} archiveYear
     */
    const handleArchiveResource = async (resource, archiveYear) => {
      const result = await archiveResourceFile(resource.storage_path, {
        archiveYear,
        resourceId: resource.id,
      });

      if (!result.success) {
        logger.warn(`[AdminResourcesPage] "Archive Resource" failed for "${resource.title}":`, result.error);
        ensureAppShellChrome().notify(
          `Couldn't archive "${resource.title}": ${result.error || 'please try again.'}`,
          { type: 'error' }
        );
        return; // nothing moved (or the move was rolled back by moveResourceFile itself) — the list stays correct as-is
      }

      if (!result.data?.dbSynced) {
        logger.error(`[AdminResourcesPage] "Archive Resource": "${resource.title}" was moved to Storage's archive folder, but its resources row couldn't be updated to match:`, result.data?.syncError);
        ensureAppShellChrome().notify(
          `"${resource.title}" was moved to Storage's archive folder, but its record couldn't be updated. Please tell a Super Admin so it can be corrected.`,
          { type: 'error', duration: 8000 }
        );
        return; // Storage and the DB now disagree — don't refresh over that until it's fixed
      }

      logger.info(`[AdminResourcesPage] Resource "${resource.title}" archived under ${archiveYear}.`);
      ensureAppShellChrome().notify(`"${resource.title}" was archived under ${archiveYear}.`, { type: 'info' });

      // Same "controller re-fetches, panel just re-renders" pattern as
      // handleDeleteResource() above — getResourcesByCategory()'s new
      // { isArchive: false } filter (see buildCategoryPanel()) means
      // the just-archived resource naturally drops out of this list.
      await renderActivePanel();
    };

    await renderActivePanel();
  }

  unmount() {
    this._layout?.destroy();
    this._layout = null;
  }
}

export default AdminResourcesPage;
