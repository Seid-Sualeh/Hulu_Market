"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Activity,
  AlertCircle,
  ArrowDownLeft,
  ArrowUpRight,
  BarChart3,
  Bell,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  DollarSign,
  Eye,
  FileText,
  Filter,
  GraduationCap,
  Inbox,
  Layers,
  Lock,
  MessageSquare,
  Play,
  Plus,
  RefreshCw,
  Scale,
  Search,
  Send,
  Shield,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Trash2,
  TrendingUp,
  UserCheck,
  Users,
  Wallet,
  X,
  XCircle,
} from "lucide-react";
import { useAuth } from "@/lib/auth";
import { fetchBackend, resolveImageUrl } from "@/lib/api";
import ConfirmModal, { type ConfirmModalVariant } from "@/components/ui/ConfirmModal";
import ToastBanner, { useToast } from "@/components/ui/ToastBanner";
import AdminHelpCenterPanel from "@/features/help/AdminHelpCenterPanel";
import AdminAcademyDashboardView from "@/features/academy/AdminAcademyDashboardView";

function formatUploadUrl(url?: string | null): string {
  return resolveImageUrl(url);
}

function formatRelativeTime(value?: string | null): string {
  if (!value) return "Time unavailable";
  const timestamp = new Date(value).getTime();
  if (!Number.isFinite(timestamp)) return "Time unavailable";

  const elapsedMinutes = Math.max(0, Math.floor((Date.now() - timestamp) / 60000));
  if (elapsedMinutes < 1) return "Just now";
  if (elapsedMinutes < 60) return `${elapsedMinutes}m ago`;
  const elapsedHours = Math.floor(elapsedMinutes / 60);
  if (elapsedHours < 24) return `${elapsedHours}h ago`;
  return `${Math.floor(elapsedHours / 24)}d ago`;
}

type AdminTab = "overview" | "approvals" | "inbox" | "disputes" | "users" | "channels" | "transactions" | "help" | "academy";

interface AdminStats {
  totalUsers: number;
  totalUserBalance: number;
  totalChannels: number;
  activeChannels: number;
  soldChannels: number;
  pendingChannels: number;
  totalTransactions: number;
  pendingTransactions: number;
  totalDeposited: number;
  totalWithdrawn: number;
}

interface UserRecord {
  id: number;
  first_name: string;
  last_name: string;
  email: string;
  phone: string;
  balance: number;
  locked_balance: number;
  role: "user" | "admin";
  created_at: string;
}

interface ChannelRecord {
  id: number;
  seller_id?: number;
  name: string;
  platform: string;
  category: string;
  listing_type?: string;
  subcategory?: string;
  file_format?: string;
  page_count?: number | null;
  language?: string | null;
  digital_metadata?: string | null;
  subscribers: string;
  views_or_likes: string;
  price: number;
  link_url?: string;
  screenshot_url?: string;
  supporting_screenshots?: string;
  description?: string;
  seller_username?: string;
  seller_phone?: string;
  seller_first_name?: string;
  seller_last_name?: string;
  seller_email?: string;
  seller_registered_phone?: string;
  agreed_declaration?: boolean | number;
  declared_at?: string | null;
  reviewed_by?: number | null;
  reviewed_at?: string | null;
  rejection_reason?: string;
  status: "active" | "sold" | "pending" | "rejected";
  created_at: string;
}

interface TransactionRecord {
  id: number;
  user_id: number;
  user_email?: string;
  user_name?: string;
  type: "deposit" | "withdrawal" | "escrow_hold" | "escrow_release";
  amount: number;
  payment_method: string;
  account_number?: string;
  account_name?: string;
  reference_code?: string;
  screenshot_url?: string;
  status: "pending" | "approved" | "rejected" | "completed";
  admin_notes?: string;
  created_at: string;
}

interface EscrowOrderRecord {
  id: number;
  channel_id?: number;
  channel_name: string;
  platform: string;
  buyer_id: number;
  buyer_name?: string;
  seller_id?: number;
  seller_name?: string;
  amount: number;
  status: "processing" | "success" | "cancelled";
  buyer_confirmed?: boolean;
  seller_confirmed?: boolean;
  is_closed?: boolean;
  closed_at?: string;
  created_at: string;
}

interface EscrowMessageRecord {
  id: number;
  order_id: number;
  sender_id: number;
  sender_name: string;
  sender_role: "buyer" | "seller" | "admin";
  message: string;
  message_type?: "text" | "voice" | "image";
  attachment_url?: string;
  created_at: string;
}

interface DepositActivityPoint {
  bucket: number;
  amount: number;
  transactionCount: number;
}

interface AdminDisputeRecord {
  id: number;
  order_id: number;
  status: string;
  created_at: string;
  channel_name?: string;
  category?: string;
  description?: string;
  submitted_role?: string;
  amount?: number;
}

interface AdminNotificationRecord {
  id: number;
  title: string;
  message: string;
}

function normalizeDepositActivity(points: DepositActivityPoint[]): DepositActivityPoint[] {
  const pointsByBucket = new Map(points.map((point) => [point.bucket, point]));
  return Array.from({ length: 7 }, (_, bucket) => ({
    bucket,
    amount: pointsByBucket.get(bucket)?.amount ?? 0,
    transactionCount: pointsByBucket.get(bucket)?.transactionCount ?? 0,
  }));
}

async function fetchAdminEndpoint<T>(path: string): Promise<T> {
  const response = await fetchBackend(path);
  const payload: unknown = await response.json();
  if (!payload || typeof payload !== "object") {
    throw new Error(`Invalid response from ${path}.`);
  }

  const data = payload as Record<string, unknown>;
  if (!response.ok || data.success !== true) {
    throw new Error(typeof data.error === "string" ? data.error : `Failed to load ${path}.`);
  }
  return data as T;
}

