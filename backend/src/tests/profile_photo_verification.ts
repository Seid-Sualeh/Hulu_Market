import http from "http";
import crypto from "crypto";
import zlib from "zlib";
import type { RowDataPacket } from "mysql2/promise";
import { createApp } from "../app.js";
import { initDatabase, pool } from "../config/db.js";
import { getStorageAdapter } from "../shared/storage/storage.service.js";
import {
  validateProfileImageFile,
  MAX_PROFILE_PHOTO_BYTES,
} from "../modules/users/imageValidator.service.js";

function createValidPngBuffer(width = 2, height = 2): Buffer {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

  const makeChunk = (type: string, data: Buffer) => {
    const lenBuf = Buffer.alloc(4);
    lenBuf.writeUInt32BE(data.length, 0);
    const typeBuf = Buffer.from(type, "ascii");
    const crcBuf = Buffer.alloc(4);
    crcBuf.writeUInt32BE(0x12345678, 0);
    return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
  };

  const ihdrData = Buffer.alloc(13);
  ihdrData.writeUInt32BE(width, 0);
  ihdrData.writeUInt32BE(height, 4);
  ihdrData[8] = 8; // bit depth
  ihdrData[9] = 6; // RGBA
  ihdrData[10] = 0;
  ihdrData[11] = 0;
  ihdrData[12] = 0;

  const rawScanlines = Buffer.alloc(height * (1 + width * 4), 0xff);
  const idatData = zlib.deflateSync(rawScanlines);

  return Buffer.concat([
    signature,
    makeChunk("IHDR", ihdrData),
    makeChunk("IDAT", idatData),
    makeChunk("IEND", Buffer.alloc(0)),
  ]);
}

function createValidJpegBuffer(width = 16, height = 16): Buffer {
  // Minimal structurally valid JPEG headers: SOI + APP0 + SOF0 + SOS + entropy + EOI
  const soi = Buffer.from([0xff, 0xd8]);
  const app0 = Buffer.from([
    0xff, 0xe0, 0x00, 0x10,
    0x4a, 0x46, 0x49, 0x46, 0x00,
    0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00,
  ]);
  const sof0 = Buffer.alloc(19);
  sof0[0] = 0xff;
  sof0[1] = 0xc0;
  sof0.writeUInt16BE(17, 2); // length
  sof0[4] = 8; // precision
  sof0.writeUInt16BE(height, 5);
  sof0.writeUInt16BE(width, 7);
  sof0[9] = 3; // components
  sof0[10] = 1; sof0[11] = 0x11; sof0[12] = 0;
  sof0[13] = 2; sof0[14] = 0x11; sof0[15] = 1;
  sof0[16] = 3; sof0[17] = 0x11; sof0[18] = 1;

  const sos = Buffer.from([
    0xff, 0xda, 0x00, 0x0c, 0x03, 0x01, 0x00, 0x02, 0x11, 0x03, 0x11, 0x00, 0x3f, 0x00,
    0xaa, 0xbb, 0xcc,
    0xff, 0xd9,
  ]);

  return Buffer.concat([soi, app0, sof0, sos]);
}

function createValidWebpBuffer(width = 16, height = 16): Buffer {
  const buf = Buffer.alloc(32, 0);
  buf.write("RIFF", 0, "ascii");
  buf.writeUInt32LE(24, 4);
  buf.write("WEBP", 8, "ascii");
  buf.write("VP8L", 12, "ascii");
  buf.writeUInt32LE(12, 16);
  buf[20] = 0x2f; // VP8L signature
  const wMinus1 = width - 1;
  const hMinus1 = height - 1;
  const packed = (wMinus1 & 0x3fff) | ((hMinus1 & 0x3fff) << 14);
  buf.writeUInt32LE(packed >>> 0, 21);
  return buf;
}

