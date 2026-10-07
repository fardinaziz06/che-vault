/**
 * components/dashboard/GalleryMemoryDetailPage.js
 * ─────────────────────────────────────────────────────────────────
 * "Inside one memory" view for the Admin Gallery Manager (Sprint 3
 * Phase 3A). Renders a back-to-hub control, the memory's own header
 * (title + created/updated dates) with an "Edit Title" action, and a
 * media section below it. Reached by clicking "Manage" on a Gallery
 * Memories hub row (GalleryMemoriesPage.js); AdminGalleryPage.js keeps
 * which memory is open as local `activeMemoryId` state, the same
 * hub/detail split pages/admin/AdminResourcesPage.js already uses for
 * its own category-card hub vs. ResourceCategoryPage.js's detail view.
 *
 * "Edit Title" is the ONLY editable field on the header (the feature
 * spec is explicit — see EditMemoryTitleDialog.js's own header) and is
 * deliberately NOT on the hub row: the hub's two actions are
 * "Manage"/"Delete" only (see the feature spec's own row example), so
 * editing lives one level in, on the memory it actually belongs to —
 * same reasoning ResourceCategoryPage.js's own Delete/Archive actions
 * live on that detail view's rows rather than on
 * ResourcesPage.js's category cards.
 *
 * Shell (back link, icon + title/meta header) mirrors
 * ResourceCategoryPage.js's own createResourceCategoryPage() shell —
 * own gallery-admin-* classes though, not a reuse of .resources-*,
 * same "each feature keeps its own copy" precedent
 * GalleryMemoriesPage.js's header already explains for the hub list.
 *
 * Sprint 3 Phase 3B (Media Uploads + External Links) replaced what
 * was, through Phase 3A, an unconditional "coming in a future update"
 * placeholder with a real media section: a small toolbar
 * ("+ Upload Images" / "+ Upload Videos" / "+ Add Link" —
 * createMediaToolbar() below) that's always visible so an empty
 * memory can be populated for the first time, plus either
 * components/gallery/GalleryMediaGrid.js — reused as-is, not
 * reimplemented; it already takes pre-resolved, content-agnostic
 * `{id, media_type, url, resolvedUrl}` items and needs nothing gallery-
 * admin-specific — or a lighter EmptyState when `memory.media` is
 * still empty. `resolvedUrl` is threaded in from AdminGalleryPage.js's
 * own buildDetailPanel(), the exact same "resolve at the page level"
 * split pages/gallery/GalleryPage.js's withResolvedMediaUrl() already
 * uses for the Public Gallery — see that file's header. The three
 * dialogs this toolbar opens (UploadGalleryMediaDialog.js x2,
 * AddGalleryLinkDialog.js) follow the exact same "this component owns
 * opening its own dialog, the page controller supplies onSubmit"
 * precedent the existing "Edit Title" button below already sets.
 *
 * Sprint 3 Phase 3C (Media Deletion, Storage Cleanup & UI Polish) adds
 * the two ways to remove media the toolbar above never could:
 *   - Per-item delete, via GalleryMediaGrid.js's own `onDeleteItem`
 *     prop (see that file's header) — createGalleryMediaGrid(media)
 *     below now passes handleDeleteMediaItem() as that callback.
 *     GalleryMediaGrid.js calls it directly, with a `setBusy` closure
 *     over that one tile's own Delete button; THIS function is what
 *     opens DeleteConfirmationDialog.js in response and, only once the
 *     admin actually confirms, sets that busy state and awaits
 *     `onDeleteMediaConfirm` (bubbled from AdminGalleryPage.js) — see
 *     GalleryMediaGrid.js's header for exactly why this file, not that
 *     one, is the layer that opens the dialog.
 *   - "Clear All" (createMediaSectionHeader() below), a new small
 *     button next to the "Media" heading — deliberately not a fourth
 *     button crowded into createMediaToolbar() above, since that
 *     toolbar is exclusively additive ("+ Upload Images/Videos/Add
 *     Link") and this one is destructive; keeping it in the heading
 *     row instead mirrors how GalleryMemoriesPage.js's own hub header
 *     already pairs a title with one header-level action. Only
 *     rendered when the memory already has media — see that function's
 *     own doc comment for why an already-empty memory doesn't also get
 *     a (redundant, disabled) button pointing at the same fact its
 *     EmptyState below already states. Opens
 *     DeleteConfirmationDialog.js with this feature's own suggested
 *     wording, then awaits `onClearAllMediaConfirm` (bubbled from
 *     AdminGalleryPage.js) the same "confirm here, write bubbles up"
 *     way handleDeleteMediaItem() above does.
 * Both `onDeleteMediaConfirm`/`onClearAllMediaConfirm` follow the same
 * "awaited, a resolved `false` resets the local busy state, `true`
 * defers to the full-panel refresh already coming from
 * AdminGalleryPage.js" convention `onAddImageSubmit`/`onAddVideoSubmit`
 * below already use for UploadGalleryMediaDialog.js.
 *
 * Follows the same convention as every other components/dashboard/
 * file: a factory function returning a plain HTMLElement,
 * content-agnostic (data + callbacks come in as props), no
 * services/*.service.js imports.
 * ─────────────────────────────────────────────────────────────────
 */

