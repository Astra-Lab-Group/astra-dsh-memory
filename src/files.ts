/**
 * The two memory files: reading, entry parsing, serialized atomic writes.
 *
 * The files are the source of truth. Everything here is deliberately boring:
 * read synchronously for rendering (4 KB), write through one queue per file,
 * land via tmp+rename so a crash never leaves half an entry.
 */

import { mkdir, rename, writeFile } from 'node:fs/promises'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

import type { ResolvedConfig } from './config.ts'

/** Which layer a call addresses. */
export type Layer = 'memory' | 'user'

/** Raw contents of both layers. */
export interface Layers {
  memory: string
  user: string
}

const FILE_NAMES: Record<Layer, string> = { memory: 'MEMORY.md', user: 'USER.md' }

/** A line containing only "§" separates entries (Hermes-compatible). */
const SEPARATOR = /^\s*§\s*$/m

/** Split file content into trimmed, non-empty entries. */
export function splitEntries(content: string): string[] {
  return content
    .split(SEPARATOR)
    .map(entry => entry.trim())
    .filter(entry => entry.length > 0)
}

/** Join entries back into file content (single blank line around §). */
export function joinEntries(entries: readonly string[]): string {
  return entries.length === 0 ? '' : entries.join('\n\n§\n\n') + '\n'
}

/** Locate one entry index by exact unique match, or throw a model-readable error. */
export function findEntry(entries: readonly string[], needle: string): number {
  const target = needle.trim()
  if (target.length === 0) throw new Error('old_text must not be empty')
  const hits = entries.reduce<number[]>((acc, entry, index) => {
    if (entry.includes(target)) acc.push(index)
    return acc
  }, [])
  if (hits.length === 0) throw new Error('old_text was not found in this layer')
  if (hits.length > 1) throw new Error('old_text is ambiguous: it matches more than one entry; include more context')
  const [first] = hits
  // The empty case threw above; this keeps the index access checked.
  if (first === undefined) throw new Error('old_text was not found in this layer')
  return first
}

/** File-backed memory store with per-layer write serialization. */
export class MemoryFiles {
  private readonly queues = new Map<Layer, Promise<unknown>>()

  constructor(private readonly resolved: ResolvedConfig) {}

  /** Absolute path of a layer's file. */
  path(layer: Layer): string {
    return join(this.resolved.root, FILE_NAMES[layer])
  }

  /** Read one layer, treating a missing file as empty. */
  readSync(layer: Layer): string {
    try {
      return readFileSync(this.path(layer), 'utf8')
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code
      if (code === 'ENOENT') return ''
      console.warn(`astra-dsh-memory: cannot read ${this.path(layer)}: ${String(error)}`)
      return ''
    }
  }

  /** Read both layers. */
  readAllSync(): Layers {
    return { memory: this.readSync('memory'), user: this.readSync('user') }
  }

  /**
   * Apply a mutation to one layer under its write queue.
   * @returns the layer's new content.
   */
  async mutate(layer: Layer, change: (entries: string[], raw: string) => string[]): Promise<string> {
    const previous = this.queues.get(layer) ?? Promise.resolve()
    const next = previous.then(async () => {
      const raw = this.readSync(layer)
      const entries = change(splitEntries(raw), raw)
      const content = joinEntries(entries)
      await this.write(layer, content)
      return content
    })
    this.queues.set(layer, next.catch(() => undefined))
    return next
  }

  /** Atomic write: tmp file in the same directory, then rename. */
  private async write(layer: Layer, content: string): Promise<void> {
    const target = this.path(layer)
    await mkdir(dirname(target), { recursive: true })
    const tmp = `${target}.${process.pid}.${Date.now()}.tmp`
    await writeFile(tmp, content, { encoding: 'utf8', mode: 0o644 })
    await rename(tmp, target)
  }
}
