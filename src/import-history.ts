import { execFileSync } from 'node:child_process'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { DATASETS, type Dataset, type Row } from './datasets.ts'
import { EARLIER, realChanges, type Fields } from './history.ts'
import { History, type Changelog, type HistoryChange, type ItemHistory, type LeftOut } from './schemas.ts'
import { changedFields, DATA, folderOf, format, NOTICE, readManifest, readRows } from './versions.ts'
import { ENDPOINTS, type Read } from './wynncraft.ts'

const ITEMS = DATASETS.find(({ name }) => name === 'items') as Dataset
/** Version 2.2.1.0 of the CDN. Everything older there comes from files under GPL-3.0, or without a licence. */
const FIRST_OF_CDN = '2026-07-04T14:42:38.669Z'
const cdnPath = (file: string) => `data/pending/${file === 'gear' ? 'items' : file}.json`

/** A change seen in that time is left out: all, or with `isSame` those it is true for. With `unread`, such copies aren't read at all. */
export type Rule = LeftOut & { isSame?: (before: unknown, after: unknown) => boolean; unread?: (row: Row) => boolean }

export interface Copy {
  at: string
  rows: Row[]
  /** Its key is the shown name, so of two items with the same one it has only one. */
  hides?: boolean
  /** What it is asked for, when a better copy has the rest. */
  only?: (field: string, id: string) => boolean
}

const isEmpty = (value: unknown) =>
  value === undefined || value === '' || (typeof value === 'object' && value !== null && Object.keys(value).length === 0)

/** The text of a major ID is the same on every item and was often written anew, so only having the major ID counts. */
const withOldTexts = (before: unknown, after: unknown) => {
  const old = before as Row
  return Object.fromEntries(Object.entries(after as Row).map(([id, shown]) => [id, old[id] ?? shown]))
}

const lettersOf = (texts: unknown) =>
  (Array.isArray(texts) ? (texts as Row[]) : [])
    .map(({ text }) => text)
    .join('')
    .normalize('NFKC')
    .toLowerCase()
    .replaceAll(/[^\p{L}\p{N}]/gu, '')
export const sameLetters = (before: unknown, after: unknown) => lettersOf(before) === lettersOf(after)

export function changesOf(file: string, copies: Copy[], rules: Rule[]): ItemHistory[] {
  const read = copies.map(({ at, rows, hides = false, only = () => true }) => ({
    at,
    hides,
    only,
    rows: new Map(rows.map((row) => [String(row.id), row])),
    holders: new Map(rows.map((row) => [String(row.name), String(row.id)])),
    fields: new Set(rows.flatMap((row) => Object.keys(row).filter((field) => !isEmpty(row[field])))),
  }))
  const leftOut = rules.filter(({ unread }) => !unread)
  const ids = [...new Set(read.flatMap(({ rows }) => [...rows.keys()]))]
  const fields = [...new Set(read.flatMap((copy) => [...copy.fields]))].filter((field) => field !== 'id')

  return ids.flatMap((id) => {
    const names = new Set(read.flatMap(({ rows }) => rows.get(id)?.name ?? []).map(String))
    const changes: HistoryChange[] = []

    const isHidden = ({ hides, holders }: (typeof read)[number]) =>
      hides && [...names].some((name) => holders.has(name) && holders.get(name) !== id)
    const telling = read.filter((copy) => copy.only('id', id) && (copy.rows.has(id) || !isHidden(copy)))
    for (const [index, { at, rows }] of telling.entries()) {
      const before = telling[index - 1]
      if (!before || before.rows.has(id) === rows.has(id)) continue
      changes.push({ what: rows.has(id) ? 'added' : 'removed', after: before.at, seenAt: at })
    }
    const [firstTelling] = telling
    const wasHidden = read[0] && !telling.includes(read[0]) && read[0].only('id', id)
    const firstSeenAt = wasHidden && firstTelling?.rows.has(id) ? firstTelling.at : undefined

    const found = new Map<string, HistoryChange>()
    for (const field of fields) {
      let last: { at: string; value: unknown } | undefined
      for (const copy of read) {
        const row = copy.rows.get(id)
        if (!row || !copy.fields.has(field) || !copy.only(field, id)) continue
        const { at } = copy
        const isUnread = ({ files, fields, from = at, until = at, unread }: Rule) =>
          files.includes(file) && fields.includes(field) && from <= at && at <= until && unread?.(row)
        if (rules.some(isUnread)) continue
        const value = field === 'majorIds' && last ? withOldTexts(last.value, row[field]) : row[field]
        const real =
          last &&
          !isDeepStrictEqual(last.value, value) &&
          realChanges(
            file,
            changedFields({ [field]: last.value }, { [field]: value }) as Fields,
            leftOut.filter(({ isSame }) => !isSame || isSame(last?.value, value)),
            at,
          )
        if (last && real) {
          const key = `${last.at} ${at}`
          const change = found.get(key) ?? { what: 'changed', after: last.at, seenAt: at, fields: {} }
          found.set(key, { ...change, fields: { ...change.fields, ...real } })
        }
        last = { at, value }
      }
    }
    changes.push(...found.values())
    if (changes.length === 0 && !firstSeenAt) return []
    const name = read.findLast(({ rows }) => rows.has(id))?.rows.get(id)?.name
    const inOrder = changes.sort((a, b) => a.seenAt.localeCompare(b.seenAt) || a.after.localeCompare(b.after))
    return [{ file, id, name: String(name), ...(firstSeenAt && { firstSeenAt }), changes: inOrder }]
  })
}

