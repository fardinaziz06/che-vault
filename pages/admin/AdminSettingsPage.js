/**
 * pages/admin/AdminSettingsPage.js
 * ─────────────────────────────────────────────────────────────────
 * Controller for /admin/settings — the Settings page.
 *
 * Admin Settings: Backend Integration phase. Graduates General
 * (Application/Department/Institution Name) and Branding (Department
 * Logo/Banner) from Phase 1's local-state-only UI to real persistence
 * against the app_settings table (database/migrations/
 * 016_app_settings.sql) via services/settings.service.js — the same
 * "was Phase 1 UI, now wired to a real backend" arc the Resource
 * Library went through earlier. Information stays exactly as it was:
 * genuinely live config, not a database concept, so — per this
 * phase's own brief — it stays read-only rather than becoming
 * editable just because it now technically could.
 *
 * On mount: getSettings() is fetched BEFORE anything renders, the
 * same "resolve first so nothing flashes stale defaults" approach
 * this file already used for Information's Supabase Project URL
 * (resolveSupabaseCredentials(), below) — General's fields and
 * Branding's previews now start correct on first paint instead of
 * showing config/app.config.js#APP_CONFIG's defaults and silently
 * never updating.
 *
 * Save: one button still does one thing, same shape as before, now
 * with something real behind it. In order: any newly-picked logo/
 * banner is uploaded (storage.service.js#uploadBrandingAsset(), via
 * the barrel) before the settings row is written; if that row write
 * then fails, the fresh upload(s) are rolled back
 * (storage.service.js#deleteFile()) — the exact same "storage write,
 * then DB write, roll back the storage write if the DB write fails"
 * split pages/admin/AdminResourcesPage.js#handleUploadSubmit() already
 * uses for resource uploads, just with up to two files instead of
 * one. If the DB write succeeds, any REPLACED or REMOVED old logo/
 * banner is then cleaned up (best-effort — its failure is logged, not
 * surfaced as a save failure, since the settings row itself is
 * already correctly saved at that point).
 *
 * Route protection, sidebar, and topbar are unchanged — handled by
 * layouts/AdminLayout.js exactly as before (minRole: ROLES.ADMIN,
 * unchanged in config/routes.config.js).
 * ─────────────────────────────────────────────────────────────────
 */

import { BasePage } from '../common/BasePage.js';
import { createAdminLayout } from '../../layouts/AdminLayout.js';
import { ensureAppShellChrome } from '../../components/common/AppShellChrome.js';
import { createElement, removeChildren } from '../../utils/dom.js';
import { ROUTES } from '../../config/routes.config.js';
import { STORAGE_BUCKETS, resolveSupabaseCredentials } from '../../config/supabase.config.js';
import { ALLOWED_BRANDING_EXTENSIONS, MAX_BRANDING_FILE_BYTES } from '../../config/storage.config.js';
import {
  getSettings,
  updateSettings,
  uploadBrandingAsset,
  deleteFile,
  BRANDING_BUCKET,
  validateResourceFile,
} from '../../services/index.js';
import { logger } from '../../utils/logger.js';
import { formatRelativeTime } from '../../utils/formatters.js';

/**
 * No environment flag exists anywhere in this codebase yet (see
 * utils/logger.js's own `isProd` TODO). Same lightweight hostname
 * check any no-build-step page would use in its place.
 */
function detectEnvironment() {
  const host = window.location.hostname;
  if (!host || host === 'localhost' || host === '127.0.0.1' || host === '0.0.0.0') {
    return 'Local Development';
  }
  return 'Production';
}

/**
 * One General-section field: label + text input, seeded from `value`.
 * Same field/label/input shape as AddSubjectDialog.js's own
 * createInputField(), expressed as real CSS classes
 * (styles/pages/admin.css) instead of that file's inline styles,
 * since this is a full page rather than a dialog — every other admin
 * page keeps its own styling there too.
 */
function createTextField({ id, label, value }) {
  const field = createElement('div', { classNames: ['settings-field'] });
  field.appendChild(createElement('label', {
    classNames: ['settings-label'],
    attrs: { for: id },
    text: label,
  }));
  const input = createElement('input', {
    classNames: ['settings-input'],
    attrs: { id, type: 'text', value: value ?? '', autocomplete: 'off' },
  });
  field.appendChild(input);
  return { field, input };
}

