import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Row } from '../src/datasets.ts'
import type { Correction } from '../src/schemas.ts'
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

const missingLink = (id: string, ours: string): Correction => ({
  file: 'abilities/abilities', id, field: 'links', ours, reason: 'Lost', proof: 'Seen',
})

test('a link that Wynncraft leaves out is on both abilities, through a correction for each', async (context) => {
  const corrections = [missingLink('smoke', 'fire'), missingLink('fire', 'smoke')]
  const { outcome, rows } = await generateFrom(
    await temporaryFolder(context),
    'abilities',
    answers({ smoke: { links: ['wall'] }, fire: {}, wall: {} }),
    false,
    corrections,
  )
  assert.equal(outcome, 'written')
  assert.deepEqual(ability(rows?.abilities, 'smoke')?.links, ['fire', 'wall'])
  assert.deepEqual(ability(rows?.abilities, 'fire')?.links, ['smoke'])
})

test('a correction that adds a link to only one of two abilities waits for a person', async (context) => {
  const { outcome, text } = await generateFrom(
    await temporaryFolder(context),
    'abilities',
    answers({ smoke: {}, fire: {} }),
    false,
    [missingLink('smoke', 'fire')],
  )
  assert.equal(outcome, 'waiting')
  assert.match(text, /abilities\.json has links that only one side names: smoke -> fire/)
})
