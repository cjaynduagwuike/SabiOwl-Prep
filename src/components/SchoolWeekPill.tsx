import { useEffect, useRef, useState } from 'react'
import type { SchoolCalendar } from '../lib/academicCalendar'
import { currentSchoolWeek } from '../lib/academicCalendar'

function displayDate(value: string) {
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${value}T12:00:00Z`))
}

export function SchoolWeekPill({ calendar, today }: { calendar: SchoolCalendar; today: string }) {
  const [pinned, setPinned] = useState(false)
  const [hovered, setHovered] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const weekNumber = currentSchoolWeek(calendar.weeks, today)
  const current = calendar.weeks.find((week) => week.week_number === weekNumber)
  const next = weekNumber === null ? calendar.weeks.find((week) => week.starts_on > today) : null
  const open = pinned || hovered

  useEffect(() => {
    if (!pinned) return
    const closeOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setPinned(false)
    }
    document.addEventListener('pointerdown', closeOutside)
    return () => document.removeEventListener('pointerdown', closeOutside)
  }, [pinned])

  const status = current ? `Week ${current.week_number}` : next ? 'Before term' : 'Term ended'
  return <div ref={root} className="relative shrink-0" onPointerEnter={(event) => { if (event.pointerType === 'mouse') setHovered(true) }} onPointerLeave={(event) => { if (event.pointerType === 'mouse') setHovered(false) }} onKeyDown={(event) => { if (event.key === 'Escape') { setPinned(false); setHovered(false) } }}>
    <button type="button" aria-expanded={open} aria-controls="school-week-info" onClick={() => setPinned((value) => !value)} className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-divider bg-paper px-3 py-1.5 text-label-sm font-semibold text-brand-navy hover:border-brand-navy focus-visible:outline-2 focus-visible:outline-brand-navy">
      <span aria-hidden="true" className="text-brand-teal">ⓘ</span>
      <span>What week?</span>
      <span className="text-ink-secondary">{status}</span>
      <span aria-hidden="true" className={`text-ink-muted transition-transform ${open ? 'rotate-180' : ''}`}>⌄</span>
    </button>
    {open && <div id="school-week-info" role="status" className="absolute right-0 top-full z-30 mt-2 w-[min(20rem,calc(100vw-2rem))] rounded-lg border border-divider bg-paper p-3 text-body-sm text-ink-secondary shadow-lg">
      {current ? <><p className="font-bold text-ink-primary">School Week {current.week_number} of {calendar.weeks.length}</p><p className="mt-1">{displayDate(current.starts_on)} – {displayDate(current.ends_on)}</p><p className="mt-1">{current.week_kind === 'revision' ? 'Revision week' : 'Learning week'} · {calendar.term.name}</p></> : next ? <><p className="font-bold text-ink-primary">The term has not started yet</p><p className="mt-1">Week {next.week_number} begins {displayDate(next.starts_on)} and ends {displayDate(next.ends_on)}.</p><p className="mt-1">The Study Hub offers Week 1 as a head start.</p></> : <><p className="font-bold text-ink-primary">The term has ended</p><p className="mt-1">The last school week ended {displayDate(calendar.weeks.at(-1)?.ends_on ?? calendar.term.ends_on)}.</p></>}
      <p className="mt-2 border-t border-divider pt-2 text-label-sm text-ink-muted">Dates follow the school calendar ({calendar.term.school_timezone}). Your course week can be changed in Study Hub.</p>
    </div>}
  </div>
}
