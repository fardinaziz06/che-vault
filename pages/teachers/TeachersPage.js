/**
 * pages/teachers/TeachersPage.js
 * ─────────────────────────────────────────────────────────────────
 * Controller for /pages/teachers — the public Department Teacher
 * Directory (UI Polish phase, spec §12).
 *
 * Deliberately simpler than its closest sibling, pages/students/
 * StudentsPage.js: no search field, no batch filter, no claim flow —
 * spec §12 asks for a plain directory (Name/Email/Photo/Title only,
 * one flat list), not a searchable one. Same page shell shape
 * (BasePage, home link, eyebrow, grid, skeleton → real cards or
 * EmptyState) minus the toolbar StudentsPage.js needs and this page
 * doesn't.
 *
 * FEATURE 4 (Larger Teacher Profile Popout) made every card clickable
 * — see openProfileModal()/TeacherProfileModal.js below, the same
 * pattern pages/students/StudentsPage.js just gained for FEATURE 3.
 * ─────────────────────────────────────────────────────────────────
 */

import { BasePage } from '../common/BasePage.js';
import { getTeachers } from '../../services/index.js';
import { createTeacherCard } from '../../components/teachers/TeacherCard.js';
import { createTeacherProfileModal } from '../../components/teachers/TeacherProfileModal.js';
import { createEmptyState } from '../../components/common/EmptyState.js';
import { createElement, removeChildren } from '../../utils/dom.js';
import { logger } from '../../utils/logger.js';

const SKELETON_COUNT = 6;

export class TeachersPage extends BasePage {
  constructor() {
    super({ title: 'Teachers' });
  }

  async mount(container) {
    removeChildren(container);

    const page = createElement('div', { classNames: ['teachers-page'] });

    const header = createElement('div', { classNames: ['teachers-header'] });
    header.appendChild(createElement('a', {
      classNames: ['teachers-home-link'],
      attrs: { href: '/' },
      text: '← ChE Vault',
    }));
    header.appendChild(createElement('div', { classNames: ['teachers-eyebrow'], text: 'DEPARTMENT' }));
    header.appendChild(createElement('h1', { text: 'Teachers' }));
    header.appendChild(createElement('p', {
      classNames: ['teachers-subtitle'],
      text: 'Faculty of the Department of Chemical Engineering, RUET.',
    }));
    page.appendChild(header);

    const main = createElement('div', { classNames: ['teachers-main'] });
    const grid = createElement('div', { classNames: ['teachers-grid'], attrs: { 'aria-live': 'polite' } });
    main.appendChild(grid);
    page.appendChild(main);

    container.appendChild(page);

    /**
     * FEATURE 4. Appended to `main` (present for this whole mount()
     * call) rather than `grid`, so the modal is unaffected by
     * anything that re-renders the grid.
     * @param {object} teacher
     */
    function openProfileModal(teacher) {
      main.appendChild(createTeacherProfileModal(teacher));
    }

    this._renderSkeleton(grid);

    const result = await getTeachers({ activeOnly: true });
    if (!result.success) {
      logger.warn('[TeachersPage] getTeachers() failed:', result.error);
    }
    const teachers = result.success ? result.data : [];

    removeChildren(grid);
    if (!teachers.length) {
      grid.appendChild(createEmptyState({
        icon: '🎓',
        title: 'No teachers listed yet',
        message: 'The department directory will appear here once it’s been added.',
      }));
      return;
    }

    teachers.forEach((teacher) => grid.appendChild(createTeacherCard(teacher, { onOpenProfile: openProfileModal })));
  }

  _renderSkeleton(grid) {
    removeChildren(grid);
    for (let i = 0; i < SKELETON_COUNT; i++) {
      const card = createElement('div', { classNames: ['teacher-card', 'teacher-card--skeleton'] });
      card.appendChild(createElement('div', {
        classNames: ['avatar', 'skeleton-block'],
        attrs: { style: 'width:64px;height:64px' },
      }));
      const body = createElement('div', { classNames: ['teacher-card-body'] });
      body.appendChild(createElement('div', { classNames: ['skeleton-block'], attrs: { style: 'width:140px;height:15px' } }));
      body.appendChild(createElement('div', { classNames: ['skeleton-block'], attrs: { style: 'width:100px;height:11px;margin-top:6px' } }));
      body.appendChild(createElement('div', { classNames: ['skeleton-block'], attrs: { style: 'width:160px;height:11px;margin-top:6px' } }));
      card.appendChild(body);
      grid.appendChild(card);
    }
  }

  unmount() {
    // No subscriptions, timers, or object URLs to release.
  }
}

export default TeachersPage;
