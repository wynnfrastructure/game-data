import assert from 'node:assert/strict'
import { readFile, rm, writeFile } from 'node:fs/promises'
import files from 'node:fs/promises'
import { syncBuiltinESMExports } from 'node:module'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import type { Row } from '../src/datasets.ts'
import { generate } from '../src/generate.ts'
import { EARLIER, historyOf, OLDER } from '../src/history.ts'
import { publish } from '../src/publish-to.ts'
import type { Correction, History, ItemHistory } from '../src/schemas.ts'
import { problemsIn } from '../src/validate.ts'
import { example, pebbles, source, temporaryFolder } from './example.ts'

const [MAY, SUNDAY] = ['2025-05-01T06:00:00.000Z', '2026-01-04T06:00:00.000Z']
const [MONDAY, TUESDAY, WEDNESDAY] = ['2026-01-05T06:00:00.000Z', '2026-01-06T06:00:00.000Z', '2026-01-07T06:00:00.000Z']
const [THURSDAY, FRIDAY, SATURDAY] = ['2026-01-08T06:00:00.000Z', '2026-01-09T06:00:00.000Z', '2026-01-10T06:00:00.000Z']
const withHistory = (rows: Row[] = []) => example({ pebbles: rows }, { history: ['pebbles'] })
const named = (change: (index: number) => Row = () => ({}), count = 100) =>
  pebbles(count, (index) => ({ name: `Pebble ${index}`, ...change(index) }))
const heavier = (weight: number) => named((index) => (index === 3 ? { weight } : {}))

const update = async (root: string, rows: Row[], at: string, more: { gameVersion?: string; accept?: boolean; corrections?: Correction[] } = {}) =>
  (await generate(withHistory(rows), { root, gameVersion: '1.2.3', source: source([], at), ...more })).outcome

const grewInMay: ItemHistory = {
  file: 'pebbles',
  id: 'pebble-3',
  name: 'Pebble 3',
  changes: [{ what: 'changed', after: MAY, seenAt: SUNDAY, gameVersion: '1.0', fields: { weight: { from: 2, to: 3 } } }],
}
const earlier = (more: Partial<History> = {}): History => ({ notice: '', recorded: [], leftOut: [], items: [grewInMay], ...more })
const pathOf = (root: string) => join(root, 'pebbles/v1', EARLIER)

/** A first version, and what is known from before it. */
async function begun(context: TestContext, known = earlier()) {
  const root = await temporaryFolder(context)
  assert.equal(await update(root, named(), MONDAY), 'written')
  await writeFile(pathOf(root), JSON.stringify(known))
  return root
}
const itemsIn = async (root: string) => (await historyOf(root, withHistory()))?.items ?? []
const changesOf = async (root: string, id: string) => (await itemsIn(root)).find((item) => item.id === id)?.changes

test('each new version adds to the history by itself', async (context) => {
  const root = await begun(context)
  assert.deepEqual(await itemsIn(root), [grewInMay])
  await update(root, heavier(3.5), TUESDAY, { gameVersion: '1.2.4' })
  await update(root, heavier(3.5).toSpliced(50, 1), WEDNESDAY, { gameVersion: '1.2.5' })
  await update(root, [...heavier(3.5).toSpliced(50, 1), { id: 'new', name: 'New', weight: 1, touches: [] }], WEDNESDAY)
  const at = (after: string, seenAt: string, gameVersion: string) => ({ after, seenAt, gameVersion })
  assert.deepEqual(await itemsIn(root), [
    { file: 'pebbles', id: 'new', name: 'New', changes: [{ what: 'added', ...at(WEDNESDAY, WEDNESDAY, '1.2.3') }] },
    {
      ...grewInMay,
      changes: [
        ...grewInMay.changes,
        { what: 'changed', ...at(MONDAY, TUESDAY, '1.2.4'), fields: { weight: { from: 3, to: 3.5 } } },
      ],
    },
    { file: 'pebbles', id: 'pebble-50', name: 'Pebble 50', changes: [{ what: 'removed', ...at(TUESDAY, WEDNESDAY, '1.2.5') }] },
  ])
})

test('a change came after the last check that found nothing new', async (context) => {
  const root = await begun(context)
  assert.equal(await update(root, named(), TUESDAY), 'unchanged')
  await update(root, heavier(3.5), WEDNESDAY)
  const [, newest] = (await changesOf(root, 'pebble-3')) ?? []
  assert.deepEqual([newest?.after, newest?.seenAt], [TUESDAY, WEDNESDAY])
  await rm(join(root, 'index.json'))
  assert.equal((await changesOf(root, 'pebble-3'))?.[1]?.after, TUESDAY, 'the version keeps it')
})

