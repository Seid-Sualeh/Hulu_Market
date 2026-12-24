import cors from "cors";
import express from "express";
import path from "path";
import fs from "fs";
import jwt from "jsonwebtoken";
import rateLimit from "express-rate-limit";
import helmet from "helmet";
import { authRouter } from "./modules/authentication/auth.routes.js";
import { adminRouter } from "./modules/admin/admin.routes.js";
import { transactionsRouter } from "./modules/wallet/transactions.routes.js";
import { channelsRouter } from "./modules/social-media/channels.routes.js";
import { digitalFilesRouter } from "./modules/digital-products/digitalFiles.routes.js";
import { userRouter } from "./modules/users/user.routes.js";
import { escrowRouter } from "./modules/escrow/escrow.routes.js";
import { escrowDeliveriesRouter } from "./modules/escrow/escrowDeliveries.routes.js";
import { disputesRouter } from "./modules/disputes/disputes.routes.js";
import { supportRouter } from "./modules/support/support.routes.js";
import { helpRouter } from "./modules/help/help.routes.js";
import { aiRouter } from "./modules/ai/ai.routes.js";
import { academyRouter } from "./modules/academy/academy.routes.js";
import { uploadRouter } from "./shared/upload/upload.routes.js";
import { getJwtSecret } from "./middleware/auth.js";
import type { RowDataPacket } from "mysql2/promise";
import { pool } from "./config/db.js";
import { authorizePrivateUploadAccess } from "./shared/upload/privateFileAuth.js";
import { getStorageAdapter } from "./shared/storage/storage.service.js";

