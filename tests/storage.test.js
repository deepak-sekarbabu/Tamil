import assert from 'node:assert/strict'
import test from 'node:test'
import { readScore, readSetting, writeSetting } from '../src/storage.js'

function stubStorage(values = {}, options = {}) {
  const previous = globalThis.localStorage
  globalThis.localStorage = {
    getItem(key) {
      if (options.failRead) throw new Error('SecurityError')
      return Object.hasOwn(values, key) ? values[key] : null
    },
    setItem(key, value) {
      if (options.failWrite) throw new Error('QuotaExceededError')
      values[key] = value
    },
  }
  return () => {
    globalThis.localStorage = previous
  }
}

test('storage helpers survive blocked reads and writes', () => {
  const restore = stubStorage({}, { failRead: true, failWrite: true })
  try {
    assert.equal(readSetting('tamil-completed-lessons'), null)
    assert.equal(readScore('tamil-best-score-uyir'), 0)
    assert.doesNotThrow(() => writeSetting('tamil-best-score-uyir', '3'))
  } finally {
    restore()
  }
})

test('corrupted or out-of-range scores fall back to zero', () => {
  const values = { bad: 'NaN', negative: '-2', huge: '1e309', text: 'abc', good: '4.9' }
  const restore = stubStorage(values)
  try {
    for (const key of ['bad', 'negative', 'huge', 'text']) {
      assert.equal(readScore(key), 0, key)
    }
    assert.equal(readScore('good'), 4)
  } finally {
    restore()
  }
})

test('settings round-trip valid values', () => {
  const values = {}
  const restore = stubStorage(values)
  try {
    writeSetting('tamil-trace-pen-color', '#355b4b')
    assert.equal(readSetting('tamil-trace-pen-color'), '#355b4b')
  } finally {
    restore()
  }
})
