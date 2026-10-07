/**
 * services/user.service.js
 * ─────────────────────────────────────────────────────────────────
 * User / profile service — extends Supabase Auth with a `profiles`
 * table that stores app-specific data (display name, role, avatar).
 *
 * Expected table schema:
 *
 *   CREATE TABLE profiles (
 *     id           UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
 *     display_name TEXT,
 *     role         TEXT NOT NULL DEFAULT 'student',  -- 'student' | 'admin' | 'super_admin'
 *     avatar_url   TEXT,
 *     created_at   TIMESTAMPTZ DEFAULT now(),
 *     updated_at   TIMESTAMPTZ DEFAULT now()
 *   );
 *
 * Role tiers are defined once in config/roles.config.js (ROLES /
 * ROLE_LIST) — setUserRole() below validates against that list, so
 * adding a future tier never means touching this file again.
 *
 * Note: this `profiles.role` column is for display/app-side reads
 * (e.g. a future admin user-management table). The trusted value for
 * access-control decisions is `user.app_metadata.role`, which only a
 * server-side process can write — see auth.service.js and
 * services/permissions.service.js. Keep the two in sync via your own
 * Supabase trigger/function when you wire this up for real.
 *
 * A Supabase Auth trigger auto-inserts a row here on sign-up:
 *
 *   CREATE OR REPLACE FUNCTION handle_new_user()
 *   RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER AS $$
 *   BEGIN
 *     INSERT INTO public.profiles (id, display_name)
 *     VALUES (NEW.id, NEW.raw_user_meta_data->>'full_name');
 *     RETURN NEW;
 *   END;
 *   $$;
 *
 *   CREATE TRIGGER on_auth_user_created
 *     AFTER INSERT ON auth.users
 *     FOR EACH ROW EXECUTE PROCEDURE handle_new_user();
 *
 * Row-Level Security:
 *   • SELECT: own row always; admin can read all
 *   • UPDATE: own row only
 * ─────────────────────────────────────────────────────────────────
 */

import { getSupabaseClient } from './core/supabaseClient.js';
import { ok, fail, serviceCall, notConfigured } from './core/apiClient.js';
import { isValidRole, ROLE_LIST } from '../config/roles.config.js';
import { logger } from '../utils/logger.js';

const SERVICE = 'user.service';
const TABLE   = 'profiles';

// ─── READ ──────────────────────────────────────────────────────────

/**
 * Fetch the profile for the currently authenticated user.
 *
 * @returns {Promise<ServiceResponse>}  data: Profile | null
 */
export async function getCurrentUserProfile() {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.getCurrentUserProfile`, null);

  const { data: { user } } = await client.auth.getUser();
  if (!user) return ok(null);

  return serviceCall(
    () => client.from(TABLE).select('*').eq('id', user.id).single(),
    `${SERVICE}.getCurrentUserProfile`
  );
}

/**
 * Fetch any user's profile by their UUID.
 *
 * @param {string} userId
 * @returns {Promise<ServiceResponse>}  data: Profile | null
 */
export async function getUserProfileById(userId) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.getUserProfileById`, null);

  return serviceCall(
    () => client.from(TABLE).select('*').eq('id', userId).single(),
    `${SERVICE}.getUserProfileById`
  );
}

/**
 * Fetch all profiles — Admin Dashboard use only.
 *
 * @returns {Promise<ServiceResponse>}  data: Profile[]
 */
export async function getAllProfiles() {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.getAllProfiles`);

  return serviceCall(
    () => client.from(TABLE).select('*').order('created_at', { ascending: false }),
    `${SERVICE}.getAllProfiles`
  );
}

// ─── UPDATE ────────────────────────────────────────────────────────

/**
 * Update the authenticated user's own profile.
 *
 * @param {{ display_name?: string, avatar_url?: string }} updates
 * @returns {Promise<ServiceResponse>}  data: Profile
 */
export async function updateCurrentUserProfile(updates) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.updateCurrentUserProfile`, null);

  const { data: { user } } = await client.auth.getUser();
  if (!user) return fail('No authenticated user — cannot update profile.');

  const allowed = ['display_name', 'avatar_url'];
  const safe = {};
  for (const key of allowed) {
    if (Object.prototype.hasOwnProperty.call(updates, key)) safe[key] = updates[key];
  }
  if (!Object.keys(safe).length) return fail('No valid update fields provided.');

  safe.updated_at = new Date().toISOString();

  logger.info(`[${SERVICE}.updateCurrentUserProfile] Updating profile for user ${user.id}`);

  return serviceCall(
    () => client.from(TABLE).update(safe).eq('id', user.id).select().single(),
    `${SERVICE}.updateCurrentUserProfile`
  );
}

/**
 * Set a user's role — Admin/Super Admin only (caller is responsible
 * for checking permissions.service.js#hasPermission(actor,
 * PERMISSIONS.CHANGE_USER_ROLE) before calling this; see
 * config/roles.config.js for who that is).
 *
 * @param {string} userId
 * @param {'student'|'admin'|'super_admin'} role
 * @returns {Promise<ServiceResponse>}
 */
export async function setUserRole(userId, role) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.setUserRole`, null);

  if (!isValidRole(role)) {
    return fail(`Invalid role "${role}". Must be one of: ${ROLE_LIST.join(', ')}.`);
  }

  logger.info(`[${SERVICE}.setUserRole] Setting role=${role} for user ${userId}`);

  return serviceCall(
    () => client
      .from(TABLE)
      .update({ role, updated_at: new Date().toISOString() })
      .eq('id', userId)
      .select()
      .single(),
    `${SERVICE}.setUserRole`
  );
}
