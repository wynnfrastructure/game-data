# game-data

Facts about [Wynncraft](https://wynncraft.com/) as JSON files: items, abilities, the map and loot. Any project can read them, also from a web page. You need no key and don't have to ask anyone.

[Two more files](USING.md#history-of-items) say how each item changed since August 2024, and from 2017 to 2021.

The same address has [history by month](USING.md#history-by-month): captures of territories, how guilds grew, and how many players there were.

The facts come from [Wynncraft's public API](https://docs.wynncraft.com/welcome), and [`index.json`](USING.md#addresses) says when each was last checked against it. Where we found a mistake in that API, the files have the right value, and [`corrections.json`](corrections.json) gives the reason and the proof. They also have tables that many projects make by hand: names and units of bonuses, hits per second, major IDs and territories. Four small ones are [from Wynntils](USING.md#tables-from-wynntils), such as what a material gives a mount.

The files are [MIT](#licence), except for [two tables with content from the wiki](USING.md#tables-that-are-not-mit): where items come from, and the tasks of lootruns. You can't use those two commercially. Names and texts from the game belong to Wynncraft. This is not an official Wynncraft project. Nothing here is about single players, or who is in a guild.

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

## Use the files

[The docs](https://api-test.scyu.dev/docs#files) list every file with its fields, and explain addresses, names and rolls. You can also read the explanations [here on GitHub](USING.md).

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

A correction is for a single wrong or missing fact of Wynncraft's. Use the form when many rows are wrong in the same way, or when the mistake is in `bonuses.json`, `attack-speeds.json` or a file of `wynntils` or `noncommercial`. Those are fixed in the scripts or at Wynntils.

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

- The data, [`schemas/`](schemas/) and [`types/`](types/) are MIT, in [LICENSE-DATA](LICENSE-DATA), except for the next point. You can copy them into any project, together with that text. The published files have it as `LICENSE.txt`.
- The files in [`data/noncommercial/`](data/noncommercial/) are not MIT. They are under [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/): give credit, make no commercial use of them, and share your changes under the same licence. Credit goes to the authors of the [Wynncraft Wiki](https://wynncraft.wiki.gg/) and to [Wynntils](https://github.com/Wynntils/Static-Storage). [Their LICENSE](data/noncommercial/LICENSE) says more.
- The scripts are AGPL-3.0, in [LICENSE](LICENSE). That doesn't affect you when you only use the files.
- Names and texts from the game belong to Wynncraft.
- The numbers in `wynntilsNumber`, all files of `wynntils`, and most of the item history before July 2026 are from [Wynntils' Static-Storage](https://github.com/Wynntils/Static-Storage), which is MIT too, in [LICENSE-WYNNTILS](LICENSE-WYNNTILS). Keep that text when you copy them.
- The item history from before Wynn 2.0 is made from answers of Wynncraft's API that WynnData kept, and used with its permission.
