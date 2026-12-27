import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { z } from 'zod'

const API = 'https://api.wynncraft.com/v3'
/** About 30 requests a minute at most. Wynncraft allows 50 in each group. */
const PAUSE = 2_000
const ATTEMPTS = 4

export const CLASSES = ['archer', 'assassin', 'mage', 'shaman', 'warrior'] as const

const stat = z.union([z.number(), z.object({ min: z.number(), raw: z.number(), max: z.number() })])
const stats = z.record(z.string(), stat)
const numbers = z.record(z.string(), z.number())
const range = z.object({ minimum: z.number(), maximum: z.number() })
const place = z.object({ x: z.number(), y: z.number(), z: z.number() })
const icon = z.object({
  format: z.string(),
  name: z.string().optional(),
  value: z.union([
    z.string(),
    z.object({
      id: z.string(),
      name: z.string(),
      customModelData: z.union([
        z.number(),
        z.object({ rangeDispatch: z.array(z.number()), select: z.array(z.string()).optional() }),
      ]),
    }),
  ]),
})
const spot = z.tuple([z.number(), z.number(), z.number(), z.number()])
const requirement = z.object({ type: z.string(), value: z.union([z.string(), z.number()]) })

const listed = z.object({
  internalName: z.string(),
  displayName: z.string(),
  emblem: z.string(),
  icon,
  requirements: z.object({ level: z.number() }),
})
const found = listed.extend({
  tier: z.string(),
  restriction: z.string().optional(),
  dropRestriction: z.string(),
  allowCraftsman: z.boolean().optional(),
})
const dropMeta = z.object({
  name: z.string().optional(),
  type: z.union([z.string(), z.array(z.string())]),
  event: z.string().optional(),
  coordinates: z.tuple([z.number(), z.number(), z.number(), z.number().optional()]).optional(),
})
const gear = found.extend({
  type: z.enum(['weapon', 'armour', 'accessory']),
  subType: z.string(),
  requirements: z.object({
    level: z.number(),
    classRequirement: z.string().optional(),
    quest: z.string().optional(),
    strength: z.number().optional(),
    dexterity: z.number().optional(),
    intelligence: z.number().optional(),
    defence: z.number().optional(),
    agility: z.number().optional(),
  }),
  attackSpeed: z.string().optional(),
  averageDps: z.number().optional(),
  powderSlots: z.number().optional(),
  elements: z.array(z.string()).optional(),
  base: stats.optional(),
  identifications: stats.optional(),
  identified: z.boolean().optional(),
  majorIds: z.record(z.string(), z.string()).optional(),
  sets: z.array(z.string()).optional(),
  dropMeta: dropMeta.optional(),
  lore: z.string().optional(),
})
const tool = found.extend({
  type: z.literal('tool'),
  subType: z.string(),
  gatheringSpeed: z.number(),
  durability: z.number(),
  identified: z.literal(true),
})
const tome = found.extend({
  type: z.literal('tome'),
  subType: z.string(),
  identifications: stats,
  dropMeta: dropMeta.optional(),
})
const charm = found.extend({
  type: z.literal('charm'),
  base: stats,
  identifications: stats.optional(),
})
const ingredient = listed.extend({
  type: z.literal('ingredient'),
  tier: z.string(),
  requirements: z.object({ level: z.number(), skills: z.array(z.string()) }),
  identifications: stats.optional(),
  itemOnlyIDs: numbers,
  consumableOnlyIDs: numbers,
  ingredientPositionModifiers: numbers,
  droppedBy: z
    .array(
      z.object({
        name: z.string(),
        coords: z.union([z.null(), z.literal(false), spot, z.array(spot)]),
      }),
    )
    .optional(),
})
const material = listed.extend({
  type: z.literal('material'),
  subType: z.string(),
  chances: numbers,
  lore: z.string(),
})
const item = z.discriminatedUnion('type', [gear, tool, tome, charm, ingredient, material])
export type UpstreamGear = z.infer<typeof gear>
export type UpstreamTool = z.infer<typeof tool>
export type UpstreamTome = z.infer<typeof tome>
export type UpstreamCharm = z.infer<typeof charm>
export type UpstreamIngredient = z.infer<typeof ingredient>
export type UpstreamMaterial = z.infer<typeof material>
export type UpstreamStats = z.infer<typeof stats>

const recipe = z.object({
  internalName: z.string(),
  type: z.string(),
  skill: z.string(),
  level: range,
  materials: z.array(z.object({ item: z.string(), amount: z.number() })),
  /** Empty for jewellery. */
  healthOrDamage: range.partial(),
  durability: range.optional(),
  duration: range.optional(),
  basicDuration: range.optional(),
  xp: z.number(),
  sprites: z.unknown(),
})

const set = z.object({
  internalName: z.string(),
  parts: z.array(z.string()),
  bonuses: z.record(z.string(), z.object({ major: z.array(z.string()), minor: numbers })),
})
export type UpstreamSets = Record<string, z.infer<typeof set>>