import { createElement } from '../../utils/dom.js';
import { createEditMemoryTitleDialog } from './EditMemoryTitleDialog.js';
import { createUploadGalleryMediaDialog } from './UploadGalleryMediaDialog.js';
import { createAddGalleryLinkDialog } from './AddGalleryLinkDialog.js';
import { createDeleteConfirmationDialog } from './DeleteConfirmationDialog.js';
import { createGalleryMediaGrid, getMediaItemLabel } from '../gallery/GalleryMediaGrid.js';
import { createEmptyState } from '../common/EmptyState.js';
import { formatDate } from '../../utils/formatters.js';

/**
 * @param {{ onUploadImages?: () => void, onUploadVideos?: () => void, onAddLink?: () => void }} handlers
 * @returns {HTMLElement} <div class="gallery-admin-media-toolbar"> — three buttons,
 *   always rendered regardless of whether the memory has media yet, so an
 *   empty memory can be populated for the first time.
 */
function createMediaToolbar({ onUploadImages, onUploadVideos, onAddLink }) {
  const toolbar = createElement('div', { classNames: ['gallery-admin-media-toolbar'] });

  function addButton(label, onClick) {
    const btn = createElement('button', { classNames: ['gallery-admin-media-btn'], attrs: { type: 'button' } });
    btn.appendChild(createElement('span', { classNames: ['gallery-admin-media-btn-icon'], attrs: { 'aria-hidden': 'true' }, text: '+' }));
    btn.appendChild(createElement('span', { text: label }));
    btn.addEventListener('click', () => onClick?.());
    toolbar.appendChild(btn);
  }

  addButton('Upload Images', onUploadImages);
  addButton('Upload Videos', onUploadVideos);
  addButton('Add Link', onAddLink);

  return toolbar;
}

/** @returns {HTMLElement} <button class="gallery-admin-back-link"> */
function createBackLink(onBack) {
  const backBtn = createElement('button', {
    classNames: ['gallery-admin-back-link'],
    attrs: { type: 'button' },
  });
  backBtn.appendChild(createElement('span', { attrs: { 'aria-hidden': 'true' }, text: '←' }));
  backBtn.appendChild(createElement('span', { text: 'All Memories' }));
  backBtn.addEventListener('click', () => onBack?.());
  return backBtn;
}

/**
 * "Media" heading plus an optional "Clear All" button (Sprint 3 Phase
 * 3C) — only rendered when `hasMedia` is true. An already-empty
 * memory has nothing to clear, and the media section right below this
 * already shows its own "No media yet." EmptyState, so a second,
 * redundant (disabled) control up here would just be visual noise
 * pointing at the same fact twice — see this file's header.
 * @param {{ hasMedia: boolean, onClearAllClick?: (clearBtn: HTMLButtonElement) => void }} props
 * @returns {HTMLElement} <div class="gallery-admin-media-section-header">
 */
