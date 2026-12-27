import { copyFile, mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { basename, dirname, join, relative } from 'node:path'
import { CORRECTIONS } from './corrections.ts'
import { INDEX, indexOf } from './dataset-index.ts'
import { DATASETS, type Dataset } from './datasets.ts'
import { HISTORY, historyOf, OLDER, olderHistoryOf } from './history.ts'
import { API, checkMonths, folderOf as folderOfMonth, listIn, MONTHS } from './months.ts'
import { OPENAPI, openapiOf } from './openapi.ts'
import type { MonthList } from './schemas.ts'
import { problemsIn } from './validate.ts'
import { DATA, everyFolder, folderOf, format, LICENSE, readManifest, replace } from './versions.ts'

const ROOT = join(import.meta.dirname, '..')
const DOCS = `${API}/docs#files`
const isManifest = (path: string) => basename(path) === 'manifest.json'

/** Manifests go last, so nobody is sent to a file that isn't there yet. */
export const inPublishOrder = (paths: string[]) =>
  paths.toSorted((a, b) => Number(isManifest(a)) - Number(isManifest(b)) || (a < b ? -1 : 1))

async function filesIn(folder: string): Promise<string[]> {
  const entries = await readdir(folder, { recursive: true, withFileTypes: true })
  return entries.filter((entry) => entry.isFile()).map((entry) => join(entry.parentPath, entry.name))
}

/** Every version stays public, also one that a person went back from. Leftovers of a crash stay here. */
async function versionedFiles(data: string, datasets: Dataset[]): Promise<string[]> {
  const files: string[] = []
  for (const dataset of datasets) {
    const folder = folderOf(data, dataset)
    if (!(await readManifest(data, dataset))) continue
    for (const version of await everyFolder(data, dataset)) files.push(...(await filesIn(join(folder, version))))
    files.push(join(folder, 'manifest.json'))
  }
  return files.filter((file) => file.endsWith('.json')).map((file) => relative(data, file))
}

const MOST_RULES = 100
const BRIEFLY = 'Cache-Control: public, max-age=300'
const FOR_A_YEAR = 'Cache-Control: public, max-age=31536000, immutable'

/**
 * Cloudflare adds these to every answer, also to "not found". So each version is named here: a rule for any version
 * would let a browser keep "not found" for a year, when it asks for a new version before that has reached every place.
 */
async function headers(data: string, datasets: Dataset[], history?: MonthList): Promise<string> {
  const rules = [
    ['/*', 'Access-Control-Allow-Origin: *'],
    [`/${INDEX}`, BRIEFLY],
    [`/${OPENAPI}`, BRIEFLY],
    ...datasets.flatMap((dataset) => (dataset.history ? [[`/${dataset.name}/${dataset.version}/history*`, BRIEFLY]] : [])),
    // Otherwise .ts is sent as a video.
    ['/types/*', 'Content-Type: text/plain; charset=utf-8'],
  ]
  // ponytail: Cloudflare reads 100 rules, so only the newest versions are kept for a year. Older ones are asked for again.
  const newest = Math.floor((MOST_RULES - rules.length) / (datasets.length + 1)) - 1
  for (const dataset of datasets) {
    const folder = `/${dataset.name}/${dataset.version}`
    const versions = (await readManifest(data, dataset))?.versions ?? []
    rules.push([`${folder}/manifest.json`, BRIEFLY])
    rules.push(...versions.slice(-newest).map((version) => [`${folder}/${version}/*`, FOR_A_YEAR]))
  }
  if (history) {
    const revisions = [...history.data, ...history.replaced].slice(0, newest)
    rules.push([`/${MONTHS}`, BRIEFLY], ...revisions.map((one) => [`/${folderOfMonth(one)}/*`, FOR_A_YEAR]))
  }
  return rules.map(([address, header]) => `${address}\n  ${header}\n`).join('\n')
}

/** Copies what is new and gives back its paths. A file in a version folder is never replaced. Months are in the target already. `site` is the public address. */
export async function publish(
  data: string,
  target: string,
  site: string,
  datasets = DATASETS,
  list = CORRECTIONS,
): Promise<string[]> {
  const problems = await problemsIn(data, datasets, list)
  if (problems.length > 0) throw new Error(`Nothing was published:\n${problems.join('\n')}`)

  await mkdir(target, { recursive: true })
  const published: string[] = []
  const put = async (from: string, path: string, isPermanent: boolean) => {
    const to = join(target, path)
    const [ours, theirs] = [await readFile(from), await readFile(to).catch(() => undefined)]
    if (theirs?.equals(ours)) return
    if (theirs && isPermanent) throw new Error(`${path} is already published with other content`)
    await mkdir(dirname(to), { recursive: true })
    await replace(to, (temporary) => copyFile(from, temporary))
    published.push(path)
  }
  for (const folder of ['schemas', 'types'])
    for (const file of await filesIn(join(ROOT, folder))) await put(file, relative(ROOT, file), false)
  await put(join(ROOT, 'LICENSE-DATA'), 'LICENSE.txt', false)
  await put(join(ROOT, 'LICENSE-WYNNTILS'), 'LICENSE-WYNNTILS.txt', false)
  await put(join(DATA, 'noncommercial/LICENSE'), 'noncommercial/LICENSE.txt', false)
  await put(list, 'corrections.json', false)
  for (const dataset of datasets) {
    const path = `${dataset.name}/${dataset.version}/${OLDER}`
    if (await olderHistoryOf(data, dataset)) await put(join(data, path), path, false)
  }
  const history = await listIn(target)
  await writeFile(join(target, '_headers'), await headers(data, datasets, history))
  await writeFile(join(target, '_redirects'), `/ ${DOCS} 302\n`)
  for (const path of inPublishOrder(await versionedFiles(data, datasets)))
    await put(join(data, path), path, !isManifest(path))
  const newest = history?.data[0]?.month
  const months = history && { list: MONTHS, ...(newest && { newest }), license: LICENSE }
  const index = await indexOf(data, datasets, months)
  const openapi = await openapiOf(data, site, { datasets, index: JSON.parse(index), list, history })
  const histories: [string, string][] = []
  for (const dataset of datasets) {
    const items = await historyOf(data, dataset)
    if (items) histories.push([`${dataset.name}/${dataset.version}/${HISTORY}`, `${format(items)}\n`])
  }
  for (const [path, content] of [...histories, [OPENAPI, openapi], [INDEX, index]] as const) {
    if (content === (await readFile(join(target, path), 'utf8').catch(() => undefined))) continue
    await replace(join(target, path), (temporary) => writeFile(temporary, content))
    published.push(path)
  }
  return published
}

if (import.meta.main) {
  const [target, site] = process.argv.slice(2)
  if (!target || !site) throw new Error('Name a folder and the public address: npm run publish-to -- public https://…')
  await checkMonths(target, { site })
  const published = await publish(DATA, target, site)
  console.log(published.join('\n') || 'Nothing new.')
}
