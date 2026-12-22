import { describe, expect, it } from "vitest";
import { createConversationToken, readConversationToken, type ConversationScope } from "../../supabase/functions/voice-tutor/conversationToken";

const scope: ConversationScope = {
  interactionId: "v1_example",
  userId: "student-1",
  courseId: "course-1",
  weekNumber: 2,
  exampleIndex: 0,
  stepIndex: 1,
  model: "gemini-3.5-flash-lite",
};

describe("SabiOwl conversation tokens", () => {
  it("continues only the signed student's current step", async () => {
    const token = await createConversationToken(scope, "test-api-key");
    const expected = {
      userId: scope.userId, courseId: scope.courseId, weekNumber: scope.weekNumber,
      exampleIndex: scope.exampleIndex, stepIndex: scope.stepIndex, model: scope.model,
    };

    expect(await readConversationToken(token, "test-api-key", expected)).toBe(scope.interactionId);
    expect(await readConversationToken(token, "test-api-key", { ...expected, userId: "student-2" })).toBeNull();
    expect(await readConversationToken(token, "test-api-key", { ...expected, stepIndex: 2 })).toBeNull();
    expect(await readConversationToken(token, "rotated-key", expected)).toBeNull();

    const [payload, signature] = token.split(".");
    expect(await readConversationToken(`${payload}a.${signature}`, "test-api-key", expected)).toBeNull();
  });
});
