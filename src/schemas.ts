import { z } from 'zod'

const describe = <Schema extends z.ZodType>(schema: Schema, description: string) =>
  schema.describe(description) as Schema
const text = (description: string) => describe(z.string(), description)
const number = (description: string) => describe(z.number(), description)
/** Only for what is counted, so that an update never waits for a fraction that makes sense. */
const whole = (description: string) => describe(z.int(), description)

const Text = z
  .object({
    text: z.string(),
    color: text('Like #ffaa00').optional(),
    bold: z.boolean().optional(),
    italic: z.boolean().optional(),
    underline: z.boolean().optional(),
    strikethrough: z.boolean().optional(),
    font: text(
      'Only for text that needs another Wynncraft font, such as the icons in "common"',
    ).optional(),
  })
  .meta({ id: 'Text', description: 'A piece of text in one style. Join every `text` for the plain text' })

const Stat = z
  .object({ min: z.number(), max: z.number(), raw: z.number() })
  .meta({
    id: 'Stat',
    description:
      'For a bonus, min is the worst roll, max the best and raw the value before rolling. A cost has a higher min than max. ' +
      'For weapon damage and for ingredients, min and max are the range, and raw is only the same as min. ' +
      'All three are equal when the value never varies',
  })
const stats = (description: string) => describe(z.record(z.string(), Stat), description)

const Icon = z
  .object({
    format: text('"attribute" for a Minecraft item with model data, "skin" for a player head'),
    value: z.union([
      text('The skin ID of a player head'),
      z
        .object({
          id: text('The Minecraft item'),
          name: z.string(),
          customModelData: z.union([
            z.number(),
            z
              .object({ rangeDispatch: z.array(z.number()), select: z.array(z.string()).optional() })
              .meta({ id: 'CustomModelData' }),
          ]),
        })
        .meta({ id: 'IconItem' }),
    ]),
  })
  .meta({ id: 'Icon' })

const Range = z.object({ min: z.number(), max: z.number() }).meta({ id: 'Range' })
const WholeRange = z.object({ min: z.int(), max: z.int() }).meta({ id: 'WholeRange' })
const Place = z.object({ x: z.number(), y: z.number(), z: z.number() }).meta({ id: 'Place' })
const area = describe(
  z.object({ minX: z.number(), minZ: z.number(), maxX: z.number(), maxZ: z.number() }).meta({ id: 'TerritoryArea' }),
  'A rectangle on the map, from its north-west corner to its south-east corner',
)

const itemId = text("Wynncraft's internal name. It stays the same when the shown name changes")
const itemName = text('The name shown in the game. Two items can share one')
const EarlierName = z
  .object({ name: z.string(), until: text('The game version in which we first saw another name') })
  .meta({ id: 'EarlierName' })
export type EarlierName = z.infer<typeof EarlierName>
const earlierNames = describe(
  z.array(EarlierName),
  'Names that it was shown with before, the oldest first. They come from our own versions, so nothing from before game version 2.2.7_5 is here. ' +
    'Such a name can belong to another item now: "Paradox" is the name of the item with the ID "One For All", and the ID of the one called "Dragon Dance". ' +
    'So look for an item by its present name first',
)
const icon = Icon
const level = whole('The combat level it needs')
const restriction = text('Such as "untradable". Missing when there is none').optional()
const dropRestriction = text('Where it drops, such as "normal", "lootchest" or "never"')
const allowCraftsman = z.boolean().optional()
const identifications = stats('The bonuses it gives, by name')

const DropSource = z
  .object({
    types: describe(z.array(z.string()), 'Such as "raid" or "merchant"'),
    name: z.string().optional(),
    event: z.string().optional(),
    location: describe(
      Place.extend({ radius: z.number().optional() }).meta({ id: 'DropSourceLocation' }),
      'Missing when it has no single place, such as for guild rewards',
    ).optional(),
  })
  .meta({ id: 'DropSource' })

