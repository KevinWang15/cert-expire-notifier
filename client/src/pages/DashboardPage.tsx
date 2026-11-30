/* eslint-disable react-hooks/set-state-in-effect */
import {
  useState,
  useEffect,
  useCallback,
  useMemo,
  useRef,
  type ChangeEvent,
  type FormEvent,
} from "react";
import { useDocumentTitle } from "@/hooks/useDocumentTitle";
import { useAuth } from "@/contexts/AuthContext";
import { api } from "@/lib/api";
import { formatDate, formatTimeAgo, getExpiryColor } from "@/lib/utils";
import { getDomain as getRegistrableDomain } from "tldts";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Bell,
  Check,
  CheckCircle2,
  ChevronDown,
  Download,
  Edit3,
  Globe,
  Loader2,
  LogOut,
  MoreHorizontal,
  Plus,
  RefreshCw,
  Search,
  Send,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import ReactMarkdown from "react-markdown";
import { NotificationsModal } from "@/components/NotificationsModal";
import { IpCertificatesBadge } from "@/components/IpCertificatesBadge";
import { Logo } from "@/components/Logo";
import { Menu } from "@/components/Menu";
import { Modal } from "@/components/Modal";
import type { IpCertificateResult } from "@shared/types/certificates";
import type { WebhookConfig } from "@shared/types/notifications";

interface Domain {
  id: number;
  domain: string;
  notes: string | null;
  lastCheckedAt: string | null;
  certExpiresAt: string | null;
  certIssuer: string | null;
  certIp: string | null;
  certError: string | null;
  lastIpResults: IpCertificateResult[] | null;
  createdAt: string;
}

type SortBy =
  | "domain"
  | "baseDomain"
  | "expiry"
  | "daysLeft"
  | "lastChecked"
  | "issuer"
  | "status"
  | "created"
  | "notesLength";
type SortDirection = "asc" | "desc";
type StatusFilter = "all" | "healthy" | "warning" | "critical" | "expired" | "unknown" | "error";
type ExpiryFilter = "all" | "expired" | "today" | "7" | "30" | "90" | "valid" | "unknown";
type CheckedFilter = "all" | "checked" | "unchecked" | "24h" | "7d" | "stale";
type NotesFilter = "all" | "with" | "without";
type DomainTypeFilter = "all" | "root" | "subdomain";
type GroupMode = "none" | "base";

type DomainStatus = "healthy" | "warning" | "critical" | "expired" | "unknown" | "error";

interface DomainGroup {
  key: string;
  rootDomain: Domain | null;
  childDomains: Domain[];
  allDomains: Domain[];
}

interface StatusMeta {
  key: DomainStatus;
  label: string;
  tone: string;
  dot: string;
  priority: number;
}

interface ConfigExportPayload {
  version: number;
  app: string;
  exportedAt: string;
  user: {
    email: string;
    name: string | null;
    notificationThresholdDays: number | null;
  };
  domains: Array<{
    domain: string;
    notes: string | null;
  }>;
  notifications?: { emailEnabled: boolean; webhooks: WebhookConfig[] };
}

type EmailStatus = "PENDING" | "SENT" | "FAILED" | "SKIPPED";
type EmailPurpose = "CERT_ALERT" | "TEST_EMAIL" | "VERIFY_EMAIL" | "PASSWORD_RESET";

interface EmailHistoryItem {
  id: number;
  requestedAt: string;
  sentAt: string | null;
  status: EmailStatus;
  purpose: EmailPurpose;
  toEmail: string;
  subject: string;
  domains: string | null;
  preview: string | null;
  error: string | null;
  updatedAt: string;
}

interface EmailHistorySummary {
  total: number;
  pending: number;
  sent: number;
  failed: number;
  skipped: number;
}

interface NotificationSettings {
  adminDefaultThresholdDays: number;
  userThresholdDays: number | null;
  effectiveThresholdDays: number;
  minThresholdDays: number;
  maxThresholdDays: number;
  cronExpression: string;
}

interface UpcomingEmailDomain {
  domain: string;
  certExpiresAt: string;
  daysUntilExpiry: number;
}

interface UpcomingFailedEmailDomain {
  domain: string;
  error: string;
}

interface UpcomingEmailPlan {
  toEmail: string;
  subject: string;
  plannedFor: string;
  thresholdDays: number;
  domains: UpcomingEmailDomain[];
  failedDomains: UpcomingFailedEmailDomain[];
  preview: string;
  html: string;
  sentToday: boolean;
}

interface UpcomingEmailResponse {
  settings: NotificationSettings;
  nextRunAt: string | null;
  emails: UpcomingEmailPlan[];
  note: string | null;
}

const emailPurposeLabels: Record<EmailPurpose, string> = {
  CERT_ALERT: "Certificate alert",
  TEST_EMAIL: "Test email",
  VERIFY_EMAIL: "Verification",
  PASSWORD_RESET: "Password reset",
};

const emailStatusLabels: Record<EmailStatus, string> = {
  PENDING: "Delivery pending",
  SENT: "Sent",
  FAILED: "Failed",
  SKIPPED: "Skipped",
};

const emailStatusTones: Record<EmailStatus, string> = {
  PENDING: "border-amber-200 bg-amber-50 text-amber-700",
  SENT: "border-emerald-200 bg-emerald-50 text-emerald-700",
  FAILED: "border-rose-200 bg-rose-50 text-rose-700",
  SKIPPED: "border-zinc-200 bg-zinc-50 text-zinc-600",
};

const MS_PER_DAY = 1000 * 60 * 60 * 24;

const statusOrder: Record<DomainStatus, number> = {
  error: 0,
  expired: 1,
  critical: 2,
  warning: 3,
  unknown: 4,
  healthy: 5,
};

const sortLabels: Record<SortBy, string> = {
  domain: "Domain",
  baseDomain: "Base domain",
  expiry: "Expiry date",
  daysLeft: "Days left",
  lastChecked: "Last checked",
  issuer: "Issuer",
  status: "Status",
  created: "Date added",
  notesLength: "Notes length",
};

function getErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

function getExpiryTimestamp(domain: Domain): number | null {
  return domain.certExpiresAt ? new Date(domain.certExpiresAt).getTime() : null;
}

function getLastCheckedTimestamp(domain: Domain): number | null {
  return domain.lastCheckedAt ? new Date(domain.lastCheckedAt).getTime() : null;
}

function getDaysUntilExpiry(domain: Domain): number | null {
  const expiry = getExpiryTimestamp(domain);
  if (expiry === null) {
    return null;
  }
  return Math.ceil((expiry - Date.now()) / MS_PER_DAY);
}

function getAgeInDays(date: string | null): number | null {
  if (!date) {
    return null;
  }
  return Math.floor((Date.now() - new Date(date).getTime()) / MS_PER_DAY);
}

function getDomainHost(domain: string): string {
  const colonIndex = domain.indexOf(":");
  if (colonIndex === -1) {
    return domain;
  }

  const host = domain.slice(0, colonIndex);
  const port = domain.slice(colonIndex + 1).split(":", 1)[0];
  return host && /^\d+$/.test(port) ? host : domain;
}

function getBaseDomain(domain: string): string {
  const host = getDomainHost(domain);
  return getRegistrableDomain(host) || host;
}

function isRootDomain(domain: Domain): boolean {
  return getDomainHost(domain.domain) === getBaseDomain(domain.domain);
}

function pluralize(count: number, singular: string, plural = singular + "s"): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

