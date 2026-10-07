/**
 * config/academic.config.js
 * ─────────────────────────────────────────────────────────────────
 * Static metadata for the RUET Chemical Engineering programme.
 *
 * PURPOSE
 * ───────
 * This file provides two things that are stable and code-owned:
 *
 *   1. ACADEMIC_STRUCTURE — the programme skeleton (4 years × 2
 *      semesters each). Used to seed the DB, validate incoming data,
 *      and render structural UI without a network call.
 *
 *   2. SEMESTER_TYPES — the controlled vocabulary for semester_type
 *      in the `semesters` table.  Kept here (not hardcoded in SQL
 *      or services) so callers can reference the same constants.
 *
 * WHAT DOES NOT LIVE HERE
 * ───────────────────────
 * • Individual subjects/courses — those live in Supabase and are
 *   managed through the Vault Console at runtime.
 * • Credits, descriptions, resource counts — runtime data from the DB.
 *
 * USAGE
 * ─────
 *   import { ACADEMIC_STRUCTURE, SEMESTER_TYPES } from '../config/academic.config.js';
 *
 *   // All four years
 *   ACADEMIC_STRUCTURE.years.forEach(year => console.log(year.label));
 *
 *   // Odd semester of the 2nd Year
 *   ACADEMIC_STRUCTURE.getSemester(2, SEMESTER_TYPES.ODD);
 *   // → { yearNumber: 2, semesterType: 'odd', semesterNumber: 3, label: '2nd Year Odd Semester' }
 * ─────────────────────────────────────────────────────────────────
 */

// ─── Semester type vocabulary ─────────────────────────────────────

/**
 * The two semester types within each academic year.
 * These values must match the CHECK constraint in the `semesters` table:
 *   CHECK (semester_type IN ('odd', 'even'))
 *
 * @readonly
 */
export const SEMESTER_TYPES = Object.freeze({
  /** First semester of the academic year (global semester numbers 1, 3, 5, 7). */
  ODD:  'odd',
  /** Second semester of the academic year (global semester numbers 2, 4, 6, 8). */
  EVEN: 'even',
});

export const SEMESTER_TYPE_LIST = Object.freeze(Object.values(SEMESTER_TYPES));

export const SEMESTER_TYPE_LABELS = Object.freeze({
  [SEMESTER_TYPES.ODD]:  'Odd Semester',
  [SEMESTER_TYPES.EVEN]: 'Even Semester',
});

// ─── Programme constants ──────────────────────────────────────────

/** Total number of academic years in the RUET ChE programme. */
export const TOTAL_YEARS = 4;

/** Total number of semesters (TOTAL_YEARS × 2). */
export const TOTAL_SEMESTERS = TOTAL_YEARS * 2; // 8

// ─── Academic structure ───────────────────────────────────────────

/**
 * @typedef {Object} SemesterMeta
 * @property {number} yearNumber      - Parent year (1–4)
 * @property {'odd'|'even'} semesterType - 'odd' | 'even'
 * @property {number} semesterNumber  - Global sequence (1–8)
 * @property {string} label           - Full display label, e.g. '2nd Year Odd Semester'
 * @property {string} typeLabel       - Compact human type, e.g. 'Odd Semester'
 * @property {number} displayOrder    - Sort order within the year (1 or 2)
 */

/**
 * @typedef {Object} AcademicYearMeta
 * @property {number}         yearNumber    - 1–4
 * @property {string}         label         - e.g. 'Year 1'
 * @property {string}         description   - e.g. '1st Year of Chemical Engineering'
 * @property {number}         displayOrder  - sort order (same as yearNumber)
 * @property {SemesterMeta[]} semesters     - [odd, even] for this year
 */

/** Ordinal suffixes for labels. */
const _ordinal = n => {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] ?? s[v] ?? s[0]);
};

/**
 * Build the programme skeleton from the constants above.
 * Computed once at module load time and frozen.
 *
 * @type {{ years: AcademicYearMeta[], getSemester: Function, getAllSemesters: Function }}
 */
