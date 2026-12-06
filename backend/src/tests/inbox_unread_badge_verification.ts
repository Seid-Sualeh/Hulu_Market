import http from "http";
import crypto from "crypto";
import jwt from "jsonwebtoken";
import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { createApp } from "../app.js";
import { initDatabase, pool } from "../config/db.js";
import { getJwtSecret } from "../middleware/auth.js";

async function runInboxUnreadBadgeVerification() {
  console.log("=== HULU MARKET INBOX UNREAD BADGE VERIFICATION ===");
  let passed = 0;
  let failed = 0;

  function assert(condition: boolean, name: string, detail?: string) {
    if (condition) {
      console.log(`[PASS] ${name}`);
      passed++;
    } else {
      console.error(`[FAIL] ${name}${detail ? ` -> ${detail}` : ""}`);
      failed++;
    }
  }

  const dbReady = await initDatabase();
  if (!dbReady) {
    console.error("[FAIL] MySQL database is required for inbox unread badge verification.");
    process.exit(1);
  }

  const app = createApp("http://localhost:3000");
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  const { port } = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${port}`;

  const createdUserIds: number[] = [];
  const createdOrderIds: number[] = [];

  try {
    const suffix = `${Date.now()}_${crypto.randomBytes(4).toString("hex")}`;
    const jwtSecret = getJwtSecret();

    const insertTestUser = async (tag: string, role: "user" | "admin" = "user") => {
      const email = `inbox_${tag}_${suffix}@test.local`;
      const [res] = await pool.query<ResultSetHeader>(
        `INSERT INTO users (first_name, last_name, email, phone, password_hash, balance, locked_balance, role)
         VALUES (?, ?, ?, '+251911000000', 'test_hash', 1000, 0, ?)`,
        [tag, "Tester", email, role]
      );
      const id = res.insertId;
      createdUserIds.push(id);
      const token = jwt.sign({ userId: id, id, email, role }, jwtSecret, { expiresIn: "1h" });
      return { id, email, role, token };
    };

    const buyer = await insertTestUser("Buyer", "user");
    const seller = await insertTestUser("Seller", "user");
    const outsider = await insertTestUser("Outsider", "user");
    const admin = await insertTestUser("Admin", "admin");

    const getJson = async (path: string, tok?: string, method = "GET", body?: Record<string, unknown>) => {
      const headers: Record<string, string> = {};
      if (tok) headers.Authorization = `Bearer ${tok}`;
      if (body) headers["Content-Type"] = "application/json";
      const res = await fetch(`${baseUrl}${path}`, {
        method,
        headers,
        body: body ? JSON.stringify(body) : undefined,
      });
      const data = await res.json().catch(() => ({}));
      return { status: res.status, data };
    };

    // 1. Auth checks
    {
      const r1 = await getJson("/api/escrow/unread-count");
      const r2 = await getJson("/api/support/unread-count");
      const r3 = await getJson("/api/escrow/orders/1/mark-read", undefined, "POST");
      assert(r1.status === 401, "Test 1a: Unauthenticated GET /api/escrow/unread-count returns 401");
      assert(r2.status === 401, "Test 1b: Unauthenticated GET /api/support/unread-count returns 401");
      assert(r3.status === 401, "Test 1c: Unauthenticated POST /api/escrow/orders/:id/mark-read returns 401");
    }

    // Record baseline unread counts for admin (in case shared dev DB has prior test/dev messages)
    const adminBaselineEscrow = (await getJson("/api/escrow/unread-count", admin.token)).data.count as number;
    const adminBaselineSupport = (await getJson("/api/support/unread-count", admin.token)).data.count as number;

    // 2. Seed an open escrow order with an automated bot welcome message (sender_id = 0)
    const [orderRes] = await pool.query<ResultSetHeader>(
      `INSERT INTO escrow_orders (channel_name, platform, listing_type, buyer_id, buyer_name, seller_id, seller_name, amount, status, is_closed)
       VALUES ('Badge Test Channel', 'Telegram', 'social-media', ?, 'Buyer Tester', ?, 'Seller Tester', 500, 'processing', FALSE)`,
      [buyer.id, seller.id]
    );
    const orderId = orderRes.insertId;
    createdOrderIds.push(orderId);

    await pool.query(
      `INSERT INTO escrow_messages (order_id, sender_id, sender_name, sender_role, message)
       VALUES (?, 0, 'Hulu Escrow Bot', 'admin', 'Welcome to Escrow!')`,
      [orderId]
    );

    {
      const bCount = (await getJson("/api/escrow/unread-count", buyer.token)).data.count;
      const sCount = (await getJson("/api/escrow/unread-count", seller.token)).data.count;
      const aCount = (await getJson("/api/escrow/unread-count", admin.token)).data.count;
      assert(bCount === 0, "Test 2a: Buyer unread count is 0 with only bot welcome message", `got ${bCount}`);
      assert(sCount === 0, "Test 2b: Seller unread count is 0 with only bot welcome message", `got ${sCount}`);
      assert(aCount === adminBaselineEscrow, "Test 2c: Admin unread count does NOT increase by total processing orders", `got ${aCount} vs baseline ${adminBaselineEscrow}`);
    }

    // 3. Buyer sends 2 messages -> Seller gets 2, Admin +2, Buyer 0, Outsider 0
    {
      await getJson(`/api/escrow/orders/${orderId}/messages`, buyer.token, "POST", { message: "Hello seller 1" });
      await getJson(`/api/escrow/orders/${orderId}/messages`, buyer.token, "POST", { message: "Hello seller 2" });

      const bCount = (await getJson("/api/escrow/unread-count", buyer.token)).data.count;
      const sCount = (await getJson("/api/escrow/unread-count", seller.token)).data.count;
      const oCount = (await getJson("/api/escrow/unread-count", outsider.token)).data.count;
      const aCount = (await getJson("/api/escrow/unread-count", admin.token)).data.count;

      assert(bCount === 0, "Test 3a: Sender's own messages do not increase buyer unread count", `got ${bCount}`);
      assert(sCount === 2, "Test 3b: Seller sees exact 2 unread messages", `got ${sCount}`);
      assert(oCount === 0, "Test 3c: Unrelated user sees 0 unread messages (privacy preserved)", `got ${oCount}`);
      assert(aCount === adminBaselineEscrow + 2, "Test 3d: Admin sees +2 unread escrow messages", `got ${aCount}`);
    }

    // 4. Outsider cannot mark-read on someone else's order
    {
      const r = await getJson(`/api/escrow/orders/${orderId}/mark-read`, outsider.token, "POST");
      assert(r.status === 403, "Test 4: Outsider cannot call mark-read on non-participant order (403)");
    }

    // 5. Seller marks order read -> Seller drops to 0; Admin still sees +2; same-second new message increments Seller to 1
    {
      const markRes = await getJson(`/api/escrow/orders/${orderId}/mark-read`, seller.token, "POST");
      assert(markRes.status === 200 && markRes.data.success === true, "Test 5a: Seller mark-read succeeds");

      const sAfterMark = (await getJson("/api/escrow/unread-count", seller.token)).data.count;
      const aStillUnread = (await getJson("/api/escrow/unread-count", admin.token)).data.count;
      assert(sAfterMark === 0, "Test 5b: Seller unread count clears to 0 immediately", `got ${sAfterMark}`);
      assert(aStillUnread === adminBaselineEscrow + 2, "Test 5c: Admin unread count stays independent of seller read", `got ${aStillUnread}`);

      // Same-second new message from buyer
      await getJson(`/api/escrow/orders/${orderId}/messages`, buyer.token, "POST", { message: "Same-second follow-up" });
      const sAfterNew = (await getJson("/api/escrow/unread-count", seller.token)).data.count;
      assert(sAfterNew === 1, "Test 5d: Same-second new message accurately increments seller unread count to 1", `got ${sAfterNew}`);

      // Admin marks read -> admin drops back to baseline
      await getJson(`/api/escrow/orders/${orderId}/mark-read`, admin.token, "POST");
      const aAfterMark = (await getJson("/api/escrow/unread-count", admin.token)).data.count;
      assert(aAfterMark === adminBaselineEscrow, "Test 5e: Admin mark-read clears admin unread count back to baseline", `got ${aAfterMark}`);
    }

    // 6. Support messages unread count & read synchronization (user-specific & privacy isolated)
    {
      // Buyer sends 2 support messages -> Admin support unread increases by 2, Buyer support unread stays 0
      await getJson("/api/support/messages", buyer.token, "POST", { message: "Support question 1" });
      await getJson("/api/support/messages", buyer.token, "POST", { message: "Support question 2" });

      const bSupport0 = (await getJson("/api/support/unread-count", buyer.token)).data.count;
      const aSupport2 = (await getJson("/api/support/unread-count", admin.token)).data.count;
      assert(bSupport0 === 0, "Test 6a: Buyer support unread stays 0 after sending own messages", `got ${bSupport0}`);
      assert(aSupport2 === adminBaselineSupport + 2, "Test 6b: Admin support unread increases by 2", `got ${aSupport2}`);

      // Admin reads Buyer's support messages -> Admin support unread returns to baseline
      const adminReadRes = await getJson(`/api/support/messages?userId=${buyer.id}`, admin.token);
      assert(adminReadRes.status === 200 && adminReadRes.data.markedReadCount === 2, "Test 6c: Admin opening support thread reports markedReadCount=2");
      const aSupportAfter = (await getJson("/api/support/unread-count", admin.token)).data.count;
      assert(aSupportAfter === adminBaselineSupport, "Test 6d: Admin support unread returns to baseline", `got ${aSupportAfter}`);

      // Admin sends reply to Buyer -> Buyer sees 1, Outsider/Seller see 0
      await getJson("/api/support/messages", admin.token, "POST", { userId: buyer.id, message: "Hello Buyer, here to help!" });
      const bSupport1 = (await getJson("/api/support/unread-count", buyer.token)).data.count;
      const sSupport0 = (await getJson("/api/support/unread-count", seller.token)).data.count;
      assert(bSupport1 === 1, "Test 6e: Buyer sees 1 unread support reply from admin", `got ${bSupport1}`);
      assert(sSupport0 === 0, "Test 6f: Seller sees 0 unread support messages (privacy preserved)", `got ${sSupport0}`);

      // Buyer opens support chat -> markedReadCount=1 and Buyer unread drops to 0
      const userReadRes = await getJson("/api/support/messages", buyer.token);
      assert(userReadRes.status === 200 && userReadRes.data.markedReadCount === 1, "Test 6g: User opening support chat reports markedReadCount=1");
      const bSupportCleared = (await getJson("/api/support/unread-count", buyer.token)).data.count;
      assert(bSupportCleared === 0, "Test 6h: Buyer support unread drops to 0 after reading", `got ${bSupportCleared}`);
    }
  } finally {
    if (createdOrderIds.length > 0) {
      await pool.query("DELETE FROM escrow_order_reads WHERE order_id IN (?)", [createdOrderIds]).catch(() => {});
      await pool.query("DELETE FROM escrow_messages WHERE order_id IN (?)", [createdOrderIds]).catch(() => {});
      await pool.query("DELETE FROM escrow_orders WHERE id IN (?)", [createdOrderIds]).catch(() => {});
    }
    if (createdUserIds.length > 0) {
      await pool.query("DELETE FROM support_messages WHERE user_id IN (?) OR sender_id IN (?)", [createdUserIds, createdUserIds]).catch(() => {});
      await pool.query("DELETE FROM users WHERE id IN (?)", [createdUserIds]).catch(() => {});
    }
    server.close();
    await pool.end().catch(() => {});
  }

  console.log(`\nSummary: ${passed} passed, ${failed} failed.`);
  if (failed > 0) process.exit(1);
}

runInboxUnreadBadgeVerification().catch((err) => {
  console.error("Verification crashed:", err);
  process.exit(1);
});
