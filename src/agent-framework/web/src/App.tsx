import { useEffect, useMemo, useState } from "react";
import { apiGet, apiPost, apiPut } from "./api";

type LlmProfile = {
  id: string;
  name: string;
  baseUrl: string;
  apiKey: string;
  model: string;
};

type Skill = {
  id: string;
  name: string;
  description: string;
  body: string;
  updatedAt: string;
};

type AgentDefinition = {
  id: string;
  name: string;
  systemPrompt: string;
  profileId: string;
  skillIds: string[];
  maxSteps: number;
  updatedAt: string;
};

type RunEvent = {
  id: string;
  runId: string;
  ts: string;
  step: number;
  type: string;
  detail: Record<string, unknown>;
};

type RunRecord = {
  id: string;
  agentId: string;
  profileId: string;
  status: string;
  createdAt: string;
  updatedAt: string;
  userMessage: string;
  events: RunEvent[];
  finalAnswer?: string;
  error?: string;
  hitl?: { question: string; proposedAction?: string; toolCallId: string };
};

type Tab = "console" | "agents" | "skills" | "profiles";

function pill(status: string) {
  if (status === "completed") return "pill ok";
  if (status === "awaiting_hitl") return "pill wait";
  if (status === "failed" || status === "cancelled") return "pill bad";
  return "pill";
}

