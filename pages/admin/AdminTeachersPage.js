/**
 * pages/admin/AdminTeachersPage.js
 * ─────────────────────────────────────────────────────────────────
 * Controller for /admin/teachers — the Admin Teacher Manager (UI
 * Polish phase, spec §12). Create, Read, Update, Delete over
 * department_teachers via services/teachers.service.js — nothing
 * else (no search/filter; a department's teacher list is short
 * enough that spec §12 doesn't ask for one, matching pages/teachers/
 * TeachersPage.js's own public-side scope).
 *
 * Always fetches with `activeOnly: false` (teachers.service.js#
 * getTeachers()'s own default is `true`, for the public directory) —
 * same override reasoning as pages/admin/AdminStudentsPage.js's own
 * header gives for students.service.js#getStudents(): an Admin needs
 * to see and reactivate an inactive teacher, not just active ones.
 *
 * One dialog file (components/dashboard/TeacherFormDialog.js) handles
 * both "+ Add Teacher" and a row's "Edit" via a `mode` prop; Delete
 * reuses the existing generic components/dashboard/
 * DeleteConfirmationDialog.js as-is. Styled with the shared
 * `.admin-btn` / `.admin-action-group` classes (styles/pages/
 * admin.css, spec §11).
 *
 * FINAL PRE-LAUNCH FIX — Teacher Photo Upload (database/migrations/
 * 018_student_and_teacher_photo_uploads.sql): TeacherFormDialog.js's
 * photo field only stages a File/removal in memory (see that file's
 * own header) — the actual storage.service.js#uploadTeacherPhoto()
 * call, the create/update write, and rollback/cleanup all happen in
 * this page's two onSubmit handlers below, the exact "upload, then
 * write the row, roll back the upload if the row write fails; on
 * success, best-effort clean up whatever the row write just made
 * obsolete" shape pages/admin/AdminSettingsPage.js's Branding save
 * already uses — see that page's own handleSave() if you need the
 * fuller version of this same reasoning. Deleting a teacher also
 * best-effort cleans up their photo (openDeleteDialog below) — the
 * one thing that changes about deleteTeacher() itself: it's still a
 * plain row delete (teachers.service.js's own doc comment), but a row
 * can now leave an orphaned Storage object behind it where before it
 * couldn't.
 *
 * Route protection, sidebar, and topbar are unchanged — handled by
 * layouts/AdminLayout.js exactly as every other admin page (minRole:
 * ROLES.ADMIN, config/routes.config.js's ADMIN_TEACHERS entry).
 * ─────────────────────────────────────────────────────────────────
 */

import { BasePage } from '../common/BasePage.js';
import { createAdminLayout } from '../../layouts/AdminLayout.js';
import { createStatGrid } from '../../components/dashboard/StatCard.js';
import { createEmptyState } from '../../components/common/EmptyState.js';
import { createAvatar } from '../../components/common/Avatar.js';
import { createTeacherFormDialog } from '../../components/dashboard/TeacherFormDialog.js';
import { createDeleteConfirmationDialog } from '../../components/dashboard/DeleteConfirmationDialog.js';
import { ensureAppShellChrome } from '../../components/common/AppShellChrome.js';
import { createElement, removeChildren } from '../../utils/dom.js';
import { ROUTES } from '../../config/routes.config.js';
import {
  getTeachers,
  createTeacher,
  updateTeacher,
  deleteTeacher,
  uploadTeacherPhoto,
  deleteFile,
  TEACHER_PHOTOS_BUCKET,
  TEACHER_TITLES,
} from '../../services/index.js';
import { logger } from '../../utils/logger.js';

