"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Download, FileText, Loader2, Lock } from "lucide-react";
import { fetchBackend } from "@/lib/api";
import AcademyPageShell from "./AcademyPageShell";
import CourseOverview from "./CourseOverview";
import CourseTopicOverview from "./CourseTopicOverview";
import CourseTopicVideoPlayer from "./CourseTopicVideoPlayer";
import type {
  AcademyCategory,
  CourseArtworkVariant,
  PreviewCourseItem,
  PreviewCourseLevel,
  PreviewCoursePhase,
} from "./previewCourses";

interface ApiLearningResource {
  id: number;
  title: string;
  originalFilename: string;
  fileFormat: string;
  fileSizeBytes: number;
}

interface ApiCoursePayload {
  courseId: number;
  slug: string;
  title: string;
  category: string;
  shortDescription: string;
  summary: string;
  instructorName?: string;
  level: PreviewCourseLevel;
  language: string;
  duration: string;
  artworkVariant: CourseArtworkVariant;
  price?: number;
  phasesCount?: number;
  phases?: Array<{
    phaseNumber: number;
    title: string;
    shortDescription: string;
    iconKey: PreviewCoursePhase["iconKey"];
    topics?: Array<{
      title: string;
      videos?: Array<{ title: string; youtubeUrl: string }>;
      learningResources?: ApiLearningResource[];
    }>;
  }>;
}

function mapApiCourseToPreviewItem(c: ApiCoursePayload): {
  item: PreviewCourseItem;
  resourcesByPhaseTopic: Record<string, ApiLearningResource[]>;
} {
  const resourcesByPhaseTopic: Record<string, ApiLearningResource[]> = {};
  const phases: PreviewCoursePhase[] = (c.phases || []).map((p) => ({
    phaseNumber: p.phaseNumber,
    title: p.title,
    shortDescription: p.shortDescription,
    iconKey: p.iconKey || "globe",
    topics: (p.topics || []).map((t, tIdx) => {
      const key = `${p.phaseNumber}:${tIdx + 1}`;
      resourcesByPhaseTopic[key] = t.learningResources || [];
      return {
        title: t.title,
        videos: (t.videos || []).map((v) => ({
          title: v.title,
          url: v.youtubeUrl,
        })),
        notesUrl: "",
      };
    }),
  }));

  return {
    item: {
      id: `acad-${c.courseId}`,
      courseId: c.courseId,
      price: c.price,
      slug: c.slug,
      title: c.title,
      category: c.category as AcademyCategory,
      shortDescription: c.shortDescription,
      instructorPlaceholder: c.instructorName || "Verified Instructor",
      level: c.level || "Beginner",
      language: c.language || "English",
      phasesCount: c.phasesCount ?? phases.length,
      duration: c.duration || "",
      status: "Active",
      artworkVariant: c.artworkVariant || "web",
      summary: c.summary || c.shortDescription,
      phases,
    },
    resourcesByPhaseTopic,
  };
}

function LockedAccessCard({
  slug,
  message,
}: {
  slug: string;
  message: string;
}) {
  return (
    <AcademyPageShell className="max-w-3xl space-y-6">
      <Link
        href={`/educational-videos/${slug}`}
        className="inline-flex min-h-10 items-center gap-2 rounded-lg px-2 text-sm font-medium text-slate-400 transition hover:text-white"
      >
        <ArrowLeft size={14} />
        <span>Back to course overview</span>
      </Link>
      <section className="rounded-2xl border border-[#263342] bg-[#17212D] p-8 text-center space-y-4 shadow-sm">
        <div className="mx-auto grid size-14 place-items-center rounded-2xl border border-[#D4AF37]/40 bg-[#D4AF37]/10 text-[#D4AF37]">
          <Lock size={26} />
        </div>
        <h1 className="text-xl font-bold text-white">Course Access Locked</h1>
        <p className="text-sm text-slate-300 max-w-md mx-auto">{message}</p>
        <div className="pt-2">
          <Link
            href={`/educational-videos/${slug}`}
            className="inline-flex items-center justify-center rounded-xl bg-[#D4AF37] px-5 py-2.5 text-xs font-bold text-[#0B0F17] hover:bg-[#e3c04f] transition"
          >
            View Course &amp; Purchase Options
          </Link>
        </div>
      </section>
    </AcademyPageShell>
  );
}

