-- =============================================================
-- Migration: 018_student_and_teacher_photo_uploads.sql
-- ChE Vault — FINAL PRE-LAUNCH FIX: Student + Teacher Photo Uploads
-- =============================================================
-- Replaces manual URL-pasting with real Supabase Storage uploads in
-- two places:
--
--   1. The Account page's claimed-profile section — a signed-in
--      student can now upload/replace/remove their OWN claimed
--      students row's photo, without an admin's help and without
--      pasting a URL.
--   2. Admin → Teachers (components/dashboard/TeacherFormDialog.js) —
--      an admin uploads a teacher's photo from their computer instead
--      of pasting an external image URL.
--
-- Additive only. Does NOT touch academic_years / semesters / subjects
-- / categories / resources / gallery_memories / gallery_media /
-- app_settings, does not redefine is_admin() / is_super_admin() /
-- set_updated_at() (003/006/007 — reused exactly as every migration
-- since already does), and does not remove or loosen any existing
-- policy — students_update_admin (013) and department_teachers_
-- update_admin (017) are untouched; admins keep exactly the
-- permissions they already had.
--
-- ─── Why two new nullable columns instead of reusing avatar_url/photo_url ───
-- students.avatar_url and department_teachers.photo_url already exist
-- and hold plain admin-pasted external URLs (013, 017) — content this
-- app doesn't own and must never try to delete from Storage. Mixing
-- "a path we uploaded and can safely delete" with "an arbitrary
-- external URL we must never touch" in one column would make every
-- future delete/replace ambiguous. avatar_path / photo_path (below)
-- are a SEPARATE nullable column each, holding only paths this app
-- itself uploaded into the two new buckets below — the exact "table
-- stores the path, the service resolves the public URL on read, NULL
-- means no upload yet" split already used by app_settings.logo_path/
-- banner_path (016) and resources.storage_path (005). The legacy
-- avatar_url/photo_url columns are untouched and still readable —
-- any row an admin already populated by pasting a URL keeps working;
-- see services/students.service.js / services/teachers.service.js for
-- the read-side "avatar_path wins if set, otherwise fall back to the
-- legacy URL" precedence this migration's two new columns are built
-- to support. Neither legacy column is deprecated or dropped.
--
-- ─── Why a SECURITY DEFINER RPC for the student's own avatar, not a new RLS policy ───
-- students_update_admin (013) is still the only UPDATE policy on
-- `students` — this migration adds none, for exactly the reason
-- 014_student_profile_claiming.sql already gives for claiming itself:
-- "a non-admin may write to a row that isn't theirs to edit in
-- general" is narrow and row-specific enough that it does not belong
-- in a general students UPDATE policy. update_own_student_avatar()
-- below is that same shape again — SECURITY DEFINER, guarded by an
-- internal auth.uid() check, touching exactly one column
-- (avatar_path) on exactly one row (the caller's own claimed row) —
-- deliberately not a second, broader self-service policy. Admin
-- writes to a teacher's photo_path need no such function:
-- department_teachers has no self-service concept at all (only
-- admins manage the Teacher Directory, unchanged by this phase), so
-- updateTeacher() simply writes photo_path through the existing
-- department_teachers_update_admin policy (017) like any other field.
--
-- Prerequisites: 006_storage_architecture.sql (storage_full_access_
-- super_admin — already covers any bucket the moment its row exists,
-- same precedent 015/016 rely on), 013_batch_and_student_directory.sql
-- (students, claimed_profile_id), 014_student_profile_claiming.sql
-- (the claim_student_profile() RPC this migration's own RPC mirrors),
-- 017_department_teachers.sql (department_teachers). Independent of
-- 015/016.
--
-- Run order: after 017_department_teachers.sql. Safe to re-run —
-- every statement below is idempotent.
-- =============================================================


-- ─── 1. students.avatar_path ──────────────────────────────────────

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'students' AND column_name = 'avatar_path'
  ) THEN
    ALTER TABLE students ADD COLUMN avatar_path TEXT;
  END IF;
END;
$$;

COMMENT ON COLUMN students.avatar_path IS
  'Path of this student''s self-uploaded photo inside the ''student-avatars'' '
  'Storage bucket (Section 4 below), or NULL if they have not uploaded one. '
  'Set only via update_own_student_avatar() (Section 3) — never written '
  'directly by admin CRUD (services/students.service.js''s '
  'STUDENT_WRITABLE_FIELDS does not include it). Takes precedence over the '
  'legacy avatar_url (013, a plain admin-pasted external URL) when reading '
  'a student''s photo — see this migration''s header for why both columns '
  'exist side by side.';


-- ─── 2. department_teachers.photo_path ────────────────────────────

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'department_teachers' AND column_name = 'photo_path'
  ) THEN
    ALTER TABLE department_teachers ADD COLUMN photo_path TEXT;
  END IF;
