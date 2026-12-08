import { Router, Request, Response } from "express";
import multer from "multer";
import path from "path";
import fs from "fs";
import crypto from "crypto";
import rateLimit from "express-rate-limit";
import type { RowDataPacket, ResultSetHeader } from "mysql2/promise";
import { pool } from "../../config/db.js";
import { authenticateToken } from "../../middleware/auth.js";
import {
  getStorageAdapter,
  LocalPrivateStorageAdapter,
  type PrivateStorageAdapter,
} from "../../shared/storage/storage.service.js";
import { recordFailedCleanup } from "../../shared/storage/storageCleanup.service.js";
import {
  validateProfileImageFile,
  MAX_PROFILE_PHOTO_BYTES,
} from "./imageValidator.service.js";

export const userRouter = Router();

const tempUploadDir = path.resolve("storage/tmp_uploads");
if (!fs.existsSync(tempUploadDir)) {
  fs.mkdirSync(tempUploadDir, { recursive: true, mode: 0o700 });
}

const profilePhotoUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, tempUploadDir),
    filename: (_req, _file, cb) => {
      cb(null, `avatar_${crypto.randomBytes(20).toString("hex")}.tmp`);
    },
  }),
  limits: {
    fileSize: MAX_PROFILE_PHOTO_BYTES,
    files: 1,
  },
});

const isProduction = process.env.NODE_ENV === "production";
const profilePhotoUploadLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: isProduction ? 30 : 500,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  validate: {
    keyGeneratorIpFallback: false,
  },
  keyGenerator: (req: Request): string => {
    return req.user?.id ? `avatar_user_${req.user.id}` : (req.ip || "unknown");
  },
  message: {
    success: false,
    error: "Too many profile photo upload attempts. Please wait 15 minutes before trying again.",
  },
});

const safeUnlink = async (filePath?: string): Promise<void> => {
  if (filePath && fs.existsSync(filePath)) {
    try {
      await fs.promises.unlink(filePath);
    } catch {
      // ignore cleanup error
    }
  }
};

let fallbackProfileStorage: PrivateStorageAdapter | null = null;

/**
 * Resolves storage adapter for profile photos.
 * Uses the configured S3/local PrivateStorageAdapter when available; in production without S3 env vars,
 * falls back to local avatar storage (uploads/public/avatars) matching how public listing cover images work.
 */
function getProfilePhotoStorageAdapter(): PrivateStorageAdapter {
  try {
    return getStorageAdapter();
  } catch (err) {
    const msg = (err as Error)?.message || "";
    if (msg.includes("Storage Configuration Error")) {
      if (!fallbackProfileStorage) {
        console.warn(
          "[Profile Photo] S3 storage not configured in production; using local avatar storage (uploads/public/avatars)."
        );
        fallbackProfileStorage = new LocalPrivateStorageAdapter(path.resolve("uploads/public/avatars"));
      }
      return fallbackProfileStorage;
    }
    throw err;
  }
}

export function buildProfileImageUrl(
  userId: number,
  profileImageKey?: string | null,
  profileImageUpdatedAt?: string | Date | null
): string | null {
  if (!profileImageKey) return null;
  const ts = profileImageUpdatedAt ? new Date(profileImageUpdatedAt).getTime() : 0;
  return ts > 0 && !Number.isNaN(ts)
    ? `/api/user/profile-photo/${userId}?v=${ts}`
    : `/api/user/profile-photo/${userId}`;
}

function serializeUserProfile(row: RowDataPacket) {
  const profileImageUrl = buildProfileImageUrl(
    Number(row.id),
    row.profile_image_key as string | null | undefined,
    row.profile_image_updated_at as string | Date | null | undefined
  );
  const safeRow = { ...row };
  delete safeRow.profile_image_key;
  delete safeRow.profile_image_updated_at;
  return {
    ...safeRow,
    profile_image_url: profileImageUrl,
    profileImageUrl,
  };
}

/**
 * GET /api/user/stats
 * Returns live financial and listing statistics for the authenticated user dashboard.
 */
