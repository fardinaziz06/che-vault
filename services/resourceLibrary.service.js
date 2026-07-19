/**
 * services/resourceLibrary.service.js
 * ─────────────────────────────────────────────────────────────────
 * Read-only mock data service for the student-facing Resource
 * Library (Phase 4.3 — Student Resource Library Experience, i.e.
 * pages/vault/VaultPage.js).
 *
 * ── Why a THIRD resource-shaped module? ─────────────────────────
 * Two already exist:
 *   • resource.service.js — real, Supabase-wired (course_id schema).
 *     Every call goes through notConfigured() and resolves to an
 *     empty result, because config/supabase.config.js's
 *     SUPABASE_URL / SUPABASE_ANON_KEY are still blank — there is no
 *     live backend in this project yet.
 *   • resourceManager.service.js — the Admin Resource Manager's own
 *     mock, in-memory CRUD store (Phase 4.1/4.2). It starts empty
 *     (`let _resources = []`, no seed data — see that file's header)
 *     and this is a static multi-page app, not an SPA (every full
 *     navigation reloads the JS from scratch — see
 *     components/dashboard/Sidebar.js's own header), so it's
 *     effectively always empty on a fresh visit to any page. Reusing
 *     it here would make the Library render empty/loading-only in
 *     the common case, and seeding it with sample rows would change
 *     the Resource Manager hub's own "live" per-category counts —
 *     exactly the kind of admin-behaviour change this phase must
 *     not make.
 *
 * So: a separate, read-only, self-contained sample dataset, scoped
 * to the student Library only, never touched by admin code. It uses
 * the same Resource shape as both modules above
 * (models/resource.model.js#createResource()), so pointing this at a
 * real query in a future phase is a drop-in change — VaultPage.js
 * only ever sees `{ success, data }`.
 *
 * getLibraryResources() resolves after a short simulated delay so
 * the Loading State (skeleton cards) this phase asks for is actually
 * observable — with no delay the skeleton would never have a chance
 * to render.
 * ─────────────────────────────────────────────────────────────────
 */

import { ok } from './core/apiClient.js';
import { createResource, RESOURCE_CATEGORIES } from '../models/resource.model.js';

const SIMULATED_LATENCY_MS = 450;

/**
 * Sample resources for the Library. `subjectId` holds a plain
 * display string rather than a real foreign key — the same
 * convention Phase 4.2 already established for the mock Resource
 * Manager (there is no real Subject table to reference an id against
 * yet; see components/dashboard/UploadResourceDialog.js's Subject
 * field, which is free text for the same reason).
 *
 * @type {import('../models/resource.model.js').Resource[]}
 */
