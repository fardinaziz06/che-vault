/**
 * services/gallery.service.js
 * ─────────────────────────────────────────────────────────────────
 * Department Gallery — public reads (Sprint 3 Phase 2, `/gallery`)
 * plus Admin Gallery Manager writes (Sprint 3 Phase 3A,
 * `/admin/gallery`), against the same `gallery_memories`/
 * `gallery_media` schema.
 *
 * Sprint 3 Phase 1 (already merged) shipped `gallery_memories`/
 * `gallery_media`, their RLS ("public SELECT, admin write" — see
 * migration 015's own header), and the `gallery` Storage bucket this
 * file's callers read uploaded images/videos from (see
 * withResolvedMediaUrl() in pages/gallery/GalleryPage.js, which turns
 * the storage *paths* getMemoryById() returns below into real public
 * URLs via storage.service.js#getPublicUrl() — the same "resolve at
 * the page level" split VaultPage.js/SearchPage.js already use for
 * resource files, not something this service does itself). Sprint 3
 * Phase 2 then added the two read functions below, public-SELECT,
 * read-only by that phase's own explicit brief.
 *
 * Sprint 3 Phase 3A (Admin Gallery Memory Management) adds the three
 * write functions below — createMemory/updateMemoryTitle/deleteMemory
 * — for pages/admin/AdminGalleryPage.js. Title-only, matching
 * gallery_memories' own deliberately tiny column list (see the next
 * paragraph): there is no separate "admin gallery" service file (this
 * project's naming convention is one service per schema area, not per
 * page — same as resource.service.js serving both the Admin Resource
 * Manager and the student Vault). Media upload/deletion — the other
 * half of an eventual Admin Gallery Manager — followed in two later
 * phases; see the Phase 3B/3C paragraphs below. No migration, RLS, or
 * Storage policy changes ship with Phase 3A — 015's existing "admin
 * write" policies (Section 5) already cover every write below.
 *
 * Sprint 3 Phase 3B (Media Uploads + External Links) adds the three
 * functions after deleteMemory() below: addGalleryImage/
 * addGalleryVideo/addGalleryLink - the "attach media to a memory"
 * half deleteMemory()'s own doc comment already anticipated.
 * addGalleryImage()/addGalleryVideo() call
 * storage.service.js#uploadGalleryMedia() first, then insert the
 * matching gallery_media row, and roll the upload back (delete the
 * just-written Storage object) if that insert fails - this feature's
 * own "ROLLBACK REQUIREMENT" - via the shared, private
 * _addUploadedGalleryMedia() both wrap. addGalleryLink() never
 * touches Storage; it validates and inserts the row directly, the
 * same single-field validate-then-insert shape createMemory() already
 * uses below. Still no migration/RLS/Storage-policy changes (the same
 * "admin write" policies already cover these three inserts too), and
 * still no media *deletion* of any kind — that's this next phase:
 *
 * Sprint 3 Phase 3C (Media Deletion, Storage Cleanup & UI Polish)
 * closes the loop Phase 3B opened, and finally builds the cleanup
 * pass deleteMemory()'s own doc comment has been anticipating since
 * Phase 3A. Three changes, all below:
 *   - deleteGalleryMedia(mediaId) — delete ONE media row. image/video:
 *     Storage object first, then the row, in that order, and the row
 *     is left in place if the Storage delete fails — same
 *     storage-object-then-DB-row safe ordering
 *     resource.service.js#deleteResourceCompletely() already
 *     established, just against gallery_media instead of resources.
 *     link: no Storage object exists, so this is a straight row
 *     delete. Both paths share the new private _deleteOneMediaItem()
 *     helper just below deleteMemory(), the same "shared helper
 *     private to this service" allowance _addUploadedGalleryMedia()
 *     already uses for its own two thin callers (addGalleryImage()/
 *     addGalleryVideo() above).
 *   - clearMemoryMedia(memoryId) — delete EVERY media row belonging to
 *     one memory, keeping the memory itself. Best-effort and
 *     per-item, reusing that same _deleteOneMediaItem() helper in a
 *     loop — same "fetch the list, loop, log+count each failure,
 *     don't let one bad object stop the rest" shape
 *     the resource Storage cleanup pattern already
 *     established for a subject's resources. Always resolves
 *     `success: true` with a { deleted, failed, total } breakdown
 *     (never `fail()` outright once the initial fetch succeeds) —
 *     pages/admin/AdminGalleryPage.js is what turns that breakdown
 *     into the right toast wording, the same division of labor every
 *     other write in this file already keeps with its own caller.
 *   - deleteMemory() (below) now performs Storage cleanup BEFORE the
 *     memory row delete, instead of the row-only delete Phase
 *     3A/3B shipped — see that function's own doc comment for exactly
 *     why this one, unlike the resource cleanup precedent where the parent
 *     deletion is allowed to continue independently, makes the row
 *     delete itself conditional on that cleanup fully succeeding.
 *
 * No migration, RLS, or Storage policy changes ship with Phase 3C
 * either — the existing "admin write"/"admin delete" policies
 * (migration 015, Section 5) already cover every DELETE below, the
 * same way they already covered every INSERT Phase 3A/3B added.
 *
 * 015 deliberately ships no `description`, `cover_image`, or `date`
 * column on `gallery_memories`, and no per-item `title`/`caption`
 * column on `gallery_media` (this feature's own "DO NOT OVERENGINEER"
 * note: "The memory title is enough."). Three consequences follow, all
 * handled here rather than by asking for a schema change:
 *   - getMemories() below has nothing but each memory's own media to
 *     derive a hub-grid thumbnail from, so it picks one: the first
 *     image (else first video, else first link, else none) — see
 *     _pickPreview() below.
 *   - Every media item's `url` column does double duty depending on
 *     `media_type`: a Storage *path* inside the `gallery` bucket for
 *     'image'/'video', or the external URL itself, verbatim, for
 *     'link' (015's own CHECK constraint documents this; nothing here
 *     re-validates it). getMemoryById() returns it exactly as stored
 *     either way — telling those two cases apart is the caller's job,
 *     same as `media_type` already lets it (see GalleryMediaGrid.js).
 *   - createMemory()/updateMemoryTitle() below have exactly one field
 *     to ever write — `title` — unlike resource.service.js's/
 *     students.service.js's WRITABLE_FIELDS allowlists, which each
 *     pick from several. No allowlist helper is introduced for one
 *     field.
 *
 * NAMING — mirrors students.service.js/resource.service.js's
 * <verb><Entity> convention.
 *
 * Two read functions, two different shapes, on purpose — not one
 * function reused two ways:
 *   - getMemories() is the hub grid's list call. It embeds
 *     `gallery_media(*)` (one query, same "embed then reshape in JS"
 *     pattern students.service.js's BATCH_EMBED/_flattenBatch already
 *     use for `students`) but keeps only `media_count` and one
 *     `preview` item per memory afterward — a memory with two hundred
 *     photos should cost the hub grid one thumbnail, not two hundred
 *     rows of payload.
 *   - getMemoryById() is the detail view's call, fetched fresh the
 *     moment a memory card is actually opened
 *     (pages/gallery/GalleryPage.js#handleOpenMemory()) rather than
 *     reusing whatever getMemories() already had in memory — same
 *     embed, but this time every media row survives (media: [...]),
 *     sorted to a stable, predictable order (created_at ascending —
 *     insertion order, the only ordering this phase's brief allows;
 *     see this feature's own "DO NOT OVERENGINEER" note against
 *     "complex ordering controls").
 * ─────────────────────────────────────────────────────────────────
 */

