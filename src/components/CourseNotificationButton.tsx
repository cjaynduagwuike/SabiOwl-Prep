import { useCourseNotification } from "../hooks/useCourseNotification";

export function CourseNotificationButton({ code, className = "mt-4" }: { code: string; className?: string }) {
  const [enabled, toggle] = useCourseNotification(code);
  return <button type="button" aria-pressed={enabled} onClick={toggle} className={`${className} text-label-sm font-semibold text-brand-navy underline`}>
    {enabled ? "Notification set ✓" : "Notify me when ready"}
  </button>;
}
