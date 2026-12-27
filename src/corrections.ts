import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { z } from 'zod'
import { brokenReferences, checkShape } from './checks.ts'
import { lookupIn, type Dataset, type Row, type Rows } from './datasets.ts'
import { Correction } from './schemas.ts'

export const CORRECTIONS = join(import.meta.dirname, '../corrections.json')

export async function readCorrections(list = CORRECTIONS): Promise<Correction[]> {
  const parsed = z.array(Correction).safeParse(JSON.parse(await readFile(list, 'utf8')))
  if (!parsed.success) throw new Error(`corrections.json doesn't match its schema:\n${z.prettifyError(parsed.error)}`)
  return parsed.data
}

const show = (value: unknown) => (value === undefined ? 'nothing' : `\`${JSON.stringify(value)}\``)
const about = ({ file, id, field }: Correction) => `the ${field} of "${id}" in ${file}`

const nameOf = (entry: unknown) => (entry as Row | undefined)?.name ?? entry
const valueAt = (row: Row, field: string) => field.split('.').reduce<any>((holder, key) => holder?.[key], row)

/** In a list, the value is one entry. It is found by its name, so that we notice when the rest of it changes. */
function valueFor(row: Row, { field, wynncraft, ours }: Correction): unknown {
  const value = valueAt(row, field)
  if (!Array.isArray(value) || Array.isArray(wynncraft ?? ours)) return value
  const find = (wanted: unknown) => value.find((entry) => isDeepStrictEqual(nameOf(entry), nameOf(wanted)))
  return find(wynncraft) ?? find(ours)
}

const rowFor = (dataset: Dataset, rows: Rows, { file, id }: Correction) => {
  const name = file.slice(dataset.name.length + 1)
  return rows[name]?.find((row) => dataset.files[name]?.key(row) === id)
}

/** Our lists of names are sorted, so a new entry goes to its place among them. */
function withOurs(list: unknown[], sent: unknown, ours: unknown): unknown[] {
  const next = list.findIndex((entry) => String(nameOf(entry)) > String(nameOf(ours)))
  if (sent === undefined) return list.toSpliced(next < 0 ? list.length : next, 0, ours)
  return list.toSpliced(list.indexOf(sent), 1, ...(ours === undefined ? [] : [ours]))
}

function put(row: Row, { field, ours }: Correction, sent: unknown) {
  const path = field.split('.')
  const last = path.pop() ?? ''
  const holder = path.reduce<any>((holder, key) => (holder[key] ??= {}), row)
  const list = holder[last]
  holder[last] = Array.isArray(list) && sent !== list ? withOurs(list, sent, ours) : ours
}

/** Puts our values in place of Wynncraft's mistakes, and says which corrections no longer fit what Wynncraft sends. */
export function correct(
  dataset: Dataset,
  built: Rows,
  corrections: Correction[] = [],
): { rows: Rows; outdated: string[] } {
  const rows = JSON.parse(JSON.stringify(built)) as Rows
  const outdated: string[] = []
  for (const [name, file] of Object.entries(dataset.files)) {
    if (file.madeFrom) rows[name] = file.madeFrom(rows)
    for (const correction of corrections.filter((one) => one.file === `${dataset.name}/${name}`)) {
      const { wynncraft, ours } = correction
      const row = rowFor(dataset, rows, correction)
      const sent = row && valueFor(row, correction)
      const say = (what: string) => outdated.push(`The correction of ${about(correction)} ${what}`)
      if (!row) say('has nothing to correct, because the row is gone. Take it out of corrections.json')
      else if (isDeepStrictEqual(sent, ours))
        say(`can go, because Wynncraft now has the same: ${show(ours)}. Take it out of corrections.json`)
      else if (!isDeepStrictEqual(sent, wynncraft))
        say(
          `no longer fits. Wynncraft had ${show(wynncraft)}, now it has ${show(sent)}, and we have ${show(ours)}. ` +
            'Look at it, then change corrections.json or take it out',
        )
      else put(row, correction, sent)
    }
  }
  return { rows, outdated }
}

/** Mistakes in the list that show without asking Wynncraft. The files may have the corrections already, or not yet. */
export function mistakesIn(corrections: Correction[], datasets: Dataset[], published: Map<string, Rows>): string[] {
  const files = datasets.flatMap(({ name, files }) => Object.keys(files).map((file) => `${name}/${file}`))
  const places = corrections.map(({ file, id, field, wynncraft, ours }) =>
    JSON.stringify([file, id, field, nameOf(wynncraft ?? ours)]),
  )
  const mistakes: string[] = []
  const say = (correction: Correction, what: string) => mistakes.push(`${about(correction)}: ${what}`)
  for (const [index, correction] of corrections.entries()) {
    if (!files.includes(correction.file)) say(correction, 'there is no such file')
    if (datasets.some(({ name, license }) => license && correction.file.startsWith(`${name}/`)))
      say(correction, 'corrections.json is MIT, so nothing from a file with another licence can be in it')
    if (isDeepStrictEqual(correction.wynncraft, correction.ours)) say(correction, "Wynncraft's value and ours are the same")
    if (places.indexOf(places[index] ?? '') < index) say(correction, 'it is in the list twice')
  }
  for (const dataset of datasets) {
    const current = published.get(dataset.name)
    if (!current) continue
    const { rows, blocked } = checkShape(dataset, correct(dataset, current, corrections).rows)
    mistakes.push(...blocked)
    if (blocked.length > 0) continue
    for (const correction of corrections) {
      const file = correction.file.replace(`${dataset.name}/`, '')
      if (!dataset.files[file]) continue
      const [before, after] = [current, rows].map((all) => rowFor(dataset, all, correction))
      if (!before || !after) say(correction, 'there is no such row')
      else if (!current[file]?.some((row) => valueAt(row, correction.field) !== undefined))
        say(correction, 'no row has this field')
      else if (!isDeepStrictEqual(valueFor(after, correction), correction.ours)) {
        const now = valueFor(before, correction)
        const isKnown = [correction.wynncraft, correction.ours].some((value) => isDeepStrictEqual(value, now))
        say(
          correction,
          isKnown
            ? "our value has something that the file can't hold"
            : `the file has ${show(now)}, which is neither Wynncraft's value nor ours`,
        )
      }
    }
    const lookup = lookupIn(new Map(published).set(dataset.name, rows))
    mistakes.push(...brokenReferences(dataset, { rows, lookup }, { rows: current, lookup: lookupIn(published) }))
  }
  return mistakes
}
