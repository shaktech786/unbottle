import { getClaudeClient, getUserApiKey } from "@/lib/ai/claude";
import { MODELS } from "@/lib/ai/models";
import { createClient } from "@/lib/supabase/server";
import { requireAuth } from "@/lib/supabase/auth";
import { checkRateLimit } from "@/lib/ratelimit";
import { logUsage } from "@/lib/log-usage";

export const dynamic = "force-dynamic";

const supabaseConfigured = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL);

interface SuggestionsRequestBody {
  idleMinutes: number;
  genre?: string;
  bpm?: number;
  trackCount?: number;
}

function parseSuggestions(text: string): string[] | null {
  const jsonMatch = text.match(/\{[\s\S]*\}/);
  if (!jsonMatch) return null;

  let suggestions: unknown;
  try {
    ({ suggestions } = JSON.parse(jsonMatch[0]) as { suggestions?: unknown });
  } catch {
    return null;
  }

  const valid =
    Array.isArray(suggestions) &&
    suggestions.length > 0 &&
    suggestions.every((s) => typeof s === "string" && s.trim().length > 0);

  return valid ? (suggestions as string[]).slice(0, 3) : null;
}

export async function POST(request: Request) {
  try {
    let authedUserId: string | null = null;

    if (supabaseConfigured) {
      const client = await createClient();
      const user = await requireAuth(client);
      authedUserId = user.id;
    }

    const userApiKey = getUserApiKey(request);

    if (authedUserId && !userApiKey) {
      const rateLimit = await checkRateLimit(authedUserId, "chat");
      if (!rateLimit.allowed) {
        return Response.json(
          { error: "Rate limit exceeded" },
          {
            status: 429,
            headers: {
              "Retry-After": String(rateLimit.retryAfter ?? 3600),
            },
          },
        );
      }
    }

    const body = (await request.json().catch(() => null)) as SuggestionsRequestBody | null;
    if (!body || typeof body !== "object") {
      return Response.json({ error: "Request body required" }, { status: 400 });
    }
    const { idleMinutes, genre, bpm, trackCount } = body;

    const context = [
      genre ? `genre: ${genre}` : null,
      bpm ? `BPM: ${bpm}` : null,
      trackCount !== undefined ? `${trackCount} track${trackCount !== 1 ? "s" : ""} in session` : null,
    ]
      .filter(Boolean)
      .join(", ");

    const prompt = `A music producer has been idle for ${idleMinutes} minutes on their beat${context ? ` (${context})` : ""}. They seem stuck. Give exactly 3 short, specific, actionable next steps to get them unstuck. Each suggestion should be one sentence, concrete, and immediately doable. Return JSON: { "suggestions": ["...", "...", "..."] }`;

    const claude = getClaudeClient(userApiKey);

    const response = await claude.messages.create({
      model: MODELS.quick,
      max_tokens: 512,
      messages: [{ role: "user", content: prompt }],
    });

    if (authedUserId) {
      void logUsage({
        userId: authedUserId,
        tokensInput: response.usage.input_tokens,
        tokensOutput: response.usage.output_tokens,
        model: response.model,
        endpoint: "/api/unstuck/suggestions",
      });
    }

    const text = response.content
      .filter((b) => b.type === "text")
      .map((b) => (b as { type: "text"; text: string }).text)
      .join("");

    const suggestions = parseSuggestions(text);
    if (!suggestions) {
      return Response.json({ error: "Failed to parse suggestions" }, { status: 502 });
    }

    return Response.json({ suggestions });
  } catch (err) {
    if (err instanceof Error && err.message === "Authentication required") {
      return Response.json({ error: "Authentication required" }, { status: 401 });
    }
    console.error("Unstuck suggestions error:", err);
    return Response.json({ error: "Failed to get suggestions" }, { status: 500 });
  }
}
