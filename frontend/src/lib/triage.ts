import type { Calibration, Triage } from "../types";

export type Thresholds = Pick<
  Calibration,
  "alert_p" | "reject_p" | "sigma2_max"
>;

export function simulateTriage(
  probability: number,
  variance: number,
  thresholds: Thresholds,
): Triage {
  const sure = variance <= thresholds.sigma2_max;

  if (sure && probability >= thresholds.alert_p) {
    return "ALERT_SSA";
  }

  if (sure && probability < thresholds.reject_p) {
    return "REJECT_ARTIFACT";
  }

  return "HUMAN_RECHECK";
}