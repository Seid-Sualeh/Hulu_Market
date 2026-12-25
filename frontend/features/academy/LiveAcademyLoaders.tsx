"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, CheckCircle2, ChevronLeft, ChevronRight, Download, FileText, Loader2, Lock } from "lucide-react";
import { fetchBackend } from "@/lib/api";
import AcademyPageShell from "./AcademyPageShell";
import CourseOverview from "./CourseOverview";
import CourseTopicOverview from "./CourseTopicOverview";
import TrackedYouTubePlayer from "./TrackedYouTubePlayer";
import type {
  AcademyCategory,
  CourseArtworkVariant,
  PreviewCourseItem,
  PreviewCourseLevel,
  PreviewCoursePhase,
} from "./previewCourses";

interface VideoProgressSummary {
  videoId: number;
  videoNumber: number;
  title: string;
  isWatched: boolean;
  completionPercent: number;
  lastPositionSeconds: number;
  watchedSeconds: number;
}

interface CourseProgressSummary {
  courseId: number;
  slug: string;
  totalVideos: number;
  completedVideos: number;
  remainingVideos: number;
  completionPercent: number;
  phases: Array<{
    phaseId: number;
    phaseNumber: number;
    title: string;
    totalVideos: number;
    completedVideos: number;
    remainingVideos: number;
    completionPercent: number;
    topics: Array<{
      topicId: number;
      topicNumber: number;
      title: string;
      totalVideos: number;
      completedVideos: number;
      remainingVideos: number;
      completionPercent: number;
      videos: VideoProgressSummary[];
    }>;
  }>;
}

interface ApiVideoMeta {
  id: number;
  videoNumber: number;
  title: string;
  youtubeVideoId: string;
  youtubeUrl: string;
}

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
      videos?: Array<{ id?: number; videoNumber?: number; title: string; youtubeVideoId?: string; youtubeUrl: string }>;
      learningResources?: ApiLearningResource[];
    }>;
  }>;
}

