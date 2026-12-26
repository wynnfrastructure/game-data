import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { sortRows, type DataFile, type Dataset, type Row, type Rows } from './datasets.ts'
import { Manifest, type Changelog } from './schemas.ts'

export const DATA = join(import.meta.dirname, '../data')
export const NOTICE = 'Names and texts belong to Wynncraft. This is not an official Wynncraft file.'
const LICENSE = 'MIT'
const LINE = 120

export const folderOf = (root: string, dataset: Dataset) => join(root, dataset.name, dataset.version)

/** Readable JSON: whatever fits on one line stays on one line. */
export function format(value: unknown, indent = ''): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value)
  const inner = `${indent}  `
  const isList = Array.isArray(value)
  const parts = isList
    ? value.map((entry) => format(entry, inner))
    : Object.entries(value)
        .filter(([, entry]) => entry !== undefined)
        .map(([key, entry]) => `${JSON.stringify(key)}: ${format(entry, inner)}`)
  const [open, close] = isList ? ['[', ']'] : ['{', '}']
  if (parts.length === 0) return open + close
  const line = isList ? `[${parts.join(', ')}]` : `{ ${parts.join(', ')} }`
  if (indent && line.length + indent.length <= LINE && !line.includes('\n')) return line
  return `${open}\n${parts.map((part) => inner + part).join(',\n')}\n${indent}${close}`
}

const sha256 = (content: string | Buffer) => createHash('sha256').update(content).digest('hex')

/** Eight characters that change when any file does. */
export const contentHash = (files: Record<string, string>) =>
  sha256(
    Object.keys(files)
      .sort()
      .map((name) => `${name}:${sha256(files[name] ?? '')}\n`)
      .join(''),
  ).slice(0, 8)

/** The hash in a version's name. A number after it means that the data came back to that state. */
export const hashOf = (version: string) => /-([0-9a-f]{8})(?:-\d+)?$/.exec(version)?.[1]

/** The folders of all versions. A manifest doesn't list the ones that a person went back from. */
export const everyFolder = async (root: string, dataset: Dataset) =>
  (await readdir(folderOf(root, dataset)).catch(() => [])).filter(hashOf)

export const render = (dataset: Dataset, rows: Rows) =>
  Object.fromEntries(
    Object.entries(dataset.files).map(([name, file]) => [
      `${name}.json`,
      `${format(sortRows(file, rows[name] ?? []))}\n`,
    ]),
  )

const isObject = (value: unknown): value is Row =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

function changedFields(from: Row, to: Row, path = ''): Record<string, { from?: unknown; to?: unknown }> {
  const keys = [...new Set([...Object.keys(from), ...Object.keys(to)])]
  return Object.fromEntries(
    keys.flatMap((key) => {
      const [before, after] = [from[key], to[key]]
      if (isDeepStrictEqual(before, after)) return []
      if (isObject(before) && isObject(after))
        return Object.entries(changedFields(before, after, `${path}${key}.`))
      const change = {
        ...(before === undefined ? {} : { from: before }),
        ...(after === undefined ? {} : { to: after }),
      }
      return [[`${path}${key}`, change]]
    }),
  )
}

export type FileChange = Changelog['files'][string]

export function compareRows(file: DataFile, before: Row[], after: Row[]): FileChange {
  const old = new Map(before.map((row) => [file.key(row), row]))
  const now = new Map(after.map((row) => [file.key(row), row]))
  const changed: FileChange['changed'] = {}
  for (const [key, row] of now) {
    const previous = old.get(key)
    if (previous && !isDeepStrictEqual(previous, row)) changed[key] = changedFields(previous, row)
  }
  return {
    added: [...now.keys()].filter((key) => !old.has(key)),
    removed: [...old.keys()].filter((key) => !now.has(key)),
    changed,
  }
}

export interface Published {
  manifest: Manifest
  rows: Rows
}

export async function readRows(folder: string, dataset: Dataset): Promise<Rows> {
  const read = async (name: string) =>
    [name, JSON.parse(await readFile(join(folder, `${name}.json`), 'utf8').catch(() => '[]'))] as const
  return Object.fromEntries(await Promise.all(Object.keys(dataset.files).map(read)))
}

