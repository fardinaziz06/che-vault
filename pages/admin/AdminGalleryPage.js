/**
 * pages/admin/AdminGalleryPage.js
 * ─────────────────────────────────────────────────────────────────
 * Controller for /admin/gallery — the Gallery Manager page (Sprint 3
 * Phase 3A — Admin Gallery Memory Management).
 *
 * Same hub <-> detail-view shape as pages/admin/AdminResourcesPage.js
 * (the primary architectural precedent this phase's brief names
 * directly): `activeMemoryId` is local page state (null = hub), a
 * render "token" guards a stale async panel build from clobbering a
 * newer one, and every write re-fetches via renderActivePanel() rather
 * than patching the DOM in place — the same "controller re-fetches,
 * panel just re-renders" pattern that file already uses for its own
 * hub/category swap. Unlike that page, there is no third, page-level
 * dependency fetch (its own Promise.all([getCategories(),
 * getFullAcademicStructure()]) at the top of mount()): Add/Edit Memory
 * need nothing beyond the memory's own title, so renderActivePanel()
 * is this controller's only fetch trigger.
 *
 * Every write below (create/rename/delete) is a real
 * services/gallery.service.js call, with the same failure handling
 * every other Admin Console controller uses — a caught failure logs a
 * warning and surfaces ensureAppShellChrome().notify({type:'error'}),
 * exactly AdminResourcesPage.js's/SubjectsPanel.js's own writes do —
 * so a failed write is never silent.
 *
 * Delete is only ever reachable from the hub (GalleryMemoriesPage.js's
 * own row actions — see that file's header for why Edit Title lives
 * one level in instead), so handleDeleteMemory() below re-renders
 * without an explicit showHub() call, the same shape
 * AdminResourcesPage.js#handleDeleteResource() uses for the same
 * reason.
 *
 * Route protection, sidebar, and topbar are unchanged — handled by
 * layouts/AdminLayout.js exactly as every other admin page (minRole:
 * ROLES.ADMIN, config/routes.config.js#ROUTES.ADMIN_GALLERY).
 *
 * Sprint 3 Phase 3B (Media Uploads + External Links) adds three more
 * writes — handleAddImageSubmit/handleAddVideoSubmit/
 * handleAddLinkSubmit below, calling services/gallery.service.js#
 * addGalleryImage()/addGalleryVideo()/addGalleryLink() — and extends
 * buildDetailPanel() to resolve each media item's Storage path into a
 * real public URL via withResolvedMediaUrl(), a deliberate duplicate
 * of pages/gallery/GalleryPage.js's own function of the same name
 * (same "resolve at the page level" split that file's header already
 * documents, and the same "each feature keeps its own copy" precedent
 * this codebase uses throughout rather than one page importing
 * directly from another). The two upload handlers are awaited by
 * UploadGalleryMediaDialog.js itself and return a boolean the dialog
 * uses to decide whether to close — see that file's header for why
 * that one dialog (uniquely) isn't fire-and-forget like every other
 * write in this file, including this phase's own handleAddLinkSubmit.
 *
 * Sprint 3 Phase 3C (Media Deletion, Storage Cleanup & UI Polish) adds
 * the two write handlers a Gallery Manager needs to remove media:
 * handleDeleteMediaItem() (one item, calling
 * services/gallery.service.js#deleteGalleryMedia()) and
 * handleClearAllMedia() (every item in one memory, calling that same
 * file's clearMemoryMedia()) — both threaded down into
 * buildDetailPanel() -> createGalleryMemoryDetailPage() as
 * onDeleteMediaConfirm/onClearAllMediaConfirm, the same "controller
 * owns the service call + toast + refresh, component owns opening the
 * confirmation dialog" split every other write in this file already
 * keeps with its own component. Same awaited-boolean convention as
 * handleAddImageSubmit()/handleAddVideoSubmit() above: `false` leaves
 * the calling control's local busy state to reset itself; `true`
 * means a renderActivePanel() refresh is already on its way, so it
 * doesn't need to. deleteMemory() (still handleDeleteMemory() below,
 * unchanged) now performs its own Storage cleanup ahead of the row
 * delete internally — see that service function's own doc comment —
 * so this page's existing failure handling there already covers the
 * new failure mode for free.
 * ─────────────────────────────────────────────────────────────────
 */

