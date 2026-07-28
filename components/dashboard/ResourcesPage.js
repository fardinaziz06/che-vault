/**
 * components/dashboard/ResourcesPage.js
 * ─────────────────────────────────────────────────────────────────
 * "All categories" hub view — renders a grid of resource category
 * cards, one per real category (services/resource.service.js#getCategories(),
 * six fixed rows) plus, where the caller includes it, a synthetic
 * Archive card (models/resource.model.js#ARCHIVE_VIRTUAL_CATEGORY —
 * see that file's header for why Archive is a flag, not a database
 * category). Each card shows its live resource count. Clicking a card
 * hands off to ResourceCategoryPage.js for that category.
 *
 * Used at /admin/resources (pages/admin/AdminResourcesPage.js, which
 * computes counts and owns the hub/category-detail view-state switch)
 * and, since Milestone 3.3, reused as-is for the student Vault's own
 * category-card landing view (pages/vault/VaultPage.js) — the plan's
 * explicit recommendation ("adapt this same pattern for the student
 * Vault, rather than designing a new one"). The only prop that
 * differs between the two callers is `onUpload`: the Admin controller
 * always passes one, the student Vault never does (see
 * createHubHeader() below).
 *
 * Follows the same convention as AcademicYearsPanel.js: a factory
 * function returning a plain HTMLElement, content-agnostic (data +
 * callbacks come in as props), no services/*.service.js imports.
 * ─────────────────────────────────────────────────────────────────
 */

import { createElement } from '../../utils/dom.js';

/**
 * @typedef {Object} ResourceCategoryCardData
 * @property {string} key    - The category's slug (matches Resource.category_slug)
 * @property {string} label  - Display label (the category's real name)
 * @property {number} count  - Resource count for this category
 * @property {string} [icon]
 * @property {string} [accent]      - Design token name, e.g. 'teal'
 * @property {string} [description]
 */

/**
 * @param {ResourceCategoryCardData} category
 * @param {{ onSelectCategory?: (key: string) => void }} handlers
 * @returns {HTMLElement}
 */
function createCategoryCard(category, { onSelectCategory } = {}) {
  const card = createElement('button', {
    classNames: ['resources-category-card'],
    attrs: {
      type: 'button',
      'aria-label': `View ${category.label} category (${category.count} resources)`,
      ...(category.accent ? { style: `--card-accent: var(--${category.accent})` } : {}),
    },
  });

  if (category.icon) {
    card.appendChild(createElement('span', {
      classNames: ['resources-category-card-icon'],
      attrs: { 'aria-hidden': 'true' },
      text: category.icon,
    }));
  }

  card.appendChild(createElement('span', {
    classNames: ['resources-category-card-name'],
    text: category.label,
  }));

  card.appendChild(createElement('span', {
    classNames: ['resources-category-card-count'],
    text: `${category.count} resource${category.count === 1 ? '' : 's'}`,
  }));

  card.addEventListener('click', () => onSelectCategory?.(category.key));

  return card;
}

/**
 * `onUpload` is optional (Milestone 3.3): omitted entirely by the
 * student Vault, which has no upload capability, this now skips
 * rendering the button at all — previously it always rendered,
 * calling an optional-chained no-op when unset, which left a
 * non-functional "Upload Resource" button visible to students. Only
 * the Admin Resource Manager, which always passes a real handler,
 * ever renders this button now — same as before for that caller.
 *
 * @param {{ onUpload?: () => void }} handlers
 * @returns {HTMLElement} <div class="resources-hub-header">
 */
function createHubHeader({ onUpload } = {}) {
  const header = createElement('div', { classNames: ['resources-hub-header'] });
  header.appendChild(createElement('h2', { text: 'All Categories' }));

  if (onUpload) {
    const uploadBtn = createElement('button', {
      classNames: ['resources-upload-btn'],
      attrs: { type: 'button' },
    });
    uploadBtn.appendChild(createElement('span', {
      classNames: ['resources-upload-btn-icon'],
      attrs: { 'aria-hidden': 'true' },
      text: '↑',
    }));
    uploadBtn.appendChild(createElement('span', { text: 'Upload Resource' }));
    uploadBtn.addEventListener('click', () => onUpload());
    header.appendChild(uploadBtn);
  }

  return header;
}

/**
 * @param {{
 *   categories: ResourceCategoryCardData[],
 *   onSelectCategory?: (key: string) => void,
 *   onUpload?: () => void,
 * }} props
 * @returns {HTMLElement} <section class="resources-hub">
 */
export function createResourcesPage({ categories = [], onSelectCategory, onUpload } = {}) {
  const section = createElement('section', {
    classNames: ['resources-hub'],
    attrs: { 'aria-label': 'Resource categories' },
  });

  section.appendChild(createHubHeader({ onUpload }));

  const grid = createElement('div', { classNames: ['resources-category-grid'] });
  categories.forEach((category) => {
    grid.appendChild(createCategoryCard(category, { onSelectCategory }));
  });

  section.appendChild(grid);

  return section;
}

export default createResourcesPage;
