/**
 * components/common/AuthForm.js
 * ─────────────────────────────────────────────────────────────────
 * Milestone 3.2 (Supabase Auth Integration). The Login, Sign Up,
 * Forgot Password, and Reset Password pages (pages/auth/*.js) share
 * roughly 90% of their markup — a centered card, a labeled input
 * with an error line under it, a persistent banner for server-side
 * errors, a loading-aware submit button, a footer link to a sibling
 * auth page. Factored out once, here, rather than rebuilt four times
 * — task requirement "avoid duplicated code" (Milestone brief, item
 * 11) applied to genuinely new code, not a retrofit of older files.
 *
 * Follows the same convention as every other components/ file (see
 * components/common/EmptyState.js and components/README.md): plain
 * factory functions returning HTMLElements, content-agnostic, no
 * services/*.service.js imports — the four page controllers own all
 * data-fetching and decide what these pieces should say.
 *
 * Styled in styles/pages/auth.css (all four pages' only stylesheet
 * beyond tokens/reset/base), same reasoning EmptyState.js documents
 * for keeping its own styles in vault.css: these classes have one
 * set of callers today.
 * ─────────────────────────────────────────────────────────────────
 */

import { createElement, on } from '../../utils/dom.js';

/** Same molecule mark used in components/dashboard/Topbar.js's admin-brand-mark, reused here for visual consistency between the two "signed area" chrome styles. */
const BRAND_MARK_SVG = `
  <svg width="22" height="22" viewBox="0 0 14 14" fill="none" aria-hidden="true">
    <circle cx="7" cy="7" r="2.5" fill="#5DCAA5"/>
    <circle cx="2" cy="3" r="1.5" fill="#5DCAA5" opacity="0.6"/>
    <circle cx="12" cy="3" r="1.5" fill="#5DCAA5" opacity="0.6"/>
    <circle cx="2" cy="11" r="1.5" fill="#5DCAA5" opacity="0.6"/>
    <circle cx="12" cy="11" r="1.5" fill="#5DCAA5" opacity="0.6"/>
    <line x1="7" y1="7" x2="2" y2="3" stroke="#5DCAA5" stroke-width="0.8" opacity="0.4"/>
    <line x1="7" y1="7" x2="12" y2="3" stroke="#5DCAA5" stroke-width="0.8" opacity="0.4"/>
    <line x1="7" y1="7" x2="2" y2="11" stroke="#5DCAA5" stroke-width="0.8" opacity="0.4"/>
    <line x1="7" y1="7" x2="12" y2="11" stroke="#5DCAA5" stroke-width="0.8" opacity="0.4"/>
  </svg>
`;

/**
 * The outer card every auth page starts from: brand row, heading,
 * subtitle, an (initially hidden) banner slot, and an empty
 * <form class="auth-form"> the caller populates with fields + a
 * submit button.
 *
 * @param {{ heading: string, subtitle?: string }} props
 * @returns {{
 *   page: HTMLElement,     // full .auth-page wrapper — mount this
 *   card: HTMLElement,
 *   form: HTMLFormElement,
 *   setBanner: (message: string, type?: 'error'|'success') => void,
 *   clearBanner: () => void,
 *   bannerEl: HTMLElement, // exposed so a page can append an action link inside it (e.g. "Resend email")
 * }}
 */
export function createAuthShell({ heading, subtitle = '' } = {}) {
  const brand = createElement('div', { classNames: ['auth-brand'] }, [
    createElement('span', { classNames: ['auth-brand-mark'], html: BRAND_MARK_SVG }),
    createElement('span', { classNames: ['auth-brand-text'], text: 'ChE Vault' }),
  ]);

  const bannerEl = createElement('div', {
    classNames: ['auth-banner'],
    attrs: { role: 'alert' },
  });

  const headingEl = createElement('h1', { classNames: ['auth-heading'], text: heading });
  const subtitleEl = createElement('p', { classNames: ['auth-subtitle'], text: subtitle });
  if (!subtitle) subtitleEl.style.display = 'none';

  const form = createElement('form', { classNames: ['auth-form'], attrs: { novalidate: 'true' } });

  const card = createElement('div', { classNames: ['auth-card'] }, [
    brand,
    headingEl,
    subtitleEl,
    bannerEl,
    form,
  ]);

  const page = createElement('main', { classNames: ['auth-page'] }, [card]);

  function setBanner(message, type = 'error') {
    bannerEl.textContent = message;
    bannerEl.classList.remove('auth-banner--error', 'auth-banner--success');
    bannerEl.classList.add('is-visible', `auth-banner--${type}`);
  }

  function clearBanner() {
    bannerEl.classList.remove('is-visible');
    bannerEl.textContent = '';
  }

  return { page, card, form, bannerEl, setBanner, clearBanner };
}

