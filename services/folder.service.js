/**
 * services/folder.service.js
 *
 * Logical Vault folder operations. Physical Supabase Storage paths are
 * deliberately independent from this table.
 */

import { getSupabaseClient } from './core/supabaseClient.js';
import { ok, fail, serviceCall, notConfigured } from './core/apiClient.js';
import { buildFolderResourceCounts } from '../utils/folderCounts.js';

const SERVICE = 'folder.service';

export async function getFolders({ categoryId, academicYearId, semesterId, parentFolderId, systemOnly = false } = {}) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.getFolders`, []);

  let query = client.from('resource_folders').select('*').order('name', { ascending: true });
  if (categoryId) query = query.eq('category_id', categoryId);
  if (academicYearId) query = query.eq('academic_year_id', academicYearId);
  if (semesterId) query = query.eq('semester_id', semesterId);
  if (parentFolderId) query = query.eq('parent_folder_id', parentFolderId);
  else if (parentFolderId === null) query = query.is('parent_folder_id', null);
  if (systemOnly) query = query.eq('is_system_folder', true);

  return serviceCall(() => query, `${SERVICE}.getFolders`);
}

export async function getFolderById(folderId) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.getFolderById`, null);
  if (!folderId) return fail('folderId is required.');

  return serviceCall(
    () => client.from('resource_folders').select('*').eq('id', folderId).single(),
    `${SERVICE}.getFolderById`
  );
}

export async function getFolderCatalog() {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.getFolderCatalog`, []);

  return serviceCall(
    () => client.from('resource_folders').select('*').order('name', { ascending: true }),
    `${SERVICE}.getFolderCatalog`
  );
}

export async function getFolderResourceCounts({ includeArchived = false } = {}) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.getFolderResourceCounts`, {});

  let query = client
    .from('resources')
    .select('folder_id, is_archive, is_active')
    .eq('is_active', true);

  if (!includeArchived) query = query.eq('is_archive', false);

  const [resourcesResult, foldersResult] = await Promise.all([
    serviceCall(() => query, `${SERVICE}.getFolderResourceCounts`),
    getFolderCatalog(),
  ]);
  if (!resourcesResult.success) return resourcesResult;
  if (!foldersResult.success) return foldersResult;

  return ok(buildFolderResourceCounts(resourcesResult.data ?? [], foldersResult.data ?? []));
}

export async function createFolder({ name, categoryId, academicYearId, semesterId, parentFolderId = null, createdBy = null } = {}) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.createFolder`, null);

  const cleanName = name?.trim();
  if (!cleanName) return fail('Folder name is required.');
  if (!categoryId || !academicYearId || !semesterId) {
    return fail('Category, academic year, and semester are required.');
  }

  // The database already enforces this uniqueness. The preflight also makes
  // the admin flow friendly when an older Subject -> folder trigger has left
  // a matching row behind: reuse it rather than offering a second folder.
  const baseQuery = client
    .from('resource_folders')
    .select('*')
    .eq('category_id', categoryId)
    .eq('academic_year_id', academicYearId)
    .eq('semester_id', semesterId)
    .eq('is_system_folder', false);
  const scopedQuery = parentFolderId
    ? baseQuery.eq('parent_folder_id', parentFolderId)
    : baseQuery.is('parent_folder_id', null);

  const existing = await serviceCall(
    () => scopedQuery,
    `${SERVICE}.createFolder.existing`
  );
  if (!existing.success) return existing;

  const nameKey = cleanName.toLocaleLowerCase();
  const matching = (existing.data ?? []).find(
    (folder) => String(folder.name ?? '').trim().toLocaleLowerCase() === nameKey
  );
  if (matching) {
    return { success: true, data: matching, error: null, code: 'already_exists' };
  }

  const inserted = await serviceCall(
    () => client.from('resource_folders').insert({
      name: cleanName,
      category_id: categoryId,
      academic_year_id: academicYearId,
      semester_id: semesterId,
      parent_folder_id: parentFolderId || null,
      is_system_folder: false,
      system_key: null,
      created_by: createdBy,
    }).select().single(),
    `${SERVICE}.createFolder`
  );

  // Two browser sessions can still race between the preflight query and the
  // unique insert. If that happens, resolve the winner and reuse it.
  if (!inserted.success && inserted.code === '23505') {
    const concurrent = await serviceCall(
      () => scopedQuery,
      `${SERVICE}.createFolder.concurrent`
    );
    if (concurrent.success) {
      const winner = (concurrent.data ?? []).find(
        (folder) => String(folder.name ?? '').trim().toLocaleLowerCase() === nameKey
      );
      if (winner) return { success: true, data: winner, error: null, code: 'already_exists' };
    }
  }

  return inserted;
}

export async function updateFolder(folderId, updates = {}) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.updateFolder`, null);
  if (!folderId) return fail('folderId is required.');

  const safe = {};
  if (Object.prototype.hasOwnProperty.call(updates, 'name')) {
    if (!updates.name?.trim()) return fail('Folder name is required.');
    safe.name = updates.name.trim();
  }
  if (Object.prototype.hasOwnProperty.call(updates, 'parent_folder_id')) safe.parent_folder_id = updates.parent_folder_id || null;
  if (!Object.keys(safe).length) return fail('No valid folder changes provided.');

  return serviceCall(
    () => client.from('resource_folders').update(safe).eq('id', folderId).eq('is_system_folder', false).select().single(),
    `${SERVICE}.updateFolder`
  );
}

export async function deleteFolder(folderId) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.deleteFolder`, null);
  if (!folderId) return fail('folderId is required.');

  const [children, resources, folder] = await Promise.all([
    serviceCall(() => client.from('resource_folders').select('id').eq('parent_folder_id', folderId), `${SERVICE}.deleteFolder.children`),
    serviceCall(() => client.from('resources').select('id').eq('folder_id', folderId).eq('is_active', true), `${SERVICE}.deleteFolder.resources`),
    getFolderById(folderId),
  ]);

  if (!folder.success) return folder;
  if (folder.data?.is_system_folder) return fail('System Lab folders cannot be deleted.');
  if (children.success && (children.data ?? []).length > 0) return fail('Move or delete child folders before deleting this folder.');
  if (resources.success && (resources.data ?? []).length > 0) return fail('Move its resources to another folder before deleting this folder.');

  return serviceCall(
    () => client.from('resource_folders').delete().eq('id', folderId).eq('is_system_folder', false),
    `${SERVICE}.deleteFolder`
  );
}

export async function getFoldersForLocation({ categoryId, academicYearId, semesterId, parentFolderId = null } = {}) {
  return getFolders({ categoryId, academicYearId, semesterId, parentFolderId });
}

export default {
  getFolders,
  getFolderById,
  getFolderCatalog,
  getFolderResourceCounts,
  getFoldersForLocation,
  createFolder,
  updateFolder,
  deleteFolder,
};
