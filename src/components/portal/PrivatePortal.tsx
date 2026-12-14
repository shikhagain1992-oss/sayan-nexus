import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  LayoutDashboard,
  HardDrive,
  FolderKanban,
  CheckSquare,
  Users,
  FileSignature,
  Wallet,
  BarChart3,
  Calendar,
  MessageSquare,
  Sparkles,
  Globe,
  Shield,
  Plug,
  Sliders,
  Search,
  LogOut,
  LogIn,
  ArrowLeft,
  Sun,
  Moon,
  Grid2x2,
  X,
  UserCircle2,
} from 'lucide-react';
import { useNexus } from '../../context/NexusContext';
import { fetchNexusApi } from '../../lib/apiClient';
import { trackPageView } from '../../lib/analytics';
import { buildVirtualPagePath } from '../../utils/analyticsLogic';
import { BrandLogo } from '../common/BrandLogo';
import { OverviewModule } from './OverviewModule';
import { DocumentVaultModule } from './DocumentVaultModule';
import { ProjectsTasksModule } from './ProjectsTasksModule';
import { ClientsProposalsModule } from './ClientsProposalsModule';
import { FinanceBankingModule } from './FinanceBankingModule';
import { AnalyticsCalendarCommsModule } from './AnalyticsCalendarCommsModule';
import { AiCmsSeoModule } from './AiCmsSeoModule';
import { AdminSecurityIntegrationsModule } from './AdminSecurityIntegrationsModule';
import type { PortalSection } from '../../types/nexus';

interface PrivatePortalProps {
  onBackToPortfolio: () => void;
}

interface NavItem {
  id: PortalSection;
  label: string;
  shortLabel: string;
  group: 'Core' | 'Business' | 'Studio' | 'System';
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'overview', label: 'Home', shortLabel: 'Home', group: 'Core', icon: LayoutDashboard },
  { id: 'vault', label: 'Vault', shortLabel: 'Vault', group: 'Core', icon: HardDrive },
  { id: 'projects', label: 'Projects', shortLabel: 'Projects', group: 'Core', icon: FolderKanban },
  { id: 'tasks', label: 'Tasks', shortLabel: 'Tasks', group: 'Core', icon: CheckSquare },
  { id: 'clients', label: 'Clients', shortLabel: 'Clients', group: 'Business', icon: Users },
  { id: 'proposals', label: 'Proposals', shortLabel: 'Proposals', group: 'Business', icon: FileSignature },
  { id: 'finance', label: 'Finance', shortLabel: 'Finance', group: 'Business', icon: Wallet },
  { id: 'analytics', label: 'Analytics', shortLabel: 'Analytics', group: 'Business', icon: BarChart3 },
  { id: 'calendar', label: 'Calendar', shortLabel: 'Calendar', group: 'Studio', icon: Calendar },
  { id: 'communication', label: 'Chat', shortLabel: 'Chat', group: 'Studio', icon: MessageSquare },
  { id: 'ai', label: 'AI Tools', shortLabel: 'AI', group: 'Studio', icon: Sparkles },
  { id: 'cms_seo', label: 'Website CMS', shortLabel: 'CMS', group: 'Studio', icon: Globe },
  { id: 'security_users', label: 'Security & Users', shortLabel: 'Security', group: 'System', icon: Shield },
  { id: 'integrations', label: 'Integrations', shortLabel: 'Connect', group: 'System', icon: Plug },
  { id: 'customize', label: 'Preferences', shortLabel: 'Theme', group: 'System', icon: Sliders },
];

const NAV_GROUPS: ('Core' | 'Business' | 'Studio' | 'System')[] = ['Core', 'Business', 'Studio', 'System'];

const MOBILE_BOTTOM_TABS: { id: PortalSection; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'overview', label: 'Home', icon: LayoutDashboard },
  { id: 'vault', label: 'Vault', icon: HardDrive },
  { id: 'tasks', label: 'Tasks', icon: CheckSquare },
  { id: 'finance', label: 'Finance', icon: Wallet },
];