import { getSupabaseClient } from './core/supabaseClient.js';
import { ok, fail, notConfigured, serviceCall } from './core/apiClient.js';
import { uploadGalleryMedia, deleteFile, GALLERY_BUCKET } from './storage.service.js';
import { isValidUrl } from '../utils/validators.js';
import { logger } from '../utils/logger.js';

const SERVICE = 'gallery.service';

// Preference order for getMemories()'s hub-grid thumbnail — see this
// file's header. A memory with only links (no image/video) still gets
// *a* preview so GalleryCard.js can show something other than a blank
// tile, just not an image thumbnail — see that file for how each
// media_type renders on the card.
const PREVIEW_PRIORITY = ['image', 'video', 'link'];

/**
 * @param {{media_type: string, url: string}[]} media
 * @returns {{media_type: string, url: string}|null}
 */
function _pickPreview(media) {
  for (const type of PREVIEW_PRIORITY) {
    const found = media.find((item) => item.media_type === type);
    if (found) return { media_type: found.media_type, url: found.url };
  }
  return null; // no media at all yet — a legitimate state, see GalleryCard.js
}

/**
 * Reshapes one embedded `gallery_memories` + `gallery_media(*)` row
 * into the hub-grid shape getMemories() hands its caller — see this
 * file's header for why this discards the full media array rather
 * than keeping it.
 *
 * Sprint 3 Phase 3A additionally tallies media_count by media_type
 * (image_count/video_count/link_count) — the Admin Hub's own row meta
 * line ("N images · N videos · N links",
 * components/dashboard/GalleryMemoriesPage.js) needs the breakdown,
 * not just the single total media_count the Public Gallery's hub grid
 * already had. Computed from the same `gallery_media(*)` embed this
 * function already received — no second query. Purely additive:
 * media_count/preview, the only two fields GalleryCard.js reads (see
 * that file's own header), are unchanged, so the Public Gallery's
 * return-shape contract is untouched — see this file's header.
 * @param {object} row
 */
