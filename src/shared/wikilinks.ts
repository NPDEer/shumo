import { isImageFile } from './pathutil'

/**
 * Obsidian wikilinks: [[note]], [[note#heading]], [[note|text]], [[#heading]]
 * and embeds: ![[fig.png]], ![[fig.png|300]], ![[fig.png|300x200]],
 * ![[fig.png|alt text]].
 */
export type WikiLink = {
  embed: boolean
  /** File name or path as written, without #heading; empty for [[#heading]]. */
  target: string
  heading: string
  /** Text shown for a link, or alt text for an image. */
  label: string
  width?: number
  height?: number
}

/** Parses the text between [[ and ]]. Returns null for empty links. */
export function parseWiki(inner: string, embed: boolean): WikiLink | null {
  const bar = inner.indexOf('|')
  const left = (bar < 0 ? inner : inner.slice(0, bar)).trim()
  const right = bar < 0 ? '' : inner.slice(bar + 1).trim()
  const hash = left.indexOf('#')
  const target = (hash < 0 ? left : left.slice(0, hash)).trim()
  const heading = hash < 0 ? '' : left.slice(hash + 1).trim()
  if (!target && !heading) return null
  const link: WikiLink = { embed, target, heading, label: '' }
  const size = embed ? /^(\d{1,5})(?:x(\d{1,5}))?$/.exec(right) : null
  if (size) {
    link.width = Number(size[1])
    if (size[2]) link.height = Number(size[2])
  }
  const alias = size ? '' : right
  if (alias) link.label = alias
  else if (!target) link.label = heading
  else link.label = heading ? `${target} › ${heading}` : target
  return link
}

/** True when an embed shows an image rather than a link to the file. */
export function isImageEmbed(link: WikiLink): boolean {
  return link.embed && isImageFile(link.target)
}

/** Href recorded on a wikilink so link menus can tell notes from other files. */
export function wikiHref(target: string): string {
  return /\.[A-Za-z0-9]{1,6}$/.test(target) ? target : `${target}.md`
}

/** Position just past the closing ]] of a wikilink that opens at src[start], or -1. */
export function wikiEnd(src: string, start: number): number {
  const open = src.startsWith('![[', start) ? start + 3 : src.startsWith('[[', start) ? start + 2 : -1
  if (open < 0) return -1
  const close = src.indexOf(']]', open)
  if (close <= open) return -1
  const inner = src.slice(open, close)
  if (inner.includes('\n') || inner.includes('[[')) return -1
  return close + 2
}
