import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { gzipSync } from 'node:zlib'
import { collect } from '../src/months.ts'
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
    const months = { list: LIST, license: 'MIT' }
    state.site = { ...result.files, '/index.json': Buffer.from(JSON.stringify({ notice: '', datasets: [], months })) }
    return result
  }
  return { state, collected, deploy }
}

const [NOVEMBER, DECEMBER] = [month('2026-11'), month('2026-12')]
const namesOf = (months: Month[]) => months.map(({ month, revision }) => `${month}/${revision}`)

test('a finished month gets to the address as the API made it, newest first, and only once', async (context) => {
  const { state, deploy } = await standIns(context)
  state.api = has([DECEMBER, NOVEMBER])
  const { problems, files, list } = await deploy()
  assert.deepEqual(problems, [])
  assert.deepEqual(list, { data: [DECEMBER.manifest, NOVEMBER.manifest], replaced: [] })
  const { [`/${LIST}`]: _, ...others } = files
  assert.deepEqual(others, { ...NOVEMBER.files, ...DECEMBER.files })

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

const otherDecember = month('2026-12', 1, { madeAt: '2027-01-09T00:00:00.000Z' })
for (const [trouble, api, message] of [
  ['is down', { '*': 503 }, /api\.example\.com.*HTTP 503/],
  ['has no such address', {}, /months\/v1 isn't there/],
  ['is slow', { '*': 'nothing at all' }, /api\.example\.com.*(abort|timeout)/i],
  ['answers with a page', { '*': Buffer.from('<html>\n::error::Try later</html>') }, /isn't in the form we expect/],
  ['answers with another form', { '*': Buffer.from('{"data":[{"month":"2026-12"}]}') }, /isn't in the form we expect/],
  ['has an empty list', has([]), /no longer lists 2026-12\/1/],
  ['was restored from an older copy', has([NOVEMBER]), /no longer lists 2026-12\/1/],
  ['made the same revision again', has([otherDecember, NOVEMBER]), /has other files for 2026-12\/1/],
] as [string, Record<string, Answer>, RegExp][])
  test(`what is public stays as it is when the API ${trouble}, and the job says so`, async (context) => {
    const { state, deploy } = await standIns(context)
    state.api = has([DECEMBER, NOVEMBER])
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
  const [changes = '', coverage = ''] = DECEMBER.manifest.files.map(({ path }) => path)
  const manifest = '/months/v1/2026-12/1/manifest.json'
  const wrong: Record<string, Answer>[] = [
    { [changes]: Buffer.from('other') },
    { [changes]: Buffer.alloc(DECEMBER.files[changes]?.length ?? 0) },
    { [coverage]: 404 },
    { [coverage]: 'nothing at all' },
    { [manifest]: NOVEMBER.files['/months/v1/2026-11/1/manifest.json'] ?? 404 },
    { [manifest]: Buffer.from('[') },
  ]
  for (const answers of wrong) {
    state.api = { ...has([DECEMBER, NOVEMBER]), ...answers }
    const { problems, list, files } = await deploy()
    assert.deepEqual(namesOf(list.data), ['2026-11/1'])
    assert.deepEqual(Object.keys(files).filter((path) => path.includes('2026-12')), [])
    assert.match(problems.join('\n'), /^2026-12\/1 can't be published yet: /)
  }
  state.api = has([DECEMBER, NOVEMBER])
  assert.deepEqual(namesOf((await deploy()).list.data), ['2026-12/1', '2026-11/1'])
})

test('a new revision comes beside the old one, which stays at its address', async (context) => {
  const { state, deploy } = await standIns(context)
  state.api = has([DECEMBER, NOVEMBER])
  await deploy()
  const corrected = month('2026-12', 2)
  state.api = has([corrected, NOVEMBER])
  for (let hour = 0; hour < 2; hour++) {
    const { problems, list, files } = await deploy()
    assert.deepEqual(problems, [])
    assert.deepEqual(list, { data: [corrected.manifest, NOVEMBER.manifest], replaced: [DECEMBER.manifest] })
    for (const [path, content] of Object.entries({ ...DECEMBER.files, ...corrected.files })) assert.deepEqual(files[path], content)
  }
  state.api = has([DECEMBER, NOVEMBER])
  const { problems, list } = await deploy()
  assert.deepEqual(namesOf(list.data), ['2026-12/2', '2026-11/1'])
  assert.match(problems.join('\n'), /no longer lists 2026-12\/2/)
})

test('nothing is collected when nobody can tell what is public, because a deploy would take it away', async (context) => {
  const { state, collected, deploy } = await standIns(context)
  state.api = has([DECEMBER])
  await deploy()
  const site = state.site
  state.api = has([])
  const [file = ''] = Object.keys(DECEMBER.files)
  for (const answers of [
    { [`/${LIST}`]: 503 },
    { [`/${LIST}`]: 'nothing at all' },
    { [`/${LIST}`]: Buffer.from('<html>') },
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
  state.api = has([DECEMBER])
  const { files } = await deploy()
  for (const path of Object.keys(DECEMBER.files)) state.site[path] = 404
  assert.deepEqual((await collected()).files, files)
})

test('one failure is not the end', async (context) => {
  const { state, collected, deploy } = await standIns(context)
  state.api = has([DECEMBER])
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
  state.api = has([month('2026-12', 2), NOVEMBER], [DECEMBER])
  await deploy()
  const { list, files } = await deploy(['2026-12/2'])
  assert.deepEqual(namesOf(list.data), ['2026-11/1'])
  assert.deepEqual(Object.keys(files).filter((path) => path.includes('2026-12')), [])
  assert.deepEqual(namesOf((await deploy(['2026-12/2'])).list.data), ['2026-11/1'])
})

test('a list can not put a file anywhere else, nor one that Cloudflare refuses', async (context) => {
  const { state, deploy } = await standIns(context)
  const [file] = DECEMBER.manifest.files
  assert.ok(file)
  const evil = Buffer.from('evil')
  const lists: Month['files'][] = [
    ...['/months/v1/2026-12/1/../../../../evil.csv', '/months/v1/2026-11/1/evil.csv', '/items/v1/manifest.json', '/_headers'],
    ...['manifest.json', 'evil.html', 'sub/evil.csv', '.csv', 'evil.csv%2f..'].map((name) => `/months/v1/2026-12/1/${name}`),
  ].map((path) => [{ ...file, path, size: evil.length, sha256: createHash('sha256').update(evil).digest('hex') }])
  lists.push([{ ...file, size: 25 * 1024 * 1024 + 1 }], [file, file])
  for (const files of lists) {
    const { manifest, files: contents } = month('2026-12', 1, { files })
    state.api = { ...has([{ manifest, files: contents }]), '*': evil }
    const { problems, files: published } = await deploy()
    assert.deepEqual(Object.keys(published), [`/${LIST}`], files[0]?.path)
    assert.match(problems.join('\n'), /2026-12\/1 can't be published yet: its list of files/)
  }
})

test('a field that the API adds later reaches the list', async (context) => {
  const { state, deploy } = await standIns(context)
  state.api = has([month('2026-12', 1, { colour: 'red' } as Partial<Month>)])
  for (let hour = 0; hour < 2; hour++) {
    const { problems, files } = await deploy()
    assert.deepEqual(problems, [])
    assert.equal(JSON.parse(String(files[`/${LIST}`])).data[0].colour, 'red')
  }
})