const GearMajorId = z
  .object({ name: text('The name shown in the game'), description: z.array(Text) })
  .meta({ id: 'GearMajorId' })

export const Gear = z
  .object({
    id: itemId,
    name: itemName,
    otherName: text(
      'Only for ascended mythics, such as "Ascended Warp" for the ID "Masterwork Warp". The item itself shows only "Warp" in the game, ' +
        'but items shared from Wynntils say "Ascended Warp". Before version 4.2.15 of Wynntils they said "Masterwork Warp"',
    ).optional(),
    earlierNames,
    type: text('weapon, armour or accessory'),
    subType: text('Such as "bow", "helmet" or "ring"'),
    tier: z.string(),
    level,
    class: text('The only class that can use it').optional(),
    quest: text('The quest it needs, written as in the requirements in map/v1').optional(),
    skillPoints: describe(z.record(z.string(), z.int()), 'The skill points it needs'),
    attackSpeed: z.string().optional(),
    averageDps: z.number().optional(),
    powderSlots: z.int().optional(),
    elements: z.array(z.string()),
    base: stats('Damage, health and defences before any bonus'),
    identifications,
    identified: describe(
      z.boolean(),
      'True when there is nothing to identify: you get it identified, or none of its bonuses vary',
    ),
    majorIds: describe(
      z.record(z.string(), GearMajorId),
      'By ID, such as "PHANTOM_SLIP". Wynncraft uses these IDs for sets. For gear it gives only the shown name, ' +
        'so we make the ID from that: in capitals, without apostrophes, and with _ between words',
    ),
    sets: describe(z.array(z.string()), 'IDs in sets.json'),
    restriction,
    dropRestriction,
    dropSource: DropSource.optional(),
    allowCraftsman,
    lore: z.array(Text),
    emblem: z.string(),
    icon,
  })
  .meta({ id: 'Gear', description: 'A weapon, a piece of armour or an accessory' })

export const Tool = z
  .object({
    id: itemId,
    name: itemName,
    earlierNames,
    subType: text('axe, pickaxe, rod or scythe'),
    tier: z.string(),
    level: whole('The gathering level it needs'),
    gatheringSpeed: z.number(),
    durability: number('In points, not in thousandths as for recipes and ingredients'),
    restriction,
    dropRestriction,
    allowCraftsman,
    emblem: z.string(),
    icon,
  })
  .meta({ id: 'Tool', description: 'A gathering tool' })

const EnemyDrop = z
  .object({
    name: text('The enemy, without colour codes'),
    locations: describe(
      z.array(Place.extend({ radius: z.number() }).meta({ id: 'EnemyDropLocation' })),
      "Empty when Wynncraft doesn't say where",
    ),
  })
  .meta({ id: 'EnemyDrop' })

export const Ingredient = z
  .object({
    id: itemId,
    name: itemName,
    earlierNames,
    tier: text('TIER_0 to TIER_3, the stars it has'),
    level: whole('The crafting level it needs'),
    skills: describe(z.array(z.string()), 'The professions that can use it'),
    identifications,
    itemOnly: describe(
      z.record(z.string(), z.number()),
      'Changes to crafted gear only. durabilityModifier is in thousandths: -1000 is one point less',
    ),
    consumableOnly: describe(z.record(z.string(), z.number()), 'Changes to food, potions and scrolls only'),
    positionModifiers: describe(
      z.record(z.string(), z.number()),
      'How much stronger, in percent, it makes ingredients around it',
    ),
    droppedBy: z.array(EnemyDrop),
    emblem: z.string(),
    icon,
  })
  .meta({ id: 'Ingredient' })

export const Material = z
  .object({
    id: itemId,
    name: itemName,
    earlierNames,
    subType: text('The profession that gathers it'),
    level: whole('The gathering level it needs'),
    chances: describe(z.record(z.string(), z.number()), 'The chance of each tier, as Wynncraft gives it'),
    lore: z.array(Text),
    emblem: z.string(),
    icon,
  })
  .meta({ id: 'Material', description: 'A refined gathering material, used in recipes' })

