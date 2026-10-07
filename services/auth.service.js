/**
 * services/auth.service.js
 * ─────────────────────────────────────────────────────────────────
 * Authentication service — the ONLY layer that talks to Supabase
 * Auth. No page or component may import supabaseClient directly.
 *
 * Covered operations:
 *   signUp                  – email / password account creation
 *   signIn                  – email / password sign-in
 *   signOut                 – invalidate current session
 *   resendConfirmationEmail – re-send the signup confirmation email
 *   getCurrentUser          – return the currently authenticated user (server-validated)
 *   getSession              – return the current session (token + user) from local storage
 *   isAuthenticated         – quick boolean check for "is anyone signed in?"
 *   initAuth                – initialise auth on app startup; restore session + subscribe
 *   onAuthStateChange       – subscribe to auth state changes
 *   isAdmin                 – check whether a user holds the admin role
 *   resetPassword           – send a password-reset email
 *   updatePassword          – update the authenticated user's password
 *
 * Return shapes:
 *   Mutating calls   → ServiceResponse  { success, data, error, code }
 *   Read calls       → the direct value (user | session | null)
 *   Subscription     → unsubscribe function () => void
 *   initAuth         → { user, unsubscribe }
 *
 * Re-exports for convenience (usable from services/index.js barrel):
 *   AUTH_ERROR_CODES  – map of Supabase error codes → user-friendly messages
 *   getAuthErrorMessage – maps any Supabase error to a display-ready string
 * ─────────────────────────────────────────────────────────────────
 */

import { getSupabaseClient } from './core/supabaseClient.js';
import { ok, fail, serviceCall, normaliseError } from './core/apiClient.js';
import { getAuthErrorMessage, AUTH_ERROR_CODES } from './core/authErrors.js';
import { AUTH_REDIRECT_URLS } from '../config/supabase.config.js';
import { logger } from '../utils/logger.js';

const SERVICE = 'auth.service';

// Re-export auth error utilities so callers can import everything
// auth-related from services/index.js without reaching into core/.
export { getAuthErrorMessage, AUTH_ERROR_CODES };

// ─── Sign In ──────────────────────────────────────────────────────

/**
 * Sign in with email and password.
 *
 * The returned `error` string is already user-friendly (via authErrors.js)
 * and can be displayed directly in a login form without further translation.
 * If you need to branch on a specific failure condition (e.g. show a
 * "Resend confirmation" button), inspect the `code` field against
 * AUTH_ERROR_CODES.
 *
 * Common failure codes:
 *   'invalid_credentials'  – wrong email or password
 *   'email_not_confirmed'  – account exists but email not verified
 *   'too_many_requests'    – rate-limited
 *
 * @param {string} email
 * @param {string} password
 * @returns {Promise<ServiceResponse>}  data: { user, session } on success
 *
 * @example
 * const { success, data, error, code } = await signIn(email, password);
 * if (!success) {
 *   showFormError(error);                       // ready-to-display message
 *   if (code === 'email_not_confirmed') showResendButton();
 * }
 */
export async function signIn(email, password) {
  const client = await getSupabaseClient();
  if (!client) return fail('Authentication is not available — Supabase is not configured.');

  try {
    const { data, error } = await client.auth.signInWithPassword({ email, password });

    if (error) {
      const message = getAuthErrorMessage(error);
      const { code }  = normaliseError(error);
      logger.warn(`[${SERVICE}.signIn]`, message, code ?? '');
      return fail(message, code);
    }

    logger.info(`[${SERVICE}.signIn] Signed in:`, data.user?.email);
    return ok(data);
  } catch (thrown) {
    const message = getAuthErrorMessage(thrown);
    logger.error(`[${SERVICE}.signIn] Unexpected exception:`, message);
    return fail(message);
  }
}

// ─── Sign Up ──────────────────────────────────────────────────────

/**
 * Create a new account with email and password.
 *
 * Does NOT insert a row into `profiles` — that happens automatically,
 * server-side, via the `handle_new_user()` trigger defined in
 * database/migrations/007_profiles_and_role_sync.sql (fires on every
 * new auth.users row). Nothing in the client needs to — or should —
 * write profiles directly on signup.
 *
 * Whether `data.session` comes back populated depends on your Supabase
 * project's "Confirm email" setting (Dashboard → Authentication →
 * Providers → Email):
 *   - Confirmations ON  (recommended, the project default): data.user
 *     is returned but data.session is null. The account exists but
 *     cannot sign in until the confirmation link is clicked. Show a
 *     "check your email" state — do not treat this as a failure.
 *   - Confirmations OFF: data.session is populated immediately and the
 *     person is already signed in.
 *
 * On successful confirmation, Supabase redirects the browser to
 * AUTH_REDIRECT_URLS.EMAIL_CONFIRMED (config/supabase.config.js) — that
 * URL must be registered in the Dashboard's Redirect URLs list, same
 * requirement as resetPassword()'s redirect below.
 *
 * Common failure codes (see services/core/authErrors.js):
 *   'email_exists'    – an account with this email already exists
 *   'weak_password'   – does not meet the project's password policy
 *   'invalid_email'   – malformed email address
 *
 * @param {string} email
 * @param {string} password
 * @param {{ fullName?: string }} [options]
 *   fullName, if provided, is stored as auth.users.raw_user_meta_data
 *   .full_name and copied into profiles.display_name by the signup
 *   trigger. Optional — a person can fill this in later instead.
 * @returns {Promise<ServiceResponse>} data: { user, session } — session
 *   is null when email confirmation is required (see above).
 *
 * @example
 * const { success, data, error, code } = await signUp(email, password, { fullName });
 * if (!success) return showFormError(error);
 * if (!data.session) showCheckYourEmailState();
 * else                redirectToVault();
 */
