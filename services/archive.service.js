/**
 * services/archive.service.js
 *
 * Batch archive operations. Archive rows reference the canonical resource and retain the original
 * Storage path; Archive is an independent logical destination, not a file copy.
 */

import { getSupabaseClient } from './core/supabaseClient.js';
import { ok, fail, serviceCall, notConfigured } from './core/apiClient.js';
import { deleteResourceFile } from './storage.service.js';

const SERVICE = 'archive.service';

async function loadArchiveSourceFolders(client, sourceFolderIds) {
  const all = new Map();
  let pending = [...new Set(sourceFolderIds.filter(Boolean))];
  let depth = 0;

  while (pending.length && depth < 100) {
    const result = await serviceCall(
      () => client
        .from('resource_folders')
        .select('id, parent_folder_id, category_id, academic_year_id, semester_id, is_system_folder, system_key')
        .in('id', pending),
      `${SERVICE}.getArchiveTree.sourceFolders`
    );
    if (!result.success) return result;

    const next = [];
    for (const row of result.data ?? []) {
      if (all.has(row.id)) continue;
      all.set(row.id, row);
      if (row.parent_folder_id && !all.has(row.parent_folder_id)) next.push(row.parent_folder_id);
    }
    pending = [...new Set(next)];
    depth += 1;
  }

  return ok([...all.values()]);
}

export async function getArchiveBatches() {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.getArchiveBatches`, []);

  return serviceCall(
    () => client.from('archive_batches').select('*').order('batch_number', { ascending: false, nullsFirst: false }).order('created_at', { ascending: false }),
    `${SERVICE}.getArchiveBatches`
  );
}

export async function getArchiveBatchById(batchId) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.getArchiveBatchById`, null);
  if (!batchId) return fail('batchId is required.');

  return serviceCall(
    () => client.from('archive_batches').select('*').eq('id', batchId).single(),
    `${SERVICE}.getArchiveBatchById`
  );
}

export async function createArchiveBatch({ batchNumber, name, createdBy = null } = {}) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.createArchiveBatch`, null);

  const number = Number(batchNumber);
  if (!Number.isInteger(number) || number < 1 || number > 100) return fail('Batch number must be a whole number from 1 to 100.');
  const batchName = name?.trim() || `Batch ${number}`;

  const batchResult = await serviceCall(
    () => client.from('archive_batches').insert({ name: batchName, batch_number: number, created_by: createdBy }).select().single(),
    `${SERVICE}.createArchiveBatch`
  );
  if (!batchResult.success) return batchResult;

  const lab = await serviceCall(
    () => client.from('categories').select('id').eq('slug', 'lab').single(),
    `${SERVICE}.createArchiveBatch.labCategory`
  );
  if (!lab.success) {
    await client.from('archive_batches').delete().eq('id', batchResult.data.id);
    return fail(lab.error || 'Lab category could not be loaded; archive batch was not created.');
  }

  const labSections = await serviceCall(() => client.from('archive_folders').insert([
    { archive_batch_id: batchResult.data.id, category_id: lab.data.id, name: 'Lab Reports', is_system_folder: true, system_key: 'lab_reports' },
    { archive_batch_id: batchResult.data.id, category_id: lab.data.id, name: 'Quiz Notes', is_system_folder: true, system_key: 'quiz_notes' },
    { archive_batch_id: batchResult.data.id, category_id: lab.data.id, name: 'Lab & Quiz Questions', is_system_folder: true, system_key: 'lab_quiz_questions' },
  ]), `${SERVICE}.createArchiveBatch.labSections`);
  if (!labSections.success) {
    await client.from('archive_batches').delete().eq('id', batchResult.data.id);
    return fail(labSections.error || 'Archive Lab sections could not be created; archive batch was rolled back.');
  }

  return batchResult;
}

export async function getArchiveFolders(batchId) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.getArchiveFolders`, []);
  if (!batchId) return fail('batchId is required.');

  return serviceCall(
    () => client.from('archive_folders').select('*').eq('archive_batch_id', batchId).order('name', { ascending: true }),
    `${SERVICE}.getArchiveFolders`
  );
}

