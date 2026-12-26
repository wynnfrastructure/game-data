import type { Rows } from './datasets.ts'

/** Bonuses in the order of the lines on an item: Wynncraft's key, the label and unit in the game, and Wynntils' number. */
const LINES: [id: string, label: string, unit: string, wynntilsNumber?: number][] = [
  // The numbers are from Reference/id_keys.json in Wynntils/Static-Storage at e15b596. See LICENSE-WYNNTILS.
  ['rawStrength', 'Strength', '', 62],
  ['rawDexterity', 'Dexterity', '', 47],
  ['rawIntelligence', 'Intelligence', '', 57],
  ['rawDefence', 'Defence', '', 46],
  ['rawAgility', 'Agility', '', 41],
  ['combatExperience', 'Combat Experience', '%', 121],
  ['lootBonus', 'Loot', '%', 31],
  ['rawMaxMana', 'Max Mana', '', 117],
  ['lifeSteal', 'Life Steal', '/3s', 30],
  ['manaSteal', 'Mana Steal', '/3s', 35],
  ['stealing', 'Stealing', '%', 75],
  ['rawAttackSpeed', 'Attack Speed', ' tier', 45],
  ['mainAttackRange', 'Main Attack Range', '%', 118],
  ['knockback', 'Knockback', '%', 27],
  ['slowEnemy', 'Slow Enemy', '%', 70],
  ['weakenEnemy', 'Weaken Enemy', '%', 85],
  ['reflection', 'Reflection', '%', 69],
  ['thorns', 'Thorns', '%', 76],
  ['exploding', 'Exploding', '%', 17],
  ['poison', 'Poison', '/3s', 36],
  ['manaRegen', 'Mana Regen', '/5s', 34],
  ['rawHealth', 'Health', '', 56],
  ['healthRegen', 'Health Regen', '%', 24],
  ['healthRegenRaw', 'Health Regen', '', 25],
  ['healingEfficiency', 'Healing Efficiency', '%', 23],
  ['damage', 'Damage', '%', 102],
  ['rawDamage', 'Damage', '', 110],
  ['neutralDamage', 'Neutral Damage', '%', 108],
  ['rawNeutralDamage', 'Neutral Damage', '', 59],
  ['elementalDamage', 'Elemental Damage', '%', 13],
  ['rawElementalDamage', 'Elemental Damage', '', 50],
  ['earthDamage', 'Earth Damage', '%', 9],
  ['rawEarthDamage', 'Earth Damage', '', 48],
  ['thunderDamage', 'Thunder Damage', '%', 77],
  ['rawThunderDamage', 'Thunder Damage', '', 63],
  ['waterDamage', 'Water Damage', '%', 82],
  ['rawWaterDamage', 'Water Damage', '', 66],
  ['fireDamage', 'Fire Damage', '%', 18],
  ['rawFireDamage', 'Fire Damage', '', 53],
  ['airDamage', 'Air Damage', '%', 4],
  ['rawAirDamage', 'Air Damage', '', 42],
  ['spellDamage', 'Spell Damage', '%', 72],
  ['rawSpellDamage', 'Spell Damage', '', 61],
  ['neutralSpellDamage', 'Neutral Spell Damage', '%', 116],
  ['rawNeutralSpellDamage', 'Neutral Spell Damage', '', 60],
  ['elementalSpellDamage', 'Elemental Spell Damage', '%', 16],
  ['rawElementalSpellDamage', 'Elemental Spell Damage', '', 52],
  ['earthSpellDamage', 'Earth Spell Damage', '%', 12],
  ['rawEarthSpellDamage', 'Earth Spell Damage', '', 49],
  ['thunderSpellDamage', 'Thunder Spell Damage', '%', 80],
  ['rawThunderSpellDamage', 'Thunder Spell Damage', '', 65],
  ['waterSpellDamage', 'Water Spell Damage', '%', 84],
  ['rawWaterSpellDamage', 'Water Spell Damage', '', 68],
  ['fireSpellDamage', 'Fire Spell Damage', '%', 20],
  ['rawFireSpellDamage', 'Fire Spell Damage', '', 55],
  ['airSpellDamage', 'Air Spell Damage', '%', 7],
  ['rawAirSpellDamage', 'Air Spell Damage', '', 44],
  ['mainAttackDamage', 'Main Attack Damage', '%', 33],
  ['rawMainAttackDamage', 'Main Attack Damage', '', 58],
  ['neutralMainAttackDamage', 'Neutral Main Attack Damage', '%', 109],
  ['rawNeutralMainAttackDamage', 'Neutral Main Attack Damage', '', 111],
  ['elementalMainAttackDamage', 'Elemental Main Attack Damage', '%', 105],
  ['rawElementalMainAttackDamage', 'Elemental Main Attack Damage', '', 51],
  ['earthMainAttackDamage', 'Earth Main Attack Damage', '%', 11],
  ['rawEarthMainAttackDamage', 'Earth Main Attack Damage', '', 88],
  ['thunderMainAttackDamage', 'Thunder Main Attack Damage', '%', 79],
  ['rawThunderMainAttackDamage', 'Thunder Main Attack Damage', '', 64],
  ['waterMainAttackDamage', 'Water Main Attack Damage', '%', 123],
  ['rawWaterMainAttackDamage', 'Water Main Attack Damage', '', 67],
  ['fireMainAttackDamage', 'Fire Main Attack Damage', '%', 106],
  ['rawFireMainAttackDamage', 'Fire Main Attack Damage', '', 54],
  ['airMainAttackDamage', 'Air Main Attack Damage', '%', 6],
  ['rawAirMainAttackDamage', 'Air Main Attack Damage', '', 43],
  ['criticalDamageBonus', 'Critical Damage', '%', 119],
  ['elementalDefence', 'Elemental Defence', '%', 14],
  ['earthDefence', 'Earth Defence', '%', 10],
  ['thunderDefence', 'Thunder Defence', '%', 78],
  ['waterDefence', 'Water Defence', '%', 83],
  ['fireDefence', 'Fire Defence', '%', 19],
  ['airDefence', 'Air Defence', '%', 5],
  ['walkSpeed', 'Walk Speed', '%', 81],
  ['jumpHeight', 'Jump Height', '', 26],
  ['sprint', 'Sprint', '%', 73],
  ['sprintRegen', 'Sprint Regen', '%', 74],
  ['1stSpellCost', '1st Spell Cost', '%', 0],
  ['raw1stSpellCost', '1st Spell Cost', '', 37],
  ['2ndSpellCost', '2nd Spell Cost', '%', 1],
  ['raw2ndSpellCost', '2nd Spell Cost', '', 38],
  ['3rdSpellCost', '3rd Spell Cost', '%', 2],
  ['raw3rdSpellCost', '3rd Spell Cost', '', 39],
  ['4thSpellCost', '4th Spell Cost', '%', 3],
  ['raw4thSpellCost', '4th Spell Cost', '', 40],
  ['gatherXpBonus', 'Gathering Experience', '%', 22],
  ['gatherSpeed', 'Gathering Speed', '%', 21],
  ['lootQuality', 'Loot Quality', '%', 32],
  ['gatheringExperience', 'Gathering Experience', '%', 122],
  ['leveledXpBonus', 'XP from Lv. X-Y content', '%', 29],
  ['leveledLootBonus', 'Loot from Lv. X-Y content', '%', 28],
  ['damageFromMobs', 'Damage taken from mobs', '%', 8],
]
const isSpellCost = (id: string) => id.endsWith('SpellCost')

