import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Row } from '../src/datasets.ts'
import { ENDPOINTS, type Endpoint } from '../src/wynncraft.ts'
import { generateFrom, temporaryFolder, withPublished } from './example.ts'

type Reward = { name: string; code?: string }
const shown = (rewards: Reward[]) => rewards.map(({ name, code }) => (code ? [name, code] : [name]))

const reward = { type: 'ITEM', amount: 1, always: false }
const loot = (rewards: object[]): [Endpoint, unknown][] => [
  [
    ENDPOINTS.lootPools,
    [{ name: 'Raid', internalName: 'raid', type: 'RAID', rewards: rewards.map((one) => ({ ...reward, ...one })) }],
  ],
]
const lootRewards = (rows?: Record<string, Row[]>) => rows?.pools?.[0]?.rewards as Reward[]

test('a reward that Wynncraft sends as a code has the name that the game shows', async (context) => {
  const root = await temporaryFolder(context)
  const { outcome, rows } = await generateFrom(
    root,
    'loot',
    loot([
      { name: 'AIR 4' },
      { name: 'CORKIAN AMPLIFIER 3' },
      { name: 'CORKIAN INSULATOR' },
      { name: 'FRUMA IngredientBag3', type: 'INGREDIENT' },
      { name: 'FRUMA RiftModeTrinket' },
      { name: 'GROOT IngredientBag1', type: 'INGREDIENT' },
      { name: 'MOUNT_FOOD goldenBlend' },
      { name: 'MOUNT_FOOD heartyKibble' },
      { name: 'MOUNT_FOOD heartyKibble2' },
    ]),
  )
  assert.equal(outcome, 'written')
  assert.deepEqual(new Set(shown(lootRewards(rows))), new Set([
    ['Air Powder IV', 'AIR 4'],
    ['Corkian Amplifier III', 'CORKIAN AMPLIFIER 3'],
    ['Corkian Insulator', 'CORKIAN INSULATOR'],
    ['Stuffed Crafter Bag', 'FRUMA IngredientBag3'],
    ['Frightful Fragment', 'FRUMA RiftModeTrinket'],
    ['Varied Crafter Bag', 'GROOT IngredientBag1'],
    ['Golden Blend', 'MOUNT_FOOD goldenBlend'],
    ['Hearty Kibble', 'MOUNT_FOOD heartyKibble'],
    ['Hearty Kibble II', 'MOUNT_FOOD heartyKibble2'],
  ]))
})

test('a reward loses its colour codes, and one that has a name gets no code', async (context) => {
  const root = await temporaryFolder(context)
  const { outcome, rows } = await generateFrom(
    root,
    'loot',
    loot([
      { name: '§4Broken Ice Barrows Key' },
      { name: '§#82eff4ffAbility Shard' },
      { name: 'Blue Ward', type: 'WARD' },
      { name: 'Emerald Block', type: 'CURRENCY' },
      { name: 'Tol Rune' },
    ]),
  )
  assert.equal(outcome, 'written')
  assert.deepEqual(shown(lootRewards(rows)).flat().sort(), [
    'Ability Shard', 'Blue Ward', 'Broken Ice Barrows Key', 'Emerald Block', 'Tol Rune',
  ])
})

test('gear that Wynncraft sends as a currency points at the gear, and real currency points nowhere', async (context) => {
  const gear = [{ id: 'Emerald Spoon', name: 'Emerald Spoon', tier: 'unique' }]
  const root = await withPublished(context, { 'items/gear': gear })
  const { outcome, rows } = await generateFrom(
    root,
    'loot',
    loot([
      { name: 'Emerald Block', type: 'CURRENCY' },
      { name: 'Emerald Spoon', type: 'CURRENCY', tier: 'UNIQUE' },
    ]),
  )
  assert.equal(outcome, 'written')
  assert.deepEqual(rows?.pools?.[0]?.rewards, [
    { ...reward, type: 'CURRENCY', name: 'Emerald Spoon', tier: 'UNIQUE', file: 'items/gear', id: 'Emerald Spoon' },
    { ...reward, type: 'CURRENCY', name: 'Emerald Block' },
  ])
})

