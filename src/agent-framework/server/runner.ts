import { nowCst8Iso, nowCst8IsoSeconds } from "./cst8.js";
import { emitRunEvent } from "./eventBus.js";
import { chatCompletion, frameworkTools } from "./llm.js";
import { store } from "./store.js";
import type {
  AgentDefinition,
  ChatMessage,
  LlmProfile,
  RunEvent,
  RunRecord,
  RunStatus,
  Skill,
  ToolCall,
} from "./types.js";

type HitlPayload = { approved: boolean; message?: string };

const hitlWaiters = new Map<string, (v: HitlPayload) => void>();

export function resolveHitl(runId: string, payload: HitlPayload) {
  const fn = hitlWaiters.get(runId);
  if (fn) {
    hitlWaiters.delete(runId);
    fn(payload);
  }
}

function ev(runId: string, step: number, type: RunEvent["type"], detail: Record<string, unknown>): RunEvent {
  return { id: crypto.randomUUID(), runId, ts: nowCst8Iso(), step, type, detail };
}

function skillCatalog(skills: Skill[]) {
  return skills
    .map((s) => `- ${s.id}: ${s.name} — ${s.description}`)
    .join("\n");
}

function buildSystemPrompt(agent: AgentDefinition, skills: Skill[]) {
  const catalog = skillCatalog(skills);
  return [
    agent.systemPrompt.trim(),
    "",
    "可用技能目录（invoke_skill 使用 id）：",
    catalog || "(暂无技能)",
    "",
    "工具约定：",
    "- invoke_skill: 需要遵循某条技能全文时调用。",
    "- request_human_input: 仅在确实缺关键信息、存在实质风险、或必须人工批准的操作时使用；不要用于可直接作答的事实、口算/简单计算、常识与一般问答。",
    "- complete_turn: 给出最终答复时调用；能直接回答时应优先用本工具结束，而不是 request_human_input。",
    "- 在 invoke_skill 的工具结果出现后：下一步必须调用 complete_turn(answer: \"…\") 结束；禁止仅在 assistant 正文中输出 {\"name\":…}、{\"parameters\":…} 等函数 JSON 代替答复。",
  ].join("\n");
}

