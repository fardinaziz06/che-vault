/**
 * Shared Archive navigation/index helpers.
 *
 * Archive resources use archive_resources.archive_folder_id as their
 * historical location. Academic context normally comes from the archived
 * folder tree. Older snapshots may have incomplete folder context, so the
 * index can safely fall back to the surviving source-folder metadata and,
 * as a last resort, subject -> semester -> academic-year metadata.
 *
 * This module is the single source of truth for Archive navigation/counts in
 * both the student Vault and Management Center.
 */

import { buildFolderResourceCounts } from './folderCounts.js';

function firstDefined(...values) {
  return values.find((value) => value !== null && value !== undefined && value !== '') ?? null;
}

function uniqueDefined(values) {
  return [...new Set(values.filter((value) => value !== null && value !== undefined && value !== ''))];
}

export function createArchiveNavigationIndex(tree = {}) {
  const folders = Array.isArray(tree.folders) ? tree.folders : [];
  const resources = Array.isArray(tree.resources) ? tree.resources : [];
  const sourceFolders = Array.isArray(tree.sourceFolders) ? tree.sourceFolders : [];
  const subjectContexts = Array.isArray(tree.subjectContexts) ? tree.subjectContexts : [];

  const folderById = new Map(folders.map((folder) => [folder.id, folder]));
  const sourceFolderById = new Map(sourceFolders.map((folder) => [folder.id, folder]));
  const subjectContextById = new Map(subjectContexts.map((subject) => [subject.id, subject]));
  const contextCache = new Map();
  const childrenByParent = new Map();
  folders.forEach((folder) => {
    const parentId = folder.parent_archive_folder_id ?? null;
    const children = childrenByParent.get(parentId) ?? [];
    children.push(folder);
    childrenByParent.set(parentId, children);
  });

  function mergeContext(current, candidate) {
    if (!candidate) return current;
    return {
      categoryId: firstDefined(current.categoryId, candidate.categoryId),
      academicYearId: firstDefined(current.academicYearId, candidate.academicYearId),
      semesterId: firstDefined(current.semesterId, candidate.semesterId),
      labSectionId: firstDefined(current.labSectionId, candidate.labSectionId),
    };
  }

  function sourceFolderContext(sourceFolderId) {
    if (!sourceFolderId) return null;
    let currentId = sourceFolderId;
    let context = { categoryId: null, academicYearId: null, semesterId: null, labSectionId: null };
    const seen = new Set();

    while (currentId && !seen.has(currentId)) {
      seen.add(currentId);
      const source = sourceFolderById.get(currentId);
      if (!source) break;
      context = mergeContext(context, {
        categoryId: source.category_id,
        academicYearId: source.academic_year_id,
        semesterId: source.semester_id,
        labSectionId: source.is_system_folder ? source.id : null,
      });
      currentId = source.parent_folder_id ?? null;
    }

    return context;
  }

  function getFolderContext(folderId) {
    if (!folderId) return { categoryId: null, academicYearId: null, semesterId: null, labSectionId: null };
    if (contextCache.has(folderId)) return contextCache.get(folderId);

    let currentId = folderId;
    let context = {
      categoryId: null,
      academicYearId: null,
      semesterId: null,
      labSectionId: null,
    };
    const seen = new Set();

    while (currentId && !seen.has(currentId)) {
      seen.add(currentId);
      const current = folderById.get(currentId);
      if (!current) break;

      // Snapshot values always win over fallback values from a live source
      // folder. The snapshot is historical; the source folder is only repair
      // context for older/incomplete snapshots.
      context = mergeContext(context, {
        categoryId: current.category_id,
        academicYearId: current.academic_year_id,
        semesterId: current.semester_id,
        labSectionId: current.is_system_folder ? current.id : null,
      });

      const sourceContext = sourceFolderContext(current.source_folder_id);
      context = mergeContext(context, sourceContext);

      currentId = current.parent_archive_folder_id ?? null;
    }

    contextCache.set(folderId, context);
    return context;
  }

  const initialResources = resources.map((resource) => {
    const folderContext = getFolderContext(resource.archive_folder_id);
    const subject = subjectContextById.get(resource.subject_id);
    return {
      ...resource,
      effective_category_id: firstDefined(resource.category_id, folderContext.categoryId),
      effective_academic_year_id: firstDefined(resource.academic_year_id, folderContext.academicYearId, subject?.academic_year_id),
      effective_semester_id: firstDefined(resource.semester_id, folderContext.semesterId, subject?.semester_id),
      effective_lab_section_id: firstDefined(resource.lab_section_id, folderContext.labSectionId, subject?.lab_section_id),
    };
  });

  // Some legacy parents have no academic context of their own but contain a
  // complete semester subtree. Infer missing folder context only when the
  // subtree agrees on a single value, which keeps mixed/corrupt trees from
  // being silently assigned to an arbitrary semester.
  const descendantIdsCache = new Map();
  function descendantFolderIds(folderId) {
    if (descendantIdsCache.has(folderId)) return descendantIdsCache.get(folderId);
    const result = new Set([folderId]);
    const queue = [folderId];
    while (queue.length) {
      const parentId = queue.shift();
      for (const child of childrenByParent.get(parentId) ?? []) {
        if (!result.has(child.id)) {
          result.add(child.id);
          queue.push(child.id);
        }
      }
    }
    descendantIdsCache.set(folderId, result);
    return result;
  }

  const resourceContextByFolder = new Map();
  initialResources.forEach((resource) => {
    const bucket = resourceContextByFolder.get(resource.archive_folder_id) ?? [];
    bucket.push(resource);
    resourceContextByFolder.set(resource.archive_folder_id, bucket);
  });

  const inferredFolderContext = new Map();
  for (const folder of folders) {
    const direct = getFolderContext(folder.id);
    if (direct.academicYearId && direct.semesterId) continue;

    const ids = descendantFolderIds(folder.id);
    const descendantResources = initialResources.filter((resource) => ids.has(resource.archive_folder_id));
    if (!descendantResources.length) continue;

    const inferred = {
      categoryId: null,
      academicYearId: null,
      semesterId: null,
      labSectionId: null,
    };

    for (const key of ['categoryId', 'academicYearId', 'semesterId', 'labSectionId']) {
      const values = uniqueDefined(descendantResources.map((resource) => resource[`effective_${key.replace(/[A-Z]/g, (m) => `_${m.toLowerCase()}`)}`]));
      if (values.length === 1) inferred[key] = values[0];
    }

    inferredFolderContext.set(folder.id, mergeContext(direct, inferred));
  }

  function effectiveFolderContext(folderId) {
    return inferredFolderContext.get(folderId) ?? getFolderContext(folderId);
  }

  const enrichedResources = initialResources.map((resource) => {
    const context = effectiveFolderContext(resource.archive_folder_id);
    return {
      ...resource,
      effective_category_id: firstDefined(context.categoryId, resource.category_id),
      effective_academic_year_id: firstDefined(context.academicYearId, resource.effective_academic_year_id),
      effective_semester_id: firstDefined(context.semesterId, resource.effective_semester_id),
      effective_lab_section_id: firstDefined(context.labSectionId, resource.effective_lab_section_id),
    };
  });

  const folderResourceCounts = buildFolderResourceCounts(
    enrichedResources,
    folders,
    'archive_folder_id',
    'parent_archive_folder_id',
    'effective_lab_section_id',
  );

  function resourceMatches(resource, {
    categoryId = null,
    academicYearId = null,
    semesterId = null,
    labSectionId = null,
  } = {}) {
    if (categoryId && resource.effective_category_id !== categoryId) return false;
    if (academicYearId && resource.effective_academic_year_id !== academicYearId) return false;
    if (semesterId && resource.effective_semester_id !== semesterId) return false;
    if (labSectionId && resource.effective_lab_section_id !== labSectionId) return false;
    return true;
  }

  return {
    folders,
    resources: enrichedResources,
    folderById,
    folderResourceCounts,

    getFolderContext: effectiveFolderContext,

    getFoldersForCategory(categoryId) {
      return folders.filter((folder) => effectiveFolderContext(folder.id).categoryId === categoryId);
    },

    getSystemFolders(categoryId) {
      return folders.filter((folder) => folder.is_system_folder && effectiveFolderContext(folder.id).categoryId === categoryId);
    },

    getChildFolders(parentFolderId, categoryId = null) {
      return folders.filter((folder) => (
        !folder.is_system_folder
        && (folder.parent_archive_folder_id ?? null) === (parentFolderId ?? null)
        && (!categoryId || effectiveFolderContext(folder.id).categoryId === categoryId)
      ));
    },

    getFoldersAt({ categoryId, academicYearId, semesterId, parentFolderId = null } = {}) {
      return folders.filter((folder) => {
        if (folder.is_system_folder) return false;
        if ((folder.parent_archive_folder_id ?? null) !== (parentFolderId ?? null)) return false;
        const context = effectiveFolderContext(folder.id);
        return (!categoryId || context.categoryId === categoryId)
          && (!academicYearId || context.academicYearId === academicYearId)
          && (!semesterId || context.semesterId === semesterId);
      });
    },

    getDirectResources(folderId) {
      return enrichedResources.filter((resource) => resource.archive_folder_id === folderId);
    },

    getResources(scope = {}) {
      return enrichedResources.filter((resource) => resourceMatches(resource, scope));
    },

    getResourcesForCategory(categoryId) {
      return enrichedResources.filter((resource) => resourceMatches(resource, { categoryId }));
    },

    getResourcesOutsideFolders(folderIds = [], scope = {}) {
      const coveredFolderIds = new Set();
      for (const folderId of folderIds) {
        for (const descendantId of descendantFolderIds(folderId)) coveredFolderIds.add(descendantId);
      }
      return enrichedResources.filter((resource) => (
        resourceMatches(resource, scope) && !coveredFolderIds.has(resource.archive_folder_id)
      ));
    },

    countResources(scope = {}) {
      return enrichedResources.reduce((count, resource) => count + (resourceMatches(resource, scope) ? 1 : 0), 0);
    },

    getAcademicYearIds(categoryId, labSectionId = null) {
      return uniqueDefined([
        ...folders
          .filter((folder) => effectiveFolderContext(folder.id).categoryId === categoryId)
          .filter((folder) => !labSectionId || effectiveFolderContext(folder.id).labSectionId === labSectionId)
          .map((folder) => effectiveFolderContext(folder.id).academicYearId),
        ...enrichedResources
          .filter((resource) => resourceMatches(resource, { categoryId, labSectionId }))
          .map((resource) => resource.effective_academic_year_id),
      ]);
    },

    getSemesterIds(categoryId, academicYearId, labSectionId = null) {
      return uniqueDefined([
        ...folders
          .filter((folder) => {
            const context = effectiveFolderContext(folder.id);
            return context.categoryId === categoryId
              && context.academicYearId === academicYearId
              && (!labSectionId || context.labSectionId === labSectionId);
          })
          .map((folder) => effectiveFolderContext(folder.id).semesterId),
        ...enrichedResources
          .filter((resource) => resourceMatches(resource, { categoryId, academicYearId, labSectionId }))
          .map((resource) => resource.effective_semester_id),
      ]);
    },
  };
}

export default createArchiveNavigationIndex;
