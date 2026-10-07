/**
 * pages/gallery/GalleryPage.js
 * ─────────────────────────────────────────────────────────────────
 * Controller for the public Department Gallery (Sprint 3 Phase 2,
 * `/gallery`) — a read-only collection of department "memories", each
 * a title plus a mixed collection of images, videos, and external
 * links. No uploading, no editing, no admin CRUD — this phase's own
 * brief is explicit ("PUBLIC READ-ONLY Gallery functionality"); an
 * Admin Gallery Manager is Sprint 3 Phase 3, against this same schema
 * (Sprint 3 Phase 1, already merged: gallery_memories/gallery_media,
 * their RLS, and the `gallery` Storage bucket — see
 * services/gallery.service.js's own header).
 *
 * Same overall shape as pages/students/StudentsPage.js (header ->
 * status line -> skeleton-filled grid -> fetch -> real cards) — fetch
 * the memory list ONCE via gallery.service.js#getMemories() and render
 * it, no search/filter toolbar at all: this feature's own "DO NOT
 * OVERENGINEER" list rules out "complex ordering controls", and
 * nothing in its brief asks for search or filtering the way Sprint 2
 * Phase 2's own brief specifically asked StudentsPage.js for a search
 * + batch toolbar.
 *
 * Opening a memory (components/gallery/MemoryViewOverlay.js) makes a
 * *second*, fresh gallery.service.js#getMemoryById() call rather than
 * reusing whatever getMemories() already returned — see that service
 * file's own header for why the two calls return deliberately
 * different shapes, and MemoryViewOverlay.js's own header for the
 * loading/error/media sequence handleOpenMemory() below drives it
 * through.
 *
 * Loading states follow StudentsPage.js's own precedent: a failed
 * getMemories() call is a hard error (components/common/EmptyState.js
 * + Retry, replacing the whole grid) — the memory list IS this page's
 * primary content, same reasoning that file's header gives for
 * getStudents(). There's no secondary lookup here to soft-degrade in
 * the first place (no batches-style filter data): getMemories()
 * already returns everything the hub grid needs.
 *
 * Every image/video URL that reaches a component here is already
 * resolved to a real, directly usable URL — withResolvedPreviewUrl()/
 * withResolvedMediaUrl() below do that (via
 * storage.service.js#getPublicUrl(), same "resolve at the page level"
 * split pages/vault/VaultPage.js's own withPublicUrl() helper already
 * uses for resource files) — GalleryCard.js/GalleryMediaGrid.js never
 * touch STORAGE_BUCKETS or call a service themselves.
 * ─────────────────────────────────────────────────────────────────
 */

import { BasePage } from '../common/BasePage.js';
import { createElement, removeChildren } from '../../utils/dom.js';
import { getMemories, getMemoryById, getPublicUrl } from '../../services/index.js';
import { STORAGE_BUCKETS } from '../../config/supabase.config.js';
import { createGalleryCard, createGalleryCardSkeleton } from '../../components/gallery/GalleryCard.js';
import { createMemoryViewOverlay } from '../../components/gallery/MemoryViewOverlay.js';
import { createEmptyState } from '../../components/common/EmptyState.js';
import { logger } from '../../utils/logger.js';

const SKELETON_COUNT = 8; // same as StudentsPage.js's/VaultPage.js's own SKELETON_COUNT

/**
 * Resolves memory.preview's Storage path into a real public URL — only
 * meaningful for an 'image' preview; a 'video'/'link' preview renders
 * as a fixed placeholder tile with no URL needed at all (see
 * GalleryCard.js's own _renderThumb()), so this leaves the memory
 * untouched otherwise.
 * @param {object} memory - a row from getMemories()
 */
async function withResolvedPreviewUrl(memory) {
  if (memory.preview?.media_type !== 'image') return memory;
  return { ...memory, previewPublicUrl: await getPublicUrl(STORAGE_BUCKETS.GALLERY, memory.preview.url) };
}

/**
 * Resolves one media item's Storage path (image/video) into a real
 * public URL, or passes a link's own external URL through unchanged —
 * see gallery.service.js's header for why `url` means different
 * things per media_type.
 * @param {object} item - one entry from getMemoryById()'s `media` array
 */
async function withResolvedMediaUrl(item) {
  if (item.media_type === 'link') return { ...item, resolvedUrl: item.url };
  return { ...item, resolvedUrl: await getPublicUrl(STORAGE_BUCKETS.GALLERY, item.url) };
}

export class GalleryPage extends BasePage {
  constructor() {
    super({ title: 'Department Gallery' });
  }