const git = (folder: string, ...args: string[]) =>
  execFileSync('git', ['-C', folder, ...args], { encoding: 'utf8', maxBuffer: 2 ** 28 })
const commitsOf = (folder: string, path: string) =>
  git(folder, 'log', '--reverse', '--format=%h %cI', 'origin/main', '--', path)
    .trim()
    .split('\n')
    .map((line) => line.split(' ') as [string, string])
const jsonAt = (folder: string, commit: string, path: string) => JSON.parse(git(folder, 'show', `${commit}:${path}`))
const renameKeys = (record: Row | undefined, names: Record<string, string>) =>
  record && Object.fromEntries(Object.entries(record).map(([key, value]) => [names[key] ?? key, value]))

/** One item each had the last four, with the same values as under the name of today. */
const OLD_BONUSES = {
  xpBonus: 'combatExperience',
  maxMana: 'rawMaxMana',
  fireSpellDamageBonus: 'fireSpellDamage',
  thunderMeleeDamageBonusRaw: 'rawThunderMainAttackDamage',
  mainAttackNeutraDamageBonus: 'rawNeutralMainAttackDamage',
  mainAttackFireDamage: 'rawFireMainAttackDamage',
}
const OLD_WORDS: Record<string, string> = {
  common: 'normal',
  very_slow: 'verySlow',
  super_slow: 'superSlow',
  very_fast: 'veryFast',
  super_fast: 'superFast',
  soulbound: 'untradable',
  'quest item': 'quest_item',
}
export const inTodaysWords = (word?: string) => (word === undefined ? undefined : (OLD_WORDS[word] ?? word))
const MADE_BY_HAND = ['Inhibitor', 'Charm of the Corruption']
const UNUSABLE = [
  ...['22ac01c', 'ec738f8', '5bd3259', '9a0b047'], // An older form that we can't read without guessing
  ...['db5a235', '7699175'], // Corrected within hours
  ...['817c79c', 'ad95943', 'b092e83'], // Edited by hand, so its time doesn't say when the rest was fetched
]

