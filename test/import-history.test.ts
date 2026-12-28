import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import type { Row } from '../src/datasets.ts'
import { changesOf, fetchesIn, fromCdn, sameLetters, type Copy, type Rule } from '../src/import-history.ts'
import { temporaryFolder } from './example.ts'

const [AUGUST, SEPTEMBER, OCTOBER, NOVEMBER] = ['2024-08-31', '2024-09-08', '2024-10-19', '2024-11-13'].map(
  (day) => `${day}T06:00:00.000Z`,
) as [string, string, string, string]

const bow = (more: Row = {}): Row => ({ id: 'Old Bow', name: 'Old Bow', level: 5, base: { baseDamage: { min: 1, max: 9, raw: 1 } }, ...more })
const copy = (at: string, rows: Row[], more: Partial<Copy> = {}): Copy => ({ at, rows, ...more })
const read = (copies: Copy[], rules: Rule[] = []) => changesOf('gear', copies, rules)

test('a change has the last time with the old value and the first time with the new one', () => {
  const copies = [
    copy(AUGUST, [bow()]),
    copy(SEPTEMBER, [bow()]),
    copy(OCTOBER, [bow({ level: 6, base: { baseDamage: { min: 1, max: 10, raw: 1 } } })]),
    copy(NOVEMBER, [bow({ level: 6, base: { baseDamage: { min: 1, max: 10, raw: 1 } } })]),
  ]
  assert.deepEqual(read(copies), [
    {
      file: 'gear',
      id: 'Old Bow',
      name: 'Old Bow',
      changes: [
        {
          what: 'changed',
          after: SEPTEMBER,
          seenAt: OCTOBER,
          fields: { level: { from: 5, to: 6 }, 'base.baseDamage.max': { from: 9, to: 10 } },
        },
      ],
    },
  ])
})

test('an item of the first copy has no beginning, and a later one was added', () => {
  const found = read([copy(AUGUST, [bow()]), copy(SEPTEMBER, [bow(), bow({ id: 'New Bow', name: 'New Bow' })]), copy(OCTOBER, [bow()])])
  assert.deepEqual(found, [
    {
      file: 'gear',
      id: 'New Bow',
      name: 'New Bow',
      changes: [
        { what: 'added', after: AUGUST, seenAt: SEPTEMBER },
        { what: 'removed', after: SEPTEMBER, seenAt: OCTOBER },
      ],
    },
  ])
})

test('a renamed item stays one item, under its newest name', () => {
  const [item] = read([copy(AUGUST, [bow()]), copy(SEPTEMBER, [bow({ name: 'Disintegrator' })])])
  assert.equal(item?.name, 'Disintegrator')
  assert.deepEqual(item?.changes[0]?.fields, { name: { from: 'Old Bow', to: 'Disintegrator' } })
})

test("an item that another one with the same shown name hides isn't gone, and isn't new when it comes back", () => {
  const twin = bow({ id: 'Twin', name: 'Old Bow', level: 7 })
  const byName = { hides: true }
  const taken = read([copy(AUGUST, [bow()], byName), copy(SEPTEMBER, [twin], byName), copy(OCTOBER, [bow()], byName)])
  assert.deepEqual(taken.map(({ id, changes }) => [id, changes]), [['Twin', []]])
  const renamed = bow({ name: 'Twin' })
  const [item] = read([copy(AUGUST, [bow()], byName), copy(SEPTEMBER, [bow({ id: 'Twin', name: 'Twin' })], byName), copy(OCTOBER, [renamed, bow({ id: 'Twin', name: 'Twin' })])])
  assert.deepEqual(item?.changes.map(({ what, after }) => [what, after]), [['changed', AUGUST]], 'it took the shown name of another item')
})

test('an item that another one hid in the first copy says when it was first seen, also when it never changed', () => {
  const twin = bow({ id: 'Twin', level: 7 })
  const copies = [copy(AUGUST, [bow()], { hides: true }), copy(SEPTEMBER, [bow(), twin], { hides: true }), copy(OCTOBER, [bow(), twin])]
  assert.deepEqual(read(copies), [{ file: 'gear', id: 'Twin', name: 'Old Bow', firstSeenAt: SEPTEMBER, changes: [] }])
  const [changed] = read([...copies, copy(NOVEMBER, [bow(), { ...twin, level: 8 }])])
  assert.deepEqual([changed?.firstSeenAt, changed?.changes.map(({ what }) => what)], [SEPTEMBER, ['changed']])
})

test("a field that a copy doesn't have, or a rule doesn't trust, keeps the value from before", () => {
  const rule = { files: ['gear'], fields: ['base'], from: SEPTEMBER, until: SEPTEMBER, reason: 'Broken', unread: ({ id }: Row) => id === 'Old Bow' }
  const other = bow({ id: 'Other', name: 'Other' })
  const copies = [copy(AUGUST, [bow(), other]), copy(SEPTEMBER, [bow({ base: {}, level: undefined })]), copy(OCTOBER, [bow({ base: {} }), other])]
  copies[1]?.rows.push(bow({ id: 'Other', name: 'Other', level: undefined, base: { baseDamage: { min: 1, max: 8, raw: 1 } } }))
  const [old, another] = read(copies, [rule])
  assert.deepEqual(old?.changes, [
    { what: 'changed', after: AUGUST, seenAt: OCTOBER, fields: { 'base.baseDamage': { from: { min: 1, max: 9, raw: 1 } } } },
  ])
  assert.deepEqual(another?.changes.map(({ seenAt }) => seenAt), [SEPTEMBER, OCTOBER], 'the rule is only for the other item')
})

