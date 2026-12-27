import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { isDeepStrictEqual } from 'node:util'
import { z } from 'zod'
import { INDEX } from './dataset-index.ts'
import { Index, Month, MonthList } from './schemas.ts'
import { format, sha256 } from './versions.ts'

export const API = 'https://api-test.scyu.dev'
const FOLDER = 'months/v1'
export const MONTHS = `${FOLDER}/${INDEX}`
const FIRST = '2026-12'
/** More than any month needs. What comes in stays for good, so without limits one faulty answer could block every later deploy. */
const MOST_FILES = 20
/** Bytes of all files of a month. Cloudflare refuses everything when a single file is larger than this. */
const LARGEST = 25 * 1024 * 1024
/** Characters of a month in the list, which is a file with the same limit. */
const LONGEST = 20_000
const ATTEMPTS = 3
const MINUTE = 60_000

/** Revisions that nobody may have any more, such as '2026-12/1'. Everything else that was public stays public. */
const WITHDRAWN: string[] = []

const nameOf = ({ month, revision }: Month) => `${month}/${revision}`
export const folderOf = (one: Month) => `${FOLDER}/${nameOf(one)}`

/** Gives the file at a path, or nothing when there is none. */
type Read = (path: string) => Promise<Buffer | undefined>

/** Reads from one address, for so many milliseconds in total. After that, everything fails at once. */
function reader(address: string, patience: number, pause: number): Read {
  const deadline = AbortSignal.timeout(patience)
  return async (path) => {
    for (let attempt = 1; ; attempt++) {
      try {
        const answer = await fetch(`${address}/${path}`, { signal: AbortSignal.any([deadline, AbortSignal.timeout(MINUTE)]) })
        if (answer.status === 404) return undefined
        if (!answer.ok) throw new Error(`HTTP ${answer.status}`)
        return Buffer.from(await answer.arrayBuffer())
      } catch (error) {
        if (attempt === ATTEMPTS || deadline.aborted) throw new Error(`${address}/${path}: ${(error as Error).message}`)
        await wait(attempt * pause)
      }
    }
  }
}

/** Gives back what was sent, also fields that we don't know. The error never quotes it, because it ends up in a public log. */
function parse<Schema extends z.ZodType>(schema: Schema, content: Buffer | undefined, path: string): z.infer<Schema> {
  if (!content) throw new Error(`${path} isn't there`)
  let value: unknown
  try {
    value = JSON.parse(content.toString())
  } catch {}
  if (!schema.safeParse(value).success) throw new Error(`${path} isn't in the form we expect`)
  return value as z.infer<Schema>
}

/** The list that `collect` left in a folder, or nothing when it wasn't used. */
export async function listIn(folder: string): Promise<MonthList | undefined> {
  const list = await readFile(join(folder, MONTHS)).catch(() => undefined)
  return list && parse(MonthList, list, MONTHS)
}

/** Fails when nobody can tell what is public, because a deploy takes away everything that it doesn't have. */
async function publicMonths(site: Read): Promise<Month[]> {
  const { months } = parse(Index, await site(INDEX), INDEX)
  const list = await site(MONTHS)
  // Before the first time there is no list, and then the index doesn't name one.
  if (!list && !months) return []
  const { data, replaced } = parse(MonthList, list, MONTHS)
  if (months?.newest && !data.some(({ month }) => month === months.newest))
    throw new Error(`${MONTHS} is out of date: it lacks ${months.newest}, which the index names`)
  return [...data, ...replaced]
}

/** Why a new month can't come in, if there is a reason. */
function objectionTo(one: Month): string | undefined {
  if (one.month < FIRST || one.month >= new Date().toISOString().slice(0, 7)) return "it isn't one that we recorded and that is over"
  if (one.files.length > MOST_FILES) return `it has more than ${MOST_FILES} files`
  if (one.files.reduce((sum, { size }) => sum + size, 0) > LARGEST) return 'its files are too large'
  if (JSON.stringify(one).length > LONGEST) return 'its entry in the list is too long'
  return undefined
}

/** The paths become files here, so they may lead nowhere else. */
function hasGoodPaths(one: Month) {
  const start = `/${folderOf(one)}/`
  const paths = one.files.map(({ path }) => path)
  const isGood = (path: string) =>
    path.startsWith(start) && /^(?!manifest\.)[a-z0-9-]+\.(csv|csv\.gz|json)$/.test(path.slice(start.length))
  return paths.every(isGood) && new Set(paths).size === paths.length
}