export function PrivatePortal({ onBackToPortfolio }: PrivatePortalProps) {
  const {
    user,
    userRole,
    theme,
    toggleTheme,
    density,
    logout,
    projects,
    tasks,
    clients,
    proposals,
    documentGroups,
  } = useNexus();

  const [section, setSection] = useState<PortalSection>('overview');
  const [allAppsOpen, setAllAppsOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);

  useEffect(() => {
    const label = NAV_ITEMS.find((i) => i.id === section)?.label || section;
    trackPageView(buildVirtualPagePath('portal', section), `SAYAN NEXUS — ${label}`);
  }, [section]);

  // Global & AI-Powered Search Modal (Cmd+K / Ctrl+K)
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [aiSearchResult, setAiSearchResult] = useState<{ summary: string; matchedIds: string[] } | null>(null);
  const [aiSearching, setAiSearching] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((v) => !v);
      } else if (e.key === 'Escape') {
        setSearchOpen(false);
        setAllAppsOpen(false);
        setAccountMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const searchableItems = useMemo(() => {
    return [
      ...projects.map((p) => ({ id: p.id, type: 'Project', title: p.name, section: 'projects' as PortalSection })),
      ...tasks.map((t) => ({ id: t.id, type: 'Task', title: t.title, section: 'tasks' as PortalSection })),
      ...clients.map((c) => ({ id: c.id, type: 'Client', title: `${c.name} (${c.company || c.email})`, section: 'clients' as PortalSection })),
      ...proposals.map((p) => ({ id: p.id, type: 'Proposal', title: p.title, section: 'proposals' as PortalSection })),
      ...documentGroups.filter((g) => !g.isDeleted).map((g) => ({ id: g.id, type: 'Vault', title: g.name, section: 'vault' as PortalSection })),
    ];
  }, [projects, tasks, clients, proposals, documentGroups]);

  const localMatches = useMemo(() => {
    if (!searchQuery.trim()) return searchableItems.slice(0, 8);
    const q = searchQuery.toLowerCase();
    return searchableItems.filter(
      (i) => i.title.toLowerCase().includes(q) || i.type.toLowerCase().includes(q)
    );
  }, [searchableItems, searchQuery]);

  const handleRunAiSearch = async () => {
    if (!searchQuery.trim()) return;
    setAiSearching(true);
    try {
      const resp = await fetchNexusApi<{ summary: string; matchedIds: string[] }>('/api/ai/search', {
        method: 'POST',
        requireAuth: true,
        body: { query: searchQuery, items: searchableItems },
      });
      if (resp.ok && resp.data) {
        setAiSearchResult(resp.data);
      } else if (resp.error) {
        setAiSearchResult({ summary: resp.error, matchedIds: [] });
      }
    } finally {
      setAiSearching(false);
    }
  };

  const mainScrollRef = useRef<HTMLElement | null>(null);

  const navigateTo = (target: PortalSection) => {
    setSection(target);
    setAllAppsOpen(false);
    setAccountMenuOpen(false);
    mainScrollRef.current?.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  };

  const handleSwitchAccount = async () => {
    setAccountMenuOpen(false);
    setAllAppsOpen(false);
    await logout();
  };

  const activeNav = NAV_ITEMS.find((i) => i.id === section);

  return (
    <div className="h-dvh w-full overflow-hidden bg-[#F5F5F7] dark:bg-[#090D16] text-neutral-900 dark:text-neutral-100 flex">
      {/* Minimal Grouped Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col w-60 shrink-0 h-full border-r border-[#E5E7EB] dark:border-[#1E293B] bg-white dark:bg-[#0E1420] no-print">
        <div className="h-16 px-5 shrink-0 flex items-center border-b border-[#E5E7EB] dark:border-[#1E293B]">
          <BrandLogo />
        </div>

        <nav aria-label="Portal modules" className="flex-1 px-3 py-4 space-y-5 overflow-y-auto scroll-120">
          {NAV_GROUPS.map((group) => (
            <div key={group}>
              <p className="px-3 mb-1.5 text-[11px] font-medium uppercase tracking-wider text-neutral-400 dark:text-neutral-500">
                {group}
              </p>
              <div className="space-y-0.5">
                {NAV_ITEMS.filter((item) => item.group === group).map((item) => {
                  const Icon = item.icon;
                  const active = section === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => navigateTo(item.id)}
                      className={`w-full flex items-center gap-2.5 px-3 rounded-xl text-sm font-medium press-120 whitespace-nowrap ${
                        density === 'compact' ? 'py-1.5' : 'py-2'
                      } ${
                        active
                          ? 'bg-[#0071E3] text-white'
                          : 'text-neutral-600 dark:text-neutral-300 hover:bg-[#F3F4F6] dark:hover:bg-[#161F33]'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="p-3 shrink-0 border-t border-[#E5E7EB] dark:border-[#1E293B] space-y-1">
          <button
            type="button"
            onClick={onBackToPortfolio}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-neutral-600 dark:text-neutral-300 hover:bg-[#F3F4F6] dark:hover:bg-[#161F33] press-120"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Public Portfolio</span>
          </button>
          <button
            type="button"
            onClick={handleSwitchAccount}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-neutral-600 dark:text-neutral-300 hover:bg-[#F3F4F6] dark:hover:bg-[#161F33] press-120"
          >
            <LogIn className="w-4 h-4" />
            <span>Switch Account / Login</span>
          </button>
          <button
            type="button"
            onClick={logout}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 press-120"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main App Column (dedicated 120Hz scroll viewport — zero sticky/fixed overlap) */}
      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        {/* Top Bar: normal flex child (never sticky) with crisp solid surface */}
        <header className="h-14 sm:h-16 shrink-0 px-4 sm:px-6 border-b border-[#E5E7EB] dark:border-[#1E293B] bg-white dark:bg-[#090D16] flex items-center justify-between gap-3 z-20 no-print">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => navigateTo('overview')}
              className="lg:hidden focus-visible:outline-none press-120"
              aria-label="Portal Home"
            >
              <BrandLogo compact />
            </button>
            <span className="text-base font-semibold tracking-tight text-neutral-900 dark:text-white truncate">
              {activeNav?.label}
            </span>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label="Search workspace"
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-xl border border-black/[0.07] dark:border-white/[0.1] bg-[#F5F5F7] dark:bg-[#111827] text-xs text-neutral-600 dark:text-neutral-300 hover:border-[#0071E3]"
            >
              <Search className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Search</span>
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle color theme"
              className="p-2 rounded-xl border border-black/[0.07] dark:border-white/[0.1] bg-white dark:bg-[#111827] text-neutral-700 dark:text-neutral-200"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            {/* Explicit Account / Login Menu (Visible on Phone & Desktop!) */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setAccountMenuOpen((v) => !v)}
                aria-label="Account and Login options"
                aria-expanded={accountMenuOpen}
                className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl border border-black/[0.07] dark:border-white/[0.1] bg-white dark:bg-[#111827] text-xs font-medium text-neutral-800 dark:text-neutral-100"
              >
                <UserCircle2 className="w-4 h-4 text-[#0071E3] dark:text-[#0A84FF]" />
                <span className="hidden sm:inline max-w-[110px] truncate">
                  {user?.displayName?.split(' ')[0] || user?.email?.split('@')[0] || 'Account'}
                </span>
              </button>

              {accountMenuOpen && (
                <div className="absolute right-0 mt-2 w-60 rounded-2xl bg-white dark:bg-[#111827] border border-black/[0.08] dark:border-white/[0.1] shadow-xl p-2 z-50">
                  <div className="px-3 py-2 border-b border-black/[0.06] dark:border-white/[0.08] mb-1">
                    <p className="text-xs font-semibold text-neutral-900 dark:text-white truncate">
                      {user?.displayName || 'Signed In'}
                    </p>
                    <p className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate">
                      {user?.email}
                    </p>
                    {userRole && (
                      <p className="text-[10px] font-mono uppercase text-[#0071E3] dark:text-[#0A84FF] mt-0.5">
                        {userRole.replace('_', ' ')}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={onBackToPortfolio}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Public Portfolio</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleSwitchAccount}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-[#0071E3] dark:text-[#0A84FF] hover:bg-blue-50 dark:hover:bg-blue-950/30"
                  >
                    <LogIn className="w-3.5 h-3.5" />
                    <span>Switch Account / Login</span>
                  </button>
                  <button
                    type="button"
                    onClick={logout}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Sign Out</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Dedicated 120Hz Scrollable Workspace Pane (no isolate SaveLayer, no overlapping fixed bars) */}
        <main
          ref={mainScrollRef}
          className="flex-1 overflow-y-auto overflow-x-hidden scroll-120 bg-[#F5F5F7] dark:bg-[#090D16]"
        >
          <div key={section} className="p-4 sm:p-6 lg:p-8 max-w-6xl w-full mx-auto view-enter-120">
            {section === 'overview' && <OverviewModule onNavigate={navigateTo} />}
            {section === 'vault' && <DocumentVaultModule />}
            {section === 'projects' && <ProjectsTasksModule initialTab="projects" />}
            {section === 'tasks' && <ProjectsTasksModule initialTab="tasks" />}
            {section === 'clients' && <ClientsProposalsModule initialTab="clients" />}
            {section === 'proposals' && <ClientsProposalsModule initialTab="proposals" />}
            {section === 'finance' && <FinanceBankingModule />}
            {section === 'analytics' && <AnalyticsCalendarCommsModule mode="analytics" />}
            {section === 'calendar' && <AnalyticsCalendarCommsModule mode="calendar" />}
            {section === 'communication' && <AnalyticsCalendarCommsModule mode="communication" />}
            {section === 'ai' && <AiCmsSeoModule mode="ai" />}
            {section === 'cms_seo' && <AiCmsSeoModule mode="cms_seo" />}
            {section === 'security_users' && <AdminSecurityIntegrationsModule mode="security_users" />}
            {section === 'integrations' && <AdminSecurityIntegrationsModule mode="integrations" />}
            {section === 'customize' && <AdminSecurityIntegrationsModule mode="customize" />}
          </div>
        </main>

        {/* MOBILE BOTTOM TAB BAR: normal flex sibling at bottom (zero fixed-position overlap!) */}
        <nav
          aria-label="Mobile quick navigation"
          className="lg:hidden shrink-0 bg-white dark:bg-[#0E1420] border-t border-[#E5E7EB] dark:border-[#1E293B] px-2 pt-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] grid grid-cols-5 gap-1 z-20 no-print"
        >
          {MOBILE_BOTTOM_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = section === tab.id && !allAppsOpen;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => navigateTo(tab.id)}
                className={`flex flex-col items-center justify-center py-1.5 rounded-xl press-120 ${
                  active
                    ? 'text-[#0071E3] dark:text-[#0A84FF]'
                    : 'text-neutral-500 dark:text-neutral-400'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="text-[11px] font-medium mt-0.5">{tab.label}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setAllAppsOpen((v) => !v)}
            aria-expanded={allAppsOpen}
            className={`flex flex-col items-center justify-center py-1.5 rounded-xl press-120 ${
              allAppsOpen
                ? 'text-[#0071E3] dark:text-[#0A84FF]'
                : 'text-neutral-500 dark:text-neutral-400'
            }`}
          >
            <Grid2x2 className="w-5 h-5" />
            <span className="text-[11px] font-medium mt-0.5">All</span>
          </button>
        </nav>
      </div>

      {/* MOBILE "ALL MODULES" CLEAN VISUAL APP SHEET */}
      {allAppsOpen && (
        <div
          className="lg:hidden fixed inset-0 z-50 bg-black/55 flex items-end"
          role="dialog"
          aria-modal="true"
          aria-label="All portal tools"
          onClick={() => setAllAppsOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full bg-white dark:bg-[#111827] rounded-t-3xl p-5 pb-8 max-h-[85vh] overflow-y-auto space-y-5"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-neutral-900 dark:text-white">All Tools</h2>
              <button
                type="button"
                onClick={() => setAllAppsOpen(false)}
                aria-label="Close all tools"
                className="p-2 rounded-xl text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {NAV_GROUPS.map((group) => (
              <div key={group} className="space-y-2">
                <p className="text-[11px] font-medium uppercase tracking-wider text-neutral-400">
                  {group}
                </p>
                <div className="grid grid-cols-3 gap-2.5">
                  {NAV_ITEMS.filter((i) => i.group === group).map((item) => {
                    const Icon = item.icon;
                    const active = section === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => navigateTo(item.id)}
                        className={`flex flex-col items-center justify-center p-3 rounded-2xl border text-center transition-colors ${
                          active
                            ? 'bg-[#0071E3] text-white border-[#0071E3]'
                            : 'bg-[#F5F5F7] dark:bg-[#0B1220] text-neutral-800 dark:text-neutral-200 border-black/[0.05] dark:border-white/[0.06]'
                        }`}
                      >
                        <Icon className="w-5 h-5 mb-1.5" />
                        <span className="text-xs font-medium leading-tight">{item.shortLabel}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}

            <div className="pt-3 border-t border-black/[0.06] dark:border-white/[0.08] grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={onBackToPortfolio}
                className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl border border-black/[0.08] dark:border-white/[0.1] text-xs font-medium"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Portfolio</span>
              </button>
              <button
                type="button"
                onClick={handleSwitchAccount}
                className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-neutral-900 dark:bg-white text-white dark:text-neutral-900 text-xs font-medium"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>Switch Login</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Global & AI-Powered Search Modal */}
      {searchOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/60 flex items-start justify-center pt-16 sm:pt-20 p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setSearchOpen(false)}
        >
          <div
            className="w-full max-w-xl bg-white dark:bg-[#111827] border border-black/[0.08] dark:border-white/[0.1] rounded-2xl overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-3.5 border-b border-black/[0.06] dark:border-white/[0.08] flex items-center gap-2">
              <Search className="w-4 h-4 text-neutral-400" />
              <input
                type="search"
                autoFocus
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setAiSearchResult(null);
                }}
                placeholder="Find anything in Vault, Projects, Tasks, Clients..."
                className="flex-1 bg-transparent text-sm focus:outline-none"
              />
              <button
                type="button"
                onClick={handleRunAiSearch}
                disabled={aiSearching || !searchQuery.trim()}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0071E3] text-white text-xs font-medium disabled:opacity-50"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{aiSearching ? '...' : 'AI'}</span>
              </button>
            </div>

            {aiSearchResult && (
              <div className="px-4 py-3 bg-blue-50/70 dark:bg-blue-950/30 border-b border-blue-200 dark:border-blue-800/50 text-xs text-blue-900 dark:text-blue-200">
                {aiSearchResult.summary}
              </div>
            )}

            <div className="max-h-72 overflow-y-auto divide-y divide-black/[0.05] dark:divide-white/[0.06]">
              {localMatches.length === 0 ? (
                <p className="p-6 text-xs text-neutral-500 text-center">
                  No matching items found.
                </p>
              ) : (
                localMatches.map((item) => (
                  <button
                    key={`${item.type}_${item.id}`}
                    type="button"
                    onClick={() => {
                      navigateTo(item.section);
                      setSearchOpen(false);
                    }}
                    className="w-full px-4 py-3 text-left hover:bg-neutral-50 dark:hover:bg-neutral-800/60 flex items-center justify-between gap-4"
                  >
                    <span className="text-sm font-medium truncate">{item.title}</span>
                    <span className="text-xs text-neutral-400 shrink-0">{item.type}</span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
