import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import type { z } from 'zod'
import type * as shapes from '../src/schemas.ts'
import { schemaFiles } from '../src/write-schemas.ts'
import type * as abilities from '../types/abilities-v1.d.ts'
import type * as items from '../types/items-v1.d.ts'
import type * as loot from '../types/loot-v1.d.ts'
import type * as common from '../types/manifest.d.ts'
import type * as map from '../types/map-v1.d.ts'
import type * as noncommercial from '../types/noncommercial-v1.d.ts'
import type * as wynntils from '../types/wynntils-v1.d.ts'

test('the published schemas and types match the code', async () => {
  for (const [path, content] of Object.entries(schemaFiles()))
    assert.equal(await readFile(join(import.meta.dirname, '..', path), 'utf8'), content, `Run npm run schemas: ${path}`)
})

test('schemas let new fields through', () => {
  for (const [path, content] of Object.entries(schemaFiles()))
    assert.doesNotMatch(content, /"additionalProperties": false/, path)
})

type Same<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false
type In<Name extends keyof typeof shapes> = z.infer<(typeof shapes)[Name]>

/** Only compiles while the written types say the same as the schemas. */
export const same: [
  Same<items.Gear, In<'Gear'>>,
  Same<items.Tool, In<'Tool'>>,
  Same<items.Ingredient, In<'Ingredient'>>,
  Same<items.Material, In<'Material'>>,
  Same<items.Recipe, In<'Recipe'>>,
  Same<items.ItemSet, In<'ItemSet'>>,
  Same<items.Tome, In<'Tome'>>,
  Same<items.Charm, In<'Charm'>>,
  Same<items.MajorId, In<'MajorId'>>,
  Same<items.Bonus, In<'Bonus'>>,
  Same<items.AttackSpeed, In<'AttackSpeed'>>,
  Same<items.History, In<'History'>>,
  Same<abilities.Ability, In<'Ability'>>,
  Same<abilities.Archetype, In<'Archetype'>>,
  Same<abilities.Aspect, In<'Aspect'>>,
  Same<map.Marker, In<'Marker'>>,
  Same<map.GatheringNode, In<'GatheringNode'>>,
  Same<map.WorldEvent, In<'WorldEvent'>>,
  Same<map.TimeTrial, In<'TimeTrial'>>,
  Same<map.Camp, In<'Camp'>>,
  Same<map.Raid, In<'Raid'>>,
  Same<map.Territory, In<'Territory'>>,
  Same<loot.LootPool, In<'LootPool'>>,
  Same<wynntils.MountFood, In<'MountFood'>>,
  Same<wynntils.MountColour, In<'MountColour'>>,
  Same<wynntils.ShinyStat, In<'ShinyStat'>>,
  Same<wynntils.SeaskipperDestination, In<'SeaskipperDestination'>>,
  Same<noncommercial.ItemSources, In<'ItemSources'>>,
  Same<noncommercial.LootrunTask, In<'LootrunTask'>>,
  Same<common.Index, In<'Index'>>,
  Same<common.Manifest, In<'Manifest'>>,
  Same<common.Changelog, In<'Changelog'>>,
  Same<common.Correction, In<'Correction'>>,
] = [true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true]
