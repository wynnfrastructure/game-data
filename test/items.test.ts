import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { DATASETS } from '../src/datasets.ts'
import { generate } from '../src/generate.ts'
import { publish } from '../src/publish-to.ts'
import type { Correction } from '../src/schemas.ts'
import { readCurrent } from '../src/versions.ts'
import { ENDPOINTS, type Endpoint, type Source } from '../src/wynncraft.ts'
import type { AttackSpeed, Bonus, Gear } from '../types/items-v1.d.ts'
import { source, temporaryFolder } from './example.ts'

const icon = { format: 'skin', value: 'abc' }
const listed = (name: string) => ({
  internalName: name,
  displayName: name,
  emblem: 'square',
  icon,
  requirements: { level: 1 },
  dropRestriction: 'normal',
  tier: 'rare',
})
const helmet = (name: string, more: object = {}) => ({ ...listed(name), type: 'armour', subType: 'helmet', ...more })
const tome = (name: string, more: object = {}) => ({
  ...listed(name),
  type: 'tome',
  subType: 'guild_tome',
  identifications: {},
  ...more,
})
const ingredient = (name: string, droppedBy: object[] = []) => ({
  ...listed(name),
  type: 'ingredient',
  requirements: { level: 1, skills: [] },
  itemOnlyIDs: {},
  consumableOnlyIDs: {},
  ingredientPositionModifiers: {},
  droppedBy,
})
const tool = (name: string, more: object = {}) => ({
  ...listed(name),
  type: 'tool',
  subType: 'axe',
  gatheringSpeed: 1,
  durability: 1,
  identified: true,
  ...more,
})
const charm = (name: string, more: object = {}) => ({ ...listed(name), type: 'charm', base: {}, ...more })
const material = (name: string) => ({
  ...listed(name),
  type: 'material',
  subType: 'woodcutting',
  chances: {},
  lore: '',
})
const range = { minimum: 1, maximum: 2 }
const recipe = {
  internalName: 'Boots-1-3',
  type: 'boots',
  skill: 'tailoring',
  level: range,
  materials: [],
  healthOrDamage: range,
  xp: 1,
  sprites: {},
}
const activity = (name: string, requirements: object[] = []) => ({
  name,
  internalName: name,
  lore: null,
  difficulty: null,
  level: null,
  length: null,
  requirements,
})
const place = { type: 'X', location: null, rewards: [] }

const set = (internalName: string, more: object = {}) => ({ internalName, parts: [], bonuses: {}, ...more })
const withMajorId = { 2: { major: ['HASTE'], minor: {} } }

interface MadeUp {
  items?: { type: string }[]
  sets?: Record<string, object>
  camps?: object[]
  markers?: object[]
  nodes?: object[]
}

