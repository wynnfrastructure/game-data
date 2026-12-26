import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readCorrections } from '../src/corrections.ts'
import type { Row } from '../src/datasets.ts'
import { CLASSES, ENDPOINTS, type Endpoint } from '../src/wynncraft.ts'
import { generateFrom, temporaryFolder } from './example.ts'

const icon = { format: 'skin', value: 'abc' }
type Invented = { links?: string[]; locks?: string[]; needs?: string[]; description?: string[] }
const node = ({ links, locks, needs, description = [] }: Invented) => ({
  name: 'Invented',
  description,
  icon,
  slot: 1,
  page: 1,
  coordinates: { x: 1, y: 1 },
  requirements: { ABILITY_POINTS: 1, ...(needs && { NODE: needs }) },
  links: links ?? null,
  locks: locks ?? null,
})

/** The archer gets these abilities, and every other class has one that no other touches. */
const answers = (archer: Record<string, Invented>): [Endpoint, unknown][] =>
  CLASSES.flatMap((name): [Endpoint, unknown][] => {
    const abilities = name === 'archer' ? archer : { [`${name}Only`]: {} }
    const page = Object.fromEntries(Object.entries(abilities).map(([id, ability]) => [id, node(ability)]))
    const archetype = { name: 'Invented', description: '', shortDescription: '', icon, slot: 1 }
    const aspect = { internalName: `${name}Aspect`, name: 'Invented', icon, rarity: 'rare', requiredClass: name, tiers: {} }
    return [
      [ENDPOINTS.abilityTree(name), { archetypes: { [`${name}Type`]: archetype }, pages: { 1: page } }],
      [ENDPOINTS.aspects(name), [aspect]],
    ]
  })

const ability = (rows: Row[] | undefined, id: string) => rows?.find((row) => row.id === id)

test('a lock that Wynncraft sends for one ability is on both', async (context) => {
  const root = await temporaryFolder(context)
  const { outcome, rows } = await generateFrom(
    root,
    'abilities',
    answers({ duplicity: { locks: ['lacerate', 'wall'] }, lacerate: {}, wall: { locks: ['duplicity'] } }),
  )
  assert.equal(outcome, 'written')
  assert.deepEqual(ability(rows?.abilities, 'duplicity')?.blocks, ['lacerate', 'wall'])
  assert.deepEqual(ability(rows?.abilities, 'lacerate')?.blocks, ['duplicity'])
  assert.deepEqual(ability(rows?.abilities, 'wall')?.blocks, ['duplicity'])
})

test('a spelling that differs only in capitals finds its ability', async (context) => {
  const root = await temporaryFolder(context)
  const { outcome, rows } = await generateFrom(
    root,
    'abilities',
    answers({
      doubleShots: { locks: ['powershots'], links: ['ARROWSTORM'], needs: ['arrowstorm'] },
      powerShots: {},
      arrowStorm: {},
    }),
  )
  assert.equal(outcome, 'written')
  const doubleShots = ability(rows?.abilities, 'doubleShots')
  assert.deepEqual(doubleShots?.blocks, ['powerShots'])
  assert.deepEqual(doubleShots?.links, ['arrowStorm'])
  assert.deepEqual((doubleShots?.requires as Row).abilities, ['arrowStorm'])
  assert.deepEqual(ability(rows?.abilities, 'powerShots')?.blocks, ['doubleShots'])
  assert.deepEqual(ability(rows?.abilities, 'arrowStorm')?.links, ['doubleShots'])
})

test('an ability that is gone is dropped from links and locks', async (context) => {
  const root = await temporaryFolder(context)
  const { outcome, rows } = await generateFrom(
    root,
    'abilities',
    answers({ smoke: { locks: ['boomerang', ''], links: [' ', 'seance', 'fire'] }, fire: {} }),
  )
  assert.equal(outcome, 'written')
  assert.deepEqual(ability(rows?.abilities, 'smoke')?.blocks, [])
  assert.deepEqual(ability(rows?.abilities, 'smoke')?.links, ['fire'])
})

test('a lock with an unknown ID waits for a person', async (context) => {
  const root = await temporaryFolder(context)
  const { outcome, text } = await generateFrom(root, 'abilities', answers({ smoke: { locks: ['neverSeen'] } }))
  assert.equal(outcome, 'waiting')
  assert.match(text, /smoke -> abilities\/abilities neverSeen/)
})

test("the game's colour codes are not in texts", async (context) => {
  const description = ["<span style='color:#AAAAAA'>Switching §bMasks§7 will detonate the circle</span>"]
  const { rows } = await generateFrom(await temporaryFolder(context), 'abilities', answers({ smoke: { description } }))
  assert.deepEqual(ability(rows?.abilities, 'smoke')?.description, [
    { text: 'Switching Masks will detonate the circle', color: '#aaaaaa' },
  ])
})

const MISSING_LINKS = [
  ['arcaneOverflow', 'rewind'],
  ['uprootCost1', 'zealotsBolts'],
  ['bafflingBlows', 'monkUlt'],
  ['bloodlust', 'betterEnragedBlow'],
  ['uppercutCost2', 'malcontentDissonance'],
] as const

test('the five links that Wynncraft leaves out are on both abilities, through the list of corrections', async (context) => {
  const links = (await readCorrections()).filter(({ file }) => file === 'abilities/abilities')
  assert.equal(links.length, 10)
  for (const { proof } of links) assert.match(proof, /WynnBuilder.*Wynntils.*Nobody has looked in the game/)
  const tree = Object.fromEntries(MISSING_LINKS.flat().map((id) => [id, {}]))
  const { outcome, rows } = await generateFrom(await temporaryFolder(context), 'abilities', answers(tree), false, links)
  assert.equal(outcome, 'written')
  for (const [one, other] of MISSING_LINKS) {
    assert.deepEqual(ability(rows?.abilities, one)?.links, [other])
    assert.deepEqual(ability(rows?.abilities, other)?.links, [one])
  }
})

test('a correction that adds a link to only one of two abilities waits for a person', async (context) => {
  const link = { file: 'abilities/abilities', id: 'smoke', field: 'links', ours: 'fire', reason: 'Lost', proof: 'Seen' }
  const { outcome, text } = await generateFrom(
    await temporaryFolder(context),
    'abilities',
    answers({ smoke: {}, fire: {} }),
    false,
    [link],
  )
  assert.equal(outcome, 'waiting')
  assert.match(text, /abilities\.json has links that only one side names: smoke -> fire/)
})
