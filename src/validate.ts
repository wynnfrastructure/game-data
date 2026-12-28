import { checkShape } from './checks.ts'
import { CORRECTIONS, mistakesIn, readCorrections } from './corrections.ts'
import { DATASETS, type Rows } from './datasets.ts'
import { problemsInHistory } from './history.ts'
import { damagedFiles, DATA, readCurrent } from './versions.ts'

export async function problemsIn(root: string, datasets = DATASETS, list = CORRECTIONS): Promise<string[]> {
  const problems: string[] = []
  const sound = new Map<string, Rows>()
  for (const dataset of datasets) {
    const current = await readCurrent(root, dataset)
    if (!current) continue
    const found = [
      ...(await damagedFiles(root, dataset)),
      ...checkShape(dataset, current.rows).blocked,
      ...(await problemsInHistory(root, dataset)),
    ]
    problems.push(...found.map((problem) => `${dataset.name}: ${problem}`))
    if (found.length === 0) sound.set(dataset.name, current.rows)
  }
  const mistakes = await readCorrections(list).then(
    (corrections) => mistakesIn(corrections, datasets, sound),
    (error: Error) => [error.message],
  )
  return [...problems, ...mistakes.map((mistake) => `Corrections: ${mistake}`)]
}

if (import.meta.main) {
  const problems = await problemsIn(DATA)
  console.log(problems.join('\n') || 'Every published file and every correction is valid.')
  process.exitCode = problems.length > 0 ? 1 : 0
}