export async function getArchiveResources(batchId) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.getArchiveResources`, []);
  if (!batchId) return fail('batchId is required.');

  const archiveResult = await serviceCall(
    () => client.from('archive_resources').select('*').eq('archive_batch_id', batchId).order('upload_date', { ascending: false }),
    `${SERVICE}.getArchiveResources`
  );
  if (!archiveResult.success) return archiveResult;

  // A pre-031 database could retain an archive row after the canonical
  // resource was deleted. Do not expose such a row as a usable historical
  // resource; its Open/Restore actions would only produce a ghost 404.
  const rows = archiveResult.data ?? [];
  const sourceIds = [...new Set(rows.map((row) => row.source_resource_id).filter(Boolean))];
  if (!sourceIds.length) return ok(rows);
  const liveResult = await serviceCall(
    () => client.from('resources').select('id').in('id', sourceIds),
    `${SERVICE}.getArchiveResources.liveResources`
  );
  if (!liveResult.success) return archiveResult;
  const liveIds = new Set((liveResult.data ?? []).map((row) => row.id));
  return ok(rows.filter((row) => !row.source_resource_id || liveIds.has(row.source_resource_id)));
}


export async function searchArchiveResources(query, batchId = null) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.searchArchiveResources`, []);
  const term = String(query ?? '').trim();
  if (term.length < 2) return ok([]);
  const pattern = `%${term.replace(/[%_]/g, '\\$&')}%`;
  const build = (field) => {
    let q = client.from('archive_resources').select('*, categories(name,slug)').ilike(field, pattern).order('upload_date', { ascending: false }).limit(50);
    if (batchId) q = q.eq('archive_batch_id', batchId);
    return serviceCall(() => q, `${SERVICE}.searchArchiveResources.${field}`);
  };
  const [titles, files, descriptions] = await Promise.all([build('title'), build('file_name'), build('description')]);
  const failures = [titles, files, descriptions].filter((r) => !r.success);
  if (failures.length === 3) return fail(failures[0].error || 'Archive search failed.');
  const merged = new Map();
  [titles, files, descriptions].forEach((result) => (result.success ? result.data ?? [] : []).forEach((row) => merged.set(row.id, { ...row, category_name: row.categories?.name ?? 'Archive', category_slug: row.categories?.slug ?? 'archive', is_archive: true })));
  const mergedRows = Array.from(merged.values());
  const sourceIds = [...new Set(mergedRows.map((row) => row.source_resource_id).filter(Boolean))];
  if (!sourceIds.length) return ok(mergedRows.slice(0, 50));
  const liveResult = await serviceCall(
    () => client.from('resources').select('id').in('id', sourceIds),
    `${SERVICE}.searchArchiveResources.liveResources`
  );
  if (!liveResult.success) return ok(mergedRows.slice(0, 50));
  const liveIds = new Set((liveResult.data ?? []).map((row) => row.id));
  return ok(mergedRows.filter((row) => !row.source_resource_id || liveIds.has(row.source_resource_id)).slice(0, 50));
}

