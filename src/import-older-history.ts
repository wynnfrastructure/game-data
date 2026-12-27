import { readdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { questName, type Row } from './datasets.ts'
import { OLDER } from './history.ts'
import { changesOf, inTodaysWords, on, type Copy, type Rule } from './import-history.ts'
import { History } from './schemas.ts'
import { DATA, format, NOTICE } from './versions.ts'

const ELEMENTS = ['Earth', 'Thunder', 'Water', 'Fire', 'Air']
const SKILLS = { strength: 'strength', dexterity: 'dexterity', intelligence: 'intelligence', defense: 'defence', agility: 'agility' }
const entriesOf = <Value>(entries: [string, Value][][]) => Object.fromEntries(entries.flat())

/** Checked with the values: most items still have the same one under the name of today. Only soulPoints is gone. */
const BONUSES: Record<string, string> = {
  damageBonus: 'mainAttackDamage',
  damageBonusRaw: 'rawMainAttackDamage',
  spellDamage: 'spellDamage',
  spellDamageRaw: 'rawSpellDamage',
  rainbowSpellDamageRaw: 'rawElementalSpellDamage',
  healthBonus: 'rawHealth',
  speed: 'walkSpeed',
  attackSpeedBonus: 'rawAttackSpeed',
  xpBonus: 'combatExperience',
  emeraldStealing: 'stealing',
  strengthPoints: 'rawStrength',
  dexterityPoints: 'rawDexterity',
  intelligencePoints: 'rawIntelligence',
  defensePoints: 'rawDefence',
  agilityPoints: 'rawAgility',
  ...entriesOf(ELEMENTS.map((one) => [
    [`bonus${one}Damage`, `${one.toLowerCase()}Damage`],
    [`bonus${one}Defense`, `${one.toLowerCase()}Defence`],
  ])),
  ...entriesOf(['1st', '2nd', '3rd', '4th'].map((spell, index) => [
    [`spellCostPct${index + 1}`, `${spell}SpellCost`],
    [`spellCostRaw${index + 1}`, `raw${spell}SpellCost`],
  ])),
  ...entriesOf([
    ['healthRegen', 'healthRegenRaw', 'poison', 'lifeSteal', 'manaRegen', 'manaSteal', 'thorns', 'reflection', 'exploding'],
    ['sprint', 'sprintRegen', 'jumpHeight', 'lootBonus', 'lootQuality', 'gatherXpBonus', 'gatherSpeed', 'soulPoints'],
  ].map((names) => names.map((name) => [name, name]))),
}
/** As above, but in capitals and with four names of their own. */
const INGREDIENT_BONUSES: Record<string, string> = {
  ...entriesOf(Object.entries(BONUSES).map(([old, today]) => [[old.toUpperCase(), today]])),
  ...entriesOf(ELEMENTS.map((one) => [
    [`${one.toUpperCase()}DAMAGEBONUS`, `${one.toLowerCase()}Damage`],
    [`${one.toUpperCase()}DEFENSE`, `${one.toLowerCase()}Defence`],
  ])),
  ATTACKSPEED: 'rawAttackSpeed',
  GATHERXPBONUS: 'gatherXpBonus',
  STAMINA: 'sprint',
  STAMINAREGEN: 'sprintRegen',
}
/** One or two items each had these. The next copy has the same value under the right name, which often had a 0 until then. */
const MISSPELLED: Record<string, string> = {
  droptype: 'dropType',
  sropType: 'dropType',
  posion: 'poison',
  intelligenceBonus: 'intelligencePoints',
  stealing: 'emeraldStealing',
  ...entriesOf([1, 2, 3, 4].map((spell) => [[`spellCost${spell}Pct`, `spellCostPct${spell}`]])),
}
const NOT_COMPARED = new Set(['category', 'set', 'allowCraftsman', 'skin', 'material', 'materail', 'materiaL', 'materials', 'armorType', 'armorColor'])
const TYPES = {
  weapon: ['wand', 'bow', 'spear', 'dagger', 'relik'],
  armour: ['helmet', 'chestplate', 'leggings', 'boots'],
  accessory: ['ring', 'bracelet', 'necklace'],
}

const lowerCase = (word?: string | null) => (word && word !== 'none' ? inTodaysWords(word.toLowerCase()) : undefined)
/** 0 stood for a value that the item doesn't have. */
const given = (item: Row, names: Record<string, string>, to: (value: number) => unknown) =>
  Object.fromEntries(Object.entries(names).flatMap(([old, today]) => (item[old] ? [[today, to(Number(item[old]))]] : [])))

const HEALTH = { health: 'baseHealth', ...entriesOf(ELEMENTS.map((one) => [[`${one.toLowerCase()}Defense`, `base${one}Defence`]])) }
const DAMAGE = { damage: 'baseDamage', ...entriesOf(ELEMENTS.map((one) => [[`${one.toLowerCase()}Damage`, `base${one}Damage`]])) }
function baseOf(item: Row) {
  const damage = Object.entries(DAMAGE).flatMap(([old, today]) =>
    item[old] && item[old] !== '0-0' ? [[today, /^(\d+)-(\d+)$/.exec(String(item[old]))] as const] : [],
  )
  if (damage.some(([, range]) => !range)) return undefined
  return {
    ...Object.fromEntries(damage.map(([today, range]) => [today, { min: Number(range?.[1]), max: Number(range?.[2]) }])),
    ...given(item, HEALTH, (raw) => ({ raw })),
  }
}

const KNOWN = new Set([
  ...['name', 'displayName', 'tier', 'type', 'accessoryType', 'level', 'classRequirement', 'quest', 'restrictions'],
  ...['dropType', 'attackSpeed', 'sockets', 'identified', 'majorIds', 'addedLore'],
  ...[BONUSES, SKILLS, HEALTH, DAMAGE].flatMap(Object.keys),
  ...NOT_COMPARED,
])

export function oldGear(sent: any): Row {
  const item: any = Object.fromEntries(
    Object.entries(sent)
      .map(([key, value]) => [MISSPELLED[key] ?? key, value] as const)
      .filter(([key, value]) => value !== 0 || !(key in BONUSES)),
  )
  const unknown = Object.keys(item).find((key) => !KNOWN.has(key))
  if (unknown) throw new Error(`${item.name} has "${unknown}", which has no known name today`)
  const subType = lowerCase(item.type ?? item.accessoryType)
  return {
    id: item.name,
    name: item.displayName || item.name,
    type: Object.entries(TYPES).find(([, all]) => all.includes(subType ?? ''))?.[0],
    subType,
    tier: lowerCase(item.tier),
    level: item.level,
    class: lowerCase(item.classRequirement),
    quest: item.quest ? questName(item.quest) : undefined,
    skillPoints: given(item, SKILLS, (points) => points),
    attackSpeed: lowerCase(item.attackSpeed),
    powderSlots: item.sockets || undefined,
    base: baseOf(item),
    identifications: given(item, BONUSES, (raw) => ({ raw })),
    identified: item.identified ?? false,
    majorIds: Object.fromEntries((item.majorIds ?? []).map((id: string) => [id, {}])),
    restriction: lowerCase(item.restrictions),
    dropRestriction: lowerCase(item.dropType),
    lore: item.addedLore ? [{ text: item.addedLore }] : [],
  }
}

export function oldIngredient(item: any): Row {
  const bonuses = Object.entries<any>(item.identifications).map(([old, { minimum, maximum }]) => {
    const today = INGREDIENT_BONUSES[old.replaceAll('_', '')]
    if (!today) throw new Error(`${item.name} has "${old}", which has no known name today`)
    return [today, { min: minimum, max: maximum, raw: minimum }]
  })
  const { durabilityModifier, ...itemOnly } = item.itemOnlyIDs ?? {}
  return {
    id: item.name,
    name: item.displayName || item.name,
    tier: `TIER_${item.tier}`,
    level: item.level,
    skills: item.skills.map((skill: string) => skill.toLowerCase()).sort(),
    identifications: Object.fromEntries(bonuses),
    itemOnly: { ...itemOnly, durabilityModifier: durabilityModifier * 1000 },
    consumableOnly: { duration: 0, charges: 0, ...item.consumableOnlyIDs },
    positionModifiers: item.ingredientPositionModifiers,
  }
}

interface Answer {
  at: string
  items: any[]
}

/** An error message that Wynncraft's first answer has in place of the Spider Bracelet. "default" was never an item either. */
const ERROR = 'YAMLException'
const NO_ITEMS = [ERROR, 'default']

/** An item that was there twice is unknown in that copy, because nothing says which of the two was in the game. */
export const copiesOf = (answers: Answer[], read: (item: any) => Row): Copy[] =>
  answers.map(({ at, items }) => {
    const names = items.map(({ name }) => name)
    const unclear = new Set(names.filter((name, index) => names.indexOf(name) !== index))
    if (names.includes(ERROR)) unclear.add('Spider Bracelet')
    return {
      at,
      rows: items.filter(({ name }) => !NO_ITEMS.includes(name) && !unclear.has(name)).map(read),
      only: (_, id) => !unclear.has(id),
    }
  })

const NEW_IN_2019 = [
  ...['1st', '2nd', '3rd', '4th'].flatMap((spell) => [`${spell}SpellCost`, `raw${spell}SpellCost`]),
  ...['rawElementalSpellDamage', 'sprint', 'sprintRegen', 'jumpHeight', 'lootQuality', 'gatherXpBonus', 'gatherSpeed'],
]
const RULES: Rule[] = [
  { files: ['gear', 'ingredients'], fields: ['icon'], reason: 'Numbers of the resource pack, and the material and colour of armour' },
  {
    files: ['gear'],
    fields: ['averageDps', 'elements', 'sets', 'dropSource', 'allowCraftsman', 'emblem'],
    reason: "Wynncraft's API didn't have them then, or only for a few items",
  },
  { files: ['ingredients'], fields: ['droppedBy', 'emblem'], reason: "Wynncraft's API didn't have them then" },
  {
    files: ['gear'],
    fields: ['majorIds', ...NEW_IN_2019.map((id) => `identifications.${id}`)],
    until: on('2019-12-10').until,
    reason: "Wynncraft's API got these fields on that day, so we can't tell which items had them before",
  },
  {
    files: ['gear'],
    fields: ['dropRestriction'],
    until: on('2019-12-10').until,
    reason: "Only where Wynncraft's API gave none. It did for more than a thousand items at once on that day",
    unread: ({ dropRestriction }) => dropRestriction === undefined,
  },
  {
    files: ['gear'],
    fields: ['base'],
    from: on('2019-12-18').from,
    until: on('2020-01-02').until,
    reason: 'Only for Soundgarden: its earth damage was written as "90-1-5"',
    unread: ({ base }) => base === undefined,
  },
  {
    files: ['gear'],
    fields: ['*'],
    until: on('2017-12-20').until,
    reason: 'Only for items that were in the list twice, 24 on the first day and 17 on the last, and for Spider Bracelet',
  },
]

async function answersIn(folder: string): Promise<Answer[]> {
  const files = (await readdir(folder)).filter((file) => file.endsWith('.json'))
  const answers = await Promise.all(files.map(async (file) => JSON.parse(await readFile(join(folder, file), 'utf8'))))
  return answers
    .map(({ request, timestamp = request.timestamp * 1000, items, data = items }) => ({ at: new Date(timestamp).toISOString(), items: data }))
    .sort((a, b) => a.at.localeCompare(b.at))
}

async function main() {
  const [ofItems, ofIngredients] = process.argv.slice(2)
  if (!ofItems || !ofIngredients)
    throw new Error("Name two folders with answers of Wynncraft's API: node src/import-older-history.ts <items> <ingredients>")
  const gear = copiesOf(await answersIn(ofItems), oldGear)
  const ingredients = copiesOf(await answersIn(ofIngredients), oldIngredient)
  const recorded = Object.entries({ gear, ingredients }).map(([file, copies]) => ({
    files: [file],
    from: copies[0]?.at,
    until: copies.at(-1)?.at,
    source: "WynnData, which kept the answers of Wynncraft's API",
  }))
  const history = History.parse({
    notice: NOTICE,
    recorded,
    leftOut: RULES.map(({ unread, ...rule }) => rule),
    items: [...changesOf('gear', gear, RULES.slice(0, -1)), ...changesOf('ingredients', ingredients, RULES)],
  })
  await writeFile(join(DATA, 'items/v1', OLDER), `${format(history)}\n`)
}

if (import.meta.main) await main()