/**
 * One Branding field — Department Logo or Department Banner. Renders
 * either the empty placeholder (today's static dashed-box look,
 * unchanged, now also a real clickable upload trigger) or a preview +
 * Change/Remove once a logo/banner exists, whether already-saved
 * (`initialUrl`) or newly picked this session.
 *
 * Nothing uploads to Storage here — this only stages a File (or a
 * removal) in memory; the page's Save handler reads it back via
 * getStage() when the admin actually clicks Save. The actual
 * uploadBrandingAsset()/updateSettings() calls happen once, in that
 * single Save handler — same "one Save button does everything" shape
 * General's text fields already have (they don't save themselves
 * either).
 *
 * Deliberately two different element shapes for the empty vs. filled
 * state (a single full-cover <button> when empty; a plain <div> with
 * two sibling <button>s — Change, Remove — when filled) rather than
 * one div with role="button" that sometimes contains nested real
 * <button>s, which is invalid, hard-to-navigate markup.
 *
 * @returns {{
 *   field: HTMLElement,
 *   getStage: () => { mode: 'unchanged'|'new'|'removed', file?: File, previewUrl?: string },
 *   resetTo: (newUrl: string|null) => void,
 *   setDisabled: (disabled: boolean) => void,
 *   destroy: () => void,
 * }}
 */
function createBrandingField({ modifier, icon, label, note, allowedExtensions, maxBytes, initialUrl }) {
  let stage = { mode: 'unchanged' };
  let currentInitialUrl = initialUrl || null;
  let objectUrl = null; // revoked on every stage change / destroy() to avoid leaking blob URLs

  const wrap = createElement('div', { classNames: ['settings-branding-field'] });
  const box = createElement('div', { classNames: ['settings-branding-box', `settings-branding-box--${modifier}`] });
  const fileInput = createElement('input', {
    attrs: {
      type: 'file',
      accept: allowedExtensions.map((ext) => `.${ext}`).join(','),
      hidden: '',
      tabindex: '-1',
      'aria-hidden': 'true',
    },
  });
  const errorEl = createElement('p', { classNames: ['settings-branding-error'], attrs: { role: 'alert' } });
  wrap.appendChild(box);
  wrap.appendChild(fileInput);
  wrap.appendChild(errorEl);

  function activeUrl() {
    if (stage.mode === 'new') return stage.previewUrl;
    if (stage.mode === 'removed') return null;
    return currentInitialUrl;
  }

  function render() {
    removeChildren(box);
    errorEl.textContent = '';
    box.classList.toggle('settings-branding-box--filled', Boolean(activeUrl()));

    const url = activeUrl();
    if (url) {
      box.appendChild(createElement('img', {
        classNames: ['settings-branding-preview'],
        attrs: { src: url, alt: label },
      }));
      box.appendChild(createElement('span', { classNames: ['settings-branding-label'], text: label }));

      const actions = createElement('div', { classNames: ['settings-branding-actions'] });
      const changeBtn = createElement('button', {
        classNames: ['settings-branding-action'],
        attrs: { type: 'button' },
        text: 'Change',
      });
      changeBtn.addEventListener('click', () => fileInput.click());
      const removeBtn = createElement('button', {
        classNames: ['settings-branding-action', 'settings-branding-action--danger'],
        attrs: { type: 'button' },
        text: 'Remove',
      });
      removeBtn.addEventListener('click', () => setStage({ mode: 'removed' }));
      actions.appendChild(changeBtn);
      actions.appendChild(removeBtn);
      box.appendChild(actions);
    } else {
      const trigger = createElement('button', {
        classNames: ['settings-branding-trigger'],
        attrs: { type: 'button' },
      });
      trigger.appendChild(createElement('span', { classNames: ['settings-branding-icon'], attrs: { 'aria-hidden': 'true' }, text: icon }));
      trigger.appendChild(createElement('span', { classNames: ['settings-branding-label'], text: label }));
      trigger.appendChild(createElement('span', {
        classNames: ['settings-branding-note'],
        text: stage.mode === 'removed' ? 'Will be removed when you save' : note,
      }));
      trigger.addEventListener('click', () => fileInput.click());
      box.appendChild(trigger);
    }
  }

  function setStage(next) {
    if (objectUrl) { URL.revokeObjectURL(objectUrl); objectUrl = null; }
    stage = next;
    if (stage.mode === 'new') objectUrl = stage.previewUrl;
    render();
  }

  fileInput.addEventListener('change', () => {
    const file = fileInput.files?.[0] ?? null;
    fileInput.value = ''; // always allow re-picking the same file name later
    if (!file) return;

    const result = validateResourceFile(file, { maxBytes, allowedExtensions });
    if (!result.valid) {
      errorEl.textContent = result.error;
      return;
    }
    setStage({ mode: 'new', file, previewUrl: URL.createObjectURL(file) });
  });

  render();

  return {
    field: wrap,
    getStage: () => stage,
    /** Called after a successful save: the new URL becomes the baseline and any staged change is cleared. */
    resetTo(newUrl) {
      if (objectUrl) { URL.revokeObjectURL(objectUrl); objectUrl = null; }
      currentInitialUrl = newUrl || null;
      stage = { mode: 'unchanged' };
      render();
    },
    setDisabled(disabled) {
      wrap.classList.toggle('settings-branding-field--disabled', disabled);
      fileInput.disabled = disabled;
      box.querySelectorAll('button').forEach((btn) => { btn.disabled = disabled; });
    },
    destroy() {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    },
  };
}

