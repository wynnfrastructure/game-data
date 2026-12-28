// SPDX-License-Identifier: MIT
// Written by "npm run schemas". Change src/schemas.ts instead.

export type ChangedField = {
  from?: unknown
  to?: unknown
}

export type Changelog = {
  /** The version before this one, or null for the first */
  from: string | null
  to: string
  /** When this version was fetched */
  fetchedAt: string
  /** When the source was last seen to still give the version before */
  checkedAt?: string
  /** Those of corrections.json that this version has */
  corrections?: Array<Correction>
  /** By file. Files that stayed the same are left out */
  files: Record<string, ChangelogFile>
}

export type ChangelogFile = {
  added: Array<string>
  removed: Array<string>
  /** By ID, then by field. A missing "from" or "to" means the field was not there */
  changed: Record<string, Record<string, ChangedField>>
}

/** A single mistake in Wynncraft's data that is right in our files. When the field is a list, `wynncraft` and `ours` are one entry of it, unless they are lists themselves */
export type Correction = {
  /** The dataset and the file, such as "items/gear" */
  file: string
  /** The ID of the row */
  id: string
  /** Written as in changelog.json, such as "links" or "identifications.rawHealth" */
  field: string
  /** Wynncraft's value, in the form of our files. Missing when it has none */
  wynncraft?: unknown
  /** The value in our file. Missing when we leave it out */
  ours?: unknown
  /** Why we changed it */
  reason: string
  /** How we know, with links. It says so when nobody has looked in the game */
  proof: string
}

/** Every dataset that is published here */
export type Index = {
  notice: string
  datasets: Array<IndexDataset>
  months?: IndexMonths
}

export type IndexDataset = {
  dataset: string
  /** The form of the data, such as "v1" */
  version: string
  /** Where its manifest is, seen from this index */
  manifest: string
  /** The newest version, and the name of its folder */
  current: string
  /** The newest game version Wynncraft had announced when this was fetched */
  gameVersion: string
  /** The SPDX name of the licence of the files. It is not MIT for every dataset. `notice` in manifest.json says who else gets credit */
  license: string
  /** When the newest version was fetched */
  fetchedAt: string
  /** When its source was last seen to give this same data. An old time means that updates have stopped or wait for a person */
  checkedAt: string
}

/** The history of each finished month */
export type IndexMonths = {
  /** Where the list of all months is, seen from this index */
  list: string
  /** The newest month, such as "2026-12". Missing before there is one */
  newest?: string
  /** The licence of the files. Its text is in /LICENSE.txt */
  license: string
}

export type Manifest = {
  dataset: string
  /** The newest version, and the name of its folder */
  current: string
  /** The newest game version Wynncraft had announced when this was fetched */
  gameVersion: string
  fetchedAt: string
  /** The SPDX name of the licence of the files. It is not MIT for every dataset. `notice` in manifest.json says who else gets credit */
  license: string
  notice: string
  files: Array<ManifestFile>
  /** Every version still served, oldest first */
  versions: Array<string>
}

export type ManifestFile = {
  /** Seen from this manifest */
  path: string
  /** Bytes */
  size: number
  sha256: string
  rows?: number
  /** The addresses it was made from */
  sources?: Array<string>
}
