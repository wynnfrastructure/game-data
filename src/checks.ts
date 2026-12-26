import { z } from 'zod'
import type { DataFile, Dataset, Lookup, Row, Rows } from './datasets.ts'
import type { FileChange } from './versions.ts'

export const MOST_REMOVED = 0.05
export const MOST_CHANGED = 0.25
/** Up to this many rows, a quarter is an ordinary change, but more than half is not. */
const FEW_ROWS = 10
const MOST_CHANGED_OF_FEW = 0.5
/** A group, such as mythic gear, may lose one or two rows, as long as something is left. */
const FEW_LOST = 3
const FEW_LOST_IN_ROTATION = 10
const MOST_LOST_IN_ROTATION = 0.5

const some = (values: string[]) =>
  values.slice(0, 5).join(', ') + (values.length > 5 ? ` and ${values.length - 5} more` : '')
const percent = (part: number, whole: number) => `${((part / whole) * 100).toFixed(1)}%`

/** Checks each row against its schema and gives back the rows as a file holds them, with their fields in a fixed order. */
export function checkShape(dataset: Dataset, rows: Rows): { rows: Rows; blocked: string[] } {
  const blocked: string[] = []
  const checked: Rows = {}
  for (const [name, file] of Object.entries(dataset.files)) {
    const parsed = z.array(file.schema).safeParse(rows[name])
    if (!parsed.success) {
      blocked.push(`${name}.json doesn't match its schema: ${z.prettifyError(parsed.error).slice(0, 600)}`)
      continue
    }
    checked[name] = JSON.parse(JSON.stringify(parsed.data)) as Row[]
    const seen = new Set<string>()
    const twice = checked[name].map(file.key).filter((key) => seen.has(key) || !seen.add(key))
    if (seen.values().some((key) => !key.trim())) blocked.push(`${name}.json has a row without an ID`)
    if (checked[name].length === 0) blocked.push(`${name}.json is empty`)
    if (twice.length > 0) blocked.push(`${name}.json has the same ID twice: ${some(twice)}`)
  }
  return { rows: checked, blocked }
}

function missingReferences(file: DataFile, rows: Row[], lookup: Lookup): string[] {
  const ids = new Map<string, Set<unknown>>()
  const exists = ({ file, id }: { file: string; id: string }) => {
    if (!ids.has(file)) ids.set(file, new Set(lookup(file).map((row) => row.id)))
    return ids.get(file)?.has(id)
  }
  return rows.flatMap((row) =>
    (file.references?.(row) ?? [])
      .filter((reference) => !exists(reference))
      .map((reference) => `${file.key(row)} -> ${reference.file} ${reference.id}`),
  )
}

function oneSided(file: DataFile, rows: Row[]): string[] {
  const named = new Map(rows.map((row) => [file.key(row), file.mutual?.(row) ?? []]))
  return [...named].flatMap(([id, others]) =>
    others.filter((other) => named.get(other)?.includes(id) === false).map((other) => `${id} -> ${other}`),
  )
}

/** Broken references that were already accepted in the version before don't stop the next one. */
export function brokenReferences(
  dataset: Dataset,
  after: { rows: Rows; lookup: Lookup },
  before?: { rows: Rows; lookup: Lookup },
): string[] {
  return Object.entries(dataset.files).flatMap(([name, file]) => {
    const known = new Set(before && missingReferences(file, before.rows[name] ?? [], before.lookup))
    const broken = missingReferences(file, after.rows[name] ?? [], after.lookup).filter((one) => !known.has(one))
    const knownOneSided = new Set(before && oneSided(file, before.rows[name] ?? []))
    const unanswered = oneSided(file, after.rows[name] ?? []).filter((one) => !knownOneSided.has(one))
    return [
      ...(broken.length > 0 ? [`${name}.json points at things that don't exist: ${some(broken)}`] : []),
      ...(unanswered.length > 0 ? [`${name}.json has links that only one side names: ${some(unanswered)}`] : []),
    ]
  })
}

const isFilled = (value: unknown) =>
  value !== undefined && value !== '' && (typeof value !== 'object' || value === null || Object.keys(value).length > 0)

function count(rows: Row[], groupsOf: (row: Row) => string[]): Map<string, number> {
  const counts = new Map<string, number>()
  for (const group of rows.flatMap(groupsOf)) counts.set(group, (counts.get(group) ?? 0) + 1)
  return counts
}

const filledFields = (row: Row) =>
  Object.keys(row)
    .filter((field) => isFilled(row[field]))
    .map((field) => `field ${field}`)

/** Groups that lost many rows, and fields that emptied in rows that are still there. */
function shrunkGroups(file: DataFile, before: Row[], after: Row[], rotates = false): string[] {
  const keysAfter = new Set(after.map(file.key))
  const kept = before.filter((row) => keysAfter.has(file.key(row)))
  const keysKept = new Set(kept.map(file.key))
  const stillThere = after.filter((row) => keysKept.has(file.key(row)))
  const groupsOf = file.groups ?? (() => [])
  const now = new Map([...count(after, groupsOf), ...count(stillThere, filledFields)])
  return [...count(before, groupsOf), ...count(kept, filledFields)].flatMap(([group, rows]) => {
    const left = now.get(group) ?? 0
    const lost = rows - left
    const isUnusual = rotates
      ? lost >= FEW_LOST_IN_ROTATION && lost / rows >= MOST_LOST_IN_ROTATION
      : left === 0 || (lost >= FEW_LOST && lost / rows >= MOST_REMOVED)
    return isUnusual ? [`${group} (${rows} before, ${left} now)`] : []
  })
}

export function unusualChanges(
  dataset: Dataset,
  before: Rows,
  after: Rows,
  changes: Record<string, FileChange>,
): string[] {
  return Object.entries(changes).flatMap(([name, { added, removed, changed }]) => {
    const rows = before[name]?.length ?? 0
    if (rows === 0) return []
    const touched = added.length + Object.keys(changed).length
    const found: string[] = []
    if (removed.length / rows >= MOST_REMOVED)
      found.push(`${name}.json loses ${removed.length} of ${rows} rows (${percent(removed.length, rows)})`)
    if (!dataset.rotates && touched / rows > (touched > FEW_ROWS ? MOST_CHANGED : MOST_CHANGED_OF_FEW))
      found.push(`${name}.json has ${touched} new or changed rows, against ${rows} before`)

    const file = dataset.files[name]
    const shrunk = file ? shrunkGroups(file, before[name] ?? [], after[name] ?? [], dataset.rotates) : []
    if (shrunk.length > 0) found.push(`${name}.json has much less of: ${some(shrunk)}`)
    return found
  })
}
