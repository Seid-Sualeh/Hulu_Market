"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Archive,
  BookOpen,
  CheckCircle2,
  Clock,
  Edit3,
  Eye,
  EyeOff,
  FileText,
  History,
  Image as ImageIcon,
  Layers,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  Search,
  Send,
  Trash2,
  UploadCloud,
  X,
} from "lucide-react";
import { fetchBackend, resolveImageUrl } from "@/lib/api";
import ConfirmModal, { type ConfirmModalVariant } from "@/components/ui/ConfirmModal";
import ToastBanner, { useToast } from "@/components/ui/ToastBanner";
import HelpCategoryIcon from "@/features/help/HelpIcon";
import type {
  HelpAuditLog,
  HelpCategory,
  HelpCategoryStatus,
  HelpGuide,
  HelpGuideStatus,
  HelpGuideSummary,
} from "@/features/help/types";

const STATUS_BADGE: Record<HelpGuideStatus, { label: string; cls: string }> = {
  published: {
    label: "Published",
    cls: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  },
  draft: {
    label: "Draft",
    cls: "bg-amber-500/15 text-amber-300 border-amber-500/30",
  },
  pending_review: {
    label: "Pending Review",
    cls: "bg-sky-500/15 text-sky-300 border-sky-500/30",
  },
  unpublished: {
    label: "Unpublished",
    cls: "bg-slate-500/20 text-slate-300 border-slate-500/30",
  },
  archived: {
    label: "Archived",
    cls: "bg-rose-500/15 text-rose-300 border-rose-500/30",
  },
};

const ICON_CHOICES = [
  "Compass",
  "ShoppingBag",
  "Store",
  "ArrowLeftRight",
  "Wallet",
  "ShieldCheck",
  "BookOpen",
  "Lock",
  "Scale",
];

const PLATFORM_CHOICES = [
  "Telegram",
  "YouTube",
  "Facebook",
  "Instagram",
  "TikTok",
  "LinkedIn",
  "X",
];

function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 120);
}

interface EditorFormState {
  dbId?: number;
  title: string;
  slug: string;
  shortDescription: string;
  categorySlug: string;
  platform: string;
  overview: string;
  beforeYouStartText: string;
  steps: Array<{ stepNumber: number; title: string; description: string; tip?: string }>;
  images: Array<{ src: string; alt: string; caption: string }>;
  warningsText: string;
  buyerVerificationText: string;
  sellerResponsibilitiesText: string;
  troubleshooting: Array<{ problem: string; solution: string }>;
  faqs: Array<{ question: string; answer: string }>;
  officialLinks: Array<{ label: string; url: string }>;
  keywordsText: string;
  lastVerified: string;
  popular: boolean;
  status: HelpGuideStatus;
}

const emptyEditorState = (defaultCategorySlug: string): EditorFormState => ({
  title: "",
  slug: "",
  shortDescription: "",
  categorySlug: defaultCategorySlug || "getting-started",
  platform: "",
  overview: "",
  beforeYouStartText: "",
  steps: [{ stepNumber: 1, title: "", description: "" }],
  images: [],
  warningsText: "",
  buyerVerificationText: "",
  sellerResponsibilitiesText: "",
  troubleshooting: [],
  faqs: [],
  officialLinks: [],
  keywordsText: "",
  lastVerified: new Date().toISOString().slice(0, 10),
  popular: false,
  status: "draft",
});

