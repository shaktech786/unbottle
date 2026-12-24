import Anthropic from "@anthropic-ai/sdk";
import { MODELS } from "@/lib/ai/models";

// Cache clients by API key to avoid recreating on every request
const clientCache = new Map<string, Anthropic>();

/**
 * Get a Claude client. Uses the user-provided key if available,
 * falls back to the server's ANTHROPIC_API_KEY env var.
 */
export function getClaudeClient(userApiKey?: string): Anthropic {
  const key = userApiKey || process.env.ANTHROPIC_API_KEY;
  if (!key) {
    throw new Error("AI features are not configured on this server. Please add an API key in Settings to enable AI chat.");
  }

  const cached = clientCache.get(key);
  if (cached) return cached;

  const client = new Anthropic({ apiKey: key });
  clientCache.set(key, client);
  return client;
}

/**
 * Extract user's API key from request headers.
 * Users can pass their own key via the x-anthropic-key header.
 */
export function getUserApiKey(request: Request): string | undefined {
  return request.headers.get("x-anthropic-key") || undefined;
}

export interface StreamChatOptions {
  systemPrompt: string;
  messages: { role: "user" | "assistant"; content: string }[];
  maxTokens?: number;
  apiKey?: string;
}

export async function streamChat({ systemPrompt, messages, maxTokens = 4096, apiKey }: StreamChatOptions) {
  const claude = getClaudeClient(apiKey);

  return claude.messages.stream({
    model: MODELS.producer,
    max_tokens: maxTokens,
    system: systemPrompt,
    messages,
  });
}

export async function generateCompletion(
  systemPrompt: string,
  userMessage: string,
  maxTokens = 4096,
  apiKey?: string,
): Promise<string> {
  const { text } = await generateCompletionFull(systemPrompt, userMessage, maxTokens, apiKey);
  return text;
}

export async function generateCompletionFull(
  systemPrompt: string,
  userMessage: string,
  maxTokens = 4096,
  apiKey?: string,
): Promise<{ text: string; model: string; usage: { input_tokens: number; output_tokens: number } }> {
  const claude = getClaudeClient(apiKey);

  const response = await claude.messages.create({
    model: MODELS.producer,
    max_tokens: maxTokens,
    system: systemPrompt,
    messages: [{ role: "user", content: userMessage }],
  });

  const textBlock = response.content.find((block) => block.type === "text");
  return {
    text: textBlock?.text ?? "",
    model: response.model,
    usage: response.usage,
  };
}
