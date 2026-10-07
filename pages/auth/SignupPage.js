/**
 * pages/auth/SignupPage.js
 * ─────────────────────────────────────────────────────────────────
 * Milestone 3.2 (Supabase Auth Integration). Controller for /signup.
 * See pages/auth/README.md for how this fits with its three sibling
 * auth pages.
 *
 * Does not insert into `profiles` itself — that's the
 * handle_new_user() database trigger's job (see
 * database/migrations/007_profiles_and_role_sync.sql), which fires
 * regardless of whether email confirmation is required. This
 * controller only has to handle the two shapes signUp()'s response
 * can take (see the "Confirm email" branch below).
 * ─────────────────────────────────────────────────────────────────
 */

import { BasePage } from '../common/BasePage.js';
import { signUp, getSession } from '../../services/auth.service.js';
import { isValidEmail, isNonEmptyString } from '../../utils/validators.js';
import { createElement, on, removeChildren } from '../../utils/dom.js';
import { logger } from '../../utils/logger.js';
import { ROUTES } from '../../config/routes.config.js';
import {
  createAuthShell,
  createAuthField,
  createAuthPasswordField,
  createAuthSubmitButton,
  createAuthFooterRow,
} from '../../components/common/AuthForm.js';

// Hotfix (Login Redirect): same fix as pages/auth/LoginPage.js#HOME_URL —
// see that file for the full explanation. Post-auth landing changes from
// Vault to Home; resolved through ROUTES.HOME so it stays in sync with
// config/routes.config.js's single source of truth.
const HOME_URL = ROUTES.HOME.historyPath || ROUTES.HOME.path;

/** Mirrors the intent (if not the exact wording) of Supabase's own default password policy — checked client-side purely to save a round trip on an obviously-too-weak password; the server is still the real authority (see the weak_password case in services/core/authErrors.js). */
function getPasswordIssue(password) {
  if (password.length < 8) return 'Password must be at least 8 characters.';
  if (!/[a-zA-Z]/.test(password) || !/[0-9]/.test(password)) {
    return 'Password must include both letters and numbers.';
  }
  return '';
}

export class SignupPage extends BasePage {
  constructor() {
    super({ title: 'Sign Up' });
    this._cleanups = [];
  }

  async mount(container) {
    const session = await getSession();
    if (session?.user) {
      window.location.replace(HOME_URL);
      return;
    }

    const shell = createAuthShell({ heading: 'Create your account' });

    const nameField = createAuthField({
      id: 'signup-name',
      label: 'Full name',
      autocomplete: 'name',
      placeholder: 'Sam Student',
      required: false,
    });

    const emailField = createAuthField({
      id: 'signup-email',
      label: 'Email',
      type: 'email',
      autocomplete: 'email',
      placeholder: 'you@example.com',
    });

    const passwordField = createAuthPasswordField({
      id: 'signup-password',
      label: 'Password',
      autocomplete: 'new-password',
      hint: 'At least 8 characters, with letters and numbers.',
    });

    const confirmField = createAuthPasswordField({
      id: 'signup-confirm-password',
      label: 'Confirm password',
      autocomplete: 'new-password',
    });

    const submitBtn = createAuthSubmitButton({ label: 'Create Account', loadingLabel: 'Creating account…' });

    [nameField, emailField, passwordField, confirmField].forEach((f) => shell.form.appendChild(f.wrapper));
    shell.form.appendChild(submitBtn.el);

    const footer = createElement('div', { classNames: ['auth-footer'] }, [
      createAuthFooterRow({ prompt: 'Already have an account?', linkText: 'Sign in', href: '/login' }),
    ]);
    shell.card.appendChild(footer);

    let isSubmitting = false;

    const showCheckEmailState = (email) => {
      removeChildren(shell.card);
      shell.card.appendChild(createElement('h1', { classNames: ['auth-heading'], text: 'Check your email' }));
      shell.card.appendChild(createElement('div', { classNames: ['auth-confirm-state'] }, [
        createElement('div', { classNames: ['auth-confirm-icon'], attrs: { 'aria-hidden': 'true' }, text: '✓' }),
        createElement('p', {}, [
          document.createTextNode('We sent a confirmation link to '),
          createElement('strong', { text: email }),
          document.createTextNode('. Click it to activate your account, then sign in.'),
        ]),
        createElement('a', {
          classNames: ['auth-secondary-btn'],
          attrs: { href: '/login', 'data-router-link': 'true' },
          text: 'Back to sign in',
        }),
      ]));
    };

    const handleSubmit = async (event) => {
      event.preventDefault();
      if (isSubmitting) return;

      const fullName = nameField.input.value.trim();
      const email = emailField.input.value.trim();
      const password = passwordField.input.value;
      const confirmPassword = confirmField.input.value;

      [emailField, passwordField, confirmField].forEach((f) => f.setError());
      let hasError = false;

      if (!isValidEmail(email)) {
        emailField.setError('Enter a valid email address.');
        hasError = true;
      }
      const passwordIssue = getPasswordIssue(password);
      if (passwordIssue) {
        passwordField.setError(passwordIssue);
        hasError = true;
      }
      if (!isNonEmptyString(confirmPassword) || confirmPassword !== password) {
        confirmField.setError('Passwords do not match.');
        hasError = true;
      }
      if (hasError) return;

      isSubmitting = true;
      submitBtn.setLoading(true);
      shell.clearBanner();

      const { success, data, error, code } = await signUp(email, password, { fullName });

      if (!success) {
        isSubmitting = false;
        submitBtn.setLoading(false);
        shell.setBanner(error, 'error');
        if (code === 'email_exists') {
          shell.bannerEl.appendChild(document.createTextNode(' '));
          shell.bannerEl.appendChild(createElement('a', {
            classNames: ['auth-banner-action'],
            attrs: { href: '/login', 'data-router-link': 'true' },
            text: 'Sign in instead',
          }));
        }
        logger.warn('[SignupPage] Sign-up failed:', code || error);
        return;
      }

      if (data.session) {
        // Confirmations are off for this project — already signed in.
        logger.info('[SignupPage] Sign-up succeeded with an immediate session — redirecting.');
        window.location.replace(HOME_URL);
        return;
      }

      // Confirmations are on (the recommended, default setting) — the
      // account exists but can't sign in until the email is confirmed.
      logger.info('[SignupPage] Sign-up succeeded — awaiting email confirmation.');
      showCheckEmailState(email);
    };

    this._cleanups.push(on(shell.form, 'submit', handleSubmit));

    removeChildren(container);
    container.appendChild(shell.page);
  }

  unmount() {
    this._cleanups.forEach((unsub) => unsub());
    this._cleanups = [];
  }
}

export default SignupPage;
