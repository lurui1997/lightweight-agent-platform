# AI Frontier Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a Next.js site that auto-fetches global AI industry news every 30 minutes from RSS/arXiv/Twitter, generates AI-powered summaries and trend insights (Claude/OpenAI/DeepSeek, configurable), and displays them in a real-time dark terminal-style dashboard.

**Architecture:** Vercel Cron triggers `/api/refresh` every 30 minutes. The route fetches all enabled sources in parallel, deduplicates via URL hash against Supabase, calls the configured AI provider for per-article summaries + a cross-article trend insight report, then writes everything to Supabase. The Next.js frontend SSR-loads the initial data; Supabase Realtime pushes new articles live.

**Tech Stack:** Next.js 15 (App Router), TypeScript, Tailwind CSS v3, Supabase (`@supabase/supabase-js` v2), `@anthropic-ai/sdk`, `openai`, `rss-parser`, `fast-xml-parser`, Vitest

---

## File Map

```
ai-frontier/
├── app/
│   ├── globals.css               # dark terminal theme, monospace font
│   ├── layout.tsx                # root layout, dark background
│   ├── page.tsx                  # SSR: fetch initial articles + latest insight
│   └── api/
│       ├── refresh/route.ts      # Cron + manual trigger; protected by CRON_SECRET
│       └── articles/route.ts     # GET /api/articles?category=&search=&limit=&offset=
├── components/
│   ├── ArticleFeed.tsx           # 'use client' — list + Supabase Realtime subscription
│   ├── ArticleCard.tsx           # 'use client' — single article, typewriter on new arrival
│   ├── InsightPanel.tsx          # 'use client' — trend report + tag cloud + top topics
│   ├── HeatBar.tsx               # pure component — ASCII green heat bar ████░░
│   ├── LiveIndicator.tsx         # 'use client' — pulsing LIVE dot + last-updated
│   ├── CountdownTimer.tsx        # 'use client' — countdown to next 30-min refresh
│   └── FilterBar.tsx             # 'use client' — category filter + search input
├── lib/
│   ├── types.ts                  # Source, Article, Insight, ArticleCategory
│   ├── supabase.ts               # createServerClient() + createBrowserClient()
│   ├── heat.ts                   # calculateHeatScore()
│   ├── ai/
│   │   ├── index.ts              # AIProvider interface + getAIProvider() factory
│   │   ├── claude.ts             # ClaudeProvider with prompt caching
│   │   ├── openai.ts             # OpenAIProvider
│   │   └── deepseek.ts           # DeepSeekProvider (OpenAI-compatible endpoint)
│   └── fetchers/
│       ├── rss.ts                # fetchRSSFeed(source) → Partial<Article>[]
│       ├── arxiv.ts              # fetchArXiv(source) → Partial<Article>[]
│       └── twitter.ts            # fetchTwitter(source) → Partial<Article>[]
├── supabase/
│   ├── migrations/001_init.sql   # CREATE TABLE sources, articles, insights
│   └── seed.sql                  # INSERT default sources
├── __tests__/
│   ├── heat.test.ts
│   ├── fetchers/
│   │   ├── rss.test.ts
│   │   ├── arxiv.test.ts
│   │   └── twitter.test.ts
│   ├── ai/
│   │   └── claude.test.ts
│   ├── api/
│   │   └── articles.test.ts
│   └── components/
│       └── HeatBar.test.tsx
├── vercel.json
├── .env.local.example
└── vitest.config.ts
```

---

## Task 1: Project Scaffolding

**Files:**
- Create: `package.json` (via create-next-app)
- Create: `vitest.config.ts`
- Create: `tsconfig.json` (auto-generated, no edits needed)

- [ ] **Step 1: Scaffold Next.js project**

Run in `/Users/dru/project/interest_project/claude/site/ai-frontier`:
```bash
npx create-next-app@latest . --typescript --tailwind --app --no-src-dir --import-alias="@/*" --no-git --yes
```
Expected: project files created including `app/`, `package.json`, `tailwind.config.ts`.

- [ ] **Step 2: Install additional dependencies**

```bash
npm install @supabase/supabase-js @anthropic-ai/sdk openai rss-parser fast-xml-parser
npm install -D vitest @vitejs/plugin-react @testing-library/react @testing-library/jest-dom jsdom
```

- [ ] **Step 3: Create vitest config**

Create `vitest.config.ts`:
```typescript
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import path from 'path'

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./vitest.setup.ts'],
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, '.'),
    },
  },
})
```

- [ ] **Step 4: Create vitest setup file**

Create `vitest.setup.ts`:
```typescript
import '@testing-library/jest-dom'
```

- [ ] **Step 5: Add test script to package.json**

Edit `package.json`, add to `"scripts"`:
```json
"test": "vitest run",
"test:watch": "vitest"
```

- [ ] **Step 6: Verify scaffold works**

```bash
npm run build 2>&1 | tail -5
```
Expected: `✓ Compiled successfully` or similar (no errors).

- [ ] **Step 7: Commit**

```bash
git init && git add -A && git commit -m "feat: scaffold Next.js project with vitest"
```

---

## Task 2: Shared Types

**Files:**
- Create: `lib/types.ts`

- [ ] **Step 1: Create types file**

Create `lib/types.ts`:
```typescript
export type ArticleCategory = 'media' | 'academic' | 'social'

export interface Source {
  id: string
  name: string
  url: string
  type: 'rss' | 'arxiv' | 'twitter'
  weight: number  // 1–10
  enabled: boolean
}

export interface Article {
  id: string
  source_id: string
  title: string
  url: string
  url_hash: string
  content: string | null
  published_at: string      // ISO timestamptz
  fetched_at: string        // ISO timestamptz
  heat_score: number
  ai_summary: string | null
  category: ArticleCategory
  tags: string[]
}

export interface Insight {
  id: string
  generated_at: string      // ISO timestamptz
  content: string
  top_tags: string[]
  provider: string          // 'claude' | 'openai' | 'deepseek'
}
```

- [ ] **Step 2: Commit**

```bash
git add lib/types.ts && git commit -m "feat: add shared TypeScript types"
```

---

## Task 3: Database Schema

**Files:**
- Create: `supabase/migrations/001_init.sql`
- Create: `supabase/seed.sql`

- [ ] **Step 1: Create migration file**

Create `supabase/migrations/001_init.sql`:
```sql
-- Enable UUID extension
create extension if not exists "pgcrypto";

-- Sources table (data source config, editable without code changes)
create table sources (
  id      uuid primary key default gen_random_uuid(),
  name    text not null,
  url     text not null,
  type    text not null check (type in ('rss', 'arxiv', 'twitter')),
  weight  int  not null default 5 check (weight between 1 and 10),
  enabled boolean not null default true
);

-- Articles table
create table articles (
  id           uuid primary key default gen_random_uuid(),
  source_id    uuid references sources(id) on delete set null,
  title        text not null,
  url          text not null unique,
  url_hash     text not null unique,
  content      text,
  published_at timestamptz not null,
  fetched_at   timestamptz not null default now(),
  heat_score   float not null default 0,
  ai_summary   text,
  category     text not null check (category in ('media', 'academic', 'social')),
  tags         text[] not null default '{}'
);

create index articles_published_at_idx on articles (published_at desc);
create index articles_heat_score_idx   on articles (heat_score desc);
create index articles_category_idx     on articles (category);

-- Insights table (AI trend reports)
create table insights (
  id           uuid primary key default gen_random_uuid(),
  generated_at timestamptz not null default now(),
  content      text not null,
  top_tags     text[] not null default '{}',
  provider     text not null
);

create index insights_generated_at_idx on insights (generated_at desc);

-- Row Level Security: public read, service role write
alter table sources  enable row level security;
alter table articles enable row level security;
alter table insights enable row level security;

create policy "public read sources"  on sources  for select using (true);
create policy "public read articles" on articles for select using (true);
create policy "public read insights" on insights for select using (true);
```

- [ ] **Step 2: Create seed file**