function createMediaSectionHeader({ hasMedia, onClearAllClick }) {
  const header = createElement('div', { classNames: ['gallery-admin-media-section-header'] });
  header.appendChild(createElement('h3', { classNames: ['gallery-admin-media-heading'], text: 'Media' }));

  if (hasMedia) {
    const clearBtn = createElement('button', {
      classNames: ['gallery-admin-clear-media-btn'],
      attrs: { type: 'button', 'aria-label': 'Clear all media from this memory' },
      text: 'Clear All',
    });
    clearBtn.addEventListener('click', () => onClearAllClick?.(clearBtn));
    header.appendChild(clearBtn);
  }

  return header;
}

/**
 * @param {{
 *   memory?: { id: string, title: string, created_at?: string, updated_at?: string, media?: {id: string, media_type: 'image'|'video'|'link', url: string, resolvedUrl: string}[] } | null,
 *   loadFailed?: boolean,
 *   loadError?: string,
 *   onBack?: () => void,
 *   onEditTitleSubmit?: (updatedMemory: { id: string, title: string }) => Promise<void>,
 *   onAddImageSubmit?: (memoryId: string, file: File) => Promise<boolean>,
 *   onAddVideoSubmit?: (memoryId: string, file: File) => Promise<boolean>,
 *   onAddLinkSubmit?: (memoryId: string, url: string) => Promise<void>,
 *   onDeleteMediaConfirm?: (item: {id: string, media_type: string, url: string}) => Promise<boolean>,
 *   onClearAllMediaConfirm?: (memoryId: string) => Promise<boolean>,
 * }} props `loadFailed`/`loadError` mirror
 *   GalleryMemoriesPage.js's own hard-error treatment — a failed (or
 *   since-deleted) memory replaces the header+placeholder with an
 *   EmptyState pointing back to the hub, same shape as that panel's
 *   own failed-getMemories() state. `memory.media` items need
 *   `resolvedUrl` already set (see this file's header) — AdminGalleryPage.js's
 *   buildDetailPanel() is the only caller and always provides it.
 *   onAddImageSubmit/onAddVideoSubmit are awaited by
 *   UploadGalleryMediaDialog.js itself (see that file's header for
 *   why) and resolve to whether the dialog should close; onAddLinkSubmit
 *   is fire-and-forget, same as onEditTitleSubmit above it.
 *   onDeleteMediaConfirm/onClearAllMediaConfirm (Sprint 3 Phase 3C) are
 *   awaited by handleDeleteMediaItem()/handleClearAllClick() below,
 *   AFTER the admin confirms in DeleteConfirmationDialog.js — resolving
 *   `false` resets that one control's local busy state (confirmed but
 *   failed); resolving `true` leaves it as-is, since a full-panel
 *   refresh from AdminGalleryPage.js is already on its way.
 * @returns {HTMLElement} <section class="gallery-admin-detail">
 */
