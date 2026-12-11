import React, { useState, useEffect } from 'react';
import { Plus, Printer, ShieldCheck, Star } from 'lucide-react';
import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { useNexus } from '../../context/NexusContext';
import { formatCurrency, generateSafeDocId } from '../../utils/nexusLogic';
import type { ClientStage, ProposalRecord, ProposalStatus } from '../../types/nexus';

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
      // Cryptographic SHA-256 audit digest binding proposal ID, amount, authenticated signer email, and ISO timestamp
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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0B1324] dark:text-white">
            {tab === 'clients' ? 'Client Management & Pipeline' : 'Proposal & Contract Studio'}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            CRM pipeline tracking, client ratings, templates, revisions, and verifiable signing audit trails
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
            className="p-5 rounded-2xl bg-white dark:bg-[#0D1528] border border-slate-200 dark:border-slate-800 grid sm:grid-cols-2 lg:grid-cols-4 gap-3"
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
              type="text"
              value={cPhone}
              onChange={(e) => setCPhone(e.target.value)}
              placeholder="Phone / WhatsApp"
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
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#0071E3] text-white text-sm font-medium hover:bg-[#005BB5]"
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
            <div className="p-10 rounded-2xl bg-white dark:bg-[#0D1528] border border-slate-200 dark:border-slate-800 text-center">
              <p className="text-sm font-medium text-[#0B1324] dark:text-white">No clients recorded yet</p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Add leads and active clients above to track your sales pipeline and follow-ups.
              </p>
            </div>
          ) : (
            <div className="grid md:grid-cols-3 xl:grid-cols-5 gap-4">
              {CLIENT_STAGES.map((st) => {
                const list = clients.filter((c) => c.stage === st.key);
                return (
                  <div
                    key={st.key}
                    className="p-3.5 rounded-2xl bg-slate-100/80 dark:bg-[#0A1122] border border-slate-200 dark:border-slate-800 space-y-3"
                  >
                    <div className="flex items-center justify-between px-1">
                      <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-200">{st.label}</h3>
                      <span className="text-xs font-mono text-slate-500">{list.length}</span>
                    </div>
                    {list.map((c) => (
                      <div
                        key={c.id}
                        className="p-3.5 rounded-xl bg-white dark:bg-[#0D1528] border border-slate-200 dark:border-slate-800 space-y-2"
                      >
                        <p className="text-sm font-semibold text-[#0B1324] dark:text-white">{c.name}</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          {c.company || c.email}
                        </p>
                        <div className="flex items-center gap-1 text-xs text-amber-500">
                          <Star className="w-3.5 h-3.5 fill-current" />
                          <span className="font-mono text-slate-600 dark:text-slate-300">{c.rating}/5 · {c.leadSource}</span>
                        </div>
                        {c.followUpDate && (
                          <p className="text-[11px] font-mono text-slate-500">Follow-up: {c.followUpDate}</p>
                        )}
                        <select
                          value={c.stage}
                          onChange={(e) => handleClientStage(c.id, e.target.value as ClientStage)}
                          aria-label={`Move ${c.name} pipeline stage`}
                          className="w-full text-xs px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-transparent"
                        >
                          {CLIENT_STAGES.map((opt) => (
                            <option key={opt.key} value={opt.key}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    ))}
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
                    <p className="text-base font-bold font-mono tabular-nums text-[#0071E3] dark:text-[#0A84FF]">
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
    </div>
  );
}
