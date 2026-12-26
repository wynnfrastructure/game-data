# game-data

Wynncraft's items, abilities, aspects, map places and loot as JSON files that any project can use.

Names and data belong to Wynncraft. This is not an official Wynncraft project. Everything here comes from [Wynncraft's public API](https://docs.wynncraft.com/), except `bonuses.json` and `attack-speeds.json`, which are kept by hand, and nothing in it is about players or guilds.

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
| | `bonuses.json` | The label, unit and order of each bonus in the game, whether lower is better, and its number in Wynntils |
| | `attack-speeds.json` | The hits per second of each attack speed |
| `abilities/v1` | `abilities.json` | Every ability in the five class trees |
| | `archetypes.json` | The three archetypes of each class |
| | `aspects.json` | Aspects and what each tier does |
| `map/v1` | `markers.json` | Shops, crafting stations, quests and other icons on the official map |
| | `gathering-nodes.json` | Every ore, tree, crop and fish |
| | `world-events.json`, `time-trials.json` | Where they are, what they need and what they give |
| | `camps.json`, `raids.json` | Lootrun camps and raids |
| `loot/v1` | `pools.json` | What each lootrun camp and raid drops now |

Things that hold in every file:

- **`id` is what to store.** It is Wynncraft's own internal name and stays the same when the shown name changes. `name` is for showing, and two items can share one: "Warp" and "Masterwork Warp" are both called "Warp". Markers and gathering nodes have no ID, only a place.
- **IDs are unique in their file,** not between files. "Charred Bone" is a spear and an ingredient.
- **Values are Wynncraft's own.** Expect new ones, such as a new tier. A value that isn't there is left out. A field that the types mark as optional can be missing, and any other is always there, even when it is an empty list.
- **Bonuses of items are always `{ min, max, raw }`:** the worst roll, the best roll and the value before rolling. All three are equal when the value never varies. For a cost, `min` is higher than `max`. For ingredients and weapon damage, `min` and `max` are the range, and `raw` is only the same as `min`. Bonuses of sets are plain numbers, because they never vary.
- **To show a bonus,** find its key in `bonuses.json`, and write its `label`, the number and its `unit`, such as "Mana Regen +12/5s". Two bonuses can share a label and differ only in their unit. Where `lowerIsBetter` is true, a lower number is good for the player. `damageFromMobs` on charms is the only bonus whose best roll is `min`.
- **Texts such as `lore` are lists of pieces,** each with its own colour and style. For plain text, use `lore.map((piece) => piece.text).join('')`. A piece with a `font` needs [Wynncraft's font](https://docs.wynncraft.com/welcome#api-markup-parser) to show its icons.
- **`֎` at the end of some names and IDs** is Wynncraft's own mark. Leave it out when you show the name. Names of quests never have it, and are written in one way in every file.
- **Major IDs have an ID** such as `PHANTOM_SLIP`, the same on gear and on sets.
- **Durability of recipes and ingredients is in thousandths:** 1000 is one point.
- **Tomes with `oldCopyOf`** look like old copies of another tome, and it says which one. Hide them in a list, but keep them for players who own one.
- **In `pools.json`, `file` and `id`** say where a reward is described. Some rewards have neither, such as keys, runes, powders, wards and emeralds, because Wynncraft doesn't list them as items. Raids show the rewards for the highest level.

## Versions

There are two kinds, and both are in the address:

```
items/v1/manifest.json
items/v1/2.2.7_5-22fe6f05/gear.json
```

- **`v1` is the form of the data.** New fields can appear in it at any time. Removing or changing one makes a `v2`, and `v1` keeps working for 90 days. Each dataset has its own.
- **`2.2.7_5-22fe6f05` is the content:** the newest game version Wynncraft had announced, and a code that changes when any file does. Loot has the date in place of the game version. When a name is already taken, because data went back to how it was before, `-2`, `-3` and so on is added. A folder never changes once it is there, so you can keep it for as long as you like.

Each folder has a `changelog.json` with what was added, removed and changed since the version before.

To keep a copy up to date: read the manifest now and then, and when `current` is new, download the files, compare their SHA-256, and only then replace yours. Keep the old copy if anything fails.

## Not here

- **Numbers for abilities.** Wynncraft gives their effect only as text.
- **Short numeric item IDs,** as some build links use. Wynncraft has none.
- **Place names, map pictures and quest details.** Wynncraft's API doesn't give them.
- **Territories and guilds.** The [`api`](https://github.com/wynnfrastructure/api) project records those.

## Update the data

You need Node 26.

```sh
npm ci
npm run generate            # or only some: npm run generate -- items loot
```

This takes about 40 seconds, because it leaves two seconds between requests. When nothing changed, it writes nothing.

New data goes in by itself, unless a check stops it:

| What it finds | What happens |
|---|---|
| A file loses 5% of its rows or more | Waits for a person |
| A group in a file, such as mythic gear, or the rows that have some field, disappears or shrinks by 5%, if that is three rows or more. For loot: by half, if that is ten rewards or more | Waits for a person |
| More than a quarter of a file is new or changed, or more than half when that is 10 rows or fewer. Not for loot, which rotates | Waits for a person |
| Wynncraft sends a field we don't know | Waits for a person |
| Something points at an item, set or ability that doesn't exist, or loot has a reward we can't find and don't know | Waits for a person |
| A bonus or an attack speed isn't in our tables, or the hits per second don't fit the average DPS of most weapons | Waits for a person |
| An answer or a row has the wrong form, an ID is there twice, or a file is empty | Blocked until the code or Wynncraft's answer is fixed |

If you looked and the change is right, run the same command with `--accept`. A field we don't know belongs in `src/wynncraft.ts` first, and a bonus or an attack speed in `src/bonuses.ts`.

`npm run check` runs the tests and checks every published file. After a change to `src/schemas.ts`, run `npm run schemas`.

### On GitHub

The workflow "Generate data" does the same. Start it by hand, or turn on the schedule inside it. It opens a pull request with what changed and what to look at. When the repository variable `COMMIT_PASSING_DATA` is `true`, data that passes every check goes straight to `main`, and only the rest becomes a pull request. Each run builds that pull request again from nothing, so don't add commits to its branch. It closes when nothing is left to update, unless something is blocked.

GitHub has to be allowed to open pull requests: Settings, Actions, General, "Allow GitHub Actions to create and approve pull requests".

### Go back to an older version

```sh
git checkout <commit> -- data/items/v1/manifest.json
```

Commit that. Turn the schedule off until the cause is fixed, or the next run brings the newer version back.

### Publish

```sh
npm run publish-to -- public
```

This copies the files to the folder `public`, with the manifests last, so nobody is sent to a file that isn't there yet. It refuses to replace a version that is already there. It also writes a `_headers` file, which tells Cloudflare how long to keep each file and lets any website read them. Nothing is sent anywhere.

## Licence

The code is AGPL-3.0, in [LICENSE](LICENSE). That doesn't cover the files in `data/`: the names and texts in them belong to Wynncraft, and no licence has been chosen for them yet.

The numbers in `wynntilsNumber` are from [Wynntils' Static-Storage](https://github.com/Wynntils/Static-Storage), which is MIT, in [LICENSE-WYNNTILS](LICENSE-WYNNTILS). Keep that text when you copy them.