export const BONUSES = LINES.map(([id, label, unit, wynntilsNumber], index) => ({
  id,
  label,
  unit: unit || undefined,
  lowerIsBetter: isSpellCost(id) || id === 'damageFromMobs',
  order: index + 1,
  wynntilsNumber,
}))

export const HITS_PER_SECOND: Record<string, number> = {
  superSlow: 0.51,
  verySlow: 0.83,
  slow: 1.5,
  normal: 2.05,
  fast: 2.5,
  veryFast: 3.1,
  superFast: 4.3,
}

const without = (known: Set<string>, found: string[]) => [...new Set(found)].filter((id) => !known.has(id)).sort()

type Stat = { min: number; max: number; raw: number }

const averageDamage = (base: Record<string, Stat>) =>
  Object.entries(base).reduce((sum, [id, { min, max }]) => sum + (id.endsWith('Damage') ? (min + max) / 2 : 0), 0)

/** Attack speeds whose hits per second are wrong for most of their weapons. Wynncraft rounds the DPS. */
function unfitSpeeds(weapons: any[]): string[] {
  return Object.entries(HITS_PER_SECOND).flatMap(([speed, hits]) => {
    const ofSpeed = weapons.filter(({ attackSpeed, averageDps }) => attackSpeed === speed && averageDps)
    const fitting = ofSpeed.filter(({ base, averageDps }) => Math.abs(averageDamage(base) * hits - averageDps) < 1)
    return fitting.length * 2 < ofSpeed.length ? [speed] : []
  })
}

