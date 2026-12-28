import assert from 'node:assert/strict'
import { readdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { DATASETS, type Dataset, type Row } from '../src/datasets.ts'
import { generate, newestGameVersion } from '../src/generate.ts'
import { damagedFiles, readCurrent } from '../src/versions.ts'
import { ENDPOINTS, wynncraft } from '../src/wynncraft.ts'
import { example, pebbles, source, temporaryFolder } from './example.ts'

const run = (root: string, dataset: Dataset, more: { accept?: boolean; newFields?: string[]; gameVersion?: string } = {}) =>
  generate(dataset, { root, gameVersion: '1.2.3', source: source(more.newFields), ...more })
const manifest = async (root: string) => (await readCurrent(root, example({})))?.manifest

async function started(root: string) {
  assert.equal((await run(root, example({ pebbles: pebbles(100) }))).outcome, 'written')
}

test('the same data in another order writes nothing', async (context) => {
  const root = await temporaryFolder(context)
  await started(root)
  const before = await readFile(join(root, 'pebbles/v1/manifest.json'), 'utf8')
  const again = await run(root, example({ pebbles: pebbles(100).reverse() }), { gameVersion: '9.9.9' })
  assert.equal(again.outcome, 'unchanged')
  assert.equal(await readFile(join(root, 'pebbles/v1/manifest.json'), 'utf8'), before)
})

test('an ordinary change goes in by itself, and the old version stays', async (context) => {
  const root = await temporaryFolder(context)
  await started(root)
  const first = (await manifest(root))?.current ?? ''
  const rows = [...pebbles(100, (index) => (index === 3 ? { weight: 300 } : {})).slice(1), { id: 'new', weight: 1, touches: [] }]
  assert.equal((await run(root, example({ pebbles: rows }))).outcome, 'written')

  const now = await manifest(root)
  assert.deepEqual(now?.versions, [first, now?.current])
  assert.match(now?.current ?? '', /^1\.2\.3-[0-9a-f]{8}$/)
  assert.deepEqual(JSON.parse(await readFile(join(root, 'pebbles/v1', now?.current ?? '', 'changelog.json'), 'utf8')), {
    from: first,
    to: now?.current,
    fetchedAt: '2026-01-02T03:04:05.000Z',
    checkedAt: '2026-01-02T03:04:05.000Z',
    files: {
      'pebbles.json': {
        added: ['new'],
        removed: ['pebble-0'],
        changed: { 'pebble-3': { weight: { from: 3, to: 300 } } },
      },
    },
  })
  assert.deepEqual(await damagedFiles(root, example({})), [])
})

test('losing 5% waits for a person, and losing 4% does not', async (context) => {
  const root = await temporaryFolder(context)
  await started(root)
  const first = await manifest(root)
  const lost = await run(root, example({ pebbles: pebbles(95) }))
  assert.equal(lost.outcome, 'waiting')
  assert.match(lost.text, /loses 5 of 100 rows \(5\.0%\)/)
  assert.deepEqual(await manifest(root), first)
  assert.equal((await readdir(join(root, 'pebbles/v1'))).length, 2)

  assert.equal((await run(root, example({ pebbles: pebbles(96) }))).outcome, 'written')
})

test('a person can accept a change that waits', async (context) => {
  const root = await temporaryFolder(context)
  await started(root)
  assert.equal((await run(root, example({ pebbles: pebbles(50) }), { accept: true })).outcome, 'written')
  assert.equal((await manifest(root))?.files[0]?.rows, 50)
})

test('changing more than a quarter waits, unless the data rotates', async (context) => {
  const root = await temporaryFolder(context)
  await started(root)
  const rows = { pebbles: pebbles(100, (index) => (index < 26 ? { weight: -1 } : {})) }
  assert.equal((await run(root, example(rows))).outcome, 'waiting')
  assert.equal((await run(root, example(rows, { rotates: true }))).outcome, 'written')
  assert.match((await manifest(root))?.current ?? '', /^2026-01-02-/)
})

test('a new field from Wynncraft waits', async (context) => {
  const root = await temporaryFolder(context)
  const answer = await run(root, example({ pebbles: pebbles(100) }), { newFields: ['/pebbles: [].colour'] })
  assert.equal(answer.outcome, 'waiting')
  assert.match(answer.text, /\[\]\.colour/)
})

test('a name from Wynncraft notifies nobody on GitHub', async (context) => {
  const root = await temporaryFolder(context)
  const { text } = await run(root, example({ pebbles: [...pebbles(3), { id: '@someone', weight: 1, touches: ['@nobody'] }] }))
  assert.match(text, /someone|nobody/)
  assert.doesNotMatch(text, /@\w/)
})

test('a new field waits even when nothing else changed', async (context) => {
  const root = await temporaryFolder(context)
  await started(root)
  const again = (accept: boolean) =>
    run(root, example({ pebbles: pebbles(100) }), { newFields: ['/pebbles: [].colour'], accept })
  assert.equal((await again(false)).outcome, 'waiting')
  assert.equal((await again(true)).outcome, 'unchanged')
})

test('a new broken reference waits, but only until someone accepts it', async (context) => {
  const root = await temporaryFolder(context)
  await started(root)
  const broken = (index: number) => (index === 1 ? { touches: ['nothing'] } : {})
  const first = await run(root, example({ pebbles: pebbles(100, broken) }))
  assert.equal(first.outcome, 'waiting')
  assert.match(first.text, /pebble-1 -> pebbles\/pebbles nothing/)
  assert.equal((await run(root, example({ pebbles: pebbles(100, broken) }), { accept: true })).outcome, 'written')
  assert.equal((await run(root, example({ pebbles: pebbles(101, broken) }))).outcome, 'written')
})

test('a wrong shape, a repeated or empty ID and an empty file are blocked, even when accepted', async (context) => {
  const root = await temporaryFolder(context)
  const bad = [
    [pebbles(100, (index) => (index === 7 ? { weight: 'heavy' } : {})), /doesn't match its schema/],
    [pebbles(100, (index) => (index === 7 ? { id: 'pebble-8' } : {})), /same ID twice: pebble-8/],
    [pebbles(100, (index) => (index === 7 ? { id: ' ' } : {})), /has a row without an ID/],
    [[], /is empty/],
  ] as const
  for (const [rows, reason] of bad) {
    const answer = await run(root, example({ pebbles: [...rows] }), { accept: true })
    assert.equal(answer.outcome, 'blocked')
    assert.match(answer.text, reason)
  }
  assert.equal(await manifest(root), undefined)
})

test('data that returns to an older state is a new version that says what changed', async (context) => {
  const root = await temporaryFolder(context)
  await started(root)
  const first = (await manifest(root))?.current ?? ''
  await run(root, example({ pebbles: pebbles(99) }))
  const second = (await manifest(root))?.current
  assert.equal((await run(root, example({ pebbles: pebbles(100) }))).outcome, 'written')
  const third = `${first}-2`
  assert.deepEqual((await manifest(root))?.versions, [first, second, third])
  const changelog = JSON.parse(await readFile(join(root, 'pebbles/v1', third, 'changelog.json'), 'utf8'))
  assert.equal(changelog.from, second)
  assert.deepEqual(changelog.files['pebbles.json'].added, ['pebble-99'])
  assert.equal((await run(root, example({ pebbles: pebbles(100) }))).outcome, 'unchanged')
  assert.deepEqual(await damagedFiles(root, example({})), [])
})

test('a small group that disappears from a large file waits', async (context) => {
  const root = await temporaryFolder(context)
  await started(root)
  const answer = await run(root, example({ pebbles: pebbles(100).slice(4) }))
  assert.equal(answer.outcome, 'waiting')
  assert.match(answer.text, /light \(4 before, 0 now\)/)
})

test('a field that empties in a few rows waits', async (context) => {
  const root = await temporaryFolder(context)
  const noted = (from: number) => pebbles(100, (index) => (index >= from ? { note: 'round' } : {}))
  await run(root, example({ pebbles: noted(0) }))
  const answer = await run(root, example({ pebbles: noted(5) }))
  assert.equal(answer.outcome, 'waiting')
  assert.match(answer.text, /field note \(100 before, 95 now\)/)
})

test('a field that disappears waits, even when rows without it go too', async (context) => {
  const root = await temporaryFolder(context)
  const rows = pebbles(200, (index) => (index < 5 ? { note: 'round' } : {}))
  await run(root, example({ pebbles: rows }))
  const answer = await run(root, example({ pebbles: pebbles(192) }))
  assert.equal(answer.outcome, 'waiting')
  assert.match(answer.text, /much less of: field note \(5 before, 0 now\)$/m)
})

test('a version made after going back never uses a folder with another changelog', async (context) => {
  const root = await temporaryFolder(context)
  await started(root)
  const file = join(root, 'pebbles/v1/manifest.json')
  const before = await readFile(file, 'utf8')
  const first = (await manifest(root))?.current
  for (const count of [99, 98]) await run(root, example({ pebbles: pebbles(count) }))
  const last = (await manifest(root))?.current
  await writeFile(file, before)
  await run(root, example({ pebbles: pebbles(98) }))
  const now = (await manifest(root))?.current ?? ''
  assert.equal(now, `${last}-2`)
  assert.equal(JSON.parse(await readFile(join(root, 'pebbles/v1', now, 'changelog.json'), 'utf8')).from, first)
})

test('after a person went back, newer data waits until one is accepted', async (context) => {
  const root = await temporaryFolder(context)
  const update = (count: number, minute: number, accept = false) =>
    generate(example({ pebbles: pebbles(count) }), {
      root, accept, gameVersion: '1.2.3', source: source([], `2026-01-02T03:0${minute}:00.000Z`),
    })
  await update(100, 0)
  const file = join(root, 'pebbles/v1/manifest.json')
  const before = await readFile(file, 'utf8')
  await update(99, 1)
  const mistaken = (await manifest(root))?.current
  await writeFile(file, before)

  assert.equal((await update(100, 2)).outcome, 'unchanged')
  for (const count of [99, 98]) {
    const answer = await update(count, 3)
    assert.equal(answer.outcome, 'waiting')
    assert.ok(answer.text.includes(`went back from ${mistaken}`), answer.text)
  }
  assert.equal(await readFile(file, 'utf8'), before)
  assert.equal((await update(98, 4, true)).outcome, 'written')
  assert.equal((await update(97, 5)).outcome, 'written')
})

test('changing more than half of a small file waits, and changing half does not', async (context) => {
  const root = await temporaryFolder(context)
  await run(root, example({ pebbles: pebbles(6) }))
  const changed = (count: number) =>
    example({ pebbles: pebbles(6, (index) => (index < count ? { note: 'round' } : {})) })
  assert.equal((await run(root, changed(4))).outcome, 'waiting')
  assert.equal((await run(root, changed(3))).outcome, 'written')
})

test('a changed file in a published version is noticed', async (context) => {
  const root = await temporaryFolder(context)
  await started(root)
  const current = (await manifest(root))?.current ?? ''
  await writeFile(join(root, 'pebbles/v1', current, 'pebbles.json'), '[]\n')
  const problems = await damagedFiles(root, example({}))
  assert.match(problems.join(), /doesn't match the manifest.*was changed after it was published/)
})

test('the game version comes from the titles of the news', () => {
  const titles = ['Changelog for Hotfix 2.2.7_9', 'Changelog for Hotfix 2.2.7_10', '2.2.7 is OUT + Free Crates', '3.0.0 survey']
  assert.equal(newestGameVersion(titles), '2.2.7_10')
  assert.equal(newestGameVersion([...titles, 'Changelog for Update 2.2.10']), '2.2.10')
  assert.throws(() => newestGameVersion(['Double XP Weekend']))
  assert.equal(newestGameVersion(['Double XP Weekend'], ['2.2.7_5']), '2.2.7_5')
  assert.equal(newestGameVersion(['Changelog for Update 2.2.8'], ['22.0']), '2.2.8')
})

const HOLDER = { uuid: 'c0ffee00-0000-4000-8000-000000000000', name: 'Moss Guild', prefix: 'MOSS', hq: 'Old Mill' }
const OTHER_HOLDER = { uuid: 'decade00-0000-4000-8000-000000000000', name: 'Fern Guild', prefix: 'FERN', hq: 'Quiet Bay' }

/** One territory as Wynncraft sends it. The upgrade of its guild multiplies what it makes. */
const territory = (links: string[], { guild = HOLDER, upgrade = 1.1, more = {} } = {}) => ({
  guild,
  acquired: '2026-01-01T07:07:42.180000Z',
  location: { start: [-600, -610], end: [-670, -780] },
  hq: guild === OTHER_HOLDER,
  resources: [
    { type: 'EMERALD', generation: 9000 * upgrade, baseGeneration: 9000, stored: upgrade * 7, limit: 3000 * upgrade },
    { type: 'ORE', generation: 0, baseGeneration: 3600, stored: upgrade, limit: 300 },
    { type: 'WOOD', generation: 3600 * upgrade, baseGeneration: 3600, stored: 0, limit: 300 },
  ],
  links,
  treasury: guild === OTHER_HOLDER ? 'HIGH' : 'LOW',
  defences: guild === OTHER_HOLDER ? 'VERY_HIGH' : 'LOW',
  ...more,
})

const activity = { name: 'A', internalName: 'a', lore: null, difficulty: null, level: null, length: null, requirements: null }
const OTHER_PLACES: Record<string, unknown> = {
  [ENDPOINTS.markers.url]: [{ name: 'Shop', icon: 'shop.png', x: 1, y: 2, z: 3 }],
  [ENDPOINTS.gatheringNodes.url]: [{ x: 1, y: 2, z: 3, angle: 0, type: 'NODE', resource: 'COPPER', level: 1 }],
  [ENDPOINTS.worldEvents.url]: [{ ...activity, rewardPerLevel: null, location: [], schedule: [] }],
  [ENDPOINTS.timeTrials.url]: [
    {
      ...activity, type: 'T', subtitle: null, lore: [], region: null, location: null, mounts: [], timeLimit: null,
      checkpoints: 1, medals: [], rewards: { daily: { experience: 1, emeralds: { min: 1, max: 1 }, traits: [] }, content: [] },
    },
  ],
  [ENDPOINTS.camps.url]: [{ ...activity, type: 'C', location: null, rewards: [] }],
  [ENDPOINTS.raids.url]: [{ ...activity, type: 'R', location: null, rewards: [] }],
}

/** Asks for each made-up answer once and keeps it, so that the generator never waits between requests. */
async function runMap(context: TestContext, root: string, territories: Record<string, unknown>) {
  const map = DATASETS.find(({ name }) => name === 'map')
  assert.ok(map)
  const answers = await temporaryFolder(context)
  const bodies = { ...OTHER_PLACES, [ENDPOINTS.territories.url]: territories }
  const fetching = context.mock.method(globalThis, 'fetch', async (url: string) => Response.json(bodies[url]))
  for (const { sources } of Object.values(map.files)) for (const source of sources) await wynncraft(answers).read(source)
  const result = await generate(map, { root, gameVersion: '1.2.3', source: wynncraft(answers) })
  fetching.mock.restore()
  const rows = ((await readCurrent(root, map))?.rows.territories ?? []) as Row[]
  return { ...result, rows, answers }
}

async function textIn(folder: string) {
  const entries = await readdir(folder, { recursive: true, withFileTypes: true })
  const files = entries.filter((entry) => entry.isFile())
  return (await Promise.all(files.map(({ parentPath, name }) => readFile(join(parentPath, name), 'utf8')))).join()
}

test('a territory has its shape, neighbours and what it makes', async (context) => {
  const root = await temporaryFolder(context)
  const { rows } = await runMap(context, root, {
    'Old Mill': territory(['Quiet Bay', 'Fern Hill']),
    'Quiet Bay': territory(['Old Mill']),
    'Fern Hill': territory(['Old Mill']),
  })
  assert.deepEqual(rows.map(({ id }) => id), ['Fern Hill', 'Old Mill', 'Quiet Bay'])
  assert.deepEqual(rows[1], {
    id: 'Old Mill',
    name: 'Old Mill',
    area: { minX: -670, minZ: -780, maxX: -600, maxZ: -610 },
    neighbours: ['Fern Hill', 'Quiet Bay'],
    resources: [{ type: 'EMERALD', perHour: 9000 }, { type: 'WOOD', perHour: 3600 }],
  })
})

test('a change of owner alone makes no new version, and no owner is written anywhere', async (context) => {
  const root = await temporaryFolder(context)
  const held = (holder: object) => ({ 'Old Mill': territory(['Quiet Bay'], holder), 'Quiet Bay': territory(['Old Mill']) })
  const first = await runMap(context, root, held({}))
  assert.equal(first.outcome, 'written')
  const second = await runMap(context, root, held({ guild: OTHER_HOLDER, upgrade: 17.6 }))
  assert.equal(second.outcome, 'unchanged')
  const moved = await runMap(context, root, { ...held({ guild: OTHER_HOLDER }), 'New Bay': territory(['Old Mill']) })
  assert.equal(moved.outcome, 'waiting')
  assert.match(moved.text, /only one side names: New Bay -> Old Mill$/m)

  const written = [first, second, moved].map(({ text }) => text)
  for (const folder of [root, first.answers, second.answers, moved.answers]) written.push(await textIn(folder))
  assert.doesNotMatch(written.join(), /Moss Guild|Fern Guild|MOSS|FERN|c0ffee00|decade00|acquired|07:07:42|treasury|defences|stored/)
})

test('a neighbour that does not exist waits', async (context) => {
  const answer = await runMap(context, await temporaryFolder(context), { 'Old Mill': territory(['Nowhere']) })
  assert.equal(answer.outcome, 'waiting')
  assert.match(answer.text, /Old Mill -> map\/territories Nowhere$/m)
})

test('losing 5% of the territories waits', async (context) => {
  const root = await temporaryFolder(context)
  const first = (count: number) =>
    Object.fromEntries(Array.from({ length: count }, (_, index) => [`Field ${index}`, territory([])]))
  assert.equal((await runMap(context, root, first(100))).outcome, 'written')
  const lost = await runMap(context, root, first(95))
  assert.equal(lost.outcome, 'waiting')
  assert.match(lost.text, /territories\.json loses 5 of 100 rows/)
})

test('territories that make nothing are blocked, because that says nothing about what they are for', async (context) => {
  const answer = await runMap(context, await temporaryFolder(context), { 'Old Mill': territory([], { upgrade: 0 }) })
  assert.equal(answer.outcome, 'blocked')
  assert.match(answer.text, /territories\.json doesn't match its schema/)
})

test('a new field of a territory waits, and is named once', async (context) => {
  const more = { more: { climate: 'Fern Guild likes rain' } }
  const answer = await runMap(context, await temporaryFolder(context), {
    'Old Mill': territory(['Quiet Bay'], more),
    'Quiet Bay': territory(['Old Mill'], more),
  })
  assert.equal(answer.outcome, 'waiting')
  assert.equal(answer.text.match(/climate/g)?.length, 1)
  assert.doesNotMatch(answer.text, /Fern Guild/)
})
