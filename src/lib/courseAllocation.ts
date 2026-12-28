export type CourseDifficultyInput = {
  courseCode: string
  averageRating: number | null
  eligibleRaters: number
}

const NEUTRAL_DIFFICULTY = 3
const RATER_THRESHOLD = 10
const EQUAL_SHARE = 0.5

export function adjustedCourseDifficulty(
  averageRating: number | null,
  eligibleRaters: number,
): number {
  if (averageRating === null || eligibleRaters <= 0) return NEUTRAL_DIFFICULTY
  const confidence = Math.min(eligibleRaters / RATER_THRESHOLD, 1)
  return NEUTRAL_DIFFICULTY + (averageRating - NEUTRAL_DIFFICULTY) * confidence
}

export function allocateCourseMinutesByDifficulty(
  courses: CourseDifficultyInput[],
  totalMinutes: number,
): Record<string, number> {
  const uniqueCourses = [...new Map(courses.map((course) => [course.courseCode, course])).values()]
  if (uniqueCourses.length === 0) return {}

  const minutes = Math.max(0, Math.floor(totalMinutes))
  const difficulties = uniqueCourses.map((course) => adjustedCourseDifficulty(course.averageRating, course.eligibleRaters))
  const difficultyTotal = difficulties.reduce((total, difficulty) => total + difficulty, 0)
  const exactMinutes = uniqueCourses.map((course, index) => {
    const share = EQUAL_SHARE / uniqueCourses.length
      + (1 - EQUAL_SHARE) * difficulties[index]! / difficultyTotal
    return { courseCode: course.courseCode, exact: minutes * share }
  })

  const result = Object.fromEntries(exactMinutes.map(({ courseCode, exact }) => [courseCode, Math.floor(exact)]))
  let remainder = minutes - Object.values(result).reduce((total, value) => total + value, 0)
  const remainderOrder = [...exactMinutes].sort((a, b) =>
    (b.exact - Math.floor(b.exact)) - (a.exact - Math.floor(a.exact))
      || a.courseCode.localeCompare(b.courseCode),
  )
  for (let index = 0; remainder > 0; index += 1, remainder -= 1) {
    const course = remainderOrder[index % remainderOrder.length]!
    result[course.courseCode] = (result[course.courseCode] ?? 0) + 1
  }
  return result
}
