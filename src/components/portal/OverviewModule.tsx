import React, { useMemo, useState } from 'react';
import {
  FolderKanban,
  Users,
  FileSignature,
  Wallet,
  HardDrive,
  CheckSquare,
  Calendar,
  MessageSquare,
  Sparkles,
  Globe,
  Shield,
  Plug,
  RefreshCw,
  ChevronDown,
  ChevronUp,
  Wrench,
} from 'lucide-react';
import { useNexus } from '../../context/NexusContext';
import { computeDashboardKPIs, formatCurrency } from '../../utils/nexusLogic';
import type { PortalSection } from '../../types/nexus';

interface OverviewModuleProps {
  onNavigate: (section: PortalSection) => void;
}

const APP_SHORTCUTS: {
  id: PortalSection;
  label: string;
  sub: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'vault', label: 'Vault', sub: 'Photos & docs', icon: HardDrive },
  { id: 'projects', label: 'Projects', sub: 'Work & status', icon: FolderKanban },
  { id: 'tasks', label: 'Tasks', sub: 'To-dos & timer', icon: CheckSquare },
  { id: 'finance', label: 'Finance', sub: 'Ledger & GST', icon: Wallet },
  { id: 'clients', label: 'Clients', sub: 'CRM pipeline', icon: Users },
  { id: 'proposals', label: 'Proposals', sub: 'Quotes & sign', icon: FileSignature },
  { id: 'calendar', label: 'Calendar', sub: 'Dates & .ics', icon: Calendar },
  { id: 'communication', label: 'Chat', sub: 'Team notes', icon: MessageSquare },
  { id: 'ai', label: 'AI Tools', sub: 'Email & alerts', icon: Sparkles },
  { id: 'cms_seo', label: 'Website', sub: 'Photo & blog', icon: Globe },
  { id: 'security_users', label: 'Security', sub: 'Access & logs', icon: Shield },
  { id: 'integrations', label: 'Connect', sub: 'APIs & status', icon: Plug },
];