export const ACADEMIC_STRUCTURE = (() => {
  /** @type {AcademicYearMeta[]} */
  const years = [];

  for (let y = 1; y <= TOTAL_YEARS; y++) {
    const oddSem  = (y - 1) * 2 + 1; // global semester numbers
    const evenSem = (y - 1) * 2 + 2;

    /** @type {SemesterMeta} */
    const odd = Object.freeze({
      yearNumber:     y,
      semesterType:   SEMESTER_TYPES.ODD,
      semesterNumber: oddSem,
      label:          `${_ordinal(y)} Year ${SEMESTER_TYPE_LABELS[SEMESTER_TYPES.ODD]}`,
      typeLabel:      SEMESTER_TYPE_LABELS[SEMESTER_TYPES.ODD],
      displayOrder:   1,
    });

    /** @type {SemesterMeta} */
    const even = Object.freeze({
      yearNumber:     y,
      semesterType:   SEMESTER_TYPES.EVEN,
      semesterNumber: evenSem,
      label:          `${_ordinal(y)} Year ${SEMESTER_TYPE_LABELS[SEMESTER_TYPES.EVEN]}`,
      typeLabel:      SEMESTER_TYPE_LABELS[SEMESTER_TYPES.EVEN],
      displayOrder:   2,
    });

    years.push(Object.freeze({
      yearNumber:   y,
      label:        `Year ${y}`,
      description:  `${_ordinal(y)} Year of Chemical Engineering`,
      displayOrder: y,
      semesters:    Object.freeze([odd, even]),
    }));
  }

  const frozenYears = Object.freeze(years);

  /**
   * Look up a specific semester by year number and type.
   * @param {number} yearNumber
   * @param {'odd'|'even'} semesterType
   * @returns {SemesterMeta | null}
   */
  function getSemester(yearNumber, semesterType) {
    const year = frozenYears.find(y => y.yearNumber === yearNumber);
    if (!year) return null;
    return year.semesters.find(s => s.semesterType === semesterType) ?? null;
  }

  /**
   * Flat list of all semesters ordered by semesterNumber.
   * @returns {SemesterMeta[]}
   */
  function getAllSemesters() {
    return frozenYears.flatMap(y => [...y.semesters]);
  }

  /**
   * Look up semester metadata by global semester number (1–8).
   * @param {number} semesterNumber
   * @returns {SemesterMeta | null}
   */
  function getSemesterByNumber(semesterNumber) {
    return getAllSemesters().find(s => s.semesterNumber === semesterNumber) ?? null;
  }

  return Object.freeze({ years: frozenYears, getSemester, getAllSemesters, getSemesterByNumber });
})();

// ─── Presentation helpers ─────────────────────────────────────────
//
// Human-facing semester naming is derived from the academic structure
// rather than trusting a persisted `semesters.label` value. This keeps
// every UI consistent even when the database label is legacy text.
//
// Full form:    "1st Year Odd Semester"
// Compact form: "Odd Semester" (for a parent Year card that already
//                provides the academic-year context).

/**
 * Standardized human-facing label for a single academic year on its
 * own, e.g. "1st Year". Derives from `yearNumber` rather than the
 * academic_years.label column so the database's legacy text does not
 * leak into presentation.
 *
 * @param {number} yearNumber - 1–4
 * @returns {string} e.g. '1st Year'
 */
export function getYearDisplayLabel(yearNumber) {
  return `${_ordinal(yearNumber)} Year`;
}

/**
 * Resolve the stable academic coordinates available on either a
 * config SemesterMeta object or a Supabase row/object carrying
 * snake_case fields (`semester_number`, `semester_type`, nested
 * `academic_years.year_number`).
 *
 * @param {object} semesterMeta
 * @returns {{ yearNumber: number, semesterType: 'odd'|'even', semesterNumber: number } | null}
 */
function _resolveSemesterCoordinates(semesterMeta) {
  if (!semesterMeta || typeof semesterMeta !== 'object') return null;

  let semesterNumber = Number(semesterMeta.semesterNumber ?? semesterMeta.semester_number);
  let yearNumber = Number(
    semesterMeta.yearNumber
      ?? semesterMeta.academic_year_number
      ?? semesterMeta.academic_years?.year_number
  );
  let semesterType = semesterMeta.semesterType ?? semesterMeta.semester_type;

  if (!Number.isInteger(semesterNumber) && Number.isInteger(yearNumber) && (semesterType === 'odd' || semesterType === 'even')) {
    semesterNumber = (yearNumber - 1) * 2 + (semesterType === 'odd' ? 1 : 2);
  }

  if (!Number.isInteger(yearNumber) && Number.isInteger(semesterNumber) && semesterNumber >= 1 && semesterNumber <= TOTAL_SEMESTERS) {
    yearNumber = Math.ceil(semesterNumber / 2);
  }

  if (semesterType !== 'odd' && semesterType !== 'even' && Number.isInteger(semesterNumber)) {
    semesterType = semesterNumber % 2 === 1 ? SEMESTER_TYPES.ODD : SEMESTER_TYPES.EVEN;
  }

  if (!Number.isInteger(semesterNumber) || semesterNumber < 1 || semesterNumber > TOTAL_SEMESTERS) return null;
  if (!Number.isInteger(yearNumber) || yearNumber < 1 || yearNumber > TOTAL_YEARS) return null;
  if (semesterType !== SEMESTER_TYPES.ODD && semesterType !== SEMESTER_TYPES.EVEN) return null;

  return { yearNumber, semesterType, semesterNumber };
}

/**
 * Standardized human-facing label for a semester.
 *
 *   getSemesterDisplayLabel(sem) → "1st Year Odd Semester"
 *   getSemesterDisplayLabel(sem, { compact: true }) → "Odd Semester"
 *
 * The label is rebuilt from year/type/number metadata so callers do not
 * have to depend on the persisted database `label` column being current.
 *
 * @param {object} semesterMeta - SemesterMeta or a compatible Supabase row
 * @param {{ compact?: boolean }} [options]
 * @returns {string}
 */
export function getSemesterDisplayLabel(semesterMeta, { compact = false } = {}) {
  const resolved = _resolveSemesterCoordinates(semesterMeta);
  if (!resolved) return typeof semesterMeta?.label === 'string' ? semesterMeta.label : '';

  const typeLabel = SEMESTER_TYPE_LABELS[resolved.semesterType];
  return compact
    ? typeLabel
    : `${getYearDisplayLabel(resolved.yearNumber)} ${typeLabel}`;
}

export default ACADEMIC_STRUCTURE;