export function createGalleryMemoryDetailPage({
  memory = null,
  loadFailed = false,
  loadError = '',
  onBack,
  onEditTitleSubmit,
  onAddImageSubmit,
  onAddVideoSubmit,
  onAddLinkSubmit,
  onDeleteMediaConfirm,
  onClearAllMediaConfirm,
} = {}) {
  const section = createElement('section', {
    classNames: ['gallery-admin-detail'],
    attrs: { 'aria-label': memory ? `${memory.title} memory` : 'Memory detail' },
  });

  section.appendChild(createBackLink(onBack));

  if (loadFailed || !memory) {
    section.appendChild(createEmptyState({
      icon: '⚠️',
      title: "Couldn't load this memory.",
      message: loadError || 'It may have already been deleted. Please go back and try again.',
      actionLabel: 'Back to Gallery Memories',
      onAction: onBack,
    }));
    return section;
  }

  const header = createElement('div', { classNames: ['gallery-admin-detail-header'] });

  header.appendChild(createElement('span', {
    classNames: ['gallery-admin-detail-icon'],
    attrs: { 'aria-hidden': 'true' },
    text: '📸',
  }));

  const headerText = createElement('div', { classNames: ['gallery-admin-detail-header-text'] });
  headerText.appendChild(createElement('h2', { text: memory.title }));
  headerText.appendChild(createElement('p', {
    text: `Created ${formatDate(memory.created_at) || '—'} · Updated ${formatDate(memory.updated_at) || '—'}`,
  }));
  header.appendChild(headerText);

  const editBtn = createElement('button', {
    classNames: ['gallery-admin-edit-title-btn'],
    attrs: { type: 'button', 'aria-label': `Edit title for ${memory.title}` },
    text: 'Edit Title',
  });
  editBtn.addEventListener('click', () => {
    section.appendChild(createEditMemoryTitleDialog({ memory, onSubmit: onEditTitleSubmit }));
  });
  header.appendChild(editBtn);

  section.appendChild(header);

  // Media section — heading (+ optional "Clear All", Sprint 3 Phase
  // 3C), then a toolbar that's always visible (so an empty memory can
  // be populated for the first time), then either the media grid or a
  // lighter empty state below it. See this file's header for why
  // GalleryMediaGrid.js is reused as-is rather than rebuilt here.
  const mediaSection = createElement('div', { classNames: ['gallery-admin-media-section'] });
  const media = Array.isArray(memory.media) ? memory.media : [];

  /**
   * Opens DeleteConfirmationDialog.js for "Clear All Media" — same
   * "component owns the confirmation, controller owns the actual
   * write" split every other destructive action in this codebase
   * follows (GalleryMemoriesPage.js#handleDeleteClick(), etc.).
   * Wording is this feature's own suggested copy, verbatim.
   * @param {HTMLButtonElement} clearBtn
   */
  function handleClearAllClick(clearBtn) {
    section.appendChild(createDeleteConfirmationDialog({
      title: 'Clear All Media',
      message: 'This will permanently remove all images, videos, and links from this memory. The memory itself will remain.',
      confirmLabel: 'Clear All',
      onConfirm: async () => {
        clearBtn.disabled = true;
        clearBtn.textContent = 'Clearing…';
        const success = await onClearAllMediaConfirm?.(memory.id);
        if (!success) {
          clearBtn.disabled = false;
          clearBtn.textContent = 'Clear All';
        }
        // on success, AdminGalleryPage.js re-renders this whole panel — this button (and its busy state) is discarded along with it
      },
    }));
  }

  /**
   * Wired to GalleryMediaGrid.js's own `onDeleteItem` prop — see that
   * file's header for why IT calls this directly rather than opening
   * the confirmation dialog itself, and why this file is the right
   * place for that dialog to actually open. `setBusy` is the small
   * closure that one tile's own Delete button passed down; it's only
   * ever flipped on AFTER the admin confirms below.
   * @param {{id: string, media_type: string, url: string}} item
   * @param {(busy: boolean) => void} setBusy
   */
  function handleDeleteMediaItem(item, setBusy) {
    section.appendChild(createDeleteConfirmationDialog({
      entityLabel: 'Media',
      itemName: getMediaItemLabel(item),
      onConfirm: async () => {
        setBusy(true);
        const success = await onDeleteMediaConfirm?.(item);
        if (!success) setBusy(false);
      },
    }));
  }

  mediaSection.appendChild(createMediaSectionHeader({
    hasMedia: media.length > 0,
    onClearAllClick: handleClearAllClick,
  }));

  mediaSection.appendChild(createMediaToolbar({
    onUploadImages: () => {
      section.appendChild(createUploadGalleryMediaDialog({
        mediaType: 'image',
        onSubmit: (file) => onAddImageSubmit?.(memory.id, file),
      }));
    },
    onUploadVideos: () => {
      section.appendChild(createUploadGalleryMediaDialog({
        mediaType: 'video',
        onSubmit: (file) => onAddVideoSubmit?.(memory.id, file),
      }));
    },
    onAddLink: () => {
      section.appendChild(createAddGalleryLinkDialog({
        onSubmit: (values) => onAddLinkSubmit?.(memory.id, values.url),
      }));
    },
  }));

  if (media.length > 0) {
    mediaSection.appendChild(createGalleryMediaGrid(media, { onDeleteItem: handleDeleteMediaItem }));
  } else {
    mediaSection.appendChild(createEmptyState({
      icon: '🖼️',
      title: 'No media yet.',
      message: 'Use the buttons above to add photos, videos, or links.',
    }));
  }

  section.appendChild(mediaSection);

  return section;
}

export default createGalleryMemoryDetailPage;
