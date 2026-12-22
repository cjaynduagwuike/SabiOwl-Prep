import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { MaterialIcon } from "./MaterialIcon";

export type MetricDefinition = { label: string; description: string };

export function MetricHelpTooltip({ id, description }: { id: string; description: string }) {
  return <span id={id} role="tooltip" className="pointer-events-none absolute left-1/2 top-[calc(100%-0.25rem)] z-30 hidden w-[min(18rem,calc(100vw-2rem))] -translate-x-1/2 rounded-lg border border-divider bg-paper p-3 text-left text-body-sm font-normal normal-case tracking-normal text-ink-secondary shadow-lg md:group-hover:block md:group-focus-within:block">{description}</span>;
}

export function MetricHelp({ metrics }: { metrics: readonly MetricDefinition[] }) {
  const [open, setOpen] = useState(false);
  const headingId = useId();
  const closeRef = useRef<HTMLButtonElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
      if (event.key === "Tab") {
        event.preventDefault();
        closeRef.current?.focus();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
      triggerRef.current?.focus();
    };
  }, [open]);

  return <>
    <button ref={triggerRef} type="button" onClick={() => setOpen(true)} className="inline-flex min-h-10 items-center gap-1.5 rounded border border-brand-navy bg-paper px-3 py-2 text-label-sm font-semibold text-brand-navy md:hidden"><MaterialIcon name="help" className="text-[17px]" />Don’t understand?</button>
    {open && createPortal(
      <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm" onPointerDown={(event) => { if (event.target === event.currentTarget) setOpen(false); }}>
        <section role="dialog" aria-modal="true" aria-labelledby={headingId} className="max-h-[calc(100dvh-2rem)] w-full max-w-md overflow-y-auto rounded-xl border border-divider bg-paper p-5 shadow-2xl">
          <div className="flex items-start justify-between gap-3"><h2 id={headingId} className="text-title-md font-bold text-ink-primary">What do these metrics mean?</h2><button ref={closeRef} type="button" aria-label="Close metric explanations" onClick={() => setOpen(false)} className="grid h-10 w-10 shrink-0 place-items-center rounded border border-divider text-ink-secondary hover:bg-row-hover"><MaterialIcon name="close" className="text-[20px]" /></button></div>
          <dl className="mt-4 space-y-3">{metrics.map((metric) => <div key={metric.label} className="rounded-lg bg-canvas p-3"><dt className="text-body-sm font-bold text-brand-navy">{metric.label}</dt><dd className="mt-1 text-body-sm text-ink-secondary">{metric.description}</dd></div>)}</dl>
        </section>
      </div>,
      document.body,
    )}
  </>;
}
