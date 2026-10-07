/**
 * Admin Resource Manager — folder-first Vault architecture.
 *
 * Active navigation mirrors the student Vault:
 *   Category → Academic Year → Semester → Folder → Resources
 *
 * Admin-only operations are layered onto that same structure:
 * create/rename/move/delete folders, upload/edit/move/delete resources,
 * archive an individual resource into a Batch, or archive a whole semester.
 */

import { BasePage } from '../common/BasePage.js';
import { createAdminLayout } from '../../layouts/AdminLayout.js';
import { createResourcesPage } from '../../components/dashboard/ResourcesPage.js';
import { createUploadResourceDialog } from '../../components/dashboard/UploadResourceDialog.js';
import { createArchiveBatchDialog } from '../../components/dashboard/ArchiveBatchDialog.js';
import { createMoveResourceDialog } from '../../components/dashboard/MoveResourceDialog.js';
import { createFolderDialog } from '../../components/dashboard/FolderDialog.js';
import { createDeleteConfirmationDialog } from '../../components/dashboard/DeleteConfirmationDialog.js';
import { ensureAppShellChrome } from '../../components/common/AppShellChrome.js';
import { createElement, removeChildren } from '../../utils/dom.js';
import { ROUTES } from '../../config/routes.config.js';
import { ALLOWED_RESOURCE_EXTENSIONS } from '../../config/storage.config.js';
import { getCategoryDisplayMeta } from '../../models/resource.model.js';
import {
  getCategories,
  getResourceCounts,
  getResourcesByCategory,
  getResourceFileUrl,
  createResource,
  updateResource,
  deleteResourceCompletely,
  getFullAcademicStructure,
  getAllSubjects,
  uploadResourceFile,
  replaceResourceFile,
  deleteResourceFile,
  getFolderCatalog,
  createFolder,
  updateFolder,
  deleteFolder,
  getArchiveBatches,
  createArchiveBatch,
  archiveResourceToBatch,
  archiveFolderToBatch,
  archiveSemesterToBatch,
} from '../../services/index.js';
import { getYearDisplayLabel, getSemesterDisplayLabel } from '../../config/academic.config.js';
import { logger } from '../../utils/logger.js';
import { truncate, formatFileSize, formatRelativeTime } from '../../utils/formatters.js';
import { buildFolderResourceCounts, getDescendantFolderIds } from '../../utils/folderCounts.js';

function groupCount(resources, predicate) {
  return resources.reduce((count, row) => count + (predicate(row) ? 1 : 0), 0);
}