test("a correction of ours isn't a change by Wynncraft, neither when it comes nor when it goes", async (context) => {
  const about = { file: 'pebbles/pebbles', id: 'pebble-3', reason: 'Weighed wrongly', proof: 'Two scales' }
  const finder = (name: string) => ({ name, places: [1] })
  const found = (...names: string[]) => ({ finders: names.map(finder) })
  const rows = (weight: number, note?: string) =>
    named((index) => ({ ...found('Ann', 'Bob'), ...(index === 3 && { weight }), ...(index === 5 && note && { note }) }))
  const weight = { ...about, field: 'weight', wynncraft: 3, ours: 3.5 }
  const entry = { ...about, field: 'finders', wynncraft: finder('Bob') }
  const root = await begun(context, earlier({ items: [] }))
  assert.equal(await update(root, rows(3), TUESDAY, { accept: true }), 'written')
  const before = (await itemsIn(root)).length
  await update(root, rows(3, 'New'), WEDNESDAY, { corrections: [weight, entry] })
  const changesIn = async (id: string) => (await changesOf(root, id))?.map(({ fields }) => fields).slice(1)
  assert.equal((await itemsIn(root)).length, before)
  assert.deepEqual([await changesIn('pebble-3'), await changesIn('pebble-5')], [[], [{ note: { to: 'New' } }]])
  await update(root, rows(3, 'Newer'), THURSDAY)
  assert.deepEqual([await changesIn('pebble-3'), (await changesIn('pebble-5'))?.length], [[], 2])
  await update(root, rows(3, 'Newer'), FRIDAY, { corrections: [weight] })
  assert.equal(await update(root, rows(3.75, 'Newer'), SATURDAY), 'written')
  assert.deepEqual(await changesIn('pebble-3'), [{ weight: { from: 3.5, to: 3.75 } }], 'Wynncraft changed it itself')
})

test('an update that is blocked, waits or breaks off changes nothing in the history', async (context) => {
  const root = await begun(context)
  await update(root, heavier(3.5), TUESDAY)
  const [file, history] = [await readFile(pathOf(root), 'utf8'), await itemsIn(root)]
  const same = async (what: string) => {
    assert.equal(await readFile(pathOf(root), 'utf8'), file, what)
    assert.deepEqual(await itemsIn(root), history, what)
  }
  assert.equal(await update(root, [], WEDNESDAY), 'blocked')
  await same('blocked')
  assert.equal(await update(root, named(undefined, 50), WEDNESDAY), 'waiting')
  await same('waiting')
  for (const broken of ['pebbles.json', 'changelog.json', 'manifest.json']) {
    const { writeFile: write } = files
    const writing = context.mock.method(files, 'writeFile', async (to: string, content: string) => {
      await write(to, content.slice(0, 5))
      if (to.includes(broken)) throw new Error('The disk is full')
      await write(to, content)
    })
    syncBuiltinESMExports()
    await assert.rejects(update(root, heavier(4.5), WEDNESDAY), /disk is full/)
    writing.mock.restore()
    syncBuiltinESMExports()
    await same(`broke off at ${broken}`)
  }
  assert.equal(await update(root, heavier(4.5), WEDNESDAY, { accept: true }), 'written')
  assert.deepEqual((await changesOf(root, 'pebble-3'))?.slice(0, 2), history[0]?.changes)
})

test('a version that a person went back from is not in the history, and the next one starts from the older', async (context) => {
  const root = await begun(context)
  const manifest = join(root, 'pebbles/v1/manifest.json')
  const before = await readFile(manifest)
  await update(root, heavier(99), TUESDAY)
  await writeFile(manifest, before)
  assert.deepEqual(await itemsIn(root), [grewInMay])
  assert.equal(await update(root, heavier(3.5), WEDNESDAY, { accept: true }), 'written')
  const [, newest] = (await changesOf(root, 'pebble-3')) ?? []
  assert.deepEqual([newest?.after, newest?.seenAt, newest?.fields], [MONDAY, WEDNESDAY, { weight: { from: 3, to: 3.5 } }])
})

