// SPDX-License-Identifier: MIT
// Written by "npm run schemas". Change src/schemas.ts instead.

export type Changelog = {
  /** The version before this one, or null for the first */
  from: string | null
  to: string
  /** When this version was fetched from Wynncraft */
  fetchedAt?: string
  /** By file. Files that stayed the same are left out */
  files: Record<string, {
    added: Array<string>
    removed: Array<string>
    /** By ID, then by field. A missing "from" or "to" means the field was not there */
    changed: Record<string, Record<string, {
      from?: unknown
      to?: unknown
    }>>
  }>
}

/** Every dataset that is published here */
export type Index = {
  notice: string
  datasets: Array<{
    dataset: string
    /** The form of the data, such as "v1" */
    version: string
    /** Where its manifest is, seen from this index */
    manifest: string
    /** The newest version, and the name of its folder */
    current: string
    /** The newest game version Wynncraft had announced when this was fetched */
    gameVersion: string
    /** The licence of the files. Its text is in /LICENSE.txt */
    license: string
    /** When the newest version was fetched from Wynncraft */
    fetchedAt: string
    /** When Wynncraft was last seen to give this same data. An old time means that updates have stopped or wait for a person */
    checkedAt: string
  }>
}

export type Manifest = {
  dataset: string
  /** The newest version, and the name of its folder */
  current: string
  /** The newest game version Wynncraft had announced when this was fetched */
  gameVersion: string
  fetchedAt: string
  /** The licence of the files. Its text is in /LICENSE.txt */
  license: string
  notice: string
  files: Array<{
    /** Seen from this manifest */
    path: string
    /** Bytes */
    size: number
    sha256: string
    rows?: number
    /** The Wynncraft addresses it was made from */
    sources?: Array<string>
  }>
  /** Every version still served, oldest first */
  versions: Array<string>
}
