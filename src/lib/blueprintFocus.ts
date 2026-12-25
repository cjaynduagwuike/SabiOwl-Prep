export function blueprintFocusWeek(
  publishedWeeks: number[],
  progress: { week_number: number; status: string }[],
): number | null {
  const ordered = [...new Set(publishedWeeks)].sort((a, b) => a - b)
  const studying = ordered.find((number) => progress.some((row) => row.week_number === number && row.status === 'studying'))
  if (studying) return studying
  const studied = ordered.filter((number) => progress.some((row) => row.week_number === number && row.status === 'studied'))
  const lastStudied = studied.at(-1)
  return ordered.find((number) => lastStudied !== undefined && number > lastStudied) ?? ordered.find((number) => !studied.includes(number)) ?? ordered[0] ?? null
}
