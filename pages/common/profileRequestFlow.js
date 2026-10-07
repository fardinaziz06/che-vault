/**
 * pages/common/profileRequestFlow.js
 * ─────────────────────────────────────────────────────────────────
 * The "Create Your Student Profile" / "Edit & Resubmit" flow, shared
 * by pages/students/StudentsPage.js and pages/account/AccountPage.js
 * (pre-launch fix #3b — Student-Submitted Profile Onboarding).
 *
 * WHY THIS EXISTS AS ITS OWN MODULE. The flow is page-level work, not
 * component work: it fetches batches, uploads a file to Storage, calls
 * an RPC, and owns the rollback if the RPC fails — exactly the
 * "the page uploads, writes the row, and owns rollback; the dialog only
 * stages" split pages/admin/AdminStudentsPage.js and
 * pages/admin/AdminTeachersPage.js already use, and exactly the reason
 * components/students/StudentProfileRequestDialog.js imports no
 * service. But unlike those admin flows it runs from TWO pages, and
 * this phase's own §12 requires the two to never disagree. Copying
 * ~50 lines of upload/rollback/toast logic into both would be two
 * places for that to drift, so it lives here once and both pages call
 * it. pages/common/ is where cross-page page-level code already lives
 * (BasePage.js).
 *
 * ORDER OF OPERATIONS, and why:
 *   1. upload the staged photo (if any) — into the caller's own
 *      auth.uid() folder in the existing `student-avatars` bucket, via
 *      the existing storage.service.js#uploadStudentAvatar(). No new
 *      bucket, no new policy: 018's student_avatars_bucket_insert_own
 *      already permits any signed-in user to write there, claimed or
 *      not, which is precisely what an unclaimed applicant needs. The
 *      RPC in step 2 independently re-checks that the resulting path
 *      is in that folder, so nothing here is load-bearing for security
 *      — a tampered client gets an error from Postgres, not a stored
 *      path pointing at someone else's photo.
 *   2. submit the request with that path — the photo is attached to
 *      the REQUEST, not to any students row; it only becomes an
 *      official avatar if an admin approves (021, Section 5).
 *   3. if the submit fails, delete what step 1 just uploaded, so a
 *      failed submission never leaves an orphaned Storage object.
 *   4. if the submit succeeds and it replaced a photo from an earlier
 *      (rejected) request, best-effort delete that older object —
 *      non-fatal, since the request row is already correct and the
 *      worst case is one unreferenced file (same reasoning
 *      AdminSettingsPage.js's own Branding cleanup uses).
 * ─────────────────────────────────────────────────────────────────
 */

import { createStudentProfileRequestDialog } from '../../components/students/StudentProfileRequestDialog.js';
import { ensureAppShellChrome } from '../../components/common/AppShellChrome.js';
import {
  getBatches,
  submitStudentProfileRequest,
  uploadStudentAvatar,
  deleteFile,
  STUDENT_AVATARS_BUCKET,
} from '../../services/index.js';
import { logger } from '../../utils/logger.js';

/**
 * Opens the profile-request dialog, pre-filled from `request` when the
 * student is resubmitting after a rejection, and runs the whole
 * submission through on confirm.
 *
 * @param {{
 *   email?: string,
 *   request?: object|null,   // the student's own latest claim_requests_with_context row, when resubmitting
 *   onSubmitted?: () => (void|Promise<void>), // called after a successful submission, so the page can refresh its state
 * }} options
 * @returns {Promise<void>} resolves once the dialog has been opened
 *   (not when it closes) — the dialog owns its own lifecycle from
 *   there, same as every other dialog in this codebase.
 */
