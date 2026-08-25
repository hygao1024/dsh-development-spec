# DSH Development Spec

从 [deepseek-harness](https://github.com/deepseek-ai/deepseek-harness) 提炼的可迁移 vibe coding（氛围编程）流程。它由 `AGENTS.md`、Skill（技能）和 Agent Note（决策记录）规则组成，可直接嵌入现有仓库，无需安装依赖。仓库同时通过符号链接向 Claude Code 暴露同一组规则，不维护 Claude 专用副本。

## 核心思想

deepseek-harness 的实践不是一套独立的编排框架，而是让 Agent 遵循仓库原有的工程流程。Agent 先读取代码、调用关系、测试、文档和真实 diff（差异）建立事实，再实施最小完整改动；验证强度随变更风险调整，不用固定的全量检查替代工程判断。

规则按职责分层：`AGENTS.md` 承载常驻原则和仓库约束，Skill 按任务加载专项方法，Agent Note 记录需要长期保留的设计理由。代码、测试和文档分别维护当前行为、可观察结果和使用契约，避免重复配置或脱离仓库实际的流程。

## 接入

1. 将根 [`AGENTS.md`](AGENTS.md) 合并到目标仓库，保留目标仓库已有约定。
2. 复制 `.agents/skills/` 和 [Agent Note 规则](.agents/notes/README.md)，删除没有真实触发场景的 Skill 及其根文件路由。
3. 需要支持 Claude Code 时，同时保留 [`CLAUDE.md`](CLAUDE.md) 和 [`.claude/skills`](.claude/skills) 两条相对符号链接；`AGENTS.md` 与 `.agents/skills/` 仍是事实来源。
4. 继续使用目标仓库原有的测试、构建和 Git hook（Git 钩子）入口，不建立平行配置。

Claude Code 会通过 `CLAUDE.md` 加载仓库指令，并从 `.claude/skills/` 发现项目 Skill。Git checkout（检出）必须保留符号链接类型；在默认不允许创建符号链接的平台上，需要先启用对应的操作系统权限和 Git `core.symlinks` 配置，再重新检出仓库。

需要统一的变更范围报告时，可选复制 [`change-scope.mjs`](scripts/change-scope.mjs)：

```sh
node scripts/change-scope.mjs --base <verified-base-ref> [--head <verified-head-ref>]
```

## 仓库内容

- [`AGENTS.md`](AGENTS.md)：常驻工作原则、按任务路由和交付约束。
- [`.agents/skills/`](.agents/skills/)：按需提供检查选择、代码评审、防御性设计、文档、简化和决策记录工作流。
- [`CLAUDE.md`](CLAUDE.md) 与 [`.claude/skills`](.claude/skills)：供 Claude Code 发现上述指令和 Skill 的符号链接入口。
- [Agent Note 规则](.agents/notes/README.md)：定义决策记录的格式和生命周期。
- [`change-scope.mjs`](scripts/change-scope.mjs)：可选、只读地报告显式 base（基线）、head（目标）和工作区路径。

## 边界

目标仓库继续拥有自己的命令、测试、构建、Git hook 和发布入口；本流程不附带依赖包、安装器、通用运行器或平行配置。

本仓库以 deepseek-harness 提交 [`47f9438`](https://github.com/deepseek-ai/deepseek-harness/tree/47f943859bef60e4160492346772ded9b24f765a) 为上游基线，只提取项目无关的协作职责；产品架构、技术栈、双语文档、GitHub stack（堆叠分支）、发布和 CI（持续集成）配置不在迁移范围。

## 许可证

本仓库采用 [MIT License（MIT 许可证）](LICENSE)。
