/**
 * components/gallery/MemoryViewOverlay.js
 * ─────────────────────────────────────────────────────────────────
 * "Clicking a memory should display all of its media." (this feature's
 * own brief, Sprint 3 Phase 2) — the overlay pages/gallery/GalleryPage.js
 * opens when a components/gallery/GalleryCard.js is clicked: the
 * memory's title, and its media (via
 * components/gallery/GalleryMediaGrid.js) once loaded.
 *
 * A sibling of components/students/ClaimConfirmationDialog.js — same
 * overlay/Escape/backdrop-click-to-close family every dialog in this
 * codebase already shares, styled inline rather than in a stylesheet
 * (see that file's own header for why), just sized for a media grid
 * instead of a short confirmation message, and with a close ("✕")
 * button in the header instead of Cancel/Confirm footer buttons — a
 * viewer, not a confirmation flow. components/gallery/ImageLightbox.js
 * is the one dialog in this codebase that opens on top of this one
 * (see that file's header for the z-index this implies).
 *
 * Unlike ClaimConfirmationDialog (fully built, in one call, before it's
 * ever appended), this overlay is a **controller object**
 * (`{ el, showLoading, showError, showMedia, close }`) — same shape
 * components/students/StudentToolbar.js's `{ el, setState }` already
 * establishes for a stateful component in this codebase — because
 * GalleryPage.js#handleOpenMemory() needs to append it immediately (so
 * clicking a card feels instant) and then fill in real content once
 * gallery.service.js#getMemoryById() actually resolves:
 *   1. append with showLoading() already called — a status line plus a
 *      handful of shimmering placeholder tiles, same "gallery-skeleton-
 *      block" shimmer recipe components/gallery/GalleryCard.js's own
 *      skeleton twin uses (styles/pages/gallery.css).
 *   2. on success: showMedia(items) — components/gallery/
 *      GalleryMediaGrid.js for a memory with media, or a plain "no
 *      media yet" components/common/EmptyState.js (no action) for one
 *      without — a legitimate, expected state once Sprint 3 Phase 3
 *      can create a memory before adding anything to it.
 *   3. on failure: showError(message, onRetry) — the same EmptyState +
 *      Retry pattern pages/students/StudentsPage.js already uses for
 *      its own failed getStudents() call, scoped to just this overlay
 *      rather than the whole page, so the hub grid behind it is
 *      untouched either way.
 * This file does not call gallery.service.js itself, and does not know
 * what "retry" means beyond calling the callback it was handed — that
 * stays GalleryPage.js's job, same "dialog doesn't know or care what
 * the caller does" division of responsibility
 * DeleteConfirmationDialog.js's own header documents for itself.
 * ─────────────────────────────────────────────────────────────────
 */

import { createElement, removeChildren } from '../../utils/dom.js';
import { createEmptyState } from '../common/EmptyState.js';
import { createGalleryMediaGrid } from './GalleryMediaGrid.js';

// ── Inline style constants — same family as
// ── ClaimConfirmationDialog.js's OVERLAY_STYLE/DIALOG_STYLE/etc.,
// ── sized for a scrollable media grid instead of a short message, with
// ── a header ✕ button (CLOSE_BTN_STYLE) in place of footer Cancel/
// ── Confirm buttons. ──────────────────────────────────────────────

const OVERLAY_STYLE = 'position:fixed;inset:0;background:rgba(6,10,16,0.78);'
  + 'display:flex;align-items:center;justify-content:center;padding:24px;z-index:1000;';

const DIALOG_STYLE = 'width:100%;max-width:1100px;max-height:calc(100vh - 48px);'
  + 'background:var(--surface);border:1px solid var(--border2);border-radius:16px;'
  + 'display:flex;flex-direction:column;overflow:hidden;'
  + 'box-shadow:0 12px 32px rgba(0,0,0,0.45);'; // shadow copied from ClaimConfirmationDialog.js's DIALOG_STYLE

const HEADER_STYLE = 'display:flex;align-items:flex-start;justify-content:space-between;gap:16px;'
  + 'padding:20px 24px;border-bottom:1px solid var(--border);flex-shrink:0;';

const TITLE_STYLE = 'font-family:var(--ff-display);font-size:20px;font-weight:600;color:var(--text);'
  + 'line-height:1.35;overflow-wrap:anywhere;';

const CLOSE_BTN_STYLE = 'flex-shrink:0;width:32px;height:32px;display:flex;align-items:center;'
  + 'justify-content:center;background:transparent;border:1px solid var(--border2);border-radius:8px;'
  + 'color:var(--text2);font-size:16px;line-height:1;cursor:pointer;'
  + 'transition:background 0.15s ease,color 0.15s ease;';
const CLOSE_BTN_HOVER_STYLE = `${CLOSE_BTN_STYLE}background:var(--bg3);color:var(--text);`;

const BODY_STYLE = 'padding:24px;overflow-y:auto;flex:1;';

const STATUS_TEXT_STYLE = 'font-family:var(--ff-mono);font-size:12.5px;letter-spacing:0.03em;'
  + 'color:var(--text3);margin-bottom:16px;';

const SKELETON_TILE_COUNT = 6;

