import katex from "katex";
import { tokenizeMathSegments } from "../lib/mathTokenizer";

interface MathTextProps {
  text: string;
  block?: boolean;
  className?: string;
}

const KATEX_MACROS: Record<string, string> = {
  "\\R": "\\mathbb{R}",
  "\\N": "\\mathbb{N}",
  "\\Z": "\\mathbb{Z}",
  "\\Q": "\\mathbb{Q}",
  "\\C": "\\mathbb{C}",
  "\\dd": "\\,\\mathrm{d}",
};

const LATEX_DETECTION_RE =
  /(\$\$[\s\S]+?\$\$|\\begin\{(?:aligned|align\*?|cases|matrix|pmatrix|bmatrix)\}|\\(?:frac|sqrt|sum|int|lim|cdot|times|div|pm|leq|geq|neq|approx|infty|alpha|beta|theta|pi|lambda|Delta|to|rightarrow|left|right|R|N|Z|Q|C|dd)\b|[A-Za-z0-9]_[A-Za-z0-9{]|[A-Za-z0-9]\^[A-Za-z0-9{])/;

function normalizeLatex(latex: string): string {
  return latex
    .replace(/\\begin\{align\*?\}/g, "\\begin{aligned}")
    .replace(/\\end\{align\*?\}/g, "\\end{aligned}");
}

function renderKatexHtml(latex: string, displayMode: boolean): string | null {
  try {
    return katex.renderToString(normalizeLatex(latex), {
      displayMode,
      throwOnError: false,
      strict: false,
      macros: KATEX_MACROS,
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
 * Supports $$...$$, $...$, \begin{aligned|align*|cases|matrix}...\end{...},
 * raw un-delimited LaTeX expressions, common set/calculus macros (\R, \N, \Z, \Q, \C, \dd),
 * and currency $ amounts in prose.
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

  const segments = tokenizeMathSegments(text);
  if (
    segments.length === 1 &&
    segments[0]?.kind === "text" &&
    LATEX_DETECTION_RE.test(text)
  ) {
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
        if (segment.kind === "display") {
          const html = renderKatexHtml(segment.value, true);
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
        if (segment.kind === "inline") {
          const html = renderKatexHtml(segment.value, false);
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
          <span key={`txt-${idx}`}>
            {renderBoldText(segment.value, `seg-${idx}`)}
          </span>
        );
      })}
    </span>
  );
}
