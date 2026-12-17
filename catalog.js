// @ts-check
// 0G's public model catalog: fetched at startup, cached for when the router cannot be reached.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { toModels } from './models.js'

/** @typedef {import('./models.js').ModelEntry} ModelEntry */

// The catalog is public; a slow or unreachable router must not hold up dsh's startup for long.
const CATALOG_TIMEOUT_MS = 10_000

/**
 * Where the last fetched catalog is kept: $DSH_HOME/cache/0g-models.json (DSH_HOME defaults to ~/.dsh).
 * @param {NodeJS.ProcessEnv} [env]
 */
export function cachePathOf(env = process.env) {
  return join(env.DSH_HOME || join(homedir(), '.dsh'), 'cache', '0g-models.json')
}

/**
 * Fetch the catalog and keep it as the fallback for the next start.
 * @param {string} baseURL
 * @param {string} cachePath
 * @param {typeof fetch} [fetchImpl]
 * @returns {Promise<ModelEntry[]>}
 */
export async function fetchModels(baseURL, cachePath, fetchImpl = fetch) {
  const res = await fetchImpl(`${baseURL}/models`, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(CATALOG_TIMEOUT_MS),
  })
  if (!res.ok) throw new Error(`GET ${baseURL}/models: HTTP ${res.status}`)
  const body = /** @type {{ data?: unknown }} */ (await res.json())
  if (!Array.isArray(body?.data)) throw new Error(`GET ${baseURL}/models: no model list`)
  const models = toModels(body.data)
  if (models.length === 0) throw new Error(`GET ${baseURL}/models: no chat models`)
  try {
    mkdirSync(dirname(cachePath), { recursive: true })
    const tmp = `${cachePath}.${process.pid}.tmp`
    writeFileSync(tmp, JSON.stringify({ baseURL, models }))
    renameSync(tmp, cachePath)
  } catch {
    // a cache that cannot be written only costs the offline fallback
  }
  return models
}

/**
 * The last catalog fetched from this same router, or none.
 * @param {string} baseURL
 * @param {string} cachePath
 * @returns {ModelEntry[]}
 */
export function cachedModels(baseURL, cachePath) {
  try {
    const cache = JSON.parse(readFileSync(cachePath, 'utf8'))
    return cache?.baseURL === baseURL && Array.isArray(cache.models) ? cache.models : []
  } catch {
    return []
  }
}
