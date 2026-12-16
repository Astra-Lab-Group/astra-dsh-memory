---
description: "The memory plugin for Astra Harness: the model's own durable notes as two plain markdown layers (`MEMORY.md`, `USER.md`), always injected into the system prompt inside a hard character budget,..."
kind: "package-reference"
---

# astra-dsh-memory

English | [中文](README.zh.md)

## Summary


The memory plugin for Astra Harness: the model's own durable notes as two plain markdown layers (`MEMORY.md`, `USER.md`), injected into the system prompt inside a hard character budget, written only via the `memory` tool.

- **Plain text, human-auditable.** No database, no hidden index.
- **Hard budget, no silent loss.** A full layer refuses growth and asks for consolidation.
- **Built-in is the source of truth.** An external engine may recall or mirror, never replace the files.
- **Zero runtime dependencies.**

The design and frozen contract live in [`docs/design/main.md`](docs/design/main.md) (Chinese pair in `main.zh.md`).

## Table of Contents

- Configuration
- Development

## Configuration

```yaml
memory:
  provider: builtin
  memory:
    enabled: true
    maxChars: 4096
  user:
    enabled: true
    maxChars: 2048
```

Files live under `$DSH_HOME/memories/`. Hermes memory files migrate by copy; the format and the budgets are the same.

## Development

```sh
pnpm install
pnpm typecheck
pnpm test
```

## Dev Note

Developed in-tree: build and test with the repository's standard workflow (`pnpm run build`, `pnpm run test`); see the root README and AGENTS.md for the loop.

## Model Experience

### Request context and condition

#### What the model sees

MEMORY.md and USER.md, injected into the system prompt inside a hard character budget — 4096 and 2048 characters by default. Both files are plain Markdown the user can edit directly; only the `memory` tool (or the user's editor) writes them.

#### Token effect

Fixed per-layer cap: the injected text can never exceed the configured budget, so memory costs bounded tokens rather than growing with the conversation.

#### KV Cache effect

The injection sits in the system prompt, so editing either file changes the prefix from the prompt onward and invalidates reuse for the whole conversation; leaving both files untouched preserves it.

## Known Limitations and Deferred Work

- **Built-in layer only** — an external memory engine may recall or mirror but never replace the files; the provider lifecycle lives in the design contract.
- **Budget refusal, not eviction** — a full layer refuses further growth and asks for consolidation instead of silently dropping content.
