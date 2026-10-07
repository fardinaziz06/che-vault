/**
 * pages/account/AccountPage.js
 * ─────────────────────────────────────────────────────────────────
 * Controller for the My Account page (`/account`) — Phase 1 (My
 * Account). A signed-in user's own read-only profile: avatar,
 * display name, role, email, and (if available) their account
 * created date, plus sign-out. Not an admin page — extends
 * pages/common/BasePage.js directly, the same way VaultPage.js and
 * SearchPage.js do. layouts/AdminLayout.js is deliberately not used
 * here: that layout composes the Admin Console's sidebar/topbar
 * chrome, which has no place on a personal account page every role
 * (Student included) can open.
 *
 * Auth check: getCurrentUser() (services/auth.service.js) is the
 * same server-validated call layouts/AdminLayout.js's own route
 * guard uses for the same reason — gating something session-
 * sensitive, not just toggling nav UI (see that file's header on why
 * it prefers this over the local-only getSession()). No signed-in
 * user -> redirect to "/login?redirect=<path>", the exact shape
 * AdminLayout.js and services/router.service.js's _canActivate()
 * already redirect with, so pages/auth/LoginPage.js's own
 * resolveRedirectTarget() sends the person back here after signing
 * in. This route has no role restriction (config/routes.config.js's
 * ACCOUNT sets minRole to the lowest tier for every authenticated
 * role — see that file's header for why that's not an omission), so
 * unlike AdminLayout.js there's no second "signed in but not
 * admitted" branch to handle here — the only way in is being signed
 * in at all.
 *
 * Profile data: getCurrentUserProfile() (services/user.service.js)
 * for full_name / avatar_url / role / created_at — the one
 * `profiles` row already keyed to the signed-in user, no new query
 * shape. Email isn't a `profiles` column (see that file's header);
 * it comes from the same `user` object the auth check above already
 * fetched, so this never calls getCurrentUser() twice.
 *
 * Read-only by design (Phase 1 scope) for the account's own profile
 * card above (no editing, no password change, no avatar upload there)
 * — this remains true for that card. The Claimed Student Profile
 * section below is the one exception, added by this FINAL PRE-LAUNCH
 * FIX: see that section's own comment for what it now lets a student
 * do to their own claimed row. Logout reuses services/auth.service.js's
 * existing signOut(), the same call layouts/AdminLayout.js's Topbar
 * already wires up, redirecting Home afterward exactly as that does.
 *
 * Claimed Student Profile section (Sprint 2 Phase 4 — Student Profile
 * Claiming): a second, independent card below the existing one,
 * added by _buildClaimedProfileSection() below. getMyClaimedStudent()
 * (services/students.service.js) is fetched alongside profile above.
 *
 * Pre-launch fix #3b (Student-Submitted Profile Onboarding) changed
 * what that section shows when there is NO claimed profile. It used to
 * be a dead end — a line of prose and a "Find your profile" link
 * pointing at the Student Directory, on the assumption the student
 * would locate their own official row there and claim it. There is no
 * such row to find anymore before approval, so the empty branch now
 * renders components/students/ProfileRequestStatus.js instead: the
 * same four-state panel (create / pending / declined / —) the Students
 * page renders, from the same getMyProfileRequest() row, so the two
 * pages cannot contradict each other (this phase's own §12). Its
 * actions run through pages/common/profileRequestFlow.js, shared with
 * that page for the same reason.
 *
 * The populated branch is untouched: an already-claimed student sees
 * exactly the card they saw before, photo widget included (§14).
 * Reuses .account-card
 * and .account-identity (styles/pages/account.css) as-is for layout,
 * and components/common/Avatar.js with classNames: ['account-avatar']
 * for the claimed student's own avatar, so it picks up
 * .account-avatar's existing rules with no new CSS for the avatar
 * itself — see that stylesheet's own updated header.
 *
 * FINAL PRE-LAUNCH FIX — Student Profile Photo Upload (database/
 * migrations/018_student_and_teacher_photo_uploads.sql): the one
 * piece of this page that IS writable. _buildAvatarUploadWidget()
 * below lets the signed-in student upload/replace/remove the photo on
 * their OWN claimed row — nothing else on this row (name, batch,
 * bio, …) becomes editable here; that stays admin-only, unchanged.
 * "Select → see a preview → click Save" (not upload-on-select) is
 * deliberate — the preview swaps straight into the existing 56px
 * .account-avatar circle itself rather than a separate preview box,
 * so what's shown while deciding is exactly what will be saved.
 * Storage upload (storage.service.js#uploadStudentAvatar(), into the
 * caller's own auth.uid() folder) and the DB write (students.
 * service.js#updateMyStudentAvatar(), a SECURITY DEFINER RPC scoped
 * to the caller's own claimed row — see that function's own doc
 * comment for why no new students RLS policy was needed) both happen
 * inside this widget, with the same "upload, then write, roll back
 * the upload if the write fails; on success, best-effort clean up
 * whatever the write just made obsolete" shape pages/admin/
 * AdminSettingsPage.js's Branding save and pages/admin/
 * AdminTeachersPage.js's photo save already use.
 * ─────────────────────────────────────────────────────────────────
 */

