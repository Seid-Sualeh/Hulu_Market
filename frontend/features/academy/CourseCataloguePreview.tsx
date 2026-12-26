"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { fetchBackend } from "@/lib/api";
import {
  ArrowLeft,
  BookOpen,
  GraduationCap,
  Info,
  PlusCircle,
  RotateCcw,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import CourseCard from "./CourseCard";
import CoursePreviewModal from "./CoursePreviewModal";
import {
  ACADEMY_CATEGORIES,
  PREVIEW_COURSES,
  filterPreviewCourses,
  type PreviewCourseItem,
} from "./previewCourses";
import AcademyPageShell from "./AcademyPageShell";

export default function CourseCataloguePreview() {
  const [selectedCategory, setSelectedCategory] = useState("All");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCourse, setSelectedCourse] = useState<PreviewCourseItem | null>(null);
  const [liveCourses, setLiveCourses] = useState<PreviewCourseItem[]>([]);

  useEffect(() => {
    let active = true;
    fetchBackend("/academy/courses")
      .then(async (res) => {
        if (!active || !res.ok) return;
        const data = await res.json();
        if (!active || !Array.isArray(data.courses)) return;
        const mapped: PreviewCourseItem[] = data.courses.map((c: Record<string, unknown>) => ({
          id: String(c.id || `acad-${c.courseId}`),
          courseId: Number(c.courseId),
          price: Number(c.price),
          slug: typeof c.slug === "string" ? c.slug : undefined,
          title: String(c.title || ""),
          category: String(c.category || ""),
          shortDescription: String(c.shortDescription || ""),
          instructorPlaceholder: String(c.instructorName || "Verified Instructor"),
          level: (c.level as PreviewCourseItem["level"]) || "Beginner",
          language: String(c.language || "English"),
          phasesCount: Number(c.phasesCount || 0),
          duration: String(c.duration || ""),
          status: "Active",
          artworkVariant: (c.artworkVariant as PreviewCourseItem["artworkVariant"]) || "web",
          coverImageUrl: typeof c.coverImageUrl === "string" ? c.coverImageUrl : null,
          summary: String(c.summary || c.shortDescription || ""),
        }));
        setLiveCourses(mapped);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const allCourses = useMemo(
    () => [...liveCourses, ...PREVIEW_COURSES],
    [liveCourses]
  );
  const categoryOptions = useMemo(() => {
    const knownCategories = new Set<string>(ACADEMY_CATEGORIES);
    const customCategories = Array.from(
      new Set(allCourses.map((course) => course.category).filter((category) => !knownCategories.has(category)))
    );
    return [...ACADEMY_CATEGORIES, ...customCategories];
  }, [allCourses]);

  const filteredCourses = useMemo(
    () => filterPreviewCourses(allCourses, selectedCategory, searchQuery),
    [allCourses, selectedCategory, searchQuery]
  );

  const hasActiveFilters = selectedCategory !== "All" || searchQuery.trim().length > 0;

  const handleClearFilters = () => {
    setSelectedCategory("All");
    setSearchQuery("");
  };

  return (
    <AcademyPageShell className="space-y-6">
      {/* A. Academy Header */}
      <header className="flex flex-col gap-3 rounded-2xl border border-[#263342] bg-[#0B0F17] px-4 py-4 shadow-lg sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#D4AF37]/15 border border-[#D4AF37]/40 text-[#D4AF37]">
              <GraduationCap size={20} />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm sm:text-base font-extrabold tracking-tight text-white">
                  Hulu Market Academy
                </span>
                <span className="inline-flex items-center gap-1 rounded-full border border-[#D4AF37]/40 bg-[#D4AF37]/10 px-2.5 py-0.5 text-[10px] font-semibold text-[#D4AF37]">
                  <Info size={11} />
                  <span>Temporary Preview Data</span>
                </span>
              </div>
              <p className="text-xs text-slate-400 truncate">
                Structured learning tracks, digital skills, and professional courses.
              </p>
            </div>
          </div>

          <nav aria-label="Academy navigation" className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <Link
              href="/educational-videos/my-learning"
              className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#159B87]/40 bg-[#159B87]/10 px-3.5 py-2 text-xs font-semibold text-[#38D4BC] hover:border-[#159B87] transition"
            >
              <BookOpen size={14} />
              <span>My Learning</span>
            </Link>
            <Link
              href="/educational-videos/become-instructor"
              className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#D4AF37]/40 bg-[#D4AF37]/10 px-3.5 py-2 text-xs font-semibold text-[#D4AF37] hover:border-[#D4AF37] transition"
            >
              <GraduationCap size={14} />
              <span>Become an Instructor</span>
            </Link>
            <Link
              href="/marketplace"
              className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.03] px-3.5 py-2 text-xs font-semibold text-slate-200 hover:border-[#D4AF37]/50 hover:text-[#D4AF37] transition"
            >
              <ArrowLeft size={14} />
              <span>Back to Marketplace</span>
            </Link>
            <Link
              href="/sell"
              className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#D4AF37] px-3.5 py-2 text-xs font-bold text-[#0B0F17] hover:bg-[#e3c04f] transition"
            >
              <PlusCircle size={14} />
              <span>Post a Listing</span>
            </Link>
          </nav>
        </div>
      </header>

      {/* B. Introduction Section */}
      <section
        aria-labelledby="academy-intro-heading"
        className="relative overflow-hidden rounded-2xl border border-[#263342] bg-gradient-to-br from-[#0B0F17] via-[#17212D] to-[#0B0F17] px-5 py-7 shadow-xl sm:px-8 sm:py-8"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-20 -right-20 size-64 rounded-full bg-[#159B87]/15 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-20 -left-16 size-56 rounded-full bg-[#D4AF37]/10 blur-3xl"
        />

        <div className="relative max-w-3xl space-y-3">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-[#159B87]/40 bg-[#159B87]/15 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-[#38D4BC]">
            <Sparkles size={13} />
            <span>Hulu Market Academy</span>
          </div>

          <h1
            id="academy-intro-heading"
            className="text-3xl font-bold leading-tight tracking-tight text-white"
          >
            Hulu Market Academy
          </h1>

          <p className="text-base font-semibold text-[#D4AF37]">
            Learn practical skills, develop your knowledge, and grow your future.
          </p>

          <p className="text-xs sm:text-sm leading-relaxed text-slate-300 max-w-2xl">
            Browse curated learning categories across software engineering, design, languages,
            business, health, and general education, including instructor-submitted specialties.
            Select any course card to view its preview overview.
          </p>
        </div>
      </section>

      {/* C. Category Navigation & E. Search Bar */}
      <section
        aria-label="Course search and categories"
        className="space-y-4 rounded-2xl border border-[#263342] bg-[#17212D] p-4 shadow-sm sm:p-5"
      >
        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="relative flex-1">
            <Search
              size={16}
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
            />
            <label htmlFor="academy-course-search" className="sr-only">
              Search courses by title or category
            </label>
            <input
              id="academy-course-search"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search courses by title or category (e.g., Full-Stack, SQL, Health)…"
              className="w-full rounded-xl border border-[#263342] bg-[#0B0F17] py-2.5 pl-10 pr-10 text-sm text-slate-100 placeholder:text-slate-500 focus:border-[#159B87] focus:outline-none focus:ring-2 focus:ring-[#159B87]/25"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="Clear search text"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1 text-slate-400 hover:bg-[#263342] hover:text-white"
              >
                <X size={14} />
              </button>
            )}
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleClearFilters}
              className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl border border-[#263342] bg-[#0B0F17] px-3.5 py-2.5 text-xs font-semibold text-slate-300 transition hover:border-[#D4AF37] hover:text-[#D4AF37]"
            >
              <RotateCcw size={13} />
              <span>Clear Filters</span>
            </button>
          )}
        </div>

        {/* Horizontally scrollable on mobile, cleanly accessible across all viewports */}
        <div
          role="tablist"
          aria-label="Course categories"
          className="flex items-center gap-2 overflow-x-auto pb-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          <button
            type="button"
            role="tab"
            aria-selected={selectedCategory === "All"}
            onClick={() => setSelectedCategory("All")}
            className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
              selectedCategory === "All"
                ? "bg-[#D4AF37] text-[#0B0F17] ring-1 ring-[#D4AF37]"
                : "border border-[#263342] bg-[#0B0F17] text-slate-300 hover:border-[#159B87]/60 hover:text-white"
            }`}
          >
            All Courses ({PREVIEW_COURSES.length})
          </button>

          {categoryOptions.map((category) => {
            const active = selectedCategory === category;
            return (
              <button
                key={category}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSelectedCategory(category)}
                className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                  active
                    ? "bg-[#159B87] text-white shadow-sm"
                    : "border border-[#263342] bg-[#0B0F17] text-slate-300 hover:border-[#159B87]/60 hover:text-white"
                }`}
              >
                {category}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
          <span>
            Showing             <strong className="text-white">{filteredCourses.length}</strong> of{" "}
            {PREVIEW_COURSES.length} preview courses
            {selectedCategory !== "All" ? (
              <>
                {" "}
                in <strong className="text-[#159B87]">{selectedCategory}</strong>
              </>
            ) : null}
          </span>
        </div>
      </section>

      {/* D. Course Cards Grid / Empty State */}
      <section aria-label="Educational courses catalogue">
        {filteredCourses.length === 0 ? (
          <div className="space-y-3 rounded-2xl border border-[#263342] bg-[#17212D] p-10 text-center text-slate-100 shadow-sm">
            <div className="mx-auto grid size-12 place-items-center rounded-2xl bg-[#D4AF37]/15 text-[#9A7B16]">
              <BookOpen size={22} />
            </div>
            <h2 className="text-lg font-bold text-white">No matching courses found</h2>
            <p className="mx-auto max-w-md text-xs sm:text-sm text-slate-500">
              Try adjusting your search keywords or selecting All Courses to explore every preview
              track in Hulu Market Academy.
            </p>
            <button
              type="button"
              onClick={handleClearFilters}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#D4AF37]/50 bg-[#D4AF37] px-4 py-2 text-sm font-bold text-[#0B0F17] transition hover:bg-[#e3c04f]"
            >
              <RotateCcw size={13} />
              <span>Reset Search &amp; Category</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {filteredCourses.map((course) => (
              <CourseCard
                key={course.id}
                course={course}
                onSelect={(c) => setSelectedCourse(c)}
              />
            ))}
          </div>
        )}
      </section>

      {/* F. Read-Only Course Preview Modal */}
      <CoursePreviewModal
        course={selectedCourse}
        onClose={() => setSelectedCourse(null)}
      />
    </AcademyPageShell>
  );
}
