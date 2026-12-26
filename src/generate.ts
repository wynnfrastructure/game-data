import { appendFile } from 'node:fs/promises'
import { parseArgs } from 'node:util'
import { brokenReferences, checkShape, unusualChanges } from './checks.ts'
import { rememberCheck } from './dataset-index.ts'
import { DATASETS, type Dataset, type Lookup, type Rows } from './datasets.ts'
import { wentBackFrom, withEarlierNames } from './earlier-names.ts'
import { compareRows, contentHash, DATA, freeName, hashOf, readCurrent, render, writeVersion, type FileChange } from './versions.ts'
import { ENDPOINTS, wynncraft, type Source } from './wynncraft.ts'

export type Outcome = 'unchanged' | 'written' | 'waiting' | 'blocked'
/** Exit codes. When both happen, they add up. */
const BLOCKED = 1
const WAITING = 2

interface Options {
  root: string
  accept?: boolean
  gameVersion: string
  source: Source
}

/** Wynncraft's API doesn't name the game version, but its news does. */
export function newestGameVersion(titles: string[], published: string[] = []): string {
  const number = /^Changelog for (?:Update|Hotfix) (\d+(?:\.\d+)+(?:_\d+)?)|^(\d+(?:\.\d+)+) is OUT/i
  const versions = titles.flatMap((title) => {
    const match = number.exec(title)
    return match ? [match[1] ?? match[2] ?? ''] : []
  })
  const newest = (versions.length > 0 ? versions : published).sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).at(-1)
  if (!newest) throw new Error('No game version found in the titles of the Wynncraft news')
  return newest
}

const countChanges = (changes: Record<string, FileChange>) =>
  Object.entries(changes).map(
    ([name, { added, removed, changed }]) =>
      `- ${name}.json: ${added.length} added, ${removed.length} removed, ${Object.keys(changed).length} changed`,
  )

const report = (dataset: Dataset, title: string, lines: string[] = []) =>
  [`### ${dataset.name}: ${title}`, '', ...lines, ''].join('\n')

export async function generate(dataset: Dataset, options: Options): Promise<{ outcome: Outcome; text: string }> {
  const { root, source, gameVersion } = options
  const published = new Map<string, Rows>()
  for (const other of DATASETS) {
    const current = await readCurrent(root, other)
    if (current) published.set(other.name, current.rows)
  }
  const lookupWith = (own?: Rows): Lookup => (path) => {
    const [name = '', file = ''] = path.split('/')
    return (name === dataset.name && own ? own : published.get(name))?.[file] ?? []
  }

  const built = await dataset.build(source.read, lookupWith())
  const { rows, blocked } = checkShape(dataset, await withEarlierNames(root, dataset, built, gameVersion))
  if (blocked.length > 0)
    return { outcome: 'blocked', text: report(dataset, 'blocked', blocked.map((line) => `- ${line}`)) }

  const current = await readCurrent(root, dataset)
  const files = render(dataset, rows)
  const hash = contentHash(files)
  const newFields = source.newFields.map((field) => `Wynncraft sends a field we don't know: ${field}`)
  const asReasons = (found: string[]) => found.map((line) => `- **Look at this:** ${line}`)
  if (current && hashOf(current.manifest.current) === hash) {
    const outcome = newFields.length > 0 && !options.accept ? 'waiting' : 'unchanged'
    if (outcome === 'unchanged') await rememberCheck(root, dataset, source.fetchedAt())
    return { outcome, text: report(dataset, `still ${current.manifest.current}`, asReasons(newFields)) }
  }

  const label = dataset.rotates ? source.fetchedAt().slice(0, 10) : gameVersion
  const version = await freeName(root, dataset, `${label}-${hash}`, current?.manifest)
  const changes = Object.fromEntries(
    Object.entries(dataset.files).flatMap(([name, file]) => {
      const change = compareRows(file, current?.rows[name] ?? [], rows[name] ?? [])
      const isEmpty = change.added.length + change.removed.length + Object.keys(change.changed).length === 0
      return !current || isEmpty ? [] : [[name, change]]
    }),
  )
  const waiting = [
    ...newFields,
    ...(dataset.gaps?.(rows) ?? []),
    ...brokenReferences(
      dataset,
      { rows, lookup: lookupWith(rows) },
      current && { rows: current.rows, lookup: lookupWith() },
    ),
    ...unusualChanges(dataset, current?.rows ?? {}, rows, changes),
    ...(current ? await wentBackFrom(root, dataset, current.manifest.current) : []).map(
      (version) => `A person went back from ${version}, so newer data waits until one is accepted`,
    ),
  ]
  const summary = current ? countChanges(changes) : ['- The first version']
  const reasons = asReasons(waiting)
  if (waiting.length > 0 && !options.accept)
    return { outcome: 'waiting', text: report(dataset, `${version} waits for a person`, [...summary, ...reasons]) }

  await writeVersion(root, dataset, {
    version,
    gameVersion,
    fetchedAt: source.fetchedAt(),
    files,
    rows,
    changelog: {
      from: current?.manifest.current ?? null,
      to: version,
      fetchedAt: source.fetchedAt(),
      files: Object.fromEntries(Object.entries(changes).map(([name, change]) => [`${name}.json`, change])),
    },
  })
  return { outcome: 'written', text: report(dataset, `now ${version}`, [...summary, ...reasons]) }
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      accept: { type: 'boolean' },
      answers: { type: 'string' },
      report: { type: 'string' },
    },
  })
  const unknown = positionals.filter((name) => !DATASETS.some((dataset) => dataset.name === name))
  if (unknown.length > 0) throw new Error(`No such dataset: ${unknown.join(', ')}`)

  const { results } = await wynncraft(values.answers).read(ENDPOINTS.articles)
  const published = await Promise.all(DATASETS.map((dataset) => readCurrent(DATA, dataset)))
  const gameVersion = newestGameVersion(
    Object.values(results).map(({ title }) => title),
    published.flatMap((current) => (current ? [current.manifest.gameVersion] : [])),
  )
  const outcomes: Outcome[] = []
  for (const dataset of DATASETS) {
    if (positionals.length > 0 && !positionals.includes(dataset.name)) continue
    const { outcome, text } = await generate(dataset, {
      root: DATA,
      accept: values.accept ?? false,
      gameVersion,
      source: wynncraft(values.answers),
    }).catch((error: Error) => ({
      outcome: 'blocked' as const,
      text: report(dataset, 'blocked', [`- ${error.message}`]),
    }))
    outcomes.push(outcome)
    console.log(text)
    if (values.report) await appendFile(values.report, `${text}\n`)
  }
  process.exitCode = (outcomes.includes('blocked') ? BLOCKED : 0) + (outcomes.includes('waiting') ? WAITING : 0)
}

if (import.meta.main) await main()
