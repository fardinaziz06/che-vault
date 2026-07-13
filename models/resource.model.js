/**
 * models/resource.model.js
 * ─────────────────────────────────────────────────────────────────
 * Reusable Resource model — Phase 4.1 (Resource Manager Foundation).
 *
 * Defines the shape every resource card/list/service in the Resource
 * Manager agrees on, plus the fixed category vocabulary:
 *
 *   Academic Year → Semester → Subject → Category
 *
 * This is architecture only: a typedef, a small set of frozen
 * constants, and a factory for building well-shaped objects. No
 * fetching, no persistence, no validation beyond "is this a known
 * category" — see services/resourceManager.service.js for the mock
 * CRUD layer that uses this model.
 *
 * Follows the same "frozen constants + derived list" convention as
 * config/academic.config.js's SEMESTER_TYPES / SEMESTER_TYPE_LABELS,
 * so the two hierarchies (academic structure, resource categories)
 * read the same way at a glance.
 * ─────────────────────────────────────────────────────────────────
 */

// ─── Category vocabulary ───────────────────────────────────────────

/**
 * The 7 fixed resource categories, in display order. Values are the
 * human-readable labels — also what's stored in a Resource's
 * `category` field, so `resource.category === RESOURCE_CATEGORIES.BOOKS`
 * and `resource.category === 'Books'` are equivalent.
 *
 * @readonly
 */
export const RESOURCE_CATEGORIES = Object.freeze({
  BOOKS:               'Books',
  CLASS_NOTES:         'Class Notes',
  PROVIDED_COPIES:     'Provided Copies',
  CT_QUESTIONS:        'CT Questions',
  SEMESTER_QUESTIONS:  'Semester Questions',
  LAB_REPORTS:         'Lab Reports',
  ARCHIVE:             'Archive',
});

/** Flat, ordered list of every category label. */
export const RESOURCE_CATEGORY_LIST = Object.freeze(Object.values(RESOURCE_CATEGORIES));

/**
 * Display metadata per category (icon + accent token + short blurb),
 * used by ResourcesPage.js / ResourceCategoryPage.js for the category
 * cards. `accent` is a design token name from styles/tokens.css
 * (without the leading `--`) — components apply it as
 * `var(--${accent})`.
 *
 * @readonly
 */
export const RESOURCE_CATEGORY_META = Object.freeze({
  [RESOURCE_CATEGORIES.BOOKS]: Object.freeze({
    icon: '📘',
    accent: 'blue',
    description: 'Textbooks and reference books.',
  }),
  [RESOURCE_CATEGORIES.CLASS_NOTES]: Object.freeze({
    icon: '📝',
    accent: 'teal',
    description: 'Lecture notes and in-class materials.',
  }),
  [RESOURCE_CATEGORIES.PROVIDED_COPIES]: Object.freeze({
    icon: '📄',
    accent: 'cyan',
    description: 'Copies provided directly by course teachers.',
  }),
  [RESOURCE_CATEGORIES.CT_QUESTIONS]: Object.freeze({
    icon: '❓',
    accent: 'purple',
    description: 'Class test question papers.',
  }),
  [RESOURCE_CATEGORIES.SEMESTER_QUESTIONS]: Object.freeze({
    icon: '🧾',
    accent: 'pink',
    description: 'Semester final examination question papers.',
  }),
  [RESOURCE_CATEGORIES.LAB_REPORTS]: Object.freeze({
    icon: '🧪',
    accent: 'amber',
    description: 'Lab manuals, sheets, and lab reports.',
  }),
  [RESOURCE_CATEGORIES.ARCHIVE]: Object.freeze({
    icon: '🗄️',
    accent: 'text3',
    description: 'Superseded or past-year materials kept for reference.',
  }),
});

/**
 * @param {string} category
 * @returns {boolean}
 */
export function isValidResourceCategory(category) {
  return RESOURCE_CATEGORY_LIST.includes(category);
}

// ─── Resource shape ─────────────────────────────────────────────────

/**
 * @typedef {Object} Resource
 * @property {string}       id              - Stable unique id (UUID)
 * @property {string}       title           - Display title
 * @property {string}       description     - Optional longer description ('' if none)
 * @property {string}       category        - One of RESOURCE_CATEGORY_LIST
 * @property {string|null}  academicYearId  - Parent academic year id
 * @property {string|null}  semesterId      - Parent semester id
 * @property {string|null}  subjectId       - Parent subject id
 * @property {string}       fileType        - Normalized lowercase extension, e.g. 'pdf'
 * @property {number}       fileSize        - Size in bytes (see utils/formatters.js#formatFileSize)
 * @property {string}       uploadDate      - ISO 8601 timestamp
 * @property {string|null}  uploadedBy      - Uploading user's id (or display name, mock-only for now)
 * @property {boolean}      isArchived      - Archived flag, independent of `category`
 */

/**
 * Generates a mock-local id. Prefers crypto.randomUUID() (available in
 * every modern browser this project targets — see package.json's
 * `engines`); falls back to a timestamp+random string so this never
 * throws in an older/unusual environment.
 *
 * @returns {string}
 */
function generateMockId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `mock-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Builds a fully-shaped Resource object, filling in sane defaults for
 * anything the caller doesn't supply. This is the single place that
 * decides what a "well-formed" resource looks like, so
 * resourceManager.service.js#createResource() and any future
 * form/page can share it instead of hand-building object literals.
 *
 * @param {Partial<Resource>} [overrides={}]
 * @returns {Resource}
 */
export function createResource(overrides = {}) {
  return {
    id:             overrides.id ?? generateMockId(),
    title:          overrides.title ?? '',
    description:    overrides.description ?? '',
    category:       overrides.category ?? RESOURCE_CATEGORY_LIST[0],
    academicYearId: overrides.academicYearId ?? null,
    semesterId:     overrides.semesterId ?? null,
    subjectId:      overrides.subjectId ?? null,
    fileType:       overrides.fileType ?? '',
    fileSize:       overrides.fileSize ?? 0,
    uploadDate:     overrides.uploadDate ?? new Date().toISOString(),
    uploadedBy:     overrides.uploadedBy ?? null,
    isArchived:     overrides.isArchived ?? false,
  };
}

export default createResource;
