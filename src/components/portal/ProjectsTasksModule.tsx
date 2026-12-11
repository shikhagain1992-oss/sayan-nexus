import React, { useState, useEffect } from 'react';
import {
  Plus,
  Play,
  Square,
  Download,
  CheckCircle2,
  Circle,
  Trash2,
  Columns,
  List,
  Github,
} from 'lucide-react';
import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { useNexus } from '../../context/NexusContext';
import { formatCurrency, formatDuration, generateSafeDocId, sanitizeExternalUrl } from '../../utils/nexusLogic';
import type { ProjectRecord, ProjectStatus, TaskPriority, TaskRecord, TaskStatus } from '../../types/nexus';

interface ProjectsTasksModuleProps {
  initialTab: 'projects' | 'tasks';
}

export function ProjectsTasksModule({ initialTab }: ProjectsTasksModuleProps) {
  const { user, currency, projects, tasks, refreshWorkspaceData, logActivity } = useNexus();

  const [tab, setTab] = useState<'projects' | 'tasks'>(initialTab);
  const [viewMode, setViewMode] = useState<'kanban' | 'list'>('kanban');

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  // Project Form State
  const [pName, setPName] = useState('');
  const [pClient, setPClient] = useState('');
  const [pBudget, setPBudget] = useState('0');
  const [pDeadline, setPDeadline] = useState('');
  const [pGithub, setPGithub] = useState('');
  const [pStatus, setPStatus] = useState<ProjectStatus>('running');
  const [pDesc, setPDesc] = useState('');

  // Task Form State
  const [tTitle, setTTitle] = useState('');
  const [tProjectId, setTProjectId] = useState('');
  const [tPriority, setTPriority] = useState<TaskPriority>('medium');
  const [tDueDate, setTDueDate] = useState('');
  const [tRecurring, setTRecurring] = useState<'none' | 'daily' | 'weekly' | 'monthly'>('none');
  const [tAssignee, setTAssignee] = useState('');
  const [tSubtasksRaw, setTSubtasksRaw] = useState('');

  // Live Task Stopwatch Timer
  const [activeTimerTaskId, setActiveTimerTaskId] = useState<string | null>(null);
  const [elapsedLive, setElapsedLive] = useState(0);

  useEffect(() => {
    if (!activeTimerTaskId) return;
    const id = window.setInterval(() => setElapsedLive((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [activeTimerTaskId]);

  const handleToggleTimer = async (task: TaskRecord) => {
    if (activeTimerTaskId === task.id) {
      const nextSeconds = (task.trackedSeconds || 0) + elapsedLive;
      setActiveTimerTaskId(null);
      setElapsedLive(0);
      await updateDoc(doc(db, 'tasks', task.id), {
        trackedSeconds: nextSeconds,
        updatedAt: serverTimestamp(),
      });
      await refreshWorkspaceData();
    } else {
      setActiveTimerTaskId(task.id);
      setElapsedLive(0);
    }
  };

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !pName.trim()) return;
    const id = generateSafeDocId('prj');
    await setDoc(doc(db, 'projects', id), {
      ownerId: user.uid,
      name: pName.trim().slice(0, 160),
      clientName: pClient.trim().slice(0, 140),
      description: pDesc.trim().slice(0, 2000),
      status: pStatus,
      progress: pStatus === 'completed' ? 100 : 10,
      budget: Math.max(0, Number(pBudget) || 0),
      spent: 0,
      deadline: pDeadline,
      githubUrl: pGithub.trim().slice(0, 400),
      liveUrl: '',
      tags: [],
      team: [user.displayName || 'Sayan Gain'],
      notes: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    setPName('');
    setPClient('');
    setPDesc('');
    setPBudget('0');
    setPGithub('');
    await logActivity('projects', `Created project "${pName.trim()}"`);
    await refreshWorkspaceData();
  };

  const handleProjectStatusChange = async (project: ProjectRecord, nextStatus: ProjectStatus) => {
    await updateDoc(doc(db, 'projects', project.id), {
      status: nextStatus,
      progress: nextStatus === 'completed' ? 100 : project.progress,
      updatedAt: serverTimestamp(),
    });
    await refreshWorkspaceData();
  };

  const handleProjectProgress = async (project: ProjectRecord, progress: number) => {
    await updateDoc(doc(db, 'projects', project.id), {
      progress: Math.min(100, Math.max(0, progress)),
      updatedAt: serverTimestamp(),
    });
    await refreshWorkspaceData();
  };

  const handleDeleteProject = async (project: ProjectRecord) => {
    await deleteDoc(doc(db, 'projects', project.id));
    await logActivity('projects', `Deleted project "${project.name}"`, 'warning');
    await refreshWorkspaceData();
  };

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !tTitle.trim()) return;
    const id = generateSafeDocId('tsk');
    const subtasks = tSubtasksRaw
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 15)
      .map((title, idx) => ({ id: `st_${idx}`, title, done: false }));

    await setDoc(doc(db, 'tasks', id), {
      ownerId: user.uid,
      title: tTitle.trim().slice(0, 200),
      description: '',
      projectId: tProjectId,
      priority: tPriority,
      status: 'todo',
      dueDate: tDueDate,
      recurring: tRecurring,
      assignee: (tAssignee.trim() || user.displayName || 'Sayan Gain').slice(0, 120),
      trackedSeconds: 0,
      labels: [],
      subtasks,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    setTTitle('');
    setTSubtasksRaw('');
    await logActivity('tasks', `Created task "${tTitle.trim()}"`);
    await refreshWorkspaceData();
  };

  const handleTaskStatusChange = async (task: TaskRecord, status: TaskStatus) => {
    await updateDoc(doc(db, 'tasks', task.id), {
      status,
      updatedAt: serverTimestamp(),
    });
    await refreshWorkspaceData();
  };

  const handleToggleSubtask = async (task: TaskRecord, subtaskId: string) => {
    const nextSubs = (task.subtasks || []).map((st) =>
      st.id === subtaskId ? { ...st, done: !st.done } : st
    );
    await updateDoc(doc(db, 'tasks', task.id), {
      subtasks: nextSubs,
      updatedAt: serverTimestamp(),
    });
    await refreshWorkspaceData();
  };

  const handleExportProjectReport = () => {
    const rows = [
      ['Project Name', 'Client', 'Status', 'Progress %', 'Budget', 'Spent', 'Deadline'],
      ...projects.map((p) => [
        p.name,
        p.clientName || '',
        p.status,
        String(p.progress),
        String(p.budget),
        String(p.spent),
        p.deadline || '',
      ]),
    ];
    const csv = rows.map((r) => r.map((v) => `"${v.replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sayan-nexus-projects-report.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const projectCols: { key: ProjectStatus; label: string }[] = [
    { key: 'planning', label: 'Planning' },
    { key: 'running', label: 'Running' },
    { key: 'pending', label: 'Pending' },
    { key: 'maintenance', label: 'Maintenance' },
    { key: 'completed', label: 'Completed' },
  ];

  const taskCols: { key: TaskStatus; label: string }[] = [
    { key: 'todo', label: 'To Do' },
    { key: 'in_progress', label: 'In Progress' },
    { key: 'review', label: 'Review' },
    { key: 'completed', label: 'Completed' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0B1324] dark:text-white">
            {tab === 'projects' ? 'Project & Maintenance Management' : 'Task & Time Management'}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Kanban boards, budgets, recurring subtasks, live stopwatch tracking, and CSV reports
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex p-1 rounded-lg bg-slate-200/70 dark:bg-[#0D1528] border border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setTab('projects')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md ${
                tab === 'projects' ? 'bg-white dark:bg-[#0A84FF] text-[#0B1324] dark:text-white' : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Projects ({projects.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('tasks')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md ${
                tab === 'tasks' ? 'bg-white dark:bg-[#0A84FF] text-[#0B1324] dark:text-white' : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Tasks ({tasks.length})
            </button>
          </div>

          <button
            type="button"
            onClick={() => setViewMode((v) => (v === 'kanban' ? 'list' : 'kanban'))}
            aria-label="Toggle Kanban or List view"
            className="p-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0D1528]"
          >
            {viewMode === 'kanban' ? <List className="w-4 h-4" /> : <Columns className="w-4 h-4" />}
          </button>

          {tab === 'projects' && (
            <button
              type="button"
              onClick={handleExportProjectReport}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0D1528] text-xs font-medium"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>
          )}
        </div>
      </div>

      {tab === 'projects' ? (
        <div className="space-y-6">
          <form
            onSubmit={handleCreateProject}
            className="p-5 rounded-2xl bg-white dark:bg-[#0D1528] border border-slate-200 dark:border-slate-800 grid sm:grid-cols-2 lg:grid-cols-6 gap-3"
          >
            <input
              type="text"
              required
              value={pName}
              onChange={(e) => setPName(e.target.value)}
              placeholder="Project name"
              className="lg:col-span-2 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm"
            />
            <input
              type="text"
              value={pClient}
              onChange={(e) => setPClient(e.target.value)}
              placeholder="Client name"
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm"
            />
            <input
              type="number"
              min="0"
              value={pBudget}
              onChange={(e) => setPBudget(e.target.value)}
              placeholder="Budget"
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm font-mono"
            />
            <input
              type="date"
              value={pDeadline}
              onChange={(e) => setPDeadline(e.target.value)}
              aria-label="Project deadline"
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm"
            />
            <select
              value={pStatus}
              onChange={(e) => setPStatus(e.target.value as ProjectStatus)}
              aria-label="Project status"
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm"
            >
              {projectCols.map((c) => (
                <option key={c.key} value={c.key}>
                  {c.label}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={pDesc}
              onChange={(e) => setPDesc(e.target.value)}
              placeholder="Scope / notes..."
              className="sm:col-span-2 lg:col-span-3 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm"
            />
            <input
              type="url"
              value={pGithub}
              onChange={(e) => setPGithub(e.target.value)}
              placeholder="GitHub repository URL"
              className="lg:col-span-2 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm"
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#0071E3] text-white text-sm font-medium hover:bg-[#005BB5]"
            >
              <Plus className="w-4 h-4" />
              <span>Add Project</span>
            </button>
          </form>

          {projects.length === 0 ? (
            <div className="p-10 rounded-2xl bg-white dark:bg-[#0D1528] border border-slate-200 dark:border-slate-800 text-center">
              <p className="text-sm font-medium text-[#0B1324] dark:text-white">No projects created yet</p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Add your first client or internal project above to populate the Kanban board and dashboard statistics.
              </p>
            </div>
          ) : viewMode === 'kanban' ? (
            <div className="grid md:grid-cols-3 xl:grid-cols-5 gap-4">
              {projectCols.map((col) => {
                const colProjects = projects.filter((p) => p.status === col.key);
                return (
                  <div
                    key={col.key}
                    className="p-3.5 rounded-2xl bg-slate-100/80 dark:bg-[#0A1122] border border-slate-200 dark:border-slate-800 space-y-3"
                  >
                    <div className="flex items-center justify-between px-1">
                      <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-200">{col.label}</h3>
                      <span className="text-xs font-mono text-slate-500">{colProjects.length}</span>
                    </div>
                    {colProjects.map((p) => (
                      <div
                        key={p.id}
                        className="p-3.5 rounded-xl bg-white dark:bg-[#0D1528] border border-slate-200 dark:border-slate-800 space-y-2.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-sm font-semibold text-[#0B1324] dark:text-white leading-snug">
                            {p.name}
                          </p>
                          <button
                            type="button"
                            onClick={() => handleDeleteProject(p)}
                            aria-label={`Delete ${p.name}`}
                            className="text-slate-400 hover:text-red-500"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {p.clientName || 'Internal'} · {formatCurrency(p.budget, currency)}
                        </p>
                        <div>
                          <div className="flex justify-between text-[11px] font-mono text-slate-500 mb-1">
                            <span>Progress</span>
                            <span>{p.progress}%</span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={100}
                            value={p.progress}
                            onChange={(e) => handleProjectProgress(p, Number(e.target.value))}
                            aria-label={`${p.name} progress percentage`}
                            className="w-full accent-[#0071E3]"
                          />
                        </div>
                        <div className="flex items-center justify-between gap-2 pt-1">
                          <select
                            value={p.status}
                            onChange={(e) => handleProjectStatusChange(p, e.target.value as ProjectStatus)}
                            aria-label={`Change status for ${p.name}`}
                            className="text-xs px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-transparent"
                          >
                            {projectCols.map((c) => (
                              <option key={c.key} value={c.key}>
                                {c.label}
                              </option>
                            ))}
                          </select>
                          {sanitizeExternalUrl(p.githubUrl) && (
                            <a
                              href={sanitizeExternalUrl(p.githubUrl)!}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label={`GitHub repo for ${p.name}`}
                              className="text-slate-400 hover:text-[#0071E3]"
                            >
                              <Github className="w-4 h-4" />
                            </a>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="overflow-x-auto rounded-2xl bg-white dark:bg-[#0D1528] border border-slate-200 dark:border-slate-800">
              <table className="w-full text-sm text-left">
                <thead className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                  <tr>
                    <th className="py-3 px-4">Project</th>
                    <th className="py-3 px-4">Client</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Budget</th>
                    <th className="py-3 px-4 text-right">Progress</th>
                    <th className="py-3 px-4">Deadline</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {projects.map((p) => (
                    <tr key={p.id}>
                      <td className="py-3 px-4 font-medium">{p.name}</td>
                      <td className="py-3 px-4 text-slate-500">{p.clientName || '—'}</td>
                      <td className="py-3 px-4 capitalize">{p.status}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">{formatCurrency(p.budget, currency)}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">{p.progress}%</td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-500">{p.deadline || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          <form
            onSubmit={handleCreateTask}
            className="p-5 rounded-2xl bg-white dark:bg-[#0D1528] border border-slate-200 dark:border-slate-800 grid sm:grid-cols-2 lg:grid-cols-6 gap-3"
          >
            <input
              type="text"
              required
              value={tTitle}
              onChange={(e) => setTTitle(e.target.value)}
              placeholder="Task title"
              className="lg:col-span-2 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm"
            />
            <select
              value={tProjectId}
              onChange={(e) => setTProjectId(e.target.value)}
              aria-label="Linked project"
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm"
            >
              <option value="">General Task</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <select
              value={tPriority}
              onChange={(e) => setTPriority(e.target.value as TaskPriority)}
              aria-label="Task priority"
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm"
            >
              <option value="low">Low Priority</option>
              <option value="medium">Medium Priority</option>
              <option value="high">High Priority</option>
              <option value="urgent">Urgent</option>
            </select>
            <input
              type="date"
              value={tDueDate}
              onChange={(e) => setTDueDate(e.target.value)}
              aria-label="Due date"
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm"
            />
            <select
              value={tRecurring}
              onChange={(e) => setTRecurring(e.target.value as 'none' | 'daily' | 'weekly' | 'monthly')}
              aria-label="Recurring schedule"
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm"
            >
              <option value="none">One-time</option>
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
              <option value="monthly">Monthly</option>
            </select>
            <input
              type="text"
              value={tAssignee}
              onChange={(e) => setTAssignee(e.target.value)}
              placeholder="Assignee (default: you)"
              className="lg:col-span-2 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm"
            />
            <input
              type="text"
              value={tSubtasksRaw}
              onChange={(e) => setTSubtasksRaw(e.target.value)}
              placeholder="Initial checklist item (optional)"
              className="lg:col-span-3 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm"
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#0071E3] text-white text-sm font-medium hover:bg-[#005BB5]"
            >
              <Plus className="w-4 h-4" />
              <span>Add Task</span>
            </button>
          </form>

          {tasks.length === 0 ? (
            <div className="p-10 rounded-2xl bg-white dark:bg-[#0D1528] border border-slate-200 dark:border-slate-800 text-center">
              <p className="text-sm font-medium text-[#0B1324] dark:text-white">No tasks created yet</p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Create tasks with priority, checklists, recurring cadence, and built-in time tracking above.
              </p>
            </div>
          ) : (
            <div className="grid md:grid-cols-2 xl:grid-cols-4 gap-4">
              {taskCols.map((col) => {
                const colTasks = tasks.filter((t) => t.status === col.key);
                return (
                  <div
                    key={col.key}
                    className="p-3.5 rounded-2xl bg-slate-100/80 dark:bg-[#0A1122] border border-slate-200 dark:border-slate-800 space-y-3"
                  >
                    <div className="flex items-center justify-between px-1">
                      <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-200">{col.label}</h3>
                      <span className="text-xs font-mono text-slate-500">{colTasks.length}</span>
                    </div>
                    {colTasks.map((t) => {
                      const isTiming = activeTimerTaskId === t.id;
                      const displaySec = (t.trackedSeconds || 0) + (isTiming ? elapsedLive : 0);
                      return (
                        <div
                          key={t.id}
                          className="p-3.5 rounded-xl bg-white dark:bg-[#0D1528] border border-slate-200 dark:border-slate-800 space-y-2.5"
                        >
                          <p className="text-xs font-mono text-slate-500 dark:text-slate-400">
                            {t.priority.toUpperCase()} {t.dueDate ? `· Due ${t.dueDate}` : ''}
                          </p>
                          <p className="text-sm font-semibold text-[#0B1324] dark:text-white">{t.title}</p>

                          {(t.subtasks || []).length > 0 && (
                            <ul className="space-y-1 pt-1">
                              {(t.subtasks || []).map((st) => (
                                <li key={st.id}>
                                  <button
                                    type="button"
                                    onClick={() => handleToggleSubtask(t, st.id)}
                                    className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300"
                                  >
                                    {st.done ? (
                                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                                    ) : (
                                      <Circle className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                    )}
                                    <span className={st.done ? 'line-through text-slate-400' : ''}>{st.title}</span>
                                  </button>
                                </li>
                              ))}
                            </ul>
                          )}

                          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => handleToggleTimer(t)}
                              className={`inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-mono ${
                                isTiming
                                  ? 'bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300'
                                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                              }`}
                            >
                              {isTiming ? <Square className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                              <span>{formatDuration(displaySec)}</span>
                            </button>
                            <select
                              value={t.status}
                              onChange={(e) => handleTaskStatusChange(t, e.target.value as TaskStatus)}
                              aria-label={`Status for ${t.title}`}
                              className="text-xs px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-transparent"
                            >
                              {taskCols.map((c) => (
                                <option key={c.key} value={c.key}>
                                  {c.label}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
