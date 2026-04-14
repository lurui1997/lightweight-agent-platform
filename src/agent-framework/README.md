# 轻量 Agent 平台

位于 `src/agent-framework`：独立前端 + Node API，管理 **Skills**、**模型配置**、**Agent**，执行对话循环，支持 **HITL** 与 **SSE 步骤可观测**。

## 能力概览

| 能力 | 说明 |
|------|------|
| Skills | Markdown 正文；运行时由模型通过 `invoke_skill` 拉取全文；目录注入系统提示 |
| 模型配置 | OpenAI 兼容 `POST /v1/chat/completions`；可改 `baseUrl` / `model` / `apiKey` |
| Agent | 系统提示、绑定配置、挂载技能、`maxSteps` |
| HITL | 模型调用 `request_human_input` 后暂停，前端批准/拒绝并附言 |
| 可观测 | 每步写入 `RunEvent`，`GET /api/runs/:id/events`（SSE）实时推送 |

## Docker + Ollama 一键部署

### 方式 A：全部在 Docker 里（含 Ollama）

镜像较大（Ollama 官方镜像分层约数 GB）。在项目目录执行（首次还会 `pull` **llama3.2:3b**，需较长时间）：

```bash
cd src/agent-framework
docker-compose up --build -d
```

（若本机已安装 Compose V2 插件，也可使用 `docker compose`。）

- 控制台：<http://localhost:8787>
- Ollama API：<http://localhost:11434>

换轻量模型示例：

```bash
OLLAMA_PULL_MODEL=qwen2.5:3b docker-compose up --build -d
```

Compose 会为应用设置 `AGENT_DEFAULT_PROVIDER=ollama`，首次生成的默认模型配置指向容器内 `http://ollama:11434/v1`。数据在卷 `app_data`（配置与运行记录）和 `ollama_data`（模型权重）。

查看进度：`docker-compose logs -f ollama-pull`。

### 方式 B：宿主机 Ollama + 仅容器跑应用（更省 Docker 空间）

```bash
brew install ollama
ollama serve   # 另开终端，若未随登录自启
ollama pull llama3.2:3b
cd src/agent-framework
docker-compose -f docker-compose.host-ollama.yml up --build -d
```

控制台：<http://localhost:8788>（映射为容器内 `8787`，避免与本机 `npm run dev` 占用宿主机 `8787` 冲突）。

应用通过 `host.docker.internal:11434` 访问本机 Ollama。若曾用过方式 A，默认配置可能仍指向 `http://ollama:11434/v1`，可在 UI「模型配置」里改为 `http://host.docker.internal:11434/v1`，或删除卷后重建：`docker-compose -f docker-compose.host-ollama.yml down -v`（会清空平台数据）。

## 本机安装 Ollama（不用 Docker 跑模型）

macOS 可安装后拉模型，再把「模型配置」改为 `http://127.0.0.1:11434/v1`、模型名与 `ollama list` 一致：

```bash
brew install ollama
ollama serve   # 若未随系统服务自动启动
ollama pull llama3.2:3b
```

本地跑平台时可用环境变量生成默认 Ollama 配置（仅当 `data/` 里尚无 `profiles.json`时生效）：

```bash
AGENT_DEFAULT_PROVIDER=ollama OLLAMA_BASE_URL=http://127.0.0.1:11434/v1 OLLAMA_MODEL=llama3.2:3b npm run dev
```

## 开发与生产

```bash
cd src/agent-framework
npm install
npm run dev
```

- 前端开发：<http://localhost:5173>（`/api` 代理到 8787）
- API：<http://localhost:8787/api>

```bash
npm run build
npm start
```

生产模式：单进程在 `8787` 托管 `web/dist` 静态资源 + `/api`。

## 数据目录

默认 `./data`（`profiles.json`、`skills.json`、`agents.json`、`runs/*.json`）。可通过环境变量覆盖：

```bash
AGENT_PLATFORM_DATA=/path/to/data npm run dev
```

## 模型要求

需支持 **tools / function calling**（与 OpenAI Chat Completions 工具字段兼容）。若使用 Ollama 等，请选用支持 tool 的模型并在「模型配置」中填写对应 `baseUrl`。

## 内置工具（框架注入）

- `invoke_skill` — 按 id 加载技能全文  
- `request_human_input` — 触发 HITL  
- `complete_turn` — 结束本轮并给出最终答复  
