import { Link, useParams } from 'react-router-dom'
import { MaterialIcon } from '../components/MaterialIcon'
import { useCourses } from '../context/useCourses'

export function PracticePage() {
  const { code = 'MTH 101' } = useParams()
  const { availableCourses, activeCourse } = useCourses()
  const normalizedCode = decodeURIComponent(code).toUpperCase()
  const course =
    availableCourses.find((item) => item.code.toUpperCase() === normalizedCode) ??
    activeCourse

  return (
    <div className="space-y-6">
      <header className="border-b border-divider pb-5">
        <p className="mb-2 flex items-center gap-1.5 text-label-sm font-semibold uppercase tracking-wide text-brand-teal">
          <MaterialIcon name="edit_note" className="text-[17px]" />
          Exam practice
        </p>
        <h1 className="display-heading text-headline-lg font-bold tracking-headline-lg text-ink-primary">
          Practice
        </h1>
        <p className="mt-2 text-body-md text-ink-secondary">
          {course ? `${course.code} · ${course.title}` : normalizedCode}
        </p>
      </header>

      <section className="border-l-[3px] border-l-brand-navy bg-paper p-4">
        <p className="text-label-lg font-semibold text-ink-primary">
          CBT Arena placeholder
        </p>
        <p className="mt-2 text-body-sm text-ink-secondary">
          The timed runner, question bank, scoring, and practice workflows are deferred to Step 3.
        </p>
      </section>

      <Link
        to={`/course/${encodeURIComponent(course?.code ?? normalizedCode)}/blueprint`}
        className="inline-flex min-h-10 items-center gap-2 rounded border border-brand-navy px-3 py-2 text-label-sm font-semibold text-brand-navy transition-colors duration-state-change hover:bg-row-hover"
      >
        Open Blueprint Reader
        <MaterialIcon name="arrow_forward" className="text-[17px]" />
      </Link>
    </div>
  )
}