export function createApp(frontendOrigin?: string) {
  const app = express();
  const isProduction = process.env.NODE_ENV === "production";

  // Trust first reverse proxy (Render / Vercel) so req.ip and express-rate-limit work accurately
  app.set("trust proxy", 1);

  // Configure Helmet with relaxed cross-origin resource policy for uploaded media
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: "cross-origin" },
    })
  );

  // Build explicit allowed origins set for production
  const allowedOrigins = new Set<string>([
    "https://hulu-market.vercel.app",
  ]);

  if (frontendOrigin && frontendOrigin !== "*") {
    frontendOrigin.split(",").forEach((origin) => {
      const clean = origin.trim().replace(/\/+$/, "");
      if (clean) allowedOrigins.add(clean);
    });
  }

  const additionalOrigins = process.env.ADDITIONAL_ORIGINS;
  if (additionalOrigins) {
    additionalOrigins.split(",").forEach((origin) => {
      const clean = origin.trim().replace(/\/+$/, "");
      if (clean) allowedOrigins.add(clean);
    });
  }

  // Fail safely if required production CORS configuration is missing
  if (isProduction && allowedOrigins.size === 0) {
    throw new Error(
      "[CORS Configuration Error] Production requires explicit allowed origins. FRONTEND_ORIGIN must be set."
    );
  }

  app.use(
    cors({
      origin: (requestOrigin, callback) => {
        // Allow requests with no origin (e.g. server-to-server, curl, mobile apps)
        if (!requestOrigin) {
          callback(null, true);
          return;
        }

        const normalized = requestOrigin.trim().replace(/\/+$/, "");

        if (!isProduction) {
          // In development, allow localhost and loopback interfaces
          if (
            normalized.includes("localhost") ||
            normalized.includes("127.0.0.1") ||
            allowedOrigins.has(normalized)
          ) {
            callback(null, true);
            return;
          }
          // Default development permissive behavior without weakening production
          callback(null, true);
          return;
        }

        // In production: strictly verify against explicit allowlist
        if (allowedOrigins.has(normalized)) {
          callback(null, true);
        } else {
          callback(new Error(`[CORS Policy Violation] Origin '${requestOrigin}' is not permitted.`));
        }
      },
      credentials: true,
    })
  );

  app.use(express.json({ limit: "2mb" }));

  // Global rate limiter
  app.use(
    rateLimit({
      windowMs: 15 * 60 * 1000,
      limit: isProduction ? 2500 : 100000,
      standardHeaders: "draft-8",
      legacyHeaders: false,
      skip: (req) => {
        if (!isProduction) return true;
        const ip = req.ip || req.socket.remoteAddress || "";
        return ip.includes("127.0.0.1") || ip.includes("::1") || ip.includes("localhost");
      },
      message: {
        success: false,
        error: "Too many requests from this IP, please try again after 15 minutes.",
      },
    })
  );

  // Stricter rate limiter specifically for Authentication endpoints (prevent brute force)
  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: isProduction ? 30 : 1000,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: {
      success: false,
      error: "Too many authentication attempts. Please wait 15 minutes before trying again.",
    },
  });

  const healthCheck = (_request: express.Request, response: express.Response) => {
    response.json({ name: "hulu-market-backend", status: "ok" });
  };

  // Support both /health and /api/health for internal bindings and public rewrites
  app.get("/health", healthCheck);
  app.get("/api/health", healthCheck);

  // Mount Auth routes with authLimiter
  app.use("/auth", authLimiter, authRouter);
  app.use("/api/auth", authLimiter, authRouter);

  // Mount Admin routes
  app.use("/admin", adminRouter);
  app.use("/api/admin", adminRouter);

  // Mount Transactions routes (Deposits, Withdrawals, History)
  app.use("/transactions", transactionsRouter);
  app.use("/api/transactions", transactionsRouter);

  // Mount Digital Product original file routes (before general channels route)
  app.use("/channels", digitalFilesRouter);
  app.use("/api/channels", digitalFilesRouter);

  // Mount Channels routes
  app.use("/channels", channelsRouter);
  app.use("/api/channels", channelsRouter);

  // Mount User stats & profile routes
  app.use("/user", userRouter);
  app.use("/api/user", userRouter);

  // Mount Escrow digital delivery routes
  app.use("/escrow", escrowDeliveriesRouter);
  app.use("/api/escrow", escrowDeliveriesRouter);

  // Mount Escrow routes (P2P orders, buyer-seller chat supervised by admin)
  app.use("/escrow", escrowRouter);
  app.use("/api/escrow", escrowRouter);

  // Mount Disputes & Admin Dispute Handling routes (Feature 11)
  app.use("/disputes", disputesRouter);
  app.use("/api/disputes", disputesRouter);

  // User-to-admin support conversations
  app.use("/support", supportRouter);
  app.use("/api/support", supportRouter);

  // Public Customer Help Center (published categories and guides only)
  app.use("/help", helpRouter);
  app.use("/api/help", helpRouter);

  // Dual AI Customer Support Assistant (Addis AI Primary + Gemini Fallback)
  app.use("/ai", aiRouter);
  app.use("/api/ai", aiRouter);

  // Hulu Market Academy (Phase 1: Instructor Applications & Approval)
  app.use("/academy", academyRouter);
  app.use("/api/academy", academyRouter);

  // Mount Upload route for file uploads (screenshots, voice, images)
  app.use("/upload", uploadRouter);
  app.use("/api/upload", uploadRouter);

  // 1. Authenticated + ownership-verified access for private uploads (deposit receipts, escrow attachments)
  const privateHandler = async (req: express.Request, res: express.Response): Promise<void> => {
    // Extract token from Authorization header OR ?token= query parameter FIRST to prevent enumeration
    let token: string | null = null;
    const authHeader = req.headers["authorization"];
    if (authHeader && authHeader.startsWith("Bearer ")) {
      token = authHeader.slice(7).trim();
    } else if (typeof req.query.token === "string") {
      token = req.query.token.trim();
    }

    if (!token) {
      res.status(401).json({
        success: false,
        error: "Authentication required to access private file.",
      });
      return;
    }

    let decodedUserId: number | undefined;
    try {
      const decoded = jwt.verify(token, getJwtSecret()) as {
        userId?: number;
        id?: number;
        role?: string;
      };
      decodedUserId = decoded.userId || decoded.id;
    } catch {
      res.status(401).json({
        success: false,
        error: "Session expired or invalid token for private file access.",
      });
      return;
    }

    if (!decodedUserId) {
      res.status(401).json({ success: false, error: "Invalid authentication token." });
      return;
    }

    try {
      // Verify live user and role from DB
      const [userRows] = await pool.query<RowDataPacket[]>(
        "SELECT id, role FROM users WHERE id = ? LIMIT 1",
        [decodedUserId]
      );
      if (userRows.length === 0) {
        res.status(401).json({ success: false, error: "User account not found." });
        return;
      }

      const currentUserId = Number(userRows[0].id);
      const isAdmin = String(userRows[0].role) === "admin";

      // Prevent path traversal
      const rawParam = Array.isArray(req.params.filename) ? req.params.filename[0] : req.params.filename;
      const safeFilename = path.basename(rawParam || "");
      if (!safeFilename || safeFilename === "." || safeFilename.includes("..")) {
        res.status(400).json({ success: false, error: "Invalid filename." });
        return;
      }

      const filePath = path.join(path.resolve("uploads/private"), safeFilename);
      const fileExists = fs.existsSync(filePath);

      // Enforce object-level ownership/participation authorization
      const access = await authorizePrivateUploadAccess(safeFilename, currentUserId, isAdmin);
      if (!access.allowed) {
        if (!access.hasDbRecord && !fileExists) {
          res.status(404).json({ success: false, error: "Private file not found." });
          return;
        }
        res.status(403).json({
          success: false,
          error: access.reason || "Access denied. You are not authorized to access this private file.",
        });
        return;
      }

      if (fileExists) {
        res.setHeader("X-Content-Type-Options", "nosniff");
        res.setHeader("Cache-Control", "private, no-store");
        res.sendFile(filePath);
        return;
      }

      if (isProduction) {
        try {
          const storage = getStorageAdapter();
          const objectBuffer = await storage.getObject(safeFilename);
          res.setHeader("X-Content-Type-Options", "nosniff");
          res.setHeader("Cache-Control", "private, no-store");
          res.type(path.extname(safeFilename));
          res.send(objectBuffer);
          return;
        } catch (storageErr: unknown) {
          if (storageErr instanceof Error && storageErr.message === "Storage object not found.") {
            res.status(404).json({ success: false, error: "Private file not found." });
            return;
          }
          throw storageErr;
        }
      }

      res.status(404).json({ success: false, error: "Private file not found." });
    } catch (err) {
      console.error("[Private File Access Error]:", err);
      res.status(500).json({
        success: false,
        error: "Failed to authorize private file access.",
      });
    }
  };

  app.get("/uploads/private/:filename", privateHandler);
  app.get("/api/uploads/private/:filename", privateHandler);

  // 2. Serve public uploaded files (e.g. channel marketplace listings, logos)
  const publicUploadsPath = path.resolve("uploads/public");
  if (!fs.existsSync(publicUploadsPath)) {
    fs.mkdirSync(publicUploadsPath, { recursive: true });
  }
  app.use("/uploads/public", express.static(publicUploadsPath));
  app.use("/api/uploads/public", express.static(publicUploadsPath));

  const publicObjectHandler: express.RequestHandler = (req, res, next) => {
    if (!isProduction) {
      next();
      return;
    }

    const filename = String(req.params.filename || "");
    if (!/^upload-[a-f0-9]{40}\.(?:jpg|jpeg|png|webp|gif|webm|ogg|mp4|mp3)$/i.test(filename)) {
      res.status(404).end();
      return;
    }

    void (async () => {
      const storage = getStorageAdapter();
      const image = await storage.getObject(filename);
      res
        .set("Cache-Control", "public, max-age=31536000, immutable")
        .type(path.extname(filename))
        .send(image);
    })().catch((error: unknown) => {
      if (error instanceof Error && error.message === "Storage object not found.") {
        res.status(404).end();
        return;
      }
      console.error("[Public Upload Read Error]:", error);
      if (!res.headersSent) {
        res.status(502).json({ success: false, error: "Unable to retrieve this image." });
      }
    });
  };
  app.get(
    ["/uploads/public/:filename", "/api/uploads/public/:filename"],
    publicObjectHandler
  );

  // Backwards compatibility for existing public marketplace files
  app.use("/uploads", express.static(publicUploadsPath));

  // Global Express JSON error handler (avoids exposing stack traces or raw database errors)
  app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    const error = err as Error;
    console.error("[Unhandled Application Error]:", error);
    res.status(500).json({
      success: false,
      error: "An unexpected server error occurred. Please try again later.",
      details: process.env.NODE_ENV === "development" ? error.message : undefined,
    });
  });

  return app;
}

export default createApp();
