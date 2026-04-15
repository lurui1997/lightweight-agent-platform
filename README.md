# Runroom

**Runroom** 是一套轻量的 **Agent 编排与对话平台**：Node（Express）API + React（Vite）控制台，支持 **Skills**、**多模型配置**、**Agent** 定义、**HITL（人在回路）**，以及基于 **SSE** 的运行步骤可观测。实现位于 `src/agent-framework`，本仓库根目录提供便捷 npm 脚本转发。

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?logo=typescript&logoColor=fff)](https://www.typescriptlang.org/)
[![Node](https://img.shields.io/badge/Node-18%2B-339933?logo=node.js&logoColor=fff)](https://nodejs.org/)
[![Docker](https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker&logoColor=fff)](https://docs.docker.com/compose/)

## 目录

- [为何做这个项目](#为何做这个项目)
- [能力一览](#能力一览)
- [快速开始](#快速开始)
- [常用命令（仓库根）](#常用命令仓库根)
- [文档与运维](#文档与运维)
- [仓库布局](#仓库布局)
- [设计参考（业界项目）](#设计参考业界项目)
- [许可证](#许可证)

## 为何做这个项目

在本地或内网快速搭一套 **可配置、可观测、可人机协同** 的对话式 Agent 控制台，而不绑定单一云厂商 UI。数据默认落盘在 `data/`，便于备份与迁移；模型侧遵循 **OpenAI 兼容** 的 Chat Completions 与 **tools** 约定，因此可对接 Ollama、vLLM、兼容网关等。

## 能力一览

| 能力 | 说明 |
|------|------|
| **Skills** | Markdown 技能正文；运行时由模型通过 `invoke_skill` 拉取；目录可注入系统提示 |
| **模型配置** | OpenAI 兼容 `POST /v1/chat/completions`；可配置 `baseUrl` / `model` / `apiKey` |
| **Agent** | 系统提示、绑定模型配置、挂载技能、`maxSteps` |
| **HITL** | 模型调用 `request_human_input` 后暂停，前端批准/拒绝并附言 |
| **可观测** | 每步写入 `RunEvent`；`GET /api/runs/:id/events`（SSE）实时推送 |

## 快速开始

**前置**：Node.js 18+；若走本地模型路径，需本机或容器内 [Ollama](https://ollama.com/) 等支持 **function calling** 的推理端点。

```bash
git clone https://github.com/lurui1997/lightweight-agent-platform.git
cd lightweight-agent-platform
cd src/agent-framework && npm install && cd ../..
npm run dev
```

> **仓库名**：产品名为 **Runroom**；当前 GitHub 仓库 slug 仍为 `lightweight-agent-platform`（克隆目录名与此一致）。若你之后将远程仓库改名为 `runroom`，请自行替换上述 `git clone` 与 `cd` 路径。

- 前端开发：<http://localhost:5173>（`/api` 代理到 API，默认端口 `8787`）
- API：<http://localhost:8787/api>

生产构建与启动：

```bash
cd src/agent-framework && npm install && cd ../..
npm run build
npm start
```

Docker 与 Ollama 一键部署、宿主机 Ollama 组合部署、数据目录与环境变量等 **完整说明** 见子项目 README。

## 常用命令（仓库根）

依赖安装在 `src/agent-framework` 内完成；以下命令在 **仓库根** 执行即可（通过 `npm --prefix src/agent-framework` 透传）：

| 命令 | 说明 |
|------|------|
| `npm run dev` | 启动开发栈（API + Vite） |
| `npm run deploy` | 清理本机占用端口的旧进程后重启开发栈 |
| `npm run deploy:prod` | 清理端口后构建并以生产模式启动 |
| `npm run build` / `npm start` / `npm run typecheck` | 构建、启动、类型检查 |

等价地，也可始终在 `src/agent-framework` 目录下直接执行同名 `npm` 脚本。

## 文档与运维

| 文档 | 内容 |
|------|------|
| [src/agent-framework/README.md](src/agent-framework/README.md) | 能力细节、Docker/Ollama、本机数据目录、模型与内置工具 |
| [src/agent-framework/docs/运维手册.md](src/agent-framework/docs/运维手册.md) | 端口、环境变量、健康检查、持久化、Compose、排障 |

## 仓库布局

```text
.
├── README.md                 # 本文件：仓库级说明与入口
├── package.json              # 根脚本转发至 src/agent-framework
└── src/agent-framework/      # 平台实现（API + web + Docker）
    ├── server/               # Express API、运行器、存储
    ├── web/                  # React + Vite 控制台
    ├── scripts/              # deploy / wait-and-vite 等
    └── docs/                 # 运维与补充文档
```

## 设计参考（业界项目）

本仓库为 **独立实现**，不依赖下列项目代码；其公开文档与产品在「编排、网关、本地模型、可观测、人机协同」等维度的实践，可作为阅读与设计对照（与 README 常见写法一致，便于贡献者建立心智模型）：

| 方向 | 参考项目 | 说明 |
|------|-----------|------|
| Agent 编排与状态机 | [LangGraph](https://github.com/langchain-ai/langgraph) | 图/节点式编排、人在回路等概念的业界参照 |
| 多模型与统一 API | [LiteLLM](https://github.com/BerriAI/litellm) | OpenAI 兼容路由与多后端的常见抽象 |
| 本地 Web 控制台 | [Open WebUI](https://github.com/open-webui/open-webui) | 本地模型 + 聊天 UI 的产品形态参考 |
| 编辑器内 Agent | [Continue](https://github.com/continuedev/continue) | Skills/规则与工具调用的交互参考 |
| 本地推理 | [Ollama](https://github.com/ollama/ollama) | 本仓库默认开发流中常用的本地模型运行时 |

## 许可证

本仓库在 [MIT License](LICENSE) 下发布。对外分发或部署到生产环境时，建议另行补充 **SECURITY**（漏洞披露）与支持的运行边界说明。

---

若你仅在私有 monorepo 中使用，可将远程地址换为自己的 `git remote`。
