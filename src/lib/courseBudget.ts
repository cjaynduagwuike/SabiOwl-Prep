export function allocateCourseMinutes(courseCodes: string[], totalMinutes: number): Record<string, number> {
  const codes = [...new Set(courseCodes)]
  if (!codes.length) return {}
  const minutes = Math.max(0, Math.floor(totalMinutes))
  const share = Math.floor(minutes / codes.length)
  const remainder = minutes % codes.length
  return Object.fromEntries(codes.map((code, index) => [code, share + (index < remainder ? 1 : 0)]))
}

export function balancedRecommendations<T extends { courseCode: string; score: number; weekNumber: number }>(
  recommendations: T[], courseMinutes: Record<string, number>,
): T[] {
  const sorted = recommendations.filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score || a.courseCode.localeCompare(b.courseCode) || a.weekNumber - b.weekNumber)
  const courseCodes = Object.keys(courseMinutes)
  const maxItems = Math.max(4, courseCodes.length)
  const selected: T[] = []
  for (let round = 0; selected.length < maxItems; round += 1) {
    const next = courseCodes.flatMap((code) => {
      if (round >= Math.max(1, Math.floor((courseMinutes[code] ?? 0) / 30))) return []
      const item = sorted.filter((candidate) => candidate.courseCode === code)[round]
      return item ? [item] : []
    }).sort((a, b) => b.score - a.score || a.courseCode.localeCompare(b.courseCode))
    if (!next.length) break
    for (const item of next) {
      if (selected.length >= maxItems) break
      selected.push(item)
    }
  }
  return selected
}
