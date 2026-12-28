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
  requires: AbilityRequires
  /** IDs of the abilities it is joined to in the tree */
  links: Array<string>
  /** IDs of abilities that can't be used together with it. A lock is always on both abilities */
  blocks: Array<string>
  page: number
  position: AbilityPosition
  description: Array<Text>
  icon: Icon
}

/** On its page: x 1 to 9, y 1 to 6 */
export type AbilityPosition = {
  x: number
  y: number
}

export type AbilityRequires = {
  /** IDs of abilities that must be unlocked */
  abilities: Array<string>
  archetype?: AbilityRequiresArchetype
  combatLevel?: number
}

export type AbilityRequiresArchetype = {
  id: string
  amount: number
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
  tiers: Array<AspectTier>
  icon: Icon
}

export type AspectTier = {
  /** How many of this aspect the tier needs */
  threshold: number
  description: Array<Text>
}

export type CustomModelData = {
  rangeDispatch: Array<number>
  select?: Array<string>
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
