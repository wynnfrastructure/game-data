import { isDeepStrictEqual } from 'node:util'

export type Style = {
  color?: string
  bold?: boolean
  italic?: boolean
  underline?: boolean
  strikethrough?: boolean
  font?: string
}
export type Text = Style & { text: string }

const TAG = /(<span[^>]*>|<\/span>|<\/?br\s*\/?>)/
const NORMAL_FONT = 'ascii'

/** Colour codes are in small letters, so the F in "§Fool Eater" belongs to the name. */
export const withoutColours = (text: string) => text.replaceAll(/§(#[0-9a-f]{8}|[0-9a-fk-or])?/g, '')

/** Wynncraft leaves a few of the game's own tags in: two that show nothing, and banners around a text. */
const withoutGameTags = (line: string) =>
  withoutColours(line).replace(/<empty>|<sw:#[0-9a-f]+>/gi, '').replace(/<banner:\w+:\w+:([^<>]*)>/g, '$1')

function restyle(parent: Style, tag: string): Style {
  const style = { ...parent }
  const color = /[^-]color:\s*(#[0-9a-f]{6})/i.exec(tag)?.[1]
  const weight = /font-weight:\s*(\w+)/.exec(tag)?.[1]
  const font = /class=['"][^'"]*font-([\w-]+)/.exec(tag)?.[1]
  if (color) style.color = color.toLowerCase()
  if (weight === 'normal') delete style.bold
  else if (weight) style.bold = true
  if (/font-style:\s*italic/.test(tag)) style.italic = true
  if (/text-decoration:[^;'"]*underline/.test(tag)) style.underline = true
  if (/text-decoration:[^;'"]*line-through/.test(tag)) style.strikethrough = true
  if (font === NORMAL_FONT) delete style.font
  else if (font) style.font = font
  return style
}

/** Turns Wynncraft's markup into pieces of text that each have one style. */
export function parseText(markup: string | string[]): Text[] {
  const pieces: Text[] = []
  const add = (text: string, style: Style) => {
    const last = pieces.at(-1)
    if (last && isDeepStrictEqual({ ...last, text: '' }, { ...style, text: '' })) last.text += text
    else if (text) pieces.push({ text, ...style })
  }
  const newLine = () => {
    const last = pieces.at(-1)
    if (last) last.text += '\n'
  }

  for (const [index, line] of [markup].flat().entries()) {
    if (index > 0) newLine()
    if (line === '</br>') continue
    const styles: Style[] = [{}]
    for (const part of withoutGameTags(line).split(TAG)) {
      const current = styles.at(-1) ?? {}
      if (part.startsWith('<span')) styles.push(restyle(current, part))
      else if (part === '</span>') styles.pop()
      else if (/^<\/?br/.test(part)) newLine()
      else add(part, current)
    }
  }
  return pieces
}

export const plainText = (markup: string | string[]) =>
  parseText(markup)
    .map((piece) => piece.text)
    .join('')
