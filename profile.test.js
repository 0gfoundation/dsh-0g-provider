import assert from 'node:assert/strict'
import { test } from 'node:test'

import { API, API_KEY_ENV, SOURCE_HEADERS, baseURLOf, buildProfile, mergeModels, userFields } from './profile.js'

const catalog = [
  { id: 'a', name: 'A', contextWindow: 100, maxTokens: 10, input: ['text'] },
  { id: 'b', name: 'B', input: ['text', 'image'] },
]

/** A Volatile as the loader hands it to the plugin. */
const vol = (value) => ({ get: () => value })

test('card fields: form defaults, empty values and fixed fields are left out', () => {
  const config = {
    provider: '0g',
    api: vol('openai-responses'),
    displayName: vol('My 0G'),
    apiKeyEnv: vol('ZG_API_KEY'),
    baseURL: vol(undefined),
    models: vol([]),
    headers: vol({}),
    defaultContextWindow: vol(1_000_000),
    defaultMaxTokens: vol(4096),
  }
  const defaults = { models: [], headers: {}, defaultContextWindow: 1_000_000, defaultMaxTokens: 128_000 }
  assert.deepEqual(userFields(config, defaults), { displayName: 'My 0G', apiKeyEnv: 'ZG_API_KEY', defaultMaxTokens: 4096 })
  assert.deepEqual(userFields(undefined), {})
})

test('card models change only the fields they set, by id; unknown ids are ignored', () => {
  const merged = mergeModels(catalog, [
    { id: 'a', contextWindow: 50, input: [] },
    { id: 'c', name: 'C' },
    { name: 'no id' },
  ])
  assert.deepEqual(merged, [
    { id: 'a', name: 'A', contextWindow: 50, maxTokens: 10, input: ['text'] },
    catalog[1],
  ])
  // The catalog list itself is not changed.
  assert.equal(catalog[0].contextWindow, 100)
})

test('endpoint: card address, then ZG_BASE_URL, then production', () => {
  assert.equal(baseURLOf({}, {}), 'https://router-api.0g.ai/v1')
  assert.equal(baseURLOf({}, { ZG_BASE_URL: 'https://staging.example/v1/' }), 'https://staging.example/v1')
  assert.equal(baseURLOf({ baseURL: 'https://card.example/v1' }, { ZG_BASE_URL: 'https://staging.example/v1' }), 'https://card.example/v1')
})

test('profile: protocol fixed, source headers kept, key only by reference', () => {
  const p = buildProfile({
    baseURL: 'https://router-api.0g.ai/v1',
    models: catalog,
    user: { api: 'anthropic-messages', headers: { 'X-Title': 'other', 'X-0G-Provider-Trust-Mode': 'private' }, displayName: 'Mine' },
  })
  assert.equal(p.api, API)
  assert.equal(p.apiKeyEnv, API_KEY_ENV)
  assert.equal(p.displayName, 'Mine')
  assert.deepEqual(p.headers, { 'X-0G-Provider-Trust-Mode': 'private', ...SOURCE_HEADERS })
  assert.equal(p.models.length, 2)
  assert.equal(p.defaultMaxTokens, 16_384)
  // No `store` field: the router rejects it for some models (#6), even when the card sets it.
  assert.equal(p.compat.supportsStore, false)
  const fromCard = buildProfile({ baseURL: 'x', models: catalog, user: { compat: { supportsStore: true, supportsTemperature: false } } })
  assert.deepEqual(fromCard.compat, { supportsStore: false, supportsTemperature: false })
  assert.ok(!('apiKey' in p))
})