const ARROW_SVG = `<svg viewBox="0 0 24 24" fill="none" width="16" height="16" aria-hidden="true" focusable="false">
  <path d="M19 12H5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>
  <path d="M10 6.5 4.5 12 10 17.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;

function getSystemSectionId(folderId, folderCatalog) {
  if (!folderId) return null;
  const byId = new Map(folderCatalog.map((folder) => [folder.id, folder]));
  let current = byId.get(folderId);
  const seen = new Set();
  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    if (current.is_system_folder) return current.id;
    current = byId.get(current.parent_folder_id);
  }
  return null;
}

function folderBelongsToSystemSection(folderId, sectionId, folderCatalog) {
  if (!folderId || !sectionId) return false;
  const byId = new Map(folderCatalog.map((folder) => [folder.id, folder]));
  let current = byId.get(folderId);
  const seen = new Set();
  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    if (current.id === sectionId) return true;
    current = byId.get(current.parent_folder_id);
  }
  return false;
}

function makeHierarchyLabel(folder, categoriesById, yearsById, semestersById) {
  const category = categoriesById.get(folder.category_id)?.name;
  const year = yearsById.get(folder.academic_year_id)?.year_number;
  const semester = semestersById.get(folder.semester_id);
  const parts = [
    category,
    Number.isFinite(year) ? getYearDisplayLabel(year) : null,
    semester ? getSemesterDisplayLabel(semester) : null,
    folder.name,
  ];
  return parts.filter(Boolean).join(' / ');
}

function createFolderCard({ name, count = 0, icon = '📁', onClick, disabled = false }) {
  const card = createElement('button', {
    classNames: ['resources-folder-card'],
    attrs: { type: 'button', 'aria-label': `Open ${name} (${count} resource${count === 1 ? '' : 's'})`, disabled: disabled ? '' : undefined },
  });
  card.appendChild(createElement('span', { classNames: ['resources-folder-card-icon'], attrs: { 'aria-hidden': 'true' }, text: icon }));
  const body = createElement('span', { classNames: ['resources-folder-card-body'] });
  body.appendChild(createElement('span', { classNames: ['resources-folder-card-name'], text: name }));
  body.appendChild(createElement('span', { classNames: ['resources-folder-card-count'], text: `${count} resource${count === 1 ? '' : 's'}` }));
  card.appendChild(body);
  if (!disabled) card.addEventListener('click', onClick);
  return card;
}

function createBreadcrumb(parts) {
  const nav = createElement('nav', { classNames: ['resources-folder-breadcrumb'], attrs: { 'aria-label': 'Folder navigation' } });
  parts.forEach((part, index) => {
    if (index) nav.appendChild(createElement('span', { classNames: ['resources-folder-breadcrumb-sep'], attrs: { 'aria-hidden': 'true' }, text: '/' }));
    if (part.onClick) {
      const btn = createElement('button', { classNames: ['resources-folder-breadcrumb-link'], attrs: { type: 'button' }, text: part.label });
      btn.addEventListener('click', part.onClick);
      nav.appendChild(btn);
    } else {
      nav.appendChild(createElement('span', { classNames: ['resources-folder-breadcrumb-current'], attrs: { 'aria-current': 'page' }, text: part.label }));
    }
  });
  return nav;
}

function createAdminResourceList(resources, { onEdit, onDelete, onMove, onArchive } = {}) {
  const list = createElement('div', { classNames: ['resources-admin-list'] });
  if (!resources.length) return list;

  resources.forEach((resource) => {
    const row = createElement('article', { classNames: ['resources-admin-row'] });
    row.appendChild(createElement('span', { classNames: ['resources-admin-row-icon'], attrs: { 'aria-hidden': 'true' }, text: resource.file_type ? resource.file_type.toUpperCase() : '↗' }));
    const main = createElement('div', { classNames: ['resources-admin-row-main'] });
    const title = createElement('div', { classNames: ['resources-admin-row-title'] });
    title.appendChild(createElement('span', { text: resource.title }));
    if (resource.file_type) title.appendChild(createElement('span', { classNames: ['resources-admin-row-type'], text: resource.file_type.toUpperCase() }));
    main.appendChild(title);
    if (resource.description) main.appendChild(createElement('p', { classNames: ['resources-admin-row-description'], text: truncate(resource.description, 150) }));
    const meta = [resource.subject_name, resource.folder_name, resource.file_size ? formatFileSize(resource.file_size) : null, resource.upload_date ? formatRelativeTime(resource.upload_date) : null].filter(Boolean);
    main.appendChild(createElement('p', { classNames: ['resources-admin-row-meta'], text: meta.join(' · ') }));
    row.appendChild(main);

    const menuWrap = createElement('div', { classNames: ['resources-admin-row-menu'] });
    const menuBtn = createElement('button', { classNames: ['resources-admin-row-menu-btn'], attrs: { type: 'button', 'aria-expanded': 'false', 'aria-label': `Actions for ${resource.title}` }, text: '•••' });
    const menu = createElement('div', { classNames: ['resources-admin-row-menu-panel'] });
    menu.hidden = true;
    const closeMenu = () => { menu.hidden = true; menuBtn.setAttribute('aria-expanded', 'false'); };
    const action = (label, handler, extraClass = '') => {
      const button = createElement('button', { classNames: ['resources-admin-row-menu-item', extraClass].filter(Boolean), attrs: { type: 'button' }, text: label });
      button.addEventListener('click', () => { closeMenu(); handler?.(resource); });
      menu.appendChild(button);
    };
    action('Open', (item) => {
      const url = item.publicUrl || item.external_url;
      if (url) window.open(url, '_blank', 'noopener,noreferrer');
    });
    action('Move', onMove);
    action('Archive', onArchive);
    action('Delete', onDelete, 'is-danger');
    if (typeof onEdit === 'function') action('Edit', onEdit);
    menuBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      list.querySelectorAll('.resources-admin-row-menu-panel').forEach((panel) => {
        if (panel !== menu) panel.hidden = true;
      });
      list.querySelectorAll('.resources-admin-row-menu-btn').forEach((button) => {
        if (button !== menuBtn) button.setAttribute('aria-expanded', 'false');
      });
      menu.hidden = !menu.hidden;
      menuBtn.setAttribute('aria-expanded', String(!menu.hidden));
    });
    menuWrap.appendChild(menuBtn);
    menuWrap.appendChild(menu);
    row.appendChild(menuWrap);
    list.appendChild(row);
  });
  return list;
}

export class AdminResourcesPage extends BasePage {
  constructor() {
    super({ title: 'Resource Manager' });
    this._layout = null;
  }

  async mount(container) {
    const layout = await createAdminLayout({ route: ROUTES.ADMIN_RESOURCES, activeRouteId: 'admin-resources', container });
    if (!layout) return;
    this._layout = layout;
    removeChildren(container);
    container.appendChild(layout.el);

    const header = createElement('div', { classNames: ['admin-page-header'] });
    header.appendChild(createElement('h1', { text: 'Resource Manager' }));
    header.appendChild(createElement('p', { text: 'Organize the Vault by category, academic year, semester, and custom folders.' }));
    layout.contentEl.appendChild(header);

    const [categoriesResult, structureResult, folderResult] = await Promise.all([
      getCategories(),
      getFullAcademicStructure(),
      getFolderCatalog(),
    ]);
    const categories = categoriesResult.success ? categoriesResult.data : [];
    let academicStructure = structureResult.success ? structureResult.data : [];
    const folderCatalog = folderResult.success ? folderResult.data : [];
    const categoriesBySlug = new Map(categories.map((row) => [row.slug, row]));
    const categoriesById = new Map(categories.map((row) => [row.id, row]));
    const yearsById = new Map(academicStructure.map((row) => [row.id, row]));
    const semestersById = new Map(academicStructure.flatMap((year) => (year.semesters ?? []).map((semester) => [semester.id, { ...semester, year_number: year.year_number }])));
    let archiveBatches = (await getArchiveBatches()).data ?? [];

    const categoryOptions = categories.map((c) => ({ value: c.id, label: c.name, slug: c.slug }));
    const state = { slug: null, yearId: null, semesterId: null, folderId: null, labSectionId: null };
    let activeResources = [];
    let renderToken = 0;

    const notify = (message, options) => ensureAppShellChrome().notify(message, options);

    async function refreshFolderCatalog() {
      const refreshed = await getFolderCatalog();
      if (refreshed.success) {
        folderCatalog.splice(0, folderCatalog.length, ...(refreshed.data ?? []));
      }
      return refreshed.success;
    }

    async function refreshAcademicStructure() {
      const [structureResult, subjectsResult] = await Promise.all([
        getFullAcademicStructure(),
        getAllSubjects(),
      ]);
      if (!structureResult.success) {
        logger.warn('[AdminResourcesPage] Academic structure refresh failed:', structureResult.error);
        return false;
      }

      // The Upload Resource dialog needs the just-created subject list, not
      // a potentially stale nested `subjects` relation from the structure
      // query. Refresh the subject table separately and merge it into the
      // semester tree that drives the existing Year → Semester cascade.
      const subjectsBySemester = new Map();
      if (subjectsResult.success) {
        (subjectsResult.data ?? []).forEach((subject) => {
          const semesterId = subject.semester_id;
          if (!semesterId) return;
          const list = subjectsBySemester.get(semesterId) ?? [];
          list.push(subject);
          subjectsBySemester.set(semesterId, list);
        });
      } else {
        logger.warn('[AdminResourcesPage] Subject refresh failed:', subjectsResult.error);
      }

      academicStructure = (structureResult.data ?? []).map((year) => ({
        ...year,
        semesters: (year.semesters ?? []).map((semester) => ({
          ...semester,
          subjects: subjectsBySemester.get(semester.id) ?? semester.subjects ?? [],
        })),
      }));

      yearsById.clear();
      academicStructure.forEach((year) => yearsById.set(year.id, year));
      semestersById.clear();
      academicStructure.forEach((year) => {
        (year.semesters ?? []).forEach((semester) => {
          semestersById.set(semester.id, { ...semester, year_number: year.year_number });
        });
      });
      return subjectsResult.success;
    }

    async function loadCategoryResources(category) {
      const result = await getResourcesByCategory(category.id, { isArchive: false, activeOnly: true, orderBy: 'newest' });
      activeResources = result.success ? result.data ?? [] : [];
      if (!result.success) logger.warn('[AdminResourcesPage] Resource load failed:', result.error);
      const linked = await Promise.all(activeResources.map(async (resource) => ({
        ...resource,
        publicUrl: resource.storage_path ? await getResourceFileUrl(resource.storage_path) : null,
      })));
      activeResources = linked;
    }

    const openFolderDialog = ({ mode, folder, parentFolders, initialParentId = null, allowTopLevel = true, onConfirm }) => {
      const dialog = createFolderDialog({
        mode,
        initialName: folder?.name ?? '',
        parentFolders: parentFolders ?? [],
        initialParentId: initialParentId ?? folder?.parent_folder_id ?? null,
        allowTopLevel,
        onConfirm,
      });
      layout.contentEl.appendChild(dialog);
    };

    async function createFolderAt(context, done) {
      const isLabCategory = categoriesById.get(context.categoryId)?.slug === 'lab';
      const fixedParentFolders = context.parentFolderId
        ? folderCatalog.filter((folder) => folder.id === context.parentFolderId)
        : [];
      openFolderDialog({
        mode: 'create',
        parentFolders: fixedParentFolders,
        initialParentId: context.parentFolderId ?? null,
        allowTopLevel: !isLabCategory,
        onConfirm: async ({ name, parentFolderId }) => {
          const result = await createFolder({ name, categoryId: context.categoryId, academicYearId: context.academicYearId, semesterId: context.semesterId, parentFolderId, createdBy: layout.user?.id ?? null });
          if (!result.success) {
            notify(`Couldn't create the folder: ${result.error || 'please try again.'}`, { type: 'error' });
            return;
          }
          const existingIndex = folderCatalog.findIndex((folder) => folder.id === result.data.id);
          if (existingIndex >= 0) folderCatalog[existingIndex] = result.data;
          else folderCatalog.push(result.data);
          notify(result.code === 'already_exists'
            ? `Folder “${result.data.name}” already exists — using the existing folder.`
            : `Folder “${result.data.name}” created.`, { type: 'info' });
          done?.(result.data);
          renderActive();
        },
      });
    }

    function getFoldersInContext(category, yearId, semesterId, labSectionId = null) {
      return folderCatalog.filter((folder) =>
        !folder.is_system_folder
        && folder.category_id === category.id
        && folder.academic_year_id === yearId
        && folder.semester_id === semesterId
        && (category.slug === 'lab' ? folder.parent_folder_id === labSectionId : folder.parent_folder_id === null)
      );
    }

    function getFolderPath(folderId) {
      const path = [];
      const seen = new Set();
      let current = folderCatalog.find((folder) => folder.id === folderId);
      while (current && !seen.has(current.id)) {
        seen.add(current.id);
        if (!current.is_system_folder) path.unshift(current);
        current = folderCatalog.find((folder) => folder.id === current.parent_folder_id);
      }
      return path;
    }

    async function openUploadDialog(categorySlug = null, initial = {}) {
      // Subjects are created in the Academic Manager. Always refresh both
      // the academic hierarchy and the folder catalog immediately before
      // opening Upload Resource so a newly-created subject and any legacy
      // database-created folder are visible in the same session.
      await Promise.all([refreshAcademicStructure(), refreshFolderCatalog()]);
      const dialog = createUploadResourceDialog({
        categoryOptions,
        academicStructure,
        folderCatalog,
        presetCategorySlug: categorySlug ?? undefined,
        allowedExtensions: ALLOWED_RESOURCE_EXTENSIONS,
        initialValues: initial,
        mode: initial.id ? 'edit' : 'create',
        onNewFolder: async (context) => new Promise((resolve) => {
          openFolderDialog({
            mode: 'create',
            onConfirm: async ({ name }) => {
              const result = await createFolder({ name, ...context, createdBy: layout.user?.id ?? null });
              if (!result.success) {
                notify(`Couldn't create the folder: ${result.error || 'please try again.'}`, { type: 'error' });
                resolve(null);
                return;
              }
              const existingIndex = folderCatalog.findIndex((folder) => folder.id === result.data.id);
              if (existingIndex >= 0) folderCatalog[existingIndex] = result.data;
              else folderCatalog.push(result.data);
              notify(result.code === 'already_exists'
                ? `Folder “${result.data.name}” already exists — using the existing folder.`
                : `Folder “${result.data.name}” created.`, { type: 'info' });
              resolve(result.data);
            },
          });
        }),
        onSubmit: async (values) => {
          if (initial.id) return handleEditSubmit(initial, values);
          return handleUploadSubmit(values);
        },
      });
      layout.contentEl.appendChild(dialog);
    }

    async function handleUploadSubmit(values) {
      try {
        let uploadedFile = null;
        if (values.file) {
          const result = await uploadResourceFile(values.file, { folderId: values.folderId || null, academicYear: { yearNumber: yearsById.get(values.academicYearId)?.year_number, id: values.academicYearId }, semester: { semesterNumber: semestersById.get(values.semesterId)?.semester_number, semesterType: semestersById.get(values.semesterId)?.semester_type, id: values.semesterId }, category: categoryOptions.find((c) => c.value === values.categoryId) });
          if (!result.success) {
            notify(`Upload failed: ${result.error || 'the file could not be uploaded.'}`, { type: 'error' });
            return result;
          }
          uploadedFile = result.data;
        }

        const result = await createResource({
          title: values.title,
          description: values.description || null,
          category_id: values.categoryId,
          folder_id: values.folderId || null,
          academic_year_id: values.academicYearId,
          semester_id: values.semesterId,
          lab_section_id: values.labSectionId || null,
          subject_id: values.subjectId || null,
          external_url: values.externalUrl,
          uploaded_by: layout.user?.id ?? null,
          ...(uploadedFile ? { storage_path: uploadedFile.path, file_name: uploadedFile.fileName, file_type: uploadedFile.fileType, file_size: uploadedFile.fileSize } : {}),
        });
        if (!result.success) {
          if (uploadedFile) await deleteResourceFile(uploadedFile.path);
          notify(`Couldn't save the resource: ${result.error || 'please try again.'}`, { type: 'error' });
          return result;
        }
        notify(`“${result.data.title}” uploaded.`, { type: 'info' });
        try { await renderActive(); } catch (renderError) {
          logger.warn('[AdminResourcesPage] Resource uploaded but the panel refresh failed:', renderError);
        }
        return result;
      } catch (error) {
        logger.error('[AdminResourcesPage] Unexpected resource upload error:', error);
        const result = { success: false, data: null, error: error?.message || 'The resource could not be uploaded.', code: null };
        notify(`Upload failed: ${result.error}`, { type: 'error' });
        return result;
      }
    }

    async function handleEditSubmit(resource, values) {
      try {
        if (values.file) {
          const fileResult = resource.storage_path
            ? await replaceResourceFile(resource.storage_path, values.file, { resourceId: resource.id })
            : await uploadResourceFile(values.file, { folderId: values.folderId || null, academicYear: { yearNumber: yearsById.get(values.academicYearId)?.year_number, id: values.academicYearId }, semester: { semesterNumber: semestersById.get(values.semesterId)?.semester_number, semesterType: semestersById.get(values.semesterId)?.semester_type, id: values.semesterId }, category: categoryOptions.find((c) => c.value === values.categoryId), resourceId: resource.id });
          if (!fileResult.success || (!fileResult.data?.dbSynced && resource.storage_path)) {
            notify(`Couldn't update the file: ${fileResult.error || fileResult.data?.syncError || 'please try again.'}`, { type: 'error' });
            return fileResult;
          }
        }
        const result = await updateResource(resource.id, {
          title: values.title,
          description: values.description || null,
          category_id: values.categoryId,
          folder_id: values.folderId || null,
          academic_year_id: values.academicYearId,
          semester_id: values.semesterId,
          lab_section_id: values.labSectionId || null,
          subject_id: values.subjectId || null,
          external_url: values.externalUrl,
        });
        if (!result.success) {
          notify(`Couldn't save the resource: ${result.error || 'please try again.'}`, { type: 'error' });
          return result;
        }
        notify(`“${result.data.title}” updated.`, { type: 'info' });
        try { await renderActive(); } catch (renderError) {
          logger.warn('[AdminResourcesPage] Resource update succeeded but the panel refresh failed:', renderError);
        }
        return result;
      } catch (error) {
        logger.error('[AdminResourcesPage] Unexpected resource edit error:', error);
        const result = { success: false, data: null, error: error?.message || 'The resource could not be updated.', code: null };
        notify(`Couldn't save the resource: ${result.error}`, { type: 'error' });
        return result;
      }
    }

    async function refreshArchiveBatches() {
      const result = await getArchiveBatches();
      if (result.success) archiveBatches = result.data ?? [];
    }

    function openArchiveDialog({ resource, semesterId = null }) {
      const dialog = createArchiveBatchDialog({
        batches: archiveBatches,
        title: semesterId ? 'Archive Entire Semester' : 'Archive Resource',
        message: semesterId
          ? 'This captures the current semester organization into the selected Batch. Nothing is deleted from the active Vault and no Storage files are copied.'
          : 'This captures the resource in the selected Batch. Nothing is deleted from the active Vault and the Storage file is not copied.',
        confirmLabel: semesterId ? 'Archive Semester' : 'Archive Resource',
        onCreateBatch: async (number) => {
          const result = await createArchiveBatch({ batchNumber: number, createdBy: layout.user?.id ?? null });
          if (!result.success) {
            notify(`Couldn't create the batch: ${result.error || 'please try again.'}`, { type: 'error' });
            return null;
          }
          archiveBatches.push(result.data);
          return result.data;
        },
        onConfirm: async (batch) => {
          const result = semesterId
            ? await archiveSemesterToBatch(semesterId, batch.id)
            : await archiveResourceToBatch(resource.id, batch.id);
          if (!result.success) {
            notify(`Archive failed: ${result.error || 'please try again.'}`, { type: 'error' });
            return;
          }
          notify(semesterId ? `Semester archived to ${batch.name}. Nothing was deleted.` : `“${resource.title}” archived to ${batch.name}.`, { type: 'info' });
          await renderActive();
        },
      });
      layout.contentEl.appendChild(dialog);
    }

    async function handleMoveResource(resource) {
      await refreshFolderCatalog();
      const folders = folderCatalog.map((folder) => ({
        ...folder,
        category_name: categoriesById.get(folder.category_id)?.name,
        academic_year_label: Number.isFinite(yearsById.get(folder.academic_year_id)?.year_number) ? getYearDisplayLabel(yearsById.get(folder.academic_year_id).year_number) : null,
        semester_label: semestersById.get(folder.semester_id) ? getSemesterDisplayLabel(semestersById.get(folder.semester_id)) : null,
        hierarchy_name: makeHierarchyLabel(folder, categoriesById, yearsById, semestersById),
      }));
      const dialog = createMoveResourceDialog({
        resource,
        folders,
        onConfirm: async (folderId) => {
          const destination = folderCatalog.find((folder) => folder.id === folderId);
          if (!destination) return;
          const sameSemester = resource.semester_id === destination.semester_id;
          const result = await updateResource(resource.id, {
            folder_id: destination.id,
            category_id: destination.category_id,
            subject_id: sameSemester ? (resource.subject_id || null) : null,
          });
          if (!result.success) {
            notify(`Couldn't move “${resource.title}”: ${result.error || 'please try again.'}`, { type: 'error' });
            return;
          }
          notify(`“${resource.title}” moved.`, { type: 'info' });
          await renderActive();
        },
      });
      layout.contentEl.appendChild(dialog);
    }

    function handleDeleteResource(resource) {
      const dialog = createDeleteConfirmationDialog({
        title: 'Delete Resource',
        message: `Delete “${resource.title}”? This permanently removes the canonical resource and its stored file. Any Archive placement for it will be removed automatically.`,
        confirmLabel: 'Delete Resource',
        onConfirm: async () => {
          const result = await deleteResourceCompletely(resource.id);
          if (!result.success) {
            notify(`Couldn't delete “${resource.title}”: ${result.error || 'please try again.'}`, { type: 'error' });
            return;
          }
          notify(`“${resource.title}” deleted.`, { type: 'info' });
          await renderActive();
        },
      });
      layout.contentEl.appendChild(dialog);
    }

    async function renderFolder(category, folder, parentHandler, folderResourceCounts) {
      const resources = activeResources.filter((row) => row.folder_id === folder.id);
      const header = createElement('div', { classNames: ['resources-folder-detail-header'] });
      header.appendChild(createElement('span', { classNames: ['resources-folder-detail-icon'], attrs: { 'aria-hidden': 'true' }, text: '📁' }));
      const text = createElement('div');
      text.appendChild(createElement('h3', { text: folder.name }));
      const resourceCount = folderResourceCounts[folder.id] ?? 0;
      text.appendChild(createElement('p', { text: `${resourceCount} resource${resourceCount === 1 ? '' : 's'}` }));
      header.appendChild(text);

      const actions = createElement('div', { classNames: ['resources-folder-actions'] });
      const rename = createElement('button', { classNames: ['admin-action-btn'], attrs: { type: 'button' }, text: 'Rename' });
      rename.addEventListener('click', () => openFolderDialog({ mode: 'rename', folder, onConfirm: async ({ name }) => { const result = await updateFolder(folder.id, { name }); if (!result.success) notify(`Couldn't rename the folder: ${result.error || 'please try again.'}`, { type: 'error' }); else { folder.name = name; notify(`Folder renamed to “${name}”.`, { type: 'info' }); await refreshFolderCatalog(); renderActive(); } } }));
      const move = createElement('button', { classNames: ['admin-action-btn'], attrs: { type: 'button' }, text: 'Move' });
      const excludedMoveTargets = new Set([folder.id, ...getDescendantFolderIds(folder.id, folderCatalog)]);
      const currentSystemSectionId = category.slug === 'lab' ? getSystemSectionId(folder.id, folderCatalog) : null;
      const sameContext = folderCatalog.filter((candidate) => {
        if (candidate.is_system_folder || excludedMoveTargets.has(candidate.id)) return false;
        if (candidate.category_id !== folder.category_id || candidate.academic_year_id !== folder.academic_year_id || candidate.semester_id !== folder.semester_id) return false;
        if (category.slug === 'lab' && getSystemSectionId(candidate.id, folderCatalog) !== currentSystemSectionId) return false;
        return true;
      });
      move.addEventListener('click', () => openFolderDialog({ mode: 'move', folder, parentFolders: sameContext, allowTopLevel: category.slug !== 'lab', onConfirm: async ({ parentFolderId }) => { const result = await updateFolder(folder.id, { parent_folder_id: parentFolderId }); if (!result.success) notify(`Couldn't move the folder: ${result.error || 'please try again.'}`, { type: 'error' }); else { notify(`Folder “${folder.name}” moved.`, { type: 'info' }); await refreshFolderCatalog(); renderActive(); } } }));
      const del = createElement('button', { classNames: ['admin-action-btn', 'admin-action-btn--danger'], attrs: { type: 'button' }, text: 'Delete' });
      del.addEventListener('click', () => {
        const dialog = createDeleteConfirmationDialog({ title: 'Delete Folder', message: `Delete “${folder.name}”? The folder must be empty first; its resources are never deleted by this action.`, confirmLabel: 'Delete Folder', onConfirm: async () => { const result = await deleteFolder(folder.id); if (!result.success) notify(result.error || 'Folder could not be deleted.', { type: 'error' }); else { notify(`Folder “${folder.name}” deleted.`, { type: 'info' }); await refreshFolderCatalog(); parentHandler?.(); } } });
        layout.contentEl.appendChild(dialog);
      });
      const addChild = createElement('button', { classNames: ['admin-action-btn'], attrs: { type: 'button' }, text: '+ New Folder' });
      addChild.addEventListener('click', () => createFolderAt({ categoryId: folder.category_id, academicYearId: folder.academic_year_id, semesterId: folder.semester_id, parentFolderId: folder.id }, () => renderActive()));
      const archiveFolder = createElement('button', { classNames: ['admin-action-btn'], attrs: { type: 'button' }, text: 'Archive Folder' });
      archiveFolder.addEventListener('click', async () => {
        const dialog = createArchiveBatchDialog({
          batches: archiveBatches, title: 'Archive Folder', message: `Archive “${folder.name}” and its resources as an independent Archive folder. The active resources will leave the active Vault.`, confirmLabel: 'Archive Folder',
          onCreateBatch: async (number) => { const result = await createArchiveBatch({ batchNumber: number, createdBy: layout.user?.id ?? null }); if (!result.success) { notify(`Couldn't create the batch: ${result.error || 'please try again.'}`, { type: 'error' }); return null; } archiveBatches.push(result.data); return result.data; },
          onConfirm: async (batch) => { const result = await archiveFolderToBatch(folder.id, batch.id); if (!result.success) notify(`Archive failed: ${result.error || 'please try again.'}`, { type: 'error' }); else { notify(`Folder “${folder.name}” archived to ${batch.name}.`, { type: 'info' }); await renderActive(); } },
        });
        layout.contentEl.appendChild(dialog);
      });
      actions.appendChild(addChild); actions.appendChild(archiveFolder); actions.appendChild(rename); actions.appendChild(move); actions.appendChild(del);
      header.appendChild(actions);

      const wrap = createElement('section', { classNames: ['resources-folder-detail'] });
      wrap.appendChild(createBreadcrumb(parentHandler?.breadcrumb ?? [{ label: category.name }]));
      wrap.appendChild(header);
      const childFolders = folderCatalog.filter((candidate) => !candidate.is_system_folder && candidate.parent_folder_id === folder.id);
      if (childFolders.length) {
        const childHeading = createElement('h4', { classNames: ['resources-browser-subheading'], text: 'Subfolders' });
        wrap.appendChild(childHeading);
        const childGrid = createElement('div', { classNames: ['resources-folder-grid'] });
        childFolders.forEach((child) => childGrid.appendChild(createFolderCard({
          name: child.name,
          count: folderResourceCounts[child.id] ?? 0,
          onClick: () => { state.folderId = child.id; renderActive(); },
        })));
        wrap.appendChild(childGrid);
      }
      if (!resources.length) {
        wrap.appendChild(createElement('div', { classNames: ['resources-empty-state'], }, [createElement('span', { classNames: ['resources-empty-state-icon'], text: '🗂️' }), createElement('p', { classNames: ['resources-empty-state-message'], text: childFolders.length ? 'No resources directly in this folder' : 'No resources yet' }), createElement('p', { classNames: ['resources-empty-state-hint'], text: childFolders.length ? 'Use a subfolder or upload into this folder.' : 'Upload a resource into this folder to populate it.' })]));
      } else {
        wrap.appendChild(createAdminResourceList(resources, {
          onEdit: (resource) => openUploadDialog(category.slug, { id: resource.id, title: resource.title, description: resource.description ?? '', categoryId: resource.category_id, folderId: resource.folder_id, subjectId: resource.subject_id, academicYearId: resource.academic_year_id, semesterId: resource.semester_id, labSectionId: state.labSectionId, externalUrl: resource.external_url ?? '', fileName: resource.file_name ?? null, fileSize: resource.file_size ?? null }),
          onMove: handleMoveResource,
          onArchive: (resource) => openArchiveDialog({ resource }),
          onDelete: handleDeleteResource,
        }));
      }
      return wrap;
    }

    async function renderCategory(category) {
      await loadCategoryResources(category);
      const folderResourceCounts = buildFolderResourceCounts(activeResources, folderCatalog);
      const section = createElement('section', { classNames: ['resources-admin-browser'] });

      const navRow = createElement('div', { classNames: ['resources-nav-row'] });
      const back = createElement('button', {
        classNames: ['resources-back-link', 'resources-back-link--hub'],
        attrs: { type: 'button', 'aria-label': 'Back to Resources' },
      });
      back.appendChild(createElement('span', { classNames: ['resources-back-link-icon'], attrs: { 'aria-hidden': 'true' }, html: ARROW_SVG }));
      back.appendChild(createElement('span', { text: 'Back to Resources' }));
      back.addEventListener('click', () => { state.slug = null; state.yearId = null; state.semesterId = null; state.folderId = null; state.labSectionId = null; renderActive(); });

      const previous = createElement('button', {
        classNames: ['resources-back-link', 'resources-back-link--previous'],
        attrs: { type: 'button', hidden: '', 'aria-label': 'Previous Page', title: 'Previous Page' },
        html: ARROW_SVG,
      });

      const getPreviousState = () => {
        if (state.folderId) {
          const currentFolder = folderCatalog.find((folder) => folder.id === state.folderId);
          const parentFolder = currentFolder?.parent_folder_id
            ? folderCatalog.find((folder) => folder.id === currentFolder.parent_folder_id)
            : null;
          if (parentFolder && !parentFolder.is_system_folder) {
            return { yearId: parentFolder.academic_year_id, semesterId: parentFolder.semester_id, folderId: parentFolder.id, labSectionId: category.slug === 'lab' ? getSystemSectionId(parentFolder.id, folderCatalog) : null };
          }
          return { yearId: state.yearId, semesterId: state.semesterId, folderId: null, labSectionId: state.labSectionId };
        }
        if (state.semesterId) return { yearId: state.yearId, semesterId: null, folderId: null, labSectionId: state.labSectionId };
        if (state.yearId && state.labSectionId) return { yearId: null, semesterId: null, folderId: null, labSectionId: state.labSectionId };
        if (state.yearId) return { yearId: null, semesterId: null, folderId: null, labSectionId: null };
        if (state.labSectionId) return { yearId: null, semesterId: null, folderId: null, labSectionId: null };
        return null;
      };

      previous.addEventListener('click', () => {
        const target = getPreviousState();
        if (!target) return;
        state.yearId = target.yearId;
        state.semesterId = target.semesterId;
        state.folderId = target.folderId;
        state.labSectionId = target.labSectionId;
        renderActive();
      });
      previous.hidden = !getPreviousState();
      navRow.appendChild(back);
      navRow.appendChild(previous);
      section.appendChild(navRow);

      const meta = getCategoryDisplayMeta(category.slug);
      const headerCard = createElement('div', { classNames: ['resources-detail-header'], attrs: { style: `--card-accent: var(--${meta.accent})` } });
      headerCard.appendChild(createElement('span', { classNames: ['resources-detail-icon'], attrs: { 'aria-hidden': 'true' }, text: meta.icon }));
      const headText = createElement('div');
      headText.appendChild(createElement('h2', { text: category.name }));
      headText.appendChild(createElement('p', { text: category.description || 'Organize resources inside this category.' }));
      headerCard.appendChild(headText);
      section.appendChild(headerCard);

      if (state.folderId) {
        const folder = folderCatalog.find((row) => row.id === state.folderId);
        if (folder) {
          const pathParts = [
            { label: category.name, onClick: () => { state.yearId = null; state.semesterId = null; state.folderId = null; renderActive(); } },
            ...(category.slug === 'lab' && state.labSectionId ? [{ label: folderCatalog.find((r) => r.id === state.labSectionId)?.name ?? 'Lab', onClick: () => { state.yearId = null; state.semesterId = null; state.folderId = null; renderActive(); } }] : []),
            { label: getYearDisplayLabel(yearsById.get(state.yearId)?.year_number || 1), onClick: () => { state.semesterId = null; state.folderId = null; renderActive(); } },
            { label: getSemesterDisplayLabel(semestersById.get(state.semesterId) || {}), onClick: () => { state.folderId = null; renderActive(); } },
          ];
          const folderPath = getFolderPath(folder.id);
          folderPath.forEach((pathFolder, index) => {
            pathParts.push({
              label: pathFolder.name,
              onClick: index === folderPath.length - 1 ? null : () => { state.folderId = pathFolder.id; renderActive(); },
            });
          });
          section.appendChild(await renderFolder(category, folder, { breadcrumb: pathParts }, folderResourceCounts));
        }
        return section;
      }

      // Year level: show the semesters belonging to the selected academic year.
      // Keep this branch between the year grid and the semester/folder view so a
      // year click has an explicit next navigation state instead of falling back
      // to the year grid again. Lab keeps the fixed system-section scope.
      if (state.yearId && !state.semesterId) {
        const year = yearsById.get(state.yearId);
        const semesters = year?.semesters ?? [];
        const yearCrumbs = [
          { label: category.name, onClick: () => { state.yearId = null; state.semesterId = null; state.folderId = null; state.labSectionId = null; renderActive(); } },
          ...(category.slug === 'lab' && state.labSectionId
            ? [{ label: folderCatalog.find((row) => row.id === state.labSectionId)?.name ?? 'Lab Section', onClick: () => { state.yearId = null; state.semesterId = null; state.folderId = null; renderActive(); } }]
            : []),
          { label: getYearDisplayLabel(year?.year_number || 1) },
        ];
        section.appendChild(createBreadcrumb(yearCrumbs));

        const semesterGrid = createElement('div', { classNames: ['resources-folder-grid'] });
        semesters.forEach((semester) => {
          const count = groupCount(activeResources, (resource) =>
            resource.semester_id === semester.id
            && (category.slug !== 'lab' || folderBelongsToSystemSection(resource.folder_id, state.labSectionId, folderCatalog))
          );
          semesterGrid.appendChild(createFolderCard({
            name: getSemesterDisplayLabel({ ...semester, year_number: year?.year_number }),
            count,
            icon: '📅',
            onClick: () => {
              state.semesterId = semester.id;
              state.folderId = null;
              renderActive();
            },
          }));
        });
        if (!semesters.length) {
          semesterGrid.appendChild(createFolderCard({ name: 'No semesters yet', count: 0, icon: '＋', disabled: true }));
        }
        section.appendChild(semesterGrid);
        return section;
      }

      if (state.semesterId && state.yearId) {
        const year = yearsById.get(state.yearId);
        const semester = semestersById.get(state.semesterId);
        const folders = getFoldersInContext(category, state.yearId, state.semesterId, state.labSectionId);
        const semesterResources = activeResources.filter((resource) => resource.semester_id === state.semesterId && (!state.labSectionId || resource.lab_section_id === state.labSectionId || (resource.folder_id && folderBelongsToSystemSection(resource.folder_id, state.labSectionId, folderCatalog))));
        const looseSemesterResources = semesterResources.filter((resource) => !resource.folder_id);
        const crumbParts = [
          { label: category.name, onClick: () => { state.yearId = null; state.semesterId = null; state.folderId = null; renderActive(); } },
          ...(category.slug === 'lab' && state.labSectionId ? [{ label: folderCatalog.find((r) => r.id === state.labSectionId)?.name ?? 'Lab Section', onClick: () => { state.yearId = null; state.semesterId = null; renderActive(); } }] : []),
          { label: getYearDisplayLabel(year?.year_number || 1), onClick: () => { state.semesterId = null; renderActive(); } },
          { label: getSemesterDisplayLabel(semester || {}) },
        ];
        section.appendChild(createBreadcrumb(crumbParts));
        const toolbar = createElement('div', { classNames: ['resources-browser-toolbar'] });
        const addFolderBtn = createElement('button', { classNames: ['resources-upload-btn'], attrs: { type: 'button' }, text: '+ New Folder' });
        addFolderBtn.addEventListener('click', () => createFolderAt({ categoryId: category.id, academicYearId: state.yearId, semesterId: state.semesterId, parentFolderId: state.labSectionId }, () => {}));
        toolbar.appendChild(addFolderBtn);
        const archiveBtn = createElement('button', { classNames: ['admin-action-btn'], attrs: { type: 'button' }, text: 'Archive Semester' });
        archiveBtn.addEventListener('click', () => openArchiveDialog({ semesterId: state.semesterId }));
        toolbar.appendChild(archiveBtn);
        section.appendChild(toolbar);

        const grid = createElement('div', { classNames: ['resources-folder-grid'] });
        folders.forEach((folder) => grid.appendChild(createFolderCard({ name: folder.name, count: folderResourceCounts[folder.id] ?? 0, onClick: () => { state.folderId = folder.id; renderActive(); } })));
        if (!folders.length) grid.appendChild(createFolderCard({ name: 'No folders yet', count: 0, icon: '＋', disabled: true }));
        section.appendChild(grid);
        if (looseSemesterResources.length) {
          section.appendChild(createElement('h4', { classNames: ['resources-browser-subheading'], text: 'Resources in this semester' }));
          section.appendChild(createAdminResourceList(looseSemesterResources, { onEdit: (resource) => openUploadDialog(category.slug, { id: resource.id, title: resource.title, description: resource.description ?? '', categoryId: resource.category_id, folderId: null, subjectId: resource.subject_id, academicYearId: resource.academic_year_id, semesterId: resource.semester_id, labSectionId: resource.lab_section_id, externalUrl: resource.external_url ?? '', fileName: resource.file_name ?? null, fileSize: resource.file_size ?? null }), onMove: handleMoveResource, onArchive: (resource) => openArchiveDialog({ resource }), onDelete: handleDeleteResource }));
        }
        return section;
      }

      if (state.yearId) {
        const year = yearsById.get(state.yearId);
        const crumbParts = [
          { label: category.name, onClick: () => { state.yearId = null; state.semesterId = null; state.folderId = null; state.labSectionId = null; renderActive(); } },
          ...(category.slug === 'lab' && state.labSectionId
            ? [{ label: folderCatalog.find((folder) => folder.id === state.labSectionId)?.name ?? 'Lab Section', onClick: () => { state.yearId = null; state.semesterId = null; state.folderId = null; renderActive(); } }]
            : []),
          { label: getYearDisplayLabel(year?.year_number || 1) },
        ];
        section.appendChild(createBreadcrumb(crumbParts));

        const grid = createElement('div', { classNames: ['resources-folder-grid'] });
        (year?.semesters ?? []).forEach((semester) => {
          const semesterCount = groupCount(
            activeResources,
            (resource) => resource.semester_id === semester.id
              && (!state.labSectionId || folderBelongsToSystemSection(resource.folder_id, state.labSectionId, folderCatalog)),
          );
          grid.appendChild(createFolderCard({
            name: getSemesterDisplayLabel(semester),
            icon: '📅',
            count: semesterCount,
            onClick: () => {
              state.semesterId = semester.id;
              state.folderId = null;
              renderActive();
            },
          }));
        });
        section.appendChild(grid);
        return section;
      }

      if (category.slug === 'lab' && state.labSectionId) {
        const sectionFolder = folderCatalog.find((folder) => folder.id === state.labSectionId);
        section.appendChild(createBreadcrumb([{ label: category.name, onClick: () => { state.labSectionId = null; renderActive(); } }, { label: sectionFolder?.name ?? 'Lab Section' }]));
        const yearGrid = createElement('div', { classNames: ['resources-folder-grid'] });
        academicStructure.forEach((year) => yearGrid.appendChild(createFolderCard({
          name: getYearDisplayLabel(year.year_number),
          count: groupCount(activeResources, (r) => r.semester_id
            && year.semesters.some((s) => s.id === r.semester_id)
            && folderBelongsToSystemSection(r.folder_id, state.labSectionId, folderCatalog)),
          icon: '📅',
          onClick: () => { state.yearId = year.id; state.semesterId = null; state.folderId = null; renderActive(); },
        })));
        section.appendChild(yearGrid);
        return section;
      }

      if (category.slug === 'lab') {
        const heading = createElement('h3', { classNames: ['resources-browser-subheading'], text: 'Lab Sections' });
        section.appendChild(heading);
        const labGrid = createElement('div', { classNames: ['resources-folder-grid'] });
        folderCatalog.filter((folder) => folder.is_system_folder && folder.category_id === category.id).forEach((folder) => labGrid.appendChild(createFolderCard({
          name: folder.name,
          icon: '🧪',
          count: folderResourceCounts[folder.id] ?? 0,
          onClick: () => { state.labSectionId = folder.id; state.yearId = null; state.semesterId = null; state.folderId = null; renderActive(); },
        })));
        section.appendChild(labGrid);
        return section;
      }

      const yearGrid = createElement('div', { classNames: ['resources-folder-grid'] });
      academicStructure.forEach((year) => yearGrid.appendChild(createFolderCard({ name: getYearDisplayLabel(year.year_number), count: groupCount(activeResources, (r) => year.semesters.some((s) => s.id === r.semester_id)), icon: '📅', onClick: () => { state.yearId = year.id; state.semesterId = null; state.folderId = null; state.labSectionId = null; renderActive(); } })));
      section.appendChild(yearGrid);
      return section;
    }

    async function buildHub() {
      const countsResult = await getResourceCounts();
      const counts = countsResult.success ? countsResult.data : { byCategory: {} };
      const cardCategories = categories.map((category) => {
        const meta = getCategoryDisplayMeta(category.slug);
        return { key: category.slug, label: category.name, count: counts.byCategory?.[category.id] || 0, icon: meta.icon, accent: meta.accent, description: category.description };
      });
      return createResourcesPage({ categories: cardCategories, onSelectCategory: (slug) => { state.slug = slug; state.yearId = null; state.semesterId = null; state.folderId = null; state.labSectionId = null; renderActive(); }, onUpload: () => openUploadDialog() });
    }

    const renderActive = async () => {
      const token = ++renderToken;
      const active = state.slug ? categoriesBySlug.get(state.slug) : null;
      const panel = active ? await renderCategory(active) : await buildHub();
      if (token !== renderToken) return;
      const current = layout.contentEl.querySelector('.resources-admin-browser, .resources-hub');
      if (current) current.replaceWith(panel); else layout.contentEl.appendChild(panel);
    };

    await renderActive();
  }

  unmount() {
    this._layout?.destroy();
    this._layout = null;
  }
}

export default AdminResourcesPage;
