import cors from "cors";
import express, { type NextFunction, type Request, type Response } from "express";
import { getBenchmarks, getCalibration, getPreset, getPresetIndex } from "./data";
import { addEntry, listEntries, triageLogInput } from "./triageLog";

const app = express();

const origins = (process.env.ALLOWED_ORIGINS ?? "http://localhost:5173")
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean);

app.use(cors({ origin: origins }));
app.use(express.json({ limit: "16kb" }));

const CACHE = "public, max-age=300";

app.get("/api/health", (_req, res) => {
  res.json({
    status: "ok",
    service: "debriseye-backend",
    presets: getPresetIndex().length,
    time: new Date().toISOString(),
  });
});

app.get("/api/presets", (_req, res) => {
  res.set("Cache-Control", CACHE).json(getPresetIndex());
});

app.get("/api/presets/:id", (req, res) => {
  const preset = getPreset(req.params.id);
  if (!preset) {
    res.status(404).json({ error: "preset not found" });
    return;
  }
  res.set("Cache-Control", CACHE).json(preset);
});

app.get("/api/benchmarks", (_req, res) => {
  res.set("Cache-Control", CACHE).json({ benchmarks: getBenchmarks(), calibration: getCalibration() });
});

app.get("/api/triage-logs", (_req, res) => {
  res.set("Cache-Control", "no-store").json({
    persistence: "in-memory, best effort: serverless instances are ephemeral and not shared",
    entries: listEntries(),
  });
});

app.post("/api/triage-logs", (req, res) => {
  const parsed = triageLogInput.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "invalid triage log entry", issues: parsed.error.issues });
    return;
  }
  res.status(201).json(addEntry(parsed.data));
});

app.use("/api", (_req, res) => {
  res.status(404).json({ error: "not found" });
});

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  console.error(err);
  res.status(500).json({ error: "internal error" });
});

export default app;