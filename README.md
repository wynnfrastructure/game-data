# game-data

Wynncraft's items, abilities, aspects, map places and loot as JSON files that any project can use.

Names and texts belong to Wynncraft. This is not an official Wynncraft project. Everything here comes from [Wynncraft's public API](https://docs.wynncraft.com/), except `bonuses.json` and `attack-speeds.json`, which are kept by hand, and the single mistakes we corrected, which are listed in [`corrections.json`](corrections.json). Nothing in it is about players or guilds.

## Use it

The files aren't on the web yet, so for now read them from a copy of this repository:

```js
import { readFile } from 'node:fs/promises'

const read = async (path) => JSON.parse(await readFile(`data/items/v1/${path}`, 'utf8'))

const manifest = await read('manifest.json')
const gear = await read(`${manifest.current}/gear.json`)

console.log(gear.filter((item) => item.subType === 'bow' && item.tier === 'mythic').map((bow) => bow.name))
```

Always start at `manifest.json`. It names the newest version and lists its files with their size and SHA-256.

Published files also have an `index.json` at the root. It lists every dataset with its manifest, newest version, licence and two times: `fetchedAt`, when that version was fetched, and `checkedAt`, when Wynncraft was last seen to give the same data. If `checkedAt` is recent, an old `fetchedAt` only means that nothing has changed.

Beside it is `corrections.json`, with every mistake of Wynncraft's that is right in our files: Wynncraft's value, ours, the reason and the proof.

For TypeScript, copy the file you need from [`types/`](types/). It explains each field. [`schemas/`](schemas/) has the same as JSON Schema, for other languages.

```ts
import type { Gear } from './items-v1.d.ts'
```

## Files

Every file is a list of rows.

| Dataset | File | What |
|---|---|---|
| `items/v1` | `gear.json` | Weapons, armour and accessories |
| | `ingredients.json` | Crafting ingredients and the enemies that drop them |
| | `materials.json` | Refined gathering materials |
| | `recipes.json` | Crafting recipes |
| | `sets.json` | Item sets and their bonuses |
| | `tomes.json`, `charms.json`, `tools.json` | Tomes, charms and gathering tools |
| | `major-ids.json` | Every major ID on gear or on sets, with its name and text |
| | `bonuses.json` | The label, unit and order of each bonus in the game, whether lower is better, and its number in Wynntils |
| | `attack-speeds.json` | The hits per second of each attack speed |
| `abilities/v1` | `abilities.json` | Every ability in the five class trees |
| | `archetypes.json` | The three archetypes of each class |
| | `aspects.json` | Aspects and what each tier does |
| `map/v1` | `markers.json` | Shops, crafting stations, quests and other icons on the official map |
| | `gathering-nodes.json` | Every ore, tree, crop and fish |
| | `world-events.json`, `time-trials.json` | Where they are, what they need and what they give |
| | `camps.json`, `raids.json` | Lootrun camps and raids |
| | `territories.json` | The shape, neighbours and resources of each territory, for a war map |
| `loot/v1` | `pools.json` | What each lootrun camp and raid drops now. It rotates, and `fetchedAt` in the manifest says how old it is |

Things that hold in every file:

- **`id` is what to store.** It is Wynncraft's own internal name and stays the same when the shown name changes. `name` is for showing, and two items can share one: "Warp" and "Masterwork Warp" are both called "Warp". Markers and gathering nodes have no ID, only a place.
- **To find an item by a name,** look at `name` and `otherName` first, and only then at `earlierNames`:
  - `otherName` is for ascended mythics. The item with the ID "Masterwork Warp" shows just "Warp" in the game, but items shared from [Wynntils](https://github.com/Wynntils/Wynntils) say "Ascended Warp".
  - `earlierNames` has the names that an item was shown with before, each with the game version in which we first saw another one. They come from the versions here, so the list starts with 2.2.7_5. An earlier name can belong to another item now: "Paradox" is the name of the item with the ID "One For All", and the ID of the one called "Dragon Dance".
- **IDs are unique in their file,** not between files. "Charred Bone" is a spear and an ingredient.
- **Values are Wynncraft's own,** except those in `corrections.json`. Expect new ones, such as a new tier. A value that isn't there is left out. A field that the types mark as optional can be missing, and any other is always there, even when it is an empty list.
- **Bonuses of items are always `{ min, max, raw }`:** the worst roll, the best roll and the value before rolling. All three are equal when the value never varies. For a cost, `min` is higher than `max`. For ingredients and weapon damage, `min` and `max` are the range, and `raw` is only the same as `min`. Bonuses of sets are plain numbers, because they never vary.
- **To show a bonus,** find its key in `bonuses.json`, and write its `label`, the number and its `unit`, such as "Mana Regen +12/5s". Two bonuses can share a label and differ only in their unit. Where `lowerIsBetter` is true, a lower number is good for the player. `damageFromMobs` on charms is the only bonus whose best roll is `min`.
- **Texts such as `lore` are lists of pieces,** each with its own colour and style. For plain text, use `lore.map((piece) => piece.text).join('')`. A piece with a `font` needs [Wynncraft's font](https://docs.wynncraft.com/welcome#api-markup-parser) to show its icons.
- **`֎` at the end of some names and IDs** is Wynncraft's own mark. Leave it out when you show the name. Names of quests never have it, and are written in one way in every file.
- **Major IDs have an ID** such as `PHANTOM_SLIP`, the same on gear, on sets and in `major-ids.json`. A few are only on sets. Those have no name and no text, because Wynncraft gives just the ID there.
- **Durability of recipes and ingredients is in thousandths:** 1000 is one point.
- **Tomes with `oldCopyOf`** look like old copies of another tome, and it says which one. Hide them in a list, but keep them for players who own one.
- **In `pools.json`, `file` and `id`** say where a reward is described. Some rewards have neither, such as keys, runes, powders, wards and emeralds, because Wynncraft doesn't list them as items. When Wynncraft sends a code and not a name, such as `MOUNT_FOOD heartyKibble2`, `name` is what the game shows, "Hearty Kibble II", and `code` keeps the code. Raids show the rewards for the highest level.
- **In `territories.json`, `perHour`** is what a territory makes without upgrades. Who holds it isn't here, because that changes by the minute. Get the owners from [Wynncraft's own list](https://api.wynncraft.com/v3/guild/list/territory), or from `/territories/v1` of the [`api`](https://github.com/wynnfrastructure/api) project, which web pages can read too. Both use the same names, so join them on `name`.

## Versions

There are two kinds, and both are in the address:

```
items/v1/manifest.json
items/v1/2.2.7_5-22fe6f05/gear.json
```

- **`v1` is the form of the data.** New fields can appear in it at any time. Removing or changing one makes a `v2`, and `v1` keeps working for 90 days. Each dataset has its own.
- **`2.2.7_5-22fe6f05` is the content:** the newest game version Wynncraft had announced, and a code that changes when any file does. Loot has the date in place of the game version. When a name is already taken, because data went back to how it was before, `-2`, `-3` and so on is added. A folder never changes once it is there, so you can keep it for as long as you like.

Each folder has a `changelog.json` with when it was fetched, and what was added, removed and changed since the version before.

To keep a copy up to date: read the manifest now and then, and when `current` is new, download the files, compare their SHA-256, and only then replace yours. Keep the old copy if anything fails.

## Not here

- **Numbers for abilities and major IDs.** Wynncraft gives their effect only as text. [WynnBuilder](https://github.com/wynnbuilder/wynnbuilder.github.io/tree/master/data) keeps numbers by hand, under GPL-3.0: `majid.json` in the folder of each game version has those of major IDs. Join them on the name and not on the ID, because a few of its IDs differ from ours, such as `HERO` for "Saviour's Sacrifice".
- **Short numeric item IDs,** as some build links use. Wynncraft has none.
- **Place names, map pictures and quest details.** Wynncraft's API doesn't give them.
- **Guilds, and who holds a territory.** The [`api`](https://github.com/wynnfrastructure/api) project records those.

## Update the data

You need Node 26.

```sh
npm ci
npm run generate            # or only some: npm run generate -- items loot
```

This takes about 45 seconds, because it leaves two seconds between requests. When nothing changed, it writes nothing.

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
| A correction no longer fits: Wynncraft now sends our value, or a new one, or the row is gone | Waits until `corrections.json` is changed. `--accept` doesn't help |
| An answer or a row has the wrong form, an ID is there twice, or a file is empty | Blocked until the code or Wynncraft's answer is fixed |

If you looked and the change is right, run the same command with `--accept`. A field we don't know belongs in `src/wynncraft.ts` first, a code we can't read in `src/rewards.ts`, and a bonus or an attack speed in `src/bonuses.ts`.

`npm run check` runs the tests and checks every published file and every correction. After a change to `src/schemas.ts`, run `npm run schemas`.

### Correct a mistake

Add it to [`corrections.json`](corrections.json), then run `npm run generate` and `npm run check`. [`types/manifest.d.ts`](types/manifest.d.ts) explains each field.

- Only for a single wrong or missing fact. What follows from a rule, such as removing colour codes, belongs in `src/datasets.ts`.
- The proof says where you saw it, with links, and whether anyone has looked in the game.
- When the field is a list, give only the entry that is wrong. Leave out `ours` to remove it, and `wynncraft` to add one.
- A link or a lock between two abilities needs a correction for each of the two.
- A corrected name or text of a major ID on gear also changes `major-ids.json`. No other field follows by itself.

### On GitHub

The workflow "Generate data" does the same, and then publishes what is on `main`. Start it by hand, or remove the `#` from the lines at its top. Then it runs every hour and after each merge into `main`, so a merged correction goes out at once. It publishes on every run, also when nothing changed, because the index says when the data was last checked.

It opens a pull request with what changed and what to look at. When `COMMIT_PASSING_DATA` is `true`, data that passes every check goes straight to `main`, and only the rest becomes a pull request. Each run builds that pull request again from nothing, so don't add commits to its branch. It closes when nothing is left to update, unless something is blocked.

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

### Go back to an older version

```sh
git checkout <commit> -- data/items/v1/manifest.json
```

Commit that and merge it into `main`. It is published like any other change. The newer version doesn't come back by itself: from now on, newer data for that dataset waits in a pull request until you merge one.

If `npm run check` then says that a correction has no such row, that version is older than the row. Take the correction out for as long.

Leave the folders of the newer versions in `data/`. They stay public for tools that already use them, and the next run reads the earlier names of items there. Delete one only when nobody should have it, or when the names in it were wrong. After that, newer data no longer waits, so fix the cause first.

### Publish

```sh
npm run publish-to -- public
```

This copies the files to the folder `public`, with the manifests and then the index last, so nobody is sent to a file that isn't there yet. It refuses to replace a version that is already there. Nothing is sent anywhere.

The workflow sends that folder to one Cloudflare Worker without code, which [`wrangler.jsonc`](wrangler.jsonc) describes. It always sends every version, because Cloudflare drops what isn't in the folder.

It also writes two files that [Cloudflare reads](https://developers.cloudflare.com/workers/static-assets/headers/) and doesn't serve:

- **`_headers`** lets any website read the files, and tells caches to keep a version for a year and the index and manifests for five minutes. Cloudflare reads at most 100 rules, so only the newest 23 versions of each dataset are kept for a year. Older ones stay, but are asked for again each time.
- **`_redirects`** leads the bare address to this README.

The time of the last check is in `data/index.json`, which isn't in git, because it changes with every check. It moves on when an update passes or finds nothing new, and stays when one waits or is blocked. Without that file, the index shows when the data was fetched. On GitHub, each run starts with the public index.

## Licence

- **The data, `schemas/` and `types/` are MIT,** in [LICENSE-DATA](LICENSE-DATA). So you can copy them into any project, together with that text. The published files have it as `LICENSE.txt`.
- **The scripts are AGPL-3.0,** in [LICENSE](LICENSE). That doesn't affect you when you only use the files.
- **Names and texts from the game** belong to Wynncraft.
- **The numbers in `wynntilsNumber`** are from [Wynntils' Static-Storage](https://github.com/Wynntils/Static-Storage), which is MIT too, in [LICENSE-WYNNTILS](LICENSE-WYNNTILS). Keep that text when you copy them.