import { BasePage } from '../common/BasePage.js';
import { createElement, removeChildren } from '../../utils/dom.js';
import { isAllowedFileType, isWithinMaxSize } from '../../utils/validators.js';
import {
  getCurrentUser,
  getCurrentUserProfile,
  getMyClaimedStudent,
  getMyProfileRequest,
  updateMyStudentAvatar,
  uploadStudentAvatar,
  deleteFile,
  STUDENT_AVATARS_BUCKET,
  signOut,
} from '../../services/index.js';
import { createProfileRequestStatus } from '../../components/students/ProfileRequestStatus.js';
import { openProfileRequestDialog } from '../common/profileRequestFlow.js';
import { ALLOWED_STUDENT_AVATAR_EXTENSIONS, MAX_STUDENT_AVATAR_FILE_BYTES } from '../../config/storage.config.js';
import { createAvatar } from '../../components/common/Avatar.js';
import { ensureAppShellChrome } from '../../components/common/AppShellChrome.js';
import { ROLE_LABELS } from '../../config/roles.config.js';
import { formatDate } from '../../utils/formatters.js';
import { logger } from '../../utils/logger.js';

const LOGIN_REDIRECT = '/login'; // same constant/value layouts/AdminLayout.js defines for the same purpose
const HOME_REDIRECT = '/'; // logout destination — same as AdminLayout.js's Topbar onLogout

export class AccountPage extends BasePage {
  constructor() {
    super({ title: 'My Account' });
    // Remembered so _openProfileRequest() below can re-mount this page
    // after a successful submission without re-deriving the mount point
    // from the DOM — pages/account/index.html owns that element and
    // hands it to mount(), so this is simply keeping what was given.
    this._container = null;
  }

  async mount(container) {
    this._container = container;
    const user = await getCurrentUser();

    if (!user) {
      // Same redirect shape AdminLayout.js's route guard and
      // router.service.js's _canActivate() already use for "not
      // signed in" — LoginPage.js reads ?redirect= and only ever
      // follows a same-origin, relative path back to it.
      window.location.replace(`${LOGIN_REDIRECT}?redirect=${encodeURIComponent(window.location.pathname)}`);
      return;
    }

    const profileResult = await getCurrentUserProfile();
    if (!profileResult.success) {
      logger.warn('[AccountPage] Failed to load profile:', profileResult.error);
    }

    const claimedStudentResult = await getMyClaimedStudent();
    if (!claimedStudentResult.success) {
      logger.warn('[AccountPage] Failed to load claimed student profile:', claimedStudentResult.error);
    }
    const claimedStudent = claimedStudentResult.success ? claimedStudentResult.data : null;

    // Pre-launch fix #3b — only asked for when there's no claimed
    // profile to show: an approved student's request history has
    // nothing left to tell them, so this is one fewer round trip on
    // the common case rather than an unconditional third fetch. Same
    // skip-once-claimed shape pages/students/StudentsPage.js uses.
    let profileRequest = null;
    if (!claimedStudent) {
      const requestResult = await getMyProfileRequest();
      if (requestResult.success) {
        profileRequest = requestResult.data;
      } else {
        logger.warn('[AccountPage] Failed to load the profile request:', requestResult.error);
      }
    }

    removeChildren(container);
    container.appendChild(this._buildView({
      user,
      profile: profileResult.success ? profileResult.data : null,
      profileLoadFailed: !profileResult.success,
      claimedStudent,
      profileRequest,
    }));
  }