END;
$$;

COMMENT ON COLUMN department_teachers.photo_path IS
  'Path of this teacher''s photo inside the ''teacher-photos'' Storage '
  'bucket (Section 4 below), or NULL if none has been uploaded. Written by '
  'Admin/Super Admin through the existing department_teachers_update_admin '
  '/ _insert_admin policies (017), the same as every other column on this '
  'table — no new RPC or policy needed (see this migration''s header).  '
  'Takes precedence over the legacy photo_url (017, a plain admin-pasted '
  'external URL) when reading a teacher''s photo.';


-- ─── 3. update_own_student_avatar() ───────────────────────────────
-- Lets the signed-in caller set (or, with NULL, clear) the
-- avatar_path on their OWN claimed students row. See this migration's
-- header for why this is a SECURITY DEFINER function rather than a
-- self-service RLS policy — deliberately mirrors claim_student_
-- profile()'s (014) shape: same LANGUAGE/SECURITY/search_path,  same
-- "not signed in" guard, same RETURNS students so the caller
-- (services/students.service.js#updateMyStudentAvatar()) gets the
-- fresh row back without a second round trip.
--
-- p_avatar_path NULL is a first-class, intended input, not an edge
-- case — it's exactly how "Remove Photo" clears the column; see
-- pages/account/AccountPage.js's avatar widget.
--
-- Unlike claim_student_profile(), there is no unique-index/race case
-- to guard here: this function only ever touches the row the caller
-- already claims (WHERE claimed_profile_id = v_uid), never a row that
-- might belong to someone else, so no constraint violation is
-- reachable through it.

CREATE OR REPLACE FUNCTION update_own_student_avatar(p_avatar_path TEXT)
RETURNS students
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID;
  v_row students;
BEGIN
  v_uid := auth.uid();

  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'You need to sign in to update your profile picture.' USING ERRCODE = '42501';
  END IF;

  UPDATE students
  SET avatar_path = p_avatar_path
  WHERE claimed_profile_id = v_uid
  RETURNING * INTO v_row;

  IF v_row.id IS NULL THEN
    -- Either the caller hasn't claimed any directory entry yet, or
    -- (ON DELETE SET NULL, 013) their claim was released in between —
    -- both are "no row to update", not a permissions failure.
    RAISE EXCEPTION 'Claim your student profile first, then you can add a photo.' USING ERRCODE = 'P0002';
  END IF;

  RETURN v_row;
END;
$$;

COMMENT ON FUNCTION update_own_student_avatar(TEXT) IS
  'FINAL PRE-LAUNCH FIX — Student Profile Photo Upload. SECURITY DEFINER — '
  'lets the signed-in caller set or clear (NULL) avatar_path on their own '
  'claimed students row, guarded by an internal auth.uid() check rather '
  'than a students RLS policy, mirroring claim_student_profile() (014). '
  'Called from services/students.service.js#updateMyStudentAvatar().';


-- ─── 4. Storage buckets: student-avatars, teacher-photos ──────────
-- Two new buckets, same "public = TRUE, own actually-provisioned bucket
-- rather than reusing the never-provisioned 'images' bucket reference"
-- precedent 015/016 already set (see 016's own header for the detail —
-- repeated here rather than re-explained). Public = TRUE matches every
-- other bucket in this project: a student directory photo / teacher
-- photo is meant to be visible to every visitor of the public Students
-- / Teachers pages, including anonymous ones.
--
-- 5 MB limit + jpeg/png/webp allow-list on both — same numbers as
-- 'branding' (016) and for the same reason: a single profile/headshot
-- photo is a small raster image, not a document or video. No gif, for
-- the same "doesn't fit this use" reasoning 016 already gives.

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'student-avatars',
  'student-avatars',
  TRUE,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE SET
  public              = EXCLUDED.public,
  file_size_limit     = EXCLUDED.file_size_limit,
  allowed_mime_types  = EXCLUDED.allowed_mime_types;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'teacher-photos',
  'teacher-photos',
  TRUE,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE SET
  public              = EXCLUDED.public,
  file_size_limit     = EXCLUDED.file_size_limit,
  allowed_mime_types  = EXCLUDED.allowed_mime_types;


-- ─── 5. Row Level Security — storage.objects ──────────────────────
-- RLS on storage.objects is already enabled (006). No new Super Admin
-- policy is added because 006's bucket-agnostic
-- "storage_full_access_super_admin" (no bucket_id condition) already
-- covers both new buckets the moment their bucket row exists, same as
-- every bucket added since (011/015/016).

-- student-avatars: public read; a student may write only inside their
-- own auth.uid() folder (services/core/storagePaths.js's caller —
-- services/storage.service.js#uploadStudentAvatar() — always uploads
-- to `${user.id}/${uniqueFileName}`, matching this policy's own
-- folder check exactly); Admin keeps full bucket access, same
-- "administrators retain their existing management permissions"
-- requirement every other bucket policy set already satisfies.
-- storage.foldername(name) splits the object path into its folder
-- segments (excluding the filename) — [1] is that first segment, the
-- standard Supabase-documented pattern for a per-user-folder bucket.

DROP POLICY IF EXISTS "student_avatars_bucket_select_all" ON storage.objects;
CREATE POLICY "student_avatars_bucket_select_all"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'student-avatars');

