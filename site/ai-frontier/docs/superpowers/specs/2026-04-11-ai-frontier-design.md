# AI Frontier — 设计规范

**日期：** 2026-04-11  
**项目：** AI Frontier — 实时 AI 资讯追踪与洞察站点

---

## 1. 项目目标

构建一个实时追踪全球 AI 行业最热资讯的站点，每 30 分钟自动更新，并由 AI 提供超越人类的深度洞察：
- **单条摘要**：对每篇资讯生成简洁分析（限 150 字）
- **趋势洞察报告**：每次刷新后跨条目生成关联分析与技术走向预测（限 500 字）

---

## 2. 技术栈

| 层次 | 技术 |
|------|------|
| 前端框架 | Next.js (App Router) + React |
| 数据库 | Supabase (PostgreSQL + Realtime) |
| 部署 | Vercel（含 Cron Jobs） |
| AI 提供商 | Claude / OpenAI / DeepSeek（可配置切换） |
| 样式 | Tailwind CSS（暗色终端风） |

---

## 3. 系统架构

```
Vercel Cron (每 30 分钟)
  └─→ /api/refresh
        ├─ 并行拉取数据源（RSS / arXiv API / RapidAPI Twitter）
        ├─ 去重（URL hash 对比 Supabase）
        ├─ AI 单条摘要分析
        ├─ AI 趋势洞察报告生成
        └─ 写入 Supabase → Realtime 推送前端

Next.js 前端
  ├─ Server Components（SSR，SEO 友好）
  ├─ Supabase Realtime 订阅（新资讯打字机效果插入）
  └─ 暗色终端 UI
```

---

## 4. 数据库设计

### `sources` 表（数据源配置，可动态增删）
```sql
id          uuid primary key
name        text           -- 来源名称
url         text           -- RSS URL 或 API endpoint
type        text           -- 'rss' | 'arxiv' | 'twitter'
weight      int            -- 热度权重（1-10）
enabled     boolean        -- 是否启用
```

### `articles` 表
```sql
id          uuid primary key
source_id   uuid references sources(id)
title       text
url         text unique
url_hash    text           -- 去重用
content     text
published_at timestamptz
fetched_at  timestamptz
heat_score  float          -- 热度分
ai_summary  text           -- AI 单条摘要
category    text           -- 'media' | 'academic' | 'social'
tags        text[]
```

### `insights` 表（趋势洞察报告）
```sql
id          uuid primary key
generated_at timestamptz
content     text           -- AI 生成的趋势分析报告
top_tags    text[]         -- 本期热词
provider    text           -- 生成此报告的 AI 提供商
```

---

## 5. AI 提供商设计

环境变量 `AI_PROVIDER=claude|openai|deepseek` 控制切换。

三者实现统一接口：
```typescript
interface AIProvider {
  summarize(article: Article): Promise<string>      // 单条摘要
  generateInsight(articles: Article[]): Promise<string>  // 趋势报告
}
```

| 提供商 | 模型 | 特点 |
|--------|------|------|
| Claude | `claude-sonnet-4-6` | 分析质量高，支持 prompt caching |
| OpenAI | `gpt-4o` | 生态广，稳定 |
| DeepSeek | `deepseek-chat` | 成本低，中文优化好 |

Claude 适配器启用 prompt caching 以降低 API 成本。

---

## 6. 数据源

| 类型 | 来源 | 接入方式 |
|------|------|----------|
| 科技媒体 | TechCrunch、The Verge、36kr、InfoQ | RSS |
| AI 专媒 | Hugging Face Blog、Anthropic Blog、OpenAI Blog | RSS |
| 学术论文 | arXiv (cs.AI / cs.LG / cs.CL) | arXiv API |
| 社交热点 | X/Twitter AI KOL | RapidAPI Twitter |

**热度算法：**
- 媒体/社交：发布时间衰减 + 来源权重 + 互动数
- 学术：arXiv 下载量 + 引用数

数据源在 `sources` 表中动态管理，无需改代码即可增删。

---

## 7. 刷新流程（/api/refresh）

```
1. 读取 sources 表中所有 enabled 数据源
2. 并行拉取各数据源（超时 15s，单源失败不影响其他）
3. URL hash 去重，过滤已存在文章
4. 新文章批量送 AI 生成单条摘要
5. 聚合所有新条目，生成趋势洞察报告
6. 写入 Supabase（articles + insights）
7. Realtime 自动推送到所有在线客户端
```

**错误处理：**
- 单数据源失败：记录错误日志，跳过该源，继续其他源
- AI 分析失败：跳过 AI 摘要，保留原始资讯（不阻塞更新）
- Vercel Cron 超时（60s 限制）：先写数据，AI 分析异步队列化

---

## 8. 前端 UI

**布局：单页仪表盘（暗色终端风）**

```
┌─────────────────────────────────────────────────────┐
│  ▶ AI FRONTIER   [LIVE ●]   刷新倒计时: 28:43       │
│  claude / gpt-4o / deepseek [切换]  最后更新: 2分钟前│
├──────────────────┬──────────────────────────────────┤
│                  │                                  │
│  资讯流          │  🧠 AI 趋势洞察报告              │
│  ─────────────   │  ─────────────────────────       │
│  [热度条] 标题   │  每30分钟由AI生成                 │
│  来源 · 时间     │  跨条目关联分析 + 技术走向预测    │
│  ◈ AI摘要       │                                  │
│  ─────────────   │  [标签云] 本期热词               │
│  ...             │  [热度榜] Top 10 话题             │
│                  │                                  │
├──────────────────┴──────────────────────────────────┤
│  筛选: [全部] [媒体] [学术] [社交]  搜索: _______   │
└─────────────────────────────────────────────────────┘
```

**UI 关键特性：**
- 新资讯到达时打字机效果插入（Supabase Realtime）
- 热度条：绿色 ASCII 风格 `████░░`
- AI 摘要高亮色 `#00ccff`，与普通资讯区分
- 趋势报告生成中显示「正在分析...」动画
- 顶部倒计时显示距下次刷新时间

---

## 9. 目录结构

```
ai-frontier/
├── app/
│   ├── page.tsx                  # 主页（SSR）
│   ├── api/
│   │   ├── refresh/route.ts      # Cron 触发的刷新逻辑
│   │   └── articles/route.ts     # 文章查询 API
│   └── layout.tsx
├── lib/
│   ├── ai/
│   │   ├── index.ts              # AIProvider 接口
│   │   ├── claude.ts             # Claude 适配器（含 prompt caching）
│   │   ├── openai.ts             # OpenAI 适配器
│   │   └── deepseek.ts           # DeepSeek 适配器
│   ├── fetchers/
│   │   ├── rss.ts                # RSS 拉取
│   │   ├── arxiv.ts              # arXiv API
│   │   └── twitter.ts            # RapidAPI Twitter
│   ├── supabase.ts               # Supabase 客户端
│   └── heat.ts                   # 热度算法
├── components/
│   ├── ArticleFeed.tsx           # 资讯流
│   ├── InsightPanel.tsx          # 趋势洞察右侧面板
│   ├── HeatBar.tsx               # ASCII 热度条
│   └── LiveIndicator.tsx         # LIVE 状态指示器
├── vercel.json                   # Cron 配置
└── .env.local                    # AI_PROVIDER, API keys
```

---

## 10. Vercel Cron 配置

```json
{
  "crons": [
    {
      "path": "/api/refresh",
      "schedule": "*/30 * * * *"
    }
  ]
}
```
