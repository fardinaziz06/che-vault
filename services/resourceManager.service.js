/**
 * services/resourceManager.service.js
 * ─────────────────────────────────────────────────────────────────
 * Mock CRUD service for the Resource Manager — Phase 4.1 (Resource
 * Manager Foundation). Architecture only: an in-memory array, no
 * backend, no database, no cloud storage. Every export below returns
 * a Promise<ServiceResponse> (see services/core/apiClient.js) so
 * pages call it exactly like they'd call a real service — swapping
 * this file's insides for real Supabase queries later shouldn't
 * require touching any caller.
 *
 * Data resets on every page refresh. There is no seed data: nothing
 * has been uploaded yet (uploads are explicitly out of scope for this
 * phase — see AdminResourcesPage.js), so every category legitimately
 * starts empty and every ResourceCategoryPage shows EmptyResourceState
 * until a future milestone adds real create flows.
 *
 * ── Why this file, and not services/resource.service.js? ──────────
 * A `resource.service.js` already exists in this project (Milestone
 * 3.4A — Resource Database Architecture). It is real, working,
 * Supabase-wired code — `export * from './resource.service.js'` is
 * already part of services/index.js's public barrel — so it counts as
 * a completed module this phase must not overwrite.
 *
 * It also targets a different, older shape than what Phase 4.1 asks
 * for: its `resources` rows key off `course_id`, matching the
 * `semesters → courses` hierarchy that services/vault.service.js's own
 * header comment marks deprecated (superseded by
 * academic_years → semesters → subjects in academic.service.js).
 * database/migrations/005_resource_architecture.sql — the SQL
 * companion of that same milestone — actually already moved on to a
 * `subject_id` + `category_id` schema (6 categories, "Archive" modeled
 * as an `is_archive` flag rather than a category row); the JS file
 * just never caught up to its own migration. academic.service.js's
 * header even anticipates this: "resource.service.js — individual
 * file resources within a subject."
 *
 * Phase 4.1's spec asks for a *different* shape again — a `category`
 * field whose values include "Archive" as a full 7th category
 * alongside a separate `isArchived` flag (see models/resource.model.js)
 * — so rather than guess which of three shapes to force into the
 * existing file (and risk breaking its exported
 * createResource/updateResource/deleteResource names, which
 * services/index.js already star-exports), this phase adds a new,
 * separately-namespaced mock service. Reconciling resource.service.js,
 * its migration, and this mock layer into one real backend-integrated
 * service is left to a future milestone — see services/index.js for
 * how both are exposed side by side without colliding.
 * ─────────────────────────────────────────────────────────────────
 */

import { ok, fail } from './core/apiClient.js';
import { createResource as buildResource, isValidResourceCategory } from '../models/resource.model.js';
import { logger } from '../utils/logger.js';

const SERVICE = 'resourceManager.service';

/** @type {import('../models/resource.model.js').Resource[]} */
let _resources = [];

// ─── READ ────────────────────────────────────────────────────────

/**
 * Fetch resources, optionally scoped to part of the
 * Academic Year → Semester → Subject → Category hierarchy. This is
 * structural scoping only (how ResourceCategoryPage asks for "just
 * this category"'s items) — there is no search, sorting, or
 * user-facing filter UI in this phase; every field below is matched
 * with strict equality when supplied, nothing more.
 *
 * @param {{
 *   category?: string,
 *   academicYearId?: string,
 *   semesterId?: string,
 *   subjectId?: string,
 *   isArchived?: boolean,
 * }} [filters={}]
 * @returns {Promise<ServiceResponse>}  data: Resource[]
 */
export async function getResources(filters = {}) {
  const { category, academicYearId, semesterId, subjectId, isArchived } = filters;

  const data = _resources.filter((resource) => {
    if (category !== undefined && resource.category !== category) return false;
    if (academicYearId !== undefined && resource.academicYearId !== academicYearId) return false;
    if (semesterId !== undefined && resource.semesterId !== semesterId) return false;
    if (subjectId !== undefined && resource.subjectId !== subjectId) return false;
    if (isArchived !== undefined && resource.isArchived !== isArchived) return false;
    return true;
  });

  return ok(data);
}

/**
 * Fetch a single resource by id.
 *
 * @param {string} id
 * @returns {Promise<ServiceResponse>}  data: Resource
 */
export async function getResource(id) {
  if (!id) return fail('id is required.');

  const resource = _resources.find((r) => r.id === id);
  if (!resource) return fail(`No resource found with id "${id}".`);

  return ok(resource);
}

// ─── CREATE ──────────────────────────────────────────────────────

/**
 * Create a new resource (mock, in-memory only).
 *
 * @param {Partial<import('../models/resource.model.js').Resource>} payload
 * @returns {Promise<ServiceResponse>}  data: Resource
 */
export async function createResource(payload = {}) {
  if (!payload.title || !String(payload.title).trim()) {
    return fail('title is required.');
  }
  if (!payload.category || !isValidResourceCategory(payload.category)) {
    return fail('category must be one of the fixed Resource Manager categories.');
  }

  const resource = buildResource(payload);
  _resources.push(resource);

  logger.info(`[${SERVICE}.createResource] Created (mock, in-memory): "${resource.title}"`);

  return ok(resource);
}

// ─── UPDATE ──────────────────────────────────────────────────────

const MUTABLE_FIELDS = [
  'title', 'description', 'category',
  'academicYearId', 'semesterId', 'subjectId',
  'fileType', 'fileSize', 'isArchived',
];

/**
 * Patch mutable fields of an existing resource. `id`, `uploadDate`,
 * and `uploadedBy` are immutable here, mirroring
 * resource.service.js#updateResource's same convention for its own
 * (different) shape.
 *
 * @param {string} id
 * @param {Partial<import('../models/resource.model.js').Resource>} updates
 * @returns {Promise<ServiceResponse>}  data: Resource
 */
export async function updateResource(id, updates = {}) {
  if (!id) return fail('id is required.');

  const index = _resources.findIndex((r) => r.id === id);
  if (index === -1) return fail(`No resource found with id "${id}".`);

  if (updates.category !== undefined && !isValidResourceCategory(updates.category)) {
    return fail('category must be one of the fixed Resource Manager categories.');
  }

  const safe = {};
  for (const key of MUTABLE_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(updates, key)) safe[key] = updates[key];
  }

  _resources[index] = { ..._resources[index], ...safe };

  logger.info(`[${SERVICE}.updateResource] Updated (mock, in-memory) id=${id}`);

  return ok(_resources[index]);
}

// ─── DELETE ──────────────────────────────────────────────────────

/**
 * Delete a resource by id (mock, in-memory only).
 *
 * @param {string} id
 * @returns {Promise<ServiceResponse>}  data: Resource (the removed row)
 */
export async function deleteResource(id) {
  if (!id) return fail('id is required.');

  const index = _resources.findIndex((r) => r.id === id);
  if (index === -1) return fail(`No resource found with id "${id}".`);

  const [removed] = _resources.splice(index, 1);

  logger.info(`[${SERVICE}.deleteResource] Deleted (mock, in-memory) id=${id}`);

  return ok(removed);
}
