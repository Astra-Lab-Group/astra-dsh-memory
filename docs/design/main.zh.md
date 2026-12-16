# astra-dsh-memory — 设计与契约

状态：草案（契约冻结待评审）
范围：Astra Harness（AH）的记忆插件。一个插件包含：内建纯文本双层、`memory`
工具、以及为将来外部记忆引擎冻结的提供者形状。

## 1. 目的

AH 没有原生记忆。项目指令由 `agent-instructions` 覆盖（AGENTS.md 等）；缺的是
模型自己的持久笔记：小、始终在场、人可审计、有硬上限。本插件就是这一层。

插件**刻意不去统一**社区记忆项目。它们在模型层互不相容（抽取流水线、Agent
自编辑的分层、时序知识图谱）。能在这种分歧下存活的形态是**生命周期契约**，
而不是数据模型——这正是 Hermes 用 `MemoryProvider` 抽象基类得出的结论，它已在
同一个接口后运行外部引擎（ByteRover 的 `brv` CLI、retaindb 等）。映射见 §5。

## 2. 架构

```
┌──────────────────────────── astra-dsh-memory ────────────────────────────┐
│ memory-manager（编排：生命周期状态、单提供者规则）                        │
│   ├─ 内建提供者 : $DSH_HOME/memories/{MEMORY,USER}.md                    │
│   └─ 外部提供者 : 至多一个，由配置选择，v1 = 无                            │
└───────────────────────────────────────────────────────────────────────────┘
```

两条并存约定：

- **内建提供者永远是记忆的真相源**。纯 markdown，用户可读可改，`memory` 工具
  只写这里。
- **外部提供者从不取代内建存储**。它贡献静态提示块、每回合召回（`prefetch`）、
  每回合摄取（`syncTurn`）、自己的工具，以及记忆工具写入的镜像。它是生命周期
  的参与者，不是第二个记忆库。同一时刻至多一个（`memory.provider`），与
  Hermes 的 `#140058` 规则一致。

重引擎绝不驻留插件内。若提供者需要嵌入、向量索引或抽取流水线，该引擎运行在
**进程之外**（CLI、服务、编译后的二进制），提供者只是薄适配器。这是边界规则，
也是 Hermes 提供者已经在做的事
（`external_dependencies: brv … check: brv --version`）。

## 3. 内建层

### 3.1 存储与格式

| 文件 | 路径 | 用途 |
|:--|:--|:--|
| MEMORY | `$DSH_HOME/memories/MEMORY.md` | Agent 自己的笔记：约定、教训、持久事实 |
| USER | `$DSH_HOME/memories/USER.md` | 用户是谁：角色、偏好、长期约束 |

格式：自由 markdown；条目之间以**仅含 `§` 的一行**分隔（Hermes 格式，现有文件
可直接复制迁移）。无 front matter、无 schema、无 ID——文件本身就是记录，必须
保持人可写。

### 3.2 预算

- 以**字符**（code point）计量，不用字节。
- 默认：MEMORY **4096**、USER **2048**；每层可独立配置。
- 超预算文件**绝不静默截断**：照常渲染，usage 行显示溢出；此后 `memory` 工具
  拒绝该层继续增长，直到模型整合（`replace`/`remove`）。

### 3.3 开关

每层独立开关。关闭的含义：该层无提示块，`memory` 工具拒绝对其写入；渲染同样
抑制——关闭层与空层不可区分，仅其 usage 计数不再显示。

### 3.4 注入

- 机制：`ctx.systemPrompt.section({ name: 'memory', order: 700, text })`。
  order 700 位于策略槽（TEAM_POLICY 600）与工具槽（PTC_ONLY 800）之间，
  记忆作为上下文先于工具指引被阅读。
- `text` 回调每次组装时执行并重读文件（4 KB；为避免陈旧不值得缓存）。空层不
  产生块。
- 渲染形状：

```
<memory>
What you have chosen to remember (usage: 1234/4096 chars):
<条目…>

Who the user is (usage: 456/2048 chars):
<条目…>
</memory>
```

某层达到或超出预算时，usage 行会说明并附带整合指令（替换/删除陈旧条目，而不是
跳过保存）。

### 3.5 失败语义

| 情形 | 行为 |
|:--|:--|
| 文件不存在 | 空层（首次 `add` 时创建） |
| 文件不可读/不可解码 | 该层渲染为空；插件日志告警 |
| 写入失败 | 工具调用以 OS 错误失败（模型可见） |
| 超出预算 | 照常渲染；工具拒绝该层继续增长 |
| 用户并发编辑 | 最后写入胜出；渲染始终反映文件现状 |

