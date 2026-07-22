-- Minimal stand-in for the parts of Supabase's built-in `auth` schema
-- that our migrations reference, so they can be exercised against a
-- real local Postgres for testing only. Not part of the app / not a
-- migration to run against a real Supabase project (which already
-- has the real versions of all of this).

CREATE SCHEMA IF NOT EXISTS auth;

CREATE TABLE IF NOT EXISTS auth.users (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email               TEXT,
  raw_user_meta_data  JSONB DEFAULT '{}'::jsonb,
  raw_app_meta_data   JSONB DEFAULT '{}'::jsonb,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Faithful simplification of the real auth.uid()/auth.jwt(), which
-- read the PostgREST-set `request.jwt.claims` GUC.
CREATE OR REPLACE FUNCTION auth.jwt() RETURNS JSONB
LANGUAGE sql STABLE AS $$
  SELECT NULLIF(current_setting('request.jwt.claims', true), '')::jsonb;
$$;

CREATE OR REPLACE FUNCTION auth.uid() RETURNS UUID
LANGUAGE sql STABLE AS $$
  SELECT (auth.jwt() ->> 'sub')::uuid;
$$;

GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;
GRANT SELECT ON auth.users TO anon, authenticated, service_role;
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

-- Real Supabase projects grant broad table-level privileges to anon /
-- authenticated by default and rely on RLS as the actual gate, not
-- GRANT. ALTER DEFAULT PRIVILEGES here means tables created *after*
-- this stub runs (i.e. by the real migrations, run next) get the same
-- treatment automatically.
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO anon, authenticated, service_role;
