/**
 * components/vault/ResourceCard.js
 * ─────────────────────────────────────────────────────────────────
 * A single resource card for the student Vault: file-type icon,
 * title, subject, a truncated description preview, category +
 * file-type badges, file size, upload date, and — new in Milestone
 * 3.3 — a real "Open" link.
 *
 * Milestone 3.3: reads the real resources_with_context row shape
 * (category_name/category_slug/subject_name/file_type/file_size/
 * upload_date) instead of the retired mock's camelCase shape. The
 * one field that ISN'T a raw database column is `publicUrl` — a
 * caller-computed field (pages/vault/VaultPage.js and
 * pages/search/SearchPage.js, via
 * storage.service.js#getResourceFileUrl() as of
 * 019_academic_resources_members_only.sql — a signed URL now, the
 * 'resources' bucket having gone private; still the same field name,
 * still merged onto each resource before
 * it reaches this component, exactly the same "resolve, then pass
 * down as a plain prop" pattern this file already used for category
 * icon/accent. Neither previously did anything when clicked — closing
 * that gap was the simplest version the architecture plan §5
 * describes: a link to the file's public URL, not a full previewer.
 *
 * The category accent (`--card-accent`, tinting the top border and
 * the category badge) now comes from models/resource.model.js's
 * getCategoryDisplayMeta(slug) — the same rename
 * ResourceCategoryPage.js's default renderer went through, still the
 * one accent system every category card in the app shares.
 *
 * The per-file-type icon map below is unchanged from before this
 * milestone — still reuses the same emoji choices
 * components/dashboard/UploadResourceDialog.js's own private
 * FILE_TYPE_ICONS map settled on, redefined here for the same reason
 * as before (that map is private to an Admin Console dialog file).
 *
 * Follows the same convention as every other components/ file: a
 * factory function returning a plain HTMLElement, content-agnostic,
 * no services/*.service.js imports.
 * ─────────────────────────────────────────────────────────────────
 */

import { createElement } from '../../utils/dom.js';
import { formatFileSize, formatDate, formatRelativeTime, truncate } from '../../utils/formatters.js';
import { getCategoryDisplayMeta } from '../../models/resource.model.js';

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
 * FEATURE 2 (Optional External URL): a URL-only resource has no
 * file_type to key off, so getFileTypeIcon()'s '📄' fallback would
 * read as "a mystery file" rather than "a link." Falls straight
 * through to the normal file-type icon whenever one exists (including
 * a file+URL resource — the file is still the primary artifact).
 * @param {import('../../models/resource.model.js').Resource} resource
 */
function getResourceIcon(resource) {
  if (resource.file_type) return getFileTypeIcon(resource.file_type);
  if (resource.external_url) return '🔗';
  return getFileTypeIcon(resource.file_type);
}

/**
 * @param {import('../../models/resource.model.js').Resource} resource
 * @returns {HTMLElement} <article class="vault-resource-card">
 */
export function createResourceCard(resource) {
  const meta = getCategoryDisplayMeta(resource.category_slug);

  const card = createElement('article', {
    classNames: ['vault-resource-card'],
    attrs: meta.accent ? { style: `--card-accent: var(--${meta.accent})` } : {},
  });

  // ── Header: file-type icon + title + subject ──
  const header = createElement('div', { classNames: ['vault-card-header'] });

  header.appendChild(createElement('span', {
    classNames: ['vault-card-icon'],
    attrs: { 'aria-hidden': 'true' },
    text: getResourceIcon(resource),
  }));

  const heading = createElement('div', { classNames: ['vault-card-heading'] });
  heading.appendChild(createElement('h3', {
    classNames: ['vault-card-title'],
    text: resource.title,
  }));
  if (resource.subject_name) {
    heading.appendChild(createElement('p', {
      classNames: ['vault-card-subject'],
      text: resource.subject_name,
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

  // ── Badges: category (accent-tinted) + file type + archived (all neutral except category) ──
  const badges = createElement('div', { classNames: ['vault-card-badges'] });
  badges.appendChild(createElement('span', {
    classNames: ['vault-card-badge', 'vault-card-badge--category'],
    text: resource.category_name,
  }));
  if (resource.file_type) {
    badges.appendChild(createElement('span', {
      classNames: ['vault-card-badge', 'vault-card-badge--filetype'],
      text: resource.file_type.toUpperCase(),
    }));
  }
  if (resource.is_archive) {
    badges.appendChild(createElement('span', {
      classNames: ['vault-card-badge', 'vault-card-badge--archived'],
      text: 'Archived',
    }));
  }
  card.appendChild(badges);

  // ── Footer: file size + upload date + Open link ──
  const footer = createElement('div', { classNames: ['vault-card-footer'] });
  if (Number.isFinite(resource.file_size) && resource.file_size > 0) {
    footer.appendChild(createElement('span', {
      classNames: ['vault-card-size'],
      text: formatFileSize(resource.file_size),
    }));
  }
  if (resource.upload_date) {
    const relative = formatRelativeTime(resource.upload_date);
    footer.appendChild(createElement('time', {
      classNames: ['vault-card-date'],
      attrs: {
        datetime: resource.upload_date,
        ...(relative ? { title: relative } : {}),
      },
      text: formatDate(resource.upload_date),
    }));
  }
  card.appendChild(footer);

  // FEATURE 2 (Optional External URL): a file and a link are two
  // independent, optional actions now, not an if/else — a file+URL
  // resource shows both. publicUrl stays exactly the unchanged "Open
  // →" it always was (see this file's header); external_url is new,
  // and deliberately never gets the same label/styling, so a URL-only
  // resource never reads as though it has a downloadable file
  // (FEATURE 2's own explicit requirement).
  const hasFile = Boolean(resource.publicUrl);
  const hasExternalUrl = Boolean(resource.external_url);

  if (hasFile || hasExternalUrl) {
    const actions = createElement('div', { classNames: ['vault-card-actions'] });

    if (hasFile) {
      actions.appendChild(createElement('a', {
        classNames: ['vault-card-open'],
        attrs: {
          href: resource.publicUrl,
          target: '_blank',
          rel: 'noopener noreferrer',
          'aria-label': `Open ${resource.title}`,
        },
        text: 'Open →',
      }));
    }

    if (hasExternalUrl) {
      actions.appendChild(createElement('a', {
        classNames: ['vault-card-open', 'vault-card-open--link'],
        attrs: {
          href: resource.external_url,
          target: '_blank',
          rel: 'noopener noreferrer',
          'aria-label': `Open ${resource.title} (external link)`,
        },
        text: 'Open Resource ↗',
      }));
    }

    card.appendChild(actions);
  }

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
