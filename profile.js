// @ts-check
// Builds the "0g" route's profile from the live catalog and what the user saved on the
// 0G card under Settings → Models. Kept free of dsh imports so it can be tested on its own.

/** @typedef {import('./models.js').ModelEntry} ModelEntry */

export const DEFAULT_BASE_URL = 'https://router-api.0g.ai/v1'
/** The one protocol every 0G chat model speaks; the card cannot change it. */
export const API = 'openai-completions'
export const API_KEY_ENV = 'ZG_API_KEY'
export const SOURCE_HEADERS = Object.freeze({
  'X-Title': 'DeepSeek Harness',
  'HTTP-Referer': 'https://github.com/deepseek-ai/deepseek-harness',
})

/** Card fields this plugin decides itself, whatever was saved. */
const FIXED = new Set(['provider', 'api'])

/**
 * @param {unknown} a
 * @param {unknown} b
 */
function same(a, b) {
  return JSON.stringify(a) === JSON.stringify(b)
}

/**
 * @param {unknown} v
 */
function isEmpty(v) {
  if (v === undefined || v === null || v === '') return true
  if (Array.isArray(v)) return v.length === 0
  return typeof v === 'object' && Object.keys(/** @type {object} */ (v)).length === 0
}

/**
 * The fields the user actually set on the card. The form fills every field it does not
 * see with its default (an empty list, the 1M-token context fallback and so on); those are
 * left out, so they do not override this plugin's own values.
 * @param {Record<string, unknown> | undefined} config - the row's config; a field may be a
 *   Volatile, read with get().
 * @param {Record<string, unknown>} [defaults] - each field's form default.
 * @returns {Record<string, any>}
 */
export function userFields(config, defaults = {}) {
  /** @type {Record<string, any>} */
  const out = {}
  for (const [field, raw] of Object.entries(config ?? {})) {
    if (FIXED.has(field)) continue
    const value = raw && typeof (/** @type {any} */ (raw).get) === 'function' ? /** @type {any} */ (raw).get() : raw
    if (isEmpty(value)) continue
    if (Object.hasOwn(defaults, field) && same(value, defaults[field])) continue
    out[field] = value
  }
  return out
}

/**
 * The catalog's models with the card's model entries applied: an entry whose id the catalog
 * lists changes only the fields it sets. An entry the catalog does not list is ignored: the
 * card's "Fetch available models" offers every model the router serves, image and speech
 * models included, and those must not appear among the chat models.
 * @param {ModelEntry[]} catalog
 * @param {Array<Record<string, any>>} [overrides]
 */
export function mergeModels(catalog, overrides = []) {
  const byId = new Map(catalog.map((m) => [m.id, /** @type {Record<string, any>} */ ({ ...m })]))
  for (const entry of overrides) {
    if (!entry || typeof entry.id !== 'string' || !byId.has(entry.id)) continue
    const own = Object.fromEntries(Object.entries(entry).filter(([, v]) => !isEmpty(v)))
    byId.set(entry.id, { ...byId.get(entry.id), ...own })
  }
  return [...byId.values()]
}

/**
 * The endpoint: the card's API address, then ZG_BASE_URL, then the production router.
 * @param {Record<string, any>} user
 * @param {NodeJS.ProcessEnv} [env]
 */
export function baseURLOf(user, env = process.env) {
  return String(user.baseURL || env.ZG_BASE_URL || DEFAULT_BASE_URL).replace(/\/+$/, '')
}

/**
 * The route's profile.
 * @param {object} input
 * @param {string} input.baseURL
 * @param {ModelEntry[]} input.models - from the catalog.
 * @param {Record<string, any>} [input.user] - from {@link userFields}.
 */
export function buildProfile({ baseURL, models, user = {} }) {
  const { models: overrides, headers, ...rest } = user
  return {
    displayName: '0G Private API',
    apiKeyEnv: API_KEY_ENV,
    // For a model whose catalog entry leaves its sizes out.
    defaultContextWindow: 128_000,
    defaultMaxTokens: 16_384,
    ...rest,
    // pi-ai sends `store: false` to OpenAI-compatible endpoints unless told not to; the router
    // rejects that field for some models (0gm-2.0: 422 "Unsupported chat request field", #6).
    // It only asks for what these endpoints do anyway, so it is never sent.
    compat: { ...(rest.compat ?? {}), supportsStore: false },
    api: API,
    baseURL,
    // Sent for attribution; the router itself recognises dsh by dsh's own User-Agent.
    headers: { ...(headers ?? {}), ...SOURCE_HEADERS },
    models: mergeModels(models, overrides),
  }
}
