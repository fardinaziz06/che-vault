/**
 * config/app.config.js
 *
 * App-wide identity and generic behaviour settings only. Academic data
 * such as semesters, courses, books, and resources comes from Supabase
 * through the service layer.
 *
 * Milestone 3.3 (§2.3 / §14.4 housekeeping):
 *   • allowedUploadExtensions no longer keeps its own hand-typed copy
 *     of the file-type list (it disagreed with the other three copies
 *     that used to exist) — it re-exports config/storage.config.js's
 *     ALLOWED_RESOURCE_EXTENSIONS, the one canonical source, so this
 *     constant can't drift again.
 *   • featureFlags removed: confirmed via a full-codebase grep that
 *     nothing ever read it — vault/search/adminDashboard have all been
 *     real, working routes since their respective milestones landed.
 */

import { ALLOWED_RESOURCE_EXTENSIONS } from './storage.config.js';

export const APP_CONFIG = Object.freeze({
  appName: 'ChE Vault',
  department: 'Chemical Engineering',
  institution: 'RUET',

  defaultPageSize: 20,
  maxUploadSizeMB: 25,
  allowedUploadExtensions: ALLOWED_RESOURCE_EXTENSIONS,
});

export default APP_CONFIG;
