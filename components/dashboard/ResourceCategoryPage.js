/**
 * components/dashboard/ResourceCategoryPage.js
 * ─────────────────────────────────────────────────────────────────
 * "Inside one category" view for the Resource Manager — and, as of
 * Milestone 3.3, reused for the student Vault's own category detail
 * view (pages/vault/VaultPage.js) via the new `renderResourceList`
 * override below. Renders a back-to-hub control, the category's
 * header (icon + name + description), and its resource list.
 *
 * Milestone 3.3: resources are real now (services/resource.service.js),
 * so the default list renderer (createInertResourceList, still used
 * as-is by the Admin Resource Manager) reads the real
 * resources_with_context row shape (file_type/file_size/upload_date/
 * subject_name/semester_label/academic_year_label) instead of the
 * retired mock's camelCase shape, and gains a real "Open" link
 * (resource.publicUrl, resolved by the caller via
 * storage.service.js#getPublicUrl() — this component still imports no
 * services/*.service.js itself, see the file's own long-standing
 * convention below).
 *
 * `renderResourceList` lets a caller substitute its own resource
 * rendering (the student Vault passes one that renders
 * components/vault/ResourceCard.js's richer cards in a grid) while
 * keeping this file's shell — back button, header, icon, Upload
 * button — exactly as-is. Omitted, this falls back to the original
 * inert `<ul>` unchanged, so the Admin Resource Manager needed zero
 * changes to its own call site for this.
 *
 * `categorySlug` (new, optional) is the stable identity passed to
 * `onUpload`/used internally; `category` remains the *display* name.
 * Both default to whichever one is given if only one is passed, so
 * an existing caller that only ever had one string still works
 * unchanged.
 *
 * Follows the same convention as AcademicYearsPanel.js: a factory
 * function returning a plain HTMLElement, content-agnostic (data +
 * callbacks come in as props), no services/*.service.js imports.
 * ─────────────────────────────────────────────────────────────────
 */

import { createElement } from '../../utils/dom.js';
import { createEmptyResourceState } from './EmptyResourceState.js';
import { createDeleteConfirmationDialog } from './DeleteConfirmationDialog.js';
import { createArchiveYearDialog } from './ArchiveYearDialog.js';
import { formatFileSize, formatRelativeTime, truncate } from '../../utils/formatters.js';

/**
 * Resource row — icon (the category's own, from `meta`) + title +
 * file-type badge, description, a Subject/Semester/Year/size/
 * upload-time meta line, a real "Open" link when the resource carries
 * a publicUrl, and now up to three opt-in action buttons — "Archive",
 * "Restore", "Delete" — each rendered only when the caller supplies
 * the matching callback in `actions`. All three are deliberately just
 * forwarded to a click handler — this function still only renders; it
 * doesn't open a confirmation/prompt dialog or talk to any service
 * itself. See createResourceCategoryPage()'s handleDeleteClick() /
 * handleArchiveClick() below (open DeleteConfirmationDialog.js /
 * ArchiveYearDialog.js) and AdminResourcesPage.js's
 * handleDeleteResource() / handleArchiveResource() (the actual
 * Storage+DB writes) for where those live. AdminArchivePage.js's own
 * call into createInertResourceList() passes `{ onRestore }` only, so
 * archived rows show "Restore" and never "Archive"/"Delete" — the
 * Archive/Delete workflows are confined to
 * createResourceCategoryPage()'s own default-renderer branch below,
 * same boundary the original Delete-only version of this file kept.
 *
 * @param {import('../../services/resource.service.js').Resource & { publicUrl?: string }} resource
 * @param {string} [icon] - category icon, from the page's own `meta` prop
 * @param {{ onDelete?: (resource: object) => void, onArchive?: (resource: object) => void, onRestore?: (resource: object) => void }} [actions] -
 *   each key opt-in; omit a key to hide that button
 * @returns {HTMLElement}
 */
