import { ArrowLeft, ArrowRight, BadgeCheck, BookOpen, ChartColumn, ChartSpline, ChevronDown, CircleAlert, CircleCheck, CircleQuestionMark, CircleUser, Clock, Eye, Flag, GraduationCap, Infinity as InfinityIcon, LayoutDashboard, ListChecks, Lock, LogOut, NotebookPen, RotateCcw, ShieldCheck, SlidersHorizontal, Sparkles, Target, Timer, TriangleAlert, Upload, X } from 'lucide-react'

const icons = { account_circle: CircleUser, all_inclusive: InfinityIcon, arrow_back: ArrowLeft, arrow_forward: ArrowRight, auto_awesome: Sparkles, check_circle: CircleCheck, close: X, edit_note: NotebookPen, error: CircleAlert, expand_more: ChevronDown, flag: Flag, help: CircleQuestionMark, insights: ChartSpline, lock: Lock, logout: LogOut, menu_book: BookOpen, monitoring: ChartColumn, restart_alt: RotateCcw, schedule: Clock, school: GraduationCap, target: Target, tune: SlidersHorizontal, upload: Upload, verified: BadgeCheck, warning: TriangleAlert, quiz: ListChecks, timer: Timer, space_dashboard: LayoutDashboard, visibility: Eye, verified_user: ShieldCheck }

export function MaterialIcon({ name, className = '' }: { name: string; className?: string }) {
  const Icon = icons[name as keyof typeof icons] ?? CircleQuestionMark
  return <Icon className={`inline-block shrink-0 ${className}`} size="1.2em" aria-hidden="true" />
}