const aspect = z.object({
  internalName: z.string(),
  name: z.string(),
  icon,
  rarity: z.string(),
  requiredClass: z.string(),
  tiers: z.record(
    z.string(),
    z.object({ threshold: z.number(), description: z.array(z.string()) }),
  ),
})

const abilityTree = z.object({
  archetypes: z.record(
    z.string(),
    z.object({
      name: z.string(),
      description: z.string(),
      shortDescription: z.string(),
      icon,
      slot: z.unknown(),
    }),
  ),
  pages: z.record(
    z.string(),
    z.record(
      z.string(),
      z.object({
        name: z.string(),
        description: z.array(z.string()),
        icon,
        slot: z.unknown(),
        page: z.number(),
        coordinates: z.object({ x: z.number(), y: z.number() }),
        requirements: z.object({
          ABILITY_POINTS: z.number(),
          NODE: z.array(z.string()).optional(),
          ARCHETYPE: z.object({ name: z.string(), amount: z.number() }).optional(),
          COMBAT_LEVEL: z.number().optional(),
        }),
        links: z.array(z.string()).nullable(),
        locks: z.array(z.string()).nullable(),
      }),
    ),
  ),
})

/** Markers have their coordinates as text. */
const coordinate = z.union([z.number(), z.string().regex(/^-?\d+(\.\d+)?$/)]).transform(Number)
const marker = z.object({
  name: z.string(),
  icon: z.string(),
  x: coordinate,
  y: coordinate,
  z: coordinate,
})

const gatheringNode = place.extend({
  angle: z.number(),
  type: z.string(),
  resource: z.string(),
  level: z.number(),
})

const activity = z.object({
  name: z.string(),
  internalName: z.string(),
  lore: z.string().nullable(),
  difficulty: z.string().nullable(),
  level: z.number().nullable(),
  length: z.string().nullable(),
  requirements: z.array(requirement).nullable(),
})
/** Time trials have several lines of lore. */
export type UpstreamActivity = Omit<z.infer<typeof activity>, 'lore'> & { lore: string | string[] | null }

const worldEvent = activity.extend({
  rewardPerLevel: z.record(z.string(), z.array(z.string())).nullable(),
  location: z.array(
    z.object({
      event: place.nullable(),
      spawn: place.nullable(),
      reward: place.nullable(),
      radius: z.number().nullable(),
      spawnRadius: z.number().nullable(),
    }),
  ),
  schedule: z.unknown(),
})

const campOrRaid = activity.extend({
  type: z.string(),
  location: place.nullable(),
  rewards: z.unknown(),
})

const emeralds = z.object({ min: z.number(), max: z.number() })
const timeTrial = activity.extend({
  type: z.string(),
  subtitle: z.string().nullable(),
  lore: z.array(z.string()),
  region: z.string().nullable(),
  location: place.nullable(),
  mounts: z.array(z.string()),
  timeLimit: z.number().nullable(),
  checkpoints: z.number(),
  medals: z.array(
    z.object({
      name: z.string(),
      requiredTime: z.number().nullable(),
      experience: z.number(),
      emeralds,
      chests: z.array(
        z.object({
          amount: emeralds,
          items: z.array(
            z.object({
              name: z.string(),
              type: z.string(),
              tier: z.string().nullable(),
              amount: z.number(),
            }),
          ),
        }),
      ),
    }),
  ),
  rewards: z.object({
    daily: z.object({
      experience: z.number(),
      emeralds,
      traits: z.array(z.object({ trait: z.string(), limit: z.number().nullable() })),
    }),
    content: z.array(z.string()),
  }),
})

const lootPool = z.object({
  name: z.string(),
  internalName: z.string(),
  type: z.string(),
  rewards: z.array(
    z.object({
      name: z.string(),
      type: z.string(),
      amount: z.number(),
      always: z.boolean(),
      tier: z.string().nullable().optional(),
      shiny: z.boolean().optional(),
    }),
  ),
})
export type UpstreamReward = z.infer<typeof lootPool>['rewards'][number]

const GUILD_FIELDS = new Set(['guild', 'acquired', 'hq', 'treasury', 'defences', 'stored', 'limit'])

/** Whoever holds a territory changes by the minute, so everything about them goes before an answer is kept or read. */
const withoutGuilds = (territories: unknown) =>
  Object.entries(
    JSON.parse(JSON.stringify(territories), (key, value) => (GUILD_FIELDS.has(key) ? undefined : value)) as object,
  ).map(([name, territory]) => ({ ...territory, name }))

const corner = z.tuple([z.number(), z.number()])
const territory = z.object({
  name: z.string(),
  location: z.object({ start: corner, end: corner }),
  resources: z.array(z.object({ type: z.string(), generation: z.number(), baseGeneration: z.number() })),
  links: z.array(z.string()),
})
export type UpstreamTerritory = z.infer<typeof territory>

const articles = z.object({
  controller: z.unknown(),
  results: z.record(z.string(), z.looseObject({ title: z.string() })),
})

