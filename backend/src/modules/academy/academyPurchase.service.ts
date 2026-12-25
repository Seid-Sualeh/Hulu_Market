import type { PoolConnection, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { pool } from "../../config/db.js";
import { createNotification } from "../notifications/notifications.service.js";
import { AcademyServiceError } from "./academy.service.js";
import {
  enqueueAcademyOutboxEvent,
  processOutboxEventInTx,
} from "./academyEntitlement.service.js";

export type AcademyFundingState = "pending_funding" | "escrow_funded" | "released" | "refunded";

/**
 * Phase 6 Integration Contract:
 * Emitted inside the authoritative escrow transaction once buyer funds are locked in escrow.
 * Phase 6 will subscribe to this contract to idempotently create `academy_course_entitlements`.
 */
export interface AcademyFundingConfirmedEvent {
  eventType: "academy.escrow.funding_confirmed";
  escrowOrderId: number;
  academyCourseOrderId: number;
  courseId: number;
  approvedVersionId: number;
  buyerId: number;
  instructorId: number;
  amount: number;
  fundingState: "escrow_funded";
  idempotencyKey: string;
}

export function isAcademyPurchasingEnabled(): boolean {
  if (process.env.ACADEMY_PURCHASING_ENABLED === "true") return true;
  if (process.env.ACADEMY_PURCHASING_ENABLED === "false") return false;
  return process.env.NODE_ENV !== "production";
}

function mapAcademyOrderRow(row: RowDataPacket) {
  return {
    id: Number(row.id),
    escrowOrderId: Number(row.escrow_order_id),
    courseId: Number(row.course_id),
    approvedVersionId: Number(row.approved_version_id),
    buyerId: Number(row.buyer_id),
    instructorId: Number(row.instructor_id),
    price: Number(row.price),
    courseTitle: String(row.course_title_snapshot || ""),
    courseSlug: String(row.course_slug_snapshot || ""),
    fundingState: String(row.funding_state) as AcademyFundingState,
    escrowStatus: row.escrow_status ? String(row.escrow_status) : "processing",
    entitlementSyncState: String(row.entitlement_sync_state || "pending_phase6"),
    entitlementActive: row.entitlement_status
      ? row.entitlement_status === "active"
      : row.entitlement_sync_state === "granted",
    instructorName: row.instructor_first_name
      ? `${String(row.instructor_first_name)} ${String(row.instructor_last_name || "")}`.trim()
      : undefined,
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

/**
 * Idempotent Phase 6 integration hook invoked inside the DB transaction when escrow funding is confirmed.
 * Records the funding-confirmed audit event, enqueues the durable outbox event, and grants entitlement.
 */
export async function emitAcademyFundingConfirmedHook(
  conn: PoolConnection,
  event: AcademyFundingConfirmedEvent
): Promise<void> {
  const [existing] = await conn.query<RowDataPacket[]>(
    `SELECT id FROM academy_audit_logs
     WHERE action = 'course_escrow_funding_confirmed'
       AND target_type = 'academy_course_order'
       AND target_id = ?
     LIMIT 1`,
    [event.academyCourseOrderId]
  );
  if (existing.length === 0) {
    await conn.query(
      `INSERT INTO academy_audit_logs (
        actor_id, actor_role, action, target_type, target_id, target_user_id, note, metadata_json
      ) VALUES (?, 'user', 'course_escrow_funding_confirmed', 'academy_course_order', ?, ?, ?, ?)`,
      [
        event.buyerId,
        event.academyCourseOrderId,
        event.buyerId,
        `Escrow order #${event.escrowOrderId} funded (${event.amount} ETB); creating entitlement.`,
        JSON.stringify(event),
      ]
    );
  }

  const outboxId = await enqueueAcademyOutboxEvent(conn, {
    eventKey: event.idempotencyKey || `escrow_funded_${event.escrowOrderId}`,
    eventType: "funding_confirmed",
    academyCourseOrderId: event.academyCourseOrderId,
    escrowOrderId: event.escrowOrderId,
    payload: event as unknown as Record<string, unknown>,
  });
  if (outboxId) {
    await processOutboxEventInTx(conn, outboxId);
  }
}

/**
 * Keeps `academy_course_orders.funding_state` synchronized when an `academy-course` escrow order
 * is released (`approve` / `close`) or cancelled/refunded (`cancel`) in `escrow.routes.ts`.
 * On confirmed refund, enqueues & processes `refund_confirmed` to revoke active entitlement.
 */
export async function syncAcademyOrderEscrowState(
  conn: PoolConnection,
  escrowOrderId: number,
  nextFundingState: "released" | "refunded"
): Promise<void> {
  const [rows] = await conn.query<RowDataPacket[]>(
    `SELECT id, buyer_id, course_id, funding_state, entitlement_sync_state
     FROM academy_course_orders
     WHERE escrow_order_id = ?
     LIMIT 1
     FOR UPDATE`,
    [escrowOrderId]
  );
  if (rows.length === 0) return;

  const order = rows[0];
  if (order.funding_state === nextFundingState) return;

  const nextSyncState =
    nextFundingState === "refunded" ? "revoked" : String(order.entitlement_sync_state || "granted");
  await conn.query(
    `UPDATE academy_course_orders
     SET funding_state = ?, entitlement_sync_state = ?
     WHERE id = ?`,
    [nextFundingState, nextSyncState, order.id]
  );

  if (nextFundingState === "refunded") {
    const outboxId = await enqueueAcademyOutboxEvent(conn, {
      eventKey: `escrow_refunded_${escrowOrderId}`,
      eventType: "refund_confirmed",
      academyCourseOrderId: Number(order.id),
      escrowOrderId,
      payload: {
        escrowOrderId,
        academyCourseOrderId: Number(order.id),
        buyerId: Number(order.buyer_id),
        courseId: Number(order.course_id),
      },
    });
    if (outboxId) {
      await processOutboxEventInTx(conn, outboxId);
    }
  }
}

export async function purchaseAcademyCourse(params: {
  courseId: number;
  buyerId: number;
  buyerEmail?: string;
  idempotencyKey?: string;
}) {
  if (!isAcademyPurchasingEnabled()) {
    throw new AcademyServiceError(
      503,
      "Academy course purchasing is temporarily disabled pending Phase 6 entitlement activation."
    );
  }

  const normalizedIdempotencyKey =
    typeof params.idempotencyKey === "string" && params.idempotencyKey.trim()
      ? params.idempotencyKey.trim().slice(0, 120)
      : null;

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    // 1. Idempotency check if client provided a key
    if (normalizedIdempotencyKey) {
      const [idemRows] = await conn.query<RowDataPacket[]>(
        `SELECT aco.*, eo.status AS escrow_status
         FROM academy_course_orders aco
         JOIN escrow_orders eo ON aco.escrow_order_id = eo.id
         WHERE aco.buyer_id = ? AND aco.idempotency_key = ?
         LIMIT 1
         FOR UPDATE`,
        [params.buyerId, normalizedIdempotencyKey]
      );
      if (idemRows.length > 0) {
        await conn.commit();
        return {
          alreadyExisted: true,
          escrowOrderId: Number(idemRows[0].escrow_order_id),
          purchase: mapAcademyOrderRow(idemRows[0]),
        };
      }
    }

    // 2. Lock authoritative course row
    const [courseRows] = await conn.query<RowDataPacket[]>(
      `SELECT id, instructor_id, title, slug, status, approved_version_id
       FROM academy_courses
       WHERE id = ?
       LIMIT 1
       FOR UPDATE`,
      [params.courseId]
    );
    if (courseRows.length === 0) {
      await conn.rollback();
      throw new AcademyServiceError(404, "Course not found.");
    }
    const course = courseRows[0];

    if (course.status !== "active" || !course.approved_version_id) {
      await conn.rollback();
      throw new AcademyServiceError(
        400,
        `This course is not currently available for purchase (Status: ${String(course.status)}).`
      );
    }

    const instructorId = Number(course.instructor_id);
    if (instructorId === params.buyerId) {
      await conn.rollback();
      throw new AcademyServiceError(400, "Instructors cannot purchase their own course.");
    }

    // 3. Load immutable approved version for authoritative price & snapshot
    const [verRows] = await conn.query<RowDataPacket[]>(
      `SELECT id, title, price, moderation_status
       FROM academy_course_versions
       WHERE id = ? AND course_id = ?
       LIMIT 1`,
      [course.approved_version_id, params.courseId]
    );
    if (verRows.length === 0 || verRows[0].moderation_status !== "approved") {
      await conn.rollback();
      throw new AcademyServiceError(400, "Course does not have a valid approved version.");
    }
    const version = verRows[0];
    const verifiedPrice = Number(version.price);
    if (!Number.isFinite(verifiedPrice) || verifiedPrice <= 0) {
      await conn.rollback();
      throw new AcademyServiceError(400, "Invalid approved course price in database.");
    }

    // 4. Prevent duplicate active or completed purchase
    const [existingOrders] = await conn.query<RowDataPacket[]>(
      `SELECT id, escrow_order_id, funding_state
       FROM academy_course_orders
       WHERE buyer_id = ? AND course_id = ? AND funding_state IN ('pending_funding', 'escrow_funded', 'released')
       LIMIT 1
       FOR UPDATE`,
      [params.buyerId, params.courseId]
    );
    if (existingOrders.length > 0) {
      await conn.rollback();
      throw new AcademyServiceError(
        409,
        "You have already purchased or have an active escrow order for this course."
      );
    }

    // 5. Atomic wallet debit -> locked_balance
    const [balanceUpdate] = await conn.query<ResultSetHeader>(
      "UPDATE users SET balance = balance - ?, locked_balance = locked_balance + ? WHERE id = ? AND balance >= ?",
      [verifiedPrice, verifiedPrice, params.buyerId, verifiedPrice]
    );
    if (balanceUpdate.affectedRows === 0) {
      await conn.rollback();
      const [uRows] = await conn.query<RowDataPacket[]>("SELECT balance FROM users WHERE id = ?", [
        params.buyerId,
      ]);
      const curBal = uRows.length > 0 ? Number(uRows[0].balance) : 0;
      throw new AcademyServiceError(
        400,
        `Insufficient wallet balance. Available: ${curBal} ETB, Course Price: ${verifiedPrice} ETB. Please deposit funds first.`
      );
    }

    // 6. Lookup buyer/instructor display names
    const [instructorRows] = await conn.query<RowDataPacket[]>(
      "SELECT first_name, last_name FROM users WHERE id = ? LIMIT 1",
      [instructorId]
    );
    const instructorName =
      instructorRows.length > 0
        ? `${String(instructorRows[0].first_name || "")} ${String(
            instructorRows[0].last_name || ""
          )}`.trim() || `Instructor #${instructorId}`
        : `Instructor #${instructorId}`;
    const buyerName = params.buyerEmail ? params.buyerEmail.split("@")[0] : `User #${params.buyerId}`;

    // 7. Create existing escrow_orders record
    const [escrowRes] = await conn.query<ResultSetHeader>(
      `INSERT INTO escrow_orders (
        channel_id, channel_name, platform, listing_type,
        buyer_id, buyer_name, seller_id, seller_name, amount, status
      ) VALUES (?, ?, 'ACADEMY', 'academy-course', ?, ?, ?, ?, ?, 'processing')`,
      [
        params.courseId,
        String(version.title),
        params.buyerId,
        buyerName,
        instructorId,
        instructorName,
        verifiedPrice,
      ]
    );
    const escrowOrderId = escrowRes.insertId;

    // 8. Create academy_course_orders snapshot & bridge record
    const [acoRes] = await conn.query<ResultSetHeader>(
      `INSERT INTO academy_course_orders (
        escrow_order_id, course_id, approved_version_id, buyer_id, instructor_id,
        price, course_title_snapshot, course_slug_snapshot,
        funding_state, entitlement_sync_state, idempotency_key
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'escrow_funded', 'pending_phase6', ?)`,
      [
        escrowOrderId,
        params.courseId,
        Number(version.id),
        params.buyerId,
        instructorId,
        verifiedPrice,
        String(version.title),
        String(course.slug),
        normalizedIdempotencyKey,
      ]
    );
    const academyCourseOrderId = acoRes.insertId;

    // 9. Post initial escrow message
    await conn.query(
      `INSERT INTO escrow_messages (order_id, sender_id, sender_name, sender_role, message)
       VALUES (?, 0, 'Hulu Escrow Bot', 'admin', ?)`,
      [
        escrowOrderId,
        `Welcome to Hulu Market Academy Escrow! Buyer payment of ${verifiedPrice} ETB for "${String(
          version.title
        )}" is safely held in escrow under existing settlement rules.`,
      ]
    );

    // 10. Notify buyer & instructor
    await createNotification({
      userId: instructorId,
      type: "escrow",
      title: "New Academy Course Purchase",
      message: `A student purchased your course "${String(
        version.title
      )}" for ${verifiedPrice} ETB (Order #${escrowOrderId}). Funds are held in escrow.`,
      actionUrl: `/inbox?orderId=${escrowOrderId}`,
      actionLabel: "View Order",
      orderId: escrowOrderId,
      eventKey: `academy_order_seller_${escrowOrderId}`,
      conn,
    });

    await createNotification({
      userId: params.buyerId,
      type: "escrow",
      title: "Academy Course Order Funded",
      message: `Your purchase of "${String(
        version.title
      )}" for ${verifiedPrice} ETB (Order #${escrowOrderId}) is funded in escrow.`,
      actionUrl: `/inbox?orderId=${escrowOrderId}`,
      actionLabel: "View Order",
      orderId: escrowOrderId,
      eventKey: `academy_order_buyer_${escrowOrderId}`,
      conn,
    });

    // 11. Emit Phase 6 integration contract event (idempotent, no fake entitlement created)
    await emitAcademyFundingConfirmedHook(conn, {
      eventType: "academy.escrow.funding_confirmed",
      escrowOrderId,
      academyCourseOrderId,
      courseId: params.courseId,
      approvedVersionId: Number(version.id),
      buyerId: params.buyerId,
      instructorId,
      amount: verifiedPrice,
      fundingState: "escrow_funded",
      idempotencyKey: `escrow_funded_${escrowOrderId}`,
    });

    const [createdRows] = await conn.query<RowDataPacket[]>(
      `SELECT aco.*, eo.status AS escrow_status
       FROM academy_course_orders aco
       JOIN escrow_orders eo ON aco.escrow_order_id = eo.id
       WHERE aco.id = ?
       LIMIT 1`,
      [academyCourseOrderId]
    );

    await conn.commit();

    return {
      alreadyExisted: false,
      escrowOrderId,
      purchase: mapAcademyOrderRow(createdRows[0]),
    };
  } catch (err: unknown) {
    try {
      await conn.rollback();
    } catch {}
    const mysqlErr = err as { code?: string; message?: string };
    if (mysqlErr?.code === "ER_DUP_ENTRY") {
      if (mysqlErr.message?.includes("uq_aco_active_purchase")) {
        throw new AcademyServiceError(
          409,
          "You already have an active or completed purchase for this course."
        );
      }
      if (mysqlErr.message?.includes("uq_aco_idempotency")) {
        throw new AcademyServiceError(409, "Duplicate purchase request detected.");
      }
    }
    throw err;
  } finally {
    conn.release();
  }
}

export async function listBuyerAcademyPurchases(buyerId: number) {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT
       aco.*,
       eo.status AS escrow_status,
       u.first_name AS instructor_first_name,
       u.last_name AS instructor_last_name
     FROM academy_course_orders aco
     JOIN escrow_orders eo ON aco.escrow_order_id = eo.id
     JOIN users u ON aco.instructor_id = u.id
     WHERE aco.buyer_id = ?
     ORDER BY aco.created_at DESC, aco.id DESC`,
    [buyerId]
  );
  return rows.map(mapAcademyOrderRow);
}

export async function getBuyerCoursePurchaseStatus(courseId: number, buyerId: number) {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT aco.*, eo.status AS escrow_status, ace.status AS entitlement_status
     FROM academy_course_orders aco
     JOIN escrow_orders eo ON aco.escrow_order_id = eo.id
     LEFT JOIN academy_course_entitlements ace ON ace.academy_course_order_id = aco.id
     WHERE aco.course_id = ?
       AND aco.buyer_id = ?
       AND aco.funding_state IN ('pending_funding', 'escrow_funded', 'released')
     ORDER BY aco.id DESC
     LIMIT 1`,
    [courseId, buyerId]
  );
  if (rows.length === 0) {
    return {
      purchased: false,
      inProgress: false,
      fundingState: null,
      escrowStatus: null,
      escrowOrderId: null,
      entitlementActive: false,
    };
  }
  const r = rows[0];
  return {
    purchased: r.funding_state === "escrow_funded" || r.funding_state === "released",
    inProgress: r.funding_state === "pending_funding",
    fundingState: String(r.funding_state) as AcademyFundingState,
    escrowStatus: String(r.escrow_status),
    escrowOrderId: Number(r.escrow_order_id),
    entitlementActive: r.entitlement_status === "active",
  };
}
