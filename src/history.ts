import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { z } from 'zod'
import { correct } from './corrections.ts'
import { withoutMark, type Dataset, type Row, type Rows } from './datasets.ts'
import { History, type Changelog, type Correction, type HistoryChange, type ItemHistory, type LeftOut } from './schemas.ts'
import { changedFields, folderOf, hashOf, readManifest, readRows } from './versions.ts'

export const HISTORY = 'history.json'
/** What happened before our first version. It was made once, and the update never writes it. */
export const EARLIER = 'earlier-history.json'
/** The items before Wynn 2.0. It was made once too, and is published as it is. */
export const OLDER = 'history-before-wynn-2.json'

export type Fields = NonNullable<HistoryChange['fields']>

const matches = (path: string, field: string) =>
  new RegExp(`^${field.split('*').map(RegExp.escape).join('[^.]+')}(\\.|$)`).test(path)

/** Drops what only looks like a change to the item, and gives nothing back when that was all. */
export function realChanges(
  file: string,
  fields: Fields,
  leftOut: LeftOut[],
  seenAt: string,
  orUntil = seenAt,
): Fields | undefined {
  const rules = leftOut.filter(
    ({ files, from = seenAt, until = orUntil }) => files.includes(file) && from <= orUntil && seenAt <= until,
  )
  const left = Object.entries(fields).filter(
    ([path, { from, to }]) =>
      !rules.some((rule) => rule.fields.some((field) => matches(path, field))) &&
      !(path === 'name' && withoutMark(String(from)) === withoutMark(String(to))),
  )
  return left.length > 0 ? Object.fromEntries(left) : undefined
}

async function readHistory(path: string): Promise<History> {
  const parsed = History.safeParse(JSON.parse(await readFile(path, 'utf8')))
  if (!parsed.success) throw new Error(z.prettifyError(parsed.error))
  return parsed.data
}

export async function olderHistoryOf(root: string, dataset: Dataset): Promise<History | undefined> {
  const path = join(folderOf(root, dataset), OLDER)
  return existsSync(path) ? readHistory(path) : undefined
}

const changelogOf = async (folder: string, version: string): Promise<Changelog> =>
  JSON.parse(await readFile(join(folder, version, 'changelog.json'), 'utf8'))

const valueAt = (row: Row | undefined, path: string) => path.split('.').reduce<any>((holder, key) => holder?.[key], row)

/** Finds the changes that only come from corrections.json, because what Wynncraft sent stayed the same. */
async function ourChanges(folder: string, dataset: Dataset, before: Changelog, now: Changelog) {
  if (isDeepStrictEqual(before.corrections, now.corrections)) return () => false
  const asSent = async ({ to, corrections = [] }: Changelog) => {
    const turnedBack = corrections.map((one): Correction => ({ ...one, wynncraft: one.ours, ours: one.wynncraft }))
    return correct(dataset, await readRows(join(folder, to), dataset), turnedBack).rows
  }
  const [old, sent] = [await asSent(before), await asSent(now)]
  return (file: string, id: string, path: string) => {
    const valueIn = (rows: Rows) => valueAt(rows[file]?.find((row) => dataset.files[file]?.key(row) === id), path)
    return isDeepStrictEqual(valueIn(old), valueIn(sent))
  }
}

