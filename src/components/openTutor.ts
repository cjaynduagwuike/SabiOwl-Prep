const OPEN_TUTOR = 'sabiowl:open-tutor'

/** Opens the app-wide tutor from anywhere on a page. Focus returns to the opener when the tutor closes. */
export function openTutor(opener: HTMLButtonElement) {
  window.dispatchEvent(new CustomEvent(OPEN_TUTOR, { detail: opener }))
}

export function onOpenTutor(listener: (opener: HTMLButtonElement) => void) {
  const handle = (event: Event) => listener((event as CustomEvent<HTMLButtonElement>).detail)
  window.addEventListener(OPEN_TUTOR, handle)
  return () => window.removeEventListener(OPEN_TUTOR, handle)
}
