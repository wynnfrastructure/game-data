import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { z } from 'zod'
import { DATASETS, withCredit } from './datasets.ts'
import { Changelog, Correction, History, Index, Manifest, MonthList } from './schemas.ts'

type Schema = z.core.JSONSchema.JSONSchema

/** "input" leaves out additionalProperties: false, because new fields can appear at any time. */
export const jsonSchema = (schema: z.ZodType) =>
  z.toJSONSchema(schema, {
    io: 'input',
    override({ jsonSchema }) {
      if (jsonSchema.maximum !== Number.MAX_SAFE_INTEGER) return
      delete jsonSchema.maximum
      if (jsonSchema.minimum === Number.MIN_SAFE_INTEGER) delete jsonSchema.minimum
      jsonSchema.format = 'int64'
    },
  }) as Schema

const comment = (schema: Schema, indent: string) => (schema.description ? `${indent}/** ${schema.description} */\n` : '')

/** Writes the part of JSON Schema that these files use as a TypeScript type. */
export function typeOf(schema: Schema, indent = ''): string {
  if (schema.$ref) return schema.$ref.split('/').at(-1) ?? 'unknown'
  if (schema.allOf?.length === 1) return typeOf(schema.allOf[0] as Schema, indent)
  if (schema.anyOf) return schema.anyOf.map((option) => typeOf(option as Schema, indent)).join(' | ')
  if (schema.enum) return schema.enum.map((value) => `'${value}'`).join(' | ')
  if (schema.type === 'array') return `Array<${typeOf(schema.items as Schema, indent)}>`
  if (schema.type === 'object' && schema.properties) {
    const inner = `${indent}  `
    const fields = Object.entries(schema.properties).map(([name, value]) => {
      const field = value as Schema
      const optional = schema.required?.includes(name) ? '' : '?'
      return `${comment(field, inner)}${inner}${name}${optional}: ${typeOf(field, inner)}\n`
    })
    return `{\n${fields.join('')}${indent}}`
  }
  if (schema.type === 'object') return `Record<string, ${typeOf(schema.additionalProperties as Schema, indent)}>`
  if (schema.type === 'integer') return 'number'
  if (schema.type) return [schema.type].flat().join(' | ')
  if (Object.keys(schema).some((key) => key !== 'description')) throw new Error(`No type for ${JSON.stringify(schema)}`)
  return 'unknown'
}

function typesFile(schemas: z.ZodType[], credit?: string): string {
  const named = Object.assign({}, ...schemas.map((schema) => jsonSchema(z.array(schema)).$defs)) as Record<string, Schema>
  const types = Object.entries(named)
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([name, schema]) => `${comment(schema, '')}export type ${name} = ${typeOf(schema)}\n`)
  const ofData = credit ? `//\n// The licence above is for these types. For the data:\n// ${credit}\n` : ''
  return `// SPDX-License-Identifier: MIT\n// Written by "npm run schemas". Change src/schemas.ts instead.\n${ofData}\n${types.join('\n')}`
}

/** Every schema and type file, by its path in the repository. */
export function schemaFiles(): Record<string, string> {
  const asFile = (schema: Schema) => `${JSON.stringify(schema, null, 2)}\n`
  const files: Record<string, string> = {
    'schemas/index.schema.json': asFile(jsonSchema(Index)),
    'schemas/manifest.schema.json': asFile(jsonSchema(Manifest)),
    'schemas/changelog.schema.json': asFile(jsonSchema(Changelog)),
    'schemas/corrections.schema.json': asFile(
      jsonSchema(z.array(Correction).describe("What we changed in Wynncraft's data, and why")),
    ),
    'types/manifest.d.ts': typesFile([Index, Manifest, Changelog, Correction]),
    'schemas/months/v1/index.schema.json': asFile(jsonSchema(MonthList)),
    'types/months-v1.d.ts': typesFile([MonthList]),
  }
  for (const { name, version, files: dataFiles, history, credit } of DATASETS) {
    for (const [file, { schema, about }] of Object.entries(dataFiles))
      files[`schemas/${name}/${version}/${file}.schema.json`] = asFile(jsonSchema(z.array(schema).describe(withCredit(about, credit))))
    if (history) files[`schemas/${name}/${version}/history.schema.json`] = asFile(jsonSchema(History))
    const schemas = [...Object.values(dataFiles).map(({ schema }) => schema), ...(history ? [History] : [])]
    files[`types/${name}-${version}.d.ts`] = typesFile(schemas, credit)
  }
  return files
}

if (import.meta.main) {
  for (const [path, content] of Object.entries(schemaFiles())) {
    const target = join(import.meta.dirname, '..', path)
    await mkdir(dirname(target), { recursive: true })
    await writeFile(target, content)
  }
}
