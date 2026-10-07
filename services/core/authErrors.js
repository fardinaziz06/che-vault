/**
 * services/core/authErrors.js
 * ─────────────────────────────────────────────────────────────────
 * Authentication error classification helpers used exclusively by
 * auth.service.js (and re-exported from services/index.js for
 * future login screens that need to branch on specific codes).
 *
 * Supabase Auth surfaces errors in several shapes depending on
 * where they originate — GoTrue, PostgREST, the JS SDK itself.
 * This module normalises all of them into a single user-friendly
 * string that a login form can display without any extra translation.
 *
 * WHY A SEPARATE MODULE?
 *   auth.service.js handles operations (signIn, signOut, …).
 *   This module handles classification — one responsibility each.
 *   Future login screens can import just the error catalogue without
 *   pulling in the entire service layer.
 *
 * USAGE IN A LOGIN SCREEN:
 *   import { signIn, getAuthErrorMessage, AUTH_ERROR_CODES } from '../services/index.js';
 *
 *   const { success, error, code } = await signIn(email, password);
 *   if (!success) {
 *     showError(error);                          // already user-friendly
 *     if (code === 'email_not_confirmed') {      // branch on code if needed
 *       showResendButton();
 *     }
 *   }
 * ─────────────────────────────────────────────────────────────────
 */

// ─── Error Code Map ───────────────────────────────────────────────

/**
 * GoTrue / Supabase Auth error codes → user-friendly messages.
 *
 * Source: https://supabase.com/docs/reference/javascript/auth-error-codes
 *
 * @type {Readonly<Record<string, string>>}
 */
export const AUTH_ERROR_CODES = Object.freeze({
  // ── Credentials ─────────────────────────────────────────────────
  invalid_credentials:          'Incorrect email or password.',
  invalid_grant:                'Incorrect email or password.',
  user_not_found:               'No account found with that email address.',
  bad_json:                     'The request could not be processed. Please try again.',

  // ── Email & verification ─────────────────────────────────────────
  email_not_confirmed:
    'Please verify your email before signing in. Check your inbox for a confirmation link.',
  email_exists:                 'An account with this email address already exists.',
  email_address_not_authorized: 'This email address is not authorised to sign up.',
  invalid_email:                'Please enter a valid email address.',

  // ── Session & token ──────────────────────────────────────────────
  session_not_found:            'Your session has expired. Please sign in again.',
  refresh_token_not_found:      'Your session has expired. Please sign in again.',
  refresh_token_already_used:   'Your session has expired. Please sign in again.',
  session_expired:              'Your session has expired. Please sign in again.',
  token_expired:                'Your session has expired. Please sign in again.',
  invalid_token:                'Invalid session token. Please sign in again.',

  // ── Rate limiting ────────────────────────────────────────────────
  over_request_rate_limit:
    'Too many requests. Please wait a moment and try again.',
  over_email_send_rate_limit:
    'Too many email requests. Please wait a few minutes before trying again.',
  too_many_requests:
    'Too many attempts. Please try again in a few minutes.',

  // ── Password ─────────────────────────────────────────────────────
  weak_password:
    'Password is too weak. Use at least 8 characters, including letters and numbers.',
  same_password:                'New password must be different from your current password.',
  password_not_match:           'Passwords do not match.',

  // ── Account status ───────────────────────────────────────────────
  user_banned:
    'This account has been suspended. Please contact support.',

  // ── OAuth / misc ─────────────────────────────────────────────────
  oauth_provider_not_supported: 'This sign-in method is not supported.',
  unexpected_failure:           'An unexpected error occurred. Please try again.',
});

// ─── HTTP Status Fallbacks ────────────────────────────────────────

/**
 * HTTP status codes → user-friendly messages.
 * Used as a fallback when no specific error code is available.
 *
 * @type {Readonly<Record<number, string>>}
 */
export const AUTH_STATUS_MESSAGES = Object.freeze({
  400: 'The request was invalid. Please check your details and try again.',
  401: 'Authentication failed. Please sign in again.',
  403: 'You do not have permission to perform this action.',
  404: 'No account found with that email address.',
  422: 'The information provided is not valid.',
  429: 'Too many attempts. Please wait a few minutes before trying again.',
  500: 'A server error occurred. Please try again shortly.',
  503: 'Authentication is temporarily unavailable. Please try again shortly.',
});

// ─── Pattern Matching Fallback ────────────────────────────────────

/**
 * Regex patterns tested against the raw Supabase error message when
 * the structured code / status is absent or unrecognised.
 * Ordered from most to least specific.
 *
 * @type {ReadonlyArray<{ pattern: RegExp, message: string }>}
 */
const AUTH_MESSAGE_PATTERNS = Object.freeze([
  {
    pattern: /invalid.*(credential|password|login)/i,
    message: 'Incorrect email or password.',
  },
  {
    pattern: /email.*not.*confirm|confirm.*your.*email/i,
    message: 'Please verify your email before signing in.',
  },
  {
    pattern: /too many.*request|rate.*limit/i,
    message: 'Too many attempts. Please try again in a few minutes.',
  },
  {
    pattern: /session.*expir|token.*expir/i,
    message: 'Your session has expired. Please sign in again.',
  },
  {
    pattern: /network|failed to fetch|connection/i,
    message: 'Connection failed. Please check your internet connection and try again.',
  },
]);

// ─── Public helper ────────────────────────────────────────────────

/**
 * Maps any Supabase Auth error to a user-friendly string.
 *
 * Resolution order:
 *   1. Known `error.code`          (GoTrue / Supabase Auth codes)
 *   2. Known `error.status`        (HTTP status fallback)
 *   3. Regex match on raw message  (pattern fallback)
 *   4. Raw `error.message`         (cleaned & capitalised)
 *   5. Generic fallback string
 *
 * The `ServiceResponse.code` field from signIn() / signOut() is the
 * raw Supabase code — pass it to AUTH_ERROR_CODES[code] in a login
 * screen if you want to branch on a specific condition (e.g. show a
 * "Resend confirmation email" button when code === 'email_not_confirmed').
 *
 * @param {unknown} err – a Supabase AuthError, plain Error, string, or null
 * @returns {string}    A sentence ready to display in a UI.
 *
 * @example
 * const { data, error } = await supabase.auth.signInWithPassword({ email, password });
 * if (error) {
 *   showFieldError(getAuthErrorMessage(error));
 * }
 */
export function getAuthErrorMessage(err) {
  if (!err) return 'An unexpected error occurred. Please try again.';

  // 1. Code-based lookup (most specific)
  const code = typeof err === 'object'
    ? (err.code ?? err.error ?? null)
    : null;
  if (code && AUTH_ERROR_CODES[code]) return AUTH_ERROR_CODES[code];

  // 2. HTTP status-based fallback
  const status = typeof err === 'object' ? (err.status ?? null) : null;
  if (status && AUTH_STATUS_MESSAGES[status]) return AUTH_STATUS_MESSAGES[status];

  // 3. Pattern match on raw message
  const rawMessage = typeof err === 'string'
    ? err
    : (typeof err === 'object'
      ? (err.message ?? err.error_description ?? '')
      : '');

  if (rawMessage) {
    for (const { pattern, message } of AUTH_MESSAGE_PATTERNS) {
      if (pattern.test(rawMessage)) return message;
    }
    // 4. Return cleaned raw message
    const trimmed = rawMessage.trim();
    return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
  }

  // 5. Generic fallback
  return 'An unexpected error occurred. Please try again.';
}
