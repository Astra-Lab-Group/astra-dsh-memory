/**
 * Configuration and defaults for the memory layers.
 *
 * Characters are counted as code points, not bytes: a Chinese entry costs one
 * unit per character, matching how the budget reads to the model.
 */

import { homedir } from 'node:os'
import { join } from 'node:path'

/** One layer's switch and budget. */
export interface LayerConfig {
  enabled?: boolean
  maxChars?: number
}

/** Plugin config as written in a profile. */
export interface Config {
  /** `builtin` today; the selector reserves a future external provider. */
  provider?: string
  memory?: LayerConfig
  user?: LayerConfig
}

/** A layer after defaults applied. */
export interface ResolvedLayer {
  enabled: boolean
  maxChars: number
}

/** Fully resolved configuration, immutable for the plugin's lifetime. */
export interface ResolvedConfig {
  provider: string
  memory: ResolvedLayer
  user: ResolvedLayer
  /** Directory holding MEMORY.md and USER.md. */
  root: string
}

/** Hermes-compatible defaults; the design contract fixes these numbers. */
export const DEFAULT_MEMORY_CHARS = 4096
export const DEFAULT_USER_CHARS = 2048

/** Resolve config against the environment (DSH_HOME defaults to ~/.dsh). */
export function resolveConfig(config: Config = {}, env: NodeJS.ProcessEnv = process.env): ResolvedConfig {
  const home = env.DSH_HOME && env.DSH_HOME.length > 0 ? env.DSH_HOME : join(homedir(), '.dsh')
  const layer = (value: LayerConfig | undefined, fallback: number): ResolvedLayer => ({
    enabled: value?.enabled ?? true,
    maxChars: value?.maxChars && value.maxChars > 0 ? value.maxChars : fallback,
  })
  return {
    provider: config.provider ?? 'builtin',
    memory: layer(config.memory, DEFAULT_MEMORY_CHARS),
    user: layer(config.user, DEFAULT_USER_CHARS),
    root: join(home, 'memories'),
  }
}

/** Count code points (the budget unit). */
export function charCount(text: string): number {
  return [...text].length
}