export const Recipe = z
  .object({
    id: itemId,
    type: text('What it makes, such as "boots" or "food"'),
    skill: text('The profession that crafts it'),
    level: WholeRange,
    materials: z.array(
      z.object({ material: text('An ID in materials.json'), amount: z.int() }).meta({ id: 'RecipeMaterial' }),
    ),
    healthOrDamage: describe(Range, 'Missing for rings, bracelets and necklaces').optional(),
    durability: describe(Range, 'In thousandths: 1000 is one point. Only for gear').optional(),
    duration: describe(Range, 'In seconds. Only for food, potions and scrolls').optional(),
    basicDuration: describe(Range, 'The duration when no ingredient is used').optional(),
    xp: z.number(),
  })
  .meta({ id: 'Recipe' })

export const ItemSet = z
  .object({
    id: itemId,
    name: text('The name shown in the game'),
    parts: describe(z.array(z.string()), "IDs in gear.json. Empty for sets whose parts Wynncraft doesn't list"),
    bonuses: describe(
      z.record(
        z.string(),
        z
          .object({
            majorIds: describe(z.array(z.string()), 'IDs in major-ids.json'),
            identifications: z.record(z.string(), z.number()),
          })
          .meta({ id: 'ItemSetBonus' }),
      ),
      'The total bonus, by how many parts are worn',
    ),
  })
  .meta({ id: 'ItemSet' })

export const Tome = z
  .object({
    id: itemId,
    name: itemName,
    earlierNames,
    subType: text('Such as "weapon_tome"'),
    tier: z.string(),
    level,
    oldCopyOf: text(
      'Only for what looks like an old copy of another tome: the ID of the tome that has this name now. ' +
        'Players can still own a copy. Its other values are nearly always the same',
    ).optional(),
    identifications,
    restriction,
    dropRestriction,
    dropSource: DropSource.optional(),
    allowCraftsman,
    emblem: z.string(),
    icon,
  })
  .meta({ id: 'Tome' })

export const Charm = z
  .object({
    id: itemId,
    name: itemName,
    earlierNames,
    tier: z.string(),
    level,
    base: stats('What it always gives'),
    identifications,
    restriction,
    dropRestriction,
    allowCraftsman,
    emblem: z.string(),
    icon,
  })
  .meta({ id: 'Charm' })

export const MajorId = z
  .object({
    id: text('Such as "PHANTOM_SLIP", the same as on gear and on sets. How it is made for gear is said there'),
    name: text('The name shown in the game. Missing when only sets have it, because Wynncraft gives no more than an ID there').optional(),
    description: describe(
      z.array(Text),
      'What it does, in words. Missing for the same ones as `name`, and for the same reason',
    ).optional(),
  })
  .meta({ id: 'MajorId' })

export const Bonus = z
  .object({
    id: text("Wynncraft's own key, as in the `identifications` of items and sets and the `base` of charms"),
    label: text(
      'As the game shows it. For a spell cost, items show the name of the spell instead, such as "Heal Cost". ' +
        "X-Y stands for the levels on the charm, which Wynncraft's API doesn't give",
    ),
    unit: text('What comes right after the number, such as "%", "/3s" or " tier" with a space. Missing when there is none').optional(),
    lowerIsBetter: describe(
      z.boolean(),
      'True for spell costs and for damage taken from mobs. The best roll of a spell cost is its `max`, and of damage taken its `min`',
    ),
    order: whole('Its place among the lines of an item in the game, from 1'),
    wynntilsNumber: whole('Its number in items shared from Wynntils. Missing when Wynntils has none').optional(),
  })
  .meta({ id: 'Bonus' })

export const AttackSpeed = z
  .object({
    id: text("Wynncraft's own key, as in the `attackSpeed` of gear"),
    hitsPerSecond: number('The average damage times this is `averageDps`'),
  })
  .meta({ id: 'AttackSpeed' })

