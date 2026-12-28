// SPDX-License-Identifier: MIT
// Written by "npm run schemas". Change src/schemas.ts instead.

export type Month = {
  /** Such as "2026-12" */
  month: string
  /** Goes up when the files are made again to correct something */
  revision: number
  /** What was wrong in the revision before, and is different now. Null for the first */
  change: string | null
  madeAt: string
  /** When the files start: with the month, or in the first month when we started recording */
  startedAt: string
  /** When the month ended */
  endedAt: string
  /** True when nothing of the month is missing. If it is false, `notRecorded` says how much is */
  whole: boolean
  /** What is missing, counted from the first of the month */
  notRecorded: MonthNotRecorded
  /** The licence of the files. Its text is in /LICENSE.txt */
  license: string
  notice: string
  files: Array<MonthFile>
}

export type MonthFile = {
  /** Where to get it, after the address */
  path: string
  /** Bytes */
  size: number
  /** Of the file as you download it, before you unpack it */
  sha256: string
  /** Without the line that names the columns */
  rows: number
}

/** Every finished month that is published here */
export type MonthList = {
  /** The newest revision of each month, newest first */
  data: Array<Month>
  /** Older revisions. Their files stay at their address */
  replaced: Array<Month>
}

export type MonthNotRecorded = {
  /** Minutes in which we may have missed captures */
  territoryMinutes: number
  /** Days without guild totals */
  guildDays: number
  /** Rankings of a single raid that we have no numbers of. There are five a day */
  raidRankings: number
  /** Minutes in which we didn't count the players */
  worldMinutes: number
}
