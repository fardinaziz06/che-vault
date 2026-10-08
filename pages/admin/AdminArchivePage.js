/**
 * pages/admin/AdminArchivePage.js
 * ─────────────────────────────────────────────────────────────────
 * Admin view of the batch snapshot Archive.
 *
 * Archive is a historical tree, not a normal live category:
 *   Batch → Category → (Lab section) → Academic Year → Semester → Folder → Resources
 *
 * The archive resource row stores archive_folder_id plus persisted historical
 * year/semester/Lab context. Navigation uses that snapshot context first, then
 * archive/source-folder ancestry for older rows. No Storage object is copied by archive;
 * files keep their original storage_path and are signed only when a folder's
 * actual resources are opened.
 */

import { BasePage } from '../common/BasePage.js';
import { createAdminLayout } from '../../layouts/AdminLayout.js';
import { createElement, removeChildren } from '../../utils/dom.js';
import { createEmptyState } from '../../components/common/EmptyState.js';
import { ensureAppShellChrome } from '../../components/common/AppShellChrome.js';
import { ROUTES } from '../../config/routes.config.js';
import {
  getCategories,
  getFullAcademicStructure,
  getArchiveBatches,
  getArchiveTree,
  searchArchiveResources,
  getResourceFileUrl,
  restoreResourceFromArchive,
  getFolderCatalog,
} from '../../services/index.js';
import { getCategoryDisplayMeta } from '../../models/resource.model.js';
import { getYearDisplayLabel, getSemesterDisplayLabel } from '../../config/academic.config.js';
import { logger } from '../../utils/logger.js';
import { createArchiveNavigationIndex } from '../../utils/archiveNavigation.js';
import { createFolderDialog } from '../../components/dashboard/FolderDialog.js';
import { createArchiveResourceDialog } from '../../components/dashboard/ArchiveResourceDialog.js';
import { createArchiveRestoreDialog } from '../../components/dashboard/ArchiveRestoreDialog.js';
import { ALLOWED_RESOURCE_EXTENSIONS } from '../../config/storage.config.js';
import { uploadResourceFile, deleteResourceFile } from '../../services/storage.service.js';
import { createArchiveFolder, createDirectArchiveResource, deleteArchivedResource, updateArchiveFolder, deleteArchiveFolder } from '../../services/archive.service.js';

function makeFolderCard({ name, count = 0, countLabel = null, icon = '📁', onClick, accent = null }) {
  const card = createElement('button', {
    classNames: ['resources-folder-card'],
    attrs: {
      type: 'button',
      'aria-label': countLabel || `${name} (${count} resource${count === 1 ? '' : 's'})`,
      ...(accent ? { style: `--card-accent: var(--${accent})` } : {}),
    },
  });
  card.appendChild(createElement('span', { classNames: ['resources-folder-card-icon'], attrs: { 'aria-hidden': 'true' }, text: icon }));
  const body = createElement('span', { classNames: ['resources-folder-card-body'] });
  body.appendChild(createElement('span', { classNames: ['resources-folder-card-name'], text: name }));
  if (countLabel !== false) body.appendChild(createElement('span', { classNames: ['resources-folder-card-count'], text: countLabel ?? `${count} resource${count === 1 ? '' : 's'}` }));
  card.appendChild(body);
  card.addEventListener('click', onClick);
  return card;
}

function breadcrumb(parts) {
  const nav = createElement('nav', { classNames: ['resources-folder-breadcrumb'], attrs: { 'aria-label': 'Archive navigation' } });
  parts.forEach((part, index) => {
    if (index) nav.appendChild(createElement('span', { classNames: ['resources-folder-breadcrumb-sep'], attrs: { 'aria-hidden': 'true' }, text: '/' }));
    if (part.onClick) {
      const btn = createElement('button', { classNames: ['resources-folder-breadcrumb-link'], attrs: { type: 'button' }, text: part.label });
      btn.addEventListener('click', part.onClick);
      nav.appendChild(btn);
    } else {
      nav.appendChild(createElement('span', { classNames: ['resources-folder-breadcrumb-current'], text: part.label, attrs: { 'aria-current': 'page' } }));
    }
  });
  return nav;
}

function createLoadErrorPanel(message, retry) {
  const section = createElement('section', { classNames: ['resources-category-detail'] });
  section.appendChild(createEmptyState({ icon: '⚠️', title: 'Archive could not be loaded.', message }));
  if (retry) {
    const button = createElement('button', {
      classNames: ['resources-back-link', 'resources-back-link--hub'],
      attrs: { type: 'button' },
      text: 'Retry',
    });
    button.addEventListener('click', retry);
    section.appendChild(button);
  }
  return section;
}

function createLoadingPanel(message = 'Loading archive…') {
  const section = createElement('section', { classNames: ['resources-category-detail'] });
  section.appendChild(createEmptyState({ icon: '🗄️', title: message, message: 'Historical folder structure is being loaded.' }));
  return section;
}

