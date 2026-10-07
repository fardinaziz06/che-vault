/**
 * components/common/AppShellChrome.js
 * ─────────────────────────────────────────────────────────────────
 * Milestone 2.3 (Single Page Application Conversion) — Part 1 asks
 * for a "Global overlays" layer and a "Notification container" that
 * stay mounted across navigation, and Part 6 asks for a loading
 * indicator instead of a blank screen during a transition. Two of
 * those three already existed before this milestone and are
 * untouched: the Admin Console's mobile-sidebar backdrop
 * (layouts/AdminLayout.js's `overlay`) and the dashboard's own
 * dialogs (components/dashboard/*Dialog.js). This file adds the
 * pieces that had no home anywhere: a slim top-of-page navigation
 * progress bar and a toast-style notification container.
 *
 * Both attach to `document.body`, not a page's own root element —
 * deliberately outside anything services/router.service.js ever
 * swaps, so they survive a content change instead of being cleared by
 * one. ensureAppShellChrome() is idempotent (checks for its own
 * elements by id before creating them) so it's safe to call from
 * every page that activates the router, the same way router.init()
 * itself is already called from each one.
 *
 * This is one factory returning a small controller object rather than
 * components/README.md's usual "factory returns one HTMLElement"
 * shape, since it manages two independent, singleton, document-level
 * elements plus behaviour (show/hide/notify) rather than one
 * embeddable piece of UI a page mounts into its own content.
 *
 * Styling lives in styles/base.css (the shared stylesheet every page
 * but the homepage already links) under a "Milestone 2.3 — App Shell
 * Chrome" heading, using the same --teal/--surface/--border2 tokens
 * as everything else, so nothing here introduces a new visual
 * language — see that file.
 * ─────────────────────────────────────────────────────────────────
 */

import { createElement } from '../../utils/dom.js';

const PROGRESS_ID = 'app-nav-progress';
const NOTIFICATIONS_ID = 'app-notifications';
const CONTENT_ENTER_CLASS = 'route-content-enter';

const HOME_ICON_SVG = `
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="M3.5 10.75 12 3.5l8.5 7.25" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M5.75 9.4V20h12.5V9.4" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>
    <path d="M9.5 20v-5.5h5V20" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>
  </svg>
`;

let progressHideTimer = null;

function buildProgressEl() {
  const bar = createElement('span', { classNames: ['app-nav-progress-bar'] });
  return createElement('div', {
    classNames: ['app-nav-progress'],
    attrs: { id: PROGRESS_ID, 'aria-hidden': 'true' },
  }, [bar]);
}

function buildNotificationsEl() {
  return createElement('div', {
    classNames: ['app-notification-container'],
    attrs: { id: NOTIFICATIONS_ID, role: 'status', 'aria-live': 'polite', 'aria-atomic': 'true' },
  });
}


/**
 * Ensures the shell chrome exists in the current document (building it
 * on first call, reusing it on any later call) and returns a small
 * controller for it.
 *
 * @returns {{
 *   showProgress: () => void,
 *   hideProgress: () => void,
 *   notify: (message: string, options?: { type?: 'info'|'warning'|'error', duration?: number }) => void,
 * }}
 */
export function ensureAppShellChrome() {
  let progressEl = document.getElementById(PROGRESS_ID);
  if (!progressEl) {
    progressEl = buildProgressEl();
    document.body.appendChild(progressEl);
  }

  let notificationsEl = document.getElementById(NOTIFICATIONS_ID);
  if (!notificationsEl) {
    notificationsEl = buildNotificationsEl();
    document.body.appendChild(notificationsEl);
  }


  return {
    /** Call right before starting a client-side navigation attempt. */
    showProgress() {
      clearTimeout(progressHideTimer);
      progressEl.classList.remove('is-done');
      void progressEl.offsetWidth; // reflow: restarts the width transition on a fast repeat navigation
      progressEl.classList.add('is-active');
    },

    /** Call once the next page has mounted (or the attempt gave up). */
    hideProgress() {
      progressEl.classList.add('is-done');
      progressHideTimer = setTimeout(() => {
        progressEl.classList.remove('is-active', 'is-done');
      }, 200);
    },

    /**
     * A small, self-dismissing toast. Used today by
     * services/router.service.js for the one case that's otherwise
     * silent — a client-side navigation attempt failing and quietly
     * falling back to a full reload — so that fallback is a visible,
     * non-blocking note instead of only a console warning. Available
     * for any future feature that needs one; see this file's own
     * header.
     */
    notify(message, { type = 'info', duration = 4000 } = {}) {
      if (!message) return;

      const toast = createElement('div', {
        classNames: ['app-notification', `app-notification--${type}`],
        text: message,
      });
      notificationsEl.appendChild(toast);

      requestAnimationFrame(() => toast.classList.add('is-visible'));

      setTimeout(() => {
        toast.classList.remove('is-visible');
        setTimeout(() => toast.remove(), 200);
      }, duration);
    },
  };
}

/**
 * Plays a short, subtle fade-in on `el` — freshly-swapped route
 * content settling into place instead of popping in abruptly. Spec
 * Part 5 ("prepare architecture for future animations") without
 * inventing a new one: this is the one this milestone actually needs
 * (a content swap has to look like *something*), kept deliberately
 * small. Automatically a no-op under prefers-reduced-motion — that
 * media query already zeroes out every animation/transition duration
 * site-wide in styles/base.css, so nothing extra is needed here.
 *
 * Safe to call every time content changes: removing the class before
 * re-adding it (with a forced reflow in between) restarts the
 * animation even if the previous one hadn't finished.
 *
 * @param {HTMLElement} el
 */
export function playContentEnterTransition(el) {
  if (!el) return;
  el.classList.remove(CONTENT_ENTER_CLASS);
  void el.offsetWidth; // reflow, see above
  el.classList.add(CONTENT_ENTER_CLASS);
}

export default ensureAppShellChrome;
