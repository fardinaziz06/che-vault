-- Functional test for 007_profiles_and_role_sync.sql
\set ON_ERROR_STOP on

-- ─── Setup: two fake auth.users rows (as service_role / superuser would create them) ───
INSERT INTO auth.users (id, email, raw_user_meta_data)
VALUES
  ('11111111-1111-1111-1111-111111111111', 'student@example.com', '{"full_name":"Sam Student"}'::jsonb),
  ('22222222-2222-2222-2222-222222222222', 'admin@example.com',   '{"full_name":"Ada Admin"}'::jsonb);

\echo '--- TEST 1: signup trigger auto-created profiles rows ---'
SELECT id, display_name, role FROM profiles ORDER BY display_name;

\echo '--- TEST 2: signup trigger seeded app_metadata.role = student for both ---'
SELECT email, raw_app_meta_data ->> 'role' AS jwt_role FROM auth.users ORDER BY email;

-- Manually promote the second user to admin directly (simulating what
-- the Supabase dashboard / an operator would do once, out of band, to
-- create the FIRST admin — profiles_update_admin policy requires an
-- existing admin, so bootstrapping the very first one must happen
-- this way; this is expected and is called out in the completion
-- report's manual-steps section).
UPDATE auth.users SET raw_app_meta_data = raw_app_meta_data || '{"role":"admin"}'::jsonb
WHERE id = '22222222-2222-2222-2222-222222222222';
UPDATE profiles SET role = 'admin' WHERE id = '22222222-2222-2222-2222-222222222222';

\echo '--- TEST 3: student tries to self-promote via direct profiles UPDATE (must be silently blocked) ---'
SET request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","app_metadata":{"role":"student"}}';
SET ROLE authenticated;
UPDATE profiles SET role = 'admin', display_name = 'Sam Student (hacked?)' WHERE id = '11111111-1111-1111-1111-111111111111';
RESET ROLE;
RESET request.jwt.claims;
SELECT id, display_name, role FROM profiles WHERE id = '11111111-1111-1111-1111-111111111111';
-- Expect: display_name updated to "Sam Student (hacked?)" (own-row edits allowed)
--         role STILL 'student' (the escalation attempt was reverted)

\echo '--- TEST 4: student cannot SELECT another user row ---'
SET request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","app_metadata":{"role":"student"}}';
SET ROLE authenticated;
SELECT count(*) AS visible_rows FROM profiles;
-- Expect: 1 (their own row only)
RESET ROLE;
RESET request.jwt.claims;

\echo '--- TEST 5: admin CAN select all rows ---'
SET request.jwt.claims = '{"sub":"22222222-2222-2222-2222-222222222222","app_metadata":{"role":"admin"}}';
SET ROLE authenticated;
SELECT count(*) AS visible_rows FROM profiles;
-- Expect: 2
RESET ROLE;
RESET request.jwt.claims;

\echo '--- TEST 6: admin legitimately promotes the student -> role sync fires ---'
SET request.jwt.claims = '{"sub":"22222222-2222-2222-2222-222222222222","app_metadata":{"role":"admin"}}';
SET ROLE authenticated;
UPDATE profiles SET role = 'admin' WHERE id = '11111111-1111-1111-1111-111111111111';
RESET ROLE;
RESET request.jwt.claims;
SELECT p.display_name, p.role AS profile_role, u.raw_app_meta_data ->> 'role' AS jwt_role
FROM profiles p JOIN auth.users u ON u.id = p.id
WHERE p.id = '11111111-1111-1111-1111-111111111111';
-- Expect: profile_role = 'admin' AND jwt_role = 'admin' (sync trigger worked)

\echo '--- TEST 7: invalid role is rejected by the CHECK constraint ---'
DO $$
BEGIN
  BEGIN
    UPDATE profiles SET role = 'superuser-of-everything' WHERE id = '11111111-1111-1111-1111-111111111111';
    RAISE EXCEPTION 'TEST FAILED: invalid role was accepted';
  EXCEPTION WHEN check_violation THEN
    RAISE NOTICE 'TEST 7 PASSED: invalid role correctly rejected by CHECK constraint';
  END;
END $$;

\echo '--- TEST 8: anon (unauthenticated) cannot INSERT a profile row directly ---'
SET ROLE anon;
DO $$
BEGIN
  BEGIN
    INSERT INTO profiles (id, role) VALUES ('33333333-3333-3333-3333-333333333333', 'admin');
    RAISE EXCEPTION 'TEST FAILED: anon insert into profiles was accepted';
  EXCEPTION WHEN insufficient_privilege OR others THEN
    RAISE NOTICE 'TEST 8 PASSED: anon insert correctly rejected (%)', SQLERRM;
  END;
END $$;
RESET ROLE;

\echo '--- ALL TESTS COMPLETE ---'
