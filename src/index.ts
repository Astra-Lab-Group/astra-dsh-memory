/**
 * Memory plugin for Astra Harness: the model's own durable notes as two plain
 * markdown layers, always injected inside a hard character budget, written only
 * through the `memory` tool (or the user's editor).
 *
 * The design contract is this package's docs/design (English and Chinese). The
 * external-provider shape is frozen there but not implemented here: this
 * package ships the built-in layer only.
 *
 * @module astra-dsh-memory
 */

import { resolveConfig, type Config } from './config.ts'
import { MemoryFiles } from './files.ts'
import { renderBlock } from './render.ts'
import { memoryTool } from './tool.ts'

export type { Config } from './config.ts'

/** Plugin name, as mounted by the profile. */
export const name = '@astra-lab-group/astra-dsh-memory'

/** Services the plugin consumes; a profile without them never reaches apply(). */
export const inject = ['systemPrompt', 'tools']

/** The structural slice of the harness context this plugin uses. */
export interface MemoryContext {
  systemPrompt: {
    section(section: {
      name: string
      order: number
      text: string | (() => string)
      interpolate?: boolean
    }): () => void
  }
  tools: {
    register(definition: unknown, options?: { when?: unknown }): () => void
  }
  effect(callback: () => () => void, label?: string): void
}

/** Order 700 keeps memory between the policy slots (600) and the tool slots (800). */
export const MEMORY_SECTION_ORDER = 700

/**
 * Mount the memory layers: the prompt section and the `memory` tool.
 * @param ctx - harness context (system prompt and tool registry are injected).
 * @param config - layer toggles, budgets and the (future) provider selector.
 */
export function apply(ctx: MemoryContext, config: Config = {}): void {
  const resolved = resolveConfig(config)
  const files = new MemoryFiles(resolved)

  ctx.systemPrompt.section({
    name: 'memory',
    order: MEMORY_SECTION_ORDER,
    text: () => renderBlock(files.readAllSync(), resolved),
  })

  ctx.tools.register(memoryTool(files, resolved))
}
