"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  FileText,
  GraduationCap,
  Layers,
  Loader2,
  Pencil,
  Play,
  Plus,
  Save,
  Send,
  ShieldAlert,
  Trash2,
  Upload,
} from "lucide-react";
import { fetchBackend, resolveImageUrl } from "@/lib/api";

interface ResourceItem {
  id: number;
  title: string;
  originalFilename: string;
  fileFormat: string;
  fileSizeBytes: number;
}

interface VideoItem {
  id: number;
  videoNumber: number;
  title: string;
  description: string | null;
  url: string;
  youtubeVideoId: string;
}

interface TopicItem {
  id: number;
  topicNumber: number;
  title: string;
  description: string | null;
  videos: VideoItem[];
  resources: ResourceItem[];
}

interface PhaseItem {
  id: number;
  phaseNumber: number;
  title: string;
  shortDescription: string;
  iconKey: "globe" | "code" | "layout" | "server" | "rocket";
  coverImageUrl?: string | null;
  topics: TopicItem[];
}

interface CourseDetail {
  id: number;
  title: string;
  slug: string;
  category: string;
  shortDescription: string;
  summary: string;
  learningObjectives: string[];
  level: "Beginner" | "Intermediate" | "Advanced";
  language: string;
  duration: string;
  artworkVariant: string;
  coverImageUrl?: string | null;
  price: number;
  status: string;
  hasEditableUpdateDraft?: boolean;
  hasPendingSubmission?: boolean;
  latestRejectionReason?: string | null;
  phases?: PhaseItem[];
}

const ARTWORK_OPTIONS = [
  "web",
  "fullstack",
  "mobile",
  "design",
  "programming",
  "database",
  "language",
  "math",
  "digital",
  "business",
  "academic",
  "health",
  "islamic",
] as const;

const ICON_OPTIONS = ["globe", "code", "layout", "server", "rocket"] as const;
const OTHER_CATEGORY = "Other";

