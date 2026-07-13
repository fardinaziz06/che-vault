/**
 * pages/admin/AdminResourcesPage.js
 * ─────────────────────────────────────────────────────────────────
 * Controller for /admin/resources — the Resource Manager page.
 *
 * Phase 4.1 (Resource Manager Foundation): this page graduates from
 * the shared "Coming Soon" placeholder (AdminPlaceholderPage.js,
 * Phase 3.5.1) to a real, navigable Resource Manager — but this
 * phase is architecture only, mirroring how AdminAcademicPage.js
 * started UI-only before any CRUD existed. No uploads, no preview,
 * no download, no auth changes, no search, no filtering, no backend,
 * no database, no cloud storage. Concretely:
 *
 *   - Resources are organized Academic Year -> Semester -> Subject ->
 *     Category, per models/resource.model.js. Only the Category level
 *     has UI in this phase — the year/semester/subject levels are
 *     fields on the Resource model already, ready for a future
 *     milestone to add real drill-down navigation the same way
 *     AdminAcademicPage.js's own Years/Semesters/Subjects tabs did.
 *   - Data comes from services/resourceManager.service.js — a mock,
 *     in-memory CRUD layer, not services/resource.service.js (a
 *     different, already-completed module from an earlier milestone;
 *     see that service's own header comment, and
 *     services/index.js#resourceManager, for the full "why two
 *     services" rationale).
 *   - This page owns exactly two local view-states, swapped the same
 *     way AdminAcademicPage.js swaps its three section tabs: local
 *     state inside mount(), nothing persisted past unmount(), no
 *     routing involved.
 *       1. Hub (default) — components/dashboard/ResourcesPage.js
 *          renders one placeholder resource card per fixed category,
 *          each showing a live (mock) resource count.
 *       2. Category detail — components/dashboard/
 *          ResourceCategoryPage.js renders that category's resources,
 *          which today is always empty (nothing can be uploaded yet),
 *          so it always shows components/dashboard/
 *          EmptyResourceState.js's "No resources available."
 *
 * Route protection, sidebar, and topbar are unchanged — handled by
 * layouts/AdminLayout.js exactly as before. The sidebar's "Resource
 * Manager" entry (components/dashboard/Sidebar.js) already pointed
 * here since Phase 3.5.1; nothing about navigation needed to change.
 *
 * Phase 4.2 (Resource Upload System): uploads are real now — using
 * ONLY mock/local data, still no backend, no cloud storage, no
 * Supabase. This page is the only new thing that talks to the
 * dialog and the service; components/dashboard/UploadResourceDialog.js
 * itself stays content-agnostic (see that file's own header), and
 * components/dashboard/ResourcesPage.js / ResourceCategoryPage.js
 * only gained a button + an `onUpload` callback prop each — neither
 * imports the dialog or the service.
 *
 *   - "Upload Resource" (hub header, and again per-category in the
 *     detail header) opens UploadResourceDialog.js via openUploadDialog()
 *     below. Academic Year / Semester options passed into it come from
 *     config/academic.config.js's ACADEMIC_STRUCTURE (static, no
 *     network call); Category options come from
 *     models/resource.model.js's RESOURCE_CATEGORY_LIST, already
 *     imported here for the hub counts.
 *   - The dialog validates client-side and only calls back
 *     (handleUploadSubmit() below) once every field is valid, so this
 *     page can call resourceManager.createResource() directly with the
 *     collected values — see that service's own header for why it's a
 *     separate mock layer from resource.service.js.
 *   - On a successful create, this page calls the existing showCategory()
 *     (unchanged from Phase 4.1) for the new resource's own category, so
 *     it's visible immediately — reusing renderActivePanel() means the
 *     hub's live counts and the category list both already know how to
 *     pick up the new (mock, in-memory) resource with no extra plumbing.
 * ─────────────────────────────────────────────────────────────────
 */

import { BasePage } from '../common/BasePage.js';
import { createAdminLayout } from '../../layouts/AdminLayout.js';
import { createResourcesPage } from '../../components/dashboard/ResourcesPage.js';
import { createResourceCategoryPage } from '../../components/dashboard/ResourceCategoryPage.js';
import { createUploadResourceDialog } from '../../components/dashboard/UploadResourceDialog.js';
import { createElement, removeChildren } from '../../utils/dom.js';
import { ROUTES } from '../../config/routes.config.js';
import { ACADEMIC_STRUCTURE } from '../../config/academic.config.js';
import { RESOURCE_CATEGORY_LIST, RESOURCE_CATEGORY_META } from '../../models/resource.model.js';
import { resourceManager } from '../../services/index.js';
import { logger } from '../../utils/logger.js';

/**
 * Builds the hub view: one card per category, each with a live (mock)
 * resource count. A single getResources() call (no filter) fetches
 * everything once; counts are then derived client-side per category
 * rather than issuing 7 separate service calls.
 *
 * @param {(category: string) => void} onSelectCategory
 * @param {() => void} onUpload
 * @returns {Promise<HTMLElement>}
 */
async function buildHubPanel(onSelectCategory, onUpload) {
  const { data: allResources } = await resourceManager.getResources();

  const countsByCategory = RESOURCE_CATEGORY_LIST.reduce((acc, category) => {
    acc[category] = allResources.filter((r) => r.category === category).length;
    return acc;
  }, {});

  const categories = RESOURCE_CATEGORY_LIST.map((category) => ({
    key: category,
    label: category,
    count: countsByCategory[category] || 0,
    ...RESOURCE_CATEGORY_META[category],
  }));

  return createResourcesPage({ categories, onSelectCategory, onUpload });
}

/**
 * Builds one category's detail view.
 *
 * @param {string} category
 * @param {() => void} onBack
 * @param {(category: string) => void} onUpload
 * @returns {Promise<HTMLElement>}
 */
