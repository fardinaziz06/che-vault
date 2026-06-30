/**
 * utils/dom.js
 * Small, generic DOM helpers shared across future pages/components.
 * Nothing here is page- or content-specific.
 */

export const qs = (selector, scope = document) => scope.querySelector(selector);

export const qsa = (selector, scope = document) => Array.from(scope.querySelectorAll(selector));

/**
 * Create a DOM element without using innerHTML for untrusted content.
 *   createElement('div', { classNames: ['card'], text: 'Hello' }, [child1, child2])
 */
export function createElement(tag, { attrs = {}, classNames = [], text, html } = {}, children = []) {
  const el = document.createElement(tag);

  Object.entries(attrs).forEach(([key, value]) => {
    if (value !== undefined && value !== null) el.setAttribute(key, value);
  });

  if (classNames.length) el.classList.add(...classNames);
  if (text !== undefined) el.textContent = text;
  if (html !== undefined) el.innerHTML = html; // caller's responsibility to sanitize
  children.forEach((child) => child && el.appendChild(child));

  return el;
}

export function removeChildren(el) {
  while (el.firstChild) el.removeChild(el.firstChild);
}

/** Adds an event listener and returns a function that removes it. */
export function on(target, event, handler, options) {
  target.addEventListener(event, handler, options);
  return () => target.removeEventListener(event, handler, options);
}

export function debounce(fn, wait = 200) {
  let timeoutId;
  return (...args) => {
    clearTimeout(timeoutId);
    timeoutId = setTimeout(() => fn(...args), wait);
  };
}

export function throttle(fn, limit = 200) {
  let inThrottle = false;
  return (...args) => {
    if (inThrottle) return;
    inThrottle = true;
    fn(...args);
    setTimeout(() => { inThrottle = false; }, limit);
  };
}
