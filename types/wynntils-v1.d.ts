// SPDX-License-Identifier: MIT
// Written by "npm run schemas". Change src/schemas.ts instead.
//
// The licence above is for these types. For the data:
// These tables are from Wynntils' Static-Storage. Their licence is in /LICENSE-WYNNTILS.txt.

export type MountColour = {
  /** Wynntils' own key. Wynncraft's API doesn't have the colours */
  id: string
  name: string
  /** Its number in items shared from Wynntils */
  wynntilsNumber: number
  /** The mounts that can have it, and as which of their two colours */
  mounts: Array<MountColourMount>
}

export type MountColourMount = {
  /** horse, wyvern or adasaur */
  mount: string
  /** primary or secondary */
  type: string
}

/** What a material gives a mount that eats it */
export type MountFood = {
  /** An ID in items/materials.json */
  id: string
  /** By trait, written as in the `dailyRewards` of map/time-trials.json. Horses and adasaurs show ALTITUDE as Jump Height */
  traits: Record<string, number>
}

/** A place that the V.S.S. Seaskipper sails to. Its dock is the marker called "Seaskipper Fast Travel" inside `area` */
export type SeaskipperDestination = {
  /** The same as `name` */
  id: string
  /** As on the boat pass */
  name: string
  /** The combat level that Wynntils shows for it. We don't know whether the game asks for it */
  level: number
  /** A rectangle on the map, from its north-west corner to its south-east corner */
  area: TerritoryArea
}

/** Something that a shiny mythic can count, such as "Raids Won" */
export type ShinyStat = {
  /** Wynntils' own key. Wynncraft's API doesn't have these */
  id: string
  /** As the game shows it */
  label: string
  /** Its number in items shared from Wynntils */
  wynntilsNumber: number
}

export type TerritoryArea = {
  minX: number
  minZ: number
  maxX: number
  maxZ: number
}
