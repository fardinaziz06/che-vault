/**
 * pages/auth/LoginPage.js
 * ─────────────────────────────────────────────────────────────────
 * Milestone 3.2 (Supabase Auth Integration). Controller for /login.
 * See pages/auth/README.md for how this fits with its three sibling
 * auth pages, and components/common/AuthForm.js for the shared
 * pieces it's built from.
 * ─────────────────────────────────────────────────────────────────
 */

import { BasePage } from '../common/BasePage.js';
import { signIn, resendConfirmationEmail, getSession } from '../../services/auth.service.js';
import { isValidEmail } from '../../utils/validators.js';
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

// Bug fix (Milestone 3.2 live-test, Issue 1): this used to fall back to
// the hardcoded string '/vault' — VAULT's short, config-internal lookup
// key (config/routes.config.js), not a real, directly-servable URL. This
// project's static server has no top-level /vault resource, only
// /pages/vault (see routes.config.js's `historyPath` field reference) —
// and this redirect is a raw window.location call, which (unlike
// services/router.service.js#navigate) never resolves `path` down to the
// real location, so it 404'd. Resolving through ROUTES here — the same
// `historyPath || path` fallback the router itself uses — keeps this in
// sync with the single source of truth instead of hardcoding a second,
// divergent copy of the real path.
const VAULT_URL = ROUTES.VAULT.historyPath || ROUTES.VAULT.path;

/** Only ever follow a same-origin, relative ?redirect= — never an absolute or protocol-relative URL, so this can't become an open redirect. */
function resolveRedirectTarget() {
  const redirect = new URLSearchParams(window.location.search).get('redirect');
  if (redirect && redirect.startsWith('/') && !redirect.startsWith('//')) {
    return redirect;
  }
  return VAULT_URL;
}

export class LoginPage extends BasePage {
  constructor() {
    super({ title: 'Sign In' });
    this._cleanups = [];
  }

  async mount(container) {
    // Already signed in (e.g. session restored on refresh, or the
    // person navigated back to /login manually) — showing the form
    // again would be confusing. getSession() is the fast, local-only
    // check (see auth.service.js), so this adds no network round trip.
    const session = await getSession();
    if (session?.user) {
      window.location.replace(resolveRedirectTarget());
      return;
    }

    const shell = createAuthShell({ heading: 'Welcome back' });

    const params = new URLSearchParams(window.location.search);
    if (params.get('confirmed') === 'true') {
      shell.setBanner('Email confirmed — you can now sign in.', 'success');
    }

    const emailField = createAuthField({
      id: 'login-email',
      label: 'Email',
      type: 'email',
      autocomplete: 'email',
      placeholder: 'you@example.com',
    });

    const passwordField = createAuthPasswordField({
      id: 'login-password',
      label: 'Password',
      autocomplete: 'current-password',
    });

    const submitBtn = createAuthSubmitButton({ label: 'Sign In', loadingLabel: 'Signing in…' });

    shell.form.appendChild(emailField.wrapper);
    shell.form.appendChild(passwordField.wrapper);
    shell.form.appendChild(submitBtn.el);

    const footer = createElement('div', { classNames: ['auth-footer'] }, [
      createAuthFooterRow({ prompt: 'Forgot your password?', linkText: 'Reset it', href: '/forgot-password' }),
      createAuthFooterRow({ prompt: "Don't have an account?", linkText: 'Sign up', href: '/signup' }),
    ]);
    shell.card.appendChild(footer);

    let isSubmitting = false;

    const handleSubmit = async (event) => {
      event.preventDefault();
      if (isSubmitting) return;

      const email = emailField.input.value.trim();
      const password = passwordField.input.value;

      emailField.setError();
      passwordField.setError();
      let hasError = false;

      if (!isValidEmail(email)) {
        emailField.setError('Enter a valid email address.');
        hasError = true;
      }
      if (!password) {
        passwordField.setError('Enter your password.');
        hasError = true;
      }
      if (hasError) return;

      isSubmitting = true;
      submitBtn.setLoading(true);
      shell.clearBanner();

      const { success, error, code } = await signIn(email, password);

      if (!success) {
        isSubmitting = false;
        submitBtn.setLoading(false);

        if (code === 'email_not_confirmed') {
          shell.setBanner(error, 'error');
          const resendBtn = createElement('button', {
            classNames: ['auth-banner-action'],
            attrs: { type: 'button' },
            text: 'Resend confirmation email',
          });
          this._cleanups.push(on(resendBtn, 'click', async () => {
            resendBtn.disabled = true;
            resendBtn.textContent = 'Sending…';
            const resendResult = await resendConfirmationEmail(email);
            if (resendResult.success) {
              shell.setBanner('Confirmation email sent — check your inbox.', 'success');
            } else {
              shell.setBanner(resendResult.error, 'error');
            }
          }));
          shell.bannerEl.appendChild(document.createTextNode(' '));
          shell.bannerEl.appendChild(resendBtn);
        } else {
          shell.setBanner(error, 'error');
        }

        logger.warn('[LoginPage] Sign-in failed:', code || error);
        return;
      }

      logger.info('[LoginPage] Sign-in succeeded — redirecting.');
      window.location.replace(resolveRedirectTarget());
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

export default LoginPage;
