import { randomUUID } from "node:crypto";
import { z } from "zod";
import { PRESET_CATEGORIES } from "./types";

export const triageLogInput = z.object({
  preset_id: z.string().max(64).nullable(),
  category: z.enum([...PRESET_CATEGORIES, "custom_upload"]),
  label: z.string().min(1).max(120),
  triage: z.enum(["ALERT_SSA", "HUMAN_RECHECK", "REJECT_ARTIFACT"]),
  p_hat: z.number().min(0).max(1),
  sigma2: z.number().min(0),
  theta_deg: z.number(),
  latency_ms: z.number().min(0),
  endpoint_error_px: z.number().min(0).nullable(),
});

export type TriageLogInput = z.infer<typeof triageLogInput>;
export interface TriageLogEntry extends TriageLogInput {
  id: string;
  timestamp: string;
}

const MAX_ENTRIES = 200;
const entries: TriageLogEntry[] = [];

export function addEntry(input: TriageLogInput): TriageLogEntry {
  const entry: TriageLogEntry = { ...input, id: randomUUID(), timestamp: new Date().toISOString() };
  entries.unshift(entry);
  if (entries.length > MAX_ENTRIES) entries.length = MAX_ENTRIES;
  return entry;
}

export const listEntries = (): TriageLogEntry[] => entries.slice();