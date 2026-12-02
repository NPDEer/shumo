import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

/**
 * Finds the file an Obsidian [[wikilink]] or ![[embed]] names. Obsidian looks
 * a name up anywhere in the vault, so `![[fig.png]]` in notes/a.md finds
 * notes/figs/fig.png. 数墨 has no vault setting, so the vault is the nearest
 * folder above the note that holds .obsidian, else the nearest git checkout,
 * else the note's own folder.
 */

/** Files indexed per vault at most; deeper trees fall back to direct paths. */
const INDEX_LIMIT = 20000
const INDEX_TTL_MS = 3000
const SKIPPED_DIRS = new Set(['node_modules', '__pycache__'])

type VaultIndex = { builtAt: number; files: string[] }
const indexes = new Map<string, VaultIndex>()

/** Names to try for a target: a name without an extension is a note. */
export function wikiCandidates(target: string): string[] {
  const clean = target.trim().replace(/\\/g, '/').replace(/^\/+/, '')
  if (!clean) return []
  const hasExtension = /\.[A-Za-z0-9]{1,6}$/.test(clean)
  if (!hasExtension) return [`${clean}.md`]
  return /\.(md|markdown|mdown|mkd)$/i.test(clean) ? [clean] : [clean, `${clean}.md`]
}

function isDir(dir: string): boolean {
  try {
    return fs.statSync(dir).isDirectory()
  } catch {
    return false
  }
}

function isFile(file: string): boolean {
  try {
    return fs.statSync(file).isFile()
  } catch {
    return false
  }
}

/** The folder whose files a wikilink in noteDir can reach. */
export function vaultRoot(noteDir: string): string {
  const home = os.homedir()
  let gitRoot = ''
  let dir = path.resolve(noteDir)
  for (;;) {
    if (isDir(path.join(dir, '.obsidian'))) return dir
    if (!gitRoot && fs.existsSync(path.join(dir, '.git'))) gitRoot = dir
    const parent = path.dirname(dir)
    // Never treat the home folder or the disk as one vault.
    if (parent === dir || dir === home || parent === home) break
    dir = parent
  }
  return gitRoot || path.resolve(noteDir)
}

function buildIndex(root: string): string[] {
  const files: string[] = []
  const queue = [root]
  while (queue.length && files.length < INDEX_LIMIT) {
    const dir = queue.shift() as string
    let entries: fs.Dirent[]
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true })
    } catch {
      continue
    }
    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) {
        if (!SKIPPED_DIRS.has(entry.name)) queue.push(full)
      } else if (entry.isFile()) {
        files.push(full)
        if (files.length >= INDEX_LIMIT) break
      }
    }
  }
  return files
}

function vaultFiles(root: string): string[] {
  const cached = indexes.get(root)
  if (cached && Date.now() - cached.builtAt < INDEX_TTL_MS) return cached.files
  const files = buildIndex(root)
  indexes.set(root, { builtAt: Date.now(), files })
  return files
}

function slashed(file: string): string {
  return file.split(path.sep).join('/')
}

/** Distance in folders between the note's folder and a candidate file. */
function distance(noteDir: string, file: string): number {
  const relative = path.relative(noteDir, path.dirname(file))
  if (!relative) return 0
  return relative.split(path.sep).length + (relative.startsWith('..') ? 100 : 0)
}

/**
 * Absolute path for each target, or null when nothing matches. A path next
 * to the note wins; otherwise the vault file whose path ends with the name
 * (ignoring case, as Obsidian does) and that is closest to the note.
 */
export function resolveWikiTargets(fromFile: string, targets: readonly string[]): (string | null)[] {
  const noteDir = path.dirname(fromFile)
  let files: string[] | null = null
  return targets.map((target) => {
    const candidates = wikiCandidates(target)
    for (const name of candidates) {
      const direct = path.resolve(noteDir, name)
      if (isFile(direct)) return direct
    }
    files ??= vaultFiles(vaultRoot(noteDir))
    for (const name of candidates) {
      const wanted = `/${name.toLowerCase()}`
      const matches = files.filter((file) => `/${slashed(file).toLowerCase()}`.endsWith(wanted))
      if (!matches.length) continue
      matches.sort((a, b) => distance(noteDir, a) - distance(noteDir, b) || a.length - b.length)
      return matches[0] ?? null
    }
    return null
  })
}