export function OverviewModule({ onNavigate }: OverviewModuleProps) {
  const {
    user,
    currency,
    loadingData,
    projects,
    tasks,
    clients,
    proposals,
    transactions,
    invoices,
    authorizations,
    documents,
    activityLogs,
    refreshWorkspaceData,
    cmsProfile,
  } = useNexus();

  const [showAllMetrics, setShowAllMetrics] = useState(false);

  const kpis = useMemo(
    () =>
      computeDashboardKPIs({
        projects,
        clients,
        proposals,
        transactions,
        invoices,
        authorizations,
        documents,
        tasks,
        githubContributions: null,
      }),
    [projects, clients, proposals, transactions, invoices, authorizations, documents, tasks]
  );

  const primaryStats = [
    { label: 'Vault Files', value: kpis.documentsUploaded, section: 'vault' as PortalSection },
    { label: 'Projects', value: kpis.totalProjects, section: 'projects' as PortalSection },
    { label: 'Clients', value: kpis.totalClients, section: 'clients' as PortalSection },
    {
      label: 'Income',
      value: formatCurrency(kpis.totalIncome, currency),
      section: 'finance' as PortalSection,
    },
  ];

  const allStats: { label: string; value: string | number; section: PortalSection }[] = [
    { label: 'Total Projects', value: kpis.totalProjects, section: 'projects' },
    { label: 'Completed Projects', value: kpis.completedProjects, section: 'projects' },
    { label: 'Running Projects', value: kpis.runningProjects, section: 'projects' },
    { label: 'Pending Projects', value: kpis.pendingProjects, section: 'projects' },
    { label: 'Total Clients', value: kpis.totalClients, section: 'clients' },
    { label: 'Proposals Sent', value: kpis.totalProposalsSent, section: 'proposals' },
    { label: 'Accepted Proposals', value: kpis.acceptedProposals, section: 'proposals' },
    { label: 'Rejected Proposals', value: kpis.rejectedProposals, section: 'proposals' },
    { label: 'Total Income', value: formatCurrency(kpis.totalIncome, currency), section: 'finance' },
    { label: 'Total Expenses', value: formatCurrency(kpis.totalExpenses, currency), section: 'finance' },
    { label: 'Pending Payments', value: formatCurrency(kpis.pendingPayments, currency), section: 'finance' },
    { label: 'Maintenance', value: kpis.maintenanceRequired, section: 'projects' },
    { label: 'Active Users', value: kpis.activeUsers, section: 'security_users' },
    { label: 'Documents', value: kpis.documentsUploaded, section: 'vault' },
    { label: 'Tasks Done', value: kpis.tasksCompleted, section: 'tasks' },
    {
      label: 'GitHub',
      value: cmsProfile?.githubUsername ? `@${cmsProfile.githubUsername}` : 'Not Linked',
      section: 'cms_seo',
    },
  ];

  const firstName = user?.displayName?.split(' ')[0] || 'Sayan';

  return (
    <div className="space-y-7">
      {/* Minimal Greeting */}
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-neutral-900 dark:text-white">
            Welcome, {firstName}
          </h1>
          <p className="text-xs sm:text-sm text-neutral-500 dark:text-neutral-400 mt-0.5">
            Choose a workspace tool below
          </p>
        </div>
        <button
          type="button"
          onClick={refreshWorkspaceData}
          disabled={loadingData}
          aria-label="Refresh workspace data"
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-black/[0.08] dark:border-white/[0.1] bg-white dark:bg-[#111827] text-xs font-medium text-neutral-700 dark:text-neutral-200 hover:border-[#0071E3] disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loadingData ? 'animate-spin' : ''}`} />
          <span>Sync</span>
        </button>
      </div>

      {/* 1-TAP CLEAN APP LAUNCHER (Immediately obvious on mobile & desktop!) */}
      <section aria-label="Workspace tools">
        <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 gap-3">
          {APP_SHORTCUTS.map((app) => {
            const Icon = app.icon;
            return (
              <button
                key={app.id}
                type="button"
                onClick={() => onNavigate(app.id)}
                className="p-3.5 sm:p-4 rounded-2xl bg-white dark:bg-[#111827] border border-black/[0.06] dark:border-white/[0.08] hover:border-[#0071E3] dark:hover:border-[#0A84FF] transition-colors flex flex-col items-center text-center"
              >
                <div className="w-10 h-10 rounded-xl bg-[#0071E3]/10 dark:bg-[#0A84FF]/15 text-[#0071E3] dark:text-[#0A84FF] flex items-center justify-center mb-2">
                  <Icon className="w-5 h-5" />
                </div>
                <span className="text-xs sm:text-sm font-medium text-neutral-900 dark:text-white">
                  {app.label}
                </span>
                <span className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5 hidden sm:block">
                  {app.sub}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Essential Live Summary + Clean Expandable All-16 Metrics */}
      <section aria-label="Live metrics" className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-neutral-900 dark:text-white">
            Live Summary
          </h2>
          <button
            type="button"
            onClick={() => setShowAllMetrics((v) => !v)}
            className="inline-flex items-center gap-1 text-xs font-medium text-[#0071E3] dark:text-[#0A84FF] hover:underline"
          >
            <span>{showAllMetrics ? 'Show less' : 'All 16 metrics'}</span>
            {showAllMetrics ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {(showAllMetrics ? allStats : primaryStats).map((item) => (
            <button
              key={item.label}
              type="button"
              onClick={() => onNavigate(item.section)}
              className="text-left p-4 rounded-2xl bg-white dark:bg-[#111827] border border-black/[0.06] dark:border-white/[0.08] hover:border-[#0071E3] transition-colors"
            >
              <p className="text-xs text-neutral-500 dark:text-neutral-400 truncate">{item.label}</p>
              <p className="mt-1.5 text-lg sm:text-xl font-semibold font-mono tabular-nums text-neutral-900 dark:text-white truncate">
                {item.value}
              </p>
            </button>
          ))}
        </div>
      </section>

      {/* Maintenance Alert & Minimal Activity Feed */}
      {kpis.maintenanceRequired > 0 && (
        <button
          type="button"
          onClick={() => onNavigate('projects')}
          className="w-full p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/50 flex items-center gap-3 text-xs text-amber-900 dark:text-amber-200 text-left"
        >
          <Wrench className="w-4 h-4 shrink-0" />
          <span>{kpis.maintenanceRequired} project(s) need maintenance review.</span>
        </button>
      )}

      {activityLogs.length > 0 && (
        <section className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#111827] border border-black/[0.06] dark:border-white/[0.08]">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold text-neutral-900 dark:text-white">
              Recent Activity
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('security_users')}
              className="text-xs font-medium text-[#0071E3] dark:text-[#0A84FF] hover:underline"
            >
              View all
            </button>
          </div>
          <ul className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
            {activityLogs.slice(0, 5).map((log) => (
              <li key={log.id} className="py-2.5 flex items-center justify-between gap-3">
                <span className="text-xs text-neutral-800 dark:text-neutral-200 truncate">{log.action}</span>
                <span className="text-[11px] text-neutral-400 shrink-0">{log.module}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
