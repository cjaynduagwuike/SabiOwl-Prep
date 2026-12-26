import katex from "katex";
import 'katex/dist/katex.min.css'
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

function normalizeLatex(latex: string): string {
  return latex
    .replace(/\^\(([^()]*)\)/g, "^{$1}")
    .replace(/_\(([^()]*)\)/g, "_{$1}")
    .replace(/\\begin\{align\*?\}/g, "\\begin{aligned}")
    .replace(/\\end\{align\*?\}/g, "\\end{aligned}")
    .replace(/>=/g, "\\ge ")
    .replace(/=>/g, "\\Rightarrow ")
    .replace(/ for all real x/g, "\\text{ for all real }x");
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

  // Standalone mathematical expression.
  const hasPlainSentence = !text.includes("\\") && /\b[A-Za-z]{3,}\s+[A-Za-z]{3,}\b/.test(text);
  if (block && !text.includes("$") && !hasPlainSentence) {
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
