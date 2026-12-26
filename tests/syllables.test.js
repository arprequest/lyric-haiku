import test from 'node:test'
import assert from 'node:assert/strict'
import { countSyllables } from '../src/utils/syllableCounter.js'

test('counts syllables in words common in lyrics', () => {
  const words = {
    1: "ring thing king don't you're fire tried eyes",
    2: "going doing being seeing playing crying knowing goin' doin' tryin' seein' poem goodbye evening it'll cruel",
    3: "echoing agreeing following undoing everything everyone together loneliness",
    4: 'everybody overseeing',
  }
  for (const [count, list] of Object.entries(words)) {
    for (const word of list.split(' ')) assert.equal(countSyllables(word), Number(count), word)
  }
})

test('counts whole lines', () => {
  assert.equal(countSyllables('Coffee going cold'), 5)
  assert.equal(countSyllables('Everything is gonna be'), 7)
  assert.equal(countSyllables('(We were dancing, with no shoes!)'), 7)
  assert.equal(countSyllables("'round and 'round again'"), 5)
  assert.equal(countSyllables(''), 0)
})
