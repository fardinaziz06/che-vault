/**
 * components/gallery/GalleryMediaGrid.js
 * ─────────────────────────────────────────────────────────────────
 * The media grid inside one memory's detail view (Sprint 3 Phase 2,
 * `/gallery`) — images, videos, and external links, mixed freely in
 * insertion order inside ONE grid, exactly as this feature's own brief
 * illustrates it ("[photo] [photo] [video] / [photo] [link ] [photo] /
 * [video] [photo] [link ]" — three types interleaved in one layout,
 * not three separate sections). Opened from
 * components/gallery/MemoryViewOverlay.js; not used anywhere else.
 *
 * Every item needs `resolvedUrl` already set — a real, directly usable
 * URL — before it reaches this component: for 'image'/'video' that
 * means storage.service.js#getPublicUrl() has already turned the
 * Storage *path* gallery.service.js#getMemoryById() returned into a
 * public URL; for 'link' it's just that item's own `url` passed
 * through unchanged (already a full external URL — see that service
 * file's header). MemoryViewOverlay.js's own withResolvedMediaUrl()
 * helper does this the moment a memory's media loads, same
 * "resolve at the page/caller level, components just render" split
 * every other media-bearing component in this codebase already uses
 * (components/vault/ResourceCard.js's own `publicUrl`).
 *
 * Images: a responsive grid of square-cropped thumbnails
 * (object-fit: cover); clicking one opens
 * components/gallery/ImageLightbox.js — owned right here, not
 * delegated back up to MemoryViewOverlay.js or GalleryPage.js, since
 * "click an image thumbnail, see it larger" is intrinsic to what a
 * media grid IS, not a decision any particular caller makes (same
 * "a component can own opening its own simple dialog in response to
 * its own internal interaction" precedent
 * components/students/StudentCard.js already sets for its Claim
 * button -> ClaimConfirmationDialog).
 *
 * Videos: a native <video controls preload="metadata">, no custom
 * player — this feature's own brief is explicit ("Use native browser
 * video controls... Do not build a complex custom video player"), and
 * no reusable video component exists anywhere in this codebase to
 * prefer over that default (verified: no Dialog/Modal/Lightbox/Viewer/
 * Player component of any kind existed before this phase). No live
 * thumbnail is attempted on GalleryCard.js's hub-grid preview either,
 * for the same "native player only, nothing custom" reason — a poster
 * frame reliable across browsers/codecs would mean either fetching
 * video bytes just to paint a hub-grid thumbnail or a hand-rolled
 * frame-grab, both of which are exactly the "complex" this brief rules
 * out.
 *
 * Links: a plain card — a link icon, a generic "External Link" label
 * (015_department_gallery.sql ships no per-item title/caption column;
 * see gallery.service.js's header), the URL's own hostname (read
 * directly off the URL string itself, not a stored field — nothing
 * here is "per-media metadata", just a normal link-preview treatment),
 * and an "Open Link" affordance — opens in a new tab, nothing is ever
 * fetched or embedded from the destination (this feature's brief:
 * "Do NOT download or duplicate external content").
 *
 * Follows the same convention as every other components/ file: a
 * factory function returning a plain HTMLElement, content-agnostic,
 * no services/*.service.js imports.
 *
 * Sprint 3 Phase 3C (Media Deletion, Storage Cleanup & UI Polish) adds
 * one optional parameter — `onDeleteItem` — rather than a second,
 * near-duplicate "admin" component: components/dashboard/
 * GalleryMemoryDetailPage.js is the only caller that ever passes it;
 * every Public Gallery caller (MemoryViewOverlay.js) still calls
 * createGalleryMediaGrid(mediaItems) with nothing else, so the Public
 * Gallery's tiles render byte-identical to every phase before this
 * one — no wrapper element, no Delete button, at all. When a Delete
 * button IS wanted, it can't simply nest inside the image tile's own
 * `<button>` or the link tile's own `<a>` — nested interactive
 * elements are invalid markup — so `_wrapWithDelete()` below instead
 * makes the existing tile and a new sibling Delete button both plain
 * children of one extra, non-interactive `<div class="gallery-media-
 * tile-wrapper">`, only when `onDeleteItem` is supplied.
 *
 * That Delete button deliberately does NOT open
 * components/dashboard/DeleteConfirmationDialog.js itself, unlike how
 * this file already opens ImageLightbox.js in response to its own
 * image tile's click (see above) — doing so would give this file (
 * imported by the Public Gallery too, via MemoryViewOverlay.js) a
 * static import into components/dashboard/, an admin-only directory,
 * even though the button itself would never actually render on the
 * Public Gallery. `onDeleteItem(item, setBusy)` is called directly on
 * click instead and left entirely to its caller —
 * GalleryMemoryDetailPage.js, an admin-only file that already
 * legitimately imports that dialog for its own other flows — to open
 * it. `setBusy` is a small closure over that ONE button (see
 * _renderDeleteButton() below) so the caller can flip it to a
 * disabled state at exactly the right moment: after the admin
 * confirms, not while the confirmation dialog itself is merely open
 * (that dialog is already its own modal overlay, so there's nothing
 * this button needs to guard against while it's showing).
 * ─────────────────────────────────────────────────────────────────
 */

