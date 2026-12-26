import type { ProductStudyPath } from '../lib/studyFlow'

const paths = [
  { value: 'week_by_week', label: 'Week by Week', description: 'Start with your current school week and keep up with course coverage.' },
  { value: 'recommended', label: 'Recommended', description: 'Use your study log, review flags and practice results to decide what needs attention.' },
  { value: 'exam_strategy', label: 'Exam Strategy', description: 'Use upcoming assessment scope and past lecturer guidance when available. Otherwise, follow your Recommended priorities.' },
] as const

export function StudyPathPicker({ path, disabled, onChange }: {
  path: ProductStudyPath
  disabled: boolean
  onChange: (path: ProductStudyPath) => void
}) {
  const selected = paths.find((option) => option.value === path)

  return (
    <section aria-label="Study path" className="space-y-2">
      <div role="group" aria-label="Choose a study path" className="grid w-full grid-cols-3 gap-1 rounded-lg border border-divider bg-paper p-1 sm:w-fit">
        {paths.map((option) => (
          <button key={option.value} type="button" aria-pressed={path === option.value} disabled={disabled} onClick={() => onChange(option.value)}
            className={`min-h-10 rounded px-1.5 py-2 text-label-sm font-semibold sm:px-4 ${path === option.value ? 'bg-brand-navy text-on-brand-navy' : 'text-brand-navy hover:bg-row-hover'} disabled:cursor-default disabled:opacity-70`}>
            {option.label}
          </button>
        ))}
      </div>
      <p aria-live="polite" className="text-body-sm text-ink-secondary">{selected?.description ?? 'Choose how topics are prioritised across your courses.'}</p>
    </section>
  )
}
