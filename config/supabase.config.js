/**
 * config/supabase.config.js
 * ─────────────────────────────────────────────────────────────────
 * Supabase project credentials and auth configuration.
 *
 * HOW TO SET YOUR CREDENTIALS
 * ────────────────────────────
 * Option A — Direct assignment (quick local dev, never commit):
 *   Replace the empty strings below with your real project values.
 *   Find them at: Supabase Dashboard → Project Settings → API
 *
 * Option B — Build-time injection (recommended for any real deploy):
 *   Add a pre-build script that reads env vars and writes them into
 *   config/supabase.config.js (or a <meta> tag in index.html).
 *
 * SECURITY REMINDER
 * ─────────────────
 * • NEVER commit a real SUPABASE_ANON_KEY for a project with
 *   sensitive data.
 * • NEVER put a service-role key in frontend code at all —
 *   service-role keys bypass Row Level Security.
 * • The anon key is intentionally public-facing; it is safe to
 *   include in client code when RLS is configured correctly.
 * ─────────────────────────────────────────────────────────────────
 */

// ─── Project credentials ──────────────────────────────────────────

export const SUPABASE_URL      = '';  // e.g. 'https://xyzxyz.supabase.co'
export const SUPABASE_ANON_KEY = '';  // your project's anon/public key

/**
 * Returns true only when both credentials are present.
 * Every service uses this guard before attempting a Supabase call.
 */
export function isSupabaseConfigured() {
  return Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
}

// ─── Auth redirect URLs ───────────────────────────────────────────

/**
 * URL paths used by Supabase Auth email flows.
 *
 * REQUIRED SETUP: register the fully-qualified versions of these paths
 * in the Supabase Dashboard under:
 *   Authentication → URL Configuration → Redirect URLs
 *
 * For local development, add:
 *   http://localhost:5500/reset-password
 *   http://127.0.0.1:5500/reset-password
 *
 * For production, add your deployed domain:
 *   https://your-production-domain.com/reset-password
 */
export const AUTH_REDIRECT_URLS = Object.freeze({
  /** Path to redirect to after a password-reset link is clicked. */
  RESET_PASSWORD: '/reset-password',
});

/**
 * Origins that are allowed as redirect targets.
 * Add your production URL here when deploying.
 * Also register each of these in Supabase Dashboard → Auth → URL Config.
 */
export const AUTH_ALLOWED_ORIGINS = Object.freeze([
  'http://localhost:5500',
  'http://127.0.0.1:5500',
  // 'https://your-production-domain.com',  ← add when deploying
]);

// ─── Storage buckets ──────────────────────────────────────────────

/**
 * Storage bucket names — centralised here so they're easy to update
 * if you rename a bucket in the Supabase dashboard.
 */
export const STORAGE_BUCKETS = Object.freeze({
  RESOURCES: 'resources',   // PDFs, DOCX, PPTX, ZIP
  IMAGES:    'images',      // cover art, thumbnails, resource previews
});

// ─── Allowed MIME types ───────────────────────────────────────────

/**
 * The allowed MIME types per file category.
 * storageService.upload() validates against these before sending
 * anything to Supabase Storage.
 */
export const ALLOWED_MIME_TYPES = Object.freeze({
  pdf:   ['application/pdf'],
  docx:  ['application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
  pptx:  ['application/vnd.openxmlformats-officedocument.presentationml.presentation'],
  zip:   ['application/zip', 'application/x-zip-compressed'],
  image: ['image/jpeg', 'image/png', 'image/webp', 'image/gif'],
});

/** Max upload size in bytes (25 MB). Matches APP_CONFIG.maxUploadSizeMB */
export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
