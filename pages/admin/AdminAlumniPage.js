/**
 * pages/admin/AdminAlumniPage.js
 * ─────────────────────────────────────────────────────────────────
 * Controller for /admin/alumni — the Admin Alumni Manager (Alumni +
 * navigation update). Create, Read, Update, Delete over `alumni` via
 * services/alumni.service.js, plus the alumni photo through
 * storage.service.js#uploadAlumniPhoto().
 *
 * This is the Admin Teacher Manager's architecture applied to alumni —
 * pages/admin/AdminTeachersPage.js is its template and its header is
 * the fuller explanation of every choice repeated here:
 *   • always fetches with `activeOnly: false` so an admin can see and
 *     reactivate an inactive record (RLS returns inactive rows to
 *     admins only — migration 024);
 *   • ONE dialog (components/dashboard/AlumniFormDialog.js) for both
 *     "+ Add Alumni" and a row's "Edit"; Delete reuses the generic
 *     DeleteConfirmationDialog as-is;
 *   • the dialog only STAGES the photo; the upload, the row write and
 *     the rollback ("upload, then write the row, roll the upload back
 *     if the row write fails; on success best-effort clean up whatever
 *     the write made obsolete") all happen in this page's two onSubmit
 *     handlers, and deleting a record best-effort removes its photo.
 *
 * Authorization is NOT re-implemented here. Route protection, sidebar
 * and topbar are handled by layouts/AdminLayout.js exactly as for every
 * other admin page (config/routes.config.js#ADMIN_ALUMNI is
 * `requiresAuth: true, minRole: ROLES.ADMIN`), and the database enforces
 * it independently: only Admin/Super Admin pass the alumni_*_admin RLS
 * policies. Nobody gains a capability by being listed as an alumnus.
 * ─────────────────────────────────────────────────────────────────
 */

import { BasePage } from '../common/BasePage.js';
import { createAdminLayout } from '../../layouts/AdminLayout.js';
import { createStatGrid } from '../../components/dashboard/StatCard.js';
import { createEmptyState } from '../../components/common/EmptyState.js';
import { createAvatar } from '../../components/common/Avatar.js';
import { createAlumniFormDialog } from '../../components/dashboard/AlumniFormDialog.js';
import { createDeleteConfirmationDialog } from '../../components/dashboard/DeleteConfirmationDialog.js';
import { ensureAppShellChrome } from '../../components/common/AppShellChrome.js';
import { createElement, removeChildren } from '../../utils/dom.js';
import { ROUTES } from '../../config/routes.config.js';
import {
  getAlumni,
  createAlumni,
  updateAlumni,
  deleteAlumni,
  uploadAlumniPhoto,
  deleteFile,
  ALUMNI_PHOTOS_BUCKET,
  ALUMNI_GRADUATION_YEAR_MIN,
  ALUMNI_GRADUATION_YEAR_MAX,
} from '../../services/index.js';
import { logger } from '../../utils/logger.js';

const YEAR_RANGE = Object.freeze({ min: ALUMNI_GRADUATION_YEAR_MIN, max: ALUMNI_GRADUATION_YEAR_MAX });

/** One row in the Alumni Manager list. */
function createAlumniRow(alumni, { onEdit, onDelete }) {
  const row = createElement('div', { classNames: ['alumni-row'] });

  row.appendChild(createAvatar({ src: alumni.photo_url, name: alumni.full_name, classNames: ['alumni-row-avatar'] }));

  const info = createElement('div', { classNames: ['alumni-row-info'] });
  const nameLine = createElement('div', { classNames: ['alumni-row-name-line'] });
  nameLine.appendChild(createElement('span', { classNames: ['alumni-row-name'], text: alumni.full_name }));
  if (!alumni.is_active) {
    nameLine.appendChild(createElement('span', { classNames: ['alumni-row-inactive-badge'], text: 'Inactive' }));
  }
  info.appendChild(nameLine);

  const role = [alumni.current_position, alumni.organization].filter(Boolean).join(', ');
  const meta = [`Batch ${alumni.graduation_year}`, role].filter(Boolean).join(' · ');
  info.appendChild(createElement('div', { classNames: ['alumni-row-meta'], text: meta }));
  row.appendChild(info);

  const actions = createElement('div', { classNames: ['admin-action-group'] });
  const editBtn = createElement('button', {
    classNames: ['admin-btn', 'admin-btn--secondary', 'admin-btn--sm'],
    attrs: { type: 'button' },
    text: 'Edit',
  });
  editBtn.addEventListener('click', () => onEdit(alumni));
  const deleteBtn = createElement('button', {
    classNames: ['admin-btn', 'admin-btn--danger', 'admin-btn--sm'],
    attrs: { type: 'button' },
    text: 'Delete',
  });
  deleteBtn.addEventListener('click', () => onDelete(alumni));
  actions.appendChild(editBtn);
  actions.appendChild(deleteBtn);
  row.appendChild(actions);

  return row;
}

