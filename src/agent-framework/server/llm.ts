import type { ChatMessage, LlmProfile, ToolCall } from "./types.js";

export type LlmTool = {
  type: "function";
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
};

export type ChatCompletionResult = {
  message: ChatMessage;
  raw: unknown;
};

function buildUrl(base: string, pathSuffix: string) {
  const trimmed = base.replace(/\/+$/, "");
  return `${trimmed}${pathSuffix.startsWith("/") ? "" : "/"}${pathSuffix}`;
}

function llmRequestTimeoutMs(): number {
  const raw = process.env.LLM_REQUEST_TIMEOUT_MS?.trim();
  const n = raw ? Number(raw) : NaN;
  if (Number.isFinite(n) && n >= 1000) return Math.floor(n);
  return 180_000;
}

export async function chatCompletion(
  profile: LlmProfile,
  messages: ChatMessage[],
  tools: LlmTool[]
): Promise<ChatCompletionResult> {
  const url = buildUrl(profile.baseUrl, "/chat/completions");
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(profile.apiKey ? { Authorization: `Bearer ${profile.apiKey}` } : {}),
    ...(profile.extraHeaders ?? {}),
  };

  const body = {
    model: profile.model,
    messages: messages.map((m) => {
      const base: Record<string, unknown> = { role: m.role, content: m.content };
      if (m.role === "assistant" && m.tool_calls?.length) {
        base.tool_calls = m.tool_calls;
      }
      if (m.role === "tool" && m.tool_call_id) {
        base.tool_call_id = m.tool_call_id;
        if (m.name) base.name = m.name;
      }
      return base;
    }),
    tools,
    tool_choice: "auto",
    temperature: 0.2,
  };

  const res = await fetch(url, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(llmRequestTimeoutMs()),
  });
  const raw = (await res.json()) as Record<string, unknown>;
  if (!res.ok) {
    const msg =
      typeof raw.error === "object" && raw.error && "message" in raw.error
        ? String((raw.error as { message?: unknown }).message)
        : JSON.stringify(raw);
    throw new Error(`LLM error ${res.status}: ${msg}`);
  }

  const choice = (raw.choices as Array<Record<string, unknown>> | undefined)?.[0];
  const message = choice?.message as Record<string, unknown> | undefined;
  if (!message) throw new Error("LLM response missing choices[0].message");

  const tool_calls = normalizeToolCalls(message.tool_calls);

  const out: ChatMessage = {
    role: "assistant",
    content: typeof message.content === "string" ? message.content : "",
    ...(tool_calls.length ? { tool_calls } : {}),
  };

  return { message: out, raw };
}

function normalizeToolCalls(raw: unknown): ToolCall[] {
  if (!Array.isArray(raw)) return [];
  const out: ToolCall[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const t = item as Record<string, unknown>;
    const id = typeof t.id === "string" ? t.id : crypto.randomUUID();
    const fn = t.function as Record<string, unknown> | undefined;
    if (!fn) continue;
    const name = typeof fn.name === "string" ? fn.name : "";
    const args = typeof fn.arguments === "string" ? fn.arguments : JSON.stringify(fn.arguments ?? {});
    out.push({ id, type: "function", function: { name, arguments: args } });
  }
  return out;
}

export const frameworkTools: LlmTool[] = [
  {
    type: "function",
    function: {
      name: "invoke_skill",
      description: "Load the full markdown body of a user skill into the thread as tool output.",
      parameters: {
        type: "object",
        properties: {
          skillId: { type: "string" },
          reason: { type: "string", description: "Why this skill is needed" },
        },
        required: ["skillId"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "request_human_input",
      description:
        "Human-in-the-loop: pause until the user approves, rejects, or provides guidance. Do NOT use for simple facts, arithmetic, or general knowledge you can answer yourself — use complete_turn instead.",
      parameters: {
        type: "object",
        properties: {
          question: { type: "string" },
          proposed_action: { type: "string" },
        },
        required: ["question"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "complete_turn",
      description:
        "Finish the run with a final natural-language answer. Prefer this for straightforward Q&A (including simple math) instead of request_human_input.",
      parameters: {
        type: "object",
        properties: {
          answer: { type: "string" },
        },
        required: ["answer"],
      },
    },
  },
];
