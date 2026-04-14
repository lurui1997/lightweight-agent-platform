import cors from "cors";
import express from "express";
import path from "node:path";
import { apiRouter } from "./routes.js";
import { resumeStaleRunsOnStartup } from "./runner.js";
import { seedDefaults } from "./store.js";

const webDist = path.join(process.cwd(), "web", "dist");

const app = express();
app.use(cors());
app.use(express.json({ limit: "2mb" }));

await seedDefaults();
await resumeStaleRunsOnStartup();

app.use("/api", apiRouter);

app.use(express.static(webDist));

app.get("*", (_req, res) => {
  res.sendFile(path.join(webDist, "index.html"));
});

const port = Number(process.env.PORT ?? 8787);
const server = app.listen(port, () => {
  console.log(`agent-platform listening on http://localhost:${port}`);
  console.log(`data directory: ${process.env.AGENT_PLATFORM_DATA ?? "(cwd)/data"}`);
});

server.on("error", (err: NodeJS.ErrnoException) => {
  if (err.code === "EADDRINUSE") {
    console.error(
      `Port ${port} is already in use (another agent-platform or dev server?). ` +
        `Stop it, e.g. \`lsof -i :${port}\` then \`kill <PID>\`, or run with \`PORT=8788 npm run dev\` ` +
        `(and point Vite proxy at that port if you use the web dev server).`
    );
  } else {
    console.error(err);
  }
  process.exit(1);
});
