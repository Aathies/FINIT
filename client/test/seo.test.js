import assert from 'node:assert/strict'
import test from 'node:test'
import { getCanonicalUrl, getRouteMetadata } from '../src/utils/seo.js'

test('only the public landing page is indexable', () => {
  assert.equal(getRouteMetadata('/').robots, 'index,follow')
  assert.equal(getRouteMetadata('/dashboard').robots, 'noindex,follow')
  assert.equal(getRouteMetadata('/goals/64b000000000000000000001').robots, 'noindex,follow')
  assert.equal(getRouteMetadata('/unknown').robots, 'noindex,follow')
  assert.equal(getRouteMetadata('/tasks').title, 'Tasks | FINIT')
})

test('canonical URLs are created only for a configured public site origin', () => {
  assert.equal(getCanonicalUrl('https://finit.example/', '/'), 'https://finit.example/')
  assert.equal(getCanonicalUrl('', '/'), null)
  assert.equal(getCanonicalUrl('https://finit.example', '/tasks'), null)
  assert.equal(getCanonicalUrl('https://user:pass@finit.example', '/'), null)
  assert.equal(getCanonicalUrl('not a URL', '/'), null)
})
