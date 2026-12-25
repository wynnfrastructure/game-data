// Written by "npm run schemas". Change src/schemas.ts instead.

export type Changelog = {
  /** The version before this one, or null for the first */
  from: string | null
  to: string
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

export type Manifest = {
  dataset: string
  /** The newest version, and the name of its folder */
  current: string
  /** The newest game version Wynncraft had announced when this was fetched */
  gameVersion: string
  fetchedAt: string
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
