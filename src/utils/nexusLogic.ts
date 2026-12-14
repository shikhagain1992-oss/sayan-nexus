import type {
  ClientRecord,
  CurrencyCode,
  DocumentGroupRecord,
  InvoiceRecord,
  ProjectRecord,
  ProposalRecord,
  TaskRecord,
  TransactionRecord,
  UserAuthorization,
  UserRole,
  VaultDocumentRecord,
  VaultFileKind,
} from '../types/nexus';

export const SUPER_ADMIN_EMAIL_CONST = 'shikhagain1992@gmail.com';

// ============================================================================
// 1. Financial & Double-Entry Accounting Engine
// ============================================================================

export interface FinancialSummary {
  totalIncome: number;
  totalExpenses: number;
  netProfit: number;
  totalTaxCollected: number;
  pendingPayments: number;
  totalDebits: number;
  totalCredits: number;
  isLedgerBalanced: boolean;
}

export function calculateInvoiceTotal(subtotal: number, gstRate: number): {
  subtotal: number;
  taxAmount: number;
  total: number;
} {
  const safeSub = Math.max(0, Number.isFinite(subtotal) ? subtotal : 0);
  const safeRate = Math.min(100, Math.max(0, Number.isFinite(gstRate) ? gstRate : 0));
  const taxAmount = Math.round(safeSub * (safeRate / 100) * 100) / 100;
  const total = Math.round((safeSub + taxAmount) * 100) / 100;
  return { subtotal: safeSub, taxAmount, total };
}

export function computeFinancialSummary(
  transactions: TransactionRecord[],
  invoices: InvoiceRecord[]
): FinancialSummary {
  let totalIncome = 0;
  let totalExpenses = 0;
  let totalTaxCollected = 0;
  let pendingTx = 0;
  let totalDebits = 0;
  let totalCredits = 0;

  for (const tx of transactions) {
    const amt = Math.max(0, Number(tx.amount) || 0);
    const tax = Math.max(0, Number(tx.taxAmount) || 0);
    // In double-entry bookkeeping every posted transaction posts equal debit and credit
    if (tx.debitAccount && tx.creditAccount) {
      totalDebits += amt;
      totalCredits += amt;
    }
    if (tx.type === 'income') {
      if (tx.status === 'pending') {
        pendingTx += amt;
      } else {
        totalIncome += amt;
        totalTaxCollected += tax;
      }
    } else if (tx.type === 'expense') {
      totalExpenses += amt;
    }
  }

  let pendingInvoices = 0;
  for (const inv of invoices) {
    if (inv.status === 'sent' || inv.status === 'overdue') {
      pendingInvoices += Math.max(0, Number(inv.total) || 0);
    }
  }

  const netProfit = Math.round((totalIncome - totalExpenses) * 100) / 100;
  const isLedgerBalanced = Math.abs(totalDebits - totalCredits) < 0.005;

  return {
    totalIncome: Math.round(totalIncome * 100) / 100,
    totalExpenses: Math.round(totalExpenses * 100) / 100,
    netProfit,
    totalTaxCollected: Math.round(totalTaxCollected * 100) / 100,
    pendingPayments: Math.round((pendingTx + pendingInvoices) * 100) / 100,
    totalDebits: Math.round(totalDebits * 100) / 100,
    totalCredits: Math.round(totalCredits * 100) / 100,
    isLedgerBalanced,
  };
}

export function formatCurrency(amount: number, currency: CurrencyCode = 'INR'): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const locale = currency === 'INR' ? 'en-IN' : 'en-US';
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    maximumFractionDigits: 2,
  }).format(safe);
}

// ============================================================================
// 2. Live Dashboard Statistics (100% Real Database Records — Zero Fake Data)
// ============================================================================

export interface DashboardKPIs {
  totalProjects: number;
  completedProjects: number;
  runningProjects: number;
  pendingProjects: number;
  maintenanceRequired: number;
  totalClients: number;
  totalProposalsSent: number;
  acceptedProposals: number;
  rejectedProposals: number;
  totalIncome: number;
  totalExpenses: number;
  pendingPayments: number;
  activeUsers: number;
  documentsUploaded: number;
  tasksCompleted: number;
  githubContributions: number | null;
}

export function computeDashboardKPIs(params: {
  projects: ProjectRecord[];
  clients: ClientRecord[];
  proposals: ProposalRecord[];
  transactions: TransactionRecord[];
  invoices: InvoiceRecord[];
  authorizations: UserAuthorization[];
  documents: VaultDocumentRecord[];
  tasks: TaskRecord[];
  githubContributions?: number | null;
}): DashboardKPIs {
  const fin = computeFinancialSummary(params.transactions, params.invoices);
  const activeDocs = params.documents.filter((d) => !d.isDeleted);
  const activeUsersCount = Math.max(
    1,
    params.authorizations.filter((a) => a.status === 'authorized').length
  );

  return {
    totalProjects: params.projects.length,
    completedProjects: params.projects.filter((p) => p.status === 'completed').length,
    runningProjects: params.projects.filter((p) => p.status === 'running').length,
    pendingProjects: params.projects.filter((p) => p.status === 'pending' || p.status === 'planning').length,
    maintenanceRequired: params.projects.filter((p) => p.status === 'maintenance').length,
    totalClients: params.clients.length,
    totalProposalsSent: params.proposals.filter((p) => p.status !== 'draft').length,
    acceptedProposals: params.proposals.filter((p) => p.status === 'accepted').length,
    rejectedProposals: params.proposals.filter((p) => p.status === 'rejected').length,
    totalIncome: fin.totalIncome,
    totalExpenses: fin.totalExpenses,
    pendingPayments: fin.pendingPayments,
    activeUsers: activeUsersCount,
    documentsUploaded: activeDocs.length,
    tasksCompleted: params.tasks.filter((t) => t.status === 'completed').length,
    githubContributions: params.githubContributions ?? null,
  };
}

