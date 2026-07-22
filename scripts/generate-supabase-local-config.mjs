#!/usr/bin/env node
/**
 * scripts/generate-supabase-local-config.mjs
 * ─────────────────────────────────────────────────────────────────
 * Reads .env (see .env.example) and writes
 * config/supabase.config.local.js — the gitignored file that
 * config/supabase.config.js#resolveSupabaseCredentials() picks up
 * automatically when Option A (the constants directly in that file)
 * is left blank.
 *
 * This is Milestone 3.2's "Option B" from .env.example / the header
 * comment of config/supabase.config.js: a small pre-start step that
 * turns real .env values into something the browser can actually
 * read, without adding a bundler to a project that deliberately has
 * none (plain HTML + native ESM, served as-is).
 *
 * Usage:
 *   cp .env.example .env      # once, then fill in your real values
 *   npm run generate:env
 *
 * Also runs automatically before `npm start` (see package.json's
 * "prestart" script) so a filled-in .env "just works" on next run.
 * Safe to run with no .env present — it logs a friendly notice and
 * exits 0 rather than failing the npm start it may be chained to;
 * the app already runs fine unconfigured (every service already
 * guards on isSupabaseConfigured()/resolveSupabaseCredentials()).
 *
 * No dependencies (no `dotenv` package) — the parser below only
 * needs to handle this project's own .env.example shape: simple
 * KEY=value lines, optional quotes, # comments, blank lines.
 * ─────────────────────────────────────────────────────────────────
 */

import { readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const ENV_PATH = path.join(ROOT, '.env');
const OUTPUT_PATH = path.join(ROOT, 'config', 'supabase.config.local.js');

const REQUIRED_KEYS = ['SUPABASE_URL', 'SUPABASE_ANON_KEY'];

/** Minimal .env parser — good enough for this project's flat KEY=value shape. */
function parseEnv(text) {
  const values = {};
  for (const rawLine of text.split('\n')) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;

    const eq = line.indexOf('=');
    if (eq === -1) continue;

    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();

    // Strip a single matching pair of surrounding quotes, if present.
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    values[key] = value;
  }
  return values;
}

function isPlaceholder(value) {
  return !value || value.startsWith('your-') || value.includes('your-project-id');
}

async function main() {
  if (!existsSync(ENV_PATH)) {
    console.log(
      '[generate:env] No .env file found — skipping.\n' +
      '  This is fine for now: the app already runs with Supabase\n' +
      '  features disabled until it is configured. To enable them,\n' +
      '  copy .env.example to .env, fill in your project values, then\n' +
      '  run `npm run generate:env` again.'
    );
    return;
  }

  const envText = await readFile(ENV_PATH, 'utf8');
  const values = parseEnv(envText);

  const missingOrPlaceholder = REQUIRED_KEYS.filter((key) => isPlaceholder(values[key]));
  if (missingOrPlaceholder.length > 0) {
    console.log(
      `[generate:env] .env is missing real values for: ${missingOrPlaceholder.join(', ')}.\n` +
      '  Find them at: Supabase Dashboard → Project Settings → API.\n' +
      '  Skipping generation until both are filled in.'
    );
    return;
  }

  const fileContents =
`/**
 * config/supabase.config.local.js
 * GENERATED FILE — do not edit by hand, do not commit (see .gitignore).
 * Produced by \`npm run generate:env\` from your local .env — re-run
 * that command any time .env changes.
 *
 * Picked up automatically by
 * config/supabase.config.js#resolveSupabaseCredentials().
 */

export const SUPABASE_URL = ${JSON.stringify(values.SUPABASE_URL)};
export const SUPABASE_ANON_KEY = ${JSON.stringify(values.SUPABASE_ANON_KEY)};
`;

  await writeFile(OUTPUT_PATH, fileContents, 'utf8');
  console.log(`[generate:env] Wrote ${path.relative(ROOT, OUTPUT_PATH)} from .env.`);
}

main().catch((err) => {
  // Non-fatal by design — see the file header. A broken generator
  // script should never be the reason `npm start` fails.
  console.warn('[generate:env] Skipped due to an unexpected error:', err.message);
});
