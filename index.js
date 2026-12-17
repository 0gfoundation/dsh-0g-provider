// @ts-check
// DeepSeek Harness (dsh) plugin for 0G Private Computer (https://pc.0g.ai): registers a "0g"
// model route with every chat model 0G's router serves, read from its public catalog and sent
// as OpenAI chat completions. The key is read from ZG_API_KEY when a request is made.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { toModels } from './models.js'

/** @typedef {import('./models.js').ModelEntry} ModelEntry */

export const name = '0g-provider'
export const inject = ['piAiProviders']

const DEFAULT_BASE_URL = 'https://router-api.0g.ai/v1'
// The catalog is public; a slow or unreachable router must not hold up dsh's startup for long.
const CATALOG_TIMEOUT_MS = 10_000
// After a failed fetch at startup, how often to try again until the catalog answers.
const RETRY_MS = 5 * 60_000

/**
 * The router endpoint: ZG_BASE_URL (e.g. a staging router) or the production one.
 * @param {NodeJS.ProcessEnv} [env]
 */
export function baseURLOf(env = process.env) {
  return (env.ZG_BASE_URL || DEFAULT_BASE_URL).replace(/\/+$/, '')
}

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

/**
 * The route's profile for a model list.
 * @param {string} baseURL
 * @param {ModelEntry[]} models
 */
export function profileOf(baseURL, models) {
  return {
    displayName: '0G Private Computer',
    apiKeyEnv: 'ZG_API_KEY',
    api: 'openai-completions',
    baseURL,
    // Sent for attribution, but today they don't affect the router's statistics:
    // it recognises dsh by dsh's own User-Agent.
    headers: { 'X-Title': 'DeepSeek Harness', 'HTTP-Referer': 'https://github.com/deepseek-ai/deepseek-harness' },
    // For a model whose catalog entry leaves its sizes out.
    defaultContextWindow: 128_000,
    defaultMaxTokens: 16_384,
    models,
  }
}

/**
 * @param {any} ctx - the cordis context, with the `piAiProviders` service injected.
 */
export async function apply(ctx) {
  const baseURL = baseURLOf()
  const cachePath = cachePathOf()
  // stderr, not ctx.logger: headless and the TUI do not print plugin logs, and a missing
  // model list must be visible.
  const notice = (/** @type {string} */ message) => console.error(`[0g] ${message}`)
  /** @type {{ replace(profile: object): void } | undefined} */
  let registration
  /** @param {ModelEntry[]} models */
  const publish = (models) => {
    if (registration) registration.replace(profileOf(baseURL, models))
    else registration = ctx.piAiProviders.register('0g', profileOf(baseURL, models))
  }

  try {
    publish(await fetchModels(baseURL, cachePath))
    return
  } catch (error) {
    const cached = cachedModels(baseURL, cachePath)
    notice(`could not load the model list (${/** @type {Error} */ (error).message}); ` +
      (cached.length ? `using the last one fetched (${cached.length} models)` : 'no 0G models until it answers'))
    if (cached.length) publish(cached)
  }

  // Keep trying in the background; the first list that arrives replaces the cached one.
  const timer = setInterval(async () => {
    let models
    try {
      models = await fetchModels(baseURL, cachePath)
    } catch {
      return // try again at the next tick
    }
    clearInterval(timer)
    try {
      publish(models)
      notice(`model list loaded (${models.length} models)`)
    } catch (error) {
      notice(`could not apply the model list: ${/** @type {Error} */ (error).message}`)
    }
  }, RETRY_MS)
  timer.unref?.()
  ctx.effect?.(() => () => clearInterval(timer))
}
