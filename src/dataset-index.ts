import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { Dataset } from './datasets.ts'
import { Index } from './schemas.ts'
import { format, NOTICE, readManifest, replace } from './versions.ts'

type Entry = Index['datasets'][number]

export const INDEX = 'index.json'
const render = (datasets: Entry[], months?: Index['months']) =>
  `${format({ notice: NOTICE, datasets, ...(months && { months }) } satisfies Index)}\n`

/** Lost or damaged times only make a check look older than it is, never newer. */
async function keptEntries(root: string): Promise<Entry[]> {
  const kept = await readFile(join(root, INDEX), 'utf8')
    .then(JSON.parse)
    .catch(() => undefined)
  return Index.safeParse(kept).data?.datasets ?? []
}

/** A kept time counts only for the version it was about, so going back to an older one doesn't look checked. */
async function describe(root: string, dataset: Dataset, kept: Entry[], checkedNow = ''): Promise<Entry[]> {
  const manifest = await readManifest(root, dataset)
  if (!manifest) return []
  const { current, gameVersion, license, fetchedAt } = manifest
  const isSame = (entry: Entry) =>
    entry.dataset === dataset.name && entry.version === dataset.version && entry.current === current
  const times = [fetchedAt, checkedNow, ...kept.filter(isSame).map((entry) => entry.checkedAt)]
  return [
    {
      dataset: dataset.name,
      version: dataset.version,
      manifest: `${dataset.name}/${dataset.version}/manifest.json`,
      current,
      gameVersion,
      license,
      fetchedAt,
      checkedAt: times.sort().at(-1) ?? fetchedAt,
    },
  ]
}

export async function indexOf(root: string, datasets: Dataset[], months?: Index['months']): Promise<string> {
  const kept = await keptEntries(root)
  return render((await Promise.all(datasets.map((dataset) => describe(root, dataset, kept)))).flat(), months)
}

/** When Wynncraft was last seen to give what the dataset holds now. */
export const lastCheckOf = async (root: string, dataset: Dataset) =>
  (await describe(root, dataset, await keptEntries(root)))[0]?.checkedAt

/** Remembers in the data folder, but not in git, that Wynncraft still gives what the dataset holds. */
export async function rememberCheck(root: string, dataset: Dataset, checkedAt: string) {
  const kept = await keptEntries(root)
  const others = kept.filter((entry) => entry.dataset !== dataset.name || entry.version !== dataset.version)
  const index = render([...others, ...(await describe(root, dataset, kept, checkedAt))])
  await replace(join(root, INDEX), (temporary) => writeFile(temporary, index))
}
