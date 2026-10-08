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
  /restoreSearchState\(getFilterState\('search'\), window\.location\.search\)/,
  'SearchPage must restore saved filters and the semester deep-link through the null-safe restoreSearchState()',
);
assert.match(
  searchSource,
  /new URLSearchParams\(urlSearch\)\.get\('semester'\) \|\| ''/,
  'restoreSearchState must parse the semester deep-link',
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


// ─────────────────────────────────────────────────────────────────
// Archive navigation BEHAVIOUR. The assertions above read source; these
// run the real VaultPage against fake archive data (support/appHarness.mjs)
// and click through it the way a student does.
// ─────────────────────────────────────────────────────────────────
const { readFileSync: readSource } = await import('node:fs');
const { withHarness, healthyServices, makeLibraryFixture, createVaultDriver, createRunner } = await import('./support/appHarness.mjs');
const archiveRunner = createRunner('vault_navigation.test.mjs (Archive behaviour)');

const ARCHIVE_NAV = ['Back to Resources', 'Back to Archive', 'Previous'];
const LAB_SECTIONS = ['Lab Notes', 'Quiz Notes', 'Lab Reports'];
const pickView = ({ category, labSectionId, yearId, semesterId, folderId, archiveBatchId }) => (
  { category, labSectionId, yearId, semesterId, folderId, archiveBatchId }
);

async function inArchive(fn) {
  const fx = makeLibraryFixture();
  return withHarness({ url: 'http://localhost:5500/pages/vault', services: healthyServices(fx) }, async (h) => fn(await createVaultDriver(h), h));
}
async function openBatch(v, batchName = 'Batch 2019') {
  await v.clickCard('Archive');
  await v.clickCard(batchName);
}
async function openLabFolder(v, folderName) {
  await v.clickCard('Lab');
  await v.clickCard('Lab Notes');
  await v.clickFirstCard(); // year
  await v.clickFirstCard(); // semester
  if (folderName) await v.clickCard(folderName); else await v.clickFirstCard(); // the batch's own folder
}
const depths = {
  'category level': async (v) => { await v.clickCard('Lab'); },
  'Lab section': async (v) => { await v.clickCard('Lab'); await v.clickCard('Lab Notes'); },
  'Lab folder': async (v) => { await openLabFolder(v); },
  'Books semester': async (v) => { await v.clickCard('Books'); await v.clickFirstCard(); await v.clickFirstCard(); },
};

await archiveRunner.test('Archive detail pages show Back to Resources | Back to Archive | Previous — all visible, even at the category level', async () => {
  for (const category of ['Lab', 'Books']) {
    await inArchive(async (v) => {
      await openBatch(v);
      await v.clickCard(category);
      assert.deepEqual(v.nav().map((b) => b.label), ARCHIVE_NAV, `${category}: order`);
      assert.deepEqual(v.visibleNav(), ARCHIVE_NAV, `${category}: Previous is visible at the category level`);
    });
  }
});

await archiveRunner.test('Back to Resources always returns to the main Vault', async () => {
  for (const [label, go] of Object.entries(depths)) {
    await inArchive(async (v) => {
      await openBatch(v);
      await go(v);
      await v.clickNav('Back to Resources');
      assert.equal(v.view().category, '', `${label}: main Vault`);
      assert.equal(v.view().archiveBatchId, '', `${label}: no batch left over`);
      assert.ok(v.cards().includes('Archive') && v.cards().includes('Books'), `${label}: category hub is shown`);
    });
  }
});

await archiveRunner.test('Back to Archive always returns to the CURRENT batch, from every depth', async () => {
  for (const [label, go] of Object.entries(depths)) {
    await inArchive(async (v) => {
      await openBatch(v, 'Batch 2020');
      await go(v);
      await v.clickNav('Back to Archive');
      assert.deepEqual(pickView(v.view()), { category: 'archive', labSectionId: '', yearId: '', semesterId: '', folderId: '', archiveBatchId: 'b2' }, label);
      assert.deepEqual([...v.cards()].sort(), ['Books', 'Lab'], `${label}: that batch's categories`);
      assert.deepEqual(v.visibleNav(), ['Back to Archive'], `${label}: batch page shows only Back to Archive`);
    });
  }
});

await archiveRunner.test('Previous climbs exactly one level at a time, from a folder up to the batch', async () => {
  await inArchive(async (v) => {
    await openBatch(v);
    await openLabFolder(v, 'Week 1');
    const at = (extra) => ({ category: 'lab', labSectionId: '', yearId: '', semesterId: '', folderId: '', archiveBatchId: 'b1', ...extra });
    assert.deepEqual(pickView(v.view()), at({ labSectionId: 'af-labnotes-1', yearId: 'y1', semesterId: 's1', folderId: 'af-week-1' }));
    const levels = [
      at({ labSectionId: 'af-labnotes-1', yearId: 'y1', semesterId: 's1' }), // semester folders
      at({ labSectionId: 'af-labnotes-1', yearId: 'y1' }),                   // year semesters
      at({ labSectionId: 'af-labnotes-1' }),                                 // Lab Notes years
      at({}),                                                                // Lab sections (category level)
    ];
    for (const expected of levels) {
      await v.clickNav('Previous');
      assert.deepEqual(pickView(v.view()), expected);
      assert.ok(v.visibleNav().includes('Previous'), 'Previous stays available inside the category');
    }
    assert.deepEqual(v.cards(), LAB_SECTIONS);
    await v.clickNav('Previous'); // from the category level: up to the batch
    assert.deepEqual(pickView(v.view()), { category: 'archive', labSectionId: '', yearId: '', semesterId: '', folderId: '', archiveBatchId: 'b1' });
    assert.deepEqual(v.visibleNav(), ['Back to Archive']);
  });
});

await archiveRunner.test('Archive → Batch → Lab → Lab Notes → Folder → Back to Archive → Lab starts fresh', async () => {
  await inArchive(async (v) => {
    await openBatch(v);
    await openLabFolder(v, 'Week 1');
    await v.clickNav('Back to Archive');
    await v.clickCard('Lab');
    assert.deepEqual(v.cards(), LAB_SECTIONS, 'Lab sections — not the previous folder, year or semester');
    assert.deepEqual(pickView(v.view()), { category: 'lab', labSectionId: '', yearId: '', semesterId: '', folderId: '', archiveBatchId: 'b1' });
    assert.deepEqual(v.visibleNav(), ARCHIVE_NAV);
  });
});

await archiveRunner.test('re-entering any category from the batch starts fresh (Lab twice, Lab then Books, Books twice)', async () => {
  await inArchive(async (v) => {
    await openBatch(v);
    await openLabFolder(v, 'Week 1');
    await v.clickNav('Back to Archive');
    await v.clickCard('Books');
    assert.deepEqual(v.cards(), ['1st Year'], 'Books starts at its years, not inside the Lab folder');
    assert.deepEqual(pickView(v.view()), { category: 'books', labSectionId: '', yearId: '', semesterId: '', folderId: '', archiveBatchId: 'b1' });
    await v.clickFirstCard(); await v.clickFirstCard(); await v.clickCard('Thermo');
    await v.clickNav('Back to Archive');
    await v.clickCard('Books');
    assert.deepEqual(v.cards(), ['1st Year']);
    await v.clickNav('Back to Archive');
    await v.clickCard('Lab');
    assert.deepEqual(v.cards(), LAB_SECTIONS);
  });
});

await archiveRunner.test('the Archive state helpers always start from the defaults', async () => {
  await inArchive(async (v) => {
    const { createArchiveBatchRootState, createArchiveCategoryEntryState } = v.module;
    const blank = { yearId: '', semesterId: '', folderId: '', labSectionId: '' };
    assert.deepEqual(createArchiveCategoryEntryState('lab', 'b1'), { category: 'lab', archiveBatchId: 'b1', ...blank });
    assert.deepEqual(createArchiveBatchRootState('b1'), { category: 'archive', archiveBatchId: 'b1', ...blank });
    assert.deepEqual(createArchiveBatchRootState(), { category: 'archive', archiveBatchId: '', ...blank });
  });
});

await archiveRunner.test('the Vault Archive pages carry no search wording', () => {
  const source = readSource(new URL('../../pages/vault/VaultPage.js', import.meta.url), 'utf8');
  const start = source.indexOf('async function renderArchive');
  const end = source.indexOf('\n    }\n', start); // closing brace of renderArchive()
  assert.ok(start > 0 && end > start, 'located the Archive renderer');
  assert.doesNotMatch(source.slice(start, end), /search/i);
});

await archiveRunner.test('the Archive hub shows just the "Archive" heading — no "Browse historical resources by Batch." line', async () => {
  const source = readSource(new URL('../../pages/vault/VaultPage.js', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /Browse historical resources/);
  await inArchive(async (v, h) => {
    await v.clickCard('Archive');
    const header = h.root.querySelector('.resources-hub > .resources-hub-header');
    assert.ok(header, 'Archive hub header');
    assert.equal(header.querySelector('h2').textContent, 'Archive');
    assert.equal(header.querySelectorAll('p').length, 0, 'no helper paragraph beside the heading');
    assert.ok(!h.root.textContent.includes('Browse historical resources'));
    assert.deepEqual(v.cards(), ['Batch 2019', 'Batch 2020'], 'batch cards are unchanged');
    assert.deepEqual(v.visibleNav(), ['Back to Resources']);
  });
});

archiveRunner.finish();

if (!process.exitCode) console.log('vault_navigation.test.mjs: PASS');
