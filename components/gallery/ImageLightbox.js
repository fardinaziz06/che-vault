/**
 * components/gallery/ImageLightbox.js
 * ─────────────────────────────────────────────────────────────────
 * "Clicking an image should open a larger view. Keep the viewer
 * simple." (this feature's own brief, Sprint 3 Phase 2) — one enlarged
 * image, a close button, and nothing else: no prev/next navigation, no
 * captions, no zoom/pan. Opened by
 * components/gallery/GalleryMediaGrid.js when one of its image tiles
 * is clicked; to see a different image the visitor closes this and
 * clicks another thumbnail, same as this brief's own "keep it simple"
 * note asks for.
 *
 * A sibling of components/students/ClaimConfirmationDialog.js — same
 * overlay/Escape/backdrop-click-to-close family every dialog in this
 * codebase already shares, styled inline rather than in a stylesheet
 * (see that file's own header for why) — but with no bounded "dialog
 * box" of its own: the image itself is the whole point, so there's no
 * card, background, or border behind it the way a confirmation
 * dialog's message/buttons need. `role="dialog"`/`aria-modal="true"`
 * lives on the full-viewport overlay element directly instead of a
 * separate inner element, and `z-index: 1100` (every other dialog in
 * this codebase uses 1000) so this can stack correctly on top of
 * components/gallery/MemoryViewOverlay.js, which is already open
 * underneath it whenever this one appears.
 *
 * Deliberately content-agnostic like every dialog in this codebase —
 * it knows nothing about gallery_media rows, `memory_id`, or
 * services/*.service.js; the caller passes in a ready-to-use `src`
 * (already resolved to a real URL — see GalleryMediaGrid.js's header)
 * and this file does nothing but display it.
 * ─────────────────────────────────────────────────────────────────
 */

import { createElement } from '../../utils/dom.js';

// ── Inline style constants — same family as
// ── ClaimConfirmationDialog.js's OVERLAY_STYLE/etc., adapted for a
// ── chrome-less image viewer instead of a boxed message dialog. ──

const OVERLAY_STYLE = 'position:fixed;inset:0;background:rgba(6,10,16,0.92);'
  + 'display:flex;align-items:center;justify-content:center;padding:32px;z-index:1100;';

const IMG_STYLE = 'display:block;max-width:100%;max-height:100%;object-fit:contain;'
  + 'border-radius:8px;box-shadow:0 12px 40px rgba(0,0,0,0.5);';

const CLOSE_BTN_STYLE = 'position:fixed;top:20px;right:20px;width:40px;height:40px;'
  + 'display:flex;align-items:center;justify-content:center;background:rgba(16,22,32,0.85);'
  + 'border:1px solid var(--border2);border-radius:50%;color:var(--text);font-size:20px;'
  + 'line-height:1;cursor:pointer;transition:background 0.15s ease;z-index:1101;';
const CLOSE_BTN_HOVER_STYLE = `${CLOSE_BTN_STYLE}background:var(--bg3);`;

/** Swaps an element's inline style on mouseenter/mouseleave — same JS stand-in for `:hover` as every other dialog in this codebase. */
function applyHoverStyle(el, baseStyle, hoverStyle) {
  el.style.cssText = baseStyle;
  el.addEventListener('mouseenter', () => { el.style.cssText = hoverStyle; });
  el.addEventListener('mouseleave', () => { el.style.cssText = baseStyle; });
}

/**
 * @param {{ src: string, alt?: string, onClose?: () => void }} props
 *   `src` must already be a real, directly usable URL — see this
 *   file's header.
 * @returns {HTMLElement} A full-viewport `<div class="image-lightbox-overlay">`.
 *   Append it to the DOM to show it; it removes itself on close button /
 *   backdrop click / Escape, calling `onClose` each time (no arguments —
 *   same "the caller already knows what it opened this for" contract as
 *   ClaimConfirmationDialog.js).
 */
export function createImageLightbox({ src, alt = '', onClose } = {}) {
  const overlay = createElement('div', {
    classNames: ['image-lightbox-overlay'],
    attrs: {
      style: OVERLAY_STYLE,
      role: 'dialog',
      'aria-modal': 'true',
      'aria-label': 'Enlarged image',
      tabindex: '-1',
    },
  });

  function close() {
    overlay.remove();
    onClose?.();
  }

  // Backdrop click closes — only when the click actually lands on the
  // overlay itself, not on the image or the close button (both are
  // direct children, so a click on either never reaches this check).
  overlay.addEventListener('click', (event) => {
    if (event.target === overlay) close();
  });

  overlay.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      close();
    }
  });

  overlay.appendChild(createElement('img', {
    classNames: ['image-lightbox-img'],
    attrs: { src, alt, style: IMG_STYLE },
  }));

  const closeBtn = createElement('button', {
    classNames: ['image-lightbox-close-btn'],
    attrs: { type: 'button', 'aria-label': 'Close' },
    text: '✕',
  });
  applyHoverStyle(closeBtn, CLOSE_BTN_STYLE, CLOSE_BTN_HOVER_STYLE);
  closeBtn.addEventListener('click', close);
  overlay.appendChild(closeBtn);

  // Focus the close button once mounted, same "focus the dismiss
  // control" convention ClaimConfirmationDialog.js's own Cancel button
  // uses — caller appends `overlay` synchronously right after calling
  // this factory.
  setTimeout(() => closeBtn.focus(), 0);

  return overlay;
}

export default createImageLightbox;
