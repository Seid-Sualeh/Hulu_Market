import path from "path";
import type { Pool, PoolConnection, RowDataPacket } from "mysql2/promise";
import { pool } from "../../config/db.js";

type Queryable = Pool | PoolConnection;

/**
 * Extracts and sanitizes the basename when a URL or path points to /uploads/private/:filename.
 * Returns null if the value does not reference a private upload path.
 */
export function extractPrivateUploadFilename(rawUrl?: string | null): string | null {
  if (!rawUrl || typeof rawUrl !== "string") return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  const withoutQuery = trimmed.split(/[?#]/)[0];
  const match = withoutQuery.match(/(?:^|\/)(?:api\/)?uploads\/private\/([^/]+)$/i);
  if (!match) return null;

  const safeFilename = path.basename(match[1]);
  if (!safeFilename || safeFilename === "." || safeFilename === ".." || safeFilename.includes("..")) {
    return null;
  }
  return safeFilename;
}

export function getPrivateCandidateUrls(safeFilename: string): [string, string] {
  return [`/uploads/private/${safeFilename}`, `/api/uploads/private/${safeFilename}`];
}

export interface PrivateAccessResult {
  allowed: boolean;
  hasDbRecord: boolean;
  reason?: string;
}

/**
 * Verifies whether an authenticated user (or admin) is authorized to read a file in uploads/private/.
 * Checks ownership across transactions.screenshot_url and escrow_messages.attachment_url.
 */
export async function authorizePrivateUploadAccess(
  safeFilename: string,
  userId: number,
  isAdmin: boolean
): Promise<PrivateAccessResult> {
  const candidateUrls = getPrivateCandidateUrls(safeFilename);

  const [txRows] = await pool.query<RowDataPacket[]>(
    "SELECT id, user_id FROM transactions WHERE screenshot_url IN (?, ?) LIMIT 1",
    candidateUrls
  );

  if (txRows.length > 0) {
    if (isAdmin || Number(txRows[0].user_id) === userId) {
      return { allowed: true, hasDbRecord: true };
    }
    return {
      allowed: false,
      hasDbRecord: true,
      reason: "Access denied. You are not authorized to view this transaction receipt.",
    };
  }

  const [msgRows] = await pool.query<RowDataPacket[]>(
    `SELECT m.id, m.order_id, o.buyer_id, o.seller_id
     FROM escrow_messages m
     JOIN escrow_orders o ON m.order_id = o.id
     WHERE m.attachment_url IN (?, ?)
     LIMIT 1`,
    candidateUrls
  );

  if (msgRows.length > 0) {
    const row = msgRows[0];
    if (isAdmin || userId === Number(row.buyer_id) || userId === Number(row.seller_id)) {
      return { allowed: true, hasDbRecord: true };
    }
    return {
      allowed: false,
      hasDbRecord: true,
      reason: "Access denied. You are not a participant in this escrow conversation.",
    };
  }

  if (isAdmin) {
    return { allowed: true, hasDbRecord: false };
  }

  return {
    allowed: false,
    hasDbRecord: false,
    reason: "Access denied. Private file ownership could not be verified.",
  };
}

/**
 * Prevents attachment hijacking: ensures a /uploads/private/ URL cannot be linked to a deposit
 * if it is already owned by another user's transaction or another user's escrow order.
 */
export async function canAttachPrivateFileToTransaction(
  db: Queryable,
  screenshotUrl: string,
  userId: number
): Promise<boolean> {
  const safeFilename = extractPrivateUploadFilename(screenshotUrl);
  if (!safeFilename) return true;

  const candidateUrls = getPrivateCandidateUrls(safeFilename);

  const [txRows] = await db.query<RowDataPacket[]>(
    "SELECT id FROM transactions WHERE screenshot_url IN (?, ?) AND user_id <> ? LIMIT 1",
    [...candidateUrls, userId]
  );
  if (txRows.length > 0) return false;

  const [msgRows] = await db.query<RowDataPacket[]>(
    `SELECT m.id
     FROM escrow_messages m
     JOIN escrow_orders o ON m.order_id = o.id
     WHERE m.attachment_url IN (?, ?) AND o.buyer_id <> ? AND (o.seller_id IS NULL OR o.seller_id <> ?)
     LIMIT 1`,
    [...candidateUrls, userId, userId]
  );
  return msgRows.length === 0;
}

/**
 * Prevents attachment hijacking: ensures a /uploads/private/ URL cannot be attached to an escrow order
 * if it is already linked to a different order or another user's transaction.
 */
export async function canAttachPrivateFileToOrder(
  db: Queryable,
  attachmentUrl: string,
  orderId: number,
  senderId: number
): Promise<boolean> {
  const safeFilename = extractPrivateUploadFilename(attachmentUrl);
  if (!safeFilename) return true;

  const candidateUrls = getPrivateCandidateUrls(safeFilename);

  const [msgRows] = await db.query<RowDataPacket[]>(
    "SELECT id FROM escrow_messages WHERE attachment_url IN (?, ?) AND order_id <> ? LIMIT 1",
    [...candidateUrls, orderId]
  );
  if (msgRows.length > 0) return false;

  const [txRows] = await db.query<RowDataPacket[]>(
    "SELECT id FROM transactions WHERE screenshot_url IN (?, ?) AND user_id <> ? LIMIT 1",
    [...candidateUrls, senderId]
  );
  return txRows.length === 0;
}
