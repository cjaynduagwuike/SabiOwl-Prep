import { useState } from 'react'
import { MathText } from '../MathText'
import { GuidedLearningStepFlow } from './GuidedLearningStepFlow'
import { VerifyStepFocusModal } from './VerifyStepFocusModal'
import { parseWorkedExamples } from '../../lib/workedExamples'
import type { BlueprintWeekRow } from '../../types/database'

export function WorkedExampleLesson({ week, courseCode, courseId, userId, termId, initialExampleIndex = 0, initialStepNumber = 0 }: {
  week: BlueprintWeekRow
  courseCode: string
  courseId: string
  userId: string
  termId: string
  initialExampleIndex?: number
  initialStepNumber?: number
}) {
  const examples = parseWorkedExamples(week.worked_examples_json)
  const firstExampleIndex = Number.isInteger(initialExampleIndex) && initialExampleIndex >= 0 && initialExampleIndex < examples.length ? initialExampleIndex : 0
  const [exampleIndex, setExampleIndex] = useState(firstExampleIndex)
  const [stepIndex, setStepIndex] = useState(() => Math.max(0, examples[firstExampleIndex]?.steps.findIndex((item) => item.step_index === initialStepNumber) ?? -1))
  const [verifyCheckId, setVerifyCheckId] = useState<string | null>(null)
  const [checkVersion, setCheckVersion] = useState(0)
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const example = examples[exampleIndex]
  const step = example?.steps[stepIndex]
  if (!example || !step) return <section id="worked-example" className="scroll-mt-24 rounded-lg border border-divider bg-canvas p-4"><h3 className="text-title-md font-bold text-ink-primary">Worked example</h3><p className="mt-2 text-body-sm text-ink-secondary">A reviewed worked example is not available for this week yet. Use the course outline and practice when ready.</p></section>

  const draftKey = `${exampleIndex}:${step.step_index}`
  function moveToStep(index: number) {
    setStepIndex(index)
    requestAnimationFrame(() => {
      const current = document.querySelector<HTMLButtonElement>('#worked-example [aria-current="step"]')
      current?.focus({ preventScroll: true })
      current?.scrollIntoView({ block: 'start' })
    })
  }
  return <section id="worked-example" className="scroll-mt-24 space-y-4" aria-label="Worked example lesson">
    <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-label-sm font-bold uppercase tracking-wide text-brand-teal">Learn with a worked example</p><h3 className="mt-1 text-headline-md font-bold text-ink-primary">{example.title}</h3><p className="mt-1 text-body-sm text-ink-secondary">Read each line, then explain why it follows from the previous one.</p></div>{examples.length > 1 && <label className="text-label-sm font-semibold text-ink-primary">Choose an example<select value={exampleIndex} onChange={(event) => { setExampleIndex(Number(event.target.value)); setStepIndex(0); setVerifyCheckId(null) }} className="mt-1 block min-h-10 rounded border border-divider bg-paper px-2 text-body-sm">{examples.map((item, index) => <option key={`${item.title}:${index}`} value={index}>{item.title}</option>)}</select></label>}</div>
    <div className="rounded-lg border-l-[3px] border-brand-navy bg-canvas p-4"><p className="text-label-sm font-bold text-brand-navy">The problem</p><p className="mt-2 text-body-md text-ink-primary"><MathText text={example.problem} /></p></div>
    <ol className="flex flex-wrap gap-2" aria-label="Example steps">{example.steps.map((item, index) => <li key={`${item.step_index}:${index}`}><button type="button" aria-current={index === stepIndex ? 'step' : undefined} onClick={() => moveToStep(index)} className={`min-h-11 rounded-full border px-3 py-1.5 text-label-sm font-semibold ${index === stepIndex ? 'border-brand-navy bg-brand-navy text-white' : 'border-divider bg-paper text-ink-secondary hover:border-brand-navy'}`}>Step {index + 1}</button></li>)}</ol>
    <GuidedLearningStepFlow
      key={`${courseId}:${week.week_number}:${exampleIndex}:${step.step_index}:${checkVersion}`}
      courseCode={courseCode}
      courseId={courseId}
      userId={userId}
      termId={termId}
      weekNumber={week.week_number}
      exampleIndex={exampleIndex}
      step={step}
      problem={example.problem}
      showProblem={false}
      showPin
      draft={drafts[draftKey]}
      onDraftChange={(value) => setDrafts((current) => ({ ...current, [draftKey]: value }))}
      stepNumber={stepIndex + 1}
      totalSteps={example.steps.length}
      isLastStep={stepIndex === example.steps.length - 1}
      hasPreviousStep={stepIndex > 0}
      onPreviousStep={() => moveToStep(Math.max(0, stepIndex - 1))}
      hasNextStep={stepIndex < example.steps.length - 1}
      onNextStep={() => moveToStep(Math.min(example.steps.length - 1, stepIndex + 1))}
      onOpenVerifyModal={setVerifyCheckId}
    />
    {verifyCheckId && <VerifyStepFocusModal checkId={verifyCheckId} courseCode={courseCode} termId={termId} isOpen onSuccess={() => setCheckVersion((value) => value + 1)} onClose={() => setVerifyCheckId(null)} />}
  </section>
}
