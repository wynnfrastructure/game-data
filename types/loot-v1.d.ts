// SPDX-License-Identifier: MIT
// Written by "npm run schemas". Change src/schemas.ts instead.

export type LootPool = {
  /** Wynncraft's own key, the same as in camps.json and raids.json */
  id: string
  name: string
  /** CAMP or RAID */
  type: string
  /** What a player at the highest level can get. Raids give lower levels something else */
  rewards: Array<Reward>
}

export type Reward = {
  /** ITEM, TOME, ASPECT, INGREDIENT, WARD or CURRENCY */
  type: string
  name: string
  /** Where the reward is described, such as "items/gear" */
  file?: string
  /** Its ID in that file. Missing for things Wynncraft doesn't list, such as keys */
  id?: string
  tier?: string
  amount: number
  /** Given without any luck or choice */
  always: boolean
  shiny?: boolean
}