function fromStaticStorage(shownName: string, item: any) {
  const isMythicCopy = item.internalName.startsWith('Masterwork ') && item.tier === 'mythic'
  const subType =
    item.subType ?? item.weaponType ?? item.accessoryType ?? item.armourType ?? item.tomeType ?? item.toolType
  const tier = item.type === 'ingredient' && typeof item.tier === 'number' ? `TIER_${item.tier}` : (item.tier ?? item.rarity)
  return {
    ...item,
    displayName: isMythicCopy ? shownName.replace(/^(Masterwork|Ascended) /, '') : shownName,
    tier: tier === 'set' ? undefined : inTodaysWords(tier),
    subType,
    attackSpeed: inTodaysWords(item.attackSpeed),
    restriction: inTodaysWords(item.restriction ?? item.restrictions),
    identifications: renameKeys(
      item.identifications,
      item.type === 'charm' ? { gatherXpBonus: 'gatheringExperience' } : OLD_BONUSES,
    ),
    majorIds:
      item.majorIds &&
      Object.fromEntries(Object.entries<string>(item.majorIds).filter(([name]) => name !== '֎')),
    ingredientPositionModifiers: renameKeys(item.ingredientPositionModifiers, { not_touching: 'notTouching' }),
  }
}

const TYPES: Record<string, string> = { tomes: 'tome', charms: 'charm', ingredients: 'ingredient' }
export function fromCdn(file: string, item: any) {
  const capital = ([first = '', ...rest]: string) => first.toUpperCase() + rest.join('')
  /** Wynncraft's API misspelled it once, so the CDN didn't know that it has no range. */
  const { DEXETERITY: misspelled, ...identifications } = item.identifications ?? {}
  return {
    ...Object.fromEntries(Object.entries(item).filter(([, value]) => value !== null)),
    internalName: item.name,
    type: TYPES[file] ?? item.type,
    subType: item.subType ?? item.type,
    identifications: { ...identifications, ...(misspelled && { rawDexterity: misspelled.raw }) },
    tier: typeof item.tier === 'number' ? `TIER_${item.tier}` : item.tier.toLowerCase(),
    powderSlots: item.powderSlots || undefined,
    base:
      file === 'gear'
        ? Object.fromEntries(Object.entries(item.base ?? {}).map(([key, value]) => [`base${capital(key)}`, value]))
        : (item.base ?? undefined),
    requirements: { ...item.requirements, classRequirement: item.requirements.classRequirement ?? undefined },
    majorIds: Object.fromEntries((item.majorIds ?? []).map(({ name }: { name: string }) => [name, ''])),
    itemOnlyIDs: item.itemOnlyIDs && {
      ...item.itemOnlyIDs,
      durabilityModifier: Math.round(item.itemOnlyIDs.durabilityModifier * 1000),
    },
    lore: undefined,
    droppedBy: undefined,
  }
}

/** The texts of old copies begin with "+Name: ". */
const majorIdTexts = (row: Row, taken: Map<string, Row[]>) => ({
  ...row,
  ...(row.majorIds !== undefined && {
    majorIds: Object.fromEntries(
      Object.entries(row.majorIds as Record<string, { name: string; description: { text: string }[] }>).map(
        ([id, { name, description }]) => {
          const [first, ...rest] = taken.get(name) ?? description
          const start = `+${name}: `
          const text = String(first?.text ?? '')
          const shown = first && text.startsWith(start) ? [{ ...first, text: text.slice(start.length) }] : [first]
          return [id, { name, description: [...shown, ...rest].filter((piece) => piece?.text) }]
        },
      ),
    ),
  }),
})

async function rowsOf(file: string, raw: any[], sets: Row[], taken = new Map<string, Row[]>()): Promise<Row[]> {
  const named = Object.fromEntries(sets.map(({ id, name }) => [name, { internalName: id, parts: [], bonuses: {} }]))
  const read = async ({ url }: { url: string }) =>
    url === ENDPOINTS.items.url ? raw : url === ENDPOINTS.sets.url ? named : []
  const rows = await ITEMS.build(read as Read, () => [])
  return (JSON.parse(JSON.stringify(rows[file])) as Row[]).map((row) => majorIdTexts(row, taken))
}

