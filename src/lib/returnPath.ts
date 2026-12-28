// Only return to known in-app student destinations.
export function returnPath(path: unknown) {
  return typeof path === 'string' && /^\/(?:dashboard|courses|my-learning|insights|support|creator|cohort-request|course\/[^/?#\\]+\/(?:study|cbt|insights|blueprint|guided|week\/\d+))(?:[?#].*)?$/.test(path)
    ? path : '/dashboard'
}
