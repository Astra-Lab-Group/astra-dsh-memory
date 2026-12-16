# astra-dsh-memory — design and contract

Status: draft (contract freeze pending review)
Scope: the memory plugin for Astra Harness (AH). One plugin: the built-in plain-text
layers, the `memory` tool, and the frozen provider shape for future external
memory engines.

## 1. Purpose

AH has no native memory. Project instructions are covered by `agent-instructions`
(AGENTS.md and friends); what is missing is the model's own durable notes: small,
always present, human-auditable, and hard-limited. This plugin is that layer.

The plugin deliberately does **not** try to unify the community memory projects.
Their architectures disagree at the model level (an extraction pipeline, a set of
agent-edited tiers, a temporal knowledge graph). The layout that survives that
disagreement is a **lifecycle contract**, not a data model: this is the same
conclusion Hermes reached with its `MemoryProvider` ABC, which already runs
external engines (ByteRover's `brv` CLI, retaindb, …) behind one small interface.
The mapping is recorded in §5.

## 2. Architecture

```
┌──────────────────────────── astra-dsh-memory ────────────────────────────┐
│ memory-manager (orchestration: lifecycle state, one-provider rule)        │
│   ├─ built-in provider  : $DSH_HOME/memories/{MEMORY,USER}.md            │
│   └─ external provider  : at most ONE, selected by config, v1 = none      │
└───────────────────────────────────────────────────────────────────────────┘
```

- **The built-in provider is always the memory's source of truth.** Plain
  markdown the user can read and edit; the `memory` tool writes nothing else.
- **An external provider never replaces the built-in store.** It contributes a
  static prompt block, per-turn recall (`prefetch`), per-turn ingestion
  (`syncTurn`), its own tools, and a mirror of memory-tool writes. At most one
  at a time (`memory.provider`), matching Hermes' `#140058` rule.

The heavy engine never lives in the plugin: embeddings, a vector index or an
extraction pipeline run outside the process (CLI, service, binary), and the
provider is the thin adapter — the same boundary the Hermes providers use.

## 3. The built-in layer

### 3.1 Storage and format

| file | path | purpose |
|:--|:--|:--|
| MEMORY | `$DSH_HOME/memories/MEMORY.md` | the agent's own notes |
| USER | `$DSH_HOME/memories/USER.md` | who the user is |

Free markdown; entries separated by a line containing only `§` (the Hermes
format, so existing files migrate by copy). No front matter, no schema, no IDs.

### 3.2 Budgets and switches

- Characters (code points), not bytes.
- Defaults: MEMORY **4096**, USER **2048**, both configurable per layer.
- Each layer has an independent switch; disabled means no prompt block and the
  `memory` tool refuses writes to it.
- An over-budget file is **never silently truncated**: rendered as-is, the usage
  line shows the overflow, and the tool refuses further growth until the model
  consolidates (`replace` / `remove`).

### 3.3 Injection

- `ctx.systemPrompt.section({ name: 'memory', order: 700, text })`; order 700
  sits between the policy slots (600) and the tool slots (800).
- The `text` callback runs per assembly and re-reads the files (4 KB; no cache
  is worth the staleness risk). Empty layers produce no block.

## 4. The `memory` tool

```jsonc
{
  "action": "add" | "replace" | "remove",
  "target": "memory" | "user",
  "content": "string",        // add: the entry; replace: the replacement
  "old_text": "string"        // replace/remove: the unique text to locate
}
```

- `add` appends an entry; fails when the layer is disabled or the addition would
  exceed the budget (the failure text instructs consolidation).
- `replace` / `remove` require a **unique** `old_text` match.
- The result reports the layer usage after the write and is mirrored to the
  active external provider (`onMemoryWrite`), fire-and-forget.

## 5. The provider contract (frozen shape, v1 implements none)

| Hermes method | AH provider member | DSH mechanism |
|:--|:--|:--|
| `name` | `name` | plugin metadata |
| `is_available()` | same | config validation at mount |
| `initialize(hermes_home, …)` | `init(ctx, config)` | cordis `apply()` |
| `system_prompt_block()` | `staticBlock()` | `systemPrompt.section` |
| `prefetch(query, session_id)` | `prefetch(query, session)` | per-turn `PromptContext` |
| `queue_prefetch()` | `queuePrefetch(query, session)` | background task |
| `recall_status()` | `recallStatus()` | UI indicator data |
| `sync_turn(user, assistant, …)` | `syncTurn(turn)` | post-step event |
| `on_memory_write(…)` | `onMemoryWrite(…)` | called by the `memory` tool |
| `tools()` / `handle_tool_call()` | `tools(): ToolDefinition[]` | `tools.register` |
| `shutdown()` | disposer from `ctx.effect` | cordis lifecycle |

Frozen rules: one external provider at a time; it never owns the source of
truth; `prefetch` is fast and cached; failure isolation; heavy engines outside.

## 6. Non-goals (v1)

No external provider implementation; no semantic recall inside the plugin; no
automatic extraction; no per-agent scoping; no encryption — memory must never
hold credentials, tokens or secret paths.

## 7. Configuration

```yaml
memory:
  provider: builtin
  memory: { enabled: true, maxChars: 4096 }
  user:   { enabled: true, maxChars: 2048 }
```

## 8. Migration from Hermes

```
cp ~/.hermes/memories/MEMORY.md ~/.hermes/memories/USER.md "$DSH_HOME/memories/"
```

## 9. Invariants

1. Plain text, human-auditable, no database.
2. Never silently truncate: refusal, not loss.
3. Memory is not a secret store.
4. The built-in files are the source of truth; providers participate, never own.
5. Behaviour changes land as docs + tests + code in one batch (L2).