const FILES = ITEMS.history ?? []
export const on = (day: string) => ({ from: `${day}T00:00:00.000Z`, until: `${day}T23:59:59.999Z` })
const rulesUntil = (ourFirst: string): Rule[] => [
  { files: FILES, fields: ['icon'], reason: 'Numbers of the resource pack, which often move for all items at once' },
  { files: FILES, fields: ['earlierNames', 'otherName', 'oldCopyOf'], reason: 'We make them from the other fields' },
  {
    files: ['ingredients'],
    fields: ['droppedBy'],
    reason: "Wynncraft's list is empty or different for hundreds of ingredients at a time, and the same again soon after",
  },
  {
    files: ['gear'],
    fields: ['majorIds.*.name', 'majorIds.*.description'],
    until: ourFirst,
    reason: 'The texts of major IDs were written anew several times. The history says when an item got or lost a major ID',
  },
  {
    files: FILES,
    fields: ['elements', 'emblem', 'sets', 'allowCraftsman'],
    until: on('2026-04-06').until,
    reason: "Wynncraft's API got these fields with Wynn 2.2",
  },
  {
    files: ['gear'],
    fields: ['tier'],
    until: on('2026-04-04').until,
    reason: 'Items of a set had the tier "set" instead of their own',
    unread: ({ tier }) => tier === undefined,
  },
  {
    files: ['gear'],
    fields: ['lore'],
    ...on('2026-04-04'),
    reason: 'Only where the words stayed the same: the colours, punctuation or line breaks changed for about 800 items at once',
    isSame: sameLetters,
  },
  {
    files: ['gear'],
    fields: ['dropSource'],
    ...on('2025-04-18'),
    reason: 'Items with the source "Lootrun Rewards" got the name of a camp instead, 35 of 36 at once',
    isSame: (before) => before !== undefined,
  },
  {
    files: ['gear'],
    fields: ['averageDps'],
    ...on('2026-04-04'),
    reason: "Only where it comes from the attack speed normal: Wynncraft's API counts 2.05 hits per second for it since then, and counted 2.06 before",
    isSame: (before, after) => Math.abs((Number(before) / 2.06) * 2.05 - Number(after)) <= 1,
  },
  {
    files: ['gear'],
    fields: ['base'],
    from: on('2026-04-04').from,
    until: on('2026-04-14').until,
    reason: 'Only for accessories: their health and defences were missing, and came back on 16 April',
    unread: ({ type }) => type === 'accessory',
  },
  {
    files: ['gear'],
    fields: ['quest'],
    ...on('2026-12-14'),
    reason: 'The names of 8 quests were written differently, such as "From The Bottom" and "From the Bottom", on 25 items',
  },
  { files: ['charms'], fields: ['restriction'], ...on('2024-09-22'), reason: '"soulbound" became "untradable" for every charm' },
]

