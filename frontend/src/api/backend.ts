import type { Preset, PresetMeta, TriageLogEntry, TriageLogInput, TriageLogResponse } from "../types";
import { request } from "./http";

const API = (import.meta.env.VITE_BACKEND_URL as string).replace(/\/$/, "");

export const getPresets = (): Promise<PresetMeta[]> => request(`${API}/api/presets`);
export const getPreset = (id: string): Promise<Preset> => request(`${API}/api/presets/${id}`, {}, 30_000);

// Typed loosely on purpose: the Benchmarks view will narrow it once we build the charts.
export const getBenchmarks = (): Promise<{ benchmarks: unknown; calibration: unknown }> =>
  request(`${API}/api/benchmarks`);

export const getTriageLogs = (): Promise<TriageLogResponse> => request(`${API}/api/triage-logs`);

export const postTriageLog = (input: TriageLogInput): Promise<TriageLogEntry> =>
  request(`${API}/api/triage-logs`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });