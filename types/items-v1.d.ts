// SPDX-License-Identifier: MIT
// Written by "npm run schemas". Change src/schemas.ts instead.

export type AttackSpeed = {
  /** Wynncraft's own key, as in the `attackSpeed` of gear */
  id: string
  /** The average damage times this is `averageDps` */
  hitsPerSecond: number
}

export type Bonus = {
  /** Wynncraft's own key, as in the `identifications` of items and sets and the `base` of charms */
  id: string
  /** As the game shows it. For a spell cost, items show the name of the spell instead, such as "Heal Cost". X-Y stands for the levels on the charm, which Wynncraft's API doesn't give */
  label: string
  /** What comes right after the number, such as "%", "/3s" or " tier" with a space. Missing when there is none */
  unit?: string
  /** True for spell costs and for damage taken from mobs. The best roll of a spell cost is its `max`, and of damage taken its `min` */
  lowerIsBetter: boolean
  /** Its place among the lines of an item in the game, from 1 */
  order: number
  /** Its number in items shared from Wynntils. Missing when Wynntils has none */
  wynntilsNumber?: number
}

export type ChangedField = {
  from?: unknown
  to?: unknown
}

export type Charm = {
  /** Wynncraft's internal name. It stays the same when the shown name changes */
  id: string
  /** The name shown in the game. Two items can share one */
  name: string
  /** Names that it was shown with before, the oldest first. They come from our own versions, so nothing from before game version 2.2.7_5 is here. Such a name can belong to another item now: "Paradox" is the name of the item with the ID "One For All", and the ID of the one called "Dragon Dance". So look for an item by its present name first */
  earlierNames: Array<EarlierName>
  tier: string
  /** The combat level it needs */
  level: number
  /** What it always gives */
  base: Record<string, Stat>
  /** The bonuses it gives, by name */
  identifications: Record<string, Stat>
  /** Such as "untradable". Missing when there is none */
  restriction?: string
  /** Where it drops, such as "normal", "lootchest" or "never" */
  dropRestriction: string
  allowCraftsman?: boolean
  emblem: string
  icon: Icon
}

export type CustomModelData = {
  rangeDispatch: Array<number>
  select?: Array<string>
}

export type DropSource = {
  /** Such as "raid" or "merchant" */
  types: Array<string>
  name?: string
  event?: string
  /** Missing when it has no single place, such as for guild rewards */
  location?: DropSourceLocation
}

export type DropSourceLocation = {
  x: number
  y: number
  z: number
  radius?: number
}

export type EarlierName = {
  name: string
  /** The game version in which we first saw another name */
  until: string
}

export type EnemyDrop = {
  /** The enemy, without colour codes */
  name: string
  /** Empty when Wynncraft doesn't say where */
  locations: Array<EnemyDropLocation>
}

export type EnemyDropLocation = {
  x: number
  y: number
  z: number
  radius: number
}

/** A weapon, a piece of armour or an accessory */
export type Gear = {
  /** Wynncraft's internal name. It stays the same when the shown name changes */
  id: string
  /** The name shown in the game. Two items can share one */
  name: string
  /** Only for ascended mythics, such as "Ascended Warp" for the ID "Masterwork Warp". The item itself shows only "Warp" in the game, but items shared from Wynntils say "Ascended Warp". Before version 4.2.15 of Wynntils they said "Masterwork Warp" */
  otherName?: string
  /** Names that it was shown with before, the oldest first. They come from our own versions, so nothing from before game version 2.2.7_5 is here. Such a name can belong to another item now: "Paradox" is the name of the item with the ID "One For All", and the ID of the one called "Dragon Dance". So look for an item by its present name first */
  earlierNames: Array<EarlierName>
  /** weapon, armour or accessory */
  type: string
  /** Such as "bow", "helmet" or "ring" */
  subType: string
  tier: string
  /** The combat level it needs */
  level: number
  /** The only class that can use it */
  class?: string
  /** The quest it needs, written as in the requirements in map/v1 */
  quest?: string
  /** The skill points it needs */
  skillPoints: Record<string, number>
  attackSpeed?: string
  averageDps?: number
  powderSlots?: number
  elements: Array<string>
  /** Damage, health and defences before any bonus */
  base: Record<string, Stat>
  /** The bonuses it gives, by name */
  identifications: Record<string, Stat>
  /** True when there is nothing to identify: you get it identified, or none of its bonuses vary */
  identified: boolean
  /** By ID, such as "PHANTOM_SLIP". Wynncraft uses these IDs for sets. For gear it gives only the shown name, so we make the ID from that: in capitals, without apostrophes, and with _ between words */
  majorIds: Record<string, GearMajorId>
  /** IDs in sets.json */
  sets: Array<string>
  /** Such as "untradable". Missing when there is none */
  restriction?: string
  /** Where it drops, such as "normal", "lootchest" or "never" */
  dropRestriction: string
  dropSource?: DropSource
  allowCraftsman?: boolean
  lore: Array<Text>
  emblem: string
  icon: Icon
}

