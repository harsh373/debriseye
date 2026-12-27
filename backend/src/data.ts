import benchmarks from "../data/benchmarks.json";
import calibration from "../data/calibration.json";
import presetIndex from "../data/presets/index.json";
import cosmic_1 from "../data/presets/cosmic_1.json";
import cosmic_2 from "../data/presets/cosmic_2.json";
import debris_snr1_2 from "../data/presets/debris_snr1_2.json";
import debris_snr1_8 from "../data/presets/debris_snr1_8.json";
import debris_snr2_5 from "../data/presets/debris_snr2_5.json";
import debris_snr4_0 from "../data/presets/debris_snr4_0.json";
import spotgeo_0 from "../data/presets/spotgeo_0.json";
import spotgeo_1 from "../data/presets/spotgeo_1.json";
import spotgeo_2 from "../data/presets/spotgeo_2.json";
import starfield from "../data/presets/starfield.json";
import type { Preset, PresetMeta } from "./types";

// Static imports so the bundler ships these files inside the serverless function.
const PRESETS: Record<string, unknown> = {
  cosmic_1,
  cosmic_2,
  debris_snr1_2,
  debris_snr1_8,
  debris_snr2_5,
  debris_snr4_0,
  spotgeo_0,
  spotgeo_1,
  spotgeo_2,
  starfield,
};

const INDEX = presetIndex as unknown as PresetMeta[];

const missing = INDEX.filter((p) => !(p.id in PRESETS)).map((p) => p.id);
if (missing.length > 0) throw new Error(`presets listed in index.json but not imported in data.ts: ${missing.join(", ")}`);

export const getPresetIndex = (): PresetMeta[] => INDEX;

export function getPreset(id: string): Preset | null {
  return Object.hasOwn(PRESETS, id) ? (PRESETS[id] as Preset) : null;
}

export const getBenchmarks = (): unknown => benchmarks;
export const getCalibration = (): unknown => calibration;