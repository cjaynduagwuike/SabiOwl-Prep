export type ConversationScope = {
  interactionId: string;
  userId: string;
  courseId: string;
  weekNumber: number;
  exampleIndex: number;
  stepIndex: number;
  model: string;
};

const encoder = new TextEncoder();

function base64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function fromBase64Url(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(value.length / 4) * 4, "="));
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

async function signingKey(apiKey: string): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", encoder.encode(`sabiowl-tutor-chain:${apiKey}`), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

export async function createConversationToken(scope: ConversationScope, apiKey: string): Promise<string> {
  const payload = base64Url(encoder.encode(JSON.stringify(scope)));
  const signature = await crypto.subtle.sign("HMAC", await signingKey(apiKey), encoder.encode(payload));
  return `${payload}.${base64Url(new Uint8Array(signature))}`;
}

export async function readConversationToken(token: string, apiKey: string, expected: Omit<ConversationScope, "interactionId">): Promise<string | null> {
  try {
    const [payload, signature] = token.split(".");
    if (!payload || !signature) return null;
    const valid = await crypto.subtle.verify("HMAC", await signingKey(apiKey), fromBase64Url(signature), encoder.encode(payload));
    if (!valid) return null;
    const scope = JSON.parse(new TextDecoder().decode(fromBase64Url(payload))) as ConversationScope;
    return typeof scope.interactionId === "string" && scope.interactionId.length > 0 &&
      scope.userId === expected.userId && scope.courseId === expected.courseId &&
      scope.weekNumber === expected.weekNumber && scope.exampleIndex === expected.exampleIndex &&
      scope.stepIndex === expected.stepIndex && scope.model === expected.model ? scope.interactionId : null;
  } catch { return null; }
}