async function runProfilePhotoVerification() {
  console.log("=== HULU MARKET PROFILE PHOTO UPLOAD VERIFICATION ===");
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

  // -------------------------------------------------------------------------
  // SECTION 1: UNIT TESTS FOR IMAGE VALIDATOR
  // -------------------------------------------------------------------------
  const validPng = createValidPngBuffer(32, 32);
  const validJpeg = createValidJpegBuffer(32, 32);
  const validWebp = createValidWebpBuffer(32, 32);

  assert(
    validateProfileImageFile(validPng, "avatar.png", "image/png").valid,
    "Unit 1: Accepts valid PNG image"
  );
  assert(
    validateProfileImageFile(validJpeg, "avatar.jpg", "image/jpeg").valid,
    "Unit 2: Accepts valid JPEG image"
  );
  assert(
    validateProfileImageFile(validWebp, "avatar.webp", "image/webp").valid,
    "Unit 3: Accepts valid WebP image"
  );
  assert(
    !validateProfileImageFile(Buffer.alloc(10), "tiny.png", "image/png").valid,
    "Unit 4: Rejects empty/too small buffer"
  );
  assert(
    !validateProfileImageFile(Buffer.alloc(MAX_PROFILE_PHOTO_BYTES + 1, 0), "huge.png", "image/png").valid,
    "Unit 5: Rejects oversized image (>5 MB)"
  );
  assert(
    !validateProfileImageFile(Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>"), "xss.svg", "image/svg+xml").valid,
    "Unit 6: Rejects SVG / XSS upload"
  );
  assert(
    !validateProfileImageFile(validPng, "avatar.jpg", "image/jpeg").valid,
    "Unit 7: Rejects PNG bytes masquerading as .jpg / image/jpeg"
  );
  assert(
    !validateProfileImageFile(validPng, "avatar.png", "image/jpeg").valid,
    "Unit 8: Rejects extension/MIME mismatch"
  );
  assert(
    !validateProfileImageFile(
      Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from("<script>alert(1)</script>".repeat(5))]),
      "fake.png",
      "image/png"
    ).valid,
    "Unit 9: Rejects fake PNG with only magic bytes and no IHDR/IDAT"
  );
  assert(
    !validateProfileImageFile(
      Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from("<script>alert(1)</script>".repeat(5))]),
      "fake.jpg",
      "image/jpeg"
    ).valid,
    "Unit 10: Rejects fake JPEG with only magic bytes and no SOF/SOS"
  );

  // -------------------------------------------------------------------------
  // SECTION 2: END-TO-END HTTP + STORAGE + DB VERIFICATION
  // -------------------------------------------------------------------------
  const dbReady = await initDatabase();
  if (!dbReady) {
    console.warn("[SKIP] MySQL not available; skipping integration checks.");
    process.exit(failed > 0 ? 1 : 0);
  }

  const app = createApp("http://localhost:3000");
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  const { port } = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${port}`;

  const createdUserIds: number[] = [];
  const storageKeysToClean: string[] = [];

  try {
    const uniqueSuffix = `${Date.now()}_${crypto.randomBytes(4).toString("hex")}`;

    // Test 11: Unauthenticated upload & delete rejected with 401
    {
      const fd = new FormData();
      fd.append("file", new Blob([new Uint8Array(validPng)], { type: "image/png" }), "avatar.png");
      const upRes = await fetch(`${baseUrl}/api/user/profile/photo`, { method: "POST", body: fd });
      assert(upRes.status === 401, "Integration 1a: Unauthenticated POST /api/user/profile/photo returns 401");

      const delRes = await fetch(`${baseUrl}/api/user/profile/photo`, { method: "DELETE" });
      assert(delRes.status === 401, "Integration 1b: Unauthenticated DELETE /api/user/profile/photo returns 401");
    }

    // Create User A and User B
    const signupUser = async (tag: string) => {
      const res = await fetch(`${baseUrl}/api/auth/signup`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          firstName: "Test",
          lastName: tag,
          email: `photo_${tag}_${uniqueSuffix}@test.local`,
          phone: "+251911000001",
          password: "Password123!",
          confirmPassword: "Password123!",
        }),
      });
      const data = await res.json();
      createdUserIds.push(Number(data.user.id));
      return { id: Number(data.user.id), token: String(data.token), email: String(data.user.email) };
    };

    const userA = await signupUser("UserA");
    const userB = await signupUser("UserB");

    // Test 12: User A uploads valid PNG profile photo
    let firstStorageKey: string | null = null;
    let firstPhotoUrl = "";
    {
      const fd = new FormData();
      fd.append("file", new Blob([new Uint8Array(validPng)], { type: "image/png" }), "avatar.png");
      const res = await fetch(`${baseUrl}/api/user/profile/photo`, {
        method: "POST",
        headers: { Authorization: `Bearer ${userA.token}` },
        body: fd,
      });
      const data = await res.json();
      assert(res.ok && data.success === true, "Integration 2a: Authenticated valid PNG upload succeeds", JSON.stringify(data));
      assert(
        typeof data.profile_image_url === "string" && data.profile_image_url.includes(`/api/user/profile-photo/${userA.id}`),
        "Integration 2b: Returns expected profile_image_url"
      );
      firstPhotoUrl = data.profile_image_url;

      const [rows] = await pool.query<RowDataPacket[]>(
        "SELECT profile_image_key, profile_image_mime, profile_image_checksum FROM users WHERE id = ?",
        [userA.id]
      );
      firstStorageKey = rows[0]?.profile_image_key || null;
      if (firstStorageKey) storageKeysToClean.push(firstStorageKey);
      assert(Boolean(firstStorageKey) && rows[0]?.profile_image_mime === "image/png", "Integration 2c: Stored key and verified MIME persisted in MySQL");

      const storage = getStorageAdapter();
      assert(await storage.objectExists(firstStorageKey!), "Integration 2d: Image object exists in PrivateStorageAdapter");
    }

    // Test 13: Serving endpoint returns image with strict security headers and profile API omits internal storage key
    {
      const profRes = await fetch(`${baseUrl}/api/user/profile`, {
        headers: { Authorization: `Bearer ${userA.token}` },
      });
      const profData = await profRes.json();
      assert(
        profData.user?.profile_image_url === firstPhotoUrl && profData.user?.profile_image_key === undefined,
        "Integration 3a: GET /api/user/profile returns profile_image_url and never leaks storage key"
      );

      const signinRes = await fetch(`${baseUrl}/api/auth/signin`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: userA.email, password: "Password123!" }),
      });
      const signinData = await signinRes.json();
      assert(
        signinData.user?.profileImageUrl === firstPhotoUrl,
        "Integration 3b: POST /api/auth/signin returns profileImageUrl"
      );

      const imgRes = await fetch(`${baseUrl}${firstPhotoUrl}`);
      const imgBuf = Buffer.from(await imgRes.arrayBuffer());
      assert(
        imgRes.status === 200 &&
          imgRes.headers.get("content-type") === "image/png" &&
          imgRes.headers.get("x-content-type-options") === "nosniff" &&
          Buffer.compare(imgBuf, validPng) === 0,
        "Integration 3c: GET /api/user/profile-photo/:userId streams exact bytes with security headers"
      );
    }

    // Test 14: Cross-user authorization check (User A cannot overwrite User B's photo via forged userId)
    {
      const fd = new FormData();
      fd.append("userId", String(userB.id));
      fd.append("file", new Blob([new Uint8Array(validJpeg)], { type: "image/jpeg" }), "hijack.jpg");
      const res = await fetch(`${baseUrl}/api/user/profile/photo?userId=${userB.id}`, {
        method: "POST",
        headers: { Authorization: `Bearer ${userA.token}` },
        body: fd,
      });
      assert(res.status === 403, "Integration 4a: Attempting to update another user's profile photo returns 403");

      const [bRows] = await pool.query<RowDataPacket[]>(
        "SELECT profile_image_key FROM users WHERE id = ?",
        [userB.id]
      );
      assert(bRows[0]?.profile_image_key === null, "Integration 4b: User B profile photo remained untouched");
    }

    // Test 15: Malicious/fake file upload rejected by backend
    {
      const fd = new FormData();
      fd.append("file", new Blob(["<html><script>alert(1)</script></html>"], { type: "image/png" }), "evil.png");
      const res = await fetch(`${baseUrl}/api/user/profile/photo`, {
        method: "POST",
        headers: { Authorization: `Bearer ${userA.token}` },
        body: fd,
      });
      assert(res.status === 400, "Integration 5: Disguised HTML/XSS file rejected with 400 Bad Request");
    }

    // Test 16: Replacing profile photo stores new JPEG and deletes old PNG object
    let secondStorageKey: string | null = null;
    {
      const fd = new FormData();
      fd.append("file", new Blob([new Uint8Array(validJpeg)], { type: "image/jpeg" }), "new_avatar.jpg");
      const res = await fetch(`${baseUrl}/api/user/profile/photo`, {
        method: "POST",
        headers: { Authorization: `Bearer ${userA.token}` },
        body: fd,
      });
      const data = await res.json();
      assert(res.ok && data.success === true, "Integration 6a: Replacing photo with valid JPEG succeeds");

      const [rows] = await pool.query<RowDataPacket[]>(
        "SELECT profile_image_key, profile_image_mime FROM users WHERE id = ?",
        [userA.id]
      );
      secondStorageKey = rows[0]?.profile_image_key || null;
      if (secondStorageKey) storageKeysToClean.push(secondStorageKey);

      const storage = getStorageAdapter();
      assert(
        Boolean(secondStorageKey) &&
          secondStorageKey !== firstStorageKey &&
          !(await storage.objectExists(firstStorageKey!)),
        "Integration 6b: Old storage object deleted after replacement"
      );

      const imgRes = await fetch(`${baseUrl}${data.profile_image_url}`);
      assert(
        imgRes.status === 200 && imgRes.headers.get("content-type") === "image/jpeg",
        "Integration 6c: Updated JPEG served cleanly"
      );
    }

    // Test 17: Deleting profile photo removes storage object and clears DB metadata
    {
      const delRes = await fetch(`${baseUrl}/api/user/profile/photo`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${userA.token}` },
      });
      const delData = await delRes.json();
      assert(delRes.ok && delData.success === true, "Integration 7a: DELETE /api/user/profile/photo succeeds");

      const storage = getStorageAdapter();
      assert(!(await storage.objectExists(secondStorageKey!)), "Integration 7b: Storage object removed on delete");

      const imgRes = await fetch(`${baseUrl}/api/user/profile-photo/${userA.id}`);
      assert(imgRes.status === 404, "Integration 7c: Deleted profile photo returns 404");
    }
  } finally {
    const storage = getStorageAdapter();
    for (const key of storageKeysToClean) {
      try {
        await storage.deleteObject(key);
      } catch {}
    }
    if (createdUserIds.length > 0) {
      await pool.query("DELETE FROM users WHERE id IN (?)", [createdUserIds]).catch(() => {});
    }
    server.close();
    await pool.end().catch(() => {});
  }

  console.log(`\nSummary: ${passed} passed, ${failed} failed.`);
  if (failed > 0) process.exit(1);
}

runProfilePhotoVerification().catch((err) => {
  console.error("Verification crashed:", err);
  process.exit(1);
});