export default function AdminHelpCenterPanel() {
  const { toast, showToast, clearToast } = useToast();
  const [subTab, setSubTab] = useState<"guides" | "categories" | "audit">("guides");

  // Overview stats & lists
  const [stats, setStats] = useState({
    totalGuides: 0,
    publishedGuides: 0,
    draftGuides: 0,
    pendingReviewGuides: 0,
    unpublishedGuides: 0,
    archivedGuides: 0,
    totalCategories: 0,
  });
  const [categories, setCategories] = useState<HelpCategory[]>([]);
  const [guides, setGuides] = useState<HelpGuideSummary[]>([]);
  const [recentGuides, setRecentGuides] = useState<HelpGuideSummary[]>([]);
  const [auditLogs, setAuditLogs] = useState<HelpAuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Filters & Pagination
  const [searchQuery, setSearchQuery] = useState("");
  const [filterCategory, setFilterCategory] = useState("all");
  const [filterPlatform, setFilterPlatform] = useState("all");
  const [filterStatus, setFilterStatus] = useState("all");
  const [page, setPage] = useState(1);
  const [totalGuidesFiltered, setTotalGuidesFiltered] = useState(0);
  const pageSize = 10;

  // Editor state
  const [editorOpen, setEditorOpen] = useState(false);
  const [editorForm, setEditorForm] = useState<EditorFormState>(() => emptyEditorState("getting-started"));
  const [slugManuallyEdited, setSlugManuallyEdited] = useState(false);
  const [isDirty, setIsDirty] = useState(false);
  const [previewMode, setPreviewMode] = useState(false);
  const [savingGuide, setSavingGuide] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [editorError, setEditorError] = useState<string | null>(null);

  // Category modal state
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [editingCat, setEditingCat] = useState<HelpCategory | null>(null);
  const [catTitle, setCatTitle] = useState("");
  const [catSlug, setCatSlug] = useState("");
  const [catDesc, setCatDesc] = useState("");
  const [catIcon, setCatIcon] = useState("HelpCircle");
  const [catOrder, setCatOrder] = useState(10);
  const [catStatus, setCatStatus] = useState<HelpCategoryStatus>("published");
  const [savingCat, setSavingCat] = useState(false);

  // Delete category with reassignment modal
  const [deleteCatTarget, setDeleteCatTarget] = useState<HelpCategory | null>(null);
  const [reassignCatId, setReassignCatId] = useState<string>("");
  const [deletingCat, setDeletingCat] = useState(false);

  // Shared confirmation modal
  const [confirmModal, setConfirmModal] = useState<{
    open: boolean;
    title: string;
    description: string;
    confirmLabel: string;
    variant: ConfirmModalVariant;
    action: () => Promise<void>;
  } | null>(null);
  const [confirmLoading, setConfirmLoading] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const params = new URLSearchParams();
      if (searchQuery.trim()) params.set("q", searchQuery.trim());
      if (filterCategory !== "all") params.set("category", filterCategory);
      if (filterPlatform !== "all") params.set("platform", filterPlatform);
      if (filterStatus !== "all") params.set("status", filterStatus);
      params.set("page", String(page));
      params.set("limit", String(pageSize));

      const [ovRes, guidesRes, auditRes] = await Promise.all([
        fetchBackend("help/admin/overview"),
        fetchBackend(`help/admin/guides?${params.toString()}`),
        fetchBackend("help/admin/audit-logs"),
      ]);

      const ovData = await ovRes.json();
      const guidesData = await guidesRes.json();
      const auditData = await auditRes.json();

      if (!ovRes.ok || !ovData.success) throw new Error(ovData.error || "Failed to load overview.");
      if (!guidesRes.ok || !guidesData.success) throw new Error(guidesData.error || "Failed to load guides.");

      setCategories(Array.isArray(ovData.categories) ? ovData.categories : []);
      setRecentGuides(Array.isArray(ovData.recentGuides) ? ovData.recentGuides : []);
      if (ovData.stats) setStats(ovData.stats);
      setGuides(Array.isArray(guidesData.guides) ? guidesData.guides : []);
      setTotalGuidesFiltered(Number(guidesData.total || 0));
      if (auditRes.ok && auditData.success && Array.isArray(auditData.logs)) {
        setAuditLogs(auditData.logs);
      }
    } catch (err: unknown) {
      setLoadError((err as Error).message || "Failed to load Help Center management data.");
    } finally {
      setLoading(false);
    }
  }, [searchQuery, filterCategory, filterPlatform, filterStatus, page]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  // Warn before browser unload if editor has unsaved changes
  useEffect(() => {
    if (!editorOpen || !isDirty) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [editorOpen, isDirty]);

  const totalPages = Math.max(1, Math.ceil(totalGuidesFiltered / pageSize));

  const openNewGuideEditor = () => {
    setEditorForm(emptyEditorState(categories[0]?.slug || "getting-started"));
    setSlugManuallyEdited(false);
    setIsDirty(false);
    setPreviewMode(false);
    setEditorError(null);
    setEditorOpen(true);
  };

  const openEditGuideEditor = async (slug: string) => {
    setEditorError(null);
    try {
      const res = await fetchBackend(`help/admin/guides/${encodeURIComponent(slug)}`);
      const data = await res.json();
      if (!res.ok || !data.success || !data.guide) {
        showToast("error", data.error || "Failed to load guide details.");
        return;
      }
      const g: HelpGuide = data.guide;
      setEditorForm({
        dbId: g.dbId,
        title: g.title,
        slug: g.slug,
        shortDescription: g.shortDescription,
        categorySlug: g.categorySlug,
        platform: g.platform || "",
        overview: g.overview,
        beforeYouStartText: (g.beforeYouStart || []).join("\n"),
        steps: g.steps.length > 0 ? g.steps : [{ stepNumber: 1, title: "", description: "" }],
        images: g.images || [],
        warningsText: (g.warnings || []).join("\n"),
        buyerVerificationText: (g.buyerVerification || []).join("\n"),
        sellerResponsibilitiesText: (g.sellerResponsibilities || []).join("\n"),
        troubleshooting: g.troubleshooting || [],
        faqs: g.faqs || [],
        officialLinks: g.officialLinks || [],
        keywordsText: (g.keywords || []).join(", "),
        lastVerified: g.lastVerified || new Date().toISOString().slice(0, 10),
        popular: Boolean(g.popular),
        status: g.status || "draft",
      });
      setSlugManuallyEdited(true);
      setIsDirty(false);
      setPreviewMode(false);
      setEditorOpen(true);
    } catch {
      showToast("error", "Network error loading guide.");
    }
  };

  const attemptCloseEditor = () => {
    if (savingGuide) return;
    if (!isDirty) {
      setEditorOpen(false);
      return;
    }
    setConfirmModal({
      open: true,
      title: "Discard Unsaved Changes?",
      description: "You have unsaved edits in the guide editor. Leaving now will discard those changes.",
      confirmLabel: "Discard Changes",
      variant: "warning",
      action: async () => {
        setIsDirty(false);
        setEditorOpen(false);
      },
    });
  };

  const updateField = <K extends keyof EditorFormState>(key: K, value: EditorFormState[K]) => {
    setEditorForm((prev) => {
      const next = { ...prev, [key]: value };
      if (key === "title" && !slugManuallyEdited && !prev.dbId) {
        next.slug = slugify(String(value));
      }
      return next;
    });
    setIsDirty(true);
  };

  const handleUploadGuideImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploadingImage(true);
    setEditorError(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetchBackend("help/admin/images", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok || !data.success || !data.url) {
        setEditorError(data.error || "Image upload failed.");
        return;
      }
      updateField("images", [
        ...editorForm.images,
        { src: data.url, alt: editorForm.title || "Guide screenshot", caption: "" },
      ]);
      showToast("success", "Guide image uploaded securely.");
    } catch {
      setEditorError("Network error uploading guide image.");
    } finally {
      setUploadingImage(false);
    }
  };

  const handleRemoveGuideImage = async (idx: number) => {
    const target = editorForm.images[idx];
    updateField(
      "images",
      editorForm.images.filter((_, i) => i !== idx)
    );
    if (target?.src?.startsWith("/uploads/public/")) {
      fetchBackend("help/admin/images", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: target.src }),
      }).catch(() => {});
    }
  };

  const saveGuide = async (targetStatus?: HelpGuideStatus) => {
    if (savingGuide) return;
    setEditorError(null);

    const statusToSave = targetStatus || editorForm.status;
    const cleanSteps = editorForm.steps
      .filter((s) => s.title.trim() && s.description.trim())
      .map((s, idx) => ({ ...s, stepNumber: idx + 1 }));

    for (const l of editorForm.officialLinks) {
      if (l.url.trim() && !l.url.trim().startsWith("https://")) {
        setEditorError(`Official link must start with https:// (${l.url})`);
        return;
      }
    }

    if (statusToSave === "published" && (!editorForm.overview.trim() || cleanSteps.length === 0)) {
      setEditorError("Publishing requires an overview/introduction and at least one numbered step.");
      return;
    }

    const payload = {
      title: editorForm.title.trim(),
      slug: editorForm.slug.trim().toLowerCase(),
      shortDescription: editorForm.shortDescription.trim(),
      categorySlug: editorForm.categorySlug,
      platform: editorForm.platform.trim() || undefined,
      overview: editorForm.overview.trim(),
      beforeYouStart: editorForm.beforeYouStartText.split("\n").map((s) => s.trim()).filter(Boolean),
      steps: cleanSteps,
      images: editorForm.images,
      warnings: editorForm.warningsText.split("\n").map((s) => s.trim()).filter(Boolean),
      buyerVerification: editorForm.buyerVerificationText.split("\n").map((s) => s.trim()).filter(Boolean),
      sellerResponsibilities: editorForm.sellerResponsibilitiesText.split("\n").map((s) => s.trim()).filter(Boolean),
      troubleshooting: editorForm.troubleshooting.filter((t) => t.problem.trim() && t.solution.trim()),
      faqs: editorForm.faqs.filter((f) => f.question.trim() && f.answer.trim()),
      officialLinks: editorForm.officialLinks.filter((l) => l.url.trim()),
      keywords: editorForm.keywordsText.split(",").map((s) => s.trim()).filter(Boolean),
      lastVerified: editorForm.lastVerified.trim() || undefined,
      popular: editorForm.popular,
      status: statusToSave,
    };

    setSavingGuide(true);
    try {
      const endpoint = editorForm.dbId ? `help/admin/guides/${editorForm.dbId}` : "help/admin/guides";
      const method = editorForm.dbId ? "PATCH" : "POST";
      const res = await fetchBackend(endpoint, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setEditorError(data.error || "Failed to save guide.");
        return;
      }

      setIsDirty(false);
      setEditorOpen(false);
      showToast(
        "success",
        statusToSave === "published"
          ? "Guide published successfully."
          : `Guide saved (${STATUS_BADGE[statusToSave].label}).`
      );
      loadAll();
    } catch {
      setEditorError("Network error saving guide.");
    } finally {
      setSavingGuide(false);
    }
  };

  const handleQuickStatusChange = (guide: HelpGuideSummary, targetStatus: HelpGuideStatus) => {
    if (!guide.dbId) return;
    const label = STATUS_BADGE[targetStatus].label;
    setConfirmModal({
      open: true,
      title: `Change Guide Status to ${label}?`,
      description:
        targetStatus === "published"
          ? `Publish "${guide.title}" so it becomes visible to all customers and search?`
          : `Move "${guide.title}" to ${label}? It will not appear in public customer search.`,
      confirmLabel: `Set ${label}`,
      variant: targetStatus === "archived" ? "danger" : "primary",
      action: async () => {
        const res = await fetchBackend(`help/admin/guides/${guide.dbId}/status`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: targetStatus }),
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
          showToast("error", data.error || "Failed to update guide status.");
          return;
        }
        showToast("success", `Guide updated to ${label}.`);
        loadAll();
      },
    });
  };

  const handleDeleteGuide = (guide: HelpGuideSummary) => {
    if (!guide.dbId) return;
    setConfirmModal({
      open: true,
      title: `Delete Guide "${guide.title}"?`,
      description: "This will permanently delete this guide and any uploaded guide images. Published guides must be unpublished or archived first.",
      confirmLabel: "Delete Guide",
      variant: "danger",
      action: async () => {
        const res = await fetchBackend(`help/admin/guides/${guide.dbId}`, { method: "DELETE" });
        const data = await res.json();
        if (!res.ok || !data.success) {
          showToast("error", data.error || "Failed to delete guide.");
          return;
        }
        showToast("success", "Guide deleted.");
        loadAll();
      },
    });
  };

  const openCategoryModal = (cat?: HelpCategory) => {
    if (cat) {
      setEditingCat(cat);
      setCatTitle(cat.title);
      setCatSlug(cat.slug);
      setCatDesc(cat.description);
      setCatIcon(cat.icon);
      setCatOrder(cat.order);
      setCatStatus(cat.status);
    } else {
      setEditingCat(null);
      setCatTitle("");
      setCatSlug("");
      setCatDesc("");
      setCatIcon("HelpCircle");
      setCatOrder(categories.length + 1);
      setCatStatus("published");
    }
    setCatModalOpen(true);
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingCat) return;
    setSavingCat(true);
    try {
      const endpoint = editingCat?.dbId ? `help/admin/categories/${editingCat.dbId}` : "help/admin/categories";
      const method = editingCat?.dbId ? "PATCH" : "POST";
      const res = await fetchBackend(endpoint, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: catTitle.trim(),
          slug: catSlug.trim().toLowerCase(),
          description: catDesc.trim(),
          icon: catIcon,
          order: catOrder,
          status: catStatus,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        showToast("error", data.error || "Failed to save category.");
        return;
      }
      setCatModalOpen(false);
      showToast("success", editingCat ? "Category updated." : "Category created.");
      loadAll();
    } catch {
      showToast("error", "Network error saving category.");
    } finally {
      setSavingCat(false);
    }
  };

  const handleConfirmDeleteCategory = async () => {
    if (!deleteCatTarget?.dbId || deletingCat) return;
    setDeletingCat(true);
    try {
      const qs = reassignCatId ? `?reassignTo=${encodeURIComponent(reassignCatId)}` : "";
      const res = await fetchBackend(`help/admin/categories/${deleteCatTarget.dbId}${qs}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        showToast("error", data.error || "Failed to delete category.");
        return;
      }
      setDeleteCatTarget(null);
      setReassignCatId("");
      showToast("success", "Category deleted.");
      loadAll();
    } catch {
      showToast("error", "Network error deleting category.");
    } finally {
      setDeletingCat(false);
    }
  };

  const previewCategoryTitle = useMemo(() => {
    return categories.find((c) => c.slug === editorForm.categorySlug)?.title || editorForm.categorySlug;
  }, [categories, editorForm.categorySlug]);

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Top Stats Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4">
        <div className="rounded-2xl border border-white/[0.08] bg-[#111722] p-4 space-y-1">
          <p className="text-[11px] uppercase font-bold tracking-wider text-slate-400">Total Guides</p>
          <p className="text-2xl font-extrabold text-white">{stats.totalGuides}</p>
        </div>
        <div className="rounded-2xl border border-emerald-500/20 bg-[#111722] p-4 space-y-1">
          <p className="text-[11px] uppercase font-bold tracking-wider text-emerald-400">Published</p>
          <p className="text-2xl font-extrabold text-emerald-300">{stats.publishedGuides}</p>
        </div>
        <div className="rounded-2xl border border-amber-500/20 bg-[#111722] p-4 space-y-1">
          <p className="text-[11px] uppercase font-bold tracking-wider text-amber-400">Drafts</p>
          <p className="text-2xl font-extrabold text-amber-300">{stats.draftGuides}</p>
        </div>
        <div className="rounded-2xl border border-sky-500/20 bg-[#111722] p-4 space-y-1">
          <p className="text-[11px] uppercase font-bold tracking-wider text-sky-400">Pending Review</p>
          <p className="text-2xl font-extrabold text-sky-300">{stats.pendingReviewGuides}</p>
        </div>
        <div className="rounded-2xl border border-white/[0.08] bg-[#111722] p-4 space-y-1 col-span-2 lg:col-span-1">
          <p className="text-[11px] uppercase font-bold tracking-wider text-slate-400">Categories</p>
          <p className="text-2xl font-extrabold text-[#D4AF37]">{stats.totalCategories}</p>
        </div>
      </div>

      {/* Header & Sub-tabs */}
      <div className="rounded-2xl border border-white/[0.08] bg-[#111722] p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-2">
            {[
              { id: "guides", label: "Guides", icon: BookOpen },
              { id: "categories", label: "Categories", icon: Layers },
              { id: "audit", label: "Audit Trail", icon: History },
            ].map((t) => {
              const Icon = t.icon;
              const active = subTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSubTab(t.id as "guides" | "categories" | "audit")}
                  className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition ${
                    active
                      ? "bg-[#D4AF37] text-slate-950 shadow-md shadow-[#D4AF37]/20"
                      : "border border-white/10 bg-white/[0.03] text-slate-300 hover:bg-white/[0.07]"
                  }`}
                >
                  <Icon size={14} />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={loadAll}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs font-semibold text-slate-300 hover:bg-white/[0.08]"
            >
              <RefreshCw size={13} />
              <span>Refresh</span>
            </button>
            {subTab === "categories" ? (
              <button
                type="button"
                onClick={() => openCategoryModal()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#D4AF37] px-4 py-2 text-xs font-bold text-slate-950 hover:brightness-110 transition"
              >
                <Plus size={14} />
                <span>New Category</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={openNewGuideEditor}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#D4AF37] px-4 py-2 text-xs font-bold text-slate-950 hover:brightness-110 transition"
              >
                <Plus size={14} />
                <span>Create Guide</span>
              </button>
            )}
          </div>
        </div>

        {loadError && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
            {loadError}
          </div>
        )}

        {/* SUBTAB: GUIDES */}
        {subTab === "guides" && (
          <div className="space-y-4">
            {/* Search & Filters */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Search guides..."
                  className="w-full rounded-xl border border-white/10 bg-[#0b0f17] py-2 pl-9 pr-3 text-xs text-white placeholder-slate-500 focus:border-[#D4AF37] focus:outline-none"
                />
              </div>

              <select
                value={filterCategory}
                onChange={(e) => {
                  setFilterCategory(e.target.value);
                  setPage(1);
                }}
                className="rounded-xl border border-white/10 bg-[#0b0f17] px-3 py-2 text-xs text-slate-200 focus:border-[#D4AF37] focus:outline-none"
              >
                <option value="all">All Categories</option>
                {categories.map((c) => (
                  <option key={c.slug} value={c.slug}>
                    {c.title}
                  </option>
                ))}
              </select>

              <select
                value={filterPlatform}
                onChange={(e) => {
                  setFilterPlatform(e.target.value);
                  setPage(1);
                }}
                className="rounded-xl border border-white/10 bg-[#0b0f17] px-3 py-2 text-xs text-slate-200 focus:border-[#D4AF37] focus:outline-none"
              >
                <option value="all">All Platforms</option>
                {PLATFORM_CHOICES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>

              <select
                value={filterStatus}
                onChange={(e) => {
                  setFilterStatus(e.target.value);
                  setPage(1);
                }}
                className="rounded-xl border border-white/10 bg-[#0b0f17] px-3 py-2 text-xs text-slate-200 focus:border-[#D4AF37] focus:outline-none"
              >
                <option value="all">All Statuses</option>
                <option value="published">Published</option>
                <option value="draft">Draft</option>
                <option value="pending_review">Pending Review</option>
                <option value="unpublished">Unpublished</option>
                <option value="archived">Archived</option>
              </select>
            </div>

            {loading ? (
              <div className="py-12 text-center text-xs text-slate-400">
                <Loader2 className="mx-auto mb-2 size-6 animate-spin text-[#D4AF37]" />
                Loading Help Center guides...
              </div>
            ) : guides.length === 0 ? (
              <div className="rounded-2xl border border-white/[0.06] bg-[#0b0f17] p-8 text-center text-xs text-slate-400">
                No guides match the selected filters.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-white/[0.08] text-[11px] uppercase tracking-wider text-slate-400">
                      <th className="py-3 px-3">Title</th>
                      <th className="py-3 px-3">Category</th>
                      <th className="py-3 px-3">Platform</th>
                      <th className="py-3 px-3">Status</th>
                      <th className="py-3 px-3">Updated</th>
                      <th className="py-3 px-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06]">
                    {guides.map((g) => {
                      const st = STATUS_BADGE[g.status || "draft"];
                      return (
                        <tr key={g.id} className="hover:bg-white/[0.02]">
                          <td className="py-3 px-3">
                            <div className="font-bold text-white">{g.title}</div>
                            <div className="text-[11px] text-slate-500">/{g.slug}</div>
                          </td>
                          <td className="py-3 px-3 text-slate-300">{g.categoryName}</td>
                          <td className="py-3 px-3 text-slate-300">{g.platform || "—"}</td>
                          <td className="py-3 px-3">
                            <span className={`inline-block rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${st.cls}`}>
                              {st.label}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-slate-400">{g.lastUpdated}</td>
                          <td className="py-3 px-3 text-right">
                            <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => openEditGuideEditor(g.slug)}
                                className="rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:bg-white/10"
                              >
                                Edit
                              </button>
                              {g.status !== "published" ? (
                                <button
                                  type="button"
                                  onClick={() => handleQuickStatusChange(g, "published")}
                                  className="rounded-lg border border-emerald-500/30 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-500/25"
                                >
                                  Publish
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => handleQuickStatusChange(g, "unpublished")}
                                  className="rounded-lg border border-amber-500/30 bg-amber-500/15 px-2.5 py-1 text-[11px] font-semibold text-amber-300 hover:bg-amber-500/25"
                                >
                                  Unpublish
                                </button>
                              )}
                              {g.status !== "archived" && (
                                <button
                                  type="button"
                                  onClick={() => handleQuickStatusChange(g, "archived")}
                                  className="rounded-lg border border-white/10 px-2 py-1 text-[11px] text-slate-400 hover:text-white"
                                  title="Archive"
                                >
                                  <Archive size={12} />
                                </button>
                              )}
                              {g.status !== "published" && (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteGuide(g)}
                                  className="rounded-lg border border-rose-500/30 bg-rose-500/15 px-2 py-1 text-[11px] text-rose-300 hover:bg-rose-500/25"
                                  title="Delete"
                                >
                                  <Trash2 size={12} />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {/* Pagination */}
            {totalPages > 1 && (
              <div className="flex items-center justify-between pt-2 text-xs text-slate-400">
                <span>
                  Page {page} of {totalPages} ({totalGuidesFiltered} guides)
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="rounded-lg border border-white/10 px-3 py-1 disabled:opacity-40"
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    disabled={page >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="rounded-lg border border-white/10 px-3 py-1 disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}

            {/* Recently Updated Snapshot */}
            {recentGuides.length > 0 && (
              <div className="pt-4 border-t border-white/[0.06] space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                  <Clock size={13} className="text-[#D4AF37]" />
                  <span>Recently Updated</span>
                </h3>
                <div className="flex flex-wrap gap-2">
                  {recentGuides.map((rg) => (
                    <button
                      key={rg.id}
                      type="button"
                      onClick={() => openEditGuideEditor(rg.slug)}
                      className="rounded-xl border border-white/10 bg-[#0b0f17] px-3 py-1.5 text-[11px] text-slate-300 hover:border-[#D4AF37]/40 hover:text-white transition"
                    >
                      {rg.title} <span className="text-slate-500">({rg.lastUpdated})</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* SUBTAB: CATEGORIES */}
        {subTab === "categories" && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {categories.map((cat) => (
              <div
                key={cat.id}
                className="rounded-2xl border border-white/[0.08] bg-[#0b0f17] p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="grid size-9 place-items-center rounded-xl border border-[#D4AF37]/30 bg-[#D4AF37]/10">
                      <HelpCategoryIcon name={cat.icon} className="size-4 text-[#D4AF37]" />
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] text-slate-400">#{cat.order}</span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                          cat.status === "published"
                            ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                            : "bg-slate-500/20 text-slate-400 border border-slate-500/30"
                        }`}
                      >
                        {cat.status}
                      </span>
                    </div>
                  </div>
                  <h3 className="text-sm font-bold text-white">{cat.title}</h3>
                  <p className="text-xs text-slate-400 leading-relaxed">{cat.description}</p>
                </div>

                <div className="flex items-center justify-between pt-3 border-t border-white/[0.06] text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setFilterCategory(cat.slug);
                      setSubTab("guides");
                    }}
                    className="font-semibold text-[#D4AF37] hover:underline"
                  >
                    {cat.guideCount} guide(s)
                  </button>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => openCategoryModal(cat)}
                      className="rounded-lg border border-white/10 px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:bg-white/10"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDeleteCatTarget(cat);
                        setReassignCatId("");
                      }}
                      className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-2 py-1 text-[11px] text-rose-300 hover:bg-rose-500/20"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* SUBTAB: AUDIT TRAIL */}
        {subTab === "audit" && (
          <div className="space-y-2">
            {auditLogs.length === 0 ? (
              <p className="py-10 text-center text-xs text-slate-400">No Help Center audit events recorded yet.</p>
            ) : (
              <div className="divide-y divide-white/[0.06]">
                {auditLogs.map((log) => (
                  <div key={log.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                    <div className="space-y-0.5">
                      <span className="font-bold text-white">{log.action}</span>
                      {log.fromStatus || log.toStatus ? (
                        <span className="ml-2 text-[11px] text-[#D4AF37]">
                          ({log.fromStatus || "none"} → {log.toStatus || "deleted"})
                        </span>
                      ) : null}
                      {log.note && <p className="text-[11px] text-slate-400">{log.note}</p>}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {log.actorEmail || `Admin #${log.actorId}`} • {new Date(log.createdAt).toLocaleString()}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* GUIDE EDITOR MODAL */}
      {editorOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 sm:p-6 backdrop-blur-sm overflow-y-auto">
          <div className="my-auto w-full max-w-4xl max-h-[92vh] flex flex-col rounded-3xl border border-white/10 bg-[#0e131d] shadow-2xl overflow-hidden">
            {/* Modal Header */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] px-6 py-4 bg-[#111722]">
              <div>
                <h2 className="text-base font-extrabold text-white">
                  {editorForm.dbId ? "Edit Help Guide" : "Create New Help Guide"}
                </h2>
                <p className="text-[11px] text-slate-400">
                  {isDirty ? "Unsaved changes" : "All changes saved"}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPreviewMode((p) => !p)}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                    previewMode
                      ? "border-[#D4AF37] bg-[#D4AF37]/15 text-[#D4AF37]"
                      : "border-white/10 bg-white/[0.04] text-slate-200"
                  }`}
                >
                  {previewMode ? <Edit3 size={13} /> : <Eye size={13} />}
                  <span>{previewMode ? "Back to Editor" : "Preview"}</span>
                </button>
                <button
                  type="button"
                  onClick={attemptCloseEditor}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
                  aria-label="Close editor"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            {/* Modal Body */}
            <div className="flex-1 overflow-y-auto p-6 space-y-5">
              {editorError && (
                <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
                  {editorError}
                </div>
              )}

              {previewMode ? (
                <div className="space-y-6 rounded-2xl border border-white/[0.08] bg-[#0b0f17] p-6">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full border border-[#D4AF37]/30 bg-[#D4AF37]/10 px-3 py-1 text-[11px] font-bold text-[#D4AF37]">
                      {previewCategoryTitle}
                    </span>
                    {editorForm.platform && (
                      <span className="rounded-full border border-white/10 bg-white/[0.05] px-3 py-1 text-[11px] text-slate-200">
                        {editorForm.platform}
                      </span>
                    )}
                    <span className="text-[11px] text-slate-400 ml-auto">
                      Last verified: {editorForm.lastVerified || "Unset"}
                    </span>
                  </div>
                  <h1 className="text-2xl font-extrabold text-white">{editorForm.title || "Untitled Guide"}</h1>
                  <p className="text-sm text-slate-300 leading-relaxed">{editorForm.overview || editorForm.shortDescription}</p>

                  {editorForm.steps.filter((s) => s.title || s.description).length > 0 && (
                    <div className="space-y-3">
                      <h3 className="text-sm font-bold text-white">Instructions</h3>
                      {editorForm.steps.map((s, idx) => (
                        <div key={idx} className="rounded-xl border border-white/[0.06] bg-[#101520] p-4 flex gap-3">
                          <span className="grid size-6 shrink-0 place-items-center rounded-lg bg-[#D4AF37] text-xs font-extrabold text-slate-950">
                            {idx + 1}
                          </span>
                          <div>
                            <div className="text-xs font-bold text-white">{s.title}</div>
                            <p className="text-xs text-slate-300 mt-1">{s.description}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {editorForm.images.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {editorForm.images.map((img, i) => (
                        <figure key={i} className="rounded-xl overflow-hidden border border-white/10">
                          <img src={resolveImageUrl(img.src)} alt={img.alt} className="w-full h-40 object-cover" />
                          {img.caption && <figcaption className="p-2 text-[11px] text-slate-400">{img.caption}</figcaption>}
                        </figure>
                      ))}
                    </div>
                  )}

                  {editorForm.warningsText.trim() && (
                    <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 space-y-1">
                      <div className="text-xs font-bold text-rose-300 flex items-center gap-1.5">
                        <AlertTriangle size={14} />
                        <span>Important Warnings</span>
                      </div>
                      <ul className="list-disc pl-5 text-xs text-rose-100 space-y-1">
                        {editorForm.warningsText.split("\n").filter(Boolean).map((w, i) => (
                          <li key={i}>{w}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-5 text-xs">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block font-semibold text-slate-300 mb-1">Guide Title *</label>
                      <input
                        type="text"
                        value={editorForm.title}
                        onChange={(e) => updateField("title", e.target.value)}
                        placeholder="e.g. How to Verify Escrow Delivery"
                        className="w-full rounded-xl border border-white/10 bg-[#0b0f17] px-3.5 py-2.5 text-white focus:border-[#D4AF37] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-300 mb-1">URL Slug *</label>
                      <input
                        type="text"
                        value={editorForm.slug}
                        onChange={(e) => {
                          setSlugManuallyEdited(true);
                          updateField("slug", e.target.value);
                        }}
                        placeholder="how-to-verify-escrow-delivery"
                        className="w-full rounded-xl border border-white/10 bg-[#0b0f17] px-3.5 py-2.5 text-white focus:border-[#D4AF37] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block font-semibold text-slate-300 mb-1">Category *</label>
                      <select
                        value={editorForm.categorySlug}
                        onChange={(e) => updateField("categorySlug", e.target.value)}
                        className="w-full rounded-xl border border-white/10 bg-[#0b0f17] px-3 py-2.5 text-white focus:border-[#D4AF37] focus:outline-none"
                      >
                        {categories.map((c) => (
                          <option key={c.slug} value={c.slug}>
                            {c.title}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-300 mb-1">Platform (Optional)</label>
                      <input
                        type="text"
                        value={editorForm.platform}
                        onChange={(e) => updateField("platform", e.target.value)}
                        placeholder="Telegram, YouTube, TikTok..."
                        className="w-full rounded-xl border border-white/10 bg-[#0b0f17] px-3.5 py-2.5 text-white focus:border-[#D4AF37] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-300 mb-1">Last Verified Date</label>
                      <input
                        type="date"
                        value={editorForm.lastVerified}
                        onChange={(e) => updateField("lastVerified", e.target.value)}
                        className="w-full rounded-xl border border-white/10 bg-[#0b0f17] px-3.5 py-2.5 text-white focus:border-[#D4AF37] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-300 mb-1">Short Description *</label>
                    <textarea
                      rows={2}
                      value={editorForm.shortDescription}
                      onChange={(e) => updateField("shortDescription", e.target.value)}
                      className="w-full rounded-xl border border-white/10 bg-[#0b0f17] px-3.5 py-2 text-white focus:border-[#D4AF37] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-300 mb-1">Overview / Introduction *</label>
                    <textarea
                      rows={3}
                      value={editorForm.overview}
                      onChange={(e) => updateField("overview", e.target.value)}
                      className="w-full rounded-xl border border-white/10 bg-[#0b0f17] px-3.5 py-2 text-white focus:border-[#D4AF37] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-300 mb-1">
                      Before You Start (one item per line)
                    </label>
                    <textarea
                      rows={2}
                      value={editorForm.beforeYouStartText}
                      onChange={(e) => updateField("beforeYouStartText", e.target.value)}
                      className="w-full rounded-xl border border-white/10 bg-[#0b0f17] px-3.5 py-2 text-white focus:border-[#D4AF37] focus:outline-none"
                    />
                  </div>

                  {/* Numbered Steps */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <label className="font-semibold text-slate-300">Numbered Instruction Steps *</label>
                      <button
                        type="button"
                        onClick={() =>
                          updateField("steps", [
                            ...editorForm.steps,
                            { stepNumber: editorForm.steps.length + 1, title: "", description: "" },
                          ])
                        }
                        className="inline-flex items-center gap-1 rounded-lg bg-[#D4AF37]/15 px-2.5 py-1 text-[11px] font-bold text-[#D4AF37] hover:bg-[#D4AF37]/25"
                      >
                        <Plus size={12} />
                        <span>Add Step</span>
                      </button>
                    </div>
                    {editorForm.steps.map((step, idx) => (
                      <div key={idx} className="rounded-xl border border-white/10 bg-[#0b0f17] p-3 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-[#D4AF37]">Step {idx + 1}</span>
                          {editorForm.steps.length > 1 && (
                            <button
                              type="button"
                              onClick={() =>
                                updateField(
                                  "steps",
                                  editorForm.steps.filter((_, i) => i !== idx)
                                )
                              }
                              className="text-rose-400 hover:text-rose-300"
                            >
                              Remove
                            </button>
                          )}
                        </div>
                        <input
                          type="text"
                          value={step.title}
                          onChange={(e) => {
                            const next = [...editorForm.steps];
                            next[idx] = { ...next[idx], title: e.target.value };
                            updateField("steps", next);
                          }}
                          placeholder="Step title"
                          className="w-full rounded-lg border border-white/10 bg-[#101520] px-3 py-1.5 text-white"
                        />
                        <textarea
                          rows={2}
                          value={step.description}
                          onChange={(e) => {
                            const next = [...editorForm.steps];
                            next[idx] = { ...next[idx], description: e.target.value };
                            updateField("steps", next);
                          }}
                          placeholder="Step instructions..."
                          className="w-full rounded-lg border border-white/10 bg-[#101520] px-3 py-1.5 text-white"
                        />
                      </div>
                    ))}
                  </div>

                  {/* Images Upload */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <label className="font-semibold text-slate-300 flex items-center gap-1.5">
                        <ImageIcon size={14} className="text-[#D4AF37]" />
                        <span>Guide Images &amp; Captions</span>
                      </label>
                      <label className="cursor-pointer inline-flex items-center gap-1.5 rounded-lg border border-[#D4AF37]/40 bg-[#D4AF37]/10 px-3 py-1 text-[11px] font-bold text-[#D4AF37] hover:bg-[#D4AF37]/20">
                        <UploadCloud size={13} />
                        <span>{uploadingImage ? "Uploading..." : "Upload Image"}</span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          className="hidden"
                          disabled={uploadingImage}
                          onChange={handleUploadGuideImage}
                        />
                      </label>
                    </div>
                    {editorForm.images.map((img, idx) => (
                      <div key={idx} className="flex flex-col sm:flex-row items-start sm:items-center gap-3 rounded-xl border border-white/10 bg-[#0b0f17] p-3">
                        <img
                          src={resolveImageUrl(img.src)}
                          alt={img.alt}
                          className="h-14 w-20 rounded-lg object-cover border border-white/10 shrink-0"
                        />
                        <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 gap-2 w-full">
                          <input
                            type="text"
                            value={img.alt}
                            onChange={(e) => {
                              const next = [...editorForm.images];
                              next[idx] = { ...next[idx], alt: e.target.value };
                              updateField("images", next);
                            }}
                            placeholder="Alt text"
                            className="rounded-lg border border-white/10 bg-[#101520] px-2.5 py-1.5 text-white"
                          />
                          <input
                            type="text"
                            value={img.caption}
                            onChange={(e) => {
                              const next = [...editorForm.images];
                              next[idx] = { ...next[idx], caption: e.target.value };
                              updateField("images", next);
                            }}
                            placeholder="Image caption"
                            className="rounded-lg border border-white/10 bg-[#101520] px-2.5 py-1.5 text-white"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemoveGuideImage(idx)}
                          className="text-rose-400 hover:text-rose-300"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block font-semibold text-slate-300 mb-1">
                        Important Warnings (one per line)
                      </label>
                      <textarea
                        rows={3}
                        value={editorForm.warningsText}
                        onChange={(e) => updateField("warningsText", e.target.value)}
                        className="w-full rounded-xl border border-white/10 bg-[#0b0f17] px-3.5 py-2 text-white"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-300 mb-1">
                        Buyer Verification (one per line)
                      </label>
                      <textarea
                        rows={3}
                        value={editorForm.buyerVerificationText}
                        onChange={(e) => updateField("buyerVerificationText", e.target.value)}
                        className="w-full rounded-xl border border-white/10 bg-[#0b0f17] px-3.5 py-2 text-white"
                      />
                    </div>
                  </div>

                  {/* Official Reference Links */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="font-semibold text-slate-300">Official Reference Links (HTTPS only)</label>
                      <button
                        type="button"
                        onClick={() =>
                          updateField("officialLinks", [...editorForm.officialLinks, { label: "", url: "https://" }])
                        }
                        className="inline-flex items-center gap-1 rounded-lg bg-white/[0.06] px-2.5 py-1 text-[11px] font-semibold text-slate-200"
                      >
                        <Plus size={12} />
                        <span>Add Link</span>
                      </button>
                    </div>
                    {editorForm.officialLinks.map((link, idx) => (
                      <div key={idx} className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          value={link.label}
                          onChange={(e) => {
                            const next = [...editorForm.officialLinks];
                            next[idx] = { ...next[idx], label: e.target.value };
                            updateField("officialLinks", next);
                          }}
                          placeholder="Reference title"
                          className="flex-1 rounded-lg border border-white/10 bg-[#0b0f17] px-3 py-1.5 text-white"
                        />
                        <input
                          type="url"
                          value={link.url}
                          onChange={(e) => {
                            const next = [...editorForm.officialLinks];
                            next[idx] = { ...next[idx], url: e.target.value };
                            updateField("officialLinks", next);
                          }}
                          placeholder="https://..."
                          className="flex-1 rounded-lg border border-white/10 bg-[#0b0f17] px-3 py-1.5 text-white"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            updateField(
                              "officialLinks",
                              editorForm.officialLinks.filter((_, i) => i !== idx)
                            )
                          }
                          className="text-rose-400 px-2"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
                    <div>
                      <label className="block font-semibold text-slate-300 mb-1">
                        Search Keywords (comma separated)
                      </label>
                      <input
                        type="text"
                        value={editorForm.keywordsText}
                        onChange={(e) => updateField("keywordsText", e.target.value)}
                        placeholder="escrow, telegram, 2fa"
                        className="w-full rounded-xl border border-white/10 bg-[#0b0f17] px-3.5 py-2 text-white"
                      />
                    </div>
                    <label className="flex items-center gap-2.5 pt-4 cursor-pointer text-slate-200">
                      <input
                        type="checkbox"
                        checked={editorForm.popular}
                        onChange={(e) => updateField("popular", e.target.checked)}
                        className="size-4 rounded border-white/20 bg-[#0b0f17]"
                      />
                      <span>Feature in Popular Guides</span>
                    </label>
                  </div>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.08] px-6 py-4 bg-[#111722]">
              <button
                type="button"
                disabled={savingGuide}
                onClick={attemptCloseEditor}
                className="rounded-xl border border-white/10 px-4 py-2 text-xs font-semibold text-slate-300 hover:bg-white/5"
              >
                Cancel
              </button>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={savingGuide}
                  onClick={() => saveGuide("draft")}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-2 text-xs font-bold text-amber-300 hover:bg-amber-500/20 disabled:opacity-50"
                >
                  <Save size={13} />
                  <span>Save Draft</span>
                </button>
                <button
                  type="button"
                  disabled={savingGuide}
                  onClick={() => saveGuide("pending_review")}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-sky-500/40 bg-sky-500/10 px-4 py-2 text-xs font-bold text-sky-300 hover:bg-sky-500/20 disabled:opacity-50"
                >
                  <Send size={13} />
                  <span>Submit for Review</span>
                </button>
                {editorForm.status === "published" && (
                  <button
                    type="button"
                    disabled={savingGuide}
                    onClick={() => saveGuide("unpublished")}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.05] px-4 py-2 text-xs font-bold text-slate-200 hover:bg-white/10 disabled:opacity-50"
                  >
                    <EyeOff size={13} />
                    <span>Unpublish</span>
                  </button>
                )}
                <button
                  type="button"
                  disabled={savingGuide}
                  onClick={() => saveGuide("published")}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#D4AF37] px-5 py-2 text-xs font-bold text-slate-950 hover:brightness-110 disabled:opacity-50"
                >
                  {savingGuide ? <Loader2 size={13} className="animate-spin" /> : <CheckCircle2 size={13} />}
                  <span>Publish</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* CATEGORY MODAL */}
      {catModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#111722] p-6 shadow-2xl space-y-4">
            <h3 className="text-base font-bold text-white">
              {editingCat ? "Edit Help Category" : "Create Help Category"}
            </h3>
            <form onSubmit={handleSaveCategory} className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-300 font-semibold mb-1">Title *</label>
                <input
                  type="text"
                  required
                  value={catTitle}
                  onChange={(e) => {
                    setCatTitle(e.target.value);
                    if (!editingCat) setCatSlug(slugify(e.target.value));
                  }}
                  className="w-full rounded-xl border border-white/10 bg-[#0b0f17] px-3 py-2 text-white"
                />
              </div>
              {!editingCat && (
                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Slug *</label>
                  <input
                    type="text"
                    required
                    value={catSlug}
                    onChange={(e) => setCatSlug(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-[#0b0f17] px-3 py-2 text-white"
                  />
                </div>
              )}
              <div>
                <label className="block text-slate-300 font-semibold mb-1">Description *</label>
                <textarea
                  rows={2}
                  required
                  value={catDesc}
                  onChange={(e) => setCatDesc(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-[#0b0f17] px-3 py-2 text-white"
                />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Icon</label>
                  <select
                    value={catIcon}
                    onChange={(e) => setCatIcon(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-[#0b0f17] px-2 py-2 text-white"
                  >
                    {ICON_CHOICES.map((ic) => (
                      <option key={ic} value={ic}>
                        {ic}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Order</label>
                  <input
                    type="number"
                    min={1}
                    value={catOrder}
                    onChange={(e) => setCatOrder(Number(e.target.value) || 1)}
                    className="w-full rounded-xl border border-white/10 bg-[#0b0f17] px-2.5 py-2 text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Status</label>
                  <select
                    value={catStatus}
                    onChange={(e) => setCatStatus(e.target.value as HelpCategoryStatus)}
                    className="w-full rounded-xl border border-white/10 bg-[#0b0f17] px-2 py-2 text-white"
                  >
                    <option value="published">Active</option>
                    <option value="inactive">Inactive</option>
                  </select>
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={savingCat}
                  onClick={() => setCatModalOpen(false)}
                  className="rounded-xl border border-white/10 px-4 py-2 text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingCat}
                  className="rounded-xl bg-[#D4AF37] px-4 py-2 font-bold text-slate-950"
                >
                  {savingCat ? "Saving..." : "Save Category"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* DELETE CATEGORY WITH REASSIGNMENT MODAL */}
      {deleteCatTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#111722] p-6 shadow-2xl space-y-4 text-xs">
            <h3 className="text-base font-bold text-white">Delete Category &ldquo;{deleteCatTarget.title}&rdquo;?</h3>
            {deleteCatTarget.guideCount > 0 ? (
              <div className="space-y-3">
                <p className="text-slate-300">
                  This category currently holds <strong>{deleteCatTarget.guideCount}</strong> guide(s). Select another category to safely reassign them before deletion:
                </p>
                <select
                  value={reassignCatId}
                  onChange={(e) => setReassignCatId(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-[#0b0f17] px-3 py-2 text-white"
                >
                  <option value="">-- Select replacement category --</option>
                  {categories
                    .filter((c) => c.dbId !== deleteCatTarget.dbId)
                    .map((c) => (
                      <option key={c.id} value={String(c.dbId)}>
                        {c.title}
                      </option>
                    ))}
                </select>
              </div>
            ) : (
              <p className="text-slate-400">This category has no guides and can be safely deleted.</p>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={deletingCat}
                onClick={() => setDeleteCatTarget(null)}
                className="rounded-xl border border-white/10 px-4 py-2 text-slate-300"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingCat || (deleteCatTarget.guideCount > 0 && !reassignCatId)}
                onClick={handleConfirmDeleteCategory}
                className="rounded-xl bg-rose-500 px-4 py-2 font-bold text-white disabled:opacity-40"
              >
                {deletingCat ? "Deleting..." : "Delete Category"}
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(confirmModal?.open)}
        title={confirmModal?.title || ""}
        description={confirmModal?.description || ""}
        confirmLabel={confirmModal?.confirmLabel || "Confirm"}
        variant={confirmModal?.variant || "primary"}
        loading={confirmLoading}
        onCancel={() => {
          if (!confirmLoading) setConfirmModal(null);
        }}
        onConfirm={async () => {
          if (!confirmModal || confirmLoading) return;
          setConfirmLoading(true);
          try {
            await confirmModal.action();
            setConfirmModal(null);
          } finally {
            setConfirmLoading(false);
          }
        }}
      />
      <ToastBanner toast={toast} onClose={clearToast} />
    </div>
  );
}