function _summarizeMemory(row) {
  const { gallery_media: media = [], ...memory } = row;
  const counts = { image: 0, video: 0, link: 0 };
  media.forEach((item) => {
    if (Object.prototype.hasOwnProperty.call(counts, item.media_type)) {
      counts[item.media_type] += 1;
    }
  });
  return {
    ...memory,
    media_count: media.length,
    image_count: counts.image,
    video_count: counts.video,
    link_count: counts.link,
    preview: _pickPreview(media),
  };
}

/**
 * Reshapes one embedded `gallery_memories` + `gallery_media(*)` row
 * into the detail-view shape getMemoryById() hands its caller —
 * renames the embed key the same way students.service.js's
 * _flattenBatch() does (`gallery_media` -> `media`), and sorts it to a
 * stable order — see this file's header for why.
 * @param {object} row
 */
function _normalizeMemoryDetail(row) {
  const { gallery_media: media = [], ...memory } = row;
  const sorted = [...media].sort(
    (a, b) => new Date(a.created_at) - new Date(b.created_at)
  );
  return { ...memory, media: sorted };
}

/**
 * Every memory for the Gallery's hub grid, newest first, each carrying
 * a lightweight `media_count` and a single `preview` item instead of
 * its full media list — see this file's header for why, and
 * getMemoryById() below for the full-detail counterpart this hands off
 * to once a memory is actually opened.
 *
 * @returns {Promise<import('./core/apiClient.js').ServiceResponse>}
 *   data: (Memory & { media_count: number, preview: {media_type: string, url: string}|null })[]
 */
export async function getMemories() {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.getMemories`);

  const result = await serviceCall(
    () => client
      .from('gallery_memories')
      .select('*, gallery_media(*)')
      .order('created_at', { ascending: false }),
    `${SERVICE}.getMemories`
  );
  if (!result.success) return result;

  return ok(result.data.map(_summarizeMemory));
}

/**
 * One memory plus every media item it contains (images/videos/links),
 * in the order they were added — see this file's header for why. Used
 * by pages/gallery/GalleryPage.js#handleOpenMemory() the moment a
 * memory card is clicked; not called anywhere during the hub grid's
 * own initial load (see getMemories() above).
 *
 * @param {string} memoryId
 * @returns {Promise<import('./core/apiClient.js').ServiceResponse>}
 *   data: Memory & { media: {id: string, media_type: string, url: string, created_at: string}[] }
 */
export async function getMemoryById(memoryId) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.getMemoryById`, null);

  if (!memoryId) return fail('memoryId is required.');

  const result = await serviceCall(
    () => client
      .from('gallery_memories')
      .select('*, gallery_media(*)')
      .eq('id', memoryId)
      .single(),
    `${SERVICE}.getMemoryById`
  );
  if (!result.success) return result;

  return ok(_normalizeMemoryDetail(result.data));
}

// ═══════════════════════════════════════════════════════════════════
// MEMORIES — writes (Sprint 3 Phase 3A — Admin Gallery Memory Management)
// ═══════════════════════════════════════════════════════════════════
// Admin-only (RLS: gallery_memories_insert_admin / _update_admin /
// _delete_admin — migration 015, Section 5). gallery_memories carries
// exactly one writable column — title — so unlike
// resource.service.js's/students.service.js's _pick()-against-an-
// allowlist pattern, each function below just reads that one field
// directly; see this file's header for why no allowlist helper is
// introduced for it.

