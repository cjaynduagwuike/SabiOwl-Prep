import { describe, expect, it } from "vitest";
import { pinSuggestion } from "../../src/lib/pinSuggestion";

describe("step pin suggestions", () => {
  it("does not treat opening chat, a question, or an analogy request as a stumble", () => {
    expect(pinSuggestion([])).toBeNull();
    expect(pinSuggestion(["How do I solve this?"])).toBeNull();
    expect(pinSuggestion(["Can you explain this with an analogy?"])).toBeNull();
    expect(pinSuggestion(["I cannot start this step"])).toBeNull();
  });

  it("offers a reason only after repeated inability to start", () => {
    expect(pinSuggestion(["I cannot start this step", "Can you give me a hint?"])).toBeNull();
    expect(pinSuggestion(["I cannot start this step", "I still don't know how to begin"])).toMatch(/more than once/);
  });

  it("requires a concrete misconception and includes its reason", () => {
    expect(pinSuggestion(["I thought this was easy but can you explain?"])).toBeNull();
    expect(pinSuggestion(["I thought the negative sign cancels but the answer is different"])).toContain("negative sign cancels");
  });
});
