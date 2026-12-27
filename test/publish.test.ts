import assert from 'node:assert/strict'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import files from 'node:fs/promises'
import { syncBuiltinESMExports } from 'node:module'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import type { Row } from '../src/datasets.ts'
import { generate } from '../src/generate.ts'
import { inPublishOrder, publish } from '../src/publish-to.ts'
import { readCurrent } from '../src/versions.ts'
import { example, pebbles, source, temporaryFolder } from './example.ts'

test('manifests are published last', () => {
  assert.deepEqual(inPublishOrder(['a/v1/manifest.json', 'b/v1/1-x/z.json', 'b/v1/manifest.json', 'a/v1/1-x/y.json']), [
    'a/v1/1-x/y.json',
    'b/v1/1-x/z.json',
    'a/v1/manifest.json',
    'b/v1/manifest.json',
  ])
})

const [MONDAY, TUESDAY, WEDNESDAY] = ['2026-01-05T06:00:00.000Z', '2026-01-06T06:00:00.000Z', '2026-01-07T06:00:00.000Z']
const check = async (root: string, rows: Row[], at: string, newFields: string[] = []) =>
  (await generate(example({ pebbles: rows }), { root, gameVersion: '1.2.3', source: source(newFields, at) })).outcome

async function published(context: TestContext, root: string, corrections: object[] = [], target?: string) {
  target ??= await temporaryFolder(context)
  const list = join(await temporaryFolder(context), 'corrections.json')
  await writeFile(list, JSON.stringify(corrections))
  const paths = await publish(root, target, 'https://data.example.com', [example({})], list)
  const read = (path: string) => readFile(join(target, path), 'utf8')
  return { paths, read, index: JSON.parse(await read('index.json')) }
}

test('publishing again copies nothing, and never replaces a published version', async (context) => {
  const [root, target] = [await temporaryFolder(context), await temporaryFolder(context)]
  await check(root, pebbles(100), MONDAY)
  const again = async () => (await published(context, root, [], target)).paths
  const first = await again()
  assert.equal(first.at(-1), 'index.json')
  assert.deepEqual(await again(), [])

  await writeFile(join(target, 'schemas/manifest.schema.json'), 'older')
  assert.deepEqual(await again(), ['schemas/manifest.schema.json'])

  const rows = first.find((path) => path.endsWith('/pebbles.json')) ?? ''
  await writeFile(join(target, rows), 'other')
  await assert.rejects(again(), /already published with other content/)
  assert.equal(await readFile(join(target, rows), 'utf8'), 'other')
})

const currentFolder = async (root: string) =>
  join(root, 'pebbles/v1', (await readCurrent(root, example({})))?.manifest.current ?? '')

test('damaged data is not published', async (context) => {
  const root = await temporaryFolder(context)
  await check(root, pebbles(100), MONDAY)
  await rm(join(await currentFolder(root), 'pebbles.json'))
  await assert.rejects(published(context, root), /Nothing was published/)
})

test('leftovers of a crash are not published', async (context) => {
  const root = await temporaryFolder(context)
  await check(root, pebbles(100), MONDAY)
  await mkdir(join(root, 'pebbles/v1/1.0-00000000.unfinished'))
  await writeFile(join(root, 'pebbles/v1/1.0-00000000.unfinished/pebbles.json'), '[')
  await writeFile(join(await currentFolder(root), '.DS_Store'), '')
  const { paths } = await published(context, root)
  assert.deepEqual(paths.filter((path) => /unfinished|DS_Store/.test(path)), [])
})

test('a publish that was cut off can run again', async (context) => {
  const [root, target] = [await temporaryFolder(context), await temporaryFolder(context)]
  await check(root, pebbles(100), MONDAY)
  const { copyFile } = files
  const copying = context.mock.method(files, 'copyFile', async (from: string, to: string) => {
    if (!to.includes('pebbles.json')) return copyFile(from, to)
    await writeFile(to, '[')
    throw new Error('The disk is full')
  })
  syncBuiltinESMExports()
  await assert.rejects(published(context, root, [], target), /disk is full/)
  copying.mock.restore()
  syncBuiltinESMExports()
  assert.equal((await published(context, root, [], target)).paths.at(-1), 'index.json')
})

test('the index lists each dataset with its manifest, version, licence and age', async (context) => {
  const root = await temporaryFolder(context)
  assert.equal(await check(root, pebbles(100), MONDAY), 'written')
  const { index, read, paths } = await published(context, root)
  const manifest = JSON.parse(await read('pebbles/v1/manifest.json'))
  assert.match(manifest.current, /^1\.2\.3-[0-9a-f]{8}$/)
  assert.deepEqual(index.datasets, [
    {
      dataset: 'pebbles',
      version: 'v1',
      manifest: 'pebbles/v1/manifest.json',
      current: manifest.current,
      gameVersion: '1.2.3',
      license: 'MIT',
      fetchedAt: MONDAY,
      checkedAt: MONDAY,
    },
  ])
  assert.match(index.notice, /belong to Wynncraft/)
  assert.equal(manifest.license, 'MIT')
  assert.equal(paths.at(-1), 'index.json')
})

