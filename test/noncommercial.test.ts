import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { DATASETS } from '../src/datasets.ts'
import { generate } from '../src/generate.ts'
import { CONTENT_OF_THE_WIKI } from '../src/noncommercial.ts'
import { publish } from '../src/publish-to.ts'
import { readCurrent } from '../src/versions.ts'
import { schemaFiles } from '../src/write-schemas.ts'
import { example, generateFrom, source, temporaryFolder, withPublished } from './example.ts'

const found = DATASETS.find(({ name }) => name === 'noncommercial')
assert.ok(found)
const noncommercial = found

const published = {
  'items/gear': [
    { id: 'Moss Hat', name: 'Moss Hat' },
    { id: 'Old Fern Bow', name: 'Fern Bow' },
    { id: 'Grand Fern Bow', name: 'Fern Bow', otherName: 'Ascended Fern Bow' },
    { id: 'Slug Spear', name: 'Slug Spear', dropSource: { types: ['raid'], name: 'Quiet Bog' } },
  ],
  'items/ingredients': [
    { id: 'Slug Slime', name: 'Slug Slime', droppedBy: [{ name: 'Slug', locations: [] }] },
    { id: 'Wet Leaf', name: 'Wet Leaf', droppedBy: [] },
  ],
  'items/charms': [],
  'items/tomes': [],
  'map/camps': [{ id: 'MHCamp1' }, { id: 'SCotlCamp1' }],
}
const task = (index: number) => ({ name: `Snail Hollow ${index}`, taskType: 'loot', location: { x: index, y: 2, z: -3 } })
const itemSources = {
  'Moss Hat': [{ type: 'merchant', name: 'Snail Hollow Shop' }, { type: 'lootChest' }],
  'Ascended Fern Bow': [{ type: 'quest', name: 'Snail Hollow Trouble' }],
  'Wet Leaf': [{ type: 'gathering', name: 'Snail Hollow Tree' }],
}
const lootrunTasks = { moltenHeightsHike: Array.from({ length: 20 }, (_, index) => task(index)), canyonOfTheLostExcursion: [task(50)] }

const update = (root: string, changed: { itemSources?: unknown; lootrunTasks?: unknown } = {}, accept = false) =>
  generateFrom(
    root,
    'noncommercial',
    [
      [CONTENT_OF_THE_WIKI.itemSources, changed.itemSources ?? itemSources],
      [CONTENT_OF_THE_WIKI.lootrunTasks, changed.lootrunTasks ?? lootrunTasks],
    ],
    accept,
  )
async function updated(context: TestContext) {
  const root = await withPublished(context, published)
  assert.equal((await update(root)).outcome, 'written')
  return root
}

test('each item has the ID and the file that it has in our other files', async (context) => {
  const { rows } = await update(await withPublished(context, published))
  assert.deepEqual(rows?.['item-sources'], [
    { file: 'items/gear', id: 'Grand Fern Bow', sources: [{ type: 'quest', name: 'Snail Hollow Trouble' }] },
    { file: 'items/gear', id: 'Moss Hat', sources: [{ type: 'merchant', name: 'Snail Hollow Shop' }, { type: 'lootChest' }] },
    { file: 'items/ingredients', id: 'Wet Leaf', sources: [{ type: 'gathering', name: 'Snail Hollow Tree' }] },
  ])
})

test('each task names its camp as our other files do', async (context) => {
  const { rows } = await update(await withPublished(context, published))
  assert.deepEqual(rows?.['lootrun-tasks']?.at(-1), {
    id: 'Snail Hollow 9 9,2,-3',
    name: 'Snail Hollow 9',
    camp: 'MHCamp1',
    type: 'loot',
    location: { x: 9, y: 2, z: -3 },
  })
  assert.deepEqual(rows?.['lootrun-tasks']?.filter(({ camp }) => camp === 'SCotlCamp1').map(({ name }) => name), ['Snail Hollow 50'])
})

test('an item is left out when Wynncraft says itself where it comes from', async (context) => {
  const also = { ...itemSources, 'Slug Spear': [{ type: 'quest' }], 'Slug Slime': [{ type: 'quest' }] }
  const { outcome, rows } = await update(await withPublished(context, published), { itemSources: also })
  assert.equal(outcome, 'written')
  assert.deepEqual(rows?.['item-sources']?.map(({ id }) => id), ['Grand Fern Bow', 'Moss Hat', 'Wet Leaf'])
})

test('an item or a camp that Wynncraft does not have waits, and is named', async (context) => {
  const root = await withPublished(context, published)
  const answer = await update(root, {
    itemSources: { ...itemSources, 'Snail Crown': [{ type: 'quest' }] },
    lootrunTasks: { ...lootrunTasks, snailRun: [task(60)] },
  })
  assert.equal(answer.outcome, 'waiting')
  assert.match(answer.text, /item-sources\.json points at .* Snail Crown$/m)
  assert.match(answer.text, /lootrun-tasks\.json points at .* snailRun$/m)
})

test('two items that Wynncraft leaves out are left out here too', async (context) => {
  const also = { ...itemSources, Inhibitor: [{ type: 'quest' }], 'Charm of the Corruption': [{ type: 'raid' }] }
  assert.equal((await update(await withPublished(context, published), { itemSources: also })).outcome, 'written')
})

