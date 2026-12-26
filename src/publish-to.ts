import { copyFile, mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { basename, dirname, join, relative } from 'node:path'
import { DATASETS } from './datasets.ts'
import { problemsIn } from './validate.ts'
import { DATA, folderOf, readCurrent, replace } from './versions.ts'

const ROOT = join(import.meta.dirname, '..')
const isManifest = (path: string) => basename(path) === 'manifest.json'

/** Manifests go last, so nobody is sent to a file that isn't there yet. */
export const inPublishOrder = (paths: string[]) =>
  paths.toSorted((a, b) => Number(isManifest(a)) - Number(isManifest(b)) || (a < b ? -1 : 1))

async function filesIn(folder: string): Promise<string[]> {
  const entries = await readdir(folder, { recursive: true, withFileTypes: true })
  return entries.filter((entry) => entry.isFile()).map((entry) => join(entry.parentPath, entry.name))
}

/** Only what the manifests list, so leftovers of a crash stay here. */
async function versionedFiles(data: string): Promise<string[]> {
  const files: string[] = []
  for (const dataset of DATASETS) {
    const folder = folderOf(data, dataset)
    const current = await readCurrent(data, dataset)
    if (!current) continue
    for (const version of current.manifest.versions) files.push(...(await filesIn(join(folder, version))))
    files.push(join(folder, 'manifest.json'))
  }
  return files.filter((file) => file.endsWith('.json')).map((file) => relative(data, file))
}

/** Version folders never change, so they can be kept for a year. Manifests can't. Any website may read both. */
const HEADERS = [
  '/*\n  Access-Control-Allow-Origin: *\n',
  ...DATASETS.flatMap(({ name, version }) => [
    `/${name}/${version}/manifest.json\n  Cache-Control: public, max-age=300\n`,
    `/${name}/${version}/:version/*\n  Cache-Control: public, max-age=31536000, immutable\n`,
  ]),
].join('\n')

/** Copies what is new and gives back its paths. A file in a version folder is never replaced. */
export async function publish(data: string, target: string): Promise<string[]> {
  const problems = await problemsIn(data)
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
  await put(join(ROOT, 'LICENSE-WYNNTILS'), 'LICENSE-WYNNTILS.txt', false)
  await writeFile(join(target, '_headers'), HEADERS)
  for (const path of inPublishOrder(await versionedFiles(data)))
    await put(join(data, path), path, !isManifest(path))
  return published
}

if (import.meta.main) {
  const target = process.argv[2]
  if (!target) throw new Error('Name a folder: npm run publish-to -- public')
  const published = await publish(DATA, target)
  console.log(published.join('\n') || 'Nothing new.')
}