/** 小模型常在 tool 轮之后把伪工具调用写进 content；不能当作最终用户可见答案。 */
function looksLikeToolCallJsonLeak(content: string): boolean {
  const t = content.trim();
  if (!t.startsWith("{")) return false;
  try {
    const o = JSON.parse(t) as Record<string, unknown>;
    if (typeof o !== "object" || o === null) return false;
    const name = o.name;
    if (typeof name === "string" && ["invoke_skill", "complete_turn", "request_human_input"].includes(name)) {
      return true;
    }
    if ("parameters" in o && o.parameters !== null && typeof o.parameters === "object") {
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

async function appendEvent(run: RunRecord, event: RunEvent) {
  run.events.push(event);
  run.updatedAt = nowCst8IsoSeconds();
  await store.saveRun(run);
  emitRunEvent(event);
}

function safeJsonParse(s: string): Record<string, unknown> {
  try {
    return JSON.parse(s) as Record<string, unknown>;
  } catch {
    return {};
  }
}

function runStatus(run: RunRecord): RunStatus {
  return run.status as RunStatus;
}

/** OpenAI 官方域名需要 API Key；本地 Ollama / 自建网关通常不需要。 */
function likelyOpenAiHostedEndpoint(baseUrl: string): boolean {
  try {
    const host = new URL(baseUrl).hostname.toLowerCase();
    return host === "openai.com" || host.endsWith(".openai.com");
  } catch {
    return /\bopenai\.com\b/i.test(baseUrl);
  }
}

/**
 * 服务启动时续跑仍标记为 queued/running 的记录（例如崩溃、重启或旧版本无 LLM 超时导致永久挂起）。
 */
export async function resumeStaleRunsOnStartup() {
  const ids = await store.listRunIds();
  for (const id of ids) {
    const run = await store.getRun(id);
    if (!run) continue;
    if (run.status === "queued" || run.status === "running") {
      void executeRun(id);
    }
  }
}

export async function executeRun(runId: string) {
  const run = await store.getRun(runId);
  if (!run || run.status === "completed") return;

  const agents = await store.listAgents();
  const profiles = await store.listProfiles();
  const allSkills = await store.listSkills();

  const agent = agents.find((a) => a.id === run.agentId);
  const profile = profiles.find((p) => p.id === run.profileId);
  if (!agent || !profile) {
    run.status = "failed";
    run.error = !agent ? "Agent not found" : "LLM profile not found";
    await appendEvent(run, ev(runId, 0, "run_failed", { error: run.error }));
    return;
  }

  const selectedSkills = allSkills.filter((s) => agent.skillIds.includes(s.id));
  const system = buildSystemPrompt(agent, selectedSkills);

  const messages: ChatMessage[] = [
    { role: "system", content: system },
    ...run.messages.filter((m) => m.role !== "system"),
  ];

  run.status = "running";
  run.hitl = undefined;
  await store.saveRun(run);

  let step = run.events.filter((e) => e.type === "llm_request").length;
  const started = run.events.some((e) => e.type === "run_started");
  let toolJsonLeakNudges = 0;

  try {
    if (!started) {
      await appendEvent(run, ev(runId, step, "run_started", { agentId: agent.id, profileId: profile.id }));
    }

    for (let round = 0; round < agent.maxSteps; round++) {
      if (runStatus(run) === "completed") return;
      if (!profile.apiKey?.trim() && likelyOpenAiHostedEndpoint(profile.baseUrl)) {
        throw new Error(
          "当前 baseUrl 指向 OpenAI 官方接口，但未填写 API Key。若使用本地 Ollama，请在「模型配置」中将 baseUrl 改为 http://127.0.0.1:11434/v1（Docker 内访问宿主机可用 http://host.docker.internal:11434/v1），模型名与 ollama list 一致；若使用 OpenAI，请填写 API Key。"
        );
      }

      await appendEvent(
        run,
        ev(runId, step, "llm_request", {
          model: profile.model,
          baseUrl: profile.baseUrl,
          messageCount: messages.length,
        })
      );

      const completion = await chatCompletion(profile, messages, frameworkTools);

      await appendEvent(
        run,
        ev(runId, step, "llm_response", {
          content: completion.message.content,
          tool_calls: completion.message.tool_calls?.map((t) => ({
            name: t.function.name,
            arguments: safeJsonParse(t.function.arguments),
          })),
        })
      );

      const assistantMsg = completion.message;
      messages.push(assistantMsg);
      run.messages = [
        { role: "system", content: system },
        ...messages.filter((m) => m.role !== "system"),
      ];
      await store.saveRun(run);

      const calls = assistantMsg.tool_calls ?? [];
      if (calls.length === 0) {
        const raw = assistantMsg.content ?? "";
        const content = raw.trim();
        const prior = messages.length >= 2 ? messages[messages.length - 2] : undefined;
        const afterTool = prior?.role === "tool";
        const leak = content && looksLikeToolCallJsonLeak(raw);
        if (afterTool && leak && toolJsonLeakNudges < 2) {
          toolJsonLeakNudges += 1;
          await appendEvent(
            run,
            ev(runId, step, "tool_json_leak_nudge", {
              note: "模型在工具结果后输出了伪函数 JSON，已插入纠偏提示并继续对话。",
            })
          );
          messages.push({
            role: "user",
            content:
              "【框架纠偏】上一条 assistant 消息疑似把工具调用写进了正文。请改为调用 complete_turn，在参数 answer 中写入对用户的完整自然语言答复（不要输出 JSON 或函数名）。",
          });
          run.messages = [
            { role: "system", content: system },
            ...messages.filter((m) => m.role !== "system"),
          ];
          await store.saveRun(run);
          step += 1;
          continue;
        }
        const answer = content || "(empty model output)";
        run.status = "completed";
        run.finalAnswer = answer;
        await appendEvent(run, ev(runId, step, "run_completed", { answer }));
        return;
      }

      for (const call of calls) {
        if (runStatus(run) === "completed") return;

        await appendEvent(
          run,
          ev(runId, step, "tool_planned", {
            name: call.function.name,
            arguments: safeJsonParse(call.function.arguments),
          })
        );

        const toolText = await handleToolCall({
          run,
          agent,
          profile,
          allSkills,
          step,
          call,
          messages,
          system,
        });

        if (toolText === "__HITL__") {
          return;
        }

        messages.push({
          role: "tool",
          tool_call_id: call.id,
          name: call.function.name,
          content: toolText,
        });

        run.messages = [
          { role: "system", content: system },
          ...messages.filter((m) => m.role !== "system"),
        ];
        await store.saveRun(run);

        if (runStatus(run) === "completed") return;
      }

      step += 1;
    }

    run.status = "failed";
    run.error = "超过 maxSteps，未收到 complete_turn。";
    await appendEvent(run, ev(runId, step, "run_failed", { error: run.error }));
  } catch (e) {
    run.status = "failed";
    const raw = e instanceof Error ? e.message : String(e);
    const name = e instanceof Error ? e.name : "";
    const aborted =
      name === "AbortError" ||
      name === "TimeoutError" ||
      /aborted|timeout|timed out/i.test(raw);
    run.error = aborted
      ? `LLM 请求超时或中断（${raw}）。可检查模型服务是否可达，或通过环境变量 LLM_REQUEST_TIMEOUT_MS（毫秒，默认 180000）调大超时。`
      : raw;
    await appendEvent(run, ev(runId, step, "run_failed", { error: run.error }));
  }
}

async function handleToolCall(opts: {
  run: RunRecord;
  agent: AgentDefinition;
  profile: LlmProfile;
  allSkills: Skill[];
  step: number;
  call: ToolCall;
  messages: ChatMessage[];
  system: string;
}): Promise<string> {
  const { run, allSkills, step, call, messages, system } = opts;
  const name = call.function.name;
  const args = safeJsonParse(call.function.arguments);

  if (name === "complete_turn") {
    const answer = typeof args.answer === "string" ? args.answer : "";
    run.status = "completed";
    run.finalAnswer = answer;
    await appendEvent(run, ev(run.id, step, "tool_result", { name, answer }));
    await appendEvent(run, ev(run.id, step, "run_completed", { answer }));
    return answer;
  }

  if (name === "invoke_skill") {
    const skillId = typeof args.skillId === "string" ? args.skillId : "";
    const skill = allSkills.find((s) => s.id === skillId);
    const body = skill
      ? skill.body
      : `错误：找不到技能 ${skillId}。可用：${allSkills.map((s) => s.id).join(", ")}`;
    await appendEvent(
      run,
      ev(run.id, step, "skill_loaded", { skillId, found: Boolean(skill), chars: body.length })
    );
    await appendEvent(run, ev(run.id, step, "tool_result", { name, skillId, preview: body.slice(0, 400) }));
    return body;
  }

  if (name === "request_human_input") {
    const question = typeof args.question === "string" ? args.question : "需要你的确认。";
    const proposed =
      typeof args.proposed_action === "string" ? args.proposed_action : undefined;
    run.status = "awaiting_hitl";
    run.hitl = { question, proposedAction: proposed, toolCallId: call.id };
    await store.saveRun(run);
    await appendEvent(
      run,
      ev(run.id, step, "hitl_required", { question, proposed_action: proposed, toolCallId: call.id })
    );

    const payload = await new Promise<HitlPayload>((resolve) => {
      hitlWaiters.set(run.id, resolve);
    });

    run.status = "running";
    run.hitl = undefined;
    await appendEvent(
      run,
      ev(run.id, step, "hitl_resolved", {
        approved: payload.approved,
        message: payload.message ?? "",
      })
    );

    const feedback =
      payload.approved
        ? `用户批准。${payload.message ? `补充说明：${payload.message}` : ""}`
        : `用户拒绝或要求修改。${payload.message ? `说明：${payload.message}` : "请调整方案后再继续。"}`;

    await appendEvent(run, ev(run.id, step, "tool_result", { name, feedback }));
    messages.push({
      role: "tool",
      tool_call_id: call.id,
      name,
      content: feedback,
    });
    run.messages = [
      { role: "system", content: system },
      ...messages.filter((m) => m.role !== "system"),
    ];
    await store.saveRun(run);

    await executeRun(run.id);
    return "__HITL__";
  }

  await appendEvent(run, ev(run.id, step, "tool_result", { name, error: "unknown_tool" }));
  return `未知工具：${name}`;
}