export type GearMajorId = {
  /** The name shown in the game */
  name: string
  description: Array<Text>
}

export type History = {
  notice: string
  /** The times that we have copies of, and where they are from */
  recorded: Array<HistoryRecorded>
  /** What isn't listed, although it differs between two copies, with the reason */
  leftOut: Array<LeftOut>
  /** Every item that was added, removed or changed, or that has `firstSeenAt`. One that is not here stayed the same, except for what `leftOut` names */
  items: Array<ItemHistory>
}

export type HistoryChange = {
  what: 'added' | 'removed' | 'changed'
  /** When we last know that it was still as before. It happened between this time and `seenAt` */
  after: string
  /** When we first saw it like this */
  seenAt: string
  /** The newest version in the Wynncraft news at `seenAt`. Missing before October 2025, because the news goes back no further */
  gameVersion?: string
  /** By path in the row, as in changelog.json. A missing "from" or "to" means the field was not there. Only for "changed" */
  fields?: Record<string, ChangedField>
}

export type HistoryRecorded = {
  files: Array<string>
  /** The first copy. What an item was like before is unknown */
  from: string
  /** The last copy. Missing for the one that goes on */
  until?: string
  source: string
}

export type Icon = {
  /** "attribute" for a Minecraft item with model data, "skin" for a player head */
  format: string
  value: string | IconItem
}

export type IconItem = {
  /** The Minecraft item */
  id: string
  name: string
  customModelData: number | CustomModelData
}

export type Ingredient = {
  /** Wynncraft's internal name. It stays the same when the shown name changes */
  id: string
  /** The name shown in the game. Two items can share one */
  name: string
  /** Names that it was shown with before, the oldest first. They come from our own versions, so nothing from before game version 2.2.7_5 is here. Such a name can belong to another item now: "Paradox" is the name of the item with the ID "One For All", and the ID of the one called "Dragon Dance". So look for an item by its present name first */
  earlierNames: Array<EarlierName>
  /** TIER_0 to TIER_3, the stars it has */
  tier: string
  /** The crafting level it needs */
  level: number
  /** The professions that can use it */
  skills: Array<string>
  /** The bonuses it gives, by name */
  identifications: Record<string, Stat>
  /** Changes to crafted gear only. durabilityModifier is in thousandths: -1000 is one point less */
  itemOnly: Record<string, number>
  /** Changes to food, potions and scrolls only */
  consumableOnly: Record<string, number>
  /** How much stronger, in percent, it makes ingredients around it */
  positionModifiers: Record<string, number>
  droppedBy: Array<EnemyDrop>
  emblem: string
  icon: Icon
}

export type ItemHistory = {
  /** The file that has or had the item, such as "gear" for gear.json */
  file: string
  /** The same ID as in that file. Before Wynn 2.0 it is the name, because items had no ID then */
  id: string
  /** The name it is shown with now, or was when it went */
  name: string
  /** The time of the first copy with this item, when we can't tell if it was added then. An older copy had another item with the same shown name, and could only hold one of them */
  firstSeenAt?: string
  /** The oldest first. Empty for an item that is only here because of `firstSeenAt` */
  changes: Array<HistoryChange>
}

export type ItemSet = {
  /** Wynncraft's internal name. It stays the same when the shown name changes */
  id: string
  /** The name shown in the game */
  name: string
  /** IDs in gear.json. Empty for sets whose parts Wynncraft doesn't list */
  parts: Array<string>
  /** The total bonus, by how many parts are worn */
  bonuses: Record<string, ItemSetBonus>
}

export type ItemSetBonus = {
  /** IDs in major-ids.json */
  majorIds: Array<string>
  identifications: Record<string, number>
}

export type LeftOut = {
  files: Array<string>
  /** Paths in the row, with everything below them. * stands for any key */
  fields: Array<string>
  /** Changes seen from this time on are left out. Missing for: from the start */
  from?: string
  /** The last time that this counts for. Missing for: until today */
  until?: string
  reason: string
}

