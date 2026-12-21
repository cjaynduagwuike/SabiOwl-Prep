import type { CSSProperties } from "react";

interface StudySliderProps {
  id: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (value: number) => void;
}

export function StudySlider({ id, min, max, step, value, onChange }: StudySliderProps) {
  const percent = Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100));
  return <div className="min-w-0 py-2">
    <input id={id} type="range" min={min} max={max} step={step} value={value} onChange={(event) => onChange(Number(event.target.value))} className="study-slider" style={{ "--slider-progress": `${percent}%` } as CSSProperties} />
    <div aria-hidden="true" className="mt-1 flex justify-between text-label-sm text-ink-muted"><span>{min} hrs</span><span>{max} hrs</span></div>
  </div>;
}
