---
description: "Astra Harness 的记忆插件：把模型自己的持久笔记做成两层纯 Markdown（`MEMORY.md`、`USER.md`），注入系统提示词且受硬性字符预算约束，只能经 `memory` 工具写入。"
kind: "package-reference"
---

# astra-dsh-memory

[English](README.md) | 中文

## 概述

Astra Harness 的记忆插件：把模型自己的持久笔记做成两层纯 Markdown（`MEMORY.md`、`USER.md`），注入系统提示词且受硬性字符预算约束，只能经 `memory` 工具写入。

- **纯文本，人可审计。** 没有数据库，没有隐藏索引。
- **硬预算，不静默丢失。** 某一层写满后拒绝增长并请求整合。
- **内置即唯一事实源。** 外部引擎可以召回或镜像，但永远不能取代这些文件。
- **零运行时依赖。**

设计与冻结契约见 [`docs/design/main.md`](docs/design/main.md)（中文对等文件在 `main.zh.md`）。

## 目录

- 配置
- 开发

## 配置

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

文件位于 `$DSH_HOME/memories/` 下。Hermes 记忆文件按复制迁移；格式与预算相同。

## 开发

```sh
pnpm install
pnpm typecheck
pnpm test
```

## 开发备注

树内开发：用仓库的标准工作流构建与测试（`pnpm run build`、`pnpm run test`）；循环流程见根 README 和 AGENTS.md。

## 模型体验

### 请求上下文与条件

#### 模型看到什么

MEMORY.md 与 USER.md，注入系统提示词且受硬性字符预算约束——默认分别为 4096 与 2048 字符。两个文件都是用户可直接编辑的纯 Markdown；只有 `memory` 工具（或用户的编辑器）写入它们。

#### Token 效应

按层封顶：注入文本永不超过配置预算，所以记忆消耗的是有界 token，而不是随对话增长。

#### KV Cache 效应

注入位于系统提示词，因此编辑任一文件都会从提示词起改变前缀，使整个对话的复用失效；两个文件都不动则保持复用。


## 已知限制与延后工作

- **仅内置层** — 外部记忆引擎可以召回或镜像，但永远不能取代这些文件；提供方生命周期在设计契约中。
- **预算拒绝而非驱逐** — 某一层写满后拒绝继续增长并请求整合，而不是静默丢弃内容。
