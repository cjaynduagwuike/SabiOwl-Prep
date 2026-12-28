import { useEffect, useState } from 'react'
import type { WeekPoint } from '../lib/courseInsightMatrix'

const xFor = (rating: number) => 55 + (rating - 1) / 4 * 290
const yFor = (wrongPct: number) => 265 - wrongPct / 100 * 230

export function CourseInsightMatrix({ points, demoCourseCode }: { points: WeekPoint[]; demoCourseCode?: string }) {
  const [selected, setSelected] = useState<string | null>(null)
  const [hovered, setHovered] = useState<string | null>(null)
  const chosen = points.find((point) => `${point.source}:${point.weekNumber}` === (hovered ?? selected))
  useEffect(() => {
    if (!selected) return
    const closeOnOutside = (event: PointerEvent) => {
      if (event.target instanceof Element && !event.target.closest('[data-matrix-point]')) setSelected(null)
    }
    document.addEventListener('pointerdown', closeOnOutside)
    return () => document.removeEventListener('pointerdown', closeOnOutside)
  }, [selected])
  const cohortCount = points.filter((point) => point.source === 'cohort').length
  const personalCount = points.filter((point) => point.source === 'personal').length
  const illustrativeCount = points.filter((point) => point.source === 'illustrative').length
  return <section id="difficulty-matrix" className="scroll-mt-24 rounded-lg border border-divider bg-paper p-4" aria-labelledby="matrix-heading">
    <h2 id="matrix-heading" className="text-title-md font-bold text-ink-primary">Difficulty × practice: 2×2 matrix</h2>
    <p className="mt-1 text-body-sm text-ink-secondary">{demoCourseCode
      ? `Each point pairs an illustrative difficulty rating with a seeded wrong-answer estimate for ${demoCourseCode}.`
      : 'Rate a week to reveal it here. Left to right shows difficulty; bottom to top shows wrong answers. Outlined points are illustrative competition data until enough real students contribute.'}</p>
    <p className="mt-2 text-label-sm text-ink-muted">Hover over a point on desktop, or tap one on mobile, to see its meaning. Tap outside to close.</p>
    <div className="mt-2 flex flex-wrap gap-4 text-label-sm text-ink-secondary">{!demoCourseCode && <><span><span className="font-bold text-brand-teal">◆</span> You ({personalCount})</span><span><span className="font-bold text-brand-navy">●</span> Cohort ({cohortCount})</span></>}<span><span className="font-bold text-brand-navy">○</span> Illustrative ({illustrativeCount})</span></div>
    <div className="mt-3 overflow-x-auto"><svg viewBox="0 0 400 335" role="img" aria-label="Four quadrant chart of perceived difficulty and wrong answer rate" className="mx-auto w-full max-w-[520px] min-w-[320px]">
      <rect x="55" y="35" width="145" height="115" fill="#fff1f2" /><rect x="200" y="35" width="145" height="115" fill="#fffbeb" /><rect x="55" y="150" width="145" height="115" fill="#f0fdfa" /><rect x="200" y="150" width="145" height="115" fill="#f1f5f9" />
      <rect x="55" y="35" width="290" height="230" fill="none" stroke="#94a3b8" /><line x1="200" y1="35" x2="200" y2="265" stroke="#94a3b8" strokeDasharray="4 4" /><line x1="55" y1="150" x2="345" y2="150" stroke="#94a3b8" strokeDasharray="4 4" />
      <text x="68" y="57" fontSize="11" fontWeight="600" fill="#9f1239">Hidden friction</text><text x="213" y="57" fontSize="11" fontWeight="600" fill="#92400e">High friction</text><text x="68" y="252" fontSize="11" fontWeight="600" fill="#0f766e">Lower friction</text><text x="213" y="252" fontSize="11" fontWeight="600" fill="#475569">Feels hard, fewer wrong</text>
      <text x="200" y="305" textAnchor="middle" fontSize="12" fill="#475569">Perceived difficulty →</text><text x="16" y="150" transform="rotate(-90 16 150)" textAnchor="middle" fontSize="12" fill="#475569">Wrong answers →</text><text x="55" y="284" fontSize="10" fill="#64748b">1/5</text><text x="327" y="284" fontSize="10" fill="#64748b">5/5</text>
      {points.map((point) => { const x = xFor(point.rating); const y = yFor(point.wrongPct); const key = `${point.source}:${point.weekNumber}`; return <g key={key} data-matrix-point role="button" tabIndex={0} aria-label={`${point.source === 'personal' ? 'Your' : point.source === 'cohort' ? 'Cohort' : 'Illustrative'} Week ${point.weekNumber}: ${point.title}, difficulty ${point.rating.toFixed(1)} out of 5, ${point.wrongPct.toFixed(0)} percent wrong`} onMouseEnter={() => setHovered(key)} onMouseLeave={() => setHovered(null)} onFocus={() => setHovered(key)} onBlur={() => setHovered(null)} onClick={() => setSelected((current) => current === key ? null : key)} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setSelected(key) } }} className="cursor-pointer"><circle cx={x} cy={y} r="18" fill="transparent" />{point.source === 'cohort' ? <circle cx={x} cy={y} r="6" fill="#1e3a8a" /> : point.source === 'illustrative' ? <circle cx={x} cy={y} r="6" fill="white" stroke="#1e3a8a" strokeWidth="2" /> : <rect x={x - 5} y={y - 5} width="10" height="10" transform={`rotate(45 ${x} ${y})`} fill="#0d9488" stroke="white" />}</g> })}
      {chosen && <foreignObject x={Math.max(55, Math.min(175, xFor(chosen.rating) - 85))} y={yFor(chosen.wrongPct) > 125 ? yFor(chosen.wrongPct) - 88 : yFor(chosen.wrongPct) + 18} width="170" height="80" className="pointer-events-none"><div className="rounded border border-brand-navy bg-paper p-2 text-[11px] leading-snug text-ink-primary shadow-md"><strong className="block truncate">Week {chosen.weekNumber} · {chosen.title}</strong><span>{chosen.source === 'personal' ? 'Your' : chosen.source === 'cohort' ? 'Cohort' : 'Illustrative'} point · Difficulty {chosen.rating.toFixed(1)}/5 · {chosen.wrongPct.toFixed(0)}% wrong</span></div></foreignObject>}
    </svg></div>
    {points.length > 0 && <details className="mt-4 overflow-x-auto text-body-sm">
      <summary className="font-semibold text-brand-navy">Compare the figures in a table</summary>
      <p className="my-3">Look for topics you rated difficult and often missed. Class averages describe the group, not your individual understanding.</p>
      <table className="w-full text-left"><thead><tr><th>Week and source</th><th>Difficulty</th><th>Incorrect</th></tr></thead><tbody>
        {points.map(p=><tr key={p.source+p.weekNumber} className="border-t border-divider"><th scope="row" className="py-3 pr-2 font-medium">{p.weekNumber} · {p.title}<span className="block text-label-sm">{p.source} · {p.sample}</span></th><td>{p.rating.toFixed(1)}/5</td><td>{p.wrongPct.toFixed(0)}%</td></tr>)}
      </tbody></table>
    </details>}
    {chosen && <p role="status" className="mt-2 rounded border border-divider bg-canvas p-2 text-body-sm text-ink-secondary"><strong className="text-ink-primary">{chosen.source === 'personal' ? 'You' : chosen.source === 'cohort' ? 'Cohort' : 'Illustrative'} · Week {chosen.weekNumber}: {chosen.title}</strong><br />Difficulty {chosen.rating.toFixed(1)}/5 · {chosen.wrongPct.toFixed(0)}% wrong · {chosen.sample}</p>}
    {points.length === 0 && <p className="mt-2 rounded bg-canvas p-3 text-body-sm text-ink-secondary">{demoCourseCode
      ? 'No seeded estimates are available for this course yet.'
      : 'Rate a week above to reveal its comparison. Your own practice point appears after five distinct graded questions. Real cohort points need at least five students for each axis and ten graded answers.'}</p>}
  </section>
}
