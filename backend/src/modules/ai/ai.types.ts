export type AiProviderName = "addis-ai" | "gemini";

export type AiProviderFailureReason =
  | "unavailable"
  | "network_error"
  | "timeout"
  | "quota_exceeded"
  | "server_error"
  | "bad_request"
  | "invalid_credentials"
  | "permission_denied"
  | "insufficient_balance"
  | "model_or_endpoint_not_found"
  | "invalid_response";

export interface AiOperationalWarning {
  timestamp: string;
  provider: AiProviderName;
  category: AiProviderFailureReason;
  statusCode?: number;
  message: string;
}

export interface AiConversationTurn {
  role: "user" | "assistant";
  content: string;
}

export interface HelpRagGuideContext {
  slug: string;
  title: string;
  categoryName: string;
  categorySlug: string;
  platform?: string;
  shortDescription: string;
  overview: string;
  beforeYouStart: string[];
  steps: Array<{ stepNumber: number; title: string; description: string }>;
  warnings: string[];
  buyerVerification: string[];
  troubleshooting: Array<{ problem: string; solution: string }>;
  faqs: Array<{ question: string; answer: string }>;
  officialLinks: Array<{ label: string; url: string }>;
  url: string;
}

export interface AiSuggestedGuide {
  slug: string;
  title: string;
  categoryName: string;
  platform?: string;
  url: string;
}

export interface AiProviderGenerateInput {
  systemInstruction: string;
  persona: string;
  userMessage: string;
  ragContextText: string;
  history: AiConversationTurn[];
  targetLanguage: "en" | "am";
}

export interface AiProviderGenerateOutput {
  text: string;
  model: string;
}

export interface AiProviderClient {
  readonly name: AiProviderName;
  isConfigured(): boolean;
  generate(input: AiProviderGenerateInput): Promise<AiProviderGenerateOutput>;
}

export interface AiSupportRequest {
  message: string;
  history?: unknown;
  language?: "en" | "am";
}

export interface AiSupportResponse {
  reply: string;
  provider: AiProviderName;
  fallbackUsed: boolean;
  suggestedGuides: AiSuggestedGuide[];
  uncertain: boolean;
  assistantIdentity: string;
}

export interface AiUsageMetrics {
  totalRequests: number;
  addisSuccessCount: number;
  geminiFallbackSuccessCount: number;
  bothFailedCount: number;
  validationRejectedCount: number;
  lastFallbackReason: AiProviderFailureReason | null;
  lastUpdatedAt: string | null;
  operationalWarnings: AiOperationalWarning[];
}

export class AiProviderError extends Error {
  readonly provider: AiProviderName;
  readonly reason: AiProviderFailureReason;
  readonly retryableForFallback: boolean;
  readonly operationalWarning: boolean;
  readonly statusCode?: number;

  constructor(
    provider: AiProviderName,
    reason: AiProviderFailureReason,
    message: string,
    options?: {
      retryableForFallback?: boolean;
      operationalWarning?: boolean;
      statusCode?: number;
    }
  ) {
    super(message);
    this.name = "AiProviderError";
    this.provider = provider;
    this.reason = reason;
    this.retryableForFallback = options?.retryableForFallback ?? true;
    this.operationalWarning = options?.operationalWarning ?? false;
    this.statusCode = options?.statusCode;
  }
}
