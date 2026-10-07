/**
 * services/core/apiClient.js
 * ─────────────────────────────────────────────────────────────────
 * Shared building blocks used by every service module:
 *
 *   • ServiceResponse  — the standardised return shape for every
 *                        mutating service call (create / update /
 *                        delete / upload / sign-in).
 *
 *   • serviceCall()    — wraps any async Supabase call, catches
 *                        errors, and always returns a ServiceResponse.
 *
 *   • handleSupabaseError() — normalises Supabase errors into a
 *                        human-readable message.
 *
 *   • requireClient()  — asserts the client is available; throws a
 *                        descriptive error if not, so callers never
 *                        get a silent null-ref crash.
 *
 *   • notConfigured()  — returns a consistent "not connected" response
 *                        for read operations when Supabase is unconfigured.
 *
 *   • paginationRange()— converts (page, pageSize) into the from/to
 *                        numbers that Supabase's .range() expects.
 *
 * ─────────────────────────────────────────────────────────────────
 */

import { logger } from '../../utils/logger.js';

// ─── ServiceResponse ────────────────────────────────────────────

/**
 * The standard return shape for every mutating service operation.
 *
 * @typedef {Object} ServiceResponse
 * @property {boolean}      success  – true only when the operation completed with no error
 * @property {any|null}     data     – the returned row(s) or file URL; null on failure
 * @property {string|null}  error    – human-readable error message; null on success
 * @property {string|null}  code     – Supabase/Postgres error code if available
 */

/**
 * Build a successful ServiceResponse.
 * @param {any} [data=null]
 * @returns {ServiceResponse}
 */
export function ok(data = null) {
  return { success: true, data, error: null, code: null };
}

/**
 * Build a failed ServiceResponse.
 * @param {string} message
 * @param {string|null} [code=null]
 * @returns {ServiceResponse}
 */
export function fail(message, code = null) {
  return { success: false, data: null, error: message, code };
}

// ─── Error normalisation ─────────────────────────────────────────

/**
 * Converts a Supabase error object (or any unknown thrown value) into
 * a clean { message, code } pair.
 *
 * Supabase errors can arrive as:
 *   • { message, code }      (JS client v2 API errors)
 *   • { message, details, hint, code }  (PostgREST / Postgres errors)
 *   • plain Error instances
 *   • strings
 *
 * @param {unknown} err
 * @returns {{ message: string, code: string|null }}
 */
export function normaliseError(err) {
  if (!err) return { message: 'An unknown error occurred.', code: null };

  if (typeof err === 'string') return { message: err, code: null };

  if (err instanceof Error) {
    return { message: err.message || 'Unexpected error.', code: null };
  }

  // Supabase error-like object
  if (typeof err === 'object') {
    const message =
      err.message ||
      err.error_description ||
      err.msg ||
      'An unexpected error occurred.';
    const code = err.code || err.status?.toString() || null;
    return { message, code };
  }

  return { message: String(err), code: null };
}

// ─── serviceCall ─────────────────────────────────────────────────

/**
 * Wraps any async Supabase query and always returns a ServiceResponse.
 * Handles the { data, error } destructuring pattern that every
 * Supabase query returns, plus catches any thrown exceptions.
 *
 * @template T
 * @param {() => Promise<{ data: T|null, error: unknown }>} fn
 * @param {string} [callSite] – e.g. 'auth.service.signIn' (for logs)
 * @returns {Promise<ServiceResponse>}
 *
 * @example
 * return serviceCall(
 *   () => client.from('resources').select('*').eq('id', id).single(),
 *   'vault.service.getResourceById'
 * );
 */
export async function serviceCall(fn, callSite = 'service') {
  try {
    const { data, error } = await fn();
    if (error) {
      const { message, code } = normaliseError(error);
      logger.warn(`[${callSite}] Supabase error:`, message, code ?? '');
      return fail(message, code);
    }
    return ok(data);
  } catch (thrown) {
    const { message, code } = normaliseError(thrown);
    logger.error(`[${callSite}] Unexpected exception:`, message);
    return fail(message, code);
  }
}

// ─── requireClient ───────────────────────────────────────────────

/**
 * Throws a descriptive error if client is null (i.e. Supabase is
 * not configured). Use at the top of any service function that
 * needs the client.
 *
 * @param {import('@supabase/supabase-js').SupabaseClient|null} client
 * @param {string} callSite
 * @throws {Error}
 */
export function requireClient(client, callSite) {
  if (!client) {
    throw new Error(
      `[${callSite}] Supabase client is not available. ` +
      'Configure SUPABASE_URL and SUPABASE_ANON_KEY in config/supabase.config.js.'
    );
  }
}

// ─── notConfigured ───────────────────────────────────────────────

/**
 * Standard response for read operations when Supabase is not configured.
 * Returns an empty-but-valid result so callers can render a "nothing here"
 * state rather than crash.
 *
 * @param {string} callSite
 * @param {any} [emptyValue=[]] – the empty value appropriate for the caller ([] or null)
 * @returns {ServiceResponse}
 */
export function notConfigured(callSite, emptyValue = []) {
  logger.warn(
    `[${callSite}] Supabase is not configured — returning empty result. ` +
    'This is expected during development before credentials are added.'
  );
  return ok(emptyValue);
}

// ─── paginationRange ─────────────────────────────────────────────

/**
 * Converts 1-based page + pageSize into the from/to integers that
 * Supabase's .range(from, to) expects (both inclusive).
 *
 * @param {number} page      – 1-based page number
 * @param {number} pageSize  – items per page
 * @returns {{ from: number, to: number }}
 *
 * @example
 * const { from, to } = paginationRange(2, 20);
 * // from = 20, to = 39
 * client.from('table').select('*').range(from, to);
 */
export function paginationRange(page, pageSize) {
  const from = (page - 1) * pageSize;
  const to   = page * pageSize - 1;
  return { from, to };
}

// ─── Legacy compatibility ─────────────────────────────────────────
// Phase 3.1 imported notImplemented from this file; keep the export
// so no existing code breaks, but it now delegates to notConfigured.

/**
 * @deprecated Use notConfigured() instead. Kept for Phase 3.1 compatibility.
 */
export function notImplemented(callSite) {
  logger.warn(
    `[${callSite}] is not implemented yet — returning a placeholder result. ` +
    'Wire up Supabase credentials in config/supabase.config.js to enable live data.'
  );
}

/** @deprecated Use fail() / ok() instead. Kept for Phase 3.1 compatibility. */
export class ServiceUnavailableError extends Error {
  constructor(serviceName) {
    super(`${serviceName} is not connected to a backend yet.`);
    this.name = 'ServiceUnavailableError';
    this.serviceName = serviceName;
  }
}
