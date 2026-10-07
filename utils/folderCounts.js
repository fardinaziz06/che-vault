/**
 * Utilities for counting resources across a nested folder tree.
 *
 * A folder's resource count includes resources directly in that folder and
 * resources stored in any descendant folder. The traversal is cycle-safe so
 * malformed parent links cannot make counting loop forever.
 */

export function getDescendantFolderIds(folderId, folders = [], parentFolderField = 'parent_folder_id') {
  const descendants = new Set();
  let changed = true;

  while (changed) {
    changed = false;
    for (const folder of folders) {
      if (folder.id === folderId || descendants.has(folder.id)) continue;
      const parentFolderId = folder?.[parentFolderField] ?? null;
      if (parentFolderId === folderId || descendants.has(parentFolderId)) {
        descendants.add(folder.id);
        changed = true;
      }
    }
  }

  return descendants;
}

export function buildFolderResourceCounts(
  resources = [],
  folders = [],
  resourceFolderField = 'folder_id',
  parentFolderField = 'parent_folder_id',
  fallbackSectionField = null,
) {
  const folderById = new Map(folders.map((folder) => [folder.id, folder]));
  const counts = {};

  for (const resource of resources) {
    let currentFolderId = resource?.[resourceFolderField] ?? null;
    const seen = new Set();

    while (currentFolderId && !seen.has(currentFolderId)) {
      seen.add(currentFolderId);
      if (folderById.has(currentFolderId)) {
        counts[currentFolderId] = (counts[currentFolderId] ?? 0) + 1;
      }
      currentFolderId = folderById.get(currentFolderId)?.[parentFolderField] ?? null;
    }

    // Lab resources may be uploaded directly at the semester/section level
    // with no folder_id. In that case the explicit section reference is the
    // authoritative logical parent and must still contribute to the fixed
    // system-folder count.
    if (!resource?.[resourceFolderField] && fallbackSectionField) {
      const sectionId = resource?.[fallbackSectionField] ?? null;
      const section = sectionId ? folderById.get(sectionId) : null;
      if (section?.is_system_folder) {
        counts[sectionId] = (counts[sectionId] ?? 0) + 1;
      }
    }
  }

  return counts;
}
