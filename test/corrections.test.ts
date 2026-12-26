import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Row } from '../src/datasets.ts'
import { generate } from '../src/generate.ts'
import type { Correction } from '../src/schemas.ts'
import { readCurrent } from '../src/versions.ts'
import { example, pebbles, source, temporaryFolder } from './example.ts'

const correction = (more: Partial<Correction>): Correction => ({
  file: 'pebbles/pebbles',
  id: 'pebble-3',
  field: 'weight',
  reason: 'It was weighed wrongly',
  proof: 'Two scales agree',
  ...more,
})
const HEAVIER = correction({ wynncraft: 3, ours: 300 })

async function run(root: string, sent: Row, corrections: Correction[], accept = false) {
  const rows = { pebbles: pebbles(100, (index) => (index === 3 ? sent : {})) }
  const answer = await generate(example(rows), { root, gameVersion: '1.2.3', source: source(), accept, corrections })
  const published = (await readCurrent(root, example({})))?.rows.pebbles
  return { ...answer, row: published?.find(({ id }) => id === 'pebble-3') }
}

test('the files hold our value where Wynncraft has a mistake', async (context) => {
  const { outcome, row } = await run(await temporaryFolder(context), {}, [HEAVIER])
  assert.equal(outcome, 'written')
  assert.equal(row?.weight, 300)
})

test('when Wynncraft sends our value, the update waits and says that the correction can go', async (context) => {
  const root = await temporaryFolder(context)
  await run(root, {}, [HEAVIER])
  const { outcome, text } = await run(root, { weight: 300 }, [HEAVIER])
  assert.equal(outcome, 'waiting')
  assert.match(text, /weight of "pebble-3" in pebbles\/pebbles can go, because Wynncraft now has the same: `300`/)
  assert.equal((await run(root, { weight: 300 }, [])).outcome, 'unchanged')
})

test('when Wynncraft sends a new value, the update waits and shows all three', async (context) => {
  const root = await temporaryFolder(context)
  await run(root, {}, [HEAVIER])
  const { outcome, text, row } = await run(root, { weight: 7 }, [HEAVIER])
  assert.equal(outcome, 'waiting')
  assert.match(text, /weight of "pebble-3" .* Wynncraft had `3`, now it has `7`, and we have `300`/)
  assert.equal(row?.weight, 300)
})

test('when the row is gone, the update waits and says so', async (context) => {
  const root = await temporaryFolder(context)
  await run(root, {}, [HEAVIER])
  const { outcome, text } = await run(root, { id: 'pebble-other' }, [HEAVIER])
  assert.equal(outcome, 'waiting')
  assert.match(text, /weight of "pebble-3" in pebbles\/pebbles has nothing to correct, because the row is gone/)
})

test('a correction that no longer fits cannot be accepted, only changed or taken out', async (context) => {
  const root = await temporaryFolder(context)
  await run(root, {}, [HEAVIER])
  for (const sent of [{ weight: 300 }, { weight: 7 }, { id: 'pebble-other' }])
    assert.equal((await run(root, sent, [HEAVIER], true)).outcome, 'waiting')
  const { outcome, row } = await run(root, { weight: 7 }, [correction({ wynncraft: 7, ours: 300 })])
  assert.equal(outcome, 'unchanged')
  assert.equal(row?.weight, 300)
})

const [ada, bob] = [
  { name: 'Ada', places: [1] },
  { name: 'Bob', places: [] },
]

test('in a list, a correction adds, removes or replaces one entry and leaves the others', async (context) => {
  const cases: [Row, Partial<Correction>, Row][] = [
    [{ touches: ['a', 'c'] }, { field: 'touches', ours: 'b' }, { touches: ['a', 'b', 'c'] }],
    [{ touches: [] }, { field: 'touches', ours: 'b' }, { touches: ['b'] }],
    [{ finders: [ada, bob] }, { field: 'finders', wynncraft: bob }, { finders: [ada] }],
    [{ finders: [bob] }, { field: 'finders', wynncraft: bob }, { finders: [] }],
    [{ touches: ['c', 'x', 'a'] }, { field: 'touches', wynncraft: 'x', ours: 'b' }, { touches: ['c', 'b', 'a'] }],
  ]
  for (const [sent, one, expected] of cases) {
    const { row } = await run(await temporaryFolder(context), sent, [correction(one)], true)
    assert.deepEqual({ ...row, ...expected }, row)
  }
})

test('a change to another entry of the list does not stop the update', async (context) => {
  const root = await temporaryFolder(context)
  const noBob = correction({ field: 'finders', wynncraft: bob })
  await run(root, { finders: [ada, bob] }, [noBob])
  const { outcome, row } = await run(root, { finders: [{ ...ada, places: [1, 2] }, bob] }, [noBob])
  assert.equal(outcome, 'written')
  assert.deepEqual(row?.finders, [{ name: 'Ada', places: [1, 2] }])
})

test('an entry of a list that Wynncraft fixes or changes makes the update wait', async (context) => {
  const root = await temporaryFolder(context)
  const noBob = correction({ field: 'finders', wynncraft: bob })
  const link = correction({ field: 'touches', ours: 'pebble-4' })
  await run(root, { finders: [ada, bob] }, [noBob, link])
  const again = async (sent: Row) => {
    const { outcome, text } = await run(root, sent, [noBob, link])
    assert.equal(outcome, 'waiting')
    return text
  }
  assert.match(await again({ finders: [ada] }), /finders of "pebble-3" .* can go, because .* the same: nothing/)
  assert.match(await again({ finders: [bob], touches: ['pebble-4'] }), /touches of "pebble-3" .* can go/)
  assert.match(
    await again({ finders: [ada, { name: 'Bob', places: [5] }] }),
    /had `{"name":"Bob","places":\[\]}`, now it has `{"name":"Bob","places":\[5\]}`, and we have nothing/,
  )
})
