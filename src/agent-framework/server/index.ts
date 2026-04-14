import cors from "cors";
import express from "express";
import path from "node:path";
import { apiRouter } from "./routes.js";
import { seedDefaults } from "./store.js";

const webDist = path.join(process.cwd(), "web", "dist");

const app = express();
app.use(cors());
app.use(express.json({ limit: "2mb" }));

await seedDefaults();

app.use("/api", apiRouter);

app.use(express.static(webDist));

app.get("*", (_req, res) => {
  res.sendFile(path.join(webDist, "index.html"));
});

const port = Number(process.env.PORT ?? 8787);
app.listen(port, () => {
  console.log(`agent-platform listening on http://localhost:${port}`);
  console.log(`data directory: ${process.env.AGENT_PLATFORM_DATA ?? "(cwd)/data"}`);
});
