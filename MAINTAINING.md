# Maintaining game-data

How the files are made, checked and published. To use them or to correct a mistake, see the [README](README.md).

## Update the data

You need Node 26.

```sh
npm ci
npm run generate            # or only some: npm run generate -- items loot
```

This takes about 45 seconds, because it leaves two seconds between requests. When nothing changed, it writes nothing. With `--answers <folder>`, Wynncraft's answers are kept in that folder, and the next run with it uses them again.

New data goes in by itself, unless a check stops it:

| What it finds | What happens |
|---|---|
| A file loses 5% of its rows or more | Waits for a person |
| A group in a file, such as mythic gear, or the rows that have some field, disappears or shrinks by 5%, if that is three rows or more. For loot: by half, if that is ten rewards or more | Waits for a person |
| More than a quarter of a file is new or changed, or more than half when that is 10 rows or fewer. Not for loot, which rotates | Waits for a person |
| A person went back to an older version, and hasn't accepted a newer one since | Waits for a person |
| Wynncraft sends a field we don't know | Waits for a person |
| Something points at an item, set, ability or territory that doesn't exist, only one of two territories or abilities names the other as its neighbour, link or lock, or a reward is one we can't find and don't know, or has a code we can't read | Waits for a person |
| Two pieces of gear give a different name or text for the same major ID | Waits for a person |
| A bonus or an attack speed isn't in our tables, or the hits per second don't fit the average DPS of most weapons | Waits for a person |
| More than 1 in 1,000 rolls don't follow the rule in the README, or a bonus runs from high to low on most gear without being a spell cost, or the other way round | Waits for a person |
| A correction no longer fits: Wynncraft now sends our value, or a new one, or the row is gone | Waits until `corrections.json` is changed. `--accept` doesn't help |
| An answer or a row has the wrong form, an ID is empty or there twice, or a file is empty | Blocked until the code or Wynncraft's answer is fixed |

If you looked and the change is right, run the same command with `--accept`. A field we don't know belongs in `src/wynncraft.ts` first, a code we can't read in `src/rewards.ts`, and a bonus, an attack speed or a new rule for rolls in `src/bonuses.ts`. The README gives that rule as well.

`npm run check` runs the tests and checks every published file and every correction. After a change to `src/schemas.ts`, run `npm run schemas`.

## Corrections

The README explains [how to add one](README.md#correct-a-mistake), and [`types/manifest.d.ts`](types/manifest.d.ts) explains each field. After a merge, the next update puts it into a new version.

- **Read the proof before you merge.** The checks only see whether a correction fits the data, not whether it is true.
- **Only for a single wrong or missing fact.** What follows from a rule, such as removing colour codes, belongs in `src/datasets.ts`.
- **When the entry to remove isn't copied exactly,** only the next update notices. It then says that the correction can go.
- **A corrected name or text of a major ID on gear** also changes `major-ids.json`. No other field follows by itself.

## On GitHub

The workflow "Generate data" does the same, and then publishes what is on `main`. Start it by hand, or remove the `#` from the lines at its top. Then it runs every hour and after each merge into `main`, so a merged correction goes out at once. It publishes on every run, also when nothing changed, because the index says when the data was last checked.

It opens a pull request with what changed and what to look at. When `COMMIT_PASSING_DATA` is `true`, data that passes every check goes straight to `main`, and only the rest becomes a pull request. Each run builds that pull request again from nothing, so don't add commits to its branch. It closes when nothing is left to update, unless something is blocked.

**A pull request that changes `data/` fails its check,** unless the workflow opened it. When you mean it, look at every changed line and then set the label `data-by-hand`, which only people with rights here can do. The check itself is part of the pull request, so look at changes to `.github/` too.

GitHub has to be allowed to open pull requests: Settings, Actions, General, "Allow GitHub Actions to create and approve pull requests". The rest is in Settings, Secrets and variables, Actions:

| Name | Kind | What |
|---|---|---|
| `COMMIT_PASSING_DATA` | Variable | `true` lets data that passes every check go to `main` by itself |
| `DATA_ADDRESS` | Variable | The public address, with `https://` and without a slash at the end. Without it, nothing is published. Set it only when the address exists |
| `CLOUDFLARE_API_TOKEN` | Secret | A token of the Cloudflare account with the role Editor for the Worker `game-data`, and for nothing else |
| `CLOUDFLARE_ACCOUNT_ID` | Secret | The account of that Worker. As a secret, it stays out of the public logs |
| `GAME_DATA_CHECK_URL` | Secret | The address of the check at [Healthchecks.io](https://healthchecks.io/). Whoever has it can fake a success |

Only the step that publishes reads the token. GitHub gives no secrets to pull requests from forks, as long as no workflow uses `pull_request_target`.

A run that worked sends an empty report to Healthchecks.io, without logs. Data that waits for a person counts as worked. Data that is blocked and a failed publish don't, so an alert comes when that goes on for too long.

## Go back to an older version

```sh
git checkout <commit> -- data/items/v1/manifest.json
```

Commit that and merge it into `main`, with the label `data-by-hand` on the pull request. It is published like any other change. The newer version doesn't come back by itself: from now on, newer data for that dataset waits in a pull request until you merge one.

If `npm run check` then says that a correction has no such row, that version is older than the row. Take the correction out for as long.

Leave the folders of the newer versions in `data/`. They stay public for tools that already use them, and the next run reads the earlier names of items there. Delete one only when nobody should have it, or when the names in it were wrong. After that, newer data no longer waits, so fix the cause first.

## Publish

```sh
npm run publish-to -- public
```

This copies the files to the folder `public`, with the manifests and then the index last, so nobody is sent to a file that isn't there yet. It refuses to replace a version that is already there. Nothing is sent anywhere.

The workflow sends that folder to one Cloudflare Worker without code, which [`wrangler.jsonc`](wrangler.jsonc) describes. It always sends every version, because Cloudflare drops what isn't in the folder.

It also writes two files that [Cloudflare reads](https://developers.cloudflare.com/workers/static-assets/headers/) and doesn't serve:

- **`_headers`** lets any website read the files, and tells caches to keep a version for a year and the index and manifests for five minutes. Cloudflare reads at most 100 rules, so only the newest 23 versions of each dataset are kept for a year. Older ones stay, but are asked for again each time.
- **`_redirects`** leads the bare address to the README.

The time of the last check is in `data/index.json`, which isn't in git, because it changes with every check. It moves on when an update passes or finds nothing new, and stays when one waits or is blocked. Without that file, the index shows when the data was fetched. On GitHub, each run starts with the public index.
