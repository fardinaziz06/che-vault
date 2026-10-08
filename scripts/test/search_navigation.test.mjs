/**
 * search_navigation.test.mjs
 * ─────────────────────────────────────────────────────────────────
 * Regression coverage for the Search blank screen, and for the Vault
 * "Search" button that leads to it. Unlike the source-text suites this
 * one EXECUTES the real SearchPage / VaultPage / router (see
 * support/appHarness.mjs) because the original failure was a runtime
 * TypeError during mount() that no regex could see:
 *
 *   getFilterState('search') -> null on a fresh session
 *   savedState.search        -> TypeError, after the page was cleared
 *                               and before anything was drawn
 *
 * Run against another checkout with CHE_VAULT_ROOT=/path/to/project.
 * ─────────────────────────────────────────────────────────────────
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { withHarness, healthyServices, makeLibraryFixture, createRunner, ok, fail, textOf } from './support/appHarness.mjs';

const SEARCH_URL = 'http://localhost:5500/pages/search';
const USER = { id: 'user-1', app_metadata: { role: 'admin' } };
const runner = createRunner('search_navigation.test.mjs');
const { test } = runner;

async function scenario(overrides, fn, { url = SEARCH_URL } = {}) {
  const fx = makeLibraryFixture();
  return withHarness({ url, services: healthyServices(fx, overrides) }, (h) => fn(h, fx));
}
async function mountSearch(h) {
  const { SearchPage } = await h.load('pages/search/SearchPage.js');
  const mounting = new SearchPage().mount(h.root);
  mounting.catch(() => {}); // a rejected mount fails the awaiting test; it must not crash the process
  return { mounting };
}
const status = (h) => textOf(h.root.querySelector('.vault-status'));
const cardCount = (h) => h.root.querySelectorAll('.vault-resource-grid > *').length;
const errorShown = (h) => textOf(h.root).includes('Search could not be loaded.');
const buttonLabelled = (h, label) => h.root.querySelectorAll('button').find((b) => textOf(b) === label);
const type = async (h, input, value) => { input.value = value; input.dispatchEvent(new Event('input', { bubbles: true })); await h.settle(300); };

await test('fresh session (nothing saved): shell, toolbar and every resource render', async () => {
  await scenario({}, async (h) => {
    await (await mountSearch(h)).mounting;
    assert.equal(textOf(h.root.querySelector('h1')), 'Search');
    assert.ok(h.root.querySelector('.vault-hub-nav'), 'hub navigation');
    assert.ok(h.root.querySelector('.vault-toolbar'), 'toolbar');
    assert.equal(status(h), 'Showing 3 of 3 resources');
    assert.equal(cardCount(h), 3);
    assert.equal(errorShown(h), false);
    assert.equal(h.root.querySelector('[aria-busy]'), null, 'skeleton state cleared');
  });
});

await test('the page shell is attached before Supabase answers', async () => {
  let release;
  await scenario({ getCurrentUser: () => new Promise((resolve) => { release = resolve; }) }, async (h) => {
    const { mounting } = await mountSearch(h);
    assert.equal(textOf(h.root.querySelector('h1')), 'Search', 'header is on screen while auth is pending');
    assert.ok(h.root.querySelector('.vault-hub-nav'), 'hub navigation is on screen while auth is pending');
    assert.equal(status(h), 'Loading search…');
    assert.equal(h.root.querySelector('.vault-toolbar'), null);
    release(USER);
    await mounting;
    assert.ok(h.root.querySelector('.vault-toolbar'));
    assert.equal(status(h), 'Showing 3 of 3 resources');
  });
});

await test('an auth failure ends in "Search could not be loaded." with a working Reload Search button', async () => {
  await scenario({ getCurrentUser: async () => { throw new Error('auth backend unreachable'); } }, async (h) => {
    await (await mountSearch(h)).mounting; // must not reject
    assert.equal(textOf(h.root.querySelector('h1')), 'Search', 'header survives');
    assert.ok(h.root.querySelector('.vault-hub-nav'), 'navigation survives');
    assert.ok(errorShown(h), 'error state is shown');
    const reload = buttonLabelled(h, 'Reload Search');
    assert.ok(reload, 'Reload Search button');
    assert.equal(h.root.querySelector('.vault-toolbar'), null);
    assert.equal(h.root.querySelector('[aria-busy]'), null);
    assert.equal(h.window.__nav.reloads, 0);
    reload.click();
    assert.equal(h.window.__nav.reloads, 1, 'Reload Search reloads the page');
    assert.ok(h.log.some((e) => e.level === 'error' && /Search could not be loaded/.test(e.text)), 'failure is logged');
  });
});

await test('a failed membership check is an error — it must not show the "members only" gate', async () => {
  await scenario({
    getCurrentUser: async () => ({ id: 'u2', app_metadata: { role: 'student' } }),
    getMyClaimedStudent: async () => fail('students table unreachable'),
  }, async (h) => {
    await (await mountSearch(h)).mounting;
    assert.ok(errorShown(h));
    assert.ok(buttonLabelled(h, 'Reload Search'));
  });
});

await test('signed-out visitors and non-members still get the access gate, not an error', async () => {
  const cases = [['signed-out', null, ok(null)], ['non-member', { id: 'u3', app_metadata: { role: 'student' } }, ok(null)]];
  for (const [label, user, claimed] of cases) {
    await scenario({ getCurrentUser: async () => user, getMyClaimedStudent: async () => claimed }, async (h) => {
      await (await mountSearch(h)).mounting;
      assert.equal(errorShown(h), false, label);
      assert.equal(h.root.querySelector('.vault-toolbar'), null, label);
      assert.equal(h.root.querySelector('.vault-page').children.length, 2, `${label}: header row + gate only`);
      assert.equal(textOf(h.root.querySelector('h1')), 'Search', label);
    });
  }
});

await test('any filter-metadata failure (rejected or success:false) shows the error state', async () => {
  const cases = {
    'folders reject': { getFolderCatalog: async () => { throw new Error('folders down'); } },
    'categories success:false': { getCategories: async () => fail('categories down') },
    'academic structure success:false': { getFullAcademicStructure: async () => fail('structure down') },
  };
  for (const [label, overrides] of Object.entries(cases)) {
    await scenario(overrides, async (h) => {
      await (await mountSearch(h)).mounting;
      assert.ok(errorShown(h), label);
      assert.ok(buttonLabelled(h, 'Reload Search'), label);
      assert.equal(h.root.querySelector('.vault-toolbar'), null, label);
    });
  }
});

await test('a resource-fetch failure shows the error state instead of "0 of 0 resources"', async () => {
  const cases = {
    'success:false': { getResources: async () => fail('rls denied') },
    rejected: { getResources: async () => { throw new Error('network'); } },
  };
  for (const [label, overrides] of Object.entries(cases)) {
    await scenario(overrides, async (h) => {
      await (await mountSearch(h)).mounting;
      assert.ok(errorShown(h), label);
      assert.ok(!/Showing 0 of 0/.test(textOf(h.root)), `${label}: no misleading empty result`);
      assert.equal(h.root.querySelector('[aria-busy]'), null, `${label}: skeletons cleared`);
    });
  }
});

await test('one failing signed URL leaves that card without a link; it does not fail Search', async () => {
  await scenario({
    getResourceFileUrl: async (storagePath) => { if (storagePath.includes('r2')) throw new Error('sign failed'); return `https://signed.example/${storagePath}`; },
  }, async (h) => {
    await (await mountSearch(h)).mounting;
    assert.equal(errorShown(h), false);
    assert.equal(status(h), 'Showing 3 of 3 resources');
    assert.equal(cardCount(h), 3);
    assert.ok(h.log.some((e) => e.level === 'warn' && /Could not sign/.test(e.text)), 'degradation is logged');
  });
});

await test('corrupt or foreign saved filters never block Search', async () => {
  const payloads = ['not json {', 'null', '"just a string"', '[1,2,3]', '{"search":42,"sort":"bogus","folder":{"x":1}}'];
  for (const raw of payloads) {
    await scenario({}, async (h) => {
      const nav = await h.load('services/navigationState.service.js');
      nav.saveFilterState('search', { search: 'seed' });
      const storage = h.window.sessionStorage;
      const key = Array.from({ length: storage.length }, (_, i) => storage.key(i)).find((k) => /search/.test(k));
      assert.ok(key, 'found the stored filter key');
      storage.setItem(key, raw);
      await (await mountSearch(h)).mounting;
      assert.equal(errorShown(h), false, raw);
      assert.equal(status(h), 'Showing 3 of 3 resources', raw);
    });
  }
});

await test('valid saved filters are restored (search text and sort)', async () => {
  await scenario({}, async (h) => {
    const nav = await h.load('services/navigationState.service.js');
    nav.saveFilterState('search', { search: 'thermo', category: '', folder: '', semester: '', sort: 'az' });
    await (await mountSearch(h)).mounting;
    assert.equal(h.document.getElementById('vault-search-input').value, 'thermo');
    assert.equal(h.document.getElementById('vault-sort').value, 'az');
    assert.equal(status(h), 'Showing 1 of 3 resources');
  });
});

await test('?semester= deep link filters Search and appears in the Semester filter', async () => {
  await scenario({}, async (h) => {
    await (await mountSearch(h)).mounting;
    assert.equal(h.document.getElementById('vault-filter-semester').value, 's2');
    assert.equal(status(h), 'Showing 1 of 3 resources');
  }, { url: `${SEARCH_URL}?semester=s2` });
});

await test('the search box, category filter, clear and reset all work without errors', async () => {
  await scenario({}, async (h) => {
    await (await mountSearch(h)).mounting;
    const input = h.document.getElementById('vault-search-input');
    await type(h, input, 'thermo');
    assert.equal(status(h), 'Showing 1 of 3 resources');
    assert.equal(cardCount(h), 1);
    const clear = h.root.querySelector('.vault-search-clear');
    assert.equal(clear.hidden, false);
    clear.click();
    assert.equal(status(h), 'Showing 3 of 3 resources');

    const category = h.document.getElementById('vault-filter-category');
    category.value = 'lab';
    category.dispatchEvent(new Event('change', { bubbles: true }));
    assert.equal(status(h), 'Showing 1 of 3 resources');
    category.value = '';
    category.dispatchEvent(new Event('change', { bubbles: true }));

    await type(h, input, 'zzzz-no-match');
    assert.ok(textOf(h.root).includes('No matching resources found.'));
    const reset = buttonLabelled(h, 'Reset Filters');
    assert.ok(reset, 'Reset Filters button');
    reset.click();
    assert.equal(status(h), 'Showing 3 of 3 resources');
    assert.equal(h.log.filter((e) => e.level === 'error').length, 0, 'no errors logged');
  });
});

await test('the Vault "Search" button opens Search through the real router, and Dashboard returns', async () => {
  const fx = makeLibraryFixture();
  await withHarness({ url: 'http://localhost:5500/pages/vault', services: healthyServices(fx) }, async (h) => {
    const { VaultPage } = await h.load('pages/vault/VaultPage.js');
    const { router } = await h.load('services/router.service.js');
    const vault = new VaultPage();
    await vault.mount(h.root);
    router.setActivePage(vault, h.root);
    router.init();
    const searchButton = h.root.querySelector('a[href="/pages/search"]');
    assert.ok(searchButton, 'the Vault shows a Search button');
    searchButton.click();
    await h.settle(150);
    assert.equal(textOf(h.root.querySelector('h1')), 'Search');
    assert.equal(status(h), 'Showing 3 of 3 resources');
    assert.deepEqual(h.window.__nav.assigned, [], 'no hard-navigation fallback');
    assert.equal(h.window.location.pathname, '/pages/search');

    h.root.querySelector('a[href="/pages/vault"]').click();
    await h.settle(150);
    assert.equal(textOf(h.root.querySelector('h1')), 'Resource Library');
    assert.deepEqual(h.window.__nav.assigned, [], 'no hard-navigation fallback on the way back');
  });
});

await test('if Search fails while opening from the Vault, the error state shows instead of a reload loop', async () => {
  const fx = makeLibraryFixture();
  let calls = 0;
  const getCurrentUser = async () => { calls += 1; if (calls > 1) throw new Error('auth down'); return USER; };
  await withHarness({ url: 'http://localhost:5500/pages/vault', services: healthyServices(fx, { getCurrentUser }) }, async (h) => {
    const { VaultPage } = await h.load('pages/vault/VaultPage.js');
    const { router } = await h.load('services/router.service.js');
    const vault = new VaultPage();
    await vault.mount(h.root);
    router.setActivePage(vault, h.root);
    router.init();
    h.root.querySelector('a[href="/pages/search"]').click();
    await h.settle(150);
    assert.ok(errorShown(h), 'error state is shown inside the swapped-in page');
    assert.ok(buttonLabelled(h, 'Reload Search'));
    assert.deepEqual(h.window.__nav.assigned, [], 'router did not fall back to a hard navigation');
  });
});

await test('restoreSearchState tolerates null, junk values and a malformed query string', async () => {
  await scenario({}, async (h) => {
    const { restoreSearchState } = await h.load('pages/search/SearchPage.js');
    const defaults = { search: '', category: '', folder: '', semester: '', sort: 'newest' };
    assert.deepEqual(restoreSearchState(null), defaults);
    assert.deepEqual(restoreSearchState(undefined, ''), defaults);
    assert.deepEqual(restoreSearchState('text'), defaults);
    assert.deepEqual(restoreSearchState([1, 2]), defaults);
    assert.deepEqual(restoreSearchState({ search: 5, sort: 'bogus' }), defaults);
    const full = { search: 'a', category: 'books', folder: 'f', semester: 's1', sort: 'az' };
    assert.deepEqual(restoreSearchState(full), full);
    assert.equal(restoreSearchState({ semester: 's1' }, '?semester=s2').semester, 's2');
  });
});

await test('pages/search/index.html still boots the page this suite exercises', () => {
  const html = fs.readFileSync(new URL('../../pages/search/index.html', import.meta.url), 'utf8');
  assert.match(html, /id="library-app"/);
  assert.match(html, /new SearchPage\(\)/);
  assert.match(html, /router\.setActivePage\(page, root\)/);
});

runner.finish();
