/**
 * The prompt block. Rendered per assembly from the files on disk; empty layers
 * contribute nothing, and an over-budget layer is shown as-is with the overflow
 * visible (never truncated).
 */

import { charCount, type ResolvedConfig } from './config.ts'
import { splitEntries, type Layers } from './files.ts'

const CONSOLIDATE =
  'This layer is full. Replace or remove stale entries (memory action=replace/remove) before adding more.'

function layerBlock(label: string, content: string, maxChars: number): string {
  const used = charCount(content)
  const usage = `usage: ${used}/${maxChars} chars`
  const overflow = used > maxChars ? ` OVER BUDGET — ${CONSOLIDATE}` : ''
  return `${label} (${usage}):\n${content.trim()}${overflow ? `\n\n${overflow}` : ''}`
}

/**
 * Render the whole memory section.
 * @param layers - raw file contents.
 * @param resolved - layer switches and budgets.
 * @returns the section text, or '' when nothing should be injected.
 */
export function renderBlock(layers: Layers, resolved: ResolvedConfig): string {
  const parts: string[] = []

  if (resolved.memory.enabled) {
    const entries = splitEntries(layers.memory)
    if (entries.length > 0 || charCount(layers.memory) > 0) {
      parts.push(layerBlock('What you have chosen to remember', layers.memory, resolved.memory.maxChars))
    }
  }

  if (resolved.user.enabled) {
    const entries = splitEntries(layers.user)
    if (entries.length > 0 || charCount(layers.user) > 0) {
      parts.push(layerBlock('Who the user is', layers.user, resolved.user.maxChars))
    }
  }

  if (parts.length === 0) return ''
  return `<memory>\n${parts.join('\n\n')}\n</memory>`
}
