import express from "express";
import { nowCst8IsoSeconds } from "./cst8.js";
import { subscribeRun } from "./eventBus.js";
import { executeRun, resolveHitl } from "./runner.js";
import { store } from "./store.js";
import type { AgentDefinition, LlmProfile, Skill } from "./types.js";

export const apiRouter = express.Router();

apiRouter.get("/health", (_req, res) => {
  res.json({ ok: true, dataDir: store.dataDir });
});

apiRouter.get("/profiles", async (_req, res) => {
  res.json(await store.listProfiles());
});

apiRouter.put("/profiles", async (req, res) => {
  const body = req.body as LlmProfile[];
  if (!Array.isArray(body)) return res.status(400).json({ error: "expected array" });
  await store.saveProfiles(body);
  res.json({ ok: true });
});

apiRouter.get("/skills", async (_req, res) => {
  res.json(await store.listSkills());
});

apiRouter.put("/skills", async (req, res) => {
  const body = req.body as Skill[];
  if (!Array.isArray(body)) return res.status(400).json({ error: "expected array" });
  await store.saveSkills(body);
  res.json({ ok: true });
});

apiRouter.get("/agents", async (_req, res) => {
  res.json(await store.listAgents());
});

apiRouter.put("/agents", async (req, res) => {
  const body = req.body as AgentDefinition[];
  if (!Array.isArray(body)) return res.status(400).json({ error: "expected array" });
  await store.saveAgents(body);
  res.json({ ok: true });
});

apiRouter.get("/runs", async (_req, res) => {
  const ids = await store.listRunIds();
  const items = [];
  for (const id of ids.slice(0, 100)) {
    const r = await store.getRun(id);
    if (r) items.push(r);
  }
  res.json(items);
});

apiRouter.get("/runs/:id", async (req, res) => {
  const r = await store.getRun(req.params.id);
  if (!r) return res.status(404).json({ error: "not found" });
  res.json(r);
});

apiRouter.get("/runs/:id/events", async (req, res) => {
  const r = await store.getRun(req.params.id);
  if (!r) return res.status(404).json({ error: "not found" });

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders?.();

  const send = (data: unknown) => {
    res.write(`data: ${JSON.stringify(data)}\n\n`);
  };

  send({ type: "snapshot", events: r.events });

  const unsub = subscribeRun(r.id, (ev) => send({ type: "event", event: ev }));

  req.on("close", () => {
    unsub();
    res.end();
  });
});

apiRouter.post("/runs", async (req, res) => {
  const { agentId, message } = req.body as { agentId?: string; message?: string };
  if (!agentId || typeof message !== "string" || !message.trim()) {
    return res.status(400).json({ error: "agentId and message required" });
  }

  const agents = await store.listAgents();
  const profiles = await store.listProfiles();
  const agent = agents.find((a) => a.id === agentId);
  if (!agent) return res.status(404).json({ error: "agent not found" });
  const profile = profiles.find((p) => p.id === agent.profileId);
  if (!profile) return res.status(404).json({ error: "profile not found" });

  const id = crypto.randomUUID();
  const ts = nowCst8IsoSeconds();
  const run = {
    id,
    agentId,
    profileId: profile.id,
    status: "queued" as const,
    createdAt: ts,
    updatedAt: ts,
    userMessage: message.trim(),
    messages: [{ role: "user" as const, content: message.trim() }],
    events: [],
  };

  await store.saveRun(run);
  res.status(201).json(run);

  void executeRun(id);
});

apiRouter.post("/runs/:id/hitl", async (req, res) => {
  const r = await store.getRun(req.params.id);
  if (!r) return res.status(404).json({ error: "not found" });
  if (r.status !== "awaiting_hitl") {
    return res.status(400).json({ error: "run not awaiting HITL" });
  }

  const { action, message } = req.body as { action?: string; message?: string };
  if (action !== "approve" && action !== "reject") {
    return res.status(400).json({ error: "action must be approve or reject" });
  }

  resolveHitl(r.id, { approved: action === "approve", message });
  res.json({ ok: true });
});