export function App() {
  const [tab, setTab] = useState<Tab>("console");
  const [profiles, setProfiles] = useState<LlmProfile[]>([]);
  const [skills, setSkills] = useState<Skill[]>([]);
  const [agents, setAgents] = useState<AgentDefinition[]>([]);
  const [runs, setRuns] = useState<RunRecord[]>([]);

  const [selectedAgent, setSelectedAgent] = useState("");
  const [message, setMessage] = useState("你好，请用一句话介绍你能做什么。");
  const [activeRunId, setActiveRunId] = useState<string | null>(null);
  const [events, setEvents] = useState<RunEvent[]>([]);
  const [liveRun, setLiveRun] = useState<RunRecord | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [hitlNote, setHitlNote] = useState("");

  const refresh = async () => {
    setErr(null);
    const [p, s, a, r] = await Promise.all([
      apiGet<LlmProfile[]>("/api/profiles"),
      apiGet<Skill[]>("/api/skills"),
      apiGet<AgentDefinition[]>("/api/agents"),
      apiGet<RunRecord[]>("/api/runs"),
    ]);
    setProfiles(p);
    setSkills(s);
    setAgents(a);
    setRuns(r);
    if (!selectedAgent && a[0]) setSelectedAgent(a[0].id);
  };

  useEffect(() => {
    void refresh().catch((e) => setErr(String(e.message ?? e)));
  }, []);

  useEffect(() => {
    if (!activeRunId) return;
    const es = new EventSource(`/api/runs/${activeRunId}/events`);
    es.onmessage = (e) => {
      const data = JSON.parse(e.data) as
        | { type: "snapshot"; events: RunEvent[] }
        | { type: "event"; event: RunEvent };
      if (data.type === "snapshot") setEvents(data.events);
      if (data.type === "event") setEvents((prev) => [...prev, data.event]);
    };
    es.onerror = () => {
      /* browser auto-reconnect; keep quiet */
    };
    return () => es.close();
  }, [activeRunId]);

  useEffect(() => {
    if (!activeRunId) return;
    const t = window.setInterval(() => {
      void apiGet<RunRecord>(`/api/runs/${activeRunId}`)
        .then(setLiveRun)
        .catch(() => {});
    }, 1200);
    return () => window.clearInterval(t);
  }, [activeRunId]);

  const startRun = async () => {
    setErr(null);
    const run = await apiPost<RunRecord>("/api/runs", {
      agentId: selectedAgent,
      message,
    });
    setActiveRunId(run.id);
    setEvents([]);
    setLiveRun(run);
    await refresh();
  };

  const sendHitl = async (action: "approve" | "reject") => {
    if (!activeRunId) return;
    setErr(null);
    await apiPost(`/api/runs/${activeRunId}/hitl`, { action, message: hitlNote });
    setHitlNote("");
  };

  const saveProfiles = async () => {
    setErr(null);
    await apiPut("/api/profiles", profiles);
    await refresh();
  };

  const saveSkills = async () => {
    setErr(null);
    await apiPut("/api/skills", skills);
    await refresh();
  };

  const saveAgents = async () => {
    setErr(null);
    await apiPut("/api/agents", agents);
    await refresh();
  };

  const profileOptions = useMemo(
    () => profiles.map((p) => ({ id: p.id, label: `${p.name} (${p.model})` })),
    [profiles]
  );

  return (
    <div className="app">
      <div className="top">
        <div>
          <h1>轻量 Agent 框架</h1>
          <p className="sub">
            独立前端 · Skills / 模型配置 / Agent 管理 · HITL · OpenAI 兼容端点 · 步骤级可观测（SSE）
          </p>
        </div>
        <div className="tabs">
          {(
            [
              ["console", "运行台"],
              ["agents", "Agents"],
              ["skills", "Skills"],
              ["profiles", "模型配置"],
            ] as const
          ).map(([k, label]) => (
            <button key={k} className={`tab ${tab === k ? "active" : ""}`} type="button" onClick={() => setTab(k)}>
              {label}
            </button>
          ))}
        </div>
      </div>

      {err ? (
        <div className="card" style={{ borderColor: "#6b2a2a", marginBottom: 12 }}>
          <div className="muted" style={{ color: "#ffd7d7" }}>
            {err}
          </div>
        </div>
      ) : null}

      {tab === "console" ? (
        <div className="grid">
          <div className="card">
            <h2>发起对话</h2>
            <div className="row" style={{ marginBottom: 10 }}>
              <select value={selectedAgent} onChange={(e) => setSelectedAgent(e.target.value)}>
                {agents.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
              <button className="primary" type="button" onClick={() => void startRun()}>
                运行
              </button>
              <button className="ghost" type="button" onClick={() => void refresh()}>
                刷新列表
              </button>
            </div>
            <textarea value={message} onChange={(e) => setMessage(e.target.value)} />
            <p className="muted" style={{ marginTop: 10 }}>
              模型需支持 <strong>tools / function calling</strong>。HITL：模型调用 <code>request_human_input</code>{" "}
              后，在右侧时间线下方批准或拒绝。
            </p>

            <h2 style={{ marginTop: 16 }}>最近运行</h2>
            <div className="list">
              {runs.slice(0, 12).map((r) => (
                <button
                  key={r.id}
                  type="button"
                  className="item"
                  style={{ textAlign: "left", cursor: "pointer", width: "100%" }}
                  onClick={() => {
                    setActiveRunId(r.id);
                    setEvents([]);
                    setLiveRun(r);
                  }}
                >
                  <div className="row" style={{ justifyContent: "space-between" }}>
                    <strong>{r.userMessage.slice(0, 80)}{r.userMessage.length > 80 ? "…" : ""}</strong>
                    <span className={pill(r.status)}>{r.status}</span>
                  </div>
                  <div className="muted">{new Date(r.createdAt).toLocaleString()} · {r.id}</div>
                </button>
              ))}
            </div>
          </div>

          <div className="card">
            <h2>可观测时间线</h2>
            {!activeRunId ? (
              <div className="muted">选择一个运行或发起新对话。</div>
            ) : (
              <>
                <div className="row" style={{ marginBottom: 10 }}>
                  <span className={pill(liveRun?.status ?? "running")}>{liveRun?.status ?? "…"}</span>
                  <span className="muted">run: {activeRunId}</span>
                </div>
                {liveRun?.error ? (
                  <div className="pre" style={{ borderColor: "#6b2a2a" }}>
                    {liveRun.error}
                  </div>
                ) : null}
                {liveRun?.finalAnswer ? (
                  <div className="pre" style={{ marginTop: 10 }}>
                    <div className="k" style={{ marginBottom: 6 }}>
                      FINAL
                    </div>
                    {liveRun.finalAnswer}
                  </div>
                ) : null}

                <div className="timeline" style={{ marginTop: 12 }}>
                  {events.map((ev) => (
                    <div key={ev.id} className="ev">
                      <div className="t">
                        {ev.ts} · step {ev.step}
                      </div>
                      <div className="k">{ev.type}</div>
                      <pre className="pre">{JSON.stringify(ev.detail, null, 2)}</pre>
                    </div>
                  ))}
                </div>

                {liveRun?.status === "awaiting_hitl" && liveRun.hitl ? (
                  <div className="card" style={{ marginTop: 12, background: "#0b1020" }}>
                    <h2>HITL</h2>
                    <div className="pre">{liveRun.hitl.question}</div>
                    {liveRun.hitl.proposedAction ? (
                      <div className="pre" style={{ marginTop: 10 }}>
                        提议：{liveRun.hitl.proposedAction}
                      </div>
                    ) : null}
                    <textarea
                      style={{ marginTop: 10 }}
                      placeholder="可选：给模型的补充说明"
                      value={hitlNote}
                      onChange={(e) => setHitlNote(e.target.value)}
                    />
                    <div className="row" style={{ marginTop: 10 }}>
                      <button className="primary" type="button" onClick={() => void sendHitl("approve")}>
                        批准
                      </button>
                      <button className="ghost danger" type="button" onClick={() => void sendHitl("reject")}>
                        拒绝 / 要求修改
                      </button>
                    </div>
                  </div>
                ) : null}
              </>
            )}
          </div>
        </div>
      ) : null}

      {tab === "profiles" ? (
        <div className="card">
          <h2>模型配置（OpenAI 兼容）</h2>
          <p className="muted">切换 baseUrl / model / apiKey 即可对接自建网关或云厂商兼容接口。</p>
          <div className="list">
            {profiles.map((p, idx) => (
              <div key={p.id} className="item">
                <div className="row" style={{ width: "100%" }}>
                  <input style={{ flex: 1 }} value={p.id} readOnly />
                  <input style={{ flex: 2 }} value={p.name} onChange={(e) => {
                    const next = [...profiles];
                    next[idx] = { ...p, name: e.target.value };
                    setProfiles(next);
                  }} />
                </div>
                <div className="row" style={{ marginTop: 8, width: "100%" }}>
                  <input style={{ flex: 2 }} value={p.baseUrl} onChange={(e) => {
                    const next = [...profiles];
                    next[idx] = { ...p, baseUrl: e.target.value };
                    setProfiles(next);
                  }} placeholder="https://api.openai.com/v1" />
                  <input style={{ flex: 1 }} value={p.model} onChange={(e) => {
                    const next = [...profiles];
                    next[idx] = { ...p, model: e.target.value };
                    setProfiles(next);
                  }} />
                </div>
                <input
                  style={{ marginTop: 8, width: "100%" }}
                  value={p.apiKey}
                  placeholder="API Key（仅本地 data 目录存储）"
                  onChange={(e) => {
                    const next = [...profiles];
                    next[idx] = { ...p, apiKey: e.target.value };
                    setProfiles(next);
                  }}
                />
              </div>
            ))}
          </div>
          <div className="row" style={{ marginTop: 12 }}>
            <button className="primary" type="button" onClick={() => void saveProfiles()}>
              保存配置
            </button>
            <button
              className="ghost"
              type="button"
              onClick={() =>
                setProfiles((prev) => [
                  ...prev,
                  {
                    id: `profile-${Math.random().toString(16).slice(2, 8)}`,
                    name: "新配置",
                    baseUrl: "https://api.openai.com/v1",
                    apiKey: "",
                    model: "gpt-4o-mini",
                  },
                ])
              }
            >
              新增配置
            </button>
          </div>
        </div>
      ) : null}

      {tab === "skills" ? (
        <div className="card">
          <h2>Skills</h2>
          <p className="muted">Agent 通过工具 <code>invoke_skill</code> 加载全文；目录由系统提示自动注入。</p>
          <div className="list">
            {skills.map((s, idx) => (
              <div key={s.id} className="item">
                <div className="row" style={{ width: "100%" }}>
                  <input style={{ flex: 1 }} value={s.id} onChange={(e) => {
                    const next = [...skills];
                    next[idx] = { ...s, id: e.target.value, updatedAt: new Date().toISOString() };
                    setSkills(next);
                  }} />
                  <input style={{ flex: 2 }} value={s.name} onChange={(e) => {
                    const next = [...skills];
                    next[idx] = { ...s, name: e.target.value, updatedAt: new Date().toISOString() };
                    setSkills(next);
                  }} />
                </div>
                <input
                  style={{ marginTop: 8, width: "100%" }}
                  value={s.description}
                  onChange={(e) => {
                    const next = [...skills];
                    next[idx] = { ...s, description: e.target.value, updatedAt: new Date().toISOString() };
                    setSkills(next);
                  }}
                />
                <textarea
                  style={{ marginTop: 8 }}
                  value={s.body}
                  onChange={(e) => {
                    const next = [...skills];
                    next[idx] = { ...s, body: e.target.value, updatedAt: new Date().toISOString() };
                    setSkills(next);
                  }}
                />
              </div>
            ))}
          </div>
          <div className="row" style={{ marginTop: 12 }}>
            <button className="primary" type="button" onClick={() => void saveSkills()}>
              保存 Skills
            </button>
            <button
              className="ghost"
              type="button"
              onClick={() =>
                setSkills((prev) => [
                  ...prev,
                  {
                    id: `skill-${Math.random().toString(16).slice(2, 8)}`,
                    name: "新技能",
                    description: "一句话描述",
                    body: "#技能正文（Markdown）\n",
                    updatedAt: new Date().toISOString(),
                  },
                ])
              }
            >
              新增 Skill
            </button>
          </div>
        </div>
      ) : null}

      {tab === "agents" ? (
        <div className="card">
          <h2>Agents</h2>
          <p className="muted">每个 Agent 绑定一个模型配置，并可挂载多个 Skills。</p>
          <div className="list">
            {agents.map((a, idx) => (
              <div key={a.id} className="item">
                <div className="row" style={{ width: "100%" }}>
                  <input style={{ flex: 1 }} value={a.id} onChange={(e) => {
                    const next = [...agents];
                    next[idx] = { ...a, id: e.target.value, updatedAt: new Date().toISOString() };
                    setAgents(next);
                  }} />
                  <input style={{ flex: 2 }} value={a.name} onChange={(e) => {
                    const next = [...agents];
                    next[idx] = { ...a, name: e.target.value, updatedAt: new Date().toISOString() };
                    setAgents(next);
                  }} />
                  <select
                    value={a.profileId}
                    onChange={(e) => {
                      const next = [...agents];
                      next[idx] = { ...a, profileId: e.target.value, updatedAt: new Date().toISOString() };
                      setAgents(next);
                    }}
                  >
                    {profileOptions.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                  <input
                    style={{ width: 110 }}
                    type="number"
                    value={a.maxSteps}
                    onChange={(e) => {
                      const next = [...agents];
                      next[idx] = {
                        ...a,
                        maxSteps: Number(e.target.value || 1),
                        updatedAt: new Date().toISOString(),
                      };
                      setAgents(next);
                    }}
                  />
                </div>
                <textarea
                  style={{ marginTop: 8 }}
                  value={a.systemPrompt}
                  onChange={(e) => {
                    const next = [...agents];
                    next[idx] = { ...a, systemPrompt: e.target.value, updatedAt: new Date().toISOString() };
                    setAgents(next);
                  }}
                />
                <div className="muted" style={{ marginTop: 8 }}>
挂载 Skills：
                </div>
                <div className="row" style={{ marginTop: 8 }}>
                  {skills.map((s) => {
                    const on = a.skillIds.includes(s.id);
                    return (
                      <label key={s.id} className="pill" style={{ cursor: "pointer" }}>
                        <input
                          type="checkbox"
                          checked={on}
                          onChange={() => {
                            const next = [...agents];
                            const ids = new Set(next[idx].skillIds);
                            if (on) ids.delete(s.id);
                            else ids.add(s.id);
                            next[idx] = {
                              ...next[idx],
                              skillIds: Array.from(ids),
                              updatedAt: new Date().toISOString(),
                            };
                            setAgents(next);
                          }}
                        />
                        {s.name}
                      </label>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
          <div className="row" style={{ marginTop: 12 }}>
            <button className="primary" type="button" onClick={() => void saveAgents()}>
              保存 Agents
            </button>
            <button
              className="ghost"
              type="button"
              onClick={() =>
                setAgents((prev) => [
                  ...prev,
                  {
                    id: `agent-${Math.random().toString(16).slice(2, 8)}`,
                    name: "新 Agent",
                    systemPrompt: "你是一个助手。",
                    profileId: profiles[0]?.id ?? "default",
                    skillIds: [],
                    maxSteps: 12,
                    updatedAt: new Date().toISOString(),
                  },
                ])
              }
            >
              新增 Agent
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
