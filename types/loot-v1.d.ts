// SPDX-License-Identifier: MIT
// Written by "npm run schemas". Change src/schemas.ts instead.

/** What a lootrun camp or a raid gives now. The rewards rotate, so an old copy is wrong. `fetchedAt` in manifest.json says how old this one is */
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
  /** The name to show. "Unknown reward" when Wynncraft only gives a code that we can't read */
  name: string
  /** What Wynncraft sends when it gives no name, such as "GROOT IngredientBag1". Two rewards can share a name and differ only here, such as the crafter bags of two raids */
  code?: string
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
