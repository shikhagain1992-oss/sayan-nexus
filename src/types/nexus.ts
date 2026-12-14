export type UserRole = 'super_admin' | 'admin' | 'manager' | 'member' | 'viewer';
export type AuthStatus = 'authorized' | 'revoked';
export type ProjectStatus = 'planning' | 'running' | 'pending' | 'maintenance' | 'completed';
export type TaskPriority = 'low' | 'medium' | 'high' | 'urgent';
export type TaskStatus = 'todo' | 'in_progress' | 'review' | 'completed';
export type ClientStage = 'lead' | 'contacted' | 'proposal' | 'active' | 'retained';
export type ProposalStatus = 'draft' | 'sent' | 'accepted' | 'rejected' | 'expired';
export type TransactionType = 'income' | 'expense' | 'transfer';
export type PaymentMethod = 'upi' | 'bank_transfer' | 'card' | 'cash' | 'gateway';
export type TransactionStatus = 'paid' | 'pending' | 'reconciled';
export type InvoiceStatus = 'draft' | 'sent' | 'paid' | 'overdue';
export type VaultFileKind = 'pdf' | 'image' | 'office' | 'video' | 'audio' | 'archive' | 'other';
export type CurrencyCode = 'INR' | 'USD' | 'EUR' | 'GBP';
export type LanguageCode = 'en' | 'bn';

export const FIELD_LIMITS = {
  id: 128,
  name: 160,
  title: 200,
  email: 200,
  shortText: 400,
  notes: 2000,
  blogContent: 15000,
  tagsMax: 15,
} as const;