### 3.6 并发与持久性

写入在进程内按文件串行（单一 promise 链），经 `写临时文件` + `rename` 原子落盘。
文件很小；无锁文件、无日志、无数据库。

## 4. `memory` 工具

冻结名：`memory`（沿用 Hermes 习惯；模型已熟悉该形状）。

```jsonc
{
  "action": "add" | "replace" | "remove",
  "target": "memory" | "user",
  "content": "string",        // add：条目；replace：替换文本
  "old_text": "string"        // replace/remove：用于定位的唯一文本
}
```

语义：

- `add`：追加条目，以 `§` 行分隔。层被关闭、或追加将超预算时失败；失败文本
  指示整合。
- `replace`：`old_text` 必须精确匹配一次（要求唯一），替换为 `content`。
- `remove`：删除唯一的 `old_text` 匹配。
- 结果报告写入后的该层 usage。
- 写入镜像到活动外部提供者（`onMemoryWrite(action, target, content)`），
  即发即忘。

## 5. 提供者契约（形状冻结，v1 不实现任何提供者）

AH 形状即 Hermes `MemoryProvider` 生命周期，用 cordis 术语重述。实现是一个注册
下列成员的 AH 插件包；由管理器驱动，内建提供者只是第一个实现。

| Hermes 方法 | AH 提供者成员 | DSH 机制 |
|:--|:--|:--|
| `name` | `name` | 插件元数据 |
| `is_available()` / `unavailable_reason()` | 同名 | 挂载时配置校验 |
| `initialize(hermes_home, …)` | `init(ctx, config)` | cordis `apply()` |
| `system_prompt_block()` | `staticBlock(): string` | `systemPrompt.section`（自有槽位） |
| `prefetch(query, session_id)` | `prefetch(query, session): Promise<string>` | 每回合 `PromptContext`（不缓存） |
| `queue_prefetch()` | `queuePrefetch(query, session)` | 后台任务，下一回合消费 |
| `recall_status()` | `recallStatus()` | UI 指示器数据 |
| `sync_turn(user, assistant, …)` | `syncTurn(turn)` | Agent 回合结束事件 |
| `on_memory_write(action, target, content)` | `onMemoryWrite(action, target, content)` | 由 `memory` 工具调用 |
| `tools()` / `handle_tool_call()` | `tools(): ToolDefinition[]` | `tools.register` |
| `shutdown()` | `ctx.effect` 返回的 disposer | cordis 生命周期 |

随形状一并冻结的规则：

1. **同一时刻仅一个外部提供者**（`memory.provider`）；第二个挂载是配置错误，
   不是合并。
2. 提供者绝不拥有记忆真相源；它可以索引、抽取、召回、镜像——但不取代内建文件。
3. `prefetch` 必须快：召回在后台进行、下一回合从缓存消费；慢提供者退化为
   "无召回"，绝不退化为"慢回合"。
4. 失败隔离：不可用的提供者不贡献任何东西，也不能使挂载或回合失败。
5. 需要重计算的提供者引擎运行在进程之外（CLI、服务、二进制）。提供者包保持
   薄适配器。

## 6. 非目标（v1）

- 不实现任何外部提供者，不发行任何适配器。
- 插件内不做语义召回；召回随上面的外部提供者形状到来（`ah-recall` 仍是
  二进制候选关切）。
- 不做回合自动抽取（`syncTurn` 是提供者钩子；内建层只经显式工具写入）。
- 不做按 Agent 分域：记忆是实例全局（`$DSH_HOME`），与 Hermes 一致。
- 不做加密：记忆是纯文本，**绝不存放凭据、令牌或敏感路径**——那些在凭据库。

## 7. 配置

```yaml
memory:
  provider: builtin          # builtin | <将来的外部名>
  memory:
    enabled: true
    maxChars: 4096
  user:
    enabled: true
    maxChars: 2048
```

## 8. 从 Hermes 迁移

格式与 Hermes 兼容。迁移就是复制：

```
cp ~/.hermes/memories/MEMORY.md ~/.hermes/memories/USER.md "$DSH_HOME/memories/"
```

预算与工具 schema 相同，迁移后的文件无需修改。

## 9. 不变量

1. 纯文本、人可审计、无数据库。
2. 绝不静默截断：预算靠拒绝执行，而非靠丢失内容。
3. 记忆不是秘密存储。
4. 内建文件是真相源；提供者只参与，绝不拥有。
5. 契约在此；行为变更以 docs + tests + code 同一批次落地（L2）。
