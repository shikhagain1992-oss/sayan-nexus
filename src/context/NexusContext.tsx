import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType, signOut, SUPER_ADMIN_EMAIL } from '../lib/firebase';
import { isSuperAdminAccount } from '../utils/nexusLogic';
import type {
  ActivityLogRecord,
  AutomationRuleRecord,
  BackupRecord,
  BankAccountRecord,
  BlogPostRecord,
  CalendarEventRecord,
  ChatMessageRecord,
  ClientRecord,
  ContactMessageRecord,
  CurrencyCode,
  DocumentGroupRecord,
  EmailWhitelistEntry,
  InvoiceRecord,
  LanguageCode,
  ProjectRecord,
  ProposalRecord,
  RegistrationRequest,
  TaskRecord,
  TransactionRecord,
  UserAuthorization,
  UserPreferencesRecord,
  UserRole,
  VaultDocumentRecord,
  VaultFolderRecord,
  WebsiteContentRecord,
} from '../types/nexus';

interface NexusContextValue {
  // Auth & RBAC
  user: User | null;
  authReady: boolean;
  isAuthorized: boolean;
  isSuperAdmin: boolean;
  isAdmin: boolean;
  userRole: UserRole | null;
  userPermissions: string[];
  myAuthRecord: UserAuthorization | null;
  myRegRequest: RegistrationRequest | null;
  refreshAuthState: () => Promise<void>;
  logout: () => Promise<void>;

  // Preferences & Theme
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  language: LanguageCode;
  setLanguage: (lang: LanguageCode) => void;
  currency: CurrencyCode;
  setCurrency: (cur: CurrencyCode) => void;
  accentColor: string;
  density: 'comfortable' | 'compact';
  linkedWorkspaceEmail: string;
  preferences: UserPreferencesRecord | null;
  savePreferences: (partial: Partial<UserPreferencesRecord>) => Promise<void>;

  // Public CMS & Blog
  cmsProfile: WebsiteContentRecord | null;
  publicBlogs: BlogPostRecord[];
  refreshPublicContent: () => Promise<void>;

  // Private Business Data (Loaded ONLY when authorized!)
  loadingData: boolean;
  projects: ProjectRecord[];
  tasks: TaskRecord[];
  clients: ClientRecord[];
  proposals: ProposalRecord[];
  transactions: TransactionRecord[];
  accounts: BankAccountRecord[];
  invoices: InvoiceRecord[];
  folders: VaultFolderRecord[];
  documentGroups: DocumentGroupRecord[];
  documents: VaultDocumentRecord[];
  calendarEvents: CalendarEventRecord[];
  messages: ChatMessageRecord[];
  activityLogs: ActivityLogRecord[];
  backups: BackupRecord[];
  automationRules: AutomationRuleRecord[];
  allBlogs: BlogPostRecord[];
  contactMessages: ContactMessageRecord[];
  authorizations: UserAuthorization[];
  whitelist: EmailWhitelistEntry[];
  registrationRequests: RegistrationRequest[];
  refreshWorkspaceData: () => Promise<void>;
  logActivity: (module: string, action: string, severity?: 'info' | 'warning' | 'security') => Promise<void>;
}

const NexusContext = createContext<NexusContextValue | null>(null);

const ACCENT_MAP: Record<string, string> = {
  blue: '#0071E3',
  indigo: '#4F46E5',
  emerald: '#059669',
  slate: '#334155',
  crimson: '#E11D48',
};

function safeGetStorage(key: string): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSetStorage(key: string, value: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Ignore storage quota or iframe privacy restrictions
  }
}

