export const PRESET_CATEGORIES = [
  "synthetic_debris",
  "cosmic_ray_trap",
  "starfield",
  "real_spotgeo",
] as const;
export type PresetCategory = (typeof PRESET_CATEGORIES)[number];

export interface GroundTruth {
  has_debris: boolean;
  endpoints_px: [number, number, number, number] | null;
  theta_deg: number | null;
}

export interface PresetMeta {
  id: string;
  name: string;
  category: PresetCategory;
  snr: number | null;
  description: string;
  target_frame: number;
  ground_truth: GroundTruth | null;
}

export interface Preset extends PresetMeta {
  /** Body to POST directly to the ML service /infer endpoint. */
  payload: { burst: number[][][] };
}