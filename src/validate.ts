import { checkShape } from './checks.ts'
import { DATASETS } from './datasets.ts'
import { damagedFiles, DATA, readCurrent } from './versions.ts'

export async function problemsIn(root: string, datasets = DATASETS): Promise<string[]> {
  const problems: string[] = []
  for (const dataset of datasets) {
    const current = await readCurrent(root, dataset)
    if (!current) continue
    const found = [...(await damagedFiles(root, dataset)), ...checkShape(dataset, current.rows).blocked]
    problems.push(...found.map((problem) => `${dataset.name}: ${problem}`))
  }
  return problems
}

if (import.meta.main) {
  const problems = await problemsIn(DATA)
  console.log(problems.join('\n') || 'Every published file is valid.')
  process.exitCode = problems.length > 0 ? 1 : 0
}