/** When the Wynncraft news announced each version. The API had the items of 2.2.0 some hours before its news. */
const GAME_VERSIONS = Object.entries({
  '2.1.5': '2025-10-10T19:44:05Z',
  '2.1.5_1': '2025-10-12T19:43:45Z',
  '2.1.5_2': '2025-10-13T16:34:15Z',
  '2.1.5_3': '2025-10-15T03:49:08Z',
  '2.1.5_4': '2025-10-15T22:03:10Z',
  '2.1.5_5': '2025-10-17T00:23:25Z',
  '2.1.5_6': '2025-10-23T18:01:33Z',
  '2.1.6': '2025-11-17T22:01:22Z',
  '2.1.6_2': '2025-11-22T18:10:04Z',
  '2.1.6_3': '2025-11-23T22:22:08Z',
  '2.1.7': '2025-12-10T22:10:45Z',
  '2.1.7_1': '2025-12-20T22:02:44Z',
  '2.2.0': '2026-04-04T11:00:00Z',
  '2.2.0_21': '2026-04-06T21:00:31Z',
  '2.2.0_23': '2026-04-11T01:33:40Z',
  '2.2.0_24': '2026-04-14T00:18:45Z',
  '2.2.0_25': '2026-04-15T22:14:17Z',
  '2.2.0_27': '2026-04-20T20:11:11Z',
  '2.2.0_28': '2026-04-26T02:32:04Z',
  '2.2.0_29': '2026-05-01T00:33:51Z',
  '2.2.0_30': '2026-05-06T21:14:39Z',
  '2.2.0_31': '2026-05-19T21:55:26Z',
  '2.2.0_32': '2026-05-26T13:41:48Z',
  '2.2.1': '2026-06-09T02:02:33Z',
  '2.2.1_1': '2026-06-12T22:09:36Z',
  '2.2.1_2': '2026-06-13T21:11:14Z',
  '2.2.1_3': '2026-06-16T20:44:27Z',
  '2.2.1_4': '2026-07-04T14:15:20Z',
  '2.2.2': '2026-07-06T21:01:58Z',
  '2.2.2_1': '2026-07-10T21:22:05Z',
  '2.2.2_2': '2026-07-12T19:16:55Z',
  '2.2.2_3': '2026-07-16T08:23:04Z',
  '2.2.2_4': '2026-07-18T13:49:09Z',
  '2.2.2_5': '2026-07-18T20:06:35Z',
  '2.2.2_6': '2026-07-20T00:01:55Z',
  '2.2.2_7': '2026-07-20T21:39:52Z',
  '2.2.2_8': '2026-07-27T20:46:28Z',
  '2.2.3': '2026-08-03T18:05:23Z',
  '2.2.3_1': '2026-08-07T22:31:35Z',
  '2.2.3_2': '2026-08-08T23:30:30Z',
  '2.2.3_4': '2026-08-16T16:14:05Z',
  '2.2.4': '2026-09-07T22:00:29Z',
  '2.2.4_1': '2026-09-11T23:07:59Z',
  '2.2.4_2': '2026-09-12T20:42:47Z',
  '2.2.4_3': '2026-09-16T21:38:23Z',
  '2.2.4_4': '2026-10-09T13:00:14Z',
  '2.2.4_5': '2026-10-11T04:02:45Z',
  '2.2.4_6': '2026-10-12T19:36:01Z',
  '2.2.5': '2026-10-12T22:39:31Z',
  '2.2.5_1': '2026-10-16T19:42:24Z',
  '2.2.5_2': '2026-10-17T23:08:29Z',
  '2.2.5_3': '2026-10-18T10:20:04Z',
  '2.2.5_4': '2026-10-22T20:44:04Z',
  '2.2.5_5': '2026-10-28T16:03:09Z',
  '2.2.5_6': '2026-11-06T20:35:15Z',
  '2.2.6': '2026-11-16T22:05:59Z',
  '2.2.6_1': '2026-11-20T23:15:55Z',
  '2.2.6_2': '2026-11-21T10:43:59Z',
  '2.2.6_3': '2026-11-21T22:48:50Z',
  '2.2.6_4': '2026-11-23T20:47:05Z',
  '2.2.7': '2026-12-07T21:13:27Z',
  '2.2.7_1': '2026-12-12T23:36:47Z',
  '2.2.7_2': '2026-12-14T12:09:06Z',
  '2.2.7_3': '2026-12-16T23:17:33Z',
  '2.2.7_4': '2026-12-19T19:35:03Z',
  '2.2.7_5': '2026-12-24T19:55:08Z',
})
const gameVersionAt = (time: string) => GAME_VERSIONS.findLast(([, announced]) => announced <= time)?.[0]

/** The CDN has taken the texts of major IDs apart already. */
const textsIn = (list: any[]) =>
  new Map<string, Row[]>(
    list
      .flatMap(({ majorIds }) => majorIds ?? [])
      .map(({ name, description }) => [
        name,
        description.map(({ font, ...piece }: Row) => (font === 'ascii' ? piece : { ...piece, font })),
      ]),
  )

const METADATA = 'data/pending/metadata.json'
/** All files are fetched together, and this one changes each time, also when the items stayed the same. */
export const fetchesIn = (folder: string) =>
  commitsOf(folder, METADATA)
    .map(([commit]) => ({ commit, at: String(jsonAt(folder, commit, METADATA).fetchedAt ?? '') }))
    .filter(({ at }) => at >= FIRST_OF_CDN)

async function readCdn(folder: string, file: string, sets: Row[]): Promise<Copy[]> {
  const copies: Copy[] = []
  for (const { commit, at } of fetchesIn(folder)) {
    const list: any[] = jsonAt(folder, commit, cdnPath(file))[file === 'gear' ? 'items' : file]
    if (list.length === 0) continue
    const rows = await rowsOf(file, list.map((item) => fromCdn(file, item)), sets, textsIn(list))
    copies.push({ at, rows: rows.map(({ identified, ...row }) => row) })
  }
  return copies
}

