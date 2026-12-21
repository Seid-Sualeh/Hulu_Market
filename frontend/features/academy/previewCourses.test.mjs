import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  ACADEMY_CATEGORIES,
  PREVIEW_COURSES,
  filterPreviewCourses,
} from "./previewCourses.ts";

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    console.log(`PASS: ${name}`);
    passed += 1;
  } catch (err) {
    console.error(`FAIL: ${name}`, err);
    failed += 1;
  }
}

test("All 13 required Academy categories exist and have sample courses", () => {
  assert.equal(ACADEMY_CATEGORIES.length, 13);
  for (const cat of ACADEMY_CATEGORIES) {
    const matches = filterPreviewCourses(PREVIEW_COURSES, cat, "");
    assert.ok(matches.length >= 1, `Expected at least 1 preview course for ${cat}`);
  }
});

test("Search filters by course title and category", () => {
  const byTitle = filterPreviewCourses(PREVIEW_COURSES, "All", "SQL Mastery");
  assert.equal(byTitle.length, 1);
  assert.equal(byTitle[0].category, "Database Administration");

  const byCategory = filterPreviewCourses(PREVIEW_COURSES, "All", "Health Education");
  assert.equal(byCategory.length, 1);
  assert.equal(byCategory[0].title, "Community Health & Wellness Foundations");
});

test("Category + unmatched query returns empty list for empty state", () => {
  const empty = filterPreviewCourses(PREVIEW_COURSES, "Mathematics", "nonexistent-xyz");
  assert.equal(empty.length, 0);
});

test("Academy components contain no fake checkout, payment, or enrollment actions", () => {
  const files = [
    "CourseCataloguePreview.tsx",
    "CourseCard.tsx",
    "CoursePreviewModal.tsx",
    "previewCourses.ts",
  ];
  for (const file of files) {
    const content = fs.readFileSync(path.resolve("features/academy", file), "utf8");
    for (const forbidden of ["Enroll Now", "Buy Course", "Checkout", "Add to Cart"]) {
      assert.ok(!content.includes(forbidden), `${file} must not include ${forbidden}`);
    }
  }
});

console.log(`\nHulu Market Academy Phase 1B Tests: ${passed} passed, ${failed} failed.`);
if (failed > 0) process.exit(1);