export function LiveCourseOverviewClient({ slug }: { slug: string }) {
  const [course, setCourse] = useState<PreviewCourseItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [entitled, setEntitled] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        // First try authorized full curriculum if user is signed in
        const token = typeof window !== "undefined" ? localStorage.getItem("hulu_token") : null;
        if (token) {
          const learnRes = await fetchBackend(`/academy/learn/${encodeURIComponent(slug)}`);
          if (active && learnRes.ok) {
            const learnData = await learnRes.json();
            if (learnData.course) {
              setCourse(mapApiCourseToPreviewItem(learnData.course).item);
              setEntitled(true);
              setLoading(false);
              return;
            }
          }
        }

        // Fallback to public course overview
        const pubRes = await fetchBackend(`/academy/courses/${encodeURIComponent(slug)}`);
        if (!active) return;
        if (!pubRes.ok) {
          setError("Course not found or currently unavailable.");
          setLoading(false);
          return;
        }
        const pubData = await pubRes.json();
        setCourse(mapApiCourseToPreviewItem(pubData.course).item);
        setLoading(false);
      } catch {
        if (active) {
          setError("Unable to load course details.");
          setLoading(false);
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [slug]);

  if (loading) {
    return (
      <AcademyPageShell className="flex items-center justify-center py-20">
        <Loader2 className="animate-spin text-[#D4AF37]" size={28} />
      </AcademyPageShell>
    );
  }

  if (error || !course) {
    return (
      <AcademyPageShell className="max-w-3xl space-y-4 py-12 text-center">
        <p className="text-sm text-slate-300">{error || "Course not found."}</p>
        <Link
          href="/educational-videos"
          className="inline-flex items-center gap-2 text-sm font-semibold text-[#D4AF37] hover:underline"
        >
          <ArrowLeft size={14} />
          Back to Academy
        </Link>
      </AcademyPageShell>
    );
  }

  return (
    <>
      <CourseOverview course={course} />
      {!entitled && (
        <div className="mx-auto max-w-5xl px-4 pb-8">
          <div className="flex items-center gap-3 rounded-xl border border-[#D4AF37]/35 bg-[#D4AF37]/10 px-4 py-3 text-xs text-slate-200">
            <Lock size={15} className="text-[#D4AF37] shrink-0" />
            <span>
              Course lessons and learning resources are locked until you purchase this course and
              escrow funding is confirmed.
            </span>
          </div>
        </div>
      )}
    </>
  );
}

