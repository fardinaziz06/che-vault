import assert from 'node:assert/strict';
import fs from 'node:fs';

const vaultSource = fs.readFileSync(new URL('../../pages/vault/VaultPage.js', import.meta.url), 'utf8');
const searchSource = fs.readFileSync(new URL('../../pages/search/SearchPage.js', import.meta.url), 'utf8');

assert.ok(
  vaultSource.includes("import { buildFolderResourceCounts } from '../../utils/folderCounts.js';"),
  'VaultPage must import the shared folder-count helper',
);

const renderDispatch = vaultSource.match(/async function render\(\) \{[\s\S]*?if \(currentToken !== renderToken\) return;/)?.[0] ?? '';
const archiveDispatchIndex = renderDispatch.indexOf('if (state.archiveBatchId) nextPanel = await renderArchive();');
const liveCategoryDispatchIndex = renderDispatch.indexOf("else nextPanel = await renderActiveCategory(categoriesBySlug.get(state.category));");
assert.ok(archiveDispatchIndex >= 0, 'Vault render dispatcher must recognize archiveBatchId as a dedicated mode');
assert.ok(liveCategoryDispatchIndex > archiveDispatchIndex, 'live category rendering must happen after the archive mode guard');

assert.doesNotMatch(
  vaultSource,
  /href: `\/pages\/vault\?semester=/,
  'Vault semester cards must not point back to the retired Vault semester view',
);
assert.ok(
  vaultSource.includes("href: `/pages/search?semester=${encodeURIComponent(semester.id)}`"),
  'Vault semester cards must target Search with the semester id',
);

assert.match(
  searchSource,
  /const semesterQuery = new URLSearchParams\(window\.location\.search\)\.get\('semester'\) \|\| '';/,
  'SearchPage must parse the semester deep-link',
);
assert.match(
  searchSource,
  /if \(state\.semester && resource\.semester_id !== state\.semester\) return false;/,
  'SearchPage must apply the semester deep-link as a resource filter',
);
assert.ok(
  searchSource.includes('state = { ...state, ...nextState };'),
  'SearchPage visible filter changes must preserve the deep-linked semester',
);
assert.match(searchSource, /getFolderCatalog\(\)/, 'SearchPage must load the real Vault folder catalog');
assert.match(searchSource, /getFullAcademicStructure\(\)/, 'SearchPage must load the live semester structure');
assert.match(searchSource, /folder: ''/, 'Search state must include a folder filter');
assert.match(searchSource, /semester: ''/, 'Search state must include a semester filter');
assert.doesNotMatch(searchSource, /state\.subject/);
assert.doesNotMatch(searchSource, /state\.fileType/);
assert.match(searchSource, /getFolderOptions\(state\.category\)/, 'Folder options must follow the selected category');

console.log('vault_navigation.test.mjs: PASS');
