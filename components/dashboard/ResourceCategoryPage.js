/**
 * components/dashboard/ResourceCategoryPage.js
 * ─────────────────────────────────────────────────────────────────
 * "Inside one category" view for the Resource Manager — Phase 4.1
 * (Resource Manager Foundation). Renders a back-to-hub control, the
 * category's header (icon + name + description, from
 * models/resource.model.js#RESOURCE_CATEGORY_META), and its resource
 * list. Every category is empty right now, so in practice this always
 * renders EmptyResourceState.js below the header — see
 * pages/admin/AdminResourcesPage.js, the controller that fetches
 * `resources` via services/resourceManager.service.js and owns the
 * hub/category local view-state (same "local state, no routing"
 * pattern AdminAcademicPage.js already uses for its own section
 * switching).
 *
 * The populated-list branch below was intentionally minimal and inert
 * (title + file type only, no click handlers, no preview/download) —
 * it existed so this component wouldn't silently break if
 * resourceManager.service.js#createResource() was ever called before
 * a future milestone built real resource cards. Still no click
 * handlers, no preview, no download — that remains explicitly out of
 * scope — but Phase 4.2 (Resource Upload System) is that future
 * milestone for the *display* side: uploads are real (mock) now, so
 * each row shows a bit more of what was entered (description, and an
 * Academic Year / Semester / Subject / size / "uploaded X ago" meta
 * line) using the category's own icon (already passed in via `meta`)
 * — still just text, still nothing to click.
 *
 * Phase 4.2 also adds an "Upload Resource" button to the detail
 * header, next to the category name — same purpose as
 * ResourcesPage.js's own hub-header button, just scoped to this one
 * category. Clicking it fires the new `onUpload` prop with this
 * page's `category` so the caller (pages/admin/AdminResourcesPage.js)
 * can pre-select it in the dialog; this component still never opens
 * the dialog itself.
 *
 * Follows the same convention as AcademicYearsPanel.js: a factory
 * function returning a plain HTMLElement, content-agnostic (data +
 * callbacks come in as props), no services/*.service.js imports.
 * ─────────────────────────────────────────────────────────────────
 */

import { createElement } from '../../utils/dom.js';
import { createEmptyResourceState } from './EmptyResourceState.js';
import { formatFileSize, formatRelativeTime, truncate } from '../../utils/formatters.js';

/**
 * Non-interactive resource row — icon (the category's own, from
 * `meta`) + title + file-type badge, plus description and a
 * Year/Semester/Subject/size/upload-time meta line when the resource
 * carries them. Still no actions, no preview/download — see the file
 * header for why this stays inert even though Phase 4.2 gave it real
 * (mock) data to render.
 *
 * @param {import('../../models/resource.model.js').Resource} resource
 * @param {string} [icon] - category icon, from RESOURCE_CATEGORY_META (see this page's own `meta` prop)
 * @returns {HTMLElement}
 */
function createResourceListItem(resource, icon) {
  const item = createElement('li', { classNames: ['resources-list-item'] });

  item.appendChild(createElement('span', {
    classNames: ['resources-list-item-icon'],
    attrs: { 'aria-hidden': 'true' },
    text: icon || '📄',
  }));

  const main = createElement('div', { classNames: ['resources-list-item-main'] });

  const titleRow = createElement('div', { classNames: ['resources-list-item-title-row'] });
  titleRow.appendChild(createElement('span', {
    classNames: ['resources-list-item-title'],
    text: resource.title,
  }));
  if (resource.fileType) {
    titleRow.appendChild(createElement('span', {
      classNames: ['resources-list-item-type'],
      text: resource.fileType.toUpperCase(),
    }));
  }
  main.appendChild(titleRow);

  if (resource.description) {
    main.appendChild(createElement('p', {
      classNames: ['resources-list-item-description'],
      text: truncate(resource.description, 140),
    }));
  }

  // Academic Year / Semester / Subject are mock-phase label strings
  // (see UploadResourceDialog.js / AdminResourcesPage.js — there's no
  // real Year/Semester/Subject table to reference an id against yet),
  // so they're just displayed as-is alongside size and relative
  // upload time. Empty/missing pieces are skipped rather than shown
  // as blanks.
  const metaParts = [resource.academicYearId, resource.semesterId, resource.subjectId]
    .filter((part) => typeof part === 'string' && part.trim().length > 0);
  if (Number.isFinite(resource.fileSize) && resource.fileSize > 0) {
    metaParts.push(formatFileSize(resource.fileSize));
  }
  if (resource.uploadDate) {
    const relative = formatRelativeTime(resource.uploadDate);
    if (relative) metaParts.push(relative);
  }

  if (metaParts.length) {
    main.appendChild(createElement('p', {
      classNames: ['resources-list-item-meta'],
      text: metaParts.join(' · '),
    }));
  }

  item.appendChild(main);
  return item;
}

/**
 * @param {import('../../models/resource.model.js').Resource[]} resources
 * @param {string} [icon]
 * @returns {HTMLElement}
 */
function createInertResourceList(resources, icon) {
  const list = createElement('ul', { classNames: ['resources-list'] });
  resources.forEach((resource) => list.appendChild(createResourceListItem(resource, icon)));
  return list;
}

/**
 * @param {{
 *   category: string,
 *   meta?: { icon?: string, accent?: string, description?: string },
 *   resources?: import('../../models/resource.model.js').Resource[],
 *   onBack?: () => void,
 *   onUpload?: (category: string) => void,
 * }} props
 * @returns {HTMLElement} <section class="resources-category-detail">
 */
export function createResourceCategoryPage({ category, meta = {}, resources = [], onBack, onUpload } = {}) {
  const section = createElement('section', {
    classNames: ['resources-category-detail'],
    attrs: { 'aria-label': `${category} resources` },
  });

  const backBtn = createElement('button', {
    classNames: ['resources-back-link'],
    attrs: { type: 'button' },
  });
  backBtn.appendChild(createElement('span', { attrs: { 'aria-hidden': 'true' }, text: '←' }));
  backBtn.appendChild(createElement('span', { text: 'All Resources' }));
  backBtn.addEventListener('click', () => onBack?.());
  section.appendChild(backBtn);

  const header = createElement('div', {
    classNames: ['resources-detail-header'],
    attrs: meta.accent ? { style: `--card-accent: var(--${meta.accent})` } : {},
  });

  if (meta.icon) {
    header.appendChild(createElement('div', {
      classNames: ['resources-detail-icon'],
      attrs: { 'aria-hidden': 'true' },
      text: meta.icon,
    }));
  }

  const headerText = createElement('div');
  headerText.appendChild(createElement('h2', { text: category }));
  if (meta.description) {
    headerText.appendChild(createElement('p', { text: meta.description }));
  }
  header.appendChild(headerText);

  const uploadBtn = createElement('button', {
    classNames: ['resources-upload-btn', 'resources-upload-btn--detail'],
    attrs: { type: 'button', 'aria-label': `Upload a resource to ${category}` },
  });
  uploadBtn.appendChild(createElement('span', {
    classNames: ['resources-upload-btn-icon'],
    attrs: { 'aria-hidden': 'true' },
    text: '↑',
  }));
  uploadBtn.appendChild(createElement('span', { text: 'Upload Resource' }));
  uploadBtn.addEventListener('click', () => onUpload?.(category));
  header.appendChild(uploadBtn);

  section.appendChild(header);

  section.appendChild(
    resources.length === 0 ? createEmptyResourceState() : createInertResourceList(resources, meta.icon)
  );

  return section;
}

export default createResourceCategoryPage;
