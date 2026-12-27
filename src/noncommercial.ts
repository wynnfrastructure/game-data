import { z } from 'zod'
import type { Dataset, Lookup, Row } from './datasets.ts'
import * as shapes from './schemas.ts'
import type { Read } from './wynncraft.ts'
import { table } from './wynntils.ts'

/** A fact fits in a name. Sentences and links of the wiki don't go in. */
const fact = z.string().regex(/^(?!.*:\/\/).{1,60}$/, 'This is a link or a sentence, not a name')

export const CONTENT_OF_THE_WIKI = {
  /** By the name that the Wynntils mod shows. */
  itemSources: table('item_obtain_v2', z.record(z.string(), z.array(z.object({ type: z.string(), name: fact.optional() })))),
  lootrunTasks: table(
    'lootrun_tasks_named_v2',
    z.record(
      z.string(),
      z.array(
        z.object({
          name: fact,
          taskType: z.string(),
          location: z.object({ x: z.number(), y: z.number(), z: z.number() }),
        }),
      ),
    ),
  ),
}

const FILES = ['items/gear', 'items/tomes', 'items/charms', 'items/ingredients']
/** In Wynntils' table, but not in Wynncraft's API. */
const NOT_LISTED = ['Charm of the Corruption', 'Inhibitor']

/** Wynncraft's own word counts, so an item is left out when Wynncraft says where it comes from. */
function itemSources(byName: z.infer<typeof CONTENT_OF_THE_WIKI.itemSources.schema>, lookup: Lookup) {
  const items = FILES.flatMap((file) => lookup(file).map((row) => ({ file, row })))
  const hasOwnSource = ({ dropSource, droppedBy }: Row) => Boolean(dropSource || (droppedBy as unknown[] | undefined)?.length)
  return Object.entries(byName).flatMap(([name, sources]) => {
    const named = items.filter(({ row }) => (row.otherName ?? row.name) === name)
    if (named.some(({ row }) => hasOwnSource(row))) return []
    if (named.length > 0) return named.map(({ file, row }) => ({ file, id: row.id, sources }))
    return NOT_LISTED.includes(name) ? [] : [{ file: 'items/gear', id: name, sources }]
  })
}

const CAMPS: Record<string, string> = {
  corkus: 'CorkusCamp1',
  moltenHeightsHike: 'MHCamp1',
  silentExpanse: 'SICamp1',
  skyIslandsExploration: 'SKYCamp1',
  canyonOfTheLostExcursion: 'SCotlCamp1',
  canyonOfTheLostExcursionNorth: 'NCotlCamp1',
  theFrumaForayWest: 'WFrumaCamp1',
  theFrumaForayEast: 'EFrumaCamp1',
}

const lootrunTasks = (byCamp: z.infer<typeof CONTENT_OF_THE_WIKI.lootrunTasks.schema>) =>
  Object.entries(byCamp).flatMap(([camp, tasks]) =>
    tasks.map(({ name, taskType, location }) => ({
      id: `${name} ${location.x},${location.y},${location.z}`,
      name,
      camp: CAMPS[camp] ?? camp,
      type: taskType,
      location,
    })),
  )

/** What Wynntils' tables have from the wiki. Its licence is not MIT, so it stays in files of its own. */
export const noncommercial: Dataset = {
  name: 'noncommercial',
  version: 'v1',
  license: 'CC-BY-NC-SA-4.0',
  credit:
    'This data is not MIT. It is under CC BY-NC-SA 4.0 (https://creativecommons.org/licenses/by-nc-sa/4.0/): ' +
    'give credit, make no commercial use of it, and share your changes under the same licence. ' +
    'Credit goes to the authors of the Wynncraft Wiki (https://wynncraft.wiki.gg/) and to Wynntils (https://github.com/Wynntils/Static-Storage). ' +
    'We changed the form. More is in /noncommercial/LICENSE.txt.',
  files: {
    'item-sources': {
      about: "Where items come from when Wynncraft's API doesn't say it",
      schema: shapes.ItemSources,
      sources: [CONTENT_OF_THE_WIKI.itemSources],
      key: ({ file, id }: z.infer<typeof shapes.ItemSources>) => `${file} ${id}`,
      references: ({ file, id }: z.infer<typeof shapes.ItemSources>) => [{ file, id }],
    },
    'lootrun-tasks': {
      about: 'The tasks of each lootrun camp, with their names and places',
      schema: shapes.LootrunTask,
      sources: [CONTENT_OF_THE_WIKI.lootrunTasks],
      key: ({ id }: z.infer<typeof shapes.LootrunTask>) => id,
      references: ({ camp }: z.infer<typeof shapes.LootrunTask>) => [{ file: 'map/camps', id: camp }],
    },
  },
  build: async (read: Read, lookup: Lookup) => ({
    'item-sources': itemSources(await read(CONTENT_OF_THE_WIKI.itemSources), lookup),
    'lootrun-tasks': lootrunTasks(await read(CONTENT_OF_THE_WIKI.lootrunTasks)),
  }),
}