test('the time of the last check moves on when nothing changed, and stays when a check fails', async (context) => {
  const root = await temporaryFolder(context)
  await check(root, pebbles(100), MONDAY)
  const checkedAt = async () => (await published(context, root)).index.datasets[0].checkedAt
  assert.equal(await check(root, pebbles(100), TUESDAY), 'unchanged')
  assert.equal(await checkedAt(), TUESDAY)

  assert.equal(await check(root, pebbles(50), WEDNESDAY), 'waiting')
  assert.equal(await check(root, pebbles(100), WEDNESDAY, ['/pebbles: [].colour']), 'waiting')
  assert.equal(await check(root, [], WEDNESDAY), 'blocked')
  assert.equal(await checkedAt(), TUESDAY)
  assert.equal((await published(context, root)).index.datasets[0].fetchedAt, MONDAY)
})

test('a check of a newer version says nothing about the older one that a person went back to', async (context) => {
  const root = await temporaryFolder(context)
  await check(root, pebbles(100), MONDAY)
  const before = await readFile(join(root, 'pebbles/v1/manifest.json'))
  await check(root, pebbles(99), TUESDAY)
  await check(root, pebbles(99), WEDNESDAY)
  await writeFile(join(root, 'pebbles/v1/manifest.json'), before)
  assert.equal((await published(context, root)).index.datasets[0].checkedAt, MONDAY)
})

test('every version stays at its address, also one that a person went back from', async (context) => {
  const root = await temporaryFolder(context)
  await check(root, pebbles(100), MONDAY)
  const before = await readFile(join(root, 'pebbles/v1/manifest.json'))
  await check(root, pebbles(99), TUESDAY)
  const newer = await published(context, root)
  await writeFile(join(root, 'pebbles/v1/manifest.json'), before)
  const { index, read, paths } = await published(context, root)
  assert.notEqual(index.datasets[0].current, newer.index.datasets[0].current)
  assert.deepEqual(paths, newer.paths)
  for (const path of paths.filter((path) => path.endsWith('/pebbles.json')))
    assert.equal(await read(path), await newer.read(path))
})

test('a version that was changed after a person went back from it is not published', async (context) => {
  const root = await temporaryFolder(context)
  await check(root, pebbles(100), MONDAY)
  const before = await readFile(join(root, 'pebbles/v1/manifest.json'))
  await check(root, pebbles(99), TUESDAY)
  const { current } = JSON.parse(await readFile(join(root, 'pebbles/v1/manifest.json'), 'utf8'))
  await writeFile(join(root, 'pebbles/v1/manifest.json'), before)
  await writeFile(join(root, 'pebbles/v1', current, 'pebbles.json'), '[]\n')
  await assert.rejects(published(context, root), /was changed after it was published/)
})

test('without the kept times, or with damaged ones, the last check is when the data was fetched', async (context) => {
  const root = await temporaryFolder(context)
  await check(root, pebbles(100), MONDAY)
  await check(root, pebbles(100), TUESDAY)
  const kept = await readFile(join(root, 'index.json'), 'utf8')
  for (const damaged of ['<html>Not found</html>', kept.replace(TUESDAY ?? '', 'zzz')]) {
    await writeFile(join(root, 'index.json'), damaged)
    assert.equal((await published(context, root)).index.datasets[0].checkedAt, MONDAY)
  }
  await rm(join(root, 'index.json'))
  assert.equal((await published(context, root)).index.datasets[0].checkedAt, MONDAY)
})

/** What Cloudflare adds to an address: every rule that matches counts, and * stands for anything. */
function headersFor(rules: string, address: string): Record<string, string> {
  const found: Record<string, string> = {}
  for (const block of rules.trim().split(/\n(?=\S)/)) {
    const [pattern = '', ...lines] = block.trim().split('\n')
    const parts = pattern.split('*').map((part) => part.replaceAll(/[.+?^${}()|[\]\\]/g, '\\$&'))
    if (!new RegExp(`^${parts.join('.*')}$`).test(address)) continue
    for (const line of lines) {
      const [name = '', value = ''] = line.trim().split(/: (.*)/)
      found[name] = found[name] ? `${found[name]}, ${value}` : value
    }
  }
  return found
}

