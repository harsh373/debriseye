import fs from "node:fs";
import path from "node:path";
import type { Preset, PresetMeta } from "./types";

const DATA_DIR = path.join(process.cwd(), "data");
const cache = new Map<string, unknown>();

function readJson<T>(...parts: string[]): T {
  const key = parts.join("/");
  if (!cache.has(key)) {
    cache.set(key, JSON.parse(fs.readFileSync(path.join(DATA_DIR, ...parts), "utf-8")));
  }
  return cache.get(key) as T;
}

export const getPresetIndex = (): PresetMeta[] => readJson<PresetMeta[]>("presets", "index.json");

export function getPreset(id: string): Preset | null {
  const meta = getPresetIndex().find((p) => p.id === id);
  return meta ? readJson<Preset>("presets", `${meta.id}.json`) : null;
}

export const getBenchmarks = (): unknown => readJson<unknown>("benchmarks.json");
export const getCalibration = (): unknown => readJson<unknown>("calibration.json");