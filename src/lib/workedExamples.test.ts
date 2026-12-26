import { describe, expect, it } from 'vitest'
import { parseWorkedExamples } from './workedExamples'

describe('worked example content', () => {
  it('keeps curated steps and their optional check prompts', () => {
    const result = parseWorkedExamples([{ title: 'Example', problem: 'Find the result', steps: [
      { step_index: 0, expression_latex: 'x=1', explanation_text: 'Start here', chalk_prompt: 'Why?', trap_note: null },
      { step_index: 1, expression_latex: 'x=2', explanation_text: 'Finish here' },
    ] }])
    expect(result).toHaveLength(1)
    expect(result[0]?.steps.map((step) => step.step_index)).toEqual([0, 1])
    expect(result[0]?.steps[0]?.chalk_prompt).toBe('Why?')
    expect(result[0]?.steps[1]?.chalk_prompt).toBeNull()
  })

  it('omits malformed examples instead of rendering a broken lesson', () => {
    expect(parseWorkedExamples([{ title: 'Empty', problem: 'p', steps: [{}] }, null])).toEqual([])
  })
})