async function readStorage(folder: string, file: string, sets: Row[]): Promise<Copy[]> {
  const path = `Reference/${file}_expanded.json`
  const copies: Copy[] = []
  for (const [commit, date] of commitsOf(folder, path)) {
    if (UNUSABLE.includes(commit)) continue
    const items = Object.entries<any>(jsonAt(folder, commit, path))
      .filter(([, item]) => !MADE_BY_HAND.includes(item.internalName))
      .map(([name, item]) => fromStaticStorage(name, item))
    copies.push({ at: new Date(date).toISOString(), rows: await rowsOf(file, items, sets), hides: true })
  }
  return copies
}

/** From its first copy on, the CDN says it better, but it lacks some fields and many tomes, and always the same ones. */
function sideBySide(file: string, cdn: Copy[], storage: Copy[]): Copy[] {
  const inCdn = new Set(cdn.flatMap(({ rows }) => rows.map(({ id }) => id)))
  const known = new Set(
    cdn.flatMap(({ rows }) => rows.flatMap((row) => Object.keys(row).filter((field) => !isEmpty(row[field])))),
  )
  const isInCdn = (_: string, id: string) => inCdn.has(id)
  const isMissing = (field: string, id: string) => !inCdn.has(id) || !(field === 'id' || known.has(field))
  return [
    ...cdn.map((copy) => (file === 'tomes' ? { ...copy, hides: true, only: isInCdn } : copy)),
    ...storage.map((copy) => (copy.at > FIRST_OF_CDN ? { ...copy, only: isMissing } : copy)),
  ]
}

async function main() {
  const [cdnFolder, storageFolder] = process.argv.slice(2)
  if (!cdnFolder) throw new Error('Name the folder of cdn.wynn.tools, and that of Static-Storage: node src/import-history.ts … …')
  const manifest = await readManifest(DATA, ITEMS)
  const folder = join(folderOf(DATA, ITEMS), manifest?.versions[0] ?? '')
  const { fetchedAt }: Changelog = JSON.parse(await readFile(join(folder, 'changelog.json'), 'utf8'))
  const ours = await readRows(folder, ITEMS)
  const rules = rulesUntil(fetchedAt)
  const items: ItemHistory[] = []
  const times = { cdn: [] as string[], storage: [] as string[] }
  for (const file of FILES) {
    const cdn = await readCdn(cdnFolder, file, ours.sets ?? [])
    const storage = storageFolder ? await readStorage(storageFolder, file, ours.sets ?? []) : []
    times.cdn.push(...cdn.map(({ at }) => at))
    times.storage.push(...storage.map(({ at }) => at))
    const copies = [...sideBySide(file, cdn, storage), { at: fetchedAt, rows: ours[file] ?? [] }]
    items.push(...changesOf(file, copies.sort((a, b) => a.at.localeCompare(b.at)), rules))
  }
  for (const change of items.flatMap(({ changes }) => changes)) {
    const gameVersion = gameVersionAt(change.seenAt)
    if (gameVersion) change.gameVersion = gameVersion
  }
  const during = (all: string[]) => ({ from: all.sort()[0] ?? '', until: all.at(-1) ?? '' })
  const recorded = [
    { files: FILES, ...during(times.storage), source: "Static-Storage of Wynntils, copied from Wynncraft's API" },
    { files: FILES, ...during(times.cdn), source: "wynn.tools, copied from Wynncraft's API" },
    { files: FILES, from: fetchedAt, source: "Our own versions, made from Wynncraft's API" },
  ].filter(({ from }) => from)
  const leftOut = rules.map(({ isSame, unread, ...rule }) => rule)
  const history = History.parse({ notice: NOTICE, recorded, leftOut, items })
  await writeFile(join(folderOf(DATA, ITEMS), EARLIER), `${format(history)}\n`)
}

if (import.meta.main) await main()
