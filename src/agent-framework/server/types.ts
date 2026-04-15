export type LlmProfile = {
  id: string;
  name: string;
  /** OpenAI-compatible API base, e.g. https://api.openai.com/v1 */
  baseUrl: string;
  apiKey: string;
  model: string;
  /** Extra headers for self-hosted gateways */
  extraHeaders?: Record<string, string>;
};

export type Skill = {
  id: string;
  name: string;
  description: string;
  /** Markdown body executed as injected context / instructions */
  body: string;
  updatedAt: string;
};

export type AgentDefinition = {
  id: string;
  name: string;
  systemPrompt: string;
  profileId: string;
  skillIds: string[];
  /** Max LLM rounds per user message */
  maxSteps: number;
  updatedAt: string;
};

export type RunStatus =
  | "queued"
  | "running"
  | "awaiting_hitl"
  | "completed"
  | "failed"
  | "cancelled";

export type ChatMessage = {
  role: "system" | "user" | "assistant" | "tool";
  content: string;
  name?: string;
  tool_calls?: ToolCall[];
  tool_call_id?: string;
};

export type ToolCall = {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
};

export type RunEvent = {
  id: string;
  runId: string;
  ts: string;
  step: number;
  type:
    | "run_started"
    | "llm_request"
    | "llm_response"
    | "tool_planned"
    | "tool_result"
    | "skill_loaded"
    | "tool_json_leak_nudge"
    | "hitl_required"
    | "hitl_resolved"
    | "run_completed"
    | "run_failed";
  detail: Record<string, unknown>;
};

export type RunRecord = {
  id: string;
  agentId: string;
  profileId: string;
  status: RunStatus;
  createdAt: string;
  updatedAt: string;
  userMessage: string;
  messages: ChatMessage[];
  events: RunEvent[];
  finalAnswer?: string;
  error?: string;
  hitl?: {
    question: string;
    proposedAction?: string;
    toolCallId: string;
  };
};
