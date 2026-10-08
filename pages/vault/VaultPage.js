/**
 * pages/vault/VaultPage.js
 * ─────────────────────────────────────────────────────────────────
 * Student Resource Vault — folder-first navigation.
 *
 * Active Vault:
 *   Category → Academic Year → Semester → Folder → Resources
 *
 * Lab:
 *   Lab → fixed section → Academic Year → Semester → Folder → Resources
 *
 * Archive:
 *   Archive → Batch → Category → (Lab section) → Academic Year →
 *   Semester → Folder → Resources
 *
 * The page deliberately reuses the existing category cards, resource cards,
 * typography, colors, shell, membership gate, and animated background. The
 * new navigation is a data-model change, not a visual redesign.
 */

import { BasePage } from '../common/BasePage.js';
import { createElement, removeChildren } from '../../utils/dom.js';
import {
  getCategories,
  getResourceCounts,
  getResources,
  getCurrentUser,
  getMyClaimedStudent,
  getResourceFileUrl,
  getFullAcademicStructure,
  getFolderCatalog,
  getArchiveBatches,
  getArchiveTree,
  permissions,
} from '../../services/index.js';
import { getCategoryDisplayMeta, ARCHIVE_VIRTUAL_CATEGORY } from '../../models/resource.model.js';
import { getYearDisplayLabel, getSemesterDisplayLabel } from '../../config/academic.config.js';
import { createResourcesPage } from '../../components/dashboard/ResourcesPage.js';
import { createResourceCard, createResourceCardSkeleton } from '../../components/vault/ResourceCard.js';
import { createResourceAccessGate } from '../../components/vault/ResourceAccessGate.js';
import { createEmptyState } from '../../components/common/EmptyState.js';
import {
  getHistoryViewState,
  pushHistoryViewState,
  replaceHistoryViewState,
} from '../../services/navigationState.service.js';
import { logger } from '../../utils/logger.js';
import { buildFolderResourceCounts } from '../../utils/folderCounts.js';
import { createArchiveNavigationIndex } from '../../utils/archiveNavigation.js';

const HISTORY_NAMESPACE = 'vault';
const SKELETON_COUNT = 8;

const NAV_DEFAULTS = Object.freeze({
  category: '',
  yearId: '',
  semesterId: '',
  folderId: '',
  labSectionId: '',
  archiveBatchId: '',
});

/**
 * Fresh Archive navigation states. EVERY Archive transition is built from
 * these two functions — never from the live `state` — so entering a
 * category (e.g. Lab) cannot inherit a Lab section, year, semester or
 * folder from wherever the user was before: Archive → Batch → Lab → Lab
 * Notes → Folder → Back to Archive → Lab always lands on the Lab sections.
 */
export function createArchiveBatchRootState(batchId = '') {
  return { ...NAV_DEFAULTS, category: 'archive', archiveBatchId: batchId };
}

export function createArchiveCategoryEntryState(categorySlug, batchId) {
  return { ...NAV_DEFAULTS, category: categorySlug, archiveBatchId: batchId };
}