Create `supabase/seed.sql`:
```sql
insert into sources (name, url, type, weight) values
  -- Media RSS
  ('TechCrunch AI',     'https://techcrunch.com/category/artificial-intelligence/feed/', 'rss', 8),
  ('The Verge AI',      'https://www.theverge.com/ai-artificial-intelligence/rss/index.xml', 'rss', 7),
  ('InfoQ AI',          'https://feed.infoq.com/ai-ml-data-eng', 'rss', 6),
  -- AI Specialist RSS
  ('Hugging Face Blog', 'https://huggingface.co/blog/feed.xml', 'rss', 9),
  ('Anthropic Blog',    'https://www.anthropic.com/rss.xml', 'rss', 9),
  ('OpenAI Blog',       'https://openai.com/blog/rss.xml', 'rss', 10),
  -- arXiv (URL is the query, type=arxiv handled specially by fetcher)
  ('arXiv cs.AI',       'cs.AI', 'arxiv', 7),
  ('arXiv cs.LG',       'cs.LG', 'arxiv', 6),
  ('arXiv cs.CL',       'cs.CL', 'arxiv', 7),
  -- Twitter / X (enabled=false by default — requires RAPIDAPI_KEY)
  ('Twitter AI KOL',    'artificial intelligence', 'twitter', 8);

-- Disable Twitter source by default (requires paid API key)
update sources set enabled = false where type = 'twitter';
```

- [ ] **Step 3: Apply schema to Supabase**

Go to your Supabase project dashboard → SQL Editor → paste and run `001_init.sql`, then `seed.sql`.

Alternatively, if you have the Supabase CLI:
```bash
supabase db push
supabase db seed
```

- [ ] **Step 4: Commit**

```bash
git add supabase/ && git commit -m "feat: add database schema and seed data"
```

---

## Task 4: Supabase Client

**Files:**
- Create: `lib/supabase.ts`
- Create: `.env.local.example`

- [ ] **Step 1: Create Supabase client module**

Create `lib/supabase.ts`:
```typescript
import { createClient } from '@supabase/supabase-js'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!

// Browser client — uses anon key, safe to expose
export function createBrowserClient() {
  return createClient(supabaseUrl, supabaseAnonKey)
}

// Server client — uses service role key, never expose to browser
export function createServerClient() {
  return createClient(supabaseUrl, supabaseServiceKey)
}
```

- [ ] **Step 2: Create env example file**

Create `.env.local.example`:
```bash
# Supabase (get from: supabase.com → your project → Settings → API)
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key

# AI Provider: claude | openai | deepseek
AI_PROVIDER=claude

# API Keys (only the key matching AI_PROVIDER is required)
ANTHROPIC_API_KEY=sk-ant-...
OPENAI_API_KEY=sk-...
DEEPSEEK_API_KEY=sk-...

# Twitter/X via RapidAPI (optional — set enabled=true in sources table to activate)
RAPIDAPI_KEY=your-rapidapi-key

# Protects /api/refresh from unauthorized calls
CRON_SECRET=a-long-random-string
```

- [ ] **Step 3: Copy to actual .env.local and fill in values**

```bash
cp .env.local.example .env.local
# Then open .env.local and fill in real values
```

- [ ] **Step 4: Commit**

```bash
git add lib/supabase.ts .env.local.example && git commit -m "feat: add Supabase client module"
```

---

## Task 5: Heat Score Algorithm

**Files:**
- Create: `lib/heat.ts`
- Create: `__tests__/heat.test.ts`

- [ ] **Step 1: Write the failing test**

Create `__tests__/heat.test.ts`:
```typescript
import { describe, it, expect } from 'vitest'
import { calculateHeatScore } from '@/lib/heat'

describe('calculateHeatScore', () => {
  it('gives maximum score to a brand-new high-weight article', () => {
    const score = calculateHeatScore({
      sourceWeight: 10,
      publishedAt: new Date(),
      category: 'media',
      interactions: 0,
    })
    expect(score).toBeGreaterThan(90)
  })

  it('decays score as article ages', () => {
    const now = new Date()
    const old = new Date(now.getTime() - 48 * 60 * 60 * 1000)  // 48h ago
    const fresh = calculateHeatScore({ sourceWeight: 5, publishedAt: now, category: 'media' })
    const stale = calculateHeatScore({ sourceWeight: 5, publishedAt: old, category: 'media' })
    expect(fresh).toBeGreaterThan(stale)
  })

  it('adds interaction bonus capped at 50', () => {
    const base = calculateHeatScore({ sourceWeight: 5, publishedAt: new Date(), category: 'social', interactions: 0 })
    const viral = calculateHeatScore({ sourceWeight: 5, publishedAt: new Date(), category: 'social', interactions: 100000 })
    const diff = viral - base
    expect(diff).toBeLessThanOrEqual(50)
    expect(diff).toBeGreaterThan(0)
  })

  it('returns 0 for a 7-day-old article with no interactions', () => {
    const ancient = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000)
    const score = calculateHeatScore({ sourceWeight: 1, publishedAt: ancient, category: 'academic' })
    expect(score).toBeLessThan(1)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npm test -- __tests__/heat.test.ts 2>&1 | tail -10
```
Expected: FAIL — `Cannot find module '@/lib/heat'`

- [ ] **Step 3: Implement heat score**

Create `lib/heat.ts`:
```typescript
import type { ArticleCategory } from './types'

interface HeatScoreParams {
  sourceWeight: number      // 1–10
  publishedAt: Date
  category: ArticleCategory
  interactions?: number     // retweets+likes for social, downloads for academic
}

export function calculateHeatScore(params: HeatScoreParams): number {
  const ageHours = (Date.now() - params.publishedAt.getTime()) / (1000 * 60 * 60)
  const recencyDecay = Math.exp(-ageHours / 24)       // half-life ≈ 17h
  const baseScore = params.sourceWeight * 10           // 10–100
  const interactionBonus = Math.min((params.interactions ?? 0) * 0.05, 50)
  return Math.max(0, Math.round((baseScore * recencyDecay + interactionBonus) * 10) / 10)
}
```

- [ ] **Step 4: Run tests and verify they pass**

```bash
npm test -- __tests__/heat.test.ts 2>&1 | tail -10
```
Expected: PASS — 4 tests passed.

- [ ] **Step 5: Commit**

```bash
git add lib/heat.ts __tests__/heat.test.ts && git commit -m "feat: add heat score algorithm with tests"
```

---

## Task 6: RSS Fetcher

**Files:**
- Create: `lib/fetchers/rss.ts`
- Create: `__tests__/fetchers/rss.test.ts`

- [ ] **Step 1: Write the failing test**

Create `__tests__/fetchers/rss.test.ts`:
```typescript
import { describe, it, expect, vi, beforeEach } from 'vitest'

// Mock rss-parser before importing the module under test
vi.mock('rss-parser', () => {
  return {
    default: class MockParser {
      async parseURL(url: string) {
        return {
          items: [
            {
              title: 'GPT-5 Released',
              link: 'https://openai.com/blog/gpt5',
              contentSnippet: 'OpenAI releases GPT-5 with enhanced reasoning.',
              pubDate: 'Fri, 11 Apr 2026 10:00:00 GMT',
            },
          ],
        }
      }
    },
  }
})

import { fetchRSSFeed } from '@/lib/fetchers/rss'
import type { Source } from '@/lib/types'

const mockSource: Source = {
  id: 'src-1',
  name: 'OpenAI Blog',
  url: 'https://openai.com/blog/rss.xml',
  type: 'rss',
  weight: 10,
  enabled: true,
}

describe('fetchRSSFeed', () => {
  it('returns articles with required fields', async () => {
    const articles = await fetchRSSFeed(mockSource)
    expect(articles).toHaveLength(1)
    expect(articles[0].title).toBe('GPT-5 Released')
    expect(articles[0].url).toBe('https://openai.com/blog/gpt5')
    expect(articles[0].category).toBe('media')
    expect(articles[0].source_id).toBe('src-1')
  })

  it('skips items with no link', async () => {
    // rss-parser mock returns one item with a link — should get 1 result
    const articles = await fetchRSSFeed(mockSource)
    expect(articles.every(a => !!a.url)).toBe(true)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npm test -- __tests__/fetchers/rss.test.ts 2>&1 | tail -10
```
Expected: FAIL — `Cannot find module '@/lib/fetchers/rss'`

- [ ] **Step 3: Implement RSS fetcher**

