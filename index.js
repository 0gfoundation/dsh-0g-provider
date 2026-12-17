// @ts-check
// DeepSeek Harness (dsh) plugin for 0G Private Computer (https://pc.0g.ai): registers a "0g"
// model route with every chat model 0G's router serves, read from its public catalog and sent
// as OpenAI chat completions. It carries the pi-ai provider form, so Settings → Models shows a
// 0G card where the key can be entered; the key is resolved from ZG_API_KEY per request.
import z from '@deepseek-ai/schemastery'
import { Config as ProviderConfig } from '@deepseek-ai/dsh-llm-pi-ai/provider'
import { cachedModels, cachePathOf, fetchModels } from './catalog.js'
import { API, baseURLOf, buildProfile, userFields } from './profile.js'

/** @typedef {import('./models.js').ModelEntry} ModelEntry */

export const name = '0g-provider'
export const inject = ['piAiProviders']

// The pi-ai provider form, with the protocol narrowed to the one every 0G chat model speaks.
// Settings → Models draws a card for a row whose form has the same fields as this one.
export const Config = z.object({ ...ProviderConfig.dict, api: z.union([API]).volatile() })

/** Each field's form default, which a saved config carries without the user having set it. */
const DEFAULTS = Object.fromEntries(Object.entries(ProviderConfig.dict)
  .map(([field, schema]) => [field, schema?.meta?.default])
  .filter(([, value]) => value !== undefined))

// After a failed catalog fetch, how often to try again until the router answers.
const RETRY_MS = 5 * 60_000

/**
 * @param {any} ctx - the cordis context, with the `piAiProviders` service injected.
 * @param {Record<string, unknown>} config - the row's config: what the 0G card saved.
 */
export async function apply(ctx, config) {
  const cachePath = cachePathOf()
  // stderr, not ctx.logger: headless and the TUI do not print plugin logs, and a missing
  // model list must be visible.
  const notice = (/** @type {string} */ message) => console.error(`[0g] ${message}`)
  const route = typeof config?.provider === 'string' && config.provider ? config.provider : '0g'

  let baseURL = baseURLOf(userFields(config, DEFAULTS))
  /** @type {ModelEntry[]} */
  let catalog = []
  /** @type {{ (): void, replace(profile: object): void } | undefined} */
  let registration
  /** @type {ReturnType<typeof setInterval> | undefined} */
  let retry

  const publish = () => {
    const profile = buildProfile({ baseURL, models: catalog, user: userFields(config, DEFAULTS) })
    if (registration) registration.replace(profile)
    else if (profile.models.length > 0) registration = ctx.piAiProviders.register(route, profile)
  }

  /** Load the catalog for the current endpoint; on failure fall back to its cache and keep retrying. */
  const load = async () => {
    const target = baseURL
    try {
      catalog = await fetchModels(target, cachePath)
      return true
    } catch (error) {
      catalog = cachedModels(target, cachePath)
      notice(`could not load the model list from ${target} (${/** @type {Error} */ (error).message}); ` +
        (catalog.length ? `using the last one fetched (${catalog.length} models)` : 'no 0G models until it answers'))
      return false
    }
  }

  const stopRetry = () => { if (retry) clearInterval(retry); retry = undefined }
  const startRetry = () => {
    stopRetry()
    retry = setInterval(async () => {
      const target = baseURL
      let models
      try {
        models = await fetchModels(target, cachePath)
      } catch {
        return // try again at the next tick
      }
      if (target !== baseURL) return
      stopRetry()
      catalog = models
      try {
        publish()
        notice(`model list loaded (${models.length} models)`)
      } catch (error) {
        notice(`could not apply the model list: ${/** @type {Error} */ (error).message}`)
      }
    }, RETRY_MS)
    retry.unref?.()
  }
  ctx.effect?.(() => stopRetry)

  if (!(await load())) startRetry()
  publish()

  // The card saved new values: apply them, and read the catalog again if the address changed.
  ctx.on('loader/volatile-update', () => {
    const next = baseURLOf(userFields(config, DEFAULTS))
    if (next === baseURL) {
      publish()
      return
    }
    baseURL = next
    stopRetry()
    load().then((ok) => {
      if (!ok) startRetry()
      if (baseURL === next) publish()
    }, () => {})
  })
}