const ARROW_SVG = `<svg viewBox="0 0 24 24" fill="none" width="16" height="16" aria-hidden="true" focusable="false">
  <path d="M19 12H5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>
  <path d="M10 6.5 4.5 12 10 17.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;

const VAULT_HUB_LINKS = Object.freeze([
  { id: 'dashboard', label: 'Dashboard', icon: '🏠', href: '/pages/vault', current: true },
  { id: 'search', label: 'Search', icon: '🔎', href: '/pages/search', routerLink: true },
  { id: 'academic', label: 'Academic Manager', icon: '🎓', href: '/admin/academic' },
  { id: 'archive', label: 'Archive', icon: '🗄️', href: '/admin/archive' },
  { id: 'management-center', label: 'Management Center', icon: '🛠️', href: '/admin' },
]);

function createVaultHubNav() {
  const nav = createElement('nav', {
    classNames: ['vault-hub-nav'],
    attrs: { 'aria-label': 'Vault sections' },
  });

  VAULT_HUB_LINKS.forEach((item) => {
    nav.appendChild(createElement('a', {
      classNames: item.current ? ['vault-hub-link', 'is-current'] : ['vault-hub-link'],
      attrs: {
        href: item.href,
        ...(item.current ? { 'aria-current': 'page' } : {}),
        ...(item.routerLink ? { 'data-router-link': '' } : {}),
      },
    }, [
      createElement('span', { attrs: { 'aria-hidden': 'true' }, text: item.icon }),
      createElement('span', { text: item.label }),
    ]));
  });
  return nav;
}

function createFolderCard({ name, count = 0, countLabel = null, icon = '📁', onClick, accent = null }) {
  const card = createElement('button', {
    classNames: ['vault-folder-card'],
    attrs: {
      type: 'button',
      'aria-label': `Open ${name} (${count} resource${count === 1 ? '' : 's'})`,
      ...(accent ? { style: `--card-accent: var(--${accent})` } : {}),
    },
  });
  card.appendChild(createElement('span', { classNames: ['vault-folder-card-icon'], attrs: { 'aria-hidden': 'true' }, text: icon }));
  const text = createElement('span', { classNames: ['vault-folder-card-text'] });
  text.appendChild(createElement('span', { classNames: ['vault-folder-card-name'], text: name }));
  if (countLabel !== false) text.appendChild(createElement('span', { classNames: ['vault-folder-card-count'], text: countLabel ?? `${count} resource${count === 1 ? '' : 's'}` }));
  card.appendChild(text);
  card.addEventListener('click', onClick);
  return card;
}

function createBreadcrumb(parts) {
  const nav = createElement('nav', {
    classNames: ['vault-folder-breadcrumb'],
    attrs: { 'aria-label': 'Vault navigation' },
  });
  parts.forEach((part, index) => {
    if (index) nav.appendChild(createElement('span', { classNames: ['vault-folder-breadcrumb-sep'], attrs: { 'aria-hidden': 'true' }, text: '/' }));
    if (part.onClick) {
      const button = createElement('button', { classNames: ['vault-folder-breadcrumb-link'], attrs: { type: 'button' }, text: part.label });
      button.addEventListener('click', part.onClick);
      nav.appendChild(button);
    } else {
      nav.appendChild(createElement('span', { classNames: ['vault-folder-breadcrumb-current'], attrs: { 'aria-current': 'page' }, text: part.label }));
    }
  });
  return nav;
}

function countResources(resources, predicate) {
  let count = 0;
  for (const resource of resources) if (predicate(resource)) count += 1;
  return count;
}

function normalizeLegacySemester(number, academicStructure) {
  const target = Number(number);
  if (!Number.isInteger(target)) return '';
  for (const year of academicStructure) {
    const semester = (year.semesters ?? []).find((item) => Number(item.semester_number) === target);
    if (semester) return { yearId: year.id, semesterId: semester.id };
  }
  return '';
}

function parseQuery(search, academicStructure, categoriesBySlug) {
  const params = new URLSearchParams(search);
  const state = { ...NAV_DEFAULTS };
  const category = params.get('category') || '';
  if (category && categoriesBySlug.has(category)) state.category = category;

  const yearNumber = Number(params.get('year'));
  if (Number.isInteger(yearNumber)) {
    const year = academicStructure.find((row) => Number(row.year_number) === yearNumber);
    if (year) state.yearId = year.id;
  }

  const semesterNumber = Number(params.get('semester'));
  if (Number.isInteger(semesterNumber)) {
    const resolved = normalizeLegacySemester(semesterNumber, academicStructure);
    if (resolved) {
      state.yearId = resolved.yearId;
      state.semesterId = resolved.semesterId;
    }
  }
  return state;
}

function makeViewState(state) {
  return {
    category: state.category || '',
    yearId: state.yearId || '',
    semesterId: state.semesterId || '',
    folderId: state.folderId || '',
    labSectionId: state.labSectionId || '',
    archiveBatchId: state.archiveBatchId || '',
  };
}

function isValidView(state, { categoriesBySlug, yearsById, semestersById, folders }) {
  if (state.category && !categoriesBySlug.has(state.category) && state.category !== ARCHIVE_VIRTUAL_CATEGORY.slug) return false;
  if (state.yearId && !yearsById.has(state.yearId)) return false;
  if (state.semesterId && !semestersById.has(state.semesterId)) return false;
  if (state.folderId && !folders.some((folder) => folder.id === state.folderId)) return false;
  return true;
}

export class VaultPage extends BasePage {
  constructor() {
    super({ title: 'Vault' });
    this._vaultBgRafId = null;
    this._vaultBgResizeHandler = null;
  }

  async mount(container) {
    removeChildren(container);

    const page = createElement('div', { classNames: ['vault-page'] });
    const bgCanvas = createElement('canvas', { attrs: { id: 'vault-bg-canvas', 'aria-hidden': 'true' } });
    page.appendChild(bgCanvas);

    const header = createElement('header', { classNames: ['vault-header'] });
    header.appendChild(createElement('a', { classNames: ['vault-home-link'], attrs: { href: '/', 'aria-label': 'ChE Vault home' } }, [
      createElement('span', { attrs: { 'aria-hidden': 'true' }, text: '←' }),
      createElement('span', { text: 'Home' }),
    ]));
    header.appendChild(createElement('p', { classNames: ['vault-eyebrow'], text: 'RUET · Chemical Engineering' }));
    header.appendChild(createElement('h1', { text: 'Resource Library' }));
    header.appendChild(createElement('p', { classNames: ['vault-subtitle'], text: 'Browse by category, or search the whole library in one place.' }));

    const orb = createElement('div', { classNames: ['vault-orb'], attrs: { 'aria-hidden': 'true' } }, [
      createElement('div', { classNames: ['vault-orb-ring', 'vault-orb-ring--1'] }),
      createElement('div', { classNames: ['vault-orb-ring', 'vault-orb-ring--2'] }),
      createElement('div', { classNames: ['vault-orb-ring', 'vault-orb-ring--3'] }),
      createElement('div', { classNames: ['vault-orb-core'] }),
    ]);
    page.appendChild(createElement('div', { classNames: ['vault-header-row'] }, [header, createVaultHubNav(), orb]));

    const scopeEl = createElement('div', { classNames: ['vault-semester-scope-slot'] });
    page.appendChild(scopeEl);
    const mainEl = createElement('div', { classNames: ['vault-main'] });
    page.appendChild(mainEl);
    container.appendChild(page);
    this._mountBackgroundCanvas(bgCanvas);

    const user = await getCurrentUser();
    let authorized = permissions.isAdmin(user);
    if (!authorized && user) {
      const claimedResult = await getMyClaimedStudent();
      authorized = claimedResult.success && Boolean(claimedResult.data);
    }
    if (!authorized) {
      mainEl.appendChild(createResourceAccessGate({ signedIn: Boolean(user) }));
      return;
    }

    const [categoriesResult, structureResult, foldersResult] = await Promise.all([
      getCategories(),
      getFullAcademicStructure(),
      getFolderCatalog(),
    ]);
    const categories = categoriesResult.success ? categoriesResult.data : [];
    const academicStructure = structureResult.success ? structureResult.data : [];
    const folders = foldersResult.success ? foldersResult.data : [];

    const categoriesBySlug = new Map(categories.map((category) => [category.slug, category]));
    categoriesBySlug.set(ARCHIVE_VIRTUAL_CATEGORY.slug, ARCHIVE_VIRTUAL_CATEGORY);
    const yearsById = new Map(academicStructure.map((year) => [year.id, year]));
    const semestersById = new Map(academicStructure.flatMap((year) => (year.semesters ?? []).map((semester) => [semester.id, { ...semester, year_number: year.year_number }])));

    const queryState = parseQuery(window.location.search, academicStructure, categoriesBySlug);
    const historyState = getHistoryViewState(HISTORY_NAMESPACE);
    let state = isValidView(historyState ?? {}, { categoriesBySlug, yearsById, semestersById, folders })
      ? { ...NAV_DEFAULTS, ...(historyState ?? {}) }
      : { ...NAV_DEFAULTS, ...queryState };

    let activePanel = null;
    let renderToken = 0;
    const archiveCache = new Map();
    const archiveLoadCache = new Map();

    const go = (nextState, { push = true } = {}) => {
      state = { ...NAV_DEFAULTS, ...nextState };
      if (push) pushHistoryViewState(HISTORY_NAMESPACE, makeViewState(state));
      render();
    };

    replaceHistoryViewState(HISTORY_NAMESPACE, makeViewState(state));

    async function withSignedUrls(resources) {
      return Promise.all((resources ?? []).map(async (resource) => {
        let publicUrl = null;
        if (resource.storage_path) {
          try {
            publicUrl = await getResourceFileUrl(resource.storage_path);
          } catch (error) {
            logger.warn('[VaultPage] Failed to sign resource:', resource.id, error);
          }
        }
        return { ...resource, publicUrl };
      }));
    }

    function getFolderChildren({ categoryId, yearId, semesterId, parentFolderId = null }) {
      return folders.filter((folder) => (
        !folder.is_system_folder
        && folder.category_id === categoryId
        && folder.academic_year_id === yearId
        && folder.semester_id === semesterId
        && (folder.parent_folder_id || null) === (parentFolderId || null)
      ));
    }

    function getLabSections(categoryId) {
      return folders.filter((folder) => folder.is_system_folder && folder.category_id === categoryId);
    }

    function belongsToLabSection(resource, sectionId, folderRows = folders) {
      if (!resource || !sectionId) return false;
      if (resource.lab_section_id === sectionId) return true;
      if (!resource.folder_id) return false;
      const byId = new Map(folderRows.map((folder) => [folder.id, folder]));
      let current = byId.get(resource.folder_id);
      const seen = new Set();
      while (current && !seen.has(current.id)) {
        seen.add(current.id);
        if (current.id === sectionId) return true;
        current = byId.get(current.parent_folder_id);
      }
      return false;
    }

    function renderResourceGrid(resources, title) {
      const grid = createElement('div', { classNames: ['vault-resource-grid'], attrs: { 'aria-label': title } });
      if (!resources.length) {
        grid.appendChild(createEmptyState({
          icon: '🗂️',
          title: 'No resources yet.',
          message: 'There are no resources in this folder right now.',
        }));
        return grid;
      }
      resources.forEach((resource) => grid.appendChild(createResourceCard(resource)));
      return grid;
    }

    async function loadActiveCategoryResources(category) {
      const result = await getResources({ categoryId: category.id, isArchive: false, activeOnly: true, orderBy: 'newest' });
      if (!result.success) {
        logger.warn('[VaultPage] Failed to load category resources:', result.error);
        return [];
      }
      return withSignedUrls(result.data ?? []);
    }

    function makeCategoryHeader(category) {
      const meta = getCategoryDisplayMeta(category.slug);
      const header = createElement('div', { classNames: ['resources-detail-header'], attrs: { style: `--card-accent: var(--${meta.accent})` } });
      header.appendChild(createElement('span', { classNames: ['resources-detail-icon'], attrs: { 'aria-hidden': 'true' }, text: meta.icon }));
      const text = createElement('div');
      text.appendChild(createElement('h2', { text: category.name }));
      text.appendChild(createElement('p', { text: category.description || 'Browse resources in this category.' }));
      header.appendChild(text);
      return header;
    }

    async function renderActiveCategory(category) {
      const resources = await loadActiveCategoryResources(category);
      const folderResourceCounts = buildFolderResourceCounts(resources, folders, 'folder_id', 'parent_folder_id', 'lab_section_id');
      const section = createElement('section', { classNames: ['resources-category-detail'] });

      // Keep the two navigation concepts separate: Back to Resources always
      // returns to the category hub, while Previous Page moves exactly one
      // level upward inside the current category. This mirrors the original
      // Vault behaviour and remains correct for the new folder-first model.
      const navRow = createElement('div', { classNames: ['resources-nav-row'] });
      const back = createElement('button', {
        classNames: ['resources-back-link', 'resources-back-link--hub'],
        attrs: { type: 'button', 'aria-label': 'Back to Resources' },
      });
      back.appendChild(createElement('span', { classNames: ['resources-back-link-icon'], attrs: { 'aria-hidden': 'true' }, html: ARROW_SVG }));
      back.appendChild(createElement('span', { text: 'Back to Resources' }));
      back.addEventListener('click', () => go({ ...NAV_DEFAULTS }));

      const previous = createElement('button', {
        classNames: ['resources-back-link', 'resources-back-link--previous'],
        attrs: { type: 'button', hidden: '', 'aria-label': 'Previous Page', title: 'Previous Page' },
      html: ARROW_SVG,
      });

      const getPreviousState = () => {
        // Nested custom folder → its parent custom folder.
        if (state.folderId) {
          const currentFolder = folders.find((folder) => folder.id === state.folderId);
          const parentFolder = currentFolder?.parent_folder_id
            ? folders.find((folder) => folder.id === currentFolder.parent_folder_id)
            : null;
          if (parentFolder && !parentFolder.is_system_folder) {
            return {
              ...NAV_DEFAULTS,
              category: category.slug,
              yearId: parentFolder.academic_year_id,
              semesterId: parentFolder.semester_id,
              folderId: parentFolder.id,
              labSectionId: state.labSectionId,
            };
          }
          // Top-level folder → semester (retaining the Lab system section
          // when this is the special Lab hierarchy).
          return {
            ...NAV_DEFAULTS,
            category: category.slug,
            yearId: state.yearId,
            semesterId: state.semesterId,
            labSectionId: state.labSectionId,
          };
        }

        // Semester → academic year.
        if (state.semesterId) {
          return {
            ...NAV_DEFAULTS,
            category: category.slug,
            yearId: state.yearId,
            labSectionId: state.labSectionId,
          };
        }

        // Academic year → fixed Lab section (Lab only) or category root.
        if (state.yearId) {
          if (state.labSectionId) {
            return {
              ...NAV_DEFAULTS,
              category: category.slug,
              labSectionId: state.labSectionId,
            };
          }
          return { ...NAV_DEFAULTS, category: category.slug };
        }

        // Lab system section → Lab category root. Category root itself has
        // no separate Previous Page because Back to Resources already is
        // the one meaningful step from there.
        if (state.labSectionId) {
          return { ...NAV_DEFAULTS, category: category.slug };
        }

        return null;
      };

      previous.addEventListener('click', () => {
        const target = getPreviousState();
        if (target) go(target);
      });

      const syncPrevious = () => {
        const target = getPreviousState();
        previous.hidden = !target;
      };

      navRow.appendChild(back);
      navRow.appendChild(previous);
      section.appendChild(navRow);
      section.appendChild(makeCategoryHeader(category));

      syncPrevious();

      if (category.slug === 'lab' && !state.labSectionId) {
        section.appendChild(createElement('h3', { classNames: ['vault-browser-subheading'], text: 'Lab Sections' }));
        const grid = createElement('div', { classNames: ['vault-folder-grid'] });
        getLabSections(category.id).forEach((folder) => grid.appendChild(createFolderCard({
          name: folder.name,
          icon: '🧪',
          count: folderResourceCounts[folder.id] ?? 0,
          onClick: () => go({ ...NAV_DEFAULTS, category: category.slug, labSectionId: folder.id }),
        })));
        section.appendChild(grid);
        if (!grid.children.length) section.appendChild(createEmptyState({ icon: '🧪', title: 'Lab sections are not configured yet.', message: 'The fixed Lab sections will appear here after migration 026 is applied.' }));
        return section;
      }

      if (state.folderId) {
        const folder = folders.find((item) => item.id === state.folderId);
        if (!folder) return section;
        const children = getFolderChildren({ categoryId: category.id, yearId: folder.academic_year_id, semesterId: folder.semester_id, parentFolderId: folder.id });
        const folderResources = resources.filter((resource) => resource.folder_id === folder.id);
        const parts = [
          { label: category.name, onClick: () => go({ ...NAV_DEFAULTS, category: category.slug }) },
        ];
        if (state.labSectionId) parts.push({ label: folders.find((item) => item.id === state.labSectionId)?.name ?? 'Lab Section', onClick: () => go({ ...NAV_DEFAULTS, category: category.slug, labSectionId: state.labSectionId }) });
        const year = yearsById.get(folder.academic_year_id);
        const semester = semestersById.get(folder.semester_id);
        parts.push(
          { label: getYearDisplayLabel(year?.year_number ?? 1), onClick: () => go({ ...NAV_DEFAULTS, category: category.slug, yearId: folder.academic_year_id, labSectionId: state.labSectionId }) },
          { label: getSemesterDisplayLabel(semester ?? {}), onClick: () => go({ ...NAV_DEFAULTS, category: category.slug, yearId: folder.academic_year_id, semesterId: folder.semester_id, labSectionId: state.labSectionId }) },
          { label: folder.name },
        );
        section.appendChild(createBreadcrumb(parts));
        if (children.length) {
          section.appendChild(createElement('h3', { classNames: ['vault-browser-subheading'], text: 'Subfolders' }));
          const childGrid = createElement('div', { classNames: ['vault-folder-grid'] });
          children.forEach((child) => childGrid.appendChild(createFolderCard({
            name: child.name,
            icon: '📁',
            count: folderResourceCounts[child.id] ?? 0,
            onClick: () => go({ ...NAV_DEFAULTS, category: category.slug, yearId: child.academic_year_id, semesterId: child.semester_id, folderId: child.id, labSectionId: state.labSectionId }),
          })));
          section.appendChild(childGrid);
        }
        section.appendChild(renderResourceGrid(folderResources, `${folder.name} resources`));
        return section;
      }

      if (state.semesterId && state.yearId) {
        const year = yearsById.get(state.yearId);
        const semester = semestersById.get(state.semesterId);
        const parentFolderId = category.slug === 'lab' ? state.labSectionId : null;
        const availableFolders = getFolderChildren({ categoryId: category.id, yearId: state.yearId, semesterId: state.semesterId, parentFolderId });
        const looseResources = resources.filter((resource) => resource.semester_id === state.semesterId && !resource.folder_id && (!state.labSectionId || resource.lab_section_id === state.labSectionId));
        section.appendChild(createBreadcrumb([
          { label: category.name, onClick: () => go({ ...NAV_DEFAULTS, category: category.slug }) },
          ...(state.labSectionId ? [{ label: folders.find((item) => item.id === state.labSectionId)?.name ?? 'Lab Section', onClick: () => go({ ...NAV_DEFAULTS, category: category.slug, labSectionId: state.labSectionId }) }] : []),
          { label: getYearDisplayLabel(year?.year_number ?? 1), onClick: () => go({ ...NAV_DEFAULTS, category: category.slug, yearId: state.yearId, labSectionId: state.labSectionId }) },
          { label: getSemesterDisplayLabel(semester ?? {}) },
        ]));
        const grid = createElement('div', { classNames: ['vault-folder-grid'] });
        availableFolders.forEach((folder) => grid.appendChild(createFolderCard({
          name: folder.name,
          count: folderResourceCounts[folder.id] ?? 0,
          onClick: () => go({ ...NAV_DEFAULTS, category: category.slug, yearId: state.yearId, semesterId: state.semesterId, folderId: folder.id, labSectionId: state.labSectionId }),
        })));
        section.appendChild(grid);
        if (!availableFolders.length && !looseResources.length) section.appendChild(createEmptyState({ icon: '📁', title: 'No folders or direct resources yet.', message: 'There is nothing stored directly in this semester yet.' }));
        if (looseResources.length) {
          section.appendChild(createElement('h3', { classNames: ['vault-browser-subheading'], text: 'Resources in this semester' }));
          section.appendChild(renderResourceGrid(looseResources, 'Resources in this semester'));
        }
        return section;
      }

      if (state.yearId) {
        const year = yearsById.get(state.yearId);
        section.appendChild(createBreadcrumb([
          { label: category.name, onClick: () => go({ ...NAV_DEFAULTS, category: category.slug }) },
          ...(state.labSectionId ? [{ label: folders.find((item) => item.id === state.labSectionId)?.name ?? 'Lab Section', onClick: () => go({ ...NAV_DEFAULTS, category: category.slug, labSectionId: state.labSectionId }) }] : []),
          { label: getYearDisplayLabel(year?.year_number ?? 1) },
        ]));
        const grid = createElement('div', { classNames: ['vault-folder-grid'] });
        (year?.semesters ?? []).forEach((semester) => {
          const semesterCount = countResources(resources, (resource) => resource.semester_id === semester.id && (!state.labSectionId || belongsToLabSection(resource, state.labSectionId)));
          grid.appendChild(createFolderCard({
            name: getSemesterDisplayLabel(semester),
            icon: '📅',
            count: semesterCount,
            onClick: () => go({ ...NAV_DEFAULTS, category: category.slug, yearId: state.yearId, semesterId: semester.id, labSectionId: state.labSectionId }),
          }));
        });
        section.appendChild(grid);
        return section;
      }

      // Normal category root: year cards. Lab always enters through its fixed system sections above.
      section.appendChild(createElement('h3', { classNames: ['vault-browser-subheading'], text: 'Academic Years' }));
      const grid = createElement('div', { classNames: ['vault-folder-grid'] });
      academicStructure.forEach((year) => grid.appendChild(createFolderCard({
        name: getYearDisplayLabel(year.year_number),
        icon: '📅',
        count: countResources(resources, (resource) => year.semesters?.some((semester) => semester.id === resource.semester_id) && (!state.labSectionId || belongsToLabSection(resource, state.labSectionId))),
        onClick: () => go({ ...NAV_DEFAULTS, category: category.slug, yearId: year.id, labSectionId: state.labSectionId }),
      })));
      section.appendChild(grid);
      return section;
    }

    function createArchiveLoadPanel(message, retry) {
      const section = createElement('section', { classNames: ['resources-category-detail'] });
      section.appendChild(createEmptyState({ icon: '🗄️', title: 'Archive could not be loaded.', message }));
      if (retry) {
        const retryButton = createElement('button', {
          classNames: ['resources-back-link', 'resources-back-link--hub'],
          attrs: { type: 'button' },
          text: 'Retry',
        });
        retryButton.addEventListener('click', retry);
        section.appendChild(retryButton);
      }
      return section;
    }

    async function loadArchiveTree(batchId) {
      if (!batchId) return { folders: [], resources: [], sourceFolders: [], subjectContexts: [] };
      if (archiveCache.has(batchId)) return archiveCache.get(batchId);
      if (archiveLoadCache.has(batchId)) return archiveLoadCache.get(batchId);

      const load = (async () => {
        const result = await getArchiveTree(batchId);
        if (!result.success) {
          logger.warn('[VaultPage] Failed to load archive batch:', result.error);
          throw new Error(result.error || 'Could not load this archive batch.');
        }
        const folderRows = result.data?.folders ?? [];
        const resources = result.data?.resources ?? [];
        const sourceFolders = result.data?.sourceFolders ?? [];
        const subjectContexts = result.data?.subjectContexts ?? [];
        const value = { folders: folderRows, resources, sourceFolders, subjectContexts, warnings: result.data?.warnings ?? [] };
        archiveCache.set(batchId, value);
        return value;
      })();

      archiveLoadCache.set(batchId, load);
      try {
        return await load;
      } finally {
        archiveLoadCache.delete(batchId);
      }
    }

    async function withArchiveSignedUrls(resources) {
      return Promise.all((resources ?? []).map(async (resource) => {
        let publicUrl = null;
        if (resource.storage_path) {
          try {
            publicUrl = await getResourceFileUrl(resource.storage_path);
          } catch (error) {
            logger.warn('[VaultPage] Failed to sign archived resource:', resource.id, error);
          }
        }
        return { ...resource, publicUrl };
      }));
    }

    async function renderArchive() {
      if (!state.archiveBatchId) {
        const result = await getArchiveBatches();
        if (!result.success) return createArchiveLoadPanel(result.error || 'Could not load archive batches.', () => { archiveCache.clear(); render(); });
        const batches = result.data ?? [];
        const section = createElement('section', { classNames: ['resources-hub'] });
        const archiveBack = createElement('button', { classNames: ['resources-back-link', 'resources-back-link--hub'], attrs: { type: 'button' } });
        archiveBack.appendChild(createElement('span', { classNames: ['resources-back-link-icon'], attrs: { 'aria-hidden': 'true' }, html: ARROW_SVG }));
        archiveBack.appendChild(createElement('span', { text: 'Back to Resources' }));
        archiveBack.addEventListener('click', () => go({ ...NAV_DEFAULTS }));
        section.appendChild(archiveBack);
        section.appendChild(createElement('div', { classNames: ['resources-hub-header'] }, [createElement('h2', { text: 'Archive' }), createElement('p', { text: 'Browse historical resources by Batch.' })]));
        const grid = createElement('div', { classNames: ['resources-category-grid'] });
        batches.forEach((batch) => {
          grid.appendChild(createFolderCard({ name: batch.name, icon: '🗄️', count: 0, countLabel: 'Historical snapshot', accent: 'text3', onClick: () => go(createArchiveBatchRootState(batch.id)) }));
        });
        section.appendChild(grid);
        if (!batches.length) section.appendChild(createEmptyState({ icon: '🗄️', title: 'No archived batches yet.', message: 'Archived semesters and resources will appear here.' }));
        return section;
      }

      const batchResult = await getArchiveBatches();
      if (!batchResult.success) return createArchiveLoadPanel(batchResult.error || 'Could not load archive batches.', () => { archiveCache.delete(state.archiveBatchId); render(); });
      const batch = (batchResult.data ?? []).find((item) => item.id === state.archiveBatchId);
      if (!batch) return createArchiveLoadPanel('The requested archive batch no longer exists.', () => go(createArchiveBatchRootState()));

      const tree = await loadArchiveTree(state.archiveBatchId);
      const index = createArchiveNavigationIndex(tree);

      if (!state.category || state.category === 'archive') {
        const section = createElement('section', { classNames: ['resources-category-detail'] });
        const navRow = createElement('div', { classNames: ['resources-nav-row'] });
        const back = createElement('button', {
          classNames: ['resources-back-link', 'resources-back-link--hub'],
          attrs: { type: 'button', 'aria-label': 'Back to Archive' },
        });
        back.appendChild(createElement('span', { classNames: ['resources-back-link-icon'], attrs: { 'aria-hidden': 'true' }, html: ARROW_SVG }));
        back.appendChild(createElement('span', { text: 'Back to Archive' }));
        back.addEventListener('click', () => go(createArchiveBatchRootState()));
        navRow.appendChild(back);
        section.appendChild(navRow);
        section.appendChild(createElement('div', { classNames: ['resources-detail-header'] }, [
          createElement('span', { classNames: ['resources-detail-icon'], attrs: { 'aria-hidden': 'true' }, text: '🗄️' }),
          createElement('div', {}, [createElement('h2', { text: batch.name }), createElement('p', { text: 'Historical snapshot of the Vault at the time it was archived.' })]),
        ]));
        const grid = createElement('div', { classNames: ['resources-category-grid'] });
        categories.forEach((category) => {
          const count = index.countResources({ categoryId: category.id });
          const meta = getCategoryDisplayMeta(category.slug);
          grid.appendChild(createFolderCard({ name: category.name, icon: meta.icon, accent: meta.accent, count, onClick: () => go(createArchiveCategoryEntryState(category.slug, batch.id)) }));
        });
        section.appendChild(grid);
        return section;
      }

      const category = categoriesBySlug.get(state.category);
      if (!category) return createArchiveLoadPanel('That archived category is no longer available.', () => go(createArchiveBatchRootState(batch.id)));
      const section = createElement('section', { classNames: ['resources-category-detail'] });
      const categoryFolders = index.getFoldersForCategory(category.id);
      const categoryResources = index.getResourcesForCategory(category.id).map((resource) => {
        const mappedCategory = categories.find((item) => item.id === resource.effective_category_id) ?? category;
        const folder = index.folderById.get(resource.archive_folder_id);
        return {
          ...resource,
          id: resource.source_resource_id || resource.id,
          category_name: mappedCategory.name,
          category_slug: mappedCategory.slug,
          folder_id: resource.archive_folder_id,
          folder_name: folder?.name ?? 'Archived Folder',
          academic_year_id: resource.effective_academic_year_id,
          semester_id: resource.effective_semester_id,
          is_archive: true,
        };
      });
      const folderResourceCounts = index.folderResourceCounts;
      const archiveCategoryRoot = () => createArchiveCategoryEntryState(category.slug, batch.id);
      const archiveFolderById = (folderId) => index.folderById.get(folderId);
      const belongsToArchiveLabSection = (folderId, sectionId) => index.getFolderContext(folderId).labSectionId === sectionId;

      const archiveNav = createElement('div', { classNames: ['resources-nav-row'] });
      const archiveExit = createElement('button', { classNames: ['resources-back-link', 'resources-back-link--hub'], attrs: { type: 'button', 'aria-label': 'Back to Resources' } });
      archiveExit.appendChild(createElement('span', { classNames: ['resources-back-link-icon'], attrs: { 'aria-hidden': 'true' }, html: ARROW_SVG }));
      archiveExit.appendChild(createElement('span', { text: 'Back to Resources' }));
      archiveExit.addEventListener('click', () => go({ ...NAV_DEFAULTS }));
      const archiveBack = createElement('button', { classNames: ['resources-back-link', 'resources-back-link--hub'], attrs: { type: 'button', 'aria-label': 'Back to Archive' } });
      archiveBack.appendChild(createElement('span', { classNames: ['resources-back-link-icon'], attrs: { 'aria-hidden': 'true' }, html: ARROW_SVG }));
      archiveBack.appendChild(createElement('span', { text: 'Back to Archive' }));
      archiveBack.addEventListener('click', () => go(createArchiveBatchRootState(batch.id)));
      const archivePrevious = createElement('button', { classNames: ['resources-back-link', 'resources-back-link--previous'], attrs: { type: 'button', 'aria-label': 'Previous Page', title: 'Previous Page' } });
      archivePrevious.appendChild(createElement('span', { classNames: ['resources-back-link-icon'], attrs: { 'aria-hidden': 'true' }, html: ARROW_SVG }));
      archivePrevious.appendChild(createElement('span', { text: 'Previous' }));
      const getArchivePreviousState = () => {
        if (state.folderId) {
          const currentFolder = archiveFolderById(state.folderId);
          const parentFolder = currentFolder?.parent_archive_folder_id ? archiveFolderById(currentFolder.parent_archive_folder_id) : null;
          if (parentFolder && !parentFolder.is_system_folder) return { ...archiveCategoryRoot(), yearId: index.getFolderContext(parentFolder.id).academicYearId, semesterId: index.getFolderContext(parentFolder.id).semesterId, folderId: parentFolder.id, labSectionId: index.getFolderContext(parentFolder.id).labSectionId };
          return { ...archiveCategoryRoot(), yearId: state.yearId, semesterId: state.semesterId, labSectionId: state.labSectionId };
        }
        if (state.semesterId) return { ...archiveCategoryRoot(), yearId: state.yearId, labSectionId: state.labSectionId };
        if (state.yearId && state.labSectionId) return { ...archiveCategoryRoot(), labSectionId: state.labSectionId };
        if (state.yearId) return archiveCategoryRoot();
        if (state.labSectionId) return archiveCategoryRoot();
        // Archive category root: one level up is the batch's category list, so
        // Previous stays available on every Archive detail page.
        return createArchiveBatchRootState(batch.id);
      };
      archivePrevious.addEventListener('click', () => { const target = getArchivePreviousState(); if (target) go(target); });
      archiveNav.appendChild(archiveExit); archiveNav.appendChild(archiveBack); archiveNav.appendChild(archivePrevious); section.appendChild(archiveNav);
      section.appendChild(createBreadcrumb([
        { label: 'Archive', onClick: () => go(createArchiveBatchRootState(batch.id)) },
        { label: batch.name, onClick: () => go(createArchiveBatchRootState(batch.id)) },
        { label: category.name },
      ]));
      section.appendChild(makeCategoryHeader(category));
      archivePrevious.hidden = !getArchivePreviousState();
      if (tree.warnings?.length) {
        section.appendChild(createElement('div', { classNames: ['resources-admin-warning'] }, [
          createElement('strong', { text: 'Archive data warning' }),
          createElement('p', { text: tree.warnings.join(' ') }),
        ]));
      }

      if (category.slug === 'lab' && !state.labSectionId) {
        const grid = createElement('div', { classNames: ['vault-folder-grid'] });
        index.getSystemFolders(category.id).forEach((folder) => grid.appendChild(createFolderCard({ name: folder.name, icon: '🧪', count: folderResourceCounts[folder.id] ?? 0, onClick: () => go({ ...NAV_DEFAULTS, category: 'lab', archiveBatchId: batch.id, labSectionId: folder.id }) })));
        section.appendChild(grid);
        if (!grid.childElementCount) section.appendChild(createEmptyState({ icon: '🧪', title: 'No Lab sections in this snapshot.', message: 'The archived batch did not contain the fixed Lab sections.' }));
        return section;
      }

      if (state.folderId) {
        const folder = archiveFolderById(state.folderId);
        if (!folder) return createArchiveLoadPanel('That archived folder is no longer available in this batch.', () => go(archiveCategoryRoot()));
        const children = index.getChildFolders(folder.id, category.id);
        const resourcesHere = await withArchiveSignedUrls(index.getDirectResources(folder.id).map((resource) => {
          const mappedCategory = categories.find((item) => item.id === resource.effective_category_id) ?? category;
          return {
            ...resource,
            id: resource.source_resource_id || resource.id,
            category_name: mappedCategory.name,
            category_slug: mappedCategory.slug,
            folder_id: resource.archive_folder_id,
            folder_name: folder.name,
            academic_year_id: resource.effective_academic_year_id,
            semester_id: resource.effective_semester_id,
            is_archive: true,
          };
        }));
        const context = index.getFolderContext(folder.id);
        const parts = [
          { label: 'Archive', onClick: () => go(createArchiveBatchRootState(batch.id)) },
          { label: batch.name, onClick: () => go(createArchiveBatchRootState(batch.id)) },
          { label: category.name, onClick: () => go(archiveCategoryRoot()) },
        ];
        if (context.labSectionId) parts.push({ label: archiveFolderById(context.labSectionId)?.name ?? 'Lab Section', onClick: () => go({ ...archiveCategoryRoot(), labSectionId: context.labSectionId }) });
        const year = yearsById.get(context.academicYearId);
        const semester = semestersById.get(context.semesterId);
        if (year) parts.push({ label: getYearDisplayLabel(year.year_number), onClick: () => go({ ...archiveCategoryRoot(), yearId: context.academicYearId, labSectionId: context.labSectionId }) });
        if (semester) parts.push({ label: getSemesterDisplayLabel(semester), onClick: () => go({ ...archiveCategoryRoot(), yearId: context.academicYearId, semesterId: context.semesterId, labSectionId: context.labSectionId }) });
        parts.push({ label: folder.name });
        section.appendChild(createBreadcrumb(parts));
        if (children.length) {
          const subGrid = createElement('div', { classNames: ['vault-folder-grid'] });
          children.forEach((child) => subGrid.appendChild(createFolderCard({ name: child.name, icon: '📁', count: folderResourceCounts[child.id] ?? 0, onClick: () => go({ ...archiveCategoryRoot(), folderId: child.id, yearId: index.getFolderContext(child.id).academicYearId, semesterId: index.getFolderContext(child.id).semesterId, labSectionId: index.getFolderContext(child.id).labSectionId }) })));
          section.appendChild(subGrid);
        }
        section.appendChild(renderResourceGrid(resourcesHere, `${folder.name} archived resources`));
        return section;
      }

      if (state.semesterId && state.yearId) {
        const parentId = category.slug === 'lab' ? state.labSectionId : null;
        const semesterFolders = index.getFoldersAt({ categoryId: category.id, academicYearId: state.yearId, semesterId: state.semesterId, parentFolderId: parentId });
        const grid = createElement('div', { classNames: ['vault-folder-grid'] });
        semesterFolders.forEach((folder) => grid.appendChild(createFolderCard({ name: folder.name, count: folderResourceCounts[folder.id] ?? 0, onClick: () => go({ ...archiveCategoryRoot(), yearId: state.yearId, semesterId: state.semesterId, folderId: folder.id, labSectionId: state.labSectionId }) })));
        section.appendChild(grid);
        const scope = { categoryId: category.id, academicYearId: state.yearId, semesterId: state.semesterId, labSectionId: state.labSectionId };
        const looseResources = index.getResourcesOutsideFolders(semesterFolders.map((folder) => folder.id), scope);
        if (looseResources.length) {
          section.appendChild(createElement('h3', { classNames: ['vault-browser-subheading'], text: 'Other archived resources' }));
          section.appendChild(renderResourceGrid(await withArchiveSignedUrls(looseResources.map((resource) => ({
            ...resource,
            id: resource.source_resource_id || resource.id,
            category_id: resource.effective_category_id,
            folder_id: resource.archive_folder_id,
            academic_year_id: resource.effective_academic_year_id,
            semester_id: resource.effective_semester_id,
            is_archive: true,
          }))), 'Other archived resources'));
        } else if (!semesterFolders.length) {
          section.appendChild(createEmptyState({ icon: '📁', title: 'No archived folders in this semester.', message: 'This batch did not contain any folders at this location.' }));
        }
        return section;
      }

      if (state.yearId) {
        const year = yearsById.get(state.yearId);
        const grid = createElement('div', { classNames: ['vault-folder-grid'] });
        (year?.semesters ?? []).forEach((semester) => {
          const count = index.countResources({ categoryId: category.id, academicYearId: state.yearId, semesterId: semester.id, labSectionId: state.labSectionId });
          grid.appendChild(createFolderCard({ name: getSemesterDisplayLabel(semester), icon: '📅', count, onClick: () => go({ ...archiveCategoryRoot(), yearId: state.yearId, semesterId: semester.id, labSectionId: state.labSectionId }) }));
        });
        section.appendChild(grid);
        const yearResources = index.getResources({ categoryId: category.id, academicYearId: state.yearId, labSectionId: state.labSectionId });
        if (!(year?.semesters ?? []).length && yearResources.length) {
          section.appendChild(createElement('h3', { classNames: ['vault-browser-subheading'], text: 'Archived resources' }));
          section.appendChild(renderResourceGrid(await withArchiveSignedUrls(yearResources.map((resource) => ({
            ...resource,
            id: resource.source_resource_id || resource.id,
            category_id: resource.effective_category_id,
            folder_id: resource.archive_folder_id,
            academic_year_id: resource.effective_academic_year_id,
            semester_id: resource.effective_semester_id,
            is_archive: true,
          }))), 'Archived resources'));
        }
        return section;
      }

      const yearIds = index.getAcademicYearIds(category.id, state.labSectionId);
      const years = yearIds.map((id) => yearsById.get(id)).filter(Boolean).sort((a, b) => a.year_number - b.year_number);
      const grid = createElement('div', { classNames: ['vault-folder-grid'] });
      years.forEach((year) => grid.appendChild(createFolderCard({ name: getYearDisplayLabel(year.year_number), icon: '📅', count: index.countResources({ categoryId: category.id, academicYearId: year.id, labSectionId: state.labSectionId }), onClick: () => go({ ...archiveCategoryRoot(), yearId: year.id, labSectionId: state.labSectionId }) })));
      section.appendChild(grid);
      if (!years.length) {
        if (categoryResources.length) {
          section.appendChild(createElement('h3', { classNames: ['vault-browser-subheading'], text: 'Archived resources without academic mapping' }));
          section.appendChild(renderResourceGrid(await withArchiveSignedUrls(categoryResources.map((resource) => ({
            ...resource,
            id: resource.source_resource_id || resource.id,
            category_id: resource.effective_category_id,
            folder_id: resource.archive_folder_id,
            academic_year_id: resource.effective_academic_year_id,
            semester_id: resource.effective_semester_id,
            is_archive: true,
          }))), 'Archived resources without academic mapping'));
        } else {
          section.appendChild(createEmptyState({ icon: '📅', title: 'No archived academic structure found.', message: 'This batch does not contain year-linked folders for this category.' }));
        }
      }
      return section;
    }

    /**
     * Preserve the original Vault academic dashboard above the category cards.
     * This is intentionally the same visual component/markup pattern used by
     * the previous Vault hub; the only change is that labels come from the
     * live academic structure so renamed year/semester labels stay in sync.
     */
    function buildAcademicDashboardNav() {
      const nav = createElement('nav', {
        classNames: ['vault-academic-dashboard'],
        attrs: { 'aria-label': 'Browse by academic year and semester' },
      });
      nav.appendChild(createElement('h2', {
        classNames: ['vault-academic-dashboard-title'],
        text: 'Browse by Semester',
      }));

      const grid = createElement('div', { classNames: ['vault-academic-year-grid'] });
      academicStructure.forEach((year) => {
        const yearCard = createElement('div', { classNames: ['vault-academic-year-card'] });
        yearCard.appendChild(createElement('div', {
          classNames: ['vault-academic-year-label'],
          text: getYearDisplayLabel(year.year_number),
        }));

        const semList = createElement('div', { classNames: ['vault-academic-semester-list'] });
        (year.semesters ?? []).forEach((semester) => {
          semList.appendChild(createElement('a', {
            classNames: ['vault-academic-semester-link'],
            attrs: { href: `/pages/search?semester=${encodeURIComponent(semester.id)}` },
            text: getSemesterDisplayLabel(semester, { compact: true }),
          }));
        });
        yearCard.appendChild(semList);
        grid.appendChild(yearCard);
      });
      nav.appendChild(grid);
      return nav;
    }

    function createVaultRenderErrorPanel(message, retry) {
      const section = createElement('section', { classNames: ['resources-category-detail'] });
      section.appendChild(createEmptyState({
        icon: '⚠️',
        title: 'This section could not be opened.',
        message,
      }));
      if (retry) {
        const retryButton = createElement('button', {
          classNames: ['resources-back-link', 'resources-back-link--hub'],
          attrs: { type: 'button' },
          text: 'Retry',
        });
        retryButton.addEventListener('click', retry);
        section.appendChild(retryButton);
      }
      return section;
    }

    async function renderHub() {
      const countsResult = await getResourceCounts();
      const counts = countsResult.success ? countsResult.data : { byCategory: {}, archive: 0 };
      const categoriesForHub = categories.map((category) => {
        const meta = getCategoryDisplayMeta(category.slug);
        return { key: category.slug, label: category.name, count: counts.byCategory?.[category.id] ?? 0, icon: meta.icon, accent: meta.accent, description: category.description };
      });
      categoriesForHub.push({
        key: ARCHIVE_VIRTUAL_CATEGORY.slug,
        label: ARCHIVE_VIRTUAL_CATEGORY.name,
        count: counts.archive ?? 0,
        icon: getCategoryDisplayMeta('archive').icon,
        accent: getCategoryDisplayMeta('archive').accent,
        description: ARCHIVE_VIRTUAL_CATEGORY.description,
      });

      const panel = createElement('div', { classNames: ['vault-hub-panel'] });
      panel.appendChild(buildAcademicDashboardNav());
      panel.appendChild(createResourcesPage({
        categories: categoriesForHub,
        onSelectCategory: (slug) => go({ ...NAV_DEFAULTS, category: slug }),
      }));
      return panel;
    }

    async function render() {
      const currentToken = ++renderToken;
      let nextPanel;
      try {
        // Archive is a separate historical navigation mode. Once a batch id is
        // present, every category/year/semester/folder click must stay inside
        // renderArchive() rather than falling through to live Vault rendering.
        if (state.archiveBatchId) nextPanel = await renderArchive();
        else if (!state.category) nextPanel = await renderHub();
        else if (state.category === 'archive') nextPanel = await renderArchive();
        else nextPanel = await renderActiveCategory(categoriesBySlug.get(state.category));
      } catch (error) {
        if (currentToken !== renderToken) return;
        logger.error('[VaultPage] Navigation render failed:', error);
        nextPanel = createVaultRenderErrorPanel(
          error?.message || 'An unexpected error occurred while opening this section.',
          () => render(),
        );
      }
      if (currentToken !== renderToken) return;
      if (activePanel?.isConnected) mainEl.replaceChild(nextPanel, activePanel);
      else mainEl.appendChild(nextPanel);
      activePanel = nextPanel;
    }

    // Backward compatibility for older bookmarks that used the numeric
    // /pages/vault?semester=N form: send them to the same Search flow as the
    // new Browse-by-Semester links.
    const legacySemester = normalizeLegacySemester(new URLSearchParams(window.location.search).get('semester'), academicStructure);
    if (legacySemester && !state.category) {
      window.location.replace(`/pages/search?semester=${encodeURIComponent(legacySemester.semesterId)}`);
      return;
    }

    await render();
  }

  _mountBackgroundCanvas(canvas) {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const PALETTE = ['#5DCAA5', '#378ADE', '#EF9F27', '#9B8CF0', '#4ECDC4'];
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const PARTICLE_COUNT = reduceMotion ? 18 : 38;
    const LINK_DISTANCE = 130;
    let width = 0;
    let height = 0;
    let particles = [];

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = width;
      canvas.height = height;
    };
    const makeParticles = () => {
      particles = Array.from({ length: PARTICLE_COUNT }, () => ({
        x: Math.random() * width,
        y: Math.random() * height,
        vx: (Math.random() - 0.5) * 0.15,
        vy: (Math.random() - 0.5) * 0.15,
        r: 1 + Math.random() * 1.4,
        color: PALETTE[Math.floor(Math.random() * PALETTE.length)],
      }));
    };
    const drawFrame = () => {
      ctx.clearRect(0, 0, width, height);
      for (let i = 0; i < particles.length; i += 1) {
        for (let j = i + 1; j < particles.length; j += 1) {
          const a = particles[i];
          const b = particles[j];
          const dx = a.x - b.x;
          const dy = a.y - b.y;
          const dist = Math.sqrt(dx * dx + dy * dy);
          if (dist < LINK_DISTANCE) {
            ctx.strokeStyle = `rgba(93, 202, 165, ${0.12 * (1 - dist / LINK_DISTANCE)})`;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.stroke();
          }
        }
      }
      particles.forEach((particle) => {
        ctx.beginPath();
        ctx.fillStyle = particle.color;
        ctx.shadowColor = particle.color;
        ctx.shadowBlur = 6;
        ctx.globalAlpha = 0.55;
        ctx.arc(particle.x, particle.y, particle.r, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.shadowBlur = 0;
      ctx.globalAlpha = 1;
    };
    const tick = () => {
      particles.forEach((particle) => {
        particle.x += particle.vx;
        particle.y += particle.vy;
        if (particle.x < 0) particle.x = width; else if (particle.x > width) particle.x = 0;
        if (particle.y < 0) particle.y = height; else if (particle.y > height) particle.y = 0;
      });
      drawFrame();
      this._vaultBgRafId = requestAnimationFrame(tick);
    };

    resize();
    makeParticles();
    drawFrame();
    if (!reduceMotion) this._vaultBgRafId = requestAnimationFrame(tick);
    this._vaultBgResizeHandler = () => { resize(); makeParticles(); drawFrame(); };
    window.addEventListener('resize', this._vaultBgResizeHandler);
  }

  unmount() {
    if (this._vaultBgRafId) cancelAnimationFrame(this._vaultBgRafId);
    this._vaultBgRafId = null;
    if (this._vaultBgResizeHandler) window.removeEventListener('resize', this._vaultBgResizeHandler);
    this._vaultBgResizeHandler = null;
  }
}

export default VaultPage;
