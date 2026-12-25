import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseText, plainText } from '../src/text.ts'

test('nested styles build on each other', () => {
  assert.deepEqual(
    parseText("<span class='font-ascii' style='color:#AAAAAA'>Deals <span style='font-weight:bolder'>big</span> damage</span>"),
    [
      { text: 'Deals ', color: '#aaaaaa' },
      { text: 'big', color: '#aaaaaa', bold: true },
      { text: ' damage', color: '#aaaaaa' },
    ],
  )
})

test('neighbours with the same style become one piece', () => {
  assert.deepEqual(parseText("<span style='color:#FF0000'>a</span><span style='color:#ff0000'>b</span>"), [
    { text: 'ab', color: '#ff0000' },
  ])
})

test('every style Wynncraft documents is read', () => {
  const tag = "<span class='font-common' style='text-decoration: underline line-through; font-style: italic'>x</span>"
  assert.deepEqual(parseText(tag), [
    { text: 'x', italic: true, underline: true, strikethrough: true, font: 'common' },
  ])
  assert.deepEqual(parseText("<span style='font-weight:bolder'><span style='font-weight:normal'>x</span></span>"), [
    { text: 'x' },
  ])
})

test('lines are joined, and a lone </br> is an empty line', () => {
  assert.equal(plainText(['<span>one</span>', '</br>', 'two']), 'one\n\ntwo')
  assert.equal(plainText('one<br>two'), 'one\ntwo')
})

test('a stray closing tag does not leak or lose text', () => {
  assert.equal(plainText(['<span>one</span></span></span>', '<span>two</span>']), 'one\ntwo')
})

test("the game's own tags go, the text in them stays, and unknown ones are left in sight", () => {
  assert.equal(plainText('<sw:#00000000><banner:box:black:event winner>\n<empty>x <new:tag>'), 'event winner\nx <new:tag>')
})