/** What a test leaves out gets one plain row, because an empty file is refused. */
function answers({ items = [], sets, camps, markers, nodes }: MadeUp): Map<string, unknown> {
  const plain = [
    helmet('Some Hat'),
    tome('Some Tome'),
    ingredient('Some Leaf'),
    tool('Some Axe'),
    charm('Some Charm'),
    material('Some Log'),
  ]
  const all = [...items, ...plain.filter(({ type }) => !items.some((item) => item.type === type))]
  const bodies: [Endpoint, unknown][] = [
    [ENDPOINTS.items, all],
    [ENDPOINTS.recipes, [recipe]],
    [ENDPOINTS.sets, sets ?? { Some: set('some', { bonuses: withMajorId }) }],
    [ENDPOINTS.markers, markers ?? [{ name: 'Shop', icon: 'shop.png', x: 1, y: 1, z: 1 }]],
    [ENDPOINTS.gatheringNodes, nodes ?? [{ resource: 'OAK', type: 'NODE', level: 1, x: 1, y: 1, z: 1, angle: 0 }]],
    [ENDPOINTS.worldEvents, [{ ...activity('Event'), rewardPerLevel: null, location: [], schedule: null }]],
    [
      ENDPOINTS.timeTrials,
      [
        {
          ...activity('Trial'),
          ...place,
          lore: [],
          subtitle: null,
          region: null,
          mounts: [],
          timeLimit: null,
          checkpoints: 1,
          medals: [],
          rewards: { daily: { experience: 1, emeralds: { min: 1, max: 1 }, traits: [] }, content: [] },
        },
      ],
    ],
    [ENDPOINTS.camps, camps ?? [{ ...activity('Camp'), ...place }]],
    [ENDPOINTS.raids, [{ ...activity('Raid'), ...place }]],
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
  return new Map(bodies.map(([{ url }, body]) => [url, body]))
}

interface When {
  accept?: boolean
  corrections?: Correction[]
  gameVersion?: string
  fetchedAt?: string
}

async function run(root: string, name: string, madeUp: MadeUp, { accept = false, corrections, gameVersion = '1.2.3', fetchedAt }: When = {}) {
  const dataset = DATASETS.find((one) => one.name === name)
  assert.ok(dataset)
  const bodies = answers(madeUp)
  const read: Source['read'] = async ({ url, schema }) => schema.parse(bodies.get(url)) as never
  const result = await generate(dataset, { root, accept, corrections, gameVersion, source: { ...source([], fetchedAt), read } })
  const current = (await readCurrent(root, dataset))?.manifest.current ?? ''
  const file = async (path: string) =>
    JSON.parse(await readFile(join(root, name, dataset.version, current, `${path}.json`), 'utf8'))
  return { ...result, file }
}

async function written(context: TestContext, madeUp: MadeUp, name = 'items') {
  const { outcome, text, file } = await run(await temporaryFolder(context), name, madeUp)
  assert.equal(outcome, 'written', text)
  return file
}

test('a set has its internal name as ID, and gear points at that', async (context) => {
  const file = await written(context, {
    items: [helmet('Relic Cap', { sets: ['fire Relic'] })],
    sets: { 'fire Relic': set('fire relic', { parts: ['Relic Cap'], bonuses: withMajorId }) },
  })
  const bonuses = { 2: { majorIds: ['HASTE'], identifications: {} } }
  assert.deepEqual(await file('sets'), [{ id: 'fire relic', name: 'fire Relic', parts: ['Relic Cap'], bonuses }])
  assert.deepEqual((await file('gear'))[0].sets, ['fire relic'])
})

test('gear in a set that Wynncraft does not list waits', async (context) => {
  const items = [helmet('Relic Cap', { sets: ['Lost'] })]
  const { outcome, text } = await run(await temporaryFolder(context), 'items', { items })
  assert.equal(outcome, 'waiting')
  assert.match(text, /Relic Cap -> items\/sets Lost/)
})

test('a major ID has the same ID on gear and on sets', async (context) => {
  const file = await written(context, {
    items: [helmet('Ghost Cap', { majorIds: { 'Phantom Slip': 'Walk through walls', "Saint's Self-aid": 'Heal' } })],
    sets: { Ghost: set('ghost', { bonuses: { 2: { major: ['PHANTOM_SLIP', 'SAINTS_SELF_AID'], minor: {} } } }) },
  })
  assert.deepEqual((await file('gear'))[0].majorIds, {
    PHANTOM_SLIP: { name: 'Phantom Slip', description: [{ text: 'Walk through walls' }] },
    SAINTS_SELF_AID: { name: "Saint's Self-aid", description: [{ text: 'Heal' }] },
  })
  assert.deepEqual((await file('sets'))[0].bonuses['2'].majorIds, ['PHANTOM_SLIP', 'SAINTS_SELF_AID'])
})

test('each major ID on gear or on sets is one row, with the name and text that gear gives it', async (context) => {
  const haste = { Haste: "<span style='color: #55ffff'>Haste:</span> Run faster" }
  const file = await written(context, {
    items: [
      helmet('B', { majorIds: haste }),
      helmet('A', { majorIds: { ...haste, "Saint's Self-aid": 'Heal' } }),
      helmet('Bare'),
    ],
    sets: {
      One: set('one', { bonuses: { 2: { major: ['HASTE', 'CYCLONICSMITE'], minor: {} } } }),
      Two: set('two', { bonuses: { 2: { major: ['CYCLONICSMITE'], minor: {} }, 3: { major: [], minor: {} } } }),
    },
  })
  assert.deepEqual(await file('major-ids'), [
    { id: 'CYCLONICSMITE' },
    { id: 'HASTE', name: 'Haste', description: [{ text: 'Haste:', color: '#55ffff' }, { text: ' Run faster' }] },
    { id: 'SAINTS_SELF_AID', name: "Saint's Self-aid", description: [{ text: 'Heal' }] },
  ])
})

test('gear that gives the same major ID another name or text makes the update wait', async (context) => {
  const items = [
    helmet('A', { majorIds: { Haste: 'Run faster', Magnet: 'Pull' } }),
    helmet('B', { majorIds: { Haste: 'Run much faster', Magnet: 'Pull' } }),
    helmet('C', { majorIds: { 'Self Aid': 'Heal' } }),
    helmet('D', { majorIds: { 'Self-aid': 'Heal' } }),
  ]
  const { outcome, text } = await run(await temporaryFolder(context), 'items', { items })
  assert.equal(outcome, 'waiting')
  assert.match(text, /gear\.json gives more than one name or text for these major IDs: HASTE, SELF_AID\n/)

  const accepted = async (madeUp: MadeUp) =>
    (await run(await temporaryFolder(context), 'items', madeUp, { accept: true })).file('major-ids')
  assert.deepEqual(await accepted({ items }), await accepted({ items: items.toReversed() }))
})

test('a corrected text of a major ID is in major-ids.json too', async (context) => {
  const items = [helmet('Fast Hat', { majorIds: { Haste: 'Run slower' } })]
  const correction: Correction = {
    file: 'items/gear',
    id: 'Fast Hat',
    field: 'majorIds.HASTE.description',
    wynncraft: [{ text: 'Run slower' }],
    ours: [{ text: 'Run faster' }],
    reason: 'It makes you faster',
    proof: 'Invented',
  }
  const { file } = await run(await temporaryFolder(context), 'items', { items }, { corrections: [correction] })
  assert.deepEqual((await file('gear'))[0].majorIds.HASTE.description, correction.ours)
  assert.deepEqual(await file('major-ids'), [{ id: 'HASTE', name: 'Haste', description: correction.ours }])
})

test('an earlier name is one that we showed, not one that we corrected', async (context) => {
  const root = await temporaryFolder(context)
  const correction = { file: 'items/gear', id: 'Hat', field: 'name', reason: 'A typing mistake', proof: 'Invented' }
  const show = (displayName: string, gameVersion: string, corrections: Correction[] = []) =>
    run(root, 'items', { items: [helmet('Hat', { displayName })] }, { gameVersion, corrections, accept: true })
  await show('Fine Hat', '1.0')
  const { file } = await show('Fnie Hat', '1.1', [{ ...correction, wynncraft: 'Fnie Hat', ours: 'Fine Hat' }])
  const [hat] = await file('gear')
  assert.equal(hat.name, 'Fine Hat')
  assert.deepEqual(hat.earlierNames, [])
})

test('a quest is written in one way on gear, in drops and in requirements', async (context) => {
  const items = [
    helmet('A', { requirements: { level: 1, quest: "Aldorei's Secret Part II" } }),
    helmet('B', { dropMeta: { type: 'quest', name: 'Aldorei^s Secret Part II֎' } }),
  ]
  const requirements = [
    { type: 'QUEST', value: 'Aldorei^s Secret Part II֎' },
    { type: 'COMBAT_LEVEL', value: 20 },
  ]
  const [a, b] = await (await written(context, { items }))('gear')
  const camps = await (await written(context, { camps: [{ ...activity('Camp', requirements), ...place }] }, 'map'))('camps')
  assert.equal(a.quest, "Aldorei's Secret Part II")
  assert.equal(b.dropSource.name, "Aldorei's Secret Part II")
  assert.deepEqual(camps[0].requirements, [
    { type: 'QUEST', value: a.quest },
    { type: 'COMBAT_LEVEL', value: 20 },
  ])
})

test('a drop place that does not exist is left out, and a real one stays', async (context) => {
  const file = await written(context, {
    items: [
      tome('Fake', { dropMeta: { type: 'guild', name: 'Guild Rewards', coordinates: [99999, 99999, 99999] } }),
      tome('Real', { dropMeta: { type: 'raid', name: 'Raid', coordinates: [1, 2, 3] } }),
    ],
  })
  const [fake, real] = await file('tomes')
  assert.deepEqual(fake.dropSource, { types: ['guild'], name: 'Guild Rewards' })
  assert.deepEqual(real.dropSource.location, { x: 1, y: 2, z: 3 })
})

test('an enemy is there once, with a clean name and all its places', async (context) => {
  const file = await written(context, {
    items: [
      ingredient('Slime', [
        { name: '§eYahya`s Slug', coords: null },
        { name: "Yahya's Slug", coords: [3, 3, 3, 1] },
        { name: "Yahya's Slug", coords: [2, 2, 2, 1] },
        { name: "Yahya's Slug ", coords: [[1, 1, 1, 1], [2, 2, 2, 1]] },
        { name: '§Fool Eater', coords: false },
      ]),
    ],
  })
  assert.deepEqual((await file('ingredients'))[0].droppedBy, [
    { name: 'Fool Eater', locations: [] },
    { name: "Yahya's Slug", locations: [1, 2, 3].map((at) => ({ x: at, y: at, z: at, radius: 1 })) },
  ])
})

test('identified is true when nothing varies', async (context) => {
  const varies = { thorns: { min: 1, raw: 2, max: 3 } }
  const file = await written(context, {
    items: [
      helmet('Bare'),
      helmet('Fixed', { identifications: { thorns: 3 } }),
      helmet('Rolled', { identifications: { poison: 3, ...varies } }),
      helmet('Sold identified', { identifications: varies, identified: true }),
    ],
  })
  assert.deepEqual(
    (await file('gear')).map(({ id, identified }: { id: string; identified: boolean }) => [id, identified]),
    [['Bare', true], ['Fixed', true], ['Rolled', false], ['Sold identified', true]],
  )
})

test('a restriction of "none" is left out of every file', async (context) => {
  const restriction = 'none'
  const file = await written(context, {
    items: [
      helmet('Free', { restriction }),
      helmet('Bound', { restriction: 'untradable' }),
      tool('Axe', { restriction }),
      tome('Tome', { restriction }),
      charm('Charm', { restriction }),
    ],
  })
  const [bound, free] = await file('gear')
  assert.equal(bound.restriction, 'untradable')
  for (const row of [free, ...(await file('tools')), ...(await file('tomes')), ...(await file('charms'))])
    assert.ok(!('restriction' in row), row.id)
})

test('an old copy of a tome points at the tome that has its name now', async (context) => {
  const now = "Fighter's Tome"
  const file = await written(context, {
    items: [
      tome(now),
      tome('Earthbound Tome', { displayName: `${now}֎` }),
      tome('Warding Tome', { displayName: `${now}֎֎` }),
      tome('Guild Tome', { displayName: now }),
      tome('Greedy Tome', { displayName: 'Pulsing Tome' }),
      tome('Renamed', { displayName: 'Greedy Tome' }),
    ],
  })
  const marks = (await file('tomes')).map(({ id, oldCopyOf }: { id: string; oldCopyOf?: string }) => [id, oldCopyOf])
  assert.deepEqual(Object.fromEntries(marks), {
    [now]: undefined,
    'Earthbound Tome': now,
    'Warding Tome': now,
    'Guild Tome': now,
    'Greedy Tome': undefined,
    Renamed: undefined,
  })
})

test('a mythic that Wynncraft calls "Masterwork" has its "Ascended" name as well', async (context) => {
  const mythic = { displayName: 'Warp', tier: 'mythic' }
  const file = await written(context, {
    items: [
      helmet('Masterwork Maple Bow', { tier: 'normal' }),
      helmet('Masterwork Warp', mythic),
      helmet('Warp', mythic),
      helmet('Masterwork Az', { displayName: 'Ascended Az', tier: 'mythic' }),
    ],
  })
  assert.deepEqual(
    (await file('gear')).map(({ id, name, otherName }: Gear) => [id, name, otherName]),
    [
      ['Masterwork Az', 'Ascended Az', undefined],
      ['Masterwork Maple Bow', 'Masterwork Maple Bow', undefined],
      ['Masterwork Warp', 'Warp', 'Ascended Warp'],
      ['Warp', 'Warp', undefined],
    ],
  )
})

/** Updates the items several times, each time with the next game version: 1.0, 1.1 and so on. */
async function updates(context: TestContext) {
  const root = await temporaryFolder(context)
  const manifest = join(root, 'items/v1/manifest.json')
  let count = 0
  return {
    async update(items: { type: string }[]) {
      const when = { gameVersion: `1.${count}`, fetchedAt: new Date(Date.UTC(2026, 0, 1, count)).toISOString() }
      count++
      return run(root, 'items', { items }, { accept: true, ...when })
    },
    readManifest: () => readFile(manifest, 'utf8'),
    goBackTo: (older: string) => writeFile(manifest, older),
  }
}
const shownAs = (name: string, more: object = {}) => helmet('Hat', { displayName: name, ...more })
const namesIn = async ({ file }: { file: (path: string) => Promise<any> }, path = 'gear') =>
  (await file(path)).map(({ name, earlierNames }: Gear) => [name, ...earlierNames.map((one) => `${one.name} until ${one.until}`)])

test('an item keeps the names it had, with the game version until which each was used', async (context) => {
  const { update } = await updates(context)
  assert.deepEqual(await namesIn(await update([shownAs('Cap')])), [['Cap']])
  assert.deepEqual(await namesIn(await update([shownAs('Hood')])), [['Hood', 'Cap until 1.1']])
  assert.equal((await update([shownAs('Hood')])).outcome, 'unchanged')
  assert.deepEqual(await namesIn(await update([shownAs('Crown')])), [['Crown', 'Cap until 1.1', 'Hood until 1.3']])
})

test('a name that changes back is not an earlier name, and no name is there twice', async (context) => {
  const { update } = await updates(context)
  const seen = []
  for (const name of ['Cap', 'Hood', 'Cap', 'Hood', 'Crown']) seen.push(...(await namesIn(await update([shownAs(name)]))))
  assert.deepEqual(seen, [
    ['Cap'],
    ['Hood', 'Cap until 1.1'],
    ['Cap', 'Hood until 1.2'],
    ['Hood', 'Cap until 1.3'],
    ['Crown', 'Cap until 1.3', 'Hood until 1.4'],
  ])
})

test('a name that moves to another item is an earlier name of the first one only', async (context) => {
  const { update } = await updates(context)
  const [paradox, dance] = ['Paradox', 'Dragon Dance']
  await update([helmet('One For All'), helmet(paradox)])
  const moved = await update([helmet('One For All', { displayName: paradox }), helmet(paradox, { displayName: dance })])
  assert.deepEqual(await namesIn(moved), [[paradox, 'One For All until 1.1'], [dance, 'Paradox until 1.1']])
})

test('names are kept for every kind of item, and the mark at their end does not count', async (context) => {
  const { update } = await updates(context)
  const kinds = { gear: helmet, tools: tool, ingredients: ingredient, materials: material, tomes: tome, charms: charm }
  const all = (displayName: string) => Object.values(kinds).map((kind) => ({ ...kind('One'), displayName }))
  await update(all('Old'))
  await update(all('Old֎'))
  const last = await update(all('New֎'))
  for (const file of Object.keys(kinds)) assert.deepEqual(await namesIn(last, file), [['New֎', 'Old until 1.2']], file)
})

test('going back to an older version loses no earlier names', async (context) => {
  const { update, readManifest, goBackTo } = await updates(context)
  await update([shownAs('Cap')])
  const first = await readManifest()
  await update([shownAs('Hood')])
  await update([shownAs('Crown')])
  await goBackTo(first)
  assert.deepEqual(await namesIn(await update([shownAs('Crown')])), [['Crown', 'Cap until 1.1', 'Hood until 1.2']])
  await goBackTo(first)
  assert.deepEqual(await namesIn(await update([shownAs('Cap')])), [['Cap', 'Hood until 1.2', 'Crown until 1.4']])
  await goBackTo(first)
  const names = [['Helm', 'Hood until 1.2', 'Crown until 1.4', 'Cap until 1.5']]
  assert.deepEqual(await namesIn(await update([shownAs('Helm')])), names)
  assert.equal((await update([shownAs('Helm')])).outcome, 'unchanged')
})

test('an item that was gone for a while still has its earlier names', async (context) => {
  const { update } = await updates(context)
  await update([shownAs('Cap')])
  await update([shownAs('Hood')])
  await update([helmet('Other')])
  assert.deepEqual(await namesIn(await update([shownAs('Crown')])), [['Crown', 'Cap until 1.1', 'Hood until 1.3']])
})

const shop = (name: string, x: number) => ({ name, icon: 'shop.png', x, y: 2, z: -3 })
const oak = { resource: 'OAK', type: 'NODE', level: 1, x: 1, y: 2, z: -3, angle: 0 }
const [SHOP, OAK] = ['Shop shop.png 1,2,-3', 'OAK NODE 1,2,-3']
const wrongPlace = (more: Partial<Correction>): Correction => ({
  file: 'map/markers', id: SHOP, field: 'x', wynncraft: 1, ours: 10, reason: 'It is not there', proof: 'Invented', ...more,
})

test('every field of a marker and a gathering node can be corrected, and their IDs stay', async (context) => {
  const root = await temporaryFolder(context)
  const madeUp = { markers: [shop('Shop', 1), shop('Shop', 5)], nodes: [oak] }
  const corrections = [
    wrongPlace({}),
    wrongPlace({ field: 'name', wynncraft: 'Shop', ours: 'Bank' }),
    wrongPlace({ file: 'map/gathering-nodes', id: OAK, field: 'y', wynncraft: 2, ours: 20 }),
  ]
  const list = join(await temporaryFolder(context), 'corrections.json')
  await writeFile(list, JSON.stringify(corrections))
  const publishMap = async () =>
    publish(root, await temporaryFolder(context), 'https://data.example.com', DATASETS.filter(({ name }) => name === 'map'), list)

  assert.equal((await run(root, 'map', madeUp)).outcome, 'written')
  await publishMap()
  const { file } = await run(root, 'map', madeUp, { corrections, accept: true })
  await publishMap()
  assert.deepEqual(await file('markers'), [
    { id: SHOP, ...shop('Bank', 10) },
    { id: 'Shop shop.png 5,2,-3', ...shop('Shop', 5) },
  ])
  assert.deepEqual(await file('gathering-nodes'), [{ id: OAK, ...oak, y: 20 }])
  assert.equal((await run(root, 'map', madeUp, { corrections })).outcome, 'unchanged')
})

test('a correction of a marker that moved waits, also when another one is at its place now', async (context) => {
  const markers = [shop('Shop', 7), shop('Bank', 1)]
  const { outcome, text } = await run(await temporaryFolder(context), 'map', { markers }, { corrections: [wrongPlace({})] })
  assert.equal(outcome, 'waiting')
  assert.match(text, /The correction of the x of "Shop shop\.png 1,2,-3" .* the row is gone/)
})

test('two gathering nodes with one ID are never taken in, so a correction cannot hit the wrong one', async (context) => {
  const root = await temporaryFolder(context)
  const corrections = [wrongPlace({ file: 'map/gathering-nodes', id: OAK, field: 'level', wynncraft: 1, ours: 5 })]
  await run(root, 'map', { nodes: [oak] }, { corrections })
  const { outcome, text, file } = await run(root, 'map', { nodes: [oak, { ...oak, level: 9 }] }, { corrections, accept: true })
  assert.equal(outcome, 'blocked')
  assert.match(text, /same ID twice: OAK NODE 1,2,-3/)
  assert.deepEqual(await file('gathering-nodes'), [{ id: OAK, ...oak, level: 5 }])
})

const bonusesOf = async (context: TestContext): Promise<Bonus[]> => (await written(context, {}))('bonuses')

test('a bonus has the label and unit of the game, and its number in Wynntils', async (context) => {
  const bonuses = new Map((await bonusesOf(context)).map(({ order, ...bonus }) => [bonus.id, bonus]))
  const higher = { lowerIsBetter: false }
  assert.deepEqual(
    ['healthRegen', 'healthRegenRaw', 'manaRegen', 'rawAttackSpeed', 'gatherXpBonus'].map((id) => bonuses.get(id)),
    [
      { id: 'healthRegen', label: 'Health Regen', unit: '%', ...higher, wynntilsNumber: 24 },
      { id: 'healthRegenRaw', label: 'Health Regen', ...higher, wynntilsNumber: 25 },
      { id: 'manaRegen', label: 'Mana Regen', unit: '/5s', ...higher, wynntilsNumber: 34 },
      { id: 'rawAttackSpeed', label: 'Attack Speed', unit: ' tier', ...higher, wynntilsNumber: 45 },
      { id: 'gatherXpBonus', label: 'Gathering Experience', unit: '%', ...higher, wynntilsNumber: 22 },
    ],
  )
})

test('bonuses have the order of the lines on Warp in the game', async (context) => {
  const warp = [
    'rawAgility',
    'reflection',
    'exploding',
    'manaRegen',
    'healthRegen',
    'healthRegenRaw',
    'healingEfficiency',
    'airDamage',
    'walkSpeed',
    'raw2ndSpellCost',
  ]
  const bonuses = (await bonusesOf(context)).sort((a, b) => a.order - b.order)
  assert.deepEqual(bonuses.map(({ id }) => id).filter((id) => warp.includes(id)), warp)
  assert.deepEqual(bonuses.map(({ order }) => order), bonuses.map((_, index) => index + 1))
})

test('lower is better for spell costs and for damage taken from mobs', async (context) => {
  const spells = ['1st', '2nd', '3rd', '4th'].flatMap((spell) => [`${spell}SpellCost`, `raw${spell}SpellCost`])
  assert.deepEqual(
    (await bonusesOf(context)).flatMap(({ id, lowerIsBetter }) => (lowerIsBetter ? [id] : [])),
    [...spells, 'damageFromMobs'].sort(),
  )
})

const wearing = (name: string, id: string, min: number, raw: number, max: number) =>
  helmet(name, { identifications: { [id]: { min, raw, max } } })

test('a bonus that on most gear runs the other way than the table says makes the update wait', async (context) => {
  const items = [
    wearing('A', 'thorns', 13, 10, 7),
    wearing('B', 'thorns', 13, 10, 7),
    wearing('C', 'thorns', 3, 10, 13),
    wearing('D', '1stSpellCost', -13, -10, -7),
    wearing('E', '2ndSpellCost', -3, -10, -13),
    wearing('F', 'poison', 3, 10, 13),
  ]
  const { outcome, text } = await run(await temporaryFolder(context), 'items', { items })
  assert.equal(outcome, 'waiting')
  assert.match(text, /lowerIsBetter in bonuses\.json doesn't fit how these run on most gear: thorns, 1stSpellCost\n/)
})

test('rolls that do not follow the rule in USING.md make the update wait', async (context) => {
  const fitting = [
    wearing('A', 'thorns', 3, 10, 13),
    wearing('B', 'manaRegen', -58, -45, -31),
    wearing('C', '1stSpellCost', -3, -10, -13),
    wearing('D', '1stSpellCost', 13, 10, 7),
    wearing('E', 'thorns', 10, 10, 10),
  ]
  const after = async (...items: { type: string }[]) =>
    run(await temporaryFolder(context), 'items', { items: [...fitting, ...items] })
  assert.equal((await after()).outcome, 'written')
  const { outcome, text } = await after(charm('Odd', { identifications: { lootBonus: { min: 5, raw: 10, max: 12 } } }))
  assert.equal(outcome, 'waiting')
  assert.match(text, /rule for rolls in USING\.md doesn't fit 1 of 5 bonuses that vary, such as lootBonus on Odd\n/)
})

test('a rare exception to the rule for rolls does not make the update wait', async (context) => {
  const many = Array.from({ length: 1_000 }, (_, index) => wearing(`Hat ${index}`, 'thorns', 3, 10, 13))
  const [one, other] = [wearing('One', 'poison', 5, 10, 12), wearing('Other', 'poison', 5, 10, 12)]
  const after = async (items: { type: string }[]) => (await run(await temporaryFolder(context), 'items', { items })).outcome
  assert.equal(await after([...many, one]), 'written')
  assert.equal(await after([...many, one, other]), 'waiting')
})

test('each attack speed has its hits per second', async (context) => {
  const speeds = await (await written(context, {}))('attack-speeds')
  assert.deepEqual(Object.fromEntries(speeds.map(({ id, hitsPerSecond }: AttackSpeed) => [id, hitsPerSecond])), {
    superSlow: 0.51,
    verySlow: 0.83,
    slow: 1.5,
    normal: 2.05,
    fast: 2.5,
    veryFast: 3.1,
    superFast: 4.3,
  })
})

test('bonuses that are not in the table make the update wait, and all are named', async (context) => {
  const varies = { min: 1, raw: 2, max: 3 }
  const madeUp = {
    items: [
      helmet('Hat', { identifications: { thorns: 1, onGear: varies, alsoOnGear: 1 } }),
      { ...ingredient('Leaf'), identifications: { onIngredient: varies } },
      tome('Tome', { identifications: { onTome: varies } }),
      charm('Charm', { base: { inBase: varies }, identifications: { onCharm: varies } }),
    ],
    sets: { Some: set('some', { bonuses: { 2: { major: ['HASTE'], minor: { onSet: 1, thorns: 1 } } } }) },
  }
  const { outcome, text } = await run(await temporaryFolder(context), 'items', madeUp)
  assert.equal(outcome, 'waiting')
  assert.match(text, /bonuses\.json doesn't have alsoOnGear, inBase, onCharm, onGear, onIngredient, onSet, onTome\n/)
})

const bow = (name: string, attackSpeed: string, averageDps: number) =>
  ({ ...helmet(name), type: 'weapon', subType: 'bow', attackSpeed, averageDps, base: { baseDamage: { min: 90, raw: 90, max: 110 } } })

test('an attack speed that is not in the table makes the update wait, and is named', async (context) => {
  const items = [bow('Bow', 'slow', 150), bow('Odd Bow', 'hyperFast', 900)]
  const { outcome, text } = await run(await temporaryFolder(context), 'items', { items })
  assert.equal(outcome, 'waiting')
  assert.match(text, /attack-speeds\.json doesn't have hyperFast\n/)
})

test('hits per second that do not fit the average DPS of most weapons make the update wait', async (context) => {
  const root = await temporaryFolder(context)
  const fits = [bow('A', 'slow', 150), bow('B', 'slow', 150), bow('Odd', 'slow', 999), bow('C', 'fast', 250)]
  assert.equal((await run(root, 'items', { items: fits })).outcome, 'written')
  const items = [bow('A', 'slow', 170), bow('B', 'slow', 170), bow('Odd', 'slow', 150), bow('C', 'fast', 250)]
  const { outcome, text } = await run(await temporaryFolder(context), 'items', { items })
  assert.equal(outcome, 'waiting')
  assert.match(text, /attack-speeds\.json doesn't fit the average DPS of most weapons that are slow\n/)
})
