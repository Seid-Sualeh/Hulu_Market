export const AI_LIMITS = {
  MAX_MESSAGE_LENGTH: 800,
  MAX_HISTORY_TURNS: 6,
  MAX_HISTORY_TURN_LENGTH: 1500,
  MAX_RAG_GUIDES: 4,
  MAX_RAG_CONTEXT_CHARS: 4800,
  MAX_OUTPUT_TOKENS: 650,
  TEMPERATURE: 0.2,
  RATE_LIMIT_WINDOW_MS: 60 * 1000,
  RATE_LIMIT_MAX_PER_MINUTE: 15,
  RATE_LIMIT_BURST_WINDOW_MS: 15 * 60 * 1000,
  RATE_LIMIT_MAX_PER_15_MIN: 60,
} as const;

export const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";
const GEMINI_MODEL_REGEX = /^[a-zA-Z0-9._-]{3,80}$/;

export function isValidGeminiModelName(model: string): boolean {
  return typeof model === "string" && GEMINI_MODEL_REGEX.test(model.trim());
}

export interface AiRuntimeConfig {
  addisAi: {
    apiKey: string;
    baseUrl: string;
    timeoutMs: number;
  };
  gemini: {
    apiKey: string;
    model: string;
    baseUrl: string;
    timeoutMs: number;
  };
}

function parseTimeoutMs(raw: string | undefined, fallback: number): number {
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < 1000 || parsed > 60000) {
    return fallback;
  }
  return Math.floor(parsed);
}

export function getAiRuntimeConfig(): AiRuntimeConfig {
  const addisKey = (process.env.ADDIS_AI_API_KEY || process.env.ADDIS_API_KEY || "").trim();
  const addisBaseUrl = (process.env.ADDIS_AI_BASE_URL || "https://api.addisassistant.com")
    .trim()
    .replace(/\/+$/, "");
  const addisTimeoutMs = parseTimeoutMs(process.env.ADDIS_AI_TIMEOUT_MS, 12000);

  const geminiKey = (process.env.GEMINI_API_KEY || "").trim();
  const geminiModel = (process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL).trim();
  const geminiBaseUrl = (
    process.env.GEMINI_BASE_URL || "https://generativelanguage.googleapis.com"
  )
    .trim()
    .replace(/\/+$/, "");
  const geminiTimeoutMs = parseTimeoutMs(process.env.GEMINI_TIMEOUT_MS, 15000);

  return {
    addisAi: {
      apiKey: addisKey,
      baseUrl: addisBaseUrl,
      timeoutMs: addisTimeoutMs,
    },
    gemini: {
      apiKey: geminiKey,
      model: geminiModel,
      baseUrl: geminiBaseUrl,
      timeoutMs: geminiTimeoutMs,
    },
  };
}