/** Only spell costs run from high to low. Less damage from mobs is better too, but that runs from low to high. */
function unfitDirections(gear: any[]): string[] {
  const upwards = new Map<string, number>()
  for (const [id, { min, max }] of gear.flatMap(({ identifications }) => Object.entries<Stat>(identifications)))
    upwards.set(id, (upwards.get(id) ?? 0) + Math.sign(max - min))
  return BONUSES.map(({ id }) => id).filter((id) => (isSpellCost(id) ? 1 : -1) * (upwards.get(id) ?? 0) > 0)
}

const MOST_EXCEPTIONS = 0.001

/** The rule for rolls, as the README gives it in words. */
function rolled(id: string, raw: number) {
  const [low, high] = raw > 0 === isSpellCost(id) ? [130, 70] : [30, 130]
  const roll = (percent: number) => Math.floor((raw * percent + 50) / 100) || Math.sign(raw)
  return { min: roll(low), max: roll(high) }
}

function unfitRolls(items: any[]): string[] {
  const varying = items.flatMap((item) =>
    Object.entries<Stat>(item.identifications).flatMap(([id, stat]) =>
      stat.min === stat.max ? [] : [{ ...stat, rule: rolled(id, stat.raw), shown: `${id} on ${item.id}` }],
    ),
  )
  const unfit = varying.filter(({ min, max, rule }) => min !== rule.min || max !== rule.max)
  return unfit.length > varying.length * MOST_EXCEPTIONS
    ? [`The rule for rolls in the README doesn't fit ${unfit.length} of ${varying.length} bonuses that vary, such as ${unfit[0]?.shown}`]
    : []
}

/** What a person has to correct in the tables here or in the README, because Wynncraft has it another way. */
export function gapsInTables(rows: Rows): string[] {
  const { gear = [], ingredients = [], tomes = [], charms = [], sets = [] } = rows as Record<string, any[]>
  const bonuses = [
    ...[...gear, ...ingredients, ...tomes, ...charms].map(({ identifications }) => identifications),
    ...charms.map(({ base }) => base),
    ...sets.flatMap(({ bonuses }) => Object.values<any>(bonuses).map(({ identifications }) => identifications)),
  ].flatMap(Object.keys)
  const missing = {
    'bonuses.json': without(new Set(BONUSES.map(({ id }) => id)), bonuses),
    'attack-speeds.json': without(
      new Set(Object.keys(HITS_PER_SECOND)),
      gear.flatMap(({ attackSpeed }) => attackSpeed ?? []),
    ),
  }
  const directions = unfitDirections(gear)
  return [
    ...Object.entries(missing).flatMap(([file, ids]) => (ids.length > 0 ? [`${file} doesn't have ${ids.join(', ')}`] : [])),
    ...unfitSpeeds(gear).map((speed) => `attack-speeds.json doesn't fit the average DPS of most weapons that are ${speed}`),
    ...(directions.length > 0 ? [`lowerIsBetter in bonuses.json doesn't fit how these run on most gear: ${directions.join(', ')}`] : []),
    ...unfitRolls([...gear, ...tomes, ...charms]),
  ]
}
