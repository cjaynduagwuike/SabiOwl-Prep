/** Remove a source label only when it duplicates the label displayed by the UI. */
export function stripOptionPrefix(text: string, expectedKey: string): string {
  let cleaned = text;
  let match = cleaned.match(/^\s*([A-D])[.)]\s+/i);
  while (match?.[1]?.toUpperCase() === expectedKey.toUpperCase()) {
    cleaned = cleaned.slice(match[0].length);
    match = cleaned.match(/^\s*([A-D])[.)]\s+/i);
  }
  return cleaned;
}