  /**
   * @param {{
   *   user: import('@supabase/supabase-js').User,
   *   profile: { full_name?: string, avatar_url?: string, role?: string, created_at?: string }|null,
   *   profileLoadFailed: boolean,
   *   claimedStudent: { id: string, full_name: string, avatar_url?: string|null, avatar_path?: string|null, batch_label?: string|null, claimed_at?: string|null }|null,
   *   profileRequest?: { status: 'pending'|'approved'|'rejected', rejection_reason?: string|null }|null,
   * }} data
   * @returns {HTMLElement}
   */
  _buildView({ user, profile, profileLoadFailed, claimedStudent, profileRequest = null }) {
    const displayName = profile?.full_name || user.email || 'Signed in';
    const roleKey = profile?.role || 'student';
    const roleLabel = ROLE_LABELS[roleKey] || 'Student';
    const initial = displayName.trim().charAt(0).toUpperCase() || '?';

    const page = createElement('div', { classNames: ['account-page'] });

    // ── Header ──
    const header = createElement('header', { classNames: ['account-header'] });
    header.appendChild(createElement('p', { classNames: ['account-eyebrow'], text: 'RUET · Chemical Engineering' }));
    header.appendChild(createElement('h1', { text: 'My Account' }));
    page.appendChild(header);

    // ── Profile card ──
    const card = createElement('section', {
      classNames: ['account-card'],
      attrs: { 'aria-label': 'Account details' },
    });

    // Avatar (real image if the profile has one; otherwise an
    // initial-letter fallback — the same fallback
    // components/dashboard/Topbar.js already uses for the Admin
    // Console's own avatar, so a user without one sees the same
    // treatment everywhere, not two different placeholders).
    const avatar = createElement('div', {
      classNames: ['account-avatar'],
      attrs: { 'aria-hidden': 'true' },
    });
    if (profile?.avatar_url) {
      const img = createElement('img', { attrs: { src: profile.avatar_url, alt: '' } });
      // Falls back to the initial if the URL is broken/unreachable,
      // rather than leaving a broken-image icon on an otherwise clean
      // card — no avatar upload exists yet to guarantee this is
      // always valid (see this file's header).
      img.addEventListener('error', () => {
        img.remove();
        avatar.textContent = initial;
      }, { once: true });
      avatar.appendChild(img);
    } else {
      avatar.textContent = initial;
    }

    const nameBlock = createElement('div', { classNames: ['account-name-block'] });
    nameBlock.appendChild(createElement('p', { classNames: ['account-display-name'], text: displayName }));
    nameBlock.appendChild(createElement('span', {
      classNames: ['account-role-badge', `account-role-badge--${roleKey}`],
      text: roleLabel,
    }));

    card.appendChild(createElement('div', { classNames: ['account-identity'] }, [avatar, nameBlock]));

    // Fields
    const fields = createElement('dl', { classNames: ['account-fields'] });
    fields.appendChild(this._buildField('Email', user.email || '—'));
    if (profile?.created_at) {
      fields.appendChild(this._buildField('Account Created', formatDate(profile.created_at)));
    }
    card.appendChild(fields);

    if (profileLoadFailed) {
      card.appendChild(createElement('p', {
        classNames: ['account-load-note'],
        text: "Some account details couldn't be loaded — try refreshing the page.",
      }));
    }

    // Logout — reuses the existing signOut() implementation as-is;
    // no new auth logic here.
    const logoutBtn = createElement('button', {
      classNames: ['account-logout-btn'],
      attrs: { type: 'button' },
      text: 'Log Out',
    });
    logoutBtn.addEventListener('click', async () => {
      logoutBtn.disabled = true;
      logoutBtn.textContent = 'Logging out…';
      await signOut();
      window.location.href = HOME_REDIRECT;
    });
    card.appendChild(logoutBtn);

    page.appendChild(card);
    page.appendChild(this._buildClaimedProfileSection(claimedStudent, profileRequest, user));
    return page;
  }