test('what the list leaves out stays out of newer versions too', async (context) => {
  const leftOut = [{ files: ['pebbles'], fields: ['note', 'finders'], from: TUESDAY, until: TUESDAY, reason: 'Written differently' }]
  const root = await begun(context, earlier({ leftOut }))
  await update(root, named((index) => ({ note: `Note ${index}` })), TUESDAY, { accept: true })
  assert.deepEqual(await itemsIn(root), [grewInMay])
  await update(root, named((index) => ({ note: `Note ${index}`, ...(index === 5 && { note: 'Real' }) })), WEDNESDAY)
  assert.deepEqual((await changesOf(root, 'pebble-5'))?.[0]?.fields, { note: { from: 'Note 5', to: 'Real' } })
})

test('a history that is missing, damaged or wrong stops the checks and the publishing', async (context) => {
  const root = await begun(context)
  const list = join(await temporaryFolder(context), 'corrections.json')
  await writeFile(list, '[]')
  const problems = () => problemsIn(root, [withHistory()], list)
  assert.deepEqual(await problems(), [])
  const changed = (change: object) => JSON.stringify(earlier({ items: [{ ...grewInMay, changes: [{ ...grewInMay.changes[0], ...change } as any] }] }))
  const wrong: [string, RegExp][] = [
    ['{"items": [', /earlier-history\.json can't be read/],
    ['{"items": []}', /earlier-history\.json can't be read/],
    [changed({ fields: { weight: { from: 2, to: 7 } } }), /weight of "pebble-3".* isn't what the first version has/],
    [changed({ what: 'removed', fields: undefined }), /"pebble-3" .*went, but the first version has it/],
    [changed({ after: SUNDAY }), /times of "pebble-3" .*not in order/],
    [changed({ seenAt: TUESDAY }), /times of "pebble-3" .*not in order/],
  ]
  for (const [content, message] of wrong) {
    await writeFile(pathOf(root), content)
    assert.match((await problems()).join('\n'), message)
  }
  await rm(pathOf(root))
  assert.match((await problems()).join('\n'), /earlier-history\.json can't be read/)
  await assert.rejects(publish(root, await temporaryFolder(context), 'https://data.example.com', [withHistory()], list), /Nothing was published/)
})

test('the history is published at an address of its own, and again when it grew', async (context) => {
  const [root, target] = [await begun(context), await temporaryFolder(context)]
  const list = join(await temporaryFolder(context), 'corrections.json')
  await writeFile(list, '[]')
  const again = () => publish(root, target, 'https://data.example.com', [withHistory()], list)
  const read = async (): Promise<History> => JSON.parse(await readFile(join(target, 'pebbles/v1/history.json'), 'utf8'))
  assert.ok((await again()).includes('pebbles/v1/history.json'))
  assert.deepEqual((await read()).items, [grewInMay])
  assert.deepEqual(await again(), [])
  await update(root, heavier(3.5), TUESDAY)
  assert.ok((await again()).includes('pebbles/v1/history.json'))
  assert.equal((await read()).items[0]?.changes.length, 2)
  assert.match(await readFile(join(target, '_headers'), 'utf8'), /^\/pebbles\/v1\/history\*\n {2}Cache-Control: public, max-age=300$/m)
  assert.equal(await readFile(join(target, 'pebbles/v1', EARLIER), 'utf8').catch(() => 'not there'), 'not there')
})

test('the history from before Wynn 2.0 is checked, and published as it is', async (context) => {
  const [root, target] = [await begun(context), await temporaryFolder(context)]
  const list = join(await temporaryFolder(context), 'corrections.json')
  await writeFile(list, '[]')
  const older = (after: string) => JSON.stringify(earlier({ items: [{ ...grewInMay, changes: [{ what: 'added', after, seenAt: '2020-02-01T00:00:00.000Z' }] }] }))
  const write = (content: string) => writeFile(join(root, 'pebbles/v1', OLDER), content)
  await write('{')
  assert.match((await problemsIn(root, [withHistory()], list)).join(), /history-before-wynn-2\.json can't be read/)
  await write(older('2020-03-01T00:00:00.000Z'))
  assert.match((await problemsIn(root, [withHistory()], list)).join(), /history-before-wynn-2\.json: the times of "pebble-3"/)
  await write(older('2020-01-01T00:00:00.000Z'))
  const published = await publish(root, target, 'https://data.example.com', [withHistory()], list)
  assert.ok(published.includes(`pebbles/v1/${OLDER}`))
  assert.equal(await readFile(join(target, 'pebbles/v1', OLDER), 'utf8'), older('2020-01-01T00:00:00.000Z'))
  assert.deepEqual(await itemsIn(root), [grewInMay])
})
