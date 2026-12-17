import { Router, type Request, type Response } from "express";
import rateLimit, { ipKeyGenerator } from "express-rate-limit";
import jwt from "jsonwebtoken";
import { getJwtSecret, requireAdmin } from "../../middleware/auth.js";
import { AI_LIMITS } from "./ai.config.js";
import {
  AiInputValidationError,
  AiProvidersUnavailableError,
  defaultAiSupportService,
} from "./ai.service.js";

function extractRateLimitKey(req: Request): string {
  const authHeader = req.headers["authorization"];
  const token = authHeader && authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : null;
  if (token) {
    try {
      const decoded = jwt.verify(token, getJwtSecret()) as { userId?: number; id?: number };
      const uid = decoded.userId || decoded.id;
      if (uid) return `user:${uid}`;
    } catch {
      // Fall back to IP key if token is absent/expired
    }
  }
  return `ip:${ipKeyGenerator(req.ip || req.socket.remoteAddress || "127.0.0.1")}`;
}

export function createAiRouter(service = defaultAiSupportService) {
  const router = Router();

  const chatMinuteLimiter = rateLimit({
    windowMs: AI_LIMITS.RATE_LIMIT_WINDOW_MS,
    limit: AI_LIMITS.RATE_LIMIT_MAX_PER_MINUTE,
    keyGenerator: extractRateLimitKey,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: {
      success: false,
      error: "Too many support questions sent in a short time. Please wait a minute and try again.",
    },
  });

  const chatBurstLimiter = rateLimit({
    windowMs: AI_LIMITS.RATE_LIMIT_BURST_WINDOW_MS,
    limit: AI_LIMITS.RATE_LIMIT_MAX_PER_15_MIN,
    keyGenerator: extractRateLimitKey,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: {
      success: false,
      error: "Support assistant rate limit reached. Please wait a few minutes or browse the Help Center.",
    },
  });

  // Public non-sensitive assistant capabilities
  router.get("/support/status", (_req: Request, res: Response) => {
    res.json({
      success: true,
      data: service.getPublicStatus(),
    });
  });

  // Admin-only safe usage/fallback frequency metrics (no secrets, no customer PII)
  router.get("/support/metrics", requireAdmin, (_req: Request, res: Response) => {
    res.json({
      success: true,
      data: service.getMetrics(),
    });
  });

  // Customer support chat endpoint
  router.post(
    "/support/chat",
    chatMinuteLimiter,
    chatBurstLimiter,
    async (req: Request, res: Response) => {
      try {
        const body = req.body as Record<string, unknown> | undefined;
        if (!body || typeof body !== "object" || typeof body.message !== "string") {
          res.status(400).json({
            success: false,
            error: "Please enter a valid support question.",
          });
          return;
        }

        const language =
          body.language === "am" || body.language === "en" ? body.language : undefined;

        const result = await service.answerCustomerSupport({
          message: body.message,
          history: body.history,
          language,
        });

        res.json({
          success: true,
          data: result,
        });
      } catch (err: unknown) {
        if (err instanceof AiInputValidationError) {
          res.status(400).json({
            success: false,
            error: err.message,
          });
          return;
        }
        if (err instanceof AiProvidersUnavailableError) {
          res.status(503).json({
            success: false,
            error: err.message,
          });
          return;
        }
        console.error("[AI Support Route Error]:", err instanceof Error ? err.message : "Unknown error");
        res.status(500).json({
          success: false,
          error: "Unable to process your support request right now. Please try again.",
        });
      }
    }
  );

  return router;
}

export const aiRouter = createAiRouter();