const className = text('archer, assassin, mage, shaman or warrior')

export const Ability = z
  .object({
    id: text("Wynncraft's own key for the ability"),
    name: z.string(),
    class: className,
    archetype: text('The archetype it counts towards, an ID in archetypes.json').optional(),
    cost: whole('Ability points'),
    requires: z
      .object({
        abilities: describe(z.array(z.string()), 'IDs of abilities that must be unlocked'),
        archetype: z.object({ id: z.string(), amount: z.int() }).meta({ id: 'AbilityRequiresArchetype' }).optional(),
        combatLevel: z.int().optional(),
      })
      .meta({ id: 'AbilityRequires' }),
    links: describe(z.array(z.string()), 'IDs of the abilities it is joined to in the tree'),
    blocks: describe(z.array(z.string()), "IDs of abilities that can't be used together with it. A lock is always on both abilities"),
    page: z.int(),
    position: z
      .object({ x: z.int(), y: z.int() })
      .meta({ id: 'AbilityPosition', description: 'On its page: x 1 to 9, y 1 to 6' }),
    description: z.array(Text),
    icon,
  })
  .meta({ id: 'Ability', description: 'One ability in a class tree' })

export const Archetype = z
  .object({
    id: text("Wynncraft's own key for the archetype"),
    name: z.string(),
    class: className,
    description: z.array(Text),
    shortDescription: z.array(Text),
    icon,
  })
  .meta({ id: 'Archetype' })

export const Aspect = z
  .object({
    id: text("Wynncraft's own key for the aspect"),
    name: z.string(),
    class: className,
    rarity: z.string(),
    tiers: z.array(
      z
        .object({
          threshold: whole('How many of this aspect the tier needs'),
          description: z.array(Text),
        })
        .meta({ id: 'AspectTier' }),
    ),
    icon,
  })
  .meta({ id: 'Aspect' })

const placeId = (parts: string) =>
  text(`Made by us from ${parts}, as Wynncraft gives them. It stays the same when we correct one of them, and changes when Wynncraft does`)

export const Marker = z
  .object({
    id: placeId('the name, the icon and the place'),
    name: z.string(),
    icon: z.string(),
    x: z.number(),
    y: z.number(),
    z: z.number(),
  })
  .meta({ id: 'Marker', description: 'A place on the official map' })

export const GatheringNode = z
  .object({
    id: placeId('the resource, the type and the place'),
    resource: text(
      'Such as "COPPER". Wynncraft doesn\'t say whether a node is ore, a tree, a crop or fish. Most names make it clear, but two don\'t: ' +
        '"DERNIC" can be all four, and "MOLTEN" can be ore or fish',
    ),
    type: text('NODE, WALL or CORNER'),
    level: whole('The gathering level it needs'),
    x: z.number(),
    y: z.number(),
    z: z.number(),
    angle: z.number(),
  })
  .meta({ id: 'GatheringNode' })

export const Territory = z
  .object({
    id: text("The same as `name`, which is what Wynncraft's list of territories and other APIs use"),
    name: z.string(),
    area,
    neighbours: describe(z.array(z.string()), 'IDs of the territories it is joined to by a trading route'),
    resources: describe(
      z
        .array(
          z
            .object({
              type: text('EMERALD, ORE, WOOD, FISH or CROP'),
              perHour: number('Before any upgrade of the guild that holds it'),
            })
            .meta({ id: 'TerritoryResource' }),
        )
        .min(1),
      'What it makes',
    ),
  })
  .meta({ id: 'Territory', description: 'A territory that guilds fight for. Who holds it now is not here' })

const Requirement = z
  .object({ type: text('Such as "COMBAT_LEVEL" or "QUEST"'), value: z.union([z.string(), z.number()]) })
  .meta({ id: 'Requirement', description: 'Names of quests are written as in items/v1' })

