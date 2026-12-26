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

export type Range = {
  min: number
  max: number
}

/** Names of quests are written as in items/v1 */
export type Requirement = {
  /** Such as "COMBAT_LEVEL" or "QUEST" */
  type: string
  value: string | number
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
  medals: Array<{
    name: string
    /** Seconds */
    requiredTime?: number
    experience: number
    emeralds: Range
    chests: Array<{
      amount: Range
      items: Array<{
        /** The name to show. "Unknown reward" when Wynncraft only gives a code that we can't read */
        name: string
        /** What Wynncraft sends when it gives no name, such as "GROOT IngredientBag1". Two rewards can share a name and differ only here, such as the crafter bags of two raids */
        code?: string
        type: string
        tier?: string
        amount: number
      }>
    }>
  }>
  dailyRewards: {
    experience: number
    emeralds: Range
    traits: Array<{
      trait: string
      limit?: number
    }>
  }
  /** Reward text from the Content Book */
  rewards: Array<string>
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
  locations: Array<{
    event?: Place
    spawn?: Place
    reward?: Place
    radius?: number
    spawnRadius?: number
  }>
}
