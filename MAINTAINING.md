# Maintaining game-data

How the files are made, checked and published. To use them, see [USING.md](USING.md). To correct a mistake, see the [README](README.md#correct-a-mistake).

## Update the data

You need Node 26.

```sh
npm ci
npm run generate            # or only some: npm run generate -- items loot
```

This takes about 50 seconds, because it leaves two seconds between requests. When nothing changed, it writes nothing. With `--answers <folder>`, the answers are kept in that folder, and the next run with it uses them again.

New data goes in by itself, unless a check stops it:

| What it finds | What happens |
|---|---|
| A file loses 5% of its rows or more | Waits for a person |
| A group in a file, such as mythic gear, or the rows that have some field, disappears or shrinks by 5%, if that is three rows or more. For loot: by half, if that is ten rewards or more | Waits for a person |
| More than a quarter of a file is new or changed, or more than half when that is 10 rows or fewer. Not for loot, which rotates | Waits for a person |
| A person went back to an older version, and hasn't accepted a newer one since | Waits for a person |
| Wynncraft or Wynntils sends a field we don't know | Waits for a person |
| Something points at an item, set, ability or territory that doesn't exist, only one of two territories or abilities names the other as its neighbour, link or lock, or a reward is one we can't find and don't know, or has a code we can't read | Waits for a person |
| Two pieces of gear give a different name or text for the same major ID | Waits for a person |
| A bonus or an attack speed isn't in our tables, or the hits per second don't fit the average DPS of most weapons | Waits for a person |
| More than 1 in 1,000 rolls don't follow the rule in USING.md, or a bonus runs from high to low on most gear without being a spell cost, or the other way round | Waits for a person |
| A correction no longer fits: Wynncraft now sends our value, or a new one, or the row is gone | Waits until `corrections.json` is changed. `--accept` doesn't help |
| An address is gone, an answer or a row has the wrong form, an ID is empty or there twice, or a file is empty | Blocked until the code or the answer is fixed |

If you looked and the change is right, run the same command with `--accept`. A field we don't know belongs in `src/wynncraft.ts`, `src/wynntils.ts` or `src/noncommercial.ts` first, a code we can't read in `src/rewards.ts`, and a bonus, an attack speed or a new rule for rolls in `src/bonuses.ts`. USING.md gives that rule as well.

`npm run check` runs the tests and checks every published file and every correction. After a change to `src/schemas.ts`, run `npm run schemas`.

## Tables from Wynntils

The dataset `wynntils` is made from four files in the folder `Data-Storage` of [Static-Storage](https://github.com/Wynntils/Static-Storage/tree/main/Data-Storage). Each update reads them again, and the rules above are the same for them. The last good version stays public when a file is gone, has another form or gets smaller.

They are a dataset of their own, so trouble there never holds back what comes from Wynncraft. The run still fails while `wynntils` is blocked, so that somebody looks.

Food is listed there by kind and level, such as `PAPER` and 30, and [`src/wynntils.ts`](src/wynntils.ts) finds the material. When there is none, the update waits and names it.

Static-Storage also has files that are not Wynntils' own work. Before you add one, read its history and the pull requests. These two only go into [`noncommercial`](#tables-that-are-not-mit):

| File | Why |
|---|---|
| `item_obtain_v2.json` | Its maker says that it is [from the wiki](https://github.com/Wynntils/Static-Storage/pull/327#issuecomment-3342118030) |
| `lootrun_tasks_named_v2.json` | Names were changed to those of the wiki, in [February 2025](https://github.com/Wynntils/Static-Storage/pull/229) and [January 2026](https://github.com/Wynntils/Static-Storage/pull/365) |

Never take these, not even there:

| File | Why not |
|---|---|
| `item_obtain.json` | Older, with links to pictures and wiki pages |
| What `update_wynnbuilder_data.sh` and `update_wynnbuilder_custom_item_fields.sh` make | From WynnBuilder, under GPL-3.0 |

## Tables that are not MIT

The dataset `noncommercial` has what is from the wiki, whose licence is CC BY-NC-SA 4.0. [`src/noncommercial.ts`](src/noncommercial.ts) makes it, and it is updated like `wynntils`. The licence and the credit are in `license` and `credit` there. From these they go into the manifest, the index, the schemas, the types and `openapi.json`. [`data/noncommercial/LICENSE`](data/noncommercial/LICENSE) is published beside the files.

Nothing from it may go into an MIT file, not even joined to a row there. The scripts and tests make sure of this:

- No other dataset can look its rows up.
- `openapi.json` has no example row of it.
- A correction can't be about it, because `corrections.json` is MIT.
- A link, or anything longer than 60 characters, in place of a name blocks the update. This keeps out pictures and texts of the wiki.

Don't quote its rows in the docs either.

An item that Wynncraft gives a source for is left out. When Wynncraft adds many sources at once, the table loses many rows, and the update waits for a person.

## Corrections

The README explains [how to add one](README.md#correct-a-mistake), and [`types/manifest.d.ts`](types/manifest.d.ts) explains each field. After a merge, the next update puts it into a new version.

- Read the proof before you merge. The checks only see whether a correction fits the data, not whether it is true.
- Only for a single wrong or missing fact. What follows from a rule, such as removing colour codes, belongs in `src/datasets.ts`.
- When the entry to remove isn't copied exactly, only the next update notices. It then says that the correction can go.
- A corrected name or text of a major ID on gear also changes `major-ids.json`. No other field follows by itself.

## The history of items

`npm run publish-to` makes `items/v1/history.json` each time, from two things:

- `data/items/v1/earlier-history.json`: what happened before our first version. `src/import-history.ts` made it once, and no update writes it.
- The `changelog.json` of every version in the manifest.

Two fields of `changelog.json` are there for the history. `checkedAt` is the last time that Wynncraft still sent the version before, so a change came after that. `corrections` has our corrections in that version. When they differ between two versions, the history leaves out what only changed because of them.

So a failed update can't damage older history, and a version that a person went back from isn't in it.

`npm run check` compares the last value of each field in the earlier history with our first version. If they differ, nothing is published.

When Wynncraft writes a field differently for many items at once, that isn't a change to the items. Add it to `leftOut` in `earlier-history.json`, with the files, the fields, the time and a reason. The next publish leaves it out, and the `changelog.json` of that version keeps it. Such an update mostly waits for a person anyway, because it changes more than a quarter of a file.

To make the earlier history again, you need the Git history of both sources:

```sh
node src/import-history.ts <cdn.wynn.tools> <Static-Storage>
```

It writes the file anew, so entries that you added to `leftOut` by hand have to go in again.

`data/items/v1/history-before-wynn-2.json` is published as it is. `src/import-older-history.ts` made it once from old answers of Wynncraft's API, which WynnData kept. It needs them in two folders, one for items and one for ingredients. Copies that WynnData completed by hand were not used.

## On GitHub

The workflow "Generate data" does the same, and then publishes what is on `main`. It runs after each merge into `main`, so a merged correction goes out at once, and by itself several times a day. We ask GitHub for three runs an hour, but it skips many of them. You can also start it by hand. It publishes on every run, also when nothing changed, because the index says when the data was last checked. Such a run takes about two minutes and commits nothing.

It opens a pull request with what changed and what to look at. When `COMMIT_PASSING_DATA` is `true`, data that passes every check goes straight to `main`, and only the rest becomes a pull request. Each run builds that pull request again from nothing, so don't add commits to its branch. It closes when nothing is left to update, unless something is blocked.

A pull request that changes `data/` fails its check, unless the workflow opened it. When you mean it, look at every changed line and then set the label `data-by-hand`, which only people with rights here can do. The check itself is part of the pull request, so look at changes to `.github/` too.

GitHub has to be allowed to open pull requests: Settings, Actions, General, "Allow GitHub Actions to create and approve pull requests". The rest is in Settings, Secrets and variables, Actions:

| Name | Kind | What |
|---|---|---|
| `COMMIT_PASSING_DATA` | Variable | `true` lets data that passes every check go to `main` by itself |
| `DATA_ADDRESS` | Variable | The public address, with `https://` and without a slash at the end. Without it, nothing is published. Set it only when the address exists |
| `CLOUDFLARE_API_TOKEN` | Secret | A token of the Cloudflare account with the role Editor for the Worker `game-data`, and for nothing else |
| `CLOUDFLARE_ACCOUNT_ID` | Secret | The account of that Worker. As a secret, it stays out of the public logs |
| `WYNNIC_CLOUDFLARE_API_TOKEN`, `WYNNIC_CLOUDFLARE_ACCOUNT_ID` | Secret | The same two for the account that serves `data.wynnic.com`. Every run sends the same folder to both |
| `GAME_DATA_CHECK_URL` | Secret | The address of the check for the game data at [Healthchecks.io](https://healthchecks.io/). Whoever has it can fake a success |
| `MONTHS_CHECK_URL` | Secret | Optional. The address of a second check, for [the months](#the-months). Without it, only a warning on the page of the run says that something is wrong with them |

Only the two steps that publish read the tokens. GitHub gives no secrets to pull requests from forks, as long as no workflow uses `pull_request_target`.

A run that worked sends an empty report to Healthchecks.io, without logs. Data that waits for a person counts as worked. Data that is blocked and a failed publish don't, so an alert comes when that goes on for too long. The months have a check of their own, which hears nothing while there is a problem with them. GitHub can leave out runs for hours, so let both checks wait for a day before they warn.

## The months

The live API makes the files of each finished month, and lists them at `/months/v1`. They aren't in Git. On every run, before anything is sent, `npm run collect-months` fills the folder `public`:

1. It reads the public list of months, and downloads all of their files from the public address. If one is missing or damaged there, it takes the API's copy.
2. It asks the API for its list, and downloads what is new. A month is only taken in when it is over, when the size and SHA-256 of each file are right, and when it has no more than 20 files and 25 MiB.
3. It writes the new list.

`npm run publish-to` then refuses to go on if a public month isn't in the folder.

So the public address is the store, and each deploy hands everything on to the next one. Files keep the path that they have at the API, because the manifest of a month names it.

| What goes wrong | What happens |
|---|---|
| The API is down, slow or sends nonsense, or a new month is refused | The public months stay, and the game data and the other new months are published. The next run tries again |
| The API no longer lists a public month, or has other files for the same revision, for example after an older copy of its database was restored | The public files stay. Make the month again at the API, as a new revision |
| The public list can't be read or is older than the index, or a public file is nowhere to be had | Nothing is sent, also no game data, because the month would disappear. What is public stays as it is, and the next run tries again |
| `main` fails its checks | Nothing is sent. New months wait too |

All of these show a warning or an error on the page of the run, and the check for the months hears nothing. The last two stop the game data too, so its check hears nothing either.

- **To send the folder by hand,** always run both commands under [Publish](#publish) right before. If months are gone anyway, the next run brings back what the API still has. For the rest, go back to an older deploy at Cloudflare. It keeps the last 100, which can be less than two days.
- To take a revision away because nobody may have it, remove it at the API, and add it to `WITHDRAWN` in [`src/months.ts`](src/months.ts), such as `'2026-12/1'`. Then merge that. Someone who opened a file before can still have it in the browser.
- The first deploy of a new Worker has to be by hand, because the job stops when it finds no index at the address. Give both commands the address that has the months now.

A month has 8 files and about 5 MB, so three years are about 290 files and 200 MB. [Cloudflare's free plan](https://developers.cloudflare.com/workers/platform/limits/#static-assets) allows 20,000 files of 25 MiB each, and gives no limit for all of them together. Every run downloads all months, for which there are 6 minutes, and 3 more for what is new. Cloudflare gets only the files that it doesn't have yet.

## Go back to an older version

```sh
git checkout <commit> -- data/items/v1/manifest.json
```

Commit that and merge it into `main`, with the label `data-by-hand` on the pull request. It is published like any other change. The newer version doesn't come back by itself: from now on, newer data for that dataset waits in a pull request until you merge one.

If `npm run check` then says that a correction has no such row, that version is older than the row. Take the correction out for as long.

Leave the folders of the newer versions in `data/`. They stay public for tools that already use them, and the next run reads the earlier names of items there. Delete one only when nobody should have it, or when the names in it were wrong. After that, newer data no longer waits, so fix the cause first.

## Publish

```sh
npm run collect-months -- public https://data-test.scyu.dev
npm run publish-to -- public https://data-test.scyu.dev
```

The first command gets [the months](#the-months). The second copies the other files to the folder `public`, with the manifests and then the index last, so nobody is sent to a file that isn't there yet. It refuses to replace a version that is already there. Nothing is sent anywhere.

The workflow sends that folder to one Cloudflare Worker without code, which [`wrangler.jsonc`](wrangler.jsonc) describes. It always sends every version, because Cloudflare drops what isn't in the folder.

It also writes two files that [Cloudflare reads](https://developers.cloudflare.com/workers/static-assets/headers/) and doesn't serve:

- `_headers` lets any website read the files, and tells caches to keep a version for a year and the index and manifests for five minutes. Cloudflare reads at most 100 rules, so only the newest 12 versions of each dataset and the newest 12 months are kept for a year. Older ones stay, but are asked for again each time.
- `_redirects` leads the bare address to the docs.

And it writes `openapi.json`, from the datasets, the schemas and the manifests. [`USING.md`](USING.md) is its introduction. The docs of the live API read it from the public address, and show it as "Data files". So a new file, field or version shows up there by itself. In `USING.md`, only link to full addresses, because the docs are on another one.

The time of the last check is in `data/index.json`, which isn't in git, because it changes with every check. It moves on when an update passes or finds nothing new, and stays when one waits or is blocked. Without that file, the index shows when the data was fetched. On GitHub, each run starts with the public index.
