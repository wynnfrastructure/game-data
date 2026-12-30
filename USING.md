# Wynncraft data files

Facts about [Wynncraft](https://wynncraft.com/) as JSON files: items, abilities, the map and loot, and the history of each month. You need no key and don't have to ask anyone.

The files are MIT, except for those under `/noncommercial`, which you can't use commercially. This is not an official Wynncraft project. Names and texts from the game belong to Wynncraft.

## Addresses

| Address | What |
|---|---|
| `/index.json` | Every dataset, with its manifest, newest version, licence and age, and where the list of months is |
| `/items/v1/manifest.json` | The newest version of one dataset, and its files with their size and SHA-256 |
| `/items/v1/<version>/gear.json` | One file. It never changes |
| `/items/v1/<version>/changelog.json` | What was added, removed and changed since the version before |
| `/items/v1/history.json` | How each item changed since August 2024 |
| `/items/v1/history-before-wynn-2.json` | How gear and ingredients changed from 2017 to 2021 |
| `/months/v1/index.json` | Every finished month, with its files, their size and SHA-256 |
| `/months/v1/2026-12/1/changes.csv.gz` | One file of a month, in its first revision. It never changes |
| `/corrections.json` | Every mistake of Wynncraft's that is right here |
| `/types/items-v1.d.ts` | Types for TypeScript, which also explain each field |
| `/schemas/items/v1/gear.schema.json` | The same as JSON Schema, for other languages |
| `/openapi.json` | This description and every data file, as OpenAPI 3.1. A tool can write code from it |
| `/noncommercial/v1/manifest.json` | Two tables with content from the Wynncraft Wiki, which are not MIT |
| `/noncommercial/LICENSE.txt` | The licence of those two, CC BY-NC-SA 4.0 |
| `/LICENSE.txt` | The licence of the rest, MIT |
| `/LICENSE-WYNNTILS.txt` | The licence of what is from Wynntils |

The index gives two times. `fetchedAt` is when that version was fetched, and `checkedAt` is when its source, mostly Wynncraft, was last seen to give the same data. If `checkedAt` is recent, an old `fetchedAt` only means that nothing has changed.

For TypeScript, copy the file you need from [`types/`](https://github.com/wynnic/game-data/tree/main/types):

```ts
import type { Gear } from './items-v1.d.ts'
```

### Keep your own copy

The address is temporary. When the files move, the old address forwards to the new one for at least 90 days. So keep the address in one place in your code, and let your program follow redirects.

- Your tool should also work when the address doesn't. Keep the last files you read, and ship a copy with anything that people install, such as a mod.
- To keep a copy up to date, read the manifest now and then. When `current` is new, download the files, compare their SHA-256, and only then replace yours. Keep the old copy if anything fails.
- Read the manifest at most every five minutes. It is cached for that long. A version never changes, so you need each of its files only once. The largest, `gear.json`, is 6.5 MB.

## History of items

`/items/v1/history.json` says how gear, tomes, charms and ingredients changed since 30 August 2024. It is one file for all items: 5.3 MB, or 0.4 MB compressed. This lists what happened to Warp, with `read` from [the example in the README](https://github.com/wynnic/game-data#try-it):

```js
const { items } = await read('items/v1/history.json')
const warp = items.find((item) => item.file === 'gear' && item.id === 'Warp')
for (const { seenAt, fields = {} } of warp.changes)
  for (const [field, { from, to }] of Object.entries(fields)) console.log(seenAt.slice(0, 10), field, from, 'to', to)
```

The first line is `2025-04-18 averageDps 589 to 558`.

- `what` is "added", "removed" or "changed". The names in `fields` are those of the item's own file, as in `changelog.json`. A field that wasn't there before has no `from`, and one that went has no `to`.
- A change happened between `after` and `seenAt`. `after` is the time of the last copy without it, and `seenAt` that of the first copy with it. There can be months between them, because a copy was only kept when something had changed, and some are missing.
- `gameVersion` is the newest version in Wynncraft's news at `seenAt`. If several came out since `after`, the change can belong to any of them. Before October 2025 it is missing, because the news goes back no further.
- To see what came with one version, include its hotfixes. All changes of 2.2.6 are under 2.2.6_2 and 2.2.6_3, because the first copies after it are from then. This finds the items: `items.filter(({ changes }) => changes.some(({ gameVersion }) => gameVersion?.split('_')[0] === '2.2.6'))`.
- An item that isn't in the list didn't change. One without "added" and without `firstSeenAt` was already there in the first copy.
- 26 items have `firstSeenAt`, such as Masterwork Apocalypse. Of two items with the same shown name, the older copies only had one. So we know when we first saw the other, but not when it was added.
- An item that got another name keeps its history, because the `id` stays the same. The new name is a change of `name`: Quartzite Bow became Disintegrator by 2 February 2025.
- Voidstone Lersing is listed as removed, but only its ID went. The item is still there with the ID "Voidstone Lensing".
- What we correct ourselves isn't in the list, because Wynncraft didn't change it. That is in `/corrections.json`.
- `leftOut` names what isn't listed, with the reason. Mostly Wynncraft's API began to write something differently, and the items stayed the same.
- New versions are added by themselves, and the file is cached for five minutes.

Our own copies begin on 26 December 2026. The older ones are from [Wynntils](https://github.com/Wynntils/Static-Storage) and, since July 2026, from wynn.tools, who both copied Wynncraft's API. `recorded` has the times of each. Those of Wynntils are when a copy was put in its repository, some hours or days after it was read. So a change can also be a little older than `after`.

### Before Wynn 2.0

`/items/v1/history-before-wynn-2.json` has the same form. It covers gear from 20 October 2017 to 3 November 2021, and ingredients from 21 May 2019 to 17 December 2021. It is 3.3 MB, or 0.2 MB compressed, and never grows. WynnData kept the answers of Wynncraft's API from that time.

We have no copies from then until 30 August 2024. Wynn 2.0 came in that time and changed many items, so the two files aren't compared with each other.

- Items had no ID then, so `id` is the name that the API gave. Nearly all of these names are IDs today: 3,625 of the last 3,648 pieces of gear. An item that got another name there is listed as "removed" and "added". When only the shown name changed, that is a change of `name`.
- The fields have the names of today, but the bonuses, health and defences of gear only have `raw`, because the API gave one number. `soulPoints` is a bonus that is gone.
- The units in `bonuses.json` are those of today. Some were others then, such as "/4s" for life steal.
- There is no `gameVersion`, because the API didn't say it.

## History by month

Our [live API](https://api.wynnic.com/docs) records who takes which territory, how guilds grow, and how many players there are. When a month is over, it makes files of it, and they are published here.

A month comes on the 2nd of the next one, or later if something was wrong with it. The first is December 2026, on 2 January 2027. Until then the list is empty. December isn't whole: we started recording on the 25th, and the players on the 26th.

Get `/months/v1/index.json` first. Its `data` has the newest month at the top, and `path` says where each file is.

| File | One row for each |
|---|---|
| `opening.csv.gz` | Territory, with who held it when the month began |
| `changes.csv.gz` | Change of hands, oldest first |
| `guild-days.csv.gz` | Guild and day, with its totals |
| `coverage.csv` | Time in which we recorded without a gap. Anything outside was not recorded |
| `territories.json` | Territory and place, with its links and since when it was there |
| `total-hours.csv.gz` | Hour, with all players |
| `world-hours.csv.gz` | World and hour, with its visible players |

Each month also has a `manifest.json`, which says the same as its entry in the list. The [docs of the live API](https://api.wynnic.com/docs?api=api#tag/monthly-files) explain the columns, under "Monthly files".

- Look at `whole` before you add up a month. When it is false, `notRecorded` says how much is missing.
- We read the totals of guilds just after midnight UTC. So to know what a guild gained in a month, you also need the first day of the next one.
- A file never changes. When we correct a month, it gets a new revision, and `change` says what was wrong. The older one moves from `data` to `replaced` in the list, and its files stay.
- You need each file only once. A month is about 5 MB, and new ones come once a month, so once a day is enough to look at the list.
- Types are in `/types/months-v1.d.ts`, and the JSON Schema of the list is `/schemas/months/v1/index.schema.json`.

## Good to know

### In every file

- `bonuses.json` and `attack-speeds.json` are kept by hand, because Wynncraft's API doesn't have them. The files of `wynntils` are from Wynntils, and those of `noncommercial` from Wynntils and the wiki. All the rest is Wynncraft's, except the corrections.
- Every file with items, abilities, places or loot is a list of rows.
- A value that isn't there is left out. A field that the types mark as optional can be missing. Any other is always there, even when it is an empty list.
- Expect new values, such as a new tier.
- Texts such as `lore` are lists of pieces, each with its own colour and style. For plain text, use `lore.map((piece) => piece.text).join('')`. A piece with a `font` needs [Wynncraft's font](https://docs.wynncraft.com/welcome#api-markup-parser) to show its icons.

### IDs and names

- Store the `id`. It is Wynncraft's own internal name and stays the same when the shown name changes. `name` is for showing, and two items can share one: "Warp" and "Masterwork Warp" are both called "Warp".
- Markers and gathering nodes have no ID at Wynncraft, so we make one from what it gives: the name, icon and place of a marker, such as `Cooking Station Profession_Cooking.png 1338,29,-1284`, or the resource, type and place of a node, such as `ACACIA NODE -185,96,-1044`. It changes when Wynncraft moves or renames the thing, but not when we correct it.
- An ID is unique in its file, not between files. "Charred Bone" is a spear and an ingredient.
- To find an item by a name, look at `name` and `otherName` first, and only then at `earlierNames`:
  - `otherName` is for ascended mythics. The item with the ID "Masterwork Warp" shows just "Warp" in the game, but items shared from [Wynntils](https://github.com/Wynntils/Wynntils) say "Ascended Warp".
  - `earlierNames` has the names that an item was shown with before, each with the game version in which we first saw another one. They come from the versions here, so the list starts with 2.2.7_5. An earlier name can belong to another item now: "Paradox" is the name of the item with the ID "One For All", and the ID of the one called "Dragon Dance".
- `֎` at the end of some names and IDs is Wynncraft's own mark. Leave it out when you show the name. Names of quests never have it.
- Some quests have two names, and Wynncraft uses both. To compare what an item or a place needs with the quests that a player has finished, use this table:

  | In our files | Among a player's finished quests |
  |---|---|
  | "Realm of Light I - The Worm Holes", in `raids.json` and `time-trials.json` | "The Worm Holes" |
  | "Realm of Light V - The Realm of Light", in `raids.json` and `world-events.json` | "The Realm of Light", as in `gear.json` |
  | "The Hunger of Gerts Part 1" and "Part 2", in `gear.json` | "Hunger of the Gerts Part I" and "Part II" |

  Five more aren't among the finished quests that we have seen, so we can't say what they are called there: "Grave Digger" in `time-trials.json`, and "Craftmas Chaos", "Eye of the Storm", "Green Skinned Trouble" and "Suspended Flowers" in `gear.json`.
- Major IDs have an ID such as `PHANTOM_SLIP`, the same on gear, on sets and in `major-ids.json`.
- Tomes with `oldCopyOf` look like old copies of another tome, and it says which one. Hide them in a list, but keep them for players who own one.

### Bonuses and rolls

- To show a bonus, find its key in `bonuses.json`, and write its `label`, the number and its `unit`, such as "Mana Regen +12/5s". Two bonuses can share a label. Then their unit differs, except for `gatherXpBonus` and `gatheringExperience`, which share that too. Where `lowerIsBetter` is true, a lower number is good for the player.
- A bonus of gear, tomes and charms is `{ min, max, raw }`. `min` is the worst roll, `max` the best, and `raw` the value before rolling. All three are equal when the value never varies. A spell cost has a higher `min` than `max`. Only for `damageFromMobs`, on charms, is `min` the best roll. Charms have most of their bonuses in `base`.
- Bonuses of ingredients and the damage of weapons have the same three numbers, but there `min` and `max` are just the range, and `raw` is the same as `min`.
- Bonuses of sets are plain numbers, because they never vary.

**How the range of a roll follows from `raw`,** when the bonus varies:

| Bonus | `min` | `max` |
|---|---|---|
| `raw` is above zero | 30% of `raw` | 130% of `raw` |
| `raw` is below zero | 130% of `raw` | 70% of `raw` |
| A spell cost below zero | 30% of `raw` | 130% of `raw` |
| A spell cost above zero | 130% of `raw` | 70% of `raw` |

Round to the nearest whole number, and a half always up: -58.5 becomes -58. A roll is never 0. It becomes 1 instead, or -1 when `raw` is below zero. For example, Warp has a `raw` mana regen of -45, so it rolls from -58 to -31.

This is right for every bonus on gear and tomes. The exception is what charms give for experience and loot: Charm of the Void rolls gathering experience from 14 to 21, with a `raw` of 18, and the three others roll that bonus from 24 to 35, with a `raw` of 30. So where you can, use `min` and `max`, and not the rule.

### Crafting

- Durability of recipes and ingredients is in thousandths: 1000 is one point. On gathering tools it is in points.

### Map and loot

- A world event has two levels. `level` is that of the event, which the game shows. The one that a player needs is the `COMBAT_LEVEL` in `requirements`, and is mostly lower.
- In `territories.json`, `perHour` is what a territory makes without upgrades. It lists only what the territory makes. Wynncraft's own list also gives a `baseGeneration` above 0 for what it doesn't, and only `generation` is 0 there. Who holds it isn't here, because that changes by the minute. Get the owners from [Wynncraft's own list](https://api.wynncraft.com/v3/guild/list/territory), or from `/territories/v1` of [our live API](https://api.wynnic.com/docs), which web pages can read too. Both use the same names, so join them on `name`.
- In `pools.json`, `file` and `id` say where a reward is described. Some rewards have neither, such as keys, runes, powders, wards and emeralds, because Wynncraft doesn't list them as items. When Wynncraft sends a code and not a name, such as `MOUNT_FOOD heartyKibble2`, `name` is what the game shows, "Hearty Kibble II", and `code` keeps the code. Raids show the rewards for the highest level.

### Tables from Wynntils

`/wynntils/v1` has four tables that Wynncraft's API lacks. They are from [Wynntils](https://github.com/Wynntils/Static-Storage), and are updated when theirs are. They are MIT too, but with the text in `/LICENSE-WYNNTILS.txt`. Keep that text when you copy them.

| File | One row for each |
|---|---|
| `mount-food.json` | Material, with how much it upgrades each trait of a mount. The `id` is the one in `materials.json` |
| `mount-colours.json` | Colour, with the mounts that can have it |
| `shiny-stats.json` | Thing that a shiny mythic can count, such as "Raids Won" |
| `seaskipper-destinations.json` | Place that the V.S.S. Seaskipper sails to |

- Acacia Paper gives 14 `ALTITUDE` and 6 `BOOST`. Horses and adasaurs show `ALTITUDE` as Jump Height.
- For all 112 materials, Wynncraft's own text names the same traits, with the largest first. According to Wynntils, the numbers were read in the game. We haven't checked them ourselves.
- `wynntilsNumber` is what items shared from Wynntils use for a colour or a shiny stat, as in `bonuses.json`.
- The dock of a destination is the marker called "Seaskipper Fast Travel" inside its `area`. Each area has exactly one.

### Tables that are not MIT

`/noncommercial/v1` has two tables with content from the [Wynncraft Wiki](https://wynncraft.wiki.gg/). They are under its licence, [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/): give credit, make no commercial use of them, and share your changes under the same licence. If you can't do that, leave them out. No other file has anything from them.

Credit goes to the authors of the wiki and to [Wynntils](https://github.com/Wynntils/Static-Storage), which made the tables. We changed their form: items and camps have the IDs of our other files, and some fields have other names.

| File | One row for each |
|---|---|
| `item-sources.json` | Item, with where it comes from. `file` and `id` say where the item is described |
| `lootrun-tasks.json` | Task of a lootrun, with its kind and place. Its `camp` is an ID in `camps.json` |

- When Wynncraft says where an item comes from, that counts, and the item isn't in `item-sources.json`. So look first at `dropSource` of gear and tomes, and at `droppedBy` of ingredients.
- On 2026-12-27 the table had 903 items. 737 of them are among the 935 pieces of gear that have no source at Wynncraft.
- The `type` "unavailable" means that nobody can get the item now, according to Wynntils.
- We haven't checked either table in the game. A few names in them are misspelled, and we left them so.

### Pictures of items

The files have no pictures, but Wynncraft has some for its own item guide. When `icon.format` is `attribute`, the address is made from `icon.value.name`:

```js
const picture = (item) => `https://cdn.wynncraft.com/nextgen/itemguide/3.3/${item.icon.value.name}.webp`
```

For Warp that gives [`wand.air3.webp`](https://cdn.wynncraft.com/nextgen/itemguide/3.3/wand.air3.webp). Web pages can read these too. Wynncraft doesn't document this address, and the `3.3` in it is a version number, so it can change or stop at any time. Always have something else to show. The pictures belong to Wynncraft and aren't MIT.

These have no picture there. We tried every name on 2026-12-26, except for ingredients:

- Armour. For chainmail, iron, gold and diamond there is a small plain one if you turn the name around: `boots.diamond` is `diamond_boots.webp`. For titanium and everything that begins with `pale_` there is none.
- 35 masks, whose `icon.format` is `skin`. Their `icon.value` is the ID of a player's skin at `https://textures.minecraft.net/texture/<value>`, and the mask is the head on it.
- Ingredients and archetypes. For ingredients we tried 26 of 900 names.
- All wood, and the other materials made of Cinnabar, Heather, Jute, Mahseer, Sturgeon and Titanium, and Maple and Redwood Paper.
- A few more: the four gathering tools of level 13, the five weapons called "Phoenix's", Desert Stalker, and four helmets that are a block or a mob's head.

### Pictures of abilities and aspects

These are in another folder, as PNG. Here too, the name is `icon.value.name`:

```js
const ability = (one) => `https://cdn.wynncraft.com/nextgen/abilities/2.1/nodes/${one.icon.value.name}.png`
const aspect = (one) => `https://cdn.wynncraft.com/nextgen/abilities/2.1/aspects/${one.icon.value.name}.png`
```

With `_active` before the `.png`, you get an ability that is unlocked, such as [`abilityTree.nodeBlue_active.png`](https://cdn.wynncraft.com/nextgen/abilities/2.1/nodes/abilityTree.nodeBlue_active.png). The same goes for these: Wynncraft doesn't document the address, the `2.1` can change, and the pictures aren't MIT.

## Known gaps

Counted on 2026-12-26.

| What | Who has it |
|---|---|
| Effects of abilities, major IDs and aspects as numbers. Here they are only text | [WynnBuilder](https://github.com/wynnbuilder/wynnbuilder.github.io/tree/master/data), under GPL-3.0. `majid.json` in the folder of each game version has the major IDs. Join them on the name and not on the ID, because a few of its IDs differ from ours, such as `HERO` for "Saviour's Sacrifice" |
| Short numeric item IDs, as some build links use | WynnBuilder too. Wynncraft has none |
| Names of caves and places, quest levels and map pictures. Here every cave is just called "Cave", and not every quest has a marker | [Wynntils' Static-Storage](https://github.com/Wynntils/Static-Storage/tree/main/Reference), under MIT |
| Where 198 pieces of gear come from. They have `"dropRestriction": "never"` and no `dropSource`, and aren't in `item-sources.json` either | Nobody we know of |
| Two items that Wynncraft's API leaves out: Inhibitor and Charm of the Corruption | [Inhibitor](https://github.com/Wynntils/Static-Storage/blob/main/Data-Storage/gear_missing.json) and [the charm](https://github.com/Wynntils/Static-Storage/blob/main/Data-Storage/charm_missing.json) in Static-Storage |
| What 590 gathering nodes are: ore, a tree, a crop or fish. Wynncraft only says `DERNIC` (251) or `MOLTEN` (339). 129 of them must be ore: their `type` is `WALL` or `CORNER`, and among all other nodes only ore has that. That follows from the data, and nobody has looked in the game | For the other 461, nobody we know of |
| Parts of sets. Builder and gm list none. Black Catalyst, Constellation, Cosmic Foundations, Flashfire, Jester and Silverfish have a bonus for more parts than they list | WynnBuilder has one of them: Dark Matter belongs to Cosmic Foundations |
| Bonuses of four sets that may be wrong: Corrupted, Snail, Spore and Toxic. Nobody has looked in the game | WynnBuilder has other numbers |
| Names of 16 major IDs that are only on sets. Wynncraft gives just their ID | WynnBuilder's `majid.json`, except for `DUNERIDER` and `SLEET_SHIELD` |
| The entrance of Orphion's Nexus of Light. It isn't among the markers | [Static-Storage](https://github.com/Wynntils/Static-Storage/blob/main/Reference/combat_mapfeatures.json): -732, 100, -6438 |
| Who holds a territory now, and guilds in the month that isn't over yet | [Our live API](https://api.wynnic.com/docs) |

Labels and units of bonuses come from what others wrote down from the game. We haven't compared them all with the game ourselves.

If you can fill one of these gaps by looking in the game, please [tell us](https://github.com/wynnic/game-data#correct-a-mistake).

## Versions

There are two kinds, and both are in the address, as in `items/v1/2.2.7_5-13e00303/gear.json`:

- `v1` is the form of the data. New fields can appear in it at any time. Removing or changing one makes a `v2`, and `v1` keeps working for 90 days. Each dataset has its own.
- `2.2.7_5-13e00303` is the content: the newest game version Wynncraft had announced, and a code that changes when any file does. Loot has the date in place of the game version. When a name is already taken, because data went back to how it was before, `-2`, `-3` and so on is added. A version never changes once it is there, and old ones stay.

Months have a `v1` too, but the month and its revision in place of the version, as in `months/v1/2026-12/1/changes.csv.gz`.
