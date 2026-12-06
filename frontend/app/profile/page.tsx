"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useAuth, signInUser, signOutUser, updateAuthProfileImage } from "@/lib/auth";
import { fetchBackend, resolveImageUrl } from "@/lib/api";
import {
  ArrowDownCircle,
  ArrowLeftRight,
  ArrowUpCircle,
  Bell,
  Camera,
  ChevronRight,
  CreditCard,
  ExternalLink,
  Globe,
  Headphones,
  Heart,
  ImagePlus,
  Info,
  Layers,
  LayoutDashboard,
  ListOrdered,
  Lock,
  LogOut,
  Mail,
  MessageCircle,
  Phone,
  RefreshCw,
  ShoppingBag,
  Trash2,
  Upload,
  User,
  Wallet,
  X,
  Zap,
} from "lucide-react";

const MAX_PHOTO_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
const ALLOWED_PHOTO_TYPES = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp"]);
const ALLOWED_PHOTO_EXTENSIONS = new Set([".jpg", ".jpeg", ".png", ".webp"]);

interface UserProfileData {
  id: number;
  first_name: string;
  last_name: string;
  email: string;
  phone: string;
  balance: number;
  locked_balance: number;
  role: "user" | "admin";
  profile_image_url?: string | null;
  created_at: string;
}

