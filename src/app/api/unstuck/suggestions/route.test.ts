import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { MODELS } from "@/lib/ai/models";

const {
  requireAuthMock,
  createMessageMock,
  getClaudeClientMock,
  getUserApiKeyMock,
  checkRateLimitMock,
  logUsageMock,
} = vi.hoisted(() => {
  const createMessageMock = vi.fn();
  return {
    requireAuthMock: vi.fn(),
    createMessageMock,
    getClaudeClientMock: vi.fn(() => ({ messages: { create: createMessageMock } })),
    getUserApiKeyMock: vi.fn(() => undefined as string | undefined),
    checkRateLimitMock: vi.fn(
      async (): Promise<{ allowed: boolean; retryAfter?: number }> => ({ allowed: true }),
    ),
    logUsageMock: vi.fn(),
  };
});

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn(async () => ({})) }));
vi.mock("@/lib/supabase/auth", () => ({ requireAuth: requireAuthMock }));
vi.mock("@/lib/ai/claude", () => ({
  getClaudeClient: getClaudeClientMock,
  getUserApiKey: getUserApiKeyMock,
}));
vi.mock("@/lib/ratelimit", () => ({ checkRateLimit: checkRateLimitMock }));
vi.mock("@/lib/log-usage", () => ({ logUsage: logUsageMock }));

function reply(text: string) {
  return {
    content: [{ type: "text", text }],
    model: MODELS.quick,
    usage: { input_tokens: 10, output_tokens: 20 },
  };
}

function makeRequest(body = JSON.stringify({ idleMinutes: 5, bpm: 90 })): Request {
  return new Request("http://localhost:3000/api/unstuck/suggestions", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
  });
}

async function post(request = makeRequest()) {
  const { POST } = await import("./route");
  return POST(request);
}

const PARSE_ERROR = { error: "Failed to parse suggestions" };

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://test.supabase.co");
  vi.spyOn(console, "error").mockImplementation(() => {});
  requireAuthMock.mockReset().mockResolvedValue({ id: "user-1" });
  createMessageMock.mockReset().mockResolvedValue(reply('{"suggestions":["a","b","c"]}'));
  getUserApiKeyMock.mockReset().mockReturnValue(undefined);
  getClaudeClientMock.mockClear();
  checkRateLimitMock.mockReset().mockResolvedValue({ allowed: true });
  logUsageMock.mockReset();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("POST /api/unstuck/suggestions", () => {
  it("returns the suggestions from a valid reply, using the quick model", async () => {
    const res = await post();

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ suggestions: ["a", "b", "c"] });
    expect(createMessageMock).toHaveBeenCalledWith(
      expect.objectContaining({ model: MODELS.quick }),
    );
  });

  it("accepts a reply wrapped in a code fence and keeps only three", async () => {
    createMessageMock.mockResolvedValue(
      reply('```json\n{"suggestions":["a","b","c","d"]}\n```'),
    );

    const res = await post();

    expect(await res.json()).toEqual({ suggestions: ["a", "b", "c"] });
  });

  it.each([
    ["no JSON at all", "sorry, I cannot help"],
    ["malformed JSON", '{"suggestions": ["a",}'],
    ["a missing key", '{"ideas":["a"]}'],
    ["a non-array", '{"suggestions":"a"}'],
    ["an empty array", '{"suggestions":[]}'],
    ["non-string items", '{"suggestions":[1,2,3]}'],
    ["a blank item", '{"suggestions":["a"," "]}'],
  ])("returns a clean 502 for %s", async (_name, text) => {
    createMessageMock.mockResolvedValue(reply(text));

    const res = await post();

    expect(res.status).toBe(502);
    expect(await res.json()).toEqual(PARSE_ERROR);
  });

  it("does not echo an upstream error message to the client", async () => {
    createMessageMock.mockRejectedValue(new Error("404 model_not_found: secret detail"));

    const res = await post();

    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "Failed to get suggestions" });
  });

  it("returns 400 for a body that is not JSON", async () => {
    const res = await post(makeRequest("not json"));

    expect(res.status).toBe(400);
    expect(createMessageMock).not.toHaveBeenCalled();
  });

  it("returns 401 without calling Claude when unauthenticated", async () => {
    requireAuthMock.mockRejectedValue(new Error("Authentication required"));

    const res = await post();

    expect(res.status).toBe(401);
    expect(createMessageMock).not.toHaveBeenCalled();
  });

  it("returns 429 without calling Claude when rate limited", async () => {
    checkRateLimitMock.mockResolvedValue({ allowed: false, retryAfter: 120 });

    const res = await post();

    expect(res.status).toBe(429);
    expect(res.headers.get("Retry-After")).toBe("120");
    expect(checkRateLimitMock).toHaveBeenCalledWith("user-1", "chat");
    expect(createMessageMock).not.toHaveBeenCalled();
  });

  it("skips the rate limit for a user-supplied key", async () => {
    getUserApiKeyMock.mockReturnValue("user-key");

    await post();

    expect(checkRateLimitMock).not.toHaveBeenCalled();
    expect(getClaudeClientMock).toHaveBeenCalledWith("user-key");
  });

  it("logs usage for the authenticated user", async () => {
    await post();

    expect(logUsageMock).toHaveBeenCalledWith({
      userId: "user-1",
      tokensInput: 10,
      tokensOutput: 20,
      model: MODELS.quick,
      endpoint: "/api/unstuck/suggestions",
    });
  });
});
