/**
 * services/search.service.js
 *
 * Full-text search for student-facing academic resources.
 *
 * SETUP IN SUPABASE (apply via SQL Editor):
 *
 *   ALTER TABLE resources ADD COLUMN IF NOT EXISTS fts tsvector
 *     GENERATED ALWAYS AS (to_tsvector('english', coalesce(title,'') || ' ' || coalesce(description,'')))
 *     STORED;
 *   CREATE INDEX IF NOT EXISTS resources_fts_idx ON resources USING GIN(fts);
 */

import { getSupabaseClient } from './core/supabaseClient.js';
import { ok, serviceCall, notConfigured } from './core/apiClient.js';
import { logger } from '../utils/logger.js';

const SERVICE = 'search.service';
const MIN_QUERY_LENGTH = 2;
const DEFAULT_LIMIT = 10;

/**
 * Search academic resources.
 *
 * @param {string} query - raw user input
 * @param {{ limit?: number }} [options]
 * @returns {Promise<ServiceResponse>}
 *   data: { resources: Resource[] }
 */
export async function search(query, { limit = DEFAULT_LIMIT } = {}) {
  const empty = { resources: [] };

  if (!query || query.trim().length < MIN_QUERY_LENGTH) {
    return ok(empty);
  }

  const result = await searchResources(query, limit);
  return ok({ resources: result.success ? result.data ?? [] : [] });
}

/**
 * Search resources only.
 *
 * @param {string} query
 * @param {number} [limit]
 * @returns {Promise<ServiceResponse>} data: Resource[]
 */
export async function searchResources(query, limit = DEFAULT_LIMIT) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.searchResources`);
  if (!query || query.trim().length < MIN_QUERY_LENGTH) return ok([]);

  const tsQuery = query.trim().replace(/\s+/g, ' & ');
  logger.info(`[${SERVICE}.searchResources] query="${query}"`);

  return _searchTable(
    client,
    'resources',
    tsQuery,
    limit,
    'id, title, description, file_type, file_url, course_id, created_at'
  );
}

/**
 * Run a full-text search against a table's `fts` column.
 *
 * @param {import('@supabase/supabase-js').SupabaseClient} client
 * @param {string} table
 * @param {string} tsQuery - already-sanitised tsquery string
 * @param {number} limit
 * @param {string} [columns='*']
 * @returns {Promise<ServiceResponse>}
 */
async function _searchTable(client, table, tsQuery, limit, columns = '*') {
  return serviceCall(
    () => client
      .from(table)
      .select(columns)
      .textSearch('fts', tsQuery, { type: 'websearch', config: 'english' })
      .limit(limit),
    `${SERVICE}._searchTable[${table}]`
  );
}
