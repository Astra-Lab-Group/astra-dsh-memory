# AGENTS.md — astra-dsh-memory

## Scope

The Astra Harness memory plugin, published as `@astra-lab-group/astra-dsh-memory`.
The model's own durable notes live as two plain markdown layers (`MEMORY.md`,
`USER.md`) under `$DSH_HOME/memories/`, injected into the system prompt inside a
hard character budget, written only through the `memory` tool.

## Hard rules

1. **Plain text is the record.** No database, no cache file, no hidden index.
2. **Never silently truncate.** The budget is enforced by refusing growth, never
   by dropping content.
3. **Memory is not a secret store.** No credentials in MEMORY.md or USER.md.
4. **The built-in files are the source of truth.** An external provider may
   index, recall, or mirror; it never owns or replaces the files.

## Layout

- `src/` — configuration, the file layers, the prompt block, the memory tool.
- `tests/` — unit tests for the layers, the budget and the tool.
- `docs/design/main.md` — the package contract.

## Commands

```sh
pnpm install
pnpm run build
pnpm run typecheck
pnpm test
```