function createResourceListItem(resource, icon, actions = {}) {
  const { onDelete, onArchive, onRestore } = actions;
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
  if (resource.file_type) {
    titleRow.appendChild(createElement('span', {
      classNames: ['resources-list-item-type'],
      text: resource.file_type.toUpperCase(),
    }));
  }
  main.appendChild(titleRow);

  if (resource.description) {
    main.appendChild(createElement('p', {
      classNames: ['resources-list-item-description'],
      text: truncate(resource.description, 140),
    }));
  }

  const metaParts = [resource.subject_name, resource.semester_label, resource.academic_year_label]
    .filter((part) => typeof part === 'string' && part.trim().length > 0);
  if (Number.isFinite(resource.file_size) && resource.file_size > 0) {
    metaParts.push(formatFileSize(resource.file_size));
  }
  if (resource.upload_date) {
    const relative = formatRelativeTime(resource.upload_date);
    if (relative) metaParts.push(relative);
  }

  if (metaParts.length) {
    main.appendChild(createElement('p', {
      classNames: ['resources-list-item-meta'],
      text: metaParts.join(' · '),
    }));
  }

  item.appendChild(main);

  const hasOpenLink = Boolean(resource.publicUrl);
  const hasArchiveAction = typeof onArchive === 'function';
  const hasRestoreAction = typeof onRestore === 'function';
  const hasDeleteAction = typeof onDelete === 'function';

  if (hasOpenLink || hasArchiveAction || hasRestoreAction || hasDeleteAction) {
    const actionsEl = createElement('div', { classNames: ['resources-list-item-actions'] });

    if (hasOpenLink) {
      actionsEl.appendChild(createElement('a', {
        classNames: ['resources-list-item-open'],
        attrs: { href: resource.publicUrl, target: '_blank', rel: 'noopener noreferrer' },
        text: 'Open',
      }));
    }

    if (hasArchiveAction) {
      const archiveBtn = createElement('button', {
        classNames: ['resources-list-item-archive'],
        attrs: { type: 'button', 'aria-label': `Archive ${resource.title}` },
        text: 'Archive',
      });
      archiveBtn.addEventListener('click', () => onArchive(resource));
      actionsEl.appendChild(archiveBtn);
    }

    if (hasRestoreAction) {
      const restoreBtn = createElement('button', {
        classNames: ['resources-list-item-restore'],
        attrs: { type: 'button', 'aria-label': `Restore ${resource.title}` },
        text: 'Restore',
      });
      restoreBtn.addEventListener('click', () => onRestore(resource));
      actionsEl.appendChild(restoreBtn);
    }

    if (hasDeleteAction) {
      const deleteBtn = createElement('button', {
        classNames: ['resources-list-item-delete'],
        attrs: { type: 'button', 'aria-label': `Delete ${resource.title}` },
        text: 'Delete',
      });
      deleteBtn.addEventListener('click', () => onDelete(resource));
      actionsEl.appendChild(deleteBtn);
    }

    item.appendChild(actionsEl);
  }

  return item;
}

/**
 * Exported as of Milestone 3.3 (§6) for pages/admin/AdminArchivePage.js,
 * which needs the same resource-row rendering as this file's default
 * view but organized by archive_year first (per the architecture
 * plan's own recommendation) rather than inside this file's
 * single-category shell — reusing the row renderer without the
 * back-button/header chrome built around it here. Sprint 1 (Archive
 * System) is what gives this a second caller with a real `actions`
 * value: AdminArchivePage.js now passes `{ onRestore }`, so its rows
 * gain a "Restore" button while staying without "Archive"/"Delete" —
 * both stay confined to createResourceCategoryPage()'s own
 * default-renderer branch below, same as before.
 *
 * @param {import('../../services/resource.service.js').Resource[]} resources
 * @param {string} [icon]
 * @param {{ onDelete?: (resource: object) => void, onArchive?: (resource: object) => void, onRestore?: (resource: object) => void }} [actions]
 * @returns {HTMLElement}
 */
export function createInertResourceList(resources, icon, actions = {}) {
  const list = createElement('ul', { classNames: ['resources-list'] });
  resources.forEach((resource) => list.appendChild(createResourceListItem(resource, icon, actions)));
  return list;
}

