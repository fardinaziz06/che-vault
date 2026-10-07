import assert from 'node:assert/strict';
import { buildFolderResourceCounts, getDescendantFolderIds } from '../../utils/folderCounts.js';

const folders = [
  { id: 'root', parent_folder_id: null },
  { id: 'child-a', parent_folder_id: 'root' },
  { id: 'grandchild-a', parent_folder_id: 'child-a' },
  { id: 'child-b', parent_folder_id: 'root' },
  { id: 'other-root', parent_folder_id: null },
];

const resources = [
  { id: 'r-root', folder_id: 'root' },
  { id: 'r-a1', folder_id: 'child-a' },
  { id: 'r-a2', folder_id: 'grandchild-a' },
  { id: 'r-b1', folder_id: 'child-b' },
  { id: 'r-b2', folder_id: 'child-b' },
  { id: 'r-other', folder_id: 'other-root' },
];

const counts = buildFolderResourceCounts(resources, folders);
assert.equal(counts.root, 5, 'root must include direct + all descendant resources');
assert.equal(counts['child-a'], 2, 'child must include direct + deeper descendant resources');
assert.equal(counts['grandchild-a'], 1, 'leaf must count direct resources');
assert.equal(counts['child-b'], 2, 'sibling subtree must count independently');
assert.equal(counts['other-root'], 1, 'unrelated roots must not bleed into each other');

// Regression fixture matching the reported Economis case: the parent has no
// direct resources, while two child folders contain three each.
const economisFolders = [
  { id: 'economis', parent_folder_id: null },
  { id: 'econ-notes', parent_folder_id: 'economis' },
  { id: 'econ-problems', parent_folder_id: 'economis' },
];
const economisResources = [
  { id: 'e1', folder_id: 'econ-notes' },
  { id: 'e2', folder_id: 'econ-notes' },
  { id: 'e3', folder_id: 'econ-notes' },
  { id: 'e4', folder_id: 'econ-problems' },
  { id: 'e5', folder_id: 'econ-problems' },
  { id: 'e6', folder_id: 'econ-problems' },
];
const economisCounts = buildFolderResourceCounts(economisResources, economisFolders);
assert.equal(economisCounts.economis, 6, 'reported parent-with-two-child-folders regression must total all descendants');
assert.equal(economisCounts['econ-notes'], 3);
assert.equal(economisCounts['econ-problems'], 3);

const deep = getDescendantFolderIds('root', folders);
assert.deepEqual([...deep].sort(), ['child-a', 'child-b', 'grandchild-a'].sort());

// Malformed/cyclic folder data must not loop forever or double-count a resource.
const cyclicFolders = [
  { id: 'cycle-a', parent_folder_id: 'cycle-b' },
  { id: 'cycle-b', parent_folder_id: 'cycle-a' },
];
const cyclicCounts = buildFolderResourceCounts([{ id: 'cycle-resource', folder_id: 'cycle-a' }], cyclicFolders);
assert.equal(cyclicCounts['cycle-a'], 1);
assert.equal(cyclicCounts['cycle-b'], 1);

// Archive snapshots use a different resource-to-folder field and parent field,
// so the helper contract is also covered for its generic field argument.
const archiveFolders = [
  { id: 'archive-root', parent_archive_folder_id: null },
  { id: 'archive-child', parent_archive_folder_id: 'archive-root' },
];
const archiveCounts = buildFolderResourceCounts(
  [{ id: 'archive-resource', archive_folder_id: 'archive-child' }],
  archiveFolders,
  'archive_folder_id',
  'parent_archive_folder_id',
);
assert.equal(archiveCounts['archive-root'], 1, 'archive parent count must include descendant resources');
assert.equal(archiveCounts['archive-child'], 1, 'archive leaf count works with the generic resource field');



// Folderless Lab uploads use an explicit lab_section_id instead of folder_id.
// They must still appear in the fixed Lab section card totals.
const labFolders = [
  { id: 'lab-reports', parent_folder_id: null, is_system_folder: true },
  { id: 'lab-reports-subfolder', parent_folder_id: 'lab-reports', is_system_folder: false },
  { id: 'quiz-notes', parent_folder_id: null, is_system_folder: true },
];
const labResources = [
  { id: 'lab-direct-1', folder_id: null, lab_section_id: 'lab-reports' },
  { id: 'lab-direct-2', folder_id: null, lab_section_id: 'lab-reports' },
  { id: 'lab-foldered', folder_id: 'lab-reports-subfolder', lab_section_id: 'lab-reports' },
  { id: 'quiz-direct', folder_id: null, lab_section_id: 'quiz-notes' },
];
const labCounts = buildFolderResourceCounts(labResources, labFolders, 'folder_id', 'parent_folder_id', 'lab_section_id');
assert.equal(labCounts['lab-reports'], 3, 'Lab section must count direct and nested resources');
assert.equal(labCounts['quiz-notes'], 1, 'each Lab section must count its own folderless resources');

console.log('folder_counts.test.mjs: PASS');