export async function signUp(email, password, { fullName } = {}) {
  const client = await getSupabaseClient();
  if (!client) return fail('Authentication is not available — Supabase is not configured.');

  try {
    const { data, error } = await client.auth.signUp({
      email,
      password,
      options: {
        data: fullName ? { full_name: fullName } : undefined,
        emailRedirectTo: typeof window !== 'undefined'
          ? `${window.location.origin}${AUTH_REDIRECT_URLS.EMAIL_CONFIRMED}`
          : undefined,
      },
    });

    if (error) {
      const message = getAuthErrorMessage(error);
      const { code }  = normaliseError(error);
      logger.warn(`[${SERVICE}.signUp]`, message, code ?? '');
      return fail(message, code);
    }

    logger.info(`[${SERVICE}.signUp] Account created:`, data.user?.email,
      data.session ? '(session active)' : '(awaiting email confirmation)');
    return ok(data);
  } catch (thrown) {
    const message = getAuthErrorMessage(thrown);
    logger.error(`[${SERVICE}.signUp] Unexpected exception:`, message);
    return fail(message);
  }
}

// ─── Sign Out ─────────────────────────────────────────────────────

/**
 * Sign out the current user and invalidate the session.
 *
 * The Supabase SDK clears the persisted session from localStorage
 * automatically. After this resolves, getSession() and
 * isAuthenticated() will return null / false on the next call.
 *
 * @returns {Promise<ServiceResponse>}
 */
export async function signOut() {
  const client = await getSupabaseClient();
  if (!client) return fail('Authentication is not available — Supabase is not configured.');

  const result = await serviceCall(
    () => client.auth.signOut(),
    `${SERVICE}.signOut`
  );

  if (result.success) {
    logger.info(`[${SERVICE}.signOut] User signed out.`);
  }
  return result;
}

// ─── Get Current User ─────────────────────────────────────────────

/**
 * Return the currently authenticated Supabase user object, or null.
 *
 * Makes a network round-trip to re-validate the JWT with the Supabase
 * Auth server. Use for security-sensitive operations (e.g. gating admin
 * actions or loading protected data). For fast UI checks (toggling a
 * "Sign In" button), prefer isAuthenticated() which reads from storage.
 *
 * @returns {Promise<import('@supabase/supabase-js').User|null>}
 */
export async function getCurrentUser() {
  const client = await getSupabaseClient();
  if (!client) {
    logger.warn(`[${SERVICE}.getCurrentUser] Supabase not configured — returning null.`);
    return null;
  }

  try {
    const { data, error } = await client.auth.getUser();
    if (error) {
      logger.warn(`[${SERVICE}.getCurrentUser]`, error.message);
      return null;
    }
    return data?.user ?? null;
  } catch (err) {
    logger.error(`[${SERVICE}.getCurrentUser]`, normaliseError(err).message);
    return null;
  }
}

// ─── Get Session ──────────────────────────────────────────────────

/**
 * Return the full Supabase session (access token + user), or null
 * if no session exists or the stored session is invalid / expired.
 *
 * Reads from localStorage — no network call. The SDK automatically
 * refreshes the access token before it expires thanks to
 * `autoRefreshToken: true` in supabaseClient.js, so you do not need
 * to call this in a loop; subscribe to TOKEN_REFRESHED events via
 * onAuthStateChange() if you need to react to refreshes.
 *
 * Sessions persist across page refreshes automatically because the
 * SDK stores them in localStorage (`persistSession: true`). Calling
 * getSession() on page load is enough to restore the signed-in state.
 *
 * @returns {Promise<import('@supabase/supabase-js').Session|null>}
 *
 * @example
 * const session = await getSession();
 * if (session) {
 *   console.log('User:', session.user.email);
 *   console.log('Token expires at:', new Date(session.expires_at * 1000));
 * }
 */
