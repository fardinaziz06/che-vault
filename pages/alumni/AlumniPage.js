/**
 * pages/alumni/AlumniPage.js
 * ─────────────────────────────────────────────────────────────────
 * Controller for /pages/alumni — the public Alumni Directory (Alumni +
 * navigation update). Anyone can use it, signed in or not: it makes no
 * auth call at all, and `alumni` is publicly readable
 * (database/migrations/024_alumni_directory.sql).
 *
 * Shape: the same page shell as pages/students/StudentsPage.js and
 * pages/teachers/TeachersPage.js (BasePage, home link, eyebrow, skeleton
 * → real cards or EmptyState), with StudentsPage's "fetch once, filter
 * in memory" search + batch filter — sized for a directory of this
 * scale (no server-side search, no pagination). If the dataset ever
 * outgrows that, filterAlumni() below is the one function to move
 * server-side; the toolbar and cards don't change.
 *
 * Alumni are NOT students: this page shares no data, service or state
 * with the Student Directory — see services/alumni.service.js.
 *
 * Every card opens a larger profile popout (AlumniProfileModal.js),
 * the same pattern the Student and Teacher directories use.
 * ─────────────────────────────────────────────────────────────────
 */

import { BasePage } from '../common/BasePage.js';
import { getAlumni } from '../../services/index.js';
import { createAlumniCard } from '../../components/alumni/AlumniCard.js';
import { createAlumniProfileModal } from '../../components/alumni/AlumniProfileModal.js';
import { createAlumniToolbar } from '../../components/alumni/AlumniToolbar.js';
import { createEmptyState } from '../../components/common/EmptyState.js';
import { createElement, removeChildren } from '../../utils/dom.js';
import { logger } from '../../utils/logger.js';

const SKELETON_COUNT = 6;

/**
 * Pure in-memory filter over the loaded records: batch (exact year)
 * AND a case-insensitive substring match across the searchable fields.
 */
function filterAlumni(alumni, { search, year }) {
  const query = search.trim().toLowerCase();
  return alumni.filter((a) => {
    if (year && String(a.graduation_year) !== year) return false;
    if (!query) return true;
    const haystack = [
      a.full_name, a.current_position, a.organization, a.specialization,
      a.location, a.higher_studies, a.graduation_year,
    ].filter(Boolean).join(' ').toLowerCase();
    return haystack.includes(query);
  });
}

export class AlumniPage extends BasePage {
  constructor() {
    super({ title: 'Alumni' });
  }

  async mount(container) {
    removeChildren(container);

    const page = createElement('div', { classNames: ['alumni-page'] });

    const header = createElement('div', { classNames: ['alumni-header'] });
    header.appendChild(createElement('a', {
      classNames: ['alumni-home-link'],
      attrs: { href: '/' },
      text: '← ChE Vault',
    }));
    header.appendChild(createElement('div', { classNames: ['alumni-eyebrow'], text: 'DEPARTMENT' }));
    header.appendChild(createElement('h1', { text: 'Alumni' }));
    header.appendChild(createElement('p', {
      classNames: ['alumni-subtitle'],
      text: 'Graduates of the Department of Chemical Engineering, RUET — where they are and what they do now.',
    }));
    page.appendChild(header);

    const main = createElement('div', { classNames: ['alumni-main'] });
    page.appendChild(main);
    container.appendChild(page);

    await this._loadAndRender(main);
  }

  /** Fetches the directory and renders skeleton → toolbar + grid (or an empty/error state) into `mainEl`. */
  async _loadAndRender(mainEl) {
    removeChildren(mainEl);

    const gridEl = createElement('div', { classNames: ['alumni-grid'], attrs: { 'aria-live': 'polite' } });
    this._renderSkeleton(gridEl);
    mainEl.appendChild(gridEl);

    const result = await getAlumni({ activeOnly: true });

    if (!result.success) {
      logger.warn('[AlumniPage] getAlumni() failed:', result.error);
      removeChildren(gridEl);
      gridEl.appendChild(createEmptyState({
        icon: '⚠️',
        title: 'Couldn’t load the alumni directory.',
        message: 'Please check your connection and try again.',
        actionLabel: 'Retry',
        onAction: () => this._loadAndRender(mainEl),
      }));
      return;
    }

    const allAlumni = result.data;

    // Nothing listed yet: no point offering a search box over an empty directory.
    if (!allAlumni.length) {
      removeChildren(gridEl);
      gridEl.appendChild(createEmptyState({
        icon: '🎓',
        title: 'No alumni listed yet',
        message: 'The alumni directory will appear here once it’s been added.',
      }));
      return;
    }

    // ── Toolbar + status line, inserted above the grid ──
    let state = { search: '', year: '' };

    const years = [...new Set(allAlumni.map((a) => a.graduation_year))].sort((a, b) => b - a);
    const toolbar = createAlumniToolbar({
      batchOptions: years.map((y) => ({ value: String(y), label: String(y) })),
      onChange: (next) => { state = next; renderGrid(); },
    });
    const statusEl = createElement('div', {
      classNames: ['alumni-status'],
      attrs: { role: 'status', 'aria-live': 'polite' },
    });
    mainEl.insertBefore(toolbar.el, gridEl);
    mainEl.insertBefore(statusEl, gridEl);

    const openProfileModal = (alumni) => {
      mainEl.appendChild(createAlumniProfileModal(alumni));
    };

    const handleResetFilters = () => {
      state = { search: '', year: '' };
      toolbar.setState(state);
      renderGrid();
    };

    function renderGrid() {
      const visible = filterAlumni(allAlumni, state);
      removeChildren(gridEl);

      if (visible.length === 0) {
        gridEl.appendChild(createEmptyState({
          icon: '🔍',
          title: 'No matching alumni.',
          message: 'Try a different search term or batch.',
          actionLabel: 'Reset Filters',
          onAction: handleResetFilters,
        }));
      } else {
        visible.forEach((alumni) => gridEl.appendChild(createAlumniCard(alumni, { onOpenProfile: openProfileModal })));
      }

      const total = allAlumni.length;
      statusEl.textContent = `Showing ${visible.length} of ${total} alumni`;
    }

    renderGrid();
  }

  _renderSkeleton(grid) {
    removeChildren(grid);
    for (let i = 0; i < SKELETON_COUNT; i++) {
      const card = createElement('div', { classNames: ['alumni-card', 'alumni-card--skeleton'], attrs: { 'aria-hidden': 'true' } });
      const header = createElement('div', { classNames: ['alumni-card-header'] });
      header.appendChild(createElement('div', {
        classNames: ['avatar', 'skeleton-block'],
        attrs: { style: 'width:64px;height:64px' },
      }));
      const heading = createElement('div', { classNames: ['alumni-card-heading'] });
      heading.appendChild(createElement('div', { classNames: ['skeleton-block'], attrs: { style: 'width:140px;height:15px' } }));
      heading.appendChild(createElement('div', { classNames: ['skeleton-block'], attrs: { style: 'width:70px;height:11px;margin-top:6px' } }));
      header.appendChild(heading);
      card.appendChild(header);
      card.appendChild(createElement('div', { classNames: ['skeleton-block'], attrs: { style: 'width:170px;height:12px' } }));
      card.appendChild(createElement('div', { classNames: ['skeleton-block'], attrs: { style: 'width:120px;height:11px' } }));
      grid.appendChild(card);
    }
  }

  unmount() {
    // No subscriptions, timers, or object URLs to release.
  }
}

export default AlumniPage;
