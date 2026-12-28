// SPDX-License-Identifier: MIT
// Written by "npm run schemas". Change src/schemas.ts instead.
//
// The licence above is for these types. For the data:
// This data is not MIT. It is under CC BY-NC-SA 4.0 (https://creativecommons.org/licenses/by-nc-sa/4.0/): give credit, make no commercial use of it, and share your changes under the same licence. Credit goes to the authors of the Wynncraft Wiki (https://wynncraft.wiki.gg/) and to Wynntils (https://github.com/Wynntils/Static-Storage). We changed the form. More is in /noncommercial/LICENSE.txt.

/** An item that has no source in Wynncraft's API, with the places it comes from */
export type ItemSources = {
  /** The file that has the item, such as "items/gear" */
  file: string
  /** Its ID in that file */
  id: string
  sources: Array<ItemSourcesSource>
}

export type ItemSourcesSource = {
  /** Such as "raid" or "merchant". The same words as `types` in `dropSource` of gear, and some more */
  type: string
  /** Of the place, enemy, quest or event. Missing when there is no single one */
  name?: string
}

/** A task that a lootrun can lead to */
export type LootrunTask = {
  /** Made from its name and place. It changes when one of them does */
  id: string
  name: string
  /** The ID of its lootrun camp in map/camps.json, which is also the one in loot/pools.json */
  camp: string
  /** What to do there, such as "loot" */
  type: string
  location: Place
}

export type Place = {
  x: number
  y: number
  z: number
}
