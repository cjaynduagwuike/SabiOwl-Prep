export type MathSegment =
  | { kind: "text"; value: string }
  | { kind: "inline"; value: string }
  | { kind: "display"; value: string };

function looksLikeCurrencySpan(inner: string): boolean {
  if (!/^\d/.test(inner)) return false;
  const hasMathSyntax = /[\\^_=+\-*/<>]|\\[a-zA-Z]+/.test(inner);
  const hasProseWord = /\s+[a-zA-Z]{2,}/.test(inner);
  return hasProseWord && !hasMathSyntax;
}

export function tokenizeMathSegments(text: string): MathSegment[] {
  const segments: MathSegment[] = [];
  let i = 0;
  let textBuffer = "";

  const flushText = () => {
    if (textBuffer) {
      segments.push({ kind: "text", value: textBuffer });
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
          !looksLikeCurrencySpan(inner);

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