/**
 * Create a memory — Admin only. `title` is the entire payload; see
 * this file's header for why gallery_memories has nothing else to
 * collect here.
 *
 * @param {string} title
 * @returns {Promise<import('./core/apiClient.js').ServiceResponse>}
 *   data: Memory (id, title, created_at, updated_at)
 */
export async function createMemory(title) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.createMemory`, null);

  const trimmed = typeof title === 'string' ? title.trim() : '';
  if (!trimmed) return fail('Title is required.');

  return serviceCall(
    () => client.from('gallery_memories').insert({ title: trimmed }).select().single(),
    `${SERVICE}.createMemory`
  );
}

/**
 * Rename a memory — Admin only. The ONLY field Phase 3A allows
 * editing (this feature's own brief: "Allow editing ONLY: title") —
 * there is nothing else on gallery_memories to update; see this
 * file's header.
 *
 * @param {string} memoryId
 * @param {string} title
 * @returns {Promise<import('./core/apiClient.js').ServiceResponse>}
 *   data: Memory
 */
export async function updateMemoryTitle(memoryId, title) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.updateMemoryTitle`, null);

  if (!memoryId) return fail('memoryId is required.');

  const trimmed = typeof title === 'string' ? title.trim() : '';
  if (!trimmed) return fail('Title is required.');

  return serviceCall(
    () => client
      .from('gallery_memories')
      .update({ title: trimmed })
      .eq('id', memoryId)
      .select()
      .single(),
    `${SERVICE}.updateMemoryTitle`
  );
}

/**
 * Delete a memory — Admin only.
 *
 * gallery_media.memory_id is `ON DELETE CASCADE` (015), so the row
 * delete at the bottom of this function already removes every media
 * *row* this memory owns — nothing further needed for that half. What
 * CASCADE can't do is clean up the *Storage objects* an 'image'/
 * 'video' media row's `url` points at inside the "gallery" bucket —
 * 015's own gallery_media.url column comment is explicit: "nothing in
 * this project cascades a Postgres delete into Storage automatically."
 *
 * Sprint 3 Phase 3C fills in the Storage-cleanup pass this function's
 * doc comment had been anticipating since Phase 3A (back when no
 * memory could hold any media to clean up yet — Phase 3B is what
 * changed that): fetch this memory's media, best-effort-delete every
 * 'image'/'video' Storage object (links are skipped entirely — they
 * never touch Storage, see gallery.service.js's header), and only THEN
 * delete the memory row. Deliberately mirrors
 * the resource Storage cleanup pattern's own "fetch, loop,
 * log+count each failure, don't let one bad object stop the rest"
 * shape for the loop itself — but NOT that function's "the parent
 * deletion is happening either way" conclusion: there, the subject row
 * delete is a separate, independently-triggered call the cleanup pass
 * merely precedes, so a partial Storage failure can't block it. Here,
 * the two are one function, so a partial Storage failure DOES block
 * the memory-row delete — see the `failed > 0` guard below — rather
 * than proceeding and leaving whatever couldn't be removed orphaned in
 * the bucket once CASCADE takes its matching row away underneath it
 * (this feature's own "Do NOT leave uploaded files orphaned"). A
 * memory that fails to delete this way is left completely untouched —
 * row, remaining media rows, and every Storage object all still
 * intact — so a retry is always safe: any object already removed on a
 * prior attempt is simply a no-op the next time (Supabase Storage's
 * own remove() doesn't error on an already-missing object — see
 * storage.service.js#deleteFile()'s own doc comment).
 *
 * @param {string} memoryId
 * @returns {Promise<import('./core/apiClient.js').ServiceResponse>}
 */
