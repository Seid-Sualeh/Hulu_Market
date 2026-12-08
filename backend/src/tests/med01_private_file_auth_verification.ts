import http from "http";
import fs from "fs";
import path from "path";
import crypto from "crypto";
import zlib from "zlib";
import jwt from "jsonwebtoken";
import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { createApp } from "../app.js";
import { initDatabase, pool } from "../config/db.js";
import { getJwtSecret } from "../middleware/auth.js";
import { getStorageAdapter } from "../shared/storage/storage.service.js";

let passed = 0;
let failed = 0;

function assert(cond: boolean, msg: string) {
  if (cond) {
    console.log(`[PASS] ${msg}`);
    passed++;
  } else {
    console.error(`[FAIL] ${msg}`);
    failed++;
  }
}

function makeTinyPng(): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(1, 0);
  ihdr.writeUInt32BE(1, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const raw = Buffer.from([0, 255, 0, 0]);
  const idat = zlib.deflateSync(raw);

  function chunk(type: string, data: Buffer): Buffer {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const t = Buffer.from(type, "ascii");
    const crcBuf = Buffer.concat([t, data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(zlib.crc32(crcBuf) >>> 0, 0);
    return Buffer.concat([len, t, data, crc]);
  }

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", idat),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function makeToken(userId: number, email: string, role: "user" | "admin"): string {
  return jwt.sign({ userId, email, role }, getJwtSecret(), { expiresIn: "1h" });
}

async function run() {
  await initDatabase();
  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  const port = (server.address() as { port: number }).port;
  const baseUrl = `http://127.0.0.1:${port}`;

  const createdUserIds: number[] = [];
  const createdChannelIds: number[] = [];
  const createdOrderIds: number[] = [];
  const createdTxIds: number[] = [];
  const createdFilesOnDisk: string[] = [];
  const createdStorageKeys: string[] = [];

  try {
    const suffix = crypto.randomBytes(4).toString("hex");
    const [u1] = await pool.query<ResultSetHeader>(
      "INSERT INTO users (first_name, last_name, email, phone, password_hash, balance, role) VALUES (?, ?, ?, ?, 'hash', 500, 'user')",
      ["Buyer", "One", `med01_b1_${suffix}@test.local`, "0911000001"]
    );
    const [u2] = await pool.query<ResultSetHeader>(
      "INSERT INTO users (first_name, last_name, email, phone, password_hash, balance, role) VALUES (?, ?, ?, ?, 'hash', 500, 'user')",
      ["Buyer", "Two", `med01_b2_${suffix}@test.local`, "0911000002"]
    );
    const [u3] = await pool.query<ResultSetHeader>(
      "INSERT INTO users (first_name, last_name, email, phone, password_hash, balance, role) VALUES (?, ?, ?, ?, 'hash', 500, 'user')",
      ["Seller", "One", `med01_s1_${suffix}@test.local`, "0911000003"]
    );
    const [uAdm] = await pool.query<ResultSetHeader>(
      "INSERT INTO users (first_name, last_name, email, phone, password_hash, balance, role) VALUES (?, ?, ?, ?, 'hash', 0, 'admin')",
      ["Admin", "Test", `med01_adm_${suffix}@test.local`, "0911000004"]
    );

    const buyer1Id = u1.insertId;
    const buyer2Id = u2.insertId;
    const seller1Id = u3.insertId;
    const adminId = uAdm.insertId;
    createdUserIds.push(buyer1Id, buyer2Id, seller1Id, adminId);

    const tokenB1 = makeToken(buyer1Id, `med01_b1_${suffix}@test.local`, "user");
    const tokenB2 = makeToken(buyer2Id, `med01_b2_${suffix}@test.local`, "user");
    const tokenS1 = makeToken(seller1Id, `med01_s1_${suffix}@test.local`, "user");
    const tokenAdmin = makeToken(adminId, `med01_adm_${suffix}@test.local`, "admin");

    // 1. Upload private deposit receipt as Buyer 1
    const pngBuf = makeTinyPng();
    const form1 = new FormData();
    form1.append("file", new Blob([new Uint8Array(pngBuf)], { type: "image/png" }), "receipt.png");
    const upRes = await fetch(`${baseUrl}/api/upload?visibility=private`, {
      method: "POST",
      headers: { Authorization: `Bearer ${tokenB1}` },
      body: form1,
    });
    const upJson = (await upRes.json()) as { success: boolean; url: string; filename: string; isPrivate: boolean };
    assert(upRes.status === 201 && upJson.success && upJson.isPrivate, "Private upload via POST /api/upload succeeds (201)");
    createdFilesOnDisk.push(path.join(path.resolve("uploads/private"), upJson.filename));

    // Before linking to DB, even another user cannot read unlinked private file
    const unlinkedRes = await fetch(`${baseUrl}${upJson.url}`, {
      headers: { Authorization: `Bearer ${tokenB2}` },
    });
    assert(unlinkedRes.status === 403, "Unlinked private file on disk denies non-admin user (403)");

    // Link receipt to Buyer 1 deposit
    const depRes = await fetch(`${baseUrl}/api/transactions/deposit`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${tokenB1}` },
      body: JSON.stringify({
        amount: 100,
        paymentMethod: "Telebirr",
        accountNumber: "0911000001",
        screenshotUrl: upJson.url,
      }),
    });
    const depJson = (await depRes.json()) as { success: boolean; transactionId: number };
    assert(depRes.status === 201 && depJson.success, "Buyer 1 links own private receipt to deposit (201)");
    createdTxIds.push(depJson.transactionId);

    // Attachment hijacking: Buyer 2 tries to attach Buyer 1's receipt to Buyer 2's deposit
    const hijackTxRes = await fetch(`${baseUrl}/api/transactions/deposit`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${tokenB2}` },
      body: JSON.stringify({
        amount: 100,
        paymentMethod: "Telebirr",
        accountNumber: "0911000002",
        screenshotUrl: upJson.url,
      }),
    });
    assert(hijackTxRes.status === 403, "Cross-user attachment hijacking on deposit is rejected (403)");

    // Access checks for deposit receipt
    const anonReceipt = await fetch(`${baseUrl}${upJson.url}`);
    assert(anonReceipt.status === 401, "Anonymous access to deposit receipt returns 401");

    const ownerReceiptHeader = await fetch(`${baseUrl}${upJson.url}`, {
      headers: { Authorization: `Bearer ${tokenB1}` },
    });
    assert(ownerReceiptHeader.status === 200, "Deposit owner (Buyer 1) accesses receipt via Bearer header (200)");

    const ownerReceiptQuery = await fetch(`${baseUrl}${upJson.url}?token=${encodeURIComponent(tokenB1)}`);
    assert(ownerReceiptQuery.status === 200, "Deposit owner (Buyer 1) accesses receipt via ?token= (200)");

    const otherReceipt = await fetch(`${baseUrl}${upJson.url}`, {
      headers: { Authorization: `Bearer ${tokenB2}` },
    });
    assert(otherReceipt.status === 403, "Unauthorized user (Buyer 2) blocked from Buyer 1 receipt (403)");

    const adminReceipt = await fetch(`${baseUrl}${upJson.url}`, {
      headers: { Authorization: `Bearer ${tokenAdmin}` },
    });
    assert(adminReceipt.status === 200, "Admin accesses deposit receipt (200)");

    // 2. Create digital product listing + escrow order (Buyer 1 & Seller 1) + escrow chat attachment
    const [chRes] = await pool.query<ResultSetHeader>(
      `INSERT INTO channels (seller_id, name, platform, category, listing_type, subcategory, file_format, price, status)
       VALUES (?, ?, 'Digital', 'Ebooks & Digital Products', 'ebooks-digital', 'Ebooks', 'PDF', 50, 'active')`,
      [seller1Id, `MED01 Ebook ${suffix}`]
    );
    const channelId = chRes.insertId;
    createdChannelIds.push(channelId);

    const [ordRes] = await pool.query<ResultSetHeader>(
      `INSERT INTO escrow_orders (channel_id, channel_name, platform, listing_type, buyer_id, buyer_name, seller_id, seller_name, amount, status)
       VALUES (?, ?, 'Digital', 'ebooks-digital', ?, 'Buyer One', ?, 'Seller One', 50, 'processing')`,
      [channelId, `MED01 Ebook ${suffix}`, buyer1Id, seller1Id]
    );
    const orderId = ordRes.insertId;
    createdOrderIds.push(orderId);

    // Upload private chat attachment as Seller 1
    const form2 = new FormData();
    form2.append("file", new Blob([new Uint8Array(pngBuf)], { type: "image/png" }), "proof.png");
    const upChatRes = await fetch(`${baseUrl}/api/upload?type=escrow`, {
      method: "POST",
      headers: { Authorization: `Bearer ${tokenS1}` },
      body: form2,
    });
    const upChatJson = (await upChatRes.json()) as { url: string; filename: string };
    createdFilesOnDisk.push(path.join(path.resolve("uploads/private"), upChatJson.filename));

    const msgRes = await fetch(`${baseUrl}/api/escrow/orders/${orderId}/messages`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${tokenS1}` },
      body: JSON.stringify({
        message: "Here is transfer proof",
        messageType: "image",
        attachmentUrl: upChatJson.url,
      }),
    });
    assert(msgRes.status === 201, "Seller 1 posts private attachment to escrow order chat (201)");

    // Buyer 1 (participant), Seller 1 (participant), Admin -> 200; Buyer 2 (non-participant) -> 403
    const b1ChatFile = await fetch(`${baseUrl}${upChatJson.url}`, { headers: { Authorization: `Bearer ${tokenB1}` } });
    const s1ChatFile = await fetch(`${baseUrl}${upChatJson.url}`, { headers: { Authorization: `Bearer ${tokenS1}` } });
    const admChatFile = await fetch(`${baseUrl}${upChatJson.url}`, { headers: { Authorization: `Bearer ${tokenAdmin}` } });
    const b2ChatFile = await fetch(`${baseUrl}${upChatJson.url}`, { headers: { Authorization: `Bearer ${tokenB2}` } });
    assert(b1ChatFile.status === 200, "Order buyer accesses escrow chat attachment (200)");
    assert(s1ChatFile.status === 200, "Order seller accesses escrow chat attachment (200)");
    assert(admChatFile.status === 200, "Admin accesses escrow chat attachment (200)");
    assert(b2ChatFile.status === 403, "Cross-user (Buyer 2) blocked from escrow chat attachment (403)");

    // 3. Escrow digital delivery file authorization (buyer + admin download; cross-buyer & seller blocked; invalid ID & revoked)
    const storage = getStorageAdapter();
    const pdfBytes = Buffer.from("%PDF-1.4\n%MED01 test\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF");
    const putDeliv = await storage.putObject(pdfBytes, ".pdf");
    createdStorageKeys.push(putDeliv.storageKey);

    const [delivIns] = await pool.query<ResultSetHeader>(
      `INSERT INTO digital_order_deliveries (order_id, listing_id, seller_id, buyer_id, file_count, status)
       VALUES (?, ?, ?, ?, 1, 'delivered')`,
      [orderId, channelId, seller1Id, buyer1Id]
    );
    const deliveryId = delivIns.insertId;
    const [delivFileIns] = await pool.query<ResultSetHeader>(
      `INSERT INTO digital_order_delivery_files (delivery_id, order_id, listing_id, seller_id, original_filename, file_format, mime_type, file_size_bytes, storage_key, checksum_sha256)
       VALUES (?, ?, ?, ?, 'ebook.pdf', 'PDF', 'application/pdf', ?, ?, ?)`,
      [deliveryId, orderId, channelId, seller1Id, putDeliv.bytesWritten, putDeliv.storageKey, putDeliv.checksumSha256]
    );
    const delivFileId = delivFileIns.insertId;

    const dlBuyer1 = await fetch(`${baseUrl}/api/escrow/orders/${orderId}/deliveries/${delivFileId}/download`, {
      headers: { Authorization: `Bearer ${tokenB1}` },
    });
    const dlBuyer2 = await fetch(`${baseUrl}/api/escrow/orders/${orderId}/deliveries/${delivFileId}/download`, {
      headers: { Authorization: `Bearer ${tokenB2}` },
    });
    const dlSeller1 = await fetch(`${baseUrl}/api/escrow/orders/${orderId}/deliveries/${delivFileId}/download`, {
      headers: { Authorization: `Bearer ${tokenS1}` },
    });
    const dlAdmin = await fetch(`${baseUrl}/api/escrow/orders/${orderId}/deliveries/${delivFileId}/download`, {
      headers: { Authorization: `Bearer ${tokenAdmin}` },
    });
    const dlInvalidId = await fetch(`${baseUrl}/api/escrow/orders/${orderId}/deliveries/99999999/download`, {
      headers: { Authorization: `Bearer ${tokenB1}` },
    });
    assert(dlBuyer1.status === 200, "Authorized buyer downloads delivered file (200)");
    assert(dlBuyer2.status === 403, "Cross-buyer blocked from downloading delivered file (403)");
    assert(dlSeller1.status === 403, "Seller blocked from buyer-only delivery download (403)");
    assert(dlAdmin.status === 200, "Admin downloads delivered file (200)");
    assert(dlInvalidId.status === 404, "Invalid delivery file ID returns 404");

    // Revoked delivery check
    await pool.query("UPDATE digital_order_deliveries SET status = 'revoked' WHERE id = ?", [deliveryId]);
    const dlRevoked = await fetch(`${baseUrl}/api/escrow/orders/${orderId}/deliveries/${delivFileId}/download`, {
      headers: { Authorization: `Bearer ${tokenB1}` },
    });
    assert(dlRevoked.status === 410, "Revoked delivery file returns 410 Gone");

    // 4. Path traversal & deleted private receipt check
    const travRes = await fetch(`${baseUrl}/uploads/private/..%2f..%2fpackage.json`, {
      headers: { Authorization: `Bearer ${tokenB1}` },
    });
    assert(travRes.status === 400 || travRes.status === 403 || travRes.status === 404, "Path traversal with valid token blocked");

    // Delete receipt from disk -> owner gets 404, non-owner still gets 403
    const receiptDiskPath = path.join(path.resolve("uploads/private"), upJson.filename);
    if (fs.existsSync(receiptDiskPath)) fs.unlinkSync(receiptDiskPath);
    const deletedOwnerRes = await fetch(`${baseUrl}${upJson.url}`, { headers: { Authorization: `Bearer ${tokenB1}` } });
    const deletedOtherRes = await fetch(`${baseUrl}${upJson.url}`, { headers: { Authorization: `Bearer ${tokenB2}` } });
    assert(deletedOwnerRes.status === 404, "Deleted private receipt returns 404 to owner");
    assert(deletedOtherRes.status === 403, "Deleted private receipt still returns 403 to unauthorized user");
  } finally {
    // Cleanup DB and disk
    for (const f of createdFilesOnDisk) {
      if (fs.existsSync(f)) {
        try { fs.unlinkSync(f); } catch {}
      }
    }
    const storage = getStorageAdapter();
    for (const k of createdStorageKeys) {
      try { await storage.deleteObject(k); } catch {}
    }
    if (createdOrderIds.length) {
      await pool.query("DELETE FROM digital_order_file_downloads WHERE order_id IN (?)", [createdOrderIds]);
      await pool.query("DELETE FROM digital_order_delivery_files WHERE order_id IN (?)", [createdOrderIds]);
      await pool.query("DELETE FROM digital_order_deliveries WHERE order_id IN (?)", [createdOrderIds]);
      await pool.query("DELETE FROM escrow_order_reads WHERE order_id IN (?)", [createdOrderIds]);
      await pool.query("DELETE FROM escrow_messages WHERE order_id IN (?)", [createdOrderIds]);
      await pool.query("DELETE FROM escrow_orders WHERE id IN (?)", [createdOrderIds]);
    }
    if (createdTxIds.length) {
      await pool.query("DELETE FROM transactions WHERE id IN (?)", [createdTxIds]);
    }
    if (createdChannelIds.length) {
      await pool.query("DELETE FROM channels WHERE id IN (?)", [createdChannelIds]);
    }
    if (createdUserIds.length) {
      await pool.query("DELETE FROM users WHERE id IN (?)", [createdUserIds]);
    }
    server.close();
    await pool.end();
  }

  console.log(`\n=== MED-01 VERIFICATION RESULTS: ${passed} passed, ${failed} failed ===`);
  if (failed > 0) process.exit(1);
}

run().catch((err) => {
  console.error("[MED-01 Test Fatal Error]:", err);
  process.exit(1);
});
