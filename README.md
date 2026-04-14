# claude

本仓库在根目录提供指向 **轻量 Agent 平台**（`src/agent-framework`）的 npm 脚本，便于在 monorepo 根执行：

| 命令 | 说明 |
|------|------|
| `npm run dev` | 启动开发栈（API + Vite），与在 `src/agent-framework` 下执行相同 |
| `npm run deploy` | 清理本机占用端口的旧进程后重启开发栈 |
| `npm run deploy:prod` | 清理端口后构建并以生产模式启动 |
| `npm run build` / `npm start` / `npm run typecheck` | 透传至 `src/agent-framework` |

依赖安装在子项目内完成：

```bash
cd src/agent-framework && npm install
```

完整能力说明、Docker、Ollama 与本机数据目录等请参阅 [src/agent-framework/README.md](src/agent-framework/README.md)。**运维手册**（探针、持久化、Compose、排障）：[src/agent-framework/docs/运维手册.md](src/agent-framework/docs/运维手册.md)。