test('a table that shrinks waits for a person', async (context) => {
  const root = await updated(context)
  const fewer = { ...lootrunTasks, moltenHeightsHike: lootrunTasks.moltenHeightsHike.slice(2) }
  const answer = await update(root, { lootrunTasks: fewer })
  assert.equal(answer.outcome, 'waiting')
  assert.match(answer.text, /lootrun-tasks\.json loses 2 of 21 rows/)
})

test('a sentence or a link in place of a name is never taken', async (context) => {
  const root = await updated(context)
  const sentence = 'Snail Hollow is a quiet place where slugs and snails have lived side by side for many years.'
  for (const name of [sentence, 'https://example.com/snail.png']) {
    await assert.rejects(update(root, { itemSources: { ...itemSources, 'Moss Hat': [{ type: 'quest', name }] } }))
    await assert.rejects(update(root, { lootrunTasks: { ...lootrunTasks, canyonOfTheLostExcursion: [{ ...task(50), name }] } }))
  }
})

const SITE = 'https://data.example.com'
async function publishedFiles(context: TestContext, root: string, corrections: object[] = []) {
  const target = await temporaryFolder(context)
  const list = join(target, 'list.json')
  await writeFile(list, JSON.stringify(corrections))
  const paths = await publish(root, target, SITE, [noncommercial], list)
  return Promise.all(paths.map(async (path) => ({ path, content: await readFile(join(target, path), 'utf8') })))
}
const saysTheLicence = (text: string) => {
  assert.match(text, /CC BY-NC-SA 4\.0/)
  assert.match(text, /https:\/\/creativecommons\.org\/licenses\/by-nc-sa\/4\.0\//)
  assert.match(text, /https:\/\/wynncraft\.wiki\.gg/)
  assert.match(text, /https:\/\/github\.com\/Wynntils\/Static-Storage/)
  assert.match(text, /changed/)
  assert.match(text, /credit.*no commercial use.*same licence/s)
}

test('nothing from these tables is in a file at another address', async (context) => {
  const files = await publishedFiles(context, await updated(context))
  const holders = files.filter(({ content }) => content.includes('Snail Hollow')).map(({ path }) => path)
  assert.equal(holders.length, 2)
  assert.deepEqual(holders.filter((path) => !path.startsWith('noncommercial/v1/')), [])
})

test('the licence, the credit and what they ask are wherever someone could find these tables', async (context) => {
  const files = await publishedFiles(context, await updated(context))
  const read = (path: string) => files.find((file) => file.path === path)?.content ?? ''
  const manifest = JSON.parse(read('noncommercial/v1/manifest.json'))
  assert.equal(manifest.license, 'CC-BY-NC-SA-4.0')
  assert.equal(JSON.parse(read('index.json')).datasets[0].license, 'CC-BY-NC-SA-4.0')
  saysTheLicence(manifest.notice)
  saysTheLicence(read('noncommercial/LICENSE.txt'))
  assert.match(read('noncommercial/LICENSE.txt'), /\/LICENSE-WYNNTILS\.txt/)
  saysTheLicence(read('types/noncommercial-v1.d.ts'))
  saysTheLicence(read('schemas/noncommercial/v1/item-sources.schema.json'))
  saysTheLicence(read('schemas/noncommercial/v1/lootrun-tasks.schema.json'))
  const { paths, info } = JSON.parse(read('openapi.json'))
  const ours = Object.entries<any>(paths).filter(([path]) => path.startsWith('/noncommercial/'))
  assert.equal(ours.length, 4)
  for (const [, { get }] of ours) saysTheLicence(get.description)
  saysTheLicence(info.description)
  assert.match(info.license.name, /noncommercial/)
  assert.match(read('LICENSE.txt'), /except.*noncommercial/s)
})

test('no other schema or type speaks of these tables', () => {
  const others = Object.entries(schemaFiles()).filter(([path]) => !path.includes('noncommercial'))
  assert.deepEqual(others.filter(([, content]) => /ItemSource|LootrunTask/.test(content)).map(([path]) => path), [])
})

test('a correction may not hold a value from these tables, because the list is MIT', async (context) => {
  const correction = {
    file: 'noncommercial/lootrun-tasks',
    id: 'Snail Hollow 9 9,2,-3',
    field: 'name',
    wynncraft: 'Snail Hollow 9',
    ours: 'Snail Hollow Nine',
    reason: 'It has another name',
    proof: 'Seen',
  }
  await assert.rejects(publishedFiles(context, await updated(context), [correction]), /corrections\.json is MIT/)
})

test('no other dataset can look these tables up', async (context) => {
  const root = await updated(context)
  const seen: unknown[] = []
  const curious = example({}, {
    build: async (_, lookup) => {
      seen.push(lookup('noncommercial/item-sources').length, lookup('map/camps').length)
      return { pebbles: [{ id: 'one', weight: 1, touches: [] }] }
    },
  })
  await generate(curious, { root, gameVersion: '1.2.3', source: source() })
  assert.deepEqual(seen, [0, 2])
  assert.equal((await readCurrent(root, noncommercial))?.rows['item-sources']?.length, 3)
})
