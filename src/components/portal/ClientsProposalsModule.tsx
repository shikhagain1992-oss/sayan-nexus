import React, { useState, useEffect } from 'react';
import {
  Plus,
  Printer,
  ShieldCheck,
  Star,
  Phone,
  Mail,
  MessageCircle,
  Send,
  Edit3,
  X,
  ExternalLink,
  Copy,
  Check,
  CheckCircle2,
} from 'lucide-react';
import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { fetchNexusApi } from '../../lib/apiClient';
import { useNexus } from '../../context/NexusContext';
import {
  buildWhatsAppDeepLink,
  formatCurrency,
  generateSafeDocId,
  normalizeWhatsAppPhone,
} from '../../utils/nexusLogic';
import type { ClientRecord, ClientStage, ProposalRecord, ProposalStatus } from '../../types/nexus';

interface ClientsProposalsModuleProps {
  initialTab: 'clients' | 'proposals';
}

const CLIENT_STAGES: { key: ClientStage; label: string }[] = [
  { key: 'lead', label: 'Lead' },
  { key: 'contacted', label: 'Contacted' },
  { key: 'proposal', label: 'Proposal Sent' },
  { key: 'active', label: 'Active' },
  { key: 'retained', label: 'Retained' },
];

export function ClientsProposalsModule({ initialTab }: ClientsProposalsModuleProps) {
  const { user, currency, clients, proposals, refreshWorkspaceData, logActivity } = useNexus();
  const [tab, setTab] = useState<'clients' | 'proposals'>(initialTab);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  // Client form
  const [cName, setCName] = useState('');
  const [cCompany, setCCompany] = useState('');
  const [cEmail, setCEmail] = useState('');
  const [cPhone, setCPhone] = useState('');
  const [cSource, setCSource] = useState('Website Portfolio');
  const [cRating, setCRating] = useState(5);
  const [cFollowUp, setCFollowUp] = useState('');
  const [cNotes, setCNotes] = useState('');

  // Edit Client modal state
  const [editingClient, setEditingClient] = useState<ClientRecord | null>(null);
  const [editPhone, setEditPhone] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editCompany, setEditCompany] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [copiedPhoneId, setCopiedPhoneId] = useState<string | null>(null);

  // WhatsApp Send modal state
  const [waClient, setWaClient] = useState<ClientRecord | null>(null);
  const [waPhoneInput, setWaPhoneInput] = useState('');
  const [waMode, setWaMode] = useState<'text' | 'template'>('text');
  const [waText, setWaText] = useState('');
  const [waTemplateName, setWaTemplateName] = useState('hello_world');
  const [waSending, setWaSending] = useState(false);
  const [waError, setWaError] = useState('');
  const [waSuccess, setWaSuccess] = useState('');

  // Proposal form
  const [prTitle, setPrTitle] = useState('');
  const [prClient, setPrClient] = useState('');
  const [prEmail, setPrEmail] = useState('');
  const [prTemplate, setPrTemplate] = useState('Full-Stack Web Platform');
  const [prAmount, setPrAmount] = useState('50000');
  const [prExpiry, setPrExpiry] = useState('');
  const [prSummary, setPrSummary] = useState('');
  const [printingProposal, setPrintingProposal] = useState<ProposalRecord | null>(null);

  const handleCreateClient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !cName.trim() || !cEmail.includes('@')) return;
    const id = generateSafeDocId('cli');
    await setDoc(doc(db, 'clients', id), {
      ownerId: user.uid,
      name: cName.trim().slice(0, 140),
      company: cCompany.trim().slice(0, 140),
      email: cEmail.trim().slice(0, 200),
      phone: cPhone.trim().slice(0, 40),
      stage: 'lead',
      leadSource: cSource.slice(0, 80),
      rating: cRating,
      totalValue: 0,
      followUpDate: cFollowUp,
      notes: cNotes.trim().slice(0, 2000),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    setCName('');
    setCCompany('');
    setCEmail('');
    setCPhone('');
    setCNotes('');
    await logActivity('clients', `Added client "${cName.trim()}"`);
    await refreshWorkspaceData();
  };

  const openEditClient = (client: ClientRecord) => {
    setEditingClient(client);
    setEditPhone(client.phone || '');
    setEditEmail(client.email || '');
    setEditCompany(client.company || '');
    setEditNotes(client.notes || '');
  };

  const handleSaveClientEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingClient) return;
    const cleanEmail = editEmail.trim().slice(0, 200);
    const finalEmail = cleanEmail.length >= 3 ? cleanEmail : editingClient.email;
    await updateDoc(doc(db, 'clients', editingClient.id), {
      phone: editPhone.trim().slice(0, 40),
      email: finalEmail,
      company: editCompany.trim().slice(0, 140),
      notes: editNotes.trim().slice(0, 2000),
      updatedAt: serverTimestamp(),
    });
    await logActivity('clients', `Updated contact details for "${editingClient.name}"`);
    setEditingClient(null);
    await refreshWorkspaceData();
  };

  const openWhatsAppModal = (client: ClientRecord) => {
    setWaClient(client);
    setWaPhoneInput(client.phone || '');
    setWaMode('text');
    setWaText(`Hello ${client.name}, reaching out from SAYAN NEXUS regarding your project.`);
    setWaError('');
    setWaSuccess('');
  };

  const handleSendWhatsAppApi = async (e: React.FormEvent) => {
    e.preventDefault();
    const normalized = normalizeWhatsAppPhone(waPhoneInput);
    if (!normalized) {
      setWaError('Please enter a valid 10-digit mobile number or international number with country code.');
      return;
    }
    setWaSending(true);
    setWaError('');
    setWaSuccess('');
    try {
      const resp = await fetchNexusApi<{ ok?: boolean; messageId?: string; recipient?: string }>(
        '/api/whatsapp/send',
        {
          method: 'POST',
          requireAuth: true,
          body: {
            to: normalized,
            mode: waMode,
            text: waText.trim(),
            templateName: waTemplateName.trim() || 'hello_world',
          },
        }
      );
      if (resp.ok && resp.data?.ok) {
        setWaSuccess(
          `Message sent to +${resp.data.recipient || normalized} via WhatsApp Cloud API${
            resp.data.messageId ? ` (ID: ${resp.data.messageId.slice(0, 16)}…)` : ''
          }.`
        );
        await logActivity(
          'whatsapp',
          `Sent WhatsApp ${waMode} message to ${waClient?.name || normalized} (+${normalized})`
        );
      } else {
        setWaError(
          resp.error ||
            'Could not send via WhatsApp Cloud API. You can use the "Open in WhatsApp App" button below right now.'
        );
      }
    } finally {
      setWaSending(false);
    }
  };

  const handleClientStage = async (clientId: string, stage: ClientStage) => {
    await updateDoc(doc(db, 'clients', clientId), {
      stage,
      updatedAt: serverTimestamp(),
    });
    await refreshWorkspaceData();
  };

  const handleCreateProposal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !prTitle.trim() || !prClient.trim()) return;
    const id = generateSafeDocId('prp');
    await setDoc(doc(db, 'proposals', id), {
      ownerId: user.uid,
      title: prTitle.trim().slice(0, 200),
      clientName: prClient.trim().slice(0, 140),
      clientEmail: prEmail.trim().slice(0, 200),
      template: prTemplate,
      status: 'draft',
      currency,
      totalAmount: Math.max(0, Number(prAmount) || 0),
      expiryDate: prExpiry,
      summary: prSummary.trim().slice(0, 3000),
      revision: 1,
      signedAuditHash: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    setPrTitle('');
    setPrClient('');
    setPrSummary('');
    await logActivity('proposals', `Drafted proposal "${prTitle.trim()}"`);
    await refreshWorkspaceData();
  };

  const handleProposalStatus = async (proposal: ProposalRecord, status: ProposalStatus) => {
    let auditHash = proposal.signedAuditHash || '';
    if (status === 'accepted' && !auditHash) {
      const payload = `${proposal.id}|${proposal.totalAmount}|${user?.email}|${new Date().toISOString()}`;
      const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(payload));
      auditHash = Array.from(new Uint8Array(buf))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('')
        .slice(0, 48);
    }

    await updateDoc(doc(db, 'proposals', proposal.id), {
      status,
      revision: proposal.revision + 1,
      signedAuditHash: auditHash,
      updatedAt: serverTimestamp(),
    });
    await logActivity('proposals', `Proposal "${proposal.title}" moved to ${status}`);
    await refreshWorkspaceData();
  };

  const waDeepLink = buildWhatsAppDeepLink(waPhoneInput, waMode === 'text' ? waText : undefined);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0B1324] dark:text-white">
            {tab === 'clients' ? 'Client Management & Pipeline' : 'Proposal & Contract Studio'}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            CRM pipeline tracking, visible phone numbers, direct WhatsApp messaging, and signed proposals
          </p>
        </div>
        <div className="inline-flex p-1 rounded-lg bg-slate-200/70 dark:bg-[#0D1528] border border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setTab('clients')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md ${
              tab === 'clients' ? 'bg-white dark:bg-[#0A84FF] text-[#0B1324] dark:text-white' : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Clients ({clients.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('proposals')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md ${
              tab === 'proposals' ? 'bg-white dark:bg-[#0A84FF] text-[#0B1324] dark:text-white' : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Proposals ({proposals.length})
          </button>
        </div>
      </div>

      {tab === 'clients' ? (
        <div className="space-y-6">
          <form
            onSubmit={handleCreateClient}
            className="p-5 rounded-2xl bg-white dark:bg-[#0D1528] border border-[#E5E7EB] dark:border-[#1E293B] grid sm:grid-cols-2 lg:grid-cols-4 gap-3"
          >
            <input
              type="text"
              required
              value={cName}
              onChange={(e) => setCName(e.target.value)}
              placeholder="Client full name"
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm"
            />
            <input
              type="text"
              value={cCompany}
              onChange={(e) => setCCompany(e.target.value)}
              placeholder="Company / Organization"
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm"
            />
            <input
              type="email"
              required
              value={cEmail}
              onChange={(e) => setCEmail(e.target.value)}
              placeholder="Client email"
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm"
            />
            <input
              type="tel"
              value={cPhone}
              onChange={(e) => setCPhone(e.target.value)}
              placeholder="Phone / WhatsApp (+91...)"
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm"
            />
            <select
              value={cSource}
              onChange={(e) => setCSource(e.target.value)}
              aria-label="Lead source"
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm"
            >
              <option>Website Portfolio</option>
              <option>GitHub</option>
              <option>Referral</option>
              <option>LinkedIn</option>
              <option>Direct Outreach</option>
            </select>
            <input
              type="date"
              value={cFollowUp}
              onChange={(e) => setCFollowUp(e.target.value)}
              aria-label="Follow-up reminder date"
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm"
            />
            <select
              value={cRating}
              onChange={(e) => setCRating(Number(e.target.value))}
              aria-label="Client rating"
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm"
            >
              {[5, 4, 3, 2, 1].map((r) => (
                <option key={r} value={r}>
                  Rating: {r} / 5
                </option>
              ))}
            </select>
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#0071E3] text-white text-sm font-medium hover:bg-[#005BB5] press-120"
            >
              <Plus className="w-4 h-4" />
              <span>Add Client</span>
            </button>
            <input
              type="text"
              value={cNotes}
              onChange={(e) => setCNotes(e.target.value)}
              placeholder="Private notes & communication summary..."
              className="sm:col-span-2 lg:col-span-4 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm"
            />
          </form>

          {clients.length === 0 ? (
            <div className="p-10 rounded-2xl bg-white dark:bg-[#0D1528] border border-[#E5E7EB] dark:border-[#1E293B] text-center">
              <p className="text-sm font-medium text-[#0B1324] dark:text-white">No clients recorded yet</p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Add leads and active clients above to view their phone numbers, track follow-ups, and message them on WhatsApp.
              </p>
            </div>
          ) : (
            <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
              {CLIENT_STAGES.map((st) => {
                const list = clients.filter((c) => c.stage === st.key);
                return (
                  <div
                    key={st.key}
                    className="p-3.5 rounded-2xl bg-white dark:bg-[#0A1122] border border-[#E5E7EB] dark:border-[#1E293B] space-y-3"
                  >
                    <div className="flex items-center justify-between px-1">
                      <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300">
                        {st.label}
                      </h3>
                      <span className="text-xs font-num font-semibold text-slate-500">{list.length}</span>
                    </div>
                    {list.length === 0 ? (
                      <p className="text-xs text-slate-400 px-1 py-2">No clients in this stage</p>
                    ) : (
                      list.map((c) => (
                        <div
                          key={c.id}
                          className="p-4 rounded-xl bg-[#F8FAFC] dark:bg-[#0D1528] border border-[#E5E7EB] dark:border-[#1E293B] space-y-2.5"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-sm font-bold text-[#0B1324] dark:text-white truncate">{c.name}</p>
                              {c.company && (
                                <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{c.company}</p>
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={() => openEditClient(c)}
                              aria-label={`Edit ${c.name}`}
                              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800 shrink-0"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          {/* Visible Email & Phone Number Block */}
                          <div className="space-y-1.5 text-xs">
                            <a
                              href={`mailto:${c.email}`}
                              className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300 hover:text-[#0071E3] truncate"
                            >
                              <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              <span className="truncate">{c.email}</span>
                            </a>

                            {c.phone ? (
                              <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#090D16] border border-[#E5E7EB] dark:border-[#1E293B]">
                                <a
                                  href={`tel:${c.phone}`}
                                  className="flex items-center gap-1.5 font-mono text-xs font-semibold text-[#0B1324] dark:text-white truncate"
                                >
                                  <Phone className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                                  <span className="truncate">{c.phone}</span>
                                </a>
                                <button
                                  type="button"
                                  onClick={() => {
                                    navigator.clipboard?.writeText(c.phone || '');
                                    setCopiedPhoneId(c.id);
                                    setTimeout(() => setCopiedPhoneId(null), 1500);
                                  }}
                                  aria-label={`Copy ${c.name} phone number`}
                                  className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-white shrink-0"
                                >
                                  {copiedPhoneId === c.id ? (
                                    <Check className="w-3.5 h-3.5 text-emerald-500" />
                                  ) : (
                                    <Copy className="w-3.5 h-3.5" />
                                  )}
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => openEditClient(c)}
                                className="inline-flex items-center gap-1 text-[11px] text-[#0071E3] dark:text-[#60A5FA] hover:underline"
                              >
                                <Phone className="w-3 h-3" />
                                <span>+ Add phone / WhatsApp number</span>
                              </button>
                            )}
                          </div>

                          {c.notes && (
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2">
                              {c.notes}
                            </p>
                          )}

                          <div className="flex items-center justify-between gap-2 text-xs">
                            <div className="flex items-center gap-1 text-amber-500">
                              <Star className="w-3.5 h-3.5 fill-current" />
                              <span className="font-num text-slate-600 dark:text-slate-300">
                                {c.rating}/5 · {c.leadSource}
                              </span>
                            </div>
                            {c.followUpDate && (
                              <span className="text-[11px] font-mono text-slate-500">{c.followUpDate}</span>
                            )}
                          </div>

                          <div className="pt-1 flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => openWhatsAppModal(c)}
                              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold press-120"
                            >
                              <MessageCircle className="w-3.5 h-3.5" />
                              <span>WhatsApp</span>
                            </button>
                            <select
                              value={c.stage}
                              onChange={(e) => handleClientStage(c.id, e.target.value as ClientStage)}
                              aria-label={`Move ${c.name} pipeline stage`}
                              className="text-xs px-2 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#090D16]"
                            >
                              {CLIENT_STAGES.map((opt) => (
                                <option key={opt.key} value={opt.key}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          <form
            onSubmit={handleCreateProposal}
            className="p-5 rounded-2xl bg-white dark:bg-[#0D1528] border border-slate-200 dark:border-slate-800 grid sm:grid-cols-2 lg:grid-cols-4 gap-3"
          >
            <input
              type="text"
              required
              value={prTitle}
              onChange={(e) => setPrTitle(e.target.value)}
              placeholder="Proposal title"
              className="lg:col-span-2 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm"
            />
            <input
              type="text"
              required
              value={prClient}
              onChange={(e) => setPrClient(e.target.value)}
              placeholder="Client name"
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm"
            />
            <input
              type="email"
              value={prEmail}
              onChange={(e) => setPrEmail(e.target.value)}
              placeholder="Client email"
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm"
            />
            <select
              value={prTemplate}
              onChange={(e) => setPrTemplate(e.target.value)}
              aria-label="Proposal template"
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm"
            >
              <option>Full-Stack Web Platform</option>
              <option>Firebase Cloud Architecture</option>
              <option>Monthly Maintenance Retainer</option>
              <option>Custom AI Workflow Integration</option>
            </select>
            <input
              type="number"
              min="0"
              required
              value={prAmount}
              onChange={(e) => setPrAmount(e.target.value)}
              placeholder="Total amount"
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm font-mono"
            />
            <input
              type="date"
              value={prExpiry}
              onChange={(e) => setPrExpiry(e.target.value)}
              aria-label="Proposal expiry date"
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm"
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#0071E3] text-white text-sm font-medium hover:bg-[#005BB5]"
            >
              <Plus className="w-4 h-4" />
              <span>Create Proposal</span>
            </button>
            <textarea
              rows={2}
              value={prSummary}
              onChange={(e) => setPrSummary(e.target.value)}
              placeholder="Deliverables, milestone pricing breakdown, and contract terms..."
              className="sm:col-span-2 lg:col-span-4 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm"
            />
          </form>

          {proposals.length === 0 ? (
            <div className="p-10 rounded-2xl bg-white dark:bg-[#0D1528] border border-slate-200 dark:border-slate-800 text-center">
              <p className="text-sm font-medium text-[#0B1324] dark:text-white">No proposals created yet</p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Draft a proposal above to track revisions, printable contracts, and cryptographic acceptance audit hashes.
              </p>
            </div>
          ) : (
            <div className="grid md:grid-cols-2 gap-4">
              {proposals.map((pr) => (
                <div
                  key={pr.id}
                  className="p-5 rounded-2xl bg-white dark:bg-[#0D1528] border border-slate-200 dark:border-slate-800 space-y-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-xs font-mono text-slate-500">
                        Rev {pr.revision} · {pr.template} · {pr.status.toUpperCase()}
                      </p>
                      <h3 className="mt-1 text-base font-bold text-[#0B1324] dark:text-white">{pr.title}</h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Client: {pr.clientName} {pr.expiryDate ? `· Expires ${pr.expiryDate}` : ''}
                      </p>
                    </div>
                    <p className="text-base font-bold font-num tabular-nums text-[#0071E3] dark:text-[#0A84FF]">
                      {formatCurrency(pr.totalAmount, pr.currency || currency)}
                    </p>
                  </div>

                  {pr.summary && (
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{pr.summary}</p>
                  )}

                  {pr.signedAuditHash && (
                    <div className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/50 text-[11px] font-mono text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
                      <ShieldCheck className="w-4 h-4 shrink-0" />
                      <span className="truncate">Verified Acceptance Digest: {pr.signedAuditHash}</span>
                    </div>
                  )}

                  <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      {(['sent', 'accepted', 'rejected'] as const).map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => handleProposalStatus(pr, st)}
                          className="px-2.5 py-1 rounded-md border border-slate-300 dark:border-slate-700 text-xs font-medium capitalize hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          Mark {st}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setPrintingProposal(pr);
                        setTimeout(() => window.print(), 100);
                      }}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#0071E3] dark:text-[#0A84FF] hover:underline"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>Print Contract / PDF</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {printingProposal && (
            <div className="hidden print:block p-8 bg-white text-black">
              <h1 className="text-2xl font-bold">SAYAN NEXUS — Proposal &amp; Service Agreement</h1>
              <p className="mt-2 font-semibold">{printingProposal.title}</p>
              <p className="text-sm">Prepared for: {printingProposal.clientName}</p>
              <p className="text-sm">Amount: {formatCurrency(printingProposal.totalAmount, printingProposal.currency)}</p>
              <p className="mt-4 text-sm whitespace-pre-wrap">{printingProposal.summary}</p>
              {printingProposal.signedAuditHash && (
                <p className="mt-6 text-xs font-mono">
                  Audit Hash: {printingProposal.signedAuditHash} (Requires formal legal e-sign provider for regulated jurisdictions)
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {/* EDIT CLIENT PHONE / DETAILS MODAL */}
      {editingClient && (
        <div
          className="fixed inset-0 z-50 bg-[#F5F5F7] dark:bg-[#090D16] sm:bg-black/70 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setEditingClient(null)}
        >
          <form
            onSubmit={handleSaveClientEdit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#1E293B] rounded-2xl p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-neutral-900 dark:text-white">
                Edit {editingClient.name}
              </h2>
              <button
                type="button"
                onClick={() => setEditingClient(null)}
                aria-label="Close edit client dialog"
                className="p-1.5 rounded-lg text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Phone / WhatsApp Number</label>
                <input
                  type="tel"
                  value={editPhone}
                  onChange={(e) => setEditPhone(e.target.value)}
                  placeholder="+91 98765 43210"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#090D16] text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Email</label>
                <input
                  type="email"
                  required
                  value={editEmail}
                  onChange={(e) => setEditEmail(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#090D16] text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Company</label>
                <input
                  type="text"
                  value={editCompany}
                  onChange={(e) => setEditCompany(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#090D16] text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Notes</label>
                <textarea
                  rows={3}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#090D16] text-sm"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingClient(null)}
                className="px-4 py-2 rounded-xl border border-[#E5E7EB] dark:border-[#1E293B] text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-[#0071E3] text-white text-xs font-semibold press-120"
              >
                Save Changes
              </button>
            </div>
          </form>
        </div>
      )}

      {/* WHATSAPP CLIENT MESSAGE MODAL */}
      {waClient && (
        <div
          className="fixed inset-0 z-50 bg-[#F5F5F7] dark:bg-[#090D16] sm:bg-black/70 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="wa-client-modal-title"
          onClick={() => setWaClient(null)}
        >
          <form
            onSubmit={handleSendWhatsAppApi}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#1E293B] rounded-2xl p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 flex items-center justify-center">
                  <MessageCircle className="w-5 h-5" />
                </div>
                <div>
                  <h2 id="wa-client-modal-title" className="text-base font-bold text-neutral-900 dark:text-white">
                    Message {waClient.name}
                  </h2>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">
                    Send via WhatsApp Cloud API or open directly in WhatsApp
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setWaClient(null)}
                aria-label="Close WhatsApp dialog"
                className="p-1.5 rounded-lg text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">WhatsApp Number (with country code)</label>
              <input
                type="tel"
                required
                value={waPhoneInput}
                onChange={(e) => setWaPhoneInput(e.target.value)}
                placeholder="+91 98765 43210"
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#090D16] text-sm font-mono"
              />
            </div>

            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#F1F5F9] dark:bg-[#060B18]">
              <button
                type="button"
                onClick={() => setWaMode('text')}
                className={`py-1.5 rounded-lg text-xs font-semibold ${
                  waMode === 'text' ? 'bg-white dark:bg-[#16213A] text-neutral-900 dark:text-white shadow-xs' : 'text-slate-500'
                }`}
              >
                Custom Text
              </button>
              <button
                type="button"
                onClick={() => setWaMode('template')}
                className={`py-1.5 rounded-lg text-xs font-semibold ${
                  waMode === 'template' ? 'bg-white dark:bg-[#16213A] text-neutral-900 dark:text-white shadow-xs' : 'text-slate-500'
                }`}
              >
                Meta Template
              </button>
            </div>

            {waMode === 'text' ? (
              <div>
                <label className="block text-xs font-semibold mb-1">Message</label>
                <textarea
                  rows={4}
                  required
                  value={waText}
                  onChange={(e) => setWaText(e.target.value)}
                  placeholder="Write your WhatsApp message..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#090D16] text-sm"
                />
              </div>
            ) : (
              <div>
                <label className="block text-xs font-semibold mb-1">Approved Template Name</label>
                <input
                  type="text"
                  required
                  value={waTemplateName}
                  onChange={(e) => setWaTemplateName(e.target.value)}
                  placeholder="hello_world"
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#090D16] text-sm font-mono"
                />
                <p className="mt-1 text-[11px] text-neutral-500">
                  Use Meta&apos;s <span className="font-mono">hello_world</span> template when starting a brand-new conversation outside the 24-hour reply window.
                </p>
              </div>
            )}

            {waError && (
              <p className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/50 text-xs text-amber-800 dark:text-amber-200" role="alert">
                {waError}
              </p>
            )}
            {waSuccess && (
              <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/50 text-xs text-emerald-800 dark:text-emerald-200 flex items-start gap-2" role="status">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{waSuccess}</span>
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-2 pt-1">
              <button
                type="submit"
                disabled={waSending}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50 press-120"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{waSending ? 'Sending...' : 'Send via Cloud API'}</span>
              </button>
              {waDeepLink && (
                <a
                  href={waDeepLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-[#E5E7EB] dark:border-[#1E293B] text-xs font-semibold text-neutral-800 dark:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-neutral-800 press-120"
                >
                  <span>WhatsApp App</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