export async function openProfileRequestDialog({ email = '', request = null, onSubmitted } = {}) {
  const chrome = ensureAppShellChrome();

  // Active batches only — a student must never be able to file
  // themselves into a batch the department has deactivated. The admin
  // dialogs deliberately do the opposite (activeOnly: false) for the
  // reasons students.service.js's own header documents; this is the
  // public-facing side of that same default.
  const batchesResult = await getBatches({ activeOnly: true });
  if (!batchesResult.success) {
    logger.warn('[profileRequestFlow] Failed to load batches:', batchesResult.error);
    chrome.notify("Couldn't load the batch list — please try again.", { type: 'error' });
    return;
  }
  if (!batchesResult.data.length) {
    chrome.notify('No batches are available yet. Please contact an administrator.', { type: 'error' });
    return;
  }

  // Resubmission pre-fill: whatever they submitted last time, so a
  // declined request is corrected rather than retyped (this phase's
  // own §7 — "provide 'Edit and Resubmit' where appropriate").
  const isResubmission = Boolean(request && request.status === 'rejected');
  const initialValues = request
    ? {
        full_name: request.display_full_name || '',
        student_roll: request.display_student_roll || '',
        batch_id: request.submitted_batch_id || '',
        department: request.display_department || '',
        avatar_url: request.submitted_avatar_url || null,
        avatar_path: request.submitted_avatar_path || null,
        // 023_student_request_nickname_bio.sql — same
        // display_X-preferred-over-submitted_X treatment as department
        // immediately above (see claim_requests_with_context's own
        // header for why display_* exists).
        nickname: request.display_nickname || '',
        bio: request.display_bio || '',
      }
    : {};

  document.body.appendChild(createStudentProfileRequestDialog({
    batches: batchesResult.data,
    email,
    initialValues,
    isResubmission,
    onSubmit: async (values) => {
      // ── 1. Upload the staged photo, if there is one ──
      let uploadedPath = null;
      if (values.photo?.mode === 'new') {
        const uploadResult = await uploadStudentAvatar(values.photo.file);
        if (!uploadResult.success || !uploadResult.data) {
          logger.warn('[profileRequestFlow] Photo upload failed:', uploadResult.error);
          chrome.notify(
            `Couldn't upload the photo: ${uploadResult.error || 'please try again.'}`,
            { type: 'error' }
          );
          return false; // keep the dialog open — nothing was submitted
        }
        uploadedPath = uploadResult.data.path;
      }

      const avatarPath = values.photo?.mode === 'removed'
        ? null
        : (uploadedPath ?? values.previousAvatarPath ?? null);

      // ── 2. Submit the request ──
      // No email field: submit_student_profile_request() derives it
      // from the caller's authenticated identity, since it is what an
      // admin verifies the applicant against. `values.email` exists
      // only to render the read-only Account Email row in the form.
      const result = await submitStudentProfileRequest({
        full_name: values.full_name,
        student_roll: values.student_roll,
        batch_id: values.batch_id,
        department: values.department,
        avatar_path: avatarPath,
        // 023_student_request_nickname_bio.sql
        nickname: values.nickname,
        bio: values.bio,
      });

      if (!result.success) {
        // ── 3. Roll back only what THIS attempt uploaded ──
        if (uploadedPath) {
          const rollback = await deleteFile(STUDENT_AVATARS_BUCKET, uploadedPath);
          if (!rollback.success) {
            logger.error('[profileRequestFlow] Rollback of the uploaded photo ALSO failed — may need manual cleanup in the "student-avatars" bucket.');
          }
        }
        logger.warn('[profileRequestFlow] Profile request failed:', result.error);
        chrome.notify(
          result.error || "Couldn't submit your profile. Please try again.",
          { type: 'error' }
        );
        return false; // keep the dialog open so they can retry
      }

      // ── 4. Best-effort cleanup of the photo this one replaced ──
      if (values.previousAvatarPath && values.previousAvatarPath !== avatarPath) {
        const cleanup = await deleteFile(STUDENT_AVATARS_BUCKET, values.previousAvatarPath);
        if (!cleanup.success) {
          logger.warn(`[profileRequestFlow] Could not clean up the replaced photo "${values.previousAvatarPath}" (non-fatal):`, cleanup.error);
        }
      }

      logger.info('[profileRequestFlow] Student profile request submitted.');
      chrome.notify('Profile submitted — an administrator will review it shortly.', { type: 'success' });

      await onSubmitted?.();
    },
  }));
}

export default openProfileRequestDialog;