export type MajorId = {
  /** Such as "PHANTOM_SLIP", the same as on gear and on sets. How it is made for gear is said there */
  id: string
  /** The name shown in the game. Missing when only sets have it, because Wynncraft gives no more than an ID there */
  name?: string
  /** What it does, in words. Missing for the same ones as `name`, and for the same reason */
  description?: Array<Text>
}

/** A refined gathering material, used in recipes */
export type Material = {
  /** Wynncraft's internal name. It stays the same when the shown name changes */
  id: string
  /** The name shown in the game. Two items can share one */
  name: string
  /** Names that it was shown with before, the oldest first. They come from our own versions, so nothing from before game version 2.2.7_5 is here. Such a name can belong to another item now: "Paradox" is the name of the item with the ID "One For All", and the ID of the one called "Dragon Dance". So look for an item by its present name first */
  earlierNames: Array<EarlierName>
  /** The profession that gathers it */
  subType: string
  /** The gathering level it needs */
  level: number
  /** The chance of each tier, as Wynncraft gives it */
  chances: Record<string, number>
  lore: Array<Text>
  emblem: string
  icon: Icon
}

export type Range = {
  min: number
  max: number
}

export type Recipe = {
  /** Wynncraft's internal name. It stays the same when the shown name changes */
  id: string
  /** What it makes, such as "boots" or "food" */
  type: string
  /** The profession that crafts it */
  skill: string
  level: WholeRange
  materials: Array<RecipeMaterial>
  /** Missing for rings, bracelets and necklaces */
  healthOrDamage?: Range
  /** In thousandths: 1000 is one point. Only for gear */
  durability?: Range
  /** In seconds. Only for food, potions and scrolls */
  duration?: Range
  /** The duration when no ingredient is used */
  basicDuration?: Range
  xp: number
}

export type RecipeMaterial = {
  /** An ID in materials.json */
  material: string
  amount: number
}

/** For a bonus, min is the worst roll, max the best and raw the value before rolling. A cost has a higher min than max. For weapon damage and for ingredients, min and max are the range, and raw is only the same as min. All three are equal when the value never varies */
export type Stat = {
  min: number
  max: number
  raw: number
}

/** A piece of text in one style. Join every `text` for the plain text */
export type Text = {
  text: string
  /** Like #ffaa00 */
  color?: string
  bold?: boolean
  italic?: boolean
  underline?: boolean
  strikethrough?: boolean
  /** Only for text that needs another Wynncraft font, such as the icons in "common" */
  font?: string
}

export type Tome = {
  /** Wynncraft's internal name. It stays the same when the shown name changes */
  id: string
  /** The name shown in the game. Two items can share one */
  name: string
  /** Names that it was shown with before, the oldest first. They come from our own versions, so nothing from before game version 2.2.7_5 is here. Such a name can belong to another item now: "Paradox" is the name of the item with the ID "One For All", and the ID of the one called "Dragon Dance". So look for an item by its present name first */
  earlierNames: Array<EarlierName>
  /** Such as "weapon_tome" */
  subType: string
  tier: string
  /** The combat level it needs */
  level: number
  /** Only for what looks like an old copy of another tome: the ID of the tome that has this name now. Players can still own a copy. Its other values are nearly always the same */
  oldCopyOf?: string
  /** The bonuses it gives, by name */
  identifications: Record<string, Stat>
  /** Such as "untradable". Missing when there is none */
  restriction?: string
  /** Where it drops, such as "normal", "lootchest" or "never" */
  dropRestriction: string
  dropSource?: DropSource
  allowCraftsman?: boolean
  emblem: string
  icon: Icon
}

/** A gathering tool */
export type Tool = {
  /** Wynncraft's internal name. It stays the same when the shown name changes */
  id: string
  /** The name shown in the game. Two items can share one */
  name: string
  /** Names that it was shown with before, the oldest first. They come from our own versions, so nothing from before game version 2.2.7_5 is here. Such a name can belong to another item now: "Paradox" is the name of the item with the ID "One For All", and the ID of the one called "Dragon Dance". So look for an item by its present name first */
  earlierNames: Array<EarlierName>
  /** axe, pickaxe, rod or scythe */
  subType: string
  tier: string
  /** The gathering level it needs */
  level: number
  gatheringSpeed: number
  /** In points, not in thousandths as for recipes and ingredients */
  durability: number
  /** Such as "untradable". Missing when there is none */
  restriction?: string
  /** Where it drops, such as "normal", "lootchest" or "never" */
  dropRestriction: string
  allowCraftsman?: boolean
  emblem: string
  icon: Icon
}

export type WholeRange = {
  min: number
  max: number
}
