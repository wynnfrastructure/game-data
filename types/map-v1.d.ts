// SPDX-License-Identifier: MIT
// Written by "npm run schemas". Change src/schemas.ts instead.

/** A lootrun camp. What it drops is in loot/v1 */
export type Camp = {
  /** Wynncraft's own key */
  id: string
  name: string
  lore?: string
  difficulty?: string
  level?: number
  length?: string
  requirements: Array<Requirement>
  location?: Place
}

export type GatheringNode = {
  /** Made by us from the resource, the type and the place, as Wynncraft gives them. It stays the same when we correct one of them, and changes when Wynncraft does */
  id: string
  /** Such as "COPPER". Wynncraft doesn't say whether a node is ore, a tree, a crop or fish. Most names make it clear, but two don't: "DERNIC" can be all four, and "MOLTEN" can be ore or fish */
  resource: string
  /** NODE, WALL or CORNER */
  type: string
  /** The gathering level it needs */
  level: number
  x: number
  y: number
  z: number
  angle: number
}

/** A place on the official map */
export type Marker = {
  /** Made by us from the name, the icon and the place, as Wynncraft gives them. It stays the same when we correct one of them, and changes when Wynncraft does */
  id: string
  name: string
  icon: string
  x: number
  y: number
  z: number
}

export type Place = {
  x: number
  y: number
  z: number
}

/** What it drops is in loot/v1 */
export type Raid = {
  /** Wynncraft's own key */
  id: string
  name: string
  lore?: string
  difficulty?: string
  level?: number
  length?: string
  requirements: Array<Requirement>
  /** As Wynncraft gives it: inside the raid. Most entrances are in markers.json, with the raid's name. The one of Orphion's Nexus of Light isn't, because Wynncraft leaves it out */
  location?: Place
}

/** Names of quests are written as in items/v1 */
export type Requirement = {
  /** Such as "COMBAT_LEVEL" or "QUEST" */
  type: string
  value: string | number
}

/** A territory that guilds fight for. Who holds it now is not here */
export type Territory = {
  /** The same as `name`, which is what Wynncraft's list of territories and other APIs use */
  id: string
  name: string
  /** A rectangle on the map, from its north-west corner to its south-east corner */
  area: TerritoryArea
  /** IDs of the territories it is joined to by a trading route */
  neighbours: Array<string>
  /** What it makes */
  resources: Array<TerritoryResource>
}

export type TerritoryArea = {
  minX: number
  minZ: number
  maxX: number
  maxZ: number
}

export type TerritoryResource = {
  /** EMERALD, ORE, WOOD, FISH or CROP */
  type: string
  /** Before any upgrade of the guild that holds it */
  perHour: number
}

export type TimeTrial = {
  /** Wynncraft's own key */
  id: string
  name: string
  lore?: string
  difficulty?: string
  level?: number
  length?: string
  requirements: Array<Requirement>
  subtitle?: string
  region?: string
  location?: Place
  mounts: Array<string>
  /** Seconds */
  timeLimit?: number
  checkpoints: number
  medals: Array<TimeTrialMedal>
  dailyRewards: TimeTrialDailyRewards
  /** Reward text from the Content Book */
  rewards: Array<string>
}

export type TimeTrialDailyRewards = {
  experience: number
  emeralds: WholeRange
  traits: Array<TimeTrialDailyRewardsTrait>
}

export type TimeTrialDailyRewardsTrait = {
  trait: string
  limit?: number
}

export type TimeTrialMedal = {
  name: string
  /** Seconds */
  requiredTime?: number
  experience: number
  emeralds: WholeRange
  chests: Array<TimeTrialMedalChest>
}

export type TimeTrialMedalChest = {
  amount: WholeRange
  items: Array<TimeTrialMedalChestItem>
}

export type TimeTrialMedalChestItem = {
  /** The name to show. "Unknown reward" when Wynncraft only gives a code that we can't read */
  name: string
  /** What Wynncraft sends when it gives no name, such as "GROOT IngredientBag1". Two rewards can share a name and differ only here, such as the crafter bags of two raids */
  code?: string
  type: string
  tier?: string
  amount: number
}

export type WholeRange = {
  min: number
  max: number
}

export type WorldEvent = {
  /** Wynncraft's own key */
  id: string
  name: string
  lore?: string
  difficulty?: string
  /** The level of the event itself, which the game shows. The level that a player needs is the "COMBAT_LEVEL" in `requirements`, and is mostly lower */
  level?: number
  length?: string
  requirements: Array<Requirement>
  /** Reward text, by the level from which it applies */
  rewardsByLevel: Record<string, Array<string>>
  locations: Array<WorldEventLocation>
}

export type WorldEventLocation = {
  event?: Place
  spawn?: Place
  reward?: Place
  radius?: number
  spawnRadius?: number
}