export interface UserAuthorization {
  id?: string;
  uid: string;
  email: string;
  displayName?: string;
  role: UserRole;
  status: AuthStatus;
  permissions: string[];
  grantedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface EmailWhitelistEntry {
  id?: string;
  email: string;
  role: Exclude<UserRole, 'super_admin'>;
  addedBy: string;
  createdAt?: unknown;
}

export interface RegistrationRequest {
  id?: string;
  uid: string;
  email: string;
  displayName: string;
  reason: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ProjectRecord {
  id: string;
  ownerId: string;
  name: string;
  clientName?: string;
  description?: string;
  status: ProjectStatus;
  progress: number;
  budget: number;
  spent: number;
  deadline?: string;
  githubUrl?: string;
  liveUrl?: string;
  tags?: string[];
  team?: string[];
  notes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SubtaskItem {
  id: string;
  title: string;
  done: boolean;
}

export interface TaskRecord {
  id: string;
  ownerId: string;
  title: string;
  description?: string;
  projectId?: string;
  priority: TaskPriority;
  status: TaskStatus;
  dueDate?: string;
  recurring?: 'none' | 'daily' | 'weekly' | 'monthly';
  assignee?: string;
  trackedSeconds: number;
  labels?: string[];
  subtasks?: SubtaskItem[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ClientRecord {
  id: string;
  ownerId: string;
  name: string;
  company?: string;
  email: string;
  phone?: string;
  stage: ClientStage;
  leadSource?: string;
  rating: number;
  totalValue?: number;
  followUpDate?: string;
  notes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ProposalRecord {
  id: string;
  ownerId: string;
  title: string;
  clientName: string;
  clientEmail?: string;
  template?: string;
  status: ProposalStatus;
  currency: CurrencyCode;
  totalAmount: number;
  expiryDate?: string;
  summary?: string;
  revision: number;
  signedAuditHash?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TransactionRecord {
  id: string;
  ownerId: string;
  type: TransactionType;
  title: string;
  amount: number;
  taxAmount?: number;
  currency: CurrencyCode;
  category: string;
  accountName?: string;
  debitAccount: string;
  creditAccount: string;
  paymentMethod: PaymentMethod;
  referenceId?: string;
  status: TransactionStatus;
  date: string;
  recurring?: 'none' | 'monthly' | 'quarterly' | 'yearly';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface BankAccountRecord {
  id: string;
  ownerId: string;
  name: string;
  bankName: string;
  accountType: 'checking' | 'savings' | 'upi' | 'business' | 'wallet';
  currency: CurrencyCode;
  balance: number;
  upiId?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface InvoiceRecord {
  id: string;
  ownerId: string;
  invoiceNumber: string;
  clientName: string;
  subtotal: number;
  gstRate: number;
  total: number;
  currency: CurrencyCode;
  status: InvoiceStatus;
  dueDate: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface VaultFolderRecord {
  id: string;
  ownerId: string;
  name: string;
  parentId?: string;
  category: string;
  isSensitive: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DocumentGroupRecord {
  id: string;
  ownerId: string;
  name: string;
  folderId?: string;
  category: string;
  tags?: string[];
  isSensitive: boolean;
  isDeleted: boolean;
  fileCount: number;
  thumbnailUrl?: string;
  previewDataUrl?: string;
  shareToken?: string;
  shareRevoked?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface VaultDocumentRecord {
  id: string;
  ownerId: string;
  groupId: string;
  folderId?: string;
  originalFileName: string;
  displayName: string;
  mimeType: string;
  fileKind: VaultFileKind;
  sizeBytes: number;
  storageProvider: 'cloudinary' | 'firestore_sync' | 'reference' | 'local_preview';
  fileUrl?: string;
  previewDataUrl?: string;
  isSensitive: boolean;
  isDeleted: boolean;
  tags?: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CalendarEventRecord {
  id: string;
  ownerId: string;
  title: string;
  category: 'meeting' | 'deadline' | 'task' | 'reminder' | 'maintenance';
  date: string;
  startTime?: string;
  endTime?: string;
  timezone: string;
  notes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ChatMessageRecord {
  id: string;
  ownerId: string;
  channelId: string;
  senderName: string;
  body: string;
  mentions?: string[];
  isAnnouncement: boolean;
  createdAt?: unknown;
}

export interface ActivityLogRecord {
  id: string;
  ownerId: string;
  actorEmail: string;
  module: string;
  action: string;
  severity: 'info' | 'warning' | 'security';
  createdAt?: unknown;
}

export interface BackupRecord {
  id: string;
  ownerId: string;
  label: string;
  encrypted: boolean;
  recordCount: number;
  checksumSha256: string;
  createdAt?: unknown;
}

export interface AutomationRuleRecord {
  id: string;
  ownerId: string;
  name: string;
  trigger: string;
  action: string;
  requiresApproval: boolean;
  enabled: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface WebsiteContentRecord {
  id?: string;
  section: string;
  heroTitle?: string;
  heroSubtitle?: string;
  aboutBioEn?: string;
  aboutBioBn?: string;
  profilePhotoUrl?: string;
  githubUsername?: string;
  metaTitle?: string;
  metaDescription?: string;
  keywords?: string;
  updatedBy: string;
  updatedAt?: unknown;
}

export interface BlogPostRecord {
  id: string;
  ownerId: string;
  title: string;
  slug: string;
  excerpt?: string;
  content: string;
  language: LanguageCode;
  status: 'draft' | 'scheduled' | 'published';
  publishDate?: string;
  version: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ContactMessageRecord {
  id: string;
  name: string;
  email: string;
  subject: string;
  message: string;
  status: 'unread' | 'read' | 'replied';
  createdAt?: unknown;
}

export interface UserPreferencesRecord {
  ownerId: string;
  theme: 'light' | 'dark';
  accentColor: string;
  density: 'comfortable' | 'compact';
  language: LanguageCode;
  currency: CurrencyCode;
  dateFormat?: string;
  sidebarCompact?: boolean;
  widgetOrder?: string[];
  sessionTimeoutMins?: number;
  linkedWorkspaceEmail?: string;
  updatedAt?: unknown;
}

export interface PortfolioProject {
  id: string;
  name: string;
  tagline: string;
  description: string;
  status: 'Live' | 'Active Development' | 'Architecture Preview' | 'Coming Soon';
  category: string;
  image?: string;
  technologies: string[];
  features: string[];
  architectureHighlights: string[];
  githubUrl: string;
  liveUrl: string;
}

export type PortalSection =
  | 'overview'
  | 'vault'
  | 'projects'
  | 'tasks'
  | 'clients'
  | 'proposals'
  | 'finance'
  | 'analytics'
  | 'calendar'
  | 'communication'
  | 'ai'
  | 'cms_seo'
  | 'security_users'
  | 'integrations'
  | 'customize';
