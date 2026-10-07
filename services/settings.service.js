/**
 * services/settings.service.js
 * ─────────────────────────────────────────────────────────────────
 * Settings Service — persistence for the Admin Settings page.
 *
 * ChE Vault — Admin Settings: Backend Integration phase. Companion to
 * database/migrations/016_app_settings.sql (the app_settings table +
 * 'branding' Storage bucket) and pages/admin/AdminSettingsPage.js
 * (the only current caller).
 *
 * Two operations, matching the Settings spec's brief exactly ("Do NOT
 * create a giant generic settings framework... keep the settings
 * system small"):
 *
 *   getSettings()     – read the one settings row. Falls back to
 *                       config/app.config.js#APP_CONFIG's existing
 *                       defaults whenever that row (or Supabase
 *                       itself) isn't available yet, so the app never
 *                       breaks if this migration hasn't run in a
 *                       given environment (spec §9).
 *
 *   updateSettings()  – partial-update (upsert) the one settings row.
 *                       Same _pick()-an-allowlist shape as
 *                       resource.service.js#updateResource() — pass
 *                       only the fields that changed.
 *
 * Both talk in a flat camelCase shape (appName, departmentName,
 * institutionName, logoPath, logoUrl, bannerPath, bannerUrl,
 * updatedAt), translated to/from the table's snake_case columns
 * inside this file — the one place that conversion happens, so
 * AdminSettingsPage.js never touches a raw DB row.
 *
 * Branding file upload/delete is NOT orchestrated here. Uploading a
 * new logo/banner (storage.service.js#uploadBrandingAsset()) and
 * cleaning up an old one (storage.service.js#deleteFile()) happen in
 * pages/admin/AdminSettingsPage.js's save handler instead, the same
 * "storage write, then DB write, roll back the storage write if the
 * DB write fails" split pages/admin/AdminResourcesPage.js#
 * handleUploadSubmit() already uses for resource uploads — this
 * service only ever writes the app_settings row.
 * ─────────────────────────────────────────────────────────────────
 */

import { getSupabaseClient } from './core/supabaseClient.js';
import { ok, fail, notConfigured, serviceCall } from './core/apiClient.js';
import { APP_CONFIG } from '../config/app.config.js';
import { getPublicUrl, BRANDING_BUCKET } from './storage.service.js';
import { logger } from '../utils/logger.js';

const SERVICE = 'settings.service';

/** The one row this table will ever hold — see migration 016's header for the singleton design. */
const SETTINGS_ROW_ID = 1;

/** camelCase field → app_settings column. Only these five are ever written by updateSettings(). */
const FIELD_TO_COLUMN = {
  appName: 'app_name',
  departmentName: 'department_name',
  institutionName: 'institution_name',
  logoPath: 'logo_path',
  bannerPath: 'banner_path',
};

/** Human labels for the three required text columns, for updateSettings()'s own pre-DB validation message. */
const REQUIRED_TEXT_COLUMNS = {
  app_name: 'Application Name',
  department_name: 'Department Name',
  institution_name: 'Institution Name',
};

/**
 * APP_CONFIG-derived defaults (spec §9) — used whenever the database
 * row, or Supabase itself, isn't available yet.
 */
function _defaults() {
  return {
    appName: APP_CONFIG.appName,
    departmentName: APP_CONFIG.department,
    institutionName: APP_CONFIG.institution,
    logoPath: null,
    logoUrl: '',
    bannerPath: null,
    bannerUrl: '',
    updatedAt: null,
  };
}

/**
 * Strip unknown keys from an object, keeping only those in the
 * allowlist. Same shape as resource.service.js's own local _pick() —
 * each service keeps its own tiny copy rather than sharing one, per
 * this project's existing convention.
 */
function _pick(obj, allowlist) {
  return allowlist.reduce((acc, key) => {
    if (Object.prototype.hasOwnProperty.call(obj, key)) acc[key] = obj[key];
    return acc;
  }, {});
}

