export type MathSegment =
  | { kind: "text"; value: string }
  | { kind: "inline"; value: string }
  | { kind: "display"; value: string };

// Match compact expressions only. Prose surrounding an expression stays in text nodes.
const BARE_MATH_RE = /\b(?:[A-Za-z0-9]+(?:\^[A-Za-z0-9{}]+|_[A-Za-z0-9{}]+))(?:\s*[+\-*/=]\s*[A-Za-z0-9()^_{}]+)*|\b[A-Za-z0-9()^_{}]+\s*=\s*[A-Za-z0-9()^_{}]+(?:\s*[+\-*/]\s*[A-Za-z0-9()^_{}]+)*/g;

function pushTextWithBareMath(value: string, segments: MathSegment[]) {
  let start = 0;
  for (const match of value.matchAll(BARE_MATH_RE)) {
    const index = match.index;
    if (index > start) segments.push({ kind: "text", value: value.slice(start, index) });
    segments.push({ kind: "inline", value: match[0] });
    start = index + match[0].length;
  }
  if (start < value.length) segments.push({ kind: "text", value: value.slice(start) });
}

function looksLikeCurrencySpan(inner: string): boolean {
  if (!/^\d/.test(inner)) return false;
  const hasMathSyntax = /[\\^_=+\-*/<>]|\\[a-zA-Z]+/.test(inner);
  const hasProseWord = /\s+[a-zA-Z]{2,}/.test(inner);
  return hasProseWord && !hasMathSyntax;
}

function looksLikeProse(inner: string): boolean {
  return !inner.includes("\\") && /\b[A-Za-z]{3,}\s+[A-Za-z]{3,}\b/.test(inner);
}

export function tokenizeMathSegments(text: string): MathSegment[] {
  const segments: MathSegment[] = [];
  let i = 0;
  let textBuffer = "";

  const flushText = () => {
    if (textBuffer) {
      pushTextWithBareMath(textBuffer, segments);
      textBuffer = "";
    }
  };

  while (i < text.length) {
    // Escaped \$ -> literal $
    if (text[i] === "\\" && text[i + 1] === "$") {
      textBuffer += "$";
      i += 2;
      continue;
    }

    // Display math $$...$$
    if (text[i] === "$" && text[i + 1] === "$") {
      const closeIdx = text.indexOf("$$", i + 2);
      if (closeIdx !== -1) {
        const inner = text.slice(i + 2, closeIdx).trim();
        if (inner) {
          flushText();
          segments.push({ kind: "display", value: inner });
          i = closeIdx + 2;
          continue;
        }
      }
    }

    // Standalone \begin{...}...\end{...} block
    if (text.startsWith("\\begin{", i)) {
      const envMatch = text
        .slice(i)
        .match(/^\\begin\{(aligned|align\*?|cases|matrix|pmatrix|bmatrix)\}/);
      if (envMatch) {
        const envName = envMatch[1];
        const endTag = `\\end{${envName}}`;
        const closeIdx = text.indexOf(endTag, i + envMatch[0].length);
        if (closeIdx !== -1) {
          flushText();
          segments.push({
            kind: "display",
            value: text.slice(i, closeIdx + endTag.length),
          });
          i = closeIdx + endTag.length;
          continue;
        }
      }
    }

    // Inline math $...$
    if (text[i] === "$") {
      const closeIdx = text.indexOf("$", i + 1);
      if (closeIdx !== -1) {
        const inner = text.slice(i + 1, closeIdx);
        const validDelimiters =
          inner.length > 0 &&
          !inner.includes("\n") &&
          !/^\s/.test(inner) &&
          !/\s$/.test(inner) &&
          !looksLikeCurrencySpan(inner) &&
          !looksLikeProse(inner);

        if (validDelimiters) {
          flushText();
          segments.push({ kind: "inline", value: inner.trim() });
          i = closeIdx + 1;
          continue;
        }
      }
    }

    textBuffer += text[i];
    i += 1;
  }

  flushText();
  return segments;
}