export async function readManifest(root: string, dataset: Dataset): Promise<Manifest | undefined> {
  const file = join(folderOf(root, dataset), 'manifest.json')
  if (!existsSync(file)) return undefined
  // Manifests from before the licence was chosen don't name it.
  return Manifest.parse({ license: LICENSE, ...JSON.parse(await readFile(file, 'utf8')) })
}

export async function readCurrent(root: string, dataset: Dataset): Promise<Published | undefined> {
  const manifest = await readManifest(root, dataset)
  if (!manifest) return undefined
  return { manifest, rows: await readRows(join(folderOf(root, dataset), manifest.current), dataset) }
}

/** Writes beside the target first, so a crash never leaves half a file or half a version. */
export async function replace(target: string, write: (temporary: string) => Promise<unknown>) {
  const temporary = `${target}.unfinished`
  await rm(temporary, { recursive: true, force: true })
  await write(temporary)
  await rename(temporary, target)
}

interface NewVersion {
  version: string
  gameVersion: string
  fetchedAt: string
  files: Record<string, string>
  rows: Rows
  changelog: Changelog
}

/** Adds a number when the name is taken, also by a version that a person went back from. */
export async function freeName(root: string, dataset: Dataset, name: string, manifest?: Manifest): Promise<string> {
  for (let time = 1; ; time++) {
    const version = time === 1 ? name : `${name}-${time}`
    if (manifest?.versions.includes(version)) continue
    const changelog = await readFile(join(folderOf(root, dataset), version, 'changelog.json'), 'utf8').catch(() => 'null')
    const from = (JSON.parse(changelog) as Changelog | null)?.from
    if (from === undefined || from === (manifest?.current ?? null)) return version
  }
}

/** Adds the version's folder, then points the manifest at it. An existing folder is never touched. */
export async function writeVersion(root: string, dataset: Dataset, next: NewVersion) {
  const folder = folderOf(root, dataset)
  const target = join(folder, next.version)
  if (!existsSync(target)) {
    await mkdir(folder, { recursive: true })
    await replace(target, async (temporary) => {
      await mkdir(temporary)
      const files = { ...next.files, 'changelog.json': `${format(next.changelog)}\n` }
      for (const [name, content] of Object.entries(files)) await writeFile(join(temporary, name), content)
    })
  }

  const earlier = (await readManifest(root, dataset))?.versions ?? []
  const describe = async (name: string) => {
    const content = await readFile(join(target, name))
    const file = dataset.files[name.replace(/\.json$/, '')]
    return {
      path: `${next.version}/${name}`,
      size: content.length,
      sha256: sha256(content),
      ...(file && {
        rows: next.rows[name.replace(/\.json$/, '')]?.length,
        sources: file.sources.map((source) => source.url),
      }),
    }
  }
  const manifest: Manifest = {
    dataset: dataset.name,
    current: next.version,
    gameVersion: next.gameVersion,
    fetchedAt: next.fetchedAt,
    license: LICENSE,
    notice: NOTICE,
    files: await Promise.all([...Object.keys(next.files), 'changelog.json'].map(describe)),
    versions: [...earlier, next.version],
  }
  await replace(join(folder, 'manifest.json'), (temporary) => writeFile(temporary, `${format(manifest)}\n`))
}

/** Looks for files that no longer match their manifest or the hash in their folder's name. */
export async function damagedFiles(root: string, dataset: Dataset): Promise<string[]> {
  const folder = folderOf(root, dataset)
  const current = await readCurrent(root, dataset)
  if (!current) return []
  const problems: string[] = []
  for (const file of current.manifest.files) {
    const content = await readFile(join(folder, file.path)).catch(() => undefined)
    if (!content) problems.push(`${file.path} is missing`)
    else if (sha256(content) !== file.sha256 || content.length !== file.size)
      problems.push(`${file.path} doesn't match the manifest`)
  }
  for (const version of new Set([...current.manifest.versions, ...(await everyFolder(root, dataset))])) {
    const names = (await readdir(join(folder, version)).catch(() => [])).filter(
      (name) => name.endsWith('.json') && name !== 'changelog.json',
    )
    const contents = await Promise.all(names.map((name) => readFile(join(folder, version, name), 'utf8')))
    const hash = contentHash(Object.fromEntries(names.map((name, index) => [name, contents[index] ?? ''])))
    if (hashOf(version) !== hash) problems.push(`${version} was changed after it was published`)
  }
  return problems
}
