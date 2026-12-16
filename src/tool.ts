/**
 * The `memory` tool: add / replace / remove over one layer, with the budget
 * enforced by refusal. The definition shape follows the harness contract
 * (`tools.register` requires an `output` with schema and render).
 */

import { charCount, type ResolvedConfig } from './config.ts'
import { findEntry, type Layer, type MemoryFiles } from './files.ts'

/** Arguments as the model sends them. */
export interface MemoryArguments {
  action: 'add' | 'replace' | 'remove'
  target: Layer
  content?: string
  old_text?: string
}

/** What the tool reports back. */
export interface MemoryResult {
  action: MemoryArguments['action']
  target: Layer
  usage: number
  maxChars: number
  message: string
}

const PARAMETERS = {
  type: 'object',
  properties: {
    action: {
      type: 'string',
      enum: ['add', 'replace', 'remove'],
      description: 'add appends an entry; replace swaps the unique old_text for content; remove deletes the unique old_text.',
    },
    target: {
      type: 'string',
      enum: ['memory', 'user'],
      description: 'memory = the agent\'s own notes; user = who the user is.',
    },
    content: { type: 'string', description: 'add: the entry to append; replace: the replacement text.' },
    old_text: { type: 'string', description: 'replace/remove: text that must match exactly one entry.' },
  },
  required: ['action', 'target'],
} as const

const OUTPUT_SCHEMA = {
  type: 'object',
  properties: {
    action: { type: 'string' },
    target: { type: 'string' },
    usage: { type: 'integer' },
    maxChars: { type: 'integer' },
    message: { type: 'string' },
  },
  required: ['action', 'target', 'usage', 'maxChars', 'message'],
} as const

/**
 * Build the tool definition bound to one set of files.
 * @param files - the memory store.
 * @param resolved - configuration (switches and budgets).
 */
export function memoryTool(files: MemoryFiles, resolved: ResolvedConfig): unknown {
  return {
    name: 'memory',
    description:
      'Save or edit a durable memory note. Two layers: "memory" (your own notes: conventions, lessons, durable facts) and "user" (who the user is: role, preferences, standing constraints). '
      + 'Each layer is always injected into your system prompt inside a hard character budget; when it is full, replace or remove stale entries rather than skipping the save. '
      + 'Never store credentials, tokens or secret paths here.',
    parameters: PARAMETERS,
    timeoutMs: 10_000,
    output: {
      schema: OUTPUT_SCHEMA,
      // The harness contract: render(arguments, value) returns ContentBlock[].
      render: (_args: MemoryArguments, result: MemoryResult) => [
        { type: 'text', text: `${result.action} → ${result.target}: ${result.message} (${result.usage}/${result.maxChars} chars)` },
      ],
    },
    async execute(
      args: MemoryArguments,
      whenCtx?: { onMemoryWrite?: (action: string, target: string, content: string) => void },
    ): Promise<MemoryResult> {
      const { action, target } = args
      const layer = resolved[target]
      if (!layer?.enabled) {
        throw new Error(`the ${target} layer is disabled in this profile`)
      }
      if (!['add', 'replace', 'remove'].includes(action)) {
        throw new Error(`unknown action "${String(action)}"`)
      }

      switch (action) {
        case 'add': {
          const entry = (args.content ?? '').trim()
          if (entry.length === 0) throw new Error('content must not be empty for add')
          const content = await files.mutate(target, (entries) => {
            const next = [...entries, entry]
            const candidate = next.join('\n\n§\n\n') + '\n'
            if (charCount(candidate) > layer.maxChars) {
              throw new Error(
                `the ${target} layer would exceed its budget (${charCount(candidate)} > ${layer.maxChars} chars). `
                + 'Replace or remove stale entries first; do not skip the save.',
              )
            }
            return next
          })
          whenCtx?.onMemoryWrite?.(action, target, entry)
          return { action, target, usage: charCount(content), maxChars: layer.maxChars, message: 'entry added' }
        }
        case 'replace': {
          const needle = (args.old_text ?? '').trim()
          const replacement = (args.content ?? '').trim()
          if (needle.length === 0) throw new Error('old_text must not be empty for replace')
          if (replacement.length === 0) throw new Error('content must not be empty for replace')
          const content = await files.mutate(target, (entries) => {
            const index = findEntry(entries, needle)
            const next = [...entries]
            next[index] = replacement
            const candidate = next.join('\n\n§\n\n') + '\n'
            if (charCount(candidate) > layer.maxChars) {
              throw new Error(
                `the replacement would exceed the ${target} budget (${charCount(candidate)} > ${layer.maxChars} chars). `
                + 'Shorten it or remove another entry.',
              )
            }
            return next
          })
          whenCtx?.onMemoryWrite?.(action, target, replacement)
          return { action, target, usage: charCount(content), maxChars: layer.maxChars, message: 'entry replaced' }
        }
        case 'remove': {
          const needle = (args.old_text ?? '').trim()
          if (needle.length === 0) throw new Error('old_text must not be empty for remove')
          const content = await files.mutate(target, (entries) => {
            const index = findEntry(entries, needle)
            return entries.filter((_, i) => i !== index)
          })
          whenCtx?.onMemoryWrite?.(action, target, needle)
          return { action, target, usage: charCount(content), maxChars: layer.maxChars, message: 'entry removed' }
        }
        default:
          throw new Error(`unknown action "${String(action)}"`)
      }
    },
  }
}
