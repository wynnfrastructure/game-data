import type { z } from 'zod'
import { BONUSES, HITS_PER_SECOND, gapsInTables } from './bonuses.ts'
import { noncommercial } from './noncommercial.ts'
import { readReward, UNREADABLE } from './rewards.ts'
import * as shapes from './schemas.ts'
import { parseText, plainText, withoutColours } from './text.ts'
import { CLASSES, ENDPOINTS } from './wynncraft.ts'
import type * as from from './wynncraft.ts'
import { wynntils } from './wynntils.ts'

export type Row = Record<string, unknown>
export type Rows = Record<string, Row[]>
/** Finds the rows of another file, such as "items/gear". */
export type Lookup = (file: string) => Row[]
export const lookupIn =
  (datasets: Map<string, Rows>): Lookup =>
  (path) => {
    const [name = '', file = ''] = path.split('/')
    return datasets.get(name)?.[file] ?? []
  }
export interface Reference {
  file: string
  id: string
}

export interface DataFile {
  about: string
  schema: z.ZodType
  sources: from.Endpoint[]
  /** What makes a row the same row in the next version. */
  key: (row: any) => string
  references?: (row: any) => Reference[]
  /** IDs in the same file that should name this row as well. */
  mutual?: (row: any) => string[]
  /** Makes the rows from the files listed before it, after those are corrected. */
  madeFrom?: (rows: any) => Row[]
  /** Groups that must not shrink unseen inside a larger file, such as mythic gear. */
  groups?: (row: any) => string[]
}

export interface Dataset {
  name: string
  version: string
  /** The SPDX name of its licence when that isn't MIT. Then nothing from it may go into any other file. */
  license?: string
  /** Who made it, when that isn't Wynncraft or us, and what their licence asks. */
  credit?: string
  /** Rotating data is new every time, so changed rows are no reason to stop. */
  rotates?: boolean
  files: Record<string, DataFile>
  /** The files whose rows get a history. */
  history?: string[]
  /** What our own tables lack or have wrong, and what the rows disagree about. A person has to look at it. */
  gaps?: (rows: Rows) => string[]
  build: (read: from.Read, lookup: Lookup) => Promise<Rows>
}

export const withCredit = (about: string, credit?: string) => (credit ? `${about}. ${credit}` : about)

const byId = (row: { id: string }) => row.id
const by =
  (...fields: string[]) =>
  (row: Row) =>
    fields.filter((field) => row[field] !== undefined).map((field) => `${field} ${row[field]}`)
const compare = (a: string | number, b: string | number) => (a < b ? -1 : a > b ? 1 : 0)
const sorted = <Value extends string>(values: Value[] = []) => [...values].sort(compare)

function mapValues<From, To>(record: Record<string, From> | undefined, change: (value: From) => To) {
  const entries = Object.entries(record ?? {}).sort(([a], [b]) => compare(a, b))
  return Object.fromEntries(entries.map(([key, value]) => [key, change(value)]))
}

/** Drops null, so a value that isn't there is always simply missing. */
function present<Value>(value: Value | null | undefined) {
  return value ?? undefined
}

const stats = (values?: from.UpstreamStats) =>
  mapValues(values, (value) => (typeof value === 'number' ? { min: value, max: value, raw: value } : value))
const sortedKeys = <Value>(record?: Record<string, Value>) => mapValues(record, (value) => value)
const range = ({ minimum = 0, maximum = 0 }) => ({ min: minimum, max: maximum })

/** Wynncraft lists some places several times. */
const distinct = <Place>(places: Place[]) =>
  [...new Map(places.map((place) => [JSON.stringify(place), place])).values()]

export const withoutMark = (name: string) => name.replaceAll('֎', '')

export const questName = (sent: string) => withoutMark(sent).replaceAll('^', "'")

