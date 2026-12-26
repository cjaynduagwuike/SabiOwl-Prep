import { openStaxReadings } from '../lib/openStaxReadings'

export function OpenStaxReadings({ courseCode, weekNumber }: { courseCode: string; weekNumber: number }) {
  const readings = openStaxReadings(courseCode, weekNumber)
  if (!readings.length) return null
  return <div className="mt-4 border-t border-divider pt-4"><p className="text-label-sm font-bold text-ink-primary">Free textbook sections</p><p className="mt-1 text-label-sm text-ink-secondary">Supplementary reading on OpenStax. Check your school LMS for the official scope.</p><ul className="mt-3 space-y-2">{readings.map((reading) => <li key={reading.url}><a href={reading.url} target="_blank" rel="noopener noreferrer" className="block rounded border border-divider bg-paper px-3 py-2 text-body-sm text-brand-navy hover:border-brand-navy focus-visible:outline-2 focus-visible:outline-brand-navy"><span className="font-semibold">{reading.title} ↗</span><span className="mt-0.5 block text-label-sm text-ink-secondary">OpenStax · {reading.book}</span></a></li>)}</ul></div>
}