export async function getArchiveTree(batchId) {
  const [folders, resources] = await Promise.all([
    getArchiveFolders(batchId),
    getArchiveResources(batchId),
  ]);

  // Treat the archive hierarchy as a partially-readable snapshot. A problem
  // reading one table should not make a batch completely disappear when the
  // other table is still readable. The caller receives warnings and can render
  // whatever part of the historical snapshot remains available.
  if (!folders.success && !resources.success) {
    return fail(
      `Archive folders and resources could not be loaded. ${folders.error || resources.error || 'Please try again.'}`,
      folders.code || resources.code || null,
    );
  }

  const warnings = [];
  if (!folders.success) warnings.push(`Archive folders could not be loaded: ${folders.error || 'unknown error'}.`);
  if (!resources.success) warnings.push(`Archived resources could not be loaded: ${resources.error || 'unknown error'}.`);

  const folderRows = folders.success ? (folders.data ?? []) : [];
  const archiveRows = resources.success ? (resources.data ?? []) : [];
  const client = await getSupabaseClient();
  let liveState = new Map();
  let sourceFolders = [];
  let subjectContexts = [];

  if (client) {
    const sourceFolderIds = [...new Set(folderRows.map((row) => row.source_folder_id).filter(Boolean))];
    const sourceResourceIds = [...new Set(archiveRows.map((row) => row.source_resource_id).filter(Boolean))];
    const subjectIds = [...new Set(archiveRows.map((row) => row.subject_id).filter(Boolean))];

    const [liveStateResult, sourceFoldersResult, subjectContextsResult] = await Promise.all([
      sourceResourceIds.length
        ? serviceCall(
          () => client.from('resources').select('id, is_active, is_archive').in('id', sourceResourceIds),
          `${SERVICE}.getArchiveTree.liveState`
        )
        : ok([]),
      sourceFolderIds.length
        ? loadArchiveSourceFolders(client, sourceFolderIds)
        : ok([]),
      subjectIds.length
        ? serviceCall(
          () => client.from('subjects').select('id, semester_id, semesters(id, academic_year_id)').in('id', subjectIds),
          `${SERVICE}.getArchiveTree.subjectContexts`
        )
        : ok([]),
    ]);

    if (liveStateResult.success) {
      liveState = new Map((liveStateResult.data ?? []).map((row) => [row.id, row]));
    } else if (sourceResourceIds.length) {
      warnings.push(`Live restore state could not be checked: ${liveStateResult.error || 'unknown error'}.`);
    }
    if (sourceFoldersResult.success) sourceFolders = sourceFoldersResult.data ?? [];
    else if (sourceFolderIds.length) warnings.push(`Legacy source-folder fallback data could not be loaded: ${sourceFoldersResult.error || 'unknown error'}.`);
    if (subjectContextsResult.success) {
      subjectContexts = (subjectContextsResult.data ?? []).map((subject) => {
        const semester = Array.isArray(subject.semesters) ? subject.semesters[0] : subject.semesters;
        return {
          id: subject.id,
          semester_id: subject.semester_id ?? semester?.id ?? null,
          academic_year_id: semester?.academic_year_id ?? null,
        };
      });
    } else if (subjectIds.length) {
      warnings.push(`Subject context fallback data could not be loaded: ${subjectContextsResult.error || 'unknown error'}.`);
    }
  }

  return ok({
    folders: folderRows,
    resources: archiveRows.map((row) => ({
      ...row,
      live_is_active: liveState.get(row.source_resource_id)?.is_active ?? false,
      live_is_archive: liveState.get(row.source_resource_id)?.is_archive ?? null,
    })),
    sourceFolders,
    subjectContexts,
    warnings,
  });
}


export async function createArchiveFolder({ batchId, name, categoryId, academicYearId, semesterId, parentArchiveFolderId = null, labSectionId = null } = {}) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.createArchiveFolder`, null);
  if (!batchId || !name || !categoryId || !academicYearId || !semesterId) return fail('Batch, folder name, category, academic year, and semester are required.');
  return serviceCall(
    () => client.rpc('create_archive_folder', {
      p_batch_id: batchId,
      p_name: name,
      p_category_id: categoryId,
      p_academic_year_id: academicYearId,
      p_semester_id: semesterId,
      p_parent_archive_folder_id: parentArchiveFolderId,
      p_lab_section_id: labSectionId,
    }),
    `${SERVICE}.createArchiveFolder`
  );
}

export async function updateArchiveFolder(folderId, updates = {}) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.updateArchiveFolder`, null);
  if (!folderId) return fail('folderId is required.');

  const current = await serviceCall(
    () => client.from('archive_folders').select('id, is_system_folder').eq('id', folderId).single(),
    `${SERVICE}.updateArchiveFolder.lookup`
  );
  if (!current.success) return current;
  if (current.data?.is_system_folder) return fail('System Lab archive folders cannot be renamed.');

  const safe = {};
  if (Object.prototype.hasOwnProperty.call(updates, 'name')) {
    const cleanName = updates.name?.trim();
    if (!cleanName) return fail('Folder name is required.');
    safe.name = cleanName;
  }
  if (!Object.keys(safe).length) return fail('No valid folder changes provided.');

  return serviceCall(
    () => client.from('archive_folders').update(safe).eq('id', folderId).eq('is_system_folder', false).select().single(),
    `${SERVICE}.updateArchiveFolder`
  );
}