// ============================================================================
// 3. Document Vault Logic (Grouping, Non-Overwriting Names, A–Z Sorting)
// ============================================================================

export function resolveUniqueFileName(
  desiredName: string,
  existingNames: string[]
): string {
  const clean = desiredName.trim() || 'untitled';
  const existingSet = new Set(existingNames.map((n) => n.toLowerCase()));
  if (!existingSet.has(clean.toLowerCase())) {
    return clean;
  }

  const lastDot = clean.lastIndexOf('.');
  const base = lastDot > 0 ? clean.slice(0, lastDot) : clean;
  const ext = lastDot > 0 ? clean.slice(lastDot) : '';

  let counter = 2;
  let candidate = `${base} (${counter})${ext}`;
  while (existingSet.has(candidate.toLowerCase())) {
    counter += 1;
    candidate = `${base} (${counter})${ext}`;
  }
  return candidate;
}

export function sortGroupsAlphabetically(
  groups: DocumentGroupRecord[]
): DocumentGroupRecord[] {
  return [...groups].sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true })
  );
}

export function inferFileKind(mimeType: string, fileName: string): VaultFileKind {
  const mime = (mimeType || '').toLowerCase();
  const ext = fileName.split('.').pop()?.toLowerCase() ?? '';
  if (mime.includes('pdf') || ext === 'pdf') return 'pdf';
  if (
    mime.startsWith('image/') ||
    ['jpg', 'jpeg', 'png', 'webp', 'gif', 'svg', 'heic', 'heif', 'avif', 'bmp'].includes(ext)
  ) {
    return 'image';
  }
  if (mime.startsWith('video/') || ['mp4', 'webm', 'mov', 'mkv', 'm4v'].includes(ext)) return 'video';
  if (mime.startsWith('audio/') || ['mp3', 'wav', 'ogg', 'm4a'].includes(ext)) return 'audio';
  if (['zip', 'rar', '7z', 'tar', 'gz'].includes(ext) || mime.includes('zip') || mime.includes('compressed')) return 'archive';
  if (['doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'csv'].includes(ext) || mime.includes('officedocument') || mime.includes('msword')) return 'office';
  return 'other';
}

export function resolveGroupCoverThumbnail(
  group: Pick<DocumentGroupRecord, 'id' | 'thumbnailUrl' | 'previewDataUrl'>,
  groupDocs: Pick<VaultDocumentRecord, 'id' | 'groupId' | 'fileKind' | 'fileUrl' | 'previewDataUrl' | 'isDeleted'>[],
  localThumbByDocId: Record<string, string>
): string | null {
  const activeDocs = groupDocs.filter((d) => d.groupId === group.id && !d.isDeleted);
  for (const doc of activeDocs) {
    if (doc.fileKind === 'image') {
      if (localThumbByDocId[doc.id]) return localThumbByDocId[doc.id];
      if (doc.fileUrl) return doc.fileUrl;
      if (doc.previewDataUrl) return doc.previewDataUrl;
    }
  }
  if (group.thumbnailUrl) return group.thumbnailUrl;
  if (group.previewDataUrl) return group.previewDataUrl;
  for (const doc of activeDocs) {
    if (localThumbByDocId[doc.id]) return localThumbByDocId[doc.id];
    if (doc.previewDataUrl) return doc.previewDataUrl;
  }
  return null;
}

export function deriveGroupNameFromFiles(fileNames: string[]): string {
  const first = (fileNames[0] || '').trim();
  if (!first) return 'Untitled Document';
  const lastDot = first.lastIndexOf('.');
  const stripped = lastDot > 0 ? first.slice(0, lastDot) : first;
  return stripped.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120) || 'Untitled Document';
}

// ============================================================================
// 4. Security, RBAC & Password Strength
// ============================================================================

export function evaluatePasswordStrength(password: string): {
  score: 0 | 1 | 2 | 3 | 4;
  label: 'Very Weak' | 'Weak' | 'Fair' | 'Strong' | 'Very Strong';
  feedback: string[];
} {
  const feedback: string[] = [];
  let score = 0;
  if (password.length >= 8) score += 1;
  else feedback.push('Use at least 8 characters');
  if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score += 1;
  else feedback.push('Mix uppercase and lowercase letters');
  if (/\d/.test(password)) score += 1;
  else feedback.push('Include at least one number');
  if (/[^A-Za-z0-9]/.test(password) && password.length >= 12) score += 1;
  else if (!/[^A-Za-z0-9]/.test(password)) feedback.push('Add a symbol (!@#$%)');

  const labels = ['Very Weak', 'Weak', 'Fair', 'Strong', 'Very Strong'] as const;
  return {
    score: score as 0 | 1 | 2 | 3 | 4,
    label: labels[score],
    feedback,
  };
}

export function isSuperAdminAccount(email: string | null | undefined, emailVerified: boolean): boolean {
  return Boolean(
    emailVerified &&
    email &&
    email.toLowerCase() === SUPER_ADMIN_EMAIL_CONST.toLowerCase()
  );
}

export function hasRolePermission(
  role: UserRole | null,
  customPermissions: string[],
  permission: string
): boolean {
  if (!role) return false;
  if (role === 'super_admin' || role === 'admin') return true;
  if (customPermissions.includes(permission)) return true;
  const defaults: Record<UserRole, string[]> = {
    super_admin: ['*'],
    admin: ['*'],
    manager: ['projects', 'tasks', 'clients', 'proposals', 'vault', 'calendar', 'communication', 'analytics'],
    member: ['projects', 'tasks', 'vault', 'calendar', 'communication'],
    viewer: ['vault_read', 'calendar_read', 'analytics_read'],
  };
  return defaults[role]?.includes(permission) ?? false;
}

export function computeLoginCooldownSeconds(failedAttempts: number): number {
  if (failedAttempts < 3) return 0;
  return Math.min(300, Math.pow(2, failedAttempts - 3) * 15);
}

export function slugifyText(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 140);
}