function appendArchiveExit(section) {
  const link = createElement('a', {
    classNames: ['resources-back-link', 'resources-back-link--hub'],
    attrs: { href: ROUTES.ADMIN_RESOURCES, 'data-router-link': '', 'aria-label': 'Back to Resources' },
  });
  const arrow = `<svg viewBox="0 0 24 24" fill="none" width="16" height="16" aria-hidden="true" focusable="false"><path d="M19 12H5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path d="M10 6.5 4.5 12 10 17.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  link.insertAdjacentHTML('afterbegin', arrow);
  link.appendChild(createElement('span', { text: 'Back to Resources' }));
  section.appendChild(createElement('div', { classNames: ['resources-nav-row'] }, [link]));
  return section;
}

export class AdminArchivePage extends BasePage {
  constructor() {
    super({ title: 'Archive Manager' });
    this._layout = null;
  }

  async mount(container) {
    const layout = await createAdminLayout({ route: ROUTES.ADMIN_ARCHIVE, activeRouteId: 'admin-archive', container });
    if (!layout) return;
    this._layout = layout;
    removeChildren(container);
    container.appendChild(layout.el);

    const header = createElement('div', { classNames: ['admin-page-header'] });
    header.appendChild(createElement('h1', { text: 'Archive Manager' }));
    header.appendChild(createElement('p', { text: 'Browse and restore historical Batch snapshots without duplicating Storage files.' }));
    layout.contentEl.appendChild(header);

    const [categoriesResult, structureResult, activeFolderResult] = await Promise.all([getCategories(), getFullAcademicStructure(), getFolderCatalog()]);
    const categories = categoriesResult.success ? categoriesResult.data ?? [] : [];
    const academicStructure = structureResult.success ? structureResult.data ?? [] : [];
    const categoriesBySlug = new Map(categories.map((category) => [category.slug, category]));
    const yearsById = new Map(academicStructure.map((year) => [year.id, year]));
    const semestersById = new Map(academicStructure.flatMap((year) => (year.semesters ?? []).map((semester) => [semester.id, { ...semester, year_number: year.year_number }])));
    const activeFolders = activeFolderResult.success ? activeFolderResult.data ?? [] : [];

    const state = { batchId: '', categorySlug: '', yearId: '', semesterId: '', folderId: '', labSectionId: '' };
    const batchCache = new Map();
    const batchLoadCache = new Map();
    let batchesById = new Map();
    let renderToken = 0;
    let activePanel = null;

    const notify = (message, options) => ensureAppShellChrome().notify(message, options);

    const renderLoadingNow = () => {
      const loading = createLoadingPanel(state.batchId ? 'Loading archived batch…' : 'Loading Archive…');
      if (activePanel?.isConnected) activePanel.replaceWith(loading);
      else layout.contentEl.appendChild(loading);
      activePanel = loading;
    };

    const go = (next) => {
      const candidate = { batchId: '', categorySlug: '', yearId: '', semesterId: '', folderId: '', labSectionId: '', ...next };
      const unchanged = Object.keys(candidate).every((key) => state[key] === candidate[key]);
      if (unchanged && activePanel?.isConnected) return;
      Object.assign(state, candidate);
      renderLoadingNow();
      void render();
    };

    async function getBatchTree(batchId) {
      if (!batchId) return { folders: [], resources: [], sourceFolders: [], subjectContexts: [] };
      if (batchCache.has(batchId)) return batchCache.get(batchId);
      if (batchLoadCache.has(batchId)) return batchLoadCache.get(batchId);

      const load = (async () => {
        const result = await getArchiveTree(batchId);
        if (!result.success) {
          logger.warn('[AdminArchivePage] Failed to load archive tree:', result.error);
          throw new Error(result.error || 'Could not load the archive tree.');
        }
        const value = {
          folders: result.data?.folders ?? [],
          resources: result.data?.resources ?? [],
          sourceFolders: result.data?.sourceFolders ?? [],
          subjectContexts: result.data?.subjectContexts ?? [],
          warnings: result.data?.warnings ?? [],
        };
        batchCache.set(batchId, value);
        return value;
      })();

      batchLoadCache.set(batchId, load);
      try {
        return await load;
      } finally {
        batchLoadCache.delete(batchId);
      }
    }

    async function signArchiveResources(resources) {
      return Promise.all((resources ?? []).map(async (resource) => {
        let publicUrl = null;
        if (resource.storage_path) {
          try {
            publicUrl = await getResourceFileUrl(resource.storage_path);
          } catch (error) {
            logger.warn('[AdminArchivePage] Failed to sign archived resource:', resource.id, error);
          }
        }
        return { ...resource, publicUrl };
      }));
    }

    function resourceGrid(resources) {
      const wrap = createElement('div', { classNames: ['resources-admin-list'] });
      if (!resources.length) {
        wrap.appendChild(createEmptyState({ icon: '🗂️', title: 'No archived resources here.', message: 'This historical folder does not contain any resource snapshots.' }));
        return wrap;
      }
      resources.forEach((resource) => {
        const row = createElement('article', { classNames: ['resources-admin-row'] });
        row.appendChild(createElement('span', { classNames: ['resources-admin-row-icon'], text: resource.file_type ? resource.file_type.toUpperCase() : '↗', attrs: { 'aria-hidden': 'true' } }));
        const main = createElement('div', { classNames: ['resources-admin-row-main'] });
        const title = createElement('div', { classNames: ['resources-admin-row-title'] }, [createElement('span', { text: resource.title })]);
        if (resource.file_type) title.appendChild(createElement('span', { classNames: ['resources-admin-row-type'], text: resource.file_type.toUpperCase() }));
        main.appendChild(title);
        if (resource.description) main.appendChild(createElement('p', { classNames: ['resources-admin-row-description'], text: resource.description }));
        main.appendChild(createElement('p', { classNames: ['resources-admin-row-meta'], text: [resource.subject_id ? 'Subject metadata retained' : 'No subject metadata', resource.external_url ? 'External link' : 'Stored file'].join(' · ') }));
        row.appendChild(main);

        const actions = createElement('div', { classNames: ['resources-admin-row-actions'] });
        const openUrl = resource.publicUrl || resource.external_url;
        if (openUrl) actions.appendChild(createElement('a', { classNames: ['resources-list-item-open'], attrs: { href: openUrl, target: '_blank', rel: 'noopener noreferrer' }, text: 'Open' }));
        if (resource.source_resource_id) {
          const alreadyActive = resource.live_is_active && resource.live_is_archive === false;
          const restore = createElement('button', {
            classNames: ['resources-list-item-restore'],
            attrs: { type: 'button', ...(alreadyActive ? { disabled: '' } : {}) },
            text: alreadyActive ? 'Restored' : 'Restore',
          });
          restore.addEventListener('click', async () => {
            if (alreadyActive) return;
            restore.disabled = true;
            restore.textContent = 'Restoring…';
            const runRestore = async (destination = {}) => {
              const result = await restoreResourceFromArchive(resource.source_resource_id, state.batchId, destination);
              if (!result.success) {
                restore.disabled = false;
                restore.textContent = 'Restore';
                notify(`Couldn't restore “${resource.title}”: ${result.error || 'please try again.'}`, { type: 'error' });
                return;
              }
              notify(`“${resource.title}” restored to the active Vault.`, { type: 'info' });
              batchCache.delete(state.batchId);
              await render();
            };
            if (!resource.restore_academic_year_id || !resource.restore_semester_id) {
              restore.disabled = false;
              restore.textContent = 'Restore';
              const initialLiveLab = activeFolders.some((folder) => folder.id === resource.effective_lab_section_id && folder.is_system_folder)
                ? resource.effective_lab_section_id
                : (activeFolders.some((folder) => folder.id === resource.restore_lab_section_id && folder.is_system_folder) ? resource.restore_lab_section_id : null);
              const dialog = createArchiveRestoreDialog({
                academicStructure,
                folders: activeFolders,
                categoryId: resource.effective_category_id,
                initialYearId: resource.effective_academic_year_id || null,
                initialSemesterId: resource.effective_semester_id || null,
                labSectionId: initialLiveLab,
                onConfirm: (destination) => runRestore(destination),
              });
              layout.contentEl.appendChild(dialog);
              return;
            }
            await runRestore({ academicYearId: resource.restore_academic_year_id, semesterId: resource.restore_semester_id, folderId: resource.restore_folder_id, labSectionId: resource.restore_lab_section_id });
          });
          actions.appendChild(restore);
        }
        const del = createElement('button', { classNames: ['admin-action-btn', 'admin-action-btn--danger'], attrs: { type: 'button' }, text: 'Delete' });
        del.addEventListener('click', async () => {
          if (!window.confirm(`Permanently delete “${resource.title}” from Archive? This also removes its stored file.`)) return;
          del.disabled = true; del.textContent = 'Deleting…';
          const result = await deleteArchivedResource(resource.archive_resource_id || resource.id);
          if (!result.success) { del.disabled = false; del.textContent = 'Delete'; notify(`Couldn't delete “${resource.title}”: ${result.error || 'please try again.'}`, { type: 'error' }); return; }
          notify(`“${resource.title}” deleted from Archive.`, { type: 'info' }); batchCache.delete(state.batchId); await render();
        });
        actions.appendChild(del);
        row.appendChild(actions);
        wrap.appendChild(row);
      });
      return wrap;
    }

    async function renderBatches() {
      const result = await getArchiveBatches();
      if (!result.success) return createLoadErrorPanel(result.error || 'Could not load archive batches.', () => { batchCache.clear(); render(); });
      const batches = result.data ?? [];
      batchesById = new Map(batches.map((batch) => [batch.id, batch]));
      const section = createElement('section', { classNames: ['resources-hub'] });
      appendArchiveExit(section);
      section.appendChild(createElement('div', { classNames: ['resources-hub-header'] }, [createElement('h2', { text: 'Archive Batches' })]));
      const searchWrap = createElement('div', { classNames: ['resources-browser-toolbar'] });
      const searchInput = createElement('input', { attrs: { type: 'search', placeholder: 'Search archived resources…', 'aria-label': 'Search archived resources', style: 'font-family:var(--ff-body);font-size:14px;color:var(--text);background:var(--bg3);border:1px solid var(--border2);border-radius:8px;padding:10px 12px;flex:1;min-width:220px;box-sizing:border-box;' } });
      const searchBtn = createElement('button', { classNames: ['resources-upload-btn'], attrs: { type: 'button' }, text: 'Search Archive' });
      const searchResults = createElement('div');
      const renderSearchResults = (result) => {
        removeChildren(searchResults);
        if (!result.success) { searchResults.appendChild(createEmptyState({ icon: '⚠️', title: 'Archive search failed.', message: result.error || 'Please try again.' })); return; }
        if (!result.data?.length) { searchResults.appendChild(createEmptyState({ icon: '🔎', title: 'No archived resources found.', message: 'Try another title, filename, or description.' })); return; }
        const list = createElement('div', { classNames: ['resources-admin-list'] });
        for (const row of result.data) {
          const item = createElement('article', { classNames: ['resources-admin-row'] });
          item.appendChild(createElement('span', { classNames: ['resources-admin-row-icon'], text: row.file_type?.toUpperCase() || '↗' }));
          const main = createElement('div', { classNames: ['resources-admin-row-main'] });
          main.appendChild(createElement('div', { classNames: ['resources-admin-row-title'] }, [createElement('span', { text: row.title })]));
          main.appendChild(createElement('p', { classNames: ['resources-admin-row-meta'], text: row.file_name || 'Archived resource' }));
          item.appendChild(main);
          const actions = createElement('div', { classNames: ['resources-admin-row-actions'] });
          if (row.storage_path) {
            const open = createElement('button', { classNames: ['resources-list-item-open'], attrs: { type: 'button' }, text: 'Open' });
            open.onclick = async () => { const url = await getResourceFileUrl(row.storage_path); if (url) window.open(url, '_blank', 'noopener'); };
            actions.appendChild(open);
          }
          const locate = createElement('button', { classNames: ['admin-action-btn'], attrs: { type: 'button' }, text: 'Open Batch' });
          locate.onclick = () => go({ batchId: row.archive_batch_id });
          actions.appendChild(locate);
          const del = createElement('button', { classNames: ['admin-action-btn', 'admin-action-btn--danger'], attrs: { type: 'button' }, text: 'Delete' });
          del.onclick = async () => {
            if (!window.confirm(`Permanently delete “${row.title}” from Archive? This also removes its stored file.`)) return;
            del.disabled = true; del.textContent = 'Deleting…';
            const deleted = await deleteArchivedResource(row.id);
            if (!deleted.success) { del.disabled = false; del.textContent = 'Delete'; notify(`Couldn’t delete “${row.title}”: ${deleted.error || 'please try again.'}`, { type: 'error' }); return; }
            notify(`“${row.title}” deleted from Archive.`, { type: 'info' });
            batchCache.delete(row.archive_batch_id);
            removeChildren(searchResults);
            await runSearch();
          };
          actions.appendChild(del);
          item.appendChild(actions);
          list.appendChild(item);
        }
        searchResults.appendChild(list);
      };
      // The Search Archive button can never fail silently: a rejected or failed
      // search, or results that cannot be drawn, always end in a visible message,
      // and the button is disabled while a search is in flight.
      let searching = false;
      const runSearch = async () => {
        if (searching) return;
        searching = true;
        searchBtn.disabled = true;
        try {
          let result;
          try {
            result = await searchArchiveResources(searchInput.value);
          } catch (searchError) {
            logger.error('[AdminArchivePage] Archive search failed:', searchError);
            result = { success: false, error: searchError?.message };
          }
          try {
            renderSearchResults(result);
          } catch (renderError) {
            logger.error('[AdminArchivePage] Archive search results could not be displayed:', renderError);
            removeChildren(searchResults);
            searchResults.appendChild(createEmptyState({ icon: '⚠️', title: 'Archive search failed.', message: 'The results could not be displayed. Please try again.' }));
          }
        } finally {
          searching = false;
          searchBtn.disabled = false;
        }
      };
      searchBtn.addEventListener('click', runSearch); searchInput.addEventListener('keydown', (e)=>{ if(e.key==='Enter') runSearch(); });
      searchWrap.appendChild(searchInput); searchWrap.appendChild(searchBtn); section.appendChild(searchWrap); section.appendChild(searchResults);
      const grid = createElement('div', { classNames: ['resources-folder-grid'] });
      batches.forEach((batch) => {
        const cached = batchCache.get(batch.id);
        const count = cached ? cached.resources.length : 0;
        const countLabel = cached ? `${count} archived resource${count === 1 ? '' : 's'}` : 'Historical snapshot';
        grid.appendChild(makeFolderCard({ name: batch.name, count, countLabel, icon: '🗄️', accent: 'text3', onClick: () => go({ batchId: batch.id }) }));
      });
      section.appendChild(grid);
      if (!batches.length) section.appendChild(createEmptyState({ icon: '🗄️', title: 'No archive batches yet.', message: 'Create a Batch while archiving a resource or semester from the Resource Manager.' }));
      return section;
    }


    function openArchiveFolderDialog({ batchId, categoryId, academicYearId, semesterId, parentArchiveFolderId = null, labSectionId = null, onDone }) {
      const dialog = createFolderDialog({ mode: 'create', allowTopLevel: true, onConfirm: async ({ name }) => {
        const result = await createArchiveFolder({ batchId, name, categoryId, academicYearId, semesterId, parentArchiveFolderId, labSectionId });
        if (!result.success) notify(`Couldn't create the archive folder: ${result.error || 'please try again.'}`, { type: 'error' });
        else { notify(`Archive folder “${name}” created.`, { type: 'info' }); batchCache.delete(batchId); onDone?.(); }
      }});
      layout.contentEl.appendChild(dialog);
    }

    function openDirectArchiveUpload({ batchId, archiveFolderId = null, categoryId = null, academicYearId = null, semesterId = null, labSectionId = null, tree, onDone }) {
      const dialog = createArchiveResourceDialog({
        categories, academicStructure, archiveFolders: tree.folders ?? [],
        allowedExtensions: ALLOWED_RESOURCE_EXTENSIONS,
        allowedExtensionsDisplay: ALLOWED_RESOURCE_EXTENSIONS.map((x) => `.${x}`).join(', '),
        initialValues: { categoryId, academicYearId, semesterId, archiveFolderId, labSectionId },
        onSubmit: async (values) => {
          let uploadedFile = null;
          if (values.file) {
            const category = categoriesBySlug.get(categories.find((c) => c.id === values.categoryId)?.slug);
            const year = yearsById.get(values.academicYearId);
            const sem = semestersById.get(values.semesterId);
            const upload = await uploadResourceFile(values.file, { isArchive: true, academicYear: { id: year.id, yearNumber: year.year_number }, semester: { id: sem.id, semesterNumber: sem.semester_number, semesterType: sem.semester_type }, category: category ?? categories.find((c) => c.id === values.categoryId) });
            if (!upload.success) return upload;
            uploadedFile = upload.data;
          }
          const result = await createDirectArchiveResource({ batchId, title: values.title, description: values.description || null, categoryId: values.categoryId, academicYearId: values.academicYearId, semesterId: values.semesterId, labSectionId: values.labSectionId, archiveFolderId: values.archiveFolderId, subjectId: values.subjectId, externalUrl: values.externalUrl, uploadedBy: layout.user?.id ?? null, uploadedFile });
          if (!result.success && uploadedFile) await deleteResourceFile(uploadedFile.path);
          if (result.success) { notify(`“${values.title}” uploaded to Archive.`, { type: 'info' }); batchCache.delete(batchId); onDone?.(); }
          return result;
        },
      });
      layout.contentEl.appendChild(dialog);
    }

    async function renderBatch(batch, tree) {
      const index = createArchiveNavigationIndex(tree);

      if (!state.categorySlug) {
        const section = createElement('section', { classNames: ['resources-category-detail'] });
        section.appendChild(breadcrumb([{ label: 'Archive', onClick: () => go({}) }, { label: batch.name }]));
        appendArchiveExit(section);
        const batchToolbar = createElement('div', { classNames: ['resources-browser-toolbar'] });
        const directUpload = createElement('button', { classNames: ['resources-upload-btn'], attrs: { type: 'button' }, text: '+ Upload to Archive' });
        directUpload.addEventListener('click', () => openDirectArchiveUpload({ batchId: batch.id, tree, onDone: () => render() }));
        batchToolbar.appendChild(directUpload);
        section.appendChild(batchToolbar);
        section.appendChild(createElement('div', { classNames: ['resources-detail-header'] }, [
          createElement('span', { classNames: ['resources-detail-icon'], attrs: { 'aria-hidden': 'true' }, text: '🗄️' }),
          createElement('div', {}, [createElement('h2', { text: batch.name }), createElement('p', { text: 'Independent archive destination. Resources and folders are managed separately from the active Vault.' })]),
        ]));
        const grid = createElement('div', { classNames: ['resources-category-grid'] });
        categories.forEach((category) => {
          const count = index.countResources({ categoryId: category.id });
          const meta = getCategoryDisplayMeta(category.slug);
          grid.appendChild(makeFolderCard({ name: category.name, count, icon: meta.icon, accent: meta.accent, onClick: () => go({ batchId: batch.id, categorySlug: category.slug }) }));
        });
        section.appendChild(grid);
        return section;
      }

      const category = categoriesBySlug.get(state.categorySlug);
      if (!category) return createLoadErrorPanel('That archived category is no longer available.', () => go({ batchId: batch.id }));

      const section = createElement('section', { classNames: ['resources-category-detail'] });
      appendArchiveExit(section);
      const categoryFolders = index.getFoldersForCategory(category.id);
      const categoryResources = index.getResourcesForCategory(category.id);
      const folderCounts = index.folderResourceCounts;
      const categoryRoot = () => ({ batchId: batch.id, categorySlug: category.slug });

      section.appendChild(breadcrumb([
        { label: 'Archive', onClick: () => go({}) },
        { label: batch.name, onClick: () => go({ batchId: batch.id }) },
        { label: category.name },
      ]));
      section.appendChild(createElement('div', { classNames: ['resources-detail-header'] }, [
        createElement('span', { classNames: ['resources-detail-icon'], attrs: { 'aria-hidden': 'true' }, text: getCategoryDisplayMeta(category.slug).icon }),
        createElement('div', {}, [createElement('h2', { text: category.name }), createElement('p', { text: 'Independent Archive category. Folders are optional and are not inherited from the active Vault.' })]),
      ]));
      const categoryToolbar = createElement('div', { classNames: ['resources-browser-toolbar'] });
      const uploadArchiveBtn = createElement('button', { classNames: ['resources-upload-btn'], attrs: { type: 'button' }, text: '+ Upload to Archive' });
      uploadArchiveBtn.addEventListener('click', () => openDirectArchiveUpload({ batchId: batch.id, categoryId: category.id, tree, onDone: () => render() }));
      categoryToolbar.appendChild(uploadArchiveBtn);
      section.appendChild(categoryToolbar);
      if (tree.warnings?.length) {
        section.appendChild(createElement('div', { classNames: ['resources-admin-warning'] }, [
          createElement('strong', { text: 'Archive data warning' }),
          createElement('p', { text: tree.warnings.join(' ') }),
        ]));
      }

      if (category.slug === 'lab' && !state.labSectionId) {
        const grid = createElement('div', { classNames: ['resources-folder-grid'] });
        index.getSystemFolders(category.id).forEach((folder) => grid.appendChild(makeFolderCard({ name: folder.name, icon: '🧪', count: folderCounts[folder.id] ?? 0, onClick: () => go({ ...categoryRoot(), labSectionId: folder.id }) })));
        section.appendChild(grid);
        if (!grid.childElementCount) section.appendChild(createEmptyState({ icon: '🧪', title: 'No Lab sections in this snapshot.', message: 'The archived batch did not contain the fixed Lab sections.' }));
        return section;
      }

      if (state.folderId) {
        const folder = index.folderById.get(state.folderId);
        if (!folder) return createLoadErrorPanel('That archived folder is no longer available in this batch.', () => go(categoryRoot()));
        const context = index.getFolderContext(folder.id);
        const children = index.getChildFolders(folder.id, category.id);
        const resourcesHere = await signArchiveResources(index.getDirectResources(folder.id).map((resource) => ({
          ...resource,
          archive_resource_id: resource.id,
          id: resource.source_resource_id || resource.id,
          category_id: resource.effective_category_id,
          folder_id: resource.archive_folder_id,
          academic_year_id: resource.effective_academic_year_id,
          semester_id: resource.effective_semester_id,
        })));

        const parts = [
          { label: 'Archive', onClick: () => go({}) },
          { label: batch.name, onClick: () => go({ batchId: batch.id }) },
          { label: category.name, onClick: () => go(categoryRoot()) },
        ];
        if (context.labSectionId) parts.push({ label: index.folderById.get(context.labSectionId)?.name ?? 'Lab Section', onClick: () => go({ ...categoryRoot(), labSectionId: context.labSectionId }) });
        const year = yearsById.get(context.academicYearId);
        const semester = semestersById.get(context.semesterId);
        if (year) parts.push({ label: getYearDisplayLabel(year.year_number), onClick: () => go({ ...categoryRoot(), yearId: context.academicYearId, labSectionId: context.labSectionId }) });
        if (semester) parts.push({ label: getSemesterDisplayLabel(semester), onClick: () => go({ ...categoryRoot(), yearId: context.academicYearId, semesterId: context.semesterId, labSectionId: context.labSectionId }) });
        parts.push({ label: folder.name });
        section.appendChild(breadcrumb(parts));

        const folderHeader = createElement('div', { classNames: ['resources-folder-detail-header'] });
        folderHeader.appendChild(createElement('span', { classNames: ['resources-folder-detail-icon'], attrs: { 'aria-hidden': 'true' }, text: '📁' }));
        const folderHeaderText = createElement('div');
        folderHeaderText.appendChild(createElement('h3', { text: folder.name }));
        const folderCount = folderCounts[folder.id] ?? 0;
        folderHeaderText.appendChild(createElement('p', { text: `${folderCount} resource${folderCount === 1 ? '' : 's'}` }));
        folderHeader.appendChild(folderHeaderText);

        const folderActions = createElement('div', { classNames: ['resources-folder-actions'] });
        if (!folder.is_system_folder) {
          const rename = createElement('button', { classNames: ['admin-action-btn'], attrs: { type: 'button' }, text: 'Rename' });
          rename.addEventListener('click', () => {
            const dialog = createFolderDialog({
              mode: 'rename',
              initialName: folder.name,
              onConfirm: async ({ name }) => {
                const result = await updateArchiveFolder(folder.id, { name });
                if (!result.success) {
                  notify(`Couldn't rename the archive folder: ${result.error || 'please try again.'}`, { type: 'error' });
                  return;
                }
                notify(`Archive folder renamed to “${name}”.`, { type: 'info' });
                batchCache.delete(batch.id);
                await render();
              },
            });
            layout.contentEl.appendChild(dialog);
          });

          const del = createElement('button', { classNames: ['admin-action-btn', 'admin-action-btn--danger'], attrs: { type: 'button' }, text: 'Delete' });
          del.addEventListener('click', async () => {
            if (!window.confirm(`Delete archive folder “${folder.name}”? The folder must be empty first; archived resources are not deleted by this action.`)) return;
            del.disabled = true;
            del.textContent = 'Deleting…';
            const result = await deleteArchiveFolder(folder.id);
            if (!result.success) {
              del.disabled = false;
              del.textContent = 'Delete';
              notify(result.error || 'Archive folder could not be deleted.', { type: 'error' });
              return;
            }
            notify(`Archive folder “${folder.name}” deleted.`, { type: 'info' });
            batchCache.delete(batch.id);
            const parent = folder.parent_archive_folder_id ? index.folderById.get(folder.parent_archive_folder_id) : null;
            if (parent && !parent.is_system_folder) {
              const parentContext = index.getFolderContext(parent.id);
              go({ ...categoryRoot(), yearId: parentContext.academicYearId, semesterId: parentContext.semesterId, folderId: parent.id, labSectionId: parentContext.labSectionId });
            } else {
              go({ ...categoryRoot(), yearId: context.academicYearId, semesterId: context.semesterId, labSectionId: context.labSectionId });
            }
          });
          folderActions.appendChild(rename);
          folderActions.appendChild(del);
        }
        folderHeader.appendChild(folderActions);
        section.appendChild(folderHeader);

        const folderToolbar = createElement('div', { classNames: ['resources-browser-toolbar'] });
        const addArchiveFolder = createElement('button', { classNames: ['resources-upload-btn'], attrs: { type: 'button' }, text: '+ New Archive Folder' });
        addArchiveFolder.addEventListener('click', () => openArchiveFolderDialog({ batchId: batch.id, categoryId: context.categoryId, academicYearId: context.academicYearId, semesterId: context.semesterId, parentArchiveFolderId: folder.id, labSectionId: context.labSectionId, onDone: () => render() }));
        folderToolbar.appendChild(addArchiveFolder);
        const uploadHere = createElement('button', { classNames: ['admin-action-btn'], attrs: { type: 'button' }, text: '+ Upload Here' });
        uploadHere.addEventListener('click', () => openDirectArchiveUpload({ batchId: batch.id, archiveFolderId: folder.id, categoryId: context.categoryId, academicYearId: context.academicYearId, semesterId: context.semesterId, labSectionId: context.labSectionId, tree, onDone: () => render() }));
        folderToolbar.appendChild(uploadHere);
        section.appendChild(folderToolbar);

        if (children.length) {
          const grid = createElement('div', { classNames: ['resources-folder-grid'] });
          children.forEach((child) => {
            const childContext = index.getFolderContext(child.id);
            grid.appendChild(makeFolderCard({
              name: child.name,
              count: folderCounts[child.id] ?? 0,
              onClick: () => go({ ...categoryRoot(), yearId: childContext.academicYearId, semesterId: childContext.semesterId, folderId: child.id, labSectionId: childContext.labSectionId }),
            }));
          });
          section.appendChild(grid);
        }
        section.appendChild(resourceGrid(resourcesHere));
        return section;
      }

      if (state.yearId && state.semesterId) {
        const parentFolderId = category.slug === 'lab' ? state.labSectionId : null;
        const folders = index.getFoldersAt({ categoryId: category.id, academicYearId: state.yearId, semesterId: state.semesterId, parentFolderId });
        const grid = createElement('div', { classNames: ['resources-folder-grid'] });
        folders.forEach((folder) => grid.appendChild(makeFolderCard({
          name: folder.name,
          count: folderCounts[folder.id] ?? 0,
          onClick: () => go({ ...categoryRoot(), yearId: state.yearId, semesterId: state.semesterId, folderId: folder.id, labSectionId: state.labSectionId }),
        })));
        section.appendChild(grid);
        const semesterToolbar = createElement('div', { classNames: ['resources-browser-toolbar'] });
        const addArchiveFolder = createElement('button', { classNames: ['resources-upload-btn'], attrs: { type: 'button' }, text: '+ New Archive Folder' });
        addArchiveFolder.addEventListener('click', () => openArchiveFolderDialog({ batchId: batch.id, categoryId: category.id, academicYearId: state.yearId, semesterId: state.semesterId, parentArchiveFolderId: category.slug === 'lab' ? state.labSectionId : null, labSectionId: state.labSectionId, onDone: () => render() }));
        semesterToolbar.appendChild(addArchiveFolder);
        const uploadSemester = createElement('button', { classNames: ['admin-action-btn'], attrs: { type: 'button' }, text: '+ Upload Here' });
        uploadSemester.addEventListener('click', () => openDirectArchiveUpload({ batchId: batch.id, categoryId: category.id, academicYearId: state.yearId, semesterId: state.semesterId, labSectionId: state.labSectionId, tree, onDone: () => render() }));
        semesterToolbar.appendChild(uploadSemester);
        section.appendChild(semesterToolbar);
        const scope = { categoryId: category.id, academicYearId: state.yearId, semesterId: state.semesterId, labSectionId: state.labSectionId };
        const looseResources = index.getResourcesOutsideFolders(folders.map((folder) => folder.id), scope);
        if (looseResources.length) {
          section.appendChild(createElement('h3', { classNames: ['resources-browser-subheading'], text: 'Other archived resources' }));
          section.appendChild(resourceGrid(await signArchiveResources(looseResources.map((resource) => ({
            ...resource,
            id: resource.source_resource_id || resource.id,
            category_id: resource.effective_category_id,
            folder_id: resource.archive_folder_id,
            academic_year_id: resource.effective_academic_year_id,
            semester_id: resource.effective_semester_id,
          })))));
        } else if (!folders.length) {
          section.appendChild(createEmptyState({ icon: '📁', title: 'No archived folders here.', message: 'This snapshot did not contain folders at this location.' }));
        }
        return section;
      }

      if (state.yearId) {
        const year = yearsById.get(state.yearId);
        const grid = createElement('div', { classNames: ['resources-folder-grid'] });
        (year?.semesters ?? []).forEach((semester) => grid.appendChild(makeFolderCard({
          name: getSemesterDisplayLabel(semester),
          icon: '📅',
          count: index.countResources({ categoryId: category.id, academicYearId: state.yearId, semesterId: semester.id, labSectionId: state.labSectionId }),
          onClick: () => go({ ...categoryRoot(), yearId: state.yearId, semesterId: semester.id, labSectionId: state.labSectionId }),
        })));
        section.appendChild(grid);
        const yearResources = index.getResources({ categoryId: category.id, academicYearId: state.yearId, labSectionId: state.labSectionId });
        if (!(year?.semesters ?? []).length && yearResources.length) {
          section.appendChild(createElement('h3', { classNames: ['resources-browser-subheading'], text: 'Archived resources' }));
          section.appendChild(resourceGrid(await signArchiveResources(yearResources.map((resource) => ({
            ...resource,
            id: resource.source_resource_id || resource.id,
            category_id: resource.effective_category_id,
            folder_id: resource.archive_folder_id,
            academic_year_id: resource.effective_academic_year_id,
            semester_id: resource.effective_semester_id,
          })))));
        }
        return section;
      }

      const yearIds = index.getAcademicYearIds(category.id, state.labSectionId);
      const years = yearIds.map((id) => yearsById.get(id)).filter(Boolean).sort((a, b) => a.year_number - b.year_number);
      const grid = createElement('div', { classNames: ['resources-folder-grid'] });
      years.forEach((year) => grid.appendChild(makeFolderCard({
        name: getYearDisplayLabel(year.year_number),
        icon: '📅',
        count: index.countResources({ categoryId: category.id, academicYearId: year.id, labSectionId: state.labSectionId }),
        onClick: () => go({ ...categoryRoot(), yearId: year.id, labSectionId: state.labSectionId }),
      })));
      section.appendChild(grid);
      if (!years.length) {
        if (categoryResources.length) {
          section.appendChild(createElement('h3', { classNames: ['resources-browser-subheading'], text: 'Archived resources without academic mapping' }));
          section.appendChild(resourceGrid(await signArchiveResources(categoryResources.map((resource) => ({
            ...resource,
            id: resource.source_resource_id || resource.id,
            category_id: resource.effective_category_id,
            folder_id: resource.archive_folder_id,
            academic_year_id: resource.effective_academic_year_id,
            semester_id: resource.effective_semester_id,
          })))));
        } else {
          section.appendChild(createEmptyState({ icon: '📅', title: 'No archived academic structure found.', message: 'This batch does not contain year-linked archive folders for this category.' }));
        }
      }
      return section;
    }

    async function render() {
      const token = ++renderToken;
      try {
        let next;
        if (!state.batchId) {
          next = await renderBatches();
        } else {
          const cachedBatch = batchesById.get(state.batchId);
          let batch = cachedBatch;
          if (!batch) {
            const batchListResult = await getArchiveBatches();
            if (!batchListResult.success) throw new Error(batchListResult.error || 'Could not load archive batches.');
            batchesById = new Map((batchListResult.data ?? []).map((item) => [item.id, item]));
            batch = batchesById.get(state.batchId);
          }
          if (!batch) throw new Error('The requested archive batch no longer exists.');
          const tree = await getBatchTree(state.batchId);
          next = await renderBatch(batch, tree);
        }
        if (token !== renderToken) return;
        if (activePanel?.isConnected) activePanel.replaceWith(next);
        else layout.contentEl.appendChild(next);
        activePanel = next;
      } catch (error) {
        if (token !== renderToken) return;
        logger.error('[AdminArchivePage] Archive render failed:', error);
        const next = createLoadErrorPanel(error?.message || 'An unexpected error occurred while loading the archive.', () => {
          if (state.batchId) { batchCache.delete(state.batchId); batchLoadCache.delete(state.batchId); }
          render();
        });
        if (activePanel?.isConnected) activePanel.replaceWith(next);
        else layout.contentEl.appendChild(next);
        activePanel = next;
      }
    }

    await render();
  }

  unmount() {
    this._layout?.destroy();
    this._layout = null;
  }
}

export default AdminArchivePage;
