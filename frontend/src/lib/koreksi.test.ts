import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { jatahValid } from './koreksi.ts'

test('jatahValid hanya menerima 0-99', () => {
  assert.equal(jatahValid('0'), 0)
  assert.equal(jatahValid(' 99 '), 99)
  for (const salah of ['', '100', '-1', '2.5', 'a']) assert.equal(jatahValid(salah), null)
})