  /**
   * "Student Directory Profile" section (Sprint 2 Phase 4 — Student
   * Profile Claiming) — a second, independent card below the main
   * profile card. Every field here (name, batch, claimed date) stays
   * read-only, exactly like the rest of this page: an admin owns the
   * official row's contents. The one exception is the photo itself —
   * FINAL PRE-LAUNCH FIX — handed off to _buildAvatarUploadWidget()
   * below.
   *
   * Pre-launch fix #3b: the EMPTY branch (no claimed profile) is now
   * the onboarding entry point rather than a pointer at the directory
   * — see this file's header.
   *
   * @param {{ id: string, full_name: string, avatar_url?: string|null, avatar_path?: string|null, batch_label?: string|null, claimed_at?: string|null }|null} claimedStudent
   * @param {object|null} [profileRequest] - the caller's own latest request row, when unclaimed
   * @param {{ email?: string }|null} [user] - the signed-in user, for the submitted-with email
   * @returns {HTMLElement}
   */
  _buildClaimedProfileSection(claimedStudent, profileRequest = null, user = null) {
    const section = createElement('section', {
      classNames: ['account-card'],
      attrs: { 'aria-label': 'Claimed student profile' },
    });
    section.appendChild(createElement('h2', {
      classNames: ['account-claimed-heading'],
      text: 'Student Directory Profile',
    }));

    if (claimedStudent) {
      const nameBlock = createElement('div', { classNames: ['account-name-block'] });
      nameBlock.appendChild(createElement('p', {
        classNames: ['account-claimed-name'],
        text: claimedStudent.full_name,
      }));
      if (claimedStudent.batch_label) {
        nameBlock.appendChild(createElement('p', {
          classNames: ['account-claimed-batch'],
          text: claimedStudent.batch_label,
        }));
      }

      const avatarWidget = this._buildAvatarUploadWidget(claimedStudent);
      const identityGroup = createElement('div', { classNames: ['account-avatar-group'] }, [
        createElement('div', { classNames: ['account-identity'] }, [avatarWidget.identity, nameBlock]),
        avatarWidget.controls,
      ]);
      section.appendChild(identityGroup);

      if (claimedStudent.claimed_at) {
        section.appendChild(createElement('p', {
          classNames: ['account-claimed-date'],
          text: `Claimed on ${formatDate(claimedStudent.claimed_at)}`,
        }));
      }
    } else {
      // Pre-launch fix #3b. The generic prose + "Find your profile"
      // link that used to live here are gone: there is nothing to find
      // before approval, and a second place authoring its own version
      // of "pending"/"declined" copy is exactly the contradiction §12
      // rules out. One shared component, one shared row, one shared
      // action — re-mounting the page afterward so the whole card
      // (including a freshly approved claimed profile) rebuilds from
      // real data rather than being patched in place.
      const statusEl = createProfileRequestStatus({
        request: profileRequest,
        variant: 'card',
        onCreate: () => this._openProfileRequest(user, null),
        onResubmit: (rejected) => this._openProfileRequest(user, rejected),
      });
      if (statusEl) {
        section.appendChild(statusEl);
      } else {
        // Only reachable if the request says 'approved' while
        // getMyClaimedStudent() returned nothing — i.e. an approval
        // landed between this page's two fetches. Telling them to
        // refresh is honest and costs nothing; silently rendering an
        // empty card would not be.
        section.appendChild(createElement('p', {
          classNames: ['account-claimed-empty-message'],
          text: 'Your profile was just approved — refresh the page to see it.',
        }));
      }
    }

    return section;
  }