/** Sets have codes such as PHANTOM_SLIP, and gear only has shown names such as "Phantom Slip". */
const majorId = (codeOrName: string) => codeOrName.toUpperCase().replace(/['’]/g, '').replace(/[^A-Z0-9]+/g, '_')

/** Wynncraft's coordinate for a source that isn't at one place, such as guild rewards. */
const NOWHERE = 99999

function dropSource(source: from.UpstreamTome['dropMeta']) {
  if (!source) return undefined
  const [x, y, z, radius] = source.coordinates ?? []
  const types = [source.type].flat()
  return {
    types,
    name: source.name && types.includes('quest') ? questName(source.name) : source.name,
    event: source.event,
    location: source.coordinates && ![x, y, z].every((value) => value === NOWHERE) ? { x, y, z, radius } : undefined,
  }
}

const enemyName = (name: string) => withoutColours(name).replace(/[`´‘’]/g, "'").trim()

function enemyDrops(droppedBy: from.UpstreamIngredient['droppedBy'] = []) {
  const spots = new Map<string, number[][]>()
  for (const { name, coords } of droppedBy) {
    const more = !coords ? [] : typeof coords[0] === 'number' ? [coords as number[]] : (coords as number[][])
    spots.set(enemyName(name), [...(spots.get(enemyName(name)) ?? []), ...more])
  }
  return [...spots]
    .map(([name, places]) => ({
      name,
      locations: distinct(places.map(([x = 0, y = 0, z = 0, radius = 0]) => ({ x, y, z, radius }))).sort(
        (a, b) => a.x - b.x || a.y - b.y || a.z - b.z || a.radius - b.radius,
      ),
    }))
    .sort((a, b) => compare(a.name, b.name))
}

type FoundItem = from.UpstreamGear | from.UpstreamTool | from.UpstreamTome | from.UpstreamCharm
const listed = (item: FoundItem | from.UpstreamIngredient | from.UpstreamMaterial) => ({
  id: item.internalName,
  name: item.displayName,
  /** Filled in later, from the versions made before. */
  earlierNames: [] as shapes.EarlierName[],
  level: item.requirements.level,
  emblem: item.emblem,
  icon: item.icon,
})
const found = (item: FoundItem) => ({
  ...listed(item),
  tier: item.tier,
  restriction: item.restriction === 'none' ? undefined : item.restriction,
  dropRestriction: item.dropRestriction,
  allowCraftsman: item.allowCraftsman,
})

const GEAR_TYPES = new Set<string>(['weapon', 'armour', 'accessory'])
const SKILL_POINTS = ['strength', 'dexterity', 'intelligence', 'defence', 'agility'] as const

/** Wynncraft doesn't say it for most of the items that have nothing to identify. */
const isIdentified = ({ identified, identifications }: from.UpstreamGear) =>
  identified || Object.values(stats(identifications)).every(({ min, max }) => min === max)

/** A mythic that a player ascended is another item with the same shown name. */
const ascendedName = ({ internalName, displayName, tier }: from.UpstreamGear) =>
  tier === 'mythic' && internalName.startsWith('Masterwork ') && !displayName.startsWith('Ascended ')
    ? `Ascended ${displayName}`
    : undefined

const gear = (item: from.UpstreamGear, sets: from.UpstreamSets) => ({
  ...found(item),
  otherName: ascendedName(item),
  type: item.type,
  subType: item.subType,
  class: item.requirements.classRequirement,
  quest: item.requirements.quest && questName(item.requirements.quest),
  skillPoints: Object.fromEntries(
    SKILL_POINTS.flatMap((skill) => {
      const points = item.requirements[skill]
      return points ? [[skill, points]] : []
    }),
  ),
  attackSpeed: item.attackSpeed,
  averageDps: item.averageDps,
  powderSlots: item.powderSlots,
  elements: item.elements ?? [],
  base: stats(item.base),
  identifications: stats(item.identifications),
  identified: isIdentified(item),
  majorIds: sortedKeys(
    Object.fromEntries(
      Object.entries(item.majorIds ?? {}).map(([name, text]) => [majorId(name), { name, description: parseText(text) }]),
    ),
  ),
  sets: sorted(item.sets?.map((name) => sets[name]?.internalName ?? name)),
  dropSource: dropSource(item.dropMeta),
  lore: parseText(item.lore ?? ''),
})
const tool = (item: from.UpstreamTool) => ({
  ...found(item),
  subType: item.subType,
  gatheringSpeed: item.gatheringSpeed,
  durability: item.durability,
})

/** When tomes share a shown name, the one that also has it as its internal name is the tome of today. */
function oldCopyOf(tome: from.UpstreamTome, tomes: from.UpstreamTome[]) {
  const name = withoutMark(tome.displayName)
  const today = tomes.find(({ internalName, displayName }) => internalName === name && displayName === name)
  return today && today !== tome ? today.internalName : undefined
}
const tome = (item: from.UpstreamTome, _: number, tomes: from.UpstreamTome[]) => ({
  ...found(item),
  oldCopyOf: oldCopyOf(item, tomes),
  subType: item.subType,
  identifications: stats(item.identifications),
  dropSource: dropSource(item.dropMeta),
})
const charm = (item: from.UpstreamCharm) => ({
  ...found(item),
  base: stats(item.base),
  identifications: stats(item.identifications),
})
const ingredient = (item: from.UpstreamIngredient) => ({
  ...listed(item),
  tier: item.tier,
  skills: sorted(item.requirements.skills),
  identifications: stats(item.identifications),
  itemOnly: sortedKeys(item.itemOnlyIDs),
  consumableOnly: sortedKeys(item.consumableOnlyIDs),
  positionModifiers: sortedKeys(item.ingredientPositionModifiers),
  droppedBy: enemyDrops(item.droppedBy),
})
const material = (item: from.UpstreamMaterial) => ({
  ...listed(item),
  subType: item.subType,
  chances: sortedKeys(item.chances),
  lore: parseText(item.lore),
})

/** Sets give only an ID, and gear the name and the text as well. */
function majorIds(rows: { gear: ReturnType<typeof gear>[]; sets: { bonuses: Record<string, { majorIds: string[] }> }[] }) {
  const onSets = rows.sets.flatMap(({ bonuses }) => Object.values(bonuses)).flatMap((bonus) => bonus.majorIds)
  const onGear = rows.gear.toSorted((a, b) => compare(a.id, b.id)).flatMap((row) => Object.entries(row.majorIds))
  return Object.values({
    ...Object.fromEntries(onSets.map((id) => [id, { id }])),
    ...Object.fromEntries(onGear.map(([id, shown]) => [id, { id, ...shown }])),
  })
}

function unclearMajorIds({ gear = [] }: Rows): string[] {
  const onGear = gear.flatMap((row) => Object.entries(row.majorIds as object))
  const unclear = [...Map.groupBy(onGear, ([id]) => id)]
    .filter(([, all]) => new Set(all.map(([, shown]) => JSON.stringify(shown))).size > 1)
    .map(([id]) => id)
  return unclear.length > 0
    ? [`gear.json gives more than one name or text for these major IDs: ${sorted(unclear).join(', ')}`]
    : []
}

const items: Dataset = {
  name: 'items',
  version: 'v1',
  files: {
    gear: {
      about: 'Weapons, armour and accessories',
      schema: shapes.Gear,
      sources: [ENDPOINTS.items],
      key: byId,
      references: (row) => [
        ...row.sets.map((id: string) => ({ file: 'items/sets', id })),
        ...Object.keys(row.majorIds).map((id) => ({ file: 'items/major-ids', id })),
      ],
      groups: by('subType', 'tier', 'class'),
    },
    tools: {
      about: 'Gathering tools',
      schema: shapes.Tool,
      sources: [ENDPOINTS.items],
      key: byId,
      groups: by('subType'),
    },
    ingredients: {
      about: 'Crafting ingredients and the enemies that drop them',
      schema: shapes.Ingredient,
      sources: [ENDPOINTS.items],
      key: byId,
      groups: (row) => [...by('tier')(row), ...row.skills.map((skill: string) => `skill ${skill}`)],
    },
    materials: {
      about: 'Refined gathering materials',
      schema: shapes.Material,
      sources: [ENDPOINTS.items],
      key: byId,
      groups: by('subType'),
    },
    recipes: {
      about: 'Crafting recipes',
      schema: shapes.Recipe,
      sources: [ENDPOINTS.recipes],
      key: byId,
      references: (row) =>
        row.materials.map(({ material }: { material: string }) => ({ file: 'items/materials', id: material })),
      groups: by('type', 'skill'),
    },
    sets: {
      about: 'Item sets and their bonuses',
      schema: shapes.ItemSet,
      sources: [ENDPOINTS.sets],
      key: byId,
      references: (row: z.infer<typeof shapes.ItemSet>) => [
        ...row.parts.map((id) => ({ file: 'items/gear', id })),
        ...Object.values(row.bonuses).flatMap((bonus) => bonus.majorIds.map((id) => ({ file: 'items/major-ids', id }))),
      ],
    },
    tomes: {
      about: 'Tomes',
      schema: shapes.Tome,
      sources: [ENDPOINTS.items],
      key: byId,
      references: (row) => (row.oldCopyOf ? [{ file: 'items/tomes', id: row.oldCopyOf }] : []),
      groups: by('subType', 'tier'),
    },
    charms: { about: 'Charms', schema: shapes.Charm, sources: [ENDPOINTS.items], key: byId },
    'major-ids': {
      about: 'Every major ID on gear or on sets, with its name and text',
      schema: shapes.MajorId,
      sources: [ENDPOINTS.items, ENDPOINTS.sets],
      key: byId,
      madeFrom: majorIds,
    },
    bonuses: {
      about:
        'The label, unit and order of each bonus in the game, whether lower is better, and its number in Wynntils. ' +
        "Kept by hand, because Wynncraft's API doesn't have it",
      schema: shapes.Bonus,
      sources: [],
      key: byId,
    },
    'attack-speeds': {
      about: "The hits per second of each attack speed. Kept by hand, because Wynncraft's API doesn't have them",
      schema: shapes.AttackSpeed,
      sources: [],
      key: byId,
    },
  },
  history: ['gear', 'tomes', 'charms', 'ingredients'],
  gaps: (rows) => [...gapsInTables(rows), ...unclearMajorIds(rows)],
  async build(read) {
    const all = await read(ENDPOINTS.items)
    const recipes = await read(ENDPOINTS.recipes)
    const sets = await read(ENDPOINTS.sets)
    return {
      gear: all.filter((item): item is from.UpstreamGear => GEAR_TYPES.has(item.type)).map((item) => gear(item, sets)),
      tools: all.filter((item) => item.type === 'tool').map(tool),
      ingredients: all.filter((item) => item.type === 'ingredient').map(ingredient),
      materials: all.filter((item) => item.type === 'material').map(material),
      tomes: all.filter((item) => item.type === 'tome').map(tome),
      charms: all.filter((item) => item.type === 'charm').map(charm),
      recipes: recipes.map((recipe) => ({
        id: recipe.internalName,
        type: recipe.type,
        skill: recipe.skill,
        level: range(recipe.level),
        materials: recipe.materials.map(({ item, amount }) => ({ material: item, amount })),
        healthOrDamage: recipe.healthOrDamage.maximum === undefined ? undefined : range(recipe.healthOrDamage),
        durability: recipe.durability && range(recipe.durability),
        duration: recipe.duration && range(recipe.duration),
        basicDuration: recipe.basicDuration && range(recipe.basicDuration),
        xp: recipe.xp,
      })),
      sets: Object.entries(sets).map(([name, { internalName, parts, bonuses }]) => ({
        id: internalName,
        name,
        parts: sorted(parts),
        bonuses: mapValues(bonuses, ({ major, minor }) => ({
          majorIds: sorted(major.map(majorId)),
          identifications: sortedKeys(minor),
        })),
      })),
      bonuses: BONUSES,
      'attack-speeds': Object.entries(HITS_PER_SECOND).map(([id, hitsPerSecond]) => ({ id, hitsPerSecond })),
    }
  },
}

/** Names of abilities that no longer exist but that Wynncraft still sends as links or locks. */
const GONE_ABILITIES = new Set([
  '', ' ', 'bladeStorm', 'boomerang', 'darkArts', 'fluidHealing', 'goombaStomp', 'maskRotation', 'radiantDevotee',
  'ridicule', 'seance', 'sharpHealing', 'timelock', 'warscreamGrade3',
])

/** An ability's description names its archetype on a line of its own, such as "Trapper Archetype". */
const archetypeIn = (description: string[], archetypes: { id: string; name: string }[]) => {
  const lines = plainText(description).split('\n').map((line) => line.trim())
  return archetypes.find(({ name }) => lines.includes(`${name} Archetype`))?.id
}

async function buildAbilities(read: from.Read): Promise<Rows> {
  const rows = { abilities: [] as Row[], archetypes: [] as Row[], aspects: [] as Row[] }
  for (const name of CLASSES) {
    const tree = await read(ENDPOINTS.abilityTree(name))
    const archetypes = Object.entries(tree.archetypes).map(([id, archetype]) => ({
      id,
      name: plainText(archetype.name),
      class: name,
      description: parseText(archetype.description),
      shortDescription: parseText(archetype.shortDescription),
      icon: archetype.icon,
    }))
    const nodes = Object.values(tree.pages).flatMap(Object.entries<(typeof tree.pages)[string][string]>)
    const ids = nodes.map(([id]) => id)
    /** Wynncraft doesn't always write an ID with the same capitals. */
    const spelled = (sent: string) =>
      ids.find((id) => id === sent) ?? ids.find((id) => id.toLowerCase() === sent.toLowerCase()) ?? sent
    /** Wynncraft often names a link or a lock on only one of its two abilities. */
    const onBoth = (id: string, field: 'links' | 'locks') => {
      const all = nodes.flatMap(([key, node]) => {
        const named = (node[field] ?? []).map(spelled)
        return key === id ? named : named.includes(id) ? [key] : []
      })
      return sorted([...new Set(all)].filter((other) => ids.includes(other) || !GONE_ABILITIES.has(other)))
    }
    rows.archetypes.push(...archetypes)
    rows.abilities.push(
      ...nodes.map(([id, node]) => {
        const { ABILITY_POINTS, NODE, ARCHETYPE, COMBAT_LEVEL } = node.requirements
        return {
          id,
          name: plainText(node.name),
          class: name,
          archetype: archetypeIn(node.description, archetypes),
          cost: ABILITY_POINTS,
          requires: {
            abilities: sorted(NODE?.map(spelled)),
            archetype: ARCHETYPE && { id: ARCHETYPE.name, amount: ARCHETYPE.amount },
            combatLevel: COMBAT_LEVEL,
          },
          links: onBoth(id, 'links'),
          blocks: onBoth(id, 'locks'),
          page: node.page,
          position: node.coordinates,
          description: parseText(node.description),
          icon: node.icon,
        }
      }),
    )
    const aspects = await read(ENDPOINTS.aspects(name))
    rows.aspects.push(
      ...aspects.map((aspect) => ({
        id: aspect.internalName,
        name: aspect.name,
        class: aspect.requiredClass,
        rarity: aspect.rarity,
        tiers: Object.values(aspect.tiers).map(({ threshold, description }) => ({
          threshold,
          description: parseText(description),
        })),
        icon: aspect.icon,
      })),
    )
  }
  return rows
}

const abilities: Dataset = {
  name: 'abilities',
  version: 'v1',
  files: {
    abilities: {
      about:
        'Every ability in the five class trees. `cost` is in ability points. ' +
        'The mana a spell costs is only in the text of `description`',
      schema: shapes.Ability,
      sources: CLASSES.map(ENDPOINTS.abilityTree),
      key: byId,
      references: (row) => [
        ...[...row.requires.abilities, ...row.links, ...row.blocks].map((id) => ({ file: 'abilities/abilities', id })),
        ...[row.archetype, row.requires.archetype?.id]
          .filter(Boolean)
          .map((id) => ({ file: 'abilities/archetypes', id })),
      ],
      mutual: (row) => [...row.links, ...row.blocks],
      groups: by('class', 'archetype'),
    },
    archetypes: {
      about: 'The three archetypes of each class. An ID can differ from the name: `blitz` is shown as Riftwalker',
      schema: shapes.Archetype,
      sources: CLASSES.map(ENDPOINTS.abilityTree),
      key: byId,
    },
    aspects: {
      about: 'Aspects and what each tier does',
      schema: shapes.Aspect,
      sources: CLASSES.map(ENDPOINTS.aspects),
      key: byId,
      groups: by('class', 'rarity'),
    },
  },
  build: buildAbilities,
}

const activity = (row: from.UpstreamActivity) => ({
  id: row.internalName,
  name: row.name,
  lore: row.lore === null ? undefined : [row.lore].flat().join('\n'),
  difficulty: present(row.difficulty),
  level: present(row.level),
  length: present(row.length),
  requirements: (row.requirements ?? []).map(({ type, value }) => ({
    type,
    value: typeof value === 'string' && type.endsWith('QUEST') ? questName(value) : value,
  })),
})
const territory = ({ name, location, links, resources }: from.UpstreamTerritory) => {
  const [[x1, z1], [x2, z2]] = [location.start, location.end]
  return {
    id: name,
    name,
    area: { minX: Math.min(x1, x2), minZ: Math.min(z1, z2), maxX: Math.max(x1, x2), maxZ: Math.max(z1, z2) },
    neighbours: sorted(links),
    // Every type is always listed. Only its present rate, which upgrades change, says whether it is made here.
    resources: resources
      .filter(({ generation }) => generation > 0)
      .map(({ type, baseGeneration }) => ({ type, perHour: baseGeneration })),
  }
}

/** Wynncraft has no ID for these, so what tells them apart is one. */
const withId = <Place extends { x: number; y: number; z: number }>(places: Place[], label: (place: Place) => string) =>
  distinct(places).map((place) => ({ id: `${label(place)} ${place.x},${place.y},${place.z}`, ...place }))

const map: Dataset = {
  name: 'map',
  version: 'v1',
  files: {
    markers: {
      about: 'Shops, crafting stations, quests and other icons on the official map',
      schema: shapes.Marker,
      sources: [ENDPOINTS.markers],
      key: byId,
      groups: by('icon'),
    },
    'gathering-nodes': {
      about: 'Every ore, tree, crop and fish',
      schema: shapes.GatheringNode,
      sources: [ENDPOINTS.gatheringNodes],
      key: byId,
      groups: by('resource'),
    },
    'world-events': {
      about: 'World events: where they are, what they need and what they give. Without their next start time',
      schema: shapes.WorldEvent,
      sources: [ENDPOINTS.worldEvents],
      key: byId,
    },
    'time-trials': {
      about: 'Mount time trials: where they are, what they need, and their medals and rewards',
      schema: shapes.TimeTrial,
      sources: [ENDPOINTS.timeTrials],
      key: byId,
      references: (row: z.infer<typeof shapes.TimeTrial>) =>
        row.medals
          .flatMap(({ chests }) => chests.flatMap(({ items }) => items))
          .filter(({ name }) => name === UNREADABLE)
          .map(({ type, code = '' }) => ({ file: type, id: code })),
    },
    camps: { about: 'Lootrun camps', schema: shapes.Camp, sources: [ENDPOINTS.camps], key: byId },
    raids: { about: 'Raids', schema: shapes.Raid, sources: [ENDPOINTS.raids], key: byId },
    territories: {
      about: 'The shape, neighbours and resources of each territory, for a war map. Without who holds it',
      schema: shapes.Territory,
      sources: [ENDPOINTS.territories],
      key: byId,
      references: (row) => row.neighbours.map((id: string) => ({ file: 'map/territories', id })),
      mutual: (row) => row.neighbours,
      groups: (row) => row.resources.map(({ type }: { type: string }) => `${type} territories`),
    },
  },
  async build(read) {
    const place = (row: from.UpstreamActivity & { location: Row | null }) => ({
      ...activity(row),
      location: present(row.location),
    })
    return {
      markers: withId(await read(ENDPOINTS.markers), ({ name, icon }) => `${name} ${icon}`),
      'gathering-nodes': withId(await read(ENDPOINTS.gatheringNodes), ({ resource, type }) => `${resource} ${type}`),
      'world-events': (await read(ENDPOINTS.worldEvents)).map((event) => ({
        ...activity(event),
        rewardsByLevel: event.rewardPerLevel ?? {},
        locations: event.location.map((spot) =>
          Object.fromEntries(Object.entries(spot).filter(([, value]) => value !== null)),
        ),
      })),
      'time-trials': (await read(ENDPOINTS.timeTrials)).map((trial) => ({
        ...place(trial),
        subtitle: present(trial.subtitle),
        region: present(trial.region),
        mounts: trial.mounts,
        timeLimit: present(trial.timeLimit),
        checkpoints: trial.checkpoints,
        medals: trial.medals.map((medal) => ({
          ...medal,
          requiredTime: present(medal.requiredTime),
          chests: medal.chests.map((chest) => ({
            amount: chest.amount,
            items: chest.items.map((item) => ({ ...item, tier: present(item.tier), ...readReward(item.name, item.tier) })),
          })),
        })),
        dailyRewards: {
          ...trial.rewards.daily,
          traits: trial.rewards.daily.traits.map(({ trait, limit }) => ({ trait, limit: present(limit) })),
        },
        rewards: trial.rewards.content,
      })),
      camps: (await read(ENDPOINTS.camps)).map(place),
      raids: (await read(ENDPOINTS.raids)).map(place),
      territories: (await read(ENDPOINTS.territories)).map(territory),
    }
  },
}

const REWARD_FILES: Record<string, string[]> = {
  ITEM: ['items/gear', 'items/charms'],
  TOME: ['items/tomes'],
  ASPECT: ['abilities/aspects'],
  INGREDIENT: ['items/ingredients'],
  CURRENCY: ['items/gear'],
}

/** Rewards that Wynncraft's lists of items don't have, so nothing is wrong when they point nowhere. */
const UNDESCRIBED: Record<string, RegExp> = {
  WARD: /./,
  CURRENCY: /./,
  ITEM: / (Rune|Key)$|^(Ability Shard|Charm of the Corruption)$/,
}
type Reward = z.infer<typeof shapes.LootPool>['rewards'][number]
const isUndescribed = ({ type, tier, name, code }: Reward) =>
  !tier && name !== UNREADABLE && (code !== undefined || (UNDESCRIBED[type]?.test(name) ?? false))

/** Wynncraft names a reward by its shown name when it gives a tier, and by its internal name when it doesn't. */
function describedIn(reward: from.UpstreamReward, lookup: Lookup): (Reference & { name: string }) | undefined {
  const sent = withoutColours(reward.name)
  for (const file of REWARD_FILES[reward.type] ?? []) {
    const rows = lookup(file)
    const tier = reward.tier?.toLowerCase()
    const named = rows.filter((row) => row.name === sent && (row.tier ?? row.rarity) === tier)
    const row = tier
      ? (named.find((row) => row.id === sent) ?? (named.length === 1 ? named[0] : undefined))
      : rows.find((row) => row.id === sent)
    if (row) return { file, id: String(row.id), name: String(row.name) }
  }
  return undefined
}

const loot: Dataset = {
  name: 'loot',
  version: 'v1',
  rotates: true,
  files: {
    pools: {
      about: 'What each lootrun camp and raid drops now. It rotates, so look at how old it is',
      schema: shapes.LootPool,
      sources: [ENDPOINTS.lootPools],
      key: byId,
      references: (row: z.infer<typeof shapes.LootPool>) =>
        row.rewards
          .filter((reward) => reward.id || !isUndescribed(reward))
          .map((reward) => ({
            file: reward.file ?? reward.type,
            // Not the bare name, which can be the ID of something else.
            id: reward.id ?? `${reward.code ?? reward.name} (${reward.tier ?? 'no tier'})`,
          })),
      groups: (row: z.infer<typeof shapes.LootPool>) =>
        row.rewards.flatMap(({ type, tier }) => [`rewards in ${row.id}`, `${tier ?? 'other'} ${type} rewards`]),
    },
  },
  async build(read, lookup) {
    const pools = await read(ENDPOINTS.lootPools)
    const order = (reward: from.UpstreamReward) =>
      [reward.type, reward.tier, reward.name, reward.shiny, reward.amount, reward.always].join('|')
    return {
      pools: pools.map((pool) => ({
        id: pool.internalName,
        name: pool.name,
        type: pool.type,
        rewards: pool.rewards
          .toSorted((a, b) => compare(order(a), order(b)))
          .map((reward) => ({
            ...reward,
            tier: present(reward.tier),
            ...(describedIn(reward, lookup) ?? readReward(reward.name, reward.tier)),
          })),
      })),
    }
  },
}

/** A dataset that points at another one comes after it. */
export const DATASETS: Dataset[] = [items, abilities, map, loot, wynntils, noncommercial]

export const sortRows = (file: DataFile, rows: Row[]) =>
  rows.toSorted((a, b) => compare(file.key(a), file.key(b)))
