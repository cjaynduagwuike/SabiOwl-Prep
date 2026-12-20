import katex from "katex";

interface MathTextProps {
  text: string;
  block?: boolean;
  className?: string;
}

const LATEX_DETECTION_RE =
  /(\$\$[\s\S]+?\$\$|\$[^$\n]+?\$|\\(?:frac|sqrt|sum|int|lim|cdot|times|div|pm|leq|geq|neq|approx|infty|alpha|beta|theta|pi|lambda|Delta|to|rightarrow|left|right)\b|[A-Za-z0-9]_[A-Za-z0-9{]|[A-Za-z0-9]\^[A-Za-z0-9{])/;

function renderKatexHtml(latex: string, displayMode: boolean): string | null {
  try {
    return katex.renderToString(latex, {
      displayMode,
      throwOnError: false,
      strict: false,
    });
  } catch {
    return null;
  }
}

function renderBoldText(text: string, keyPrefix: string) {
  return text.split(/(\*\*.*?\*\*)/g).map((part, idx) =>
    part.startsWith("**") && part.endsWith("**") ? (
      <strong key={`${keyPrefix}-b-${idx}`} className="font-semibold text-ink-primary">
        {part.slice(2, -2)}
      </strong>
    ) : (
      <span key={`${keyPrefix}-t-${idx}`}>{part}</span>
    ),
  );
}

/**
 * Lightweight inline + block math and bold-text renderer using KaTeX.
 *
 * TODO(math-edge-cases): Investigate multi-line aligned environments (\begin{aligned}),
 * nested currency `$` signs in prose (e.g. "$50 and $100"), and custom macro
 * shortcuts if curriculum content expands beyond standard algebra/calculus.
 */
export function MathText({ text, block = false, className = "" }: MathTextProps) {
  if (!text) return null;

  // Standalone expression (e.g., Guided Learning expression_latex)
  if (block && !text.includes("$")) {
    const html = renderKatexHtml(text, true);
    if (html) {
      return (
        <span
          className={`block overflow-x-auto ${className}`}
          dangerouslySetInnerHTML={{ __html: html }}
        />
      );
    }
    return <span className={className}>{text}</span>;
  }

  // Split by $$...$$ (display) or $...$ (inline)
  const segments = text.split(/(\$\$[\s\S]+?\$\$|\$[^$\n]+?\$)/g);
  if (segments.length === 1 && LATEX_DETECTION_RE.test(text)) {
    // Raw un-delimited LaTeX expression (e.g., "T_n = a + (n - 1)d")
    const hasPlainSentence = /\s[a-z]{4,}\s/.test(text) && !text.includes("\\");
    if (!hasPlainSentence) {
      const html = renderKatexHtml(text, block);
      if (html) {
        return (
          <span
            className={className}
            dangerouslySetInnerHTML={{ __html: html }}
          />
        );
      }
    }
  }

  return (
    <span className={className}>
      {segments.map((segment, idx) => {
        if (segment.startsWith("$$") && segment.endsWith("$$")) {
          const inner = segment.slice(2, -2).trim();
          const html = renderKatexHtml(inner, true);
          if (html) {
            return (
              <span
                key={`disp-${idx}`}
                className="my-1 block overflow-x-auto"
                dangerouslySetInnerHTML={{ __html: html }}
              />
            );
          }
        }
        if (segment.startsWith("$") && segment.endsWith("$") && segment.length > 2) {
          const inner = segment.slice(1, -1).trim();
          const html = renderKatexHtml(inner, false);
          if (html) {
            return (
              <span
                key={`inl-${idx}`}
                dangerouslySetInnerHTML={{ __html: html }}
              />
            );
          }
        }
        return (
          <span key={`txt-${idx}`}>{renderBoldText(segment, `seg-${idx}`)}</span>
        );
      })}
    </span>
  );
}