type Clean = (body: unknown) => unknown
const endpoint = <Schema extends z.ZodType>(path: string, schema: Schema, clean?: Clean) => ({
  url: `${API}${path}`,
  schema,
  clean,
})
export type Endpoint<Schema extends z.ZodType = z.ZodType> = {
  url: string
  schema: Schema
  /** Takes out what must never be kept. */
  clean?: Clean | undefined
}

export const ENDPOINTS = {
  items: endpoint('/item/database?fullResult', z.array(item)),
  recipes: endpoint('/item/recipe/database?fullResult', z.array(recipe)),
  sets: endpoint('/item/sets', z.record(z.string(), set)),
  aspects: (name: string) => endpoint(`/aspects/${name}`, z.array(aspect)),
  abilityTree: (name: string) => endpoint(`/ability/tree/${name}`, abilityTree),
  markers: endpoint('/map/locations/markers', z.array(marker)),
  gatheringNodes: endpoint('/map/gathering-nodes', z.array(gatheringNode)),
  worldEvents: endpoint('/map/world-events', z.array(worldEvent)),
  timeTrials: endpoint('/map/time-trials', z.array(timeTrial)),
  camps: endpoint('/map/camps', z.array(campOrRaid)),
  raids: endpoint('/map/raids', z.array(campOrRaid)),
  territories: endpoint('/guild/list/territory', z.array(territory), withoutGuilds),
  /** Wynncraft answers with the rewards for the highest level it has below the one asked for. */
  lootPools: endpoint('/map/loot-pools?level=1000', z.array(lootPool)),
  articles: endpoint('/publisher/articles/list/blog', articles),
}

/** Lists fields that Wynncraft sent and our description of its answer doesn't know. */
export function unknownFields(sent: unknown, known: unknown, path = ''): string[] {
  if (sent === null || typeof sent !== 'object' || known === null || typeof known !== 'object') return []
  const fields = known as Record<string, unknown>
  const found = Object.entries(sent).flatMap(([key, value]) => {
    const here = Array.isArray(sent) ? `${path}[]` : `${path}.${key}`
    return key in fields ? unknownFields(value, fields[key], here) : [here]
  })
  return [...new Set(found)]
}

export type Read = <Schema extends z.ZodType>(endpoint: Endpoint<Schema>) => Promise<z.infer<Schema>>

export interface Source {
  read: Read
  fetchedAt: () => string
  newFields: string[]
}

async function download(url: string): Promise<unknown> {
  for (let attempt = 1; ; attempt++) {
    const answer = await fetch(url, { signal: AbortSignal.timeout(60_000) }).catch((error: Error) => error)
    if (!(answer instanceof Error) && answer.ok)
      return answer.json().catch(() => {
        throw new Error(`${url}: the answer is not JSON`)
      })
    const reason = answer instanceof Error ? answer.message : `HTTP ${answer.status}`
    const worthRetrying = answer instanceof Error || answer.status === 429 || answer.status >= 500
    if (!worthRetrying || attempt === ATTEMPTS) throw new Error(`${url}: ${reason}`)
    const reset = answer instanceof Error ? 0 : Number(answer.headers.get('ratelimit-reset'))
    await wait(Math.min(Math.max(reset, 5 * attempt), 60) * 1_000)
  }
}

/** What to call an address in a report. Wynncraft's all begin the same way. */
const shortened = (url: string) => url.replace(API, '')

/** Reads each address once. With a folder, answers are kept there and used again by the next run. */
export function wynncraft(folder?: string): Source {
  const answers = new Map<string, { fetchedAt: string; body: unknown }>()
  const newFields: string[] = []

  async function answer({ url, clean = (body) => body }: Endpoint) {
    const file = folder && join(folder, `${shortened(url).replaceAll(/\W+/g, '_')}.json`)
    const kept = file && (await readFile(file, 'utf8').catch(() => undefined))
    if (kept) return JSON.parse(kept) as { fetchedAt: string; body: unknown }
    if (answers.size > 0) await wait(PAUSE)
    const fresh = { body: clean(await download(url)), fetchedAt: new Date().toISOString() }
    if (file) {
      await mkdir(folder, { recursive: true })
      await writeFile(file, JSON.stringify(fresh))
    }
    return fresh
  }

  return {
    newFields,
    fetchedAt: () => [...answers.values()].map((kept) => kept.fetchedAt).sort()[0] ?? '',
    async read(endpoint) {
      const kept = answers.get(endpoint.url) ?? (await answer(endpoint))
      const parsed = endpoint.schema.safeParse(kept.body)
      if (!parsed.success)
        throw new Error(`${endpoint.url} changed its shape:\n${z.prettifyError(parsed.error).slice(0, 1_500)}`)
      if (!answers.has(endpoint.url)) {
        answers.set(endpoint.url, kept)
        newFields.push(...unknownFields(kept.body, parsed.data).map((field) => `${shortened(endpoint.url)}: ${field}`))
      }
      return parsed.data
    },
  }
}