/** camelCase updateSettings() input → snake_case app_settings columns, dropping anything not in FIELD_TO_COLUMN. */
function _toRow(fields) {
  const picked = _pick(fields ?? {}, Object.keys(FIELD_TO_COLUMN));
  return Object.entries(picked).reduce((row, [key, value]) => {
    row[FIELD_TO_COLUMN[key]] = value;
    return row;
  }, {});
}

/**
 * Raw app_settings row → the flat camelCase shape every caller uses.
 * Resolves logo/banner public URLs here (storage.service.js#
 * getPublicUrl() — pure URL construction, no network call) so
 * AdminSettingsPage.js never needs its own storage.service.js import
 * just to display a plain read.
 */
async function _toSettingsShape(row) {
  const logoUrl = row.logo_path ? await getPublicUrl(BRANDING_BUCKET, row.logo_path) : '';
  const bannerUrl = row.banner_path ? await getPublicUrl(BRANDING_BUCKET, row.banner_path) : '';
  return {
    appName: row.app_name,
    departmentName: row.department_name,
    institutionName: row.institution_name,
    logoPath: row.logo_path,
    logoUrl,
    bannerPath: row.banner_path,
    bannerUrl,
    updatedAt: row.updated_at,
  };
}

/**
 * Read the persisted application settings.
 *
 * @returns {Promise<ServiceResponse>} data: {
 *   appName, departmentName, institutionName,
 *   logoPath, logoUrl, bannerPath, bannerUrl, updatedAt
 * }
 */
export async function getSettings() {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.getSettings`, _defaults());

  const result = await serviceCall(
    () => client.from('app_settings').select('*').eq('id', SETTINGS_ROW_ID).single(),
    `${SERVICE}.getSettings`
  );

  if (!result.success) {
    // Spec §9 (Defaults / Backward Compatibility): a missing row (this
    // environment hasn't applied database/migrations/016_app_settings.sql
    // yet) or any other read failure must never surface as a broken
    // Settings page — degrade to the same APP_CONFIG defaults the rest
    // of the app already ships with, exactly as if nothing had been
    // customized yet.
    logger.warn(`[${SERVICE}.getSettings] Falling back to APP_CONFIG defaults: ${result.error}`);
    return ok(_defaults());
  }

  return ok(await _toSettingsShape(result.data));
}

/**
 * Partially update the persisted application settings — Admin only
 * (RLS: app_settings_insert_admin / app_settings_update_admin). Only
 * pass the fields that changed; omitted fields are left untouched.
 * Pass `logoPath`/`bannerPath` as `null` to explicitly clear a
 * previously-set logo/banner (distinct from omitting the key, which
 * leaves whatever was already saved as-is).
 *
 * Uses upsert (not a plain update) so the very first save still
 * succeeds even in the edge case where this table's seed row is
 * somehow missing (spec §9) — see migration 016's own RLS comment for
 * why Admin has INSERT as well as UPDATE here.
 *
 * @param {{
 *   appName?: string, departmentName?: string, institutionName?: string,
 *   logoPath?: string|null, bannerPath?: string|null,
 * }} fields
 * @returns {Promise<ServiceResponse>} data: same shape as getSettings()
 */
export async function updateSettings(fields) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.updateSettings`, null);

  const row = _toRow(fields);
  if (!Object.keys(row).length) return fail('No valid update fields provided.');

  for (const [column, label] of Object.entries(REQUIRED_TEXT_COLUMNS)) {
    const touchesThisField = Object.prototype.hasOwnProperty.call(row, column);
    if (touchesThisField && !String(row[column] ?? '').trim()) {
      return fail(`${label} cannot be blank.`);
    }
  }

  const result = await serviceCall(
    () => client
      .from('app_settings')
      .upsert({ id: SETTINGS_ROW_ID, ...row }, { onConflict: 'id' })
      .select()
      .single(),
    `${SERVICE}.updateSettings`
  );
  if (!result.success) return result;

  return ok(await _toSettingsShape(result.data));
}

export default { getSettings, updateSettings };
