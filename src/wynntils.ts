import { z } from 'zod'
import type { Dataset, Lookup, Row } from './datasets.ts'
import * as shapes from './schemas.ts'
import type { Read } from './wynncraft.ts'

const table = <Schema extends z.ZodType>(name: string, schema: Schema) => ({
  url: `https://raw.githubusercontent.com/Wynntils/Static-Storage/main/Data-Storage/${name}.json`,
  schema,
})

/** Horses and adasaurs show ALTITUDE as Jump Height. Wynntils lists both, and Wynncraft's API says ALTITUDE for every mount. */
const mountStats = z
  .record(z.string(), z.number())
  .refine(({ ALTITUDE, JUMP_HEIGHT }) => ALTITUDE === JUMP_HEIGHT, 'ALTITUDE and JUMP_HEIGHT are no longer the same')

/** Only tables whose history names no other source. MAINTAINING.md says which ones do. */
export const TABLES = {
  /** By kind, such as PAPER, and then by the level of the material. */
  mountFood: table('mount_food', z.record(z.string(), z.record(z.string(), z.object({ mountStats })))),
  mountColours: table(
    'mount_colors',
    z.array(
      z.object({
        id: z.number(),
        key: z.string(),
        displayName: z.string(),
        mounts: z.array(z.object({ mount: z.string(), type: z.string() })),
      }),
    ),
  ),
  shinyStats: table(
    'shiny_stats',
    z.array(z.object({ id: z.number(), key: z.string(), displayName: z.string(), statUnit: z.literal('raw') })),
  ),
  seaskipperDestinations: table(
    'seaskipper_destinations',
    z.array(
      z.object({
        destination: z.string(),
        combatLevel: z.number(),
        startX: z.number(),
        startZ: z.number(),
        endX: z.number(),
        endZ: z.number(),
      }),
    ),
  ),
}

const byId = (row: { id: string }) => row.id

/** The kind of a material is the last word of its name, such as Paper. */
function mountFood(food: z.infer<typeof TABLES.mountFood.schema>, materials: Row[]) {
  const kindAndLevel = ({ name, level }: Row) => `${String(name).split(' ').at(-1)?.toUpperCase()} ${level}`
  return Object.entries(food).flatMap(([kind, levels]) =>
    Object.entries(levels).flatMap(([level, { mountStats }]) => {
      const { JUMP_HEIGHT, ...traits } = mountStats
      const ids = materials.filter((material) => kindAndLevel(material) === `${kind} ${level}`).map(({ id }) => id)
      return (ids.length > 0 ? ids : [`${kind} ${level}`]).map((id) => ({ id, traits }))
    }),
  )
}

/** A dataset of its own, so that trouble at Wynntils never holds back what comes from Wynncraft. */
export const wynntils: Dataset = {
  name: 'wynntils',
  version: 'v1',
  credit: "These tables are from Wynntils' Static-Storage. Their licence is in /LICENSE-WYNNTILS.txt.",
  files: {
    'mount-food': {
      about: 'How much each material upgrades a mount that eats it. From Wynntils',
      schema: shapes.MountFood,
      sources: [TABLES.mountFood],
      key: byId,
      references: ({ id }) => [{ file: 'items/materials', id }],
    },
    'mount-colours': {
      about: 'The colours of mounts, with their numbers in items shared from Wynntils. From Wynntils',
      schema: shapes.MountColour,
      sources: [TABLES.mountColours],
      key: byId,
    },
    'shiny-stats': {
      about: 'What a shiny mythic can count, with its number in items shared from Wynntils. From Wynntils',
      schema: shapes.ShinyStat,
      sources: [TABLES.shinyStats],
      key: byId,
    },
    'seaskipper-destinations': {
      about: 'Where the V.S.S. Seaskipper sails to. From Wynntils',
      schema: shapes.SeaskipperDestination,
      sources: [TABLES.seaskipperDestinations],
      key: byId,
    },
  },
  async build(read: Read, lookup: Lookup) {
    return {
      'mount-food': mountFood(await read(TABLES.mountFood), lookup('items/materials')),
      'mount-colours': (await read(TABLES.mountColours)).map(({ id, key, displayName, mounts }) => ({
        id: key,
        name: displayName,
        wynntilsNumber: id,
        mounts,
      })),
      'shiny-stats': (await read(TABLES.shinyStats)).map(({ id, key, displayName }) => ({
        id: key,
        label: displayName,
        wynntilsNumber: id,
      })),
      'seaskipper-destinations': (await read(TABLES.seaskipperDestinations)).map((one) => ({
        id: one.destination,
        name: one.destination,
        level: one.combatLevel,
        area: {
          minX: Math.min(one.startX, one.endX),
          minZ: Math.min(one.startZ, one.endZ),
          maxX: Math.max(one.startX, one.endX),
          maxZ: Math.max(one.startZ, one.endZ),
        },
      })),
    }
  },
}
