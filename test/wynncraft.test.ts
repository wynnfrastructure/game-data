import assert from 'node:assert/strict'
import { test } from 'node:test'
import { z } from 'zod'
import { brokenReferences, checkShape, unusualChanges } from '../src/checks.ts'
import { DATASETS, type Lookup, type Row } from '../src/datasets.ts'
import { ENDPOINTS, unknownFields, wynncraft, type Read } from '../src/wynncraft.ts'
import { temporaryFolder } from './example.ts'

const answers = (body: unknown, status = 200) => async () => Response.json(body as object, { status })
const pebble = { url: 'https://api.wynncraft.com/v3/pebbles', schema: z.array(z.object({ id: z.string() })) }

test('unknown fields are found at any depth and listed once', () => {
  const sent = [{ id: 'a', deep: { known: 1, extra: 2 } }, { id: 'b', deep: { known: 1, extra: 3 } }]
  assert.deepEqual(unknownFields(sent, [{ id: 'a', deep: { known: 1 } }, { id: 'b', deep: { known: 1 } }]), [
    '[].deep.extra',
  ])
})

test('an answer is asked for once, and kept answers are used again', async (context) => {
  const folder = await temporaryFolder(context)
  const fetching = context.mock.method(globalThis, 'fetch', answers([{ id: 'a', colour: 'red' }]))
  const first = wynncraft(folder)
  assert.deepEqual(await first.read(pebble), [{ id: 'a' }])
  await first.read(pebble)
  const second = wynncraft(folder)
  await second.read(pebble)
  assert.equal(fetching.mock.callCount(), 1)
  assert.deepEqual(second.newFields, ['/pebbles: [].colour'])
  assert.equal(second.fetchedAt(), first.fetchedAt())
})

test('nothing that identifies anyone is sent', async (context) => {
  const fetching = context.mock.method(globalThis, 'fetch', answers([]))
  await wynncraft().read(pebble)
  const [url, options] = fetching.mock.calls[0]?.arguments ?? []
  assert.equal(url, pebble.url)
  assert.deepEqual(Object.keys(options ?? {}), ['signal'])
})

test('an error page and another shape stop the run', async (context) => {
  context.mock.method(globalThis, 'fetch', answers({}, 404))
  await assert.rejects(wynncraft().read(pebble), /HTTP 404/)
  context.mock.method(globalThis, 'fetch', answers({ error: 'none' }))
  await assert.rejects(wynncraft().read(pebble), /changed its shape/)
})

test('a cut off answer stops the run without repeating any of it', async (context) => {
  context.mock.method(globalThis, 'fetch', async () => new Response('[{"id": "Moss Guild" oops'))
  await assert.rejects(wynncraft().read(pebble), ({ message }: Error) => {
    assert.match(message, /pebbles: the answer is not JSON/)
    assert.doesNotMatch(message, /Moss/)
    return true
  })
})

const icon = { format: 'skin', value: 'abc' }
const base = { emblem: 'square', icon, requirements: { level: 1 } }
const build = async (name: string, bodies: Map<unknown, unknown>, files: Record<string, object[]> = {}) => {
  const read: Read = async ({ url, schema }) =>
    schema.parse([...bodies].find(([endpoint]) => (endpoint as { url: string }).url === url)?.[1]) as never
  const dataset = DATASETS.find((one) => one.name === name)
  return dataset?.build(read, (file) => (files[file] ?? []) as never)
}

test('items are sorted into files, with every stat in one form', async () => {
  const sword = { ...base, internalName: 'Old Twig', displayName: 'Twig', type: 'weapon', subType: 'wand', tier: 'rare' }
  const rows = await build(
    'items',
    new Map<unknown, unknown>([
      [
        ENDPOINTS.items,
        [
          { ...sword, dropRestriction: 'never', identifications: { thorns: 3, damage: { min: 1, raw: 2, max: 3 } } },
          {
            ...base,
            internalName: 'Moss',
            displayName: 'Moss',
            type: 'ingredient',
            tier: 'TIER_1',
            requirements: { level: 4, skills: ['cooking', 'alchemism'] },
            itemOnlyIDs: {},
            consumableOnlyIDs: {},
            ingredientPositionModifiers: {},
            droppedBy: [
              { name: 'Slug', coords: [1, 2, 3, 4] },
              { name: 'Bug', coords: false },
              { name: 'Ant', coords: [[9, 9, 9, 1], [1, 1, 1, 1]] },
            ],
          },
        ],
      ],
      [ENDPOINTS.recipes, []],
      [ENDPOINTS.sets, {}],
    ]),
  )
  assert.equal(rows?.gear?.[0]?.id, 'Old Twig')
  assert.equal(rows?.gear?.[0]?.name, 'Twig')
  assert.deepEqual(rows?.gear?.[0]?.identifications, {
    damage: { min: 1, raw: 2, max: 3 },
    thorns: { min: 3, max: 3, raw: 3 },
  })
  assert.deepEqual(rows?.ingredients?.[0]?.skills, ['alchemism', 'cooking'])
  assert.deepEqual(rows?.ingredients?.[0]?.droppedBy, [
    { name: 'Ant', locations: [{ x: 1, y: 1, z: 1, radius: 1 }, { x: 9, y: 9, z: 9, radius: 1 }] },
    { name: 'Bug', locations: [] },
    { name: 'Slug', locations: [{ x: 1, y: 2, z: 3, radius: 4 }] },
  ])
})

test('a reward is found by its shown name with a tier and by its internal name without, and has its shown name', async () => {
  const reward = { type: 'ITEM', amount: 1, always: false }
  const rewards = [
    { ...reward, name: 'Twig', tier: 'FABLED' },
    { ...reward, name: 'Twig' },
    { ...reward, name: 'Stick', tier: 'MYTHIC' },
    { ...reward, name: 'Rusty Key' },
  ]
  const gear = [
    { id: 'Twig', name: 'Branch', tier: 'unique' },
    { id: 'Twig2', name: 'Twig', tier: 'fabled' },
    { id: 'Stick', name: 'Stick', tier: 'mythic' },
    { id: 'Masterwork Stick', name: 'Stick', tier: 'mythic' },
  ]
  const pool = { name: 'Camp', internalName: 'camp', type: 'CAMP', rewards }
  const rows = await build('loot', new Map([[ENDPOINTS.lootPools, [pool]]]), { 'items/gear': gear })
  const found = rows?.pools?.[0]?.rewards as { name: string; tier?: string; id?: string }[]
  assert.deepEqual(
    found.map(({ name, tier, id }) => [name, tier, id]),
    [
      ['Twig', 'FABLED', 'Twig2'],
      ['Stick', 'MYTHIC', 'Stick'],
      ['Rusty Key', undefined, undefined],
      ['Branch', undefined, 'Twig'],
    ],
  )
})

const lootOf = async (rewards: object[], gear: object[]) => {
  const pool = { name: 'Camp', internalName: 'camp', type: 'CAMP', rewards }
  const dataset = DATASETS.find(({ name }) => name === 'loot')
  assert.ok(dataset)
  const lookup: Lookup = (file) => (file === 'items/gear' ? gear : []) as Row[]
  const built = await build('loot', new Map([[ENDPOINTS.lootPools, [pool]]]), { 'items/gear': gear })
  return { dataset, rows: checkShape(dataset, built ?? {}).rows, lookup }
}
const reward = { type: 'ITEM', amount: 1, always: false }

test('a reward that points nowhere is noticed, unless Wynncraft never describes it', async () => {
  const rewards = [
    { ...reward, name: 'Warp', tier: 'FABLED' },
    { ...reward, name: 'Nonsense' },
    { ...reward, name: 'Tol Rune' },
    { ...reward, name: 'Blue Ward', type: 'WARD' },
    { ...reward, name: 'Blue Hat', type: 'HAT' },
  ]
  const { dataset, ...after } = await lootOf(rewards, [{ id: 'Warp', name: 'Warp', tier: 'mythic' }])
  const [problem] = brokenReferences(dataset, after)
  assert.match(problem ?? '', /exist: camp -> HAT Blue Hat \(no tier\), camp -> ITEM Warp \(FABLED\), camp -> ITEM Nonsense \(no tier\)$/)
})

test('loot that loses its item is noticed, although the item is already gone', async () => {
  const rewards = [{ ...reward, name: 'Warp', tier: 'MYTHIC' }]
  const before = await lootOf(rewards, [{ id: 'Warp', name: 'Warp', tier: 'mythic' }])
  const after = await lootOf(rewards, [])
  assert.match(brokenReferences(after.dataset, after, { ...before, lookup: after.lookup }).join(), /Warp \(MYTHIC\)/)
})

test('loot pools that lose half of their rewards wait', async () => {
  const all = Array.from({ length: 24 }, (_, index) => ({ ...reward, name: `${index} Rune` }))
  const { dataset, rows } = await lootOf(all, [])
  const shrinkTo = async (count: number) => {
    const after = await lootOf(all.slice(0, count), [])
    return unusualChanges(dataset, rows, after.rows, { pools: { added: [], removed: [], changed: { camp: {} } } })
  }
  assert.deepEqual(await shrinkTo(13), [])
  assert.match((await shrinkTo(12)).join(), /rewards in camp \(24 before, 12 now\)/)
  assert.match((await shrinkTo(0)).join(), /rewards in camp \(24 before, 0 now\)/)
})

test('a marker without a place is refused', () => {
  const marker = { name: 'Shop', icon: 'shop.png', x: '1', y: '-2', z: 3 }
  assert.deepEqual(ENDPOINTS.markers.schema.parse([marker]), [{ ...marker, x: 1, y: -2 }])
  for (const x of [null, '', ' ']) assert.equal(ENDPOINTS.markers.schema.safeParse([{ ...marker, x }]).success, false)
})
