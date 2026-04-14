import fs from "node:fs/promises";
import path from "node:path";
import type { AgentDefinition, LlmProfile, RunRecord, Skill } from "./types.js";

const DATA_DIR = process.env.AGENT_PLATFORM_DATA ?? path.join(process.cwd(), "data");

async function ensureDir(dir: string) {
  await fs.mkdir(dir, { recursive: true });
}

async function readJson<T>(file: string, fallback: T): Promise<T> {
  try {
    const raw = await fs.readFile(file, "utf8");
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

async function writeJson(file: string, value: unknown) {
  await ensureDir(path.dirname(file));
  await fs.writeFile(file, JSON.stringify(value, null, 2), "utf8");
}

const paths = {
  profiles: () => path.join(DATA_DIR, "profiles.json"),
  skills: () => path.join(DATA_DIR, "skills.json"),
  agents: () => path.join(DATA_DIR, "agents.json"),
  run: (id: string) => path.join(DATA_DIR, "runs", `${id}.json`),
  runsIndex: () => path.join(DATA_DIR, "runs-index.json"),
};

export const store = {
  dataDir: DATA_DIR,

  async listProfiles(): Promise<LlmProfile[]> {
    return readJson(paths.profiles(), []);
  },

  async saveProfiles(items: LlmProfile[]) {
    await writeJson(paths.profiles(), items);
  },

  async listSkills(): Promise<Skill[]> {
    return readJson(paths.skills(), []);
  },

  async saveSkills(items: Skill[]) {
    await writeJson(paths.skills(), items);
  },

  async listAgents(): Promise<AgentDefinition[]> {
    return readJson(paths.agents(), []);
  },

  async saveAgents(items: AgentDefinition[]) {
    await writeJson(paths.agents(), items);
  },

  async getRun(id: string): Promise<RunRecord | null> {
    const r = await readJson<RunRecord | null>(paths.run(id), null);
    return r;
  },

  async saveRun(run: RunRecord) {
    await writeJson(paths.run(run.id), run);
    const index = await readJson<string[]>(paths.runsIndex(), []);
    if (!index.includes(run.id)) {
      index.unshift(run.id);
      await writeJson(paths.runsIndex(), index.slice(0, 500));
    }
  },

  async listRunIds(): Promise<string[]> {
    return readJson(paths.runsIndex(), []);
  },
};

export async function seedDefaults() {
  await ensureDir(DATA_DIR);
  const profiles = await store.listProfiles();

  if (profiles.length === 0) {
    const now = new Date().toISOString();
    const useOllama =
      process.env.AGENT_DEFAULT_PROVIDER === "ollama" || Boolean(process.env.OLLAMA_MODEL?.trim());
    const ollamaBase =
      process.env.OLLAMA_BASE_URL?.trim() || "http://127.0.0.1:11434/v1";
    const ollamaModel = process.env.OLLAMA_MODEL?.trim() || "llama3.2:3b";

    await store.saveProfiles([
      useOllama
        ? {
            id: "default",
            name: "Ollama (local)",
            baseUrl: ollamaBase,
            apiKey: "",
            model: ollamaModel,
          }
        : {
            id: "default",
            name: "Default (OpenAI-compatible)",
            baseUrl: "https://api.openai.com/v1",
            apiKey: "",
            model: "gpt-4o-mini",
          },
    ]);
    await store.saveSkills([
      {
        id: "skill-basics",
        name: "Basics",
        description: "通用工作方式：先澄清目标，再分步执行，最后总结。",
        body: "在执行任务时：\n1. 用简短步骤思考\n2. 需要人类确认时使用 request_human_input\n3. 需要额外指令时调用 invoke_skill 加载技能全文\n",
        updatedAt: now,
      },
    ]);
    await store.saveAgents([
      {
        id: "agent-default",
        name: "Default agent",
        systemPrompt:
          "你是一个可靠的助手。需要用户确认或存在风险时，调用 request_human_input。需要遵循特定流程时，用 invoke_skill 加载对应技能。",
        profileId: "default",
        skillIds: ["skill-basics"],
        maxSteps: 12,
        updatedAt: now,
      },
    ]);
  }
}