export async function getSession() {
  const client = await getSupabaseClient();
  if (!client) {
    logger.warn(`[${SERVICE}.getSession] Supabase not configured — returning null.`);
    return null;
  }

  try {
    const { data, error } = await client.auth.getSession();
    if (error) {
      logger.warn(`[${SERVICE}.getSession]`, error.message);
      return null;
    }
    return data?.session ?? null;
  } catch (err) {
    logger.error(`[${SERVICE}.getSession]`, normaliseError(err).message);
    return null;
  }
}

/**
 * @deprecated Renamed to getSession(). This alias will be removed in a future
 * milestone — update call sites to use getSession() directly.
 * @returns {Promise<import('@supabase/supabase-js').Session|null>}
 */
export async function checkSession() {
  return getSession();
}

// ─── Is Authenticated ─────────────────────────────────────────────

/**
 * Quick boolean check for whether a user is currently signed in.
 * Built on getSession() so it's local-only (no network round-trip) —
 * ideal for fast, frequent checks like toggling nav UI or guarding
 * a route before it renders.
 *
 * For anything that gates sensitive data or admin-only actions,
 * prefer getCurrentUser() (which re-validates the JWT against the
 * Supabase Auth server) — optionally combined with isAdmin().
 *
 * @returns {Promise<boolean>}
 *
 * @example
 * if (await isAuthenticated()) {
 *   showSignOutButton();
 * } else {
 *   showSignInButton();
 * }
 */
export async function isAuthenticated() {
  const session = await getSession();
  return Boolean(session?.user);
}

// ─── Init Auth ────────────────────────────────────────────────────

/**
 * Initialise the auth layer at app startup.
 *
 * Call this ONCE, as early as possible — before any auth-gated render.
 * It does three things in order:
 *
 *   1. Restores the persisted session from localStorage.
 *      (The Supabase SDK stores the session there automatically when
 *      `persistSession: true` in supabaseClient.js. initAuth() surfaces
 *      that initial state to your page controller so it can gate
 *      rendering immediately, without a loading flash.)
 *
 *   2. Sets up a global auth-state listener for SIGNED_IN, SIGNED_OUT,
 *      TOKEN_REFRESHED, USER_UPDATED, and PASSWORD_RECOVERY events.
 *
 *   3. Returns `{ user, unsubscribe }` so your controller can:
 *        a. Use `user` to render the correct initial UI.
 *        b. Call `unsubscribe()` in a page teardown / beforeunload handler
 *           to clean up the listener (optional — the SDK cleans up on
 *           page unload anyway, but explicit teardown is good practice).
 *
 * The `onStateChange` callback is NOT called for the initial session
 * restoration — use the returned `user` value for that. It is called
 * for every auth event that fires afterward.
 *
 * @param {(
 *   user: import('@supabase/supabase-js').User|null,
 *   event: string
 * ) => void} [onStateChange]
 *   Optional callback invoked on every subsequent auth event.
 *   Common events: 'SIGNED_IN', 'SIGNED_OUT', 'TOKEN_REFRESHED',
 *   'USER_UPDATED', 'PASSWORD_RECOVERY'.
 *
 * @returns {Promise<{
 *   user: import('@supabase/supabase-js').User|null,
 *   unsubscribe: () => void,
 * }>}
 *
 * @example
 * // In a page controller's mount() method:
 * const { user, unsubscribe } = await initAuth((user, event) => {
 *   if (event === 'SIGNED_IN')  renderDashboard(user);
 *   if (event === 'SIGNED_OUT') renderLoginPage();
 * });
 *
 * // Render the initial state without waiting for an event:
 * if (user) renderDashboard(user);
 * else      renderLoginPage();
 *
 * // Clean up when the page unloads (optional):
 * window.addEventListener('beforeunload', unsubscribe);
 */
export async function initAuth(onStateChange) {
  const client = await getSupabaseClient();

  if (!client) {
    logger.warn(`[${SERVICE}.initAuth] Supabase not configured — auth layer inactive.`);
    return { user: null, unsubscribe: () => {} };
  }

  // 1. Restore the persisted session from localStorage.
  const session = await getSession();
  const user    = session?.user ?? null;

  if (user) {
    logger.info(`[${SERVICE}.initAuth] Session restored for:`, user.email);
  } else {
    logger.debug(`[${SERVICE}.initAuth] No active session found.`);
  }

  // 2. Subscribe to auth events that fire after initialisation.
  const { data: { subscription } } = client.auth.onAuthStateChange((event, newSession) => {
    const currentUser = newSession?.user ?? null;
    logger.debug(`[${SERVICE}.initAuth] Auth event: ${event}`);
    onStateChange?.(currentUser, event);
  });

  // 3. Return initial state + teardown handle.
  return {
    user,
    unsubscribe: () => subscription.unsubscribe(),
  };
}

// ─── Auth State Subscription ──────────────────────────────────────