/** Writes all files of a month, or none. Each comes from the first source that has it as it was published. */
async function save(target: string, one: Month, sources: Read[]) {
  if (!hasGoodPaths(one)) throw new Error('its files would not all have an address of their own')
  const files = new Map<string, Buffer>()
  const get = async (path: string, isRight: (content: Buffer) => boolean) => {
    const problems: string[] = []
    for (const source of sources) {
      try {
        const content = await source(path)
        if (!content) throw new Error(`${path} isn't there`)
        if (!isRight(content)) throw new Error(`${path} isn't what the list says`)
        files.set(path, content)
        return
      } catch (error) {
        problems.push((error as Error).message)
      }
    }
    throw new Error(problems.join(', '))
  }
  for (const { path, size, sha256: sum } of one.files)
    await get(path.slice(1), (content) => content.length === size && sha256(content) === sum)
  const manifest = `${folderOf(one)}/manifest.json`
  await get(manifest, (content) => isDeepStrictEqual(parse(Month, content, manifest), one))

  await mkdir(join(target, folderOf(one)), { recursive: true })
  for (const [path, content] of files) await writeFile(join(target, path), content)
}

/** Puts the newest revision of each month in one list and the others in another, both with the newest first. */
function listOf(all: Month[]): MonthList {
  const sorted = all.toSorted((a, b) => b.month.localeCompare(a.month) || b.revision - a.revision)
  const isNewest = (one: Month, index: number) => sorted[index - 1]?.month !== one.month
  return { data: sorted.filter(isNewest), replaced: sorted.filter((one, index) => !isNewest(one, index)) }
}

interface Options {
  /** The public address. */
  site: string
  api?: string
  withdrawn?: string[]
  /** Milliseconds before the second attempt. */
  pause?: number
  /** Milliseconds for everything new from the API, so that a slow one leaves time for the rest. What is public gets twice that. */
  patience?: number
}

/**
 * Fills the folder with every month that is public now, and then with new ones from the API. Fails when a public one
 * can't be had, and then nothing may be sent. Gives back what went wrong with the API, which takes nothing away.
 */
export async function collect(
  target: string,
  { site, api = API, withdrawn = WITHDRAWN, pause = 2_000, patience = 3 * MINUTE }: Options,
): Promise<string[]> {
  const isAllowed = (one: Month) => !withdrawn.includes(nameOf(one))
  // ponytail: gets every month again on each run, about 200 MB after three years. Keep them in actions/cache when that takes too long.
  const [address, spare] = [reader(site, 2 * patience, pause), reader(api, 2 * patience, pause)]
  const all = (await publicMonths(address)).filter(isAllowed)
  for (const one of all) await save(target, one, [address, spare])
  const before = listOf(all).data

  const problems: string[] = []
  const source = reader(api, patience, pause)
  try {
    const { data } = parse(z.object({ data: z.array(z.unknown()) }), await source(FOLDER), `${api}/${FOLDER}`)
    const offered = data.flatMap((one, index) => {
      if (Month.safeParse(one).success) return [one as Month]
      problems.push(`Entry ${index + 1} of the API's list isn't in the form we expect.`)
      return []
    })
    for (const ours of before)
      if (!offered.some(({ month, revision }) => month === ours.month && revision >= ours.revision))
        problems.push(`The API no longer lists ${nameOf(ours)}. It stays public.`)
    for (const one of offered.filter(isAllowed)) {
      const ours = all.find((other) => nameOf(other) === nameOf(one))
      if (ours && !isDeepStrictEqual(ours, one))
        problems.push(`The API now has other files for ${nameOf(one)}. The public ones stay.`)
      if (ours) continue
      try {
        const isFirst = offered.find(({ month }) => month === one.month) === one
        const objection = isFirst ? objectionTo(one) : 'the API lists this month twice'
        if (objection) throw new Error(objection)
        await save(target, one, [source])
        all.push(one)
      } catch (error) {
        problems.push(`${nameOf(one)} can't be published yet: ${(error as Error).message}`)
      }
    }
  } catch (error) {
    problems.push(`New months can't be read, and the public ones stay: ${(error as Error).message}`)
  }
  await mkdir(dirname(join(target, MONTHS)), { recursive: true })
  await writeFile(join(target, MONTHS), `${format(listOf(all))}\n`)
  return problems
}

/** Fails when public months would disappear if this folder was sent. */
export async function checkMonths(
  folder: string,
  { site, withdrawn = WITHDRAWN, pause = 2_000, patience = 3 * MINUTE }: Omit<Options, 'api'>,
) {
  const list = await listIn(folder)
  if (!list) throw new Error(`${MONTHS} isn't in the folder. Run collect-months first, or every public month disappears`)
  const ours = [...list.data, ...list.replaced].map(nameOf)
  const lost = (await publicMonths(reader(site, patience, pause))).map(nameOf).filter((name) => ![...ours, ...withdrawn].includes(name))
  if (lost.length > 0) throw new Error(`The folder lacks ${lost.join(', ')}, which would disappear. Run collect-months again`)
}

if (import.meta.main) {
  const [target, site] = process.argv.slice(2)
  if (!target || !site) throw new Error('Name a folder and the public address: npm run collect-months -- public https://…')
  const problems = await collect(target, { site })
  for (const problem of problems) console.log(`::warning::${problem}`)
  console.log(problems.length > 0 ? 'Every public month is in the folder.' : 'Every public month and every new one is in the folder.')
  process.exitCode = problems.length > 0 ? 2 : 0
}
