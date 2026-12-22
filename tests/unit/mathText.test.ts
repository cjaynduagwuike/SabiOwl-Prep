import { describe, expect, it } from "vitest";
import { tokenizeMathSegments } from "../../src/lib/mathTokenizer";

describe("MathText tokenizer", () => {
  it("keeps currency prose untouched while parsing inline math", () => {
    const segments = tokenizeMathSegments(
      "A notebook costs $50 and $100, while $x^2 + 1$ is a polynomial.",
    );

    expect(segments).toEqual([
      {
        kind: "text",
        value: "A notebook costs $50 and $100, while ",
      },
      { kind: "inline", value: "x^2 + 1" },
      { kind: "text", value: " is a polynomial." },
    ]);
  });

  it("parses escaped dollar signs as literal text", () => {
    const segments = tokenizeMathSegments("Price is \\$25 today.");
    expect(segments).toEqual([{ kind: "text", value: "Price is $25 today." }]);
  });

  it("parses multi-line aligned and display $$ blocks", () => {
    const segments = tokenizeMathSegments(
      "Solve:\n\\begin{aligned}\nx + y &= 5 \\\\\nx - y &= 1\n\\end{aligned}\nDone.",
    );

    expect(segments).toEqual([
      { kind: "text", value: "Solve:\n" },
      {
        kind: "display",
        value: "\\begin{aligned}\nx + y &= 5 \\\\\nx - y &= 1\n\\end{aligned}",
      },
      { kind: "text", value: "\nDone." },
    ]);
  });

  it("parses $$...$$ display blocks with macros", () => {
    const segments = tokenizeMathSegments("Let $$x \\in \\R$$ be given.");
    expect(segments).toEqual([
      { kind: "text", value: "Let " },
      { kind: "display", value: "x \\in \\R" },
      { kind: "text", value: " be given." },
    ]);
  });

  it("keeps English spacing while isolating bare expressions", () => {
    expect(tokenizeMathSegments("Arithmetic Progression (AP) nth term: x^2 + 8x + k = 0" )).toEqual([
      { kind: "text", value: "Arithmetic Progression (AP) nth term: " },
      { kind: "inline", value: "x^2 + 8x + k = 0" },
    ]);
    expect(tokenizeMathSegments("The value is 2^n today.")).toEqual([
      { kind: "text", value: "The value is " },
      { kind: "inline", value: "2^n" },
      { kind: "text", value: " today." },
    ]);
  });

  it("does not send a delimited English sentence to KaTeX", () => {
    expect(tokenizeMathSegments("$Arithmetic Progression (AP) nth term:$")).toEqual([
      { kind: "text", value: "$Arithmetic Progression (AP) nth term:$" },
    ]);
  });

  it("keeps blueprint overview prose separate from formulas", () => {
    expect(tokenizeMathSegments("Arithmetic Progression (AP) nth term: T_n = a + (n - 1)d.")).toEqual([
      { kind: "text", value: "Arithmetic Progression (AP) nth term: " },
      { kind: "inline", value: "T_n = a + (n - 1)d" },
      { kind: "text", value: "." },
    ]);
    expect(tokenizeMathSegments("Total subsets of a set with n elements = 2^n (proper subsets = 2^n - 1).")
      .filter((segment) => segment.kind === "inline").map((segment) => segment.value))
      .toEqual(["2^n", "2^n - 1"]);
    expect(tokenizeMathSegments("√9 = 3; √2 is irrational.")
      .filter((segment) => segment.kind === "inline").map((segment) => segment.value))
      .toEqual(["√9 = 3", "√2"]);
  });
});
