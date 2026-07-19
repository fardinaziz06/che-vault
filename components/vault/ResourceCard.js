/**
 * components/vault/ResourceCard.js
 * ─────────────────────────────────────────────────────────────────
 * A single resource card for the student Resource Library (Phase 4.3
 * — Student Resource Library Experience): file-type icon, title,
 * subject, a truncated description preview, category + file-type
 * badges, file size, and upload date. Read-only/display-only —
 * previews and downloads are out of scope for this phase (the same
 * "arrive in a future milestone" boundary
 * pages/admin/AdminResourcesPage.js's own header already draws on
 * the Admin side), so nothing here is a link or button.
 *
 * Also exports createResourceCardSkeleton() — a same-shaped, inert
 * placeholder shown by pages/vault/VaultPage.js while data is
 * loading, kept in this file so the two stay visually in sync if the
 * card layout ever changes.
 *
 * The category accent (`--card-accent`, tinting the top border and
 * the category badge) reuses models/resource.model.js's own
 * RESOURCE_CATEGORY_META — the exact inline-custom-property
 * convention components/dashboard/ResourcesPage.js and
 * ResourceCategoryPage.js already use for the Admin Resource
 * Manager's cards — rather than inventing a second accent system.
 *
 * The per-file-type icon map below is new (this page's file types
 * are broader than a single category) but reuses the same emoji
 * choices components/dashboard/UploadResourceDialog.js's own private
 * FILE_TYPE_ICONS map already settled on, so a PDF looks like a PDF
 * everywhere in the app. It's redefined here rather than imported
 * because that map is a private, unexported constant inside an Admin
 * Console dialog file — this student-facing component has no reason
 * to depend on admin internals for it.
 *
 * Follows the same convention as every other components/ file: a
 * factory function returning a plain HTMLElement, content-agnostic,
 * no services/*.service.js imports.
 * ─────────────────────────────────────────────────────────────────
 */

import { createElement } from '../../utils/dom.js';
import { formatFileSize, formatDate, formatRelativeTime, truncate } from '../../utils/formatters.js';
import { RESOURCE_CATEGORY_META } from '../../models/resource.model.js';

const DESCRIPTION_PREVIEW_LENGTH = 120;

/** Same icon choices as UploadResourceDialog.js's private FILE_TYPE_ICONS — see file header. */
const FILE_TYPE_ICONS = Object.freeze({
  pdf: '📕',
  doc: '📝',
  docx: '📝',
  ppt: '📊',
  pptx: '📊',
  jpg: '🖼️',
  jpeg: '🖼️',
  png: '🖼️',
  zip: '🗜️',
});

function getFileTypeIcon(fileType) {
  return FILE_TYPE_ICONS[String(fileType || '').toLowerCase()] || '📄';
}

/**
 * @param {import('../../models/resource.model.js').Resource} resource
 * @returns {HTMLElement} <article class="vault-resource-card">
 */
export function createResourceCard(resource) {
  const meta = RESOURCE_CATEGORY_META[resource.category] || {};

  const card = createElement('article', {
    classNames: ['vault-resource-card'],
    attrs: meta.accent ? { style: `--card-accent: var(--${meta.accent})` } : {},
  });

  // ── Header: file-type icon + title + subject ──
  const header = createElement('div', { classNames: ['vault-card-header'] });

  header.appendChild(createElement('span', {
    classNames: ['vault-card-icon'],
    attrs: { 'aria-hidden': 'true' },
    text: getFileTypeIcon(resource.fileType),
  }));

  const heading = createElement('div', { classNames: ['vault-card-heading'] });
  heading.appendChild(createElement('h3', {
    classNames: ['vault-card-title'],
    text: resource.title,
  }));
  if (resource.subjectId) {
    heading.appendChild(createElement('p', {
      classNames: ['vault-card-subject'],
      text: resource.subjectId,
    }));
  }
  header.appendChild(heading);
  card.appendChild(header);

  // ── Description preview (truncated) ──
  if (resource.description) {
    card.appendChild(createElement('p', {
      classNames: ['vault-card-desc'],
      text: truncate(resource.description, DESCRIPTION_PREVIEW_LENGTH),
    }));
  }

  // ── Badges: category (accent-tinted) + file type (neutral) ──
  const badges = createElement('div', { classNames: ['vault-card-badges'] });
  badges.appendChild(createElement('span', {
    classNames: ['vault-card-badge', 'vault-card-badge--category'],
    text: resource.category,
  }));
  if (resource.fileType) {
    badges.appendChild(createElement('span', {
      classNames: ['vault-card-badge', 'vault-card-badge--filetype'],
      text: resource.fileType.toUpperCase(),
    }));
  }
  card.appendChild(badges);

  // ── Footer: file size + upload date ──
  const footer = createElement('div', { classNames: ['vault-card-footer'] });
  if (Number.isFinite(resource.fileSize) && resource.fileSize > 0) {
    footer.appendChild(createElement('span', {
      classNames: ['vault-card-size'],
      text: formatFileSize(resource.fileSize),
    }));
  }
  if (resource.uploadDate) {
    const relative = formatRelativeTime(resource.uploadDate);
    footer.appendChild(createElement('time', {
      classNames: ['vault-card-date'],
      attrs: {
        datetime: resource.uploadDate,
        ...(relative ? { title: relative } : {}),
      },
      text: formatDate(resource.uploadDate),
    }));
  }
  card.appendChild(footer);

  return card;
}

/**
 * Same DOM shape as createResourceCard(), filled with inert grey
 * blocks instead of real content — shown while VaultPage.js's data is
 * loading. Decorative only (aria-hidden): screen readers rely on the
 * page's own "Loading resources…" status text instead — see
 * pages/vault/VaultPage.js.
 *
 * @returns {HTMLElement}
 */
export function createResourceCardSkeleton() {
  const card = createElement('article', {
    classNames: ['vault-resource-card', 'vault-resource-card--skeleton'],
    attrs: { 'aria-hidden': 'true' },
  });

  const header = createElement('div', { classNames: ['vault-card-header'] });
  header.appendChild(createElement('span', { classNames: ['vault-skeleton-block', 'vault-skeleton-icon'] }));

  const heading = createElement('div', { classNames: ['vault-card-heading'] });
  heading.appendChild(createElement('span', { classNames: ['vault-skeleton-block', 'vault-skeleton-line', 'vault-skeleton-line--title'] }));
  heading.appendChild(createElement('span', { classNames: ['vault-skeleton-block', 'vault-skeleton-line', 'vault-skeleton-line--subject'] }));
  header.appendChild(heading);
  card.appendChild(header);

  card.appendChild(createElement('span', { classNames: ['vault-skeleton-block', 'vault-skeleton-line', 'vault-skeleton-line--desc'] }));
  card.appendChild(createElement('span', { classNames: ['vault-skeleton-block', 'vault-skeleton-line', 'vault-skeleton-line--desc-short'] }));

  const footer = createElement('div', { classNames: ['vault-card-footer'] });
  footer.appendChild(createElement('span', { classNames: ['vault-skeleton-block', 'vault-skeleton-pill'] }));
  footer.appendChild(createElement('span', { classNames: ['vault-skeleton-block', 'vault-skeleton-pill'] }));
  card.appendChild(footer);

  return card;
}

export default createResourceCard;