test('caches keep versions for a year, and the index and manifests for five minutes', async (context) => {
  const root = await temporaryFolder(context)
  await check(root, pebbles(100), MONDAY)
  await check(root, pebbles(99), TUESDAY)
  const { read, paths } = await published(context, root)
  const rules = await read('_headers')
  const anySite = { 'Access-Control-Allow-Origin': '*' }
  const brief = { ...anySite, 'Cache-Control': 'public, max-age=300' }
  for (const address of ['/index.json', '/openapi.json']) assert.deepEqual(headersFor(rules, address), brief)
  assert.deepEqual(headersFor(rules, '/pebbles/v1/manifest.json'), brief)
  const versioned = paths.filter((path) => path.endsWith('/pebbles.json'))
  assert.equal(versioned.length, 2)
  for (const path of versioned)
    assert.deepEqual(headersFor(rules, `/${path}`), { ...anySite, 'Cache-Control': 'public, max-age=31536000, immutable' })
  assert.deepEqual(headersFor(rules, '/schemas/manifest.schema.json'), anySite)
  assert.deepEqual(headersFor(rules, '/types/manifest.d.ts'), { ...anySite, 'Content-Type': 'text/plain; charset=utf-8' })
})

test('a version that is not there yet gets no year in a cache', async (context) => {
  const root = await temporaryFolder(context)
  await check(root, pebbles(100), MONDAY)
  const rules = await (await published(context, root)).read('_headers')
  assert.equal(headersFor(rules, '/pebbles/v1/1.2.4-00000000/pebbles.json')['Cache-Control'], undefined)
})

test('there are never more header rules than Cloudflare reads', async (context) => {
  const root = await temporaryFolder(context)
  for (let count = 0; count < 110; count++)
    assert.equal(await check(root, pebbles(100, (index) => (index === 0 ? { weight: count + 0.5 } : {})), MONDAY), 'written')
  const { read, index } = await published(context, root)
  const rules = await read('_headers')
  assert.ok(rules.split('\n').filter((line) => line.startsWith('/')).length <= 100)
  assert.match(headersFor(rules, `/pebbles/v1/${index.datasets[0].current}/pebbles.json`)['Cache-Control'] ?? '', /immutable/)
})

/** The folder as `collect-months` leaves it, with these revisions of invented months. */
async function withMonths(context: TestContext, newest: string[], replaced: string[] = []) {
  const target = await temporaryFolder(context)
  const at = '2027-01-02T00:00:00.000Z'
  const notRecorded = { territoryMinutes: 0, guildDays: 0, raidRankings: 0, worldMinutes: 0 }
  const [data, older] = [newest, replaced].map((names) =>
    names.map((name) => {
      const [month = '', revision] = name.split('/')
      const about = { change: null, madeAt: at, startedAt: at, endedAt: at, whole: true, notRecorded, license: 'MIT', notice: '' }
      return { month, revision: Number(revision), ...about, files: [] }
    }),
  )
  await mkdir(join(target, 'months/v1'), { recursive: true })
  await writeFile(join(target, 'months/v1/index.json'), JSON.stringify({ data, replaced: older }))
  return target
}

test('the index leads to the list of months, and names the newest', async (context) => {
  const root = await temporaryFolder(context)
  await check(root, pebbles(100), MONDAY)
  const indexWith = async (...names: string[][]) =>
    (await published(context, root, [], await withMonths(context, names[0] ?? [], names[1]))).index
  const known = { list: 'months/v1/index.json', license: 'MIT' }
  assert.deepEqual((await indexWith()).months, known)
  const { months, datasets } = await indexWith(['2027-01/1', '2026-12/2'], ['2026-12/1'])
  assert.deepEqual(months, { ...known, newest: '2027-01' })
  assert.equal(datasets.length, 1)
  assert.equal((await published(context, root)).index.months, undefined, 'nothing is said about months that are not in the folder')
})

test('caches keep months for a year and their list for five minutes, within what Cloudflare reads', async (context) => {
  const root = await temporaryFolder(context)
  await check(root, pebbles(100), MONDAY)
  const years = Array.from({ length: 10 }, (_, index) => 2036 - index)
  const all = years.flatMap((year) => Array.from({ length: 12 }, (_, index) => `${year}-${String(12 - index).padStart(2, '0')}/2`))
  const target = await withMonths(context, all, ['2036-12/1'])
  const rules = await (await published(context, root, [], target)).read('_headers')
  const cacheOf = (address: string) => headersFor(rules, address)['Cache-Control']
  assert.equal(cacheOf('/months/v1/index.json'), 'public, max-age=300')
  assert.equal(cacheOf('/months/v1/2036-12/2/changes.csv.gz'), 'public, max-age=31536000, immutable')
  assert.equal(cacheOf('/months/v1/2036-12/3/changes.csv.gz'), undefined, 'a revision that is not there yet')
  assert.ok(rules.split('\n').filter((line) => line.startsWith('/')).length <= 100)
  const { current } = JSON.parse(await readFile(join(root, 'pebbles/v1/manifest.json'), 'utf8'))
  assert.match(cacheOf(`/pebbles/v1/${current}/pebbles.json`) ?? '', /immutable/)
})

