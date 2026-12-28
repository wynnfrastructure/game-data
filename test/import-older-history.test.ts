import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { OLDER } from '../src/history.ts'
import { copiesOf, oldGear, oldIngredient } from '../src/import-older-history.ts'
import { BONUSES } from '../src/bonuses.ts'
import { DATA } from '../src/versions.ts'

const stick = { name: 'Stick', tier: 'Unique', category: 'weapon', type: 'Wand', level: 5 }

test('an old item is written with the names of today', () => {
  const row = oldGear({
    ...stick,
    displayName: 'Better Stick',
    ...{ damage: '40-70', airDamage: '0-0', attackSpeed: 'VERY_FAST', sockets: 2, classRequirement: null },
    ...{ quest: 'Baker^s Loaf', restrictions: 'Quest Item', dropType: 'NORMAL', addedLore: 'A stick.' },
    ...{ agility: 130, defense: 5, agilityPoints: 20, bonusAirDamage: 15, spellCostRaw2: -100, speed: 0, majorIds: ['TAUNT'] },
    ...{ material: '269:13', skin: 'abc', allowCraftsman: true },
  })
  assert.deepEqual(row, {
    ...{ id: 'Stick', name: 'Better Stick', type: 'weapon', subType: 'wand', tier: 'unique', level: 5 },
    ...{ class: undefined, quest: "Baker's Loaf", restriction: 'quest_item', dropRestriction: 'normal' },
    ...{ attackSpeed: 'veryFast', powderSlots: 2, identified: false, lore: [{ text: 'A stick.' }] },
    skillPoints: { defence: 5, agility: 130 },
    base: { baseDamage: { min: 40, max: 70 } },
    identifications: { rawAgility: { raw: 20 }, raw2ndSpellCost: { raw: -100 }, airDamage: { raw: 15 } },
    majorIds: { TAUNT: {} },
  })
  const { type, subType, base } = oldGear({ name: 'Hat', tier: 'Rare', category: '', type: 'Helmet', level: 1, health: 9, airDefense: -3 })
  assert.deepEqual([type, subType, base], ['armour', 'helmet', { baseHealth: { raw: 9 }, baseAirDefence: { raw: -3 } }])
})

test('a misspelled bonus counts, unless the right name has a value beside it', () => {
  const both = { emeraldStealing: 0, stealing: 5, intelligenceBonus: 0, intelligencePoints: 7 }
  const expected = { stealing: { raw: 5 }, rawIntelligence: { raw: 7 } }
  assert.deepEqual(oldGear({ ...stick, ...both }).identifications, expected)
  assert.deepEqual(oldGear({ ...stick, ...Object.fromEntries(Object.entries(both).reverse()) }).identifications, expected)
})

test('what nobody can read for certain is not guessed', () => {
  assert.equal(oldGear({ ...stick, earthDamage: '90-1-5' }).base, undefined)
  assert.equal(oldGear(stick).dropRestriction, undefined)
  assert.throws(() => oldGear({ ...stick, luck: 5 }), /Stick has "luck"/)
  assert.throws(() => oldIngredient({ name: 'Dust', tier: 0, level: 1, skills: [], identifications: { LUCK: {} } }), /Dust has "LUCK"/)
  const [copy] = copiesOf([{ at: '2020-01-01T00:00:00.000Z', items: [stick, { ...stick, level: 6 }, { ...stick, name: 'Rod' }, { name: 'YAMLException', reason: 'broken' }] }], oldGear)
  assert.deepEqual(copy?.rows.map(({ id }) => id), ['Rod'])
  assert.deepEqual(['Stick', 'Spider Bracelet', 'Rod'].map((id) => copy?.only?.('id', id)), [false, false, true])
})

test('an old ingredient is written with the names of today', () => {
  const sent = {
    ...{ name: 'Dust', tier: 2, level: 60, skills: ['WOODWORKING', 'COOKING'], sprite: { id: 1 } },
    identifications: { FIREDAMAGEBONUS: { minimum: 2, maximum: 4 }, GATHER_XP_BONUS: { minimum: 1, maximum: 1 }, STAMINA: { minimum: 3, maximum: 5 } },
    itemOnlyIDs: { durabilityModifier: -77, defenceRequirement: 0 },
    ingredientPositionModifiers: { left: 5 },
  }
  assert.deepEqual(oldIngredient(sent), {
    ...{ id: 'Dust', name: 'Dust', tier: 'TIER_2', level: 60, skills: ['cooking', 'woodworking'] },
    identifications: { fireDamage: { min: 2, max: 4, raw: 2 }, gatherXpBonus: { min: 1, max: 1, raw: 1 }, sprint: { min: 3, max: 5, raw: 3 } },
    itemOnly: { durabilityModifier: -77000, defenceRequirement: 0 },
    consumableOnly: { duration: 0, charges: 0 },
    positionModifiers: { left: 5 },
  })
})

test('every bonus in the older history has the name that it has today, apart from one that is gone', async () => {
  const text = await readFile(join(DATA, 'items/v1', OLDER), 'utf8')
  const found = new Set([...text.matchAll(/"identifications\.([^."]+)/g)].map(([, id]) => id))
  assert.ok(found.size > 30)
  const today = new Set(BONUSES.map(({ id }) => id))
  assert.deepEqual([...found].filter((id) => !today.has(id ?? '')), ['soulPoints'])
})