export async function deleteArchiveFolder(folderId) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.deleteArchiveFolder`, null);
  if (!folderId) return fail('folderId is required.');

  const [folder, children, resources] = await Promise.all([
    serviceCall(() => client.from('archive_folders').select('id, is_system_folder').eq('id', folderId).single(), `${SERVICE}.deleteArchiveFolder.lookup`),
    serviceCall(() => client.from('archive_folders').select('id').eq('parent_archive_folder_id', folderId), `${SERVICE}.deleteArchiveFolder.children`),
    serviceCall(() => client.from('archive_resources').select('id').eq('archive_folder_id', folderId), `${SERVICE}.deleteArchiveFolder.resources`),
  ]);

  if (!folder.success) return folder;
  if (folder.data?.is_system_folder) return fail('System Lab archive folders cannot be deleted.');
  if (!children.success) return children;
  if (!resources.success) return resources;
  if ((children.data ?? []).length) return fail('Move or delete child folders before deleting this archive folder.');
  if ((resources.data ?? []).length) return fail('Move or delete archived resources before deleting this archive folder.');

  return serviceCall(
    () => client.from('archive_folders').delete().eq('id', folderId).eq('is_system_folder', false),
    `${SERVICE}.deleteArchiveFolder`
  );
}

export async function archiveResourceToBatch(resourceId, batchId, archiveFolderId = null) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.archiveResourceToBatch`, null);
  if (!resourceId || !batchId) return fail('resourceId and batchId are required.');
  return serviceCall(
    () => client.rpc('archive_resource_to_batch', { p_resource_id: resourceId, p_batch_id: batchId, p_archive_folder_id: archiveFolderId }),
    `${SERVICE}.archiveResourceToBatch`
  );
}


export async function archiveFolderToBatch(folderId, batchId, parentArchiveFolderId = null) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.archiveFolderToBatch`, null);
  if (!folderId || !batchId) return fail('folderId and batchId are required.');
  return serviceCall(
    () => client.rpc('archive_folder_to_batch', { p_folder_id: folderId, p_batch_id: batchId, p_parent_archive_folder_id: parentArchiveFolderId }),
    `${SERVICE}.archiveFolderToBatch`
  );
}

export async function deleteArchivedResource(archiveResourceId) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.deleteArchivedResource`, null);
  if (!archiveResourceId) return fail('archiveResourceId is required.');

  // Accept the real archive_resources.id first, then fall back to
  // source_resource_id so stale UI links or older snapshots can still be
  // cleaned without leaving a visible ghost entry.
  let rowResult = await serviceCall(
    () => client.from('archive_resources').select('id, source_resource_id, storage_path').eq('id', archiveResourceId).maybeSingle(),
    `${SERVICE}.deleteArchivedResource.lookupByArchiveId`
  );
  if (!rowResult.success) return rowResult;
  if (!rowResult.data) {
    rowResult = await serviceCall(
      () => client.from('archive_resources').select('id, source_resource_id, storage_path').eq('source_resource_id', archiveResourceId).order('id', { ascending: false }).limit(1).maybeSingle(),
      `${SERVICE}.deleteArchivedResource.lookupBySourceId`
    );
    if (!rowResult.success) return rowResult;
  }
  if (!rowResult.data) return fail('Archived resource not found.', 'P0002');

  if (rowResult.data.storage_path) {
    const storageResult = await deleteResourceFile(rowResult.data.storage_path);
    // Storage remove reports an explicit not_found result when the blob has
    // already disappeared. The logical archive record can still be safely
    // deleted, so only other Storage failures block the operation.
    if (!storageResult.success && storageResult.code !== 'not_found') return storageResult;
  }

  if (rowResult.data.source_resource_id) {
    const resourceDelete = await serviceCall(
      () => client.from('resources').delete().eq('id', rowResult.data.source_resource_id).select('id'),
      `${SERVICE}.deleteArchivedResource.resource`
    );
    if (!resourceDelete.success) return resourceDelete;
  }

  // Normally ON DELETE CASCADE removes this row with the canonical resource.
  // The explicit cleanup is a safety net for deployments that still have a
  // legacy FK or a partially repaired archive snapshot.
  const placementDelete = await serviceCall(
    () => client.from('archive_resources').delete().eq('id', rowResult.data.id),
    `${SERVICE}.deleteArchivedResource.placementCleanup`
  );
  if (!placementDelete.success) return placementDelete;

  return ok({ archiveResourceId: rowResult.data.id, sourceResourceId: rowResult.data.source_resource_id ?? null });
}

