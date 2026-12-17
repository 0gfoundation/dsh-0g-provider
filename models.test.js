import assert from 'node:assert/strict'
import { mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'

import { baseURLOf, cachedModels, cachePathOf, fetchModels, profileOf } from './index.js'
import { toModels } from './models.js'

const catalog = [
  {
    id: 'glm-5.3-flash',
    name: 'GLM-5.3-Flash',
    type: 'chatbot',
    context_length: 1_000_000,
    max_completion_tokens: 131_072,
    architecture: { input_modalities: ['text'] },
    supported_formats: ['openai', 'anthropic'],
  },
  {
    id: 'a-vision-model',
    type: 'chatbot',
    context_length: 128_000,
    architecture: { input_modalities: ['text', 'image'] },
    supported_formats: ['openai'],
  },
  { id: 'anthropic-only', type: 'chatbot', supported_formats: ['anthropic'] },
  { id: 'no-formats', type: 'chatbot' },
  { id: 'an-embedding', type: 'embedding', supported_formats: ['openai'] },
  { id: 'flux', type: 'text-to-image', supported_formats: ['openai'] },
  { type: 'chatbot', supported_formats: ['openai'] },
  null,
]

test('keeps openai chat models only, sorted by id', () => {
  assert.deepEqual(toModels(catalog).map((m) => m.id), ['a-vision-model', 'glm-5.3-flash'])
})

test('maps sizes, name and modalities', () => {
  const [vision, glm] = toModels(catalog)
  assert.deepEqual(glm, {
    id: 'glm-5.3-flash',
    name: 'GLM-5.3-Flash',
    contextWindow: 1_000_000,
    maxTokens: 131_072,
    input: ['text'],
  })
  // No name and no max output: the id stands in, and the route default sizes the output.
  assert.deepEqual(vision, { id: 'a-vision-model', name: 'a-vision-model', contextWindow: 128_000, input: ['text', 'image'] })
})

test('drops duplicate ids and tolerates a non-array catalog', () => {
  assert.equal(toModels([catalog[0], catalog[0]]).length, 1)
  assert.deepEqual(toModels(undefined), [])
  assert.deepEqual(toModels({ data: [] }), [])
})

test('ZG_BASE_URL overrides the endpoint; DSH_HOME places the cache', () => {
  assert.equal(baseURLOf({}), 'https://router-api.0g.ai/v1')
  assert.equal(baseURLOf({ ZG_BASE_URL: 'https://staging.example/v1/' }), 'https://staging.example/v1')
  assert.equal(cachePathOf({ DSH_HOME: '/h' }), join('/h', 'cache', '0g-models.json'))
})

test('profile carries the key reference, never a key', () => {
  const p = profileOf('https://router-api.0g.ai/v1', [])
  assert.equal(p.apiKeyEnv, 'ZG_API_KEY')
  assert.equal(p.api, 'openai-completions')
  assert.equal(p.headers['X-Title'], 'DeepSeek Harness')
  // Only the variable's name: no key field, and nothing read from the environment.
  assert.ok(!('apiKey' in p))
  assert.ok(!Object.values(p.headers).some((v) => /authorization|bearer/i.test(v)))
})

const dir = mkdtempSync(join(tmpdir(), 'dsh-0g-test-'))
after(() => rmSync(dir, { recursive: true, force: true }))

/** @param {unknown} body @param {number} [status] */
const fakeFetch = (body, status = 200) => async () => new Response(JSON.stringify(body), { status })

test('a fetched catalog is cached for the same router only', async () => {
  const cache = join(dir, 'a', 'cache', '0g-models.json')
  const url = 'https://router.example/v1'
  const models = await fetchModels(url, cache, fakeFetch({ data: catalog }))
  assert.equal(models.length, 2)
  assert.deepEqual(cachedModels(url, cache), models)
  assert.deepEqual(cachedModels('https://other.example/v1', cache), [])
  // No temporary file is left beside the cache.
  assert.deepEqual(readdirSync(join(dir, 'a', 'cache')), ['0g-models.json'])
})

test('a failed fetch throws and leaves the cache as it was', async () => {
  const cache = join(dir, 'b', '0g-models.json')
  const url = 'https://router.example/v1'
  await fetchModels(url, cache, fakeFetch({ data: catalog }))
  await assert.rejects(fetchModels(url, cache, fakeFetch({ error: 'down' }, 503)), /HTTP 503/)
  await assert.rejects(fetchModels(url, cache, fakeFetch({ object: 'list' })), /no model list/)
  await assert.rejects(fetchModels(url, cache, fakeFetch({ data: [] })), /no chat models/)
  assert.equal(cachedModels(url, cache).length, 2)
})

test('a missing or corrupt cache reads as empty', () => {
  assert.deepEqual(cachedModels('https://router.example/v1', join(dir, 'missing.json')), [])
})