userRouter.get("/stats", authenticateToken, async (req: Request, res: Response): Promise<void> => {
  try {
    const isAdmin = req.user?.role === "admin";
    const targetUserId = isAdmin && req.query.userId ? parseInt(String(req.query.userId), 10) : req.user!.id;

    // 1. Fetch user's wallet balance & locked balance
    const [userRows] = await pool.query<RowDataPacket[]>(
      "SELECT balance, locked_balance FROM users WHERE id = ? LIMIT 1",
      [targetUserId]
    );

    const balance = userRows.length > 0 ? Number(userRows[0].balance) || 0 : 0;
    const lockedBalance = userRows.length > 0 ? Number(userRows[0].locked_balance) || 0 : 0;

    // 2. Fetch channel listings stats for this user as seller
    const [channelStats] = await pool.query<RowDataPacket[]>(
      `SELECT
        COUNT(*) AS totalChannels,
        SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pendingChannels,
        SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS activeChannels,
        SUM(CASE WHEN status = 'sold' THEN 1 ELSE 0 END) AS soldChannels,
        COALESCE(SUM(CASE WHEN status = 'sold' THEN price ELSE 0 END), 0) AS totalSalesVolume
       FROM channels
       WHERE seller_id = ?`,
      [targetUserId]
    );

    // 3. Fetch deposit transactions stats for this user
    const [depositStats] = await pool.query<RowDataPacket[]>(
      `SELECT
        SUM(CASE WHEN status = 'approved' THEN 1 ELSE 0 END) AS approvedDeposits,
        SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pendingDeposits,
        SUM(CASE WHEN status = 'rejected' THEN 1 ELSE 0 END) AS rejectedDeposits,
        COALESCE(SUM(CASE WHEN status = 'approved' THEN amount ELSE 0 END), 0) AS totalDeposited
       FROM transactions
       WHERE user_id = ? AND type = 'deposit'`,
      [targetUserId]
    );

    // 4. Fetch withdrawal transactions stats for this user
    const [withdrawalStats] = await pool.query<RowDataPacket[]>(
      `SELECT
        SUM(CASE WHEN status = 'approved' THEN 1 ELSE 0 END) AS approvedWithdrawals,
        SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pendingWithdrawals,
        SUM(CASE WHEN status = 'rejected' THEN 1 ELSE 0 END) AS rejectedWithdrawals,
        COALESCE(SUM(CASE WHEN status = 'approved' THEN amount ELSE 0 END), 0) AS totalWithdrawn
       FROM transactions
       WHERE user_id = ? AND type = 'withdrawal'`,
      [targetUserId]
    );

    // 5. Total earned income from sold channels
    const income = Number(channelStats[0]?.totalSalesVolume) || 0;

    res.json({
      success: true,
      stats: {
        balance,
        lockedBalance,
        income,
        soldChannels: Number(channelStats[0]?.soldChannels) || 0,
        totalChannels: Number(channelStats[0]?.totalChannels) || 0,
        pendingChannels: Number(channelStats[0]?.pendingChannels) || 0,
        activeChannels: Number(channelStats[0]?.activeChannels) || 0,
        approvedDeposits: Number(depositStats[0]?.approvedDeposits) || 0,
        pendingDeposits: Number(depositStats[0]?.pendingDeposits) || 0,
        rejectedDeposits: Number(depositStats[0]?.rejectedDeposits) || 0,
        totalDeposited: Number(depositStats[0]?.totalDeposited) || 0,
        approvedWithdrawals: Number(withdrawalStats[0]?.approvedWithdrawals) || 0,
        pendingWithdrawals: Number(withdrawalStats[0]?.pendingWithdrawals) || 0,
        rejectedWithdrawals: Number(withdrawalStats[0]?.rejectedWithdrawals) || 0,
        totalWithdrawn: Number(withdrawalStats[0]?.totalWithdrawn) || 0,
      },
    });
  } catch (error: unknown) {
    const err = error as Error;
    console.error("[User Stats Error]:", err);
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * GET /api/user/profile
 */
userRouter.get("/profile", authenticateToken, async (req: Request, res: Response): Promise<void> => {
  try {
    const isAdmin = req.user?.role === "admin";
    const targetUserId = isAdmin && req.query.userId ? parseInt(String(req.query.userId), 10) : req.user!.id;

    const [rows] = await pool.query<RowDataPacket[]>(
      "SELECT id, first_name, last_name, email, phone, balance, locked_balance, role, profile_image_key, profile_image_updated_at, created_at FROM users WHERE id = ? LIMIT 1",
      [targetUserId]
    );

    if (rows.length === 0) {
      res.status(404).json({ success: false, error: "User not found" });
      return;
    }

    res.json({ success: true, user: serializeUserProfile(rows[0]) });
  } catch (error: unknown) {
    res.status(500).json({ success: false, error: (error as Error).message });
  }
});

/**
 * PATCH /api/user/profile
 * Updates user profile details in MySQL strictly for the authenticated user.
 */
userRouter.patch("/profile", authenticateToken, async (req: Request, res: Response): Promise<void> => {
  try {
    const { firstName, lastName, phone, email } = req.body;
    const targetUserId = req.user!.id;

    const [userRows] = await pool.query<RowDataPacket[]>(
      "SELECT id, email FROM users WHERE id = ? LIMIT 1",
      [targetUserId]
    );

    if (userRows.length === 0) {
      res.status(404).json({ success: false, error: "User not found." });
      return;
    }

    // If updating email, ensure it's not taken by another user
    if (email && email.trim().toLowerCase() !== userRows[0].email.toLowerCase()) {
      const [emailCheck] = await pool.query<RowDataPacket[]>(
        "SELECT id FROM users WHERE email = ? AND id != ? LIMIT 1",
        [email.trim().toLowerCase(), targetUserId]
      );
      if (emailCheck.length > 0) {
        res.status(409).json({ success: false, error: "Email is already in use by another account." });
        return;
      }
    }

    await pool.query(
      `UPDATE users SET
        first_name = COALESCE(?, first_name),
        last_name = COALESCE(?, last_name),
        phone = COALESCE(?, phone),
        email = COALESCE(?, email),
        updated_at = NOW()
       WHERE id = ?`,
      [
        firstName || null,
        lastName || null,
        phone || null,
        email ? email.trim().toLowerCase() : null,
        targetUserId,
      ]
    );

    const [updatedRows] = await pool.query<RowDataPacket[]>(
      "SELECT id, first_name, last_name, email, phone, balance, locked_balance, role, profile_image_key, profile_image_updated_at FROM users WHERE id = ? LIMIT 1",
      [targetUserId]
    );

    res.json({
      success: true,
      message: "Profile updated successfully.",
      user: serializeUserProfile(updatedRows[0]),
    });
  } catch (error: unknown) {
    res.status(500).json({ success: false, error: (error as Error).message });
  }
});

/**
 * POST /api/user/profile/photo
 * Allows an authenticated user to upload and update strictly their own profile photo.
 * Reuses the platform's private storage adapter and validates file extension, MIME, size, and binary image structure.
 */
userRouter.post(
  "/profile/photo",
  authenticateToken,
  profilePhotoUploadLimiter,
  (req: Request, res: Response): void => {
    profilePhotoUpload.fields([
      { name: "file", maxCount: 1 },
      { name: "photo", maxCount: 1 },
    ])(req, res, async (multerErr: unknown) => {
      const filesMap = req.files as Record<string, Express.Multer.File[]> | undefined;
      const allTempFiles = [
        ...(filesMap?.file || []),
        ...(filesMap?.photo || []),
      ];

      const cleanupAllTemps = async () => {
        await Promise.all(allTempFiles.map((f) => safeUnlink(f.path)));
      };

      try {
        if (multerErr) {
          await cleanupAllTemps();
          const err = multerErr as Error & { code?: string };
          if (err.code === "LIMIT_FILE_SIZE") {
            const mb = Math.round(MAX_PROFILE_PHOTO_BYTES / (1024 * 1024));
            res.status(400).json({
              success: false,
              error: `Image size exceeds the maximum permitted limit of ${mb} MB.`,
            });
            return;
          }
          res.status(400).json({
            success: false,
            error: err.message || "Profile photo upload failed.",
          });
          return;
        }

        const actorUserId = req.user!.id;

        // Strictly prevent updating another user's profile photo even if userId is passed in query/body
        const requestedUserId =
          req.body?.userId ?? req.body?.targetUserId ?? req.query?.userId;
        if (
          requestedUserId !== undefined &&
          requestedUserId !== null &&
          String(requestedUserId).trim() !== "" &&
          Number(requestedUserId) !== actorUserId
        ) {
          await cleanupAllTemps();
          res.status(403).json({
            success: false,
            error: "Access denied. You can only update your own profile photo.",
          });
          return;
        }

        if (allTempFiles.length !== 1) {
          await cleanupAllTemps();
          res.status(400).json({
            success: false,
            error:
              allTempFiles.length === 0
                ? "No image file was uploaded."
                : "Only one profile photo may be uploaded at a time.",
          });
          return;
        }

        const uploadedFile = allTempFiles[0];
        if (!uploadedFile.path || !fs.existsSync(uploadedFile.path)) {
          await cleanupAllTemps();
          res.status(400).json({ success: false, error: "No image file was uploaded." });
          return;
        }

        const fileBuffer = await fs.promises.readFile(uploadedFile.path);
        const validation = validateProfileImageFile(
          fileBuffer,
          uploadedFile.originalname,
          uploadedFile.mimetype
        );

        if (!validation.valid) {
          await cleanupAllTemps();
          res.status(400).json({
            success: false,
            error: validation.error || "Invalid profile image file.",
          });
          return;
        }

        const storage = getProfilePhotoStorageAdapter();
        let putResult: { storageKey: string; bytesWritten: number; checksumSha256: string };
        try {
          putResult = await storage.putObject(fileBuffer, validation.ext!);
        } catch (storageErr: unknown) {
          await cleanupAllTemps();
          console.error(
            `[Profile Photo Storage Error] User #${actorUserId}:`,
            (storageErr as Error).message
          );
          res.status(500).json({
            success: false,
            error: "Storage service temporarily unavailable. Please try again.",
          });
          return;
        }

        const conn = await pool.getConnection();
        let oldStorageKey: string | null = null;
        let updatedAt: Date | string = new Date();

        try {
          await conn.beginTransaction();

          const [userRows] = await conn.query<RowDataPacket[]>(
            "SELECT id, profile_image_key FROM users WHERE id = ? LIMIT 1 FOR UPDATE",
            [actorUserId]
          );

          if (userRows.length === 0) {
            await conn.rollback();
            try {
              await storage.deleteObject(putResult.storageKey);
            } catch (delErr) {
              await recordFailedCleanup(putResult.storageKey, null, (delErr as Error).message);
            }
            res.status(404).json({ success: false, error: "User not found." });
            return;
          }

          oldStorageKey = (userRows[0].profile_image_key as string | null) || null;

          await conn.query(
            `UPDATE users SET
              profile_image_key = ?,
              profile_image_mime = ?,
              profile_image_checksum = ?,
              profile_image_updated_at = NOW(),
              updated_at = NOW()
             WHERE id = ?`,
            [
              putResult.storageKey,
              validation.verifiedMimeType,
              putResult.checksumSha256,
              actorUserId,
            ]
          );

          const [refreshed] = await conn.query<RowDataPacket[]>(
            "SELECT profile_image_updated_at FROM users WHERE id = ? LIMIT 1",
            [actorUserId]
          );
          if (refreshed[0]?.profile_image_updated_at) {
            updatedAt = refreshed[0].profile_image_updated_at as Date | string;
          }

          await conn.commit();
        } catch (dbErr) {
          await conn.rollback();
          try {
            await storage.deleteObject(putResult.storageKey);
          } catch (delErr) {
            await recordFailedCleanup(putResult.storageKey, null, (delErr as Error).message);
          }
          console.error("[Profile Photo DB Error]:", dbErr);
          res.status(500).json({
            success: false,
            error: "Failed to save profile photo.",
          });
          return;
        } finally {
          conn.release();
        }

        if (oldStorageKey && oldStorageKey !== putResult.storageKey) {
          try {
            await storage.deleteObject(oldStorageKey);
          } catch (delErr) {
            await recordFailedCleanup(oldStorageKey, null, (delErr as Error).message);
          }
        }

        const profileImageUrl = buildProfileImageUrl(actorUserId, putResult.storageKey, updatedAt);

        res.json({
          success: true,
          message: "Profile photo updated successfully.",
          profile_image_url: profileImageUrl,
          profileImageUrl,
        });
      } catch (err) {
        console.error("[Profile Photo Upload Unexpected Error]:", err);
        if (!res.headersSent) {
          res.status(500).json({
            success: false,
            error: "Unexpected error uploading profile photo.",
          });
        }
      } finally {
        await cleanupAllTemps();
      }
    });
  }
);

/**
 * DELETE /api/user/profile/photo
 * Removes the authenticated user's own custom profile photo.
 */
userRouter.delete("/profile/photo", authenticateToken, async (req: Request, res: Response): Promise<void> => {
  const actorUserId = req.user!.id;
  const requestedUserId = req.body?.userId ?? req.query?.userId;
  if (
    requestedUserId !== undefined &&
    requestedUserId !== null &&
    String(requestedUserId).trim() !== "" &&
    Number(requestedUserId) !== actorUserId
  ) {
    res.status(403).json({
      success: false,
      error: "Access denied. You can only remove your own profile photo.",
    });
    return;
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [rows] = await conn.query<RowDataPacket[]>(
      "SELECT id, profile_image_key FROM users WHERE id = ? LIMIT 1 FOR UPDATE",
      [actorUserId]
    );

    if (rows.length === 0) {
      await conn.rollback();
      res.status(404).json({ success: false, error: "User not found." });
      return;
    }

    const oldStorageKey = (rows[0].profile_image_key as string | null) || null;

    await conn.query(
      `UPDATE users SET
        profile_image_key = NULL,
        profile_image_mime = NULL,
        profile_image_checksum = NULL,
        profile_image_updated_at = NULL,
        updated_at = NOW()
       WHERE id = ?`,
      [actorUserId]
    );

    await conn.commit();

    if (oldStorageKey) {
      try {
        const storage = getProfilePhotoStorageAdapter();
        await storage.deleteObject(oldStorageKey);
      } catch (delErr) {
        await recordFailedCleanup(oldStorageKey, null, (delErr as Error).message);
      }
    }

    res.json({
      success: true,
      message: "Profile photo removed.",
      profile_image_url: null,
      profileImageUrl: null,
    });
  } catch (error: unknown) {
    await conn.rollback();
    res.status(500).json({ success: false, error: (error as Error).message });
  } finally {
    conn.release();
  }
});

/**
 * GET /api/user/profile-photo/:userId
 * Streams a user's stored profile photo from the storage adapter with strict MIME/CSP headers and SHA-256 verification.
 */
userRouter.get("/profile-photo/:userId", async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = parseInt(String(req.params.userId || ""), 10);
    if (isNaN(userId) || userId <= 0) {
      res.status(400).json({ success: false, error: "Invalid user ID." });
      return;
    }

    const [rows] = await pool.query<RowDataPacket[]>(
      "SELECT profile_image_key, profile_image_mime, profile_image_checksum FROM users WHERE id = ? LIMIT 1",
      [userId]
    );

    if (rows.length === 0 || !rows[0].profile_image_key) {
      res.status(404).json({ success: false, error: "Profile photo not found." });
      return;
    }

    const storageKey = String(rows[0].profile_image_key);
    const mimeType = String(rows[0].profile_image_mime || "image/png");
    const expectedChecksum = rows[0].profile_image_checksum ? String(rows[0].profile_image_checksum) : null;

    if (!["image/jpeg", "image/png", "image/webp"].includes(mimeType)) {
      res.status(500).json({ success: false, error: "Stored profile photo has invalid media type." });
      return;
    }

    const storage = getProfilePhotoStorageAdapter();
    let buffer: Buffer;
    try {
      buffer = await storage.getObject(storageKey);
    } catch {
      res.status(404).json({ success: false, error: "Profile photo file not found in storage." });
      return;
    }

    if (expectedChecksum) {
      const actualChecksum = crypto.createHash("sha256").update(buffer).digest("hex");
      if (actualChecksum !== expectedChecksum) {
        res.status(500).json({ success: false, error: "Profile photo integrity check failed." });
        return;
      }
    }

    res.setHeader("Content-Type", mimeType);
    res.setHeader("Content-Length", String(buffer.length));
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Security-Policy", "default-src 'none'; sandbox");
    res.setHeader(
      "Cache-Control",
      req.query.v ? "public, max-age=31536000, immutable" : "public, max-age=300"
    );
    res.end(buffer);
  } catch (error: unknown) {
    res.status(500).json({ success: false, error: (error as Error).message });
  }
});

/**
 * GET /api/user/favorites
 * Returns channels favorited by the authenticated user from MySQL database.
 */
userRouter.get("/favorites", authenticateToken, async (req: Request, res: Response): Promise<void> => {
  try {
    const targetUserId = req.user!.id;

    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT 
        c.*,
        f.id AS favorite_id,
        f.created_at AS favorited_at
       FROM user_favorites f
       JOIN channels c ON f.channel_id = c.id
       WHERE f.user_id = ?
       ORDER BY f.id DESC`,
      [targetUserId]
    );

    res.json({ success: true, favorites: rows });
  } catch (error: unknown) {
    res.status(500).json({ success: false, error: (error as Error).message });
  }
});

/**
 * POST /api/user/favorites
 * Adds a channel to user's favorites in MySQL.
 */
userRouter.post("/favorites", authenticateToken, async (req: Request, res: Response): Promise<void> => {
  try {
    const { channelId } = req.body;
    const targetUserId = req.user!.id;
    const cleanChan = String(channelId || "").replace(/^db-/, "").trim();
    const targetChannelId = cleanChan ? parseInt(cleanChan, 10) : null;

    if (!targetChannelId) {
      res.status(400).json({ success: false, error: "channelId is required" });
      return;
    }

    await pool.query(
      "INSERT IGNORE INTO user_favorites (user_id, channel_id) VALUES (?, ?)",
      [targetUserId, targetChannelId]
    );

    res.status(201).json({ success: true, message: "Added to favorites." });
  } catch (error: unknown) {
    res.status(500).json({ success: false, error: (error as Error).message });
  }
});

/**
 * DELETE /api/user/favorites/:channelId
 * Removes a channel from user's favorites in MySQL.
 */
userRouter.delete("/favorites/:channelId", authenticateToken, async (req: Request, res: Response): Promise<void> => {
  try {
    const cleanChan = String(req.params.channelId || "").replace(/^db-/, "").trim();
    const channelId = cleanChan ? parseInt(cleanChan, 10) : null;
    const targetUserId = req.user!.id;

    if (!channelId) {
      res.status(400).json({ success: false, error: "channelId is required" });
      return;
    }

    await pool.query(
      "DELETE FROM user_favorites WHERE user_id = ? AND channel_id = ?",
      [targetUserId, channelId]
    );

    res.json({ success: true, message: "Removed from favorites." });
  } catch (error: unknown) {
    res.status(500).json({ success: false, error: (error as Error).message });
  }
});

/**
 * GET /api/user/notifications
 * Returns paginated notifications strictly for the authenticated user.
 */
userRouter.get("/notifications", authenticateToken, async (req: Request, res: Response): Promise<void> => {
  try {
    const targetUserId = req.user!.id;
    const rawLimit = parseInt(String(req.query.limit || "20"), 10);
    const rawOffset = parseInt(String(req.query.offset || "0"), 10);
    const limit = isNaN(rawLimit) ? 20 : Math.min(Math.max(rawLimit, 1), 100);
    const offset = isNaN(rawOffset) ? 0 : Math.max(rawOffset, 0);
    const typeFilter = req.query.type ? String(req.query.type).trim() : null;
    const unreadOnly = req.query.unreadOnly === "true";

    const conditions: string[] = ["user_id = ?"];
    const params: (number | string)[] = [targetUserId];

    if (typeFilter && ["escrow", "wallet", "marketplace", "dispute", "system"].includes(typeFilter)) {
      conditions.push("type = ?");
      params.push(typeFilter);
    }
    if (unreadOnly) {
      conditions.push("is_read = FALSE");
    }

    const whereClause = conditions.join(" AND ");

    const [countRows] = await pool.query<RowDataPacket[]>(
      `SELECT COUNT(*) AS total FROM notifications WHERE ${whereClause}`,
      params
    );
    const total = Number(countRows[0]?.total) || 0;

    const [unreadRows] = await pool.query<RowDataPacket[]>(
      "SELECT COUNT(*) AS count FROM notifications WHERE user_id = ? AND is_read = FALSE",
      [targetUserId]
    );
    const unreadCount = Number(unreadRows[0]?.count) || 0;

    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT id, user_id, type, title, message, action_url, action_label, order_id, dispute_id, is_read, created_at
       FROM notifications
       WHERE ${whereClause}
       ORDER BY id DESC
       LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );

    res.json({
      success: true,
      notifications: rows,
      total,
      unreadCount,
      hasMore: offset + rows.length < total,
    });
  } catch (error: unknown) {
    res.status(500).json({ success: false, error: (error as Error).message });
  }
});

/**
 * GET /api/user/notifications/unread-count
 * Returns fast count of unread notifications for the header badge.
 */
userRouter.get("/notifications/unread-count", authenticateToken, async (req: Request, res: Response): Promise<void> => {
  try {
    const targetUserId = req.user!.id;
    const [rows] = await pool.query<RowDataPacket[]>(
      "SELECT COUNT(*) AS count FROM notifications WHERE user_id = ? AND is_read = FALSE",
      [targetUserId]
    );
    res.json({ success: true, count: Number(rows[0]?.count) || 0 });
  } catch (error: unknown) {
    res.status(500).json({ success: false, error: (error as Error).message });
  }
});

/**
 * PATCH /api/user/notifications/read-all
 * Marks all unread notifications for the authenticated user as read.
 */
userRouter.patch("/notifications/read-all", authenticateToken, async (req: Request, res: Response): Promise<void> => {
  try {
    const targetUserId = req.user!.id;
    const [result] = await pool.query<ResultSetHeader>(
      "UPDATE notifications SET is_read = TRUE WHERE user_id = ? AND is_read = FALSE",
      [targetUserId]
    );
    res.json({ success: true, updatedCount: result?.affectedRows ?? 0 });
  } catch (error: unknown) {
    res.status(500).json({ success: false, error: (error as Error).message });
  }
});

/**
 * PATCH /api/user/notifications/:id/read
 * Marks a single notification as read after verifying recipient ownership.
 */
userRouter.patch("/notifications/:id/read", authenticateToken, async (req: Request, res: Response): Promise<void> => {
  try {
    const notifId = parseInt(req.params.id as string, 10);
    if (isNaN(notifId) || notifId <= 0) {
      res.status(400).json({ success: false, error: "Invalid notification ID." });
      return;
    }
    const targetUserId = req.user!.id;

    const [rows] = await pool.query<RowDataPacket[]>(
      "SELECT id, user_id FROM notifications WHERE id = ? LIMIT 1",
      [notifId]
    );
    if (rows.length === 0) {
      res.status(404).json({ success: false, error: "Notification not found." });
      return;
    }
    if (Number(rows[0].user_id) !== targetUserId) {
      res.status(403).json({ success: false, error: "Access denied. Cannot modify another user's notification." });
      return;
    }

    await pool.query("UPDATE notifications SET is_read = TRUE WHERE id = ? AND user_id = ?", [notifId, targetUserId]);

    res.json({ success: true });
  } catch (error: unknown) {
    res.status(500).json({ success: false, error: (error as Error).message });
  }
});

/**
 * GET /api/user/admin-status
 * Returns the online/last-seen status of the most recently active admin.
 * Used by the Admin Support chat modal header.
 */
userRouter.get("/admin-status", authenticateToken, async (req: Request, res: Response): Promise<void> => {
  try {
    const [rows] = await pool.query<RowDataPacket[]>(
      "SELECT last_seen FROM users WHERE role = 'admin' ORDER BY last_seen DESC LIMIT 1"
    );

    const lastSeenVal: string | null = rows[0]?.last_seen ?? null;
    const now = Date.now();
    const ONLINE_THRESHOLD_MS = 2 * 60 * 1000; // 2 minutes

    let isOnline = false;
    let label = "Offline";

    if (lastSeenVal) {
      const ts = new Date(lastSeenVal).getTime();
      const diffMs = now - ts;
      isOnline = diffMs < ONLINE_THRESHOLD_MS;
      if (isOnline) {
        label = "Online";
      } else {
        const diffMins = Math.floor(diffMs / 60000);
        if (diffMins < 60) label = `Last seen ${diffMins}m ago`;
        else if (diffMins < 1440) label = `Last seen ${Math.floor(diffMins / 60)}h ago`;
        else label = "Last seen a while ago";
      }
    }

    res.json({ success: true, admin: { isOnline, lastSeen: lastSeenVal, label } });
  } catch (error: unknown) {
    res.status(500).json({ success: false, error: (error as Error).message });
  }
});