export async function createDirectArchiveResource({ batchId, title, description = null, categoryId, academicYearId, semesterId, labSectionId = null, archiveFolderId = null, subjectId = null, externalUrl = null, uploadedBy = null, uploadedFile = null } = {}) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.createDirectArchiveResource`, null);
  if (!batchId || !title || !categoryId || !academicYearId || !semesterId) return fail('Batch, title, category, academic year, and semester are required.');
  if (!uploadedFile?.path && !externalUrl) return fail('Provide a file or an external URL.');
  const inserted = await serviceCall(
    () => client.from('resources').insert({
      title, description, category_id: categoryId, academic_year_id: academicYearId, semester_id: semesterId,
      lab_section_id: null, folder_id: null, subject_id: subjectId, uploaded_by: uploadedBy,
      is_archive: true, archive_year: null,
      ...(uploadedFile ? { storage_path: uploadedFile.path, file_name: uploadedFile.fileName, file_type: uploadedFile.fileType, file_size: uploadedFile.fileSize } : {}),
      external_url: externalUrl,
    }).select().single(),
    `${SERVICE}.createDirectArchiveResource.resource`
  );
  if (!inserted.success) return inserted;
  const archive = await serviceCall(
    () => client.from('archive_resources').insert({
      archive_batch_id: batchId, archive_folder_id: archiveFolderId, source_resource_id: inserted.data.id,
      title, description, file_name: uploadedFile?.fileName ?? null, file_type: uploadedFile?.fileType ?? null,
      file_size: uploadedFile?.fileSize ?? null, storage_path: uploadedFile?.path ?? null, external_url: externalUrl,
      category_id: categoryId, subject_id: subjectId, uploaded_by: uploadedBy,
      academic_year_id: academicYearId, semester_id: semesterId, lab_section_id: labSectionId,
      restore_academic_year_id: null, restore_semester_id: null, restore_folder_id: null, restore_lab_section_id: null,
    }).select().single(),
    `${SERVICE}.createDirectArchiveResource.archive`
  );
  if (!archive.success) {
    await client.from('resources').delete().eq('id', inserted.data.id);
    return archive;
  }
  return ok(inserted.data);
}

export async function archiveSemesterToBatch(semesterId, batchId) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.archiveSemesterToBatch`, null);
  if (!semesterId || !batchId) return fail('semesterId and batchId are required.');

  return serviceCall(
    () => client.rpc('archive_semester_to_batch', { p_semester_id: semesterId, p_batch_id: batchId }),
    `${SERVICE}.archiveSemesterToBatch`
  );
}

export async function restoreResourceFromArchive(resourceId, batchId, destination = {}) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.restoreResourceFromArchive`, null);
  if (!resourceId || !batchId) return fail('resourceId and batchId are required.');

  return serviceCall(
    () => client.rpc('restore_resource_from_archive', {
      p_resource_id: resourceId,
      p_batch_id: batchId,
      p_academic_year_id: destination.academicYearId ?? null,
      p_semester_id: destination.semesterId ?? null,
      p_folder_id: destination.folderId ?? null,
      p_lab_section_id: destination.labSectionId ?? null,
    }),
    `${SERVICE}.restoreResourceFromArchive`
  );
}

export async function getSemesterArchivePreview(semesterId) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.getSemesterArchivePreview`, { resourceCount: 0, folderCount: 0 });
  if (!semesterId) return fail('semesterId is required.');

  const foldersResult = await serviceCall(
    () => client.from('resource_folders').select('id').eq('semester_id', semesterId),
    `${SERVICE}.getSemesterArchivePreview.folders`
  );
  if (!foldersResult.success) return foldersResult;

  const folderIds = (foldersResult.data ?? []).map((row) => row.id);

  // Folder placement is optional. Preview counts therefore come from the
  // explicit semester context instead of requiring every resource to have a
  // folder_id.
  const resourcesResult = await serviceCall(
    () => client.from('resources').select('id')
      .eq('semester_id', semesterId)
      .eq('is_active', true)
      .eq('is_archive', false),
    `${SERVICE}.getSemesterArchivePreview.resources`
  );
  if (!resourcesResult.success) return resourcesResult;

  return ok({ resourceCount: (resourcesResult.data ?? []).length, folderCount: folderIds.length });
}

export default {
  getArchiveBatches,
  getArchiveBatchById,
  createArchiveBatch,
  getArchiveFolders,
  getArchiveResources,
  getArchiveTree,
  searchArchiveResources,
  createArchiveFolder,
  updateArchiveFolder,
  deleteArchiveFolder,
  archiveResourceToBatch,
  archiveFolderToBatch,
  deleteArchivedResource,
  createDirectArchiveResource,
  archiveSemesterToBatch,
  restoreResourceFromArchive,
  getSemesterArchivePreview,
};
