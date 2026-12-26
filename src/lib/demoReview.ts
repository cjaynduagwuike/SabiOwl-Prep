import type { AttemptReviewRow } from './rpc'
import type { WeekEvidence } from './studyMetrics'
import { demoSemester } from './demoSemester'

const questions: Array<Pick<AttemptReviewRow, 'stem' | 'options' | 'selected_key' | 'correct_key' | 'is_guessing' | 'rationale_md'>> = [
  {
    stem: 'Find the sum of the first five terms of $3, 7, 11, \u2026$.',
    options: ['45', '50', '55', '60'],
    selected_key: 'A', correct_key: 'C', is_guessing: false,
    rationale_md: 'The fifth term is $3+4(4)=19$. Multiply the mean of the first and last terms by five: $5(3+19)/2=55$.',
  },
  {
    stem: 'What is the sum of the first four terms of $2, 6, 18, \u2026$?',
    options: ['26', '54', '78', '80'],
    selected_key: 'D', correct_key: 'D', is_guessing: false,
    rationale_md: 'The fourth term is $54$. The sum is $2+6+18+54=80$.',
  },
  {
    stem: 'Find the sum of the infinite geometric series $6+3+1.5+\u2026$.',
    options: ['9', '12', '15', 'The series diverges'],
    selected_key: 'B', correct_key: 'B', is_guessing: true,
    rationale_md: 'The common ratio is $1/2$, so the series converges and its sum is $6/(1-1/2)=12$.',
  },
  {
    stem: 'What is the coefficient of $x^2$ in $(1+x)^5$?',
    options: ['5', '10', '15', '20'],
    selected_key: 'A', correct_key: 'B', is_guessing: false,
    rationale_md: 'Choose the two factors that supply an $x$. There are $\\binom{5}{2}=10$ choices.',
  },
  {
    stem: 'Which series has a finite sum?',
    options: ['$4+8+16+\\dots$', '$3+3+3+\\dots$', '$8-4+2-1+\\dots$', '$1-2+4-8+\\dots$'],
    selected_key: 'D', correct_key: 'C', is_guessing: true,
    rationale_md: 'A geometric series converges when $|r|<1$. Only the third series meets that condition, with $r=-1/2$.',
  },
]

export const demoReviewRows: AttemptReviewRow[] = questions.map((question, index) => ({
  ...question,
  question_id: `demo-series-${index + 1}`,
  position: index + 1,
  week_number: demoSemester.reviewWeek,
  flagged: index === 0,
  is_correct: question.selected_key === question.correct_key,
}))

export const demoReviewEvidence: WeekEvidence = {
  answered: demoReviewRows.length,
  correct: demoReviewRows.filter((row) => row.is_correct).length,
  distinctQuestions: demoReviewRows.length,
}