/**
 * Subscribe to Supabase auth state changes (SIGNED_IN, SIGNED_OUT,
 * TOKEN_REFRESHED, USER_UPDATED, PASSWORD_RECOVERY, etc.).
 *
 * Prefer initAuth() for page controllers — it combines session
 * restoration with the auth listener in a single call. Use this
 * function when you need to add a secondary listener on top of an
 * existing initAuth() subscription (e.g. a global session-expired
 * toast or an analytics hook).
 *
 * @param {(user: import('@supabase/supabase-js').User|null) => void} callback
 * @returns {Promise<() => void>}  call the returned function to unsubscribe
 *
 * @example
 * const unsub = await onAuthStateChange((user) => {
 *   if (user) showAdminNav(); else showPublicNav();
 * });
 * // later: unsub();
 */
export async function onAuthStateChange(callback) {
  const client = await getSupabaseClient();
  if (!client) {
    logger.warn(`[${SERVICE}.onAuthStateChange] Supabase not configured — no-op subscription.`);
    return () => {};
  }

  const { data: { subscription } } = client.auth.onAuthStateChange((_event, session) => {
    callback(session?.user ?? null);
  });

  return () => subscription.unsubscribe();
}

// ─── Role Helpers ─────────────────────────────────────────────────

/**
 * Returns true if the user has the 'admin' role.
 *
 * The role is stored in user.app_metadata.role (set server-side via a
 * Supabase Auth hook or manually in the dashboard — never trust claims
 * from user_metadata for security-sensitive checks).
 *
 * @see services/permissions.service.js for the full three-tier role system
 * (isStudent, isAdmin, isSuperAdmin, hasPermission). This simpler check is
 * kept for existing callers; new code should generally prefer
 * permissions.service.js#isAdmin() which also recognises Super Admin.
 *
 * @param {import('@supabase/supabase-js').User|null} user
 * @returns {boolean}
 */
export function isAdmin(user) {
  return Boolean(user?.app_metadata?.role === 'admin');
}

// ─── Password Reset ───────────────────────────────────────────────

/**
 * Send a password-reset email.
 *
 * The email contains a magic link that redirects to AUTH_REDIRECT_URLS.RESET_PASSWORD
 * (config/supabase.config.js). Register that URL in the Supabase Dashboard
 * under Authentication → URL Configuration → Redirect URLs.
 *
 * @param {string} email
 * @returns {Promise<ServiceResponse>}
 */
export async function resetPassword(email) {
  const client = await getSupabaseClient();
  if (!client) return fail('Authentication is not available — Supabase is not configured.');

  return serviceCall(
    () => client.auth.resetPasswordForEmail(email, {
      redirectTo: typeof window !== 'undefined'
        ? `${window.location.origin}${AUTH_REDIRECT_URLS.RESET_PASSWORD}`
        : AUTH_REDIRECT_URLS.RESET_PASSWORD,
    }),
    `${SERVICE}.resetPassword`
  );
}

// ─── Resend Confirmation Email ────────────────────────────────────

/**
 * Re-send the signup confirmation email.
 *
 * Intended for the case where signIn() fails with code
 * 'email_not_confirmed' — the account exists and the password is
 * correct, but the person never completed (or lost) the original
 * confirmation email. Uses the same AUTH_REDIRECT_URLS.EMAIL_CONFIRMED
 * redirect as signUp().
 *
 * @param {string} email
 * @returns {Promise<ServiceResponse>}
 *
 * @example
 * const { success, data, error, code } = await signIn(email, password);
 * if (!success && code === 'email_not_confirmed') {
 *   showResendButton(() => resendConfirmationEmail(email));
 * }
 */
export async function resendConfirmationEmail(email) {
  const client = await getSupabaseClient();
  if (!client) return fail('Authentication is not available — Supabase is not configured.');

  return serviceCall(
    () => client.auth.resend({
      type: 'signup',
      email,
      options: {
        emailRedirectTo: typeof window !== 'undefined'
          ? `${window.location.origin}${AUTH_REDIRECT_URLS.EMAIL_CONFIRMED}`
          : undefined,
      },
    }),
    `${SERVICE}.resendConfirmationEmail`
  );
}

// ─── Update Password ──────────────────────────────────────────────

/**
 * Update the authenticated user's password.
 *
 * Must be called while the user has an active session — i.e. after the
 * user has clicked the reset link from their email and the SDK has
 * exchanged the one-time token for a session.
 *
 * @param {string} newPassword
 * @returns {Promise<ServiceResponse>}
 */
export async function updatePassword(newPassword) {
  const client = await getSupabaseClient();
  if (!client) return fail('Authentication is not available — Supabase is not configured.');

  return serviceCall(
    () => client.auth.updateUser({ password: newPassword }),
    `${SERVICE}.updatePassword`
  );
}
