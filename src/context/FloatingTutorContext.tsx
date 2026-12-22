import { createContext, useContext, useEffect, type ReactNode } from "react";

const FloatingTutorContext = createContext<(hidden: boolean) => void>(() => {});

export function FloatingTutorProvider({ children, onHiddenChange }: { children: ReactNode; onHiddenChange: (hidden: boolean) => void }) {
  return <FloatingTutorContext.Provider value={onHiddenChange}>{children}</FloatingTutorContext.Provider>;
}

export function useHideFloatingTutor(hidden: boolean) {
  const setHidden = useContext(FloatingTutorContext);
  useEffect(() => {
    setHidden(hidden);
    return () => setHidden(false);
  }, [hidden, setHidden]);
}