const rewardName = text('The name to show. "Unknown reward" when Wynncraft only gives a code that we can\'t read')
const rewardCode = text(
  'What Wynncraft sends when it gives no name, such as "GROOT IngredientBag1". ' +
    'Two rewards can share a name and differ only here, such as the crafter bags of two raids',
).optional()

const activity = {
  id: text("Wynncraft's own key"),
  name: z.string(),
  lore: z.string().optional(),
  difficulty: z.string().optional(),
  level: z.int().optional(),
  length: z.string().optional(),
  requirements: z.array(Requirement),
}

export const WorldEvent = z
  .object({
    ...activity,
    level: whole(
      'The level of the event itself, which the game shows. The level that a player needs is the "COMBAT_LEVEL" in `requirements`, and is mostly lower',
    ).optional(),
    rewardsByLevel: describe(
      z.record(z.string(), z.array(z.string())),
      'Reward text, by the level from which it applies',
    ),
    locations: z.array(
      z
        .object({
          event: Place.optional(),
          spawn: Place.optional(),
          reward: Place.optional(),
          radius: z.number().optional(),
          spawnRadius: z.number().optional(),
        })
        .meta({ id: 'WorldEventLocation' }),
    ),
  })
  .meta({ id: 'WorldEvent' })

export const Camp = z
  .object({ ...activity, location: Place.optional() })
  .meta({ id: 'Camp', description: 'A lootrun camp. What it drops is in loot/v1' })

export const Raid = z
  .object({
    ...activity,
    location: describe(
      Place,
      "As Wynncraft gives it: inside the raid. Most entrances are in markers.json, with the raid's name. The one of Orphion's Nexus of Light isn't, because Wynncraft leaves it out",
    ).optional(),
  })
  .meta({ id: 'Raid', description: 'What it drops is in loot/v1' })

export const TimeTrial = z
  .object({
    ...activity,
    subtitle: z.string().optional(),
    region: z.string().optional(),
    location: Place.optional(),
    mounts: z.array(z.string()),
    timeLimit: number('Seconds').optional(),
    checkpoints: z.int(),
    medals: z.array(
      z
        .object({
          name: z.string(),
          requiredTime: number('Seconds').optional(),
          experience: z.number(),
          emeralds: WholeRange,
          chests: z.array(
            z
              .object({
                amount: WholeRange,
                items: z.array(
                  z
                    .object({
                      name: rewardName,
                      code: rewardCode,
                      type: z.string(),
                      tier: z.string().optional(),
                      amount: z.int(),
                    })
                    .meta({ id: 'TimeTrialMedalChestItem' }),
                ),
              })
              .meta({ id: 'TimeTrialMedalChest' }),
          ),
        })
        .meta({ id: 'TimeTrialMedal' }),
    ),
    dailyRewards: z
      .object({
        experience: z.number(),
        emeralds: WholeRange,
        traits: z.array(
          z.object({ trait: z.string(), limit: z.number().optional() }).meta({ id: 'TimeTrialDailyRewardsTrait' }),
        ),
      })
      .meta({ id: 'TimeTrialDailyRewards' }),
    rewards: describe(z.array(z.string()), 'Reward text from the Content Book'),
  })
  .meta({ id: 'TimeTrial' })

export const LootPool = z
  .object({
    id: text("Wynncraft's own key, the same as in camps.json and raids.json"),
    name: z.string(),
    type: text('CAMP or RAID'),
    rewards: describe(
      z.array(
        z
          .object({
            type: text('ITEM, TOME, ASPECT, INGREDIENT, WARD or CURRENCY'),
            name: rewardName,
            code: rewardCode,
            file: text('Where the reward is described, such as "items/gear"').optional(),
            id: text("Its ID in that file. Missing for things Wynncraft doesn't list, such as keys").optional(),
            tier: z.string().optional(),
            amount: z.int(),
            always: describe(z.boolean(), 'Given without any luck or choice'),
            shiny: z.boolean().optional(),
          })
          .meta({ id: 'Reward' }),
      ),
      'What a player at the highest level can get. Raids give lower levels something else',
    ),
  })
  .meta({
    id: 'LootPool',
    description:
      'What a lootrun camp or a raid gives now. The rewards rotate, so an old copy is wrong. `fetchedAt` in manifest.json says how old this one is',
  })

