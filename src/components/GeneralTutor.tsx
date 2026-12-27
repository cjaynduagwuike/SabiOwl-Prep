import { onOpenTutor } from "./openTutor";
import { Suspense, lazy, useEffect, useRef, useState, type MouseEvent } from "react";

const GeneralTutorPanel = lazy(() =>
  import("./GeneralTutorPanel").then((module) => ({ default: module.GeneralTutorPanel })),
);

export function GeneralTutor({ hidden = false, showLauncher = true }: { hidden?: boolean; showLauncher?: boolean }) {
  const [open, setOpen] = useState(false);
  const [hasOpened, setHasOpened] = useState(false);
  const launcher = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (hidden) setOpen(false);
  }, [hidden]);

  useEffect(() => onOpenTutor((opener) => {
    launcher.current = opener;
    setHasOpened(true);
    setOpen(true);
  }), []);

  if (hidden) return null;

  function toggleTutor(event: MouseEvent<HTMLButtonElement>) {
    launcher.current = event.currentTarget;
    if (!open) setHasOpened(true);
    setOpen((current) => !current);
  }

  return (
    <>
      {showLauncher && <button
        type="button"
        aria-expanded={open}
        aria-controls="general-tutor-panel"
        onClick={toggleTutor}
        className="fixed bottom-20 right-4 z-50 min-h-11 rounded-full border border-brand-teal bg-brand-navy px-4 py-2 text-label-sm font-bold text-white shadow-lg lg:bottom-16 lg:right-6"
      >
        <img src="/sabiowl-wave.svg" alt="" aria-hidden="true" className="mr-2 inline-block h-7 w-7 align-middle" />
        <span className="align-middle">Ask SabiOwl</span>
      </button>}
      {hasOpened && (
        <Suspense fallback={open ? <div role="status" className="fixed bottom-36 right-3 z-50 rounded-lg border border-divider bg-paper p-4 text-body-sm text-ink-secondary shadow-xl lg:bottom-32 lg:right-6">Opening SabiOwl…</div> : null}>
          <GeneralTutorPanel
            open={open}
            onClose={() => setOpen(false)}
            launcherRef={launcher}
          />
        </Suspense>
      )}
    </>
  );
}
