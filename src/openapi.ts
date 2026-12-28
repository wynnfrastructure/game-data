import { readFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { z } from 'zod'
import { readCorrections } from './corrections.ts'
import { INDEX } from './dataset-index.ts'
import { withCredit, type Dataset } from './datasets.ts'
import { HISTORY, historyOf, OLDER, olderHistoryOf } from './history.ts'
import { API, MONTHS } from './months.ts'
import { Changelog, Correction, History, Index, Manifest, MonthList } from './schemas.ts'
import { LICENSE, readCurrent } from './versions.ts'
import { jsonSchema } from './write-schemas.ts'

export const OPENAPI = 'openapi.json'

interface Entry {
  path: string
  tag: string
  about: string
  /** Without one, the answer is a file that isn't JSON, or not always. */
  schema?: z.ZodType
  example?: unknown
  /** What stands in the path between braces, with an example that works. */
  parts?: Record<string, { about: string; example: string }>
}

/** The files of a month can have any of these types, and always come as they are. */
const FILE = { schema: { type: 'string', format: 'binary' } }

const [OF_MONTHS, OTHERS] = ['Months', 'Index and corrections']

async function entriesOf(data: string, dataset: Dataset): Promise<Entry[]> {
  const published = await readCurrent(data, dataset)
  if (!published) return []
  const { manifest, rows } = published
  const { license, credit } = dataset
  const folder = `${dataset.name}/${dataset.version}`
  const tag = dataset.name.charAt(0).toUpperCase() + dataset.name.slice(1)
  const [history, older] = [await historyOf(data, dataset), await olderHistoryOf(data, dataset)]
  const ofItems = (file: string, about: string, content?: History) =>
    content
      ? [
          {
            path: `${folder}/${file}`,
            tag,
            about: `${about}. The example shows only one item`,
            schema: History,
            example: { ...content, leftOut: content.leftOut.slice(0, 1), items: content.items.slice(0, 1) },
          },
        ]
      : []
  const parts = { version: { about: `A version, such as \`current\` in \`/${folder}/manifest.json\``, example: manifest.current } }
  return [
    {
      path: `${folder}/manifest.json`,
      tag,
      about: withCredit('The newest version, and its files with their size and SHA-256. The example shows only one file and one version', credit),
      schema: Manifest,
      example: { ...manifest, files: manifest.files.slice(0, 1), versions: [manifest.current] },
    },
    ...Object.entries(dataset.files).map(([file, { about, schema }]) => ({
      path: `${folder}/{version}/${file}.json`,
      tag,
      about: withCredit(about, credit),
      schema: z.array(schema),
      // This description is MIT, so no row of a file with another licence can be in it.
      example: license ? undefined : rows[file]?.slice(0, 1),
      parts,
    })),
    {
      path: `${folder}/{version}/changelog.json`,
      tag,
      about: withCredit('What was added, removed and changed since the version before', credit),
      schema: Changelog,
      parts,
    },
    ...ofItems(HISTORY, `How each row of ${dataset.history?.map((name) => `${name}.json`).join(', ')} changed since August 2024`, history),
    ...ofItems(OLDER, 'How gear and ingredients changed before Wynn 2.0, from October 2017 to December 2021', older),
  ]
}

function entriesOfMonths({ data }: MonthList): Entry[] {
  const [newest] = data
  const columns = `The [docs of the live API](${API}/docs?api=api#tag/monthly-files) explain each file and its columns`
  const list = {
    path: MONTHS,
    tag: OF_MONTHS,
    about: `Every finished month, with its files, their size and SHA-256. ${columns}`,
    schema: MonthList,
    example: { data: data.slice(0, 1), replaced: [] },
  }
  if (!newest) return [list]
  const parts = {
    month: { about: 'A month in the list', example: newest.month },
    revision: { about: 'Its revision in the list', example: String(newest.revision) },
    file: { about: 'The name of a file of that month, or `manifest.json`', example: basename(newest.files[0]?.path ?? 'manifest.json') },
  }
  const path = MONTHS.replace(INDEX, '{month}/{revision}/{file}')
  return [list, { path, tag: OF_MONTHS, about: `One file of a month. ${columns}`, parts }]
}

/** Such as "getItemsV1MajorIds". Tools that write code call their functions this. */
const nameFor = (path: string) =>
  `get-${path.replace('{version}/', '').replace('.json', '')}`.replaceAll(/[^a-z0-9]+([a-z0-9]?)/g, (_, first: string) => first.toUpperCase())

/** Describes every published file for the docs, and for tools that write code. */
export async function openapiOf(
  data: string,
  site: string,
  { datasets, index, list, history }: { datasets: Dataset[]; index: Index; list: string; history?: MonthList },
): Promise<string> {
  const text = await readFile(join(import.meta.dirname, '../USING.md'), 'utf8')
  const [, title, description] = /^# (.+)\n\n([^]*)$/.exec(text) ?? []
  const entries: Entry[] = [
    ...(await Promise.all(datasets.map((dataset) => entriesOf(data, dataset)))).flat(),
    ...(history ? entriesOfMonths(history) : []),
    { path: INDEX, tag: OTHERS, about: 'Every dataset, with its manifest, newest version, licence and age', schema: Index, example: index },
    {
      path: 'corrections.json',
      tag: OTHERS,
      about: "Every mistake of Wynncraft's that is right here, with the reason and the proof",
      schema: z.array(Correction),
      example: (await readCorrections(list)).slice(0, 1),
    },
  ]
  // All in one, so that Zod refuses two types with one name.
  const all = z.object(Object.fromEntries(entries.flatMap(({ path, schema }) => (schema ? [[path, schema]] : []))))
  const { properties, $defs } = JSON.parse(
    JSON.stringify(jsonSchema(all)).replaceAll('#/$defs/', '#/components/schemas/'),
  )
  const operation = ({ path, tag, about, schema, example, parts = {} }: Entry) => {
    const toTry = path.replaceAll(/\{(\w+)\}/g, (_, part: string) => parts[part]?.example ?? part)
    return {
      operationId: nameFor(path),
      tags: [tag],
      summary: basename(path) === '{file}' ? 'A file of a month' : basename(path),
      description: about,
      'x-codeSamples': [{ lang: 'shell', label: 'curl', source: `curl "${site}/${toTry}"` }],
      parameters: Object.entries(parts).map(([name, part]) => ({
        name,
        in: 'path',
        required: true,
        description: part.about,
        schema: { type: 'string' },
        example: part.example,
      })),
      responses: {
        200: {
          description: 'OK',
          content: schema
            ? { 'application/json': { schema: properties[path], ...(example !== undefined && { example }) } }
            : { 'application/gzip': FILE, 'text/csv': FILE, 'application/json': FILE },
        },
      },
    }
  }
  return `${JSON.stringify({
    // Common generators refuse 3.2.
    openapi: '3.1.0',
    info: { title, version: '1', license: { name: `${LICENSE}, except for the files under /noncommercial`, url: `${site}/LICENSE.txt` }, description },
    servers: [{ url: site }],
    tags: [...new Set(entries.map(({ tag }) => tag))].map((name) => ({ name })),
    paths: Object.fromEntries(entries.map((entry) => [`/${entry.path}`, { get: operation(entry) }])),
    components: { schemas: $defs },
  })}\n`
}