/**
 * One Information read-only card. Same idea as
 * components/dashboard/StatCard.js (icon + value + label), but sized
 * for a URL/technical string instead of a big number, so it doesn't
 * reuse that component directly.
 */
function createInfoCard({ icon, label, value }) {
  const card = createElement('div', { classNames: ['settings-info-card'] });
  card.appendChild(createElement('span', {
    classNames: ['settings-info-icon'],
    attrs: { 'aria-hidden': 'true' },
    text: icon,
  }));
  card.appendChild(createElement('div', { classNames: ['settings-info-value'], text: value }));
  card.appendChild(createElement('div', { classNames: ['settings-info-label'], text: label }));
  return card;
}

/** Shared panel shell + header for every section on this page (same surface/border/radius/gap language as .academic-years-panel). */
function createSectionPanel({ title, description }) {
  const panel = createElement('div', { classNames: ['settings-section'] });
  const header = createElement('div', { classNames: ['settings-section-header'] });
  header.appendChild(createElement('h2', { text: title }));
  if (description) header.appendChild(createElement('p', { text: description }));
  panel.appendChild(header);
  return panel;
}

export class AdminSettingsPage extends BasePage {
  constructor() {
    super({ title: 'Settings' });
    this._layout = null;
    this._brandingFields = [];
  }

