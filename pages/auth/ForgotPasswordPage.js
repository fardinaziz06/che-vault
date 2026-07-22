/**
 * pages/auth/ForgotPasswordPage.js
 * ─────────────────────────────────────────────────────────────────
 * Milestone 3.2 (Supabase Auth Integration). Controller for
 * /forgot-password — collects an email and requests a reset link via
 * services/auth.service.js#resetPassword(), which redirects to
 * /reset-password (config/supabase.config.js#AUTH_REDIRECT_URLS,
 * see pages/auth/ResetPasswordPage.js for what happens there).
 *
 * Deliberately shows the same confirmation message whether or not an
 * account exists for the submitted email — resetPasswordForEmail()
 * itself is designed not to reveal that, to avoid turning this form
 * into an account-enumeration tool. See pages/auth/README.md.
 * ─────────────────────────────────────────────────────────────────
 */

import { BasePage } from '../common/BasePage.js';
import { resetPassword } from '../../services/auth.service.js';
import { isValidEmail } from '../../utils/validators.js';
import { createElement, on, removeChildren } from '../../utils/dom.js';
import { logger } from '../../utils/logger.js';
import {
  createAuthShell,
  createAuthField,
  createAuthSubmitButton,
  createAuthFooterRow,
} from '../../components/common/AuthForm.js';

export class ForgotPasswordPage extends BasePage {
  constructor() {
    super({ title: 'Forgot Password' });
    this._cleanups = [];
  }

  async mount(container) {
    const shell = createAuthShell({
      heading: 'Reset your password',
      subtitle: "Enter your email and we'll send you a link to reset it.",
    });

    const emailField = createAuthField({
      id: 'forgot-password-email',
      label: 'Email',
      type: 'email',
      autocomplete: 'email',
      placeholder: 'you@example.com',
    });

    const submitBtn = createAuthSubmitButton({ label: 'Send Reset Link', loadingLabel: 'Sending…' });

    shell.form.appendChild(emailField.wrapper);
    shell.form.appendChild(submitBtn.el);

    const footer = createElement('div', { classNames: ['auth-footer'] }, [
      createAuthFooterRow({ prompt: 'Remembered your password?', linkText: 'Sign in', href: '/login' }),
    ]);
    shell.card.appendChild(footer);

    let isSubmitting = false;

    const showSentState = (email) => {
      removeChildren(shell.card);
      shell.card.appendChild(createElement('h1', { classNames: ['auth-heading'], text: 'Check your email' }));
      shell.card.appendChild(createElement('div', { classNames: ['auth-confirm-state'] }, [
        createElement('div', { classNames: ['auth-confirm-icon'], attrs: { 'aria-hidden': 'true' }, text: '✓' }),
        createElement('p', {}, [
          document.createTextNode('If an account exists for '),
          createElement('strong', { text: email }),
          document.createTextNode(', a password reset link is on its way. It expires after a while, so use it soon.'),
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

      const email = emailField.input.value.trim();
      emailField.setError();

      if (!isValidEmail(email)) {
        emailField.setError('Enter a valid email address.');
        return;
      }

      isSubmitting = true;
      submitBtn.setLoading(true);
      shell.clearBanner();

      const { success, error, code } = await resetPassword(email);

      if (!success) {
        isSubmitting = false;
        submitBtn.setLoading(false);
        shell.setBanner(error, 'error');
        logger.warn('[ForgotPasswordPage] resetPassword failed:', code || error);
        return;
      }

      logger.info('[ForgotPasswordPage] Reset email requested.');
      showSentState(email);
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

export default ForgotPasswordPage;