export function NexusProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [myAuthRecord, setMyAuthRecord] = useState<UserAuthorization | null>(null);
  const [myRegRequest, setMyRegRequest] = useState<RegistrationRequest | null>(null);

  // Theme & UI preferences
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const saved = safeGetStorage('sayan_nexus_theme');
    if (saved === 'dark' || saved === 'light') return saved;
    return 'light';
  });
  const [language, setLanguageState] = useState<LanguageCode>(() => {
    const saved = safeGetStorage('sayan_nexus_lang');
    if (saved === 'bn' || saved === 'en') return saved;
    return 'en';
  });
  const [currency, setCurrencyState] = useState<CurrencyCode>('INR');
  const [accentColor, setAccentColor] = useState<string>('blue');
  const [density, setDensity] = useState<'comfortable' | 'compact'>('comfortable');
  const [linkedWorkspaceEmail, setLinkedWorkspaceEmailState] = useState<string>('');
  const [preferences, setPreferences] = useState<UserPreferencesRecord | null>(null);

  // Public CMS & Blogs
  const [cmsProfile, setCmsProfile] = useState<WebsiteContentRecord | null>(null);
  const [publicBlogs, setPublicBlogs] = useState<BlogPostRecord[]>([]);

  // Private Data
  const [loadingData, setLoadingData] = useState(false);
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [tasks, setTasks] = useState<TaskRecord[]>([]);
  const [clients, setClients] = useState<ClientRecord[]>([]);
  const [proposals, setProposals] = useState<ProposalRecord[]>([]);
  const [transactions, setTransactions] = useState<TransactionRecord[]>([]);
  const [accounts, setAccounts] = useState<BankAccountRecord[]>([]);
  const [invoices, setInvoices] = useState<InvoiceRecord[]>([]);
  const [folders, setFolders] = useState<VaultFolderRecord[]>([]);
  const [documentGroups, setDocumentGroups] = useState<DocumentGroupRecord[]>([]);
  const [documents, setDocuments] = useState<VaultDocumentRecord[]>([]);
  const [calendarEvents, setCalendarEvents] = useState<CalendarEventRecord[]>([]);
  const [messages, setMessages] = useState<ChatMessageRecord[]>([]);
  const [activityLogs, setActivityLogs] = useState<ActivityLogRecord[]>([]);
  const [backups, setBackups] = useState<BackupRecord[]>([]);
  const [automationRules, setAutomationRules] = useState<AutomationRuleRecord[]>([]);
  const [allBlogs, setAllBlogs] = useState<BlogPostRecord[]>([]);
  const [contactMessages, setContactMessages] = useState<ContactMessageRecord[]>([]);
  const [authorizations, setAuthorizations] = useState<UserAuthorization[]>([]);
  const [whitelist, setWhitelist] = useState<EmailWhitelistEntry[]>([]);
  const [registrationRequests, setRegistrationRequests] = useState<RegistrationRequest[]>([]);

  // Sync theme & accent CSS tokens cleanly
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    safeSetStorage('sayan_nexus_theme', theme);
  }, [theme]);

  useEffect(() => {
    const hex = ACCENT_MAP[accentColor] || ACCENT_MAP.blue;
    document.documentElement.style.setProperty('--accent-primary', hex);
  }, [accentColor]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const setLanguage = useCallback((lang: LanguageCode) => {
    setLanguageState(lang);
    safeSetStorage('sayan_nexus_lang', lang);
  }, []);

  const setCurrency = useCallback((cur: CurrencyCode) => {
    setCurrencyState(cur);
  }, []);

  // Load public CMS content & published blogs
  const refreshPublicContent = useCallback(async () => {
    try {
      const cmsSnap = await getDoc(doc(db, 'websiteContent', 'main'));
      if (cmsSnap.exists()) {
        setCmsProfile({ id: cmsSnap.id, ...(cmsSnap.data() as WebsiteContentRecord) });
      }
    } catch {
      // Safe fallback to defaults if not configured yet
    }
    try {
      const blogQ = query(
        collection(db, 'blogPosts'),
        where('status', '==', 'published'),
        limit(12)
      );
      const snap = await getDocs(blogQ);
      setPublicBlogs(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<BlogPostRecord, 'id'>) })));
    } catch {
      // Ignore if index/empty
    }
  }, []);

  useEffect(() => {
    refreshPublicContent();
  }, [refreshPublicContent]);

  // Derived authorization roles
  const isSuperAdmin = Boolean(user && isSuperAdminAccount(user.email, user.emailVerified));
  const isAuthorized = Boolean(
    isSuperAdmin || (user?.emailVerified && myAuthRecord?.status === 'authorized')
  );
  const userRole: UserRole | null = isSuperAdmin
    ? 'super_admin'
    : myAuthRecord?.status === 'authorized'
      ? myAuthRecord.role
      : null;
  const isAdmin = userRole === 'super_admin' || userRole === 'admin';
  const userPermissions = isSuperAdmin ? ['*'] : myAuthRecord?.permissions ?? [];

  // Resolve Auth + RBAC status
  const resolveUserAuthorization = useCallback(async (currentUser: User | null) => {
    if (!currentUser) {
      setMyAuthRecord(null);
      setMyRegRequest(null);
      return;
    }

    // Ensure user profile doc exists if verified
    if (currentUser.emailVerified) {
      try {
        const userRef = doc(db, 'users', currentUser.uid);
        const existingSnap = await getDoc(userRef);
        if (!existingSnap.exists()) {
          await setDoc(userRef, {
            uid: currentUser.uid,
            email: currentUser.email || '',
            displayName: currentUser.displayName || currentUser.email?.split('@')[0] || 'User',
            photoURL: currentUser.photoURL || '',
            lastLoginAt: serverTimestamp(),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch {
        // Non-blocking profile sync
      }
    }

    // Load authorization doc
    try {
      const authSnap = await getDoc(doc(db, 'userAuthorizations', currentUser.uid));
      if (authSnap.exists()) {
        setMyAuthRecord({ id: authSnap.id, ...(authSnap.data() as UserAuthorization) });
      } else if (isSuperAdminAccount(currentUser.email, currentUser.emailVerified)) {
        // Bootstrap Super Admin authorization record cleanly
        const bootstrapData = {
          uid: currentUser.uid,
          email: SUPER_ADMIN_EMAIL,
          displayName: currentUser.displayName || 'Sayan Gain',
          role: 'super_admin' as const,
          status: 'authorized' as const,
          permissions: ['*'],
          grantedBy: 'system_bootstrap',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        try {
          await setDoc(doc(db, 'userAuthorizations', currentUser.uid), bootstrapData);
          setMyAuthRecord({ id: currentUser.uid, ...bootstrapData });
        } catch {
          setMyAuthRecord({
            id: currentUser.uid,
            uid: currentUser.uid,
            email: SUPER_ADMIN_EMAIL,
            displayName: currentUser.displayName || 'Sayan Gain',
            role: 'super_admin',
            status: 'authorized',
            permissions: ['*'],
            grantedBy: 'system_bootstrap',
          });
        }
      } else {
        setMyAuthRecord(null);
      }
    } catch {
      setMyAuthRecord(null);
    }

    // Load pending registration request if any
    try {
      const reqSnap = await getDoc(doc(db, 'registrationRequests', currentUser.uid));
      if (reqSnap.exists()) {
        setMyRegRequest({ id: reqSnap.id, ...(reqSnap.data() as RegistrationRequest) });
      } else {
        setMyRegRequest(null);
      }
    } catch {
      setMyRegRequest(null);
    }

    // Load saved user preferences
    try {
      const prefSnap = await getDoc(doc(db, 'userPreferences', currentUser.uid));
      if (prefSnap.exists()) {
        const pref = prefSnap.data() as UserPreferencesRecord;
        setPreferences(pref);
        if (pref.theme === 'dark' || pref.theme === 'light') setTheme(pref.theme);
        if (pref.language === 'en' || pref.language === 'bn') setLanguageState(pref.language);
        if (pref.currency) setCurrencyState(pref.currency);
        if (pref.accentColor) setAccentColor(pref.accentColor);
        if (pref.density) setDensity(pref.density);
        setLinkedWorkspaceEmailState(pref.linkedWorkspaceEmail || '');
      }
    } catch {
      // Defaults remain active
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      setUser(fbUser);
      await resolveUserAuthorization(fbUser);
      setAuthReady(true);
    });
    return unsub;
  }, [resolveUserAuthorization]);

  const refreshAuthState = useCallback(async () => {
    if (auth.currentUser) {
      await auth.currentUser.reload();
      setUser(auth.currentUser);
      await resolveUserAuthorization(auth.currentUser);
    }
  }, [resolveUserAuthorization]);

  const logout = useCallback(async () => {
    await signOut(auth);
    setProjects([]);
    setTasks([]);
    setClients([]);
    setProposals([]);
    setTransactions([]);
    setAccounts([]);
    setInvoices([]);
    setFolders([]);
    setDocumentGroups([]);
    setDocuments([]);
    setCalendarEvents([]);
    setMessages([]);
    setActivityLogs([]);
    setBackups([]);
    setAutomationRules([]);
    setAllBlogs([]);
    setContactMessages([]);
    setAuthorizations([]);
    setWhitelist([]);
    setRegistrationRequests([]);
  }, []);

  // Automatic Session Timeout (Configurable in User Preferences)
  const lastActivityRef = useRef<number>(Date.now());
  useEffect(() => {
    if (!user) return;
    const timeoutMins = preferences?.sessionTimeoutMins || 60;
    const bump = () => {
      lastActivityRef.current = Date.now();
    };
    window.addEventListener('pointerdown', bump);
    window.addEventListener('keydown', bump);
    const interval = window.setInterval(() => {
      if (Date.now() - lastActivityRef.current > timeoutMins * 60 * 1000) {
        logout();
      }
    }, 30000);
    return () => {
      window.removeEventListener('pointerdown', bump);
      window.removeEventListener('keydown', bump);
      window.clearInterval(interval);
    };
  }, [user, preferences?.sessionTimeoutMins, logout]);

  // Save User Preferences to Firestore
  const savePreferences = useCallback(
    async (partial: Partial<UserPreferencesRecord>) => {
      if (!user) return;
      const merged: UserPreferencesRecord = {
        ownerId: user.uid,
        theme: partial.theme ?? theme,
        accentColor: partial.accentColor ?? accentColor,
        density: partial.density ?? density,
        language: partial.language ?? language,
        currency: partial.currency ?? currency,
        dateFormat: partial.dateFormat ?? preferences?.dateFormat ?? 'DD MMM YYYY',
        sidebarCompact: partial.sidebarCompact ?? preferences?.sidebarCompact ?? false,
        widgetOrder: partial.widgetOrder ?? preferences?.widgetOrder ?? [
          'projects',
          'finance',
          'clients',
          'tasks',
          'vault',
          'github',
        ],
        sessionTimeoutMins: Math.min(
          240,
          Math.max(5, Number(partial.sessionTimeoutMins ?? preferences?.sessionTimeoutMins ?? 60) || 60)
        ),
        linkedWorkspaceEmail: (
          partial.linkedWorkspaceEmail !== undefined
            ? partial.linkedWorkspaceEmail
            : preferences?.linkedWorkspaceEmail ?? linkedWorkspaceEmail
        )
          .trim()
          .slice(0, 200),
        updatedAt: serverTimestamp(),
      };
      setPreferences(merged);
      setTheme(merged.theme);
      setAccentColor(merged.accentColor);
      setDensity(merged.density);
      setLanguage(merged.language);
      setCurrencyState(merged.currency);
      setLinkedWorkspaceEmailState(merged.linkedWorkspaceEmail || '');

      try {
        await setDoc(doc(db, 'userPreferences', user.uid), merged);
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `userPreferences/${user.uid}`);
      }
    },
    [user, theme, accentColor, density, language, currency, linkedWorkspaceEmail, preferences, setLanguage]
  );

  // Activity Log writer
  const logActivity = useCallback(
    async (module: string, action: string, severity: 'info' | 'warning' | 'security' = 'info') => {
      if (!user || !isAuthorized) return;
      const logId = `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      try {
        await setDoc(doc(db, 'activityLogs', logId), {
          ownerId: user.uid,
          actorEmail: user.email || 'authorized@sayan-nexus',
          module: module.slice(0, 60),
          action: action.slice(0, 240),
          severity,
          createdAt: serverTimestamp(),
        });
      } catch {
        // Non-blocking audit write
      }
    },
    [user, isAuthorized]
  );

  // Load all Private Business Collections (strictly gated by authReady && isAuthorized!)
  const refreshWorkspaceData = useCallback(async () => {
    if (!authReady || !user || !isAuthorized) return;
    setLoadingData(true);
    try {
      const fetchList = async <T extends { id: string }>(colName: string, maxRows = 100): Promise<T[]> => {
        try {
          const snap = await getDocs(query(collection(db, colName), limit(maxRows)));
          return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<T, 'id'>) }) as T);
        } catch (err) {
          console.warn(`Could not read ${colName}:`, err);
          return [];
        }
      };

      const [
        projList,
        taskList,
        clientList,
        propList,
        txList,
        accList,
        invList,
        foldList,
        groupList,
        docList,
        calList,
        ruleList,
        blogList,
      ] = await Promise.all([
        fetchList<ProjectRecord>('projects'),
        fetchList<TaskRecord>('tasks'),
        fetchList<ClientRecord>('clients'),
        fetchList<ProposalRecord>('proposals'),
        fetchList<TransactionRecord>('transactions'),
        fetchList<BankAccountRecord>('accounts'),
        fetchList<InvoiceRecord>('invoices'),
        fetchList<VaultFolderRecord>('folders'),
        fetchList<DocumentGroupRecord>('documentGroups'),
        fetchList<VaultDocumentRecord>('documents', 200),
        fetchList<CalendarEventRecord>('calendarEvents'),
        fetchList<AutomationRuleRecord>('automationRules'),
        fetchList<BlogPostRecord>('blogPosts'),
      ]);

      setProjects(projList);
      setTasks(taskList);
      setClients(clientList);
      setProposals(propList);
      setTransactions(txList);
      setAccounts(accList);
      setInvoices(invList);
      setFolders(foldList);
      setDocumentGroups(groupList);
      setDocuments(docList);
      setCalendarEvents(calList);
      setAutomationRules(ruleList);
      setAllBlogs(blogList);

      if (isAdmin) {
        const [logs, bks, contacts] = await Promise.all([
          fetchList<ActivityLogRecord>('activityLogs', 100),
          fetchList<BackupRecord>('backups', 50),
          fetchList<ContactMessageRecord>('contactMessages', 100),
        ]);
        setActivityLogs(logs);
        setBackups(bks);
        setContactMessages(contacts);
      }

      if (isSuperAdmin) {
        const [auths, wl, reqs] = await Promise.all([
          fetchList<UserAuthorization & { id: string }>('userAuthorizations', 100),
          fetchList<EmailWhitelistEntry & { id: string }>('emailWhitelist', 100),
          fetchList<RegistrationRequest & { id: string }>('registrationRequests', 100),
        ]);
        setAuthorizations(auths);
        setWhitelist(wl);
        setRegistrationRequests(reqs);
      }
    } finally {
      setLoadingData(false);
    }
  }, [authReady, user, isAuthorized, isAdmin, isSuperAdmin]);

  useEffect(() => {
    if (authReady && user && isAuthorized) {
      refreshWorkspaceData();
    }
  }, [authReady, user, isAuthorized, refreshWorkspaceData]);

  // Real-time listener strictly for internal Chat Messages (bounded by limit(80))
  useEffect(() => {
    if (!authReady || !user || !isAuthorized) return;
    const q = query(collection(db, 'messages'), orderBy('createdAt', 'asc'), limit(80));
    const unsub = onSnapshot(
      q,
      (snap) => {
        setMessages(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ChatMessageRecord, 'id'>) }))
        );
      },
      (err) => {
        console.warn('Chat subscription error:', err);
      }
    );
    return unsub;
  }, [authReady, user, isAuthorized]);

  return (
    <NexusContext.Provider
      value={{
        user,
        authReady,
        isAuthorized,
        isSuperAdmin,
        isAdmin,
        userRole,
        userPermissions,
        myAuthRecord,
        myRegRequest,
        refreshAuthState,
        logout,
        theme,
        toggleTheme,
        language,
        setLanguage,
        currency,
        setCurrency,
        accentColor,
        density,
        linkedWorkspaceEmail,
        preferences,
        savePreferences,
        cmsProfile,
        publicBlogs,
        refreshPublicContent,
        loadingData,
        projects,
        tasks,
        clients,
        proposals,
        transactions,
        accounts,
        invoices,
        folders,
        documentGroups,
        documents,
        calendarEvents,
        messages,
        activityLogs,
        backups,
        automationRules,
        allBlogs,
        contactMessages,
        authorizations,
        whitelist,
        registrationRequests,
        refreshWorkspaceData,
        logActivity,
      }}
    >
      {children}
    </NexusContext.Provider>
  );
}

export function useNexus() {
  const ctx = useContext(NexusContext);
  if (!ctx) throw new Error('useNexus must be used within NexusProvider');
  return ctx;
}
