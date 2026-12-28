import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { TestContext } from 'node:test'
import { z } from 'zod'
import { DATASETS, type Dataset, type Row, type Rows } from '../src/datasets.ts'
import { generate } from '../src/generate.ts'
import type { Correction } from '../src/schemas.ts'
import { readCurrent } from '../src/versions.ts'
import type { Endpoint, Source } from '../src/wynncraft.ts'

const Pebble = z.object({
  id: z.string(),
  name: z.string().optional(),
  weight: z.number(),
  touches: z.array(z.string()),
  note: z.string().optional(),
  finders: z.array(z.object({ name: z.string(), places: z.array(z.number()) })).optional(),
})

/** Invented rows named pebble-0, pebble-1 and so on, each with a note that isn't there. */
export const pebbles = (count: number, change: (index: number) => Row = () => ({})): Row[] =>
  Array.from({ length: count }, (_, index) => ({
    id: `pebble-${index}`,
    weight: index,
    touches: [],
    note: undefined,
    ...change(index),
  }))

export const example = (rows: Rows, more: Partial<Dataset> = {}): Dataset => ({
  name: 'pebbles',
  version: 'v1',
  files: {
    pebbles: {
      about: 'Invented',
      schema: Pebble,
      sources: [],
      key: (row) => row.id,
      groups: (row) => [row.weight < 4 ? 'light' : 'heavy'],
      references: (row) => row.touches.map((id: string) => ({ file: 'pebbles/pebbles', id })),
    },
  },
  build: async () => rows,
  ...more,
})

export const source = (newFields: string[] = [], fetchedAt = '2026-01-02T03:04:05.000Z'): Source => ({
  read: () => Promise.reject(new Error('The example reads nothing')),
  fetchedAt: () => fetchedAt,
  newFields,
})

export async function temporaryFolder(context: TestContext): Promise<string> {
  const folder = await mkdtemp(join(tmpdir(), 'game-data-test-'))
  context.after(() => rm(folder, { recursive: true }))
  return folder
}

/** A folder that has already published these rows, such as those of "items/gear", and nothing else. */
export async function withPublished(context: TestContext, files: Record<string, Row[]>): Promise<string> {
  const root = await temporaryFolder(context)
  for (const [path, rows] of Object.entries(files)) {
    const [dataset = '', file] = path.split('/')
    await mkdir(join(root, dataset, 'v1/1'), { recursive: true })
    const manifest = { dataset, current: '1', gameVersion: '1', fetchedAt: '2026-01-02T03:04:05.000Z', license: '', notice: '', files: [], versions: ['1'] }
    await writeFile(join(root, dataset, 'v1/manifest.json'), JSON.stringify(manifest))
    await writeFile(join(root, dataset, `v1/1/${file}.json`), JSON.stringify(rows))
  }
  return root
}

/** Runs the generator for one of the real datasets, with invented answers from Wynncraft. */
export async function generateFrom(
  root: string,
  name: string,
  answers: [Endpoint, unknown][],
  accept = false,
  corrections: Correction[] = [],
) {
  const dataset = DATASETS.find((one) => one.name === name)
  if (!dataset) throw new Error(`No such dataset: ${name}`)
  const bodies = new Map(answers.map(([{ url }, body]) => [url, body]))
  const read: Source['read'] = async ({ url, schema }) => schema.parse(bodies.get(url))
  const answer = await generate(dataset, { root, accept, corrections, gameVersion: '1.2.3', source: { ...source(), read } })
  return { ...answer, rows: (await readCurrent(root, dataset))?.rows }
}
