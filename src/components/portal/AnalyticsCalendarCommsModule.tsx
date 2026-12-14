import React, { useMemo, useState, useRef } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import {
  Download,
  Printer,
  Calendar as CalIcon,
  Plus,
  Send,
  Mic,
  Square,
  Megaphone,
  Search,
} from 'lucide-react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { useNexus } from '../../context/NexusContext';
import { computeFinancialSummary, formatCurrency, generateSafeDocId } from '../../utils/nexusLogic';

interface AnalyticsCalendarCommsModuleProps {
  mode: 'analytics' | 'calendar' | 'communication';
}

const CHART_COLORS = ['#0071E3', '#10B981', '#F59E0B', '#6366F1', '#E11D48'];

export function AnalyticsCalendarCommsModule({ mode }: AnalyticsCalendarCommsModuleProps) {
  const {
    user,
    currency,
    projects,
    tasks,
    clients,
    proposals,
    transactions,
    invoices,
    documents,
    calendarEvents,
    messages,
    refreshWorkspaceData,
    logActivity,
  } = useNexus();

  // Analytics calculations
  const fin = useMemo(() => computeFinancialSummary(transactions, invoices), [transactions, invoices]);

  const projectStatusChart = useMemo(() => {
    const statuses = ['planning', 'running', 'pending', 'maintenance', 'completed'] as const;
    return statuses.map((s) => ({
      name: s.charAt(0).toUpperCase() + s.slice(1),
      value: projects.filter((p) => p.status === s).length,
    }));
  }, [projects]);

  const financeChart = useMemo(
    () => [
      { name: 'Income', amount: fin.totalIncome },
      { name: 'Expenses', amount: fin.totalExpenses },
      { name: 'Pending', amount: fin.pendingPayments },
      { name: 'Net Profit', amount: Math.max(0, fin.netProfit) },
    ],
    [fin]
  );

  // Calendar state
  const [evTitle, setEvTitle] = useState('');
  const [evCategory, setEvCategory] = useState<'meeting' | 'deadline' | 'task' | 'reminder' | 'maintenance'>('meeting');
  const [evDate, setEvDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [evStart, setEvStart] = useState('10:00');
  const [evTimezone, setEvTimezone] = useState(() => Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata');

  // Unified schedule merges custom events + project deadlines + task due dates
  const unifiedEvents = useMemo(() => {
    const combined: { id: string; title: string; date: string; category: string; detail: string }[] = [
      ...calendarEvents.map((e) => ({
        id: e.id,
        title: e.title,
        date: e.date,
        category: e.category,
        detail: `${e.startTime || 'All day'} (${e.timezone})`,
      })),
      ...projects
        .filter((p) => p.deadline)
        .map((p) => ({
          id: `prj_${p.id}`,
          title: `Deadline: ${p.name}`,
          date: p.deadline || '',
          category: 'deadline',
          detail: `Project (${p.status})`,
        })),
      ...tasks
        .filter((t) => t.dueDate)
        .map((t) => ({
          id: `tsk_${t.id}`,
          title: `Task: ${t.title}`,
          date: t.dueDate || '',
          category: 'task',
          detail: `${t.priority.toUpperCase()} · ${t.status}`,
        })),
    ];
    return combined.sort((a, b) => a.date.localeCompare(b.date));
  }, [calendarEvents, projects, tasks]);

  const handleAddEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !evTitle.trim()) return;
    const id = generateSafeDocId('evt');
    await setDoc(doc(db, 'calendarEvents', id), {
      ownerId: user.uid,
      title: evTitle.trim().slice(0, 180),
      category: evCategory,
      date: evDate,
      startTime: evStart,
      endTime: '',
      timezone: evTimezone.slice(0, 60),
      notes: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    setEvTitle('');
    await logActivity('calendar', `Scheduled "${evTitle.trim()}" on ${evDate}`);
    await refreshWorkspaceData();
  };

  const handleExportIcs = () => {
    const lines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//SAYAN NEXUS//Unified Calendar//EN',
      ...unifiedEvents.map((ev) => {
        const dt = ev.date.replace(/-/g, '');
        return `BEGIN:VEVENT\nUID:${ev.id}@sayan-nexus\nDTSTART;VALUE=DATE:${dt}\nSUMMARY:${ev.title}\nDESCRIPTION:${ev.detail}\nEND:VEVENT`;
      }),
      'END:VCALENDAR',
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/calendar;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'sayan-nexus-calendar.ics';
    a.click();
    URL.revokeObjectURL(url);
  };

  // Communication / Chat state
  const [channel, setChannel] = useState('general');
  const [chatText, setChatText] = useState('');
  const [chatSearch, setChatSearch] = useState('');
  const [isAnnouncement, setIsAnnouncement] = useState(false);
  const [recording, setRecording] = useState(false);
  const [voiceUrl, setVoiceUrl] = useState<string | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);

  const visibleMessages = useMemo(() => {
    return messages.filter((m) => {
      if (m.channelId !== channel) return false;
      if (chatSearch.trim()) {
        return m.body.toLowerCase().includes(chatSearch.toLowerCase()) ||
          m.senderName.toLowerCase().includes(chatSearch.toLowerCase());
      }
      return true;
    });
  }, [messages, channel, chatSearch]);

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !chatText.trim()) return;
    const id = generateSafeDocId('chat');
    const mentions = Array.from(chatText.matchAll(/@([a-zA-Z0-9_]+)/g))
      .map((m) => m[1])
      .slice(0, 10);

    await setDoc(doc(db, 'messages', id), {
      ownerId: user.uid,
      channelId: channel,
      senderName: (user.displayName || user.email?.split('@')[0] || 'Member').slice(0, 120),
      body: chatText.trim().slice(0, 2000),
      mentions,
      isAnnouncement,
      createdAt: serverTimestamp(),
    });
    setChatText('');
    setIsAnnouncement(false);
  };

  const handleToggleVoiceRecord = async () => {
    if (recording && recorderRef.current) {
      recorderRef.current.stop();
      setRecording(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      const chunks: BlobPart[] = [];
      rec.ondataavailable = (ev) => chunks.push(ev.data);
      rec.onstop = () => {
        const blob = new Blob(chunks, { type: 'audio/webm' });
        setVoiceUrl(URL.createObjectURL(blob));
        stream.getTracks().forEach((t) => t.stop());
      };
      recorderRef.current = rec;
      rec.start();
      setRecording(true);
    } catch {
      setRecording(false);
    }
  };

  const handleExportAnalyticsCsv = () => {
    const rows = [
      ['Metric', 'Value'],
      ['Total Projects', String(projects.length)],
      ['Total Tasks', String(tasks.length)],
      ['Completed Tasks', String(tasks.filter((t) => t.status === 'completed').length)],
      ['Total Clients', String(clients.length)],
      ['Total Proposals', String(proposals.length)],
      ['Total Income', String(fin.totalIncome)],
      ['Total Expenses', String(fin.totalExpenses)],
      ['Net Profit', String(fin.netProfit)],
      ['Vault Documents', String(documents.filter((d) => !d.isDeleted).length)],
    ];
    const csv = rows.map((r) => r.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'sayan-nexus-analytics-report.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  if (mode === 'analytics') {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-[#0B1324] dark:text-white">
              Analytics &amp; Reporting
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              100% live Firestore metrics across projects, finances, clients, proposals, and documents
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleExportAnalyticsCsv}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0D1528] text-xs font-medium"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV / Excel</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0071E3] text-white text-xs font-medium"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print / PDF Report</span>
            </button>
          </div>
        </div>

        <div className="grid lg:grid-cols-2 gap-6">
          <div className="min-w-0 p-6 rounded-2xl bg-white dark:bg-[#0D1528] border border-slate-200 dark:border-slate-800">
            <h2 className="text-base font-semibold mb-4">Financial Performance ({currency})</h2>
            <div className="w-full h-64 min-w-0">
              <ResponsiveContainer width="100%" height={256} minWidth={0}>
                <BarChart data={financeChart}>
                  <XAxis dataKey="name" stroke="#64748B" fontSize={12} />
                  <YAxis stroke="#64748B" fontSize={12} />
                  <Tooltip />
                  <Bar dataKey="amount" fill="#0071E3" radius={[6, 6, 0, 0]} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="min-w-0 p-6 rounded-2xl bg-white dark:bg-[#0D1528] border border-slate-200 dark:border-slate-800">
            <h2 className="text-base font-semibold mb-4">Project Status Distribution</h2>
            {projects.length === 0 ? (
              <div className="h-64 flex items-center justify-center text-sm text-slate-500">
                Add projects to view live status distribution.
              </div>
            ) : (
              <div className="w-full h-64 min-w-0">
                <ResponsiveContainer width="100%" height={256} minWidth={0}>
                  <PieChart>
                    <Pie data={projectStatusChart} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={85} label isAnimationActive={false}>
                      {projectStatusChart.map((_, idx) => (
                        <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-4 rounded-xl bg-white dark:bg-[#0D1528] border border-slate-200 dark:border-slate-800">
            <p className="text-xs text-slate-500">Proposal Acceptance Rate</p>
            <p className="mt-1 text-xl font-bold font-mono tabular-nums">
              {proposals.length === 0
                ? '0%'
                : `${Math.round((proposals.filter((p) => p.status === 'accepted').length / proposals.length) * 100)}%`}
            </p>
          </div>
          <div className="p-4 rounded-xl bg-white dark:bg-[#0D1528] border border-slate-200 dark:border-slate-800">
            <p className="text-xs text-slate-500">Task Completion Rate</p>
            <p className="mt-1 text-xl font-bold font-mono tabular-nums">
              {tasks.length === 0
                ? '0%'
                : `${Math.round((tasks.filter((t) => t.status === 'completed').length / tasks.length) * 100)}%`}
            </p>
          </div>
          <div className="p-4 rounded-xl bg-white dark:bg-[#0D1528] border border-slate-200 dark:border-slate-800">
            <p className="text-xs text-slate-500">Active &amp; Retained Clients</p>
            <p className="mt-1 text-xl font-bold font-mono tabular-nums">
              {clients.filter((c) => c.stage === 'active' || c.stage === 'retained').length}
            </p>
          </div>
          <div className="p-4 rounded-xl bg-white dark:bg-[#0D1528] border border-slate-200 dark:border-slate-800">
            <p className="text-xs text-slate-500">Net Margin</p>
            <p className="mt-1 text-xl font-bold font-mono tabular-nums">
              {formatCurrency(fin.netProfit, currency)}
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (mode === 'calendar') {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-[#0B1324] dark:text-white">
              Unified Calendar &amp; Scheduling
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Combines meetings, project deadlines, and task due dates · Timezone: {evTimezone}
            </p>
          </div>
          <button
            type="button"
            onClick={handleExportIcs}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0D1528] text-xs font-medium"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Google Calendar (.ics)</span>
          </button>
        </div>

        <form
          onSubmit={handleAddEvent}
          className="p-5 rounded-2xl bg-white dark:bg-[#0D1528] border border-slate-200 dark:border-slate-800 grid sm:grid-cols-2 lg:grid-cols-6 gap-3"
        >
          <input
            type="text"
            required
            value={evTitle}
            onChange={(e) => setEvTitle(e.target.value)}
            placeholder="Event or meeting title"
            className="lg:col-span-2 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm"
          />
          <select
            value={evCategory}
            onChange={(e) => setEvCategory(e.target.value as 'meeting' | 'deadline' | 'task' | 'reminder' | 'maintenance')}
            aria-label="Event category"
            className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm"
          >
            <option value="meeting">Client Meeting</option>
            <option value="deadline">Project Deadline</option>
            <option value="task">Task Schedule</option>
            <option value="reminder">Reminder</option>
            <option value="maintenance">Maintenance</option>
          </select>
          <input
            type="date"
            value={evDate}
            onChange={(e) => setEvDate(e.target.value)}
            aria-label="Event date"
            className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm"
          />
          <input
            type="time"
            value={evStart}
            onChange={(e) => setEvStart(e.target.value)}
            aria-label="Start time"
            className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm"
          />
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#0071E3] text-white text-sm font-medium"
          >
            <Plus className="w-4 h-4" />
            <span>Schedule</span>
          </button>
        </form>

        <div className="p-6 rounded-2xl bg-white dark:bg-[#0D1528] border border-slate-200 dark:border-slate-800">
          {unifiedEvents.length === 0 ? (
            <div className="py-10 text-center">
              <CalIcon className="w-8 h-8 text-slate-400 mx-auto mb-2" />
              <p className="text-sm font-medium">No upcoming events or deadlines</p>
              <p className="mt-1 text-xs text-slate-500">
                Schedule an event above or set deadlines on projects and tasks.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {unifiedEvents.map((ev) => (
                <div key={ev.id} className="py-3.5 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-semibold text-[#0B1324] dark:text-white">{ev.title}</p>
                    <p className="text-xs text-slate-500 capitalize">
                      {ev.category} · {ev.detail}
                    </p>
                  </div>
                  <span className="text-xs font-mono text-slate-600 dark:text-slate-300 whitespace-nowrap">
                    {ev.date}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  // Real-time Internal Communication & Collaboration
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0B1324] dark:text-white">
            Communication &amp; Collaboration
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Real-time Firestore channels, project discussions, @mentions, announcements, and voice notes
          </p>
        </div>
        <div className="relative w-64">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={chatSearch}
            onChange={(e) => setChatSearch(e.target.value)}
            placeholder="Search messages..."
            aria-label="Search communication messages"
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0D1528] text-xs"
          />
        </div>
      </div>

      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-3 p-4 rounded-2xl bg-white dark:bg-[#0D1528] border border-slate-200 dark:border-slate-800 space-y-1">
          <p className="px-2 pb-2 text-xs font-semibold text-slate-500">Channels</p>
          {[
            ['general', 'General Workspace'],
            ['announcements', 'Team Announcements'],
            ['clients', 'Client Comms Log'],
            ...projects.slice(0, 5).map((p) => [`prj_${p.id}`, `Project: ${p.name}`]),
          ].map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setChannel(id)}
              className={`w-full text-left px-3 py-2 rounded-lg text-xs font-medium truncate ${
                channel === id
                  ? 'bg-[#0071E3] text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="lg:col-span-9 rounded-2xl bg-white dark:bg-[#0D1528] border border-slate-200 dark:border-slate-800 flex flex-col min-h-[420px]">
          <div className="flex-1 p-5 space-y-3 overflow-y-auto max-h-[460px]">
            {visibleMessages.length === 0 ? (
              <p className="text-sm text-slate-500 text-center py-12">
                No messages in this channel yet. Start a conversation or tag a teammate with @name.
              </p>
            ) : (
              visibleMessages.map((msg) => (
                <div
                  key={msg.id}
                  className={`p-3.5 rounded-xl border ${
                    msg.isAnnouncement
                      ? 'bg-blue-50/70 dark:bg-blue-950/30 border-blue-200 dark:border-blue-800/50'
                      : 'bg-[#F8FAFC] dark:bg-[#060B18] border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-[#0B1324] dark:text-white flex items-center gap-1.5">
                      {msg.isAnnouncement && <Megaphone className="w-3.5 h-3.5 text-[#0071E3]" />}
                      {msg.senderName}
                    </span>
                    <span className="text-[11px] font-mono text-slate-400">Delivered</span>
                  </div>
                  <p className="mt-1.5 text-sm text-slate-700 dark:text-slate-200 whitespace-pre-wrap">
                    {msg.body}
                  </p>
                </div>
              ))
            )}
          </div>

          {voiceUrl && (
            <div className="px-5 py-2.5 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <audio src={voiceUrl} controls className="h-8" />
              <button
                type="button"
                onClick={() => setVoiceUrl(null)}
                className="text-xs text-slate-500 hover:text-red-500"
              >
                Discard Voice Clip
              </button>
            </div>
          )}

          <form onSubmit={handleSendChat} className="p-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={chatText}
              onChange={(e) => setChatText(e.target.value)}
              placeholder="Write a message (use @name to mention)..."
              className="flex-1 min-w-[200px] px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm"
            />
            <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 px-2">
              <input
                type="checkbox"
                checked={isAnnouncement}
                onChange={(e) => setIsAnnouncement(e.target.checked)}
              />
              <span>Announce</span>
            </label>
            <button
              type="button"
              onClick={handleToggleVoiceRecord}
              aria-label={recording ? 'Stop voice note recording' : 'Record voice note'}
              className={`p-2 rounded-lg border ${
                recording
                  ? 'border-red-500 bg-red-50 text-red-600'
                  : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
              }`}
            >
              {recording ? <Square className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0071E3] text-white text-sm font-medium"
            >
              <Send className="w-4 h-4" />
              <span>Send</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
