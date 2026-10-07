import assert from 'node:assert/strict';
import { createArchiveNavigationIndex } from '../../utils/archiveNavigation.js';

const tree = {
  folders: [
    { id: 'lab-root', parent_archive_folder_id: null, category_id: 'lab', academic_year_id: null, semester_id: null, is_system_folder: true },
    { id: 'econ', parent_archive_folder_id: null, category_id: 'provided', academic_year_id: 'year1', semester_id: 'sem1', is_system_folder: false },
    { id: 'econ-a', parent_archive_folder_id: 'econ', category_id: 'provided', academic_year_id: null, semester_id: null, is_system_folder: false },
    { id: 'econ-b', parent_archive_folder_id: 'econ', category_id: null, academic_year_id: null, semester_id: null, is_system_folder: false },
    { id: 'orphan-parent', parent_archive_folder_id: null, category_id: 'provided', academic_year_id: null, semester_id: null, is_system_folder: false, source_folder_id: 'source-orphan' },
    { id: 'orphan-child', parent_archive_folder_id: 'orphan-parent', category_id: null, academic_year_id: null, semester_id: null, is_system_folder: false },
    { id: 'subject-leaf', parent_archive_folder_id: null, category_id: 'provided', academic_year_id: null, semester_id: null, is_system_folder: false },
    { id: 'snapshot-context', parent_archive_folder_id: null, category_id: 'provided', academic_year_id: null, semester_id: null, is_system_folder: false },
    { id: 'lab-notes', parent_archive_folder_id: 'lab-root', category_id: 'lab', academic_year_id: 'year1', semester_id: 'sem1', is_system_folder: false },
  ],
  sourceFolders: [
    { id: 'source-orphan', parent_folder_id: null, category_id: 'provided', academic_year_id: 'year1', semester_id: 'sem1', is_system_folder: false },
  ],
  subjectContexts: [
    { id: 'subject-1', semester_id: 'sem1', academic_year_id: 'year1' },
  ],
  resources: [
    { id: 'r1', archive_folder_id: 'econ-a', category_id: 'provided' },
    { id: 'r2', archive_folder_id: 'econ-b', category_id: null },
    { id: 'r3', archive_folder_id: 'subject-leaf', category_id: 'provided', subject_id: 'subject-1' },
    { id: 'r4', archive_folder_id: 'orphan-child', category_id: 'provided' },
    { id: 'r5', archive_folder_id: 'snapshot-context', category_id: 'provided', academic_year_id: 'year1', semester_id: 'sem1' },
  ],
};

const index = createArchiveNavigationIndex(tree);

assert.equal(index.countResources({ categoryId: 'provided' }), 5);
assert.equal(index.countResources({ categoryId: 'provided', academicYearId: 'year1' }), 5);
assert.equal(index.countResources({ categoryId: 'provided', academicYearId: 'year1', semesterId: 'sem1' }), 5);
assert.deepEqual(index.getDirectResources('econ').map((r) => r.id), []);
assert.deepEqual(index.getChildFolders('econ').map((f) => f.id).sort(), ['econ-a', 'econ-b']);
assert.equal(index.folderResourceCounts.econ, 2);
assert.equal(index.folderResourceCounts['econ-a'], 1);
assert.equal(index.folderResourceCounts['econ-b'], 1);
assert.equal(index.folderResourceCounts['orphan-parent'], 1);
assert.deepEqual(index.getResourcesOutsideFolders(['econ', 'orphan-parent', 'subject-leaf'], { categoryId: 'provided', academicYearId: 'year1', semesterId: 'sem1' }).map((r) => r.id), ['r5']);
assert.equal(index.resources.find((r) => r.id === 'r5').effective_academic_year_id, 'year1');
assert.equal(index.resources.find((r) => r.id === 'r5').effective_semester_id, 'sem1');

// Missing snapshot context is recoverable from a surviving source folder.
assert.equal(index.getFolderContext('orphan-parent').academicYearId, 'year1');
assert.equal(index.getFolderContext('orphan-parent').semesterId, 'sem1');

// Missing folder context is also recoverable from subject metadata when the
// snapshot and source-folder row are both incomplete.
assert.equal(index.resources.find((r) => r.id === 'r3').effective_academic_year_id, 'year1');
assert.equal(index.resources.find((r) => r.id === 'r3').effective_semester_id, 'sem1');

const labContext = index.getFolderContext('lab-notes');
assert.deepEqual(labContext, {
  categoryId: 'lab',
  academicYearId: 'year1',
  semesterId: 'sem1',
  labSectionId: 'lab-root',
});

assert.deepEqual(index.getAcademicYearIds('provided').sort(), ['year1']);
assert.deepEqual(index.getSemesterIds('provided', 'year1').sort(), ['sem1']);
assert.ok(index.getFoldersAt({ categoryId: 'provided', academicYearId: 'year1', semesterId: 'sem1' }).some((folder) => folder.id === 'orphan-parent'));
assert.ok(index.getFoldersAt({ categoryId: 'provided', academicYearId: 'year1', semesterId: 'sem1' }).some((folder) => folder.id === 'subject-leaf'));

console.log('archive_navigation.test.mjs: PASS');