const LIBRARY_RESOURCES = Object.freeze([
  // ─── Books ───
  createResource({
    title: 'Fluid Mechanics and Hydraulic Machines (7th Ed.)',
    description: 'Comprehensive reference covering fluid statics, dynamics, dimensional analysis, and turbomachinery, with worked numerical examples for every chapter.',
    category: RESOURCE_CATEGORIES.BOOKS,
    subjectId: 'Fluid Mechanics',
    academicYearId: 'Year 2',
    semesterId: '3rd Semester',
    fileType: 'pdf',
    fileSize: 24_800_000,
    uploadDate: '2026-02-18T09:20:00.000Z',
    uploadedBy: 'Md. Sabbir Hossain',
  }),
  createResource({
    title: 'Introduction to Chemical Engineering Thermodynamics',
    description: 'Smith, Van Ness & Abbott — the standard department reference for Thermodynamics I and II, including full solutions to the odd-numbered end-of-chapter problems.',
    category: RESOURCE_CATEGORIES.BOOKS,
    subjectId: 'Thermodynamics I',
    academicYearId: 'Year 2',
    semesterId: '4th Semester',
    fileType: 'pdf',
    fileSize: 31_200_000,
    uploadDate: '2026-03-05T13:40:00.000Z',
    uploadedBy: 'Dr. A. Rahman',
  }),
  createResource({
    title: 'Organic Chemistry for Engineers',
    description: 'Condensed organic chemistry textbook focused on reaction mechanisms relevant to process industries.',
    category: RESOURCE_CATEGORIES.BOOKS,
    subjectId: 'Organic Chemistry',
    academicYearId: 'Year 2',
    semesterId: '3rd Semester',
    fileType: 'pdf',
    fileSize: 18_900_000,
    uploadDate: '2026-04-22T11:05:00.000Z',
    uploadedBy: 'Nusrat Jahan',
  }),
  createResource({
    title: 'Heat Transfer: A Practical Approach',
    description: '',
    category: RESOURCE_CATEGORIES.BOOKS,
    subjectId: 'Heat Transfer',
    academicYearId: 'Year 2',
    semesterId: '4th Semester',
    fileType: 'pdf',
    fileSize: 27_600_000,
    uploadDate: '2026-05-30T08:15:00.000Z',
    uploadedBy: 'Md. Sabbir Hossain',
  }),

  // ─── Class Notes ───
  createResource({
    title: 'Mass Transfer Operations — Absorption & Stripping',
    description: 'Hand-compiled lecture notes covering equilibrium-stage absorption/stripping design, including annotated McCabe–Thiele diagrams.',
    category: RESOURCE_CATEGORIES.CLASS_NOTES,
    subjectId: 'Mass Transfer Operations',
    academicYearId: 'Year 3',
    semesterId: '5th Semester',
    fileType: 'pdf',
    fileSize: 2_150_000,
    uploadDate: '2026-07-08T15:10:00.000Z',
    uploadedBy: 'Tanvir Ahmed',
  }),
  createResource({
    title: 'Chemical Reaction Engineering — Batch & CSTR Design',
    description: 'Derivations for ideal batch, CSTR, and PFR reactors with rate-law examples worked step-by-step.',
    category: RESOURCE_CATEGORIES.CLASS_NOTES,
    subjectId: 'Chemical Reaction Engineering',
    academicYearId: 'Year 3',
    semesterId: '5th Semester',
    fileType: 'docx',
    fileSize: 410_000,
    uploadDate: '2026-07-05T10:00:00.000Z',
    uploadedBy: 'Fahim Rahman',
  }),
  createResource({
    title: 'Process Instrumentation & Control — PID Tuning Notes',
    description: 'Summary of P, PI, and PID controller behaviour with Ziegler–Nichols tuning examples for a stirred-tank temperature loop.',
    category: RESOURCE_CATEGORIES.CLASS_NOTES,
    subjectId: 'Process Instrumentation & Control',
    academicYearId: 'Year 3',
    semesterId: '6th Semester',
    fileType: 'pdf',
    fileSize: 1_320_000,
    uploadDate: '2026-06-14T09:45:00.000Z',
    uploadedBy: 'Tanvir Ahmed',
  }),
  createResource({
    title: 'Numerical Methods — Root Finding & ODE Solvers',
    description: 'Bisection, Newton–Raphson, and Runge–Kutta methods applied to chemical engineering balance equations, with worked MATLAB snippets.',
    category: RESOURCE_CATEGORIES.CLASS_NOTES,
    subjectId: 'Numerical Methods in Chemical Engineering',
    academicYearId: 'Year 3',
    semesterId: '5th Semester',
    fileType: 'pdf',
    fileSize: 980_000,
    uploadDate: '2026-05-02T14:20:00.000Z',
    uploadedBy: 'Nusrat Jahan',
  }),
  createResource({
    title: 'Plant Design & Economics — Cost Estimation Basics',
    description: 'Notes on Lang factors, CEPCI index adjustment, and payback-period calculations for preliminary plant costing.',
    category: RESOURCE_CATEGORIES.CLASS_NOTES,
    subjectId: 'Plant Design & Economics',
    academicYearId: 'Year 4',
    semesterId: '7th Semester',
    fileType: 'pptx',
    fileSize: 5_400_000,
    uploadDate: '2026-04-11T12:30:00.000Z',
    uploadedBy: 'Dr. A. Rahman',
  }),

  // ─── Provided Copies ───
  createResource({
    title: 'Inorganic Chemistry — Periodicity Slides (Teacher Copy)',
    description: 'Lecture slide deck on periodic trends and coordination compounds, shared directly by the course instructor.',
    category: RESOURCE_CATEGORIES.PROVIDED_COPIES,
    subjectId: 'Inorganic Chemistry',
    academicYearId: 'Year 1',
    semesterId: '2nd Semester',
    fileType: 'pptx',
    fileSize: 6_700_000,
    uploadDate: '2026-03-19T09:00:00.000Z',
    uploadedBy: 'Prof. M. Islam',
  }),
  createResource({
    title: "Fluid Mechanics — Formula Sheet (Teacher Copy)",
    description: "Consolidated formula sheet for Bernoulli's equation, Reynolds number, and head-loss calculations.",
    category: RESOURCE_CATEGORIES.PROVIDED_COPIES,
    subjectId: 'Fluid Mechanics',
    academicYearId: 'Year 2',
    semesterId: '3rd Semester',
    fileType: 'docx',
    fileSize: 95_000,
    uploadDate: '2026-06-27T16:45:00.000Z',
    uploadedBy: 'Prof. M. Islam',
  }),
  createResource({
    title: 'Chemical Engineering Materials — Corrosion Handout',
    description: 'Instructor handout on corrosion mechanisms and material selection for process equipment.',
    category: RESOURCE_CATEGORIES.PROVIDED_COPIES,
    subjectId: 'Chemical Engineering Materials',
    academicYearId: 'Year 3',
    semesterId: '6th Semester',
    fileType: 'pdf',
    fileSize: 610_000,
    uploadDate: '2026-02-27T10:30:00.000Z',
    uploadedBy: 'Dr. S. Chowdhury',
  }),
  createResource({
    title: 'Environmental Pollution Control — Effluent Standards Copy',
    description: 'Reference sheet of DoE effluent discharge standards, provided ahead of the term paper.',
    category: RESOURCE_CATEGORIES.PROVIDED_COPIES,
    subjectId: 'Environmental Pollution Control',
    academicYearId: 'Year 4',
    semesterId: '8th Semester',
    fileType: 'pdf',
    fileSize: 340_000,
    uploadDate: '2026-07-11T08:50:00.000Z',
    uploadedBy: 'Dr. S. Chowdhury',
  }),

  // ─── CT Questions ───
  createResource({
    title: 'CT-1 Question Paper — Fluid Mechanics',
    description: 'First class test question paper covering fluid statics and the continuity equation.',
    category: RESOURCE_CATEGORIES.CT_QUESTIONS,
    subjectId: 'Fluid Mechanics',
    academicYearId: 'Year 2',
    semesterId: '3rd Semester',
    fileType: 'pdf',
    fileSize: 210_000,
    uploadDate: '2026-03-12T11:00:00.000Z',
    uploadedBy: 'Prof. M. Islam',
  }),
  createResource({
    title: 'CT-2 Question Paper — Thermodynamics II',
    description: 'Second class test covering power cycles and refrigeration.',
    category: RESOURCE_CATEGORIES.CT_QUESTIONS,
    subjectId: 'Thermodynamics II',
    academicYearId: 'Year 3',
    semesterId: '5th Semester',
    fileType: 'pdf',
    fileSize: 260_000,
    uploadDate: '2026-05-19T13:15:00.000Z',
    uploadedBy: 'Dr. A. Rahman',
  }),
  createResource({
    title: 'CT-1 Question Paper — Chemical Reaction Engineering',
    description: '',
    category: RESOURCE_CATEGORIES.CT_QUESTIONS,
    subjectId: 'Chemical Reaction Engineering',
    academicYearId: 'Year 3',
    semesterId: '5th Semester',
    fileType: 'pdf',
    fileSize: 190_000,
    uploadDate: '2026-06-02T09:30:00.000Z',
    uploadedBy: 'Fahim Rahman',
  }),
  createResource({
    title: 'CT-2 Question Paper — Heat Transfer',
    description: 'Second class test covering conduction through composite walls and fin efficiency.',
    category: RESOURCE_CATEGORIES.CT_QUESTIONS,
    subjectId: 'Heat Transfer',
    academicYearId: 'Year 2',
    semesterId: '4th Semester',
    fileType: 'pdf',
    fileSize: 230_000,
    uploadDate: '2026-04-28T10:10:00.000Z',
    uploadedBy: 'Md. Sabbir Hossain',
  }),

  // ─── Semester Questions ───
  createResource({
    title: 'Semester Final — Thermodynamics I (Spring 2026)',
    description: 'Full semester final examination paper with all four sections.',
    category: RESOURCE_CATEGORIES.SEMESTER_QUESTIONS,
    subjectId: 'Thermodynamics I',
    academicYearId: 'Year 2',
    semesterId: '4th Semester',
    fileType: 'pdf',
    fileSize: 480_000,
    uploadDate: '2026-07-02T09:00:00.000Z',
    uploadedBy: 'Dr. A. Rahman',
  }),
  createResource({
    title: 'Semester Final — Organic Chemistry (Fall 2025)',
    description: "Previous semester's final question paper, useful for pattern practice.",
    category: RESOURCE_CATEGORIES.SEMESTER_QUESTIONS,
    subjectId: 'Organic Chemistry',
    academicYearId: 'Year 2',
    semesterId: '3rd Semester',
    fileType: 'pdf',
    fileSize: 390_000,
    uploadDate: '2026-02-09T14:00:00.000Z',
    uploadedBy: 'Nusrat Jahan',
  }),
  createResource({
    title: 'Semester Final — Mass Transfer Operations (Spring 2026)',
    description: 'Covers absorption, distillation, and liquid-liquid extraction design questions.',
    category: RESOURCE_CATEGORIES.SEMESTER_QUESTIONS,
    subjectId: 'Mass Transfer Operations',
    academicYearId: 'Year 3',
    semesterId: '5th Semester',
    fileType: 'pdf',
    fileSize: 510_000,
    uploadDate: '2026-07-13T17:20:00.000Z',
    uploadedBy: 'Tanvir Ahmed',
  }),
  createResource({
    title: 'Semester Final — Numerical Methods (Fall 2025)',
    description: "Previous term's final paper covering iterative and matrix methods.",
    category: RESOURCE_CATEGORIES.SEMESTER_QUESTIONS,
    subjectId: 'Numerical Methods in Chemical Engineering',
    academicYearId: 'Year 3',
    semesterId: '5th Semester',
    fileType: 'pdf',
    fileSize: 350_000,
    uploadDate: '2026-03-27T12:00:00.000Z',
    uploadedBy: 'Nusrat Jahan',
  }),

  // ─── Lab Reports ───
  createResource({
    title: 'Unit Operations Lab — Distillation Column Report',
    description: 'Full lab report on batch distillation of an ethanol-water mixture, including McCabe–Thiele stage-count analysis.',
    category: RESOURCE_CATEGORIES.LAB_REPORTS,
    subjectId: 'Unit Operations Lab',
    academicYearId: 'Year 3',
    semesterId: '6th Semester',
    fileType: 'docx',
    fileSize: 720_000,
    uploadDate: '2026-06-20T15:30:00.000Z',
    uploadedBy: 'Fahim Rahman',
  }),
  createResource({
    title: 'Fluid Mechanics Lab — Venturi Meter Report',
    description: 'Discharge coefficient determination for a venturi meter across five flow rates, with sample calculations.',
    category: RESOURCE_CATEGORIES.LAB_REPORTS,
    subjectId: 'Fluid Mechanics',
    academicYearId: 'Year 2',
    semesterId: '3rd Semester',
    fileType: 'zip',
    fileSize: 4_100_000,
    uploadDate: '2026-04-03T09:40:00.000Z',
    uploadedBy: 'Md. Sabbir Hossain',
  }),
  createResource({
    title: 'Heat Transfer Lab — Double-Pipe Heat Exchanger Report',
    description: 'Overall heat transfer coefficient calculation for parallel and counter-current flow configurations.',
    category: RESOURCE_CATEGORIES.LAB_REPORTS,
    subjectId: 'Heat Transfer',
    academicYearId: 'Year 2',
    semesterId: '4th Semester',
    fileType: 'docx',
    fileSize: 640_000,
    uploadDate: '2026-05-15T11:25:00.000Z',
    uploadedBy: 'Md. Sabbir Hossain',
  }),
  createResource({
    title: 'Organic Chemistry Lab — Recrystallization & Melting Point',
    description: 'Purification of benzoic acid by recrystallization, with percent-recovery and melting-point analysis.',
    category: RESOURCE_CATEGORIES.LAB_REPORTS,
    subjectId: 'Organic Chemistry',
    academicYearId: 'Year 2',
    semesterId: '3rd Semester',
    fileType: 'jpg',
    fileSize: 1_850_000,
    uploadDate: '2026-02-24T13:50:00.000Z',
    uploadedBy: 'Nusrat Jahan',
  }),

  // ─── Archive ───
  createResource({
    title: 'Plant Design & Economics — Notes (2023 Edition, Superseded)',
    description: 'Earlier edition of the course notes, kept for reference; superseded by the current slide deck.',
    category: RESOURCE_CATEGORIES.ARCHIVE,
    subjectId: 'Plant Design & Economics',
    academicYearId: 'Year 4',
    semesterId: '7th Semester',
    fileType: 'pdf',
    fileSize: 3_200_000,
    uploadDate: '2026-01-08T10:00:00.000Z',
    uploadedBy: 'Dr. A. Rahman',
  }),
  createResource({
    title: 'Process Control — Slides (Previous Instructor, Archived)',
    description: 'Legacy slide deck from a previous course instructor; retained for cross-reference only.',
    category: RESOURCE_CATEGORIES.ARCHIVE,
    subjectId: 'Process Instrumentation & Control',
    academicYearId: 'Year 3',
    semesterId: '6th Semester',
    fileType: 'ppt',
    fileSize: 8_900_000,
    uploadDate: '2026-01-22T09:15:00.000Z',
    uploadedBy: 'Prof. M. Islam',
  }),
  createResource({
    title: 'Environmental Engineering — Old Question Bank (Archived)',
    description: '',
    category: RESOURCE_CATEGORIES.ARCHIVE,
    subjectId: 'Environmental Pollution Control',
    academicYearId: 'Year 4',
    semesterId: '8th Semester',
    fileType: 'zip',
    fileSize: 2_600_000,
    uploadDate: '2026-02-02T08:40:00.000Z',
    uploadedBy: 'Dr. S. Chowdhury',
  }),
  createResource({
    title: 'Chemical Process Calculations — Archived Practice Sheet',
    description: 'Older practice problem set on material balances with recycle streams, superseded by the current sheet.',
    category: RESOURCE_CATEGORIES.ARCHIVE,
    subjectId: 'Chemical Process Calculations',
    academicYearId: 'Year 1',
    semesterId: '1st Semester',
    fileType: 'png',
    fileSize: 780_000,
    uploadDate: '2026-01-15T14:10:00.000Z',
    uploadedBy: 'Prof. M. Islam',
  }),
]);

/**
 * Fetch every resource in the Library. Filtering/sorting is
 * intentionally NOT done here — the spec asks for client-side
 * search/filter/sort (see pages/vault/VaultPage.js), so this stays a
 * plain fetch-everything, same as resourceManager.service.js's own
 * getResources() called with no filters.
 *
 * @returns {Promise<import('./core/apiClient.js').ServiceResponse>} data: Resource[]
 */
export async function getLibraryResources() {
  await new Promise((resolve) => setTimeout(resolve, SIMULATED_LATENCY_MS));
  return ok(LIBRARY_RESOURCES);
}

export default getLibraryResources;