async function buildCategoryPanel(category, onBack, onUpload) {
  const { data: resources, error } = await resourceManager.getResources({ category });

  if (error) {
    logger.warn(`[AdminResourcesPage] Failed to load "${category}" resources:`, error);
  }

  return createResourceCategoryPage({
    category,
    meta: RESOURCE_CATEGORY_META[category],
    resources: resources || [],
    onBack,
    onUpload,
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
      text: 'Browse resources by category, or upload a new one. Previews and downloads arrive in a future milestone.',
    }));
    layout.contentEl.appendChild(header);

    // Phase 4.1: hub <-> category-detail, both local state inside this
    // mount() call — no routing, nothing persisted past unmount(), same
    // pattern as AdminAcademicPage.js's own section-tab switching.
    let activeCategory = null; // null = hub
    let activePanelEl = null;

    // renderActivePanel() awaits resourceManager.getResources() before it
    // can build the next panel. A render "token" guards against a stale
    // response clobbering a newer one if the user clicks a second card
    // before the first click's panel finishes building.
    let renderToken = 0;

    const showHub = () => {
      activeCategory = null;
      renderActivePanel();
    };

    const showCategory = (category) => {
      activeCategory = category;
      renderActivePanel();
    };

    const renderActivePanel = async () => {
      const thisRender = ++renderToken;

      const nextPanelEl = activeCategory
        ? await buildCategoryPanel(activeCategory, showHub, openUploadDialog)
        : await buildHubPanel(showCategory, openUploadDialog);

      if (thisRender !== renderToken) return; // a newer render started meanwhile — drop this one

      if (activePanelEl && activePanelEl.isConnected) {
        layout.contentEl.replaceChild(nextPanelEl, activePanelEl);
      } else {
        layout.contentEl.appendChild(nextPanelEl);
      }
      activePanelEl = nextPanelEl;
    };

    // Phase 4.2: static option lists for the dialog's Academic Year /
    // Semester dropdowns — plain label arrays derived once from
    // config/academic.config.js's ACADEMIC_STRUCTURE (no network call,
    // same static data AdminAcademicPage.js already renders its own
    // Academic Years table from). Category options reuse
    // RESOURCE_CATEGORY_LIST, already imported above for the hub counts.
    const academicYearOptions = ACADEMIC_STRUCTURE.years.map((year) => year.label);
    const semesterOptions = ACADEMIC_STRUCTURE.getAllSemesters().map((semester) => semester.label);

    /**
     * Opens the Upload Resource dialog. `presetCategory` pre-selects a
     * category when opened from a category detail page's own "Upload
     * Resource" button (undefined when opened from the hub header,
     * which leaves the dialog's Category field on its placeholder).
     * Appended to layout.contentEl (a sibling of `header` and whichever
     * panel is active) rather than the panel itself, so the dialog
     * survives — and stays on top of — a panel swap while it's open.
     *
     * @param {string} [presetCategory]
     */
    const openUploadDialog = (presetCategory) => {
      const dialog = createUploadResourceDialog({
        categoryOptions: RESOURCE_CATEGORY_LIST,
        academicYearOptions,
        semesterOptions,
        presetCategory,
        onSubmit: handleUploadSubmit,
      });
      layout.contentEl.appendChild(dialog);
    };

    /**
     * The dialog has already validated (title, category, subject, file
     * + supported type) and closed itself by the time this runs — see
     * UploadResourceDialog.js. `academicYear` / `semester` / `subject`
     * are stored as their plain display labels (e.g. 'Year 2', '3rd
     * Semester', 'Fluid Mechanics') rather than synthetic ids: this
     * mock phase has no real Academic Year/Semester/Subject records to
     * reference an id against yet (see models/resource.model.js's
     * academicYearId/semesterId/subjectId — "Parent ... id", ready for
     * a future milestone once those are real, id-bearing entities), and
     * nothing in this phase's UI reads these three fields back out
     * except ResourceCategoryPage.js's own display-only meta line.
     *
     * @param {{
     *   title: string, description: string, academicYear: string,
     *   semester: string, subject: string, category: string,
     *   file: File, fileType: string, fileSize: number,
     * }} values
     */
    const handleUploadSubmit = async (values) => {
      const uploadedBy = layout.user?.user_metadata?.full_name || layout.user?.email || null;

      const { success, data, error } = await resourceManager.createResource({
        title: values.title,
        description: values.description,
        category: values.category,
        academicYearId: values.academicYear,
        semesterId: values.semester,
        subjectId: values.subject,
        fileType: values.fileType,
        fileSize: values.fileSize,
        uploadedBy,
      });

      if (!success) {
        // The dialog already validates title/category client-side the
        // same way resourceManager.createResource() does server-side
        // (mock-server-side, i.e. in this same file's service layer),
        // so reaching this branch would mean the two disagree — log it
        // rather than silently losing the submission.
        logger.warn('[AdminResourcesPage] "Upload Resource" submit was rejected by resourceManager.createResource() despite passing dialog validation:', error);
        return;
      }

      logger.info(`[AdminResourcesPage] "Upload Resource" submitted — stored (mock, in-memory): "${data.title}" (${data.category}).`);

      // Jump straight to the new resource's own category so it's
      // visible immediately, whether the dialog was opened from the
      // hub or from a (possibly different) category's detail view —
      // reuses the same showCategory() / renderActivePanel() Phase 4.1
      // already has, so the hub's counts and the category list both
      // pick up the new resource with no extra plumbing.
      showCategory(data.category);
    };

    await renderActivePanel();
  }

  unmount() {
    this._layout?.destroy();
    this._layout = null;
  }
}

export default AdminResourcesPage;
