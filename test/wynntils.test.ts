import assert from 'node:assert/strict'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { DATASETS } from '../src/datasets.ts'
import { generate } from '../src/generate.ts'
import { damagedFiles, readCurrent } from '../src/versions.ts'
import { wynncraft, type Endpoint } from '../src/wynncraft.ts'
import { TABLES } from '../src/wynntils.ts'
import { temporaryFolder } from './example.ts'

const found = DATASETS.find(({ name }) => name === 'wynntils')
assert.ok(found)
const wynntils = found

const food = (level: number) => ({ mountStats: { JUMP_HEIGHT: level * 2, ALTITUDE: level * 2, BOOST: level } })
const colour = (id: number) => ({ id, key: `moss${id}`, displayName: `Moss ${id}`, mounts: [{ mount: 'horse', type: 'primary' }] })
const plain = {
  mountFood: { PAPER: { 1: food(1), 10: food(10) }, GEM: { 10: { mountStats: { SPEED: 5 } } } },
  mountColours: Array.from({ length: 20 }, (_, index) => colour(index + 1)),
  shinyStats: [{ id: 3, key: 'slugsFed', displayName: 'Slugs Fed', statUnit: 'raw' }],
  seaskipperDestinations: [{ destination: 'Quiet Bay', combatLevel: 7, startX: 30, startZ: -5, endX: 10, endZ: -50 }],
}
const materials = [
  { id: 'Refined Moss Paper', name: 'Moss Paper', level: 1 },
  { id: 'Refined Fern Paper', name: 'Fern Paper', level: 10 },
  { id: 'Refined Fern Gem', name: 'Fern Gem', level: 10 },
]

/** A folder that has already published items, with only these materials. */
async function withMaterials(context: TestContext) {
  const root = await temporaryFolder(context)
  await mkdir(join(root, 'items/v1/1'), { recursive: true })
  const manifest = { dataset: 'items', current: '1', gameVersion: '1', fetchedAt: '', license: '', notice: '', files: [], versions: ['1'] }
  await writeFile(join(root, 'items/v1/manifest.json'), JSON.stringify(manifest))
  await writeFile(join(root, 'items/v1/1/materials.json'), JSON.stringify(materials))
  return root
}

/** Runs the update on what Wynntils has. A table that is undefined isn't there any more. */
async function update(context: TestContext, root: string, changed: Partial<Record<keyof typeof plain, unknown>> = {}) {
  const answers = await temporaryFolder(context)
  const bodies = new Map(Object.entries({ ...plain, ...changed }).map(([name, body]) => [TABLES[name as keyof typeof plain].url, body]))
  const fetching = context.mock.method(globalThis, 'fetch', async (url: string) =>
    bodies.get(url) === undefined ? new Response('', { status: 404 }) : Response.json(bodies.get(url)),
  )
  // Each is asked for once before, because the update itself waits between requests.
  for (const table of Object.values<Endpoint>(TABLES)) await wynncraft(answers).read(table).catch(() => {})
  try {
    return await generate(wynntils, { root, gameVersion: '1.2.3', source: wynncraft(answers) })
  } finally {
    fetching.mock.restore()
  }
}
const publishedIn = async (root: string) => (await readCurrent(root, wynntils))?.rows

test('the tables have the names, IDs and form of our other files', async (context) => {
  const root = await withMaterials(context)
  assert.equal((await update(context, root)).outcome, 'written')
  const rows = await publishedIn(root)
  assert.deepEqual(rows?.['mount-food'], [
    { id: 'Refined Fern Gem', traits: { SPEED: 5 } },
    { id: 'Refined Fern Paper', traits: { ALTITUDE: 20, BOOST: 10 } },
    { id: 'Refined Moss Paper', traits: { ALTITUDE: 2, BOOST: 1 } },
  ])
  assert.deepEqual(rows?.['mount-colours']?.[0], {
    id: 'moss1',
    name: 'Moss 1',
    wynntilsNumber: 1,
    mounts: [{ mount: 'horse', type: 'primary' }],
  })
  assert.deepEqual(rows?.['shiny-stats'], [{ id: 'slugsFed', label: 'Slugs Fed', wynntilsNumber: 3 }])
  assert.deepEqual(rows?.['seaskipper-destinations'], [
    { id: 'Quiet Bay', name: 'Quiet Bay', level: 7, area: { minX: 10, minZ: -50, maxX: 30, maxZ: -5 } },
  ])
})