/**
 * @param {{
 *   category: string,
 *   categorySlug?: string,
 *   meta?: { icon?: string, accent?: string, description?: string },
 *   resources?: import('../../services/resource.service.js').Resource[],
 *   onBack?: () => void,
 *   onUpload?: (categorySlug: string) => void,
 *   onDeleteConfirm?: (resource: object) => Promise<void>,
 *   onArchiveConfirm?: (resource: object, archiveYear: number) => Promise<void>,
 *   renderResourceList?: (resources: object[], meta: object) => HTMLElement,
 * }} props `onDeleteConfirm`/`onArchiveConfirm`, each independently
 *   optional, enable that row's action button on the *default* list
 *   renderer (see createInertResourceList() above) and are called
 *   once that row's confirmation/prompt dialog is accepted. Omit
 *   either (or both) to get plain read-only rows back for that
 *   action. `renderResourceList` callers (the student Vault) are
 *   unaffected either way, since they never reach the default
 *   renderer these wire into.
 * @returns {HTMLElement} <section class="resources-category-detail">
 */
export function createResourceCategoryPage({
  category,
  categorySlug,
  meta = {},
  resources = [],
  onBack,
  onUpload,
  onDeleteConfirm,
  onArchiveConfirm,
  renderResourceList,
} = {}) {
  const displayName = category ?? categorySlug;
  const identity = categorySlug ?? category;

  const section = createElement('section', {
    classNames: ['resources-category-detail'],
    attrs: { 'aria-label': `${displayName} resources` },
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
  headerText.appendChild(createElement('h2', { text: displayName }));
  if (meta.description) {
    headerText.appendChild(createElement('p', { text: meta.description }));
  }
  header.appendChild(headerText);

  if (onUpload) {
    const uploadBtn = createElement('button', {
      classNames: ['resources-upload-btn', 'resources-upload-btn--detail'],
      attrs: { type: 'button', 'aria-label': `Upload a resource to ${displayName}` },
    });
    uploadBtn.appendChild(createElement('span', {
      classNames: ['resources-upload-btn-icon'],
      attrs: { 'aria-hidden': 'true' },
      text: '↑',
    }));
    uploadBtn.appendChild(createElement('span', { text: 'Upload Resource' }));
    uploadBtn.addEventListener('click', () => onUpload(identity));
    header.appendChild(uploadBtn);
  }

  section.appendChild(header);

  /**
   * Opens DeleteConfirmationDialog.js for one resource row — the same
   * "panel owns the confirmation, controller owns the actual delete"
   * split as components/dashboard/SubjectsPanel.js's own
   * handleDeleteClick(). The dialog closes itself on Cancel/backdrop/
   * Escape/Delete alike; "Delete" alone calls onDeleteConfirm —
   * AdminResourcesPage.js's job (the real Storage+DB delete and the
   * resulting refresh/toast) — so this component still imports no
   * services/*.service.js itself, same as everywhere else in this file.
   *
   * @param {object} resource
   */
  function handleDeleteClick(resource) {
    section.appendChild(createDeleteConfirmationDialog({
      entityLabel: 'Resource',
      itemName: resource.title,
      onConfirm: () => onDeleteConfirm?.(resource),
    }));
  }

  /**
   * Opens ArchiveYearDialog.js for one resource row — same
   * "panel owns the prompt, controller owns the actual write" split
   * as handleDeleteClick() immediately above. The dialog closes
   * itself on Cancel/backdrop/Escape alike; "Archive" alone (once its
   * year field passes validation) calls onArchiveConfirm with the
   * chosen year — AdminResourcesPage.js's job (the real
   * archiveResourceFile() call and the resulting refresh/toast) — so
   * this component still imports no services/*.service.js itself.
   * Pre-fills the dialog with the current calendar year, same
   * "helpful default, still fully editable/validated" spirit as this
   * file's own upload button copy.
   *
   * @param {object} resource
   */
  function handleArchiveClick(resource) {
    section.appendChild(createArchiveYearDialog({
      itemName: resource.title,
      defaultYear: new Date().getFullYear(),
      onConfirm: (archiveYear) => onArchiveConfirm?.(resource, archiveYear),
    }));
  }

  const canDelete = typeof onDeleteConfirm === 'function';
  const canArchive = typeof onArchiveConfirm === 'function';

  if (resources.length === 0) {
    section.appendChild(createEmptyResourceState());
  } else if (typeof renderResourceList === 'function') {
    section.appendChild(renderResourceList(resources, meta));
  } else {
    section.appendChild(createInertResourceList(resources, meta.icon, {
      onDelete: canDelete ? handleDeleteClick : undefined,
      onArchive: canArchive ? handleArchiveClick : undefined,
    }));
  }

  return section;
}

export default createResourceCategoryPage;
