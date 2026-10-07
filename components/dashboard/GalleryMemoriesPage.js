/**
 * components/dashboard/GalleryMemoriesPage.js
 * ─────────────────────────────────────────────────────────────────
 * "All memories" hub view for the Admin Gallery Manager (Sprint 3
 * Phase 3A) — renders a simple row list, one row per
 * `gallery_memories` row (services/gallery.service.js#getMemories()),
 * each showing its title and a plain "N images · N videos · N links"
 * breakdown (that function's own new image_count/video_count/
 * link_count fields — see its doc comment) plus [Manage] [Delete].
 * Clicking "Manage" hands off to GalleryMemoryDetailPage.js for that
 * memory; "Delete" opens DeleteConfirmationDialog.js first.
 *
 * A row *list* rather than components/dashboard/ResourcesPage.js's
 * category-card *grid*: the feature spec is explicit ("Do not build a
 * rigid table if a simple row/list layout is more appropriate"), and
 * unlike Resources' six fixed categories, a memory list is an
 * unbounded, admin-created collection of same-shaped items — the same
 * situation components/dashboard/ResourceCategoryPage.js's own
 * createInertResourceList()/createResourceListItem() pair (icon +
 * title-row/meta + an opt-in actions group) already solves for
 * resource rows, so this file follows that shape instead, in its own
 * gallery-admin-* classes (styles/pages/admin.css) — same "each
 * feature keeps its own copy" precedent .users-list/.students-*
 * already follow there, rather than reusing .resources-list-item
 * directly for an unrelated domain.
 *
 * "+ Add Memory" (in the header) opens AddMemoryDialog.js; unlike
 * AdminResourcesPage.js's Upload dialog — appended to the *page's*
 * content slot because Upload can be opened from either the hub or a
 * category detail view and must survive that panel swap — Add Memory
 * is only ever opened from here, so this panel owns opening it
 * directly and appends it to itself, the same simpler pattern
 * SubjectsPanel.js's own "+ Add Subject" button already uses.
 * "Delete" follows ResourceCategoryPage.js's own handleDeleteClick()
 * precedent exactly: this panel owns opening the confirmation, the
 * controller (AdminGalleryPage.js, via `onDeleteConfirm`) owns the
 * actual write.
 *
 * Follows the same convention as every other components/dashboard/
 * file: a factory function returning a plain HTMLElement,
 * content-agnostic (data + callbacks come in as props), no
 * services/*.service.js imports.
 * ─────────────────────────────────────────────────────────────────
 */

import { createElement } from '../../utils/dom.js';
import { createAddMemoryDialog } from './AddMemoryDialog.js';
import { createDeleteConfirmationDialog } from './DeleteConfirmationDialog.js';
import { createEmptyState } from '../common/EmptyState.js';

/**
 * @typedef {Object} MemorySummary
 * @property {string} id
 * @property {string} title
 * @property {number} media_count
 * @property {number} image_count
 * @property {number} video_count
 * @property {number} link_count
 */

/**
 * "N images · N videos · N links" — always all three, even at zero
 * (matches the feature spec's own row example: "0 images · 0 videos ·
 * 0 links"), so an empty memory's row reads as "nothing added yet",
 * not as a rendering gap.
 * @param {MemorySummary} memory
 */
function formatMediaBreakdown(memory) {
  const images = memory.image_count ?? 0;
  const videos = memory.video_count ?? 0;
  const links = memory.link_count ?? 0;
  return `${images} image${images === 1 ? '' : 's'} · `
    + `${videos} video${videos === 1 ? '' : 's'} · `
    + `${links} link${links === 1 ? '' : 's'}`;
}

/**
 * @param {MemorySummary} memory
 * @param {{ onManage?: (memory: MemorySummary) => void, onDelete?: (memory: MemorySummary) => void }} handlers
 * @returns {HTMLElement} <li class="gallery-admin-list-item">
 */
function createMemoryRow(memory, { onManage, onDelete } = {}) {
  const item = createElement('li', { classNames: ['gallery-admin-list-item'] });

  item.appendChild(createElement('span', {
    classNames: ['gallery-admin-list-item-icon'],
    attrs: { 'aria-hidden': 'true' },
    text: '📸',
  }));

  const main = createElement('div', { classNames: ['gallery-admin-list-item-main'] });
  main.appendChild(createElement('span', {
    classNames: ['gallery-admin-list-item-title'],
    text: memory.title,
  }));
  main.appendChild(createElement('p', {
    classNames: ['gallery-admin-list-item-meta'],
    text: formatMediaBreakdown(memory),
  }));
  item.appendChild(main);

  const actions = createElement('div', { classNames: ['gallery-admin-list-item-actions'] });

  // FINAL ADMIN MICRO-FIX §16/§18: this phase's spec explicitly names
  // "Manage" as Secondary — the same category "Edit" elsewhere in the
  // admin already uses — reversing the UI Polish phase's own earlier
  // call (its comment used to sit here) to leave it as its own class
  // only. gallery-admin-list-item-manage's own bespoke CSS
  // (styles/pages/admin.css) is retired below now that admin-btn
  // handles 100% of this button's look — exactly the "second button
  // design system" §17 warns against, once two systems both target
  // the same element.
  const manageBtn = createElement('button', {
    classNames: ['gallery-admin-list-item-manage', 'admin-btn', 'admin-btn--secondary', 'admin-btn--sm'],
    attrs: { type: 'button', 'aria-label': `Manage ${memory.title}` },
    text: 'Manage',
  });
  manageBtn.addEventListener('click', () => onManage?.(memory));
  actions.appendChild(manageBtn);

  // FINAL ADMIN MICRO-FIX: gallery-admin-list-item-delete's own
  // bespoke CSS is retired alongside Manage's above, for the same
  // reason — see this file's own comment on manageBtn just above.
  // admin-btn/admin-btn--danger (added the UI Polish phase before
  // this one) already fully covers Delete's look on its own.
  const deleteBtn = createElement('button', {
    classNames: ['gallery-admin-list-item-delete', 'admin-btn', 'admin-btn--danger', 'admin-btn--sm'],
    attrs: { type: 'button', 'aria-label': `Delete ${memory.title}` },
    text: 'Delete',
  });
  deleteBtn.addEventListener('click', () => onDelete?.(memory));
  actions.appendChild(deleteBtn);

  item.appendChild(actions);
  return item;
}

