import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  ACADEMY_CATEGORIES,
  PREVIEW_COURSES,
  filterPreviewCourses,
  getPreviewCourseBySlug,
} from "./previewCourses.ts";
import { resolveCourseVideoSource } from "./courseVideoSource.ts";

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

test("Custom instructor categories can be filtered", () => {
  const customCourse = { ...PREVIEW_COURSES[0], category: "Renewable Energy" };
  assert.deepEqual(
    filterPreviewCourses([customCourse], "Renewable Energy", ""),
    [customCourse]
  );
});

test("Full-Stack Web Development routes to its five reference phases", () => {
  const course = getPreviewCourseBySlug("full-stack-web-development");
  assert.ok(course);
  assert.equal(course.title, "Full-Stack Web Development");
  assert.equal(course.phasesCount, 5);
  assert.equal(course.phases?.length, 5);
  assert.deepEqual(
    course.phases?.map((phase) => phase.phaseNumber),
    [1, 2, 3, 4, 5]
  );
  const htmlFundamentalsVideos = [
    {
      title: "Basic HTML Part 1 Introduction to htlm",
      url: "https://youtu.be/PPSSTZiWWB0?si=az3eRopun3SM03Am",
    },
    {
      title: "Basic HTML Part 2",
      url: "https://youtu.be/HKswQcYX0SA?si=w3um9jZVASUXwDel",
    },
    {
      title: "Basic HTML Part 3",
      url: "https://youtu.be/HKswQcYX0SA?si=w3um9jZVASUXwDel",
    },
    {
      title: "Basic HTML Part 4",
      url: "https://youtu.be/HKswQcYX0SA?si=w3um9jZVASUXwDel",
    },
    {
      title: "Basic HTML Part 5",
      url: "https://youtu.be/HKswQcYX0SA?si=w3um9jZVASUXwDel",
    },
    {
      title: "Basic HTML Part 6",
      url: "https://youtu.be/HKswQcYX0SA?si=w3um9jZVASUXwDel",
    },
  ];
  for (const phase of course.phases ?? []) {
    for (const topic of phase.topics) {
      assert.equal(typeof topic.title, "string");
      assert.ok(!("weekScheduleUrl" in topic));
      assert.deepEqual(
        topic.videos,
        phase.phaseNumber === 1 && topic.title === "HTML Fundamentals"
          ? htmlFundamentalsVideos
          : []
      );
      assert.equal(topic.notesUrl, "");
    }
  }
  assert.ok(
    fs.existsSync(path.resolve("app/educational-videos/[slug]/page.tsx")),
    "Expected the course phase route"
  );
  assert.ok(
    fs.existsSync(
      path.resolve("app/educational-videos/[slug]/phases/[phaseNumber]/page.tsx")
    ),
    "Expected the course topic route"
  );
  assert.ok(
    fs.existsSync(
      path.resolve(
        "app/educational-videos/[slug]/phases/[phaseNumber]/topics/[topicNumber]/videos/[videoNumber]/page.tsx"
      )
    ),
    "Expected the course video player route"
  );
});

test("Course video URLs resolve to safe player sources", () => {
  assert.deepEqual(
    resolveCourseVideoSource("https://youtu.be/abcdefghijk"),
    {
      kind: "youtube",
      src: "https://www.youtube-nocookie.com/embed/abcdefghijk",
    }
  );
  assert.equal(
    resolveCourseVideoSource("https://cdn.example.com/lesson.mp4")?.kind,
    "file"
  );
  assert.equal(
    resolveCourseVideoSource("javascript:alert(1)"),
    null
  );
});

test("Academy components contain no fake checkout, payment, or enrollment actions", () => {
  const files = [
    "CourseCataloguePreview.tsx",
    "CourseCard.tsx",
    "CoursePreviewModal.tsx",
    "CourseOverview.tsx",
    "CourseHeader.tsx",
    "CoursePhaseList.tsx",
    "CoursePhaseCard.tsx",
    "CourseTopicOverview.tsx",
    "CoursePhaseIcon.tsx",
    "CourseTopicVideoPlayer.tsx",
    "previewCourses.ts",
  ];
  for (const file of files) {
    const content = fs.readFileSync(path.resolve("features/academy", file), "utf8");
    for (const forbidden of ["Enroll Now", "Buy Course", "Checkout", "Add to Cart"]) {
      assert.ok(!content.includes(forbidden), `${file} must not include ${forbidden}`);
    }
  }
  const topicPage = fs.readFileSync(
    path.resolve("features/academy/CourseTopicOverview.tsx"),
    "utf8"
  );
  assert.ok(topicPage.includes("Video link placeholder"));
  assert.ok(topicPage.includes("Notes link placeholder"));
  assert.ok(!topicPage.includes("Week schedule"));
});

console.log(`\nHulu Market Academy Phase 1B Tests: ${passed} passed, ${failed} failed.`);
if (failed > 0) process.exit(1);