export const MountFood = z
  .object({
    id: text('An ID in items/materials.json'),
    traits: describe(
      z.record(z.string(), z.number()),
      'By trait, written as in the `dailyRewards` of map/time-trials.json. Horses and adasaurs show ALTITUDE as Jump Height',
    ),
  })
  .meta({ id: 'MountFood', description: 'What a material gives a mount that eats it' })

const wynntilsNumber = whole('Its number in items shared from Wynntils')

export const MountColour = z
  .object({
    id: text("Wynntils' own key. Wynncraft's API doesn't have the colours"),
    name: z.string(),
    wynntilsNumber,
    mounts: describe(
      z.array(z.object({ mount: text('horse, wyvern or adasaur'), type: text('primary or secondary') }).meta({ id: 'MountColourMount' })),
      'The mounts that can have it, and as which of their two colours',
    ),
  })
  .meta({ id: 'MountColour' })

export const ShinyStat = z
  .object({
    id: text("Wynntils' own key. Wynncraft's API doesn't have these"),
    label: text('As the game shows it'),
    wynntilsNumber,
  })
  .meta({ id: 'ShinyStat', description: 'Something that a shiny mythic can count, such as "Raids Won"' })

export const SeaskipperDestination = z
  .object({
    id: text('The same as `name`'),
    name: text('As on the boat pass'),
    level: whole("The combat level that Wynntils shows for it. We don't know whether the game asks for it"),
    area,
  })
  .meta({
    id: 'SeaskipperDestination',
    description: 'A place that the V.S.S. Seaskipper sails to. Its dock is the marker called "Seaskipper Fast Travel" inside `area`',
  })

export const ItemSources = z
  .object({
    file: text('The file that has the item, such as "items/gear"'),
    id: text('Its ID in that file'),
    sources: z.array(
      z.object({
        type: text('Such as "raid" or "merchant". The same words as `types` in `dropSource` of gear, and some more'),
        name: text('Of the place, enemy, quest or event. Missing when there is no single one').optional(),
      }).meta({ id: 'ItemSourcesSource' }),
    ),
  })
  .meta({ id: 'ItemSources', description: "An item that has no source in Wynncraft's API, with the places it comes from" })

export const LootrunTask = z
  .object({
    id: text('Made from its name and place. It changes when one of them does'),
    name: z.string(),
    camp: text('The ID of its lootrun camp in map/camps.json, which is also the one in loot/pools.json'),
    type: text('What to do there, such as "loot"'),
    location: Place,
  })
  .meta({ id: 'LootrunTask', description: 'A task that a lootrun can lead to' })

const current = text('The newest version, and the name of its folder')
const gameVersion = text('The newest game version Wynncraft had announced when this was fetched')
const license = text('The licence of the files. Its text is in /LICENSE.txt')
const datasetLicense = text('The SPDX name of the licence of the files. It is not MIT for every dataset. `notice` in manifest.json says who else gets credit')

export const Manifest = z
  .object({
    dataset: z.string(),
    current,
    gameVersion,
    fetchedAt: z.iso.datetime(),
    license: datasetLicense,
    notice: z.string(),
    files: z.array(
      z
        .object({
          path: text('Seen from this manifest'),
          size: whole('Bytes'),
          sha256: z.string(),
          rows: z.int().optional(),
          sources: describe(z.array(z.string()), 'The addresses it was made from').optional(),
        })
        .meta({ id: 'ManifestFile' }),
    ),
    versions: describe(z.array(z.string()), 'Every version still served, oldest first'),
  })
  .meta({ id: 'Manifest' })
export type Manifest = z.infer<typeof Manifest>