test('a code that nobody can read yet waits, and is never shown as a name', async (context) => {
  const root = await temporaryFolder(context)
  const codes = [
    { name: 'AIR 9' },
    { name: 'CORKIAN AMPLIFIER 12' },
    { name: 'GROOT IngredientBag7', type: 'INGREDIENT' },
    { name: 'MOUNT_FOOD new_food' },
    { name: 'NEW_THING shinyKey' },
    { name: 'blueWard', type: 'WARD' },
  ]
  for (const code of codes) {
    const { outcome, text } = await generateFrom(root, 'loot', loot([code]))
    assert.equal(outcome, 'waiting', code.name)
    assert.ok(text.includes(`${code.name} (no tier)`), text)
  }
  const { rows } = await generateFrom(root, 'loot', loot(codes), true)
  assert.deepEqual(new Set(shown(lootRewards(rows))), new Set(codes.map(({ name }) => ['Unknown reward', name])))
})

const activity = {
  name: 'Invented', internalName: 'invented', lore: null, difficulty: null, level: null, length: null, requirements: null,
}
const place = { x: 1, y: 2, z: 3 }
const map = (items: { name: string; tier: string | null }[]): [Endpoint, unknown][] => {
  const chests = [{ amount: { min: 1, max: 1 }, items: items.map((item) => ({ ...item, type: 'ITEM', amount: 1 })) }]
  const trial = {
    ...activity,
    type: 'TIME_TRIAL',
    subtitle: null,
    lore: [],
    region: null,
    location: null,
    mounts: [],
    timeLimit: null,
    checkpoints: 1,
    medals: [{ name: 'A', requiredTime: null, experience: 1, emeralds: { min: 1, max: 1 }, chests }],
    rewards: { daily: { experience: 1, emeralds: { min: 1, max: 1 }, traits: [] }, content: [] },
  }
  return [
    [ENDPOINTS.markers, [{ ...place, name: 'Shop', icon: 'shop.png' }]],
    [ENDPOINTS.gatheringNodes, [{ ...place, angle: 0, type: 'NODE', resource: 'COPPER', level: 1 }]],
    [ENDPOINTS.worldEvents, [{ ...activity, rewardPerLevel: null, location: [], schedule: null }]],
    [ENDPOINTS.timeTrials, [trial]],
    [ENDPOINTS.camps, [{ ...activity, type: 'CAMP', location: null, rewards: [] }]],
    [ENDPOINTS.raids, [{ ...activity, type: 'RAID', location: null, rewards: [] }]],
    [
      ENDPOINTS.territories,
      [
        {
          name: 'Field',
          location: { start: [0, 0], end: [1, 1] },
          resources: [{ type: 'EMERALD', generation: 9000, baseGeneration: 9000 }],
          links: [],
        },
      ],
    ],
  ]
}
const trialItems = (rows?: Record<string, Row[]>) =>
  (rows?.['time-trials']?.[0]?.medals as { chests: { items: Reward[] }[] }[])[0]?.chests[0]?.items ?? []

test('items in the chests of time trials are readable too', async (context) => {
  const root = await temporaryFolder(context)
  const { outcome, rows } = await generateFrom(
    root,
    'map',
    map([
      { name: 'MOUNT_FOOD heartyKibble3', tier: null },
      { name: 'VOID MissingCoinage', tier: null },
      { name: '§fGloomy Rose', tier: null },
      { name: 'StoneWall', tier: 'UNIQUE' },
    ]),
  )
  assert.equal(outcome, 'written')
  assert.deepEqual(shown(trialItems(rows)), [
    ['Hearty Kibble III', 'MOUNT_FOOD heartyKibble3'],
    ['Missing Coinage', 'VOID MissingCoinage'],
    ['Gloomy Rose'],
    ['StoneWall'],
  ])
})

test('an unreadable code in the chests of a time trial waits', async (context) => {
  const root = await temporaryFolder(context)
  const { outcome, text } = await generateFrom(root, 'map', map([{ name: 'NEW_THING one', tier: null }]))
  assert.equal(outcome, 'waiting')
  assert.match(text, /invented -> ITEM NEW_THING one/)
})
