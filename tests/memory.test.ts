import { mkdtempSync, mkdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

import { resolveConfig } from '../src/config.ts'
import { MemoryFiles } from '../src/files.ts'
import { renderBlock } from '../src/render.ts'
import { memoryTool, type MemoryArguments, type MemoryResult } from '../src/tool.ts'

const roots: string[] = []

function setup(overrides: Parameters<typeof resolveConfig>[0] = {}) {
  const root = mkdtempSync(join(tmpdir(), 'dsh-memory-'))
  roots.push(root)
  mkdirSync(join(root, 'memories'), { recursive: true })
  const resolved = resolveConfig(overrides, { DSH_HOME: root })
  const files = new MemoryFiles(resolved)
  const tool = memoryTool(files, resolved) as {
    execute(args: MemoryArguments, ctx?: { onMemoryWrite?: (action: string, target: string, content: string) => void }): Promise<MemoryResult>
  }
  return { resolved, files, tool, root }
}

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

describe('renderBlock', () => {
  it('renders nothing when both layers are empty', () => {
    const { resolved } = setup()
    expect(renderBlock({ memory: '', user: '' }, resolved)).toBe('')
  })

  it('renders both layers with usage counters', () => {
    const { resolved } = setup()
    const text = renderBlock({ memory: 'remember this\n', user: 'the user likes tea\n' }, resolved)
    expect(text).toContain('<memory>')
    expect(text).toContain('What you have chosen to remember (usage: 14/4096 chars):')
    expect(text).toContain('Who the user is (usage: 19/2048 chars):')
    expect(text).toContain('remember this')
  })

  it('omits a disabled layer entirely', () => {
    const { resolved } = setup({ user: { enabled: false } })
    const text = renderBlock({ memory: 'keep\n', user: 'drop\n' }, resolved)
    expect(text).toContain('keep')
    expect(text).not.toContain('drop')
    expect(text).not.toContain('Who the user is')
  })

  it('never truncates an over-budget layer and says so', () => {
    const { resolved } = setup({ memory: { maxChars: 10 } })
    const text = renderBlock({ memory: 'this entry is far too long\n', user: '' }, resolved)
    expect(text).toContain('this entry is far too long')
    expect(text).toContain('OVER BUDGET')
    expect(text).toContain('memory action=replace/remove')
  })
})

describe('memory tool', () => {
  it('adds an entry and reports usage', async () => {
    const { tool, files } = setup()
    const result = await tool.execute({ action: 'add', target: 'memory', content: 'first fact' })
    expect(result.usage).toBeGreaterThan(0)
    expect(files.readSync('memory')).toContain('first fact')
  })

  it('refuses an addition that would exceed the budget', async () => {
    const { tool } = setup({ memory: { maxChars: 10 } })
    await expect(tool.execute({ action: 'add', target: 'memory', content: 'way too long for the budget' }))
      .rejects.toThrow(/exceed its budget/)
  })

  it('replaces a unique entry and refuses an ambiguous needle', async () => {
    const { tool, files } = setup()
    await tool.execute({ action: 'add', target: 'user', content: 'likes tea' })
    await tool.execute({ action: 'add', target: 'user', content: 'likes coffee' })

    await tool.execute({ action: 'replace', target: 'user', old_text: 'likes tea', content: 'likes green tea' })
    expect(files.readSync('user')).toContain('likes green tea')

    await expect(tool.execute({ action: 'replace', target: 'user', old_text: 'likes', content: 'x' }))
      .rejects.toThrow(/ambiguous/)
  })

  it('removes a unique entry', async () => {
    const { tool, files } = setup()
    await tool.execute({ action: 'add', target: 'memory', content: 'stale note' })
    await tool.execute({ action: 'remove', target: 'memory', old_text: 'stale note' })
    expect(files.readSync('memory').trim()).toBe('')
  })

  it('refuses a disabled layer', async () => {
    const { tool } = setup({ user: { enabled: false } })
    await expect(tool.execute({ action: 'add', target: 'user', content: 'x' }))
      .rejects.toThrow(/disabled/)
  })

  it('mirrors writes to the provider hook', async () => {
    const { tool } = setup()
    const seen: string[] = []
    await tool.execute(
      { action: 'add', target: 'memory', content: 'mirrored' },
      { onMemoryWrite: (action, target, content) => seen.push(`${action}:${target}:${content}`) },
    )
    expect(seen).toEqual(['add:memory:mirrored'])
  })
})