export function LiveCoursePhaseClient({
  slug,
  phaseNumber,
}: {
  slug: string;
  phaseNumber: number;
}) {
  const [course, setCourse] = useState<PreviewCourseItem | null>(null);
  const [resourcesMap, setResourcesMap] = useState<Record<string, ApiLearningResource[]>>({});
  const [lockedMessage, setLockedMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [downloadingId, setDownloadingId] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetchBackend(`/academy/learn/${encodeURIComponent(slug)}`);
        if (!active) return;
        if (res.status === 401 || res.status === 403) {
          const d = await res.json().catch(() => ({}));
          setLockedMessage(
            d.error || "Purchase this course to unlock phases, video lessons, and class notes."
          );
          setLoading(false);
          return;
        }
        if (!res.ok) {
          setLockedMessage("Course content could not be loaded.");
          setLoading(false);
          return;
        }
        const data = await res.json();
        const mapped = mapApiCourseToPreviewItem(data.course);
        setCourse(mapped.item);
        setResourcesMap(mapped.resourcesByPhaseTopic);
        setLoading(false);
      } catch {
        if (active) {
          setLockedMessage("Network error while verifying course entitlement.");
          setLoading(false);
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [slug]);

  const handleDownloadResource = async (courseId: number, resItem: ApiLearningResource) => {
    setDownloadingId(resItem.id);
    try {
      const res = await fetchBackend(
        `/academy/learn/${courseId}/resources/${resItem.id}/download`
      );
      if (!res.ok) return;
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = resItem.originalFilename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } finally {
      setDownloadingId(null);
    }
  };

  if (loading) {
    return (
      <AcademyPageShell className="flex items-center justify-center py-20">
        <Loader2 className="animate-spin text-[#D4AF37]" size={28} />
      </AcademyPageShell>
    );
  }

  if (lockedMessage || !course) {
    return <LockedAccessCard slug={slug} message={lockedMessage || "Access denied."} />;
  }

  const phase = course.phases?.find((p) => p.phaseNumber === phaseNumber);
  if (!phase) {
    return <LockedAccessCard slug={slug} message="Requested course phase was not found." />;
  }

  const phaseResources = Object.entries(resourcesMap)
    .filter(([key]) => key.startsWith(`${phaseNumber}:`))
    .flatMap(([, items]) => items);

  return (
    <>
      <CourseTopicOverview course={course} phase={phase} courseSlug={slug} />
      {course.courseId && phaseResources.length > 0 && (
        <div className="mx-auto max-w-5xl px-4 pb-10 space-y-2">
          <h2 className="text-sm font-semibold text-white">Authorized Learning Resources</h2>
          <div className="grid gap-2 sm:grid-cols-2">
            {phaseResources.map((r) => (
              <button
                key={r.id}
                type="button"
                disabled={downloadingId === r.id}
                onClick={() => handleDownloadResource(course.courseId!, r)}
                className="flex items-center justify-between gap-3 rounded-xl border border-[#263342] bg-[#17212D] px-4 py-3 text-left text-xs text-slate-200 hover:border-[#D4AF37]/50 transition"
              >
                <span className="flex items-center gap-2 min-w-0">
                  <FileText size={15} className="text-[#D4AF37] shrink-0" />
                  <span className="truncate font-medium">{r.title || r.originalFilename}</span>
                </span>
                <span className="inline-flex items-center gap-1 text-[#159B87] shrink-0 font-semibold">
                  {downloadingId === r.id ? (
                    <Loader2 size={13} className="animate-spin" />
                  ) : (
                    <Download size={13} />
                  )}
                  {r.fileFormat.toUpperCase()}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </>
  );
}

export function LiveCourseVideoClient({
  slug,
  phaseNumber,
  topicNumber,
  videoNumber,
}: {
  slug: string;
  phaseNumber: number;
  topicNumber: number;
  videoNumber: number;
}) {
  const [course, setCourse] = useState<PreviewCourseItem | null>(null);
  const [lockedMessage, setLockedMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetchBackend(`/academy/learn/${encodeURIComponent(slug)}`);
        if (!active) return;
        if (res.status === 401 || res.status === 403) {
          const d = await res.json().catch(() => ({}));
          setLockedMessage(
            d.error || "Purchase this course to unlock video lessons."
          );
          setLoading(false);
          return;
        }
        if (!res.ok) {
          setLockedMessage("Video lesson could not be loaded.");
          setLoading(false);
          return;
        }
        const data = await res.json();
        setCourse(mapApiCourseToPreviewItem(data.course).item);
        setLoading(false);
      } catch {
        if (active) {
          setLockedMessage("Network error while verifying course entitlement.");
          setLoading(false);
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [slug]);

  if (loading) {
    return (
      <AcademyPageShell className="flex items-center justify-center py-20">
        <Loader2 className="animate-spin text-[#D4AF37]" size={28} />
      </AcademyPageShell>
    );
  }

  if (lockedMessage || !course) {
    return <LockedAccessCard slug={slug} message={lockedMessage || "Access denied."} />;
  }

  const phase = course.phases?.find((p) => p.phaseNumber === phaseNumber);
  const topic = phase?.topics[topicNumber - 1];
  const video = topic?.videos[videoNumber - 1];

  if (!phase || !topic || !video) {
    return <LockedAccessCard slug={slug} message="Requested video lesson was not found." />;
  }

  return (
    <CourseTopicVideoPlayer
      course={course}
      courseSlug={slug}
      phase={phase}
      topic={topic}
      videoUrl={video.url}
      videoTitle={video.title}
      topicNumber={topicNumber}
      videoNumber={videoNumber}
    />
  );
}