function formatDay(date: string): string {
  return new Date(date).toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function stripMarkdown(value: string): string {
  return value
    .replace(/[`*_~>#-]/g, " ")
    .replace(/\[(.*?)\]\(.*?\)/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

function getStatusMeta(domain: Domain): StatusMeta {
  const daysLeft = getDaysUntilExpiry(domain);

  if (domain.certError) {
    return {
      key: "error",
      label: "Check failed",
      tone: "bg-rose-50 text-rose-700 ring-rose-600/20",
      dot: "bg-rose-500",
      priority: statusOrder.error,
    };
  }

  if (daysLeft === null) {
    return {
      key: "unknown",
      label: "Unknown",
      tone: "bg-zinc-50 text-zinc-600 ring-zinc-500/20",
      dot: "bg-zinc-400",
      priority: statusOrder.unknown,
    };
  }

  if (daysLeft < 0) {
    return {
      key: "expired",
      label: "Expired",
      tone: "bg-red-50 text-red-700 ring-red-600/20",
      dot: "bg-red-500",
      priority: statusOrder.expired,
    };
  }

  if (daysLeft <= 7) {
    return {
      key: "critical",
      label: "Critical",
      tone: "bg-orange-50 text-orange-700 ring-orange-600/20",
      dot: "bg-orange-500",
      priority: statusOrder.critical,
    };
  }

  if (daysLeft <= 30) {
    return {
      key: "warning",
      label: "Expiring soon",
      tone: "bg-amber-50 text-amber-800 ring-amber-600/25",
      dot: "bg-amber-500",
      priority: statusOrder.warning,
    };
  }

  return {
    key: "healthy",
    label: "Healthy",
    tone: "bg-emerald-50 text-emerald-700 ring-emerald-600/20",
    dot: "bg-emerald-500",
    priority: statusOrder.healthy,
  };
}

function statusMatches(domain: Domain, statusFilter: StatusFilter): boolean {
  return statusFilter === "all" || getStatusMeta(domain).key === statusFilter;
}

function expiryMatches(domain: Domain, expiryFilter: ExpiryFilter): boolean {
  const daysLeft = getDaysUntilExpiry(domain);

  switch (expiryFilter) {
    case "expired":
      return daysLeft !== null && daysLeft < 0;
    case "today":
      return daysLeft === 0;
    case "7":
      return daysLeft !== null && daysLeft >= 0 && daysLeft <= 7;
    case "30":
      return daysLeft !== null && daysLeft >= 0 && daysLeft <= 30;
    case "90":
      return daysLeft !== null && daysLeft >= 0 && daysLeft <= 90;
    case "valid":
      return daysLeft !== null && daysLeft > 30;
    case "unknown":
      return daysLeft === null;
    default:
      return true;
  }
}

function checkedMatches(domain: Domain, checkedFilter: CheckedFilter): boolean {
  const age = getAgeInDays(domain.lastCheckedAt);

  switch (checkedFilter) {
    case "checked":
      return domain.lastCheckedAt !== null;
    case "unchecked":
      return domain.lastCheckedAt === null;
    case "24h":
      return age !== null && age <= 1;
    case "7d":
      return age !== null && age <= 7;
    case "stale":
      return age === null || age > 7;
    default:
      return true;
  }
}

function compareNullableNumbers(
  a: number | null,
  b: number | null,
  direction: SortDirection,
): number {
  if (a === null && b === null) {
    return 0;
  }
  if (a === null) {
    return 1;
  }
  if (b === null) {
    return -1;
  }
  return direction === "asc" ? a - b : b - a;
}

function compareStrings(a: string, b: string, direction: SortDirection): number {
  const result = a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
  return direction === "asc" ? result : -result;
}

function compareDomains(
  a: Domain,
  b: Domain,
  sortBy: SortBy,
  sortDirection: SortDirection,
): number {
  let result = 0;

  if (sortBy === "domain") {
    result = compareStrings(a.domain, b.domain, sortDirection);
  } else if (sortBy === "baseDomain") {
    result = compareStrings(getBaseDomain(a.domain), getBaseDomain(b.domain), sortDirection);
  } else if (sortBy === "expiry" || sortBy === "daysLeft") {
    result = compareNullableNumbers(getExpiryTimestamp(a), getExpiryTimestamp(b), sortDirection);
  } else if (sortBy === "lastChecked") {
    result = compareNullableNumbers(
      getLastCheckedTimestamp(a),
      getLastCheckedTimestamp(b),
      sortDirection,
    );
  } else if (sortBy === "issuer") {
    result = compareStrings(a.certIssuer || "", b.certIssuer || "", sortDirection);
  } else if (sortBy === "status") {
    result = compareNullableNumbers(
      getStatusMeta(a).priority,
      getStatusMeta(b).priority,
      sortDirection,
    );
  } else if (sortBy === "notesLength") {
    result = compareNullableNumbers(a.notes?.length ?? 0, b.notes?.length ?? 0, sortDirection);
  } else {
    result = compareNullableNumbers(
      new Date(a.createdAt).getTime(),
      new Date(b.createdAt).getTime(),
      sortDirection,
    );
  }

  return result !== 0 ? result : compareStrings(a.domain, b.domain, "asc");
}

function compareGroups(
  a: DomainGroup,
  b: DomainGroup,
  sortBy: SortBy,
  sortDirection: SortDirection,
): number {
  if (sortBy === "domain" || sortBy === "baseDomain") {
    return compareStrings(a.key, b.key, sortDirection);
  }

  if (sortBy === "status") {
    const aPriority = Math.min(...a.allDomains.map((domain) => getStatusMeta(domain).priority));
    const bPriority = Math.min(...b.allDomains.map((domain) => getStatusMeta(domain).priority));
    const result = compareNullableNumbers(aPriority, bPriority, sortDirection);
    return result !== 0 ? result : compareStrings(a.key, b.key, "asc");
  }

  if (sortBy === "lastChecked") {
    const aChecked = Math.max(
      ...a.allDomains.map((domain) => getLastCheckedTimestamp(domain) ?? Number.NEGATIVE_INFINITY),
    );
    const bChecked = Math.max(
      ...b.allDomains.map((domain) => getLastCheckedTimestamp(domain) ?? Number.NEGATIVE_INFINITY),
    );
    const result = compareNullableNumbers(
      aChecked === Number.NEGATIVE_INFINITY ? null : aChecked,
      bChecked === Number.NEGATIVE_INFINITY ? null : bChecked,
      sortDirection,
    );
    return result !== 0 ? result : compareStrings(a.key, b.key, "asc");
  }

  if (sortBy === "issuer") {
    const aIssuer = a.allDomains.find((domain) => domain.certIssuer)?.certIssuer || "";
    const bIssuer = b.allDomains.find((domain) => domain.certIssuer)?.certIssuer || "";
    const result = compareStrings(aIssuer, bIssuer, sortDirection);
    return result !== 0 ? result : compareStrings(a.key, b.key, "asc");
  }

  if (sortBy === "notesLength") {
    const aNotes = a.allDomains.reduce((total, domain) => total + (domain.notes?.length ?? 0), 0);
    const bNotes = b.allDomains.reduce((total, domain) => total + (domain.notes?.length ?? 0), 0);
    const result = compareNullableNumbers(aNotes, bNotes, sortDirection);
    return result !== 0 ? result : compareStrings(a.key, b.key, "asc");
  }

  if (sortBy === "created") {
    const aCreated = Math.min(
      ...a.allDomains.map((domain) => new Date(domain.createdAt).getTime()),
    );
    const bCreated = Math.min(
      ...b.allDomains.map((domain) => new Date(domain.createdAt).getTime()),
    );
    const result = compareNullableNumbers(aCreated, bCreated, sortDirection);
    return result !== 0 ? result : compareStrings(a.key, b.key, "asc");
  }

  const aExpiry = a.allDomains
    .map((domain) => getExpiryTimestamp(domain))
    .filter((value): value is number => value !== null)
    .sort((left, right) => left - right)[0];
  const bExpiry = b.allDomains
    .map((domain) => getExpiryTimestamp(domain))
    .filter((value): value is number => value !== null)
    .sort((left, right) => left - right)[0];
  const result = compareNullableNumbers(aExpiry ?? null, bExpiry ?? null, sortDirection);
  return result !== 0 ? result : compareStrings(a.key, b.key, "asc");
}

function buildDomainGroups(
  domains: Domain[],
  sortBy: SortBy,
  sortDirection: SortDirection,
): DomainGroup[] {
  const grouped = new Map<string, Domain[]>();

  for (const domain of domains) {
    const key = getBaseDomain(domain.domain);
    if (!grouped.has(key)) {
      grouped.set(key, []);
    }
    grouped.get(key)!.push(domain);
  }

  return [...grouped.entries()]
    .map(([key, entries]) => {
      const sortedEntries = [...entries].sort((left, right) =>
        compareDomains(left, right, sortBy, sortDirection),
      );
      const rootDomain =
        sortedEntries.find((domain) => getDomainHost(domain.domain) === key) ?? null;
      const childDomains = sortedEntries.filter((domain) => domain.id !== rootDomain?.id);

      return {
        key,
        rootDomain,
        childDomains,
        allDomains: rootDomain ? [rootDomain, ...childDomains] : childDomains,
      };
    })
    .sort((left, right) => compareGroups(left, right, sortBy, sortDirection));
}

function getGroupStats(domains: Domain[]) {
  const statuses = domains.map(getStatusMeta);
  const expiringSoon = domains.filter((domain) => {
    const daysLeft = getDaysUntilExpiry(domain);
    return daysLeft !== null && daysLeft >= 0 && daysLeft <= 30;
  }).length;
  const errors = statuses.filter((status) => status.key === "error").length;
  const expired = statuses.filter((status) => status.key === "expired").length;
  const minDays = domains
    .map(getDaysUntilExpiry)
    .filter((days): days is number => days !== null)
    .sort((left, right) => left - right)[0];

  return {
    expiringSoon,
    errors,
    expired,
    minDays: minDays ?? null,
    risk:
      statuses.sort((left, right) => left.priority - right.priority)[0] ??
      getStatusMeta(domains[0]),
  };
}

function defaultSortDirection(sortBy: SortBy): SortDirection {
  return sortBy === "lastChecked" || sortBy === "created" || sortBy === "notesLength"
    ? "desc"
    : "asc";
}

function SortIcon({ active, direction }: { active: boolean; direction: SortDirection }) {
  if (!active) {
    return <ArrowUpDown className="h-3 w-3 opacity-40" />;
  }
  return direction === "asc" ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />;
}

export default function DashboardPage() {
  useDocumentTitle("Certificates");
  const { user, logout } = useAuth();
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const [domains, setDomains] = useState<Domain[]>([]);
  const [sortBy, setSortBy] = useState<SortBy>("expiry");
  const [sortDirection, setSortDirection] = useState<SortDirection>("asc");
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [expiryFilter, setExpiryFilter] = useState<ExpiryFilter>("all");
  const [checkedFilter, setCheckedFilter] = useState<CheckedFilter>("all");
  const [notesFilter, setNotesFilter] = useState<NotesFilter>("all");
  const [domainTypeFilter, setDomainTypeFilter] = useState<DomainTypeFilter>("all");
  const [issuerFilter, setIssuerFilter] = useState("all");
  const [baseDomainFilter, setBaseDomainFilter] = useState("all");
  const [groupMode, setGroupMode] = useState<GroupMode>("base");
  const [loading, setLoading] = useState(true);
  const [newDomain, setNewDomain] = useState("");
  const [newNotes, setNewNotes] = useState("");
  const [showAddForm, setShowAddForm] = useState(false);
  const [addError, setAddError] = useState("");
  const [addLoading, setAddLoading] = useState(false);
  const [refreshingAll, setRefreshingAll] = useState(false);
  const [checkingId, setCheckingId] = useState<number | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editNotes, setEditNotes] = useState("");
  const [expandedNotes, setExpandedNotes] = useState<Set<number>>(() => new Set());
  const [testEmailLoading, setTestEmailLoading] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [testEmailResult, setTestEmailResult] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);
  const [configActionResult, setConfigActionResult] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);
  const [domainActionResult, setDomainActionResult] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);
  const [exportLoading, setExportLoading] = useState(false);
  const [importLoading, setImportLoading] = useState(false);
  const [emailHistory, setEmailHistory] = useState<EmailHistoryItem[]>([]);
  const [emailSummary, setEmailSummary] = useState<EmailHistorySummary | null>(null);
  const [emailHistoryLoading, setEmailHistoryLoading] = useState(true);
  const [emailSettings, setEmailSettings] = useState<NotificationSettings | null>(null);
  const [thresholdInput, setThresholdInput] = useState("");
  const [upcomingEmails, setUpcomingEmails] = useState<UpcomingEmailPlan[]>([]);
  const [nextEmailRunAt, setNextEmailRunAt] = useState<string | null>(null);
  const [upcomingEmailNote, setUpcomingEmailNote] = useState<string | null>(null);
  const [emailScheduleLoading, setEmailScheduleLoading] = useState(true);
  const [settingsSaving, setSettingsSaving] = useState(false);
  const [selectedUpcomingEmail, setSelectedUpcomingEmail] = useState<UpcomingEmailPlan | null>(
    null,
  );
  const modalCloseButtonRef = useRef<HTMLButtonElement | null>(null);
  const previousFocusedElementRef = useRef<HTMLElement | null>(null);
  const [showEmailDebug, setShowEmailDebug] = useState(() =>
    window.location.hash.includes("debug-email"),
  );
  const fetchDomains = useCallback(async () => {
    try {
      const data = await api.get<{ domains: Domain[] }>("/domains");
      setDomains(data.domains);
    } catch (err) {
      console.error("Failed to fetch domains:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchEmailHistory = useCallback(async () => {
    setEmailHistoryLoading(true);
    try {
      const data = await api.get<{ emails: EmailHistoryItem[]; summary: EmailHistorySummary }>(
        "/email/history?limit=20",
      );
      setEmailHistory(data.emails);
      setEmailSummary(data.summary);
    } catch (err) {
      console.error("Failed to fetch email history:", err);
    } finally {
      setEmailHistoryLoading(false);
    }
  }, []);

  const fetchNotificationSettings = useCallback(async () => {
    try {
      const data = await api.get<{ settings: NotificationSettings }>("/email/settings");
      setEmailSettings(data.settings);
      setThresholdInput(data.settings.userThresholdDays?.toString() ?? "");
    } catch (err) {
      console.error("Failed to fetch notification settings:", err);
    }
  }, []);

  const fetchEmailSchedule = useCallback(async () => {
    setEmailScheduleLoading(true);
    try {
      const data = await api.get<UpcomingEmailResponse>("/email/upcoming");
      setEmailSettings(data.settings);
      setThresholdInput(data.settings.userThresholdDays?.toString() ?? "");
      setUpcomingEmails(data.emails);
      setNextEmailRunAt(data.nextRunAt);
      setUpcomingEmailNote(data.note);
    } catch (err) {
      console.error("Failed to fetch upcoming email schedule:", err);
    } finally {
      setEmailScheduleLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchDomains();
  }, [fetchDomains]);

  useEffect(() => {
    fetchNotificationSettings();
  }, [fetchNotificationSettings]);

  useEffect(() => {
    if (!showEmailDebug) {
      return;
    }
    fetchEmailHistory();
  }, [fetchEmailHistory, showEmailDebug]);

  useEffect(() => {
    if (!showEmailDebug) {
      return;
    }
    fetchEmailSchedule();
  }, [fetchEmailSchedule, showEmailDebug]);

  useEffect(() => {
    const syncDebugEmail = () => {
      setShowEmailDebug(window.location.hash.includes("debug-email"));
    };

    syncDebugEmail();
    window.addEventListener("hashchange", syncDebugEmail);
    return () => window.removeEventListener("hashchange", syncDebugEmail);
  }, []);

  useEffect(() => {
    if (!selectedUpcomingEmail) {
      previousFocusedElementRef.current?.focus();
      return;
    }

    previousFocusedElementRef.current = document.activeElement as HTMLElement | null;
    modalCloseButtonRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setSelectedUpcomingEmail(null);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [selectedUpcomingEmail]);

  const handleAddDomain = async (e: FormEvent) => {
    e.preventDefault();
    setAddError("");
    setAddLoading(true);
    try {
      await api.post("/domains", { domain: newDomain, notes: newNotes || null });
      setNewDomain("");
      setNewNotes("");
      setShowAddForm(false);
      await fetchDomains();
      await fetchNotificationSettings();
      if (showEmailDebug) {
        await fetchEmailSchedule();
      }
    } catch (err: unknown) {
      setAddError(getErrorMessage(err, "Failed to add domain"));
    } finally {
      setAddLoading(false);
    }
  };

  const handleDeleteDomain = async (id: number) => {
    if (!confirm("Remove this domain from monitoring?")) return;
    try {
      await api.delete(`/domains/${id}`);
      await fetchDomains();
      await fetchNotificationSettings();
      if (showEmailDebug) {
        await fetchEmailSchedule();
      }
      setDomainActionResult({ type: "success", message: "Domain removed from monitoring." });
    } catch (err: unknown) {
      setDomainActionResult({
        type: "error",
        message: getErrorMessage(err, "Failed to delete domain"),
      });
    }
  };

  const handleCheckDomain = async (id: number) => {
    setCheckingId(id);
    try {
      await api.post(`/domains/${id}/check`);
      await fetchDomains();
      await fetchNotificationSettings();
      if (showEmailDebug) {
        await fetchEmailSchedule();
      }
      setDomainActionResult({ type: "success", message: "Certificate check completed." });
    } catch (err: unknown) {
      setDomainActionResult({
        type: "error",
        message: getErrorMessage(err, "Failed to check domain"),
      });
    } finally {
      setCheckingId(null);
    }
  };

  const handleRefreshAllDomains = async () => {
    setRefreshingAll(true);
    try {
      await api.post("/domains/check-all");
      await fetchDomains();
      await fetchNotificationSettings();
      if (showEmailDebug) {
        await fetchEmailSchedule();
      }
      setDomainActionResult({
        type: "success",
        message: "Certificate checks completed for all monitored domains.",
      });
    } catch (err: unknown) {
      setDomainActionResult({
        type: "error",
        message: getErrorMessage(err, "Failed to refresh all domains"),
      });
    } finally {
      setRefreshingAll(false);
    }
  };

  const handleUpdateNotes = async (id: number) => {
    try {
      await api.put(`/domains/${id}`, { notes: editNotes || null });
      setEditingId(null);
      await fetchDomains();
      await fetchNotificationSettings();
      if (showEmailDebug) {
        await fetchEmailSchedule();
      }
      setDomainActionResult({ type: "success", message: "Renewal notes updated." });
    } catch (err: unknown) {
      setDomainActionResult({
        type: "error",
        message: getErrorMessage(err, "Failed to update notes"),
      });
    }
  };

  const handleTestEmail = async () => {
    setTestEmailLoading(true);
    setTestEmailResult(null);
    try {
      await api.post("/email/test");
      await fetchEmailHistory();
      setTestEmailResult({ type: "success", message: "Test email sent successfully." });
    } catch (err: unknown) {
      await fetchEmailHistory();
      setTestEmailResult({
        type: "error",
        message: getErrorMessage(err, "Failed to send test email"),
      });
    } finally {
      setTestEmailLoading(false);
    }
  };

  const saveNotificationThreshold = async (value: number | null) => {
    setSettingsSaving(true);
    setConfigActionResult(null);
    try {
      const data = await api.put<{ settings: NotificationSettings }>("/email/settings", {
        notificationThresholdDays: value,
      });
      setEmailSettings(data.settings);
      setThresholdInput(data.settings.userThresholdDays?.toString() ?? "");
      if (showEmailDebug) {
        await fetchEmailSchedule();
      }
      setConfigActionResult({
        type: "success",
        message:
          data.settings.userThresholdDays === null
            ? `Using the admin default ${data.settings.adminDefaultThresholdDays}-day notification window.`
            : `Using your ${data.settings.userThresholdDays}-day notification window.`,
      });
    } catch (err: unknown) {
      setConfigActionResult({
        type: "error",
        message: getErrorMessage(err, "Failed to save notification settings"),
      });
    } finally {
      setSettingsSaving(false);
    }
  };

  const handleSaveNotificationThreshold = async () => {
    const trimmed = thresholdInput.trim();
    if (!trimmed) {
      await saveNotificationThreshold(null);
      return;
    }

    const parsed = Number.parseInt(trimmed, 10);
    const min = emailSettings?.minThresholdDays ?? 1;
    const max = emailSettings?.maxThresholdDays ?? 365;

    if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
      setConfigActionResult({
        type: "error",
        message: `Enter a whole number between ${min} and ${max} days.`,
      });
      return;
    }

    await saveNotificationThreshold(parsed);
  };

  const handleExportConfig = async () => {
    setExportLoading(true);
    setConfigActionResult(null);
    try {
      const data = await api.get<ConfigExportPayload>("/config/export");
      const json = JSON.stringify(data, null, 2);
      const blob = new Blob([json], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      const safeEmail = (user?.email || "user").replace(/[^a-z0-9]+/gi, "-").toLowerCase();
      const date = new Date().toISOString().slice(0, 10);

      anchor.href = url;
      anchor.download = `cert-expire-notifier-config-${safeEmail}-${date}.json`;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      URL.revokeObjectURL(url);

      setConfigActionResult({
        type: "success",
        message: `Exported ${data.domains.length} domain configuration${data.domains.length === 1 ? "" : "s"}.`,
      });
    } catch (err: unknown) {
      setConfigActionResult({
        type: "error",
        message: getErrorMessage(err, "Failed to export configuration"),
      });
    } finally {
      setExportLoading(false);
    }
  };

  const handleImportClick = () => {
    importInputRef.current?.click();
  };

  const handleImportFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";

    if (!file) {
      return;
    }

    if (
      !confirm(
        "This will replace your current monitored domains and notes with the uploaded configuration. Continue?",
      )
    ) {
      return;
    }

    setImportLoading(true);
    setConfigActionResult(null);

    try {
      const text = await file.text();
      const payload = JSON.parse(text) as unknown;
      const data = await api.post<{ message: string; importedDomains: number }>(
        "/config/import",
        payload,
      );
      await fetchDomains();
      await fetchNotificationSettings();
      if (showEmailDebug) {
        await fetchEmailSchedule();
      }
      setShowAddForm(false);
      setConfigActionResult({
        type: "success",
        message: data.message,
      });
    } catch (err: unknown) {
      const message =
        err instanceof SyntaxError
          ? "Invalid JSON file"
          : getErrorMessage(err, "Failed to import configuration");
      setConfigActionResult({
        type: "error",
        message,
      });
    } finally {
      setImportLoading(false);
    }
  };

  const issuerOptions = useMemo(
    () =>
      [
        ...new Set(
          domains.map((domain) => domain.certIssuer).filter((issuer): issuer is string => !!issuer),
        ),
      ].sort(),
    [domains],
  );

  const baseDomainOptions = useMemo(
    () => [...new Set(domains.map((domain) => getBaseDomain(domain.domain)))].sort(),
    [domains],
  );

  const filteredDomains = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();

    return domains
      .filter((domain) => {
        const baseDomain = getBaseDomain(domain.domain);
        const searchable = [
          domain.domain,
          baseDomain,
          domain.certIssuer,
          domain.certError,
          domain.notes,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        const queryMatch = !normalizedQuery || searchable.includes(normalizedQuery);
        const issuerMatch = issuerFilter === "all" || domain.certIssuer === issuerFilter;
        const baseMatch = baseDomainFilter === "all" || baseDomain === baseDomainFilter;
        const notesMatch =
          notesFilter === "all" ||
          (notesFilter === "with" && !!domain.notes?.trim()) ||
          (notesFilter === "without" && !domain.notes?.trim());
        const typeMatch =
          domainTypeFilter === "all" ||
          (domainTypeFilter === "root" && isRootDomain(domain)) ||
          (domainTypeFilter === "subdomain" && !isRootDomain(domain));

        return (
          queryMatch &&
          issuerMatch &&
          baseMatch &&
          notesMatch &&
          typeMatch &&
          statusMatches(domain, statusFilter) &&
          expiryMatches(domain, expiryFilter) &&
          checkedMatches(domain, checkedFilter)
        );
      })
      .sort((left, right) => compareDomains(left, right, sortBy, sortDirection));
  }, [
    baseDomainFilter,
    checkedFilter,
    domainTypeFilter,
    domains,
    expiryFilter,
    issuerFilter,
    notesFilter,
    query,
    sortBy,
    sortDirection,
    statusFilter,
  ]);

  const domainGroups = useMemo(
    () => buildDomainGroups(filteredDomains, sortBy, sortDirection),
    [filteredDomains, sortBy, sortDirection],
  );

  const effectiveAlertWindow = emailSettings?.effectiveThresholdDays ?? 30;

  const dashboardStats = useMemo(() => {
    const statuses = domains.map(getStatusMeta);
    const checkedCount = domains.filter((domain) => domain.lastCheckedAt).length;
    const expiringCount = domains.filter((domain) => {
      const daysLeft = getDaysUntilExpiry(domain);
      return daysLeft !== null && daysLeft >= 0 && daysLeft <= effectiveAlertWindow;
    }).length;
    const errorCount = statuses.filter((status) => status.key === "error").length;
    const expiredCount = statuses.filter((status) => status.key === "expired").length;
    const criticalCount = statuses.filter((status) => status.key === "critical").length;
    const unknownCount = statuses.filter((status) => status.key === "unknown").length;
    const minDays = domains
      .map(getDaysUntilExpiry)
      .filter((days): days is number => days !== null)
      .sort((left, right) => left - right)[0];
    const latestCheck = domains
      .map(getLastCheckedTimestamp)
      .filter((timestamp): timestamp is number => timestamp !== null)
      .sort((left, right) => right - left)[0];

    return {
      checkedCount,
      criticalCount,
      errorCount,
      expiredCount,
      expiringCount,
      latestCheck: latestCheck ? new Date(latestCheck).toISOString() : null,
      minDays: minDays ?? null,
      unknownCount,
    };
  }, [domains, effectiveAlertWindow]);

  const hasActiveFilters =
    query.trim() !== "" ||
    statusFilter !== "all" ||
    expiryFilter !== "all" ||
    checkedFilter !== "all" ||
    notesFilter !== "all" ||
    domainTypeFilter !== "all" ||
    issuerFilter !== "all" ||
    baseDomainFilter !== "all";

  const clearFilters = () => {
    setQuery("");
    setStatusFilter("all");
    setExpiryFilter("all");
    setCheckedFilter("all");
    setNotesFilter("all");
    setDomainTypeFilter("all");
    setIssuerFilter("all");
    setBaseDomainFilter("all");
  };

  const updateSort = (nextSort: SortBy) => {
    if (sortBy === nextSort) {
      setSortDirection((current) => (current === "asc" ? "desc" : "asc"));
      return;
    }
    setSortBy(nextSort);
    setSortDirection(defaultSortDirection(nextSort));
  };

  const toggleExpandedNotes = (id: number) => {
    setExpandedNotes((current) => {
      const next = new Set(current);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const renderToast = (
    result: { type: "success" | "error"; message: string },
    onDismiss: () => void,
  ) => (
    <div
      role={result.type === "error" ? "alert" : "status"}
      className="pointer-events-auto flex w-full max-w-sm items-start gap-2.5 rounded-lg border border-zinc-200 bg-white px-3.5 py-3 text-sm text-zinc-800 shadow-lg shadow-zinc-900/10 animate-in fade-in-0 slide-in-from-bottom-2"
    >
      {result.type === "success" ? (
        <CheckCircle2 className="mt-0.5 h-4 w-4 flex-none text-emerald-600" />
      ) : (
        <AlertTriangle className="mt-0.5 h-4 w-4 flex-none text-rose-600" />
      )}
      <span className="min-w-0 flex-1">{result.message}</span>
      <button
        onClick={onDismiss}
        className="-m-1 rounded p-1 text-zinc-400 hover:text-zinc-700"
        aria-label="Dismiss"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );

  const renderEmailStatusPill = (status: EmailStatus) => (
    <span
      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${emailStatusTones[status]}`}
    >
      {emailStatusLabels[status]}
    </span>
  );

  const renderStatusPill = (domain: Domain) => {
    const status = getStatusMeta(domain);
    return (
      <span
        className={`inline-flex h-6 items-center gap-1.5 whitespace-nowrap rounded-full px-2 text-xs font-medium ring-1 ring-inset ${status.tone}`}
      >
        <span className={`h-1.5 w-1.5 rounded-full ${status.dot}`} />
        {status.label}
      </span>
    );
  };

  const renderSortButton = (label: string, field: SortBy, className = "") => (
    <button
      type="button"
      onClick={() => updateSort(field)}
      className={`inline-flex items-center gap-1 text-left font-medium transition hover:text-zinc-900 ${
        sortBy === field ? "text-zinc-900" : ""
      } ${className}`}
    >
      {label}
      <SortIcon active={sortBy === field} direction={sortDirection} />
    </button>
  );

  const renderDomainRows = (rows: Domain[]) =>
    rows.map((domain) => {
      const status = getStatusMeta(domain);
      const daysLeft = getDaysUntilExpiry(domain);
      const noteText = domain.notes ? stripMarkdown(domain.notes) : "";
      const notesExpanded = expandedNotes.has(domain.id);
      const isEditing = editingId === domain.id;

      return (
        <tbody key={domain.id}>
          <tr className="group border-t border-zinc-100 transition-colors hover:bg-zinc-50/70">
            <td className="py-3 pl-4 pr-3 align-middle sm:pl-5">
              <div
                className="truncate font-medium text-zinc-900"
                title={`${domain.domain} · added ${formatDate(domain.createdAt)}`}
              >
                {domain.domain}
              </div>
              {groupMode === "none" ? (
                <div className="mt-0.5 truncate text-xs text-zinc-500">
                  {getBaseDomain(domain.domain)}
                </div>
              ) : null}
            </td>
            <td className="px-3 py-3 align-middle">
              <div className="flex flex-wrap items-center gap-1.5">
                {renderStatusPill(domain)}
                {domain.lastIpResults?.length ? (
                  <IpCertificatesBadge
                    results={domain.lastIpResults}
                    earliestIp={domain.certIp}
                    domain={domain.domain}
                    needsAttention={status.key !== "healthy"}
                  />
                ) : null}
              </div>
            </td>
            <td className="px-3 py-3 align-middle">
              <div className={`font-medium tabular-nums ${getExpiryColor(domain.certExpiresAt)}`}>
                {daysLeft === null
                  ? "—"
                  : daysLeft < 0
                    ? `Expired ${pluralize(-daysLeft, "day")} ago`
                    : daysLeft === 0
                      ? "Today"
                      : pluralize(daysLeft, "day")}
              </div>
              <div className="mt-0.5 text-xs tabular-nums text-zinc-500">
                {domain.certExpiresAt
                  ? formatDay(domain.certExpiresAt)
                  : domain.lastCheckedAt
                    ? "No certificate"
                    : "Not checked yet"}
              </div>
            </td>
            <td className="px-3 py-3 align-middle">
              <span
                className="whitespace-nowrap tabular-nums text-zinc-700"
                title={domain.lastCheckedAt ? formatDate(domain.lastCheckedAt) : undefined}
              >
                {formatTimeAgo(domain.lastCheckedAt)}
              </span>
            </td>
            <td className="px-3 py-3 align-middle">
              <div className="truncate text-zinc-700" title={domain.certIssuer ?? undefined}>
                {domain.certIssuer || <span className="text-zinc-400">—</span>}
              </div>
              {domain.certError ? (
                <div title={domain.certError} className="mt-0.5 truncate text-xs text-rose-600">
                  {domain.certError}
                </div>
              ) : null}
            </td>
            <td className="px-3 py-3 align-middle">
              {noteText ? (
                <button
                  type="button"
                  onClick={() => toggleExpandedNotes(domain.id)}
                  className="block w-full truncate text-left text-zinc-600 hover:text-zinc-950"
                  aria-label={`Expand notes for ${domain.domain}`}
                  aria-expanded={notesExpanded}
                  title={noteText}
                >
                  {noteText}
                </button>
              ) : (
                <span className="text-zinc-400">—</span>
              )}
            </td>
            <td className="whitespace-nowrap py-3 pl-3 pr-4 text-right align-middle sm:pr-5">
              <div className="flex justify-end gap-0.5 opacity-70 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
                <button
                  onClick={() => {
                    setEditingId(domain.id);
                    setEditNotes(domain.notes || "");
                  }}
                  className="icon-btn"
                  aria-label={`Edit notes for ${domain.domain}`}
                  title="Edit notes"
                >
                  <Edit3 className="h-4 w-4" />
                </button>
                <button
                  onClick={() => handleCheckDomain(domain.id)}
                  disabled={checkingId === domain.id}
                  className="icon-btn"
                  aria-label={`Check certificate for ${domain.domain}`}
                  title="Check now"
                >
                  <RefreshCw
                    className={`h-4 w-4 ${checkingId === domain.id ? "animate-spin" : ""}`}
                  />
                </button>
                <button
                  onClick={() => handleDeleteDomain(domain.id)}
                  className="icon-btn hover:bg-rose-50 hover:text-rose-600"
                  aria-label={`Remove ${domain.domain} from monitoring`}
                  title="Remove"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </td>
          </tr>
          {isEditing ? (
            <tr className="bg-zinc-50/70">
              <td colSpan={7} className="px-4 pb-4 pt-1 sm:px-5">
                <div className="rounded-lg border border-zinc-200 bg-white p-3 shadow-sm">
                  <div className="mb-2 flex items-center justify-between gap-3">
                    <p className="text-sm font-medium text-zinc-900">
                      Renewal notes <span className="font-normal text-zinc-500">· Markdown</span>
                    </p>
                    <div className="flex gap-1.5">
                      <button onClick={() => setEditingId(null)} className="btn btn-ghost btn-sm">
                        Cancel
                      </button>
                      <button
                        onClick={() => handleUpdateNotes(domain.id)}
                        className="btn btn-primary btn-sm"
                      >
                        <Check className="h-3.5 w-3.5" />
                        Save
                      </button>
                    </div>
                  </div>
                  <textarea
                    value={editNotes}
                    onChange={(e) => setEditNotes(e.target.value)}
                    rows={5}
                    className="field font-mono text-[13px]"
                    placeholder="Owner, renewal steps, DNS provider, escalation contacts"
                  />
                </div>
              </td>
            </tr>
          ) : null}
          {!isEditing && notesExpanded && domain.notes ? (
            <tr className="bg-zinc-50/70">
              <td colSpan={7} className="px-4 pb-4 pt-1 sm:px-5">
                <div className="relative rounded-lg border border-zinc-200 bg-white px-4 py-3 shadow-sm">
                  <button
                    onClick={() => toggleExpandedNotes(domain.id)}
                    className="icon-btn absolute right-2 top-2 h-7 w-7"
                    aria-label={`Close notes for ${domain.domain}`}
                  >
                    <X className="h-4 w-4" />
                  </button>
                  <div className="prose prose-sm max-w-none pr-8 text-sm text-zinc-700">
                    <ReactMarkdown>{domain.notes}</ReactMarkdown>
                  </div>
                </div>
              </td>
            </tr>
          ) : null}
        </tbody>
      );
    });

  const renderGroupHeader = (group: DomainGroup) => {
    const groupStats = getGroupStats(group.allDomains);
    const issues = groupStats.errors + groupStats.expired;
    return (
      <tbody key={`group-${group.key}`}>
        <tr className="border-t border-zinc-200 bg-zinc-50/80">
          <td colSpan={7} className="px-4 py-2 sm:px-5">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px]">
              <span className="flex items-center gap-2 font-semibold text-zinc-900">
                <span className={`h-2 w-2 rounded-full ${groupStats.risk.dot}`} />
                {group.key}
              </span>
              <span className="text-zinc-500">
                {pluralize(group.allDomains.length, "domain")}
                {groupStats.expiringSoon ? ` · ${groupStats.expiringSoon} expiring soon` : ""}
                {issues ? ` · ${pluralize(issues, "issue")}` : ""}
              </span>
            </div>
          </td>
        </tr>
      </tbody>
    );
  };

  const filterSelect = (
    label: string,
    value: string,
    onChange: (value: string) => void,
    options: Array<[string, string]>,
  ) => (
    <div className="relative">
      <select
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`h-8 w-full appearance-none truncate sm:w-auto sm:max-w-[220px] rounded-md border bg-white pl-2.5 pr-7 text-[13px] shadow-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 ${
          value === options[0][0]
            ? "border-zinc-200 text-zinc-600"
            : "border-zinc-300 font-medium text-zinc-900"
        }`}
      >
        {options.map(([optionValue, optionLabel]) => (
          <option key={optionValue} value={optionValue}>
            {optionLabel}
          </option>
        ))}
      </select>
      <ChevronDown className="pointer-events-none absolute right-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
    </div>
  );

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-zinc-50">
        <Loader2 className="h-5 w-5 animate-spin text-zinc-400" aria-label="Loading" />
      </div>
    );
  }

  const nearest = dashboardStats.minDays;
  const stats: Array<{ label: string; value: string | number; sub: string; tone?: string }> = [
    {
      label: "Domains",
      value: domains.length,
      sub: pluralize(baseDomainOptions.length, "base domain"),
    },
    {
      label: "Critical",
      value: dashboardStats.criticalCount,
      sub: "Expire within 7 days",
      tone: dashboardStats.criticalCount ? "text-orange-600" : undefined,
    },
    {
      label: "Expiring soon",
      value: dashboardStats.expiringCount,
      sub: `Within ${effectiveAlertWindow} days`,
      tone: dashboardStats.expiringCount ? "text-amber-600" : undefined,
    },
    {
      label: "Failing",
      value: dashboardStats.errorCount + dashboardStats.expiredCount,
      sub: `${pluralize(dashboardStats.errorCount, "error")} · ${dashboardStats.expiredCount} expired`,
      tone: dashboardStats.errorCount + dashboardStats.expiredCount ? "text-rose-600" : undefined,
    },
    {
      label: "Checked",
      value: `${dashboardStats.checkedCount}/${domains.length}`,
      sub: dashboardStats.latestCheck
        ? `Last ${formatTimeAgo(dashboardStats.latestCheck).toLowerCase()}`
        : "No checks yet",
    },
    {
      label: "Next expiry",
      value:
        nearest === null
          ? "—"
          : nearest < 0
            ? "Expired"
            : nearest === 0
              ? "Today"
              : pluralize(nearest, "day"),
      sub:
        nearest !== null && nearest < 0
          ? `${pluralize(-nearest, "day")} ago`
          : dashboardStats.unknownCount
            ? `${dashboardStats.unknownCount} without data`
            : "Earliest certificate",
      tone: nearest !== null && nearest <= 7 ? "text-rose-600" : undefined,
    },
  ];

  const toasts = [
    testEmailResult
      ? { key: "test", result: testEmailResult, clear: () => setTestEmailResult(null) }
      : null,
    domainActionResult
      ? { key: "domain", result: domainActionResult, clear: () => setDomainActionResult(null) }
      : null,
    configActionResult
      ? { key: "config", result: configActionResult, clear: () => setConfigActionResult(null) }
      : null,
  ].filter((toast) => toast !== null);

  return (
    <div className="min-h-screen bg-zinc-50 text-zinc-950">
      <header className="sticky top-0 z-30 border-b border-zinc-200/80 bg-white/80 backdrop-blur-md supports-[backdrop-filter]:bg-white/70">
        <div className="mx-auto flex h-14 max-w-[1400px] items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
          <Logo compact />
          <div className="flex items-center gap-1.5">
            <input
              ref={importInputRef}
              type="file"
              accept="application/json,.json"
              onChange={handleImportFile}
              className="hidden"
            />
            <button
              onClick={handleRefreshAllDomains}
              disabled={refreshingAll}
              className="btn btn-secondary btn-sm"
              title="Check certificates for all domains now"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshingAll ? "animate-spin" : ""}`} />
              <span className="hidden sm:inline">{refreshingAll ? "Checking…" : "Check all"}</span>
            </button>
            <button
              onClick={() => setNotificationsOpen(true)}
              className="btn btn-secondary btn-sm"
              aria-label="Notifications"
            >
              <Bell className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Notifications</span>
            </button>
            <Menu
              triggerLabel="More actions"
              triggerClassName="icon-btn border border-zinc-200 bg-white shadow-sm"
              trigger={<MoreHorizontal className="h-4 w-4" />}
              items={[
                {
                  label: testEmailLoading ? "Sending test email…" : "Send test email",
                  icon: <Send className="h-3.5 w-3.5" />,
                  onSelect: handleTestEmail,
                  disabled: testEmailLoading,
                },
                {
                  label: exportLoading ? "Exporting…" : "Export configuration",
                  icon: <Download className="h-3.5 w-3.5" />,
                  onSelect: handleExportConfig,
                  disabled: exportLoading || importLoading,
                },
                {
                  label: importLoading ? "Importing…" : "Import configuration",
                  icon: <Upload className="h-3.5 w-3.5" />,
                  onSelect: handleImportClick,
                  disabled: importLoading || exportLoading,
                },
              ]}
            />
            <div className="mx-1 h-5 w-px bg-zinc-200" />
            <Menu
              triggerLabel="Account"
              triggerClassName="flex h-8 w-8 items-center justify-center rounded-full bg-zinc-100 text-[13px] font-semibold uppercase text-zinc-700 ring-1 ring-zinc-200 transition hover:bg-zinc-200"
              trigger={(user?.name || user?.email || "?").slice(0, 1)}
              header={
                <>
                  {user?.name ? <p className="font-medium text-zinc-900">{user.name}</p> : null}
                  <p className="truncate text-zinc-500">{user?.email}</p>
                </>
              }
              items={[
                { label: "Sign out", icon: <LogOut className="h-3.5 w-3.5" />, onSelect: logout },
              ]}
            />
          </div>
        </div>
      </header>

      <NotificationsModal open={notificationsOpen} onClose={() => setNotificationsOpen(false)} />

      {toasts.length ? (
        <div className="pointer-events-none fixed inset-x-4 bottom-4 z-50 flex flex-col items-end gap-2 sm:left-auto">
          {toasts.map((toast) => (
            <div key={toast.key} className="contents">
              {renderToast(toast.result, toast.clear)}
            </div>
          ))}
        </div>
      ) : null}

      <main className="mx-auto max-w-[1400px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-zinc-950">Certificates</h1>
            <p className="mt-1 text-sm text-zinc-500">
              {hasActiveFilters
                ? `Showing ${filteredDomains.length} of ${pluralize(domains.length, "domain")}`
                : `TLS certificates for ${pluralize(domains.length, "domain")}, checked on a schedule`}
            </p>
          </div>
          <button onClick={() => setShowAddForm(true)} className="btn btn-primary">
            <Plus className="h-4 w-4" />
            Add domain
          </button>
        </div>

        <section className="card mb-6 grid grid-cols-2 overflow-hidden sm:grid-cols-3 xl:grid-cols-6">
          {stats.map((stat) => (
            <div
              key={stat.label}
              className="-ml-px -mt-px border-l border-t border-zinc-100 px-4 py-3.5 sm:px-5"
            >
              <p className="text-[13px] font-medium text-zinc-500">{stat.label}</p>
              <p
                className={`mt-1 text-2xl font-semibold tracking-tight tabular-nums ${stat.tone ?? "text-zinc-950"}`}
              >
                {stat.value}
              </p>
              <p className="mt-0.5 truncate text-xs text-zinc-500">{stat.sub}</p>
            </div>
          ))}
        </section>

        {showEmailDebug ? (
          <section className="mb-5 grid gap-4 xl:grid-cols-[0.78fr_1.22fr]">
            <div className="rounded-lg border border-zinc-200 bg-white p-5 shadow-sm">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="inline-flex items-center gap-2 text-[13px] font-medium text-zinc-500">
                    <Send className="h-4 w-4" />
                    Email debug
                  </div>
                  <h2 className="mt-2 text-xl font-semibold tracking-tight text-zinc-950">
                    Notification schedule
                  </h2>
                  <p className="mt-1 text-sm text-zinc-500">
                    Preview the next certificate alert before the scheduled cron run sends it.
                  </p>
                </div>
                <span
                  className={`rounded-full border px-2 py-1 text-xs font-medium ${
                    user?.emailVerifiedAt
                      ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                      : "border-amber-200 bg-amber-50 text-amber-700"
                  }`}
                >
                  {user?.emailVerifiedAt ? "Verified" : "Email pending"}
                </span>
              </div>

              <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-2">
                <div className="rounded-md border border-cyan-100 bg-cyan-50 p-3">
                  <p className="text-[13px] font-medium text-cyan-700">Upcoming</p>
                  <p className="mt-1 text-2xl font-semibold text-cyan-700">
                    {upcomingEmails.length}
                  </p>
                  <p className="mt-1 text-[11px] text-cyan-700/75">planned alerts</p>
                </div>
                <div className="rounded-md border border-emerald-100 bg-emerald-50 p-3">
                  <p className="text-[13px] font-medium text-emerald-700">Sent</p>
                  <p className="mt-1 text-2xl font-semibold text-emerald-700">
                    {emailSummary?.sent ?? 0}
                  </p>
                </div>
                <div className="rounded-md border border-rose-100 bg-rose-50 p-3">
                  <p className="text-[13px] font-medium text-rose-700">Failed</p>
                  <p className="mt-1 text-2xl font-semibold text-rose-700">
                    {emailSummary?.failed ?? 0}
                  </p>
                </div>
                <div className="rounded-md border border-zinc-200 bg-zinc-50 p-3">
                  <p className="text-[13px] font-medium text-zinc-500">Skipped</p>
                  <p className="mt-1 text-2xl font-semibold text-zinc-700">
                    {emailSummary?.skipped ?? 0}
                  </p>
                </div>
              </div>

              <div className="mt-4 rounded-md border border-zinc-200 bg-zinc-50 p-4">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <p className="text-[13px] font-medium text-zinc-500">Alert window</p>
                    <p className="mt-1 text-sm text-zinc-600">
                      Admin default: {emailSettings?.adminDefaultThresholdDays ?? 30} days ·
                      Effective:{" "}
                      <span className="font-semibold text-zinc-950">
                        {emailSettings?.effectiveThresholdDays ?? 30} days
                      </span>
                    </p>
                  </div>
                  <span className="rounded-full bg-white px-2 py-1 text-[11px] font-medium text-zinc-500 ring-1 ring-zinc-200">
                    {emailSettings?.userThresholdDays === null ||
                    emailSettings?.userThresholdDays === undefined
                      ? "using default"
                      : "custom override"}
                  </span>
                </div>
                <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_auto_auto]">
                  <input
                    type="number"
                    min={emailSettings?.minThresholdDays ?? 1}
                    max={emailSettings?.maxThresholdDays ?? 365}
                    value={thresholdInput}
                    onChange={(event) => setThresholdInput(event.target.value)}
                    className="h-10 rounded-md border border-zinc-200 bg-white px-3 text-sm outline-none focus:ring-4 focus:ring-zinc-200"
                    placeholder={`Leave blank for default (${emailSettings?.adminDefaultThresholdDays ?? 30})`}
                    aria-label="Override days before expiry notification"
                  />
                  <button
                    type="button"
                    onClick={handleSaveNotificationThreshold}
                    disabled={settingsSaving || emailScheduleLoading}
                    className="rounded-md bg-zinc-950 px-3 py-2 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-50"
                  >
                    {settingsSaving ? "Saving" : "Save"}
                  </button>
                  <button
                    type="button"
                    onClick={() => saveNotificationThreshold(null)}
                    disabled={
                      settingsSaving || emailScheduleLoading || !emailSettings?.userThresholdDays
                    }
                    className="rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-40"
                  >
                    Use default
                  </button>
                </div>
                <p className="mt-2 text-xs text-zinc-500">
                  Leave the field blank to inherit the admin-managed default from
                  CERT_EXPIRY_THRESHOLD_DAYS.
                </p>
              </div>

              <div className="mt-4 overflow-hidden rounded-md border border-zinc-200 bg-white">
                <div className="flex items-center justify-between gap-3 border-b border-zinc-100 bg-zinc-50 px-3 py-2">
                  <div>
                    <p className="text-[13px] font-medium text-zinc-500">
                      Upcoming certificate alert
                    </p>
                    <p className="text-[11px] text-zinc-500">
                      Next run {nextEmailRunAt ? formatDate(nextEmailRunAt) : "not calculated"}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={fetchEmailSchedule}
                    disabled={emailScheduleLoading}
                    className="inline-flex items-center gap-1.5 rounded-md border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${emailScheduleLoading ? "animate-spin" : ""}`}
                    />
                    Refresh
                  </button>
                </div>

                {emailScheduleLoading ? (
                  <div className="flex items-center justify-center gap-2 px-4 py-8 text-sm text-zinc-500">
                    <RefreshCw className="h-4 w-4 animate-spin" />
                    Calculating upcoming alert…
                  </div>
                ) : upcomingEmails.length === 0 ? (
                  <div className="px-4 py-8 text-sm text-zinc-500">
                    <p className="font-semibold text-zinc-700">
                      No expiry notification is currently planned.
                    </p>
                    <p className="mt-1">
                      {upcomingEmailNote ||
                        "Once a checked certificate falls inside your alert window, its email preview appears here."}
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-zinc-100">
                    {upcomingEmails.map((email) => (
                      <article key={`${email.toEmail}-${email.plannedFor}`} className="px-4 py-3">
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                          <div className="min-w-0">
                            <h3 className="text-sm font-semibold text-zinc-950">{email.subject}</h3>
                            <p className="mt-1 text-xs text-zinc-500">
                              To {email.toEmail} · planned {formatDate(email.plannedFor)} ·{" "}
                              {email.thresholdDays}-day window
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => setSelectedUpcomingEmail(email)}
                            className="inline-flex items-center justify-center rounded-md bg-zinc-950 px-3 py-2 text-xs font-medium text-white hover:bg-zinc-800"
                          >
                            View email
                          </button>
                        </div>
                        <p className="mt-2 line-clamp-2 text-xs text-zinc-600">{email.preview}</p>
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {email.domains.slice(0, 5).map((domain) => (
                            <span
                              key={domain.domain}
                              className="rounded-full border border-zinc-200 bg-zinc-50 px-2 py-1 text-[11px] font-semibold text-zinc-600"
                            >
                              {domain.domain} · {domain.daysUntilExpiry}d
                            </span>
                          ))}
                          {email.domains.length > 5 ? (
                            <span className="rounded-full border border-zinc-200 bg-zinc-50 px-2 py-1 text-[11px] font-semibold text-zinc-600">
                              +{email.domains.length - 5} more
                            </span>
                          ) : null}
                        </div>
                        {upcomingEmailNote ? (
                          <p className="mt-2 rounded-md bg-cyan-50 px-3 py-2 text-xs text-cyan-800">
                            {upcomingEmailNote}
                          </p>
                        ) : null}
                      </article>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="overflow-hidden rounded-lg border border-zinc-200 bg-white shadow-sm">
              <div className="flex items-center justify-between gap-3 border-b border-zinc-100 bg-zinc-50/80 px-4 py-3 sm:px-5">
                <div>
                  <h2 className="text-sm font-semibold text-zinc-500">Email history</h2>
                  <p className="text-xs text-zinc-500">
                    Showing latest {emailHistory.length} of {emailSummary?.total ?? 0} email events.
                  </p>
                </div>
                <button
                  onClick={fetchEmailHistory}
                  disabled={emailHistoryLoading}
                  className="inline-flex items-center gap-1.5 rounded-md border border-zinc-200 bg-white px-3 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${emailHistoryLoading ? "animate-spin" : ""}`}
                  />
                  Refresh
                </button>
              </div>

              {emailHistoryLoading ? (
                <div className="flex items-center justify-center gap-2 px-4 py-10 text-sm text-zinc-500">
                  <RefreshCw className="h-4 w-4 animate-spin" />
                  Loading email history…
                </div>
              ) : emailHistory.length === 0 ? (
                <div className="px-4 py-10 text-center text-sm text-zinc-500">
                  No email events yet. Send a test email or wait for the next alert run.
                </div>
              ) : (
                <div className="max-h-[360px] divide-y divide-zinc-100 overflow-auto">
                  {emailHistory.map((email) => (
                    <article key={email.id} className="px-4 py-3 sm:px-5">
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            {renderEmailStatusPill(email.status)}
                            <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-[11px] font-medium text-zinc-500">
                              {emailPurposeLabels[email.purpose]}
                            </span>
                          </div>
                          <h3 className="mt-2 truncate text-sm font-semibold text-zinc-950">
                            {email.subject}
                          </h3>
                          <p className="mt-1 text-xs text-zinc-500">
                            To {email.toEmail} · requested {formatDate(email.requestedAt)}
                            {email.sentAt ? ` · sent ${formatDate(email.sentAt)}` : ""}
                          </p>
                        </div>
                      </div>
                      {email.domains ? (
                        <p className="mt-2 line-clamp-1 text-xs text-zinc-600">
                          Domains: {email.domains}
                        </p>
                      ) : email.preview ? (
                        <p className="mt-2 line-clamp-2 text-xs text-zinc-600">{email.preview}</p>
                      ) : null}
                      {email.error ? (
                        <p className="mt-2 line-clamp-2 rounded-md bg-rose-50 px-3 py-2 text-xs text-rose-700">
                          {email.error}
                        </p>
                      ) : null}
                    </article>
                  ))}
                </div>
              )}
            </div>
          </section>
        ) : null}

        <Modal
          open={showAddForm}
          onClose={() => {
            setShowAddForm(false);
            setAddError("");
          }}
          title="Add domain"
          description="Its certificate is checked on the next scheduled run."
        >
          <form onSubmit={handleAddDomain} className="space-y-4">
            {addError ? (
              <div className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
                {addError}
              </div>
            ) : null}
            <label className="block">
              <span className="field-label">Domain</span>
              <input
                type="text"
                required
                autoFocus
                value={newDomain}
                onChange={(e) => setNewDomain(e.target.value)}
                className="field font-mono text-[13px]"
                placeholder="api.example.com"
              />
              <p className="field-hint">
                Add <code className="font-mono text-zinc-700">:port</code> for a port other than
                443. To skip DNS, use <code className="font-mono text-zinc-700">host:port:ip</code>;
                the hostname is still sent for SNI.
              </p>
            </label>
            <label className="block">
              <span className="field-label">
                Renewal notes{" "}
                <span className="font-normal text-zinc-400">(optional, Markdown)</span>
              </span>
              <textarea
                value={newNotes}
                onChange={(e) => setNewNotes(e.target.value)}
                rows={4}
                className="field font-mono text-[13px]"
                placeholder="Owner, renewal command, DNS provider, escalation path"
              />
            </label>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setShowAddForm(false);
                  setAddError("");
                }}
                className="btn btn-secondary"
              >
                Cancel
              </button>
              <button type="submit" disabled={addLoading} className="btn btn-primary">
                {addLoading ? "Adding…" : "Add domain"}
              </button>
            </div>
          </form>
        </Modal>

        {domains.length === 0 ? (
          <div className="card flex flex-col items-center px-6 py-16 text-center">
            <div className="flex h-11 w-11 items-center justify-center rounded-full bg-zinc-100">
              <Globe className="h-5 w-5 text-zinc-500" />
            </div>
            <h3 className="mt-4 text-sm font-semibold text-zinc-950">No domains yet</h3>
            <p className="mt-1 max-w-sm text-sm text-zinc-500">
              Add a domain to start tracking its certificate expiry and issuer.
            </p>
            <button onClick={() => setShowAddForm(true)} className="btn btn-primary mt-5">
              <Plus className="h-4 w-4" />
              Add domain
            </button>
          </div>
        ) : (
          <section className="card overflow-hidden">
            <div className="space-y-2.5 border-b border-zinc-200 px-4 py-3 sm:px-5">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative min-w-[220px] flex-1 sm:max-w-sm">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
                  <input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    aria-label="Search domains"
                    className="h-8 w-full rounded-md border border-zinc-200 bg-white pl-8 pr-3 text-[13px] text-zinc-900 shadow-sm outline-none transition placeholder:text-zinc-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
                    placeholder="Search domains, issuers, notes"
                  />
                </div>
                <div className="ml-auto flex items-center gap-2">
                  <div
                    role="radiogroup"
                    aria-label="Grouping"
                    className="flex h-8 items-center rounded-md bg-zinc-100 p-0.5 text-[13px]"
                  >
                    {(
                      [
                        ["base", "Grouped"],
                        ["none", "Flat"],
                      ] as Array<[GroupMode, string]>
                    ).map(([mode, label]) => (
                      <button
                        key={mode}
                        type="button"
                        role="radio"
                        aria-checked={groupMode === mode}
                        onClick={() => setGroupMode(mode)}
                        className={`h-7 rounded px-2.5 font-medium transition ${
                          groupMode === mode
                            ? "bg-white text-zinc-900 shadow-sm"
                            : "text-zinc-500 hover:text-zinc-800"
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center">
                    <div className="relative">
                      <select
                        aria-label="Sort by"
                        value={sortBy}
                        onChange={(e) => {
                          const nextSort = e.target.value as SortBy;
                          setSortBy(nextSort);
                          setSortDirection(defaultSortDirection(nextSort));
                        }}
                        className="h-8 appearance-none rounded-l-md border border-zinc-200 bg-white pl-2.5 pr-7 text-[13px] text-zinc-700 shadow-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
                      >
                        {Object.entries(sortLabels).map(([value, label]) => (
                          <option key={value} value={value}>
                            Sort: {label}
                          </option>
                        ))}
                      </select>
                      <ChevronDown className="pointer-events-none absolute right-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
                    </div>
                    <button
                      onClick={() =>
                        setSortDirection((current) => (current === "asc" ? "desc" : "asc"))
                      }
                      className="-ml-px flex h-8 w-8 items-center justify-center rounded-r-md border border-zinc-200 bg-white text-zinc-600 shadow-sm hover:bg-zinc-50"
                      aria-label={sortDirection === "asc" ? "Sort ascending" : "Sort descending"}
                      title={sortDirection === "asc" ? "Ascending" : "Descending"}
                    >
                      {sortDirection === "asc" ? (
                        <ArrowUp className="h-3.5 w-3.5" />
                      ) : (
                        <ArrowDown className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
                {filterSelect("Status", statusFilter, (v) => setStatusFilter(v as StatusFilter), [
                  ["all", "All statuses"],
                  ["error", "Check failed"],
                  ["expired", "Expired"],
                  ["critical", "Critical (≤ 7 days)"],
                  ["warning", "Expiring soon (≤ 30 days)"],
                  ["healthy", "Healthy"],
                  ["unknown", "Unknown"],
                ])}
                {filterSelect("Expiry", expiryFilter, (v) => setExpiryFilter(v as ExpiryFilter), [
                  ["all", "Any expiry"],
                  ["expired", "Expired"],
                  ["today", "Expires today"],
                  ["7", "Next 7 days"],
                  ["30", "Next 30 days"],
                  ["90", "Next 90 days"],
                  ["valid", "More than 30 days"],
                  ["unknown", "Unknown"],
                ])}
                {filterSelect("Issuer", issuerFilter, setIssuerFilter, [
                  ["all", "Any issuer"],
                  ...issuerOptions.map((issuer): [string, string] => [issuer, issuer]),
                ])}
                {filterSelect("Base domain", baseDomainFilter, setBaseDomainFilter, [
                  ["all", "All base domains"],
                  ...baseDomainOptions.map((base): [string, string] => [base, base]),
                ])}
                {filterSelect(
                  "Last checked",
                  checkedFilter,
                  (v) => setCheckedFilter(v as CheckedFilter),
                  [
                    ["all", "Any check time"],
                    ["checked", "Checked"],
                    ["unchecked", "Never checked"],
                    ["24h", "Checked in 24 h"],
                    ["7d", "Checked in 7 days"],
                    ["stale", "Stale or never"],
                  ],
                )}
                {filterSelect("Notes", notesFilter, (v) => setNotesFilter(v as NotesFilter), [
                  ["all", "Any notes"],
                  ["with", "Has notes"],
                  ["without", "No notes"],
                ])}
                {filterSelect(
                  "Domain type",
                  domainTypeFilter,
                  (v) => setDomainTypeFilter(v as DomainTypeFilter),
                  [
                    ["all", "All domain types"],
                    ["root", "Base domains only"],
                    ["subdomain", "Subdomains only"],
                  ],
                )}
                {hasActiveFilters ? (
                  <button onClick={clearFilters} className="btn btn-ghost btn-sm">
                    <X className="h-3.5 w-3.5" />
                    Clear
                  </button>
                ) : null}
              </div>
            </div>

            {filteredDomains.length === 0 ? (
              <div className="flex flex-col items-center px-6 py-16 text-center">
                <Search className="h-5 w-5 text-zinc-400" />
                <h3 className="mt-3 text-sm font-semibold text-zinc-950">No matching domains</h3>
                <p className="mt-1 text-sm text-zinc-500">Try a different search or filter.</p>
                <button onClick={clearFilters} className="btn btn-secondary btn-sm mt-4">
                  Clear filters
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[980px] table-fixed border-collapse text-sm">
                  <colgroup>
                    <col className="w-[21%]" />
                    <col className="w-[14%]" />
                    <col className="w-[13%]" />
                    <col className="w-[10%]" />
                    <col className="w-[17%]" />
                    <col className="w-[18%]" />
                    <col className="w-[112px]" />
                  </colgroup>
                  <thead className="text-left text-xs text-zinc-500">
                    <tr>
                      <th className="py-2.5 pl-4 pr-3 font-medium sm:pl-5">
                        {renderSortButton("Domain", "domain")}
                      </th>
                      <th className="px-3 py-2.5 font-medium">
                        {renderSortButton("Status", "status")}
                      </th>
                      <th className="px-3 py-2.5 font-medium">
                        {renderSortButton("Expires", "expiry")}
                      </th>
                      <th className="px-3 py-2.5 font-medium">
                        {renderSortButton("Last checked", "lastChecked")}
                      </th>
                      <th className="px-3 py-2.5 font-medium">
                        {renderSortButton("Issuer", "issuer")}
                      </th>
                      <th className="px-3 py-2.5 font-medium">
                        {renderSortButton("Notes", "notesLength")}
                      </th>
                      <th className="py-2.5 pl-3 pr-4 sm:pr-5">
                        <span className="sr-only">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  {groupMode === "none"
                    ? renderDomainRows(filteredDomains)
                    : domainGroups.flatMap((group) => [
                        renderGroupHeader(group),
                        ...renderDomainRows(group.allDomains),
                      ])}
                </table>
              </div>
            )}
          </section>
        )}
      </main>

      {selectedUpcomingEmail ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/70 px-4 py-6 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Upcoming certificate alert preview"
        >
          <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-lg bg-white shadow-xl">
            <div className="flex items-start justify-between gap-4 border-b border-zinc-100 px-5 py-4">
              <div className="min-w-0">
                <p className="text-[13px] font-medium text-zinc-500">Planned email preview</p>
                <h2 className="mt-1 truncate text-lg font-semibold text-zinc-950">
                  {selectedUpcomingEmail.subject}
                </h2>
                <p className="mt-1 text-sm text-zinc-500">
                  To {selectedUpcomingEmail.toEmail} · planned{" "}
                  {formatDate(selectedUpcomingEmail.plannedFor)}
                </p>
              </div>
              <button
                ref={modalCloseButtonRef}
                type="button"
                onClick={() => setSelectedUpcomingEmail(null)}
                className="rounded-full p-2 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700"
                aria-label="Close email preview"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="border-b border-zinc-100 bg-zinc-50 px-5 py-3 text-sm text-zinc-600">
              {selectedUpcomingEmail.domains.length > 0
                ? `${pluralize(selectedUpcomingEmail.domains.length, "domain")} inside the ${selectedUpcomingEmail.thresholdDays}-day window.`
                : "No expiring certificates in this alert."}{" "}
              {selectedUpcomingEmail.failedDomains.length > 0
                ? `${pluralize(selectedUpcomingEmail.failedDomains.length, "failed check")} included.`
                : ""}
            </div>
            <iframe
              title="Upcoming certificate alert email body"
              sandbox=""
              srcDoc={selectedUpcomingEmail.html}
              className="h-[68vh] w-full flex-1 bg-white"
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}
