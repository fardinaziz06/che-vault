-- =============================================================
-- Migration: 007_profiles_and_role_sync.sql
-- ChE Vault — User Profiles & Role Synchronization
-- =============================================================
-- Milestone 3.2 (Supabase Auth Integration). Formalizes the
-- `profiles` table that services/user.service.js was already written
-- against (see that file's header comment) but that no migration had
-- created yet, and closes the loop that same comment left open:
-- "Keep the two [profiles.role and app_metadata.role] in sync via
-- your own Supabase trigger/function when you wire this up for
-- real." This migration is that trigger.
--
-- Why a role is stored in two places at all:
--   • profiles.role — the editable, queryable copy. An admin manages
--     this the same way as any other column, through the ordinary
--     PostgREST API (services/user.service.js#setUserRole()), and
--     it's readable in a future admin "User Management" screen
--     without decoding a JWT.
--   • auth.users.raw_app_meta_data ->> 'role' — the TRUSTED copy.
--     Every RLS policy in this project (is_admin() / is_super_admin(),
--     migrations 003 & 006) and the client-side guard
--     (services/permissions.service.js#getUserRole(),
--     layouts/AdminLayout.js) reads ONLY this value, because it
--     travels inside the signed JWT — a user can never write their
--     own app_metadata directly (that requires either the
--     service-role key or a SECURITY DEFINER database function,
--     never the anon/authenticated API surface). profiles.role, by
--     contrast, sits behind ordinary RLS and would be self-editable
--     if Section 3 below did not exist.
--
-- This migration does NOT change is_admin() / is_super_admin() or any
-- existing table (academic_years / semesters / subjects / categories
-- / resources / storage). It only:
--   1. Creates the `profiles` table.
--   2. Creates handle_new_user() — auto-inserts a profiles row (and
--      seeds app_metadata.role = 'student') for every new signup.
--   3. Creates protect_profile_role() — a BEFORE UPDATE guard that
--      silently discards any attempt by a non-admin to change their
--      OWN role through a direct profiles update.
--   4. Creates sync_role_to_app_metadata() — mirrors profiles.role
--      into auth.users.raw_app_meta_data whenever an admin changes
--      it, so the trusted JWT copy never drifts from the editable
--      table copy.
--   5. Row Level Security on profiles.
--
-- Run order: after 003_academic_structure.sql (is_admin() and
-- set_updated_at() must already exist). Independent of
-- 004/005/006. Safe to re-run — every statement below is idempotent.
-- =============================================================


-- ─── 1. profiles table ────────────────────────────────────────────
-- Schema matches services/user.service.js's documented shape exactly
-- (that file was written against this schema before it existed).

CREATE TABLE IF NOT EXISTS profiles (
  id           UUID        PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name TEXT,
  role         TEXT        NOT NULL DEFAULT 'student'
                            CHECK (role IN ('student', 'admin', 'super_admin')),
  avatar_url   TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

COMMENT ON TABLE  profiles IS
  'App-side profile data for each auth.users row — display name, role, '
  'avatar. See services/user.service.js.';
COMMENT ON COLUMN profiles.id IS
  'Same UUID as auth.users.id — a profiles row IS the user, 1:1, never '
  'created directly by client code (see handle_new_user() in Section 2).';
COMMENT ON COLUMN profiles.role IS
  'Display/app-side copy of the role. NOT the access-control source of '
  'truth — see Section 4 below and config/roles.config.js. Kept in sync '
  'with auth.users.raw_app_meta_data->>''role'' by the trigger in Section 4. '
  'The three values here match config/roles.config.js#ROLE_LIST exactly; '
  'widening this CHECK (e.g. adding ''moderator'', already anticipated by '
  'that config file) is the one line that needs to change when the role '
  'list grows — update both together.';

CREATE INDEX IF NOT EXISTS idx_profiles_role ON profiles(role);

-- Reuses set_updated_at() from 003_academic_structure.sql — not
-- redefined here, same "one trigger function, many tables" pattern
-- migration 006 already follows for is_admin()/is_super_admin().
DO $$ BEGIN
  CREATE TRIGGER trg_profiles_updated_at
    BEFORE UPDATE ON profiles
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();
EXCEPTION WHEN duplicate_object THEN NULL; END $$;


-- ─── 2. handle_new_user() — auto-create profile on signup ─────────
-- Fires once per new auth.users row — i.e. once per sign-up,
-- regardless of whether email confirmation is required (the row is
-- created the moment Supabase Auth inserts the user, not when they
-- confirm). This is what makes services/auth.service.js#signUp()
-- able to promise "you never have to call a separate 'create my
-- profile' endpoint" — there isn't one, by design.
--
-- SECURITY DEFINER: an AFTER INSERT ON auth.users trigger already
-- runs as the privileged role that owns auth.users; this function
-- additionally needs to UPDATE auth.users itself (to seed
-- app_metadata below), which an ordinary authenticated request could
-- never do. SECURITY DEFINER is what makes that safe to do from
-- inside this controlled trigger body instead of exposing it as a
-- callable RPC. SET search_path = public is a standard hardening step
-- for SECURITY DEFINER functions (prevents search_path hijacking).
--
-- Sets BOTH copies of the role at creation time (see Section 4's own
-- comment for why two copies exist) so a brand-new user's very first
-- session already carries app_metadata.role = 'student' explicitly —
-- not strictly required (services/permissions.service.js#getUserRole()
-- already defaults a missing role to Student —
-- config/roles.config.js#DEFAULT_ROLE), but avoids a
-- profiles.role='student' / app_metadata-with-no-role-key-at-all split
-- that would otherwise exist for every user until an admin first
-- touches their row.
--
-- The extra `AND (raw_app_meta_data ->> 'role') IS NULL` guard on the
-- UPDATE means this never clobbers a role a service-role call already
-- set — e.g. an admin pre-creating a privileged account through the
-- Supabase Admin API with app_metadata already attached.

CREATE OR REPLACE FUNCTION handle_new_user()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.profiles (id, display_name, role)
  VALUES (
    NEW.id,
    NEW.raw_user_meta_data ->> 'full_name',
    'student'
  )
  ON CONFLICT (id) DO NOTHING;

  UPDATE auth.users
  SET raw_app_meta_data =
    COALESCE(raw_app_meta_data, '{}'::jsonb) || jsonb_build_object('role', 'student')
  WHERE id = NEW.id
    AND (raw_app_meta_data ->> 'role') IS NULL;

  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION handle_new_user() IS
  'Auto-provisions a profiles row (role=student) for every new auth.users '
  'row and seeds the matching app_metadata.role, so a fresh session is '
  'never missing the profile row services/user.service.js expects.';

DO $$ BEGIN
  CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW EXECUTE FUNCTION handle_new_user();
EXCEPTION WHEN duplicate_object THEN NULL; END $$;


-- ─── 3. protect_profile_role() — block client-side self-promotion ─
-- Without this, the "update own row" policy in Section 5 would let
-- any signed-in user run, straight from the browser:
--   supabase.from('profiles').update({ role: 'admin' }).eq('id', me)
-- This trigger silently reverts role to its previous value whenever
-- the person making the change is not already an admin — "silently
-- reverts" rather than raising an exception, so a legitimate update
-- to display_name/avatar_url bundled in the same call (e.g.
-- services/user.service.js#updateCurrentUserProfile()) never fails
-- outright over an unrelated field it didn't intend to touch.
--
-- Ordinary SECURITY INVOKER (the default — no elevated privilege
-- needed here, unlike Sections 2 and 4): this function only reads
-- is_admin() and conditionally rewrites NEW, it never touches
-- auth.users. Runs BEFORE UPDATE, so by the time Section 5's
-- `WITH CHECK` policy evaluates the row, role has already been reset
-- — the two mechanisms are independent and compose correctly (Postgres
-- evaluates BEFORE ROW triggers before RLS WITH CHECK on the same
-- statement). is_admin() is migration 003's existing helper — not
-- redefined here.

CREATE OR REPLACE FUNCTION protect_profile_role()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.role IS DISTINCT FROM OLD.role AND NOT is_admin() THEN
    NEW.role := OLD.role;
  END IF;
  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION protect_profile_role() IS
  'BEFORE UPDATE guard: a non-admin cannot change profiles.role through '
  'the ordinary update-own-row policy, even though that policy otherwise '
  'lets them edit their own row (display_name, avatar_url).';

DO $$ BEGIN
  CREATE TRIGGER trg_protect_profile_role
    BEFORE UPDATE ON profiles
    FOR EACH ROW EXECUTE FUNCTION protect_profile_role();
EXCEPTION WHEN duplicate_object THEN NULL; END $$;


-- ─── 4. sync_role_to_app_metadata() — profiles.role → JWT ─────────
-- The other half of Section 3: once a change to role IS legitimate
-- (made by an admin — Section 3 already guarantees that is the only
-- way this trigger ever sees role change, since a non-admin's attempt
-- is reverted before this AFTER trigger even fires), mirror it into
-- auth.users.raw_app_meta_data so the next JWT issued to that user
-- carries the new role. SECURITY DEFINER + search_path pinning for
-- the same reason as Section 2 — writing auth.users requires it.
--
-- Practical effect worth knowing: the *current*, already-issued JWT
-- for that user still carries the old role until it next refreshes
-- (autoRefreshToken in services/core/supabaseClient.js) or they next
-- sign in — updating a live row never retroactively rewrites a token
-- already handed out. That's how JWT claims work generally, not
-- something specific to this trigger.

CREATE OR REPLACE FUNCTION sync_role_to_app_metadata()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE auth.users
  SET raw_app_meta_data =
    COALESCE(raw_app_meta_data, '{}'::jsonb) || jsonb_build_object('role', NEW.role)
  WHERE id = NEW.id;
  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION sync_role_to_app_metadata() IS
  'Mirrors profiles.role into auth.users.raw_app_meta_data so the JWT '
  '(the trusted read used everywhere by services/permissions.service.js '
  'and every is_admin()/is_super_admin() RLS policy) reflects an admin''s '
  'role change on that user''s next token refresh or sign-in.';

DO $$ BEGIN
  CREATE TRIGGER trg_sync_role_to_app_metadata
    AFTER UPDATE OF role ON profiles
    FOR EACH ROW
    WHEN (NEW.role IS DISTINCT FROM OLD.role)
    EXECUTE FUNCTION sync_role_to_app_metadata();
EXCEPTION WHEN duplicate_object THEN NULL; END $$;


-- ─── 5. Row Level Security ─────────────────────────────────────────
-- Same is_admin() helper as every other table (migration 003).
--
-- No INSERT policy for anon/authenticated at all — the only path
-- that ever creates a row is handle_new_user() in Section 2, which
-- runs SECURITY DEFINER and therefore bypasses RLS entirely. No
-- DELETE policy either — nothing in this milestone deletes a profile
-- directly; auth.users' ON DELETE CASCADE (Section 1) already removes
-- the row if the account itself is deleted via the Admin API.

ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "profiles_select_own_or_admin" ON profiles;
CREATE POLICY "profiles_select_own_or_admin"
  ON profiles FOR SELECT
  USING (auth.uid() = id OR is_admin());

DROP POLICY IF EXISTS "profiles_update_own" ON profiles;
CREATE POLICY "profiles_update_own"
  ON profiles FOR UPDATE
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "profiles_update_admin" ON profiles;
CREATE POLICY "profiles_update_admin"
  ON profiles FOR UPDATE
  USING (is_admin())
  WITH CHECK (is_admin());


-- ─── 6. Verify (informational — safe to run) ──────────────────────
-- Uncomment to confirm everything landed correctly:
--
-- SELECT column_name, data_type, is_nullable
-- FROM   information_schema.columns
-- WHERE  table_name = 'profiles' ORDER BY ordinal_position;
--
-- SELECT policyname, cmd, qual, with_check
-- FROM   pg_policies
-- WHERE  schemaname = 'public' AND tablename = 'profiles'
-- ORDER  BY policyname;
--
-- SELECT tgname, tgrelid::regclass
-- FROM   pg_trigger
-- WHERE  NOT tgisinternal
--   AND  tgrelid::regclass::text IN ('profiles', 'auth.users');
--
-- -- End-to-end check after a real signup (replace the email):
-- SELECT p.id, p.role AS profile_role,
--        u.raw_app_meta_data ->> 'role' AS jwt_role,
--        u.email
-- FROM   profiles p JOIN auth.users u ON u.id = p.id
-- WHERE  u.email = 'someone@example.com';


-- ─── Rollback (reference only — do NOT run unless reverting) ─────
--
-- DROP TRIGGER IF EXISTS trg_sync_role_to_app_metadata ON profiles;
-- DROP TRIGGER IF EXISTS trg_protect_profile_role       ON profiles;
-- DROP TRIGGER IF EXISTS trg_profiles_updated_at         ON profiles;
-- DROP TRIGGER IF EXISTS on_auth_user_created            ON auth.users;
-- DROP FUNCTION IF EXISTS sync_role_to_app_metadata();
-- DROP FUNCTION IF EXISTS protect_profile_role();
-- DROP FUNCTION IF EXISTS handle_new_user();
-- DROP POLICY IF EXISTS "profiles_update_admin"        ON profiles;
-- DROP POLICY IF EXISTS "profiles_update_own"          ON profiles;
-- DROP POLICY IF EXISTS "profiles_select_own_or_admin" ON profiles;
-- DROP TABLE IF EXISTS profiles;
--   -- ⚠ Only drop the table if you mean to lose every user's display
--   -- name/avatar/role permanently. auth.users itself is untouched by
--   -- this rollback — accounts still exist, just without a profile row
--   -- (handle_new_user() will simply re-create one blank if it's ever
--   -- re-applied and a fresh signup or UPDATE fires it again).
--
-- =============================================================
-- End of migration 007_profiles_and_role_sync.sql
-- =============================================================