/**
 * A single labeled input + its error line.
 *
 * @param {{
 *   id: string, label: string, type?: string, autocomplete?: string,
 *   placeholder?: string, hint?: string, required?: boolean,
 * }} props
 * @returns {{
 *   wrapper: HTMLElement, input: HTMLInputElement,
 *   setError: (message?: string) => void,
 * }}
 */
export function createAuthField({
  id, label, type = 'text', autocomplete = '', placeholder = '', hint = '', required = true,
} = {}) {
  const input = createElement('input', {
    attrs: {
      id,
      name: id,
      type,
      autocomplete,
      placeholder,
      ...(required ? { required: 'true' } : {}),
    },
  });

  const errorEl = createElement('p', { classNames: ['auth-field-error'], attrs: { id: `${id}-error` } });
  input.setAttribute('aria-describedby', `${id}-error`);

  const children = [
    createElement('label', { attrs: { for: id }, text: label }),
    createElement('div', { classNames: ['auth-input-row'] }, [input]),
    errorEl,
  ];

  if (hint) {
    children.splice(2, 0, createElement('p', { classNames: ['auth-hint'], text: hint }));
  }

  const wrapper = createElement('div', { classNames: ['auth-field'] }, children);

  function setError(message = '') {
    errorEl.textContent = message;
    errorEl.classList.toggle('is-visible', Boolean(message));
    input.classList.toggle('has-error', Boolean(message));
    input.setAttribute('aria-invalid', message ? 'true' : 'false');
  }

  return { wrapper, input, setError };
}

/**
 * Like createAuthField, but type="password" with a text "Show"/"Hide"
 * toggle button inside the input row — see auth.css's
 * .auth-toggle-visibility for why this is plain text, not an icon.
 *
 * @param {{ id: string, label: string, autocomplete?: string, placeholder?: string, hint?: string, required?: boolean }} props
 * @returns {{ wrapper: HTMLElement, input: HTMLInputElement, setError: (message?: string) => void }}
 */
export function createAuthPasswordField({
  id, label, autocomplete = 'current-password', placeholder = '', hint = '', required = true,
} = {}) {
  const field = createAuthField({ id, label, type: 'password', autocomplete, placeholder, hint, required });

  const toggleBtn = createElement('button', {
    classNames: ['auth-toggle-visibility'],
    attrs: { type: 'button', 'aria-label': 'Show password' },
    text: 'Show',
  });

  on(toggleBtn, 'click', () => {
    const isHidden = field.input.type === 'password';
    field.input.type = isHidden ? 'text' : 'password';
    toggleBtn.textContent = isHidden ? 'Hide' : 'Show';
    toggleBtn.setAttribute('aria-label', isHidden ? 'Hide password' : 'Show password');
  });

  field.wrapper.querySelector('.auth-input-row').appendChild(toggleBtn);

  return field;
}

/**
 * The primary submit button, with a built-in loading state that
 * swaps its label and disables it — used for every "don't show a
 * blank screen, don't let a double-click fire the request twice"
 * requirement across all four pages.
 *
 * @param {{ label: string, loadingLabel?: string }} props
 * @returns {{ el: HTMLButtonElement, setLoading: (isLoading: boolean) => void }}
 */
export function createAuthSubmitButton({ label, loadingLabel = 'Working…' } = {}) {
  const spinner = createElement('span', { classNames: ['auth-spinner'], attrs: { 'aria-hidden': 'true' } });
  const labelEl = createElement('span', { text: label });

  const el = createElement('button', {
    classNames: ['auth-submit'],
    attrs: { type: 'submit' },
  }, [spinner, labelEl]);

  function setLoading(isLoading) {
    el.classList.toggle('is-loading', isLoading);
    el.disabled = isLoading;
    labelEl.textContent = isLoading ? loadingLabel : label;
  }

  return { el, setLoading };
}

/**
 * A "Don't have an account? Sign up" style footer row. Uses
 * data-router-link so a click stays inside services/router.service.js's
 * client-side navigation between the four auth pages (they share
 * rootId 'auth-app' — see config/routes.config.js) instead of a full
 * page reload, same mechanism VAULT/SEARCH already use for their pair.
 *
 * @param {{ prompt: string, linkText: string, href: string }} props
 * @returns {HTMLElement}
 */
export function createAuthFooterRow({ prompt, linkText, href }) {
  return createElement('p', { classNames: ['auth-footer-row'] }, [
    document.createTextNode(`${prompt} `),
    createElement('a', { attrs: { href, 'data-router-link': 'true' }, text: linkText }),
  ]);
}

export default {
  createAuthShell,
  createAuthField,
  createAuthPasswordField,
  createAuthSubmitButton,
  createAuthFooterRow,
};