import { BasePage } from '../common/BasePage.js';
import { createAdminLayout } from '../../layouts/AdminLayout.js';
import { createGalleryMemoriesPage } from '../../components/dashboard/GalleryMemoriesPage.js';
import { createGalleryMemoryDetailPage } from '../../components/dashboard/GalleryMemoryDetailPage.js';
import { ensureAppShellChrome } from '../../components/common/AppShellChrome.js';
import { createElement, removeChildren } from '../../utils/dom.js';
import { ROUTES } from '../../config/routes.config.js';
import { STORAGE_BUCKETS } from '../../config/supabase.config.js';
import {
  getMemories,
  getMemoryById,
  createMemory,
  updateMemoryTitle,
  deleteMemory,
  addGalleryImage,
  addGalleryVideo,
  addGalleryLink,
  deleteGalleryMedia,
  clearMemoryMedia,
  getPublicUrl,
} from '../../services/index.js';
import { logger } from '../../utils/logger.js';

/**
 * Resolves one media item's Storage path (image/video) into a real
 * public URL, or passes a link's own external URL through unchanged —
 * see gallery.service.js's header for why `url` means different
 * things per media_type. Identical to pages/gallery/GalleryPage.js's
 * own withResolvedMediaUrl() — duplicated rather than imported, same
 * reasoning as this file's header.
 * @param {object} item - one entry from getMemoryById()'s `media` array
 */
async function withResolvedMediaUrl(item) {
  if (item.media_type === 'link') return { ...item, resolvedUrl: item.url };
  return { ...item, resolvedUrl: await getPublicUrl(STORAGE_BUCKETS.GALLERY, item.url) };
}

/**
 * Builds the hub view: every memory, refetched fresh on each call —
 * see this file's header for why (same "cheap, refetch every render"
 * precedent AdminResourcesPage.js#buildHubPanel()'s own
 * getResourceCounts() call already sets, and AdminUsersPage.js's own
 * "a small dataset by definition" reasoning: one department's gallery,
 * not a public directory).
 *
 * @param {(memory: object) => void} onManage
 * @param {(values: {title: string}) => Promise<void>} onAddMemorySubmit
 * @param {(memory: object) => Promise<void>} onDeleteConfirm
 * @param {() => void} onRetry
 * @returns {Promise<HTMLElement>}
 */
async function buildHubPanel(onManage, onAddMemorySubmit, onDeleteConfirm, onRetry) {
  const result = await getMemories();
  if (!result.success) {
    logger.warn('[AdminGalleryPage] Failed to load memories:', result.error);
  }

  return createGalleryMemoriesPage({
    memories: result.success ? result.data : [],
    loadFailed: !result.success,
    loadError: result.error,
    onManage,
    onAddMemorySubmit,
    onDeleteConfirm,
    onRetry,
  });
}

/**
 * Builds one memory's detail view via a fresh getMemoryById() call —
 * same "always fetch fresh on entry" precedent
 * AdminResourcesPage.js#buildCategoryPanel() uses (so a just-edited
 * title, or a just-added image/video/link, is correct the moment this
 * re-renders). Each media item's Storage path is resolved into a real
 * public URL via withResolvedMediaUrl() above before handing off to
 * createGalleryMemoryDetailPage() — that component expects
 * `resolvedUrl` already set, the same contract
 * components/gallery/GalleryMediaGrid.js's own callers already honor.
 *
 * @param {string} memoryId
 * @param {() => void} onBack
 * @param {(updatedMemory: {id: string, title: string}) => Promise<void>} onEditTitleSubmit
 * @param {(memoryId: string, file: File) => Promise<boolean>} onAddImageSubmit
 * @param {(memoryId: string, file: File) => Promise<boolean>} onAddVideoSubmit
 * @param {(memoryId: string, url: string) => Promise<void>} onAddLinkSubmit
 * @param {(item: {id: string, media_type: string, url: string}) => Promise<boolean>} onDeleteMediaConfirm
 * @param {(memoryId: string) => Promise<boolean>} onClearAllMediaConfirm
 * @returns {Promise<HTMLElement>}
 */
async function buildDetailPanel(
  memoryId,
  onBack,
  onEditTitleSubmit,
  onAddImageSubmit,
  onAddVideoSubmit,
  onAddLinkSubmit,
  onDeleteMediaConfirm,
  onClearAllMediaConfirm
) {
  const result = await getMemoryById(memoryId);
  if (!result.success) {
    logger.warn(`[AdminGalleryPage] Failed to load memory "${memoryId}":`, result.error);
  }

  const memory = result.success
    ? { ...result.data, media: await Promise.all((result.data.media || []).map(withResolvedMediaUrl)) }
    : null;

  return createGalleryMemoryDetailPage({
    memory,
    loadFailed: !result.success,
    loadError: result.error,
    onBack,
    onEditTitleSubmit,
    onAddImageSubmit,
    onAddVideoSubmit,
    onAddLinkSubmit,
    onDeleteMediaConfirm,
    onClearAllMediaConfirm,
  });
}

