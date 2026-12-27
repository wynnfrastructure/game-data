# game-data

Facts about [Wynncraft](https://wynncraft.com/) as JSON files: items, abilities, the map and loot. Any project can read them, also from a web page. You need no key and don't have to ask anyone.

The same address has [history by month](#history-by-month): captures of territories, how guilds grew, and how many players there were.

The facts come from [Wynncraft's public API](https://docs.wynncraft.com/welcome), and [`index.json`](#addresses) says when each was last checked against it. Where we found a mistake in that API, the files have the right value, and [`corrections.json`](corrections.json) gives the reason and the proof. They also have tables that many projects make by hand: names and units of bonuses, hits per second, major IDs and territories.

The files are [MIT](#licence), but names and texts from the game belong to Wynncraft. This is not an official Wynncraft project. Nothing here is about single players, or who is in a guild.

## Try it

This shows every mythic bow with its level:

```js
const address = 'https://data-test.scyu.dev'

async function read(path) {
  const answer = await fetch(`${address}/${path}`)
  if (!answer.ok) throw new Error(`${path}: HTTP ${answer.status}`)
  return answer.json()
}

const { current } = await read('items/v1/manifest.json')
const gear = await read(`items/v1/${current}/gear.json`)
const bows = gear.filter((item) => item.subType === 'bow' && item.tier === 'mythic')

console.log(bows.map((bow) => `${bow.otherName ?? bow.name}, level ${bow.level}`).join('\n'))
```

Save it as `bows.mjs` and run `node bows.mjs`. To run it in a web page, put it between `<script type="module">` and `</script>`, and look in the browser's console.

It begins with "Az, level 74". In any other language it works the same way: get the manifest, then the file.

## Addresses

| Address | What |
|---|---|
| `/index.json` | Every dataset, with its manifest, newest version, licence and age, and where the list of months is |
| `/items/v1/manifest.json` | The newest version of one dataset, and its files with their size and SHA-256 |
| `/items/v1/<version>/gear.json` | One file. It never changes |
| `/items/v1/<version>/changelog.json` | What was added, removed and changed since the version before |
| `/months/v1/index.json` | Every finished month, with its files, their size and SHA-256 |
| `/months/v1/2026-12/1/changes.csv.gz` | One file of a month, in its first revision. It never changes |
| `/corrections.json` | Every mistake of Wynncraft's that is right here |
| `/types/items-v1.d.ts` | Types for TypeScript, which also explain each field |
| `/schemas/items/v1/gear.schema.json` | The same as JSON Schema, for other languages |
| `/LICENSE.txt` | The licence |

The index gives two times. `fetchedAt` is when that version was fetched, and `checkedAt` is when Wynncraft was last seen to give the same data. If `checkedAt` is recent, an old `fetchedAt` only means that nothing has changed.

For TypeScript, copy the file you need from [`types/`](types/):

```ts
import type { Gear } from './items-v1.d.ts'
```

### Keep your own copy

The address is temporary. When the files move, the old address forwards to the new one for at least 90 days. So keep the address in one place in your code, and let your program follow redirects.

- Your tool should also work when the address doesn't. Keep the last files you read, and ship a copy with anything that people install, such as a mod.
- To keep a copy up to date, read the manifest now and then. When `current` is new, download the files, compare their SHA-256, and only then replace yours. Keep the old copy if anything fails.
- Read the manifest at most every five minutes. It is cached for that long. A version never changes, so you need each of its files only once. The largest, `gear.json`, is 6.5 MB.

## Files

Every file is a list of rows. The files of a month are [further down](#history-by-month).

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
| `abilities/v1` | `abilities.json` | Every ability in the five class trees. `cost` is in ability points. The mana a spell costs is only in the text of `description` |
| | `archetypes.json` | The three archetypes of each class. An ID can differ from the name: `blitz` is shown as Riftwalker |
| | `aspects.json` | Aspects and what each tier does |
| `map/v1` | `markers.json` | Shops, crafting stations, quests and other icons on the official map |
| | `gathering-nodes.json` | Every ore, tree, crop and fish |
| | `world-events.json`, `time-trials.json` | Where they are, what they need and what they give |
| | `camps.json`, `raids.json` | Lootrun camps and raids |
| | `territories.json` | The shape, neighbours and resources of each territory, for a war map |
| `loot/v1` | `pools.json` | What each lootrun camp and raid drops now. It rotates, so look at how old it is |

`bonuses.json` and `attack-speeds.json` are kept by hand, because Wynncraft's API doesn't have them. All the rest is Wynncraft's, except the corrections.

## History by month

Our [live API](https://api-test.scyu.dev/docs) records who takes which territory, how guilds grow, and how many players there are. When a month is over, it makes files of it, and they are published here.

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

Each month also has a `manifest.json`, which says the same as its entry in the list. The [docs of the live API](https://api-test.scyu.dev/docs) explain the columns, under "Monthly files".

- Look at `whole` before you add up a month. When it is false, `notRecorded` says how much is missing.
- We read the totals of guilds just after midnight UTC. So to know what a guild gained in a month, you also need the first day of the next one.
- A file never changes. When we correct a month, it gets a new revision, and `change` says what was wrong. The older one moves from `data` to `replaced` in the list, and its files stay.
- You need each file only once. A month is about 5 MB, and new ones come once a month, so once a day is enough to look at the list.
- Types are in `/types/months-v1.d.ts`, and the JSON Schema of the list is `/schemas/months/v1/index.schema.json`.

## Good to know

### In every file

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
- `֎` at the end of some names and IDs is Wynncraft's own mark. Leave it out when you show the name. Names of quests never have it, and are written in one way in every file.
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
- In `territories.json`, `perHour` is what a territory makes without upgrades. It lists only what the territory makes. Wynncraft's own list also gives a `baseGeneration` above 0 for what it doesn't, and only `generation` is 0 there. Who holds it isn't here, because that changes by the minute. Get the owners from [Wynncraft's own list](https://api.wynncraft.com/v3/guild/list/territory), or from `/territories/v1` of [our live API](https://api-test.scyu.dev/docs), which web pages can read too. Both use the same names, so join them on `name`.
- In `pools.json`, `file` and `id` say where a reward is described. Some rewards have neither, such as keys, runes, powders, wards and emeralds, because Wynncraft doesn't list them as items. When Wynncraft sends a code and not a name, such as `MOUNT_FOOD heartyKibble2`, `name` is what the game shows, "Hearty Kibble II", and `code` keeps the code. Raids show the rewards for the highest level.

### Pictures of items

The files have no pictures, but Wynncraft has some for its own item guide. When `icon.format` is `attribute`, the address is made from `icon.value.name`:

```js
const picture = (item) => `https://cdn.wynncraft.com/nextgen/itemguide/3.3/${item.icon.value.name}.webp`
```

For Warp that gives [`wand.air3.webp`](https://cdn.wynncraft.com/nextgen/itemguide/3.3/wand.air3.webp). Web pages can read these too. Wynncraft doesn't document this address, and the `3.3` in it is a version number, so it can change or stop at any time. Always have something else to show. The pictures belong to Wynncraft and aren't MIT.

These have no picture there. We tried every name on 2026-12-26, except for ingredients:

- Armour. For chainmail, iron, gold and diamond there is a small plain one if you turn the name around: `boots.diamond` is `diamond_boots.webp`. For titanium and everything that begins with `pale_` there is none.
- 35 masks, whose `icon.format` is `skin`. Their `icon.value` is the ID of a player's skin at `https://textures.minecraft.net/texture/<value>`, and the mask is the head on it.
- Ingredients, abilities, archetypes and aspects. For ingredients we tried 20 of 900 names.
- All wood, and the other materials made of Cinnabar, Heather, Jute, Mahseer, Sturgeon and Titanium, and Maple and Redwood Paper.
- A few more: the four gathering tools of level 13, the five weapons called "Phoenix's", Desert Stalker, and four helmets that are a block or a mob's head.

## Known gaps

Counted on 2026-12-26.

| What | Who has it |
|---|---|
| Effects of abilities, major IDs and aspects as numbers. Here they are only text | [WynnBuilder](https://github.com/wynnbuilder/wynnbuilder.github.io/tree/master/data), under GPL-3.0. `majid.json` in the folder of each game version has the major IDs. Join them on the name and not on the ID, because a few of its IDs differ from ours, such as `HERO` for "Saviour's Sacrifice" |
| Short numeric item IDs, as some build links use | WynnBuilder too. Wynncraft has none |
| Names of caves and places, quest levels and map pictures. Here every cave is just called "Cave", and not every quest has a marker | [Wynntils' Static-Storage](https://github.com/Wynntils/Static-Storage/tree/main/Reference), under MIT |
| How much a material gives a mount. Wynncraft only says which two stats it raises | [A table in Static-Storage](https://github.com/Wynntils/Static-Storage/blob/main/Data-Storage/mount_food.json), by kind and level. The kind is the last word of the material's name, in capitals, such as `PAPER` for Acacia Paper. That finds all 112 materials. We haven't checked the numbers in the game |
| Where 935 pieces of gear come from. They have `"dropRestriction": "never"` and no `dropSource` | [A list in Static-Storage](https://github.com/Wynntils/Static-Storage/blob/main/Data-Storage/item_obtain_v2.json), made by hand, has most of them |
| Two items that Wynncraft's API leaves out: Inhibitor and Charm of the Corruption | [Inhibitor](https://github.com/Wynntils/Static-Storage/blob/main/Data-Storage/gear_missing.json) and [the charm](https://github.com/Wynntils/Static-Storage/blob/main/Data-Storage/charm_missing.json) in Static-Storage |
| What 590 gathering nodes are: ore, a tree, a crop or fish. Wynncraft only says `DERNIC` (251) or `MOLTEN` (339) | Nobody we know of |
| Parts of sets. Builder and gm list none. Black Catalyst, Constellation, Cosmic Foundations, Flashfire, Jester and Silverfish have a bonus for more parts than they list | WynnBuilder has one of them: Dark Matter belongs to Cosmic Foundations |
| Bonuses of four sets that may be wrong: Corrupted, Snail, Spore and Toxic. Nobody has looked in the game | WynnBuilder has other numbers |
| Names of 16 major IDs that are only on sets. Wynncraft gives just their ID | WynnBuilder's `majid.json`, except for `DUNERIDER` and `SLEET_SHIELD` |
| The entrance of Orphion's Nexus of Light. It isn't among the markers | [Static-Storage](https://github.com/Wynntils/Static-Storage/blob/main/Reference/combat_mapfeatures.json): -732, 100, -6438 |
| Who holds a territory now, and guilds in the month that isn't over yet | [Our live API](https://api-test.scyu.dev/docs) |

Labels and units of bonuses come from what others wrote down from the game. We haven't compared them all with the game ourselves.

If you can fill one of these gaps by looking in the game, please [tell us](#correct-a-mistake).

## Versions

There are two kinds, and both are in the address, as in `items/v1/2.2.7_5-13e00303/gear.json`:

- `v1` is the form of the data. New fields can appear in it at any time. Removing or changing one makes a `v2`, and `v1` keeps working for 90 days. Each dataset has its own.
- `2.2.7_5-13e00303` is the content: the newest game version Wynncraft had announced, and a code that changes when any file does. Loot has the date in place of the game version. When a name is already taken, because data went back to how it was before, `-2`, `-3` and so on is added. A version never changes once it is there, and old ones stay.

Months have a `v1` too, but the month and its revision in place of the version, as in `months/v1/2026-12/1/changes.csv.gz`.

## Correct a mistake

### Tell us

[**Fill in this form**](https://github.com/wynnfrastructure/game-data/issues/new?template=mistake.yml). It asks which item or place it is, what is wrong, and how you know. You need a GitHub account, but no Git.

### Or correct it yourself

You can do all of this in your browser.

1. Find the row in its file, and note its `id` and the name of the field.
2. Open [`corrections.json`](corrections.json) on GitHub, press the pencil and then "Fork this repository". That makes a copy for you.
3. Add your correction at the end, with a comma after the one before it. This one is made up:

   ```json
   {
     "file": "items/gear",
     "id": "Az",
     "field": "level",
     "wynncraft": 74,
     "ours": 75,
     "reason": "The item says level 75 in the game.",
     "proof": "Seen in the game on 2026-12-26: <link to a screenshot>"
   }
   ```

   | What is wrong | `wynncraft` | `ours` |
   |---|---|---|
   | A value | What the file has now | The right value |
   | Something in a list that doesn't belong there | That one entry, copied exactly | Leave it out |
   | Something missing from a list | Leave it out | The missing entry |

   - For a field inside another, write the way to it, such as `identifications.manaRegen`. Then give the whole `{ min, max, raw }`.
   - The `id` of a marker or a gathering node has its name and place in it. Copy it whole, even when a part of it is what you correct.
   - A link or a lock between two abilities needs a correction for each of the two.
   - The proof says where you saw it, with links, and whether anyone has looked in the game.
4. Press "Commit changes...", "Propose changes" and "Create pull request".
5. Look at the checks below your pull request. For your first one, we may have to start them.
6. A person reads your proof and merges it. The next update then puts your value into a new version. Leave `data/` as it is, because a change there fails the checks.

The checks do four things:

- They look whether your correction has the right form, and whether its file, row and field exist.
- They compare `wynncraft` with what the file has now, so you see it when you made a typing mistake. They can't see one in an entry that you remove, so copy that exactly.
- They put your value into the data and look whether it still has the right form, and whether everything it points at exists.
- They run the tests of the scripts.

They can't tell whether you are right, so a person reads the proof.

When Wynncraft fixes the mistake, or changes the value to something new, the next update stops and says so. Then a person takes the correction out or changes it.

A correction is for a single wrong or missing fact of Wynncraft's. Use the form when many rows are wrong in the same way, or when the mistake is in `bonuses.json` or `attack-speeds.json`. Those belong in the scripts.

## Run it on your own computer

You need Git and [Node 26](https://nodejs.org/).

```sh
git clone https://github.com/wynnfrastructure/game-data.git
cd game-data
npm ci
npm run check                     # tests, and a look at every file and correction
npm run collect-months -- public https://data-test.scyu.dev      # downloads the public months to the folder "public"
npm run publish-to -- public https://data-test.scyu.dev          # copies everything else to it, and checks that no month is missing
npx wrangler dev                  # serves that folder as Cloudflare would
```

Now use `http://127.0.0.1:8787` in place of `https://data-test.scyu.dev`. Nothing is published.

`npm run generate` gets new data from Wynncraft. [MAINTAINING.md](MAINTAINING.md) explains that, and how the files are checked and published.

## Licence

- The data, [`schemas/`](schemas/) and [`types/`](types/) are MIT, in [LICENSE-DATA](LICENSE-DATA). You can copy them into any project, together with that text. The published files have it as `LICENSE.txt`.
- The scripts are AGPL-3.0, in [LICENSE](LICENSE). That doesn't affect you when you only use the files.
- Names and texts from the game belong to Wynncraft.
- The numbers in `wynntilsNumber` are from [Wynntils' Static-Storage](https://github.com/Wynntils/Static-Storage), which is MIT too, in [LICENSE-WYNNTILS](LICENSE-WYNNTILS). Keep that text when you copy them.