import { createElement } from '../../utils/dom.js';
import { createImageLightbox } from './ImageLightbox.js';

/** @param {string} url @returns {string} hostname with a leading "www." stripped, or '' if url isn't parseable */
function _getHostname(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

/**
 * Derives a short, human-meaningful label for one media item — an
 * image/video's file name (the last path segment of its Storage
 * `url`) or a link's hostname (via _getHostname() above). Sprint 3
 * Phase 3C: this feature's own brief gives exactly this pair of
 * examples ("department-night-abc123.jpg" / "facebook.com") for what
 * a delete confirmation should name, rather than a raw id or the full
 * Storage path/URL. Exported — not just used internally by
 * _renderDeleteButton() below — so
 * components/dashboard/GalleryMemoryDetailPage.js's own confirmation
 * dialog can quote back that exact same name without duplicating this
 * logic; see this file's header for why that file, not this one,
 * is the one that opens components/dashboard/
 * DeleteConfirmationDialog.js.
 * @param {{media_type: 'image'|'video'|'link', url: string}} item
 * @returns {string}
 */
export function getMediaItemLabel(item) {
  if (item.media_type === 'link') {
    return _getHostname(item.url) || 'this link';
  }
  const path = item.url || '';
  const lastSlash = path.lastIndexOf('/');
  const fileName = lastSlash >= 0 ? path.slice(lastSlash + 1) : path;
  return fileName || 'this file';
}

function _renderImageTile(item) {
  const tile = createElement('button', {
    classNames: ['gallery-media-tile', 'gallery-media-tile--image'],
    attrs: { type: 'button', 'aria-label': 'View larger image' },
  });
  tile.appendChild(createElement('img', {
    classNames: ['gallery-media-tile-img'],
    attrs: { src: item.resolvedUrl, alt: '', loading: 'lazy' }, // alt="" — no caption/description exists for this item (see this file's header); the lightbox it opens shows the same image with no extra context to lose
  }));
  tile.addEventListener('click', () => {
    document.body.appendChild(createImageLightbox({ src: item.resolvedUrl }));
  });
  return tile;
}

function _renderVideoTile(item) {
  const tile = createElement('div', { classNames: ['gallery-media-tile', 'gallery-media-tile--video'] });
  tile.appendChild(createElement('video', {
    classNames: ['gallery-media-tile-video'],
    attrs: { controls: '', preload: 'metadata', src: item.resolvedUrl },
  }, [
    document.createTextNode("Your browser doesn't support embedded video. "),
    createElement('a', {
      attrs: { href: item.resolvedUrl, target: '_blank', rel: 'noopener noreferrer' },
      text: 'Open the video',
    }),
    document.createTextNode(' instead.'),
  ]));
  return tile;
}

function _renderLinkTile(item) {
  const hostname = _getHostname(item.resolvedUrl);
  const tile = createElement('a', {
    classNames: ['gallery-media-tile', 'gallery-media-tile--link'],
    attrs: {
      href: item.resolvedUrl,
      target: '_blank',
      rel: 'noopener noreferrer',
      'aria-label': hostname ? `Open external link (${hostname})` : 'Open external link',
    },
  });
  tile.appendChild(createElement('span', { classNames: ['gallery-media-tile-link-icon'], attrs: { 'aria-hidden': 'true' }, text: '🔗' }));
  tile.appendChild(createElement('span', { classNames: ['gallery-media-tile-link-label'], text: 'External Link' }));
  if (hostname) {
    tile.appendChild(createElement('span', { classNames: ['gallery-media-tile-link-host'], text: hostname }));
  }
  tile.appendChild(createElement('span', { classNames: ['gallery-media-tile-link-open'], text: 'Open Link ↗' }));
  return tile;
}

const RENDERERS = Object.freeze({
  image: _renderImageTile,
  video: _renderVideoTile,
  link: _renderLinkTile,
});

/**
 * Builds the small "×" Delete overlay for one tile — Admin Gallery
 * only (see this file's header for exactly when this is ever called).
 * Calls `onDeleteItem(item, setBusy)` directly on click; does NOT open
 * a confirmation dialog itself — see this file's header for why that
 * has to happen one layer up, in
 * components/dashboard/GalleryMemoryDetailPage.js.
 * @param {{id: string, media_type: 'image'|'video'|'link', url: string}} item
 * @param {(item: object, setBusy: (busy: boolean) => void) => void} onDeleteItem
 * @returns {HTMLElement} <button class="gallery-media-delete-btn">
 */
function _renderDeleteButton(item, onDeleteItem) {
  const label = getMediaItemLabel(item);
  const btn = createElement('button', {
    classNames: ['gallery-media-delete-btn'],
    attrs: { type: 'button', 'aria-label': `Delete ${label}` },
    text: '✕',
  });

  function setBusy(busy) {
    btn.disabled = busy;
  }

  btn.addEventListener('click', () => onDeleteItem?.(item, setBusy));

  return btn;
}

/**
 * Wraps an already-built tile and its new sibling Delete button inside
 * one plain, non-interactive `<div>` — never a Delete `<button>`
 * nested inside the image tile's own `<button>` or the link tile's
 * own `<a>` (invalid, nested interactive markup — see this file's
 * header). The `gallery-media-tile-wrapper--<media_type>` modifier
 * class lets styles/pages/admin.css restore the couple of hover
 * touches (border-color) the nested tile sheds by handing its own
 * border/radius/background over to this wrapper — see that file's own
 * comment on `.gallery-media-tile-wrapper` for why.
 * @param {HTMLElement} tile
 * @param {{id: string, media_type: 'image'|'video'|'link', url: string}} item
 * @param {(item: object, setBusy: (busy: boolean) => void) => void} onDeleteItem
 * @returns {HTMLElement} <div class="gallery-media-tile-wrapper">
 */
function _wrapWithDelete(tile, item, onDeleteItem) {
  const wrapper = createElement('div', {
    classNames: ['gallery-media-tile-wrapper', `gallery-media-tile-wrapper--${item.media_type}`],
  });
  wrapper.appendChild(tile);
  wrapper.appendChild(_renderDeleteButton(item, onDeleteItem));
  return wrapper;
}

/**
 * @param {{id: string, media_type: 'image'|'video'|'link', url: string, resolvedUrl: string}[]} mediaItems
 *   Non-empty — every caller (Public and Admin alike) only reaches for
 *   this once it already knows a memory has media; a memory with none
 *   shows an empty state instead of an empty grid (see
 *   MemoryViewOverlay.js / GalleryMemoryDetailPage.js).
 * @param {{ onDeleteItem?: (item: object, setBusy: (busy: boolean) => void) => void }} [options]
 *   `onDeleteItem` is Admin-Gallery-only (Sprint 3 Phase 3C) — see
 *   this file's header. Omitted entirely by every Public Gallery
 *   caller (MemoryViewOverlay.js), which is what keeps public tiles
 *   rendering with no wrapper and no Delete button, byte-identical to
 *   every phase before this one.
 * @returns {HTMLElement} <div class="gallery-media-grid">
 */
export function createGalleryMediaGrid(mediaItems, { onDeleteItem } = {}) {
  const grid = createElement('div', { classNames: ['gallery-media-grid'] });

  mediaItems.forEach((item) => {
    const render = RENDERERS[item.media_type];
    if (!render) return; // unreachable given 015's own CHECK constraint on media_type; skip rather than throw if data is ever unexpected
    const tile = render(item);
    grid.appendChild(onDeleteItem ? _wrapWithDelete(tile, item, onDeleteItem) : tile);
  });

  return grid;
}

export default createGalleryMediaGrid;