  async mount(container) {
    const layout = await createAdminLayout({
      route: ROUTES.ADMIN_SETTINGS,
      activeRouteId: 'admin-settings',
      container,
    });

    // Denied: AdminLayout.js already handled it — redirected to
    // "/login" (no session) or rendered "Access Restricted" in
    // place inside `container` (signed in, just not admin/super
    // admin) — see createAdminLayout()'s own header.
    if (!layout) return;
    this._layout = layout;

    // Both resolved before anything renders so General/Branding/
    // Information never flash stale/default values — see this
    // function's own header note. Neither call makes more than one
    // fast round trip (getSettings() falls back to APP_CONFIG
    // defaults internally on any failure — see settings.service.js —
    // so this can't hang the page open on a slow/broken connection).
    let supabaseUrl = 'Not configured';
    try {
      const { url } = await resolveSupabaseCredentials();
      if (url) supabaseUrl = url;
    } catch (err) {
      logger.warn('[AdminSettingsPage] Could not resolve Supabase credentials:', err);
    }

    const settingsResult = await getSettings();
    const settings = settingsResult.data;

    removeChildren(container);
    container.appendChild(layout.el);

    const header = createElement('div', { classNames: ['admin-page-header'] });
    header.appendChild(createElement('h1', { text: 'Settings' }));
    header.appendChild(createElement('p', {
      text: "How ChE Vault identifies itself, and the environment it's currently running in.",
    }));
    layout.contentEl.appendChild(header);

    // ── General ──────────────────────────────────────────────────
    const generalPanel = createSectionPanel({
      title: 'General',
      description: 'Shown across the app wherever ChE Vault names itself.',
    });
    const generalGrid = createElement('div', { classNames: ['settings-grid'] });
    const appNameField = createTextField({ id: 'settings-app-name', label: 'Application Name', value: settings.appName });
    const deptNameField = createTextField({ id: 'settings-dept-name', label: 'Department Name', value: settings.departmentName });
    const instNameField = createTextField({ id: 'settings-inst-name', label: 'Institution Name', value: settings.institutionName });
    generalGrid.appendChild(appNameField.field);
    generalGrid.appendChild(deptNameField.field);
    generalGrid.appendChild(instNameField.field);
    generalPanel.appendChild(generalGrid);
    layout.contentEl.appendChild(generalPanel);

    // ── Branding ─────────────────────────────────────────────────
    const brandingPanel = createSectionPanel({
      title: 'Branding',
      description: 'Department logo and banner. Click either box to upload.',
    });
    const brandingGrid = createElement('div', { classNames: ['settings-branding-grid'] });
    const logoField = createBrandingField({
      modifier: 'logo',
      icon: '🖼️',
      label: 'Department Logo',
      note: 'Click to upload',
      allowedExtensions: ALLOWED_BRANDING_EXTENSIONS,
      maxBytes: MAX_BRANDING_FILE_BYTES,
      initialUrl: settings.logoUrl,
    });
    const bannerField = createBrandingField({
      modifier: 'banner',
      icon: '🏞️',
      label: 'Department Banner',
      note: 'Click to upload',
      allowedExtensions: ALLOWED_BRANDING_EXTENSIONS,
      maxBytes: MAX_BRANDING_FILE_BYTES,
      initialUrl: settings.bannerUrl,
    });
    this._brandingFields = [logoField, bannerField];
    brandingGrid.appendChild(logoField.field);
    brandingGrid.appendChild(bannerField.field);
    brandingPanel.appendChild(brandingGrid);
    layout.contentEl.appendChild(brandingPanel);

    // ── Information (read-only) ──────────────────────────────────
    const infoPanel = createSectionPanel({
      title: 'Information',
      description: "These are read-only, pulled from this deployment's own configuration.",
    });
    const infoGrid = createElement('div', { classNames: ['settings-info-grid'] });
    infoGrid.appendChild(createInfoCard({ icon: '🔗', label: 'Supabase Project URL', value: supabaseUrl }));
    infoGrid.appendChild(createInfoCard({
      icon: '🪣',
      label: 'Storage Bucket Name',
      value: Object.values(STORAGE_BUCKETS).join(', ') || 'None configured',
    }));
    infoGrid.appendChild(createInfoCard({ icon: '🌐', label: 'Current Environment', value: detectEnvironment() }));
    infoPanel.appendChild(infoGrid);
    layout.contentEl.appendChild(infoPanel);

    // ── Save ─────────────────────────────────────────────────────
    const savePanel = createElement('div', { classNames: ['settings-section'] });
    const saveRow = createElement('div', { classNames: ['settings-save-row'] });
    const saveNote = createElement('p', {
      classNames: ['settings-save-note'],
      text: settings.updatedAt ? `Last saved ${formatRelativeTime(settings.updatedAt)}` : 'Not saved yet.',
    });
    const saveBtn = createElement('button', {
      classNames: ['settings-save-btn'],
      attrs: { type: 'button' },
      text: 'Save Changes',
    });

    /**
     * The one write this page performs. Order: upload any newly-
     * picked branding file(s) first, then write the app_settings row,
     * then clean up whatever the row write just made obsolete. See
     * this file's own header note for the full rollback/cleanup
     * shape and why it mirrors AdminResourcesPage.js#handleUploadSubmit().
     */
    const handleSave = async () => {
      const chrome = ensureAppShellChrome();
      const fields = [appNameField, deptNameField, instNameField];
      fields.forEach((f) => f.input.disabled = true);
      saveBtn.disabled = true;
      this._brandingFields.forEach((f) => f.setDisabled(true));
      saveBtn.textContent = 'Saving…';

      const restoreForm = () => {
        fields.forEach((f) => f.input.disabled = false);
        saveBtn.disabled = false;
        this._brandingFields.forEach((f) => f.setDisabled(false));
        saveBtn.textContent = 'Save Changes';
      };

      const appName = appNameField.input.value.trim();
      const departmentName = deptNameField.input.value.trim();
      const institutionName = instNameField.input.value.trim();
      if (!appName || !departmentName || !institutionName) {
        chrome.notify('Application Name, Department Name, and Institution Name cannot be blank.', { type: 'error' });
        restoreForm();
        return;
      }

      const updates = { appName, departmentName, institutionName };
      const logoStage = logoField.getStage();
      const bannerStage = bannerField.getStage();
      const uploadedPaths = []; // successful uploads this save, for rollback if the row write below fails

      if (logoStage.mode === 'new') {
        const uploadResult = await uploadBrandingAsset(logoStage.file, { kind: 'logo' });
        if (!uploadResult.success || !uploadResult.data) {
          logger.warn('[AdminSettingsPage] Logo upload failed:', uploadResult.error);
          chrome.notify(`Logo upload failed: ${uploadResult.error || 'Supabase is not configured.'}`, { type: 'error' });
          restoreForm();
          return;
        }
        uploadedPaths.push(uploadResult.data.path);
        updates.logoPath = uploadResult.data.path;
      } else if (logoStage.mode === 'removed') {
        updates.logoPath = null;
      }

      if (bannerStage.mode === 'new') {
        const uploadResult = await uploadBrandingAsset(bannerStage.file, { kind: 'banner' });
        if (!uploadResult.success || !uploadResult.data) {
          logger.warn('[AdminSettingsPage] Banner upload failed:', uploadResult.error);
          for (const path of uploadedPaths) await deleteFile(BRANDING_BUCKET, path);
          chrome.notify(`Banner upload failed: ${uploadResult.error || 'Supabase is not configured.'}`, { type: 'error' });
          restoreForm();
          return;
        }
        uploadedPaths.push(uploadResult.data.path);
        updates.bannerPath = uploadResult.data.path;
      } else if (bannerStage.mode === 'removed') {
        updates.bannerPath = null;
      }

      const previousLogoPath = settings.logoPath;
      const previousBannerPath = settings.bannerPath;

      const saveResult = await updateSettings(updates);
      if (!saveResult.success || !saveResult.data) {
        logger.warn('[AdminSettingsPage] updateSettings() failed — rolling back any new upload(s):', saveResult.error);
        if (uploadedPaths.length) {
          const rollbackResults = await Promise.all(uploadedPaths.map((path) => deleteFile(BRANDING_BUCKET, path)));
          if (rollbackResults.some((r) => !r.success)) {
            logger.error('[AdminSettingsPage] Rollback of one or more uploads ALSO failed — may need manual cleanup in the "branding" bucket.');
            chrome.notify(
              `Save failed, and an uploaded file couldn't be removed automatically. Please tell a Super Admin so it can be cleaned up from Storage.`,
              { type: 'error', duration: 8000 }
            );
            restoreForm();
            return;
          }
        }
        chrome.notify(`Save failed: ${saveResult.error || 'Supabase is not configured.'}`, { type: 'error' });
        restoreForm();
        return;
      }

      // Row write succeeded — this IS the source of truth from here
      // on. Clean up whatever it just made obsolete: best-effort only,
      // a failure here is a harmless orphaned file, not a broken
      // reference, so it's logged rather than shown as a save failure.
      const toCleanUp = [];
      if ((logoStage.mode === 'new' || logoStage.mode === 'removed') && previousLogoPath) toCleanUp.push(previousLogoPath);
      if ((bannerStage.mode === 'new' || bannerStage.mode === 'removed') && previousBannerPath) toCleanUp.push(previousBannerPath);
      if (toCleanUp.length) {
        const cleanupResults = await Promise.all(toCleanUp.map((path) => deleteFile(BRANDING_BUCKET, path)));
        cleanupResults.forEach((r, i) => {
          if (!r.success) logger.warn(`[AdminSettingsPage] Could not clean up replaced/removed asset "${toCleanUp[i]}" (non-fatal):`, r.error);
        });
      }

      settings.appName = saveResult.data.appName;
      settings.departmentName = saveResult.data.departmentName;
      settings.institutionName = saveResult.data.institutionName;
      settings.logoPath = saveResult.data.logoPath;
      settings.logoUrl = saveResult.data.logoUrl;
      settings.bannerPath = saveResult.data.bannerPath;
      settings.bannerUrl = saveResult.data.bannerUrl;
      logoField.resetTo(saveResult.data.logoUrl);
      bannerField.resetTo(saveResult.data.bannerUrl);

      logger.info('[AdminSettingsPage] Settings saved.');
      saveNote.textContent = 'Saved just now.';
      chrome.notify('Settings saved.', { type: 'success' });
      restoreForm();
    };

    saveBtn.addEventListener('click', () => { handleSave(); });
    saveRow.appendChild(saveNote);
    saveRow.appendChild(saveBtn);
    savePanel.appendChild(saveRow);
    layout.contentEl.appendChild(savePanel);
  }

  unmount() {
    this._brandingFields.forEach((f) => f.destroy());
    this._brandingFields = [];
    this._layout?.destroy();
    this._layout = null;
  }
}

export default AdminSettingsPage;
