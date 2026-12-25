import { z } from 'zod'
import type { DataFile, Dataset, Lookup, Row, Rows } from './datasets.ts'
import type { FileChange } from './versions.ts'

export const MOST_REMOVED = 0.05
export const MOST_CHANGED = 0.25
/** Below this many rows, a quarter is an ordinary change. */
const FEW_ROWS = 10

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

/** Broken references that were already accepted in the version before don't stop the next one. */
export function brokenReferences(
  dataset: Dataset,
  after: { rows: Rows; lookup: Lookup },
  before?: { rows: Rows; lookup: Lookup },
): string[] {
  return Object.entries(dataset.files).flatMap(([name, file]) => {
    const known = new Set(before && missingReferences(file, before.rows[name] ?? [], before.lookup))
    const broken = missingReferences(file, after.rows[name] ?? [], after.lookup).filter((one) => !known.has(one))
    return broken.length > 0 ? [`${name}.json points at things that don't exist: ${some(broken)}`] : []
  })
}

export function unusualChanges(dataset: Dataset, before: Rows, changes: Record<string, FileChange>): string[] {
  return Object.entries(changes).flatMap(([name, { added, removed, changed }]) => {
    const rows = before[name]?.length ?? 0
    if (rows === 0) return []
    const touched = added.length + Object.keys(changed).length
    const found: string[] = []
    if (removed.length / rows >= MOST_REMOVED)
      found.push(`${name}.json loses ${removed.length} of ${rows} rows (${percent(removed.length, rows)})`)
    if (!dataset.rotates && touched > FEW_ROWS && touched / rows > MOST_CHANGED)
      found.push(`${name}.json has ${touched} new or changed rows, against ${rows} before`)
    return found
  })
}