/** One row in the Teacher Manager list. */
function createTeacherRow(teacher, { onEdit, onDelete }) {
  const row = createElement('div', { classNames: ['teacher-row'] });

  row.appendChild(createAvatar({ src: teacher.photo_url, name: teacher.name, classNames: ['teacher-row-avatar'] }));

  const info = createElement('div', { classNames: ['teacher-row-info'] });
  const nameLine = createElement('div', { classNames: ['teacher-row-name-line'] });
  nameLine.appendChild(createElement('span', { classNames: ['teacher-row-name'], text: teacher.name }));
  if (!teacher.is_active) {
    nameLine.appendChild(createElement('span', { classNames: ['teacher-row-inactive-badge'], text: 'Inactive' }));
  }
  info.appendChild(nameLine);
  info.appendChild(createElement('div', { classNames: ['teacher-row-meta'], text: `${teacher.title} · ${teacher.email}` }));
  row.appendChild(info);

  const actions = createElement('div', { classNames: ['admin-action-group'] });
  const editBtn = createElement('button', {
    classNames: ['admin-btn', 'admin-btn--secondary', 'admin-btn--sm'],
    attrs: { type: 'button' },
    text: 'Edit',
  });
  editBtn.addEventListener('click', () => onEdit(teacher));
  const deleteBtn = createElement('button', {
    classNames: ['admin-btn', 'admin-btn--danger', 'admin-btn--sm'],
    attrs: { type: 'button' },
    text: 'Delete',
  });
  deleteBtn.addEventListener('click', () => onDelete(teacher));
  actions.appendChild(editBtn);
  actions.appendChild(deleteBtn);
  row.appendChild(actions);

  return row;
}

export class AdminTeachersPage extends BasePage {
  constructor() {
    super({ title: 'Teacher Manager' });
    this._layout = null;
  }