export default function ProfilePage() {
  const { user, refreshUser } = useAuth();

  const [profileData, setProfileData] = useState<UserProfileData | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Modals
  const [personalModalOpen, setPersonalModalOpen] = useState(false);
  const [photoModalOpen, setPhotoModalOpen] = useState(false);
  const [languageModalOpen, setLanguageModalOpen] = useState(false);
  const [selectedLanguage, setSelectedLanguage] = useState("English");
  const [logoutModalOpen, setLogoutModalOpen] = useState(false);

  // Profile photo state
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedPhotoFile, setSelectedPhotoFile] = useState<File | null>(null);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [removingPhoto, setRemovingPhoto] = useState(false);

  // Edit form state
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");

  const loadProfile = async () => {
    if (!user?.id) return;
    setLoading(true);
    try {
      const res = await fetchBackend(`user/profile?userId=${user.id}`);
      const data = await res.json();
      if (data.success && data.user) {
        setProfileData(data.user);
        setFirstName(data.user.first_name || "");
        setLastName(data.user.last_name || "");
        setEmail(data.user.email || "");
        setPhone(data.user.phone || "");
      }
    } catch (err) {
      console.error("[Profile Load Error]:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProfile();
  }, [user?.id]);

  useEffect(() => {
    return () => {
      if (photoPreviewUrl) {
        URL.revokeObjectURL(photoPreviewUrl);
      }
    };
  }, [photoPreviewUrl]);

  const closePhotoModal = () => {
    setPhotoModalOpen(false);
    setSelectedPhotoFile(null);
    setPhotoError(null);
    if (photoPreviewUrl) {
      URL.revokeObjectURL(photoPreviewUrl);
      setPhotoPreviewUrl(null);
    }
    if (photoInputRef.current) {
      photoInputRef.current.value = "";
    }
  };

  const handlePhotoFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    setPhotoError(null);
    if (!file) return;

    const extIndex = file.name.lastIndexOf(".");
    const ext = extIndex >= 0 ? file.name.slice(extIndex).toLowerCase() : "";
    const mime = (file.type || "").toLowerCase();

    if (!ALLOWED_PHOTO_EXTENSIONS.has(ext) || (mime && !ALLOWED_PHOTO_TYPES.has(mime))) {
      setPhotoError("Please select a valid JPG, JPEG, PNG, or WEBP image file.");
      if (photoInputRef.current) photoInputRef.current.value = "";
      return;
    }

    if (file.size > MAX_PHOTO_SIZE_BYTES) {
      setPhotoError("Image size must be 5 MB or less.");
      if (photoInputRef.current) photoInputRef.current.value = "";
      return;
    }

    if (photoPreviewUrl) {
      URL.revokeObjectURL(photoPreviewUrl);
    }
    setSelectedPhotoFile(file);
    setPhotoPreviewUrl(URL.createObjectURL(file));
  };

  const handleUploadPhoto = async () => {
    if (!user?.id || !selectedPhotoFile) return;
    setUploadingPhoto(true);
    setPhotoError(null);
    setFeedback(null);

    try {
      const formData = new FormData();
      formData.append("file", selectedPhotoFile);

      const res = await fetchBackend("user/profile/photo", {
        method: "POST",
        body: formData,
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        setPhotoError(data?.error || "Failed to upload profile photo.");
        return;
      }

      const newPhotoUrl: string | null = data.profile_image_url ?? data.profileImageUrl ?? null;
      setProfileData((prev) => (prev ? { ...prev, profile_image_url: newPhotoUrl } : prev));
      updateAuthProfileImage(newPhotoUrl);
      await refreshUser?.();
      setFeedback({ type: "success", text: "Profile photo updated successfully." });
      closePhotoModal();
    } catch {
      setPhotoError("Network error uploading profile photo. Please try again.");
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleRemovePhoto = async () => {
    if (!user?.id) return;
    setRemovingPhoto(true);
    setPhotoError(null);
    setFeedback(null);

    try {
      const res = await fetchBackend("user/profile/photo", {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setPhotoError(data?.error || "Failed to remove profile photo.");
        return;
      }

      setProfileData((prev) => (prev ? { ...prev, profile_image_url: null } : prev));
      updateAuthProfileImage(null);
      await refreshUser?.();
      setFeedback({ type: "success", text: "Profile photo removed." });
      closePhotoModal();
    } catch {
      setPhotoError("Network error removing profile photo.");
    } finally {
      setRemovingPhoto(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.id) return;
    setSaving(true);
    setFeedback(null);

    try {
      const res = await fetchBackend("user/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: user.id,
          firstName,
          lastName,
          email,
          phone,
        }),
      });

      const data = await res.json();
      if (data.success && data.user) {
        setProfileData(data.user);
        // Sync with local auth storage
        const resolvedPhoto =
          data.user.profile_image_url !== undefined
            ? data.user.profile_image_url
            : profileData?.profile_image_url ?? user.profileImageUrl ?? null;
        signInUser(
          data.user.email,
          `${data.user.first_name} ${data.user.last_name}`.trim(),
          data.user.phone,
          user.token,
          data.user.id,
          Number(data.user.balance),
          data.user.role,
          resolvedPhoto
        );
        setFeedback({ type: "success", text: "Profile details updated successfully." });
        setPersonalModalOpen(false);
      } else {
        setFeedback({ type: "error", text: data.error || "Failed to update profile." });
      }
    } catch {
      setFeedback({ type: "error", text: "Network error saving profile." });
    } finally {
      setSaving(false);
    }
  };

  const handleLogout = () => {
    signOutUser();
    window.location.href = "/auth";
  };

  const availableBalance = Number(profileData?.balance ?? user?.balance ?? 0);
  const lockedBalance = Number(profileData?.locked_balance ?? 0);
  const fullName = profileData
    ? `${profileData.first_name} ${profileData.last_name}`.trim() || user?.name || "User"
    : user?.name || "User";

  const currentAvatarUrl = resolveImageUrl(profileData?.profile_image_url ?? user?.profileImageUrl) || "/logo.png";
  const hasCustomAvatar = Boolean(profileData?.profile_image_url ?? user?.profileImageUrl);

  return (
    <div className="mx-auto max-w-2xl space-y-6 pb-24">
      {/* Toast Notification */}
      {feedback && (
        <div
          className={`rounded-2xl p-4 text-xs font-semibold flex items-center justify-between shadow-lg ${
            feedback.type === "success"
              ? "bg-emerald-500/15 border border-emerald-500/30 text-emerald-300"
              : "bg-rose-500/15 border border-rose-500/30 text-rose-300"
          }`}
        >
          <span>{feedback.text}</span>
          <button
            onClick={() => setFeedback(null)}
            className="opacity-70 hover:opacity-100"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* 1. TOP HERO PROFILE CARD (REAL DATABASE DATA) */}
      <div className="relative overflow-hidden rounded-3xl border border-white/[0.08] bg-[#111722] p-6 shadow-xl">
        <div className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-amber-400/40 via-teal-400/60 to-cyan-500/40" />

        <div className="flex flex-col items-center text-center">
          {/* Avatar with custom photo or default logo & ambient glow */}
          <div className="relative mt-2">
            <div className="pointer-events-none absolute inset-0 rounded-full bg-teal-400/20 blur-xl" />
            <div className="relative grid size-24 place-items-center rounded-full overflow-hidden bg-slate-900 shadow-xl shadow-teal-950/50 ring-4 ring-amber-400/50">
              <img
                key={currentAvatarUrl}
                src={currentAvatarUrl}
                alt={fullName}
                onError={(e) => {
                  if (e.currentTarget.dataset.fallbackApplied) return;
                  e.currentTarget.dataset.fallbackApplied = "1";
                  e.currentTarget.src = "/logo.png";
                }}
                className="w-full h-full object-cover"
              />
            </div>
            <button
              type="button"
              onClick={() => setPhotoModalOpen(true)}
              aria-label="Update profile photo"
              title="Update profile photo"
              className="absolute -bottom-1 -right-1 grid size-8 place-items-center rounded-full border-2 border-[#111722] bg-amber-400 text-slate-950 shadow-lg hover:bg-amber-300 transition active:scale-95"
            >
              <Camera size={14} />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setPhotoModalOpen(true)}
            className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-[11px] font-semibold text-slate-300 hover:border-amber-400/40 hover:text-amber-300 transition"
          >
            <Camera size={12} className="text-amber-400" />
            <span>{hasCustomAvatar ? "Change Profile Photo" : "Upload Profile Photo"}</span>
          </button>

          {/* Name & Email from MySQL */}
          <h1 className="mt-4 text-xl font-bold tracking-tight text-white sm:text-2xl flex items-center gap-2">
            <span>{fullName}</span>
            {profileData?.role === "admin" && (
              <span className="rounded-full bg-amber-400/20 border border-amber-400/40 px-2 py-0.5 text-[10px] font-bold text-amber-300 uppercase">
                Admin
              </span>
            )}
          </h1>
          <p className="mt-0.5 text-xs text-slate-400">
            {profileData?.email || user?.email}
          </p>
          {profileData?.phone && (
            <p className="mt-0.5 text-[11px] text-slate-400 font-mono flex items-center justify-center gap-1">
              <Phone size={10} className="text-teal-400" />
              <span>{profileData.phone}</span>
            </p>
          )}
          <p className="mt-1 text-xs text-amber-300/90 font-medium tracking-wide">
            Everything You Need. One Marketplace.
          </p>

          {/* Two Live Balance Mini-Pills */}
          <div className="mt-6 grid w-full grid-cols-2 gap-3">
            {/* Available */}
            <div className="flex items-center gap-3 rounded-2xl border border-emerald-500/20 bg-[#0c1017] p-3 text-left shadow-sm">
              <div className="grid size-9 shrink-0 place-items-center rounded-xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                <Wallet size={16} />
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  AVAILABLE
                </p>
                <p className="text-xs sm:text-sm font-bold text-emerald-400">
                  {availableBalance.toLocaleString()} ETB
                </p>
              </div>
            </div>

            {/* Locked (Pending in Escrow) */}
            <div className="flex items-center gap-3 rounded-2xl border border-cyan-500/20 bg-[#0c1017] p-3 text-left shadow-sm">
              <div className="grid size-9 shrink-0 place-items-center rounded-xl bg-cyan-500/10 text-cyan-400 border border-cyan-500/20">
                <Lock size={16} />
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  LOCKED (ESCROW)
                </p>
                <p className="text-xs sm:text-sm font-bold text-cyan-400">
                  {lockedBalance.toLocaleString()} ETB
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 2. SECTION: PERSONALIZE */}
      <div className="space-y-2">
        <div className="flex items-center gap-1.5 px-1">
          <span className="size-2 rounded-full bg-cyan-400" />
          <h2 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            PERSONALIZE
          </h2>
        </div>

        <div className="overflow-hidden rounded-2xl border border-white/[0.08] bg-[#111722] divide-y divide-white/[0.05] shadow-md">
          {/* Profile Photo */}
          <button
            type="button"
            onClick={() => setPhotoModalOpen(true)}
            className="flex w-full items-center justify-between p-3.5 transition hover:bg-white/[0.03]"
          >
            <div className="flex items-center gap-3">
              <div className="grid size-8 place-items-center rounded-lg bg-amber-500/10 text-amber-400">
                <Camera size={16} />
              </div>
              <span className="text-xs font-semibold text-white">
                Profile Photo
              </span>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-[11px] text-slate-400 hidden sm:inline">
                {hasCustomAvatar ? "Update or Remove" : "JPG, PNG, WEBP"}
              </span>
              <ChevronRight size={16} className="text-slate-500" />
            </div>
          </button>

          {/* Personal Details */}
          <button
            type="button"
            onClick={() => setPersonalModalOpen(true)}
            className="flex w-full items-center justify-between p-3.5 transition hover:bg-white/[0.03]"
          >
            <div className="flex items-center gap-3">
              <div className="grid size-8 place-items-center rounded-lg bg-blue-500/10 text-blue-400">
                <User size={16} />
              </div>
              <span className="text-xs font-semibold text-white">
                Personal Details
              </span>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-[11px] text-slate-400 hidden sm:inline">
                Edit Name &amp; Phone
              </span>
              <ChevronRight size={16} className="text-slate-500" />
            </div>
          </button>

          {/* Language */}
          <button
            type="button"
            onClick={() => setLanguageModalOpen(true)}
            className="flex w-full items-center justify-between p-3.5 transition hover:bg-white/[0.03]"
          >
            <div className="flex items-center gap-3">
              <div className="grid size-8 place-items-center rounded-lg bg-indigo-500/10 text-indigo-400">
                <Globe size={16} />
              </div>
              <span className="text-xs font-semibold text-white">Language</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="rounded-lg bg-white/[0.05] px-2.5 py-1 text-[11px] font-medium text-slate-300">
                {selectedLanguage}
              </span>
              <ChevronRight size={16} className="text-slate-500" />
            </div>
          </button>
        </div>
      </div>

      {/* 3. SECTION: ACCOUNT QUICK LINKS */}
      <div className="space-y-2">
        <div className="flex items-center gap-1.5 px-1">
          <span className="size-2 rounded-full bg-cyan-400" />
          <h2 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            ACCOUNT
          </h2>
        </div>

        <div className="overflow-hidden rounded-2xl border border-white/[0.08] bg-[#111722] divide-y divide-white/[0.05] shadow-md">
          {/* Dashboard */}
          <Link
            href={user?.role === "admin" ? "/admin" : "/dashboard"}
            className="flex items-center justify-between p-3.5 transition hover:bg-white/[0.03]"
          >
            <div className="flex items-center gap-3">
              <div className="grid size-8 place-items-center rounded-lg bg-blue-500/10 text-blue-400">
                <LayoutDashboard size={16} />
              </div>
              <span className="text-xs font-semibold text-white">
                {user?.role === "admin"
                  ? "Admin Control Center"
                  : "Account Dashboard"}
              </span>
            </div>
            <ChevronRight size={16} className="text-slate-500" />
          </Link>

          {/* My Market Place */}
          <Link
            href="/my-marketplace"
            className="flex items-center justify-between p-3.5 transition hover:bg-white/[0.03]"
          >
            <div className="flex items-center gap-3">
              <div className="grid size-8 place-items-center rounded-lg bg-purple-500/10 text-purple-400">
                <ListOrdered size={16} />
              </div>
              <span className="text-xs font-semibold text-white">
                My Market Place
              </span>
            </div>
            <ChevronRight size={16} className="text-slate-500" />
          </Link>

          {/* Favorites */}
          <Link
            href="/favorites"
            className="flex items-center justify-between p-3.5 transition hover:bg-white/[0.03]"
          >
            <div className="flex items-center gap-3">
              <div className="grid size-8 place-items-center rounded-lg bg-rose-500/10 text-rose-400">
                <Heart size={16} />
              </div>
              <span className="text-xs font-semibold text-white">
                Favorites
              </span>
            </div>
            <ChevronRight size={16} className="text-slate-500" />
          </Link>

          {/* Notifications */}
          <Link
            href="/notifications"
            className="flex items-center justify-between p-3.5 transition hover:bg-white/[0.03]"
          >
            <div className="flex items-center gap-3">
              <div className="grid size-8 place-items-center rounded-lg bg-amber-500/10 text-amber-400">
                <Bell size={16} />
              </div>
              <span className="text-xs font-semibold text-white">
                Notifications
              </span>
            </div>
            <ChevronRight size={16} className="text-slate-500" />
          </Link>

          {/* Inbox (Escrow Trades) */}
          <Link
            href="/inbox"
            className="flex items-center justify-between p-3.5 transition hover:bg-white/[0.03]"
          >
            <div className="flex items-center gap-3">
              <div className="grid size-8 place-items-center rounded-lg bg-teal-500/10 text-teal-400">
                <Mail size={16} />
              </div>
              <span className="text-xs font-semibold text-white">
                Inbox &amp; Escrow Trades
              </span>
            </div>
            <ChevronRight size={16} className="text-slate-500" />
          </Link>
        </div>
      </div>

      {/* 4. SECTION: WALLET (LIVE ETB BALANCES) */}
      <div className="space-y-2">
        <div className="flex items-center gap-1.5 px-1">
          <span className="size-2 rounded-full bg-emerald-400" />
          <h2 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            WALLET
          </h2>
        </div>

        <div className="overflow-hidden rounded-2xl border border-white/[0.08] bg-[#111722] divide-y divide-white/[0.05] shadow-md">
          {/* Available Balance */}
          <div className="flex items-center justify-between p-3.5">
            <div className="flex items-center gap-3">
              <div className="grid size-8 place-items-center rounded-lg bg-teal-500/10 text-teal-400">
                <Wallet size={16} />
              </div>
              <span className="text-xs font-semibold text-white">
                Available Balance
              </span>
            </div>
            <span className="rounded-lg border border-teal-500/30 bg-teal-500/10 px-2.5 py-0.5 text-xs font-bold text-teal-400">
              {availableBalance.toLocaleString()} ETB
            </span>
          </div>

          {/* Locked Balance in Escrow */}
          <div className="flex items-center justify-between p-3.5">
            <div className="flex items-center gap-3">
              <div className="grid size-8 place-items-center rounded-lg bg-cyan-500/10 text-cyan-400">
                <Lock size={16} />
              </div>
              <span className="text-xs font-semibold text-white">
                Locked in Escrow
              </span>
            </div>
            <span className="rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-0.5 text-xs font-bold text-cyan-400">
              {lockedBalance.toLocaleString()} ETB
            </span>
          </div>

          {/* Transactions */}
          <Link
            href="/transactions"
            className="flex items-center justify-between p-3.5 transition hover:bg-white/[0.03]"
          >
            <div className="flex items-center gap-3">
              <div className="grid size-8 place-items-center rounded-lg bg-purple-500/10 text-purple-400">
                <ArrowLeftRight size={16} />
              </div>
              <span className="text-xs font-semibold text-white">
                Transaction History
              </span>
            </div>
            <ChevronRight size={16} className="text-slate-500" />
          </Link>

          {/* Deposit */}
          <Link
            href="/deposit"
            className="flex items-center justify-between p-3.5 transition hover:bg-white/[0.03]"
          >
            <div className="flex items-center gap-3">
              <div className="grid size-8 place-items-center rounded-lg bg-teal-500/10 text-teal-400">
                <ArrowDownCircle size={16} />
              </div>
              <span className="text-xs font-semibold text-white">
                Deposit ETB
              </span>
            </div>
            <ChevronRight size={16} className="text-slate-500" />
          </Link>

          {/* Withdraw */}
          <Link
            href="/withdraw"
            className="flex items-center justify-between p-3.5 transition hover:bg-white/[0.03]"
          >
            <div className="flex items-center gap-3">
              <div className="grid size-8 place-items-center rounded-lg bg-amber-500/10 text-amber-400">
                <ArrowUpCircle size={16} />
              </div>
              <span className="text-xs font-semibold text-white">
                Withdraw ETB
              </span>
            </div>
            <ChevronRight size={16} className="text-slate-500" />
          </Link>
        </div>
      </div>

      {/* 5. SECTION: NEED HELP? */}
      <div className="space-y-2">
        <div className="flex items-center gap-1.5 px-1">
          <span className="size-2 rounded-full bg-cyan-400" />
          <h2 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            NEED HELP?
          </h2>
        </div>

        <div className="overflow-hidden rounded-2xl border border-white/[0.08] bg-[#111722] shadow-md">
          <a
            href="https://t.me/seid6363"
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-between p-3.5 transition hover:bg-white/[0.03]"
          >
            <div className="flex items-center gap-3">
              <div className="grid size-8 place-items-center rounded-lg bg-sky-500/10 text-sky-400">
                <Headphones size={16} />
              </div>
              <span className="text-xs font-semibold text-white">
                Contact Telegram Support
              </span>
            </div>
            <ExternalLink size={15} className="text-sky-400" />
          </a>
        </div>
      </div>

      {/* 6. SECTION: ABOUT */}
      <div className="space-y-2">
        <div className="flex items-center gap-1.5 px-1">
          <span className="size-2 rounded-full bg-amber-400" />
          <h2 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            ABOUT
          </h2>
        </div>

        <div className="overflow-hidden rounded-2xl border border-white/[0.08] bg-[#111722] shadow-md">
          <div className="flex items-center justify-between p-3.5">
            <div className="flex items-center gap-3">
              <div className="grid size-8 place-items-center rounded-lg bg-slate-800 text-slate-400">
                <Info size={16} />
              </div>
              <span className="text-xs font-semibold text-white">
                Platform Version
              </span>
            </div>
            <span className="rounded-lg bg-white/[0.05] px-2.5 py-1 text-[11px] font-mono text-amber-300">
              v1.0.0 
            </span>
          </div>
        </div>
      </div>

      {/* 7. SECTION: LOGOUT */}
      <div className="pt-2">
        <button
          type="button"
          onClick={() => setLogoutModalOpen(true)}
          className="flex w-full items-center justify-between rounded-2xl border border-rose-500/20 bg-rose-500/5 p-3.5 text-left transition hover:bg-rose-500/10 hover:border-rose-500/30 shadow-md"
        >
          <div className="flex items-center gap-3">
            <div className="grid size-8 place-items-center rounded-lg bg-rose-500/10 text-rose-400">
              <LogOut size={16} />
            </div>
            <span className="text-xs font-bold text-rose-400">Logout</span>
          </div>
          <ChevronRight size={16} className="text-rose-400" />
        </button>
      </div>

      {/* Brand Footer */}
      <div className="pt-6 text-center">
        <p className="font-serif text-xs font-medium tracking-wide text-slate-500">
          Hulu Market &bull; Secured with Escrow Protection
        </p>
      </div>

      {/* MODAL: Profile Photo Upload */}
      {photoModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#111722] p-6 shadow-2xl space-y-5">
            <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
              <div className="flex items-center gap-2">
                <Camera size={18} className="text-amber-400" />
                <h3 className="text-base font-bold text-white">
                  Update Profile Photo
                </h3>
              </div>
              <button
                type="button"
                onClick={closePhotoModal}
                className="text-slate-400 hover:text-white"
              >
                <X size={18} />
              </button>
            </div>

            <div className="flex flex-col items-center text-center space-y-4">
              {/* Circular Preview */}
              <div className="relative">
                <div className="grid size-28 place-items-center rounded-full overflow-hidden bg-slate-900 ring-4 ring-amber-400/50 shadow-xl">
                  <img
                    key={photoPreviewUrl || currentAvatarUrl}
                    src={photoPreviewUrl || currentAvatarUrl}
                    alt="Profile preview"
                    onError={(e) => {
                      if (e.currentTarget.dataset.fallbackApplied) return;
                      e.currentTarget.dataset.fallbackApplied = "1";
                      e.currentTarget.src = "/logo.png";
                    }}
                    className="w-full h-full object-cover"
                  />
                </div>
                {photoPreviewUrl && (
                  <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 rounded-full bg-emerald-500 px-2 py-0.5 text-[10px] font-bold text-slate-950 shadow">
                    Preview
                  </span>
                )}
              </div>

              <input
                ref={photoInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handlePhotoFileChange}
                className="hidden"
              />

              <button
                type="button"
                onClick={() => photoInputRef.current?.click()}
                disabled={uploadingPhoto || removingPhoto}
                className="w-full rounded-xl border border-dashed border-amber-500/40 bg-[#0c1017] px-4 py-4 text-xs text-slate-300 hover:border-amber-400 hover:bg-white/[0.03] transition flex flex-col items-center gap-2 disabled:opacity-50"
              >
                <ImagePlus size={22} className="text-amber-400" />
                <span className="font-semibold text-white">
                  {selectedPhotoFile ? "Choose a different image" : "Click to select an image"}
                </span>
                <span className="text-[11px] text-slate-400">
                  Supports JPG, JPEG, PNG, or WEBP up to 5 MB
                </span>
              </button>

              {selectedPhotoFile && (
                <div className="w-full rounded-xl border border-white/[0.06] bg-[#0c1017] px-3.5 py-2.5 flex items-center justify-between text-xs">
                  <span className="truncate font-medium text-slate-200 max-w-[70%]">
                    {selectedPhotoFile.name}
                  </span>
                  <span className="font-mono text-[11px] text-amber-300 shrink-0">
                    {(selectedPhotoFile.size / 1024).toFixed(1)} KB
                  </span>
                </div>
              )}

              {photoError && (
                <div className="w-full rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-300 text-left">
                  {photoError}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/[0.06]">
              <div>
                {hasCustomAvatar && (
                  <button
                    type="button"
                    onClick={handleRemovePhoto}
                    disabled={uploadingPhoto || removingPhoto}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs font-semibold text-rose-300 hover:bg-rose-500/20 disabled:opacity-50"
                  >
                    <Trash2 size={13} />
                    <span>{removingPhoto ? "Removing..." : "Remove"}</span>
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={closePhotoModal}
                  disabled={uploadingPhoto || removingPhoto}
                  className="rounded-xl border border-white/10 px-4 py-2 text-xs font-semibold text-slate-300 hover:bg-white/10 disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleUploadPhoto}
                  disabled={!selectedPhotoFile || uploadingPhoto || removingPhoto}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-5 py-2 text-xs font-bold text-slate-950 hover:bg-amber-300 shadow-md disabled:opacity-50"
                >
                  <Upload size={14} />
                  <span>{uploadingPhoto ? "Uploading..." : "Upload & Save"}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: Personal Details (Updates to MySQL) */}
      {personalModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#111722] p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
              <h3 className="text-base font-bold text-white">
                Edit Personal Details
              </h3>
              <button
                type="button"
                onClick={() => setPersonalModalOpen(false)}
                className="text-slate-400 hover:text-white"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveProfile} className="mt-4 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs text-slate-400">First Name</label>
                  <input
                    type="text"
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    required
                    className="w-full rounded-xl border border-white/[0.08] bg-[#0c1017] px-3.5 py-2 text-xs text-white focus:border-teal-400 focus:outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs text-slate-400">Last Name</label>
                  <input
                    type="text"
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    required
                    className="w-full rounded-xl border border-white/[0.08] bg-[#0c1017] px-3.5 py-2 text-xs text-white focus:border-teal-400 focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs text-slate-400">Email Address</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  className="w-full rounded-xl border border-white/[0.08] bg-[#0c1017] px-3.5 py-2 text-xs text-white focus:border-teal-400 focus:outline-none"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs text-slate-400">Phone Number</label>
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+251..."
                  required
                  className="w-full rounded-xl border border-white/[0.08] bg-[#0c1017] px-3.5 py-2 text-xs text-white focus:border-teal-400 focus:outline-none"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs text-slate-400">Country</label>
                <input
                  type="text"
                  disabled
                  value="Ethiopia (ET)"
                  className="w-full rounded-xl border border-white/[0.08] bg-[#0c1017] px-3.5 py-2 text-xs text-slate-500 cursor-not-allowed"
                />
              </div>

              <div className="mt-6 flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setPersonalModalOpen(false)}
                  className="rounded-xl border border-white/10 px-4 py-2 text-xs font-semibold text-slate-300 hover:bg-white/10"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-teal-500 px-5 py-2 text-xs font-bold text-slate-950 hover:bg-teal-400 shadow-md disabled:opacity-50"
                >
                  {saving ? "Saving to MySQL..." : "Save to Database"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: Language Selection */}
      {languageModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-2xl border border-white/10 bg-[#111722] p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
              <h3 className="text-base font-bold text-white">
                Select Language
              </h3>
              <button
                type="button"
                onClick={() => setLanguageModalOpen(false)}
                className="text-slate-400 hover:text-white"
              >
                <X size={18} />
              </button>
            </div>

            <div className="mt-4 space-y-2">
              {[
                "English",
                "Amharic (አማርኛ)",
                "Afaan Oromoo",
                "Tigrinya (ትግርኛ)",
              ].map((lang) => (
                <button
                  key={lang}
                  type="button"
                  onClick={() => {
                    setSelectedLanguage(lang);
                    setLanguageModalOpen(false);
                  }}
                  className={`w-full rounded-xl p-3 text-left text-xs font-semibold transition flex items-center justify-between ${
                    selectedLanguage === lang
                      ? "bg-teal-500/15 border border-teal-500/40 text-teal-300"
                      : "bg-[#0c1017] border border-white/[0.06] text-slate-300 hover:bg-white/[0.03]"
                  }`}
                >
                  <span>{lang}</span>
                  {selectedLanguage === lang && (
                    <span className="text-teal-400 font-bold">✓</span>
                  )}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* MODAL: Logout Confirmation */}
      {logoutModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-2xl border border-rose-500/30 bg-[#111722] p-6 shadow-2xl space-y-4">
            <div className="flex items-center gap-3">
              <div className="grid size-10 place-items-center rounded-xl bg-rose-500/10 text-rose-400">
                <LogOut size={20} />
              </div>
              <div>
                <h3 className="text-sm font-bold text-white">
                  Confirm Sign Out
                </h3>
                <p className="text-xs text-slate-400">
                  Are you sure you want to log out of Hulu Market?
                </p>
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setLogoutModalOpen(false)}
                className="rounded-xl border border-white/10 px-4 py-2 text-xs font-semibold text-slate-300 hover:bg-white/10"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="rounded-xl bg-rose-500 px-5 py-2 text-xs font-bold text-white hover:bg-rose-400 shadow-md"
              >
                Logout
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