test('the manifest says where each table is from, and where its licence is', async (context) => {
  const root = await withMaterials(context)
  await update(context, root)
  const manifest = (await readCurrent(root, wynntils))?.manifest
  assert.equal(manifest?.license, 'MIT')
  assert.match(manifest?.notice ?? '', /Wynntils.*LICENSE-WYNNTILS\.txt/)
  for (const { path, sources } of manifest?.files ?? [])
    if (!path.endsWith('changelog.json')) assert.match(sources?.join() ?? '', /^https:\/\/\S+\/Wynntils\/Static-Storage\/\S+\.json$/)
})

for (const [trouble, changed, reason] of [
  ['is gone', { mountFood: undefined }, /mount_food\.json: HTTP 404/],
  ['has another form', { mountColours: { moss: colour(1) } }, /mount_colors\.json changed its shape/],
  ['has a unit that we leave out', { shinyStats: [{ ...plain.shinyStats[0], statUnit: 'percent' }] }, /shiny_stats\.json changed its shape/],
  ['gives a jump height that is not its altitude', { mountFood: { PAPER: { 1: { mountStats: { ALTITUDE: 1 } } } } }, /mount_food\.json changed its shape/],
] as const)
  test(`the last good version stays when a table at Wynntils ${trouble}`, async (context) => {
    const root = await withMaterials(context)
    await update(context, root)
    const before = await readFile(join(root, 'wynntils/v1/manifest.json'), 'utf8')
    await assert.rejects(update(context, root, changed), reason)
    assert.equal(await readFile(join(root, 'wynntils/v1/manifest.json'), 'utf8'), before)
    assert.deepEqual(await damagedFiles(root, wynntils), [])
  })

test('the last good version stays when a table at Wynntils is empty', async (context) => {
  const root = await withMaterials(context)
  await update(context, root)
  const before = await publishedIn(root)
  const answer = await update(context, root, { shinyStats: [] })
  assert.equal(answer.outcome, 'blocked')
  assert.match(answer.text, /shiny-stats\.json is empty/)
  assert.deepEqual(await publishedIn(root), before)
})

test('a table at Wynntils that shrinks waits for a person', async (context) => {
  const root = await withMaterials(context)
  await update(context, root)
  const answer = await update(context, root, { mountColours: plain.mountColours.slice(1) })
  assert.equal(answer.outcome, 'waiting')
  assert.match(answer.text, /mount-colours\.json loses 1 of 20 rows/)
  assert.equal((await publishedIn(root))?.['mount-colours']?.length, 20)
})

test('a new field at Wynntils waits, and the report says in which table', async (context) => {
  const root = await withMaterials(context)
  await update(context, root)
  const answer = await update(context, root, { mountColours: plain.mountColours.map((one) => ({ ...one, hex: '#00ff00' })) })
  assert.equal(answer.outcome, 'waiting')
  assert.match(answer.text, /https:\/\/\S+\/mount_colors\.json: \[\]\.hex/)
})

test('one new colour goes in by itself', async (context) => {
  const root = await withMaterials(context)
  await update(context, root)
  assert.equal((await update(context, root, { mountColours: [...plain.mountColours, colour(21)] })).outcome, 'written')
})

test('food for a material that Wynncraft does not have waits, and is named', async (context) => {
  const root = await withMaterials(context)
  const answer = await update(context, root, { mountFood: { ...plain.mountFood, KIBBLE: { 5: food(5) } } })
  assert.equal(answer.outcome, 'waiting')
  assert.match(answer.text, /mount-food\.json points at things that don't exist: KIBBLE 5 -> items\/materials KIBBLE 5$/m)
})

test('no table is read that Wynntils has from someone else', () => {
  const addresses = DATASETS.flatMap(({ files }) => Object.values(files).flatMap(({ sources }) => sources.map(({ url }) => url)))
  assert.deepEqual(addresses.filter((url) => /item_obtain|lootrun_tasks|wynnbuilder/i.test(url)), [])
})
