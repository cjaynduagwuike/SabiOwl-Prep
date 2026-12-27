import { Suspense, lazy, useEffect, useRef, useState } from "react";

const GeneralTutorPanel = lazy(() =>
  import("./GeneralTutorPanel").then((module) => ({ default: module.GeneralTutorPanel })),
);

export function GeneralTutor({ hidden = false }: { hidden?: boolean }) {
  const [open, setOpen] = useState(false);
  const [hasOpened, setHasOpened] = useState(false);
  const launcher = useRef<HTMLButtonElement>(null);

  const [ask, setAsk] = useState<{ text: string } | null>(null);

  useEffect(() => {
    const onAsk = (event: Event) => {
      setAsk({ text: (event as CustomEvent<string>).detail });
      setHasOpened(true);
      setOpen(true);
    };
    window.addEventListener("sabiowl:ask", onAsk);
    return () => window.removeEventListener("sabiowl:ask", onAsk);
  }, []);

  useEffect(() => {
    if (hidden) setOpen(false);
  }, [hidden]);

  if (hidden) return null;

  function toggleTutor() {
    if (!open) setHasOpened(true);
    setOpen((current) => !current);
  }

  return (
    <>
      <button
        ref={launcher}
        type="button"
        aria-expanded={open}
        aria-controls="general-tutor-panel"
        onClick={toggleTutor}
        className="fixed bottom-20 right-4 z-50 min-h-11 rounded-full border border-brand-teal bg-brand-navy px-4 py-2 text-label-sm font-bold text-white shadow-lg lg:bottom-5 lg:right-6"
      >
        <img src="/sabiowl-wave.svg" alt="" aria-hidden="true" className="mr-2 inline-block h-7 w-7 align-middle" />
        <span className="align-middle">Ask SabiOwl</span>
      </button>
      {hasOpened && (
        <Suspense fallback={open ? <div role="status" className="fixed bottom-36 right-3 z-50 rounded-lg border border-divider bg-paper p-4 text-body-sm text-ink-secondary shadow-xl lg:bottom-20 lg:right-6">Opening SabiOwl…</div> : null}>
          <GeneralTutorPanel
            open={open}
            ask={ask}
            onAsked={() => setAsk(null)}
            onClose={() => setOpen(false)}
            launcherRef={launcher}
          />
        </Suspense>
      )}
    </>
  );
}
