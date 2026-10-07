/**
 * models/resource.model.js
 * ─────────────────────────────────────────────────────────────────
 * Category display metadata — icon + accent token, keyed by the
 * real `categories.slug` (services/resource.service.js#getCategories()
 * is the source of truth for the category *rows themselves*; this
 * file only supplies the icon/accent decoration a plain database row
 * doesn't carry, e.g. for the category-card grids in
 * components/dashboard/ResourcesPage.js and the student Vault).
 *
 * The live database rows are now an 8-category active Vault taxonomy
 * plus a synthetic Archive card. Active categories are Books, Class Notes,
 * Lab, CT Questions, Semester Questions, Provided Copies, Assignment &
 * Others, and Suggested Videos. Vault navigation is folder-driven;
 * Subjects remain optional resource metadata rather than navigation
 * folders.
 *
 * ARCHIVE_VIRTUAL_CATEGORY exists for exactly one reason: Archive is
 * a historical batch snapshot system, not a row in `categories` — but
 * the category-card grid still needs a visual Archive card alongside
 * the eight active categories. Treat it as read-only display data;
 * nothing should ever try to look up a real category by slug 'archive'.
 * ─────────────────────────────────────────────────────────────────
 */

/**
 * Icon + accent token per category slug. `accent` is a design token
 * name from styles/tokens.css (without the leading `--`) — components
 * apply it as `var(--${accent})`. Values carried over unchanged from
 * the retired mock's RESOURCE_CATEGORY_META, just re-keyed from
 * display label to slug.
 *
 * @readonly
 */
export const CATEGORY_DISPLAY_META = Object.freeze({
  books: Object.freeze({
    icon: '📘',
    accent: 'blue',
  }),
  class_notes: Object.freeze({
    icon: '📝',
    accent: 'teal',
  }),
  lab: Object.freeze({
    icon: '🧪',
    accent: 'amber',
  }),
  ct_questions: Object.freeze({
    icon: '❓',
    accent: 'purple',
  }),
  semester_questions: Object.freeze({
    icon: '🧾',
    accent: 'pink',
  }),
  provided_copies: Object.freeze({
    icon: '📄',
    accent: 'cyan',
  }),
  // FEATURE 1/2 (022_folder_nav_external_url_hod.sql) — Suggested Videos
  // and the later Assignment & Others category each retain a dedicated
  // accent token so their cards remain visually distinct across the
  // Student Vault and Admin Resource Manager.
  suggested_videos: Object.freeze({
    icon: '🎬',
    accent: 'yellow',
  }),
  assignment_others: Object.freeze({
    icon: '📚',
    accent: 'orange',
  }),
  archive: Object.freeze({
    icon: '🗄️',
    accent: 'text3',
  }),
});

/** Fallback used by getCategoryDisplayMeta() for any unrecognised slug. */
const FALLBACK_META = Object.freeze({ icon: '📄', accent: 'text3' });

/**
 * @param {string} slug
 * @returns {{ icon: string, accent: string }}
 */
export function getCategoryDisplayMeta(slug) {
  return CATEGORY_DISPLAY_META[slug] ?? FALLBACK_META;
}

/**
 * Synthetic Archive category for the dashboard/Vault card grid — Archive
 * is never a real row in the `categories` table (see this file's
 * header and the architecture plan §6). Shaped like a real Category
 * row (id/name/slug/description/display_order) wherever practical, so
 * UI code can treat the 8 real categories and this one uniformly —
 * plus `isVirtual: true` so a caller that DOES need to tell them apart
 * (e.g. before calling resource.service.js, which has no
 * category_id for this) still can.
 *
 * @readonly
 */
export const ARCHIVE_VIRTUAL_CATEGORY = Object.freeze({
  id: null,
  name: 'Archive',
  slug: 'archive',
  description: 'Resources from previous semesters and academic years.',
  display_order: 999,
  isVirtual: true,
});

export default {
  CATEGORY_DISPLAY_META,
  getCategoryDisplayMeta,
  ARCHIVE_VIRTUAL_CATEGORY,
};