function formatCompactAmount(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}K`;
  return Math.round(value).toLocaleString();
}

export default function AdminDashboardPage() {
  const router = useRouter();
  const { user, signedIn, mounted } = useAuth();
  const [activeTab, setActiveTab] = useState<AdminTab>("overview");
  const [loading, setLoading] = useState<boolean>(true);
  const [dataLoaded, setDataLoaded] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Core platform datasets
  const [stats, setStats] = useState<AdminStats>({
    totalUsers: 0,
    totalUserBalance: 0,
    totalChannels: 0,
    activeChannels: 0,
    soldChannels: 0,
    pendingChannels: 0,
    totalTransactions: 0,
    pendingTransactions: 0,
    totalDeposited: 0,
    totalWithdrawn: 0,
  });
  const [usersList, setUsersList] = useState<UserRecord[]>([]);
  const [channelsList, setChannelsList] = useState<ChannelRecord[]>([]);
  const [txList, setTxList] = useState<TransactionRecord[]>([]);
  const [escrowOrders, setEscrowOrders] = useState<EscrowOrderRecord[]>([]);
  const [disputesList, setDisputesList] = useState<AdminDisputeRecord[]>([]);
  const [adminNotifications, setAdminNotifications] = useState<AdminNotificationRecord[]>([]);
  const [depositActivity, setDepositActivity] = useState<DepositActivityPoint[]>([]);
  const [activityLoading, setActivityLoading] = useState(false);
  const [disputeStatusFilter, setDisputeStatusFilter] = useState<string>("all");
  const [disputeSearch, setDisputeSearch] = useState("");
  const [selectedDispute, setSelectedDispute] = useState<any | null>(null);
  const [disputeHistory, setDisputeHistory] = useState<any[]>([]);
  const [disputeEvidence, setDisputeEvidence] = useState<any[]>([]);
  const [internalNoteInput, setInternalNoteInput] = useState("");
  const [statusNoteInput, setStatusNoteInput] = useState("");
  const [resolutionOutcomeInput, setResolutionOutcomeInput] = useState("buyer_favor");
  const [disputeActionLoading, setDisputeActionLoading] = useState(false);
  const [chartTimeframe, setChartTimeframe] = useState<"7D" | "30D" | "90D">("7D");

  // Escrow chat modal state
  const [activeEscrowTrade, setActiveEscrowTrade] = useState<EscrowOrderRecord | null>(null);
  const [escrowChatMessages, setEscrowChatMessages] = useState<EscrowMessageRecord[]>([]);
  const [escrowAdminInput, setEscrowAdminInput] = useState("");
  const [loadingChat, setLoadingChat] = useState(false);

  // Search & Filters
  const [searchUser, setSearchUser] = useState("");
  const [approvalsCategoryFilter, setApprovalsCategoryFilter] = useState<"all" | "social-media" | "ebooks-digital">("all");
  const [channelCategoryFilter, setChannelCategoryFilter] = useState<"all" | "social-media" | "ebooks-digital">("all");
  const [channelStatusFilter, setChannelStatusFilter] = useState<"all" | "active" | "pending" | "rejected" | "sold">("all");

  // Rejection modal state
  const [rejectingListing, setRejectingListing] = useState<ChannelRecord | null>(null);
  const [rejectionReasonInput, setRejectionReasonInput] = useState("");
  const [isRejecting, setIsRejecting] = useState(false);

  // Shared confirmation modal, balance adjustment modal, and toast state
  const { toast, showToast, clearToast } = useToast();
  const [confirmModal, setConfirmModal] = useState<{
    open: boolean;
    title: string;
    description: string;
    confirmLabel: string;
    variant: ConfirmModalVariant;
    action: () => Promise<void>;
  } | null>(null);
  const [confirmLoading, setConfirmLoading] = useState(false);
  const [adjustBalanceTarget, setAdjustBalanceTarget] = useState<UserRecord | null>(null);
  const [adjustBalanceInput, setAdjustBalanceInput] = useState("");
  const [adjustBalanceLoading, setAdjustBalanceLoading] = useState(false);

  const [newChannelModal, setNewChannelModal] = useState(false);
  const [newChannelForm, setNewChannelForm] = useState({
    name: "",
    platform: "YouTube",
    category: "Entertainment",
    subscribers: "",
    views_or_likes: "",
    price: "",
    link_url: "",
  });

  const loadDepositActivity = async (timeframe: "7D" | "30D" | "90D") => {
    setActivityLoading(true);
    try {
      const data = await fetchAdminEndpoint<{ activity: DepositActivityPoint[] }>(
        `admin/activity?timeframe=${timeframe}`
      );
      if (!Array.isArray(data.activity)) {
        throw new Error("The deposit activity response is invalid.");
      }
      setDepositActivity(normalizeDepositActivity(data.activity));
      setChartTimeframe(timeframe);
    } catch (error: unknown) {
      setFeedback({
        type: "error",
        text: error instanceof Error ? error.message : "Failed to load deposit activity.",
      });
    } finally {
      setActivityLoading(false);
    }
  };

  const loadAdminData = useCallback(async (timeframe: "7D" | "30D" | "90D") => {
    setLoading(true);
    setFeedback(null);
    try {
      const [
        overviewData,
        usersData,
        channelsData,
        txData,
        escrowData,
        disputeData,
        notificationData,
        activityData,
      ] = await Promise.all([
        fetchAdminEndpoint<{ stats: AdminStats }>("admin/overview"),
        fetchAdminEndpoint<{ users: UserRecord[] }>("admin/users"),
        fetchAdminEndpoint<{ channels: ChannelRecord[] }>("admin/channels"),
        fetchAdminEndpoint<{ transactions: TransactionRecord[] }>("admin/transactions"),
        fetchAdminEndpoint<{ orders: EscrowOrderRecord[] }>("escrow/orders?role=admin"),
        fetchAdminEndpoint<{ disputes: AdminDisputeRecord[] }>("disputes/admin"),
        fetchAdminEndpoint<{ notifications: AdminNotificationRecord[] }>("user/notifications?limit=10"),
        fetchAdminEndpoint<{ activity: DepositActivityPoint[] }>(`admin/activity?timeframe=${timeframe}`),
      ]);

      if (
        !overviewData.stats ||
        !Array.isArray(usersData.users) ||
        !Array.isArray(channelsData.channels) ||
        !Array.isArray(txData.transactions) ||
        !Array.isArray(escrowData.orders) ||
        !Array.isArray(disputeData.disputes) ||
        !Array.isArray(notificationData.notifications) ||
        !Array.isArray(activityData.activity)
      ) {
        throw new Error("The admin dashboard received incomplete database data.");
      }

      setStats(overviewData.stats);
      setUsersList(usersData.users);
      setChannelsList(channelsData.channels);
      setTxList(txData.transactions);
      setEscrowOrders(
        escrowData.orders.map((order) => ({
          ...order,
          buyer_confirmed: !!order.buyer_confirmed,
          seller_confirmed: !!order.seller_confirmed,
          is_closed: !!order.is_closed,
        }))
      );
      setDisputesList(disputeData.disputes);
      setAdminNotifications(notificationData.notifications);
      setDepositActivity(normalizeDepositActivity(activityData.activity));
      setDataLoaded(true);
    } catch (error: unknown) {
      setFeedback({
        type: "error",
        text: error instanceof Error ? error.message : "Failed to load admin dashboard data.",
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (mounted) {
      if (!signedIn) {
        router.push("/auth?redirect=/admin");
        return;
      }
      loadAdminData("7D");
    }
  }, [mounted, signedIn, router, loadAdminData]);

  // Feature 11: Admin dispute helpers
  const openDisputeDetail = async (disputeId: number) => {
    try {
      const res = await fetchBackend(`disputes/${disputeId}`);
      const data = await res.json();
      if (data.success) {
        setSelectedDispute(data.dispute);
        setDisputeHistory(Array.isArray(data.history) ? data.history : []);
        setDisputeEvidence(Array.isArray(data.evidence) ? data.evidence : []);
        setInternalNoteInput("");
        setStatusNoteInput("");
      }
    } catch {}
  };

  const handleDisputeStatusChange = async (disputeId: number, status: string) => {
    setDisputeActionLoading(true);
    try {
      const res = await fetchBackend(`disputes/${disputeId}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status,
          note: statusNoteInput.trim() || undefined,
          resolutionOutcome: status === "resolved" || status === "rejected" ? resolutionOutcomeInput : "none",
          resolutionSummary: statusNoteInput.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (data.success) {
        setFeedback({ type: "success", text: data.message });
        await loadAdminData(chartTimeframe);
        await openDisputeDetail(disputeId);
      } else {
        setFeedback({ type: "error", text: data.error || "Failed to update dispute status." });
      }
    } catch {
      setFeedback({ type: "error", text: "Network error updating dispute." });
    } finally {
      setDisputeActionLoading(false);
    }
  };

  const handleAddInternalNote = async (disputeId: number) => {
    if (internalNoteInput.trim().length < 2) return;
    setDisputeActionLoading(true);
    try {
      const res = await fetchBackend(`disputes/${disputeId}/notes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ note: internalNoteInput.trim() }),
      });
      const data = await res.json();
      if (data.success) {
        setInternalNoteInput("");
        await openDisputeDetail(disputeId);
      } else {
        setFeedback({ type: "error", text: data.error || "Failed to add internal note." });
      }
    } catch {
      setFeedback({ type: "error", text: "Network error adding internal note." });
    } finally {
      setDisputeActionLoading(false);
    }
  };

  const handleDownloadEvidence = async (disputeId: number, evidenceId: number, filename: string) => {
    try {
      const res = await fetchBackend(`disputes/${disputeId}/evidence/${evidenceId}/download`);
      if (!res.ok) {
        showToast("error", "Failed to download evidence.");
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch {
      showToast("error", "Network error downloading evidence.");
    }
  };

  // Open escrow mediation chat
  const openEscrowMediation = async (order: EscrowOrderRecord) => {
    setActiveEscrowTrade(order);
    setLoadingChat(true);
    try {
      const res = await fetchBackend(`escrow/orders/${order.id}/messages`);
      if (res.ok) {
        const data = await res.json();
        if (data.success && Array.isArray(data.messages)) {
          setEscrowChatMessages(data.messages);
        }
      }
      fetchBackend(`escrow/orders/${order.id}/mark-read`, { method: "POST" })
        .then(() => {
          window.dispatchEvent(new Event("hulu_inbox_updated"));
        })
        .catch(() => {});
    } catch {
      // Ignore
    } finally {
      setLoadingChat(false);
    }
  };

  const handleSendAdminMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!escrowAdminInput.trim() || !activeEscrowTrade) return;

    const text = escrowAdminInput.trim();
    setEscrowAdminInput("");

    try {
      const res = await fetchBackend(`escrow/orders/${activeEscrowTrade.id}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          senderId: user?.id || 1,
          senderName: "Hulu Admin",
          senderRole: "admin",
          message: text,
          messageType: "text",
        }),
      });
      const data = await res.json();
      if (data.success && data.createdMessage) {
        setEscrowChatMessages((prev) => [...prev, data.createdMessage]);
      }
    } catch {
      showToast("error", "Failed to send administrative message.");
    }
  };

  const handleRequestBuyerConfirmation = async (orderId: number) => {
    try {
      const res = await fetchBackend(`escrow/orders/${orderId}/request-confirmation`, {
        method: "POST",
      });
      const data = await res.json();
      if (data.success) {
        setFeedback({
          type: "success",
          text: "Confirmation instruction sent to buyer!",
        });
        if (data.instructionMessage) {
          setEscrowChatMessages((prev) => [...prev, data.instructionMessage]);
        }
        loadAdminData(chartTimeframe);
      } else {
        setFeedback({
          type: "error",
          text: data.error || "Failed to send confirmation instruction.",
        });
      }
    } catch {
      setFeedback({ type: "error", text: "Network error sending confirmation instruction." });
    }
  };

  const handleCloseTrade = (orderId: number) => {
    setConfirmModal({
      open: true,
      title: `Finalize & Close Trade #${orderId}?`,
      description: `This will permanently lock the escrow conversation for Trade #${orderId} and release the escrowed funds to the seller.`,
      confirmLabel: "Finalize & Close Trade",
      variant: "primary",
      action: async () => {
        try {
          const res = await fetchBackend(`escrow/orders/${orderId}/close`, { method: "PATCH" });
          const data = await res.json();
          if (data.success) {
            setFeedback({ type: "success", text: `Trade #${orderId} finalized and closed successfully!` });
            showToast("success", `Trade #${orderId} finalized and closed successfully!`);
            if (activeEscrowTrade?.id === orderId) {
              setActiveEscrowTrade((prev) => prev ? { ...prev, is_closed: true, status: "success" } : null);
            }
            loadAdminData(chartTimeframe);
          } else {
            const msg = data.error || "Failed to close trade.";
            setFeedback({ type: "error", text: msg });
            showToast("error", msg);
          }
        } catch {
          setFeedback({ type: "error", text: "Network error closing trade." });
          showToast("error", "Network error closing trade.");
        }
      },
    });
  };

  const handleEscrowAction = (orderId: number, action: "approve" | "cancel") => {
    setConfirmModal({
      open: true,
      title: action === "approve" ? `Release Payment for Trade #${orderId}?` : `Cancel & Refund Trade #${orderId}?`,
      description:
        action === "approve"
          ? `Approve Trade #${orderId} and release the escrowed payment to the seller?`
          : `Cancel Trade #${orderId} and refund the escrowed payment back to the buyer?`,
      confirmLabel: action === "approve" ? "Release Payment" : "Cancel & Refund",
      variant: action === "approve" ? "primary" : "danger",
      action: async () => {
        try {
          const res = await fetchBackend(`escrow/orders/${orderId}/action`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action }),
          });
          const data = await res.json();
          if (data.success) {
            const msg =
              action === "approve" ? `Trade #${orderId} released to seller!` : `Trade #${orderId} refunded to buyer.`;
            setFeedback({ type: "success", text: msg });
            showToast("success", msg);
            if (activeEscrowTrade?.id === orderId) {
              setActiveEscrowTrade((prev) => (prev ? { ...prev, status: action === "approve" ? "success" : "cancelled" } : null));
            }
            loadAdminData(chartTimeframe);
          } else {
            const msg = data.error || "Failed to resolve trade.";
            setFeedback({ type: "error", text: msg });
            showToast("error", msg);
          }
        } catch {
          showToast("error", "Network error resolving trade.");
        }
      },
    });
  };

  const handleToggleUserRole = async (targetUser: UserRecord) => {
    const newRole = targetUser.role === "admin" ? "user" : "admin";
    try {
      const res = await fetchBackend(`admin/users/${targetUser.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role: newRole }),
      });
      const data = await res.json();
      if (data.success) {
        setFeedback({ type: "success", text: `User role updated to ${newRole}` });
        setUsersList((prev) =>
          prev.map((u) => (u.id === targetUser.id ? { ...u, role: newRole } : u))
        );
      } else {
        setFeedback({ type: "error", text: data.error || "Update failed" });
      }
    } catch {
      setFeedback({ type: "error", text: "Network error updating user" });
    }
  };

  const handleDeleteUser = (targetUser: UserRecord) => {
    setConfirmModal({
      open: true,
      title: `Delete User ${targetUser.first_name} ${targetUser.last_name}?`,
      description: `This will permanently delete ${targetUser.email} along with their saved favorites, notifications, and pending/rejected listings. Users with active escrow orders or locked funds cannot be deleted.`,
      confirmLabel: "Delete User",
      variant: "danger",
      action: async () => {
        try {
          const res = await fetchBackend(`admin/users/${targetUser.id}`, {
            method: "DELETE",
          });
          const data = await res.json();
          if (data.success) {
            setFeedback({ type: "success", text: `User ${targetUser.email} deleted.` });
            showToast("success", `User ${targetUser.email} deleted.`);
            setUsersList((prev) => prev.filter((u) => u.id !== targetUser.id));
            loadAdminData(chartTimeframe);
          } else {
            const msg = data.error || "Failed to delete user.";
            setFeedback({ type: "error", text: msg });
            showToast("error", msg);
          }
        } catch {
          setFeedback({ type: "error", text: "Network error deleting user." });
          showToast("error", "Network error deleting user.");
        }
      },
    });
  };

  const handleAdjustBalance = (targetUser: UserRecord) => {
    setAdjustBalanceTarget(targetUser);
    setAdjustBalanceInput(String(targetUser.balance));
  };

  const submitAdjustBalance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustBalanceTarget || adjustBalanceLoading) return;
    const newBalance = parseFloat(adjustBalanceInput);
    if (!Number.isFinite(newBalance) || newBalance < 0) {
      showToast("error", "Please enter a valid non-negative balance.");
      return;
    }

    setAdjustBalanceLoading(true);
    try {
      const res = await fetchBackend(`admin/users/${adjustBalanceTarget.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ balance: newBalance }),
      });
      const data = await res.json();
      if (data.success) {
        setFeedback({ type: "success", text: `Balance set to ${newBalance} ETB` });
        showToast("success", `Updated ${adjustBalanceTarget.first_name}'s balance to ${newBalance} ETB`);
        setUsersList((prev) =>
          prev.map((u) => (u.id === adjustBalanceTarget.id ? { ...u, balance: newBalance } : u))
        );
        setAdjustBalanceTarget(null);
      } else {
        showToast("error", data.error || "Failed to adjust balance.");
      }
    } catch {
      setFeedback({ type: "error", text: "Failed to adjust balance" });
      showToast("error", "Failed to adjust balance.");
    } finally {
      setAdjustBalanceLoading(false);
    }
  };

  const handleApproveListing = async (channel: ChannelRecord) => {
    try {
      const res = await fetchBackend(`admin/channels/${channel.id}/approve`, {
        method: "POST",
      });
      const data = await res.json();
      if (data.success) {
        const isDigital = channel.listing_type === "ebooks-digital";
        setFeedback({
          type: "success",
          text: isDigital
            ? `Digital Product #${channel.id} ("${channel.name}") approved & published to marketplace!`
            : `Channel #${channel.id} ("${channel.name}") approved & published to marketplace!`,
        });
        loadAdminData(chartTimeframe);
      } else {
        setFeedback({ type: "error", text: data.error || "Approval failed." });
      }
    } catch {
      setFeedback({ type: "error", text: "Network error approving listing." });
    }
  };

  const handleConfirmReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectingListing) return;
    const trimmed = rejectionReasonInput.trim();
    if (!trimmed || trimmed.length < 3) {
      showToast("error", "A valid rejection reason (minimum 3 characters) is required.");
      return;
    }

    setIsRejecting(true);
    try {
      const res = await fetchBackend(`admin/channels/${rejectingListing.id}/reject`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: trimmed }),
      });
      const data = await res.json();
      if (data.success) {
        const isDigital = rejectingListing.listing_type === "ebooks-digital";
        const msg = isDigital
          ? `Digital Product #${rejectingListing.id} marked as rejected.`
          : `Channel #${rejectingListing.id} marked as rejected.`;
        setFeedback({ type: "success", text: msg });
        showToast("success", msg);
        setRejectingListing(null);
        setRejectionReasonInput("");
        loadAdminData(chartTimeframe);
      } else {
        showToast("error", data.error || "Failed to reject listing.");
      }
    } catch {
      showToast("error", "Network error rejecting listing.");
    } finally {
      setIsRejecting(false);
    }
  };

  const handleUpdateChannelStatus = async (channelId: number, status: string, rejectionReason?: string) => {
    try {
      const res = await fetchBackend(`admin/channels/${channelId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status, rejectionReason }),
      });
      const data = await res.json();
      if (data.success) {
        setFeedback({
          type: "success",
          text: status === "active" ? `Channel #${channelId} approved & published to marketplace!` : `Channel #${channelId} marked as rejected.`,
        });
        setChannelsList((prev) =>
          prev.map((c) =>
            c.id === channelId
              ? { ...c, status: status as ChannelRecord["status"], rejection_reason: rejectionReason }
              : c
          )
        );
        loadAdminData(chartTimeframe);
      }
    } catch {
      setFeedback({ type: "error", text: "Failed to update channel" });
    }
  };

  const handleDeleteChannel = (channelId: number) => {
    setConfirmModal({
      open: true,
      title: `Delete Listing #${channelId}?`,
      description: "This will permanently remove this channel listing from the marketplace. This action cannot be undone.",
      confirmLabel: "Delete Listing",
      variant: "danger",
      action: async () => {
        try {
          const res = await fetchBackend(`admin/channels/${channelId}`, { method: "DELETE" });
          const data = await res.json();
          if (data.success) {
            setFeedback({ type: "success", text: "Channel deleted" });
            showToast("success", `Channel #${channelId} deleted.`);
            setChannelsList((prev) => prev.filter((c) => c.id !== channelId));
          } else {
            showToast("error", data.error || "Failed to delete channel.");
          }
        } catch {
          setFeedback({ type: "error", text: "Failed to delete channel" });
          showToast("error", "Failed to delete channel.");
        }
      },
    });
  };

  const handleTransactionAction = async (txId: number, status: "approved" | "rejected") => {
    try {
      const res = await fetchBackend(`admin/transactions/${txId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const data = await res.json();
      if (data.success) {
        setFeedback({ type: "success", text: `Transaction #${txId} marked as ${status}` });
        setTxList((prev) =>
          prev.map((t) => (t.id === txId ? { ...t, status } : t))
        );
        loadAdminData(chartTimeframe);
      }
    } catch {
      setFeedback({ type: "error", text: "Failed to process transaction" });
    }
  };

  if (!mounted) {
    return <div className="min-h-screen bg-[#0b0f17]" />;
  }

  const isAdmin = user?.role === "admin";

  // RBAC GUARD: Non-admin users cannot access the Admin Dashboard
  if (!isAdmin) {
    return (
      <div className="mx-auto max-w-xl py-20 px-4 text-center">
        <div className="rounded-3xl border border-rose-500/30 bg-[#111722] p-8 shadow-2xl space-y-5">
          <div className="mx-auto grid size-16 place-items-center rounded-2xl bg-rose-500/10 text-rose-400 border border-rose-500/20">
            <ShieldAlert size={32} />
          </div>
          <div>
            <h1 className="text-xl font-extrabold text-white">Access Denied (RBAC Protected)</h1>
            <p className="mt-2 text-xs text-slate-400 leading-relaxed">
              You are signed in as <span className="font-semibold text-white">{user?.email}</span> with a regular <span className="text-amber-400 font-bold uppercase">USER</span> role.
              This Admin Control Center is restricted to authorized platform administrators only.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-3 pt-2 justify-center">
            <Link
              href="/dashboard"
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-teal-500 px-5 py-2.5 text-xs font-bold text-slate-950 hover:bg-teal-400 transition"
            >
              Go to User Dashboard
            </Link>
            <Link
              href="/auth/signin"
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-5 py-2.5 text-xs font-bold text-amber-300 hover:bg-amber-500/20 transition"
            >
              Sign In as Admin
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // Filter pending items for the Approvals Hub
  const pendingChannels = channelsList.filter((c) => c.status === "pending");
  const pendingDeposits = txList.filter((t) => t.type === "deposit" && t.status === "pending");
  const pendingWithdrawals = txList.filter((t) => t.type === "withdrawal" && t.status === "pending");
  const pendingEscrows = escrowOrders.filter((o) => o.status === "processing");
  const pendingDisputes = disputesList.filter((dispute) =>
    ["open", "under_review", "awaiting_information"].includes(dispute.status)
  );
  const totalPendingRequests =
    pendingChannels.length +
    pendingDeposits.length +
    pendingWithdrawals.length +
    pendingEscrows.length +
    pendingDisputes.length;
  const pendingActionItems = [
    ...pendingDisputes.map((dispute) => ({
      id: `dispute-${dispute.id}`,
      title: "Dispute Requires Review",
      detail: `Dispute #${dispute.id} · Order #${dispute.order_id}`,
      createdAt: dispute.created_at,
      priority: "High",
      tab: "disputes" as AdminTab,
      color: "rose",
    })),
    ...pendingEscrows.map((order) => ({
      id: `escrow-${order.id}`,
      title: "Purchase Awaiting Delivery",
      detail: `Order #${order.id}`,
      createdAt: order.created_at,
      priority: "Medium",
      tab: "inbox" as AdminTab,
      color: "blue",
    })),
    ...pendingChannels.map((channel) => ({
      id: `channel-${channel.id}`,
      title: "Listing Awaiting Approval",
      detail: `Listing #${channel.id}`,
      createdAt: channel.created_at,
      priority: "Low",
      tab: "approvals" as AdminTab,
      color: "emerald",
    })),
    ...pendingDeposits.map((transaction) => ({
      id: `deposit-${transaction.id}`,
      title: "Deposit Awaiting Review",
      detail: `Transaction #${transaction.id}`,
      createdAt: transaction.created_at,
      priority: "Medium",
      tab: "approvals" as AdminTab,
      color: "blue",
    })),
    ...pendingWithdrawals.map((transaction) => ({
      id: `withdrawal-${transaction.id}`,
      title: "Withdrawal Awaiting Review",
      detail: `Transaction #${transaction.id}`,
      createdAt: transaction.created_at,
      priority: "High",
      tab: "approvals" as AdminTab,
      color: "rose",
    })),
  ].sort((a, b) => new Date(b.createdAt ?? 0).getTime() - new Date(a.createdAt ?? 0).getTime());
  const activityMax = Math.max(0, ...depositActivity.map((point) => point.amount));
  const activityTickStep = activityMax > 0 ? Math.ceil(activityMax / 4) : 0;
  const activityChartMax = activityTickStep * 4 || 1;
  const activityChartPoints = depositActivity.map((point, index) => ({
    x: 40 + (445 * index) / Math.max(depositActivity.length - 1, 1),
    y: 130 - (point.amount / activityChartMax) * 120,
    ...point,
  }));
  const activityLinePath = activityChartPoints
    .map((point, index) => `${index === 0 ? "M" : "L"} ${point.x} ${point.y}`)
    .join(" ");
  const activityAreaPath = activityChartPoints.length
    ? `${activityLinePath} L ${activityChartPoints[activityChartPoints.length - 1].x} 130 L ${activityChartPoints[0].x} 130 Z`
    : "";
  const activityPeriodSummary = depositActivity.reduce(
    (summary, point) => ({
      amount: summary.amount + point.amount,
      transactionCount: summary.transactionCount + point.transactionCount,
    }),
    { amount: 0, transactionCount: 0 }
  );
  const activityAxisLabels = Array.from({ length: 5 }, (_, index) =>
    formatCompactAmount(activityTickStep * (4 - index))
  );
  const activityDateLabels = depositActivity.map((_, index) => {
    const timeframeDays = Number.parseInt(chartTimeframe, 10);
    const date = new Date();
    const daysAgo = (timeframeDays * (depositActivity.length - index - 0.5)) / 7;
    date.setTime(date.getTime() - daysAgo * 24 * 60 * 60 * 1000);
    return chartTimeframe === "7D"
      ? date.toLocaleDateString(undefined, { weekday: "short" })
      : date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  });
  if (!dataLoaded) {
    return (
      <div className="mx-auto max-w-xl px-4 py-20 text-center">
        <div className="rounded-3xl border border-slate-800 bg-[#111722] p-8 shadow-2xl">
          {loading ? (
            <>
              <RefreshCw size={28} className="mx-auto animate-spin text-amber-400" />
              <p className="mt-4 text-sm font-semibold text-white">Loading live admin data…</p>
            </>
          ) : (
            <>
              <AlertCircle size={28} className="mx-auto text-rose-400" />
              <p className="mt-4 text-sm font-semibold text-white">Dashboard data could not be loaded.</p>
              <p className="mt-2 text-xs text-slate-400">{feedback?.text}</p>
              <button
                type="button"
                onClick={() => loadAdminData(chartTimeframe)}
                className="mt-5 rounded-xl bg-amber-400 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-amber-300"
              >
                Retry
              </button>
            </>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl space-y-8 pb-20 animate-in fade-in duration-200">
      {/* Toast Alert */}
      {feedback && (
        <div className={`fixed bottom-6 right-6 z-50 flex items-center gap-3 rounded-2xl border p-4 text-xs font-semibold shadow-2xl backdrop-blur-md ${
          feedback.type === "success"
            ? "border-emerald-500/40 bg-emerald-950/80 text-emerald-300"
            : "border-rose-500/40 bg-rose-950/80 text-rose-300"
        }`}>
          {feedback.type === "success" ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
          <span>{feedback.text}</span>
          <button onClick={() => setFeedback(null)} className="ml-2 hover:opacity-75">
            <X size={14} />
          </button>
        </div>
      )}

      {/* Header Banner */}
      <div className="relative overflow-hidden rounded-2xl border border-amber-500/20 bg-gradient-to-r from-[#0a0f19] via-[#0f1728] to-[#0a0f19] p-6 sm:p-8 shadow-2xl">
        {/* Subtle Golden Glow / Ambient Lighting */}
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,rgba(212,175,55,0.12),transparent_70%)] pointer-events-none" />
        <div className="absolute bottom-0 left-0 right-0 h-[2px] bg-gradient-to-r from-transparent via-amber-500/50 to-transparent shadow-[0_0_15px_rgba(245,158,11,0.5)]" />

        <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          {/* Left: Titles & Subtitle */}
          <div className="space-y-2 max-w-xl">
            <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-white font-sans">
              Admin Dashboard
            </h1>
            <p className="text-sm text-slate-400 font-normal leading-relaxed">
              Monitor, manage and oversee the Hulu Market platform
            </p>
            <div className="flex items-center gap-3 pt-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/30 px-3 py-1 text-xs font-semibold text-emerald-400">
                <span className="size-2 rounded-full bg-emerald-400 animate-pulse" />
                Live database data loaded
              </span>
              <button
                type="button"
                onClick={() => loadAdminData(chartTimeframe)}
                title="Refresh platform datasets"
                className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-xs font-medium text-slate-300 hover:bg-white/10 hover:text-white transition"
              >
                <RefreshCw size={12} className={loading ? "animate-spin" : ""} />
                <span>Refresh</span>
              </button>
              <Link
                href="/social-media"
                className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-xs font-medium text-slate-300 hover:bg-white/10 hover:text-white transition"
              >
                <span>Browse Marketplace</span>
              </Link>
            </div>
          </div>

          {/* Right: Golden Graphic Art matching Reference Image (Ascending Bars + Scales of Justice) */}
          <div className="relative flex items-center justify-end">
            <div className="relative flex items-end gap-6 py-2 px-2">
              {/* Ascending Golden Bars Chart with Upward Curved Arrow */}
              <div className="relative flex items-end gap-1.5 h-24 pb-2">
                <div className="w-3 rounded-t bg-gradient-to-t from-amber-600/40 to-amber-400 h-8 shadow-[0_0_8px_rgba(245,158,11,0.3)]" />
                <div className="w-3 rounded-t bg-gradient-to-t from-amber-600/50 to-amber-400 h-12 shadow-[0_0_10px_rgba(245,158,11,0.35)]" />
                <div className="w-3 rounded-t bg-gradient-to-t from-amber-600/60 to-amber-400 h-16 shadow-[0_0_12px_rgba(245,158,11,0.4)]" />
                <div className="w-3 rounded-t bg-gradient-to-t from-amber-600/70 to-amber-300 h-20 shadow-[0_0_14px_rgba(245,158,11,0.45)]" />
                <div className="w-3 rounded-t bg-gradient-to-t from-amber-500 to-amber-200 h-24 shadow-[0_0_18px_rgba(245,158,11,0.6)]" />

                {/* Curved Glowing Arrow SVG */}
                <svg
                  className="absolute -top-3 -left-3 w-32 h-28 pointer-events-none drop-shadow-[0_0_10px_rgba(245,158,11,0.7)]"
                  viewBox="0 0 120 100"
                  fill="none"
                >
                  <path
                    d="M 5 85 Q 50 70, 105 15"
                    stroke="url(#arrowGradAdmin)"
                    strokeWidth="3.5"
                    strokeLinecap="round"
                  />
                  <polygon
                    points="105,8 116,14 108,24"
                    fill="#FDE047"
                  />
                  <defs>
                    <linearGradient id="arrowGradAdmin" x1="0" y1="85" x2="110" y2="15" gradientUnits="userSpaceOnUse">
                      <stop offset="0%" stopColor="#D97706" />
                      <stop offset="100%" stopColor="#FEF08A" />
                    </linearGradient>
                  </defs>
                </svg>
              </div>

              {/* Glowing Golden Scales of Justice */}
              <div className="relative pl-4 border-l border-amber-500/20">
                <div className="relative grid place-items-center">
                  <div className="absolute inset-0 bg-amber-400/15 blur-xl rounded-full" />
                  <Scale
                    size={72}
                    className="text-amber-300 drop-shadow-[0_0_18px_rgba(245,158,11,0.65)]"
                    strokeWidth={1.5}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Admin Navigation Tabs - Sleek Pill Bar matching Reference Image & Preserving Transactions */}
      <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 sm:gap-2.5 overflow-x-auto pb-1 [scrollbar-width:thin] [scrollbar-color:#334155_transparent]">
        {[
          { id: "overview", label: "Overview", icon: Activity, badge: null },
          { id: "approvals", label: "Approvals Hub", icon: CheckCircle2, badge: totalPendingRequests || null },
          { id: "inbox", label: "Inbox & Escrow", icon: MessageSquare, badge: pendingEscrows.length || null },
          {
            id: "disputes",
            label: "Disputes",
            icon: ShieldAlert,
            badge: pendingDisputes.length || null,
          },
          { id: "users", label: "Users", icon: Users, badge: null },
          { id: "channels", label: "Channels", icon: Layers, badge: null },
          { id: "transactions", label: "Transactions", icon: Wallet, badge: (pendingDeposits.length + pendingWithdrawals.length) || null },
          { id: "help", label: "Help Center", icon: BookOpen, badge: null },
          { id: "academy", label: "Academy", icon: GraduationCap, badge: null },
        ].map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as AdminTab)}
              className={`flex items-center gap-2 rounded-xl px-3.5 sm:px-4 py-2 sm:py-2.5 text-xs sm:text-sm font-bold transition-all whitespace-nowrap shrink-0 ${
                isActive
                  ? "bg-[#F3BA2F] text-slate-950 shadow-md shadow-amber-500/30 font-extrabold"
                  : "bg-[#0c121e] border border-slate-800/80 text-slate-300 hover:border-slate-700 hover:text-white"
              }`}
            >
              <Icon size={16} className={isActive ? "text-slate-950" : "text-slate-400"} />
              <span>{tab.label}</span>
              {tab.badge !== null && tab.badge > 0 && (
                <span
                  className={`grid size-5 place-items-center rounded-full text-[11px] font-extrabold shrink-0 ${
                    isActive
                      ? "bg-slate-950 text-[#F3BA2F]"
                      : "bg-[#F3BA2F] text-slate-950 shadow-sm"
                  }`}
                >
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* TAB 1: OVERVIEW */}
      {activeTab === "overview" && (
        <div className="space-y-6 animate-in fade-in duration-200">
          {/* 4 Stat Cards Grid matching Reference Image */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* 1. Registered Users (Cyan/Blue Gradient) */}
            <div className="rounded-2xl border border-blue-500/30 bg-gradient-to-b from-[#0c1a30] to-[#091322] p-5 shadow-lg relative overflow-hidden group hover:border-blue-500/50 transition">
              <div className="flex items-center gap-3">
                <div className="grid size-11 place-items-center rounded-xl bg-blue-500/20 text-blue-400 border border-blue-500/30">
                  <Users size={22} />
                </div>
                <span className="text-xs font-semibold text-slate-300">Registered Users</span>
              </div>
              <div className="mt-4 flex items-baseline gap-3">
                <span className="text-3xl font-extrabold text-white tracking-tight">
                  {stats.totalUsers.toLocaleString()}
                </span>
              </div>
              <p className="mt-2 text-xs text-slate-400">Total platform users</p>
            </div>

            {/* 2. Active Channels (Purple Gradient) */}
            <div className="rounded-2xl border border-purple-500/30 bg-gradient-to-b from-[#1b1236] to-[#120922] p-5 shadow-lg relative overflow-hidden group hover:border-purple-500/50 transition">
              <div className="flex items-center gap-3">
                <div className="grid size-11 place-items-center rounded-xl bg-purple-500/20 text-purple-400 border border-purple-500/30">
                  <Play size={20} className="fill-purple-400/30 text-purple-400 ml-0.5" />
                </div>
                <span className="text-xs font-semibold text-slate-300">Active Channels</span>
              </div>
              <div className="mt-4 flex items-baseline gap-3">
                <span className="text-3xl font-extrabold text-white tracking-tight">
                  {stats.activeChannels.toLocaleString()}
                </span>
              </div>
              <p className="mt-2 text-xs text-slate-400">Active marketplace listings</p>
            </div>

            {/* 3. Approved Deposits (Emerald/Green Gradient) */}
            <div className="rounded-2xl border border-emerald-500/30 bg-gradient-to-b from-[#09251d] to-[#051812] p-5 shadow-lg relative overflow-hidden group hover:border-emerald-500/50 transition">
              <div className="flex items-center gap-3">
                <div className="grid size-11 place-items-center rounded-xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                  <Wallet size={22} />
                </div>
                <span className="text-xs font-semibold text-slate-300">Approved Deposits</span>
              </div>
              <div className="mt-4 flex items-baseline gap-3">
                <span className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
                  {stats.totalDeposited.toLocaleString()} ETB
                </span>
              </div>
              <p className="mt-2 text-xs text-slate-400">Total successful deposits</p>
            </div>

            {/* 4. Approved Payouts (Amber/Gold Gradient) */}
            <div className="rounded-2xl border border-amber-500/30 bg-gradient-to-b from-[#261e0e] to-[#181308] p-5 shadow-lg relative overflow-hidden group hover:border-amber-500/50 transition">
              <div className="flex items-center gap-3">
                <div className="grid size-11 place-items-center rounded-xl bg-amber-500/20 text-amber-400 border border-amber-500/30">
                  <DollarSign size={22} />
                </div>
                <span className="text-xs font-semibold text-slate-300">Approved Payouts</span>
              </div>
              <div className="mt-4 flex items-baseline gap-3">
                <span className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
                  -{stats.totalWithdrawn.toLocaleString()} ETB
                </span>
              </div>
              <p className="mt-2 text-xs text-slate-400">Total payouts processed</p>
            </div>
          </div>

          {/* Bottom Two Sections: Pending Action Items (Left) & Platform Activity Chart (Right) */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Left Card: Pending Action Items */}
            <div className="rounded-2xl border border-slate-800 bg-[#0c121e] p-6 shadow-xl space-y-4 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between pb-3 border-b border-white/[0.05]">
                  <div className="flex items-center gap-2.5">
                    <div className="grid size-8 place-items-center rounded-full bg-amber-500/20 text-amber-400 border border-amber-500/40">
                      <Clock size={16} />
                    </div>
                    <h3 className="text-base font-bold text-white">Pending Action Items</h3>
                  </div>
                  <button
                    onClick={() => setActiveTab("approvals")}
                    className="text-xs font-semibold text-amber-400 hover:text-amber-300 hover:underline flex items-center gap-1 transition"
                  >
                    <span>View All</span>
                    <span>&rarr;</span>
                  </button>
                </div>

                {/* Action Items List */}
                <div className="space-y-3 pt-3">
                  {pendingActionItems.length ? (
                    pendingActionItems.slice(0, 4).map((item, index) => {
                      const tone =
                        item.color === "rose"
                          ? { number: "bg-rose-500", badge: "border-rose-500/30 bg-rose-500/10 text-rose-400" }
                          : item.color === "blue"
                            ? { number: "bg-blue-500", badge: "border-blue-500/30 bg-blue-500/10 text-blue-400" }
                            : { number: "bg-emerald-500", badge: "border-emerald-500/30 bg-emerald-500/10 text-emerald-400" };
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setActiveTab(item.tab)}
                          className="flex w-full items-center justify-between gap-3 rounded-xl border border-white/[0.05] bg-white/[0.02] p-3 text-left transition hover:border-slate-700 hover:bg-white/[0.05]"
                        >
                          <div className="flex min-w-0 items-center gap-3">
                            <span className={`grid size-6 shrink-0 place-items-center rounded-full ${tone.number} text-xs font-bold text-white`}>
                              {index + 1}
                            </span>
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-white">{item.title}</p>
                              <p className="mt-0.5 truncate text-[11px] text-slate-400">
                                {item.detail} &bull; {formatRelativeTime(item.createdAt)}
                              </p>
                            </div>
                          </div>
                          <span className={`shrink-0 rounded-full border px-3 py-1 text-[11px] font-bold ${tone.badge}`}>
                            {item.priority}
                          </span>
                        </button>
                      );
                    })
                  ) : (
                    <p className="rounded-xl border border-white/[0.05] bg-white/[0.02] p-4 text-center text-xs text-slate-400">
                      No pending actions.
                    </p>
                  )}
                </div>
              </div>

              {/* Bottom Quick Hub Button */}
              <button
                onClick={() => setActiveTab("approvals")}
                className="mt-2 w-full rounded-xl bg-[#131b29] border border-white/10 py-2.5 text-xs font-semibold text-slate-300 hover:text-white hover:bg-white/10 transition"
              >
                Inspect All {totalPendingRequests} Requests in Approvals Hub &rarr;
              </button>
            </div>

            {/* Right Card: Platform Activity Chart */}
            <div className="rounded-2xl border border-slate-800 bg-[#0c121e] p-6 shadow-xl flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between pb-3 border-b border-white/[0.05]">
                  <div className="flex items-center gap-2.5">
                    <BarChart3 size={18} className="text-amber-400" />
                    <h3 className="text-base font-bold text-white">Platform Activity</h3>
                  </div>
                  {/* Timeframe Toggles */}
                  <div className="flex items-center gap-1 rounded-lg bg-[#070b12] p-1 border border-white/[0.05]">
                    {(["7D", "30D", "90D"] as const).map((tf) => (
                      <button
                        key={tf}
                        type="button"
                        onClick={() => void loadDepositActivity(tf)}
                        disabled={activityLoading}
                        className={`px-3 py-1 rounded-md text-xs font-bold transition ${
                          chartTimeframe === tf
                            ? "bg-[#F3BA2F] text-slate-950 shadow-sm"
                            : "text-slate-400 hover:text-white"
                        }`}
                      >
                        {tf}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Approved deposits grouped by the selected period */}
                <div className="relative mt-4 h-48 w-full">
                  <svg className="w-full h-full overflow-visible" viewBox="0 0 500 160" preserveAspectRatio="none">
                    <defs>
                      <linearGradient id="chartGoldGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#F3BA2F" stopOpacity="0.25" />
                        <stop offset="100%" stopColor="#F3BA2F" stopOpacity="0" />
                      </linearGradient>
                    </defs>

                    {activityAxisLabels.map((label, index) => {
                      const y = 10 + index * 30;
                      return (
                        <g key={index}>
                          <line x1="35" y1={y} x2="490" y2={y} stroke="rgba(255,255,255,0.05)" strokeDasharray="3 3" />
                          <text x="5" y={y + 4} fill="#64748b" fontSize="10" fontWeight="600">{label}</text>
                        </g>
                      );
                    })}

                    {activityAreaPath && <path d={activityAreaPath} fill="url(#chartGoldGrad)" />}
                    {activityLinePath && (
                      <path
                        d={activityLinePath}
                        fill="none"
                        stroke="#F3BA2F"
                        strokeWidth="3.5"
                        strokeLinecap="round"
                      />
                    )}
                    {activityChartPoints.map((point, index) => (
                      <circle
                        key={point.bucket}
                        cx={point.x}
                        cy={point.y}
                        r={index === activityChartPoints.length - 1 ? 5 : 4.5}
                        fill="#F3BA2F"
                        stroke={index === activityChartPoints.length - 1 ? "#fff" : "#0c121e"}
                        strokeWidth="2"
                      />
                    ))}
                  </svg>

                  {activityPeriodSummary.transactionCount > 0 && (
                    <div className="absolute -top-1 right-8 -translate-x-1/2 flex flex-col items-center pointer-events-none">
                      <div className="rounded-lg bg-[#121824] border border-slate-700 px-2.5 py-1 text-xs shadow-xl flex items-center gap-1.5">
                        <span className="font-bold text-white">
                          {activityPeriodSummary.amount.toLocaleString()} ETB
                        </span>
                        <span className="text-[10px] font-bold text-slate-400">
                          {activityPeriodSummary.transactionCount} deposits
                        </span>
                      </div>
                    </div>
                  )}
                  {activityLoading && (
                    <div className="absolute inset-0 grid place-items-center bg-[#0c121e]/70 text-xs text-slate-300">
                      Loading activity…
                    </div>
                  )}
                  {!activityLoading && activityMax === 0 && (
                    <div className="absolute inset-0 grid place-items-center text-xs text-slate-500">
                      No approved deposits in this period.
                    </div>
                  )}
                </div>

                {/* X-Axis Period Labels */}
                <div className="flex justify-between pl-8 pr-2 pt-3 text-[11px] font-medium text-slate-400">
                  {activityDateLabels.map((label, index) => <span key={index}>{label}</span>)}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: APPROVALS HUB (ALL USER REQUESTS CENTRALIZED) */}
      {activeTab === "approvals" && (
        <div className="space-y-8 animate-in fade-in duration-200">
          {/* 1. Pending Marketplace Listings (/sell) */}
          <div className="rounded-2xl border border-white/[0.08] bg-[#111722] p-6 shadow-md space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/[0.06] pb-3">
              <div className="flex items-center gap-2.5">
                <div className="grid size-8 place-items-center rounded-lg bg-cyan-500/10 text-cyan-400">
                  <Layers size={16} />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">Pending Marketplace Listings (From /sell)</h3>
                  <p className="text-[11px] text-slate-400">Sellers submitted channels &amp; digital products for platform verification</p>
                </div>
              </div>

              {/* Filter Pills */}
              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  onClick={() => setApprovalsCategoryFilter("all")}
                  className={`px-3 py-1 rounded-lg text-xs font-bold transition ${
                    approvalsCategoryFilter === "all"
                      ? "bg-amber-400 text-slate-950 shadow-sm"
                      : "bg-[#0c1017] text-slate-400 hover:text-white border border-white/[0.06]"
                  }`}
                >
                  All ({pendingChannels.length})
                </button>
                <button
                  type="button"
                  onClick={() => setApprovalsCategoryFilter("social-media")}
                  className={`px-3 py-1 rounded-lg text-xs font-bold transition ${
                    approvalsCategoryFilter === "social-media"
                      ? "bg-cyan-500 text-slate-950 shadow-sm"
                      : "bg-[#0c1017] text-slate-400 hover:text-white border border-white/[0.06]"
                  }`}
                >
                  Social Media ({pendingChannels.filter((c) => c.listing_type !== "ebooks-digital").length})
                </button>
                <button
                  type="button"
                  onClick={() => setApprovalsCategoryFilter("ebooks-digital")}
                  className={`px-3 py-1 rounded-lg text-xs font-bold transition ${
                    approvalsCategoryFilter === "ebooks-digital"
                      ? "bg-purple-500 text-white shadow-sm"
                      : "bg-[#0c1017] text-slate-400 hover:text-white border border-white/[0.06]"
                  }`}
                >
                  Digital Products ({pendingChannels.filter((c) => c.listing_type === "ebooks-digital").length})
                </button>
              </div>
            </div>

            {pendingChannels.filter((c) => {
              if (approvalsCategoryFilter === "social-media") return c.listing_type !== "ebooks-digital";
              if (approvalsCategoryFilter === "ebooks-digital") return c.listing_type === "ebooks-digital";
              return true;
            }).length > 0 ? (
              <div className="space-y-4">
                {pendingChannels
                  .filter((c) => {
                    if (approvalsCategoryFilter === "social-media") return c.listing_type !== "ebooks-digital";
                    if (approvalsCategoryFilter === "ebooks-digital") return c.listing_type === "ebooks-digital";
                    return true;
                  })
                  .map((ch) => {
                    const isDigital = ch.listing_type === "ebooks-digital";
                    if (isDigital) {
                      return (
                        <div key={ch.id} className="rounded-2xl border border-amber-500/30 bg-[#0c1017] p-5 space-y-4 shadow-inner">
                          <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                            {/* Left: Product Information */}
                            <div className="space-y-2.5 flex-1">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-mono text-xs font-bold text-amber-400">Listing #{ch.id}</span>
                                <h4 className="text-base font-extrabold text-white">{ch.name}</h4>
                                <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 border border-amber-500/30 px-2.5 py-0.5 text-xs font-bold text-amber-300">
                                  <BookOpen size={12} />
                                  Ebooks &amp; Digital Products
                                </span>
                                {ch.subcategory && (
                                  <span className="rounded-full bg-purple-500/10 border border-purple-500/30 px-2.5 py-0.5 text-xs font-semibold text-purple-300">
                                    {ch.subcategory}
                                  </span>
                                )}
                                {ch.file_format && (
                                  <span className="rounded-full bg-cyan-500/10 border border-cyan-500/30 px-2.5 py-0.5 text-xs font-extrabold text-cyan-300 uppercase">
                                    {ch.file_format}
                                  </span>
                                )}
                              </div>

                              {/* Key Metrics Row */}
                              <div className="flex items-center gap-3 text-xs flex-wrap">
                                <span className="text-emerald-400 font-extrabold text-base">
                                  {Number(ch.price).toLocaleString()} ETB
                                </span>
                                {ch.page_count && Number(ch.page_count) > 0 ? (
                                  <span className="rounded-md bg-white/[0.04] border border-white/[0.08] px-2 py-0.5 text-slate-300 font-medium">
                                    📄 {ch.page_count} Pages
                                  </span>
                                ) : null}
                                {ch.language && (
                                  <span className="rounded-md bg-white/[0.04] border border-white/[0.08] px-2 py-0.5 text-slate-300 font-medium">
                                    🌐 {ch.language}
                                  </span>
                                )}
                                <span className="rounded-full bg-amber-500/15 border border-amber-500/30 px-2 py-0.5 text-[10px] font-bold text-amber-300 uppercase">
                                  • Pending Review
                                </span>
                              </div>

                              {/* Product Description */}
                              {ch.description && (
                                <div className="space-y-1">
                                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Product Description:</span>
                                  <p className="text-xs text-slate-200 bg-white/[0.02] border border-white/[0.06] p-3 rounded-xl leading-relaxed whitespace-pre-wrap">
                                    {ch.description}
                                  </p>
                                </div>
                              )}

                              {/* Seller Info & Declaration Audit Bar */}
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-white/[0.06] text-[11px] text-slate-400">
                                <div>
                                  <span>Seller: </span>
                                  <strong className="text-slate-200">
                                    {ch.seller_first_name ? `${ch.seller_first_name} ${ch.seller_last_name || ""}` : (ch.seller_username || `ID #${ch.seller_id}`)}
                                  </strong>
                                  {ch.seller_username && <span className="text-slate-500 ml-1">({ch.seller_username})</span>}
                                  <span className="block mt-0.5">
                                    Contact Phone: <strong className="text-slate-300 font-mono">{ch.seller_phone || ch.seller_registered_phone || "—"}</strong>
                                  </span>
                                </div>

                                <div>
                                  <span className="text-emerald-400 font-semibold flex items-center gap-1">
                                    <CheckCircle2 size={12} />
                                    Seller Declared Ownership / Distribution Rights
                                  </span>
                                  <span className="block text-slate-500 mt-0.5">
                                    Submitted: {new Date(ch.created_at).toLocaleString()}
                                  </span>
                                </div>
                              </div>
                            </div>
                          </div>

                          {/* Action Buttons */}
                          <div className="flex gap-2.5 pt-2 border-t border-white/[0.04]">
                            <button
                              onClick={() => handleApproveListing(ch)}
                              className="flex-1 rounded-xl bg-emerald-500 px-4 py-2.5 text-xs font-bold text-slate-950 hover:bg-emerald-400 transition shadow-md shadow-emerald-500/20 flex items-center justify-center gap-1.5"
                            >
                              <Check size={14} />
                              <span>Approve &amp; Publish Digital Product</span>
                            </button>
                            <button
                              onClick={() => {
                                setRejectingListing(ch);
                                setRejectionReasonInput(
                                  "Product description or digital material details could not be verified. Please provide a more detailed syllabus, table of contents, or accurate page count."
                                );
                              }}
                              className="rounded-xl bg-rose-500/20 border border-rose-500/40 px-4 py-2.5 text-xs font-bold text-rose-300 hover:bg-rose-500/30 transition flex items-center gap-1.5"
                            >
                              <X size={14} />
                              <span>Reject Listing (With Reason)</span>
                            </button>
                          </div>
                        </div>
                      );
                    }

                    // Social Media Channel Card
                    return (
                      <div key={ch.id} className="rounded-2xl border border-white/[0.08] bg-[#0c1017] p-5 space-y-4 shadow-inner">
                        <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                          {/* Left: Channel Information */}
                          <div className="space-y-2 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-mono text-xs font-bold text-amber-400">Listing #{ch.id}</span>
                              <h4 className="text-base font-extrabold text-white">{ch.name}</h4>
                              <span className="rounded-full bg-cyan-500/10 border border-cyan-500/30 px-2.5 py-0.5 text-xs font-bold text-cyan-400">
                                {ch.platform}
                              </span>
                              <span className="rounded-full bg-purple-500/10 border border-purple-500/30 px-2.5 py-0.5 text-xs font-semibold text-purple-300">
                                {ch.category}
                              </span>
                            </div>

                            <div className="flex items-center gap-4 text-xs flex-wrap">
                              <span className="text-slate-300">
                                Subscribers/Followers: <strong className="text-white">{ch.subscribers}</strong>
                              </span>
                              {ch.views_or_likes && ch.views_or_likes !== "0" && (
                                <span className="text-slate-400">
                                  Views/Engagement: <strong className="text-slate-300">{ch.views_or_likes}</strong>
                                </span>
                              )}
                              <span className="text-emerald-400 font-bold text-sm">
                                {Number(ch.price).toLocaleString()} ETB
                              </span>
                            </div>

                            {ch.description && (
                              <p className="text-xs text-slate-300 bg-white/[0.02] border border-white/[0.04] p-2.5 rounded-xl leading-relaxed">
                                {ch.description}
                              </p>
                            )}

                            <div className="flex items-center gap-4 text-[11px] text-slate-400 pt-1 flex-wrap">
                              <span>Seller: <strong className="text-slate-200">{ch.seller_first_name ? `${ch.seller_first_name} ${ch.seller_last_name || ""}` : (ch.seller_username || `ID #${ch.seller_id}`)}</strong></span>
                              <span>Phone: <strong className="text-slate-200 font-mono">{ch.seller_phone || ch.seller_registered_phone || "—"}</strong></span>
                              <span>Submitted: {new Date(ch.created_at).toLocaleString()}</span>
                            </div>
                          </div>

                          {/* Right: Dashboard Screenshot & Channel Link */}
                          <div className="flex flex-col items-center md:items-end gap-2 shrink-0">
                            {ch.screenshot_url ? (
                              <a
                                href={formatUploadUrl(ch.screenshot_url)}
                                target="_blank"
                                rel="noopener noreferrer"
                                title="Click to inspect full resolution dashboard screenshot"
                                className="group block"
                              >
                                <img
                                  src={formatUploadUrl(ch.screenshot_url)}
                                  alt="Dashboard screenshot"
                                  className="h-24 w-36 rounded-xl object-cover border border-teal-500/30 group-hover:border-teal-400 transition cursor-pointer shadow-lg"
                                />
                                <p className="text-[10px] text-teal-400 text-center mt-1 font-semibold group-hover:underline">
                                  Inspect Dashboard Proof ↗
                                </p>
                              </a>
                            ) : (
                              <div className="h-20 w-32 rounded-xl bg-slate-900 border border-dashed border-slate-700 grid place-items-center text-[10px] text-slate-500 text-center p-2">
                                No screenshot uploaded
                              </div>
                            )}

                            {ch.link_url && (
                              <a
                                href={ch.link_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-3 py-1 text-xs font-semibold text-cyan-300 hover:bg-cyan-500/20 transition"
                              >
                                <span>Open Channel Link</span>
                                <span className="text-[10px]">↗</span>
                              </a>
                            )}
                          </div>
                        </div>

                        {/* Action Buttons */}
                        <div className="flex gap-2.5 pt-2 border-t border-white/[0.04]">
                          <button
                            onClick={() => handleApproveListing(ch)}
                            className="flex-1 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400 transition shadow-md shadow-emerald-500/20"
                          >
                            ✓ Approve &amp; Publish to Marketplace
                          </button>
                          <button
                            onClick={() => {
                              setRejectingListing(ch);
                              setRejectionReasonInput(
                                "Channel statistics or followers could not be verified from the provided screenshot. Please upload an uncropped analytics dashboard."
                              );
                            }}
                            className="rounded-xl bg-rose-500/20 border border-rose-500/40 px-4 py-2 text-xs font-bold text-rose-300 hover:bg-rose-500/30 transition"
                          >
                            Reject Listing (With Reason)
                          </button>
                        </div>
                      </div>
                    );
                  })}
              </div>
            ) : (
              <div className="py-8 text-center text-xs text-slate-500">
                No channel listings pending review. All submissions are processed.
              </div>
            )}
          </div>

          {/* 2. Pending Deposits (/deposit) */}
          <div className="rounded-2xl border border-white/[0.08] bg-[#111722] p-6 shadow-md space-y-4">
            <div className="flex items-center justify-between border-b border-white/[0.06] pb-3">
              <div className="flex items-center gap-2.5">
                <div className="grid size-8 place-items-center rounded-lg bg-emerald-500/10 text-emerald-400">
                  <ArrowDownLeft size={16} />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">Pending Deposits (From /deposit)</h3>
                  <p className="text-[11px] text-slate-400">Approve to credit user balance automatically in MySQL</p>
                </div>
              </div>
              <span className="rounded-full bg-emerald-500/10 border border-emerald-500/30 px-2.5 py-0.5 text-xs font-bold text-emerald-400">
                {pendingDeposits.length} Pending
              </span>
            </div>

            {pendingDeposits.length > 0 ? (
              <div className="space-y-3">
                {pendingDeposits.map((tx) => (
                  <div key={tx.id} className="rounded-xl border border-white/[0.06] bg-[#0c1017] p-4 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-1 flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono text-xs font-bold text-amber-400">{tx.reference_code || `#${tx.id}`}</span>
                          <span className="font-bold text-emerald-400 text-sm">+{Number(tx.amount).toLocaleString()} ETB</span>
                          <span className="rounded-full bg-amber-500/10 border border-amber-500/30 px-2 py-0.5 text-[9px] font-bold text-amber-300">
                            {tx.payment_method}
                          </span>
                        </div>
                        <p className="text-xs text-white font-semibold">{tx.user_name || "User"}</p>
                        <p className="text-[10px] text-slate-400">{tx.user_email} &bull; Acct: {tx.account_number || "—"}</p>
                        <p className="text-[10px] text-slate-500">{new Date(tx.created_at).toLocaleString()}</p>
                      </div>
                      {/* Payment Screenshot Thumbnail */}
                      {tx.screenshot_url && (
                        <a
                          href={formatUploadUrl(tx.screenshot_url)}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="View full payment screenshot"
                          className="shrink-0"
                        >
                          <img
                            src={formatUploadUrl(tx.screenshot_url)}
                            alt="Payment screenshot"
                            className="h-16 w-20 rounded-lg object-cover border border-amber-500/30 hover:border-amber-400 transition cursor-pointer shadow-md"
                          />
                          <p className="text-[9px] text-amber-400 text-center mt-0.5">View Proof</p>
                        </a>
                      )}
                    </div>
                    <div className="flex gap-2">
                      <button
                        onClick={() => handleTransactionAction(tx.id, "approved")}
                        className="flex-1 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-emerald-400 transition"
                      >
                        ✓ Approve &amp; Credit Balance
                      </button>
                      <button
                        onClick={() => handleTransactionAction(tx.id, "rejected")}
                        className="rounded-lg bg-rose-500/20 border border-rose-500/40 px-3 py-1.5 text-xs font-bold text-rose-300 hover:bg-rose-500/30 transition"
                      >
                        Reject
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="py-8 text-center text-xs text-slate-500">
                No deposit receipts pending review.
              </div>
            )}
          </div>

          {/* 3. Pending Withdrawals (/withdraw) */}
          <div className="rounded-2xl border border-white/[0.08] bg-[#111722] p-6 shadow-md space-y-4">
            <div className="flex items-center justify-between border-b border-white/[0.06] pb-3">
              <div className="flex items-center gap-2.5">
                <div className="grid size-8 place-items-center rounded-lg bg-amber-500/10 text-amber-400">
                  <ArrowUpRight size={16} />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">Pending Withdrawals (From /withdraw)</h3>
                  <p className="text-[11px] text-slate-400">Approve payout or Reject to refund user balance</p>
                </div>
              </div>
              <span className="rounded-full bg-amber-500/10 border border-amber-500/30 px-2.5 py-0.5 text-xs font-bold text-amber-400">
                {pendingWithdrawals.length} Pending
              </span>
            </div>

            {pendingWithdrawals.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#0b0f17] text-slate-400 uppercase tracking-wider text-[10px]">
                    <tr>
                      <th className="py-3 px-4">Ref Code</th>
                      <th className="py-3 px-4">User</th>
                      <th className="py-3 px-4">Payout Method</th>
                      <th className="py-3 px-4">Amount</th>
                      <th className="py-3 px-4">Receiver &amp; Account</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.04]">
                    {pendingWithdrawals.map((tx) => (
                      <tr key={tx.id} className="hover:bg-white/[0.02]">
                        <td className="py-3.5 px-4 font-mono font-bold text-amber-400">{tx.reference_code || `#${tx.id}`}</td>
                        <td className="py-3.5 px-4">
                          <p className="font-semibold text-white">{tx.user_name || "User"}</p>
                          <p className="text-[10px] text-slate-400">{tx.user_email}</p>
                        </td>
                        <td className="py-3.5 px-4 font-bold text-slate-200">{tx.payment_method}</td>
                        <td className="py-3.5 px-4 font-bold text-amber-300 text-sm">{Number(tx.amount).toLocaleString()} ETB</td>
                        <td className="py-3.5 px-4">
                          <p className="font-semibold text-slate-200">{tx.account_name || "Recipient"}</p>
                          <p className="font-mono text-[10px] text-slate-400">{tx.account_number}</p>
                        </td>
                        <td className="py-3.5 px-4 text-right space-x-2">
                          <button
                            onClick={() => handleTransactionAction(tx.id, "approved")}
                            className="rounded-lg bg-teal-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-teal-400 transition"
                          >
                            Approve Payout
                          </button>
                          <button
                            onClick={() => handleTransactionAction(tx.id, "rejected")}
                            className="rounded-lg bg-rose-500/20 border border-rose-500/40 px-3 py-1.5 text-xs font-bold text-rose-300 hover:bg-rose-500/30 transition"
                          >
                            Reject &amp; Refund
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="py-8 text-center text-xs text-slate-500">
                No payout requests pending review.
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: INBOX & ESCROW MEDIATION (TALK WITH SELLER & BUYER) */}
      {activeTab === "inbox" && (
        <div className="space-y-6 animate-in fade-in duration-200">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-white">Escrow Trade Mediation</h2>
              <p className="text-xs text-slate-400">
                Supervise conversations between buyers and sellers &bull; Release funds or Cancel trades
              </p>
            </div>
            <span className="rounded-full bg-cyan-500/10 border border-cyan-500/30 px-3 py-1 text-xs font-bold text-cyan-400">
              {escrowOrders.length} Total Trades
            </span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Trades List (Left Column) */}
            <div className="lg:col-span-5 rounded-2xl border border-white/[0.08] bg-[#111722] p-4 shadow-md flex flex-col h-[38rem] max-h-[75vh]">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 px-1 shrink-0 mb-2">
                Active &amp; Past Trades
              </h3>

              {escrowOrders.length > 0 ? (
                <div className="space-y-2 flex-1 min-h-0 overflow-y-auto pr-1 [scrollbar-color:#334155_transparent] [scrollbar-width:thin]">
                  {escrowOrders.map((trade) => {
                    const isSelected = activeEscrowTrade?.id === trade.id;
                    return (
                      <div
                        key={trade.id}
                        onClick={() => openEscrowMediation(trade)}
                        className={`cursor-pointer rounded-xl border p-3 transition space-y-1.5 ${
                          isSelected
                            ? "border-amber-400 bg-amber-400/10 shadow-md ring-1 ring-amber-400/30"
                            : "border-white/[0.06] bg-[#0c1017] hover:bg-white/[0.04]"
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-mono text-xs font-bold text-amber-400">Trade #{trade.id}</span>
                          <span className={`rounded-full px-2 py-0.5 text-[9px] font-bold uppercase ${
                            trade.status === "processing"
                              ? "bg-amber-500/20 text-amber-300 border border-amber-500/30"
                              : trade.status === "success"
                              ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"
                              : "bg-rose-500/20 text-rose-300 border border-rose-500/30"
                          }`}>
                            {trade.status}
                          </span>
                        </div>
                        <h4 className="text-xs font-bold text-white truncate">{trade.channel_name}</h4>
                        <div className="flex items-center justify-between text-[11px] text-slate-400 pt-0.5">
                          <span>{trade.buyer_name || "Buyer"} ➔ {trade.seller_name || "Seller"}</span>
                          <span className="font-bold text-teal-400">{Number(trade.amount).toLocaleString()} ETB</span>
                        </div>
                        {/* Confirmation status badges */}
                        {!trade.is_closed && (trade.buyer_confirmed || trade.seller_confirmed) && (
                          <div className="flex gap-1.5 flex-wrap pt-0.5">
                            <span className={`text-[9px] rounded-full px-1.5 py-0.5 font-semibold ${trade.buyer_confirmed ? "bg-emerald-500/20 text-emerald-400" : "bg-slate-500/10 text-slate-500"}`}>
                              Buyer: {trade.buyer_confirmed ? "✓ Confirmed" : "Waiting…"}
                            </span>
                            <span className={`text-[9px] rounded-full px-1.5 py-0.5 font-semibold ${trade.seller_confirmed ? "bg-cyan-500/20 text-cyan-400" : "bg-slate-500/10 text-slate-500"}`}>
                              Seller: {trade.seller_confirmed ? "✓ Confirmed" : "Waiting…"}
                            </span>
                          </div>
                        )}
                        {trade.is_closed && (
                          <span className="mt-1 inline-flex items-center gap-1 text-[9px] rounded-full px-2 py-0.5 bg-slate-500/20 text-slate-400 font-semibold">
                            <Lock size={8} /> Closed
                          </span>
                        )}
                        {/* Finalize button when both confirmed but not closed */}
                        {trade.buyer_confirmed && trade.seller_confirmed && !trade.is_closed && (
                          <button
                            onClick={(e) => { e.stopPropagation(); handleCloseTrade(trade.id); }}
                            className="mt-1.5 w-full flex items-center justify-center gap-1 rounded-lg bg-amber-400 py-1 text-[10px] font-bold text-slate-950 hover:bg-amber-300 transition shadow-sm"
                          >
                            <CheckCircle2 size={11} /> Finalize &amp; Close Trade
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="py-12 text-center text-xs text-slate-500">
                  No escrow trade orders yet.
                </div>
              )}
            </div>

            {/* Chat & Mediation Actions (Right Column) */}
            <div className="lg:col-span-7 rounded-2xl border border-white/[0.08] bg-[#111722] shadow-md flex flex-col h-[38rem] max-h-[75vh] overflow-hidden">
              {activeEscrowTrade ? (
                <>
                  {/* Chat Header */}
                  <div className="shrink-0 border-b border-white/[0.08] bg-[#0c1017] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-t-2xl">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold text-amber-400 shrink-0">Trade #{activeEscrowTrade.id}</span>
                        <h3 className="text-sm font-bold text-white truncate">{activeEscrowTrade.channel_name}</h3>
                      </div>
                      <p className="text-[11px] text-slate-400 mt-0.5 truncate">
                        Amount: <strong className="text-amber-300">{Number(activeEscrowTrade.amount).toLocaleString()} ETB</strong> &bull; Buyer: {activeEscrowTrade.buyer_name} &bull; Seller: {activeEscrowTrade.seller_name}
                      </p>
                    </div>

                    {activeEscrowTrade.status === "processing" && !activeEscrowTrade.is_closed && (
                      <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                        {/* Prompt buyer instruction button */}
                        {!activeEscrowTrade.buyer_confirmed && (
                          <button
                            onClick={() => handleRequestBuyerConfirmation(activeEscrowTrade.id)}
                            className="flex items-center gap-1 rounded-lg bg-teal-500/20 border border-teal-500/40 px-2.5 py-1 text-[11px] font-bold text-teal-300 hover:bg-teal-500/30 transition"
                            title="Send official instruction asking buyer to verify and Mark as Complete"
                          >
                            <MessageSquare size={12} />
                            Prompt Buyer
                          </button>
                        )}

                        {/* Finalize & Close trade button when both confirmed */}
                        {activeEscrowTrade.buyer_confirmed && activeEscrowTrade.seller_confirmed && (
                          <button
                            onClick={() => handleCloseTrade(activeEscrowTrade.id)}
                            className="flex items-center gap-1 rounded-lg bg-amber-400 px-2.5 py-1 text-[11px] font-bold text-slate-950 hover:bg-amber-300 shadow-md transition"
                            title="Finalize trade, release funds, and close conversation"
                          >
                            <CheckCircle2 size={12} />
                            Finalize
                          </button>
                        )}

                        <button
                          onClick={() => handleEscrowAction(activeEscrowTrade.id, "approve")}
                          className="rounded-lg bg-emerald-500 px-2.5 py-1 text-[11px] font-bold text-slate-950 hover:bg-emerald-400 transition"
                        >
                          Release Funds
                        </button>
                        <button
                          onClick={() => handleEscrowAction(activeEscrowTrade.id, "cancel")}
                          className="rounded-lg bg-rose-500/20 border border-rose-500/40 px-2.5 py-1 text-[11px] font-bold text-rose-300 hover:bg-rose-500/30 transition"
                        >
                          Refund
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Messages Area */}
                  <div className="flex-1 space-y-3 overflow-y-auto p-4 [scrollbar-color:#334155_transparent] [scrollbar-width:thin]">
                    {loadingChat ? (
                      <div className="py-12 text-center text-xs text-slate-500">Loading conversation...</div>
                    ) : escrowChatMessages.length === 0 ? (
                      <div className="py-12 text-center text-xs text-slate-500">No messages in this trade yet.</div>
                    ) : (
                      escrowChatMessages.map((m) => {
                        const isAdminMsg = m.sender_role === "admin";
                        return (
                          <div key={m.id} className={`flex ${isAdminMsg ? "justify-center" : "justify-start"}`}>
                            <div className={`max-w-[85%] rounded-2xl p-3 text-xs leading-relaxed ${
                              isAdminMsg
                                ? "bg-amber-500/15 border border-amber-500/30 text-amber-200 text-center"
                                : "bg-[#18212f] text-slate-200 border border-white/[0.08]"
                            }`}>
                              <div className="flex items-center justify-between gap-3 mb-1">
                                <span className={`text-[10px] font-bold ${
                                  isAdminMsg ? "text-amber-400" : m.sender_role === "seller" ? "text-cyan-400" : "text-emerald-400"
                                }`}>
                                  {m.sender_name} ({m.sender_role.toUpperCase()})
                                </span>
                                <span className="text-[9px] opacity-70">
                                  {new Date(m.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                                </span>
                              </div>
                              {m.message_type === "image" && m.attachment_url ? (
                                <a href={formatUploadUrl(m.attachment_url)} target="_blank" rel="noopener noreferrer">
                                  <img
                                    src={formatUploadUrl(m.attachment_url)}
                                    alt="Shared image"
                                    className="max-w-full rounded-lg max-h-32 object-contain mt-1 border border-white/10 hover:border-amber-500/40 transition cursor-pointer"
                                  />
                                </a>
                              ) : m.message_type === "voice" && m.attachment_url ? (
                                <audio controls src={formatUploadUrl(m.attachment_url)} className="w-full h-8 rounded mt-1" />
                              ) : (
                                <p>{m.message}</p>
                              )}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>

                  {/* Message Input */}
                  <form onSubmit={handleSendAdminMessage} className="flex items-center gap-2 border-t border-white/[0.08] bg-[#0c1017] p-3 rounded-b-2xl">
                    <input
                      type="text"
                      value={escrowAdminInput}
                      onChange={(e) => setEscrowAdminInput(e.target.value)}
                      placeholder="Send administrative instructions to buyer and seller..."
                      className="flex-1 bg-transparent px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="grid size-9 place-items-center rounded-xl bg-amber-400 text-slate-950 shadow-md transition hover:bg-amber-300"
                    >
                      <Send size={15} />
                    </button>
                  </form>
                </>
              ) : (
                <div className="flex h-full flex-col items-center justify-center p-8 text-center text-slate-500">
                  <MessageSquare size={36} className="text-slate-600 mb-2 stroke-[1.5]" />
                  <p className="text-xs font-semibold text-slate-400">Select an escrow trade from the left</p>
                  <p className="text-[11px] text-slate-600 mt-0.5">You can read messages and instruct buyer &amp; seller before releasing funds.</p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB: DISPUTES & ADMIN NOTIFICATIONS (Feature 11) */}
      {activeTab === "disputes" && (
        <div className="space-y-6 animate-in fade-in duration-200">
          {adminNotifications.length > 0 && (
            <div className="rounded-2xl border border-amber-500/20 bg-[#111722] p-4 space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                  <Bell size={14} />
                  <span>Recent Admin Alerts</span>
                </h3>
                <Link href="/notifications" className="text-[11px] text-teal-400 hover:underline">
                  Open Notification Center
                </Link>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                {adminNotifications.slice(0, 4).map((n) => (
                  <div key={n.id} className="rounded-xl border border-white/[0.06] bg-[#0b0f17] p-2.5 text-[11px]">
                    <p className="font-semibold text-white">{n.title}</p>
                    <p className="text-slate-400 line-clamp-2">{n.message}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="rounded-2xl border border-white/[0.08] bg-[#111722] p-6 shadow-md space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-white">Escrow Dispute Management</h2>
                <p className="text-xs text-slate-400">
                  Review disputes, evidence, and internal notes. Financial settlement &amp; chat closure remain governed by Escrow Controls.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={disputeStatusFilter}
                  onChange={(e) => setDisputeStatusFilter(e.target.value)}
                  className="rounded-xl border border-white/10 bg-[#0b0f17] px-3 py-1.5 text-xs text-white focus:outline-none"
                >
                  <option value="all">All Statuses</option>
                  <option value="open">Open</option>
                  <option value="under_review">Under Review</option>
                  <option value="awaiting_information">Awaiting Info</option>
                  <option value="resolved">Resolved</option>
                  <option value="rejected">Rejected</option>
                </select>
                <input
                  type="text"
                  value={disputeSearch}
                  onChange={(e) => setDisputeSearch(e.target.value)}
                  placeholder="Search order, category..."
                  className="rounded-xl border border-white/10 bg-[#0b0f17] px-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="space-y-2.5">
              {disputesList
                .filter((d) => disputeStatusFilter === "all" || d.status === disputeStatusFilter)
                .filter((d) => {
                  const q = disputeSearch.trim().toLowerCase();
                  if (!q) return true;
                  return (
                    String(d.order_id).includes(q) ||
                    String(d.channel_name || "").toLowerCase().includes(q) ||
                    String(d.category || "").toLowerCase().includes(q) ||
                    String(d.description || "").toLowerCase().includes(q)
                  );
                })
                .map((d) => (
                  <div
                    key={d.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#0b0f17] p-4 hover:border-amber-400/30 transition"
                  >
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-xs font-bold text-rose-400">Dispute #{d.id}</span>
                        <span className="font-mono text-xs text-amber-300">Order #{d.order_id}</span>
                        <span className="text-xs font-bold text-white">{d.channel_name}</span>
                        <span className="rounded-full bg-white/5 border border-white/10 px-2 py-0.5 text-[10px] font-semibold uppercase text-slate-300">
                          {String(d.status).replace(/_/g, " ")}
                        </span>
                      </div>
                      <p className="text-xs text-slate-400 line-clamp-1">{d.description}</p>
                      <p className="text-[10px] text-slate-500">
                        Submitted by {d.submitted_role} &bull; Category: {d.category} &bull; Amount: {Number(d.amount).toLocaleString()} ETB
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => openDisputeDetail(d.id)}
                      className="rounded-xl bg-amber-400 px-3.5 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-300 transition shrink-0"
                    >
                      Review Case
                    </button>
                  </div>
                ))}
              {disputesList.length === 0 && (
                <p className="text-center text-xs text-slate-500 py-8">No disputes submitted yet.</p>
              )}
            </div>
          </div>

          {selectedDispute && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
              <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-white/10 bg-[#0c1017] p-6 space-y-5 shadow-2xl">
                <div className="flex items-start justify-between gap-3 border-b border-white/[0.08] pb-3">
                  <div>
                    <h3 className="text-base font-bold text-white">
                      Dispute #{selectedDispute.id} &bull; Order #{selectedDispute.order_id} ({selectedDispute.channel_name})
                    </h3>
                    <p className="text-xs text-slate-400">
                      Status: <strong className="text-amber-300">{String(selectedDispute.status).replace(/_/g, " ").toUpperCase()}</strong> &bull;{" "}
                      Buyer: {selectedDispute.buyer_name} ({selectedDispute.buyer_confirmed ? "Confirmed" : "Pending"}) &bull;{" "}
                      Seller: {selectedDispute.seller_name} ({selectedDispute.seller_confirmed ? "Confirmed" : "Pending"})
                    </p>
                  </div>
                  <button type="button" onClick={() => setSelectedDispute(null)} className="text-slate-400 hover:text-white">
                    <X size={18} />
                  </button>
                </div>

                <div className="rounded-xl border border-white/[0.06] bg-[#111722] p-3.5 text-xs space-y-1">
                  <p className="font-semibold text-slate-300">Category: {selectedDispute.category} (by {selectedDispute.submitted_role})</p>
                  <p className="text-slate-200 whitespace-pre-wrap">{selectedDispute.description}</p>
                </div>

                <div className="space-y-2">
                  <h4 className="text-xs font-bold text-slate-300">Evidence Files ({disputeEvidence.length})</h4>
                  {disputeEvidence.length > 0 ? (
                    <div className="space-y-1.5">
                      {disputeEvidence.map((ev: any) => (
                        <div key={ev.id} className="flex items-center justify-between rounded-lg border border-white/[0.06] bg-[#111722] px-3 py-2 text-xs">
                          <span className="text-slate-200 truncate">{ev.original_filename} ({ev.file_format}, {ev.uploader_role})</span>
                          <button
                            type="button"
                            onClick={() => handleDownloadEvidence(selectedDispute.id, ev.id, ev.original_filename)}
                            className="rounded-lg bg-teal-500/20 border border-teal-500/30 px-2.5 py-1 text-[11px] font-bold text-teal-300 hover:bg-teal-500/30"
                          >
                            Download
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-[11px] text-slate-500">No evidence files attached.</p>
                  )}
                </div>

                <div className="space-y-2">
                  <h4 className="text-xs font-bold text-slate-300">Audit History &amp; Internal Admin Notes</h4>
                  <div className="max-h-44 overflow-y-auto space-y-1.5 rounded-xl border border-white/[0.06] bg-[#111722] p-3">
                    {disputeHistory.map((h: any) => (
                      <div key={h.id} className={`rounded-lg px-2.5 py-1.5 text-[11px] ${h.is_internal ? "bg-amber-500/10 border border-amber-500/25 text-amber-200" : "bg-white/[0.03] text-slate-300"}`}>
                        <span className="font-bold uppercase text-[10px] mr-1.5">
                          [{h.actor_role}{h.is_internal ? " • INTERNAL NOTE" : ""}]
                        </span>
                        <span>{h.note}</span>
                      </div>
                    ))}
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={internalNoteInput}
                      onChange={(e) => setInternalNoteInput(e.target.value)}
                      placeholder="Add internal admin-only note..."
                      className="flex-1 rounded-xl border border-white/10 bg-[#111722] px-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={disputeActionLoading}
                      onClick={() => handleAddInternalNote(selectedDispute.id)}
                      className="rounded-xl border border-amber-500/30 bg-amber-500/15 px-3 py-1.5 text-xs font-bold text-amber-300 hover:bg-amber-500/25 disabled:opacity-50"
                    >
                      Save Internal Note
                    </button>
                  </div>
                </div>

                {["open", "under_review", "awaiting_information"].includes(selectedDispute.status) && (
                  <div className="rounded-xl border border-white/[0.08] bg-[#111722] p-4 space-y-3">
                    <h4 className="text-xs font-bold text-white">Update Status / Resolve Dispute</h4>
                    <div className="grid gap-2 sm:grid-cols-2">
                      <input
                        type="text"
                        value={statusNoteInput}
                        onChange={(e) => setStatusNoteInput(e.target.value)}
                        placeholder="Public note / resolution summary..."
                        className="rounded-xl border border-white/10 bg-[#0b0f17] px-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none"
                      />
                      <select
                        value={resolutionOutcomeInput}
                        onChange={(e) => setResolutionOutcomeInput(e.target.value)}
                        className="rounded-xl border border-white/10 bg-[#0b0f17] px-3 py-1.5 text-xs text-white focus:outline-none"
                      >
                        <option value="buyer_favor">Outcome: Buyer Favor</option>
                        <option value="seller_favor">Outcome: Seller Favor</option>
                        <option value="mutual_agreement">Outcome: Mutual Agreement</option>
                        <option value="dismissed">Outcome: Dismissed</option>
                      </select>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {selectedDispute.status === "open" && (
                        <button
                          type="button"
                          disabled={disputeActionLoading}
                          onClick={() => handleDisputeStatusChange(selectedDispute.id, "under_review")}
                          className="rounded-xl bg-sky-500/20 border border-sky-500/30 px-3 py-1.5 text-xs font-bold text-sky-300 hover:bg-sky-500/30 disabled:opacity-50"
                        >
                          Mark Under Review
                        </button>
                      )}
                      {selectedDispute.status !== "awaiting_information" && (
                        <button
                          type="button"
                          disabled={disputeActionLoading}
                          onClick={() => handleDisputeStatusChange(selectedDispute.id, "awaiting_information")}
                          className="rounded-xl bg-amber-500/20 border border-amber-500/30 px-3 py-1.5 text-xs font-bold text-amber-300 hover:bg-amber-500/30 disabled:opacity-50"
                        >
                          Request Info
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={disputeActionLoading}
                        onClick={() => handleDisputeStatusChange(selectedDispute.id, "resolved")}
                        className="rounded-xl bg-emerald-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                      >
                        Resolve Dispute
                      </button>
                      <button
                        type="button"
                        disabled={disputeActionLoading}
                        onClick={() => handleDisputeStatusChange(selectedDispute.id, "rejected")}
                        className="rounded-xl bg-rose-500/20 border border-rose-500/30 px-3 py-1.5 text-xs font-bold text-rose-300 hover:bg-rose-500/30 disabled:opacity-50"
                      >
                        Reject Dispute
                      </button>
                    </div>
                    <p className="text-[10px] text-slate-400">
                      Note: Resolving a dispute documents the decision only. Use the Inbox &amp; Escrow tab to release/refund funds or close chat after both confirmations.
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: USERS MANAGEMENT */}
      {activeTab === "users" && (
        <div className="rounded-2xl border border-white/[0.08] bg-[#111722] p-6 shadow-md space-y-5 animate-in fade-in duration-200">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-bold text-white">Registered Users Directory</h2>
              <p className="text-xs text-slate-400">Live MySQL users, balances, and role assignments</p>
            </div>
            <div className="relative flex items-center rounded-xl border border-white/[0.08] bg-[#0b0f17] px-3 py-1.5">
              <Search size={14} className="text-slate-500 mr-2" />
              <input
                type="text"
                placeholder="Search user..."
                value={searchUser}
                onChange={(e) => setSearchUser(e.target.value)}
                className="bg-transparent text-xs text-white outline-none placeholder:text-slate-600 w-48"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#0b0f17] text-slate-400 uppercase tracking-wider text-[10px]">
                <tr>
                  <th className="py-3 px-4">User</th>
                  <th className="py-3 px-4">Contact</th>
                  <th className="py-3 px-4">Balance</th>
                  <th className="py-3 px-4">Role</th>
                  <th className="py-3 px-4">Joined</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.04]">
                {usersList
                  .filter((u) => !searchUser || u.email.toLowerCase().includes(searchUser.toLowerCase()) || u.first_name.toLowerCase().includes(searchUser.toLowerCase()))
                  .map((u) => (
                    <tr key={u.id} className="hover:bg-white/[0.02]">
                      <td className="py-3.5 px-4">
                        <div className="font-bold text-white">{u.first_name} {u.last_name}</div>
                        <div className="text-[10px] text-slate-400">{u.email}</div>
                      </td>
                      <td className="py-3.5 px-4 font-mono text-slate-300">{u.phone || "—"}</td>
                      <td className="py-3.5 px-4 font-bold text-amber-300">{Number(u.balance).toLocaleString()} ETB</td>
                      <td className="py-3.5 px-4">
                        <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                          u.role === "admin"
                            ? "bg-amber-500/20 text-amber-300 border border-amber-500/40"
                            : "bg-blue-500/10 text-blue-300 border border-blue-500/20"
                        }`}>
                          {u.role}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-slate-400 text-[11px]">{new Date(u.created_at).toLocaleDateString()}</td>
                      <td className="py-3.5 px-4 text-right space-x-2">
                        <button
                          onClick={() => handleAdjustBalance(u)}
                          className="rounded-lg bg-teal-500/20 border border-teal-500/30 px-2.5 py-1 text-[11px] font-semibold text-teal-300 hover:bg-teal-500/30 transition"
                        >
                          Set Balance
                        </button>
                        <button
                          onClick={() => handleToggleUserRole(u)}
                          className="rounded-lg bg-white/[0.05] border border-white/10 px-2.5 py-1 text-[11px] font-semibold text-slate-300 hover:text-white hover:bg-white/10 transition"
                        >
                          {u.role === "admin" ? "Demote to User" : "Make Admin"}
                        </button>
                        <button
                          onClick={() => handleDeleteUser(u)}
                          disabled={u.id === user?.id || u.role === "admin"}
                          title={
                            u.id === user?.id
                              ? "Cannot delete your own account"
                              : u.role === "admin"
                              ? "Demote admin role before deleting"
                              : "Delete user"
                          }
                          className="inline-flex items-center gap-1 rounded-lg bg-rose-500/15 border border-rose-500/30 px-2.5 py-1 text-[11px] font-semibold text-rose-300 hover:bg-rose-500/25 transition disabled:opacity-35 disabled:cursor-not-allowed"
                        >
                          <Trash2 size={12} />
                          <span>Delete</span>
                        </button>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 5: CHANNELS & DIGITAL PRODUCTS MANAGEMENT */}
      {activeTab === "channels" && (
        <div className="rounded-2xl border border-white/[0.08] bg-[#111722] p-6 shadow-md space-y-5 animate-in fade-in duration-200">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-bold text-white">Marketplace Catalog (Channels &amp; Digital Products)</h2>
              <p className="text-xs text-slate-400">View, filter, and moderate listings across all marketplace categories</p>
            </div>
            <button
              onClick={() => setNewChannelModal(true)}
              className="flex items-center gap-1.5 rounded-xl bg-teal-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-teal-400 transition"
            >
              <Plus size={15} />
              <span>Publish Channel</span>
            </button>
          </div>

          {/* Filters Bar */}
          <div className="flex items-center gap-3 flex-wrap">
            <div className="flex items-center gap-1.5 bg-[#0b0f17] border border-white/[0.08] p-1 rounded-xl text-xs">
              <span className="text-slate-400 text-[11px] px-2 font-medium">Category:</span>
              <button
                type="button"
                onClick={() => setChannelCategoryFilter("all")}
                className={`px-3 py-1 rounded-lg font-bold transition ${
                  channelCategoryFilter === "all" ? "bg-amber-400 text-slate-950" : "text-slate-400 hover:text-white"
                }`}
              >
                All
              </button>
              <button
                type="button"
                onClick={() => setChannelCategoryFilter("social-media")}
                className={`px-3 py-1 rounded-lg font-bold transition ${
                  channelCategoryFilter === "social-media" ? "bg-cyan-500 text-slate-950" : "text-slate-400 hover:text-white"
                }`}
              >
                Social Media
              </button>
              <button
                type="button"
                onClick={() => setChannelCategoryFilter("ebooks-digital")}
                className={`px-3 py-1 rounded-lg font-bold transition ${
                  channelCategoryFilter === "ebooks-digital" ? "bg-purple-500 text-white" : "text-slate-400 hover:text-white"
                }`}
              >
                Digital Products
              </button>
            </div>

            <div className="flex items-center gap-1.5 bg-[#0b0f17] border border-white/[0.08] p-1 rounded-xl text-xs">
              <span className="text-slate-400 text-[11px] px-2 font-medium">Status:</span>
              {(["all", "active", "pending", "rejected", "sold"] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setChannelStatusFilter(st)}
                  className={`px-2.5 py-1 rounded-lg font-bold uppercase text-[10px] transition ${
                    channelStatusFilter === st
                      ? st === "active"
                        ? "bg-emerald-500 text-slate-950"
                        : st === "pending"
                        ? "bg-amber-400 text-slate-950"
                        : st === "rejected"
                        ? "bg-rose-500 text-white"
                        : st === "sold"
                        ? "bg-blue-500 text-white"
                        : "bg-white/20 text-white"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#0b0f17] text-slate-400 uppercase tracking-wider text-[10px]">
                <tr>
                  <th className="py-3 px-4">Title / Name</th>
                  <th className="py-3 px-4">Category &amp; Platform</th>
                  <th className="py-3 px-4">Specifications</th>
                  <th className="py-3 px-4">Price</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.04]">
                {channelsList
                  .filter((ch) => {
                    if (channelCategoryFilter === "social-media" && ch.listing_type === "ebooks-digital") return false;
                    if (channelCategoryFilter === "ebooks-digital" && ch.listing_type !== "ebooks-digital") return false;
                    if (channelStatusFilter !== "all" && ch.status !== channelStatusFilter) return false;
                    return true;
                  })
                  .map((ch) => {
                    const isDigital = ch.listing_type === "ebooks-digital";
                    return (
                      <tr key={ch.id} className="hover:bg-white/[0.02]">
                        <td className="py-3.5 px-4 font-bold text-white">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span>{ch.name}</span>
                            {isDigital && (
                              <span className="rounded bg-amber-500/10 border border-amber-500/30 px-1.5 py-0.2 text-[9px] font-bold text-amber-300">
                                Digital
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-slate-500 font-normal">
                            Seller: {ch.seller_username || `ID #${ch.seller_id || "—"}`}
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          {isDigital ? (
                            <span className="text-purple-300 font-semibold">{ch.subcategory || "Digital Product"}</span>
                          ) : (
                            <span className="text-cyan-400 font-semibold">{ch.platform}</span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-slate-300">
                          {isDigital ? (
                            <div className="space-y-0.5">
                              <span className="rounded bg-cyan-500/10 border border-cyan-500/20 px-1.5 py-0.2 text-[10px] font-bold text-cyan-300 uppercase">
                                {ch.file_format || "FILE"}
                              </span>
                              {ch.page_count && Number(ch.page_count) > 0 ? (
                                <span className="text-slate-400 text-[10px] ml-1.5">{ch.page_count} pages</span>
                              ) : null}
                            </div>
                          ) : (
                            <span>{ch.subscribers} followers</span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 font-bold text-amber-300">{Number(ch.price).toLocaleString()} ETB</td>
                        <td className="py-3.5 px-4">
                          <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                            ch.status === "active"
                              ? "bg-emerald-500/20 text-emerald-300"
                              : ch.status === "sold"
                              ? "bg-blue-500/20 text-blue-300"
                              : ch.status === "pending"
                              ? "bg-amber-500/20 text-amber-300"
                              : "bg-rose-500/20 text-rose-300"
                          }`}>
                            {ch.status}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-right space-x-1.5">
                          {ch.status !== "active" && (
                            <button
                              onClick={() => handleApproveListing(ch)}
                              className="rounded-lg bg-emerald-500/20 px-2 py-1 text-[11px] font-bold text-emerald-300 hover:bg-emerald-500/30"
                            >
                              Approve
                            </button>
                          )}
                          {ch.status !== "rejected" && (
                            <button
                              onClick={() => {
                                setRejectingListing(ch);
                                setRejectionReasonInput(
                                  isDigital
                                    ? "Product description or digital material details could not be verified."
                                    : "Channel statistics or followers could not be verified from the provided screenshot."
                                );
                              }}
                              className="rounded-lg bg-rose-500/20 px-2 py-1 text-[11px] font-bold text-rose-300 hover:bg-rose-500/30"
                            >
                              Reject
                            </button>
                          )}
                          <button
                            onClick={() => handleDeleteChannel(ch.id)}
                            className="rounded-lg bg-rose-500/10 p-1 text-rose-400 hover:bg-rose-500/20"
                            title="Delete listing"
                          >
                            <Trash2 size={13} />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 6: TRANSACTIONS AUDIT */}
      {activeTab === "transactions" && (
        <div className="rounded-2xl border border-white/[0.08] bg-[#111722] p-6 shadow-md space-y-5 animate-in fade-in duration-200">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-white">Financial Transactions &amp; Escrow Audit</h2>
              <p className="text-xs text-slate-400">Complete log of deposits and withdrawals</p>
            </div>
            <span className="text-xs font-semibold text-slate-400">{txList.length} total</span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#0b0f17] text-slate-400 uppercase tracking-wider text-[10px]">
                <tr>
                  <th className="py-3 px-4">Ref Code</th>
                  <th className="py-3 px-4">User</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4">Method</th>
                  <th className="py-3 px-4">Amount</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.04]">
                {txList.map((tx) => (
                  <tr key={tx.id} className="hover:bg-white/[0.02]">
                    <td className="py-3.5 px-4 font-mono font-bold text-amber-400">{tx.reference_code || `#${tx.id}`}</td>
                    <td className="py-3.5 px-4">
                      <p className="font-semibold text-white">{tx.user_name || "User"}</p>
                      <p className="text-[10px] text-slate-400">{tx.user_email}</p>
                    </td>
                    <td className="py-3.5 px-4 uppercase font-bold text-[11px] text-slate-300">{tx.type}</td>
                    <td className="py-3.5 px-4 font-semibold text-slate-300">{tx.payment_method}</td>
                    <td className={`py-3.5 px-4 font-bold text-sm ${
                      tx.type === "deposit" ? "text-emerald-400" : "text-amber-300"
                    }`}>
                      {tx.type === "deposit" ? "+" : "-"}{Number(tx.amount).toLocaleString()} ETB
                    </td>
                    <td className="py-3.5 px-4">
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                        tx.status === "approved" || tx.status === "completed"
                          ? "bg-emerald-500/20 text-emerald-300"
                          : tx.status === "pending"
                          ? "bg-amber-500/20 text-amber-300"
                          : "bg-rose-500/20 text-rose-300"
                      }`}>
                        {tx.status}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-right space-x-1.5">
                      {tx.status === "pending" ? (
                        <>
                          <button
                            onClick={() => handleTransactionAction(tx.id, "approved")}
                            className="rounded-lg bg-emerald-500 px-2.5 py-1 text-xs font-bold text-slate-950 hover:bg-emerald-400"
                          >
                            Approve
                          </button>
                          <button
                            onClick={() => handleTransactionAction(tx.id, "rejected")}
                            className="rounded-lg bg-rose-500/20 border border-rose-500/40 px-2.5 py-1 text-xs font-bold text-rose-300 hover:bg-rose-500/30"
                          >
                            Reject
                          </button>
                        </>
                      ) : (
                        <span className="text-slate-500 text-[11px]">Processed</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 7: HELP CENTER MANAGEMENT (Phase 3) */}
      {activeTab === "help" && <AdminHelpCenterPanel />}

      {/* TAB 8: HULU MARKET ACADEMY ADMINISTRATION */}
      {activeTab === "academy" && <AdminAcademyDashboardView />}

      {/* Modal: Publish Channel */}
      {newChannelModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#111722] p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
              <h3 className="text-base font-bold text-white">Publish New Channel Listing</h3>
              <button onClick={() => setNewChannelModal(false)} className="text-slate-400 hover:text-white">
                <X size={18} />
              </button>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  const res = await fetchBackend("admin/channels", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify(newChannelForm),
                  });
                  const data = await res.json();
                  if (data.success) {
                    setFeedback({ type: "success", text: "Channel listing published!" });
                    showToast("success", "Channel listing published!");
                    setNewChannelModal(false);
                    loadAdminData(chartTimeframe);
                  } else {
                    showToast("error", data.error || "Failed to create channel");
                  }
                } catch {
                  showToast("error", "Error creating channel");
                }
              }}
              className="space-y-3 text-xs"
            >
              <div>
                <label className="text-slate-400">Channel / Account Name *</label>
                <input
                  type="text"
                  required
                  value={newChannelForm.name}
                  onChange={(e) => setNewChannelForm({ ...newChannelForm, name: e.target.value })}
                  placeholder="@channelname"
                  className="mt-1 w-full rounded-xl border border-white/[0.08] bg-[#0c1017] px-3 py-2 text-white outline-none focus:border-teal-400"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-slate-400">Platform</label>
                  <select
                    value={newChannelForm.platform}
                    onChange={(e) => setNewChannelForm({ ...newChannelForm, platform: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-white/[0.08] bg-[#0c1017] px-3 py-2 text-white outline-none focus:border-teal-400 [&>option]:bg-[#111722]"
                  >
                    <option value="YouTube">YouTube</option>
                    <option value="Telegram">Telegram</option>
                    <option value="TikTok">TikTok</option>
                    <option value="Instagram">Instagram</option>
                    <option value="Facebook">Facebook</option>
                  </select>
                </div>

                <div>
                  <label className="text-slate-400">Price (ETB) *</label>
                  <input
                    type="number"
                    required
                    value={newChannelForm.price}
                    onChange={(e) => setNewChannelForm({ ...newChannelForm, price: e.target.value })}
                    placeholder="5000"
                    className="mt-1 w-full rounded-xl border border-white/[0.08] bg-[#0c1017] px-3 py-2 text-white outline-none focus:border-teal-400"
                  />
                </div>
              </div>

              <div>
                <label className="text-slate-400">Subscribers / Followers</label>
                <input
                  type="text"
                  value={newChannelForm.subscribers}
                  onChange={(e) => setNewChannelForm({ ...newChannelForm, subscribers: e.target.value })}
                  placeholder="25K"
                  className="mt-1 w-full rounded-xl border border-white/[0.08] bg-[#0c1017] px-3 py-2 text-white outline-none focus:border-teal-400"
                />
              </div>

              <div>
                <label className="text-slate-400">Direct Link URL</label>
                <input
                  type="url"
                  value={newChannelForm.link_url}
                  onChange={(e) => setNewChannelForm({ ...newChannelForm, link_url: e.target.value })}
                  placeholder="https://t.me/..."
                  className="mt-1 w-full rounded-xl border border-white/[0.08] bg-[#0c1017] px-3 py-2 text-white outline-none focus:border-teal-400"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setNewChannelModal(false)}
                  className="rounded-xl border border-white/10 px-4 py-2 text-slate-300 hover:bg-white/5"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-teal-500 px-5 py-2 font-bold text-slate-950 hover:bg-teal-400"
                >
                  Publish Listing
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Modal: Rejection Reason Dialog */}
      {rejectingListing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm animate-in fade-in">
          <div className="w-full max-w-lg rounded-2xl border border-rose-500/40 bg-[#111722] p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
              <div className="flex items-center gap-2 text-rose-400">
                <AlertCircle size={20} />
                <h3 className="text-base font-bold text-white">
                  Reject {rejectingListing.listing_type === "ebooks-digital" ? "Digital Product" : "Channel"} Listing
                </h3>
              </div>
              <button
                onClick={() => {
                  setRejectingListing(null);
                  setRejectionReasonInput("");
                }}
                className="text-slate-400 hover:text-white"
              >
                <X size={18} />
              </button>
            </div>

            <div className="text-xs text-slate-300 space-y-1">
              <p>
                Listing: <strong className="text-white font-mono">#{rejectingListing.id} - "{rejectingListing.name}"</strong>
              </p>
              <p className="text-[11px] text-slate-400">
                Provide a clear, actionable reason. This reason will be delivered directly to the seller so they can correct and resubmit their listing.
              </p>
            </div>

            <form onSubmit={handleConfirmReject} className="space-y-4 text-xs">
              <div className="space-y-1.5">
                <label className="font-semibold text-slate-200">Rejection Reason *</label>
                <textarea
                  required
                  rows={4}
                  maxLength={1000}
                  value={rejectionReasonInput}
                  onChange={(e) => setRejectionReasonInput(e.target.value)}
                  placeholder="Explain why this listing is being returned for revision..."
                  className="w-full rounded-xl border border-white/[0.08] bg-[#0c1017] p-3 text-xs text-white placeholder-slate-500 focus:border-rose-400 focus:outline-none"
                />
                <span className="text-[10px] text-slate-500">{rejectionReasonInput.length}/1000 characters</span>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setRejectingListing(null);
                    setRejectionReasonInput("");
                  }}
                  className="rounded-xl border border-white/10 px-4 py-2 text-xs font-semibold text-slate-400 hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isRejecting || rejectionReasonInput.trim().length < 3}
                  className="rounded-xl bg-rose-600 px-5 py-2 text-xs font-bold text-white hover:bg-rose-500 disabled:opacity-40 transition"
                >
                  {isRejecting ? "Rejecting..." : "Confirm & Send Rejection"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {adjustBalanceTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-2xl border border-white/10 bg-[#111722] p-6 shadow-2xl space-y-4">
            <h3 className="text-base font-bold text-white">
              Adjust Balance — {adjustBalanceTarget.first_name}
            </h3>
            <p className="text-xs text-slate-400">
              Enter the new wallet balance (ETB) for {adjustBalanceTarget.email}.
            </p>
            <form onSubmit={submitAdjustBalance} className="space-y-4">
              <input
                type="number"
                min="0"
                step="0.01"
                required
                value={adjustBalanceInput}
                onChange={(e) => setAdjustBalanceInput(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-[#0c1017] px-3.5 py-2.5 text-sm text-white outline-none focus:border-teal-400"
              />
              <div className="flex justify-end gap-2.5">
                <button
                  type="button"
                  disabled={adjustBalanceLoading}
                  onClick={() => setAdjustBalanceTarget(null)}
                  className="rounded-xl border border-white/10 px-4 py-2 text-xs font-semibold text-slate-300 hover:bg-white/5 disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={adjustBalanceLoading}
                  className="rounded-xl bg-teal-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-teal-400 disabled:opacity-50"
                >
                  {adjustBalanceLoading ? "Saving..." : "Update Balance"}
                </button>
              </div>
            </form>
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
