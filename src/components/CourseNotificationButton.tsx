import { useCourseNotification } from "../hooks/useCourseNotification";

export function CourseNotificationButton({ code }: { code: string }) {
  const [enabled, toggle] = useCourseNotification(code);
  return <button type="button" aria-pressed={enabled} onClick={toggle} className="mt-4 text-label-sm font-semibold text-brand-navy underline">
    {enabled ? "Notification set ✓" : "Notify me when ready"}
  </button>;
}
