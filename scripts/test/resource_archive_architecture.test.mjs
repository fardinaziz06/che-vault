import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (file) => fs.readFileSync(file, 'utf8');
const migration = read('database/migrations/031_resource_locations_independent_archive.sql');
const resourceService = read('services/resource.service.js');
const uploadDialog = read('components/dashboard/UploadResourceDialog.js');
const archiveService = read('services/archive.service.js');
const adminArchive = read('pages/admin/AdminArchivePage.js');
const adminResources = read('pages/admin/AdminResourcesPage.js');
const vault = read('pages/vault/VaultPage.js');
const statsService = read('services/stats.service.js');
const homepage = read('index.html');
const migration032 = read('database/migrations/032_archive_lab_mapping_repair.sql');

assert.match(migration, /ADD COLUMN IF NOT EXISTS academic_year_id/);
assert.match(migration, /ALTER COLUMN source_resource_id SET NOT NULL/);
assert.match(migration, /FOREIGN KEY \(source_resource_id\) REFERENCES public\.resources\(id\) ON DELETE CASCADE/);
assert.match(migration, /ALTER COLUMN archive_folder_id DROP NOT NULL/);
assert.match(migration, /DROP FUNCTION IF EXISTS public\.archive_resource_to_batch\(UUID, UUID\)/);
assert.match(migration, /DROP FUNCTION IF EXISTS public\.restore_resource_from_archive\(UUID, UUID\)/);
assert.match(migration, /CREATE OR REPLACE FUNCTION public\.create_archive_folder/);
assert.match(migration, /CREATE OR REPLACE FUNCTION public\.archive_folder_to_batch/);
assert.match(migration, /CREATE OR REPLACE FUNCTION public\.get_public_resource_counts/);
assert.match(resourceService, /const required = \['category_id', 'academic_year_id', 'semester_id', 'title'\]/);
assert.match(uploadDialog, /Folder is optional/);
assert.match(archiveService, /export async function createDirectArchiveResource/);
assert.match(archiveService, /export async function deleteArchivedResource/);
assert.match(archiveService, /export async function updateArchiveFolder/);
assert.match(archiveService, /export async function deleteArchiveFolder/);
assert.match(adminArchive, /\+ Upload to Archive/);
assert.match(adminArchive, /text: 'Delete'/);
assert.match(adminResources, /text: 'Archive Folder'/);
assert.doesNotMatch(vault, /Search archived resources/);
assert.doesNotMatch(vault, /searchArchiveResources/);
assert.match(migration032, /get_public_resource_counts_v2/);
assert.match(migration032, /restore_lab_section_id/);
assert.match(migration032, /archive_folders parent/);
assert.match(statsService, /client\.rpc\('get_public_resource_counts_v2'\)/);
assert.match(homepage, /get_public_resource_counts_v2\(\)/);
assert.match(homepage, /totalResourcesEverywhere = publicCounts\?\.total_resources \?\? null/);
assert.match(homepage, /getStudentCount\(\)/, 'Homepage must use the exact students.id COUNT');
assert.doesNotMatch(homepage, /getStudents\(/, 'Homepage must not derive its headcount from the embedded student rows');
assert.match(homepage, /const studentCount = studentCountResult\.success \? studentCountResult\.data : null;/);
assert.match(homepage, /\{ num: studentCount,/, 'The Students stat must render the authoritative count');

assert.match(homepage, /countsAvailable = Array\.isArray\(publicCounts\?\.by_semester\)/);
assert.match(uploadDialog, /No folder — place directly here/);
const archiveDialog = read('components/dashboard/ArchiveResourceDialog.js');
assert.match(archiveDialog, /role: 'button'/);
assert.match(archiveDialog, /hidden: ''/);
assert.match(archiveDialog, /Drag & drop a file here, or click to browse/);
assert.doesNotMatch(archiveDialog, /style: INPUT, accept:/);
assert.doesNotMatch(uploadDialog, /value: '', disabled: ''[^\n]*No folder/);
assert.match(archiveService, /const sourceIds = \[\.\.\.new Set\(rows\.map\(\(row\) => row\.source_resource_id/);
assert.match(archiveService, /getArchiveResources\.liveResources/);
assert.match(archiveService, /placementCleanup/);
assert.match(adminArchive, /archive_resource_id: resource\.id/);
assert.match(adminArchive, /deleteArchivedResource\(resource\.archive_resource_id \|\| resource\.id\)/);
assert.match(adminArchive, /href: ROUTES\.ADMIN_RESOURCES/);
assert.match(adminArchive, /data-router-link/);
assert.match(adminArchive, /['"]aria-label['"]:\s*['"]Back to Resources['"]/);
assert.match(adminArchive, /text: 'Rename'/);
assert.match(adminArchive, /updateArchiveFolder\(folder\.id/);
assert.match(adminArchive, /deleteArchiveFolder\(folder\.id/);
assert.match(vault, /text: 'Back to Resources'/);
assert.match(vault, /text: 'Back to Archive'/);
assert.match(vault, /text: 'Previous'/);
assert.match(vault, /resources-back-link--previous/);
assert.doesNotMatch(vault, /const leaveArchive = createElement/);
const archiveDetailStart = vault.indexOf('const category = categoriesBySlug.get(state.category);');
const archiveDetailEnd = vault.indexOf('async function render()', archiveDetailStart);
const archiveDetailSource = vault.slice(archiveDetailStart, archiveDetailEnd);
assert.equal((archiveDetailSource.match(/text: 'Back to Resources'/g) || []).length, 1, 'Archive detail must have exactly one Back to Resources');
assert.equal((archiveDetailSource.match(/text: 'Back to Archive'/g) || []).length, 1, 'Archive detail must have exactly one Back to Archive');
assert.equal((archiveDetailSource.match(/text: 'Previous'/g) || []).length, 1, 'Archive detail must have exactly one Previous control');
assert.match(archiveDetailSource, /const archiveNav = createElement\('div', \{ classNames: \['resources-nav-row'\]/);
assert.match(archiveDetailSource, /archiveNav.appendChild\(archiveExit\); archiveNav.appendChild\(archiveBack\); archiveNav.appendChild\(archivePrevious\)/);
assert.doesNotMatch(vault, /Use the main Search page to search archived resources directly/);
assert.match(vault, /buildFolderResourceCounts\(resources, folders, 'folder_id', 'parent_folder_id', 'lab_section_id'\)/);



// ─────────────────────────────────────────────────────────────────
// BEHAVIOUR: getStudentCount(), the Management Center, and the Archive
// Search button — executed through support/appHarness.mjs.
// ─────────────────────────────────────────────────────────────────
const { readFileSync: readText } = await import('node:fs');
const { withHarness, healthyServices, makeLibraryFixture, createRunner, ok, fail, textOf } = await import('./support/appHarness.mjs');
const behaviour = createRunner('resource_archive_architecture.test.mjs (behaviour)');

function fakeStudentsClient({ count = 15, error = null, throws = false } = {}) {
  const calls = [];
  return {
    calls,
    from(table) {
      calls.push(['from', table]);
      return {
        select(columns, options) {
          calls.push(['select', columns, options]);
          if (throws) throw new Error('socket hang up');
          return Promise.resolve({ data: null, count, error });
        },
      };
    },
  };
}
const outcome = ({ success, data }) => ({ success, data });
const withStudentsService = (client, fn) => withHarness({ client }, async (h) => fn(await h.load('services/students.service.js'), h));

await behaviour.test('getStudentCount() is an exact students.id head-count — no embed, no filters', async () => {
  const client = fakeStudentsClient({ count: 15 });
  await withStudentsService(client, async (service) => {
    assert.deepEqual(outcome(await service.getStudentCount()), { success: true, data: 15 });
    assert.deepEqual(client.calls, [['from', 'students'], ['select', 'id', { count: 'exact', head: true }]]);
  });
});

await behaviour.test('getStudentCount() treats 0 as a real answer and reports failures instead of a made-up number', async () => {
  await withStudentsService(fakeStudentsClient({ count: 0 }), async (s) => assert.deepEqual(outcome(await s.getStudentCount()), { success: true, data: 0 }));
  await withStudentsService(fakeStudentsClient({ count: null }), async (s) => assert.equal((await s.getStudentCount()).success, false, 'no count returned'));
  await withStudentsService(fakeStudentsClient({ count: null, error: { message: 'permission denied for table students', code: '42501' } }), async (s) => {
    const result = await s.getStudentCount();
    assert.equal(result.success, false);
    assert.match(String(result.error), /permission denied/);
  });
  await withStudentsService(fakeStudentsClient({ throws: true }), async (s) => assert.equal((await s.getStudentCount()).success, false, 'a thrown error becomes a failed result'));
});

await behaviour.test('getStudentCount() returns null (rendered as "—") when Supabase is not configured', async () => {
  await withStudentsService(null, async (s) => assert.deepEqual(outcome(await s.getStudentCount()), { success: true, data: null }));
});

await behaviour.test('getStudentCount() is exported through the services barrel and the default export', async () => {
  await withHarness({}, async (h) => {
    const barrel = await h.load('services/index.real.js');
    assert.equal(typeof barrel.getStudentCount, 'function');
    const students = await h.load('services/students.service.js');
    assert.equal(typeof students.default.getStudentCount, 'function');
  });
});

await behaviour.test('Homepage and Management Center both use the one authoritative count', () => {
  const adminStudents = readText(new URL('../../pages/admin/AdminStudentsPage.js', import.meta.url), 'utf8');
  assert.match(adminStudents, /getStudentCount\(\)/);
  assert.match(adminStudents, /value: totalStudents,/);
  assert.doesNotMatch(adminStudents, /value: students\.length,/, 'Total Students must not be derived from the embedded rows');
});

await behaviour.test('Management Center "Total Students" shows the database count even when the list is shorter', async () => {
  const cases = [
    ['authoritative count wins', { getStudentCount: async () => ok(15) }, '15'],
    ['falls back to the loaded rows if the count call fails', { getStudentCount: async () => fail('count unavailable') }, '0'],
  ];
  for (const [label, countService, expected] of cases) {
    const fx = makeLibraryFixture();
    await withHarness({
      url: 'http://localhost:5500/pages/admin/students',
      services: healthyServices(fx, { getStudents: async () => ok([]), getBatches: async () => ok([]), getClaimRequests: async () => ok([]), ...countService }),
    }, async (h) => {
      const mod = await h.load('pages/admin/AdminStudentsPage.js');
      const Page = mod.AdminStudentsPage ?? mod.default;
      await new Page().mount(h.root);
      await h.settle(1300); // stat values count up before settling
      const card = h.root.querySelectorAll('div, article, section, li')
        .find((el) => textOf(el).includes('Total Students') && textOf(el).length < 60 && /\d/.test(textOf(el)));
      assert.ok(card, `${label}: found the Total Students card`);
      assert.equal(textOf(card).match(/\d+/)?.[0], expected, label);
    });
  }
});

async function openAdminArchive(overrides, fn) {
  const fx = makeLibraryFixture();
  return withHarness({ url: 'http://localhost:5500/pages/admin/archive', services: healthyServices(fx, overrides) }, async (h) => {
    const mod = await h.load('pages/admin/AdminArchivePage.js');
    const Page = mod.AdminArchivePage ?? mod.default;
    await new Page().mount(h.root);
    await h.settle(60);
    return fn(h);
  });
}
const archiveSearchButton = (h) => h.root.querySelectorAll('button').find((b) => textOf(b) === 'Search Archive');

await behaviour.test('Archive Batches no longer carries the "search archived resources…" explainer, but keeps its Search Archive button', async () => {
  const source = readText(new URL('../../pages/admin/AdminArchivePage.js', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /without walking the batch hierarchy/);
  await openAdminArchive({}, async (h) => {
    const heading = h.root.querySelectorAll('h2').find((el) => textOf(el) === 'Archive Batches');
    assert.ok(heading, 'Archive Batches heading');
    assert.equal(heading.parentElement.querySelectorAll('p').length, 0, 'no explanatory paragraph under the heading');
    assert.ok(archiveSearchButton(h), 'Search Archive button is still there');
  });
});

await behaviour.test('the Search Archive button never fails silently (results, rejection, failure) and re-enables itself', async () => {
  const unhandled = [];
  const onUnhandled = (reason) => unhandled.push(reason);
  process.on('unhandledRejection', onUnhandled);
  try {
    const row = { id: 'ar-lab-1', title: 'Lab note 1', storage_path: 'a/lab-1.pdf', archive_batch_id: 'b1', archive_batch_name: 'Batch 2019', source_resource_id: 'r-lab-1', archive_folder_id: 'af-week-1' };
    const cases = [
      ['rejects', async () => { throw new Error('network down'); }, true],
      ['success:false', async () => fail('rls denied'), true],
      ['finds a result', async () => ok([row]), false],
      ['finds nothing', async () => ok([]), false],
    ];
    for (const [label, searchArchiveResources, expectFailure] of cases) {
      await openAdminArchive({ searchArchiveResources }, async (h) => {
        const button = archiveSearchButton(h);
        h.root.querySelector('input').value = 'lab';
        button.click();
        await h.settle(60);
        assert.equal(/Archive search failed/.test(textOf(h.root)), expectFailure, label);
        assert.equal(button.disabled, false, `${label}: button is usable again`);
        assert.ok(textOf(h.root).length > 0);
      });
    }
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.deepEqual(unhandled, [], 'no unhandled promise rejections from the click handler');
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});

behaviour.finish();

if (!process.exitCode) console.log('resource_archive_architecture.test.mjs: PASS');
