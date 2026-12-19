import { Link, useLocation, useParams } from 'react-router-dom'
import { MaterialIcon } from '../components/MaterialIcon'
import { useCourses } from '../context/useCourses'

export function CourseWorkspacePage() {
  const { code = 'MTH 101' } = useParams()
  const { search } = useLocation()
  const { availableCourses, activeCourse } = useCourses()
  const normalizedCode = decodeURIComponent(code).toUpperCase()
  const course =
    availableCourses.find(
      (item) => item.code.toUpperCase() === normalizedCode,
    ) ??
    (activeCourse?.code.toUpperCase() === normalizedCode
      ? activeCourse
      : null)
  const showInsights = new URLSearchParams(search).get('panel') === 'intelligence'

  return (
    <div className="space-y-6">
      <header className="border-b border-divider pb-5">
        <p className="mb-2 flex items-center gap-1.5 text-label-sm font-semibold uppercase tracking-wide text-brand-teal">
          <MaterialIcon name={showInsights ? 'insights' : 'menu_book'} className="text-[17px]" />
          {showInsights ? 'Course Intelligence' : 'Course workspace'}
        </p>
        <h1 className="display-heading text-headline-lg font-bold tracking-headline-lg text-ink-primary">
          {course ? `${course.code} · ${course.title}` : normalizedCode}
        </h1>
        <p className="mt-2 text-body-md text-ink-secondary">
          {showInsights
            ? 'Course Intelligence is part of the Blueprint Reader route.'
            : 'Blueprint Reader for the selected course.'}
        </p>
      </header>

      <section className="border-l-[3px] border-l-brand-navy bg-paper p-4">
        <p className="text-label-lg font-semibold text-ink-primary">
          Ready for Step 3
        </p>
        <p className="mt-2 text-body-sm text-ink-secondary">
          Live syllabus content, readiness calculations, difficulty maps, and guided learning are not implemented in Step 2.
        </p>
      </section>

      {course && (
        <dl className="divide-y divide-divider border-y border-divider">
          <div className="grid grid-cols-[minmax(130px,0.8fr)_1fr] gap-3 py-3 text-body-sm">
            <dt className="font-semibold text-ink-muted">Course</dt>
            <dd className="font-mono text-ink-primary">{course.code}</dd>
          </div>
          <div className="grid grid-cols-[minmax(130px,0.8fr)_1fr] gap-3 py-3 text-body-sm">
            <dt className="font-semibold text-ink-muted">Title</dt>
            <dd className="text-ink-primary">{course.title}</dd>
          </div>
          <div className="grid grid-cols-[minmax(130px,0.8fr)_1fr] gap-3 py-3 text-body-sm">
            <dt className="font-semibold text-ink-muted">Credit units</dt>
            <dd className="font-mono tabular-nums text-ink-primary">{course.credit_units}</dd>
          </div>
          <div className="grid grid-cols-[minmax(130px,0.8fr)_1fr] gap-3 py-3 text-body-sm">
            <dt className="font-semibold text-ink-muted">Exam date</dt>
            <dd className="font-mono tabular-nums text-ink-primary">{course.exam_date ?? 'Not set'}</dd>
          </div>
        </dl>
      )}

      <div className="flex flex-wrap gap-3">
        <Link
          to={`/course/${encodeURIComponent(course?.code ?? normalizedCode)}/cbt`}
          className="inline-flex min-h-10 items-center gap-2 rounded border border-brand-navy px-3 py-2 text-label-sm font-semibold text-brand-navy transition-colors duration-state-change hover:bg-row-hover"
        >
          Practice placeholder
          <MaterialIcon name="arrow_forward" className="text-[17px]" />
        </Link>
        <Link
          to="/my-learning"
          className="inline-flex min-h-10 items-center gap-2 rounded border border-divider px-3 py-2 text-label-sm font-semibold text-ink-secondary transition-colors duration-state-change hover:bg-row-hover"
        >
          My Learning
        </Link>
      </div>
    </div>
  )
}