export const Index = z
  .object({
    notice: z.string(),
    datasets: z.array(
      z
        .object({
          dataset: z.string(),
          version: text('The form of the data, such as "v1"'),
          manifest: text('Where its manifest is, seen from this index'),
          current,
          gameVersion,
          license: datasetLicense,
          fetchedAt: describe(z.iso.datetime(), 'When the newest version was fetched'),
          checkedAt: describe(
            z.iso.datetime(),
            'When its source was last seen to give this same data. An old time means that updates have stopped or wait for a person',
          ),
        })
        .meta({ id: 'IndexDataset' }),
    ),
    months: z
      .object({
        list: text('Where the list of all months is, seen from this index'),
        newest: text('The newest month, such as "2026-12". Missing before there is one').optional(),
        license,
      })
      .meta({ id: 'IndexMonths', description: 'The history of each finished month' })
      .optional(),
  })
  .meta({ id: 'Index', description: 'Every dataset that is published here' })
export type Index = z.infer<typeof Index>

const side = z.unknown().optional()
const ChangedField = z.object({ from: side, to: side }).meta({ id: 'ChangedField' })
const filled = (description: string) => describe(z.string().regex(/\S/), description)
/** Setting one of these would change every row, or the scripts themselves. */
const NOT_FIELDS = ['__proto__', 'constructor', 'prototype']
export const Correction = z
  .object({
    file: text('The dataset and the file, such as "items/gear"'),
    id: text('The ID of the row'),
    field: describe(
      z.string().refine((field) => !field.split('.').some((key) => NOT_FIELDS.includes(key)), 'This is not a field of a row'),
      'Written as in changelog.json, such as "links" or "identifications.rawHealth"',
    ),
    wynncraft: describe(side, "Wynncraft's value, in the form of our files. Missing when it has none"),
    ours: describe(side, 'The value in our file. Missing when we leave it out'),
    reason: filled('Why we changed it'),
    proof: filled('How we know, with links. It says so when nobody has looked in the game'),
  })
  .meta({
    id: 'Correction',
    description:
      "A single mistake in Wynncraft's data that is right in our files. When the field is a list, `wynncraft` and `ours` are one entry of it, unless they are lists themselves",
  })
export type Correction = z.infer<typeof Correction>

export const Changelog = z
  .object({
    from: describe(z.string().nullable(), 'The version before this one, or null for the first'),
    to: z.string(),
    fetchedAt: describe(z.iso.datetime(), 'When this version was fetched'),
    checkedAt: describe(z.iso.datetime(), 'When the source was last seen to still give the version before').optional(),
    corrections: describe(z.array(Correction), 'Those of corrections.json that this version has').optional(),
    files: describe(
      z.record(
        z.string(),
        z
          .object({
            added: z.array(z.string()),
            removed: z.array(z.string()),
            changed: describe(
              z.record(z.string(), z.record(z.string(), ChangedField)),
              'By ID, then by field. A missing "from" or "to" means the field was not there',
            ),
          })
          .meta({ id: 'ChangelogFile' }),
      ),
      'By file. Files that stayed the same are left out',
    ),
  })
  .meta({ id: 'Changelog' })
export type Changelog = z.infer<typeof Changelog>

const HistoryChange = z
  .object({
    what: z.enum(['added', 'removed', 'changed']),
    after: describe(z.iso.datetime(), 'When we last know that it was still as before. It happened between this time and `seenAt`'),
    seenAt: describe(z.iso.datetime(), 'When we first saw it like this'),
    gameVersion: text(
      'The newest version in the Wynncraft news at `seenAt`. Missing before October 2025, because the news goes back no further',
    ).optional(),
    fields: describe(
      z.record(z.string(), ChangedField),
      'By path in the row, as in changelog.json. A missing "from" or "to" means the field was not there. Only for "changed"',
    ).optional(),
  })
  .meta({ id: 'HistoryChange' })
export type HistoryChange = z.infer<typeof HistoryChange>

