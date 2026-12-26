export const demoSemester = {
  courseCode: 'MTH 101',
  termStart: '2027-01-08',
  schoolWeek: 6,
  studiedWeeks: [1, 2, 3, 4, 7],
  reviewWeek: 7,
  reviewId: 'week-6-starter',
} as const

export const demoCoursePath = `/course/${encodeURIComponent(demoSemester.courseCode)}`
export const demoReviewPath = `${demoCoursePath}/cbt?review=${demoSemester.reviewId}`
