import { onOpenTutor } from "./openTutor";
import { Suspense, lazy, useEffect, useRef, useState, type MouseEvent } from "react";

const GeneralTutorPanel = lazy(() =>
  import("./GeneralTutorPanel").then((module) => ({ default: module.GeneralTutorPanel })),
);

export function GeneralTutor({ hidden = false, showLauncher = true }: { hidden?: boolean; showLauncher?: boolean }) {
  const [open, setOpen] = useState(false);
  const [topic, setTopic] = useState<string>()
  const [hasOpened, setHasOpened] = useState(false);
  const launcher = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (hidden) setOpen(false);
  }, [hidden]);

  useEffect(() => onOpenTutor((opener) => {
    launcher.current = opener;
    setTopic(opener.dataset.topic);
    setHasOpened(true);
    setOpen(true);
  }), []);

  if (hidden) return null;

  function toggleTutor(event: MouseEvent<HTMLButtonElement>) {
    launcher.current = event.currentTarget;
    setTopic(undefined);
    if (!open) setHasOpened(true);
    setOpen((current) => !current);
  }

  return (
    <>
      {showLauncher && <button
        type="button"
        aria-label="Ask SabiOwl" aria-expanded={open}
        aria-controls="general-tutor-panel"
        onClick={toggleTutor}
        className="inline-flex min-h-11 items-center whitespace-nowrap rounded px-2 text-label-sm font-bold text-badge-ink hover:bg-badge-fill"
      >
        <img src="/sabiowl-wave.svg" alt="" aria-hidden="true" className="mr-2 hidden h-7 w-7 xl:inline-block align-middle" />
        <span className="align-middle">Ask<span className="hidden sm:inline"> SabiOwl</span></span>
      </button>}
      {hasOpened && (
        <Suspense fallback={open ? <div role="status" className="fixed bottom-36 right-3 z-50 rounded-lg border border-divider bg-paper p-4 text-body-sm text-ink-secondary shadow-xl lg:bottom-32 lg:right-6">Opening SabiOwl…</div> : null}>
          <GeneralTutorPanel
            open={open} topic={topic}
            onClose={() => setOpen(false)}
            launcherRef={launcher}
          />
        </Suspense>
      )}
    </>
  );
}
