/**
 * components/dashboard/ResourcesPage.js
 * ─────────────────────────────────────────────────────────────────
 * "All categories" hub view for the Resource Manager — Phase 4.1
 * (Resource Manager Foundation). Renders a grid of placeholder
 * resource cards, one per fixed category (Books, Class Notes,
 * Provided Copies, CT Questions, Semester Questions, Lab Reports,
 * Archive — see models/resource.model.js#RESOURCE_CATEGORY_LIST),
 * each showing its resource count. Clicking a card hands off to
 * ResourceCategoryPage.js for that category.
 *
 * This is the default view at /admin/resources; see
 * pages/admin/AdminResourcesPage.js, the controller that computes
 * counts via services/resourceManager.service.js and owns the
 * hub/category local view-state switch (same "local state, no
 * routing" pattern AdminAcademicPage.js already uses for its own
 * section switching).
 *
 * Follows the same convention as AcademicYearsPanel.js: a factory
 * function returning a plain HTMLElement, content-agnostic (data +
 * callbacks come in as props), no services/*.service.js imports.
 *
 * Phase 4.2 (Resource Upload System): adds a header row above the
 * category grid — "All Categories" + an "Upload Resource" button,
 * same `.academic-add-btn`-style recipe as AcademicYearsPanel.js's
 * own "+ Add Academic Year" button (new `.resources-upload-btn`
 * rules in styles/pages/admin.css, alongside the rest of this
 * module's Phase 4.1 rules). Still content-agnostic: the button only
 * fires the new `onUpload` prop callback — it doesn't know a dialog
 * exists. pages/admin/AdminResourcesPage.js is what actually opens
 * components/dashboard/UploadResourceDialog.js and calls
 * services/resourceManager.service.js#createResource() on submit.
 * ─────────────────────────────────────────────────────────────────
 */

import { createElement } from '../../utils/dom.js';

/**
 * @typedef {Object} ResourceCategoryCardData
 * @property {string} key    - The category label (matches Resource.category)
 * @property {string} label  - Display label (same as key today; kept distinct
 *                              in case a shorter card label is ever wanted)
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
 * @param {{ onUpload?: () => void }} handlers
 * @returns {HTMLElement} <div class="resources-hub-header">
 */
function createHubHeader({ onUpload } = {}) {
  const header = createElement('div', { classNames: ['resources-hub-header'] });
  header.appendChild(createElement('h2', { text: 'All Categories' }));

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
  uploadBtn.addEventListener('click', () => onUpload?.());

  header.appendChild(uploadBtn);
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