  async mount(container) {
    removeChildren(container);

    const page = createElement('div', { classNames: ['gallery-page'] });

    // ── Header — same structure/classes-with-a-different-prefix as
    // StudentsPage.js's own header (home link, eyebrow, h1, subtitle) ──
    const header = createElement('header', { classNames: ['gallery-header'] });
    header.appendChild(createElement('a', {
      classNames: ['gallery-home-link'],
      attrs: { href: '/', 'aria-label': 'ChE Vault home' },
    }, [
      createElement('span', { attrs: { 'aria-hidden': 'true' }, text: '←' }),
      createElement('span', { text: 'Home' }),
    ]));
    header.appendChild(createElement('p', { classNames: ['gallery-eyebrow'], text: 'RUET · Chemical Engineering' }));
    header.appendChild(createElement('h1', { text: 'Department Gallery' }));
    header.appendChild(createElement('p', {
      classNames: ['gallery-subtitle'],
      text: 'A place to preserve department memories — browse photos, videos, and links from department nights, tours, and more.',
    }));
    page.appendChild(header);

    const mainEl = createElement('div', { classNames: ['gallery-main'] });
    page.appendChild(mainEl);

    container.appendChild(page);

    await this._loadAndRender(mainEl);
  }

  /**
   * The data-dependent body (status line + grid). Split out from
   * mount() so a failed load's Retry action can re-run just this part
   * without re-building the static header above it — same split
   * StudentsPage.js's own _loadAndRender() uses.
   * @param {HTMLElement} mainEl
   */
  async _loadAndRender(mainEl) {
    removeChildren(mainEl);

    const statusEl = createElement('p', {
      classNames: ['gallery-status'],
      attrs: { 'aria-live': 'polite' },
      text: 'Loading memories…',
    });
    mainEl.appendChild(statusEl);

    const gridEl = createElement('div', {
      classNames: ['gallery-grid'],
      attrs: { 'aria-label': 'Department memories', 'aria-busy': 'true' },
    });
    mainEl.appendChild(gridEl);

    for (let i = 0; i < SKELETON_COUNT; i += 1) {
      gridEl.appendChild(createGalleryCardSkeleton());
    }

    const memoriesResult = await getMemories();
    gridEl.removeAttribute('aria-busy');

    // Hard error state — see this file's header for why this is a
    // direct replacement of the grid, same treatment
    // StudentsPage.js's own failed getStudents() call gets.
    if (!memoriesResult.success) {
      removeChildren(gridEl);
      statusEl.textContent = 'Failed to load the gallery.';
      gridEl.appendChild(createEmptyState({
        icon: '⚠️',
        title: "Couldn't load the gallery.",
        message: memoriesResult.error || 'Something went wrong. Please try again.',
        actionLabel: 'Retry',
        onAction: () => this._loadAndRender(mainEl),
      }));
      return;
    }

    const memories = memoriesResult.data;
    removeChildren(gridEl);

    if (memories.length === 0) {
      statusEl.textContent = 'No memories yet.';
      gridEl.appendChild(createEmptyState({
        icon: '📸',
        title: 'No memories yet.',
        message: "Department memories will show up here once they're added.",
      }));
      return;
    }

    statusEl.textContent = `Showing ${memories.length} memor${memories.length === 1 ? 'y' : 'ies'}`;

    /**
     * Opens MemoryViewOverlay.js immediately, in its loading state, so
     * the click feels instant — then fetches this memory's full media
     * list via getMemoryById() (see this file's header for why that's
     * a fresh call rather than a reuse of `memories` above) and drives
     * the overlay's showMedia()/showError() from the result. `load` is
     * its own named function (not inlined) purely so showError()'s
     * Retry can call it again — same "retry re-runs the same load"
     * shape this page's own EmptyState + Retry above already uses.
     * @param {object} memory - a row from `memories` (only .id/.title used)
     */
    async function handleOpenMemory(memory) {
      const overlay = createMemoryViewOverlay({ title: memory.title });
      document.body.appendChild(overlay.el);
      overlay.showLoading();

      async function load() {
        const result = await getMemoryById(memory.id);
        if (!result.success) {
          logger.warn('[GalleryPage] Failed to load memory:', result.error);
          overlay.showError(result.error, load);
          return;
        }
        const media = await Promise.all(result.data.media.map(withResolvedMediaUrl));
        overlay.showMedia(media);
      }

      await load();
    }

    const resolvedMemories = await Promise.all(memories.map(withResolvedPreviewUrl));
    resolvedMemories.forEach((memory) => {
      gridEl.appendChild(createGalleryCard(memory, { onOpen: handleOpenMemory }));
    });
  }

  unmount() {
    // Nothing to tear down: no timers or subscriptions outlive mount()
    // beyond MemoryViewOverlay.js/ImageLightbox.js's own setTimeout
    // calls, each scoped to elements those dialogs own and remove
    // themselves — same note as StudentsPage.js's own unmount().
  }
}

export default GalleryPage;
