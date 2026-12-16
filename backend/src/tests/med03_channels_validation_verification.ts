import http from "http";
import crypto from "crypto";
import jwt from "jsonwebtoken";
import type { ResultSetHeader } from "mysql2/promise";
import { createApp } from "../app.js";
import { initDatabase, pool } from "../config/db.js";
import { getJwtSecret } from "../middleware/auth.js";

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

async function run() {
  await initDatabase();
  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  const port = (server.address() as { port: number }).port;
  const baseUrl = `http://127.0.0.1:${port}`;

  const createdUserIds: number[] = [];
  const createdChannelIds: number[] = [];

  try {
    const suffix = crypto.randomBytes(4).toString("hex");
    const email = `med03_seller_${suffix}@test.local`;
    const [uRes] = await pool.query<ResultSetHeader>(
      "INSERT INTO users (first_name, last_name, email, phone, password_hash, balance, role) VALUES ('Seller', 'Test', ?, '0911999888', 'hash', 0, 'user')",
      [email]
    );
    const sellerId = uRes.insertId;
    createdUserIds.push(sellerId);
    const token = jwt.sign({ userId: sellerId, email, role: "user" }, getJwtSecret(), { expiresIn: "1h" });

    // 1. Reject invalid/negative/zero/NaN prices on POST /api/channels
    for (const badPrice of [0, -100, "not-a-number", null]) {
      const res = await fetch(`${baseUrl}/api/channels`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          name: `Channel ${suffix}`,
          platform: "Telegram",
          price: badPrice,
          agreed_declaration: true,
        }),
      });
      assert(res.status === 400, `POST /api/channels rejects invalid price (${String(badPrice)}) with 400`);
    }

    // 2. Accept valid positive price on POST /api/channels
    const okRes = await fetch(`${baseUrl}/api/channels`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        name: `Valid Channel ${suffix}`,
        platform: "Telegram",
        price: 250,
        agreed_declaration: true,
      }),
    });
    const okJson = (await okRes.json()) as { success: boolean; channelId: number };
    assert(okRes.status === 201 && okJson.success, "POST /api/channels accepts valid positive price (201)");
    createdChannelIds.push(okJson.channelId);

    // 3. Reject resubmission while listing is 'pending' or 'active'
    const pendingResub = await fetch(`${baseUrl}/api/channels/${okJson.channelId}/resubmit`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ price: 300 }),
    });
    assert(pendingResub.status === 400, "PATCH /resubmit rejects 'pending' listing (400)");

    await pool.query("UPDATE channels SET status = 'active' WHERE id = ?", [okJson.channelId]);
    const activeResub = await fetch(`${baseUrl}/api/channels/${okJson.channelId}/resubmit`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ price: 300 }),
    });
    assert(activeResub.status === 400, "PATCH /resubmit rejects 'active' listing (400)");

    // 4. Mark listing 'rejected', reject negative/zero price on resubmit, then accept valid resubmit
    await pool.query("UPDATE channels SET status = 'rejected' WHERE id = ?", [okJson.channelId]);
    const negResub = await fetch(`${baseUrl}/api/channels/${okJson.channelId}/resubmit`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ price: -50 }),
    });
    assert(negResub.status === 400, "PATCH /resubmit rejects negative price on rejected listing (400)");

    const validResub = await fetch(`${baseUrl}/api/channels/${okJson.channelId}/resubmit`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ price: 350 }),
    });
    assert(validResub.status === 200, "PATCH /resubmit accepts valid positive price on rejected listing (200)");

    // 5. Digital product owner-only cover image editing
    const [otherRes] = await pool.query<ResultSetHeader>(
      "INSERT INTO users (first_name, last_name, email, phone, password_hash, balance, role) VALUES ('Other', 'User', ?, '0911999889', 'hash', 0, 'user')",
      [`med03_other_${suffix}@test.local`]
    );
    const otherId = otherRes.insertId;
    createdUserIds.push(otherId);
    const otherToken = jwt.sign({ userId: otherId, email: `med03_other_${suffix}@test.local`, role: "user" }, getJwtSecret(), { expiresIn: "1h" });

    const [digRes] = await pool.query<ResultSetHeader>(
      `INSERT INTO channels (seller_id, name, platform, category, listing_type, subcategory, file_format, price, status)
       VALUES (?, ?, 'Digital', 'Ebooks & Digital Products', 'ebooks-digital', 'Ebooks', 'PDF', 100, 'active')`,
      [sellerId, `Digital Cover Test ${suffix}`]
    );
    const digId = digRes.insertId;
    createdChannelIds.push(digId);

    const coverOther = await fetch(`${baseUrl}/api/channels/${digId}/cover`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${otherToken}` },
      body: JSON.stringify({ screenshot_url: "/uploads/public/upload-abc.png" }),
    });
    assert(coverOther.status === 403, "PATCH /:id/cover denies non-owner user (403)");

    const coverSocial = await fetch(`${baseUrl}/api/channels/${okJson.channelId}/cover`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ screenshot_url: "/uploads/public/upload-abc.png" }),
    });
    assert(coverSocial.status === 400, "PATCH /:id/cover rejects non-digital social-media listing (400)");

    const coverPrivate = await fetch(`${baseUrl}/api/channels/${digId}/cover`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ screenshot_url: "/uploads/private/secret.png" }),
    });
    assert(coverPrivate.status === 400, "PATCH /:id/cover rejects private upload URL (400)");

    const coverOwner = await fetch(`${baseUrl}/api/channels/${digId}/cover`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ screenshot_url: "/uploads/public/upload-newcover123.png" }),
    });
    assert(coverOwner.status === 200, "PATCH /:id/cover updates cover image for digital product owner (200)");
  } finally {
    if (createdChannelIds.length) {
      await pool.query("DELETE FROM notifications WHERE user_id IN (?)", [createdUserIds]);
      await pool.query("DELETE FROM channels WHERE id IN (?)", [createdChannelIds]);
    }
    if (createdUserIds.length) {
      await pool.query("DELETE FROM users WHERE id IN (?)", [createdUserIds]);
    }
    server.close();
    await pool.end();
  }

  console.log(`\n=== MED-03 VERIFICATION RESULTS: ${passed} passed, ${failed} failed ===`);
  if (failed > 0) process.exit(1);
}

run().catch((err) => {
  console.error("[MED-03 Test Fatal Error]:", err);
  process.exit(1);
});
