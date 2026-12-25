import assert from 'node:assert/strict'
import { cp, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { DATASETS } from '../src/datasets.ts'
import { inPublishOrder, publish } from '../src/publish-to.ts'
import { DATA, folderOf, readCurrent } from '../src/versions.ts'
import { temporaryFolder } from './example.ts'

test('manifests are published last', () => {
  assert.deepEqual(inPublishOrder(['a/v1/manifest.json', 'b/v1/1-x/z.json', 'b/v1/manifest.json', 'a/v1/1-x/y.json']), [
    'a/v1/1-x/y.json',
    'b/v1/1-x/z.json',
    'a/v1/manifest.json',
    'b/v1/manifest.json',
  ])
})

test('publishing again copies nothing, and never replaces a published version', async (context) => {
  const target = await temporaryFolder(context)
  const first = await publish(DATA, target)
  assert.match(first.at(-1) ?? '', /manifest\.json$/)
  assert.deepEqual(await publish(DATA, target), [])

  await writeFile(join(target, 'schemas/manifest.schema.json'), 'older')
  assert.deepEqual(await publish(DATA, target), ['schemas/manifest.schema.json'])

  const published = first.find((path) => path.endsWith('/gear.json')) ?? ''
  await writeFile(join(target, published), 'other')
  await assert.rejects(publish(DATA, target), /already published with other content/)
  assert.equal(await readFile(join(target, published), 'utf8'), 'other')
})

test('damaged data is not published', async (context) => {
  const copy = await temporaryFolder(context)
  await cp(DATA, copy, { recursive: true })
  const [dataset] = DATASETS
  assert.ok(dataset)
  const current = await readCurrent(copy, dataset)
  await rm(join(folderOf(copy, dataset), current?.manifest.files[0]?.path ?? ''))
  await assert.rejects(publish(copy, await temporaryFolder(context)), /Nothing was published/)
})
