/**
 * pages/admin/AdminSettingsPage.js
 * ─────────────────────────────────────────────────────────────────
 * Controller for /admin/settings — the Settings page.
 *
 * Sprint 2 (Settings), Phase 1: graduates from a bare, inherited
 * AdminPlaceholderPage ("Coming Soon") to a real settings UI, the
 * same way AdminUsersPage.js did for User Management earlier this
 * sprint. Per this sprint's brief, Phase 1 is UI only:
 *   - General (Application/Department/Institution Name) and Branding
 *     (Logo/Banner) are local page state only — nothing behind them
 *     yet. No settings.service.js, no Supabase writes, no migration.
 *   - Information is genuinely live, not mocked: it reads
 *     config/app.config.js's APP_CONFIG and config/supabase.config.js's
 *     STORAGE_BUCKETS / resolveSupabaseCredentials() — the same
 *     config every other page already trusts — since read-only
 *     display of existing config isn't "persistence"; there's simply
 *     nothing to persist yet. Current Environment has no config flag
 *     to read (see utils/logger.js's own `isProd` TODO — no
 *     environment distinction exists anywhere in this codebase yet),
 *     so it's the same lightweight hostname check any no-build-step
 *     page would reach for in its place.
 *   - "Save Changes" always does the same one thing: show an
 *     informational toast. Phase 2 is what gives it something real
 *     to save.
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
import { APP_CONFIG } from '../../config/app.config.js';
import { STORAGE_BUCKETS, resolveSupabaseCredentials } from '../../config/supabase.config.js';
import { logger } from '../../utils/logger.js';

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
 * One Branding placeholder box. Deliberately not
 * components/dashboard/PlaceholderPanel.js: that component is a
 * full-page "Coming Soon" panel (h1 heading, min-height: 360px) built
 * for an otherwise-empty route, not a small grid cell alongside other
 * fields — same reasoning AdminUsersPage.js gives for building its own
 * search field instead of reusing ResourceToolbar.js. Visually it
 * borrows PlaceholderPanel's own language instead (dashed border2,
 * centered icon/label/note stack) at a scale that fits here. No file
 * input: nothing is wired up yet — upload configuration is explicitly
 * out of scope this phase.
 */
function createBrandingPlaceholder({ modifier, icon, label, note }) {
  const box = createElement('div', {
    classNames: ['settings-branding-box', `settings-branding-box--${modifier}`],
  });
  box.appendChild(createElement('span', {
    classNames: ['settings-branding-icon'],
    attrs: { 'aria-hidden': 'true' },
    text: icon,
  }));
  box.appendChild(createElement('span', { classNames: ['settings-branding-label'], text: label }));
  box.appendChild(createElement('span', { classNames: ['settings-branding-note'], text: note }));
  return box;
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
  }

  async mount(container) {
    const layout = await createAdminLayout({
      route: ROUTES.ADMIN_SETTINGS,
      activeRouteId: 'admin-settings',
    });

    if (!layout) return; // unauthorized — already redirected to "/"
    this._layout = layout;

    // Resolved before anything renders so the Information cards never
    // flash empty — resolveSupabaseCredentials() only resolves local
    // config (a dynamic import at worst, no network call), so this
    // adds no perceptible delay.
    let supabaseUrl = 'Not configured';
    try {
      const { url } = await resolveSupabaseCredentials();
      if (url) supabaseUrl = url;
    } catch (err) {
      logger.warn('[AdminSettingsPage] Could not resolve Supabase credentials:', err);
    }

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
    generalGrid.appendChild(createTextField({
      id: 'settings-app-name', label: 'Application Name', value: APP_CONFIG.appName,
    }).field);
    generalGrid.appendChild(createTextField({
      id: 'settings-dept-name', label: 'Department Name', value: APP_CONFIG.department,
    }).field);
    generalGrid.appendChild(createTextField({
      id: 'settings-inst-name', label: 'Institution Name', value: APP_CONFIG.institution,
    }).field);
    generalPanel.appendChild(generalGrid);
    layout.contentEl.appendChild(generalPanel);

    // ── Branding ─────────────────────────────────────────────────
    const brandingPanel = createSectionPanel({
      title: 'Branding',
      description: 'Department logo and banner. Uploads arrive in a later phase.',
    });
    const brandingGrid = createElement('div', { classNames: ['settings-branding-grid'] });
    brandingGrid.appendChild(createBrandingPlaceholder({
      modifier: 'logo', icon: '🖼️', label: 'Department Logo', note: 'Upload available in a future phase',
    }));
    brandingGrid.appendChild(createBrandingPlaceholder({
      modifier: 'banner', icon: '🏞️', label: 'Department Banner', note: 'Upload available in a future phase',
    }));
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
    saveRow.appendChild(createElement('p', {
      classNames: ['settings-save-note'],
      text: "Settings aren't saved yet. Persistence arrives in Phase 2.",
    }));
    const saveBtn = createElement('button', {
      classNames: ['settings-save-btn'],
      attrs: { type: 'button' },
      text: 'Save Changes',
    });
    saveBtn.addEventListener('click', () => {
      ensureAppShellChrome().notify('Settings persistence will be implemented in Phase 2.', { type: 'info' });
    });
    saveRow.appendChild(saveBtn);
    savePanel.appendChild(saveRow);
    layout.contentEl.appendChild(savePanel);
  }

  unmount() {
    this._layout?.destroy();
    this._layout = null;
  }
}

export default AdminSettingsPage;
