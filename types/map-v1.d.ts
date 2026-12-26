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
  /** Such as "COPPER" */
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
  /** As Wynncraft gives it: inside the raid. The entrance is in markers.json, with the raid's name */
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
        name: string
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