export class AdminGalleryPage extends BasePage {
  constructor() {
    super({ title: 'Gallery Manager' });
    this._layout = null;
  }

  async mount(container) {
    const layout = await createAdminLayout({
      route: ROUTES.ADMIN_GALLERY,
      activeRouteId: 'admin-gallery',
      container,
    });

    // Denied: AdminLayout.js already handled it — redirected to
    // "/login" (no session) or rendered "Access Restricted" in
    // place inside `container` (signed in, just not admin/super
    // admin) — see createAdminLayout()'s own header.
    if (!layout) return;
    this._layout = layout;

    removeChildren(container);
    container.appendChild(layout.el);

    const header = createElement('div', { classNames: ['admin-page-header'] });
    header.appendChild(createElement('h1', { text: 'Gallery Manager' }));
    header.appendChild(createElement('p', {
      text: 'Create and manage Department Gallery memories.',
    }));
    layout.contentEl.appendChild(header);

    // Hub <-> memory-detail, both local state inside this mount() call
    // — no routing, nothing persisted past unmount(). Mirrors
    // AdminResourcesPage.js's own activeCategorySlug/activePanelEl/
    // renderToken trio exactly — see this file's header.
    let activeMemoryId = null; // null = hub
    let activePanelEl = null;
    let renderToken = 0;

    const showHub = () => {
      activeMemoryId = null;
      renderActivePanel();
    };

    const showDetail = (memoryId) => {
      activeMemoryId = memoryId;
      renderActivePanel();
    };

    const renderActivePanel = async () => {
      const thisRender = ++renderToken;

      const nextPanelEl = activeMemoryId
        ? await buildDetailPanel(
          activeMemoryId,
          showHub,
          handleEditTitleSubmit,
          handleAddImageSubmit,
          handleAddVideoSubmit,
          handleAddLinkSubmit,
          handleDeleteMediaItem,
          handleClearAllMedia
        )
        : await buildHubPanel(
          (memory) => showDetail(memory.id),
          handleAddMemorySubmit,
          handleDeleteMemory,
          renderActivePanel,
        );

      if (thisRender !== renderToken) return; // a newer render started meanwhile — drop this one

      if (activePanelEl && activePanelEl.isConnected) {
        layout.contentEl.replaceChild(nextPanelEl, activePanelEl);
      } else {
        layout.contentEl.appendChild(nextPanelEl);
      }
      activePanelEl = nextPanelEl;
    };

    /**
     * GalleryMemoriesPage.js's Add Memory dialog has already validated
     * (non-blank title) and closed itself by the time this runs — see
     * AddMemoryDialog.js. On success this stays on the hub and simply
     * refreshes it (the feature spec's own Create Memory flow: "close
     * dialog, show success notification, refresh memory list" — no
     * jump into the new memory's own detail view, unlike
     * AdminResourcesPage.js#handleUploadSubmit()'s "jump to the new
     * resource's own category").
     *
     * @param {{ title: string }} values
     */
    async function handleAddMemorySubmit(values) {
      const result = await createMemory(values.title);

      if (!result.success) {
        logger.warn('[AdminGalleryPage] "Add Memory" failed:', result.error);
        ensureAppShellChrome().notify(
          `Couldn't create the memory: ${result.error || 'please try again.'}`,
          { type: 'error' }
        );
        return;
      }

      logger.info(`[AdminGalleryPage] Memory "${result.data.title}" created.`);
      ensureAppShellChrome().notify(`"${result.data.title}" was created.`, { type: 'info' });

      await renderActivePanel(); // still the hub — refreshed with the new memory
    }

    /**
     * GalleryMemoryDetailPage.js's Edit Title dialog has already
     * validated and closed itself by the time this runs — see
     * EditMemoryTitleDialog.js. `activeMemoryId` doesn't change (still
     * the same memory), so this just re-renders the detail view with
     * the fresh title via a real getMemoryById() call — same
     * "controller re-fetches, panel just re-renders" pattern every
     * write in this file uses.
     *
     * @param {{ id: string, title: string }} values
     */
    async function handleEditTitleSubmit(values) {
      const result = await updateMemoryTitle(values.id, values.title);

      if (!result.success) {
        logger.warn(`[AdminGalleryPage] "Edit Title" failed for "${values.id}":`, result.error);
        ensureAppShellChrome().notify(
          `Couldn't save the title: ${result.error || 'please try again.'}`,
          { type: 'error' }
        );
        return;
      }

      logger.info(`[AdminGalleryPage] Memory "${values.id}" renamed to "${result.data.title}".`);
      ensureAppShellChrome().notify('Title updated.', { type: 'info' });

      await renderActivePanel(); // still this memory's detail view — refreshed with the new title
    }

    /**
     * UploadGalleryMediaDialog.js AWAITS this and uses the resolved
     * boolean to decide whether to close itself — see that file's
     * header for why this one (uniquely in this file, alongside
     * handleAddVideoSubmit below) isn't fire-and-forget. Only an
     * explicit `false` keeps the dialog open; a thrown/rejected
     * promise is not expected here since addGalleryImage() always
     * resolves to a ServiceResponse rather than throwing.
     *
     * @param {string} memoryId
     * @param {File} file
     * @returns {Promise<boolean>}
     */
    async function handleAddImageSubmit(memoryId, file) {
      const result = await addGalleryImage(memoryId, file);

      if (!result.success) {
        logger.warn(`[AdminGalleryPage] "Upload Images" failed for memory "${memoryId}":`, result.error);
        ensureAppShellChrome().notify(
          `Couldn't upload the image: ${result.error || 'please try again.'}`,
          { type: 'error' }
        );
        return false; // keep the dialog open — the admin can retry or pick a different file
      }

      logger.info(`[AdminGalleryPage] Image added to memory "${memoryId}".`);
      ensureAppShellChrome().notify('Image added.', { type: 'info' });

      await renderActivePanel(); // still this memory's detail view — refreshed with the new image
      return true;
    }

    /**
     * Same shape as handleAddImageSubmit() above, mediaType 'video'.
     *
     * @param {string} memoryId
     * @param {File} file
     * @returns {Promise<boolean>}
     */
    async function handleAddVideoSubmit(memoryId, file) {
      const result = await addGalleryVideo(memoryId, file);

      if (!result.success) {
        logger.warn(`[AdminGalleryPage] "Upload Videos" failed for memory "${memoryId}":`, result.error);
        ensureAppShellChrome().notify(
          `Couldn't upload the video: ${result.error || 'please try again.'}`,
          { type: 'error' }
        );
        return false;
      }

      logger.info(`[AdminGalleryPage] Video added to memory "${memoryId}".`);
      ensureAppShellChrome().notify('Video added.', { type: 'info' });

      await renderActivePanel();
      return true;
    }

    /**
     * AddGalleryLinkDialog.js has already validated and closed itself
     * by the time this runs — see that file's header. Fire-and-forget,
     * the same shape as handleEditTitleSubmit() above (unlike the two
     * upload handlers above it, there's no in-flight busy state for a
     * dialog to wait on here).
     *
     * @param {string} memoryId
     * @param {string} url
     */
    async function handleAddLinkSubmit(memoryId, url) {
      const result = await addGalleryLink(memoryId, url);

      if (!result.success) {
        logger.warn(`[AdminGalleryPage] "Add Link" failed for memory "${memoryId}":`, result.error);
        ensureAppShellChrome().notify(
          `Couldn't add the link: ${result.error || 'please try again.'}`,
          { type: 'error' }
        );
        return; // detail view untouched — existing media stays visible, same as this feature's own brief asks
      }

      logger.info(`[AdminGalleryPage] Link added to memory "${memoryId}".`);
      ensureAppShellChrome().notify('Link added.', { type: 'info' });

      await renderActivePanel(); // still this memory's detail view — refreshed with the new link
    }

    /**
     * Wired to GalleryMemoryDetailPage.js's onDeleteMediaConfirm — that
     * file's own DeleteConfirmationDialog.js has already been confirmed
     * and closed by the time this runs (see its header). Reuses
     * services/gallery.service.js#deleteGalleryMedia() end to end, the
     * same service-call-then-toast-then-refresh shape every other write
     * in this file already uses. Same awaited-boolean convention as
     * handleAddImageSubmit()/handleAddVideoSubmit() above: the boolean
     * this resolves to decides whether the tile's own Delete button
     * resets its local busy state (`false`) or leaves it, since a full
     * panel refresh is already coming (`true`).
     *
     * @param {{id: string, media_type: string, url: string}} item
     * @returns {Promise<boolean>}
     */
    async function handleDeleteMediaItem(item) {
      const result = await deleteGalleryMedia(item.id);

      if (!result.success) {
        logger.warn(`[AdminGalleryPage] "Delete Media" failed for "${item.id}":`, result.error);
        ensureAppShellChrome().notify(
          `Couldn't delete this item: ${result.error || 'please try again.'}`,
          { type: 'error' }
        );
        return false; // row untouched — the grid already showing it stays correct as-is
      }

      logger.info(`[AdminGalleryPage] Media "${item.id}" deleted.`);
      ensureAppShellChrome().notify('Media deleted.', { type: 'info' });

      await renderActivePanel(); // still this memory's detail view — refreshed without the deleted item
      return true;
    }

    /**
     * Wired to GalleryMemoryDetailPage.js's onClearAllMediaConfirm —
     * same awaited-boolean shape as handleDeleteMediaItem() above, just
     * for services/gallery.service.js#clearMemoryMedia(). That function
     * is itself best-effort (see its own doc comment) and always
     * resolves `success: true` with a { deleted, failed, total }
     * breakdown rather than failing outright over a partial Storage
     * failure — this handler is what turns that breakdown into the
     * right toast: a plain success when nothing failed, and a longer,
     * more urgent one that still names the failure count when something
     * didn't clear (this feature's own brief: "If some Storage objects
     * fail to delete, do not pretend everything succeeded"). Refreshes
     * either way once the call itself succeeds — a partial clear still
     * needs its surviving items reflected, same as a full one.
     *
     * @param {string} memoryId
     * @returns {Promise<boolean>}
     */
    async function handleClearAllMedia(memoryId) {
      const result = await clearMemoryMedia(memoryId);

      if (!result.success) {
        logger.warn(`[AdminGalleryPage] "Clear All Media" failed for memory "${memoryId}":`, result.error);
        ensureAppShellChrome().notify(
          `Couldn't clear media: ${result.error || 'please try again.'}`,
          { type: 'error' }
        );
        return false;
      }

      const { deleted, failed, total } = result.data;
      logger.info(`[AdminGalleryPage] "Clear All Media" for memory "${memoryId}": ${deleted}/${total} removed, ${failed} failed.`);

      if (failed > 0) {
        ensureAppShellChrome().notify(
          `Cleared ${deleted} of ${total} item${total === 1 ? '' : 's'} — ${failed} couldn't be removed from storage and ${failed === 1 ? 'was' : 'were'} kept. Please try again.`,
          { type: 'error', duration: 8000 }
        );
      } else {
        ensureAppShellChrome().notify(
          deleted > 0 ? 'All media was cleared.' : 'This memory had no media to clear.',
          { type: 'info' }
        );
      }

      await renderActivePanel(); // refreshed either way — a partial clear still needs its surviving items reflected
      return true;
    }

    /**
     * GalleryMemoriesPage.js's Delete confirmation dialog has already
     * closed itself by the time this runs — see
     * DeleteConfirmationDialog.js. Reuses
     * services/gallery.service.js#deleteMemory() end to end, which as
     * of Sprint 3 Phase 3C also performs its own Storage cleanup ahead
     * of the row delete — see that function's own doc comment — so the
     * failure branch below already covers "some file couldn't be
     * removed from storage" for free, the same as every pre-existing
     * failure this handler already handled. Delete is only ever
     * reachable from the hub (see this file's header), so — same as
     * AdminResourcesPage.js#handleDeleteResource() — this re-renders in
     * place rather than calling showHub() explicitly.
     *
     * @param {{ id: string, title: string }} memory
     */
    async function handleDeleteMemory(memory) {
      const result = await deleteMemory(memory.id);

      if (!result.success) {
        logger.warn(`[AdminGalleryPage] "Delete Memory" failed for "${memory.title}":`, result.error);
        ensureAppShellChrome().notify(
          `Couldn't delete "${memory.title}": ${result.error || 'please try again.'}`,
          { type: 'error' }
        );
        return; // DB row untouched — the list already showing it stays correct as-is
      }

      logger.info(`[AdminGalleryPage] Memory "${memory.title}" deleted.`);
      ensureAppShellChrome().notify(`"${memory.title}" was deleted.`, { type: 'info' });

      await renderActivePanel(); // re-fetches the hub — the deleted memory drops out on its own
    }

    await renderActivePanel();
  }

  unmount() {
    this._layout?.destroy();
    this._layout = null;
  }
}

export default AdminGalleryPage;
