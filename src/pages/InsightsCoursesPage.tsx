import { Link, Navigate } from "react-router-dom";
import { useEffect, useState } from 'react'
import { useAuth } from '../context/useAuth'
import { loadPracticeEvidence } from '../lib/practiceEvidence'
import { demoSemester } from '../lib/demoSemester'

function CourseObservation({id, code}: {id:string; code:string}) {
  const {user,isAnonymous} = useAuth()
  const [summary,setSummary] = useState('Checking practice history…')
  useEffect(()=>{
    if (!user) return
    let active=true
    loadPracticeEvidence(user.id,id,{includeDemoReview:isAnonymous && code===demoSemester.courseCode}).then(rows=>{
      if (!active) return
      const totals = Object.values(rows).reduce((sum,row)=>({correct:sum.correct+row.correct,count:sum.count+row.distinctQuestions}),{correct:0,count:0})
      setSummary(totals.count ? totals.correct+' correct across '+totals.count+' different questions' : 'No graded answers yet. Start with your class week.')
    }).catch(()=>{if(active)setSummary('Practice summary unavailable.')})
    return ()=>{active=false}
  },[user,id,code,isAnonymous])
  return <p className="note mt-4 text-body-sm">{summary}</p>
}
import { MaterialIcon } from "../components/MaterialIcon";
import { useCourses } from "../context/useCourses";

export function InsightsCoursesPage() {
  const { selectedCourses, activeCourse, loading, error } = useCourses();
  if(!loading && !error && selectedCourses.length===1) return <Navigate replace to={'/course/'+encodeURIComponent(selectedCourses[0]!.code)+'/insights'} />
  return (
    <div className="space-y-6">
      <header className="border-b border-divider pb-5">
        <p className="mb-2 flex items-center gap-1.5 text-label-sm font-semibold uppercase tracking-wide text-brand-teal">
          <MaterialIcon name="insights" className="text-[17px]" /> Insights
        </p>
        <h1 className="text-headline-lg font-bold text-ink-primary">Course Insights</h1>
        <p className="mt-2 text-body-md text-ink-secondary">Choose a course to see what your practice answers suggest.</p>
      </header>
      {error && <p role="alert" className="rounded border border-alert-crimson-border bg-alert-crimson-bg p-3 text-body-sm text-alert-crimson">{error}</p>}
      {loading ? (
        <p role="status" className="text-body-md text-ink-secondary">Loading your courses…</p>
      ) : selectedCourses.length === 0 ? (
        <section className="rounded-lg border border-divider bg-paper p-5">
          <h2 className="text-title-md font-bold">No courses selected</h2>
          <p className="mt-2 text-body-sm text-ink-secondary">Choose courses in School and courses. If course data is missing, contact support.</p>
          <div className="mt-4 flex flex-wrap gap-3"><Link to="/onboarding" className="inline-flex min-h-10 items-center rounded bg-brand-navy px-3 py-2 text-label-lg font-semibold text-on-brand-navy">School and courses</Link><Link to="/support" className="inline-flex min-h-10 items-center text-label-sm font-semibold text-brand-navy underline">Contact support</Link></div>
        </section>
      ) : (
        <section aria-label="Courses with insights" className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {selectedCourses.map((course) => (
            <article key={course.id} className={`flex min-w-0 flex-col justify-between gap-4 rounded-lg border border-divider bg-paper p-5 ${activeCourse?.id === course.id ? "border-l-[3px] border-l-brand-navy" : ""}`}>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-label-sm font-bold text-brand-navy">{course.code}</span>
                  {activeCourse?.id === course.id && <span className="rounded bg-badge-fill px-2 py-0.5 text-label-sm font-semibold text-badge-ink">Active course</span>}
                </div>
                <h2 className="mt-1 break-words text-title-md font-bold text-ink-primary">{course.title}</h2>
                <CourseObservation id={course.id} code={course.code} />
              </div>
              <div className="border-t border-divider pt-3">
                <Link to={`/course/${encodeURIComponent(course.code)}/insights`} className="inline-flex min-h-10 items-center gap-1.5 rounded bg-brand-navy px-3.5 py-2 text-label-lg font-semibold text-on-brand-navy hover:bg-brand-navy-hover">
                  View Insights <MaterialIcon name="arrow_forward" className="text-[17px]" />
                </Link>
              </div>
            </article>
          ))}
        </section>
      )}
    </div>
  );
}
