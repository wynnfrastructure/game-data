import assert from 'node:assert/strict'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { z } from 'zod'
import { DATASETS } from '../src/datasets.ts'
import { publish } from '../src/publish-to.ts'
import { DATA } from '../src/versions.ts'
import { schemaFiles } from '../src/write-schemas.ts'
import { temporaryFolder } from './example.ts'

const SITE = 'https://data.example.com'
const MONTH = 'months/v1/2026-12/1'
const NOT_DATA = /^(schemas|types)\/|^(noncommercial\/)?LICENSE|^openapi\.json$/

/** The real files with an invented month, or before there is one. */
async function published(context: TestContext, withMonth: boolean) {
  const target = await temporaryFolder(context)
  const at = '2027-01-02T00:00:00.000Z'
  const month = {
    ...{ month: '2026-12', revision: 1, change: null, madeAt: at, startedAt: at, endedAt: at, whole: true, license: 'MIT', notice: '' },
    notRecorded: { territoryMinutes: 0, guildDays: 0, raidRankings: 0, worldMinutes: 0 },
    files: [{ path: `/${MONTH}/changes.csv.gz`, size: 1, sha256: '', rows: 1 }],
  }
  await mkdir(join(target, MONTH), { recursive: true })
  await writeFile(join(target, 'months/v1/index.json'), JSON.stringify({ data: withMonth ? [month] : [], replaced: [] }))
  const ofMonth = withMonth ? [`${MONTH}/changes.csv.gz`, `${MONTH}/manifest.json`] : []
  for (const path of ofMonth) await writeFile(join(target, path), '')
  const paths = [...(await publish(DATA, target, SITE)), 'months/v1/index.json', ...ofMonth]
  const document = JSON.parse(await readFile(join(target, 'openapi.json'), 'utf8'))
  return { document, paths, files: paths.filter((path) => !NOT_DATA.test(path)) }
}

const operationsIn = (document: any) =>
  Object.entries<any>(document.paths).map(([path, { get }]) => {
    const examples = new Map((get.parameters ?? []).map((one: any) => [one.name, one.example]))
    return { path, get, asked: path.replace(/\{(\w+)\}/g, (_, name) => String(examples.get(name))) }
  })

for (const withMonth of [true, false])
  test(`each published file has an entry, and each entry leads to a file, ${withMonth ? 'with' : 'without'} a month`, async (context) => {
    const { document, files } = await published(context, withMonth)
    const operations = operationsIn(document)
    const entries = operations.map(({ path }) => new RegExp(`^${path.replace(/\{\w+\}/g, '[^/]+').replaceAll('.', '\\.')}$`))
    assert.deepEqual(files.filter((file) => entries.filter((entry) => entry.test(`/${file}`)).length !== 1), [])
    assert.deepEqual(operations.filter(({ asked }) => !files.includes(asked.slice(1))).map(({ asked }) => asked), [])
    for (const { get, asked } of operations) assert.equal(get['x-codeSamples'][0].source, `curl "${SITE}${asked}"`)
    assert.equal(new Set(operations.map(({ get }) => get.operationId)).size, operations.length)
    const tags = document.tags.map(({ name }: { name: string }) => name)
    assert.deepEqual([...new Set(operations.flatMap(({ get }) => get.tags))], tags)
  })

test('each example fits its schema, and every MIT file of rows shows its first one', async (context) => {
  const { document } = await published(context, true)
  const $defs = document.components.schemas
  let rows = 0
  for (const { path, get } of operationsIn(document)) {
    const { schema, example } = get.responses[200].content['application/json'] ?? {}
    if (example === undefined) {
      assert.match(path, /\/changelog\.json$|\{file\}$|^\/noncommercial\//)
      continue
    }
    const inOne = JSON.parse(JSON.stringify({ ...schema, $defs }).replaceAll('#/components/schemas/', '#/$defs/'))
    const { error } = z.fromJSONSchema(inOne).safeParse(example)
    assert.equal(error && z.prettifyError(error), undefined, path)
    if (path.includes('{version}')) rows += example.length
  }
  assert.equal(rows, DATASETS.flatMap(({ files, license }) => (license ? [] : Object.keys(files))).length)
})

test('a type has the same content as in the published schemas, so no two share a name', async (context) => {
  const { document } = await published(context, true)
  const seen = new Set<string>()
  for (const [path, content] of Object.entries(schemaFiles())) {
    if (!path.endsWith('.schema.json')) continue
    const asPublished = JSON.parse(content.replaceAll('#/$defs/', '#/components/schemas/'))
    for (const [name, type] of Object.entries(asPublished.$defs ?? {})) {
      assert.deepEqual(document.components.schemas[name], type, `${name} in ${path}`)
      seen.add(name)
    }
  }
  assert.ok(seen.size > 20)
})

test('tools that write code get a name for every object, only one for the same object, and the right kinds of numbers', async (context) => {
  const { document } = await published(context, true)
  const { schemas } = document.components
  for (const { path, get } of operationsIn(document)) {
    const { content } = get.responses[200]
    if (path.endsWith('{file}')) {
      for (const { schema } of Object.values<any>(content)) assert.deepEqual(schema, { type: 'string', format: 'binary' })
      continue
    }
    const { schema } = content['application/json']
    assert.ok((schema.items ?? schema).$ref, path)
  }
  const unnamed = (value: any, path: string): string[] =>
    value === null || typeof value !== 'object'
      ? []
      : [...(value.properties ? [path] : []), ...Object.entries(value).flatMap(([key, one]) => unnamed(one, `${path}/${key}`))]
  assert.deepEqual(unnamed(schemas, '').filter((path) => path.split('/').length > 2), [], 'these need an `id`')
  const contents = Object.values(schemas).map((schema) => JSON.stringify(schema))
  assert.deepEqual(contents.filter((one, index) => contents.indexOf(one) !== index), [])
  assert.doesNotMatch(JSON.stringify(schemas), new RegExp(String(Number.MAX_SAFE_INTEGER)))
  assert.deepEqual([schemas.Gear.properties.powderSlots, schemas.Manifest.properties.fetchedAt.format], [{ type: 'integer', format: 'int64' }, 'date-time'])
})

test('the address comes from the command, and the introduction is the text for people', async (context) => {
  const { document, paths } = await published(context, true)
  assert.deepEqual(document.servers, [{ url: SITE }])
  assert.equal(document.info.license.url, `${SITE}/LICENSE.txt`)
  assert.match(document.openapi, /^3\.1\.\d+$/)
  const text = await readFile(join(import.meta.dirname, '../USING.md'), 'utf8')
  assert.equal(`# ${document.info.title}\n\n${document.info.description}`, text)
  const elsewhere = [...text.matchAll(/\]\(([^)]*)\)/g)].map(([, link]) => link).filter((link) => !link?.startsWith('https://'))
  assert.deepEqual(elsewhere, [], 'the docs are on another address, so a link without one leads nowhere there')
  assert.ok(paths.indexOf('openapi.json') > paths.findLastIndex((path) => path.endsWith('gear.json')))
})