export async function deleteMemory(memoryId) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.deleteMemory`, null);

  if (!memoryId) return fail('memoryId is required.');

  const memoryResult = await getMemoryById(memoryId);
  if (!memoryResult.success) return fail(memoryResult.error ?? 'Memory not found.');

  // Links carry no Storage object (015's own gallery_media.url column
  // comment) — "Links must be ignored for Storage cleanup" per this
  // feature's own brief — so only image/video items are candidates.
  const storageItems = (memoryResult.data.media || []).filter((item) => item.media_type !== 'link');

  let failed = 0;
  for (const item of storageItems) {
    // eslint-disable-next-line no-await-in-loop -- intentionally sequential; small per-memory counts, same sequential Storage-cleanup precedent
    const result = await deleteFile(GALLERY_BUCKET, item.url);
    if (!result.success) {
      failed += 1;
      logger.warn(`[${SERVICE}.deleteMemory] Could not delete storage object "${item.url}":`, result.error);
    }
  }

  if (failed > 0) {
    logger.warn(
      `[${SERVICE}.deleteMemory] ${failed} of ${storageItems.length} storage object(s) for memory "${memoryId}" could not be deleted — ` +
      'memory row left in place so nothing already-referenced is orphaned in the bucket.'
    );
    return fail(
      `${failed} file${failed === 1 ? '' : 's'} could not be removed from storage, so the memory was not deleted. Please try again.`
    );
  }

  logger.info(`[${SERVICE}.deleteMemory] Storage cleanup complete for memory "${memoryId}" (${storageItems.length} object(s)) — deleting memory row.`);

  return serviceCall(
    () => client.from('gallery_memories').delete().eq('id', memoryId),
    `${SERVICE}.deleteMemory`
  );
}

// ═══════════════════════════════════════════════════════════════════
// MEDIA - writes (Sprint 3 Phase 3B - Media Uploads + External Links)
// ═══════════════════════════════════════════════════════════════════
// Admin-only, same gallery_media_insert_admin RLS policy (migration
// 015, Section 5) every function below relies on - no new policy
// needed.

function _addGalleryFnName(mediaType) {
  return mediaType === 'image' ? `${SERVICE}.addGalleryImage` : `${SERVICE}.addGalleryVideo`;
}

/**
 * Shared upload-then-insert-then-rollback-on-failure flow behind
 * addGalleryImage()/addGalleryVideo() - identical for both media
 * types, so it lives here once rather than being duplicated across
 * the two thin exported wrappers below (same "keep a cleaner shared
 * helper private to this service" allowance this feature's own brief
 * gives). See this file's header for the rollback requirement this
 * implements and why it sits here rather than in a page controller
 * the way pages/admin/AdminResourcesPage.js#handleUploadSubmit()'s
 * equivalent resource-upload flow does.
 *
 * @param {string} memoryId
 * @param {'image'|'video'} mediaType
 * @param {File} file
 * @returns {Promise<import('./core/apiClient.js').ServiceResponse>}
 *   data: MediaRow & { publicUrl } on success
 */
async function _addUploadedGalleryMedia(memoryId, mediaType, file) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(_addGalleryFnName(mediaType), null);
  if (!memoryId) return fail('memoryId is required.');

  // Step 1 - Storage. uploadGalleryMedia() runs its own file
  // validation (extension/size against the Gallery's own allow-list -
  // see config/storage.config.js) before ever touching the network;
  // a validation failure here writes nothing, so there is nothing to
  // roll back.
  const uploadResult = await uploadGalleryMedia(file, { memoryId, mediaType });
  if (!uploadResult.success) return uploadResult;

  // Step 2 - Database.
  const insertResult = await serviceCall(
    () => client
      .from('gallery_media')
      .insert({ memory_id: memoryId, media_type: mediaType, url: uploadResult.data.path })
      .select()
      .single(),
    _addGalleryFnName(mediaType)
  );

  if (insertResult.success) {
    return ok({ ...insertResult.data, publicUrl: uploadResult.data.publicUrl });
  }

  // Step 3 - Rollback. The upload above succeeded but the row could
  // not be created - the admin must never be left with an orphaned
  // Storage object (this feature's own "ROLLBACK REQUIREMENT").
  logger.warn(
    `[${SERVICE}] gallery_media insert failed after a successful ${mediaType} upload to "${uploadResult.data.path}" - rolling the upload back.`,
    insertResult.error
  );

  const rollbackResult = await deleteFile(GALLERY_BUCKET, uploadResult.data.path);

  if (!rollbackResult.success) {
    logger.error(
      `[${SERVICE}] Rollback FAILED - "${uploadResult.data.path}" is now an orphaned object in the "${GALLERY_BUCKET}" bucket and needs manual cleanup.`,
      rollbackResult.error
    );
    return fail(
      `${insertResult.error || 'The media record could not be saved.'} The uploaded file could not be removed automatically and may need manual cleanup.`,
      insertResult.code
    );
  }

  logger.info(`[${SERVICE}] Rollback succeeded - "${uploadResult.data.path}" was removed from Storage.`);
  return fail(
    insertResult.error || 'The media record could not be saved. The upload was rolled back, so nothing was left behind.',
    insertResult.code
  );
}

/**
 * Add an image to an existing memory - Admin only. Uploads into the
 * `gallery` bucket, then inserts the matching gallery_media row;
 * rolls the upload back if that insert fails - see
 * _addUploadedGalleryMedia() above.
 *
 * @param {string} memoryId
 * @param {File} file
 * @returns {Promise<import('./core/apiClient.js').ServiceResponse>}
 *   data: MediaRow & { publicUrl }
 */
export async function addGalleryImage(memoryId, file) {
  return _addUploadedGalleryMedia(memoryId, 'image', file);
}

/**
 * Add a video to an existing memory - Admin only. Same upload-then-
 * insert-then-rollback-on-failure flow as addGalleryImage() above,
 * just mediaType: 'video'.
 *
 * @param {string} memoryId
 * @param {File} file
 * @returns {Promise<import('./core/apiClient.js').ServiceResponse>}
 *   data: MediaRow & { publicUrl }
 */
export async function addGalleryVideo(memoryId, file) {
  return _addUploadedGalleryMedia(memoryId, 'video', file);
}

/**
 * Add an external link to an existing memory - Admin only. Never
 * touches Storage (this feature's own brief: "do NOT upload anything
 * to Storage" for links) - just a validate-then-insert, the same
 * single-field shape createMemory() above already uses.
 *
 * @param {string} memoryId
 * @param {string} url
 * @returns {Promise<import('./core/apiClient.js').ServiceResponse>}
 *   data: MediaRow
 */
export async function addGalleryLink(memoryId, url) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.addGalleryLink`, null);
  if (!memoryId) return fail('memoryId is required.');

  const trimmed = typeof url === 'string' ? url.trim() : '';
  if (!trimmed) return fail('URL is required.');
  if (!isValidUrl(trimmed)) return fail('Please enter a valid URL (starting with http:// or https://).');

  return serviceCall(
    () => client
      .from('gallery_media')
      .insert({ memory_id: memoryId, media_type: 'link', url: trimmed })
      .select()
      .single(),
    `${SERVICE}.addGalleryLink`
  );
}