export default function AcademyCourseAuthoringForm({
  selectedCourseId,
}: {
  selectedCourseId?: number | null;
}) {
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [isApprovedInstructor, setIsApprovedInstructor] = useState(false);
  const [authMessage, setAuthMessage] = useState<string | null>(null);

  const [categories, setCategories] = useState<string[]>([]);
  const [myCourses, setMyCourses] = useState<CourseDetail[]>([]);
  const [activeCourse, setActiveCourse] = useState<CourseDetail | null>(null);

  // Course info form fields
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("");
  const [otherCourseCategory, setOtherCourseCategory] = useState("");
  const [shortDescription, setShortDescription] = useState("");
  const [summary, setSummary] = useState("");
  const [objectivesText, setObjectivesText] = useState("");
  const [level, setLevel] = useState<"Beginner" | "Intermediate" | "Advanced">("Beginner");
  const [language, setLanguage] = useState("English");
  const [duration, setDuration] = useState("");
  const [artworkVariant, setArtworkVariant] = useState<string>("web");
  const [coverImageUrl, setCoverImageUrl] = useState<string>("");
  const [uploadingCourseCover, setUploadingCourseCover] = useState(false);
  const [price, setPrice] = useState("");
  const [ownershipDeclared, setOwnershipDeclared] = useState(false);

  // Status feedback
  const [savingCourse, setSavingCourse] = useState(false);
  const [submittingCourse, setSubmittingCourse] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);

  // Curriculum creator states
  const [expandedPhaseId, setExpandedPhaseId] = useState<number | null>(null);
  const [newPhaseTitle, setNewPhaseTitle] = useState("");
  const [newPhaseDesc, setNewPhaseDesc] = useState("");
  const [newPhaseIcon, setNewPhaseIcon] = useState<(typeof ICON_OPTIONS)[number]>("globe");
  const [newPhaseCoverUrl, setNewPhaseCoverUrl] = useState<string>("");
  const [uploadingPhaseCover, setUploadingPhaseCover] = useState(false);

  const uploadCoverImage = async (file: File): Promise<string | null> => {
    const allowed = ["image/jpeg", "image/png", "image/webp", "image/gif"];
    if (!allowed.includes(file.type)) {
      setFormError("Cover image must be a JPG, PNG, WebP, or GIF file.");
      return null;
    }
    if (file.size > 5 * 1024 * 1024) {
      setFormError("Cover image must be 5 MB or smaller.");
      return null;
    }
    const fd = new FormData();
    fd.append("file", file);
    try {
      const res = await fetchBackend("/upload/academy-cover", {
        method: "POST",
        body: fd,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.url) {
        setFormError(data.error || "Failed to upload cover image. Please try again.");
        return null;
      }
      setFormError(null);
      return String(data.url);
    } catch {
      setFormError("Cover image upload failed. Check your connection and try again.");
      return null;
    }
  };

  const [topicDrafts, setTopicDrafts] = useState<Record<number, { title: string; description: string }>>({});
  const [videoDrafts, setVideoDrafts] = useState<Record<number, { title: string; url: string; description: string }>>({});
  const [resourceTitles, setResourceTitles] = useState<Record<number, string>>({});
  const [editingPhase, setEditingPhase] = useState<PhaseItem | null>(null);
  const [editingTopic, setEditingTopic] = useState<TopicItem | null>(null);
  const [editingVideo, setEditingVideo] = useState<VideoItem | null>(null);
  const [editingResource, setEditingResource] = useState<ResourceItem | null>(null);
  const [resourceReplacementFiles, setResourceReplacementFiles] = useState<Record<number, File | null>>({});
  const [changeSummary, setChangeSummary] = useState("");
  const [updateType, setUpdateType] = useState<"correction" | "scope_expansion">("correction");
  const [submissionHistory, setSubmissionHistory] = useState<Array<{
    versionNumber: number;
    moderationStatus: string;
    changeSummary: string | null;
    rejectionReason: string | null;
  }>>([]);

  const populateForm = useCallback((course: CourseDetail | null) => {
    if (!course) {
      setTitle("");
      setCategory(categories.find((cat) => cat !== OTHER_CATEGORY) || "");
      setOtherCourseCategory("");
      setShortDescription("");
      setSummary("");
      setObjectivesText("");
      setLevel("Beginner");
      setLanguage("English");
      setDuration("");
      setArtworkVariant("web");
      setCoverImageUrl("");
      setPrice("");
      setOwnershipDeclared(false);
      return;
    }
    setTitle(course.title || "");
    setCategory(course.category || "");
    setOtherCourseCategory("");
    setShortDescription(course.shortDescription || "");
    setSummary(course.summary || "");
    setObjectivesText(Array.isArray(course.learningObjectives) ? course.learningObjectives.join("\n") : "");
    setLevel(course.level || "Beginner");
    setLanguage(course.language || "English");
    setDuration(course.duration || "");
    setArtworkVariant(course.artworkVariant || "web");
    setCoverImageUrl(course.coverImageUrl || "");
    setPrice(String(course.price ?? ""));
    setOwnershipDeclared(true);
  }, [categories]);

  const loadCourseDetails = useCallback(async (courseId: number) => {
    const res = await fetchBackend(`/academy/instructor/courses/${courseId}`);
    if (!res.ok) return null;
    const data = await res.json();
    if (data.course) {
      setActiveCourse(data.course);
      populateForm(data.course);
      const historyRes = await fetchBackend(`/academy/instructor/courses/${courseId}/submissions`);
      if (historyRes.ok) {
        const historyData = await historyRes.json();
        setSubmissionHistory(Array.isArray(historyData.versions) ? historyData.versions : []);
      } else {
        setSubmissionHistory([]);
      }
      if (data.course.phases?.length) {
        setExpandedPhaseId((current) => current || data.course.phases[0].id);
      }
      return data.course as CourseDetail;
    }
    return null;
  }, [populateForm]);

  useEffect(() => {
    if (selectedCourseId) {
      // Load the course selected from the instructor overview into the editor.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      void loadCourseDetails(selectedCourseId);
    }
  }, [selectedCourseId, loadCourseDetails]);

  const loadInitial = useCallback(async () => {
    setCheckingAuth(true);
    setFormError(null);
    const token = typeof window !== "undefined" ? localStorage.getItem("hulu_token") : null;
    if (!token) {
      setIsApprovedInstructor(false);
      setAuthMessage("Please sign in with an approved instructor account to create Academy courses.");
      setCheckingAuth(false);
      return;
    }

    try {
      const [meRes, catRes] = await Promise.all([
        fetchBackend("/academy/instructor/me"),
        fetchBackend("/academy/categories"),
      ]);
      if (catRes.ok) {
        const catData = await catRes.json();
        if (Array.isArray(catData.categories)) {
          setCategories(catData.categories);
          setCategory((prev) => prev || catData.categories[0] || "");
        }
      }

      if (!meRes.ok) {
        const meErr = await meRes.json().catch(() => ({}));
        setIsApprovedInstructor(false);
        setAuthMessage(
          meErr.error ||
            "Only approved, active Hulu Market Academy instructors can create and submit courses."
        );
        setCheckingAuth(false);
        return;
      }

      setIsApprovedInstructor(true);
      const listRes = await fetchBackend("/academy/instructor/courses");
      if (listRes.ok) {
        const listData = await listRes.json();
        setMyCourses(Array.isArray(listData.courses) ? listData.courses : []);
      }
    } catch {
      setAuthMessage("Unable to verify instructor status right now. Please try again.");
    } finally {
      setCheckingAuth(false);
    }
  }, []);

  useEffect(() => {
    // Load the instructor's authoring data when the form mounts.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadInitial();
  }, [loadInitial]);

  const refreshActive = async (courseId: number) => {
    await loadCourseDetails(courseId);
    const listRes = await fetchBackend("/academy/instructor/courses");
    if (listRes.ok) {
      const listData = await listRes.json();
      setMyCourses(Array.isArray(listData.courses) ? listData.courses : []);
    }
  };

  const handleSaveCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingCourse) return;
    setFormError(null);
    setFormSuccess(null);

    const objectives = objectivesText
      .split("\n")
      .map((s) => s.trim())
      .filter((s) => s.length >= 3);

    const numPrice = Number(price);
    if (title.trim().length < 4) {
      setFormError("Course title must be at least 4 characters.");
      return;
    }
    if (shortDescription.trim().length < 15) {
      setFormError("Short description must be at least 15 characters.");
      return;
    }
    if (summary.trim().length < 20) {
      setFormError("Course summary must be at least 20 characters.");
      return;
    }
    if (objectives.length === 0) {
      setFormError("Please enter at least one learning objective (one per line, min 3 characters).");
      return;
    }
    const courseCategory =
      category === OTHER_CATEGORY ? otherCourseCategory.trim() : category.trim();
    if (courseCategory.length < 2 || courseCategory.length > 80) {
      setFormError(
        category === OTHER_CATEGORY
          ? "Enter your custom course category (2–80 characters)."
          : "Please choose a valid course category."
      );
      return;
    }
    if (!Number.isFinite(numPrice) || numPrice <= 0) {
      setFormError("Please enter a valid positive course price (ETB).");
      return;
    }
    if (!coverImageUrl.trim()) {
      setFormError("A course cover image is mandatory. Please upload a cover image before saving.");
      return;
    }
    if (!activeCourse && !ownershipDeclared) {
      setFormError("You must confirm the content ownership declaration.");
      return;
    }

    setSavingCourse(true);
    try {
      const payload = {
        title: title.trim(),
        category: courseCategory,
        shortDescription: shortDescription.trim(),
        summary: summary.trim(),
        learningObjectives: objectives,
        level,
        language: language.trim(),
        duration: duration.trim(),
        artworkVariant,
        coverImageUrl: coverImageUrl.trim(),
        price: numPrice,
        ownershipDeclared: true,
      };

      const res = activeCourse
        ? await fetchBackend(`/academy/instructor/courses/${activeCourse.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          })
        : await fetchBackend("/academy/instructor/courses", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFormError(data.error || "Failed to save course draft.");
        return;
      }

      const savedId = Number(data.course?.id || activeCourse?.id);
      if (savedId) {
        await refreshActive(savedId);
      }
      setFormSuccess(
        activeCourse
          ? "Course draft updated."
          : "Course draft created! Now add phases, topics, YouTube videos, and learning resources below."
      );
    } catch {
      setFormError("Network error while saving course draft.");
    } finally {
      setSavingCourse(false);
    }
  };

  const canEdit =
    !activeCourse ||
    activeCourse.status === "draft" ||
    activeCourse.status === "rejected" ||
    (activeCourse.status === "active" &&
      activeCourse.hasEditableUpdateDraft === true &&
      activeCourse.hasPendingSubmission !== true);

  const handleStartUpdateDraft = async () => {
    if (!activeCourse || busyKey) return;
    setBusyKey("update-draft");
    setFormError(null);
    try {
      const res = await fetchBackend(`/academy/instructor/courses/${activeCourse.id}/update-draft`, {
        method: "POST",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFormError(data.error || "Unable to start an update draft.");
        return;
      }
      setFormSuccess(`Update draft v${data.version?.versionNumber ?? ""} is ready to edit.`);
      await refreshActive(activeCourse.id);
    } finally {
      setBusyKey(null);
    }
  };

  const handleAddPhase = async () => {
    if (!activeCourse || busyKey) return;
    setFormError(null);
    if (newPhaseTitle.trim().length < 3 || newPhaseDesc.trim().length < 5) {
      setFormError("Phase title (min 3 chars) and short description (min 5 chars) are required.");
      return;
    }
    if (!newPhaseCoverUrl.trim()) {
      setFormError("A phase cover image is mandatory. Please upload a phase image before adding the phase.");
      return;
    }
    setBusyKey("add-phase");
    try {
      const res = await fetchBackend(`/academy/instructor/courses/${activeCourse.id}/phases`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: newPhaseTitle.trim(),
          shortDescription: newPhaseDesc.trim(),
          iconKey: newPhaseIcon,
          coverImageUrl: newPhaseCoverUrl.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFormError(data.error || "Failed to add phase.");
        return;
      }
      setNewPhaseTitle("");
      setNewPhaseDesc("");
      setNewPhaseCoverUrl("");
      setExpandedPhaseId(data.phase?.id ?? null);
      await refreshActive(activeCourse.id);
    } catch {
      setFormError("Network error while adding the phase. Please try again.");
    } finally {
      setBusyKey(null);
    }
  };

  const handleMovePhase = async (index: number, dir: -1 | 1) => {
    if (!activeCourse?.phases || busyKey) return;
    const list = [...activeCourse.phases];
    const target = index + dir;
    if (target < 0 || target >= list.length) return;
    [list[index], list[target]] = [list[target], list[index]];
    setBusyKey(`move-phase-${list[index].id}`);
    try {
      await fetchBackend(`/academy/instructor/courses/${activeCourse.id}/phases/reorder`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderedPhaseIds: list.map((p) => p.id) }),
      });
      await refreshActive(activeCourse.id);
    } finally {
      setBusyKey(null);
    }
  };

  const handleDeletePhase = async (phaseId: number) => {
    if (!activeCourse || busyKey) return;
    setBusyKey(`del-phase-${phaseId}`);
    try {
      const res = await fetchBackend(`/academy/instructor/courses/${activeCourse.id}/phases/${phaseId}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        setFormError(d.error || "Failed to delete phase.");
        return;
      }
      await refreshActive(activeCourse.id);
    } finally {
      setBusyKey(null);
    }
  };

  const handleAddTopic = async (phaseId: number) => {
    if (!activeCourse || busyKey) return;
    const draft = topicDrafts[phaseId] || { title: "", description: "" };
    if (draft.title.trim().length < 3) {
      setFormError("Topic title must be at least 3 characters.");
      return;
    }
    setBusyKey(`add-topic-${phaseId}`);
    setFormError(null);
    try {
      const res = await fetchBackend(
        `/academy/instructor/courses/${activeCourse.id}/phases/${phaseId}/topics`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: draft.title.trim(),
            description: draft.description.trim() || undefined,
          }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFormError(data.error || "Failed to add topic.");
        return;
      }
      setTopicDrafts((prev) => ({ ...prev, [phaseId]: { title: "", description: "" } }));
      await refreshActive(activeCourse.id);
    } finally {
      setBusyKey(null);
    }
  };

  const handleDeleteTopic = async (topicId: number) => {
    if (!activeCourse || busyKey) return;
    setBusyKey(`del-topic-${topicId}`);
    try {
      await fetchBackend(`/academy/instructor/courses/${activeCourse.id}/topics/${topicId}`, {
        method: "DELETE",
      });
      await refreshActive(activeCourse.id);
    } finally {
      setBusyKey(null);
    }
  };

  const handleAddVideo = async (topicId: number) => {
    if (!activeCourse || busyKey) return;
    const draft = videoDrafts[topicId] || { title: "", url: "", description: "" };
    if (draft.title.trim().length < 3) {
      setFormError("Video title must be at least 3 characters.");
      return;
    }
    if (!draft.url.trim()) {
      setFormError("A valid YouTube URL is required.");
      return;
    }
    setBusyKey(`add-video-${topicId}`);
    setFormError(null);
    try {
      const res = await fetchBackend(
        `/academy/instructor/courses/${activeCourse.id}/topics/${topicId}/videos`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: draft.title.trim(),
            url: draft.url.trim(),
            description: draft.description.trim() || undefined,
          }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFormError(data.error || "Failed to add YouTube video. Please check the URL format.");
        return;
      }
      setVideoDrafts((prev) => ({ ...prev, [topicId]: { title: "", url: "", description: "" } }));
      await refreshActive(activeCourse.id);
    } finally {
      setBusyKey(null);
    }
  };

  const handleDeleteVideo = async (videoId: number) => {
    if (!activeCourse || busyKey) return;
    setBusyKey(`del-video-${videoId}`);
    try {
      await fetchBackend(`/academy/instructor/courses/${activeCourse.id}/videos/${videoId}`, {
        method: "DELETE",
      });
      await refreshActive(activeCourse.id);
    } finally {
      setBusyKey(null);
    }
  };

  const handleSavePhase = async () => {
    if (!activeCourse || !editingPhase || busyKey) return;
    setBusyKey(`save-phase-${editingPhase.id}`);
    try {
      const res = await fetchBackend(
        `/academy/instructor/courses/${activeCourse.id}/phases/${editingPhase.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: editingPhase.title,
            shortDescription: editingPhase.shortDescription,
            iconKey: editingPhase.iconKey,
            coverImageUrl: editingPhase.coverImageUrl,
          }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFormError(data.error || "Failed to update phase.");
        return;
      }
      setEditingPhase(null);
      await refreshActive(activeCourse.id);
    } finally {
      setBusyKey(null);
    }
  };

  const handleSaveTopic = async () => {
    if (!activeCourse || !editingTopic || busyKey) return;
    setBusyKey(`save-topic-${editingTopic.id}`);
    try {
      const res = await fetchBackend(
        `/academy/instructor/courses/${activeCourse.id}/topics/${editingTopic.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title: editingTopic.title, description: editingTopic.description }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFormError(data.error || "Failed to update topic.");
        return;
      }
      setEditingTopic(null);
      await refreshActive(activeCourse.id);
    } finally {
      setBusyKey(null);
    }
  };

  const handleSaveVideo = async () => {
    if (!activeCourse || !editingVideo || busyKey) return;
    setBusyKey(`save-video-${editingVideo.id}`);
    try {
      const res = await fetchBackend(
        `/academy/instructor/courses/${activeCourse.id}/videos/${editingVideo.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: editingVideo.title,
            url: editingVideo.url,
            description: editingVideo.description,
          }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFormError(data.error || "Failed to update video.");
        return;
      }
      setEditingVideo(null);
      await refreshActive(activeCourse.id);
    } finally {
      setBusyKey(null);
    }
  };

  const handleSaveResourceTitle = async () => {
    if (!activeCourse || !editingResource || busyKey) return;
    setBusyKey(`save-resource-${editingResource.id}`);
    try {
      const res = await fetchBackend(
        `/academy/instructor/courses/${activeCourse.id}/resources/${editingResource.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title: editingResource.title }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFormError(data.error || "Failed to update resource title.");
        return;
      }
      setEditingResource(null);
      await refreshActive(activeCourse.id);
    } finally {
      setBusyKey(null);
    }
  };

  const handleUploadResource = async (
    topicId: number,
    file: File | null,
    replaceResourceId?: number
  ) => {
    if (!activeCourse || !file || busyKey) return;
    setFormError(null);
    const lower = file.name.toLowerCase();
    if (lower.endsWith(".zip") || (!lower.endsWith(".pdf") && !lower.endsWith(".doc") && !lower.endsWith(".docx"))) {
      setFormError("Only PDF, DOC, and DOCX files are allowed. ZIP uploads are prohibited.");
      return;
    }

    setBusyKey(`upload-res-${topicId}`);
    try {
      const formData = new FormData();
      formData.append("file", file);
      if (replaceResourceId) formData.append("replaceResourceId", String(replaceResourceId));
      const customTitle = (replaceResourceId === editingResource?.id
        ? editingResource?.title
        : resourceTitles[topicId])?.trim();
      if (customTitle) formData.append("title", customTitle);

      const res = await fetchBackend(
        `/academy/instructor/courses/${activeCourse.id}/topics/${topicId}/resources`,
        {
          method: "POST",
          body: formData,
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFormError(data.error || "Failed to upload learning resource.");
        return;
      }
      setResourceTitles((prev) => ({ ...prev, [topicId]: "" }));
      setFormSuccess(
        replaceResourceId
          ? `Replaced the resource file with "${file.name}" securely.`
          : `Uploaded "${file.name}" securely.`
      );
      if (replaceResourceId) {
        setEditingResource(null);
        setResourceReplacementFiles((current) => {
          const next = { ...current };
          delete next[replaceResourceId];
          return next;
        });
      }
      await refreshActive(activeCourse.id);
    } finally {
      setBusyKey(null);
    }
  };

  const handleDeleteResource = async (resourceId: number) => {
    if (!activeCourse || busyKey) return;
    setBusyKey(`del-res-${resourceId}`);
    try {
      await fetchBackend(`/academy/instructor/courses/${activeCourse.id}/resources/${resourceId}`, {
        method: "DELETE",
      });
      await refreshActive(activeCourse.id);
    } finally {
      setBusyKey(null);
    }
  };

  const reorderItems = async (
    url: string,
    bodyKey: string,
    orderedIds: number[],
    busy: string
  ) => {
    if (!activeCourse || busyKey) return;
    setBusyKey(busy);
    try {
      const res = await fetchBackend(url, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ [bodyKey]: orderedIds }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFormError(data.error || "Unable to reorder curriculum.");
        return;
      }
      await refreshActive(activeCourse.id);
    } finally {
      setBusyKey(null);
    }
  };

  const handleMoveTopic = (phaseId: number, index: number, direction: -1 | 1) => {
    if (!activeCourse) return;
    const topics = [...(activeCourse.phases?.find((phase) => phase.id === phaseId)?.topics ?? [])];
    const target = index + direction;
    if (target < 0 || target >= topics.length) return;
    [topics[index], topics[target]] = [topics[target], topics[index]];
    void reorderItems(
      `/academy/instructor/courses/${activeCourse.id}/phases/${phaseId}/topics/reorder`,
      "orderedTopicIds",
      topics.map((topic) => topic.id),
      `move-topic-${topics[target].id}`
    );
  };

  const handleMoveVideo = (topicId: number, videos: VideoItem[], index: number, direction: -1 | 1) => {
    if (!activeCourse) return;
    const ordered = [...videos];
    const target = index + direction;
    if (target < 0 || target >= ordered.length) return;
    [ordered[index], ordered[target]] = [ordered[target], ordered[index]];
    void reorderItems(
      `/academy/instructor/courses/${activeCourse.id}/topics/${topicId}/videos/reorder`,
      "orderedVideoIds",
      ordered.map((video) => video.id),
      `move-video-${ordered[target].id}`
    );
  };

  const handleMoveResource = (
    topicId: number,
    resources: ResourceItem[],
    index: number,
    direction: -1 | 1
  ) => {
    if (!activeCourse) return;
    const ordered = [...resources];
    const target = index + direction;
    if (target < 0 || target >= ordered.length) return;
    [ordered[index], ordered[target]] = [ordered[target], ordered[index]];
    void reorderItems(
      `/academy/instructor/courses/${activeCourse.id}/topics/${topicId}/resources/reorder`,
      "orderedResourceIds",
      ordered.map((resource) => resource.id),
      `move-resource-${ordered[target].id}`
    );
  };

  const handleSubmitForReview = async () => {
    if (!activeCourse || submittingCourse) return;
    setFormError(null);
    setFormSuccess(null);
    if (!activeCourse.coverImageUrl?.trim()) {
      setFormError("Upload a course cover image before submitting this course for review.");
      return;
    }
    const phaseWithoutCover = (activeCourse.phases || []).find(
      (phase) => !phase.coverImageUrl?.trim()
    );
    if (phaseWithoutCover) {
      setFormError(
        `Upload a cover image for Phase ${phaseWithoutCover.phaseNumber} before submitting this course.`
      );
      return;
    }
    if (activeCourse.status === "active" && changeSummary.trim().length < 10) {
      setFormError("Describe this update in at least 10 characters before submitting.");
      return;
    }
    setSubmittingCourse(true);
    try {
      const isApprovedUpdate = activeCourse.status === "active";
      const res = await fetchBackend(
        `/academy/instructor/courses/${activeCourse.id}/${isApprovedUpdate ? "versions" : "submit"}`,
        {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          isApprovedUpdate
            ? { updateType, changeSummary: changeSummary.trim() }
            : {}
        ),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFormError(data.error || "Course could not be submitted for review yet.");
        return;
      }
      setFormSuccess(
        isApprovedUpdate
          ? "Course update submitted for admin review. Buyers keep the current approved course until approval."
          : "Course submitted for admin review! It will remain unpublished until approved by an administrator."
      );
      setChangeSummary("");
      await refreshActive(activeCourse.id);
    } finally {
      setSubmittingCourse(false);
    }
  };

  if (checkingAuth) {
    return (
      <div className="flex justify-center rounded-2xl border border-[#263342] bg-[#111923] p-12">
        <Loader2 className="animate-spin text-[#D4AF37]" size={26} />
      </div>
    );
  }

  if (!isApprovedInstructor) {
    return (
      <div className="rounded-2xl border border-[#D4AF37]/35 bg-[#111923] p-8 text-center space-y-4">
        <ShieldAlert size={30} className="mx-auto text-[#D4AF37]" />
        <h2 className="text-lg font-bold text-white">Approved Instructor Required</h2>
        <p className="text-sm text-slate-300 max-w-lg mx-auto">{authMessage}</p>
        <div className="flex flex-wrap justify-center gap-3">
          <Link
            href="/dashboard?section=academy"
            className="inline-flex items-center gap-2 rounded-xl bg-[#D4AF37] px-5 py-2.5 text-xs font-bold text-[#0B0F17] hover:bg-[#e3c04f]"
          >
            <GraduationCap size={15} />
            <span>Become an Instructor / Check Status</span>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div id="academy-course-authoring" className="space-y-6 rounded-2xl border border-[#D4AF37]/25 bg-[#111923] p-4 sm:p-6 text-slate-100">
      {/* Header & Draft Selector */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#263342] pb-4">
        <div className="flex items-center gap-3">
          <div className="grid size-10 place-items-center rounded-xl border border-[#D4AF37]/40 bg-[#D4AF37]/15 text-[#D4AF37]">
            <GraduationCap size={20} />
          </div>
          <div>
            <h2 className="text-base font-bold text-white">Academy Course Authoring</h2>
            <p className="text-xs text-slate-400">
              Create drafts, build phases &amp; topics, attach YouTube lessons and PDF/DOC/DOCX notes.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {myCourses.length > 0 && (
            <select
              aria-label="Select existing course"
              value={activeCourse?.id ?? ""}
              onChange={(e) => {
                const val = Number(e.target.value);
                if (!val) {
                  setActiveCourse(null);
                  populateForm(null);
                  setSubmissionHistory([]);
                } else {
                  void loadCourseDetails(val);
                }
              }}
              className="rounded-xl border border-[#263342] bg-[#0B0F17] px-3 py-2 text-xs text-white"
            >
              <option value="">+ New Draft Course</option>
              {myCourses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title} ({c.status})
                </option>
              ))}
            </select>
          )}
          <Link
            href="/dashboard?section=academy"
            className="rounded-xl border border-white/15 px-3 py-2 text-xs font-semibold text-slate-200 hover:border-[#D4AF37]/50"
          >
            Main Dashboard
          </Link>
        </div>
      </div>

      {activeCourse?.status === "active" && activeCourse.hasPendingSubmission && (
        <div className="rounded-xl border border-[#D4AF37]/40 bg-[#D4AF37]/10 px-4 py-3 text-xs text-amber-200">
          An update is awaiting admin approval. The currently approved curriculum remains available to buyers, and editing is locked until review finishes.
        </div>
      )}
      {activeCourse?.status === "active" &&
        !activeCourse.hasEditableUpdateDraft &&
        !activeCourse.hasPendingSubmission && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#159B87]/35 bg-[#159B87]/10 p-4">
            <p className="text-xs text-slate-200">
              Start an editable version to propose curriculum updates. Buyers retain access to the approved version until an administrator approves your changes.
            </p>
            <button
              type="button"
              onClick={() => void handleStartUpdateDraft()}
              disabled={busyKey === "update-draft"}
              className="inline-flex items-center gap-2 rounded-lg bg-[#159B87] px-4 py-2 text-xs font-bold text-white disabled:opacity-60"
            >
              {busyKey === "update-draft" ? <Loader2 size={13} className="animate-spin" /> : <Plus size={13} />}
              Start / Resume Update Draft
            </button>
          </div>
        )}

      {formSuccess && (
        <div role="status" className="rounded-xl border border-[#159B87]/40 bg-[#159B87]/15 px-4 py-3 text-xs font-semibold text-[#38D4BC]">
          {formSuccess}
        </div>
      )}
      {formError && (
        <div role="alert" className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs font-semibold text-rose-300">
          {formError}
        </div>
      )}
      {activeCourse?.latestRejectionReason && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
          <strong>Admin Rejection Reason:</strong> {activeCourse.latestRejectionReason}
        </div>
      )}
      {submissionHistory.length > 0 && (
        <details className="rounded-xl border border-[#263342] bg-[#0B0F17] p-3">
          <summary className="cursor-pointer text-xs font-bold text-slate-200">
            Version and approval history ({submissionHistory.length})
          </summary>
          <div className="mt-3 space-y-2">
            {submissionHistory.map((version) => (
              <div key={version.versionNumber} className="rounded-lg border border-[#263342] p-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-white">v{version.versionNumber}</span>
                  <span className={`font-bold uppercase ${version.moderationStatus === "approved" ? "text-[#38D4BC]" : version.moderationStatus === "rejected" ? "text-rose-300" : "text-[#D4AF37]"}`}>
                    {version.moderationStatus.replace("_", " ")}
                  </span>
                </div>
                {version.changeSummary && <p className="mt-1 text-slate-300">{version.changeSummary}</p>}
                {version.rejectionReason && <p className="mt-1 text-rose-300">Rejection reason: {version.rejectionReason}</p>}
              </div>
            ))}
          </div>
        </details>
      )}
      {canEdit && activeCourse?.status === "active" && (
        <div className="grid gap-3 sm:grid-cols-3 rounded-xl border border-[#263342] bg-[#0B0F17] p-3">
          <label className="space-y-1 text-xs text-slate-300">
            Update type
            <select
              value={updateType}
              onChange={(event) => setUpdateType(event.target.value as "correction" | "scope_expansion")}
              className="w-full rounded-lg border border-[#263342] bg-[#111923] px-3 py-2 text-xs text-white"
            >
              <option value="correction">Correction / improvement</option>
              <option value="scope_expansion">In-scope curriculum expansion</option>
            </select>
          </label>
          <label className="space-y-1 text-xs text-slate-300 sm:col-span-2">
            Update summary * (10–1000 characters)
            <input
              value={changeSummary}
              onChange={(event) => setChangeSummary(event.target.value)}
              maxLength={1000}
              className="w-full rounded-lg border border-[#263342] bg-[#111923] px-3 py-2 text-xs text-white"
              placeholder="Explain what changed and how it supports the course objectives"
            />
          </label>
        </div>
      )}

      {/* STEP 1: COURSE INFORMATION */}
      <form onSubmit={handleSaveCourse} className="space-y-4 rounded-2xl border border-[#263342] bg-[#17212D] p-4 sm:p-5">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-white">1. Course Information</h3>
          {activeCourse && (
            <span className="rounded-full bg-[#D4AF37]/20 px-2.5 py-0.5 text-[10px] font-bold uppercase text-[#D4AF37]">
              Status: {activeCourse.status}
            </span>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1">
            <label htmlFor="ac-title" className="text-xs font-semibold text-slate-300">Course Title *</label>
            <input
              id="ac-title"
              type="text"
              required
              disabled={!canEdit}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Full-Stack TypeScript Bootcamp"
              className="w-full rounded-xl border border-[#263342] bg-[#0B0F17] px-3 py-2 text-sm text-white disabled:opacity-60"
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="ac-category" className="text-xs font-semibold text-slate-300">Category *</label>
            <select
              id="ac-category"
              required
              disabled={!canEdit}
              value={category}
              onChange={(e) => {
                const nextCategory = e.target.value;
                if (nextCategory === OTHER_CATEGORY) {
                  if (category && !categories.includes(category) && category !== OTHER_CATEGORY) {
                    setOtherCourseCategory(category);
                  }
                } else {
                  setOtherCourseCategory("");
                }
                setCategory(nextCategory);
              }}
              className="w-full rounded-xl border border-[#263342] bg-[#0B0F17] px-3 py-2 text-sm text-white disabled:opacity-60"
            >
              <option value="">Select a category</option>
              {category && !categories.includes(category) && category !== OTHER_CATEGORY && (
                <option value={category}>{category}</option>
              )}
              {categories.map((cat) => (
                <option key={cat} value={cat}>{cat}</option>
              ))}
            </select>
            {category === OTHER_CATEGORY && (
              <div className="mt-2 space-y-1">
                <label
                  htmlFor="ac-other-category"
                  className="text-xs font-semibold text-slate-300"
                >
                  Enter custom course category *
                </label>
                <input
                  id="ac-other-category"
                  type="text"
                  required
                  maxLength={80}
                  disabled={!canEdit}
                  value={otherCourseCategory}
                  onChange={(e) => setOtherCourseCategory(e.target.value)}
                  placeholder="e.g., Renewable Energy"
                  className="w-full rounded-xl border border-[#263342] bg-[#0B0F17] px-3 py-2 text-sm text-white placeholder-slate-500 disabled:opacity-60"
                />
              </div>
            )}
          </div>
        </div>

        <div className="space-y-1">
          <label htmlFor="ac-short" className="text-xs font-semibold text-slate-300">Short Description * (15–500 chars)</label>
          <input
            id="ac-short"
            type="text"
            required
            disabled={!canEdit}
            value={shortDescription}
            onChange={(e) => setShortDescription(e.target.value)}
            placeholder="Concise summary displayed on the catalogue card"
            className="w-full rounded-xl border border-[#263342] bg-[#0B0F17] px-3 py-2 text-sm text-white disabled:opacity-60"
          />
        </div>

        <div className="space-y-1">
          <label htmlFor="ac-summary" className="text-xs font-semibold text-slate-300">Full Course Summary * (20–3000 chars)</label>
          <textarea
            id="ac-summary"
            required
            rows={3}
            disabled={!canEdit}
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            placeholder="Detailed description of what students will learn"
            className="w-full rounded-xl border border-[#263342] bg-[#0B0F17] px-3 py-2 text-sm text-white disabled:opacity-60"
          />
        </div>

        <div className="space-y-1">
          <label htmlFor="ac-objectives" className="text-xs font-semibold text-slate-300">Learning Objectives * (one per line)</label>
          <textarea
            id="ac-objectives"
            required
            rows={3}
            disabled={!canEdit}
            value={objectivesText}
            onChange={(e) => setObjectivesText(e.target.value)}
            placeholder={"Build REST APIs with Express\nDesign normalized MySQL schemas"}
            className="w-full rounded-xl border border-[#263342] bg-[#0B0F17] px-3 py-2 text-sm text-white disabled:opacity-60"
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-4">
          <div className="space-y-1">
            <label htmlFor="ac-level" className="text-xs font-semibold text-slate-300">Level *</label>
            <select
              id="ac-level"
              disabled={!canEdit}
              value={level}
              onChange={(e) => setLevel(e.target.value as "Beginner" | "Intermediate" | "Advanced")}
              className="w-full rounded-xl border border-[#263342] bg-[#0B0F17] px-3 py-2 text-xs text-white"
            >
              <option value="Beginner">Beginner</option>
              <option value="Intermediate">Intermediate</option>
              <option value="Advanced">Advanced</option>
            </select>
          </div>
          <div className="space-y-1">
            <label htmlFor="ac-lang" className="text-xs font-semibold text-slate-300">Language *</label>
            <input
              id="ac-lang"
              type="text"
              required
              disabled={!canEdit}
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              className="w-full rounded-xl border border-[#263342] bg-[#0B0F17] px-3 py-2 text-xs text-white"
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="ac-dur" className="text-xs font-semibold text-slate-300">Duration *</label>
            <input
              id="ac-dur"
              type="text"
              required
              disabled={!canEdit}
              value={duration}
              onChange={(e) => setDuration(e.target.value)}
              placeholder="e.g., 6 Weeks"
              className="w-full rounded-xl border border-[#263342] bg-[#0B0F17] px-3 py-2 text-xs text-white"
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="ac-price" className="text-xs font-semibold text-slate-300">Price (ETB) *</label>
            <input
              id="ac-price"
              type="number"
              min="1"
              step="any"
              required
              disabled={!canEdit}
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              placeholder="1500"
              className="w-full rounded-xl border border-[#263342] bg-[#0B0F17] px-3 py-2 text-xs text-white"
            />
          </div>
        </div>

        <div className="space-y-2 rounded-xl border border-[#263342] bg-[#0B0F17] p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-slate-200">
                Course Cover Image * <span className="text-[11px] font-normal text-slate-400">(JPG, PNG, WebP, GIF · max 5 MB)</span>
              </p>
            </div>
            {canEdit && (
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#D4AF37]/40 bg-[#D4AF37]/10 px-3 py-1.5 text-xs font-bold text-[#D4AF37] hover:bg-[#D4AF37]/20">
                {uploadingCourseCover ? <Loader2 size={13} className="animate-spin" /> : <Upload size={13} />}
                <span>{coverImageUrl ? "Replace Cover Image" : "Upload Cover Image"}</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (!file) return;
                    setUploadingCourseCover(true);
                    try {
                      const url = await uploadCoverImage(file);
                      if (url) setCoverImageUrl(url);
                    } finally {
                      setUploadingCourseCover(false);
                    }
                  }}
                />
              </label>
            )}
          </div>
          {coverImageUrl && (
            <div className="h-36 w-full max-w-sm overflow-hidden rounded-lg border border-[#263342] bg-[#111923]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={resolveImageUrl(coverImageUrl)} alt="Course cover preview" className="size-full object-cover" />
            </div>
          )}
        </div>

        <div className="grid gap-3 sm:grid-cols-2 items-center">
          <div className="space-y-1">
            <label htmlFor="ac-art" className="text-xs font-semibold text-slate-300">Fallback Artwork Style</label>
            <select
              id="ac-art"
              disabled={!canEdit}
              value={artworkVariant}
              onChange={(e) => setArtworkVariant(e.target.value)}
              className="w-full rounded-xl border border-[#263342] bg-[#0B0F17] px-3 py-2 text-xs text-white"
            >
              {ARTWORK_OPTIONS.map((v) => (
                <option key={v} value={v}>{v}</option>
              ))}
            </select>
          </div>

          {!activeCourse && (
            <label className="flex items-start gap-2 rounded-xl border border-[#263342] bg-[#0B0F17] p-3 text-[11px] text-slate-300 cursor-pointer mt-4">
              <input
                type="checkbox"
                checked={ownershipDeclared}
                onChange={(e) => setOwnershipDeclared(e.target.checked)}
                className="mt-0.5 accent-[#D4AF37]"
              />
              <span>I own or am authorized to publish all course content and notes.</span>
            </label>
          )}
        </div>

        {canEdit && (
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingCourse}
              className="inline-flex items-center gap-2 rounded-xl bg-[#D4AF37] px-5 py-2.5 text-xs font-bold text-[#0B0F17] hover:bg-[#e3c04f] disabled:opacity-60"
            >
              {savingCourse ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
              <span>{activeCourse ? "Update Course Draft" : "Save Course Draft"}</span>
            </button>
          </div>
        )}
      </form>

      {/* STEP 2: CURRICULUM BUILDER */}
      {activeCourse && (
        <section className="space-y-4 rounded-2xl border border-[#263342] bg-[#17212D] p-4 sm:p-5">
          <div className="flex items-center gap-2">
            <Layers size={16} className="text-[#159B87]" />
            <h3 className="text-sm font-bold text-white">
              2. Curriculum Builder (Phases → Topics → YouTube Videos &amp; Notes)
            </h3>
          </div>

          {/* Add Phase */}
          {canEdit && (
            <div className="space-y-2 rounded-xl border border-[#263342] bg-[#0B0F17] p-3">
              <div className="grid gap-2 sm:grid-cols-12">
                <input
                  type="text"
                  placeholder="New Phase Title *"
                  value={newPhaseTitle}
                  onChange={(e) => setNewPhaseTitle(e.target.value)}
                  className="sm:col-span-4 rounded-lg border border-[#263342] bg-[#111923] px-3 py-2 text-xs text-white"
                />
                <input
                  type="text"
                  placeholder="Short Description *"
                  value={newPhaseDesc}
                  onChange={(e) => setNewPhaseDesc(e.target.value)}
                  className="sm:col-span-4 rounded-lg border border-[#263342] bg-[#111923] px-3 py-2 text-xs text-white"
                />
                <select
                  value={newPhaseIcon}
                  onChange={(e) => setNewPhaseIcon(e.target.value as (typeof ICON_OPTIONS)[number])}
                  className="sm:col-span-2 rounded-lg border border-[#263342] bg-[#111923] px-2 py-2 text-xs text-white"
                >
                  {ICON_OPTIONS.map((i) => <option key={i} value={i}>{i}</option>)}
                </select>
                <button
                  type="button"
                  disabled={busyKey === "add-phase" || uploadingPhaseCover}
                  onClick={() => void handleAddPhase()}
                  className="sm:col-span-2 inline-flex items-center justify-center gap-1 rounded-lg bg-[#159B87] px-3 py-2 text-xs font-bold text-white disabled:opacity-60"
                >
                  <Plus size={13} />
                  <span>Add Phase</span>
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#D4AF37]/40 bg-[#D4AF37]/10 px-3 py-1.5 text-[11px] font-bold text-[#D4AF37] hover:bg-[#D4AF37]/20">
                  {uploadingPhaseCover ? <Loader2 size={12} className="animate-spin" /> : <Upload size={12} />}
                  <span>{newPhaseCoverUrl ? "Replace Phase Image *" : "Upload Phase Image *"}</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    className="hidden"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      e.target.value = "";
                      if (!file) return;
                      setUploadingPhaseCover(true);
                      try {
                        const url = await uploadCoverImage(file);
                        if (url) setNewPhaseCoverUrl(url);
                      } finally {
                        setUploadingPhaseCover(false);
                      }
                    }}
                  />
                </label>
                {newPhaseCoverUrl && (
                  <div className="flex items-center gap-2 text-[11px] text-[#38D4BC]">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={resolveImageUrl(newPhaseCoverUrl)} alt="Phase cover preview" className="size-8 rounded object-cover border border-[#159B87]/40" />
                    <span>Phase image uploaded</span>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Phase List */}
          {(activeCourse.phases || []).length === 0 ? (
            <p className="text-xs text-slate-400 text-center py-4">
              No phases yet. Add your first phase above to start building your curriculum.
            </p>
          ) : (
            <div className="space-y-3">
              {(activeCourse.phases || []).map((phase, pIdx) => {
                const isOpen = expandedPhaseId === phase.id;
                const topicDraft = topicDrafts[phase.id] || { title: "", description: "" };
                return (
                  <div key={phase.id} className="rounded-xl border border-[#263342] bg-[#0B0F17] overflow-hidden">
                    <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 bg-[#111923]">
                      <button
                        type="button"
                        onClick={() => setExpandedPhaseId(isOpen ? null : phase.id)}
                        className="flex items-center gap-2 text-left text-xs font-bold text-white"
                      >
                        {isOpen ? <ChevronDown size={15} className="text-[#D4AF37]" /> : <ChevronRight size={15} className="text-[#D4AF37]" />}
                        <span>Phase {phase.phaseNumber}: {phase.title}</span>
                        <span className="text-[11px] font-normal text-slate-400">({phase.topics.length} topics)</span>
                      </button>
                      {canEdit && (
                        <div className="flex items-center gap-1">
                          <button type="button" onClick={() => void handleMovePhase(pIdx, -1)} className="p-1 text-slate-400 hover:text-white" aria-label="Move phase up"><ArrowUp size={13} /></button>
                          <button type="button" onClick={() => void handleMovePhase(pIdx, 1)} className="p-1 text-slate-400 hover:text-white" aria-label="Move phase down"><ArrowDown size={13} /></button>
                          <button type="button" onClick={() => setEditingPhase({ ...phase })} className="p-1 text-[#D4AF37] hover:text-white" aria-label="Edit phase"><Pencil size={13} /></button>
                          <button type="button" onClick={() => void handleDeletePhase(phase.id)} className="p-1 text-rose-400 hover:text-rose-300" aria-label="Delete phase"><Trash2 size={13} /></button>
                        </div>
                      )}
                    </div>

                    {isOpen && (
                      <div className="p-4 space-y-4">
                        {canEdit && editingPhase?.id === phase.id && (
                          <div className="space-y-2 rounded-lg border border-[#D4AF37]/30 bg-[#111923] p-3">
                            <input
                              value={editingPhase.title}
                              onChange={(event) => setEditingPhase({ ...editingPhase, title: event.target.value })}
                              className="w-full rounded border border-[#263342] bg-[#0B0F17] px-3 py-2 text-xs text-white"
                              aria-label="Phase title"
                            />
                            <textarea
                              value={editingPhase.shortDescription}
                              onChange={(event) => setEditingPhase({ ...editingPhase, shortDescription: event.target.value })}
                              className="w-full rounded border border-[#263342] bg-[#0B0F17] px-3 py-2 text-xs text-white"
                              aria-label="Phase description"
                            />
                            <select
                              value={editingPhase.iconKey}
                              onChange={(event) => setEditingPhase({ ...editingPhase, iconKey: event.target.value as PhaseItem["iconKey"] })}
                              className="rounded border border-[#263342] bg-[#0B0F17] px-3 py-2 text-xs text-white"
                              aria-label="Phase icon"
                            >
                              {ICON_OPTIONS.map((icon) => <option key={icon} value={icon}>{icon}</option>)}
                            </select>
                            <div className="flex flex-wrap items-center gap-2">
                              {editingPhase.coverImageUrl && (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img src={resolveImageUrl(editingPhase.coverImageUrl)} alt="Phase cover" className="size-10 rounded object-cover" />
                              )}
                              <label className="cursor-pointer rounded border border-[#D4AF37]/40 px-3 py-2 text-xs text-[#D4AF37]">
                                Replace cover image
                                <input
                                  type="file"
                                  accept="image/jpeg,image/png,image/webp,image/gif"
                                  className="hidden"
                                  onChange={async (event) => {
                                    const file = event.target.files?.[0];
                                    event.target.value = "";
                                    if (!file) return;
                                    const url = await uploadCoverImage(file);
                                    if (url) setEditingPhase((previous) => previous ? { ...previous, coverImageUrl: url } : previous);
                                  }}
                                />
                              </label>
                            </div>
                            <div className="flex gap-2">
                              <button type="button" onClick={() => void handleSavePhase()} className="rounded bg-[#159B87] px-3 py-1.5 text-xs font-bold text-white">Save phase</button>
                              <button type="button" onClick={() => setEditingPhase(null)} className="rounded border border-white/15 px-3 py-1.5 text-xs text-slate-300">Cancel</button>
                            </div>
                          </div>
                        )}

                        {/* Add Topic */}
                        {canEdit && (
                          <div className="grid gap-2 sm:grid-cols-12">
                            <input
                              type="text"
                              placeholder="New Topic Title"
                              value={topicDraft.title}
                              onChange={(e) => setTopicDrafts((prev) => ({ ...prev, [phase.id]: { ...topicDraft, title: e.target.value } }))}
                              className="sm:col-span-5 rounded-lg border border-[#263342] bg-[#111923] px-3 py-1.5 text-xs text-white"
                            />
                            <input
                              type="text"
                              placeholder="Description (optional)"
                              value={topicDraft.description}
                              onChange={(e) => setTopicDrafts((prev) => ({ ...prev, [phase.id]: { ...topicDraft, description: e.target.value } }))}
                              className="sm:col-span-5 rounded-lg border border-[#263342] bg-[#111923] px-3 py-1.5 text-xs text-white"
                            />
                            <button
                              type="button"
                              disabled={busyKey === `add-topic-${phase.id}`}
                              onClick={() => void handleAddTopic(phase.id)}
                              className="sm:col-span-2 inline-flex items-center justify-center gap-1 rounded-lg bg-[#D4AF37] px-3 py-1.5 text-xs font-bold text-[#0B0F17]"
                            >
                              <Plus size={12} />
                              <span>Topic</span>
                            </button>
                          </div>
                        )}

                        {/* Topics */}
                        {phase.topics.map((topic, topicIndex) => {
                          const vDraft = videoDrafts[topic.id] || { title: "", url: "", description: "" };
                          return (
                            <div key={topic.id} className="rounded-lg border border-[#263342] bg-[#111923] p-3 space-y-3">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-bold text-[#38D4BC]">
                                  Topic {topic.topicNumber}: {topic.title}
                                </span>
                                {canEdit && (
                                  <div className="flex items-center gap-1">
                                    <button type="button" onClick={() => handleMoveTopic(phase.id, topicIndex, -1)} className="p-1 text-slate-400 hover:text-white" aria-label="Move topic up"><ArrowUp size={12} /></button>
                                    <button type="button" onClick={() => handleMoveTopic(phase.id, topicIndex, 1)} className="p-1 text-slate-400 hover:text-white" aria-label="Move topic down"><ArrowDown size={12} /></button>
                                    <button type="button" onClick={() => setEditingTopic({ ...topic })} className="p-1 text-[#D4AF37]" aria-label="Edit topic"><Pencil size={12} /></button>
                                    <button type="button" onClick={() => void handleDeleteTopic(topic.id)} className="p-1 text-rose-400 hover:text-rose-300" aria-label="Delete topic"><Trash2 size={12} /></button>
                                  </div>
                                )}
                              </div>
                              {canEdit && editingTopic?.id === topic.id && (
                                <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto_auto]">
                                  <input value={editingTopic.title} onChange={(event) => setEditingTopic({ ...editingTopic, title: event.target.value })} className="rounded border border-[#263342] bg-[#0B0F17] px-2 py-1.5 text-xs text-white" aria-label="Topic title" />
                                  <input value={editingTopic.description || ""} onChange={(event) => setEditingTopic({ ...editingTopic, description: event.target.value })} className="rounded border border-[#263342] bg-[#0B0F17] px-2 py-1.5 text-xs text-white" aria-label="Topic description" />
                                  <button type="button" onClick={() => void handleSaveTopic()} className="rounded bg-[#159B87] px-3 py-1.5 text-xs font-bold text-white">Save</button>
                                  <button type="button" onClick={() => setEditingTopic(null)} className="rounded border border-white/15 px-3 py-1.5 text-xs text-slate-300">Cancel</button>
                                </div>
                              )}

                              {/* YouTube Videos */}
                              <div className="space-y-2 border-t border-[#263342] pt-2">
                                <p className="text-[11px] font-semibold text-slate-300 flex items-center gap-1">
                                  <Play size={11} className="text-[#159B87]" /> YouTube Video Lessons ({topic.videos.length})
                                </p>
                                {topic.videos.map((v, videoIndex) => (
                                  <div key={v.id} className="space-y-2 rounded bg-[#0B0F17] px-2.5 py-1.5 text-[11px]">
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="truncate text-slate-200">{v.videoNumber}. {v.title} — <span className="text-slate-400">{v.url}</span></span>
                                      {canEdit && (
                                        <div className="flex shrink-0 items-center gap-1">
                                          <button type="button" onClick={() => handleMoveVideo(topic.id, topic.videos, videoIndex, -1)} className="p-1 text-slate-400" aria-label="Move video up"><ArrowUp size={11} /></button>
                                          <button type="button" onClick={() => handleMoveVideo(topic.id, topic.videos, videoIndex, 1)} className="p-1 text-slate-400" aria-label="Move video down"><ArrowDown size={11} /></button>
                                          <button type="button" onClick={() => setEditingVideo({ ...v })} className="p-1 text-[#D4AF37]" aria-label="Edit video"><Pencil size={11} /></button>
                                          <button type="button" onClick={() => void handleDeleteVideo(v.id)} className="p-1 text-rose-400" aria-label="Delete video"><Trash2 size={11} /></button>
                                        </div>
                                      )}
                                    </div>
                                    {canEdit && editingVideo?.id === v.id && (
                                      <div className="grid gap-1.5 sm:grid-cols-[1fr_1.5fr_auto_auto]">
                                        <input value={editingVideo.title} onChange={(event) => setEditingVideo({ ...editingVideo, title: event.target.value })} className="rounded border border-[#263342] bg-[#111923] px-2 py-1.5 text-xs text-white" aria-label="Video title" />
                                        <input type="url" value={editingVideo.url} onChange={(event) => setEditingVideo({ ...editingVideo, url: event.target.value })} className="rounded border border-[#263342] bg-[#111923] px-2 py-1.5 text-xs text-white" aria-label="Video YouTube URL" />
                                        <button type="button" onClick={() => void handleSaveVideo()} className="rounded bg-[#159B87] px-3 py-1.5 text-xs font-bold text-white">Save</button>
                                        <button type="button" onClick={() => setEditingVideo(null)} className="rounded border border-white/15 px-3 py-1.5 text-xs text-slate-300">Cancel</button>
                                      </div>
                                    )}
                                  </div>
                                ))}
                                {canEdit && (
                                  <div className="grid gap-1.5 sm:grid-cols-12">
                                    <input
                                      type="text"
                                      placeholder="Video Lesson Title"
                                      value={vDraft.title}
                                      onChange={(e) => setVideoDrafts((prev) => ({ ...prev, [topic.id]: { ...vDraft, title: e.target.value } }))}
                                      className="sm:col-span-4 rounded border border-[#263342] bg-[#0B0F17] px-2.5 py-1.5 text-[11px] text-white"
                                    />
                                    <input
                                      type="url"
                                      placeholder="https://www.youtube.com/watch?v=..."
                                      value={vDraft.url}
                                      onChange={(e) => setVideoDrafts((prev) => ({ ...prev, [topic.id]: { ...vDraft, url: e.target.value } }))}
                                      className="sm:col-span-6 rounded border border-[#263342] bg-[#0B0F17] px-2.5 py-1.5 text-[11px] text-white"
                                    />
                                    <button
                                      type="button"
                                      disabled={busyKey === `add-video-${topic.id}`}
                                      onClick={() => void handleAddVideo(topic.id)}
                                      className="sm:col-span-2 rounded bg-[#159B87] px-2 py-1.5 text-[11px] font-bold text-white"
                                    >
                                      + Video
                                    </button>
                                  </div>
                                )}
                              </div>

                              {/* Learning Notes / Resources */}
                              <div className="space-y-2 border-t border-[#263342] pt-2">
                                <p className="text-[11px] font-semibold text-slate-300 flex items-center gap-1">
                                  <FileText size={11} className="text-[#D4AF37]" /> Learning Notes &amp; Resources (PDF, DOC, DOCX only — no ZIP)
                                </p>
                                {topic.resources.map((r, resourceIndex) => (
                                  <div key={r.id} className="space-y-2 rounded bg-[#0B0F17] px-2.5 py-1.5 text-[11px]">
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="truncate text-slate-200">
                                        {r.title || r.originalFilename} ({r.fileFormat.toUpperCase()})
                                      </span>
                                      {canEdit && (
                                        <div className="flex shrink-0 items-center gap-1">
                                          <button type="button" onClick={() => handleMoveResource(topic.id, topic.resources, resourceIndex, -1)} className="p-1 text-slate-400" aria-label="Move resource up"><ArrowUp size={11} /></button>
                                          <button type="button" onClick={() => handleMoveResource(topic.id, topic.resources, resourceIndex, 1)} className="p-1 text-slate-400" aria-label="Move resource down"><ArrowDown size={11} /></button>
                                          <button type="button" onClick={() => setEditingResource({ ...r })} className="p-1 text-[#D4AF37]" aria-label="Edit resource"><Pencil size={11} /></button>
                                          <button type="button" onClick={() => void handleDeleteResource(r.id)} className="p-1 text-rose-400" aria-label="Delete resource"><Trash2 size={11} /></button>
                                        </div>
                                      )}
                                    </div>
                                    {canEdit && editingResource?.id === r.id && (
                                      <div className="flex flex-wrap items-center gap-2">
                                        <input value={editingResource.title} onChange={(event) => setEditingResource({ ...editingResource, title: event.target.value })} className="min-w-[140px] flex-1 rounded border border-[#263342] bg-[#111923] px-2 py-1.5 text-xs text-white" aria-label="Resource title" />
                                        <button type="button" onClick={() => void handleSaveResourceTitle()} className="rounded bg-[#159B87] px-3 py-1.5 text-xs font-bold text-white">Save title</button>
                                        <label className="cursor-pointer rounded border border-[#D4AF37]/40 px-3 py-1.5 text-xs text-[#D4AF37]">
                                          {resourceReplacementFiles[r.id]?.name || "Replace file"}
                                          <input
                                            type="file"
                                            accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                                            className="hidden"
                                            onChange={(event) => {
                                              const file = event.target.files?.[0] || null;
                                              event.target.value = "";
                                              if (!file) return;
                                              setResourceReplacementFiles((current) => ({ ...current, [r.id]: file }));
                                              void handleUploadResource(topic.id, file, r.id);
                                            }}
                                          />
                                        </label>
                                        <button type="button" onClick={() => setEditingResource(null)} className="rounded border border-white/15 px-3 py-1.5 text-xs text-slate-300">Close</button>
                                      </div>
                                    )}
                                  </div>
                                ))}
                                {canEdit && (
                                  <div className="flex flex-wrap items-center gap-2">
                                    <input
                                      type="text"
                                      placeholder="Note title (optional)"
                                      value={resourceTitles[topic.id] || ""}
                                      onChange={(e) => setResourceTitles((prev) => ({ ...prev, [topic.id]: e.target.value }))}
                                      className="flex-1 min-w-[140px] rounded border border-[#263342] bg-[#0B0F17] px-2.5 py-1.5 text-[11px] text-white"
                                    />
                                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded border border-[#D4AF37]/40 bg-[#D4AF37]/10 px-3 py-1.5 text-[11px] font-bold text-[#D4AF37] hover:bg-[#D4AF37]/20">
                                      {busyKey === `upload-res-${topic.id}` ? <Loader2 size={12} className="animate-spin" /> : <Upload size={12} />}
                                      <span>Upload PDF/DOC/DOCX</span>
                                      <input
                                        type="file"
                                        accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                                        className="hidden"
                                        onChange={(e) => {
                                          const f = e.target.files?.[0] || null;
                                          e.target.value = "";
                                          void handleUploadResource(topic.id, f);
                                        }}
                                      />
                                    </label>
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* STEP 3: REVIEW & SUBMIT */}
      {activeCourse && (
        <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#D4AF37]/35 bg-[#0B0F17] p-4">
          <div className="space-y-1">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <CheckCircle2 size={16} className="text-[#D4AF37]" />
              <span>3. Submit for Admin Moderation</span>
            </h3>
            <p className="text-xs text-slate-400">
              Submitting does not publish immediately. An administrator must approve each course
              before it becomes available in the marketplace.
            </p>
          </div>
          {canEdit && (
            <button
              type="button"
              disabled={submittingCourse}
              onClick={() => void handleSubmitForReview()}
              className="inline-flex items-center gap-2 rounded-xl bg-[#159B87] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#17b099] disabled:opacity-60"
            >
              {submittingCourse ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
              <span>{submittingCourse ? "Submitting..." : "Submit Course for Review"}</span>
            </button>
          )}
        </section>
      )}
      {activeCourse && (
        <details className="rounded-2xl border border-[#263342] bg-[#17212D] p-4">
          <summary className="cursor-pointer text-sm font-bold text-white">
            Preview complete curriculum before submission
          </summary>
          <div className="mt-4 space-y-3">
            {(activeCourse.phases || []).map((phase) => (
              <section key={phase.id} className="rounded-xl border border-[#263342] bg-[#0B0F17] p-3">
                <h4 className="text-sm font-bold text-[#D4AF37]">
                  Phase {phase.phaseNumber}: {phase.title}
                </h4>
                <p className="mt-1 text-xs text-slate-400">{phase.shortDescription}</p>
                <div className="mt-3 space-y-2">
                  {phase.topics.map((topic) => (
                    <div key={topic.id} className="rounded-lg border border-[#263342] p-3">
                      <p className="text-xs font-semibold text-white">
                        Topic {topic.topicNumber}: {topic.title}
                      </p>
                      {topic.description && <p className="mt-1 text-xs text-slate-400">{topic.description}</p>}
                      <ul className="mt-2 space-y-1 text-xs text-slate-300">
                        {topic.videos.map((video) => (
                          <li key={video.id} className="flex items-center gap-2">
                            <Play size={12} className="text-[#159B87]" />
                            {video.videoNumber}. {video.title}
                          </li>
                        ))}
                        {topic.resources.map((resource) => (
                          <li key={resource.id} className="flex items-center gap-2">
                            <FileText size={12} className="text-[#D4AF37]" />
                            {resource.title || resource.originalFilename}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </div>
        </details>
      )}
    </div>
  );
}
