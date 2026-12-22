import { useCourseNotification } from "../hooks/useCourseNotification";

export function CourseNotificationButton({ code, className = "mt-4", compact = false }: { code: string; className?: string; compact?: boolean }) {
  const [enabled, toggle] = useCourseNotification(code);
  return <button type="button" aria-pressed={enabled} onClick={toggle} className={`${className} text-label-sm font-semibold text-brand-navy ${compact ? "rounded-full border border-divider bg-paper px-2.5 py-1" : "underline"}`}>
    {enabled ? "Notification set ✓" : compact ? "Notify Me" : "Notify me when ready"}
  </button>;
}
