import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { withoutMark, type Dataset, type Row, type Rows } from './datasets.ts'
import type { Changelog, EarlierName } from './schemas.ts'
import { everyFolder, folderOf, readManifest, readRows } from './versions.ts'

/** The folders of all versions, newest first. */
async function everyVersion(root: string, dataset: Dataset): Promise<string[]> {
  const folder = folderOf(root, dataset)
  const listed = (await readManifest(root, dataset))?.versions ?? []
  const made = []
  for (const version of await everyFolder(root, dataset)) {
    const { fetchedAt = '' }: Changelog = JSON.parse(await readFile(join(folder, version, 'changelog.json'), 'utf8'))
    made.push({ version, fetchedAt, place: listed.indexOf(version) })
  }
  return made
    .sort((a, b) => b.fetchedAt.localeCompare(a.fetchedAt) || b.place - a.place)
    .map(({ version }) => version)
}

/** The newer versions that a person went back from, until a version is made after them. */
export async function wentBackFrom(root: string, dataset: Dataset, current: string): Promise<string[]> {
  const newestFirst = await everyVersion(root, dataset)
  return newestFirst.slice(0, newestFirst.indexOf(current))
}

/** Finds each row in the newest version that has it. Mostly that is one version, but a new item makes it read them all. */
async function lastSeen(root: string, dataset: Dataset, wanted: Set<string>): Promise<Map<string, Row>> {
  const seen = new Map<string, Row>()
  for (const version of wanted.size > 0 ? await everyVersion(root, dataset) : []) {
    if (seen.size === wanted.size) break
    for (const [file, rows] of Object.entries(await readRows(join(folderOf(root, dataset), version), dataset)))
      for (const row of rows) {
        const key = `${file} ${row.id}`
        if (wanted.has(key) && !seen.has(key)) seen.set(key, row)
      }
  }
  return seen
}

/** Fills `earlierNames` in every row that has it, with the names that the row had in the versions made before. */
export async function withEarlierNames(root: string, dataset: Dataset, rows: Rows, until: string): Promise<Rows> {
  const named = Object.entries(rows).flatMap(([file, all]) =>
    all.filter((row) => 'earlierNames' in row).map((row) => `${file} ${row.id}`),
  )
  const before = await lastSeen(root, dataset, new Set(named))
  const fill = (file: string, row: Row) => {
    const last = before.get(`${file} ${row.id}`) as { name: string; earlierNames?: EarlierName[] } | undefined
    if (!last) return row
    const names = [...(last.earlierNames ?? []), { name: withoutMark(last.name), until }]
    return { ...row, earlierNames: names.filter(({ name }) => name !== withoutMark(String(row.name))) }
  }
  return Object.fromEntries(Object.entries(rows).map(([file, all]) => [file, all.map((row) => fill(file, row))]))
}
