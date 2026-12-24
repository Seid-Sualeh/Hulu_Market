import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { pool } from "../config/db.js";
import type { RowDataPacket } from "mysql2/promise";

export interface AuthenticatedUser {
  id: number;
  email: string;
  role: "user" | "admin";
}

export interface ApprovedInstructorProfile {
  id: number;
  userId: number;
  applicationId: number;
  status: "approved";
}

// Augment Express Request interface
declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
      instructorProfile?: ApprovedInstructorProfile;
    }
  }
}

export function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("[Security Error] JWT_SECRET environment variable is missing in production!");
    }
    return "hulu_market_jwt_secret_dev_key_change_in_production";
  }
  if (process.env.NODE_ENV === "production" && secret.length < 32) {
    throw new Error("[Security Error] JWT_SECRET must be at least 32 characters in production!");
  }
  return secret;
}

/**
 * Extracts and verifies JWT strictly from Authorization header.
 * Eliminates all untrusted header (x-user-id) and body/query fallbacks.
 */
export async function authenticateToken(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  const authHeader = req.headers["authorization"];
  const token = authHeader && authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : null;

  if (token) {
    try {
      const decoded = jwt.verify(token, getJwtSecret()) as {
        userId?: number;
        id?: number;
        email?: string;
        role?: string;
      };

      const userId = decoded.userId || decoded.id;
      if (userId) {
        // Verify user still exists in database and fetch live role
        const [rows] = await pool.query<RowDataPacket[]>(
          "SELECT id, email, role FROM users WHERE id = ? LIMIT 1",
          [userId]
        );

        if (rows.length > 0) {
          req.user = {
            id: Number(rows[0].id),
            email: String(rows[0].email),
            role: rows[0].role === "admin" ? "admin" : "user",
          };
          // Fire-and-forget: update last_seen for online status indicator
          pool.query("UPDATE users SET last_seen = NOW() WHERE id = ?", [Number(rows[0].id)]).catch(() => {});
          next();
          return;
        }
      }
    } catch (err: unknown) {
      // Invalid / expired token
      res.status(401).json({
        success: false,
        error: "Session expired or invalid token. Please sign in again.",
      });
      return;
    }
  }

  res.status(401).json({
    success: false,
    error: "Authentication required. Please sign in.",
  });
}

/**
 * Middleware: Requires authenticated user to have 'admin' role.
 */
export async function requireAdmin(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  // First ensure user is authenticated
  if (!req.user) {
    await authenticateToken(req, res, () => {
      if (!req.user || req.user.role !== "admin") {
        res.status(403).json({
          success: false,
          error: "Access denied. Administrator privileges required.",
        });
        return;
      }
      next();
    });
    return;
  }

  if (req.user.role !== "admin") {
    res.status(403).json({
      success: false,
      error: "Access denied. Administrator privileges required.",
    });
    return;
  }

  next();
}

/**
 * Additive middleware: Requires an authenticated user with an active, approved instructor profile.
 * Pending, rejected, or suspended applicants are denied (403).
 * Preserves existing users.role values ('user' | 'admin').
 */
export async function requireApprovedInstructor(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  const verifyInstructor = async () => {
    if (!req.user) return;
    try {
      const [rows] = await pool.query<RowDataPacket[]>(
        "SELECT id, user_id, application_id, status FROM instructor_profiles WHERE user_id = ? LIMIT 1",
        [req.user.id]
      );
      if (rows.length === 0 || rows[0].status !== "approved") {
        const message =
          rows.length > 0 && rows[0].status === "suspended"
            ? "Access denied. Your instructor privileges are currently suspended."
            : "Access denied. Approved instructor privileges required.";
        res.status(403).json({ success: false, error: message });
        return;
      }
      req.instructorProfile = {
        id: Number(rows[0].id),
        userId: Number(rows[0].user_id),
        applicationId: Number(rows[0].application_id),
        status: "approved",
      };
      next();
    } catch (err) {
      console.error("[Instructor Auth Error]:", (err as Error).message);
      res.status(500).json({
        success: false,
        error: "Unable to verify instructor authorization.",
      });
    }
  };

  if (!req.user) {
    await authenticateToken(req, res, () => {
      void verifyInstructor();
    });
    return;
  }

  await verifyInstructor();
}

/**
 * Optional authentication middleware: sets req.user if valid token provided, but doesn't block guests.
 */
export async function optionalAuth(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  const authHeader = req.headers["authorization"];
  const token = authHeader && authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : null;

  if (token) {
    try {
      const decoded = jwt.verify(token, getJwtSecret()) as {
        userId?: number;
        id?: number;
        email?: string;
        role?: string;
      };
      const userId = decoded.userId || decoded.id;
      if (userId) {
        const [rows] = await pool.query<RowDataPacket[]>(
          "SELECT id, email, role FROM users WHERE id = ? LIMIT 1",
          [userId]
        );
        if (rows.length > 0) {
          req.user = {
            id: Number(rows[0].id),
            email: String(rows[0].email),
            role: rows[0].role === "admin" ? "admin" : "user",
          };
        }
      }
    } catch {}
  }
  next();
}