DROP POLICY IF EXISTS "student_avatars_bucket_insert_own" ON storage.objects;
CREATE POLICY "student_avatars_bucket_insert_own"
  ON storage.objects FOR INSERT
  WITH CHECK (bucket_id = 'student-avatars' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS "student_avatars_bucket_update_own" ON storage.objects;
CREATE POLICY "student_avatars_bucket_update_own"
  ON storage.objects FOR UPDATE
  USING (bucket_id = 'student-avatars' AND (storage.foldername(name))[1] = auth.uid()::text)
  WITH CHECK (bucket_id = 'student-avatars' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS "student_avatars_bucket_delete_own" ON storage.objects;
CREATE POLICY "student_avatars_bucket_delete_own"
  ON storage.objects FOR DELETE
  USING (bucket_id = 'student-avatars' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS "student_avatars_bucket_insert_admin" ON storage.objects;
CREATE POLICY "student_avatars_bucket_insert_admin"
  ON storage.objects FOR INSERT
  WITH CHECK (bucket_id = 'student-avatars' AND is_admin());

DROP POLICY IF EXISTS "student_avatars_bucket_update_admin" ON storage.objects;
CREATE POLICY "student_avatars_bucket_update_admin"
  ON storage.objects FOR UPDATE
  USING (bucket_id = 'student-avatars' AND is_admin())
  WITH CHECK (bucket_id = 'student-avatars' AND is_admin());

DROP POLICY IF EXISTS "student_avatars_bucket_delete_admin" ON storage.objects;
CREATE POLICY "student_avatars_bucket_delete_admin"
  ON storage.objects FOR DELETE
  USING (bucket_id = 'student-avatars' AND is_admin());

-- teacher-photos: public read, Admin/Super Admin write — no
-- self-service concept here (department_teachers has none), so this
-- is the exact branding_bucket_* shape (016) with the bucket id
-- swapped, nothing else different.

DROP POLICY IF EXISTS "teacher_photos_bucket_select_all" ON storage.objects;
CREATE POLICY "teacher_photos_bucket_select_all"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'teacher-photos');

DROP POLICY IF EXISTS "teacher_photos_bucket_insert_admin" ON storage.objects;
CREATE POLICY "teacher_photos_bucket_insert_admin"
  ON storage.objects FOR INSERT
  WITH CHECK (bucket_id = 'teacher-photos' AND is_admin());

DROP POLICY IF EXISTS "teacher_photos_bucket_update_admin" ON storage.objects;
CREATE POLICY "teacher_photos_bucket_update_admin"
  ON storage.objects FOR UPDATE
  USING (bucket_id = 'teacher-photos' AND is_admin())
  WITH CHECK (bucket_id = 'teacher-photos' AND is_admin());

DROP POLICY IF EXISTS "teacher_photos_bucket_delete_admin" ON storage.objects;
CREATE POLICY "teacher_photos_bucket_delete_admin"
  ON storage.objects FOR DELETE
  USING (bucket_id = 'teacher-photos' AND is_admin());


-- ─── 6. Verify (informational — safe to run) ──────────────────────
--
-- SELECT column_name, data_type, is_nullable FROM information_schema.columns
-- WHERE table_name IN ('students', 'department_teachers') AND column_name IN ('avatar_path', 'photo_path');
--
-- SELECT proname, prosecdef FROM pg_proc WHERE proname = 'update_own_student_avatar';
-- -- Expect prosecdef = true (SECURITY DEFINER).
--
-- SELECT id, public, file_size_limit, allowed_mime_types
-- FROM   storage.buckets WHERE id IN ('student-avatars', 'teacher-photos');
--
-- SELECT policyname, cmd, qual, with_check
-- FROM   pg_policies
-- WHERE  schemaname = 'storage' AND tablename = 'objects'
--   AND  (policyname LIKE 'student_avatars_%' OR policyname LIKE 'teacher_photos_%')
-- ORDER  BY policyname;
--
-- -- As a signed-in user who has already claimed a student row:
-- -- SELECT update_own_student_avatar('some/path.jpg');
-- -- Expect: the updated row, avatar_path = 'some/path.jpg'.
-- -- SELECT update_own_student_avatar(NULL);
-- -- Expect: the same row again, avatar_path back to NULL.


-- ─── Rollback (reference only — do NOT run unless reverting) ─────
--
-- DROP POLICY IF EXISTS "teacher_photos_bucket_delete_admin" ON storage.objects;
-- DROP POLICY IF EXISTS "teacher_photos_bucket_update_admin" ON storage.objects;
-- DROP POLICY IF EXISTS "teacher_photos_bucket_insert_admin" ON storage.objects;
-- DROP POLICY IF EXISTS "teacher_photos_bucket_select_all"   ON storage.objects;
-- DROP POLICY IF EXISTS "student_avatars_bucket_delete_admin" ON storage.objects;
-- DROP POLICY IF EXISTS "student_avatars_bucket_update_admin" ON storage.objects;
-- DROP POLICY IF EXISTS "student_avatars_bucket_insert_admin" ON storage.objects;
-- DROP POLICY IF EXISTS "student_avatars_bucket_delete_own"   ON storage.objects;
-- DROP POLICY IF EXISTS "student_avatars_bucket_update_own"   ON storage.objects;
-- DROP POLICY IF EXISTS "student_avatars_bucket_insert_own"   ON storage.objects;
-- DROP POLICY IF EXISTS "student_avatars_bucket_select_all"   ON storage.objects;
-- DELETE FROM storage.buckets WHERE id IN ('teacher-photos', 'student-avatars');
--   -- ⚠ Only if also empty of objects, same caveat as 006/015/016.
-- DROP FUNCTION IF EXISTS update_own_student_avatar(TEXT);
-- ALTER TABLE department_teachers DROP COLUMN IF EXISTS photo_path;
-- ALTER TABLE students DROP COLUMN IF EXISTS avatar_path;
--
-- =============================================================
-- End of migration 018_student_and_teacher_photo_uploads.sql
-- =============================================================