// ═══════════════════════════════════════════════════════════════════
// MEDIA - deletes (Sprint 3 Phase 3C - Media Deletion, Storage
// Cleanup & UI Polish)
// ═══════════════════════════════════════════════════════════════════
// Admin-only, same gallery_media_delete_admin RLS policy (migration
// 015, Section 5) every function below relies on - no new policy
// needed. Bulk checkbox/multi-select deletion is explicitly out of
// scope for this phase (its own brief: "Do NOT implement... bulk
// subset selection") - deleteGalleryMedia() (one item) and
// clearMemoryMedia() (every item in one memory) below are the only
// two deletion entry points.

/**
 * Deletes ONE media row's underlying Storage object — 'image'/'video'
 * only; a 'link' row's `url` is an external address, never a Storage
 * path, and "must NEVER be passed to Storage deletion" per this
 * feature's own brief — and, only if that succeeds (or there was
 * nothing to delete in the first place), the gallery_media row itself.
 * Shared, private helper behind both deleteGalleryMedia() (one
 * admin-confirmed item) and clearMemoryMedia() (every item in a
 * memory, looped) below — same "keep a shared helper private to this
 * service rather than duplicating it across two thin callers"
 * allowance _addUploadedGalleryMedia() already uses above for
 * addGalleryImage()/addGalleryVideo().
 *
 * Mirrors resource.service.js#deleteResourceCompletely()'s safe
 * ordering exactly: Storage object first, DB row second, and the row
 * is deliberately left in place if the Storage delete fails — "Do NOT
 * silently delete the database row if Storage deletion fails" per
 * this feature's own brief — so a failed cleanup is always visible
 * (the item is still sitting right there to retry) rather than a
 * silently orphaned Storage object with no row left pointing at it.
 *
 * @param {import('@supabase/supabase-js').SupabaseClient} client
 * @param {{id: string, media_type: 'image'|'video'|'link', url: string}} media
 * @returns {Promise<import('./core/apiClient.js').ServiceResponse>}
 */
