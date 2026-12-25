import type { WorkedExample, WorkedExampleStep } from '../types/database'

export function parseWorkedExamples(value: unknown): WorkedExample[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((entry): WorkedExample[] => {
    if (!entry || typeof entry !== 'object') return []
    const candidate = entry as Record<string, unknown>
    if (typeof candidate.title !== 'string' || typeof candidate.problem !== 'string' || !Array.isArray(candidate.steps)) return []
    const steps = candidate.steps.flatMap((raw): WorkedExampleStep[] => {
      if (!raw || typeof raw !== 'object') return []
      const step = raw as Record<string, unknown>
      if (!Number.isInteger(step.step_index) || typeof step.expression_latex !== 'string' || typeof step.explanation_text !== 'string') return []
      return [{
        step_index: step.step_index as number,
        label: typeof step.label === 'string' ? step.label : undefined,
        expression_latex: step.expression_latex,
        explanation_text: step.explanation_text,
        trap_note: typeof step.trap_note === 'string' ? step.trap_note : null,
        chalk_prompt: typeof step.chalk_prompt === 'string' ? step.chalk_prompt : null,
      }]
    })
    return steps.length ? [{ title: candidate.title, problem: candidate.problem, steps }] : []
  })
}
