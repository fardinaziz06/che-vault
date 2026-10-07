/**
 * services/core/supabaseClient.js
 * ─────────────────────────────────────────────────────────────────
 * Single initialisation point for the Supabase JS client.
 *
 * USAGE RULE: only service modules may import from this file.
 * Pages and components must never touch Supabase directly —
 * they call a service function, which calls getSupabaseClient().
 *
 * ADDING THE SDK
 * ──────────────
 * The Supabase JS client is loaded from the official ESM CDN.
 * No npm install or bundler needed — matches the project's
 * plain-HTML / native-ESM architecture.
 *
 * CDN import is handled inside getSupabaseClient() below.
 * Swap to an npm import ('import { createClient } from "@supabase/supabase-js"')
 * if you add a build step in a future phase.
 *
 * AUTH CONFIGURATION
 * ──────────────────
 * persistSession   true  — stores the session in localStorage so page
 *                          reloads do not require the user to sign in again.
 * autoRefreshToken true  — silently refreshes the access token before it
 *                          expires; the TOKEN_REFRESHED event fires on each
 *                          refresh (subscribe via onAuthStateChange()).
 * detectSessionInUrl true — exchanges the one-time token in the URL hash for
 *                           a session when the user follows a password-reset
 *                           or email-confirmation link. The URL is cleaned up
 *                           automatically after the exchange.
 * flowType 'pkce'  — Proof Key for Code Exchange. More secure than the
 *                    implicit flow for email confirmation and password-reset
 *                    links; required for OAuth flows in future phases.
 * ─────────────────────────────────────────────────────────────────
 */

import { resolveSupabaseCredentials } from '../../config/supabase.config.js';
import { logger } from '../../utils/logger.js';

/** Singleton — created once, reused everywhere. */
let _client      = null;
let _initPromise = null;
let _initWarned  = false;

/**
 * Returns the initialised Supabase client, or null if credentials
 * are not configured yet.
 *
 * The first call dynamically imports the Supabase SDK from the CDN
 * and caches the result; subsequent calls return instantly.
 *
 * @returns {Promise<import('@supabase/supabase-js').SupabaseClient | null>}
 */
export async function getSupabaseClient() {
  if (_client) return _client;

  const { url, anonKey } = await resolveSupabaseCredentials();
  if (!url || !anonKey) {
    if (!_initWarned) {
      logger.warn(
        'Supabase is not configured. Either fill in SUPABASE_URL and ' +
        'SUPABASE_ANON_KEY in config/supabase.config.js, or run ' +
        '`npm run generate:env` after creating a .env file (see .env.example) ' +
        'to enable live data. Services will return empty/null results until then.'
      );
      _initWarned = true;
    }
    return null;
  }

  // Guard against concurrent callers triggering multiple dynamic imports.
  if (_initPromise) return _initPromise;

  _initPromise = (async () => {
    try {
      const { createClient } = await import(
        'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm'
      );

      _client = createClient(url, anonKey, {
        auth: {
          // Persist the session in localStorage so page reloads keep
          // the user signed in without requiring a new sign-in.
          persistSession: true,

          // Silently refresh the JWT before it expires. The SDK schedules
          // a refresh ~60 seconds before the token's exp claim.
          autoRefreshToken: true,

          // Exchange a one-time token in the URL (password-reset /
          // email-confirmation links) for a full session automatically.
          // The URL hash is cleaned up after the exchange.
          detectSessionInUrl: true,

          // PKCE (Proof Key for Code Exchange) — more secure than implicit
          // flow for email confirmation and password-reset links; required
          // for OAuth flows. No breaking change for email/password auth.
          flowType: 'pkce',
        },
      });

      logger.info('Supabase client initialised.');
      return _client;
    } catch (err) {
      logger.error('Failed to initialise Supabase client:', err);
      _initPromise = null; // allow a retry on the next call
      return null;
    }
  })();

  return _initPromise;
}

/**
 * Synchronous getter — returns the client only if it has already been
 * initialised. Returns null otherwise.
 *
 * Use getSupabaseClient() (async) unless you are certain the client
 * has been initialised in an earlier await in the same call stack.
 *
 * @returns {import('@supabase/supabase-js').SupabaseClient | null}
 */
export function getSupabaseClientSync() {
  return _client;
}

/**
 * Resets the singleton — intended for unit tests only.
 * @internal
 */
export function _resetClientForTesting() {
  _client      = null;
  _initPromise = null;
  _initWarned  = false;
}
