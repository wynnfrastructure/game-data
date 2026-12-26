// SPDX-License-Identifier: MIT
// Written by "npm run schemas". Change src/schemas.ts instead.

/** One ability in a class tree */
export type Ability = {
  /** Wynncraft's own key for the ability */
  id: string
  name: string
  /** archer, assassin, mage, shaman or warrior */
  class: string
  /** The archetype it counts towards, an ID in archetypes.json */
  archetype?: string
  /** Ability points */
  cost: number
  requires: {
    /** IDs of abilities that must be unlocked */
    abilities: Array<string>
    archetype?: {
      id: string
      amount: number
    }
    combatLevel?: number
  }
  /** IDs of the abilities it is joined to in the tree */
  links: Array<string>
  /** IDs of abilities that can't be used together with it. A lock is always on both abilities */
  blocks: Array<string>
  page: number
  /** On its page: x 1 to 9, y 1 to 6 */
  position: {
    x: number
    y: number
  }
  description: Array<Text>
  icon: Icon
}

export type Archetype = {
  /** Wynncraft's own key for the archetype */
  id: string
  name: string
  /** archer, assassin, mage, shaman or warrior */
  class: string
  description: Array<Text>
  shortDescription: Array<Text>
  icon: Icon
}

export type Aspect = {
  /** Wynncraft's own key for the aspect */
  id: string
  name: string
  /** archer, assassin, mage, shaman or warrior */
  class: string
  rarity: string
  tiers: Array<{
    /** How many of this aspect the tier needs */
    threshold: number
    description: Array<Text>
  }>
  icon: Icon
}

export type Icon = {
  /** "attribute" for a Minecraft item with model data, "skin" for a player head */
  format: string
  value: string | {
    /** The Minecraft item */
    id: string
    name: string
    customModelData: number | {
      rangeDispatch: Array<number>
      select?: Array<string>
    }
  }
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