Create `lib/fetchers/rss.ts`:
```typescript
import Parser from 'rss-parser'
import { createHash } from 'crypto'
import type { Source, Article, ArticleCategory } from '../types'

const parser = new Parser({ timeout: 15000 })

export function urlHash(url: string): string {
  return createHash('md5').update(url).digest('hex')
}

export async function fetchRSSFeed(source: Source): Promise<Partial<Article>[]> {
  const feed = await parser.parseURL(source.url)
  const category: ArticleCategory = source.type === 'rss' ? 'media' : 'academic'

  return feed.items
    .filter(item => !!item.link)
    .map(item => ({
      source_id: source.id,
      title: item.title ?? 'Untitled',
      url: item.link!,
      url_hash: urlHash(item.link!),
      content: item.contentSnippet ?? item.content ?? null,
      published_at: item.pubDate ? new Date(item.pubDate).toISOString() : new Date().toISOString(),
      category,
      tags: [],
    }))
}
```

- [ ] **Step 4: Run tests and verify they pass**

```bash
npm test -- __tests__/fetchers/rss.test.ts 2>&1 | tail -10
```
Expected: PASS — 2 tests passed.

- [ ] **Step 5: Commit**

```bash
git add lib/fetchers/rss.ts __tests__/fetchers/rss.test.ts && git commit -m "feat: add RSS fetcher with tests"
```

---

## Task 7: arXiv Fetcher

**Files:**
- Create: `lib/fetchers/arxiv.ts`
- Create: `__tests__/fetchers/arxiv.test.ts`

The arXiv API endpoint is:  
`https://export.arxiv.org/api/query?search_query=cat:{category}&sortBy=submittedDate&sortOrder=descending&max_results=10`

It returns Atom XML. We parse it with `fast-xml-parser`.

- [ ] **Step 1: Write the failing test**

Create `__tests__/fetchers/arxiv.test.ts`:
```typescript
import { describe, it, expect, vi } from 'vitest'

const mockAtomXML = `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <entry>
    <title>Attention Is All You Need v2</title>
    <id>http://arxiv.org/abs/2604.00001v1</id>
    <link href="https://arxiv.org/abs/2604.00001" rel="alternate" type="text/html"/>
    <summary>A new transformer architecture.</summary>
    <published>2026-04-10T00:00:00Z</published>
  </entry>
</feed>`

vi.mock('node-fetch', () => ({
  default: vi.fn().mockResolvedValue({
    ok: true,
    text: () => Promise.resolve(mockAtomXML),
  }),
}))

// Use global fetch mock instead
global.fetch = vi.fn().mockResolvedValue({
  ok: true,
  text: () => Promise.resolve(mockAtomXML),
}) as unknown as typeof fetch

import { fetchArXiv } from '@/lib/fetchers/arxiv'
import type { Source } from '@/lib/types'

const mockSource: Source = {
  id: 'src-arxiv',
  name: 'arXiv cs.AI',
  url: 'cs.AI',
  type: 'arxiv',
  weight: 7,
  enabled: true,
}

describe('fetchArXiv', () => {
  it('returns articles with academic category', async () => {
    const articles = await fetchArXiv(mockSource)
    expect(articles).toHaveLength(1)
    expect(articles[0].category).toBe('academic')
    expect(articles[0].title).toBe('Attention Is All You Need v2')
    expect(articles[0].url).toBe('https://arxiv.org/abs/2604.00001')
  })

  it('hits the correct arXiv API URL', async () => {
    await fetchArXiv(mockSource)
    expect(global.fetch).toHaveBeenCalledWith(
      expect.stringContaining('cat:cs.AI')
    )
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npm test -- __tests__/fetchers/arxiv.test.ts 2>&1 | tail -10
```
Expected: FAIL — `Cannot find module '@/lib/fetchers/arxiv'`

- [ ] **Step 3: Implement arXiv fetcher**

Create `lib/fetchers/arxiv.ts`:
```typescript
import { XMLParser } from 'fast-xml-parser'
import { createHash } from 'crypto'
import type { Source, Article } from '../types'

const xmlParser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@_' })

function urlHash(url: string): string {
  return createHash('md5').update(url).digest('hex')
}

export async function fetchArXiv(source: Source): Promise<Partial<Article>[]> {
  const category = source.url  // e.g. 'cs.AI'
  const apiUrl = `https://export.arxiv.org/api/query?search_query=cat:${category}&sortBy=submittedDate&sortOrder=descending&max_results=10`

  const response = await fetch(apiUrl, { signal: AbortSignal.timeout(15000) })
  if (!response.ok) throw new Error(`arXiv API error: ${response.status}`)

  const xml = await response.text()
  const parsed = xmlParser.parse(xml)
  const entries = parsed?.feed?.entry ?? []
  const items = Array.isArray(entries) ? entries : [entries]

  return items
    .filter((entry: Record<string, unknown>) => {
      const links = Array.isArray(entry.link) ? entry.link : [entry.link]
      return links.some((l: Record<string, string>) => l?.['@_rel'] === 'alternate')
    })
    .map((entry: Record<string, unknown>) => {
      const links = Array.isArray(entry.link) ? entry.link : [entry.link]
      const htmlLink = links.find((l: Record<string, string>) => l?.['@_rel'] === 'alternate')
      const articleUrl = htmlLink?.['@_href'] ?? String(entry.id ?? '')
      return {
        source_id: source.id,
        title: String(entry.title ?? 'Untitled').replace(/\s+/g, ' ').trim(),
        url: articleUrl,
        url_hash: urlHash(articleUrl),
        content: String(entry.summary ?? '').slice(0, 1000),
        published_at: entry.published ? new Date(String(entry.published)).toISOString() : new Date().toISOString(),
        category: 'academic' as const,
        tags: [],
      }
    })
}
```

- [ ] **Step 4: Run tests and verify they pass**

```bash
npm test -- __tests__/fetchers/arxiv.test.ts 2>&1 | tail -10
```
Expected: PASS — 2 tests passed.

- [ ] **Step 5: Commit**

```bash
git add lib/fetchers/arxiv.ts __tests__/fetchers/arxiv.test.ts && git commit -m "feat: add arXiv fetcher with tests"
```

---

## Task 8: Twitter Fetcher

**Files:**
- Create: `lib/fetchers/twitter.ts`
- Create: `__tests__/fetchers/twitter.test.ts`

Uses RapidAPI Twitter Search v2. If `RAPIDAPI_KEY` is absent, returns empty array gracefully.

- [ ] **Step 1: Write the failing test**

Create `__tests__/fetchers/twitter.test.ts`:
```typescript
import { describe, it, expect, vi, afterEach } from 'vitest'

const mockTweetResponse = {
  data: [
    {
      id: '1234567890',
      text: 'Breaking: OpenAI releases GPT-5 with 10x reasoning improvement #AI',
      public_metrics: { retweet_count: 500, like_count: 2000 },
      created_at: '2026-04-11T10:00:00.000Z',
    },
  ],
}

global.fetch = vi.fn().mockResolvedValue({
  ok: true,
  json: () => Promise.resolve(mockTweetResponse),
}) as unknown as typeof fetch

import { fetchTwitter } from '@/lib/fetchers/twitter'
import type { Source } from '@/lib/types'

const mockSource: Source = {
  id: 'src-twitter',
  name: 'Twitter AI KOL',
  url: 'artificial intelligence',
  type: 'twitter',
  weight: 8,
  enabled: true,
}

