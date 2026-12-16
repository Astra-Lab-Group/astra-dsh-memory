import { mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

import { resolveConfig } from '../src/config.ts'
import { MemoryFiles, findEntry, joinEntries, splitEntries } from '../src/files.ts'

const roots: string[] = []

function store(): { files: MemoryFiles; root: string } {
  const root = mkdtempSync(join(tmpdir(), 'dsh-memory-'))
  roots.push(root)
  mkdirSync(join(root, 'memories'), { recursive: true })
  const config = resolveConfig({}, { DSH_HOME: root })
  return { files: new MemoryFiles(config), root: join(root, 'memories') }
}

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

describe('entry format', () => {
  it('splits on a § separator line and ignores blank content', () => {
    expect(splitEntries('alpha\n\n§\n\nbeta\n§\n')).toEqual(['alpha', 'beta'])
    expect(splitEntries('')).toEqual([])
    expect(splitEntries('   ')).toEqual([])
  })

  it('joins with the separator line and a trailing newline', () => {
    expect(joinEntries(['alpha', 'beta'])).toBe('alpha\n\n§\n\nbeta\n')
    expect(joinEntries([])).toBe('')
  })

  it('round-trips entries', () => {
    const entries = ['one line', 'two\nlines', '§ inside? no — only a bare line separates']
    expect(splitEntries(joinEntries(entries))).toEqual(entries)
  })
})

describe('findEntry', () => {
  const entries = ['alpha fact', 'beta fact']

  it('finds a unique match', () => {
    expect(findEntry(entries, 'alpha')).toBe(0)
  })

  it('rejects a missing needle', () => {
    expect(() => findEntry(entries, 'gamma')).toThrow(/not found/)
  })

  it('rejects an ambiguous needle', () => {
    expect(() => findEntry(entries, 'fact')).toThrow(/ambiguous/)
  })

  it('rejects an empty needle', () => {
    expect(() => findEntry(entries, '  ')).toThrow(/must not be empty/)
  })
})

describe('MemoryFiles', () => {
  it('treats a missing file as an empty layer', () => {
    const { files } = store()
    expect(files.readSync('memory')).toBe('')
  })

  it('reads an existing file and writes atomically through mutate', async () => {
    const { files, root } = store()
    writeFileSync(join(root, 'MEMORY.md'), 'seed entry\n', 'utf8')

    const content = await files.mutate('memory', entries => [...entries, 'added entry'])

    expect(splitEntries(content)).toEqual(['seed entry', 'added entry'])
    expect(readFileSync(join(root, 'MEMORY.md'), 'utf8')).toBe(content)
  })

  it('serializes concurrent mutations on one layer', async () => {
    const { files } = store()
    await Promise.all([
      files.mutate('user', entries => [...entries, 'first']),
      files.mutate('user', entries => [...entries, 'second']),
      files.mutate('user', entries => [...entries, 'third']),
    ])
    expect(splitEntries(files.readSync('user'))).toEqual(['first', 'second', 'third'])
  })
})