  /**
   * Opens the shared create/resubmit flow and re-mounts this page on
   * success, so every dependent piece of state (the claimed-profile
   * card, the status panel, the photo widget) is rebuilt from a fresh
   * read instead of being patched in place — the same
   * "refresh, don't reconcile" choice pages/admin/AdminStudentsPage.js
   * makes after each of its own writes.
   *
   * @param {{ email?: string }|null} user
   * @param {object|null} request - the rejected request being edited, or null for a first submission
   */
  async _openProfileRequest(user, request) {
    await openProfileRequestDialog({
      email: user?.email || '',
      request,
      onSubmitted: async () => {
        if (this._container) await this.mount(this._container);
      },
    });
  }

  /**
   * The claimed student's photo, with self-service upload/replace/
   * remove — FINAL PRE-LAUNCH FIX — Student Profile Photo Upload.
   * Same staged-preview-then-explicit-Save shape as components/
   * dashboard/TeacherFormDialog.js's photo field / pages/admin/
   * AdminSettingsPage.js's Branding fields, adapted for a widget with
   * no separate page-level Save button to piggy-back on: picking a
   * file swaps the preview directly into the real 56px .account-avatar
   * circle (returned as `identity`, replacing the plain createAvatar()
   * call _buildClaimedProfileSection() used to render there — nothing
   * else about `.account-identity`'s layout changes) and immediately
   * shows its own "Save Photo" / "Cancel" pair in `controls` (appended
   * as a sibling below the identity row) — Save is what actually
   * calls uploadStudentAvatar() then updateMyStudentAvatar() below,
   * Cancel discards the selection. "Remove Photo" (no file to preview)
   * is a direct action for the same reason components/dashboard/
   * UploadGalleryMediaDialog.js's header gives for suppressing Cancel/
   * Escape mid-upload: once it's called there's nothing "in flight" a
   * preview step would add clarity to.
   *
   * Validates client-side via utils/validators.js's isAllowedFileType()/
   * isWithinMaxSize() (this page already imports services directly —
   * unlike TeacherFormDialog.js, there's no "stay service-free"
   * constraint here — but the same two small utils are enough and
   * keep the error wording identical across both widgets).
   *
   * @param {{ id: string, full_name: string, avatar_url?: string|null, avatar_path?: string|null }} claimedStudent - never null; only called from the populated branch above
   * @returns {{ identity: HTMLElement, controls: HTMLElement }}
   */
  _buildAvatarUploadWidget(claimedStudent) {
    let currentUrl = claimedStudent.avatar_url || null;
    let currentPath = claimedStudent.avatar_path || null; // only a path THIS app uploaded is ever safe to delete — never the legacy admin-pasted avatar_url
    let stagedFile = null;
    let objectUrl = null; // revoked on every state change so no blob: URL leaks
    let busy = false;

    const wrap = createElement('div', { classNames: ['account-avatar-upload'] });
    let avatarEl = createAvatar({ src: currentUrl, name: claimedStudent.full_name, classNames: ['account-avatar'] });
    wrap.appendChild(avatarEl);

    const fileInput = createElement('input', {
      attrs: {
        type: 'file',
        accept: ALLOWED_STUDENT_AVATAR_EXTENSIONS.map((ext) => `.${ext}`).join(','),
        hidden: '',
        tabindex: '-1',
        'aria-hidden': 'true',
      },
    });

    const editBtn = createElement('button', {
      classNames: ['account-avatar-edit-btn'],
      attrs: { type: 'button', 'aria-label': currentUrl ? 'Replace profile picture' : 'Upload a profile picture' },
    });
    editBtn.appendChild(createElement('span', { attrs: { 'aria-hidden': 'true' }, text: '📷' }));
    editBtn.addEventListener('click', () => { if (!busy) fileInput.click(); });
    wrap.appendChild(editBtn);
    wrap.appendChild(fileInput);

    const controls = createElement('div', { classNames: ['account-avatar-controls'] });
    const statusEl = createElement('p', { classNames: ['sr-only'], attrs: { 'aria-live': 'polite' } });
    const errorEl = createElement('p', { classNames: ['account-avatar-error'], attrs: { role: 'alert' } });

    function swapAvatar(url) {
      const next = createAvatar({ src: url, name: claimedStudent.full_name, classNames: ['account-avatar'] });
      avatarEl.replaceWith(next);
      avatarEl = next;
    }

    function setBusy(next) {
      busy = next;
      editBtn.disabled = next;
      controls.querySelectorAll('button').forEach((btn) => { btn.disabled = next; });
    }

    function renderControls() {
      removeChildren(controls);
      if (stagedFile) {
        controls.appendChild(createElement('p', { classNames: ['account-avatar-note'], text: 'Preview — not saved yet.' }));
        const actions = createElement('div', { classNames: ['account-avatar-actions'] });
        const saveBtn = createElement('button', {
          classNames: ['account-avatar-action', 'account-avatar-action--primary'],
          attrs: { type: 'button' },
          text: 'Save Photo',
        });
        saveBtn.addEventListener('click', handleSave);
        const cancelBtn = createElement('button', {
          classNames: ['account-avatar-action'],
          attrs: { type: 'button' },
          text: 'Cancel',
        });
        cancelBtn.addEventListener('click', handleCancelStaged);
        actions.appendChild(saveBtn);
        actions.appendChild(cancelBtn);
        controls.appendChild(actions);
      } else if (currentUrl) {
        const removeBtn = createElement('button', {
          classNames: ['account-avatar-action', 'account-avatar-action--danger'],
          attrs: { type: 'button' },
          text: 'Remove Photo',
        });
        removeBtn.addEventListener('click', handleRemove);
        controls.appendChild(removeBtn);
      }
      controls.appendChild(errorEl);
      controls.appendChild(statusEl);
    }

    fileInput.addEventListener('change', () => {
      const file = fileInput.files?.[0] ?? null;
      fileInput.value = ''; // always allow re-picking the same file name later
      if (!file || busy) return;

      errorEl.textContent = '';
      if (!file.size) {
        errorEl.textContent = 'The file is empty.';
        renderControls();
        return;
      }
      if (!isWithinMaxSize(file, MAX_STUDENT_AVATAR_FILE_BYTES)) {
        const mb = (file.size / 1024 / 1024).toFixed(1);
        const maxMb = (MAX_STUDENT_AVATAR_FILE_BYTES / 1024 / 1024).toFixed(0);
        errorEl.textContent = `File is too large (${mb} MB). Maximum allowed is ${maxMb} MB.`;
        renderControls();
        return;
      }
      if (!isAllowedFileType(file, ALLOWED_STUDENT_AVATAR_EXTENSIONS)) {
        errorEl.textContent = `Unsupported file type. Accepted: ${ALLOWED_STUDENT_AVATAR_EXTENSIONS.join(', ').toUpperCase()}.`;
        renderControls();
        return;
      }

      if (objectUrl) URL.revokeObjectURL(objectUrl);
      objectUrl = URL.createObjectURL(file);
      stagedFile = file;
      swapAvatar(objectUrl);
      renderControls();
    });

    async function handleSave() {
      if (busy || !stagedFile) return;
      const chrome = ensureAppShellChrome();
      setBusy(true);
      errorEl.textContent = '';
      statusEl.textContent = 'Uploading photo…';
      const saveBtn = controls.querySelector('.account-avatar-action--primary');
      if (saveBtn) saveBtn.textContent = 'Saving…';

      const uploadResult = await uploadStudentAvatar(stagedFile);
      if (!uploadResult.success || !uploadResult.data) {
        logger.warn('[AccountPage] Avatar upload failed:', uploadResult.error);
        errorEl.textContent = uploadResult.error || "Couldn't upload the photo — please try again.";
        statusEl.textContent = '';
        setBusy(false);
        return;
      }

      const previousPath = currentPath;
      const updateResult = await updateMyStudentAvatar(uploadResult.data.path);
      if (!updateResult.success || !updateResult.data) {
        logger.warn('[AccountPage] updateMyStudentAvatar() failed — rolling back the upload:', updateResult.error);
        const rollback = await deleteFile(STUDENT_AVATARS_BUCKET, uploadResult.data.path);
        if (!rollback.success) {
          logger.error('[AccountPage] Rollback of the uploaded photo ALSO failed — may need manual cleanup in the "student-avatars" bucket.');
        }
        errorEl.textContent = updateResult.error || "Couldn't save the photo — please try again.";
        statusEl.textContent = '';
        setBusy(false);
        return;
      }

      // Row write succeeded — best-effort clean up whatever it just
      // replaced. A failure here is a harmless orphaned file, not a
      // broken reference, so it's logged rather than shown to the
      // student (same reasoning AdminSettingsPage.js's own Branding
      // cleanup already uses).
      if (previousPath) {
        const cleanup = await deleteFile(STUDENT_AVATARS_BUCKET, previousPath);
        if (!cleanup.success) {
          logger.warn(`[AccountPage] Could not clean up the replaced photo "${previousPath}" (non-fatal):`, cleanup.error);
        }
      }

      if (objectUrl) { URL.revokeObjectURL(objectUrl); objectUrl = null; }
      stagedFile = null;
      currentPath = updateResult.data.avatar_path;
      currentUrl = updateResult.data.avatar_url;
      swapAvatar(currentUrl);
      editBtn.setAttribute('aria-label', 'Replace profile picture');
      setBusy(false);
      renderControls();
      statusEl.textContent = 'Profile picture updated.';
      logger.info('[AccountPage] Profile picture updated.');
      chrome.notify('Profile picture updated.', { type: 'success' });
    }

    function handleCancelStaged() {
      if (busy) return;
      if (objectUrl) { URL.revokeObjectURL(objectUrl); objectUrl = null; }
      stagedFile = null;
      errorEl.textContent = '';
      swapAvatar(currentUrl);
      renderControls();
    }

    async function handleRemove() {
      if (busy || !currentUrl) return;
      const chrome = ensureAppShellChrome();
      setBusy(true);
      errorEl.textContent = '';
      statusEl.textContent = 'Removing photo…';
      const removeBtn = controls.querySelector('.account-avatar-action--danger');
      if (removeBtn) removeBtn.textContent = 'Removing…';

      const previousPath = currentPath;
      const updateResult = await updateMyStudentAvatar(null);
      if (!updateResult.success) {
        logger.warn('[AccountPage] Removing the profile picture failed:', updateResult.error);
        errorEl.textContent = updateResult.error || "Couldn't remove the photo — please try again.";
        statusEl.textContent = '';
        setBusy(false);
        return;
      }

      if (previousPath) {
        const cleanup = await deleteFile(STUDENT_AVATARS_BUCKET, previousPath);
        if (!cleanup.success) {
          logger.warn(`[AccountPage] Could not clean up the removed photo "${previousPath}" (non-fatal):`, cleanup.error);
        }
      }

      currentPath = null;
      currentUrl = null;
      swapAvatar(null);
      editBtn.setAttribute('aria-label', 'Upload a profile picture');
      setBusy(false);
      renderControls();
      statusEl.textContent = 'Profile picture removed.';
      logger.info('[AccountPage] Profile picture removed.');
      chrome.notify('Profile picture removed.', { type: 'success' });
    }

    renderControls();

    return { identity: wrap, controls };
  }

  /**
   * One <dt>/<dd> pair inside the .account-fields <dl>.
   * @param {string} label
   * @param {string} value
   * @returns {HTMLElement}
   */
  _buildField(label, value) {
    return createElement('div', { classNames: ['account-field'] }, [
      createElement('dt', { text: label }),
      createElement('dd', { text: value }),
    ]);
  }

  unmount() {
    // Nothing to tear down: the logout click listener above is
    // discarded along with `container`'s children on the next
    // mount/unload, the same "no timers or subscriptions outlive
    // mount()" situation pages/vault/VaultPage.js and
    // pages/search/SearchPage.js already document for themselves.
  }
}

export default AccountPage;
