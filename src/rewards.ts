const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI']
const CRAFTER_BAGS = ['Varied', 'Packed', 'Stuffed']

const capital = (word: string) => word.charAt(0).toUpperCase() + word.slice(1)
const words = (code: string) => capital(code).replaceAll(/(?<=[a-z])(?=[A-Z])/g, ' ')
const numbered = (name: string, tier?: string) => (tier ? `${name} ${ROMAN[Number(tier) - 1]}` : name)

/** Codes that Wynncraft sends for things its lists of items don't have, and the names that the game shows. */
const CODES: [RegExp, (what: string, tier?: string) => string][] = [
  [/^(AIR|EARTH|FIRE|THUNDER|WATER) ([1-6])$/, (element, tier) => numbered(`${capital(element.toLowerCase())} Powder`, tier)],
  [/^CORKIAN ([A-Z]+)(?: ([1-6]))?$/, (augment, tier) => numbered(`Corkian ${capital(augment.toLowerCase())}`, tier)],
  [/^MOUNT_FOOD ([a-zA-Z]+)([1-6])?$/, (food, tier) => numbered(words(food), tier)],
  [/^VOID ([a-zA-Z]+)$/, words],
  [/^[A-Z]+ IngredientBag([1-3])$/, (size) => `${CRAFTER_BAGS[Number(size) - 1]} Crafter Bag`],
  [/^FRUMA RiftModeTrinket$/, () => 'Frightful Fragment'],
]
const LOOKS_LIKE_A_CODE = /^[A-Z_]{2,}\b|^[a-z]|[a-z][A-Z]|_|[a-z]\d$/

export const UNREADABLE = 'Unknown reward'

/** Colour codes are in small letters, so the F in "§Fool Eater" belongs to the name. */
export const withoutColours = (name: string) => name.replaceAll(/§(#[0-9a-f]{8}|[0-9a-fk-or])?/g, '')

/** The name to show for a reward, and Wynncraft's code when it sent one. With a tier it is always a name. */
export function readReward(sent: string, tier?: string | null): { name: string; code?: string } {
  const plain = withoutColours(sent)
  if (tier) return { name: plain }
  for (const [pattern, nameOf] of CODES) {
    const match = pattern.exec(plain)
    if (match) return { name: nameOf(match[1] ?? '', match[2]), code: plain }
  }
  return LOOKS_LIKE_A_CODE.test(plain) ? { name: UNREADABLE, code: plain } : { name: plain }
}
