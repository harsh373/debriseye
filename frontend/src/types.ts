export type Triage = "ALERT_SSA" | "HUMAN_RECHECK" | "REJECT_ARTIFACT";
export type PresetCategory = "synthetic_debris" | "cosmic_ray_trap" | "starfield" | "real_spotgeo";
export type LogCategory = PresetCategory | "custom_upload";
export type Endpoints = [number, number, number, number]; // x1, y1, x2, y2 in px (0-127)

export interface Calibration {
  T: number;
  K: number;
  p_drop: number;
  mask_seed: number;
  alert_p: number;
  reject_p: number;
  sigma2_max: number;
  threshold_f1: number;
}

export interface MlHealth {
  status: string;
  model_loaded: boolean;
  calibration: Calibration | null;
  reliability_warning: string;
}

export interface InferVisuals {
  raw: string;
  i_diff: string;
  line_enhance: string;
  attention: string;
}

export interface InferResult {
  p_hat: number;
  sigma2: number;
  triage: Triage;
  endpoints_px: Endpoints;
  theta_deg: number;
  visuals: InferVisuals;
  reliability_warning: string;
  latency_ms: number;
}

export interface GroundTruth {
  has_debris: boolean;
  endpoints_px: Endpoints | null;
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
  payload: { burst: number[][][] };
}

export interface TriageLogInput {
  preset_id: string | null;
  category: LogCategory;
  label: string;
  triage: Triage;
  p_hat: number;
  sigma2: number;
  theta_deg: number;
  latency_ms: number;
  endpoint_error_px: number | null;
}

export interface TriageLogEntry extends TriageLogInput {
  id: string;
  timestamp: string;
}

export interface TriageLogResponse {
  persistence: string;
  entries: TriageLogEntry[];
}