const ItemHistory = z
  .object({
    file: text('The file that has or had the item, such as "gear" for gear.json'),
    id: text('The same ID as in that file. Before Wynn 2.0 it is the name, because items had no ID then'),
    name: text('The name it is shown with now, or was when it went'),
    firstSeenAt: describe(
      z.iso.datetime(),
      'The time of the first copy with this item, when we can\'t tell if it was added then. An older copy had another item with the same shown name, and could only hold one of them',
    ).optional(),
    changes: describe(z.array(HistoryChange), 'The oldest first. Empty for an item that is only here because of `firstSeenAt`'),
  })
  .meta({ id: 'ItemHistory' })
export type ItemHistory = z.infer<typeof ItemHistory>

const LeftOut = z
  .object({
    files: z.array(z.string()),
    fields: describe(z.array(z.string()), 'Paths in the row, with everything below them. * stands for any key'),
    from: describe(z.iso.datetime(), 'Changes seen from this time on are left out. Missing for: from the start').optional(),
    until: describe(z.iso.datetime(), 'The last time that this counts for. Missing for: until today').optional(),
    reason: z.string(),
  })
  .meta({ id: 'LeftOut' })
export type LeftOut = z.infer<typeof LeftOut>

export const History = z
  .object({
    notice: z.string(),
    recorded: describe(
      z.array(
        z.object({
          files: z.array(z.string()),
          from: describe(z.iso.datetime(), 'The first copy. What an item was like before is unknown'),
          until: describe(z.iso.datetime(), 'The last copy. Missing for the one that goes on').optional(),
          source: z.string(),
        }).meta({ id: 'HistoryRecorded' }),
      ),
      'The times that we have copies of, and where they are from',
    ),
    leftOut: describe(z.array(LeftOut), "What isn't listed, although it differs between two copies, with the reason"),
    items: describe(z.array(ItemHistory), 'Every item that was added, removed or changed, or that has `firstSeenAt`. One that is not here stayed the same, except for what `leftOut` names'),
  })
  .meta({ id: 'History' })
export type History = z.infer<typeof History>

const time = (description: string) => describe(z.iso.datetime(), description)
/** Written by our live API and passed on as it is. Old months never change, so a new field has to be optional. */
export const Month = z
  .object({
    month: describe(z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/), 'Such as "2026-12"'),
    revision: describe(
      z.int().refine((revision) => revision > 0 && revision < 1000),
      'Goes up when the files are made again to correct something',
    ),
    change: describe(z.string().nullable(), 'What was wrong in the revision before, and is different now. Null for the first'),
    madeAt: z.iso.datetime(),
    startedAt: time('When the files start: with the month, or in the first month when we started recording'),
    endedAt: time('When the month ended'),
    whole: describe(z.boolean(), 'True when nothing of the month is missing. If it is false, `notRecorded` says how much is'),
    notRecorded: describe(
      z
        .object({
          territoryMinutes: whole('Minutes in which we may have missed captures'),
          guildDays: whole('Days without guild totals'),
          raidRankings: whole('Rankings of a single raid that we have no numbers of. There are five a day'),
          worldMinutes: whole("Minutes in which we didn't count the players"),
        })
        .meta({ id: 'MonthNotRecorded' }),
      'What is missing, counted from the first of the month',
    ),
    license,
    notice: z.string(),
    files: z.array(
      z
        .object({
          path: text('Where to get it, after the address'),
          size: whole('Bytes'),
          sha256: text('Of the file as you download it, before you unpack it'),
          rows: whole('Without the line that names the columns'),
        })
        .meta({ id: 'MonthFile' }),
    ),
  })
  .meta({ id: 'Month' })
export type Month = z.infer<typeof Month>

export const MonthList = z
  .object({
    data: describe(z.array(Month), 'The newest revision of each month, newest first'),
    replaced: describe(z.array(Month), 'Older revisions. Their files stay at their address'),
  })
  .meta({ id: 'MonthList', description: 'Every finished month that is published here' })
export type MonthList = z.infer<typeof MonthList>
