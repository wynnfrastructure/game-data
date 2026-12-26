import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { promisify } from 'node:util'
import { gzipSync } from 'node:zlib'
import { checkMonths, collect } from '../src/months.ts'
import { MonthList, type Month } from '../src/schemas.ts'
import { temporaryFolder } from './example.ts'

const [SITE, API] = ['https://data.example.com', 'https://api.example.com']
const LIST = 'months/v1/index.json'

/** An invented month, with its files by their path. */
function month(name: string, revision = 1, more: Partial<Month> = {}) {
  const contents: Record<string, Buffer> = {
    'changes.csv.gz': gzipSync(`at,territory\n${name}-05,Pebble ${revision}\n`),
    'coverage.csv': Buffer.from(`dataset,startedAt\nterritories,${name}-01\n`),
    'territories.json': Buffer.from('[{"name":"Pebble"}]'),
  }
  const folder = `/months/v1/${name}/${revision}`
  const manifest: Month = {
    month: name,
    revision,
    change: revision === 1 ? null : 'A pebble was missing.',
    madeAt: '2027-01-02T00:00:09.000Z',
    startedAt: `${name}-01T00:00:00.000Z`,
    endedAt: '2027-01-01T00:00:00.000Z',
    whole: true,
    notRecorded: { territoryMinutes: 0, guildDays: 0, raidRankings: 0, worldMinutes: 0 },
    license: 'MIT',
    notice: 'Invented',
    files: Object.entries(contents).map(([file, content]) => ({
      path: `${folder}/${file}`,
      size: content.length,
      sha256: createHash('sha256').update(content).digest('hex'),
      rows: 1,
    })),
    ...more,
  }
  const files = Object.fromEntries(Object.entries(contents).map(([file, content]) => [`${folder}/${file}`, content]))
  return { manifest, files: { ...files, [`${folder}/manifest.json`]: Buffer.from(JSON.stringify(manifest, null, 2)) } }
}
type Made = ReturnType<typeof month>

type Answer = Buffer | number | 'nothing at all'
/** What the API has: the list with the newest revision of each month, and the files of all of them. */
const has = (listed: Made[], alsoFiles: Made[] = []): Record<string, Answer> => ({
  '/months/v1': Buffer.from(JSON.stringify({ data: listed.map(({ manifest }) => manifest) })),
  ...Object.assign({}, ...[...listed, ...alsoFiles].map(({ files }) => files)),
})

/** A public address and an API that are not on the internet. What `run` collects is what the address then serves. */
async function standIns(context: TestContext) {
  context.mock.timers.enable({ apis: ['Date'], now: Date.parse('2027-02-02T01:00:00Z') })
  const state = { site: {} as Record<string, Answer>, api: {} as Record<string, Answer>, asked: [] as string[] }
  context.mock.method(globalThis, 'fetch', async (url: string, options: { signal: AbortSignal }) => {
    assert.deepEqual(Object.keys(options), ['signal'], 'nothing that identifies anyone is sent')
    state.asked.push(url)
    const [address, answers] = url.startsWith(SITE) ? [SITE, state.site] : [API, state.api]
    assert.ok(url.startsWith(address), url)
    const answer = answers[url.slice(address.length)] ?? answers['*'] ?? 404
    if (answer === 'nothing at all')
      return new Promise((_, reject) => options.signal.addEventListener('abort', () => reject(options.signal.reason)))
    return typeof answer === 'number' ? new Response('no', { status: answer }) : new Response(new Uint8Array(answer))
  })
  state.site['/index.json'] = Buffer.from(JSON.stringify({ notice: '', datasets: [] }))

  const collected = async (withdrawn: string[] = []) => {
    const target = await temporaryFolder(context)
    const problems = await collect(target, { site: SITE, api: API, withdrawn, pause: 0, patience: 100 })
    const found = await readdir(target, { recursive: true, withFileTypes: true })
    const paths = found.filter((one) => one.isFile()).map((one) => join(one.parentPath, one.name).slice(target.length))
    const files = Object.fromEntries(await Promise.all(paths.map(async (path) => [path, await readFile(target + path)])))
    const list = MonthList.parse(JSON.parse(String(files[`/${LIST}`])))
    return { problems, files, list }
  }
  const deploy = async (withdrawn?: string[]) => {
    const result = await collected(withdrawn)
    const newest = result.list.data[0]?.month
    const months = { list: LIST, ...(newest && { newest }), license: 'MIT' }
    state.site = { ...result.files, '/index.json': Buffer.from(JSON.stringify({ notice: '', datasets: [], months })) }
    return result
  }
  return { state, collected, deploy }
}

