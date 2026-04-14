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

function nowIso() {
  return new Date().toISOString();
}

function ev(runId: string, step: number, type: RunEvent["type"], detail: Record<string, unknown>): RunEvent {
  return { id: crypto.randomUUID(), runId, ts: nowIso(), step, type, detail };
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
    "- request_human_input: 需要人类确认/额外信息时调用；在得到反馈前不要假设已批准。",
    "- complete_turn: 给出最终答复时调用。",
  ].join("\n");
}

async function appendEvent(run: RunRecord, event: RunEvent) {
  run.events.push(event);
  run.updatedAt = nowIso();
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

  try {
    if (!started) {
      await appendEvent(run, ev(runId, step, "run_started", { agentId: agent.id, profileId: profile.id }));
    }

    for (let round = 0; round < agent.maxSteps; round++) {
      if (runStatus(run) === "completed") return;
      if (!profile.apiKey && profile.baseUrl.includes("openai.com")) {
        throw new Error("请在「模型配置」中填写 API Key，或使用自托管的无密钥网关。");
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
        const answer = assistantMsg.content?.trim() || "(empty model output)";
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
    run.error = e instanceof Error ? e.message : String(e);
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
