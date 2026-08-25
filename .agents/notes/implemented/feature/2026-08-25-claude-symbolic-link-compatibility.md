# Agent Note: Claude Code 符号链接兼容入口

Status: implemented

## Problem

仓库以 `AGENTS.md` 和 `.agents/skills/` 维护智能代理规则，但 Claude Code 分别从 `CLAUDE.md` 和 `.claude/skills/` 发现项目指令与 Skill。为 Claude Code 复制同一组内容会形成并行事实来源，后续修改容易只更新其中一份。

## Decision

使用相对符号链接 `CLAUDE.md -> AGENTS.md` 和 `.claude/skills -> ../.agents/skills` 暴露 Claude Code 入口。`AGENTS.md` 与 `.agents/skills/` 保持唯一事实来源，所有规则变更只修改目标文件。

接入方必须使用能够保留符号链接类型的 Git checkout（检出）；不把退化为普通文本文件的链接视为受支持的安装形态。

## Alternatives considered

- 复制一份 `CLAUDE.md` 和 `.claude/skills/`：无需依赖符号链接支持，但会产生需要同步维护的规则副本。
- 将现有文件和目录改名为 Claude Code 的发现路径：可以避免链接，但会把通用事实来源绑定到单一工具，并破坏现有接入路径。

## Consequences

Claude Code 与读取 `AGENTS.md`、`.agents/skills/` 的工具共享完全相同的当前规则，规则更新无需生成或同步派生文件。代价是检出环境必须允许创建符号链接；不满足该条件时，使用方需要修正系统权限和 Git 配置后重新检出。