const [DECEMBER, JANUARY] = [month('2026-12'), month('2027-01')]
const namesOf = (months: Month[]) => months.map(({ month, revision }) => `${month}/${revision}`)

test('a finished month gets to the address as the API made it, newest first, and only once', async (context) => {
  const { state, deploy } = await standIns(context)
  state.api = has([JANUARY, DECEMBER])
  const { problems, files, list } = await deploy()
  assert.deepEqual(problems, [])
  assert.deepEqual(list, { data: [JANUARY.manifest, DECEMBER.manifest], replaced: [] })
  const { [`/${LIST}`]: _, ...others } = files
  assert.deepEqual(others, { ...DECEMBER.files, ...JANUARY.files })

  state.asked = []
  assert.deepEqual((await deploy()).files, files)
  assert.deepEqual(state.asked.filter((url) => url.startsWith(API)), [`${API}/months/v1`])
})

test('before the first month there is an empty list, also when the API is down', async (context) => {
  const { state, deploy } = await standIns(context)
  state.api = { '*': 503 }
  assert.deepEqual((await deploy()).list, { data: [], replaced: [] })
  state.api = has([])
  const { problems, list } = await deploy()
  assert.deepEqual([problems, list], [[], { data: [], replaced: [] }])
})

const otherJanuary = month('2027-01', 1, { madeAt: '2027-01-09T00:00:00.000Z' })
for (const [trouble, api, message] of [
  ['is down', { '*': 503 }, /api\.example\.com.*HTTP 503/],
  ['has no such address', {}, /months\/v1 isn't there/],
  ['is slow', { '*': 'nothing at all' }, /api\.example\.com.*(abort|timeout)/i],
  ['answers with a page', { '*': Buffer.from('<html>\n::error::Try later</html>') }, /isn't in the form we expect/],
  ['answers with another form', { '*': Buffer.from('{"data":[{"month":"2027-01"}]}') }, /isn't in the form we expect/],
  ['has an empty list', has([]), /no longer lists 2027-01\/1/],
  ['was restored from an older copy', has([DECEMBER]), /no longer lists 2027-01\/1/],
  ['made the same revision again', has([otherJanuary, DECEMBER]), /has other files for 2027-01\/1/],
] as [string, Record<string, Answer>, RegExp][])
  test(`what is public stays as it is when the API ${trouble}, and the job says so`, async (context) => {
    const { state, deploy } = await standIns(context)
    state.api = has([JANUARY, DECEMBER])
    const { files } = await deploy()
    state.api = api
    for (let hour = 0; hour < 2; hour++) {
      const later = await deploy()
      assert.deepEqual(later.files, files)
      assert.match(later.problems.join('\n'), message)
      assert.doesNotMatch(later.problems.join('\n'), /::|\n.*Try later/)
    }
  })

test('a month with a file that is missing or not as its manifest says waits, and the others go on', async (context) => {
  const { state, deploy } = await standIns(context)
  const [changes = '', coverage = ''] = JANUARY.manifest.files.map(({ path }) => path)
  const manifest = '/months/v1/2027-01/1/manifest.json'
  const wrong: Record<string, Answer>[] = [
    { [changes]: Buffer.from('other') },
    { [changes]: Buffer.alloc(JANUARY.files[changes]?.length ?? 0) },
    { [coverage]: 404 },
    { [coverage]: 'nothing at all' },
    { [manifest]: DECEMBER.files['/months/v1/2026-12/1/manifest.json'] ?? 404 },
    { [manifest]: Buffer.from('[') },
  ]
  for (const answers of wrong) {
    state.api = { ...has([JANUARY, DECEMBER]), ...answers }
    const { problems, list, files } = await deploy()
    assert.deepEqual(namesOf(list.data), ['2026-12/1'])
    assert.deepEqual(Object.keys(files).filter((path) => path.includes('2027-01')), [])
    assert.match(problems.join('\n'), /^2027-01\/1 can't be published yet: /)
  }
  state.api = has([JANUARY, DECEMBER])
  assert.deepEqual(namesOf((await deploy()).list.data), ['2027-01/1', '2026-12/1'])
})

test('a new revision comes beside the old one, which stays at its address', async (context) => {
  const { state, deploy } = await standIns(context)
  state.api = has([JANUARY, DECEMBER])
  await deploy()
  const corrected = month('2027-01', 2)
  state.api = has([corrected, DECEMBER])
  for (let hour = 0; hour < 2; hour++) {
    const { problems, list, files } = await deploy()
    assert.deepEqual(problems, [])
    assert.deepEqual(list, { data: [corrected.manifest, DECEMBER.manifest], replaced: [JANUARY.manifest] })
    for (const [path, content] of Object.entries({ ...JANUARY.files, ...corrected.files })) assert.deepEqual(files[path], content)
  }
  state.api = has([JANUARY, DECEMBER])
  const { problems, list } = await deploy()
  assert.deepEqual(namesOf(list.data), ['2027-01/2', '2026-12/1'])
  assert.match(problems.join('\n'), /no longer lists 2027-01\/2/)
})

test('nothing is collected when nobody can tell what is public, because a deploy would take it away', async (context) => {
  const { state, collected, deploy } = await standIns(context)
  state.api = has([JANUARY])
  await deploy()
  const site = state.site
  state.api = has([])
  const [file = ''] = Object.keys(JANUARY.files)
  for (const answers of [
    { [`/${LIST}`]: 503 },
    { [`/${LIST}`]: 'nothing at all' },
    { [`/${LIST}`]: Buffer.from('<html>') },
    { [`/${LIST}`]: Buffer.from('{"data":[],"replaced":[]}') },
    { [`/${LIST}`]: Buffer.from(JSON.stringify({ data: [DECEMBER.manifest], replaced: [] })), ...DECEMBER.files },
    { '/index.json': 503 },
    { '/index.json': Buffer.from('<html>') },
    { [`/${LIST}`]: 404 },
    { [`/${LIST}`]: 404, '/index.json': 404 },
    { [file]: 404 },
    { [file]: Buffer.from('other') },
  ] as Record<string, Answer>[]) {
    state.site = { ...site, ...answers }
    await assert.rejects(collected(), Error, JSON.stringify(answers))
  }
})

test('a public file that the address lost comes back from the API', async (context) => {
  const { state, collected, deploy } = await standIns(context)
  state.api = has([JANUARY])
  const { files } = await deploy()
  for (const path of Object.keys(JANUARY.files)) state.site[path] = 404
  assert.deepEqual((await collected()).files, files)
})

test('one failure is not the end', async (context) => {
  const { state, collected, deploy } = await standIns(context)
  state.api = has([JANUARY])
  await deploy()
  const { fetch } = globalThis
  let failures = 0
  context.mock.method(globalThis, 'fetch', async (url: string, options: RequestInit) =>
    failures++ % 2 === 0 ? new Response('', { status: 502 }) : fetch(url, options),
  )
  assert.deepEqual((await collected()).problems, [])
})

test('a month that nobody may have any more goes, and does not come back', async (context) => {
  const { state, deploy } = await standIns(context)
  state.api = has([month('2027-01', 2), DECEMBER], [JANUARY])
  await deploy()
  const { list, files } = await deploy(['2027-01/2'])
  assert.deepEqual(namesOf(list.data), ['2026-12/1'])
  assert.deepEqual(Object.keys(files).filter((path) => path.includes('2027-01')), [])
  assert.deepEqual(namesOf((await deploy(['2027-01/2'])).list.data), ['2026-12/1'])
})

test('a list can not put a file anywhere else', async (context) => {
  const { state, deploy } = await standIns(context)
  const [file] = JANUARY.manifest.files
  assert.ok(file)
  const evil = Buffer.from('evil')
  const lists = [
    ...['/months/v1/2027-01/1/../../../../evil.csv', '/months/v1/2026-12/1/evil.csv', '/items/v1/manifest.json', '/_headers'],
    ...['manifest.json', 'evil.html', 'sub/evil.csv', '.csv', 'evil.csv%2f..'].map((name) => `/months/v1/2027-01/1/${name}`),
  ].map((path) => [{ ...file, path, size: evil.length, sha256: createHash('sha256').update(evil).digest('hex') }])
  lists.push([file, file])
  for (const files of lists) {
    const { manifest, files: contents } = month('2027-01', 1, { files })
    state.api = { ...has([{ manifest, files: contents }]), '*': evil }
    const { problems, files: published } = await deploy()
    assert.deepEqual(Object.keys(published), [`/${LIST}`], files[0]?.path)
    assert.match(problems.join('\n'), /2027-01\/1 can't be published yet: its files would not all have an address of their own/)
  }
})

test('a field that the API adds later reaches the list', async (context) => {
  const { state, deploy } = await standIns(context)
  state.api = has([month('2027-01', 1, { colour: 'red' } as Partial<Month>)])
  for (let hour = 0; hour < 2; hour++) {
    const { problems, files } = await deploy()
    assert.deepEqual(problems, [])
    assert.equal(JSON.parse(String(files[`/${LIST}`])).data[0].colour, 'red')
  }
})

test('a month that could block later deploys is refused, and the others go on', async (context) => {
  const { state, deploy } = await standIns(context)
  const [file] = JANUARY.manifest.files
  assert.ok(file)
  const many = Array.from({ length: 21 }, (_, index) => ({ ...file, path: `/months/v1/2027-01/1/file-${index}.csv` }))
  const large = many.slice(0, 2).map((one) => ({ ...one, size: 13 * 1024 * 1024 }))
  for (const [bad, reason] of [
    [month('2027-01', 1, { files: many }), /more than 20 files/],
    [month('2027-01', 1, { files: large }), /too large/],
    [month('2027-01', 1, { change: 'x'.repeat(20_000) }), /too long/],
    [month('2027-02'), /isn't one that we recorded and that is over/],
    [month('9999-12'), /isn't one that we recorded and that is over/],
    [month('2026-11'), /isn't one that we recorded and that is over/],
  ] as [Made, RegExp][]) {
    const everyFile = Object.fromEntries(bad.manifest.files.map(({ path }) => [path, JANUARY.files[file.path] ?? 404]))
    state.api = { ...has([bad, DECEMBER]), ...(bad.manifest.files.length > 3 && everyFile) }
    const { problems, list } = await deploy()
    assert.deepEqual(namesOf(list.data), ['2026-12/1'])
    assert.equal(problems.length, 1)
    assert.match(problems[0] ?? '', reason)
  }
})

test('one bad entry in the list of the API is reported, and holds nothing else back', async (context) => {
  const { state, deploy } = await standIns(context)
  for (const bad of [null, 'text', {}, month('2026-99').manifest, month('2027-00').manifest, month('2027-01', 1.5).manifest, month('2027-01', 1000).manifest]) {
    state.api = { ...has([JANUARY]), '/months/v1': Buffer.from(JSON.stringify({ data: [bad, JANUARY.manifest] })) }
    state.site = { '/index.json': Buffer.from(JSON.stringify({ notice: '', datasets: [] })) }
    const { problems, list } = await deploy()
    assert.deepEqual(namesOf(list.data), ['2027-01/1'])
    assert.deepEqual(problems, ["Entry 1 of the API's list isn't in the form we expect."])
  }
})

test('a month that the API lists twice comes in once', async (context) => {
  const { state, deploy } = await standIns(context)
  state.api = has([month('2027-01', 2), JANUARY])
  const { problems, list } = await deploy()
  assert.deepEqual([namesOf(list.data), namesOf(list.replaced)], [['2027-01/2'], []])
  assert.match(problems.join('\n'), /^2027-01\/1 can't be published yet: the API lists this month twice$/)
})

test('a folder that lacks a public month is never ready to be sent', async (context) => {
  const { state, deploy } = await standIns(context)
  const check = async (folder: string, withdrawn: string[] = []) => checkMonths(folder, { site: SITE, withdrawn, pause: 0, patience: 100 })
  const folderWith = async (list?: object) => {
    const folder = await temporaryFolder(context)
    await mkdir(join(folder, 'months/v1'), { recursive: true })
    if (list) await writeFile(join(folder, LIST), JSON.stringify(list))
    return folder
  }
  const [none, empty] = [await folderWith(), await folderWith({ data: [], replaced: [] })]
  await assert.rejects(check(none), /collect-months/, 'also before there is a public month')
  await check(empty)

  state.api = has([JANUARY, DECEMBER])
  await deploy()
  state.api = has([month('2027-01', 2), DECEMBER])
  const { list } = await deploy()
  await check(await folderWith(list))
  await assert.rejects(check(none), /collect-months/)
  await assert.rejects(check(empty), /2027-01\/2, 2026-12\/1, 2027-01\/1/)
  await assert.rejects(check(await folderWith({ data: [JANUARY.manifest, DECEMBER.manifest], replaced: [] })), /lacks 2027-01\/2, .*collect-months/)
  await check(await folderWith({ data: [JANUARY.manifest, DECEMBER.manifest], replaced: [] }), ['2027-01/2'])
  state.site['/index.json'] = 503
  await assert.rejects(check(await folderWith(list)), /HTTP 503/)
})

test('the command of before the months fills no folder, so a run from then can take nothing away', async (context) => {
  const target = await temporaryFolder(context)
  const old = promisify(execFile)(process.execPath, [join(import.meta.dirname, '../src/publish-to.ts'), target])
  await assert.rejects(old, /Name a folder and the public address/)
  assert.deepEqual(await readdir(target), [])
})
