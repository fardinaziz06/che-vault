/**
 * pages/auth/ResetPasswordPage.js
 * ─────────────────────────────────────────────────────────────────
 * Milestone 3.2 (Supabase Auth Integration). Controller for
 * /reset-password — where a password-reset email's link actually
 * lands (config/supabase.config.js#AUTH_REDIRECT_URLS.RESET_PASSWORD).
 *
 * The tricky part this page has to handle: Supabase's client SDK
 * exchanges the one-time token in the URL for a real (short-lived)
 * "recovery" session automatically on load
 * (services/core/supabaseClient.js sets `detectSessionInUrl: true`),
 * but that exchange is asynchronous — it is NOT guaranteed to have
 * finished by the time this page's mount() runs. Calling
 * getSession() immediately and trusting a null result would treat a
 * link that's still being verified as already invalid. Supabase's
 * own documented pattern is to listen for the 'PASSWORD_RECOVERY'
 * auth event instead (see services/auth.service.js#initAuth()), which
 * this page does, with a short fallback timer so a genuinely
 * invalid/expired link doesn't leave someone staring at "Verifying…"
 * forever.
 * ─────────────────────────────────────────────────────────────────
 */

import { BasePage } from '../common/BasePage.js';
import { initAuth, updatePassword } from '../../services/auth.service.js';
import { createElement, on, removeChildren } from '../../utils/dom.js';
import { logger } from '../../utils/logger.js';
import {
  createAuthShell,
  createAuthPasswordField,
  createAuthSubmitButton,
} from '../../components/common/AuthForm.js';

/** How long to wait for the PASSWORD_RECOVERY event before assuming the link is invalid/expired rather than just still verifying. */
const VERIFY_TIMEOUT_MS = 5000;

function getPasswordIssue(password) {
  if (password.length < 8) return 'Password must be at least 8 characters.';
  if (!/[a-zA-Z]/.test(password) || !/[0-9]/.test(password)) {
    return 'Password must include both letters and numbers.';
  }
  return '';
}

export class ResetPasswordPage extends BasePage {
  constructor() {
    super({ title: 'Reset Password' });
    this._cleanups = [];
    this._resolved = false;
  }

  async mount(container) {
    const shell = createAuthShell({ heading: 'Verifying your link…', subtitle: 'Just a moment.' });
    removeChildren(container);
    container.appendChild(shell.page);

    const showInvalidState = () => {
      if (this._resolved) return;
      this._resolved = true;
      removeChildren(shell.card);
      shell.card.appendChild(createElement('h1', { classNames: ['auth-heading'], text: 'Link expired' }));
      shell.card.appendChild(createElement('div', { classNames: ['auth-confirm-state'] }, [
        createElement('div', { classNames: ['auth-confirm-icon'], attrs: { 'aria-hidden': 'true' }, text: '!' }),
        createElement('p', { text: 'This password reset link is invalid or has expired. Request a new one to continue.' }),
        createElement('a', {
          classNames: ['auth-secondary-btn'],
          attrs: { href: '/forgot-password', 'data-router-link': 'true' },
          text: 'Request a new link',
        }),
      ]));
    };

    const showResetForm = () => {
      if (this._resolved) return;
      this._resolved = true;

      removeChildren(shell.card);
      const brand = shell.card; // card already cleared; rebuild heading/subtitle/banner/form fresh below
      const heading = createElement('h1', { classNames: ['auth-heading'], text: 'Set a new password' });
      const banner = createElement('div', { classNames: ['auth-banner'], attrs: { role: 'alert' } });
      const form = createElement('form', { classNames: ['auth-form'], attrs: { novalidate: 'true' } });
      shell.card.append(heading, banner, form);

      function setBanner(message, type = 'error') {
        banner.textContent = message;
        banner.classList.remove('auth-banner--error', 'auth-banner--success');
        banner.classList.add('is-visible', `auth-banner--${type}`);
      }

      const passwordField = createAuthPasswordField({
        id: 'reset-password-new',
        label: 'New password',
        autocomplete: 'new-password',
        hint: 'At least 8 characters, with letters and numbers.',
      });
      const confirmField = createAuthPasswordField({
        id: 'reset-password-confirm',
        label: 'Confirm new password',
        autocomplete: 'new-password',
      });
      const submitBtn = createAuthSubmitButton({ label: 'Update Password', loadingLabel: 'Updating…' });

      form.append(passwordField.wrapper, confirmField.wrapper, submitBtn.el);

      const showUpdatedState = () => {
        removeChildren(shell.card);
        shell.card.appendChild(createElement('h1', { classNames: ['auth-heading'], text: 'Password updated' }));
        shell.card.appendChild(createElement('div', { classNames: ['auth-confirm-state'] }, [
          createElement('div', { classNames: ['auth-confirm-icon'], attrs: { 'aria-hidden': 'true' }, text: '✓' }),
          createElement('p', { text: 'Your password has been updated.' }),
          createElement('a', {
            classNames: ['auth-secondary-btn'],
            attrs: { href: '/pages/vault', 'data-router-link': 'true' },
            text: 'Continue to ChE Vault',
          }),
        ]));
      };

      let isSubmitting = false;

      const handleSubmit = async (event) => {
        event.preventDefault();
        if (isSubmitting) return;

        const password = passwordField.input.value;
        const confirmPassword = confirmField.input.value;

        passwordField.setError();
        confirmField.setError();
        let hasError = false;

        const passwordIssue = getPasswordIssue(password);
        if (passwordIssue) {
          passwordField.setError(passwordIssue);
          hasError = true;
        }
        if (confirmPassword !== password) {
          confirmField.setError('Passwords do not match.');
          hasError = true;
        }
        if (hasError) return;

        isSubmitting = true;
        submitBtn.setLoading(true);
        banner.classList.remove('is-visible');

        const { success, error, code } = await updatePassword(password);

        if (!success) {
          isSubmitting = false;
          submitBtn.setLoading(false);
          setBanner(error, 'error');
          logger.warn('[ResetPasswordPage] updatePassword failed:', code || error);
          return;
        }

        logger.info('[ResetPasswordPage] Password updated.');
        showUpdatedState();
      };

      this._cleanups.push(on(form, 'submit', handleSubmit));
    };

    // See this file's header for why PASSWORD_RECOVERY, not an
    // immediate getSession() call, is the correct signal here.
    const { user, unsubscribe } = await initAuth((changedUser, event) => {
      if (event === 'PASSWORD_RECOVERY') showResetForm();
    });
    this._cleanups.push(unsubscribe);

    // Rare timing case: the exchange already completed by the time
    // initAuth()'s own getSession() ran, before the listener above
    // was even attached — treat an already-present user the same way.
    if (user) {
      showResetForm();
    } else {
      const timeoutId = setTimeout(showInvalidState, VERIFY_TIMEOUT_MS);
      this._cleanups.push(() => clearTimeout(timeoutId));
    }
  }

  unmount() {
    this._cleanups.forEach((unsub) => unsub());
    this._cleanups = [];
  }
}

export default ResetPasswordPage;
