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
 * Milestone 3.3 (§2.2/§6): retired the mock RESOURCE_CATEGORIES /
 * RESOURCE_CATEGORY_LIST / isValidResourceCategory() / createResource()
 * this file used to export — a fake, 7-category, Archive-as-its-own-
 * category vocabulary with an in-memory Resource factory backing
 * services/resourceManager.service.js (also retired). The database's
 * 6-fixed-categories-plus-is_archive-flag model won (see the
 * architecture plan for the full reasoning): real resource rows now
 * come from services/resource.service.js, keyed by the same slugs
 * this file decorates. 'Lab' was renamed to 'Lab Reports' at the
 * database level (008_config_consolidation.sql) rather than
 * special-cased here, so a category's `name` (from the DB) and its
 * icon/accent (from here, by slug) can just be merged straight
 * together with no display-label translation layer.
 *
 * ARCHIVE_VIRTUAL_CATEGORY exists for exactly one reason: Archive is
 * a flag (resources.is_archive), not a seventh row in `categories` —
 * but the category-card grid still needs a 7th *visual* card for it,
 * with its own icon/accent, sitting alongside the 6 real ones. Treat
 * it as read-only display data; nothing should ever try to look up a
 * real category by slug 'archive'.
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
 * Synthetic 7th category for the dashboard/Vault card grid — Archive
 * is never a real row in the `categories` table (see this file's
 * header and the architecture plan §6). Shaped like a real Category
 * row (id/name/slug/description/display_order) wherever practical, so
 * UI code can treat the 6 real categories and this one uniformly —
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