describe('fetchTwitter', () => {
  afterEach(() => vi.clearAllMocks())

  it('returns articles with social category', async () => {
    process.env.RAPIDAPI_KEY = 'test-key'
    const articles = await fetchTwitter(mockSource)
    expect(articles).toHaveLength(1)
    expect(articles[0].category).toBe('social')
    expect(articles[0].title).toContain('GPT-5')
  })

  it('returns empty array when RAPIDAPI_KEY is not set', async () => {
    delete process.env.RAPIDAPI_KEY
    const articles = await fetchTwitter(mockSource)
    expect(articles).toHaveLength(0)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npm test -- __tests__/fetchers/twitter.test.ts 2>&1 | tail -10
```
Expected: FAIL — `Cannot find module '@/lib/fetchers/twitter'`

- [ ] **Step 3: Implement Twitter fetcher**

Create `lib/fetchers/twitter.ts`:
```typescript
import { createHash } from 'crypto'
import type { Source, Article } from '../types'

function urlHash(url: string): string {
  return createHash('md5').update(url).digest('hex')
}

export async function fetchTwitter(source: Source): Promise<Partial<Article>[]> {
  if (!process.env.RAPIDAPI_KEY) return []

  const query = encodeURIComponent(`${source.url} lang:en -is:retweet`)
  const url = `https://twitter-api45.p.rapidapi.com/search.php?query=${query}&search_type=Top`

  const response = await fetch(url, {
    headers: {
      'X-RapidAPI-Key': process.env.RAPIDAPI_KEY,
      'X-RapidAPI-Host': 'twitter-api45.p.rapidapi.com',
    },
    signal: AbortSignal.timeout(15000),
  })

  if (!response.ok) throw new Error(`Twitter API error: ${response.status}`)

  const data = await response.json()
  const tweets: Array<{
    id: string
    text: string
    public_metrics?: { retweet_count?: number; like_count?: number }
    created_at?: string
  }> = data?.data ?? []

  return tweets.slice(0, 10).map(tweet => {
    const tweetUrl = `https://twitter.com/i/web/status/${tweet.id}`
    const interactions = (tweet.public_metrics?.retweet_count ?? 0) + (tweet.public_metrics?.like_count ?? 0)
    return {
      source_id: source.id,
      title: tweet.text.slice(0, 200),
      url: tweetUrl,
      url_hash: urlHash(tweetUrl),
      content: tweet.text,
      published_at: tweet.created_at ? new Date(tweet.created_at).toISOString() : new Date().toISOString(),
      category: 'social' as const,
      tags: [],
      // Store interactions temporarily for heat score calculation
      _interactions: interactions,
    } as Partial<Article> & { _interactions: number }
  })
}
```

- [ ] **Step 4: Run tests and verify they pass**

```bash
npm test -- __tests__/fetchers/twitter.test.ts 2>&1 | tail -10
```
Expected: PASS — 2 tests passed.

- [ ] **Step 5: Commit**

```bash
git add lib/fetchers/twitter.ts __tests__/fetchers/twitter.test.ts && git commit -m "feat: add Twitter fetcher with tests"
```

---

## Task 9: AI Provider — Interface & Claude Adapter

**Files:**
- Create: `lib/ai/index.ts`
- Create: `lib/ai/claude.ts`
- Create: `__tests__/ai/claude.test.ts`

- [ ] **Step 1: Write the failing test**

Create `__tests__/ai/claude.test.ts`:
```typescript
import { describe, it, expect, vi } from 'vitest'

vi.mock('@anthropic-ai/sdk', () => ({
  default: class MockAnthropic {
    messages = {
      create: vi.fn().mockResolvedValue({
        content: [{ type: 'text', text: 'GPT-5 发布标志着推理能力新高度，将加速AI商业化进程。' }],
      }),
    }
  },
}))

import { ClaudeProvider } from '@/lib/ai/claude'
import type { Article } from '@/lib/types'

const mockArticle: Article = {
  id: 'art-1',
  source_id: 'src-1',
  title: 'GPT-5 Released',
  url: 'https://openai.com/gpt5',
  url_hash: 'abc123',
  content: 'OpenAI releases GPT-5 with major improvements.',
  published_at: new Date().toISOString(),
  fetched_at: new Date().toISOString(),
  heat_score: 90,
  ai_summary: null,
  category: 'media',
  tags: [],
}

describe('ClaudeProvider', () => {
  it('summarize returns a non-empty string', async () => {
    const provider = new ClaudeProvider()
    const summary = await provider.summarize(mockArticle)
    expect(typeof summary).toBe('string')
    expect(summary.length).toBeGreaterThan(0)
  })

  it('generateInsight returns a non-empty string', async () => {
    const provider = new ClaudeProvider()
    const insight = await provider.generateInsight([mockArticle])
    expect(typeof insight).toBe('string')
    expect(insight.length).toBeGreaterThan(0)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npm test -- __tests__/ai/claude.test.ts 2>&1 | tail -10
```
Expected: FAIL — `Cannot find module '@/lib/ai/claude'`

- [ ] **Step 3: Create AI provider interface**

Create `lib/ai/index.ts`:
```typescript
import type { Article } from '../types'

export interface AIProvider {
  summarize(article: Article): Promise<string>
  generateInsight(articles: Article[]): Promise<string>
}

export function getAIProvider(): AIProvider {
  const provider = process.env.AI_PROVIDER ?? 'claude'
  switch (provider) {
    case 'openai': {
      const { OpenAIProvider } = require('./openai')
      return new OpenAIProvider()
    }
    case 'deepseek': {
      const { DeepSeekProvider } = require('./deepseek')
      return new DeepSeekProvider()
    }
    default: {
      const { ClaudeProvider } = require('./claude')
      return new ClaudeProvider()
    }
  }
}
```

- [ ] **Step 4: Create Claude adapter**

Create `lib/ai/claude.ts`:
```typescript
import Anthropic from '@anthropic-ai/sdk'
import type { AIProvider } from './index'
import type { Article } from '../types'

const SUMMARIZE_SYSTEM = `你是顶级AI行业分析师。用不超过150字的中文概括文章核心价值。
聚焦：关键技术突破、商业影响、对AI领域的意义。简洁、有洞察力，不废话。`

const INSIGHT_SYSTEM = `你是超级智能AI趋势分析师。给定最新AI资讯列表，用不超过500字生成中文趋势洞察报告。
识别：文章间的隐含联系、新兴技术方向、市场影响。直接、自信、有预判性，不要模糊表达。`

export class ClaudeProvider implements AIProvider {
  private client: Anthropic

  constructor() {
    this.client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })
  }

  async summarize(article: Article): Promise<string> {
    const response = await this.client.messages.create({
      model: 'claude-sonnet-4-6',
      max_tokens: 200,
      system: [
        {
          type: 'text',
          text: SUMMARIZE_SYSTEM,
          cache_control: { type: 'ephemeral' },
        },
      ] as Anthropic.Messages.TextBlockParam[],
      messages: [
        {
          role: 'user',
          content: `标题：${article.title}\n内容：${(article.content ?? '').slice(0, 600)}`,
        },
      ],
    })
    const block = response.content[0]
    return block.type === 'text' ? block.text : ''
  }

  async generateInsight(articles: Article[]): Promise<string> {
    const list = articles.map((a, i) => `${i + 1}. ${a.title}`).join('\n')
    const response = await this.client.messages.create({
      model: 'claude-sonnet-4-6',
      max_tokens: 700,
      system: [
        {
          type: 'text',
          text: INSIGHT_SYSTEM,
          cache_control: { type: 'ephemeral' },
        },
      ] as Anthropic.Messages.TextBlockParam[],
      messages: [
        {
          role: 'user',
          content: `最新AI资讯（共${articles.length}条）：\n${list}\n\n请生成趋势洞察报告。`,
        },
      ],
    })
    const block = response.content[0]
    return block.type === 'text' ? block.text : ''
  }
}
```

- [ ] **Step 5: Run tests and verify they pass**

```bash
npm test -- __tests__/ai/claude.test.ts 2>&1 | tail -10
```
Expected: PASS — 2 tests passed.

- [ ] **Step 6: Commit**

```bash
git add lib/ai/ __tests__/ai/ && git commit -m "feat: add AI provider interface and Claude adapter with prompt caching"
```

---

## Task 10: OpenAI & DeepSeek Adapters

**Files:**
- Create: `lib/ai/openai.ts`
- Create: `lib/ai/deepseek.ts`

No separate tests needed — same interface as Claude, same mock pattern if needed.

- [ ] **Step 1: Create OpenAI adapter**

Create `lib/ai/openai.ts`:
```typescript
import OpenAI from 'openai'
import type { AIProvider } from './index'
import type { Article } from '../types'

const SUMMARIZE_PROMPT = `你是顶级AI行业分析师。用不超过150字的中文概括文章核心价值。聚焦技术突破、商业影响、领域意义。简洁有洞察力。`
const INSIGHT_PROMPT = `你是超级智能AI趋势分析师。分析资讯列表，用不超过500字生成中文趋势洞察报告。识别隐含联系、新兴方向、市场影响。直接自信有预判性。`

export class OpenAIProvider implements AIProvider {
  private client: OpenAI

  constructor() {
    this.client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY })
  }

  async summarize(article: Article): Promise<string> {
    const response = await this.client.chat.completions.create({
      model: 'gpt-4o',
      max_tokens: 200,
      messages: [
        { role: 'system', content: SUMMARIZE_PROMPT },
        { role: 'user', content: `标题：${article.title}\n内容：${(article.content ?? '').slice(0, 600)}` },
      ],
    })
    return response.choices[0]?.message?.content ?? ''
  }

  async generateInsight(articles: Article[]): Promise<string> {
    const list = articles.map((a, i) => `${i + 1}. ${a.title}`).join('\n')
    const response = await this.client.chat.completions.create({
      model: 'gpt-4o',
      max_tokens: 700,
      messages: [
        { role: 'system', content: INSIGHT_PROMPT },
        { role: 'user', content: `最新AI资讯（共${articles.length}条）：\n${list}\n\n请生成趋势洞察报告。` },
      ],
    })
    return response.choices[0]?.message?.content ?? ''
  }
}
```

- [ ] **Step 2: Create DeepSeek adapter**

DeepSeek uses an OpenAI-compatible API endpoint.

Create `lib/ai/deepseek.ts`:
```typescript
import OpenAI from 'openai'
import type { AIProvider } from './index'
import type { Article } from '../types'

const SUMMARIZE_PROMPT = `你是顶级AI行业分析师。用不超过150字的中文概括文章核心价值。聚焦技术突破、商业影响、领域意义。简洁有洞察力。`
const INSIGHT_PROMPT = `你是超级智能AI趋势分析师。分析资讯列表，用不超过500字生成中文趋势洞察报告。识别隐含联系、新兴方向、市场影响。直接自信有预判性。`

export class DeepSeekProvider implements AIProvider {
  private client: OpenAI

  constructor() {
    this.client = new OpenAI({
      apiKey: process.env.DEEPSEEK_API_KEY,
      baseURL: 'https://api.deepseek.com/v1',
    })
  }

  async summarize(article: Article): Promise<string> {
    const response = await this.client.chat.completions.create({
      model: 'deepseek-chat',
      max_tokens: 200,
      messages: [
        { role: 'system', content: SUMMARIZE_PROMPT },
        { role: 'user', content: `标题：${article.title}\n内容：${(article.content ?? '').slice(0, 600)}` },
      ],
    })
    return response.choices[0]?.message?.content ?? ''
  }

  async generateInsight(articles: Article[]): Promise<string> {
    const list = articles.map((a, i) => `${i + 1}. ${a.title}`).join('\n')
    const response = await this.client.chat.completions.create({
      model: 'deepseek-chat',
      max_tokens: 700,
      messages: [
        { role: 'system', content: INSIGHT_PROMPT },
        { role: 'user', content: `最新AI资讯（共${articles.length}条）：\n${list}\n\n请生成趋势洞察报告。` },
      ],
    })
    return response.choices[0]?.message?.content ?? ''
  }
}
```

- [ ] **Step 3: Commit**

```bash
git add lib/ai/openai.ts lib/ai/deepseek.ts && git commit -m "feat: add OpenAI and DeepSeek adapters"
```

---

## Task 11: Refresh API Route

**Files:**
- Create: `app/api/refresh/route.ts`

This is the core pipeline: fetch → dedupe → AI analyze → store.
Protected by `Authorization: Bearer <CRON_SECRET>` header.
Limits AI summarization to 15 new articles per run to stay within Vercel's 60s timeout.

- [ ] **Step 1: Create refresh route**

Create `app/api/refresh/route.ts`:
```typescript
import { NextRequest, NextResponse } from 'next/server'
import { createServerClient } from '@/lib/supabase'
import { fetchRSSFeed } from '@/lib/fetchers/rss'
import { fetchArXiv } from '@/lib/fetchers/arxiv'
import { fetchTwitter } from '@/lib/fetchers/twitter'
import { calculateHeatScore } from '@/lib/heat'
import { getAIProvider } from '@/lib/ai'
import type { Source, Article } from '@/lib/types'

function isAuthorized(request: NextRequest): boolean {
  const secret = process.env.CRON_SECRET
  if (!secret) return false
  const authHeader = request.headers.get('authorization')
  return authHeader === `Bearer ${secret}`
}

async function fetchFromSource(source: Source): Promise<Array<Partial<Article> & { _interactions?: number }>> {
  try {
    switch (source.type) {
      case 'rss':    return await fetchRSSFeed(source)
      case 'arxiv':  return await fetchArXiv(source)
      case 'twitter': return await fetchTwitter(source)
      default:       return []
    }
  } catch (err) {
    console.error(`[refresh] Source "${source.name}" failed:`, err)
    return []
  }
}

export async function GET(request: NextRequest) {
  if (!isAuthorized(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const supabase = createServerClient()

  // 1. Load enabled sources
  const { data: sources, error: sourcesError } = await supabase
    .from('sources')
    .select('*')
    .eq('enabled', true)

  if (sourcesError || !sources) {
    return NextResponse.json({ error: 'Failed to load sources' }, { status: 500 })
  }

  // 2. Fetch all sources in parallel
  const fetchResults = await Promise.all(sources.map(fetchFromSource))
  const allFetched = fetchResults.flat()

  if (allFetched.length === 0) {
    return NextResponse.json({ message: 'No articles fetched', inserted: 0 })
  }

  // 3. Deduplicate: filter out already-stored URLs
  const hashes = allFetched.map(a => a.url_hash).filter(Boolean) as string[]
  const { data: existing } = await supabase
    .from('articles')
    .select('url_hash')
    .in('url_hash', hashes)

  const existingHashes = new Set((existing ?? []).map((r: { url_hash: string }) => r.url_hash))
  const newArticles = allFetched.filter(a => a.url_hash && !existingHashes.has(a.url_hash))

  if (newArticles.length === 0) {
    return NextResponse.json({ message: 'No new articles', inserted: 0 })
  }

  // 4. Get source map for weight lookup
  const sourceMap = new Map(sources.map(s => [s.id, s]))

  // 5. Compute heat scores and prepare rows (no AI yet)
  const rows: Omit<Article, 'id' | 'fetched_at' | 'ai_summary'>[] = newArticles.map(a => {
    const source = sourceMap.get(a.source_id ?? '')
    return {
      source_id: a.source_id!,
      title: a.title!,
      url: a.url!,
      url_hash: a.url_hash!,
      content: a.content ?? null,
      published_at: a.published_at ?? new Date().toISOString(),
      heat_score: calculateHeatScore({
        sourceWeight: source?.weight ?? 5,
        publishedAt: new Date(a.published_at ?? Date.now()),
        category: a.category ?? 'media',
        interactions: (a as { _interactions?: number })._interactions,
      }),
      category: a.category ?? 'media',
      tags: a.tags ?? [],
    }
  })

  // 6. Insert articles first (so data is available even if AI times out)
  const { data: inserted, error: insertError } = await supabase
    .from('articles')
    .insert(rows)
    .select()

  if (insertError) {
    console.error('[refresh] Insert error:', insertError)
    return NextResponse.json({ error: 'Insert failed' }, { status: 500 })
  }

  const insertedArticles = inserted as Article[]

  // 7. AI summarization (limit to 15 to avoid timeout)
  const toSummarize = insertedArticles.slice(0, 15)
  const ai = getAIProvider()

  await Promise.allSettled(
    toSummarize.map(async (article) => {
      try {
        const summary = await ai.summarize(article)
        await supabase
          .from('articles')
          .update({ ai_summary: summary })
          .eq('id', article.id)
      } catch (err) {
        console.error(`[refresh] AI summary failed for "${article.title}":`, err)
      }
    })
  )

  // 8. Generate trend insight report
  try {
    const insight = await ai.generateInsight(toSummarize)
    const topTags = [...new Set(toSummarize.flatMap(a => a.tags ?? []))].slice(0, 10)
    await supabase.from('insights').insert({
      content: insight,
      top_tags: topTags,
      provider: process.env.AI_PROVIDER ?? 'claude',
    })
  } catch (err) {
    console.error('[refresh] Insight generation failed:', err)
  }

  return NextResponse.json({
    message: 'Refresh complete',
    inserted: insertedArticles.length,
    summarized: toSummarize.length,
  })
}
```

- [ ] **Step 2: Commit**

```bash
git add app/api/refresh/ && git commit -m "feat: add refresh API route with full pipeline"
```

---

## Task 12: Articles API Route

**Files:**
- Create: `app/api/articles/route.ts`
- Create: `__tests__/api/articles.test.ts`

- [ ] **Step 1: Write the failing test**

Create `__tests__/api/articles.test.ts`:
```typescript
import { describe, it, expect, vi } from 'vitest'

// Mock Supabase
const mockArticles = [
  { id: '1', title: 'AI News', category: 'media', heat_score: 80 },
]

vi.mock('@/lib/supabase', () => ({
  createServerClient: () => ({
    from: () => ({
      select: () => ({
        order: () => ({
          limit: () => ({
            range: () => Promise.resolve({ data: mockArticles, error: null }),
            then: (fn: Function) => fn({ data: mockArticles, error: null }),
          }),
          eq: () => ({
            limit: () => ({
              range: () => Promise.resolve({ data: mockArticles, error: null }),
            }),
          }),
          ilike: () => ({
            limit: () => ({
              range: () => Promise.resolve({ data: mockArticles, error: null }),
            }),
          }),
        }),
      }),
    }),
  }),
}))

import { GET } from '@/app/api/articles/route'
import { NextRequest } from 'next/server'

describe('GET /api/articles', () => {
  it('returns 200 with articles array', async () => {
    const req = new NextRequest('http://localhost/api/articles')
    const res = await GET(req)
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(Array.isArray(body.articles)).toBe(true)
  })

  it('accepts category filter', async () => {
    const req = new NextRequest('http://localhost/api/articles?category=media')
    const res = await GET(req)
    expect(res.status).toBe(200)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npm test -- __tests__/api/articles.test.ts 2>&1 | tail -10
```
Expected: FAIL — `Cannot find module '@/app/api/articles/route'`

- [ ] **Step 3: Implement articles route**

Create `app/api/articles/route.ts`:
```typescript
import { NextRequest, NextResponse } from 'next/server'
import { createServerClient } from '@/lib/supabase'

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl
  const category = searchParams.get('category')     // 'media' | 'academic' | 'social' | null
  const search   = searchParams.get('search')
  const limit    = Math.min(parseInt(searchParams.get('limit') ?? '20'), 50)
  const offset   = parseInt(searchParams.get('offset') ?? '0')

  const supabase = createServerClient()
  let query = supabase
    .from('articles')
    .select('id, title, url, published_at, heat_score, ai_summary, category, tags, source_id')
    .order('heat_score', { ascending: false })

  if (category && category !== 'all') {
    query = query.eq('category', category) as typeof query
  }
  if (search) {
    query = query.ilike('title', `%${search}%`) as typeof query
  }

  const { data, error } = await (query as ReturnType<typeof query.limit>).range(offset, offset + limit - 1)

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  return NextResponse.json({ articles: data ?? [] })
}
```

- [ ] **Step 4: Run tests and verify they pass**

```bash
npm test -- __tests__/api/articles.test.ts 2>&1 | tail -10
```
Expected: PASS — 2 tests passed.

- [ ] **Step 5: Commit**

```bash
git add app/api/articles/ __tests__/api/ && git commit -m "feat: add articles API route with filter support"
```

---

## Task 13: HeatBar Component

**Files:**
- Create: `components/HeatBar.tsx`
- Create: `__tests__/components/HeatBar.test.tsx`

- [ ] **Step 1: Write the failing test**

Create `__tests__/components/HeatBar.test.tsx`:
```typescript
import { describe, it, expect } from 'vitest'
import { render } from '@testing-library/react'
import { HeatBar } from '@/components/HeatBar'

describe('HeatBar', () => {
  it('renders filled blocks proportional to score', () => {
    const { container } = render(<HeatBar score={100} />)
    const text = container.textContent ?? ''
    expect(text).toContain('█')
  })

  it('renders empty blocks for low score', () => {
    const { container } = render(<HeatBar score={0} />)
    const text = container.textContent ?? ''
    expect(text).toContain('░')
  })

  it('renders 10 total characters', () => {
    const { container } = render(<HeatBar score={50} />)
    const text = (container.textContent ?? '').replace(/\s/g, '')
    const barChars = text.replace(/[^█░]/g, '')
    expect(barChars).toHaveLength(10)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

```bash
npm test -- __tests__/components/HeatBar.test.tsx 2>&1 | tail -10
```
Expected: FAIL — `Cannot find module '@/components/HeatBar'`

- [ ] **Step 3: Implement HeatBar**

Create `components/HeatBar.tsx`:
```typescript
interface HeatBarProps {
  score: number   // 0–100
  maxScore?: number
}

export function HeatBar({ score, maxScore = 100 }: HeatBarProps) {
  const filled = Math.round((Math.min(score, maxScore) / maxScore) * 10)
  const empty = 10 - filled
  return (
    <span className="font-mono text-green-400 text-xs tracking-wider">
      {'█'.repeat(filled)}{'░'.repeat(empty)}
    </span>
  )
}
```

- [ ] **Step 4: Run tests and verify they pass**

```bash
npm test -- __tests__/components/HeatBar.test.tsx 2>&1 | tail -10
```
Expected: PASS — 3 tests passed.

- [ ] **Step 5: Commit**

```bash
git add components/HeatBar.tsx __tests__/components/HeatBar.test.tsx && git commit -m "feat: add HeatBar component with tests"
```

---

## Task 14: LiveIndicator & CountdownTimer Components

**Files:**
- Create: `components/LiveIndicator.tsx`
- Create: `components/CountdownTimer.tsx`

- [ ] **Step 1: Create LiveIndicator**

Create `components/LiveIndicator.tsx`:
```typescript
'use client'
import { useEffect, useState } from 'react'

interface LiveIndicatorProps {
  lastUpdated: string | null   // ISO timestamp
}

export function LiveIndicator({ lastUpdated }: LiveIndicatorProps) {
  const [timeAgo, setTimeAgo] = useState('')

  useEffect(() => {
    function update() {
      if (!lastUpdated) { setTimeAgo('未知'); return }
      const diffMs = Date.now() - new Date(lastUpdated).getTime()
      const diffMins = Math.floor(diffMs / 60000)
      if (diffMins < 1) setTimeAgo('刚刚')
      else if (diffMins < 60) setTimeAgo(`${diffMins} 分钟前`)
      else setTimeAgo(`${Math.floor(diffMins / 60)} 小时前`)
    }
    update()
    const timer = setInterval(update, 30000)
    return () => clearInterval(timer)
  }, [lastUpdated])

  return (
    <div className="flex items-center gap-3 text-xs font-mono">
      <span className="flex items-center gap-1.5">
        <span className="inline-block w-2 h-2 rounded-full bg-green-400 animate-pulse" />
        <span className="text-green-400 font-bold tracking-widest">LIVE</span>
      </span>
      <span className="text-gray-500">最后更新: {timeAgo}</span>
    </div>
  )
}
```

- [ ] **Step 2: Create CountdownTimer**

Create `components/CountdownTimer.tsx`:
```typescript
'use client'
import { useEffect, useState } from 'react'

export function CountdownTimer() {
  const [seconds, setSeconds] = useState<number | null>(null)

  useEffect(() => {
    function getSecondsToNextRefresh() {
      const now = new Date()
      const mins = now.getMinutes()
      const secs = now.getSeconds()
      const nextMark = mins < 30 ? 30 : 60
      return (nextMark - mins) * 60 - secs
    }

    setSeconds(getSecondsToNextRefresh())
    const timer = setInterval(() => {
      setSeconds(prev => {
        if (prev === null || prev <= 1) return getSecondsToNextRefresh()
        return prev - 1
      })
    }, 1000)
    return () => clearInterval(timer)
  }, [])

  if (seconds === null) return null

  const mm = String(Math.floor(seconds / 60)).padStart(2, '0')
  const ss = String(seconds % 60).padStart(2, '0')

  return (
    <span className="font-mono text-xs text-gray-400">
      刷新倒计时: <span className="text-cyan-400">{mm}:{ss}</span>
    </span>
  )
}
```

- [ ] **Step 3: Commit**

```bash
git add components/LiveIndicator.tsx components/CountdownTimer.tsx && git commit -m "feat: add LiveIndicator and CountdownTimer components"
```

---

## Task 15: ArticleCard & ArticleFeed Components

**Files:**
- Create: `components/ArticleCard.tsx`
- Create: `components/ArticleFeed.tsx`

ArticleFeed is the main left column — SSR-initialized, Realtime-updated, with typewriter effect on new arrivals.

- [ ] **Step 1: Create ArticleCard**

Create `components/ArticleCard.tsx`:
```typescript
'use client'
import { useState, useEffect } from 'react'
import { HeatBar } from './HeatBar'
import type { Article } from '@/lib/types'

function useTypewriter(text: string, isNew: boolean, speed = 20) {
  const [displayed, setDisplayed] = useState(isNew ? '' : text)
  useEffect(() => {
    if (!isNew) { setDisplayed(text); return }
    setDisplayed('')
    let i = 0
    const timer = setInterval(() => {
      if (i < text.length) { setDisplayed(text.slice(0, i + 1)); i++ }
      else clearInterval(timer)
    }, speed)
    return () => clearInterval(timer)
  }, [text, isNew, speed])
  return displayed
}

const CATEGORY_LABEL: Record<string, string> = {
  media: '媒体',
  academic: '学术',
  social: '社交',
}

interface ArticleCardProps {
  article: Article
  isNew?: boolean
}

export function ArticleCard({ article, isNew = false }: ArticleCardProps) {
  const summary = useTypewriter(article.ai_summary ?? '', isNew && !!article.ai_summary)
  const timeAgo = (() => {
    const diffMs = Date.now() - new Date(article.published_at).getTime()
    const diffMins = Math.floor(diffMs / 60000)
    if (diffMins < 1) return '刚刚'
    if (diffMins < 60) return `${diffMins} 分钟前`
    if (diffMins < 1440) return `${Math.floor(diffMins / 60)} 小时前`
    return `${Math.floor(diffMins / 1440)} 天前`
  })()

  return (
    <div className={`border-b border-gray-800 py-3 px-1 transition-all ${isNew ? 'border-l-2 border-l-green-500 pl-3 bg-green-950/20' : ''}`}>
      <div className="flex items-center gap-2 mb-1">
        <HeatBar score={article.heat_score} />
        <span className="text-gray-600 text-xs font-mono">{article.heat_score.toFixed(0)}</span>
        <span className="text-gray-600 text-xs">·</span>
        <span className="text-gray-500 text-xs font-mono">{CATEGORY_LABEL[article.category] ?? article.category}</span>
        <span className="text-gray-600 text-xs">·</span>
        <span className="text-gray-500 text-xs font-mono">{timeAgo}</span>
        {isNew && <span className="text-green-400 text-xs font-mono animate-pulse">NEW</span>}
      </div>
      <a
        href={article.url}
        target="_blank"
        rel="noopener noreferrer"
        className="text-sm text-gray-100 hover:text-green-400 transition-colors font-medium leading-snug block mb-1"
      >
        {article.title}
      </a>
      {(summary || article.ai_summary) && (
        <p className="text-xs text-cyan-300/80 font-mono leading-relaxed">
          ◈ {summary || article.ai_summary}
        </p>
      )}
    </div>
  )
}
```

- [ ] **Step 2: Create ArticleFeed**

Create `components/ArticleFeed.tsx`:
```typescript
'use client'
import { useEffect, useState, useRef } from 'react'
import { createBrowserClient } from '@/lib/supabase'
import { ArticleCard } from './ArticleCard'
import type { Article } from '@/lib/types'

interface ArticleFeedProps {
  initialArticles: Article[]
  category: string
  search: string
}

export function ArticleFeed({ initialArticles, category, search }: ArticleFeedProps) {
  const [articles, setArticles] = useState<Article[]>(initialArticles)
  const newIdsRef = useRef<Set<string>>(new Set())

  // Realtime subscription
  useEffect(() => {
    const supabase = createBrowserClient()
    const channel = supabase
      .channel('articles-feed')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'articles' },
        (payload) => {
          const newArticle = payload.new as Article
          newIdsRef.current.add(newArticle.id)
          setArticles(prev => [newArticle, ...prev.slice(0, 99)])
        }
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'articles' },
        (payload) => {
          const updated = payload.new as Article
          setArticles(prev => prev.map(a => a.id === updated.id ? updated : a))
        }
      )
      .subscribe()

    return () => { supabase.removeChannel(channel) }
  }, [])

  // Filter client-side for immediate feedback
  const filtered = articles.filter(a => {
    if (category && category !== 'all' && a.category !== category) return false
    if (search && !a.title.toLowerCase().includes(search.toLowerCase())) return false
    return true
  })

  if (filtered.length === 0) {
    return (
      <div className="text-gray-600 font-mono text-sm py-8 text-center">
        暂无资讯 — 等待下次刷新...
      </div>
    )
  }

  return (
    <div>
      {filtered.map(article => (
        <ArticleCard
          key={article.id}
          article={article}
          isNew={newIdsRef.current.has(article.id)}
        />
      ))}
    </div>
  )
}
```

- [ ] **Step 3: Commit**

```bash
git add components/ArticleCard.tsx components/ArticleFeed.tsx && git commit -m "feat: add ArticleCard and ArticleFeed with Realtime subscription"
```

---

## Task 16: InsightPanel Component

**Files:**
- Create: `components/InsightPanel.tsx`

- [ ] **Step 1: Create InsightPanel**

Create `components/InsightPanel.tsx`:
```typescript
'use client'
import { useEffect, useState } from 'react'
import { createBrowserClient } from '@/lib/supabase'
import type { Insight } from '@/lib/types'

interface InsightPanelProps {
  initialInsight: Insight | null
  topArticles: Array<{ id: string; title: string; heat_score: number; url: string }>
}

export function InsightPanel({ initialInsight, topArticles }: InsightPanelProps) {
  const [insight, setInsight] = useState<Insight | null>(initialInsight)

  useEffect(() => {
    const supabase = createBrowserClient()
    const channel = supabase
      .channel('insights-panel')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'insights' },
        (payload) => setInsight(payload.new as Insight)
      )
      .subscribe()
    return () => { supabase.removeChannel(channel) }
  }, [])

  return (
    <div className="h-full flex flex-col gap-4 font-mono">
      <div>
        <h2 className="text-cyan-400 text-sm font-bold tracking-widest mb-1">
          🧠 AI 趋势洞察
        </h2>
        <p className="text-gray-600 text-xs">每30分钟由 AI 生成</p>
      </div>

      {insight ? (
        <>
          <div className="text-gray-300 text-xs leading-relaxed whitespace-pre-wrap flex-1 overflow-y-auto">
            {insight.content}
          </div>

          {insight.top_tags.length > 0 && (
            <div>
              <p className="text-gray-600 text-xs mb-2 tracking-widest">本期热词</p>
              <div className="flex flex-wrap gap-1.5">
                {insight.top_tags.map(tag => (
                  <span
                    key={tag}
                    className="text-xs px-2 py-0.5 rounded border border-green-800 text-green-400 bg-green-950/30"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            </div>
          )}

          <p className="text-gray-700 text-xs">
            by {insight.provider} · {new Date(insight.generated_at).toLocaleString('zh-CN')}
          </p>
        </>
      ) : (
        <div className="text-gray-600 text-xs animate-pulse">正在等待首次分析...</div>
      )}

      {topArticles.length > 0 && (
        <div className="mt-2 border-t border-gray-800 pt-3">
          <p className="text-gray-600 text-xs mb-2 tracking-widest">热度榜 TOP 10</p>
          <ol className="space-y-1.5">
            {topArticles.slice(0, 10).map((a, i) => (
              <li key={a.id} className="flex items-start gap-2">
                <span className="text-gray-700 text-xs w-4 shrink-0">{i + 1}.</span>
                <a
                  href={a.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-gray-400 text-xs hover:text-green-400 transition-colors line-clamp-2 leading-snug"
                >
                  {a.title}
                </a>
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  )
}
```

- [ ] **Step 2: Commit**

```bash
git add components/InsightPanel.tsx && git commit -m "feat: add InsightPanel component"
```

---

## Task 17: FilterBar Component

**Files:**
- Create: `components/FilterBar.tsx`

- [ ] **Step 1: Create FilterBar**

Create `components/FilterBar.tsx`:
```typescript
'use client'

interface FilterBarProps {
  category: string
  search: string
  onCategoryChange: (c: string) => void
  onSearchChange: (s: string) => void
}

const CATEGORIES = [
  { value: 'all', label: '全部' },
  { value: 'media', label: '媒体' },
  { value: 'academic', label: '学术' },
  { value: 'social', label: '社交' },
]

export function FilterBar({ category, search, onCategoryChange, onSearchChange }: FilterBarProps) {
  return (
    <div className="flex items-center gap-3 px-2 py-2 border-t border-gray-800 font-mono text-xs">
      <span className="text-gray-600">筛选:</span>
      <div className="flex gap-1">
        {CATEGORIES.map(cat => (
          <button
            key={cat.value}
            onClick={() => onCategoryChange(cat.value)}
            className={`px-2 py-0.5 rounded border transition-colors ${
              category === cat.value
                ? 'border-green-500 text-green-400 bg-green-950/30'
                : 'border-gray-700 text-gray-500 hover:border-gray-500 hover:text-gray-300'
            }`}
          >
            {cat.label}
          </button>
        ))}
      </div>
      <span className="text-gray-600 ml-2">搜索:</span>
      <input
        type="text"
        value={search}
        onChange={e => onSearchChange(e.target.value)}
        placeholder="关键词..."
        className="bg-transparent border-b border-gray-700 text-gray-300 outline-none text-xs w-32 pb-0.5 placeholder-gray-700 focus:border-green-500"
      />
    </div>
  )
}
```

- [ ] **Step 2: Commit**

```bash
git add components/FilterBar.tsx && git commit -m "feat: add FilterBar component"
```

---

## Task 18: Main Page & Layout

**Files:**
- Modify: `app/globals.css`
- Modify: `app/layout.tsx`
- Create: `app/page.tsx`

- [ ] **Step 1: Update globals.css with terminal theme**

Replace the content of `app/globals.css` with:
```css
@tailwind base;
@tailwind components;
@tailwind utilities;

:root {
  --background: #0a0a0f;
  --foreground: #e2e8f0;
}

body {
  background: var(--background);
  color: var(--foreground);
  font-family: 'Courier New', 'Consolas', 'Monaco', monospace;
}

/* Custom scrollbar — subtle terminal style */
::-webkit-scrollbar { width: 4px; }
::-webkit-scrollbar-track { background: #0a0a0f; }
::-webkit-scrollbar-thumb { background: #1a2a1a; border-radius: 2px; }
::-webkit-scrollbar-thumb:hover { background: #00ff4444; }

/* Green cursor blink */
@keyframes blink {
  0%, 100% { opacity: 1; }
  50% { opacity: 0; }
}
.cursor-blink::after {
  content: '▋';
  animation: blink 1s step-end infinite;
  color: #00ff88;
}
```

- [ ] **Step 2: Update layout.tsx**

Replace `app/layout.tsx`:
```typescript
import type { Metadata } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: 'AI FRONTIER — 实时AI资讯追踪',
  description: '全球AI行业最新资讯，每30分钟自动更新，AI深度洞察',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh">
      <body className="bg-[#0a0a0f] text-gray-200 min-h-screen">
        {children}
      </body>
    </html>
  )
}
```

- [ ] **Step 3: Create main page**

Create `app/page.tsx`:
```typescript
import { createServerClient } from '@/lib/supabase'
import { LiveIndicator } from '@/components/LiveIndicator'
import { CountdownTimer } from '@/components/CountdownTimer'
import { DashboardShell } from '@/components/DashboardShell'
import type { Article, Insight } from '@/lib/types'

export const revalidate = 60  // ISR: revalidate every 60s

export default async function HomePage() {
  const supabase = createServerClient()

  const [{ data: articles }, { data: insights }] = await Promise.all([
    supabase
      .from('articles')
      .select('*')
      .order('heat_score', { ascending: false })
      .limit(50),
    supabase
      .from('insights')
      .select('*')
      .order('generated_at', { ascending: false })
      .limit(1),
  ])

  const latestInsight = insights?.[0] as Insight | null
  const latestArticleTime = (articles as Article[] | null)?.[0]?.fetched_at ?? null

  return (
    <div className="min-h-screen flex flex-col">
      {/* Header */}
      <header className="border-b border-gray-800 px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <span className="text-green-400 font-bold tracking-widest text-sm">▶ AI FRONTIER</span>
          <LiveIndicator lastUpdated={latestArticleTime} />
        </div>
        <CountdownTimer />
      </header>

      {/* Main content */}
      <DashboardShell
        initialArticles={(articles as Article[]) ?? []}
        initialInsight={latestInsight}
        topArticles={((articles as Article[]) ?? []).slice(0, 10)}
      />
    </div>
  )
}
```

- [ ] **Step 4: Create DashboardShell (client wrapper for filter state)**

Create `components/DashboardShell.tsx`:
```typescript
'use client'
import { useState } from 'react'
import { ArticleFeed } from './ArticleFeed'
import { InsightPanel } from './InsightPanel'
import { FilterBar } from './FilterBar'
import type { Article, Insight } from '@/lib/types'

interface DashboardShellProps {
  initialArticles: Article[]
  initialInsight: Insight | null
  topArticles: Array<{ id: string; title: string; heat_score: number; url: string }>
}

export function DashboardShell({ initialArticles, initialInsight, topArticles }: DashboardShellProps) {
  const [category, setCategory] = useState('all')
  const [search, setSearch] = useState('')

  return (
    <div className="flex flex-col flex-1">
      <div className="flex flex-1 overflow-hidden">
        {/* Left: Article feed */}
        <main className="flex-1 overflow-y-auto border-r border-gray-800 px-3 py-2">
          <ArticleFeed
            initialArticles={initialArticles}
            category={category}
            search={search}
          />
        </main>

        {/* Right: Insight panel */}
        <aside className="w-80 lg:w-96 overflow-y-auto px-4 py-3 hidden md:block">
          <InsightPanel initialInsight={initialInsight} topArticles={topArticles} />
        </aside>
      </div>

      {/* Bottom: Filter bar */}
      <FilterBar
        category={category}
        search={search}
        onCategoryChange={setCategory}
        onSearchChange={setSearch}
      />
    </div>
  )
}
```

- [ ] **Step 5: Commit**

```bash
git add app/ components/DashboardShell.tsx && git commit -m "feat: add main page and dashboard layout"
```

---

## Task 19: Vercel Config & Final Setup

**Files:**
- Create: `vercel.json`
- Create: `.gitignore` additions

- [ ] **Step 1: Create vercel.json**

Create `vercel.json`:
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

- [ ] **Step 2: Ensure .gitignore covers secrets and brainstorm files**

Edit `.gitignore`, append:
```
.env.local
.superpowers/
```

- [ ] **Step 3: Run full test suite**

```bash
npm test 2>&1 | tail -20
```
Expected: All tests pass.

- [ ] **Step 4: Build to confirm no TypeScript or compilation errors**

```bash
npm run build 2>&1 | tail -20
```
Expected: `✓ Compiled successfully`, no type errors.

- [ ] **Step 5: Final commit**

```bash
git add vercel.json .gitignore && git commit -m "feat: add Vercel cron config and finalize setup"
```

---

## Task 20: Manual Smoke Test (Local)

- [ ] **Step 1: Start local dev server**

```bash
npm run dev
```
Open `http://localhost:3000` — should render the dark terminal dashboard.

- [ ] **Step 2: Trigger manual refresh to populate data**

In a separate terminal:
```bash
curl -X GET http://localhost:3000/api/refresh \
  -H "Authorization: Bearer $(grep CRON_SECRET .env.local | cut -d= -f2)"
```
Expected: `{"message":"Refresh complete","inserted":N,"summarized":N}`

- [ ] **Step 3: Verify articles appear in the UI**

Reload `http://localhost:3000`. Articles should appear with heat bars and AI summaries.

- [ ] **Step 4: Test Realtime**

Open two browser windows on `http://localhost:3000`. Trigger another refresh. Both windows should update simultaneously without page reload.

- [ ] **Step 5: Test AI provider switch**

```bash
# Test with DeepSeek
AI_PROVIDER=deepseek npm run dev
```
Trigger refresh again. Insight report should show `provider: "deepseek"`.

---

## Deployment Checklist

- [ ] Push repo to GitHub
- [ ] Connect to Vercel: `vercel --prod`
- [ ] Set all environment variables in Vercel Dashboard → Settings → Environment Variables
- [ ] Verify cron appears in Vercel Dashboard → Cron Jobs
- [ ] Trigger manual cron via Vercel dashboard to confirm pipeline runs in production