export class AdminAlumniPage extends BasePage {
  constructor() {
    super({ title: 'Alumni Manager' });
    this._layout = null;
  }

  async mount(container) {
    const layout = await createAdminLayout({
      route: ROUTES.ADMIN_ALUMNI,
      activeRouteId: 'admin-alumni',
      container,
    });

    // Denied: AdminLayout.js already handled it — redirected to
    // "/login" (no session) or rendered "Access Restricted" in place
    // (signed in, just not admin/super admin).
    if (!layout) return;
    this._layout = layout;

    removeChildren(container);
    container.appendChild(layout.el);

    const header = createElement('div', { classNames: ['admin-page-header'] });
    header.appendChild(createElement('h1', { text: 'Alumni Manager' }));
    header.appendChild(createElement('p', {
      text: 'Add, edit, and remove the graduates shown on the public Alumni page.',
    }));
    layout.contentEl.appendChild(header);

    let statsGridEl = createStatGrid([
      { label: 'Total Alumni', value: 0, icon: '🎓', note: 'Loading…' },
      { label: 'Active', value: 0, icon: '✅', note: 'Loading…' },
    ]);
    statsGridEl.style.marginBottom = '24px';
    layout.contentEl.appendChild(statsGridEl);

    function renderStats(alumni) {
      const active = alumni.filter((a) => a.is_active).length;
      const next = createStatGrid([
        { label: 'Total Alumni', value: alumni.length, icon: '🎓', note: 'Live' },
        { label: 'Active', value: active, icon: '✅', note: 'Live' },
      ]);
      next.style.marginBottom = '24px';
      layout.contentEl.replaceChild(next, statsGridEl);
      statsGridEl = next;
    }

    const toolbar = createElement('div', { classNames: ['admin-action-group'], attrs: { style: 'margin-bottom:16px;' } });
    const addBtn = createElement('button', {
      classNames: ['admin-btn', 'admin-btn--primary'],
      attrs: { type: 'button' },
      text: '+ Add Alumni',
    });
    toolbar.appendChild(addBtn);
    layout.contentEl.appendChild(toolbar);

    const listEl = createElement('div', { classNames: ['alumni-list'], attrs: { 'aria-live': 'polite' } });
    layout.contentEl.appendChild(listEl);

    const refresh = async () => {
      const result = await getAlumni({ activeOnly: false });
      if (!result.success) {
        logger.warn('[AdminAlumniPage] getAlumni() failed:', result.error);
      }
      const alumni = result.success ? result.data : [];
      renderStats(alumni);

      removeChildren(listEl);
      if (!alumni.length) {
        listEl.appendChild(createEmptyState({
          icon: '🎓',
          title: 'No alumni yet',
          message: 'Add the first graduate to populate the public Alumni page.',
        }));
        return;
      }
      alumni.forEach((record) => {
        listEl.appendChild(createAlumniRow(record, {
          onEdit: openEditDialog,
          onDelete: openDeleteDialog,
        }));
      });
    };

    /**
     * Uploads the staged photo (if any) and returns the payload extras,
     * or `null` after showing the error toast — the caller then keeps
     * its dialog open. `uploadedPath` is this submission's own upload,
     * needed for rollback if the row write then fails.
     */
    async function stagePhoto(photo, chrome) {
      if (photo.mode !== 'new') return { extras: {}, uploadedPath: null };
      const uploadResult = await uploadAlumniPhoto(photo.file);
      if (!uploadResult.success || !uploadResult.data) {
        logger.warn('[AdminAlumniPage] Photo upload failed:', uploadResult.error);
        chrome.notify(`Photo upload failed: ${uploadResult.error || 'Supabase is not configured.'}`, { type: 'error' });
        return null;
      }
      return { extras: { photo_path: uploadResult.data.path }, uploadedPath: uploadResult.data.path };
    }

    async function rollbackUpload(uploadedPath) {
      if (!uploadedPath) return;
      const rollback = await deleteFile(ALUMNI_PHOTOS_BUCKET, uploadedPath);
      if (!rollback.success) {
        logger.error('[AdminAlumniPage] Rollback of the uploaded photo ALSO failed — may need manual cleanup in the "alumni-photos" bucket.');
      }
    }

    function openEditDialog(record) {
      const dialog = createAlumniFormDialog({
        mode: 'edit',
        alumni: record,
        yearRange: YEAR_RANGE,
        onSubmit: async (values) => {
          const chrome = ensureAppShellChrome();
          const { photo, ...fields } = values;
          const payload = { ...fields };

          const staged = await stagePhoto(photo, chrome);
          if (!staged) return false;
          Object.assign(payload, staged.extras);
          if (photo.mode === 'removed') payload.photo_path = null;

          const previousPhotoPath = record.photo_path;
          const result = await updateAlumni(record.id, payload);
          if (!result.success) {
            logger.warn('[AdminAlumniPage] "Save Changes" failed:', result.error);
            await rollbackUpload(staged.uploadedPath);
            chrome.notify(`Couldn't save the changes: ${result.error || 'please try again.'}`, { type: 'error' });
            return false;
          }

          // Row write succeeded — best-effort cleanup of whatever it made
          // obsolete; a failure is a harmless orphaned file, not a broken
          // reference, so it is logged rather than shown as a save failure.
          if ((photo.mode === 'new' || photo.mode === 'removed') && previousPhotoPath) {
            const cleanup = await deleteFile(ALUMNI_PHOTOS_BUCKET, previousPhotoPath);
            if (!cleanup.success) {
              logger.warn(`[AdminAlumniPage] Could not clean up the replaced/removed photo "${previousPhotoPath}" (non-fatal):`, cleanup.error);
            }
          }

          logger.info(`[AdminAlumniPage] Alumni "${result.data.full_name}" updated.`);
          chrome.notify('Alumni updated.', { type: 'success' });
          refresh();
        },
      });
      document.body.appendChild(dialog);
    }

    function openDeleteDialog(record) {
      const dialog = createDeleteConfirmationDialog({
        entityLabel: 'Alumni',
        itemName: record.full_name,
        onConfirm: async () => {
          const result = await deleteAlumni(record.id);
          if (!result.success) {
            logger.warn('[AdminAlumniPage] "Delete" failed:', result.error);
            ensureAppShellChrome().notify(
              `Couldn't delete "${record.full_name}": ${result.error || 'please try again.'}`,
              { type: 'error' }
            );
            return;
          }
          // Row is gone — its photo (if any) is now unreachable, so clean
          // it up too. Best-effort: a failure is a harmless orphan, and
          // the record IS deleted either way.
          if (record.photo_path) {
            const cleanup = await deleteFile(ALUMNI_PHOTOS_BUCKET, record.photo_path);
            if (!cleanup.success) {
              logger.warn(`[AdminAlumniPage] Could not clean up "${record.full_name}"'s photo (non-fatal):`, cleanup.error);
            }
          }
          logger.info(`[AdminAlumniPage] Alumni "${record.full_name}" deleted.`);
          ensureAppShellChrome().notify('Alumni deleted.', { type: 'success' });
          refresh();
        },
      });
      document.body.appendChild(dialog);
    }

    addBtn.addEventListener('click', () => {
      const dialog = createAlumniFormDialog({
        mode: 'add',
        yearRange: YEAR_RANGE,
        onSubmit: async (values) => {
          const chrome = ensureAppShellChrome();
          const { photo, ...fields } = values;
          const payload = { ...fields };

          // photo.mode === 'removed' is a no-op for a brand-new record — there was never a photo to remove.
          const staged = await stagePhoto(photo, chrome);
          if (!staged) return false;
          Object.assign(payload, staged.extras);

          const result = await createAlumni(payload);
          if (!result.success) {
            logger.warn('[AdminAlumniPage] "Add Alumni" failed:', result.error);
            await rollbackUpload(staged.uploadedPath);
            chrome.notify(`Couldn't add the alumni record: ${result.error || 'please try again.'}`, { type: 'error' });
            return false;
          }
          logger.info(`[AdminAlumniPage] Alumni "${result.data.full_name}" created.`);
          chrome.notify('Alumni added.', { type: 'success' });
          refresh();
        },
      });
      document.body.appendChild(dialog);
    });

    await refresh();
  }

  unmount() {
    this._layout?.destroy();
    this._layout = null;
  }
}

export default AdminAlumniPage;