/** Swaps an element's inline style on mouseenter/mouseleave — same JS stand-in for `:hover` as every other dialog in this codebase. */
function applyHoverStyle(el, baseStyle, hoverStyle) {
  el.style.cssText = baseStyle;
  el.addEventListener('mouseenter', () => { el.style.cssText = hoverStyle; });
  el.addEventListener('mouseleave', () => { el.style.cssText = baseStyle; });
}

function _renderLoading() {
  const wrap = createElement('div');
  wrap.appendChild(createElement('p', {
    attrs: { style: STATUS_TEXT_STYLE, 'aria-live': 'polite' },
    text: 'Loading memory…',
  }));
  const grid = createElement('div', { classNames: ['gallery-media-grid'], attrs: { 'aria-hidden': 'true' } });
  for (let i = 0; i < SKELETON_TILE_COUNT; i += 1) {
    grid.appendChild(createElement('div', { classNames: ['gallery-media-tile', 'gallery-skeleton-block'] }));
  }
  wrap.appendChild(grid);
  return wrap;
}

let dialogSeq = 0; // unique id suffix per dialog instance, so repeated opens never collide on id — same convention as ClaimConfirmationDialog.js

/**
 * @param {{ title: string, onClose?: () => void }} props
 * @returns {{
 *   el: HTMLElement,
 *   showLoading: () => void,
 *   showError: (message: string, onRetry?: () => void) => void,
 *   showMedia: (mediaItems: {id: string, media_type: string, url: string, resolvedUrl: string}[]) => void,
 *   close: () => void,
 * }} `el` is a full-viewport `<div class="memory-view-overlay">` — append
 *   it to the DOM, then drive its content with showLoading()/showError()/
 *   showMedia() as gallery.service.js#getMemoryById() progresses. Removes
 *   itself on the ✕ button / backdrop click / Escape / a direct close()
 *   call, calling `onClose` each time (no arguments — same "the caller
 *   already knows what it opened this for" contract as
 *   ClaimConfirmationDialog.js).
 */
export function createMemoryViewOverlay({ title, onClose } = {}) {
  dialogSeq += 1;
  const titleId = `memory-view-title-${dialogSeq}`;

  const overlay = createElement('div', {
    classNames: ['memory-view-overlay'],
    attrs: { style: OVERLAY_STYLE },
  });

  const dialog = createElement('div', {
    classNames: ['memory-view-dialog'],
    attrs: {
      role: 'dialog',
      'aria-modal': 'true',
      'aria-labelledby': titleId,
      tabindex: '-1',
      style: DIALOG_STYLE,
    },
  });

  function close() {
    overlay.remove();
    onClose?.();
  }

  // Backdrop click closes — only when the click actually lands on the
  // overlay itself, not the dialog panel (or anything inside it).
  overlay.addEventListener('click', (event) => {
    if (event.target === overlay) close();
  });

  // Escape closes. Scoped to `dialog` (not `document`), same "no
  // global listener to leak" reasoning ClaimConfirmationDialog.js's
  // own header gives.
  dialog.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      close();
    }
  });

  // ── Header: title + close button ──
  const header = createElement('div', { classNames: ['memory-view-header'], attrs: { style: HEADER_STYLE } });
  header.appendChild(createElement('h2', { attrs: { id: titleId, style: TITLE_STYLE }, text: title }));

  const closeBtn = createElement('button', {
    classNames: ['memory-view-close-btn'],
    attrs: { type: 'button', 'aria-label': 'Close' },
    text: '✕',
  });
  applyHoverStyle(closeBtn, CLOSE_BTN_STYLE, CLOSE_BTN_HOVER_STYLE);
  closeBtn.addEventListener('click', close);
  header.appendChild(closeBtn);
  dialog.appendChild(header);

  // ── Body: swapped between loading/error/media by the controller
  // methods below ──
  const body = createElement('div', { classNames: ['memory-view-body'], attrs: { style: BODY_STYLE } });
  dialog.appendChild(body);

  overlay.appendChild(dialog);

  // Focus the close button once mounted — same "focus the dismiss
  // control" convention ClaimConfirmationDialog.js's own Cancel button
  // uses. Caller appends `overlay` synchronously right after calling
  // this factory.
  setTimeout(() => closeBtn.focus(), 0);

  return {
    el: overlay,

    showLoading() {
      removeChildren(body);
      body.appendChild(_renderLoading());
    },

    showError(message, onRetry) {
      removeChildren(body);
      body.appendChild(createEmptyState({
        icon: '⚠️',
        title: "Couldn't load this memory.",
        message: message || 'Something went wrong. Please try again.',
        actionLabel: 'Retry',
        onAction: onRetry,
      }));
    },

    showMedia(mediaItems) {
      removeChildren(body);
      if (!mediaItems.length) {
        body.appendChild(createEmptyState({
          icon: '🖼️',
          title: 'No media yet.',
          message: "This memory doesn't have any photos, videos, or links in it yet.",
        }));
        return;
      }
      body.appendChild(createGalleryMediaGrid(mediaItems));
    },

    close,
  };
}

export default createMemoryViewOverlay;
