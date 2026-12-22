export type CalibrationStatus = { label: string; tooltip: string };

export function getCalibrationStatus(score: number | null | undefined): CalibrationStatus {
  if (score == null || !Number.isFinite(score)) return { label: "Building baseline", tooltip: "Complete a practice attempt to see how your confidence matches your answers." };
  if (score < -10) return { label: "Overconfident", tooltip: "Confidence exceeded accuracy. Review answers you felt sure about." };
  if (score > 10) return { label: "Well-Calibrated", tooltip: "Your confidence generally matched your answers." };
  return { label: "Balanced", tooltip: "Your confidence and accuracy are close to balanced." };
}