  async mount(container) {
    const layout = await createAdminLayout({
      route: ROUTES.ADMIN_TEACHERS,
      activeRouteId: 'admin-teachers',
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
    header.appendChild(createElement('h1', { text: 'Teacher Manager' }));
    header.appendChild(createElement('p', {
      text: 'Add, edit, and remove the faculty shown on the public Teachers page.',
    }));
    layout.contentEl.appendChild(header);

    let statsGridEl = createStatGrid([
      { label: 'Total Teachers', value: 0, icon: '👨\u200d🏫', note: 'Loading…' },
      { label: 'Active', value: 0, icon: '✅', note: 'Loading…' },
    ]);
    statsGridEl.style.marginBottom = '24px';
    layout.contentEl.appendChild(statsGridEl);

    function renderStats(teachers) {
      const active = teachers.filter((t) => t.is_active).length;
      const next = createStatGrid([
        { label: 'Total Teachers', value: teachers.length, icon: '👨\u200d🏫', note: 'Live' },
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
      text: '+ Add Teacher',
    });
    toolbar.appendChild(addBtn);
    layout.contentEl.appendChild(toolbar);

    const listEl = createElement('div', { classNames: ['teacher-list'], attrs: { 'aria-live': 'polite' } });
    layout.contentEl.appendChild(listEl);

    const refresh = async () => {
      const result = await getTeachers({ activeOnly: false });
      if (!result.success) {
        logger.warn('[AdminTeachersPage] getTeachers() failed:', result.error);
      }
      const teachers = result.success ? result.data : [];
      renderStats(teachers);

      removeChildren(listEl);
      if (!teachers.length) {
        listEl.appendChild(createEmptyState({
          icon: '👨‍🏫',
          title: 'No teachers yet',
          message: 'Add the first faculty member to populate the public Teachers page.',
        }));
        return;
      }
      teachers.forEach((teacher) => {
        listEl.appendChild(createTeacherRow(teacher, {
          onEdit: openEditDialog,
          onDelete: openDeleteDialog,
        }));
      });
    };

    function openEditDialog(teacher) {
      const dialog = createTeacherFormDialog({
        mode: 'edit',
        titles: TEACHER_TITLES,
        teacher,
        onSubmit: async (values) => {
          const chrome = ensureAppShellChrome();
          const { photo, ...fields } = values;
          const payload = { ...fields };
          let uploadedPath = null; // this submission's own new upload, if any — for rollback below

          if (photo.mode === 'new') {
            const uploadResult = await uploadTeacherPhoto(photo.file);
            if (!uploadResult.success || !uploadResult.data) {
              logger.warn('[AdminTeachersPage] Photo upload failed:', uploadResult.error);
              chrome.notify(`Photo upload failed: ${uploadResult.error || 'Supabase is not configured.'}`, { type: 'error' });
              return false;
            }
            uploadedPath = uploadResult.data.path;
            payload.photo_path = uploadedPath;
            payload.photo_url = null; // supersede any legacy admin-pasted URL this row might still have
          } else if (photo.mode === 'removed') {
            payload.photo_path = null;
            payload.photo_url = null;
          }

          const previousPhotoPath = teacher.photo_path;
          const result = await updateTeacher(teacher.id, payload);
          if (!result.success) {
            logger.warn('[AdminTeachersPage] "Save Changes" failed:', result.error);
            if (uploadedPath) {
              const rollback = await deleteFile(TEACHER_PHOTOS_BUCKET, uploadedPath);
              if (!rollback.success) {
                logger.error('[AdminTeachersPage] Rollback of the uploaded photo ALSO failed — may need manual cleanup in the "teacher-photos" bucket.');
              }
            }
            chrome.notify(
              `Couldn't save the changes: ${result.error || 'please try again.'}`,
              { type: 'error' }
            );
            return false;
          }

          // Row write succeeded — clean up whatever it just made
          // obsolete: best-effort only, a failure here is a harmless
          // orphaned file, not a broken reference, so it's logged
          // rather than shown as a save failure (same reasoning
          // AdminSettingsPage.js's own Branding cleanup already uses).
          if ((photo.mode === 'new' || photo.mode === 'removed') && previousPhotoPath) {
            const cleanup = await deleteFile(TEACHER_PHOTOS_BUCKET, previousPhotoPath);
            if (!cleanup.success) {
              logger.warn(`[AdminTeachersPage] Could not clean up the replaced/removed photo "${previousPhotoPath}" (non-fatal):`, cleanup.error);
            }
          }

          logger.info(`[AdminTeachersPage] Teacher "${result.data.name}" updated.`);
          chrome.notify('Teacher updated.', { type: 'success' });
          refresh();
        },
      });
      document.body.appendChild(dialog);
    }

    function openDeleteDialog(teacher) {
      const dialog = createDeleteConfirmationDialog({
        entityLabel: 'Teacher',
        itemName: teacher.name,
        onConfirm: async () => {
          const result = await deleteTeacher(teacher.id);
          if (!result.success) {
            logger.warn('[AdminTeachersPage] "Delete" failed:', result.error);
            ensureAppShellChrome().notify(
              `Couldn't delete "${teacher.name}": ${result.error || 'please try again.'}`,
              { type: 'error' }
            );
            return;
          }
          // Row is gone — its photo (if any) is now unreachable
          // through the app, so clean it up too. Best-effort: a
          // failure here is a harmless orphaned file, not a broken
          // reference, so it's logged rather than shown as a delete
          // failure — the teacher IS deleted either way.
          if (teacher.photo_path) {
            const cleanup = await deleteFile(TEACHER_PHOTOS_BUCKET, teacher.photo_path);
            if (!cleanup.success) {
              logger.warn(`[AdminTeachersPage] Could not clean up "${teacher.name}"'s photo (non-fatal):`, cleanup.error);
            }
          }
          logger.info(`[AdminTeachersPage] Teacher "${teacher.name}" deleted.`);
          ensureAppShellChrome().notify('Teacher deleted.', { type: 'success' });
          refresh();
        },
      });
      document.body.appendChild(dialog);
    }

    addBtn.addEventListener('click', () => {
      const dialog = createTeacherFormDialog({
        mode: 'add',
        titles: TEACHER_TITLES,
        onSubmit: async (values) => {
          const chrome = ensureAppShellChrome();
          const { photo, ...fields } = values;
          const payload = { ...fields };
          let uploadedPath = null;

          if (photo.mode === 'new') {
            const uploadResult = await uploadTeacherPhoto(photo.file);
            if (!uploadResult.success || !uploadResult.data) {
              logger.warn('[AdminTeachersPage] Photo upload failed:', uploadResult.error);
              chrome.notify(`Photo upload failed: ${uploadResult.error || 'Supabase is not configured.'}`, { type: 'error' });
              return false;
            }
            uploadedPath = uploadResult.data.path;
            payload.photo_path = uploadedPath;
          }
          // photo.mode === 'removed' is a no-op for a brand-new teacher — there was never a photo to remove.

          const result = await createTeacher(payload);
          if (!result.success) {
            logger.warn('[AdminTeachersPage] "Add Teacher" failed:', result.error);
            if (uploadedPath) {
              const rollback = await deleteFile(TEACHER_PHOTOS_BUCKET, uploadedPath);
              if (!rollback.success) {
                logger.error('[AdminTeachersPage] Rollback of the uploaded photo ALSO failed — may need manual cleanup in the "teacher-photos" bucket.');
              }
            }
            chrome.notify(
              `Couldn't add the teacher: ${result.error || 'please try again.'}`,
              { type: 'error' }
            );
            return false;
          }
          logger.info(`[AdminTeachersPage] Teacher "${result.data.name}" created.`);
          chrome.notify('Teacher added.', { type: 'success' });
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

export default AdminTeachersPage;