async function _deleteOneMediaItem(client, media) {
  if (media.media_type !== 'link') {
    const storageResult = await deleteFile(GALLERY_BUCKET, media.url);
    if (!storageResult.success) {
      logger.warn(
        `[${SERVICE}._deleteOneMediaItem] Storage delete failed for "${media.url}" — row left in place.`,
        storageResult.error
      );
      return fail(storageResult.error ?? 'Could not delete the stored file; media was not deleted.');
    }
  }

  return serviceCall(
    () => client.from('gallery_media').delete().eq('id', media.id),
    `${SERVICE}._deleteOneMediaItem`
  );
}

/**
 * Delete ONE media item (image, video, or link) — Admin only. Fetches
 * the row directly by id (rather than requiring the caller to already
 * have it in hand) so pages/admin/AdminGalleryPage.js can call this
 * with nothing more than the id GalleryMediaGrid.js's own Delete
 * button already carries on every tile. See _deleteOneMediaItem()
 * above for the actual Storage-then-row ordering and failure handling
 * this delegates to.
 *
 * @param {string} mediaId
 * @returns {Promise<import('./core/apiClient.js').ServiceResponse>}
 */
export async function deleteGalleryMedia(mediaId) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.deleteGalleryMedia`, null);
  if (!mediaId) return fail('mediaId is required.');

  const fetchResult = await serviceCall(
    () => client.from('gallery_media').select('*').eq('id', mediaId).single(),
    `${SERVICE}.deleteGalleryMedia`
  );
  if (!fetchResult.success) return fail(fetchResult.error ?? 'Media item not found.');

  return _deleteOneMediaItem(client, fetchResult.data);
}

/**
 * "Clear All Media" — delete every media item belonging to one memory
 * while keeping the memory itself. Admin only.
 *
 * Fetches the memory's current media via getMemoryById() (same "fetch
 * fresh right before acting" precedent from deleteResourceCompletely() —
 * never trusts a caller-supplied list that might be stale), then loops
 * _deleteOneMediaItem() above over every item — the same best-effort
 * "log+count each failure, don't let one bad object stop the rest"
 * cleanup pattern, so a Storage
 * hiccup on item 3 of 10 doesn't block items 4 through 10 from still
 * being cleared. Because each item goes through
 * _deleteOneMediaItem()'s own safe ordering, a failed item's row is
 * always left in place right alongside its (still-undeleted) Storage
 * object — never a dangling row, never an orphaned file, regardless of
 * how many other items in the same call succeeded around it.
 *
 * Always resolves `success: true` with a { deleted, failed, total }
 * breakdown once the initial fetch succeeds — never `fail()` outright
 * just because some items failed (this feature's own brief: "do not
 * pretend everything succeeded" is about the *toast*, not about this
 * function refusing to report what actually happened). Turning that
 * breakdown into the right toast wording — a plain success when
 * nothing failed, a more urgent one naming the failure count when
 * something didn't clear — is pages/admin/AdminGalleryPage.js's job,
 * the same division of labor every other write in this file already
 * keeps with its own caller.
 *
 * @param {string} memoryId
 * @returns {Promise<import('./core/apiClient.js').ServiceResponse>}
 *   data: { deleted: number, failed: number, total: number }
 */
export async function clearMemoryMedia(memoryId) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.clearMemoryMedia`, null);
  if (!memoryId) return fail('memoryId is required.');

  const memoryResult = await getMemoryById(memoryId);
  if (!memoryResult.success) return fail(memoryResult.error ?? "Could not load the memory's media.");

  const media = memoryResult.data.media || [];
  if (media.length === 0) return ok({ deleted: 0, failed: 0, total: 0 });

  let deleted = 0;
  let failed = 0;

  for (const item of media) {
    // eslint-disable-next-line no-await-in-loop -- intentionally sequential; small per-memory counts, same sequential Storage-cleanup precedent
    const result = await _deleteOneMediaItem(client, item);
    if (result.success) {
      deleted += 1;
    } else {
      failed += 1;
      logger.warn(`[${SERVICE}.clearMemoryMedia] Could not delete media "${item.id}" (${item.media_type}):`, result.error);
    }
  }

  logger.info(`[${SERVICE}.clearMemoryMedia] memory=${memoryId}: ${deleted} media item(s) deleted, ${failed} failed, out of ${media.length}.`);

  return ok({ deleted, failed, total: media.length });
}

export default {
  getMemories,
  getMemoryById,
  createMemory,
  updateMemoryTitle,
  deleteMemory,
  addGalleryImage,
  addGalleryVideo,
  addGalleryLink,
  deleteGalleryMedia,
  clearMemoryMedia,
};
