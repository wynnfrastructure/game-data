import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { TestContext } from 'node:test'
import { z } from 'zod'
import type { Dataset, Row, Rows } from '../src/datasets.ts'
import type { Source } from '../src/wynncraft.ts'

const Pebble = z.object({
  id: z.string(),
  weight: z.number(),
  touches: z.array(z.string()),
  note: z.string().optional(),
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