/** Joins what is known from before with the changelog of every version. */
export async function historyOf(root: string, dataset: Dataset): Promise<History | undefined> {
  const manifest = await readManifest(root, dataset)
  if (!dataset.history || !manifest) return undefined
  const order = dataset.history
  const folder = folderOf(root, dataset)
  const earlier = await readHistory(join(folder, EARLIER))
  const items = new Map(earlier.items.map((item) => [`${item.file} ${item.id}`, item]))
  const add = (file: string, id: string, change: HistoryChange) => {
    const item: ItemHistory = items.get(`${file} ${id}`) ?? { file, id, name: id, changes: [] }
    items.set(`${file} ${id}`, { ...item, changes: [...item.changes, change] })
  }
  const nameAsIn = (rows: Rows) => {
    for (const file of order)
      for (const row of rows[file] ?? []) {
        const item = items.get(`${file} ${row.id}`)
        if (item) item.name = String(row.name)
      }
  }
  for (const version of manifest.versions) {
    const changelog = await changelogOf(folder, version)
    const { from, fetchedAt: seenAt, files } = changelog
    if (!from) continue
    const before = await changelogOf(folder, from)
    const isOurs = await ourChanges(folder, dataset, before, changelog)
    const gameVersion = version.slice(0, version.lastIndexOf(`-${hashOf(version)}`))
    const when = { after: changelog.checkedAt ?? before.fetchedAt, seenAt, gameVersion }
    for (const file of order) {
      const { added = [], removed = [], changed = {} } = files[`${file}.json`] ?? {}
      for (const id of added) add(file, id, { what: 'added', ...when })
      for (const id of removed) add(file, id, { what: 'removed', ...when })
      for (const [id, all] of Object.entries(changed)) {
        const sent = Object.fromEntries(Object.entries(all).filter(([path]) => !isOurs(file, id, path)))
        const fields = realChanges(file, sent, earlier.leftOut, seenAt)
        if (fields) add(file, id, { what: 'changed', ...when, fields })
      }
      if (removed.length > 0) nameAsIn(await readRows(join(folder, from), dataset))
    }
  }
  nameAsIn(await readRows(join(folder, manifest.current), dataset))
  const place = ({ file, id }: ItemHistory) => `${order.indexOf(file)} ${id}`
  return { ...earlier, items: [...items.values()].sort((a, b) => (place(a) < place(b) ? -1 : 1)) }
}

const isInOrder = ({ changes }: ItemHistory, end: string) =>
  changes.every(({ after, seenAt }, index) => after < seenAt && seenAt <= end && seenAt >= (changes[index - 1]?.seenAt ?? ''))

/** The last thing that happened to an item before our versions has to lead to the first of them. */
function mistakesIn(item: ItemHistory, row: Row | undefined, first: Changelog, leftOut: LeftOut[]) {
  const { file, id, changes } = item
  const about = `"${id}" in ${file}`
  if (!isInOrder(item, first.fetchedAt)) return [`the times of ${about} are not in order`]
  const isGone = changes.findLast(({ what }) => what !== 'changed')?.what === 'removed'
  if (isGone && row) return [`${about} went, but the first version has it`]
  if (!row) return isGone ? [] : [`${about} is still there, but the first version doesn't have it`]
  const newer: string[] = []
  return changes.toReversed().flatMap(({ seenAt, fields = {} }) =>
    Object.entries(fields).flatMap(([path, { to }]) => {
      const isOver = newer.some((one) => one === path || one.startsWith(`${path}.`) || path.startsWith(`${one}.`))
      newer.push(path)
      const other = changedFields({ [path]: to }, { [path]: valueAt(row, path) }) as Fields
      if (isOver || !realChanges(file, other, leftOut, seenAt, first.fetchedAt)) return []
      return [`the ${path} of ${about} isn't what the first version has`]
    }),
  )
}

export async function problemsInHistory(root: string, dataset: Dataset): Promise<string[]> {
  const [version] = (await readManifest(root, dataset))?.versions ?? []
  if (!dataset.history || !version) return []
  const folder = folderOf(root, dataset)
  let file = OLDER
  try {
    const older = await olderHistoryOf(root, dataset)
    file = EARLIER
    const { items, leftOut, recorded } = await readHistory(join(folder, EARLIER))
    const first = await changelogOf(folder, version)
    const rows = new Map(
      Object.entries(await readRows(join(folder, version), dataset)).flatMap(([file, all]) =>
        all.map((row) => [`${file} ${row.id}`, row]),
      ),
    )
    const begin = recorded.map(({ from }) => from).sort()[0] ?? first.fetchedAt
    return [
      ...(older?.items ?? [])
        .filter((item) => !isInOrder(item, begin))
        .map(({ id, file }) => `${OLDER}: the times of "${id}" in ${file} are not in order`),
      ...items
        .flatMap((item) => mistakesIn(item, rows.get(`${item.file} ${item.id}`), first, leftOut))
        .map((mistake) => `${EARLIER}: ${mistake}`),
    ]
  } catch (error) {
    return [`${file} can't be read: ${(error as Error).message}`]
  }
}
