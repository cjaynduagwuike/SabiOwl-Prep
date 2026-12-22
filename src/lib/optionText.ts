/** Remove a source label only when it duplicates the label displayed by the UI. */
export function stripOptionPrefix(text: string, expectedKey: string): string {
  const match = text.match(/^\s*([A-D])[.)]\s+/i);
  return match?.[1]?.toUpperCase() === expectedKey.toUpperCase()
    ? text.slice(match[0].length)
    : text;
}
