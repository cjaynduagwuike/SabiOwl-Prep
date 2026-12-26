export type OpenStaxReading = { title: string; book: string; url: string }

// Curated links to free OpenStax sections. These are supplementary readings, not official LMS assignments.
// The app links out to OpenStax; it does not copy or host textbook content.
const MTH_101_READINGS: Record<number, OpenStaxReading[]> = {
  1: [{ title: 'Set Operations with Two Sets', book: 'Contemporary Mathematics', url: 'https://openstax.org/books/contemporary-mathematics/pages/1-4-set-operations-with-two-sets' }],
  2: [
    { title: 'Linear Inequalities and Absolute Value Inequalities', book: 'Algebra and Trigonometry 2e', url: 'https://openstax.org/books/algebra-and-trigonometry-2e/pages/2-7-linear-inequalities-and-absolute-value-inequalities' },
    { title: 'Polynomials', book: 'College Algebra 2e', url: 'https://openstax.org/books/college-algebra-2e/pages/1-4-polynomials' },
  ],
  3: [{ title: 'Quadratic Equations', book: 'College Algebra 2e', url: 'https://openstax.org/books/college-algebra-2e/pages/2-5-quadratic-equations' }],
  4: [{ title: 'Quadratic Functions', book: 'College Algebra 2e', url: 'https://openstax.org/books/college-algebra-2e/pages/5-1-quadratic-functions' }],
  5: [{ title: 'Logarithmic Properties', book: 'College Algebra 2e', url: 'https://openstax.org/books/college-algebra-2e/pages/6-5-logarithmic-properties' }],
  6: [
    { title: 'Arithmetic Sequences', book: 'College Algebra 2e', url: 'https://openstax.org/books/college-algebra-2e/pages/9-2-arithmetic-sequences' },
    { title: 'Geometric Sequences', book: 'College Algebra 2e', url: 'https://openstax.org/books/college-algebra-2e/pages/9-3-geometric-sequences' },
  ],
  7: [
    { title: 'Series and Their Notations', book: 'College Algebra 2e', url: 'https://openstax.org/books/college-algebra-2e/pages/9-4-series-and-their-notations' },
    { title: 'Binomial Theorem', book: 'College Algebra 2e', url: 'https://openstax.org/books/college-algebra-2e/pages/9-6-binomial-theorem' },
  ],
  8: [{ title: 'Unit Circle: Sine and Cosine Functions', book: 'Precalculus 2e', url: 'https://openstax.org/books/precalculus-2e/pages/5-2-unit-circle-sine-and-cosine-functions' }],
  9: [
    { title: 'Simplifying and Verifying Trigonometric Identities', book: 'Precalculus 2e', url: 'https://openstax.org/books/precalculus-2e/pages/7-1-simplifying-and-verifying-trigonometric-identities' },
    { title: 'Solving Trigonometric Equations', book: 'Precalculus 2e', url: 'https://openstax.org/books/precalculus-2e/pages/7-5-solving-trigonometric-equations' },
  ],
  10: [{ title: 'Polar Form of Complex Numbers', book: 'Precalculus 2e', url: 'https://openstax.org/books/precalculus-2e/pages/8-5-polar-form-of-complex-numbers' }],
}

export function openStaxReadings(courseCode: string, weekNumber: number): OpenStaxReading[] {
  return courseCode.trim().toUpperCase() === 'MTH 101' ? MTH_101_READINGS[weekNumber] ?? [] : []
}