export function generateSafeDocId(prefix: string): string {
  const cleanPrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 20) || 'doc';
  const rand = Math.random().toString(36).slice(2, 10);
  return `${cleanPrefix}_${Date.now()}_${rand}`;
}

export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/**
 * Validates user- or database-supplied URLs before rendering them in href/src attributes.
 * Allows http:, https:, safe same-page #hash anchors, and safe relative asset paths.
 * Blocks javascript:, vbscript:, and untrusted data: schemes.
 */
export function sanitizeExternalUrl(rawUrl: string | undefined | null): string | null {
  const value = (rawUrl || '').trim();
  if (!value) return null;
  if (value.startsWith('#')) {
    return /^#[a-zA-Z0-9_-]{0,100}$/.test(value) ? value : null;
  }
  if (value.startsWith('./') || (value.startsWith('/') && !value.startsWith('//'))) {
    return value;
  }
  try {
    const parsed = new URL(value);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Normalizes a phone number into E.164 digits (without leading '+') for WhatsApp Cloud API & wa.me links.
 * Automatically prepends defaultCountryCode (91 for India) when a 10-digit local mobile number is entered.
 */
export function normalizeWhatsAppPhone(rawPhone: string, defaultCountryCode = '91'): string | null {
  const digits = (rawPhone || '').replace(/\D/g, '');
  if (!digits) return null;
  const cleaned = digits.startsWith('00') ? digits.slice(2) : digits;
  if (cleaned.length === 10 && defaultCountryCode) {
    return `${defaultCountryCode}${cleaned}`;
  }
  if (cleaned.length === 11 && cleaned.startsWith('0') && defaultCountryCode) {
    return `${defaultCountryCode}${cleaned.slice(1)}`;
  }
  if (cleaned.length >= 8 && cleaned.length <= 15) {
    return cleaned;
  }
  return null;
}

/**
 * Builds a safe https://wa.me/<digits>?text=<encoded> fallback URL for opening WhatsApp directly.
 */
export function buildWhatsAppDeepLink(rawPhone: string, message?: string): string | null {
  const normalized = normalizeWhatsAppPhone(rawPhone);
  if (!normalized) return null;
  const trimmed = (message || '').trim();
  return trimmed
    ? `https://wa.me/${normalized}?text=${encodeURIComponent(trimmed)}`
    : `https://wa.me/${normalized}`;
}

/**
 * Encodes an RFC 2822 plain-text email into Gmail API base64url format with CRLF header sanitization.
 */
export function buildGmailRawMessage(params: {
  to: string;
  subject: string;
  body: string;
  from?: string;
}): string {
  const sanitizeHeader = (v: string) => v.replace(/[\r\n]+/g, ' ').trim();
  const to = sanitizeHeader(params.to);
  if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
    throw new Error('Please enter a valid recipient email address.');
  }
  const subject = sanitizeHeader(params.subject) || '(No subject)';
  const from = params.from ? sanitizeHeader(params.from) : '';
  const body = (params.body || '').replace(/\r?\n/g, '\r\n');

  const lines = [
    ...(from ? [`From: ${from}`] : []),
    `To: ${to}`,
    `Subject: =?UTF-8?B?${encodeUtf8Base64(subject)}?=`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: 8bit',
    '',
    body,
  ];
  const rfc2822 = lines.join('\r\n');
  return encodeUtf8Base64(rfc2822).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function encodeUtf8Base64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