test('a change in how something is written is left out, and what changes later is not', () => {
  const rule = { files: ['gear'], fields: ['lore'], from: SEPTEMBER, until: SEPTEMBER, reason: 'Written differently' }
  const copies = ['a', 'b', 'c'].map((lore, index) => copy([AUGUST, SEPTEMBER, OCTOBER][index] ?? '', [bow({ lore })]))
  assert.deepEqual(read(copies, [rule])[0]?.changes, [
    { what: 'changed', after: SEPTEMBER, seenAt: OCTOBER, fields: { lore: { from: 'b', to: 'c' } } },
  ])
})

test('a new look is left out, but not new words that came with it', () => {
  const rule = { files: ['gear'], fields: ['lore'], from: SEPTEMBER, until: SEPTEMBER, reason: 'Only the look', isSame: sameLetters }
  const twoWith = (one: Row[], two: Row[]) => [bow({ lore: one }), bow({ id: 'Other', name: 'Other', lore: two })]
  const [item, ...others] = read(
    [
      copy(AUGUST, twoWith([{ text: '\\[Winner\\] ' }, { text: 'It’s\nold' }], [{ text: '\\[Winner\\]' }])),
      copy(SEPTEMBER, twoWith([{ text: "winner\n\nit's old", color: '#fff' }], [{ text: 'winner, named by someone' }])),
    ],
    [rule],
  )
  assert.deepEqual([item?.id, others], ['Other', []])
  assert.deepEqual(Object.keys(item?.changes[0]?.fields ?? {}), ['lore'])
})

test('a major ID counts, but not the words of its text', () => {
  const worded = (id: string, text: string) => bow({ majorIds: { [id]: { name: id, description: [{ text }] } } })
  const copies = [copy(AUGUST, [worded('OLD', 'one')]), copy(SEPTEMBER, [worded('OLD', 'two')]), copy(OCTOBER, [worded('NEW', 'three')])]
  assert.deepEqual(read(copies)[0]?.changes.map(({ fields }) => Object.keys(fields ?? {})), [['majorIds.OLD', 'majorIds.NEW']])
})

test('a copy that only fills in what another one lacks says nothing else', () => {
  const filling = { only: (field: string) => field === 'quest' }
  const copies = [
    copy(AUGUST, [bow({ quest: 'One' })]),
    copy(SEPTEMBER, [bow({ level: 6 })]),
    copy(OCTOBER, [bow({ level: 5, quest: 'Two' })], filling),
    copy(NOVEMBER, [bow({ level: 6, quest: 'Two' })]),
  ]
  assert.deepEqual(read(copies)[0]?.changes.map(({ after, seenAt, fields }) => [after, seenAt, Object.keys(fields ?? {})]), [
    [AUGUST, SEPTEMBER, ['level']],
    [AUGUST, OCTOBER, ['quest']],
  ])
})

test('a bonus that Wynncraft misspelled has its right name and no range', () => {
  const signet = { name: 'Signet', type: 'accessory', subType: 'ring', tier: 'Rare', requirements: {} }
  const identifications = { DEXETERITY: { min: -5, max: -3, raw: -4 }, walkSpeed: { min: 2, max: 10, raw: 8 } }
  assert.deepEqual(fromCdn('gear', { ...signet, identifications }).identifications, { rawDexterity: -4, walkSpeed: { min: 2, max: 10, raw: 8 } })
})

test('every time that the CDN was fetched counts, also when no item changed, but nothing before its first good version', async (context) => {
  const folder = await temporaryFolder(context)
  const git = (...args: string[]) =>
    execFileSync('git', ['-C', folder, '-c', 'user.name=test', '-c', 'user.email=test@example.com', '-c', 'commit.gpgsign=false', ...args])
  git('init', '-q')
  await mkdir(join(folder, 'data/pending'), { recursive: true })
  const times = ['2026-07-01T00:00:00.000Z', '2026-07-05T00:00:00.000Z', '2026-07-06T00:00:00.000Z']
  for (const fetchedAt of times) {
    await writeFile(join(folder, 'data/pending/items.json'), fetchedAt < '2026-07-06' ? fetchedAt : (times[1] ?? ''))
    await writeFile(join(folder, 'data/pending/metadata.json'), JSON.stringify({ fetchedAt }))
    git('add', '.')
    git('commit', '-qm', 'update')
  }
  git('update-ref', 'refs/remotes/origin/main', 'HEAD')
  assert.deepEqual(fetchesIn(folder).map(({ at }) => at), times.slice(1))
})