function mapApiCourseToPreviewItem(c: ApiCoursePayload): {
  item: PreviewCourseItem;
  resourcesByPhaseTopic: Record<string, ApiLearningResource[]>;
  videosByPhaseTopic: Record<string, ApiVideoMeta[]>;
} {
  const resourcesByPhaseTopic: Record<string, ApiLearningResource[]> = {};
  const videosByPhaseTopic: Record<string, ApiVideoMeta[]> = {};
  const phases: PreviewCoursePhase[] = (c.phases || []).map((p) => ({
    phaseNumber: p.phaseNumber,
    title: p.title,
    shortDescription: p.shortDescription,
    iconKey: p.iconKey || "globe",
    topics: (p.topics || []).map((t, tIdx) => {
      const key = `${p.phaseNumber}:${tIdx + 1}`;
      resourcesByPhaseTopic[key] = t.learningResources || [];
      videosByPhaseTopic[key] = (t.videos || []).map((v, vIdx) => ({
        id: Number(v.id || 0),
        videoNumber: Number(v.videoNumber || vIdx + 1),
        title: v.title,
        youtubeVideoId: String(v.youtubeVideoId || ""),
        youtubeUrl: v.youtubeUrl,
      }));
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
    videosByPhaseTopic,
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
  const [progress, setProgress] = useState<CourseProgressSummary | null>(null);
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
          const [learnRes, progRes] = await Promise.all([
            fetchBackend(`/academy/learn/${encodeURIComponent(slug)}`),
            fetchBackend(`/academy/learn/${encodeURIComponent(slug)}/progress`),
          ]);
          if (active && learnRes.ok) {
            const learnData = await learnRes.json();
            if (progRes.ok) {
              const progData = await progRes.json();
              if (progData.progress) setProgress(progData.progress);
            }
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
      {entitled && progress && (
        <div className="mx-auto max-w-6xl px-4 pb-3">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#263342] bg-[#17212D] px-4 py-3 text-xs">
            <span className="inline-flex items-center gap-2 font-semibold text-white">
              <CheckCircle2 size={15} className="text-[#159B87]" />
              Course Progress: {progress.completedVideos}/{progress.totalVideos} watched (
              {progress.completionPercent}%)
            </span>
            <div className="h-2 w-40 overflow-hidden rounded-full bg-[#0B0F17]">
              <div
                className="h-full rounded-full bg-[#159B87] transition-all"
                style={{ width: `${progress.completionPercent}%` }}
              />
            </div>
          </div>
        </div>
      )}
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
  const [progress, setProgress] = useState<CourseProgressSummary | null>(null);
  const [lockedMessage, setLockedMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [downloadingId, setDownloadingId] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [res, progRes] = await Promise.all([
          fetchBackend(`/academy/learn/${encodeURIComponent(slug)}`),
          fetchBackend(`/academy/learn/${encodeURIComponent(slug)}/progress`),
        ]);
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
        if (progRes.ok) {
          const progData = await progRes.json();
          if (progData.progress) setProgress(progData.progress);
        }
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

  const phaseProgress = progress?.phases.find((p) => p.phaseNumber === phaseNumber);

  return (
    <>
      {phaseProgress && (
        <div className="mx-auto max-w-5xl px-4 pb-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#263342] bg-[#17212D] px-4 py-3 text-xs">
            <span className="font-semibold text-white">
              Phase {phaseNumber} Progress: {phaseProgress.completedVideos}/
              {phaseProgress.totalVideos} watched ({phaseProgress.completionPercent}%)
            </span>
            <div className="h-2 w-36 overflow-hidden rounded-full bg-[#0B0F17]">
              <div
                className="h-full rounded-full bg-[#159B87]"
                style={{ width: `${phaseProgress.completionPercent}%` }}
              />
            </div>
          </div>
          {phaseProgress.topics.some((t) => t.videos.length > 0) && (
            <div className="flex flex-wrap gap-2">
              {phaseProgress.topics.map((t) =>
                t.videos.map((v) => (
                  <Link
                    key={v.videoId}
                    href={`/educational-videos/${slug}/phases/${phaseNumber}/topics/${t.topicNumber}/videos/${v.videoNumber}`}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                      v.isWatched
                        ? "border-[#159B87]/40 bg-[#159B87]/15 text-[#38D4BC]"
                        : "border-rose-500/35 bg-rose-500/10 text-rose-300"
                    }`}
                  >
                    <span
                      className={`size-2 rounded-full ${
                        v.isWatched ? "bg-[#159B87]" : "bg-rose-500"
                      }`}
                    />
                    {v.title}
                  </Link>
                ))
              )}
            </div>
          )}
        </div>
      )}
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
  const [videosMap, setVideosMap] = useState<Record<string, ApiVideoMeta[]>>({});
  const [progress, setProgress] = useState<CourseProgressSummary | null>(null);
  const [lockedMessage, setLockedMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [res, progRes] = await Promise.all([
          fetchBackend(`/academy/learn/${encodeURIComponent(slug)}`),
          fetchBackend(`/academy/learn/${encodeURIComponent(slug)}/progress`),
        ]);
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
        const mapped = mapApiCourseToPreviewItem(data.course);
        setCourse(mapped.item);
        setVideosMap(mapped.videosByPhaseTopic);
        if (progRes.ok) {
          const progData = await progRes.json();
          if (progData.progress) setProgress(progData.progress);
        }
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

  const handleProgressUpdated = useCallback(
    (upd: { videoId: number; isWatched: boolean; completionPercent: number; lastPositionSeconds: number }) => {
      setProgress((prev) => {
        if (!prev) return prev;
        let totalVideos = 0;
        let completedVideos = 0;
        const phases = prev.phases.map((p) => {
          let pTotal = 0;
          let pDone = 0;
          const topics = p.topics.map((t) => {
            const videos = t.videos.map((v) =>
              v.videoId === upd.videoId
                ? {
                    ...v,
                    isWatched: upd.isWatched,
                    completionPercent: upd.completionPercent,
                    lastPositionSeconds: upd.lastPositionSeconds,
                  }
                : v
            );
            const tTotal = videos.length;
            const tDone = videos.filter((v) => v.isWatched).length;
            pTotal += tTotal;
            pDone += tDone;
            return {
              ...t,
              totalVideos: tTotal,
              completedVideos: tDone,
              remainingVideos: Math.max(0, tTotal - tDone),
              completionPercent: tTotal === 0 ? 0 : Math.round((tDone / tTotal) * 100),
              videos,
            };
          });
          totalVideos += pTotal;
          completedVideos += pDone;
          return {
            ...p,
            totalVideos: pTotal,
            completedVideos: pDone,
            remainingVideos: Math.max(0, pTotal - pDone),
            completionPercent: pTotal === 0 ? 0 : Math.round((pDone / pTotal) * 100),
            topics,
          };
        });
        return {
          ...prev,
          totalVideos,
          completedVideos,
          remainingVideos: Math.max(0, totalVideos - completedVideos),
          completionPercent: totalVideos === 0 ? 0 : Math.round((completedVideos / totalVideos) * 100),
          phases,
        };
      });
    },
    []
  );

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
  const key = `${phaseNumber}:${topicNumber}`;
  const videoMeta = videosMap[key]?.[videoNumber - 1];

  if (!phase || !topic || !video) {
    return <LockedAccessCard slug={slug} message="Requested video lesson was not found." />;
  }

  // Build flat lesson list for Previous / Next navigation
  const flatLessons: Array<{ phaseNumber: number; topicNumber: number; videoNumber: number; title: string }> = [];
  for (const p of course.phases || []) {
    p.topics.forEach((t, tIdx) => {
      t.videos.forEach((v, vIdx) => {
        flatLessons.push({
          phaseNumber: p.phaseNumber,
          topicNumber: tIdx + 1,
          videoNumber: vIdx + 1,
          title: v.title,
        });
      });
    });
  }
  const currentIdx = flatLessons.findIndex(
    (l) => l.phaseNumber === phaseNumber && l.topicNumber === topicNumber && l.videoNumber === videoNumber
  );
  const prevLesson = currentIdx > 0 ? flatLessons[currentIdx - 1] : null;
  const nextLesson = currentIdx >= 0 && currentIdx < flatLessons.length - 1 ? flatLessons[currentIdx + 1] : null;

  const currentPhaseProg = progress?.phases.find((p) => p.phaseNumber === phaseNumber);
  const currentTopicProg = currentPhaseProg?.topics[topicNumber - 1];
  const currentVideoProg = videoMeta
    ? currentTopicProg?.videos.find((v) => v.videoId === videoMeta.id)
    : undefined;

  return (
    <AcademyPageShell className="max-w-5xl space-y-6 sm:space-y-8">
      <nav aria-label="Video navigation" className="flex flex-wrap items-center gap-2 text-sm">
        <Link href="/educational-videos" className="text-slate-400 transition hover:text-white">
          Courses
        </Link>
        <ChevronRight size={14} className="text-slate-400" aria-hidden="true" />
        <Link href={`/educational-videos/${slug}`} className="text-slate-400 transition hover:text-white">
          Phases
        </Link>
        <ChevronRight size={14} className="text-slate-400" aria-hidden="true" />
        <Link
          href={`/educational-videos/${slug}/phases/${phaseNumber}`}
          className="inline-flex min-h-10 items-center gap-1 font-medium text-slate-300 transition hover:text-white"
        >
          <ArrowLeft size={14} aria-hidden="true" />
          Phase {phaseNumber}
        </Link>
      </nav>

      <section className="space-y-5">
        <h1 className="text-2xl font-bold text-white sm:text-3xl">{topic.title}</h1>

        {course.courseId && videoMeta && videoMeta.id > 0 && videoMeta.youtubeVideoId ? (
          <TrackedYouTubePlayer
            courseId={course.courseId}
            videoId={videoMeta.id}
            youtubeVideoId={videoMeta.youtubeVideoId}
            title={video.title}
            initialPositionSeconds={currentVideoProg?.lastPositionSeconds ?? 0}
            initialIsWatched={currentVideoProg?.isWatched ?? false}
            initialCompletionPercent={currentVideoProg?.completionPercent ?? 0}
            onProgressUpdated={handleProgressUpdated}
          />
        ) : (
          <div className="rounded-2xl border border-[#263342] bg-[#17212D] p-6 text-sm text-slate-300">
            Video player unavailable for this lesson.
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#263342] bg-[#17212D] p-4">
          {prevLesson ? (
            <Link
              href={`/educational-videos/${slug}/phases/${prevLesson.phaseNumber}/topics/${prevLesson.topicNumber}/videos/${prevLesson.videoNumber}`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#263342] bg-[#0B0F17] px-3 py-2 text-xs font-semibold text-slate-200 hover:border-[#D4AF37]/50"
            >
              <ChevronLeft size={14} />
              Previous Lesson
            </Link>
          ) : (
            <span />
          )}
          {progress && (
            <span className="text-xs font-semibold text-slate-300">
              Course: {progress.completedVideos}/{progress.totalVideos} watched ({progress.completionPercent}%)
            </span>
          )}
          {nextLesson ? (
            <Link
              href={`/educational-videos/${slug}/phases/${nextLesson.phaseNumber}/topics/${nextLesson.topicNumber}/videos/${nextLesson.videoNumber}`}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#D4AF37] px-3 py-2 text-xs font-bold text-[#0B0F17] hover:bg-[#e3c04f]"
            >
              Next Lesson
              <ChevronRight size={14} />
            </Link>
          ) : (
            <span />
          )}
        </div>

        <div className="rounded-xl border border-[#263342] bg-[#17212D] p-5 sm:p-6">
          <p className="text-xs font-semibold text-slate-400">
            {course.title} · Phase {phaseNumber}
          </p>
          <h2 className="mt-1 text-lg font-semibold text-white sm:text-xl">{video.title}</h2>
          {currentTopicProg && (
            <ul className="mt-4 divide-y divide-[#263342]">
              {currentTopicProg.videos.map((v) => (
                <li key={v.videoId}>
                  <Link
                    href={`/educational-videos/${slug}/phases/${phaseNumber}/topics/${topicNumber}/videos/${v.videoNumber}`}
                    className="flex items-center justify-between gap-3 py-3 text-xs transition hover:text-[#38D4BC]"
                  >
                    <span className="inline-flex items-center gap-2 font-medium text-slate-200">
                      <span
                        className={`size-2.5 rounded-full ${
                          v.isWatched ? "bg-[#159B87]" : "bg-rose-500"
                        }`}
                      />
                      {v.title}
                    </span>
                    <span className={v.isWatched ? "text-[#38D4BC] font-bold" : "text-rose-400"}>
                      {v.isWatched ? "Watched" : "Unwatched"}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </AcademyPageShell>
  );
}
