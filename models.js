// @ts-check
// Maps 0G's public model catalog (GET https://router-api.0g.ai/v1/models, no key needed)
// to dsh pi-ai model entries. Kept free of dsh imports so it can be tested on its own.

/**
 * One entry of GET /v1/models, the fields this package reads.
 * @typedef {object} CatalogModel
 * @property {string} id
 * @property {string} [name]
 * @property {string} [type]
 * @property {number} [context_length]
 * @property {number} [max_completion_tokens]
 * @property {{ input_modalities?: string[] }} [architecture]
 * @property {string[]} [supported_formats]
 */

/**
 * One entry of a dsh pi-ai provider's `models` list. A size the catalog leaves out stays
 * unset, so the route's `defaultContextWindow` / `defaultMaxTokens` apply.
 * @typedef {object} ModelEntry
 * @property {string} id
 * @property {string} name
 * @property {number} [contextWindow]
 * @property {number} [maxTokens]
 * @property {('text' | 'image')[]} input
 */

/**
 * @param {unknown} n
 * @returns {n is number}
 */
const isSize = (n) => typeof n === 'number' && Number.isInteger(n) && n > 0

/**
 * Chat models that take OpenAI chat completions, as dsh model entries, sorted by id.
 * @param {unknown} catalog - the `data` array of GET /v1/models.
 * @returns {ModelEntry[]}
 */
export function toModels(catalog) {
  if (!Array.isArray(catalog)) return []
  /** @type {ModelEntry[]} */
  const out = []
  const seen = new Set()
  for (const m of /** @type {CatalogModel[]} */ (catalog)) {
    if (!m || typeof m.id !== 'string' || m.id === '' || m.type !== 'chatbot') continue
    if (!Array.isArray(m.supported_formats) || !m.supported_formats.includes('openai')) continue
    if (seen.has(m.id)) continue
    seen.add(m.id)
    /** @type {ModelEntry} */
    const model = {
      id: m.id,
      name: typeof m.name === 'string' && m.name !== '' ? m.name : m.id,
      input: (m.architecture?.input_modalities ?? []).includes('image') ? ['text', 'image'] : ['text'],
    }
    if (isSize(m.context_length)) model.contextWindow = m.context_length
    if (isSize(m.max_completion_tokens)) model.maxTokens = m.max_completion_tokens
    out.push(model)
  }
  return out.sort((a, b) => a.id.localeCompare(b.id))
}