test('a damaged list of months stops everything, because the months would disappear', async (context) => {
  const root = await temporaryFolder(context)
  await check(root, pebbles(100), MONDAY)
  const target = await withMonths(context, ['2026-12/1'])
  await writeFile(join(target, 'months/v1/index.json'), '{"data": [')
  await assert.rejects(published(context, root, [], target), /months\/v1\/index\.json isn't in the form we expect/)
})

test('the bare address leads to the docs, and the MIT licence is among the files', async (context) => {
  const root = await temporaryFolder(context)
  await check(root, pebbles(100), MONDAY)
  const { read } = await published(context, root)
  assert.equal(await read('_redirects'), '/ https://api-test.scyu.dev/docs#files 302\n')
  const licence = await read('LICENSE.txt')
  assert.match(licence, /^MIT License\n/)
  assert.match(licence, /texts from the game in the files belong to Wynncraft/)
  assert.match(await read('types/manifest.d.ts'), /^\/\/ SPDX-License-Identifier: MIT\n/)
})

test('the licence of the numbers from Wynntils is published with them', async (context) => {
  const { read } = await published(context, await temporaryFolder(context))
  const licence = await read('LICENSE-WYNNTILS.txt')
  assert.match(licence, /Copyright \(c\) 2026 Wynntils Team/)
  assert.match(licence, /The above copyright notice and this permission notice shall be included/)
})

const correction = {
  file: 'pebbles/pebbles',
  id: 'pebble-3',
  field: 'weight',
  wynncraft: 3,
  ours: 300,
  reason: 'It was weighed wrongly',
  proof: 'Two scales agree',
}

test('the corrections are published with the files, before or after the data has them', async (context) => {
  const root = await temporaryFolder(context)
  await check(root, pebbles(100), MONDAY)
  assert.deepEqual(JSON.parse(await (await published(context, root, [correction])).read('corrections.json')), [correction])
  await check(root, pebbles(100, (index) => (index === 3 ? { weight: 300 } : {})), TUESDAY)
  await published(context, root, [correction])
})

test('a correction with a mistake in it stops the checks', async (context) => {
  const root = await temporaryFolder(context)
  await check(root, pebbles(100, (index) => (index === 3 ? { note: 'Grey' } : {})), MONDAY)
  const { wynncraft, ...added } = correction
  const { ours, ...removed } = correction
  const { proof, ...unproven } = correction
  const mistakes: [object[], RegExp][] = [
    [[{ ...correction, id: 'pebble-999' }], /weight of "pebble-999" in pebbles\/pebbles: there is no such row/],
    [[{ ...correction, file: 'pebbles/stones' }], /in pebbles\/stones: there is no such file/],
    [[{ ...correction, field: 'wieght' }], /wieght of "pebble-3" .*: no row has this field/],
    [[{ ...removed, field: 'nota', wynncraft: 'Grey' }], /nota of "pebble-3" .*: no row has this field/],
    [[{ ...correction, wynncraft: 4 }], /the file has `3`, which is neither Wynncraft's value nor ours/],
    [[{ ...correction, ours: 'heavy' }], /pebbles\.json doesn't match its schema/],
    [[{ ...correction, ours: 3 }], /Wynncraft's value and ours are the same/],
    [[correction, { ...correction, ours: 30 }], /weight of "pebble-3" .*: it is in the list twice/],
    [[{ ...added, field: 'touches', ours: 'pebble-999' }], /points at things that don't exist: pebble-3 -> .* pebble-999/],
    [[unproven], /corrections\.json .*proof/s],
    [[{ ...correction, reason: ' ' }], /corrections\.json .*reason/s],
    [[{ ...added, field: '__proto__.note' }], /corrections\.json .*field/s],
    [[{ ...added, field: 'finders.constructor' }], /corrections\.json .*field/s],
    [[{ ...added, field: 'prototype' }], /corrections\.json .*field/s],
  ]
  for (const [list, message] of mistakes) await assert.rejects(published(context, root, list), message)
})

test('a correction may not hold more than the files can', async (context) => {
  const root = await temporaryFolder(context)
  const finders = [{ name: 'Ada', places: [1] }]
  await check(root, pebbles(100, (index) => (index === 3 ? { finders } : {})), MONDAY)
  const ours = { name: 'Bob', places: [2], colour: 'red' }
  const { wynncraft, ...added } = correction
  await assert.rejects(published(context, root, [{ ...added, field: 'finders', ours }]), /our value has something that the file can't hold/)
})
