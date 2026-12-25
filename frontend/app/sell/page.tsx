"use client";

import { useState, useRef, useEffect, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { useAuth, isUserSignedIn } from "@/lib/auth";
import { fetchBackend, resolveImageUrl } from "@/lib/api";
import AcademyCourseAuthoringForm from "@/features/academy/AcademyCourseAuthoringForm";
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  Camera,
  CarFront,
  CheckCircle2,
  Clapperboard,
  FileText,
  Home,
  House,
  Image as ImageIcon,
  Info,
  Link as LinkIcon,
  Loader2,
  Monitor,
  PanelsTopLeft,
  Phone,
  Plus,
  ShieldCheck,
  TrendingUp,
  Upload,
  User,
  Users,
  X,
  Zap,
} from "lucide-react";

export type MarketplaceCategory =
  | "social-media"
  | "houses-properties"
  | "vehicles"
  | "electronics"
  | "ebooks-digital"
  | "educational-videos"
  | "home-furniture";

export type SocialPlatform =
  | "youtube"
  | "instagram"
  | "tiktok"
  | "telegram"
  | "facebook"
  | "linkedin"
  | "x";

const DEFAULT_DIGITAL_SUBCATEGORIES = [
  "Ebooks",
  "Study Notes",
  "Educational Documents",
  "Templates",
  "Guides",
  "Other Digital Products",
];

const DEFAULT_DIGITAL_FILE_FORMATS = [
  "PDF",
  "DOC",
  "DOCX",
  "PPT",
  "PPTX",
  "ZIP",
  "EPUB",
  "TXT",
  "XLS",
  "XLSX",
];

function SellPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const editChannelId = searchParams.get("editChannelId");
  const { user, mounted } = useAuth();

  // Marketplace & Platform selection
  const [selectedMarketplace, setSelectedMarketplace] =
    useState<MarketplaceCategory>("social-media");
  const [selectedPlatform, setSelectedPlatform] =
    useState<SocialPlatform>("telegram");

  // Form states for Social Media Channel
  const [displayName, setDisplayName] = useState("");
  const [channelLink, setChannelLink] = useState("");
  const [category, setCategory] = useState("");
  const [followers, setFollowers] = useState("");
  const [viewsOrLikes, setViewsOrLikes] = useState("");
  const [description, setDescription] = useState("");
  const [sellerUsername, setSellerUsername] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [price, setPrice] = useState("");
  const [agreed, setAgreed] = useState(false);

  // Form states for Digital Products
  const [digitalSubcategories, setDigitalSubcategories] = useState<string[]>(
    DEFAULT_DIGITAL_SUBCATEGORIES
  );
  const [digitalFileFormats, setDigitalFileFormats] = useState<string[]>(
    DEFAULT_DIGITAL_FILE_FORMATS
  );
  const [digitalTitle, setDigitalTitle] = useState("");
  const [digitalDescription, setDigitalDescription] = useState("");
  const [digitalSubcategory, setDigitalSubcategory] = useState("Ebooks");
  const [digitalFileFormat, setDigitalFileFormat] = useState("PDF");
  const [digitalPrice, setDigitalPrice] = useState("");
  const [digitalPageCount, setDigitalPageCount] = useState("");
  const [digitalLanguage, setDigitalLanguage] = useState("");
  const [digitalAgreed, setDigitalAgreed] = useState(false);
  const [digitalFieldErrors, setDigitalFieldErrors] = useState<
    Record<string, string>
  >({});
  const [isSubmittingDigital, setIsSubmittingDigital] = useState(false);

  // Screenshots
  const [screenshotFile, setScreenshotFile] = useState<File | null>(null);
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const [existingScreenshotUrl, setExistingScreenshotUrl] = useState<string | null>(null);

  // Status & feedback
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submittedChannelName, setSubmittedChannelName] = useState("");
  const [rejectionNotice, setRejectionNotice] = useState<string | null>(null);

  // Generic category form state
  const [itemTitle, setItemTitle] = useState("");
  const [itemCondition, setItemCondition] = useState("Brand New");

  const fileInputRef = useRef<HTMLInputElement>(null);
  const digitalCoverInputRef = useRef<HTMLInputElement>(null);

  const handleDigitalCoverChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setScreenshotFile(file);
      const url = URL.createObjectURL(file);
      setPreviewImage(url);
    }
  };

  // 1. GUEST AUTH GUARD: If not signed in, redirect to /auth?redirect=/sell
  useEffect(() => {
    if (mounted && !isUserSignedIn()) {
      router.push(`/auth?redirect=${encodeURIComponent("/sell")}`);
    }
  }, [mounted, router]);

  // Sync default user contact details
  useEffect(() => {
    if (user?.phone && !phoneNumber) {
      setPhoneNumber(user.phone);
    }
    if (user?.name && !sellerUsername) {
      setSellerUsername(`@${user.name.toLowerCase().replace(/\s+/g, "_")}`);
    }
  }, [user, phoneNumber, sellerUsername]);

  // Load existing channel if in edit/resubmit mode
  useEffect(() => {
    if (!editChannelId) return;
    fetchBackend(`channels/${editChannelId}`)
      .then((r) => r.json())
      .then((data) => {
        if (data.success && data.channel) {
          const ch = data.channel;
          if (ch.listing_type === "ebooks-digital") {
            setSelectedMarketplace("ebooks-digital");
            setDigitalTitle(ch.name || "");
            setDigitalDescription(ch.description || "");
            if (ch.subcategory) setDigitalSubcategory(ch.subcategory);
            if (ch.file_format) setDigitalFileFormat(ch.file_format);
            setDigitalPrice(String(ch.price || ""));
            setDigitalPageCount(ch.page_count ? String(ch.page_count) : "");
            setDigitalLanguage(ch.language || "");
            setDigitalAgreed(true);
          } else {
            setDisplayName(ch.name || "");
            setSelectedPlatform((ch.platform || "telegram").toLowerCase() as SocialPlatform);
            setCategory(ch.category || "");
            setFollowers(ch.subscribers || "");
            setViewsOrLikes(ch.views_or_likes || "");
            setDescription(ch.description || "");
            setChannelLink(ch.link_url || "");
            setPrice(String(ch.price || ""));
            setAgreed(true);
          }
          setSellerUsername(ch.seller_username || "");
          setPhoneNumber(ch.seller_phone || "");
          if (ch.screenshot_url) {
            setExistingScreenshotUrl(ch.screenshot_url);
            setPreviewImage(resolveImageUrl(ch.screenshot_url));
          }
          if (ch.rejection_reason) {
            setRejectionNotice(ch.rejection_reason);
          }
        }
      })
      .catch(() => {});
  }, [editChannelId]);

  // Fetch available digital subcategories and formats from backend categories API
  useEffect(() => {
    fetchBackend("channels/categories")
      .then((r) => r.json())
      .then((data) => {
        if (data.success && Array.isArray(data.categories)) {
          const digitalCat = data.categories.find(
            (c: { id?: string }) => c.id === "ebooks-digital"
          );
          if (digitalCat) {
            if (Array.isArray(digitalCat.subcategories) && digitalCat.subcategories.length > 0) {
              setDigitalSubcategories(digitalCat.subcategories);
              setDigitalSubcategory((prev) =>
                digitalCat.subcategories.includes(prev) ? prev : digitalCat.subcategories[0]
              );
            }
            if (Array.isArray(digitalCat.fileFormats) && digitalCat.fileFormats.length > 0) {
              setDigitalFileFormats(digitalCat.fileFormats);
              setDigitalFileFormat((prev) =>
                digitalCat.fileFormats.includes(prev) ? prev : digitalCat.fileFormats[0]
              );
            }
          }
        }
      })
      .catch(() => {});
  }, []);

  const marketplaceItems: {
    id: MarketplaceCategory;
    label: string;
    icon: React.ReactNode;
  }[] = [
    {
      id: "social-media",
      label: "Social Media Channels",
      icon: <PanelsTopLeft size={18} />,
    },
    {
      id: "houses-properties",
      label: "Houses & Properties",
      icon: <House size={18} />,
    },
    {
      id: "vehicles",
      label: "Vehicles",
      icon: <CarFront size={18} />,
    },
    {
      id: "electronics",
      label: "Electronics",
      icon: <Monitor size={18} />,
    },
    {
      id: "ebooks-digital",
      label: "Ebooks & Digital Products",
      icon: <BookOpen size={18} />,
    },
    {
      id: "educational-videos",
      label: "Educational Videos",
      icon: <Clapperboard size={18} />,
    },
    {
      id: "home-furniture",
      label: "Home & Furniture",
      icon: <Home size={18} />,
    },
  ];

  const socialPlatforms: {
    id: SocialPlatform;
    label: string;
    icon: React.ReactNode;
  }[] = [
    {
      id: "telegram",
      label: "Telegram",
      icon: (
        <svg className="size-5" viewBox="0 0 24 24" fill="currentColor">
          <path d="m20.665 3.717-17.73 6.837c-1.21.486-1.203 1.161-.222 1.462l4.552 1.42 10.532-6.645c.498-.303.953-.14.579.192l-8.533 7.701h-.002l-.313 4.67c.458 0 .66-.21.916-.458l2.199-2.138 4.573 3.378c.843.465 1.45.225 1.66-.782l3.003-14.152c.307-1.23-.468-1.787-1.214-1.465z" />
        </svg>
      ),
    },
    {
      id: "youtube",
      label: "YouTube",
      icon: (
        <svg className="size-5" viewBox="0 0 24 24" fill="currentColor">
          <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z" />
        </svg>
      ),
    },
    {
      id: "instagram",
      label: "Instagram",
      icon: (
        <svg className="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
          <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
          <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
        </svg>
      ),
    },
    {
      id: "facebook",
      label: "Facebook",
      icon: (
        <svg className="size-5" viewBox="0 0 24 24" fill="currentColor">
          <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
        </svg>
      ),
    },
    {
      id: "tiktok",
      label: "TikTok",
      icon: (
        <svg className="size-5" viewBox="0 0 24 24" fill="currentColor">
          <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64 2.93 2.93 0 0 1 .88.13V9.4a6.84 6.84 0 0 0-1-.05A6.33 6.33 0 0 0 5 20.1a6.34 6.34 0 0 0 10.86-4.43v-7a8.16 8.16 0 0 0 4.77 1.52v-3.4a4.85 4.85 0 0 1-1.04-.1z" />
        </svg>
      ),
    },
    {
      id: "linkedin",
      label: "LinkedIn",
      icon: (
        <svg className="size-5" viewBox="0 0 24 24" fill="currentColor">
          <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.35V9h3.414v1.561h.049c.476-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286ZM5.337 7.433a2.062 2.062 0 1 1 0-4.124 2.062 2.062 0 0 1 0 4.124ZM7.119 20.452H3.555V9h3.564v11.452ZM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003Z" />
        </svg>
      ),
    },
    {
      id: "x",
      label: "X",
      icon: (
        <svg className="size-5" viewBox="0 0 24 24" fill="currentColor">
          <path d="M18.901 1.153h3.68l-8.04 9.19L24 22.847h-7.406l-5.8-7.584-6.64 7.584H.47l8.6-9.83L0 1.153h7.594l5.243 6.932 6.064-6.932Zm-1.291 19.49h2.039L6.486 3.218H4.298L17.61 20.643Z" />
        </svg>
      ),
    },
  ];

  const platformContactConfig: Record<
    SocialPlatform,
    {
      platformName: string;
      label: string;
      placeholder: string;
      dotColor: string;
      borderFocus: string;
      linkPlaceholder: string;
      hint: string;
    }
  > = {
    telegram: {
      platformName: "Telegram",
      label: "Telegram Handle",
      placeholder: "@seid_seller",
      dotColor: "bg-cyan-400",
      borderFocus: "focus-within:border-cyan-400",
      linkPlaceholder: "https://t.me/your_channel",
      hint: "Your seller contact username (e.g. @seid_sualeh)",
    },
    youtube: {
      platformName: "YouTube",
      label: "YouTube Handle",
      placeholder: "@channel_owner",
      dotColor: "bg-red-500",
      borderFocus: "focus-within:border-red-500",
      linkPlaceholder: "https://youtube.com/@yourchannel",
      hint: "Your channel handle or manager username",
    },
    instagram: {
      platformName: "Instagram",
      label: "Instagram Handle",
      placeholder: "@username",
      dotColor: "bg-pink-500",
      borderFocus: "focus-within:border-pink-500",
      linkPlaceholder: "https://instagram.com/yourhandle",
      hint: "Your Instagram seller account handle",
    },
    facebook: {
      platformName: "Facebook",
      label: "Facebook Profile / Page",
      placeholder: "facebook.com/seller_profile",
      dotColor: "bg-blue-500",
      borderFocus: "focus-within:border-blue-500",
      linkPlaceholder: "https://facebook.com/yourpage",
      hint: "Your Facebook contact profile or page link",
    },
    tiktok: {
      platformName: "TikTok",
      label: "TikTok Handle",
      placeholder: "@tiktok_user",
      dotColor: "bg-cyan-400",
      borderFocus: "focus-within:border-cyan-400",
      linkPlaceholder: "https://tiktok.com/@yourchannel",
      hint: "Your TikTok seller handle",
    },
    linkedin: {
      platformName: "LinkedIn",
      label: "LinkedIn Profile / Page",
      placeholder: "linkedin.com/in/yourprofile",
      dotColor: "bg-sky-500",
      borderFocus: "focus-within:border-sky-500",
      linkPlaceholder: "https://linkedin.com/in/yourprofile",
      hint: "Your LinkedIn profile or company page link",
    },
    x: {
      platformName: "X",
      label: "X Handle",
      placeholder: "@username",
      dotColor: "bg-slate-300",
      borderFocus: "focus-within:border-slate-300",
      linkPlaceholder: "https://x.com/yourhandle",
      hint: "Your X (formerly Twitter) username",
    },
  };

  const currentContactConfig = platformContactConfig[selectedPlatform];

  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setScreenshotFile(file);
      const url = URL.createObjectURL(file);
      setPreviewImage(url);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    if (!agreed) {
      setSubmitError("Please confirm the mandatory seller permission declaration before submitting.");
      return;
    }

    if (!displayName.trim()) {
      setSubmitError("Please enter the Displayed Name of your social media channel (the name visible to buyers).");
      return;
    }

    const priceNum = Number(price);
    if (isNaN(priceNum) || priceNum <= 0) {
      setSubmitError("Please enter a valid selling price in ETB.");
      return;
    }

    setIsSubmitting(true);
    try {
      // 1. Upload screenshot if a new file was selected
      let uploadedScreenshotUrl = existingScreenshotUrl;
      if (screenshotFile) {
        const formData = new FormData();
        formData.append("file", screenshotFile);
        const uploadRes = await fetchBackend("upload?visibility=public", {
          method: "POST",
          body: formData,
        });
        const uploadData = await uploadRes.json();
        if (uploadData.success && uploadData.url) {
          uploadedScreenshotUrl = uploadData.url;
        } else {
          setSubmitError(uploadData?.error || "Failed to upload dashboard screenshot. Please try again.");
          setIsSubmitting(false);
          return;
        }
      }

      const capitalizedPlatform =
        selectedPlatform.charAt(0).toUpperCase() + selectedPlatform.slice(1);

      const payload = {
        sellerId: user?.id,
        name: displayName.trim(),
        platform: capitalizedPlatform,
        category: category || "General",
        subscribers: followers || "0",
        views_or_likes: viewsOrLikes || "Active",
        description: description.trim(),
        link_url: channelLink.trim(),
        screenshot_url: uploadedScreenshotUrl,
        seller_username: sellerUsername.trim(),
        seller_phone: phoneNumber.trim(),
        price: priceNum,
        agreed_declaration: true,
      };

      const path = editChannelId ? `channels/${editChannelId}/resubmit` : "channels";
      const method = editChannelId ? "PATCH" : "POST";

      const res = await fetchBackend(path, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (data.success) {
        setSubmittedChannelName(displayName);
        setSubmitted(true);
      } else {
        setSubmitError(data.error || "Failed to submit listing. Please try again.");
      }
    } catch {
      setSubmitError("Network error. Please check your connection and try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const validateDigitalForm = (): boolean => {
    const errors: Record<string, string> = {};

    const trimmedTitle = digitalTitle.trim();
    if (!trimmedTitle) {
      errors.title = "Product title is required.";
    } else if (trimmedTitle.length < 2) {
      errors.title = "Product title must be at least 2 characters.";
    } else if (trimmedTitle.length > 255) {
      errors.title = "Product title must not exceed 255 characters.";
    }

    const trimmedDesc = digitalDescription.trim();
    if (!trimmedDesc) {
      errors.description = "Product description is required.";
    } else if (trimmedDesc.length > 5000) {
      errors.description = "Description must not exceed 5,000 characters.";
    }

    if (!digitalSubcategory.trim()) {
      errors.subcategory = "Please select a digital product subcategory.";
    } else if (
      !digitalSubcategories.some(
        (s) => s.toLowerCase() === digitalSubcategory.trim().toLowerCase()
      )
    ) {
      errors.subcategory = `Invalid subcategory. Must be one of: ${digitalSubcategories.join(", ")}`;
    }

    if (!digitalFileFormat.trim()) {
      errors.fileFormat = "Please select a file format.";
    } else if (
      !digitalFileFormats.some(
        (f) => f.toUpperCase() === digitalFileFormat.trim().toUpperCase()
      )
    ) {
      errors.fileFormat = `Invalid format. Must be one of: ${digitalFileFormats.join(", ")}`;
    }

    const priceNum = Number(digitalPrice);
    if (!digitalPrice || isNaN(priceNum) || priceNum <= 0) {
      errors.price = "A valid selling price greater than 0 ETB is required.";
    }

    if (digitalPageCount.trim()) {
      const pageNum = Number(digitalPageCount);
      if (!Number.isInteger(pageNum) || pageNum <= 0) {
        errors.pageCount = "Page count must be a positive whole number.";
      } else if (pageNum > 100000) {
        errors.pageCount = "Page count cannot exceed 100,000.";
      }
    }

    if (digitalLanguage.trim().length > 50) {
      errors.language = "Language must not exceed 50 characters.";
    }

    if (!digitalAgreed) {
      errors.agreed = "You must confirm the ownership and authorization declaration to submit.";
    }

    setDigitalFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleDigitalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    if (!validateDigitalForm()) {
      return;
    }

    setIsSubmittingDigital(true);
    try {
      // 1. Upload cover image if a new file was selected
      let uploadedScreenshotUrl = existingScreenshotUrl;
      if (screenshotFile) {
        const formData = new FormData();
        formData.append("file", screenshotFile);
        const uploadRes = await fetchBackend("upload?visibility=public", {
          method: "POST",
          body: formData,
        });
        const uploadData = await uploadRes.json();
        if (uploadData.success && uploadData.url) {
          uploadedScreenshotUrl = uploadData.url;
        } else {
          setSubmitError(uploadData?.error || "Failed to upload cover image. Please try again.");
          setIsSubmittingDigital(false);
          return;
        }
      }

      const payload = {
        listing_type: "ebooks-digital",
        category: "Ebooks & Digital Products",
        name: digitalTitle.trim(),
        description: digitalDescription.trim(),
        subcategory: digitalSubcategory,
        file_format: digitalFileFormat.toUpperCase(),
        price: Number(digitalPrice),
        page_count: digitalPageCount.trim() ? Number(digitalPageCount) : null,
        language: digitalLanguage.trim() || null,
        screenshot_url: uploadedScreenshotUrl || null,
        agreed_declaration: true,
        seller_username: sellerUsername.trim() || undefined,
        seller_phone: phoneNumber.trim() || undefined,
      };

      const path = editChannelId ? `channels/${editChannelId}/resubmit` : "channels";
      const method = editChannelId ? "PATCH" : "POST";

      const res = await fetchBackend(path, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (data.success) {
        setSubmittedChannelName(digitalTitle.trim());
        setSubmitted(true);
      } else {
        if (data.errors && Array.isArray(data.errors) && data.errors.length > 0) {
          setSubmitError(data.errors.join(" "));
        } else {
          setSubmitError(data.error || "Failed to submit digital product listing.");
        }
      }
    } catch {
      setSubmitError("Network error. Please check your connection and try again.");
    } finally {
      setIsSubmittingDigital(false);
    }
  };

  const listingSteps =
    selectedMarketplace === "social-media"
      ? ["Select Marketplace", "Select Platform", "Add Details", "Contact Info", "Set Price"]
      : selectedMarketplace === "ebooks-digital"
        ? ["Select Marketplace", "Product Details", "Contact & Price", "Declaration"]
        : ["Select Marketplace", "Item Details", "Set Price", "Declaration"];

  if (!mounted) {
    return <div className="min-h-screen bg-[#0b0f17]" />;
  }

  return (
    <div className="mx-auto max-w-5xl space-y-5 pb-24 sm:space-y-6">
      {/* Page Header */}
      <header className="relative isolate overflow-hidden rounded-3xl border border-amber-400/25 bg-[linear-gradient(105deg,#0b1422_0%,#101827_48%,#171a20_72%,#5a3b0c_100%)] px-5 py-5 shadow-xl shadow-black/20 sm:min-h-40 sm:px-8 sm:py-6">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_82%_50%,rgba(245,158,11,0.34),transparent_42%)]"
        />
        <div aria-hidden="true" className="pointer-events-none absolute -right-12 -top-24 size-64 rounded-full border border-amber-300/10" />
        <svg
          aria-hidden="true"
          viewBox="0 0 640 180"
          preserveAspectRatio="none"
          className="pointer-events-none absolute inset-y-0 right-0 hidden h-full w-[58%] sm:block"
        >
          <path d="M170 180C330 130 390 120 640 6v174H170Z" fill="url(#sell-banner-gold)" opacity=".72" />
          <path d="M260 180C420 120 490 96 640 34" fill="none" stroke="#fcd34d" strokeWidth="2" strokeOpacity=".6" />
          <path d="M210 180C365 140 440 120 640 18" fill="none" stroke="#fbbf24" strokeWidth="1" strokeOpacity=".35" />
          <defs>
            <linearGradient id="sell-banner-gold" x1="230" y1="180" x2="620" y2="20" gradientUnits="userSpaceOnUse">
              <stop stopColor="#b77912" stopOpacity=".08" />
              <stop offset="1" stopColor="#fbbf24" stopOpacity=".78" />
            </linearGradient>
          </defs>
        </svg>
        <div className="relative flex min-h-28 items-center justify-between gap-3 sm:min-h-28 sm:gap-5">
          <div className="max-w-2xl">
            <h1 className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
              <span className="border-b-2 border-amber-400">Sell</span> on Hulu Market
            </h1>
            <p className="mt-1.5 max-w-xl text-xs leading-relaxed text-slate-300 sm:text-sm">
              Create listings across social media, digital products, property, vehicles, and more. Our team reviews submissions before publication.
            </p>
          </div>
          <div aria-hidden="true" className="relative hidden h-32 w-64 shrink-0 items-center justify-center sm:flex">
            <div className="absolute left-1 top-2 grid size-11 place-items-center rounded-full border border-white/30 bg-[#229ED9] text-white shadow-lg shadow-sky-950/40">
              {socialPlatforms[0].icon}
            </div>
            <div className="absolute left-16 top-0 grid size-9 place-items-center rounded-xl border border-white/20 bg-[#ff2525] text-white shadow-lg shadow-red-950/40">
              {socialPlatforms[1].icon}
            </div>
            <div className="absolute bottom-1 left-16 grid size-10 place-items-center rounded-xl border border-white/25 bg-gradient-to-tr from-fuchsia-700 via-pink-500 to-amber-400 text-white shadow-lg shadow-pink-950/40">
              {socialPlatforms[2].icon}
            </div>
            <div className="absolute left-0 top-20 h-px w-12 rotate-[-18deg] bg-gradient-to-r from-transparent to-cyan-300/70" />
            <svg
              viewBox="0 0 160 140"
              fill="none"
              className="relative ml-20 h-32 w-36 drop-shadow-[0_5px_6px_rgba(0,0,0,0.65)]"
            >
              <defs>
                <linearGradient id="sell-megaphone-body" x1="38" y1="32" x2="131" y2="104" gradientUnits="userSpaceOnUse">
                  <stop stopColor="#FFF1A8" />
                  <stop offset=".38" stopColor="#FBBF24" />
                  <stop offset="1" stopColor="#D97706" />
                </linearGradient>
                <linearGradient id="sell-megaphone-handle" x1="62" y1="75" x2="92" y2="123" gradientUnits="userSpaceOnUse">
                  <stop stopColor="#FDE68A" />
                  <stop offset="1" stopColor="#B45309" />
                </linearGradient>
              </defs>
              <g transform="translate(160 0) scale(-1 1)">
                <path d="M137 28c8 5 12 13 12 23v37c0 10-4 18-12 23" stroke="#FCD34D" strokeWidth="4" strokeLinecap="round" />
                <path d="M128 38c5 4 7 9 7 15v13" stroke="#FDE68A" strokeWidth="3" strokeLinecap="round" opacity=".8" />
                <path d="M39 47 118 20c8-3 15 2 15 11v78c0 9-7 14-15 11L39 93V47Z" fill="url(#sell-megaphone-body)" stroke="#FEF3C7" strokeWidth="3" strokeLinejoin="round" />
                <path d="M39 47v46c-12 0-20-9-20-23s8-23 20-23Z" fill="#B45309" stroke="#FDE68A" strokeWidth="3" strokeLinejoin="round" />
                <path d="m51 49 61-20v9L51 59V49Z" fill="#FFF7CC" opacity=".72" />
                <path d="m62 91 8 34c1 4 4 6 8 4l16-7c4-2 5-5 3-9L82 81" fill="url(#sell-megaphone-handle)" stroke="#FDE68A" strokeWidth="3" strokeLinejoin="round" />
                <path d="m73 119 20-8" stroke="#92400E" strokeWidth="4" strokeLinecap="round" />
              </g>
            </svg>
          </div>
        </div>
      </header>

      <nav aria-label="Listing steps" className="rounded-2xl border border-white/[0.08] bg-[#0e1520]/90 px-3 py-4 sm:px-6">
          <ol className={`grid ${listingSteps.length === 5 ? "grid-cols-5" : "grid-cols-4"} gap-1 sm:gap-3`}>
            {listingSteps.map((step, index) => (
              <li key={step} className="relative flex min-w-0 flex-col items-center text-center">
                {index < listingSteps.length - 1 && (
                  <span aria-hidden="true" className="absolute left-[calc(50%+1rem)] right-[calc(-50%+1rem)] top-4 h-px bg-slate-700 sm:left-[calc(50%+1.25rem)] sm:right-[calc(-50%+1.25rem)]" />
                )}
                <span className={`relative z-10 grid size-8 place-items-center rounded-full border text-xs font-extrabold sm:size-9 ${
                  index === 0
                    ? "border-amber-300 bg-amber-400 text-slate-950 shadow-md shadow-amber-500/25"
                    : "border-slate-700 bg-[#182234] text-slate-400"
                }`}>
                  {index + 1}
                </span>
                <span className={`mt-2 max-w-full text-[9px] font-semibold leading-tight sm:text-[11px] ${
                  index === 0 ? "text-amber-300" : "text-slate-400"
                }`}>
                  {step}
                </span>
              </li>
            ))}
          </ol>
      </nav>

      {/* Rejection Notice Banner (if editing a rejected listing) */}
      {rejectionNotice && (
        <div className="rounded-2xl border border-amber-500/40 bg-amber-950/30 p-4 flex items-start gap-3 animate-in fade-in">
          <AlertCircle size={20} className="text-amber-400 shrink-0 mt-0.5" />
          <div className="flex-1">
            <h4 className="text-xs font-bold uppercase tracking-wider text-amber-300">
              Admin Revision Request
            </h4>
            <p className="mt-1 text-xs text-slate-200">
              <span className="font-semibold text-amber-200">Reviewer Note: </span>
              {rejectionNotice}
            </p>
            <p className="mt-1 text-[11px] text-slate-400">
              Please correct the requested information or upload clear screenshots, then click Resubmit below.
            </p>
          </div>
        </div>
      )}

      {/* Error Toast / Alert */}
      {submitError && (
        <div className="rounded-2xl border border-rose-500/40 bg-rose-950/40 p-4 flex items-center justify-between gap-3 text-xs text-rose-300 animate-in fade-in">
          <div className="flex items-center gap-2">
            <AlertCircle size={16} className="text-rose-400 shrink-0" />
            <span>{submitError}</span>
          </div>
          <button onClick={() => setSubmitError(null)} className="text-slate-400 hover:text-white">
            <X size={14} />
          </button>
        </div>
      )}

      {/* 1. SELECT MARKETPLACE CATEGORY */}
      <div className="rounded-2xl border border-amber-500/20 bg-gradient-to-br from-[#121b2a] to-[#10151e] p-4 shadow-md sm:p-6">
        <div className="mb-4">
          <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-amber-300 sm:tracking-[0.2em]">
            STEP 01 &bull; SELECT MARKETPLACE
          </p>
          <p className="text-xs text-slate-400 mt-1">
            Choose which category of the marketplace you want to list an item in
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 md:grid-cols-7">
          {marketplaceItems.map((item) => {
            const isSelected = selectedMarketplace === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={isSelected}
                onClick={() => {
                  setSelectedMarketplace(item.id);
                  setSubmitted(false);
                }}
                className={`relative flex min-h-24 flex-col items-center justify-center gap-2 rounded-xl p-2.5 text-center transition-all duration-150 sm:p-3 ${
                  isSelected
                    ? "bg-teal-500/15 text-teal-300 ring-2 ring-teal-400 shadow-md shadow-teal-950/40"
                    : "border border-white/[0.06] bg-[#0c1017]/80 text-slate-400 hover:border-white/15 hover:bg-[#151c27] hover:text-slate-200"
                }`}
              >
                {isSelected && <CheckCircle2 aria-hidden="true" className="absolute right-2 top-2 text-teal-300" size={15} />}
                <div
                  className={`grid size-9 place-items-center rounded-lg transition ${
                    isSelected
                      ? "bg-teal-400 text-slate-950 font-bold"
                      : "bg-white/[0.05] text-slate-300"
                  }`}
                >
                  {item.icon}
                </div>
                <span className="text-[10px] font-semibold leading-tight line-clamp-2">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Success Notification / Pending Review Card */}
      {submitted && (
        <div className="rounded-3xl border border-teal-500/40 bg-gradient-to-b from-[#111d2b] to-[#0c1219] p-8 text-center shadow-2xl animate-in fade-in space-y-4">
          <div className="mx-auto grid size-16 place-items-center rounded-2xl bg-teal-500/10 text-teal-400 border border-teal-500/30 shadow-lg">
            <CheckCircle2 size={32} />
          </div>
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/10 border border-amber-500/30 px-3 py-1 text-xs font-bold text-amber-300 mb-2">
              Status: Pending Review
            </span>
            <h3 className="text-xl font-extrabold text-white">
              Listing Submitted for Administrator Review!
            </h3>
            <p className="mt-2 text-xs text-slate-300 max-w-lg mx-auto leading-relaxed">
              Your listing <span className="font-bold text-amber-400">"{submittedChannelName}"</span> has been submitted.
              Our review officers will examine your listing details and verification data.
              Once approved, your listing will be published in the public marketplace.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-3">
            <Link
              href="/my-marketplace"
              className="flex items-center gap-1.5 rounded-xl bg-teal-500 px-6 py-2.5 text-xs font-bold text-slate-950 hover:bg-teal-400 shadow-md transition"
            >
              <span>View in My Marketplace</span>
              <ArrowRight size={14} />
            </Link>
            <button
              type="button"
              onClick={() => {
                setSubmitted(false);
                setDisplayName("");
                setChannelLink("");
                setPrice("");
                setScreenshotFile(null);
                setPreviewImage(null);
                setAgreed(false);
                setDigitalTitle("");
                setDigitalDescription("");
                setDigitalPrice("");
                setDigitalPageCount("");
                setDigitalLanguage("");
                setDigitalAgreed(false);
                setDigitalFieldErrors({});
              }}
              className="rounded-xl border border-white/10 px-5 py-2.5 text-xs font-semibold text-slate-300 hover:text-white hover:bg-white/5 transition"
            >
              Submit Another Listing
            </button>
          </div>
        </div>
      )}

      {/* SOCIAL MEDIA SELL FORM */}
      {!submitted && selectedMarketplace === "social-media" && (
        <form onSubmit={handleSubmit} className="space-y-4 sm:space-y-6">
          {/* STEP 02: SELECT SOCIAL MEDIA PLATFORM */}
          <div className="rounded-2xl border border-amber-500/15 bg-gradient-to-br from-[#121b2a] to-[#10151e] p-4 shadow-md sm:p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-slate-400">
                STEP 02 &bull; SELECT SOCIAL MEDIA PLATFORM
              </p>
              <span className="text-[11px] font-semibold text-teal-300 sm:text-xs">
                Selected: {currentContactConfig.platformName}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 min-[420px]:grid-cols-3 sm:grid-cols-4 lg:grid-cols-7 sm:gap-3">
              {socialPlatforms.map((p) => {
                const isSelected = selectedPlatform === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => setSelectedPlatform(p.id)}
                    className={`flex min-h-20 flex-col items-center justify-center gap-2 rounded-xl p-2.5 text-center transition-all sm:p-3 ${
                      isSelected
                        ? "bg-teal-500/15 text-teal-300 ring-2 ring-teal-400 shadow-md shadow-teal-950/40"
                        : "border border-white/[0.06] bg-[#0c1017]/80 text-slate-400 hover:border-white/15 hover:bg-[#151c27] hover:text-slate-200"
                    }`}
                  >
                    <div
                      className={`grid size-9 place-items-center rounded-lg ${
                        isSelected
                          ? "bg-teal-400 text-slate-950"
                          : "bg-white/[0.05] text-slate-300"
                      }`}
                    >
                      {p.icon}
                    </div>
                    <span className="text-[11px] font-semibold">{p.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* STEP 03: CHANNEL INFORMATION & DASHBOARD SCREENSHOT */}
          <div className="space-y-5 rounded-2xl border border-amber-500/15 bg-gradient-to-br from-[#121b2a] to-[#10151e] p-4 shadow-md sm:space-y-6 sm:p-6">
            <div className="flex flex-col gap-3 border-b border-white/[0.06] pb-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-3">
                <div className="grid size-9 place-items-center rounded-xl bg-blue-500/10 text-blue-400 border border-blue-500/20">
                  <FileText size={18} />
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm font-bold uppercase tracking-wide text-white">
                    {currentContactConfig.platformName.toUpperCase()} CHANNEL INFORMATION
                  </h2>
                  <p className="text-[11px] text-slate-400">
                    Upload your dashboard screenshot proof and channel statistics
                  </p>
                </div>
              </div>
              <span className="self-start whitespace-nowrap rounded-full border border-blue-500/30 bg-blue-500/15 px-3 py-1 text-[10px] font-extrabold uppercase tracking-wider text-blue-300">
                STEP 03
              </span>
            </div>

            {/* A. Channel Dashboard Screenshot Upload Card */}
            <div className="rounded-2xl border border-teal-500/20 bg-[#0c1017]/80 p-4 sm:p-5">
              <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
                {/* Left Description */}
                <div className="space-y-3 flex-1">
                  <div className="inline-flex items-center gap-1.5 rounded-full border border-teal-500/30 bg-teal-500/10 px-3 py-1 text-xs font-semibold text-teal-300">
                    <Camera size={13} />
                    <span>Channel Dashboard Screenshot *</span>
                  </div>

                  <p className="text-xs leading-relaxed text-slate-300">
                    Upload a clear screenshot of your {currentContactConfig.platformName} analytics or creator dashboard. It must show your channel logo, followers, subscribers, views, and statistics.{" "}
                    <span className="text-amber-400 font-semibold">
                      ⚠️ Do not crop or edit the screenshot.
                    </span>
                  </p>

                  <div className="flex items-center gap-2 text-[11px] text-slate-400">
                    <Info size={13} className="text-cyan-400 shrink-0" />
                    <span>This screenshot is inspected by administrators to verify genuine channel metrics.</span>
                  </div>
                </div>

                {/* Screenshot upload target */}
                <div className="flex w-full justify-center shrink-0 md:w-[42%]">
                  <div
                    onClick={() => fileInputRef.current?.click()}
                    className="group relative flex h-40 w-full cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-teal-500/40 bg-[#070b10] p-3 text-center shadow-inner transition hover:border-teal-400"
                  >
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handleImageChange}
                      className="hidden"
                    />

                    {previewImage ? (
                      <div className="relative size-full overflow-hidden rounded-xl">
                        <img
                          src={previewImage}
                          alt="Screenshot preview"
                          className="size-full object-cover"
                        />
                        <div className="absolute inset-0 grid place-items-center bg-black/60 opacity-0 group-hover:opacity-100 transition text-[11px] text-white font-bold">
                          Change Image
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-col items-center gap-2 text-center text-teal-400 group-hover:scale-105 transition">
                        <div className="grid size-10 place-items-center rounded-full bg-teal-500/10 text-teal-300 border border-teal-500/20">
                          <Upload size={20} />
                        </div>
                        <span className="text-[11px] font-bold text-slate-300">
                          Upload Screenshot
                        </span>
                        <span className="text-[9px] text-slate-500">PNG or JPG</span>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* B. Channel Public Link */}
            <div className="space-y-1.5">
              <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-300">
                <span className={`size-2 rounded-full ${currentContactConfig.dotColor}`} />
                {currentContactConfig.platformName} Channel Public Link *
              </label>
              <div className={`relative flex items-center rounded-xl border border-white/[0.08] bg-[#0c1017] ${currentContactConfig.borderFocus} transition`}>
                <span className="pl-3.5 text-slate-500">
                  <LinkIcon size={15} />
                </span>
                <input
                  type="url"
                  required
                  value={channelLink}
                  onChange={(e) => setChannelLink(e.target.value)}
                  placeholder={currentContactConfig.linkPlaceholder}
                  className="w-full bg-transparent px-3 py-2.5 text-xs text-white placeholder-slate-500 focus:outline-none"
                />
              </div>
              <p className="text-[10px] text-slate-500">
                Allows administrators and potential buyers to inspect the channel.
              </p>
            </div>

            {/* C & D. Category and Followers (2 columns) */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {/* C. Category */}
              <div className="space-y-1.5">
                <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-300">
                  <span className="size-2 rounded-full bg-amber-400" />
                  Channel Category *
                </label>
                <div className="relative flex items-center rounded-xl border border-white/[0.08] bg-[#0c1017] focus-within:border-amber-400 transition">
                  <select
                    required
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full bg-transparent px-3.5 py-2.5 text-xs text-white focus:outline-none [&>option]:bg-[#111722] [&>option]:text-white"
                  >
                    <option value="">Select category</option>
                    <option value="Entertainment">Entertainment</option>
                    <option value="Sports">Sports</option>
                    <option value="Education">Education</option>
                    <option value="Lifestyle">Lifestyle</option>
                    <option value="Finance & Business">Finance &amp; Business</option>
                    <option value="Technology">Technology</option>
                    <option value="Fashion & Beauty">Fashion &amp; Beauty</option>
                    <option value="News & Politics">News &amp; Politics</option>
                    <option value="Gaming">Gaming</option>
                    <option value="Music & Art">Music &amp; Art</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
              </div>

              {/* D. Followers / Subscribers */}
              <div className="space-y-1.5">
                <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-300">
                  <span className="size-2 rounded-full bg-emerald-400" />
                  Followers / Subscribers *
                </label>
                <div className="relative flex items-center rounded-xl border border-white/[0.08] bg-[#0c1017] focus-within:border-emerald-400 transition">
                  <span className="pl-3.5 text-slate-500">
                    <Users size={15} />
                  </span>
                  <input
                    type="number"
                    required
                    value={followers}
                    onChange={(e) => setFollowers(e.target.value)}
                    placeholder="e.g. 25000"
                    className="w-full bg-transparent px-3 py-2.5 text-xs text-white placeholder-slate-500 focus:outline-none"
                  />
                </div>
              </div>
            </div>

            {/* Views / Engagement (optional) */}
            <div className="space-y-1.5">
              <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-300">
                <span className="size-2 rounded-full bg-cyan-400" />
                Average Monthly Views or Likes (Optional)
              </label>
              <input
                type="text"
                value={viewsOrLikes}
                onChange={(e) => setViewsOrLikes(e.target.value)}
                placeholder="e.g. 150K monthly views / 5K likes per post"
                className="w-full rounded-xl border border-white/[0.08] bg-[#0c1017] px-3.5 py-2.5 text-xs text-white placeholder-slate-500 focus:border-cyan-400 focus:outline-none transition"
              />
            </div>

            {/* E. Channel Description */}
            <div className="space-y-1.5">
              <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-300">
                <span className="size-2 rounded-full bg-purple-400" />
                Channel Description (Optional)
              </label>
              <textarea
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Explain what your channel is about, audience demographics, niche, monetization history..."
                className="w-full rounded-xl border border-white/[0.08] bg-[#0c1017] p-3 text-xs text-white placeholder-slate-500 focus:border-purple-400 focus:outline-none transition resize-none"
              />
            </div>
          </div>

          {/* STEP 04: DISPLAYED NAME & SELLER CONTACT */}
          <div className="space-y-5 rounded-2xl border border-purple-500/15 bg-gradient-to-br from-[#121b2a] to-[#10151e] p-4 shadow-md sm:space-y-6 sm:p-6">
            <div className="flex flex-col gap-3 border-b border-white/[0.06] pb-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-3">
                <div className="grid size-9 place-items-center rounded-xl bg-purple-500/10 text-purple-400 border border-purple-500/20">
                  <User size={18} />
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm font-bold uppercase tracking-wide text-white">
                    CHANNEL DISPLAY NAME &amp; SELLER CONTACT
                  </h2>
                  <p className="text-[11px] text-slate-400">
                    The Displayed Name is the public title of the channel shown in the marketplace
                  </p>
                </div>
              </div>
              <span className="self-start whitespace-nowrap rounded-full border border-purple-500/30 bg-purple-500/15 px-3 py-1 text-[10px] font-extrabold uppercase tracking-wider text-purple-300">
                STEP 04
              </span>
            </div>

            {/* F. Displayed Name: The actual name of the social media channel */}
            <div className="space-y-1.5">
              <label className="flex items-center gap-1.5 text-xs font-bold text-amber-300">
                <span className="size-2.5 rounded-full bg-amber-400" />
                Displayed Channel Name * (Visible to Buyers)
              </label>
              <input
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="e.g. Tech Ethiopia / Ethio Daily News / Cinema Hub"
                className="w-full rounded-xl border border-amber-500/30 bg-[#0c1017] px-3.5 py-2.5 text-xs text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none transition font-semibold"
              />
              <p className="text-[10px] text-slate-400">
                This is the actual name of your social media channel that buyers will see in the marketplace. It is not your personal username.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {/* Seller Username */}
              <div className="space-y-1.5">
                <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-300">
                  <span className={`size-2 rounded-full ${currentContactConfig.dotColor}`} />
                  Seller Contact Username *
                </label>
                <input
                  type="text"
                  required
                  value={sellerUsername}
                  onChange={(e) => setSellerUsername(e.target.value)}
                  placeholder={currentContactConfig.placeholder}
                  className="w-full rounded-xl border border-white/[0.08] bg-[#0c1017] px-3.5 py-2.5 text-xs text-white placeholder-slate-500 focus:border-cyan-400 focus:outline-none transition"
                />
                <p className="text-[10px] text-slate-500">
                  Used by our team to contact you. Example: @seid_seller
                </p>
              </div>

              {/* Seller Phone Number */}
              <div className="space-y-1.5">
                <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-300">
                  <span className="size-2 rounded-full bg-purple-400" />
                  Seller Phone Number *
                </label>
                <div className="relative flex items-center rounded-xl border border-white/[0.08] bg-[#0c1017] focus-within:border-purple-400 transition">
                  <span className="pl-3.5 text-slate-500">
                    <Phone size={14} />
                  </span>
                  <input
                    type="tel"
                    required
                    value={phoneNumber}
                    onChange={(e) => setPhoneNumber(e.target.value)}
                    placeholder="+251912345678"
                    className="w-full bg-transparent px-3 py-2.5 text-xs text-white placeholder-slate-500 focus:outline-none"
                  />
                </div>
                <p className="text-[10px] text-slate-500">
                  Ethiopian phone format (+251...)
                </p>
              </div>
            </div>
          </div>

          {/* STEP 05: SELLING PRICE */}
          <div className="space-y-4 rounded-2xl border border-teal-500/25 bg-gradient-to-br from-[#102128] to-[#10151e] p-4 shadow-md sm:p-6">
            <div className="flex flex-col gap-3 border-b border-white/[0.06] pb-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-3">
                <div className="grid size-9 place-items-center rounded-xl bg-teal-500/10 text-teal-400 border border-teal-500/20">
                  <TrendingUp size={18} />
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm font-bold uppercase tracking-wide text-white">
                    SELLING PRICE
                  </h2>
                  <p className="text-[11px] text-slate-400">
                    Set your desired asking price in Ethiopian Birr (ETB)
                  </p>
                </div>
              </div>
              <span className="self-start whitespace-nowrap rounded-full border border-teal-500/30 bg-teal-500/15 px-3 py-1 text-[10px] font-extrabold uppercase tracking-wider text-teal-300">
                STEP 05
              </span>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-300">
                Price in Ethiopian Birr (ETB) *
              </label>
              <div className="relative flex items-center rounded-xl border border-white/[0.08] bg-[#0c1017] focus-within:border-teal-400 transition">
                <input
                  type="number"
                  required
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                  placeholder="e.g. 15000"
                  className="w-full bg-transparent px-4 py-3 text-sm font-bold text-white placeholder-slate-500 focus:outline-none"
                />
                <span className="pr-4 text-xs font-extrabold text-amber-400">
                  ETB
                </span>
              </div>
            </div>
          </div>

          {/* STEP 06: SELLER PERMISSION & MANDATORY DECLARATION */}
          <div className="space-y-4 rounded-2xl border border-amber-500/35 bg-gradient-to-br from-[#201b14] to-[#111722] p-4 shadow-md sm:p-6">
            <div className="flex flex-col gap-3 border-b border-white/[0.06] pb-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-3">
                <div className="grid size-9 place-items-center rounded-xl bg-amber-500/10 text-amber-400 border border-amber-500/20">
                  <ShieldCheck size={18} />
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm font-bold uppercase tracking-wide text-white">
                    SELLER PERMISSION &amp; DECLARATION
                  </h2>
                  <p className="text-[11px] text-slate-400">
                    Mandatory verification and ownership agreement
                  </p>
                </div>
              </div>
              <span className="rounded-full bg-amber-500/15 border border-amber-500/30 px-3 py-1 text-[10px] font-extrabold uppercase tracking-wider text-amber-400">
                MANDATORY
              </span>
            </div>

            <div className="flex items-start gap-3 rounded-xl bg-[#0c1017] border border-white/[0.06] p-4">
              <input
                type="checkbox"
                id="seller_declaration"
                required
                checked={agreed}
                onChange={(e) => setAgreed(e.target.checked)}
                className="mt-1 size-4 rounded border-slate-700 bg-[#070b10] text-teal-500 focus:ring-teal-400"
              />
              <label
                htmlFor="seller_declaration"
                className="cursor-pointer text-xs leading-relaxed text-slate-300 select-none"
              >
                <span className="font-bold text-white">I solemnly declare and confirm:</span> I am the authorized owner or authorized manager of this social media channel and have full legal permission to sell it. I guarantee that all submitted dashboard screenshots, statistics, and links are genuine, accurate, and unedited. I understand that submitting fake information will result in account suspension.
              </label>
            </div>

            <div className="flex items-center gap-2 rounded-xl bg-teal-500/10 border border-teal-500/20 p-3 text-xs text-teal-300">
              <ShieldCheck size={16} className="text-teal-400 shrink-0" />
              <span>
                All purchases are protected by Hulu Market Escrow. Funds are locked safely during ownership transfer.
              </span>
            </div>
          </div>

          {/* SUBMIT BUTTON */}
          <div className="pt-2">
            <button
              type="submit"
              disabled={isSubmitting || !agreed}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-teal-500 to-cyan-500 py-4 text-sm font-extrabold text-slate-950 shadow-xl shadow-teal-500/25 transition hover:from-teal-400 hover:to-cyan-400 active:scale-[0.99] disabled:opacity-40"
            >
              {isSubmitting ? (
                <>
                  <Loader2 size={18} className="animate-spin" />
                  <span>Submitting Listing for Review...</span>
                </>
              ) : (
                <>
                  <span>{editChannelId ? "Resubmit Channel for Review" : `Submit ${currentContactConfig.platformName} Listing for Review`}</span>
                  <ArrowRight size={18} />
                </>
              )}
            </button>
          </div>
        </form>
      )}

      {/* DIGITAL PRODUCTS SELL FORM */}
      {!submitted && selectedMarketplace === "ebooks-digital" && (
        <form onSubmit={handleDigitalSubmit} className="space-y-4 sm:space-y-6">
          <div className="space-y-5 rounded-2xl border border-amber-500/20 bg-gradient-to-br from-[#121b2a] to-[#10151e] p-4 shadow-md sm:space-y-6 sm:p-6">
            <div className="flex flex-col gap-3 border-b border-white/[0.06] pb-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-3">
                <div className="grid size-9 place-items-center rounded-xl bg-amber-500/10 text-amber-400 border border-amber-500/20">
                  <BookOpen size={18} />
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm font-bold uppercase tracking-wide text-white">
                    Ebooks & Digital Products Listing Information
                  </h2>
                  <p className="text-[11px] text-slate-400">
                    Provide metadata, format, description, and price for your digital product
                  </p>
                </div>
              </div>
              <span className="self-start whitespace-nowrap rounded-full border border-amber-500/30 bg-amber-500/15 px-3 py-1 text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
                STEP 02
              </span>
            </div>

            {/* 1. Cover Image Upload Card */}
            <div className="rounded-2xl border border-amber-500/15 bg-[#0c1017]/80 p-4 sm:p-5">
              <div className="flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
                {/* Left Description */}
                <div className="space-y-3 flex-1">
                  <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1 text-xs font-semibold text-amber-300">
                    <ImageIcon size={14} />
                    <span>Product Cover / Thumbnail</span>
                  </div>

                  <h3 className="text-sm font-bold text-white">Cover Image Upload</h3>

                  <p className="text-xs leading-relaxed text-slate-300">
                    Upload an attractive cover image or preview thumbnail for your digital product (e.g. eBook front cover, presentation slide, or document mockup).
                    Recommended formats: PNG, JPG, or WEBP (Max 10MB).
                  </p>

                  <div className="flex items-center gap-2 text-[11px] text-slate-400">
                    <span className="size-1.5 rounded-full bg-amber-400" />
                    <span>Displays on marketplace listing cards and product details</span>
                  </div>
                </div>

                {/* Right Cover Upload Target */}
                <div className="flex w-full justify-center shrink-0 md:w-[42%]">
                  <div
                    onClick={() => digitalCoverInputRef.current?.click()}
                    className="group relative flex h-40 w-full cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-amber-500/40 bg-[#070b10] p-3 text-center shadow-inner transition hover:border-amber-400"
                  >
                    <input
                      ref={digitalCoverInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/jpg,image/webp"
                      className="hidden"
                      onChange={handleDigitalCoverChange}
                    />

                    {previewImage ? (
                      <div className="relative size-full overflow-hidden rounded-xl">
                        <img
                          src={previewImage}
                          alt="Cover preview"
                          className="size-full object-cover"
                        />
                        <div className="absolute inset-0 grid place-items-center bg-black/60 opacity-0 group-hover:opacity-100 transition text-[11px] text-white font-bold">
                          Change Cover
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-col items-center gap-2 text-center text-amber-400 group-hover:scale-105 transition">
                        <div className="grid size-10 place-items-center rounded-full bg-amber-500/10 text-amber-300 border border-amber-500/20">
                          <Upload size={20} />
                        </div>
                        <span className="text-[11px] font-bold text-slate-300">
                          Upload Cover
                        </span>
                        <span className="text-[9px] text-slate-500">PNG, JPG or WEBP</span>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* 2. Product Title */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-300">
                  Product Title <span className="text-amber-400">*</span>
                </label>
                <span className="text-[10px] text-slate-500">{digitalTitle.length}/255</span>
              </div>
              <input
                type="text"
                required
                maxLength={255}
                value={digitalTitle}
                onChange={(e) => {
                  setDigitalTitle(e.target.value);
                  if (digitalFieldErrors.title) {
                    setDigitalFieldErrors((prev) => ({ ...prev, title: "" }));
                  }
                }}
                placeholder="e.g. Masterclass in Algorithmic Trading & Risk Strategies (2025 Edition)"
                className={`w-full rounded-xl border bg-[#0c1017] px-3.5 py-2.5 text-xs text-white placeholder-slate-500 focus:outline-none transition ${
                  digitalFieldErrors.title
                    ? "border-rose-500/80 focus:border-rose-500"
                    : "border-white/[0.08] focus:border-amber-400"
                }`}
              />
              {digitalFieldErrors.title ? (
                <p className="text-[11px] text-rose-400 flex items-center gap-1">
                  <AlertCircle size={12} /> {digitalFieldErrors.title}
                </p>
              ) : (
                <p className="text-[11px] text-slate-500">
                  A clear, descriptive title between 2 and 255 characters.
                </p>
              )}
            </div>

            {/* 2. Subcategory & File Format */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Subcategory */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-300">
                  Digital Subcategory <span className="text-amber-400">*</span>
                </label>
                <select
                  value={digitalSubcategory}
                  onChange={(e) => {
                    setDigitalSubcategory(e.target.value);
                    if (digitalFieldErrors.subcategory) {
                      setDigitalFieldErrors((prev) => ({ ...prev, subcategory: "" }));
                    }
                  }}
                  className={`w-full rounded-xl border bg-[#0c1017] px-3.5 py-2.5 text-xs text-white focus:outline-none transition ${
                    digitalFieldErrors.subcategory
                      ? "border-rose-500/80 focus:border-rose-500"
                      : "border-white/[0.08] focus:border-amber-400"
                  }`}
                >
                  {digitalSubcategories.map((sub) => (
                    <option key={sub} value={sub} className="bg-[#111722] text-white">
                      {sub}
                    </option>
                  ))}
                </select>
                {digitalFieldErrors.subcategory && (
                  <p className="text-[11px] text-rose-400 flex items-center gap-1">
                    <AlertCircle size={12} /> {digitalFieldErrors.subcategory}
                  </p>
                )}
              </div>

              {/* File Format */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-300">
                  File Format <span className="text-amber-400">*</span>
                </label>
                <select
                  value={digitalFileFormat}
                  onChange={(e) => {
                    setDigitalFileFormat(e.target.value);
                    if (digitalFieldErrors.fileFormat) {
                      setDigitalFieldErrors((prev) => ({ ...prev, fileFormat: "" }));
                    }
                  }}
                  className={`w-full rounded-xl border bg-[#0c1017] px-3.5 py-2.5 text-xs text-white focus:outline-none transition ${
                    digitalFieldErrors.fileFormat
                      ? "border-rose-500/80 focus:border-rose-500"
                      : "border-white/[0.08] focus:border-amber-400"
                  }`}
                >
                  {digitalFileFormats.map((fmt) => (
                    <option key={fmt} value={fmt} className="bg-[#111722] text-white">
                      {fmt}
                    </option>
                  ))}
                </select>
                {digitalFieldErrors.fileFormat && (
                  <p className="text-[11px] text-rose-400 flex items-center gap-1">
                    <AlertCircle size={12} /> {digitalFieldErrors.fileFormat}
                  </p>
                )}
              </div>
            </div>

            {/* 3. Product Description */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-300">
                  Product Description <span className="text-amber-400">*</span>
                </label>
                <span className="text-[10px] text-slate-500">{digitalDescription.length}/5000</span>
              </div>
              <textarea
                required
                rows={4}
                maxLength={5000}
                value={digitalDescription}
                onChange={(e) => {
                  setDigitalDescription(e.target.value);
                  if (digitalFieldErrors.description) {
                    setDigitalFieldErrors((prev) => ({ ...prev, description: "" }));
                  }
                }}
                placeholder="Detail what is included in this digital product, chapter summary or contents, table of contents, edition, and target audience..."
                className={`w-full rounded-xl border bg-[#0c1017] px-3.5 py-2.5 text-xs text-white placeholder-slate-500 focus:outline-none transition ${
                  digitalFieldErrors.description
                    ? "border-rose-500/80 focus:border-rose-500"
                    : "border-white/[0.08] focus:border-amber-400"
                }`}
              />
              {digitalFieldErrors.description ? (
                <p className="text-[11px] text-rose-400 flex items-center gap-1">
                  <AlertCircle size={12} /> {digitalFieldErrors.description}
                </p>
              ) : (
                <p className="text-[11px] text-slate-500">
                  A comprehensive description helps buyers understand the scope and value before purchasing.
                </p>
              )}
            </div>

            {/* 4. Optional Fields: Page Count & Language */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-300">
                  Page Count <span className="text-slate-500 text-[11px]">(Optional)</span>
                </label>
                <input
                  type="number"
                  min={1}
                  max={100000}
                  step={1}
                  value={digitalPageCount}
                  onChange={(e) => {
                    setDigitalPageCount(e.target.value);
                    if (digitalFieldErrors.pageCount) {
                      setDigitalFieldErrors((prev) => ({ ...prev, pageCount: "" }));
                    }
                  }}
                  placeholder="e.g. 240"
                  className={`w-full rounded-xl border bg-[#0c1017] px-3.5 py-2.5 text-xs text-white placeholder-slate-500 focus:outline-none transition ${
                    digitalFieldErrors.pageCount
                      ? "border-rose-500/80 focus:border-rose-500"
                      : "border-white/[0.08] focus:border-amber-400"
                  }`}
                />
                {digitalFieldErrors.pageCount ? (
                  <p className="text-[11px] text-rose-400 flex items-center gap-1">
                    <AlertCircle size={12} /> {digitalFieldErrors.pageCount}
                  </p>
                ) : (
                  <p className="text-[11px] text-slate-500">
                    Applicable for books, documents, slides, and exam study notes.
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-300">
                  Language <span className="text-slate-500 text-[11px]">(Optional)</span>
                </label>
                <input
                  type="text"
                  maxLength={50}
                  value={digitalLanguage}
                  onChange={(e) => {
                    setDigitalLanguage(e.target.value);
                    if (digitalFieldErrors.language) {
                      setDigitalFieldErrors((prev) => ({ ...prev, language: "" }));
                    }
                  }}
                  placeholder="e.g. English, Amharic, Oromo, French"
                  className={`w-full rounded-xl border bg-[#0c1017] px-3.5 py-2.5 text-xs text-white placeholder-slate-500 focus:outline-none transition ${
                    digitalFieldErrors.language
                      ? "border-rose-500/80 focus:border-rose-500"
                      : "border-white/[0.08] focus:border-amber-400"
                  }`}
                />
                {digitalFieldErrors.language ? (
                  <p className="text-[11px] text-rose-400 flex items-center gap-1">
                    <AlertCircle size={12} /> {digitalFieldErrors.language}
                  </p>
                ) : (
                  <p className="text-[11px] text-slate-500">
                    Primary language of the document or material.
                  </p>
                )}
              </div>
            </div>

            {/* 5. Selling Price & Seller Contact */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-300">
                  Selling Price in ETB <span className="text-amber-400">*</span>
                </label>
                <input
                  type="number"
                  required
                  min={1}
                  step="any"
                  value={digitalPrice}
                  onChange={(e) => {
                    setDigitalPrice(e.target.value);
                    if (digitalFieldErrors.price) {
                      setDigitalFieldErrors((prev) => ({ ...prev, price: "" }));
                    }
                  }}
                  placeholder="e.g. 450"
                  className={`w-full rounded-xl border bg-[#0c1017] px-3.5 py-2.5 text-xs text-white placeholder-slate-500 focus:outline-none transition ${
                    digitalFieldErrors.price
                      ? "border-rose-500/80 focus:border-rose-500"
                      : "border-white/[0.08] focus:border-amber-400"
                  }`}
                />
                {digitalFieldErrors.price ? (
                  <p className="text-[11px] text-rose-400 flex items-center gap-1">
                    <AlertCircle size={12} /> {digitalFieldErrors.price}
                  </p>
                ) : (
                  <p className="text-[11px] text-slate-500">
                    Payment is protected by Hulu Escrow until order completion.
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-300">
                  Seller Contact Phone <span className="text-slate-500 text-[11px]">(Optional)</span>
                </label>
                <input
                  type="text"
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                  placeholder="+251 9..."
                  className="w-full rounded-xl border border-white/[0.08] bg-[#0c1017] px-3.5 py-2.5 text-xs text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none"
                />
                <p className="text-[11px] text-slate-500">
                  Used by Hulu Escrow officers to contact you regarding purchases.
                </p>
              </div>
            </div>

            {/* 6. Mandatory Seller Declaration */}
            <div
              className={`flex items-start gap-3 rounded-xl bg-[#0c1017] border p-4 transition ${
                digitalFieldErrors.agreed ? "border-rose-500/70" : "border-amber-500/30"
              }`}
            >
              <input
                type="checkbox"
                id="digital_declaration"
                checked={digitalAgreed}
                onChange={(e) => {
                  setDigitalAgreed(e.target.checked);
                  if (digitalFieldErrors.agreed) {
                    setDigitalFieldErrors((prev) => ({ ...prev, agreed: "" }));
                  }
                }}
                className="mt-1 size-4 rounded border-slate-700 bg-[#070b10] text-amber-500 focus:ring-amber-400"
              />
              <div className="flex-1">
                <label
                  htmlFor="digital_declaration"
                  className="cursor-pointer text-xs leading-relaxed text-slate-200 select-none"
                >
                  <span className="font-semibold text-amber-300">
                    Mandatory Seller Declaration:
                  </span>{" "}
                  I confirm and declare that I am the author, copyright owner, or legally authorized distributor of this digital work. I confirm this item does not violate copyright, intellectual property rights, or pirated distribution laws.
                </label>
                {digitalFieldErrors.agreed && (
                  <p className="mt-1.5 text-[11px] text-rose-400 flex items-center gap-1">
                    <AlertCircle size={12} /> {digitalFieldErrors.agreed}
                  </p>
                )}
              </div>
            </div>

            {/* 7. Submit Action Button */}
            <button
              type="submit"
              disabled={isSubmittingDigital}
              className="w-full flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-amber-500 to-amber-600 py-3.5 text-xs font-bold text-slate-950 hover:from-amber-400 hover:to-amber-500 disabled:opacity-40 shadow-lg shadow-amber-950/20 transition"
            >
              {isSubmittingDigital ? (
                <>
                  <Loader2 size={18} className="animate-spin" />
                  <span>Submitting Digital Product Listing...</span>
                </>
              ) : (
                <>
                  <ShieldCheck size={18} />
                  <span>{editChannelId ? "Resubmit Digital Product for Review" : "Submit Digital Product for Review"}</span>
                  <ArrowRight size={16} />
                </>
              )}
            </button>
          </div>
        </form>
      )}

      {/* ACADEMY / EDUCATIONAL VIDEOS COURSE AUTHORING FORM */}
      {!submitted && selectedMarketplace === "educational-videos" && (
        <AcademyCourseAuthoringForm />
      )}

      {/* OTHER CATEGORIES FALLBACK FORM */}
      {!submitted &&
        selectedMarketplace !== "social-media" &&
        selectedMarketplace !== "ebooks-digital" &&
        selectedMarketplace !== "educational-videos" && (
        <form onSubmit={handleSubmit} className="space-y-4 sm:space-y-6">
          <div className="space-y-5 rounded-2xl border border-amber-500/20 bg-gradient-to-br from-[#121b2a] to-[#10151e] p-4 shadow-md sm:space-y-6 sm:p-6">
            <div className="flex flex-col gap-3 border-b border-white/[0.06] pb-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-sm font-bold uppercase tracking-wide text-white">
                  {marketplaceItems.find((m) => m.id === selectedMarketplace)?.label} Details
                </h2>
                <p className="text-[11px] text-slate-400">
                  Provide item specifications and photos
                </p>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-300">Listing Title *</label>
              <input
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="e.g. 2-Bedroom Luxury Apartment / iPhone 15 Pro"
                className="w-full rounded-xl border border-white/[0.08] bg-[#0c1017] px-3.5 py-2.5 text-xs text-white placeholder-slate-500 focus:border-teal-400 focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-300">Price in ETB *</label>
              <input
                type="number"
                required
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                placeholder="e.g. 50000"
                className="w-full rounded-xl border border-white/[0.08] bg-[#0c1017] px-3.5 py-2.5 text-xs text-white placeholder-slate-500 focus:border-teal-400 focus:outline-none"
              />
            </div>

            <div className="flex items-start gap-3 rounded-xl bg-[#0c1017] border border-white/[0.06] p-4">
              <input
                type="checkbox"
                id="other_declaration"
                required
                checked={agreed}
                onChange={(e) => setAgreed(e.target.checked)}
                className="mt-1 size-4 rounded border-slate-700 bg-[#070b10] text-teal-500 focus:ring-teal-400"
              />
              <label htmlFor="other_declaration" className="cursor-pointer text-xs leading-relaxed text-slate-300 select-none">
                I confirm that I am the authorized owner of this item and have permission to sell it.
              </label>
            </div>

            <button
              type="submit"
              disabled={isSubmitting || !agreed}
              className="w-full rounded-2xl bg-teal-500 py-3.5 text-xs font-bold text-slate-950 hover:bg-teal-400 disabled:opacity-40"
            >
              {isSubmitting ? "Submitting..." : "Submit Listing for Review"}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

export default function SellPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#0b0f17] flex items-center justify-center text-xs text-slate-400">Loading Sell Form...</div>}>
      <SellPageInner />
    </Suspense>
  );
}
