/** Only explicit, step-specific struggle can offer a pin. An offer never records one. */
export function pinSuggestion(messages: string[]): string | null {
  const recent = messages.slice(-6).map(message => message.trim().toLowerCase());
  const current = recent.at(-1) ?? "";
  if (!current || /^(hi|hello|hey|thanks|thank you)[!?. ]*$/.test(current)) return null;
  const cannotStart = /\b(?:can't|cannot|can not|don't know how to|do not know how to|unsure how to) (?:even )?(?:start|begin)\b/.test(current);
  if (cannotStart && recent.slice(0, -1).some(message => /\b(?:can't|cannot|can not|don't know how to|do not know how to|unsure how to) (?:even )?(?:start|begin)\b/.test(message)))
    return "You’ve said more than once that you cannot start this step.";
  const misconception = current.match(/\b(?:i thought|i assumed|i keep thinking)\s+(.{8,100}?)\s+(?:but|however|yet)\b/);
  if (misconception?.[1] && /\b(?:equation|sign|negative|positive|minus|plus|add|subtract|divide|multiply|factor|exponent|power|slope|gradient|variable|term|coefficient|derivative|integral|fraction|root|zero|value|x|y)\b|[=+*/^-]/.test(misconception[1]))
    return `You described a specific idea that may be blocking this step: “${misconception[1].trim()}”.`;
  return null;
}
