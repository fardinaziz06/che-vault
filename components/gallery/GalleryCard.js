/**
 * components/gallery/GalleryCard.js
 * ─────────────────────────────────────────────────────────────────
 * A single memory card for the public Department Gallery's hub grid
 * (Sprint 3 Phase 2, `/gallery`): a thumbnail (or a type-appropriate
 * placeholder), the memory's title, and a plain media-count badge —
 * "the memory title is enough" per this feature's own brief, so
 * there's deliberately nothing else here (no captions, no per-media
 * titles, no date, no tags — see that brief's own "DO NOT
 * OVERENGINEER" list).
 *
 * Unlike components/students/StudentCard.js / components/vault/
 * ResourceCard.js (a card with zero-to-several small interactive
 * sub-elements inside it — a Facebook link, a Claim button), a gallery
 * card has exactly one interaction: open the memory. So, unlike
 * either of those, the card itself IS a native <button> rather than an
 * <article> with role="button"/tabindex/keydown wired on top — real
 * button semantics give Enter/Space activation and focus styling for
 * free, and there's no nested interactive content here for a <button>
 * to conflict with (nothing here is itself a link or another button).
 * createGalleryCardSkeleton() below stays a plain, non-interactive
 * <div> rather than a second inert <button> — an aria-hidden button
 * that's still keyboard-focusable is a known accessibility trap.
 *
 * `memory.preview` (`{ media_type, url } | null`) and `memory.media_count`
 * are gallery.service.js#getMemories()'s own derived fields, not raw
 * `gallery_memories` columns — see that file's header for why the hub
 * grid gets a lightweight summary instead of each memory's full media
 * list. `memory.previewPublicUrl` is a caller-resolved field on top of
 * that: pages/gallery/GalleryPage.js resolves a Storage *path* into a
 * real public URL (storage.service.js#getPublicUrl(), via that page's
 * own withResolvedMediaUrl() helper) before this component ever sees
 * it — same "resolve, then pass down as a plain prop" split
 * components/vault/ResourceCard.js's own `publicUrl` field already
 * uses. A 'link' preview needs no such resolution (its `url` already
 * IS the destination), so previewPublicUrl is only ever set for an
 * 'image' preview — see _renderThumb() below.
 *
 * Follows the same convention as every other components/ file: a
 * factory function returning a plain HTMLElement, content-agnostic,
 * no services/*.service.js imports.
 * ─────────────────────────────────────────────────────────────────
 */

import { createElement } from '../../utils/dom.js';

// Placeholder glyph + label for a thumbnail that isn't a real image —
// either the preview item is a video/link (no still frame to show; see
// this file's header for why videos aren't given a live thumbnail
// either — GalleryMediaGrid.js's own header covers that decision for
// the media grid itself, the same reasoning applies here) or the
// memory has no media in it yet at all.
const PLACEHOLDER_BY_TYPE = Object.freeze({
  video: { icon: '🎬', label: 'Video' },
  link: { icon: '🔗', label: 'Link' },
  none: { icon: '🖼️', label: 'No media yet' },
});

function formatMediaCountLabel(count) {
  if (!count) return 'No media yet';
  return `${count} item${count === 1 ? '' : 's'}`;
}

/** @param {{media_type: string, url: string}|null} preview @param {string|null} previewPublicUrl */
function _renderThumb(preview, previewPublicUrl) {
  const thumb = createElement('div', { classNames: ['gallery-card-thumb'] });

  if (preview?.media_type === 'image' && previewPublicUrl) {
    thumb.appendChild(createElement('img', {
      classNames: ['gallery-card-thumb-img'],
      attrs: { src: previewPublicUrl, alt: '', loading: 'lazy' }, // alt="" — decorative, the title text below is this card's accessible name
    }));
    return thumb;
  }

  const { icon, label } = PLACEHOLDER_BY_TYPE[preview?.media_type] || PLACEHOLDER_BY_TYPE.none;
  thumb.appendChild(createElement('div', {
    classNames: ['gallery-card-thumb-placeholder'],
  }, [
    createElement('span', { attrs: { 'aria-hidden': 'true' }, text: icon }),
    createElement('span', { classNames: ['gallery-card-thumb-placeholder-label'], text: label }),
  ]));
  return thumb;
}

/**
 * @param {{
 *   id: string,
 *   title: string,
 *   media_count: number,
 *   preview: {media_type: string, url: string}|null,
 *   previewPublicUrl?: string|null,
 * }} memory - a row from gallery.service.js#getMemories(), plus
 *   pages/gallery/GalleryPage.js's own resolved previewPublicUrl
 * @param {{ onOpen?: (memory: object) => void }} [options]
 * @returns {HTMLElement} <button class="gallery-card">
 */
export function createGalleryCard(memory, { onOpen } = {}) {
  const card = createElement('button', {
    classNames: ['gallery-card'],
    attrs: { type: 'button', 'aria-label': `Open memory: ${memory.title}` },
  });

  card.appendChild(_renderThumb(memory.preview, memory.previewPublicUrl));

  const body = createElement('div', { classNames: ['gallery-card-body'] });
  body.appendChild(createElement('h3', { classNames: ['gallery-card-title'], text: memory.title }));
  body.appendChild(createElement('span', {
    classNames: ['gallery-card-badge'],
    text: formatMediaCountLabel(memory.media_count),
  }));
  card.appendChild(body);

  card.addEventListener('click', () => onOpen?.(memory));

  return card;
}

/**
 * Same DOM shape as createGalleryCard(), filled with inert grey blocks
 * instead of real content — shown while GalleryPage.js's data is
 * loading. A plain, non-interactive <div> rather than a second
 * <button> — see this file's header for why. Decorative only
 * (aria-hidden): screen readers rely on the page's own status text
 * instead, same convention as every other skeleton card in this
 * codebase (StudentCard.js, ResourceCard.js).
 *
 * @returns {HTMLElement}
 */
export function createGalleryCardSkeleton() {
  const card = createElement('div', {
    classNames: ['gallery-card', 'gallery-card--skeleton'],
    attrs: { 'aria-hidden': 'true' },
  });

  card.appendChild(createElement('div', {
    classNames: ['gallery-card-thumb', 'gallery-skeleton-block'],
  }));

  const body = createElement('div', { classNames: ['gallery-card-body'] });
  body.appendChild(createElement('span', { classNames: ['gallery-skeleton-block', 'gallery-skeleton-line', 'gallery-skeleton-line--title'] }));
  body.appendChild(createElement('span', { classNames: ['gallery-skeleton-block', 'gallery-skeleton-pill'] }));
  card.appendChild(body);

  return card;
}

export default createGalleryCard;