/**
 * @param {{ onAddMemory?: () => void }} handlers
 * @returns {HTMLElement} <div class="gallery-admin-hub-header">
 */
function createHubHeader({ onAddMemory } = {}) {
  const header = createElement('div', { classNames: ['gallery-admin-hub-header'] });
  header.appendChild(createElement('h2', { text: 'Gallery Memories' }));

  // UI Polish phase (spec §11): admin-btn/admin-btn--primary added
  // alongside gallery-admin-add-btn, which already matched that
  // shared recipe almost exactly (styles/pages/admin.css) — this
  // consolidates it toward the one shared definition rather than
  // its own copy, with essentially no visual change.
  const addBtn = createElement('button', {
    classNames: ['gallery-admin-add-btn', 'admin-btn', 'admin-btn--primary'],
    attrs: { type: 'button' },
  });
  addBtn.appendChild(createElement('span', {
    classNames: ['gallery-admin-add-btn-icon'],
    attrs: { 'aria-hidden': 'true' },
    text: '+',
  }));
  addBtn.appendChild(createElement('span', { text: 'Add Memory' }));
  addBtn.addEventListener('click', () => onAddMemory?.());
  header.appendChild(addBtn);

  return header;
}

/**
 * @param {{
 *   memories?: MemorySummary[],
 *   loadFailed?: boolean,
 *   loadError?: string,
 *   onManage?: (memory: MemorySummary) => void,
 *   onAddMemorySubmit?: (values: { title: string }) => Promise<void>,
 *   onDeleteConfirm?: (memory: MemorySummary) => Promise<void>,
 *   onRetry?: () => void,
 * }} props `loadFailed`/`loadError`/`onRetry` mirror the Public
 *   Gallery's own hard-error treatment (pages/gallery/GalleryPage.js)
 *   — the memory list IS this panel's entire content, so a failed
 *   getMemories() call replaces it with an EmptyState + Retry instead
 *   of rendering an empty list.
 * @returns {HTMLElement} <section class="gallery-admin-hub">
 */
export function createGalleryMemoriesPage({
  memories = [],
  loadFailed = false,
  loadError = '',
  onManage,
  onAddMemorySubmit,
  onDeleteConfirm,
  onRetry,
} = {}) {
  const section = createElement('section', {
    classNames: ['gallery-admin-hub'],
    attrs: { 'aria-label': 'Gallery memories' },
  });

  /**
   * Opens DeleteConfirmationDialog.js for one memory row — see this
   * file's header for the "panel owns the confirmation, controller
   * owns the actual delete" split this mirrors from
   * ResourceCategoryPage.js#handleDeleteClick().
   * @param {MemorySummary} memory
   */
  function handleDeleteClick(memory) {
    section.appendChild(createDeleteConfirmationDialog({
      entityLabel: 'Memory',
      itemName: memory.title,
      onConfirm: () => onDeleteConfirm?.(memory),
    }));
  }

  section.appendChild(createHubHeader({
    onAddMemory: () => {
      section.appendChild(createAddMemoryDialog({ onSubmit: onAddMemorySubmit }));
    },
  }));

  if (loadFailed) {
    section.appendChild(createEmptyState({
      icon: '⚠️',
      title: "Couldn't load gallery memories.",
      message: loadError || 'Something went wrong. Please try again.',
      actionLabel: 'Retry',
      onAction: onRetry,
    }));
  } else if (memories.length === 0) {
    section.appendChild(createEmptyState({
      icon: '📸',
      title: 'No memories yet.',
      message: 'Add your first memory to get the Department Gallery started.',
    }));
  } else {
    const list = createElement('ul', { classNames: ['gallery-admin-list'] });
    memories.forEach((memory) => {
      list.appendChild(createMemoryRow(memory, { onManage, onDelete: handleDeleteClick }));
    });
    section.appendChild(list);
  }

  return section;
}

export default createGalleryMemoriesPage;
