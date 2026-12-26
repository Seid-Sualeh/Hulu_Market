import assert from "node:assert/strict";
import fs from "node:fs/promises";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { initDatabase, pool } from "../config/db.js";
import { getJwtSecret } from "../middleware/auth.js";
import { getStorageAdapter } from "../shared/storage/storage.service.js";
import { createApp } from "../app.js";

let passed = 0;
let failed = 0;
let academyCoverImageUrl = "";
const academyCoverStorageKeys: string[] = [];

const testPng = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jkV4AAAAASUVORK5CYII=",
  "base64"
);

async function test(name: string, fn: () => Promise<void> | void) {
  try {
    await fn();
    console.log(`[PASS] ${name}`);
    passed += 1;
  } catch (err) {
    console.error(`[FAIL] ${name}`, err);
    failed += 1;
  }
}

/**
 * Builds a minimal valid uncompressed ZIP container (used to test valid DOCX & rejected ZIP).
 */
function createMinimalValidZipBuffer(entryName = "[Content_Types].xml", content = "<Types/>"): Buffer {
  const nameBuf = Buffer.from(entryName, "utf8");
  const dataBuf = Buffer.from(content, "utf8");

  // Local file header (30 bytes + name)
  const lfh = Buffer.alloc(30 + nameBuf.length);
  lfh.writeUInt32LE(0x04034b50, 0);
  lfh.writeUInt16LE(20, 4); // version needed
  lfh.writeUInt16LE(0, 6); // flags
  lfh.writeUInt16LE(0, 8); // STORE
  lfh.writeUInt32LE(0, 14); // crc (not checked by structural validator)
  lfh.writeUInt32LE(dataBuf.length, 18); // comp size
  lfh.writeUInt32LE(dataBuf.length, 22); // uncomp size
  lfh.writeUInt16LE(nameBuf.length, 26);
  lfh.writeUInt16LE(0, 28);
  nameBuf.copy(lfh, 30);

  const cdOffset = lfh.length + dataBuf.length;

  // Central directory header (46 bytes + name)
  const cdh = Buffer.alloc(46 + nameBuf.length);
  cdh.writeUInt32LE(0x02014b50, 0);
  cdh.writeUInt16LE(20, 4);
  cdh.writeUInt16LE(20, 6);
  cdh.writeUInt16LE(0, 8);
  cdh.writeUInt16LE(0, 10); // STORE
  cdh.writeUInt32LE(0, 16);
  cdh.writeUInt32LE(dataBuf.length, 20);
  cdh.writeUInt32LE(dataBuf.length, 24);
  cdh.writeUInt16LE(nameBuf.length, 28);
  cdh.writeUInt16LE(0, 30);
  cdh.writeUInt16LE(0, 32);
  cdh.writeUInt16LE(0, 34);
  cdh.writeUInt16LE(0, 36);
  cdh.writeUInt32LE(0, 38);
  cdh.writeUInt32LE(0, 42); // local header offset
  nameBuf.copy(cdh, 46);

  // EOCD (22 bytes)
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(1, 8);
  eocd.writeUInt16LE(1, 10);
  eocd.writeUInt32LE(cdh.length, 12);
  eocd.writeUInt32LE(cdOffset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([lfh, dataBuf, cdh, eocd]);
}

async function createTestUser(email: string, role: "user" | "admin"): Promise<{ id: number; token: string }> {
  const hash = await bcrypt.hash("TestPass123!", 10);
  const [res] = await pool.query<ResultSetHeader>(
    `INSERT INTO users (first_name, last_name, email, phone, password_hash, balance, role)
     VALUES ('Course', 'Author', ?, '+251911000001', ?, 0, ?)`,
    [email, hash, role]
  );
  const id = res.insertId;
  const token = jwt.sign({ userId: id, email, role }, getJwtSecret(), { expiresIn: "1h" });
  return { id, token };
}

async function approveInstructor(userId: number, adminId: number) {
  const [appRes] = await pool.query<ResultSetHeader>(
    `INSERT INTO instructor_applications (
      user_id, full_name, headline, biography, expertise_categories_json,
      ownership_declared, declared_at, status, reviewed_by, reviewed_at
    ) VALUES (?, 'Test Instructor', 'Senior Instructor', 'Experienced educator in software and databases.', '["Full-Stack Development"]', TRUE, NOW(), 'approved', ?, NOW())`,
    [userId, adminId]
  );
  await pool.query(
    `INSERT INTO instructor_profiles (user_id, application_id, status, approved_by, approved_at)
     VALUES (?, ?, 'approved', ?, NOW())`,
    [userId, appRes.insertId, adminId]
  );
}

function validCoursePayload(suffix: number, overrides: Record<string, unknown> = {}) {
  return {
    title: `Full-Stack Engineering ${suffix}`,
    slug: `full-stack-eng-${suffix}`,
    category: "Full-Stack Development",
    shortDescription: "Practical full-stack engineering course covering TypeScript, Node.js, and MySQL.",
    summary:
      "Learn how to build production-grade full-stack applications with clean APIs, relational schemas, and modern UI.",
    learningObjectives: ["Build REST APIs", "Design MySQL schemas"],
    level: "Intermediate",
    language: "English",
    duration: "6 Months",
    artworkVariant: "fullstack",
    coverImageUrl: academyCoverImageUrl,
    price: 2500,
    ownershipDeclared: true,
    ...overrides,
  };
}

async function run() {
  await initDatabase();

  const app = createApp("http://localhost:3000");
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  const suffix = Date.now();
  const inst1 = await createTestUser(`acad2_i1_${suffix}@test.local`, "user");
  const inst2 = await createTestUser(`acad2_i2_${suffix}@test.local`, "user");
  const ordinary = await createTestUser(`acad2_ord_${suffix}@test.local`, "user");
  const suspendedInst = await createTestUser(`acad2_susp_${suffix}@test.local`, "user");
  const admin = await createTestUser(`acad2_adm_${suffix}@test.local`, "admin");
  const createdUserIds = [inst1.id, inst2.id, ordinary.id, suspendedInst.id, admin.id];

  await approveInstructor(inst1.id, admin.id);
  await approveInstructor(inst2.id, admin.id);
  await approveInstructor(suspendedInst.id, admin.id);
  await pool.query("UPDATE instructor_profiles SET status = 'suspended' WHERE user_id = ?", [
    suspendedInst.id,
  ]);

  let course1Id = 0;
  let course2Id = 0;
  let pendingCourseId = 0;
  let phase1Id = 0;
  let phase2Id = 0;
  let topic1Id = 0;
  let topic2Id = 0;
  let video1Id = 0;
  let video2Id = 0;
  let pdfResourceId = 0;

  try {
    await test("Cover uploader accepts owned images and rejects invalid type, size, and instructor access", async () => {
      const uploadImage = async (
        token: string,
        image: Buffer,
        filename: string,
        mimetype: string,
        query = ""
      ) => {
        const form = new FormData();
        form.append("file", new Blob([new Uint8Array(image)], { type: mimetype }), filename);
        return fetch(`${baseUrl}/api/upload/academy-cover${query}`, {
          method: "POST",
          headers: { Authorization: `Bearer ${token}` },
          body: form,
        });
      };

      const validUpload = await uploadImage(
        inst1.token,
        testPng,
        "course-cover.png",
        "image/png",
        "?visibility=private"
      );
      assert.equal(validUpload.status, 201);
      const uploaded = (await validUpload.json()) as { url: string; filename: string };
      academyCoverImageUrl = uploaded.url;
      academyCoverStorageKeys.push(uploaded.filename);
      assert.match(academyCoverImageUrl, /^\/uploads\/public\/upload-[a-f0-9]{40}\.png$/);
      const publicImage = await fetch(`${baseUrl}${academyCoverImageUrl}`);
      assert.equal(publicImage.status, 200);
      assert.deepEqual(Buffer.from(await publicImage.arrayBuffer()), testPng);

      const [ownerRows] = await pool.query<RowDataPacket[]>(
        "SELECT instructor_id, mime_type, file_size_bytes FROM academy_cover_image_uploads WHERE public_url = ?",
        [academyCoverImageUrl]
      );
      assert.equal(Number(ownerRows[0].instructor_id), inst1.id);
      assert.equal(ownerRows[0].mime_type, "image/png");

      const invalidType = await uploadImage(inst1.token, Buffer.from("%PDF-1.4"), "notes.pdf", "application/pdf");
      assert.equal(invalidType.status, 400);

      const disguisedImage = await uploadImage(
        inst1.token,
        Buffer.from("MZ\x90\x00not-an-image"),
        "fake.png",
        "image/png"
      );
      assert.equal(disguisedImage.status, 400);

      const oversizedPng = Buffer.alloc(5 * 1024 * 1024 + 1);
      testPng.copy(oversizedPng);
      const oversized = await uploadImage(inst1.token, oversizedPng, "large.png", "image/png");
      assert.equal(oversized.status, 400);

      const unauthorized = await uploadImage(ordinary.token, testPng, "ordinary.png", "image/png");
      assert.equal(unauthorized.status, 403);
    });

    await test("Course creation requires a cover image and rejects another instructor's image", async () => {
      const missing = await fetch(`${baseUrl}/api/academy/instructor/courses`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${inst1.token}` },
        body: JSON.stringify(validCoursePayload(suffix, { coverImageUrl: null })),
      });
      assert.equal(missing.status, 400);

      const foreignImage = await fetch(`${baseUrl}/api/academy/instructor/courses`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${inst2.token}` },
        body: JSON.stringify(
          validCoursePayload(suffix + 5, {
            title: `Foreign Cover Course ${suffix}`,
            slug: `foreign-cover-course-${suffix}`,
          })
        ),
      });
      assert.equal(foreignImage.status, 403);
    });

    await test("Course categories accept a named custom category but reject the Other placeholder", async () => {
      const customCategory = await fetch(`${baseUrl}/api/academy/instructor/courses`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${inst1.token}`,
        },
        body: JSON.stringify(
          validCoursePayload(suffix + 10, {
            title: `Renewable Energy Course ${suffix}`,
            slug: `renewable-energy-course-${suffix}`,
            category: "Renewable Energy",
          })
        ),
      });
      assert.equal(customCategory.status, 201);
      const customData = (await customCategory.json()) as {
        course: { id: number; category: string };
      };
      assert.equal(customData.course.category, "Renewable Energy");

      const deleteRes = await fetch(
        `${baseUrl}/api/academy/instructor/courses/${customData.course.id}`,
        {
          method: "DELETE",
          headers: { Authorization: `Bearer ${inst1.token}` },
        }
      );
      assert.equal(deleteRes.status, 200);

      const placeholder = await fetch(`${baseUrl}/api/academy/instructor/courses`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${inst1.token}`,
        },
        body: JSON.stringify(
          validCoursePayload(suffix + 11, {
            title: `Other Course ${suffix}`,
            slug: `other-course-${suffix}`,
            category: "Other",
          })
        ),
      });
      assert.equal(placeholder.status, 400);
    });

    // 1, 7, 8. Approved instructor creates draft course; always starts as draft even if status='active' spoofed
    await test("1, 7, 8. Approved instructor creates draft course; spoofed status='active' is ignored", async () => {
      const res = await fetch(`${baseUrl}/api/academy/instructor/courses`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${inst1.token}`,
        },
        body: JSON.stringify(
          validCoursePayload(suffix, {
            status: "active",
            instructorId: inst2.id,
          })
        ),
      });
      assert.equal(res.status, 201);
      const data = (await res.json()) as any;
      assert.equal(data.course.status, "draft");
      assert.equal(data.course.instructorId, inst1.id);
      course1Id = data.course.id;
    });

    // 2. Ordinary user cannot create a course
    await test("2. Ordinary user cannot create a course (403)", async () => {
      const res = await fetch(`${baseUrl}/api/academy/instructor/courses`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${ordinary.token}`,
        },
        body: JSON.stringify(validCoursePayload(suffix + 1)),
      });
      assert.equal(res.status, 403);
    });

    // 3. Suspended instructor cannot create a course
    await test("3. Suspended instructor cannot create a course (403)", async () => {
      const res = await fetch(`${baseUrl}/api/academy/instructor/courses`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${suspendedInst.token}`,
        },
        body: JSON.stringify(validCoursePayload(suffix + 2)),
      });
      assert.equal(res.status, 403);
    });

    // 4, 5, 6. Cross-instructor ownership protection
    await test("4, 5, 6. Instructor cannot retrieve, update, or delete another instructor's course (403)", async () => {
      const getRes = await fetch(`${baseUrl}/api/academy/instructor/courses/${course1Id}`, {
        headers: { Authorization: `Bearer ${inst2.token}` },
      });
      assert.equal(getRes.status, 403);

      const patchRes = await fetch(`${baseUrl}/api/academy/instructor/courses/${course1Id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${inst2.token}`,
        },
        body: JSON.stringify(validCoursePayload(suffix, { title: "Hijacked Title" })),
      });
      assert.equal(patchRes.status, 403);

      const delRes = await fetch(`${baseUrl}/api/academy/instructor/courses/${course1Id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${inst2.token}` },
      });
      assert.equal(delRes.status, 403);
    });

    // 9. Phase creation and ordering
    await test("9. Phase creation and reordering work correctly", async () => {
      const missingCover = await fetch(`${baseUrl}/api/academy/instructor/courses/${course1Id}/phases`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${inst1.token}` },
        body: JSON.stringify({
          title: "Phase Without Image",
          shortDescription: "This phase is missing its required cover image.",
          iconKey: "globe",
        }),
      });
      assert.equal(missingCover.status, 400);

      const p1 = await fetch(`${baseUrl}/api/academy/instructor/courses/${course1Id}/phases`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${inst1.token}` },
        body: JSON.stringify({
          title: "Phase A: Foundations",
          shortDescription: "Core web concepts and semantic markup.",
          iconKey: "globe",
          coverImageUrl: academyCoverImageUrl,
        }),
      });
      assert.equal(p1.status, 201);
      phase1Id = ((await p1.json()) as any).phase.id;

      const p2 = await fetch(`${baseUrl}/api/academy/instructor/courses/${course1Id}/phases`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${inst1.token}` },
        body: JSON.stringify({
          title: "Phase B: Backend APIs",
          shortDescription: "Express APIs and relational databases.",
          iconKey: "server",
          coverImageUrl: academyCoverImageUrl,
        }),
      });
      assert.equal(p2.status, 201);
      phase2Id = ((await p2.json()) as any).phase.id;

      const reorderRes = await fetch(
        `${baseUrl}/api/academy/instructor/courses/${course1Id}/phases/reorder`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${inst1.token}` },
          body: JSON.stringify({ orderedPhaseIds: [phase2Id, phase1Id] }),
        }
      );
      assert.equal(reorderRes.status, 200);

      const detailRes = await fetch(`${baseUrl}/api/academy/instructor/courses/${course1Id}`, {
        headers: { Authorization: `Bearer ${inst1.token}` },
      });
      const detail = ((await detailRes.json()) as any).course;
      assert.equal(detail.coverImageUrl, academyCoverImageUrl);
      assert.equal(detail.phases[0].id, phase2Id);
      assert.equal(detail.phases[0].phaseNumber, 1);
      assert.equal(detail.phases[0].coverImageUrl, academyCoverImageUrl);
      assert.equal(detail.phases[1].id, phase1Id);
      assert.equal(detail.phases[1].phaseNumber, 2);
      assert.equal(detail.phases[1].coverImageUrl, academyCoverImageUrl);
    });

    // 10. Topic creation and ordering
    await test("10. Topic creation and reordering work correctly", async () => {
      const t1 = await fetch(
        `${baseUrl}/api/academy/instructor/courses/${course1Id}/phases/${phase1Id}/topics`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${inst1.token}` },
          body: JSON.stringify({ title: "HTML & CSS Basics", description: "Intro markup" }),
        }
      );
      assert.equal(t1.status, 201);
      topic1Id = ((await t1.json()) as any).topic.id;

      const t2 = await fetch(
        `${baseUrl}/api/academy/instructor/courses/${course1Id}/phases/${phase1Id}/topics`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${inst1.token}` },
          body: JSON.stringify({ title: "Responsive Grids", description: "Flex and Grid" }),
        }
      );
      assert.equal(t2.status, 201);
      topic2Id = ((await t2.json()) as any).topic.id;

      const reorderRes = await fetch(
        `${baseUrl}/api/academy/instructor/courses/${course1Id}/phases/${phase1Id}/topics/reorder`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${inst1.token}` },
          body: JSON.stringify({ orderedTopicIds: [topic2Id, topic1Id] }),
        }
      );
      assert.equal(reorderRes.status, 200);
    });

    // 11, 12, 13. Multiple YouTube videos + invalid/non-YouTube rejection
    await test("11-13. Multiple YouTube videos attach cleanly; invalid and non-YouTube URLs rejected (400)", async () => {
      const v1 = await fetch(
        `${baseUrl}/api/academy/instructor/courses/${course1Id}/topics/${topic1Id}/videos`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${inst1.token}` },
          body: JSON.stringify({
            title: "Lesson 1: Intro",
            url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
          }),
        }
      );
      assert.equal(v1.status, 201);
      video1Id = ((await v1.json()) as any).video.id;

      const v2 = await fetch(
        `${baseUrl}/api/academy/instructor/courses/${course1Id}/topics/${topic1Id}/videos`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${inst1.token}` },
          body: JSON.stringify({
            title: "Lesson 2: Setup",
            url: "https://youtu.be/9bZkp7q19f0",
          }),
        }
      );
      assert.equal(v2.status, 201);
      video2Id = ((await v2.json()) as any).video.id;

      // Non-YouTube host (Vimeo) rejected
      const vimeoRes = await fetch(
        `${baseUrl}/api/academy/instructor/courses/${course1Id}/topics/${topic1Id}/videos`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${inst1.token}` },
          body: JSON.stringify({ title: "External Host", url: "https://vimeo.com/12345678" }),
        }
      );
      assert.equal(vimeoRes.status, 400);

      // Invalid YouTube URL (missing 11-char ID) rejected
      const badYtRes = await fetch(
        `${baseUrl}/api/academy/instructor/courses/${course1Id}/topics/${topic1Id}/videos`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${inst1.token}` },
          body: JSON.stringify({ title: "Bad YouTube", url: "https://www.youtube.com/watch?v=bad" }),
        }
      );
      assert.equal(badYtRes.status, 400);
    });

    // 14, 15, 16, 17, 18, 19. PDF/DOC/DOCX validated; ZIP & bad signatures rejected; storage_key hidden & private
    await test("14-19. PDF, DOC, DOCX uploads succeed privately; ZIP and fake signatures rejected (400)", async () => {
      // 14. Valid PDF
      const pdfForm = new FormData();
      pdfForm.append("title", "Week 1 Class Notes PDF");
      pdfForm.append(
        "file",
        new Blob([Buffer.from("%PDF-1.4\n%Test Academy PDF\n", "utf8")], { type: "application/pdf" }),
        "notes.pdf"
      );
      const pdfRes = await fetch(
        `${baseUrl}/api/academy/instructor/courses/${course1Id}/topics/${topic1Id}/resources`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${inst1.token}` },
          body: pdfForm,
        }
      );
      assert.equal(pdfRes.status, 201);
      const pdfData = (await pdfRes.json()) as any;
      assert.equal(pdfData.resource.fileFormat, "PDF");
      assert.equal(pdfData.resource.storageKey, undefined);
      assert.equal(pdfData.resource.storage_key, undefined);
      pdfResourceId = pdfData.resource.id;

      // 15. Valid DOC (OLE2 signature)
      const docBuf = Buffer.concat([
        Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]),
        Buffer.from("Test OLE2 DOC body", "utf8"),
      ]);
      const docForm = new FormData();
      docForm.append("title", "Week 1 Worksheet DOC");
      docForm.append("file", new Blob([docBuf], { type: "application/msword" }), "worksheet.doc");
      const docRes = await fetch(
        `${baseUrl}/api/academy/instructor/courses/${course1Id}/topics/${topic1Id}/resources`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${inst1.token}` },
          body: docForm,
        }
      );
      assert.equal(docRes.status, 201);
      assert.equal(((await docRes.json()) as any).resource.fileFormat, "DOC");

      // 16. Valid DOCX (valid ZIP container)
      const docxForm = new FormData();
      docxForm.append("title", "Week 1 Syllabus DOCX");
      docxForm.append(
        "file",
        new Blob([new Uint8Array(createMinimalValidZipBuffer())], {
          type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        }),
        "syllabus.docx"
      );
      const docxRes = await fetch(
        `${baseUrl}/api/academy/instructor/courses/${course1Id}/topics/${topic1Id}/resources`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${inst1.token}` },
          body: docxForm,
        }
      );
      assert.equal(docxRes.status, 201);
      assert.equal(((await docxRes.json()) as any).resource.fileFormat, "DOCX");

      // 17. ZIP upload rejected (400)
      const zipForm = new FormData();
      zipForm.append("title", "Disallowed Archive");
      zipForm.append(
        "file",
        new Blob([new Uint8Array(createMinimalValidZipBuffer("evil.txt", "hello"))], {
          type: "application/zip",
        }),
        "bundle.zip"
      );
      const zipRes = await fetch(
        `${baseUrl}/api/academy/instructor/courses/${course1Id}/topics/${topic1Id}/resources`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${inst1.token}` },
          body: zipForm,
        }
      );
      assert.equal(zipRes.status, 400);

      // 18. Invalid signature rejected (EXE bytes disguised as .pdf)
      const fakePdfForm = new FormData();
      fakePdfForm.append("title", "Fake PDF");
      fakePdfForm.append(
        "file",
        new Blob([Buffer.from("MZ\x90\x00fake-exe", "utf8")], { type: "application/pdf" }),
        "malware.pdf"
      );
      const fakeRes = await fetch(
        `${baseUrl}/api/academy/instructor/courses/${course1Id}/topics/${topic1Id}/resources`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${inst1.token}` },
          body: fakePdfForm,
        }
      );
      assert.equal(fakeRes.status, 400);

      // 19. Verify storage_key is private (dig_*) and not publicly served
      const [dbResRows] = await pool.query<RowDataPacket[]>(
        "SELECT storage_key FROM academy_learning_resources WHERE id = ?",
        [pdfResourceId]
      );
      const storageKey = String(dbResRows[0].storage_key);
      assert.ok(storageKey.startsWith("dig_"));
      const pubProbe = await fetch(`${baseUrl}/uploads/public/${storageKey}`);
      assert.equal(pubProbe.status, 404);
    });

    await test("Owner previews own draft curriculum and private resources without buyer entitlements", async () => {
      const ownerCurriculum = await fetch(
        `${baseUrl}/api/academy/learn/full-stack-eng-${suffix}`,
        { headers: { Authorization: `Bearer ${inst1.token}` } }
      );
      assert.equal(ownerCurriculum.status, 200);
      const ownerData = (await ownerCurriculum.json()) as any;
      assert.equal(ownerData.course.approvedVersionId, 0);
      assert.equal(ownerData.course.phases.length, 2);
      assert.equal(ownerData.course.phases[1].topics[1].videos.length, 2);
      assert.equal(ownerData.course.phases[1].topics[1].learningResources.length, 3);

      const ownerLesson = await fetch(
        `${baseUrl}/api/academy/learn/full-stack-eng-${suffix}/phases/2/topics/2/videos/1`,
        { headers: { Authorization: `Bearer ${inst1.token}` } }
      );
      assert.equal(ownerLesson.status, 200);

      const ownerResource = await fetch(
        `${baseUrl}/api/academy/learn/${course1Id}/resources/${pdfResourceId}/download`,
        { headers: { Authorization: `Bearer ${inst1.token}` } }
      );
      assert.equal(ownerResource.status, 200);
      assert.equal((await ownerResource.text()).includes("%PDF-1.4"), true);

      const otherInstructor = await fetch(
        `${baseUrl}/api/academy/learn/full-stack-eng-${suffix}`,
        { headers: { Authorization: `Bearer ${inst2.token}` } }
      );
      assert.equal(otherInstructor.status, 404);
      const unentitledBuyer = await fetch(
        `${baseUrl}/api/academy/learn/full-stack-eng-${suffix}`,
        { headers: { Authorization: `Bearer ${ordinary.token}` } }
      );
      assert.equal(unentitledBuyer.status, 404);

      const [orders] = await pool.query<RowDataPacket[]>(
        "SELECT id FROM academy_course_orders WHERE course_id = ?",
        [course1Id]
      );
      const [entitlements] = await pool.query<RowDataPacket[]>(
        "SELECT id FROM academy_course_entitlements WHERE course_id = ?",
        [course1Id]
      );
      assert.equal(orders.length, 0);
      assert.equal(entitlements.length, 0);
    });

    await test("Owner previews own pending-review curriculum while other users remain blocked", async () => {
      const createRes = await fetch(`${baseUrl}/api/academy/instructor/courses`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${inst1.token}` },
        body: JSON.stringify(
          validCoursePayload(suffix + 777, {
            title: `Pending Preview Course ${suffix}`,
            slug: `pending-preview-${suffix}`,
          })
        ),
      });
      assert.equal(createRes.status, 201);
      pendingCourseId = Number(((await createRes.json()) as any).course.id);

      await pool.query("UPDATE academy_courses SET cover_image_url = NULL WHERE id = ?", [
        pendingCourseId,
      ]);
      const missingCourseCoverSubmit = await fetch(
        `${baseUrl}/api/academy/instructor/courses/${pendingCourseId}/submit`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${inst1.token}` },
          body: JSON.stringify({}),
        }
      );
      assert.equal(missingCourseCoverSubmit.status, 400);
      await pool.query(
        "UPDATE academy_courses SET cover_image_url = ? WHERE id = ?",
        [academyCoverImageUrl, pendingCourseId]
      );

      const phaseRes = await fetch(
        `${baseUrl}/api/academy/instructor/courses/${pendingCourseId}/phases`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${inst1.token}` },
          body: JSON.stringify({
            title: "Pending Preview Phase",
            shortDescription: "A complete phase for pending instructor preview.",
            iconKey: "code",
            coverImageUrl: academyCoverImageUrl,
          }),
        }
      );
      assert.equal(phaseRes.status, 201);
      const pendingPhaseId = Number(((await phaseRes.json()) as any).phase.id);

      await pool.query("UPDATE academy_phases SET cover_image_url = NULL WHERE id = ?", [
        pendingPhaseId,
      ]);
      const missingPhaseCoverSubmit = await fetch(
        `${baseUrl}/api/academy/instructor/courses/${pendingCourseId}/submit`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${inst1.token}` },
          body: JSON.stringify({}),
        }
      );
      assert.equal(missingPhaseCoverSubmit.status, 400);
      await pool.query(
        "UPDATE academy_phases SET cover_image_url = ? WHERE id = ?",
        [academyCoverImageUrl, pendingPhaseId]
      );

      const topicRes = await fetch(
        `${baseUrl}/api/academy/instructor/courses/${pendingCourseId}/phases/${pendingPhaseId}/topics`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${inst1.token}` },
          body: JSON.stringify({ title: "Pending Preview Topic", description: "Preview content." }),
        }
      );
      assert.equal(topicRes.status, 201);
      const pendingTopicId = Number(((await topicRes.json()) as any).topic.id);

      const videoRes = await fetch(
        `${baseUrl}/api/academy/instructor/courses/${pendingCourseId}/topics/${pendingTopicId}/videos`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${inst1.token}` },
          body: JSON.stringify({
            title: "Pending Preview Lesson",
            url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
          }),
        }
      );
      assert.equal(videoRes.status, 201);

      const submitRes = await fetch(
        `${baseUrl}/api/academy/instructor/courses/${pendingCourseId}/submit`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${inst1.token}` },
          body: JSON.stringify({}),
        }
      );
      assert.equal(submitRes.status, 201);

      const ownerCurriculum = await fetch(
        `${baseUrl}/api/academy/learn/pending-preview-${suffix}`,
        { headers: { Authorization: `Bearer ${inst1.token}` } }
      );
      assert.equal(ownerCurriculum.status, 200);
      const ownerData = (await ownerCurriculum.json()) as any;
      assert.equal(ownerData.course.courseStatus, "pending_review");
      assert.equal(ownerData.course.phases[0].coverImageUrl, academyCoverImageUrl);

      const ownerLesson = await fetch(
        `${baseUrl}/api/academy/learn/pending-preview-${suffix}/phases/1/topics/1/videos/1`,
        { headers: { Authorization: `Bearer ${inst1.token}` } }
      );
      assert.equal(ownerLesson.status, 200);

      const otherInstructor = await fetch(
        `${baseUrl}/api/academy/learn/pending-preview-${suffix}`,
        { headers: { Authorization: `Bearer ${inst2.token}` } }
      );
      assert.equal(otherInstructor.status, 404);
      const unentitledBuyer = await fetch(
        `${baseUrl}/api/academy/learn/pending-preview-${suffix}`,
        { headers: { Authorization: `Bearer ${ordinary.token}` } }
      );
      assert.equal(unentitledBuyer.status, 404);

      const [orders] = await pool.query<RowDataPacket[]>(
        "SELECT id FROM academy_course_orders WHERE course_id = ?",
        [pendingCourseId]
      );
      const [entitlements] = await pool.query<RowDataPacket[]>(
        "SELECT id FROM academy_course_entitlements WHERE course_id = ?",
        [pendingCourseId]
      );
      assert.equal(orders.length, 0);
      assert.equal(entitlements.length, 0);
    });

    // 20 & 21. Non-draft course protection + safe draft deletion
    await test("20 & 21. Non-draft courses cannot be edited/deleted; draft deletion removes course & resources safely", async () => {
      // Create a second course and simulate non-draft ('active') state
      const c2Res = await fetch(`${baseUrl}/api/academy/instructor/courses`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${inst1.token}` },
        body: JSON.stringify(
          validCoursePayload(suffix + 99, {
            title: `Published Sim ${suffix}`,
            slug: `published-sim-${suffix}`,
          })
        ),
      });
      course2Id = ((await c2Res.json()) as any).course.id;
      await pool.query("UPDATE academy_courses SET status = 'active' WHERE id = ?", [course2Id]);

      const delActive = await fetch(`${baseUrl}/api/academy/instructor/courses/${course2Id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${inst1.token}` },
      });
      assert.equal(delActive.status, 409);

      // Delete draft course1 (which has phases, topics, videos, and 3 private storage resources)
      const delDraft = await fetch(`${baseUrl}/api/academy/instructor/courses/${course1Id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${inst1.token}` },
      });
      assert.equal(delDraft.status, 200);

      const [remCourses] = await pool.query<RowDataPacket[]>(
        "SELECT id FROM academy_courses WHERE id = ?",
        [course1Id]
      );
      assert.equal(remCourses.length, 0);

      // Verify audit logs recorded course & resource actions
      const [auditRows] = await pool.query<RowDataPacket[]>(
        "SELECT action FROM academy_audit_logs WHERE target_user_id = ?",
        [inst1.id]
      );
      const actions = new Set(auditRows.map((r) => String(r.action)));
      assert.ok(actions.has("course_draft_created"));
      assert.ok(actions.has("phase_created"));
      assert.ok(actions.has("topic_created"));
      assert.ok(actions.has("video_created"));
      assert.ok(actions.has("learning_resource_uploaded"));
      assert.ok(actions.has("course_draft_deleted"));
    });
  } finally {
    // Cleanup remaining test records
    if (pendingCourseId) {
      await pool.query("DELETE FROM academy_course_versions WHERE course_id = ?", [pendingCourseId]);
      await pool.query("DELETE FROM academy_videos WHERE course_id = ?", [pendingCourseId]);
      await pool.query("DELETE FROM academy_topics WHERE course_id = ?", [pendingCourseId]);
      await pool.query("DELETE FROM academy_phases WHERE course_id = ?", [pendingCourseId]);
      await pool.query("DELETE FROM academy_courses WHERE id = ?", [pendingCourseId]);
    }
    if (course2Id) {
      await pool.query("DELETE FROM academy_courses WHERE id = ?", [course2Id]);
    }
    await pool.query("DELETE FROM academy_audit_logs WHERE target_user_id IN (?) OR actor_id IN (?)", [
      createdUserIds,
      createdUserIds,
    ]);
    await pool.query("DELETE FROM instructor_profiles WHERE user_id IN (?)", [createdUserIds]);
    await pool.query("DELETE FROM instructor_applications WHERE user_id IN (?)", [createdUserIds]);
    await pool.query("DELETE FROM users WHERE id IN (?)", [createdUserIds]);
    for (const storageKey of academyCoverStorageKeys) {
      try {
        if (process.env.NODE_ENV === "production") {
          await getStorageAdapter().deleteObject(storageKey);
        } else {
          await fs.unlink(path.resolve("uploads/public", storageKey));
        }
      } catch (cleanupError) {
        console.warn("Could not remove test Academy cover image:", cleanupError);
      }
    }

    await new Promise<void>((resolve, reject) => server.close((e) => (e ? reject(e) : resolve())));
    await pool.end();
  }

  console.log(`\n=== ACADEMY PHASE 2 COURSES VERIFICATION: ${passed} passed, ${failed} failed ===`);
  if (failed > 0) {
    process.exit(1);
  }
}

run().catch(async (err) => {
  console.error("Fatal test error:", err);
  try {
    await pool.end();
  } catch {}
  process.exit(1);
});
