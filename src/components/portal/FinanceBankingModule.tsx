import React, { useMemo, useState } from 'react';
import {
  Plus,
  Download,
  QrCode,
  CheckCircle2,
  Printer,
  Upload,
  Scale,
  Landmark,
} from 'lucide-react';
import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { useNexus } from '../../context/NexusContext';
import {
  calculateInvoiceTotal,
  computeFinancialSummary,
  formatCurrency,
  generateSafeDocId,
} from '../../utils/nexusLogic';
import type { PaymentMethod, TransactionStatus, TransactionType } from '../../types/nexus';

export function FinanceBankingModule() {
  const { user, isAdmin, currency, transactions, accounts, invoices, refreshWorkspaceData, logActivity } = useNexus();
  const [subTab, setSubTab] = useState<'ledger' | 'invoices' | 'banking' | 'reports'>('ledger');

  const summary = useMemo(
    () => computeFinancialSummary(transactions, invoices),
    [transactions, invoices]
  );

  // Transaction form (Double-Entry)
  const [txType, setTxType] = useState<TransactionType>('income');
  const [txTitle, setTxTitle] = useState('');
  const [txAmount, setTxAmount] = useState('');
  const [txTax, setTxTax] = useState('0');
  const [txCategory, setTxCategory] = useState('Software Development');
  const [txDebit, setTxDebit] = useState('Business Bank Account');
  const [txCredit, setTxCredit] = useState('Service Revenue');
  const [txMethod, setTxMethod] = useState<PaymentMethod>('upi');
  const [txRef, setTxRef] = useState('');
  const [txStatus, setTxStatus] = useState<TransactionStatus>('paid');
  const [txDate, setTxDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [txRecurring, setTxRecurring] = useState<'none' | 'monthly' | 'quarterly' | 'yearly'>('none');

  // Invoice form (GST)
  const [invNumber, setInvNumber] = useState(`INV-${new Date().getFullYear()}-001`);
  const [invClient, setInvClient] = useState('');
  const [invSubtotal, setInvSubtotal] = useState('25000');
  const [invGst, setInvGst] = useState('18');
  const [invDue, setInvDue] = useState(() => new Date().toISOString().split('T')[0]);

  // Bank Account & UPI QR
  const [accName, setAccName] = useState('');
  const [accBank, setAccBank] = useState('');
  const [accType, setAccType] = useState<'checking' | 'savings' | 'upi' | 'business' | 'wallet'>('business');
  const [accBalance, setAccBalance] = useState('0');
  const [accUpi, setAccUpi] = useState('');
  const [qrUpiId, setQrUpiId] = useState('');
  const [qrAmount, setQrAmount] = useState('');
  const [qrNote, setQrNote] = useState('SAYAN NEXUS Invoice Payment');
  const [csvStatus, setCsvStatus] = useState('');

  const invPreview = calculateInvoiceTotal(Number(invSubtotal), Number(invGst));

  const handleAddTransaction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !txTitle.trim() || !(Number(txAmount) > 0)) return;
    const id = generateSafeDocId('tx');
    await setDoc(doc(db, 'transactions', id), {
      ownerId: user.uid,
      type: txType,
      title: txTitle.trim().slice(0, 180),
      amount: Math.max(0, Number(txAmount) || 0),
      taxAmount: Math.max(0, Number(txTax) || 0),
      currency,
      category: txCategory.slice(0, 80),
      accountName: txDebit.slice(0, 100),
      debitAccount: txDebit.trim().slice(0, 100),
      creditAccount: txCredit.trim().slice(0, 100),
      paymentMethod: txMethod,
      referenceId: txRef.trim().slice(0, 120),
      status: txStatus,
      date: txDate,
      recurring: txRecurring,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    setTxTitle('');
    setTxAmount('');
    setTxRef('');
    await logActivity('finance', `Posted ${txType} entry "${txTitle.trim()}" (${formatCurrency(Number(txAmount), currency)})`);
    await refreshWorkspaceData();
  };

  const handleReconcile = async (txId: string) => {
    await updateDoc(doc(db, 'transactions', txId), {
      status: 'reconciled',
      updatedAt: serverTimestamp(),
    });
    await refreshWorkspaceData();
  };

  const handleCreateInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !invClient.trim()) return;
    const id = generateSafeDocId('inv');
    const calc = calculateInvoiceTotal(Number(invSubtotal), Number(invGst));
    await setDoc(doc(db, 'invoices', id), {
      ownerId: user.uid,
      invoiceNumber: invNumber.trim().slice(0, 60),
      clientName: invClient.trim().slice(0, 140),
      subtotal: calc.subtotal,
      gstRate: Number(invGst) || 0,
      total: calc.total,
      currency,
      status: 'sent',
      dueDate: invDue,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    setInvClient('');
    await logActivity('finance', `Generated GST Invoice ${invNumber} for ${invClient.trim()}`);
    await refreshWorkspaceData();
  };

  const handleMarkInvoicePaid = async (invId: string) => {
    await updateDoc(doc(db, 'invoices', invId), {
      status: 'paid',
      updatedAt: serverTimestamp(),
    });
    await refreshWorkspaceData();
  };

  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !isAdmin || !accName.trim() || !accBank.trim()) return;
    const id = generateSafeDocId('acc');
    await setDoc(doc(db, 'accounts', id), {
      ownerId: user.uid,
      name: accName.trim().slice(0, 120),
      bankName: accBank.trim().slice(0, 120),
      accountType: accType,
      currency,
      balance: Number(accBalance) || 0,
      upiId: accUpi.trim().slice(0, 120),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    setAccName('');
    setAccBank('');
    setAccUpi('');
    await logActivity('finance', `Registered bank/UPI account "${accName.trim()}"`, 'security');
    await refreshWorkspaceData();
  };

  const handleBankCsvImport = async (file: File | undefined) => {
    if (!file || !user) return;
    const text = await file.text();
    const lines = text.split(/\r?\n/).filter((l) => l.trim()).slice(1, 25);
    let imported = 0;
    for (const line of lines) {
      const cols = line.split(',').map((c) => c.replace(/^"|"$/g, '').trim());
      if (cols.length < 3) continue;
      const [dateStr, desc, rawAmt] = cols;
      const amt = Math.abs(Number(rawAmt));
      if (!desc || !Number.isFinite(amt) || amt <= 0) continue;
      const isExpense = Number(rawAmt) < 0;
      const id = generateSafeDocId('csv');
      await setDoc(doc(db, 'transactions', id), {
        ownerId: user.uid,
        type: isExpense ? 'expense' : 'income',
        title: desc.slice(0, 180),
        amount: amt,
        taxAmount: 0,
        currency,
        category: 'Bank Import',
        accountName: 'Imported Bank Statement',
        debitAccount: isExpense ? 'General Expense' : 'Bank Account',
        creditAccount: isExpense ? 'Bank Account' : 'Client Receipts',
        paymentMethod: 'bank_transfer',
        referenceId: `CSV-${file.name.slice(0, 24)}`,
        status: 'reconciled',
        date: dateStr || new Date().toISOString().split('T')[0],
        recurring: 'none',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      imported += 1;
    }
    setCsvStatus(`Imported and reconciled ${imported} row(s) from ${file.name}.`);
    await refreshWorkspaceData();
  };

  const handleExportFinanceCsv = () => {
    const rows = [
      ['Date', 'Type', 'Title', 'Debit Account', 'Credit Account', 'Method', 'Amount', 'Tax', 'Status', 'Ref'],
      ...transactions.map((t) => [
        t.date,
        t.type,
        t.title,
        t.debitAccount,
        t.creditAccount,
        t.paymentMethod,
        String(t.amount),
        String(t.taxAmount || 0),
        t.status,
        t.referenceId || '',
      ]),
    ];
    const csv = rows.map((r) => r.map((v) => `"${v.replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sayan-nexus-ledger-${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const upiUri = qrUpiId.trim()
    ? `upi://pay?pa=${encodeURIComponent(qrUpiId.trim())}&pn=${encodeURIComponent('Sayan Gain')}&am=${encodeURIComponent(qrAmount || '')}&cu=INR&tn=${encodeURIComponent(qrNote)}`
    : '';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0B1324] dark:text-white">
            Financial Management &amp; Banking
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Double-entry ledger, GST invoicing, UPI payment records, reconciliation, and P&amp;L reports
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex p-1 rounded-lg bg-slate-200/70 dark:bg-[#0D1528] border border-slate-200 dark:border-slate-800">
            {(
              [
                ['ledger', 'Ledger'],
                ['invoices', 'Invoices & GST'],
                ['banking', 'Banking & UPI'],
                ['reports', 'P&L Report'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setSubTab(id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                  subTab === id ? 'bg-white dark:bg-[#0A84FF] text-[#0B1324] dark:text-white' : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={handleExportFinanceCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0D1528] text-xs font-medium"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* Live Financial Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="p-4 rounded-xl bg-white dark:bg-[#0D1528] border border-slate-200 dark:border-slate-800">
          <p className="text-xs text-slate-500">Total Income</p>
          <p className="mt-1 text-xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
            {formatCurrency(summary.totalIncome, currency)}
          </p>
        </div>
        <div className="p-4 rounded-xl bg-white dark:bg-[#0D1528] border border-slate-200 dark:border-slate-800">
          <p className="text-xs text-slate-500">Total Expenses</p>
          <p className="mt-1 text-xl font-bold font-mono tabular-nums text-rose-600 dark:text-rose-400">
            {formatCurrency(summary.totalExpenses, currency)}
          </p>
        </div>
        <div className="p-4 rounded-xl bg-white dark:bg-[#0D1528] border border-slate-200 dark:border-slate-800">
          <p className="text-xs text-slate-500">Net Profit / Loss</p>
          <p className="mt-1 text-xl font-bold font-mono tabular-nums text-[#0B1324] dark:text-white">
            {formatCurrency(summary.netProfit, currency)}
          </p>
        </div>
        <div className="p-4 rounded-xl bg-white dark:bg-[#0D1528] border border-slate-200 dark:border-slate-800">
          <p className="text-xs text-slate-500">Pending Receivables</p>
          <p className="mt-1 text-xl font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400">
            {formatCurrency(summary.pendingPayments, currency)}
          </p>
        </div>
        <div className="p-4 rounded-xl bg-white dark:bg-[#0D1528] border border-slate-200 dark:border-slate-800">
          <p className="text-xs text-slate-500 flex items-center gap-1">
            <Scale className="w-3.5 h-3.5" />
            <span>Double-Entry Audit</span>
          </p>
          <p className="mt-1 text-sm font-semibold text-emerald-700 dark:text-emerald-400">
            {summary.isLedgerBalanced ? 'Balanced (Dr = Cr)' : 'Imbalance Detected'}
          </p>
        </div>
      </div>

      {subTab === 'ledger' && (
        <div className="space-y-5">
          <form
            onSubmit={handleAddTransaction}
            className="p-5 rounded-2xl bg-white dark:bg-[#0D1528] border border-slate-200 dark:border-slate-800 grid sm:grid-cols-2 lg:grid-cols-5 gap-3"
          >
            <select
              value={txType}
              onChange={(e) => {
                const next = e.target.value as TransactionType;
                setTxType(next);
                if (next === 'income') {
                  setTxDebit('Business Bank Account');
                  setTxCredit('Service Revenue');
                } else if (next === 'expense') {
                  setTxDebit('Operating Expense');
                  setTxCredit('Business Bank Account');
                }
              }}
              aria-label="Transaction type"
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm"
            >
              <option value="income">Income</option>
              <option value="expense">Expense</option>
              <option value="transfer">Account Transfer</option>
            </select>
            <input
              type="text"
              required
              value={txTitle}
              onChange={(e) => setTxTitle(e.target.value)}
              placeholder="Transaction description"
              className="lg:col-span-2 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm"
            />
            <input
              type="number"
              required
              min="0.01"
              step="0.01"
              value={txAmount}
              onChange={(e) => setTxAmount(e.target.value)}
              placeholder="Amount"
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm font-mono"
            />
            <input
              type="number"
              min="0"
              step="0.01"
              value={txTax}
              onChange={(e) => setTxTax(e.target.value)}
              placeholder="GST / Tax"
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm font-mono"
            />
            <input
              type="text"
              value={txDebit}
              onChange={(e) => setTxDebit(e.target.value)}
              placeholder="Debit Account"
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm"
            />
            <input
              type="text"
              value={txCredit}
              onChange={(e) => setTxCredit(e.target.value)}
              placeholder="Credit Account"
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm"
            />
            <select
              value={txMethod}
              onChange={(e) => setTxMethod(e.target.value as PaymentMethod)}
              aria-label="Payment method"
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm"
            >
              <option value="upi">UPI</option>
              <option value="bank_transfer">Bank Transfer</option>
              <option value="card">Card</option>
              <option value="gateway">Payment Gateway</option>
              <option value="cash">Cash</option>
            </select>
            <input
              type="text"
              value={txRef}
              onChange={(e) => setTxRef(e.target.value)}
              placeholder="UTR / Reference ID"
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm font-mono"
            />
            <input
              type="date"
              value={txDate}
              onChange={(e) => setTxDate(e.target.value)}
              aria-label="Transaction date"
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm"
            />
            <input
              type="text"
              value={txCategory}
              onChange={(e) => setTxCategory(e.target.value)}
              placeholder="Category"
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm"
            />
            <select
              value={txStatus}
              onChange={(e) => setTxStatus(e.target.value as TransactionStatus)}
              aria-label="Payment status"
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm"
            >
              <option value="paid">Paid</option>
              <option value="pending">Pending</option>
              <option value="reconciled">Reconciled</option>
            </select>
            <select
              value={txRecurring}
              onChange={(e) => setTxRecurring(e.target.value as 'none' | 'monthly' | 'quarterly' | 'yearly')}
              aria-label="Recurring frequency"
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm"
            >
              <option value="none">One-time</option>
              <option value="monthly">Monthly</option>
              <option value="quarterly">Quarterly</option>
              <option value="yearly">Yearly</option>
            </select>
            <button
              type="submit"
              className="sm:col-span-2 inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#0071E3] text-white text-sm font-medium hover:bg-[#005BB5]"
            >
              <Plus className="w-4 h-4" />
              <span>Post Double-Entry Record</span>
            </button>
          </form>

          {transactions.length === 0 ? (
            <div className="p-10 rounded-2xl bg-white dark:bg-[#0D1528] border border-slate-200 dark:border-slate-800 text-center">
              <p className="text-sm font-medium text-[#0B1324] dark:text-white">Ledger is empty</p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Record your first income, expense, or UPI transaction above to compute real cashflow and P&amp;L.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-2xl bg-white dark:bg-[#0D1528] border border-slate-200 dark:border-slate-800">
              <table className="w-full text-sm text-left">
                <thead className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                  <tr>
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4">Description</th>
                    <th className="py-3 px-4">Dr / Cr Accounts</th>
                    <th className="py-3 px-4">Method</th>
                    <th className="py-3 px-4 text-right">Amount</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {transactions.map((tx) => (
                    <tr key={tx.id}>
                      <td className="py-3 px-4 font-mono text-xs text-slate-500 whitespace-nowrap">{tx.date}</td>
                      <td className="py-3 px-4">
                        <p className="font-medium text-[#0B1324] dark:text-white">{tx.title}</p>
                        <p className="text-xs text-slate-500">{tx.category} {tx.referenceId ? `· Ref ${tx.referenceId}` : ''}</p>
                      </td>
                      <td className="py-3 px-4 text-xs font-mono text-slate-600 dark:text-slate-300">
                        Dr: {tx.debitAccount}<br />Cr: {tx.creditAccount}
                      </td>
                      <td className="py-3 px-4 uppercase text-xs font-mono">{tx.paymentMethod.replace('_', ' ')}</td>
                      <td className={`py-3 px-4 text-right font-mono tabular-nums font-semibold ${tx.type === 'income' ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                        {tx.type === 'income' ? '+' : '-'}{formatCurrency(tx.amount, tx.currency || currency)}
                      </td>
                      <td className="py-3 px-4 text-xs capitalize">{tx.status}</td>
                      <td className="py-3 px-4 text-right">
                        {tx.status !== 'reconciled' && (
                          <button
                            type="button"
                            onClick={() => handleReconcile(tx.id)}
                            className="text-xs font-medium text-[#0071E3] hover:underline"
                          >
                            Reconcile
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {subTab === 'invoices' && (
        <div className="grid lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleCreateInvoice}
            className="lg:col-span-5 p-6 rounded-2xl bg-white dark:bg-[#0D1528] border border-slate-200 dark:border-slate-800 space-y-4"
          >
            <h2 className="text-base font-semibold text-[#0B1324] dark:text-white">GST Invoice Generator</h2>
            <input
              type="text"
              required
              value={invNumber}
              onChange={(e) => setInvNumber(e.target.value)}
              placeholder="Invoice number"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm font-mono"
            />
            <input
              type="text"
              required
              value={invClient}
              onChange={(e) => setInvClient(e.target.value)}
              placeholder="Bill to client name"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm"
            />
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-500 mb-1">Subtotal</label>
                <input
                  type="number"
                  min="0"
                  value={invSubtotal}
                  onChange={(e) => setInvSubtotal(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">GST %</label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  value={invGst}
                  onChange={(e) => setInvGst(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm font-mono"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">Due Date</label>
              <input
                type="date"
                value={invDue}
                onChange={(e) => setInvDue(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm"
              />
            </div>

            <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#060B18] border border-slate-200 dark:border-slate-800 space-y-1 text-xs font-mono">
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span>{formatCurrency(invPreview.subtotal, currency)}</span>
              </div>
              <div className="flex justify-between">
                <span>Tax / GST ({invGst}%)</span>
                <span>{formatCurrency(invPreview.taxAmount, currency)}</span>
              </div>
              <div className="flex justify-between pt-2 border-t border-slate-200 dark:border-slate-800 font-bold text-sm">
                <span>Total Due</span>
                <span>{formatCurrency(invPreview.total, currency)}</span>
              </div>
            </div>

            <button
              type="submit"
              className="w-full py-2.5 rounded-lg bg-[#0071E3] text-white text-sm font-medium hover:bg-[#005BB5]"
            >
              Generate Invoice
            </button>
          </form>

          <div className="lg:col-span-7 p-6 rounded-2xl bg-white dark:bg-[#0D1528] border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-[#0B1324] dark:text-white">Issued Invoices ({invoices.length})</h2>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0071E3] hover:underline"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print Invoices</span>
              </button>
            </div>
            {invoices.length === 0 ? (
              <p className="text-sm text-slate-500 py-8 text-center">No invoices created yet.</p>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {invoices.map((inv) => (
                  <div key={inv.id} className="py-3.5 flex items-center justify-between gap-4">
                    <div>
                      <p className="text-sm font-semibold font-mono">{inv.invoiceNumber} · {inv.clientName}</p>
                      <p className="text-xs text-slate-500">
                        Due {inv.dueDate} · GST {inv.gstRate}% · Status: {inv.status.toUpperCase()}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-bold font-mono tabular-nums">
                        {formatCurrency(inv.total, inv.currency || currency)}
                      </p>
                      {inv.status !== 'paid' && (
                        <button
                          type="button"
                          onClick={() => handleMarkInvoicePaid(inv.id)}
                          className="text-xs font-medium text-emerald-600 hover:underline mt-0.5"
                        >
                          Mark Paid
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {subTab === 'banking' && (
        <div className="grid lg:grid-cols-12 gap-6">
          <div className="lg:col-span-6 p-6 rounded-2xl bg-white dark:bg-[#0D1528] border border-slate-200 dark:border-slate-800 space-y-5">
            <div className="flex items-center gap-2">
              <Landmark className="w-5 h-5 text-[#0071E3]" />
              <h2 className="text-base font-semibold">Bank &amp; UPI Accounts</h2>
            </div>
            <p className="text-xs text-slate-500">
              Never store banking passwords, PINs, or gateway secrets here. Store account labels and public UPI IDs only.
            </p>
            {isAdmin && (
              <form onSubmit={handleCreateAccount} className="grid sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  value={accName}
                  onChange={(e) => setAccName(e.target.value)}
                  placeholder="Account nickname"
                  className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm"
                />
                <input
                  type="text"
                  required
                  value={accBank}
                  onChange={(e) => setAccBank(e.target.value)}
                  placeholder="Bank / UPI App"
                  className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm"
                />
                <select
                  value={accType}
                  onChange={(e) => setAccType(e.target.value as 'checking' | 'savings' | 'upi' | 'business' | 'wallet')}
                  aria-label="Account type"
                  className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm"
                >
                  <option value="business">Business</option>
                  <option value="savings">Savings</option>
                  <option value="checking">Checking</option>
                  <option value="upi">UPI Handle</option>
                  <option value="wallet">Wallet</option>
                </select>
                <input
                  type="number"
                  value={accBalance}
                  onChange={(e) => setAccBalance(e.target.value)}
                  placeholder="Opening balance"
                  className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm font-mono"
                />
                <input
                  type="text"
                  value={accUpi}
                  onChange={(e) => setAccUpi(e.target.value)}
                  placeholder="Public UPI ID (optional)"
                  className="sm:col-span-2 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm font-mono"
                />
                <button
                  type="submit"
                  className="sm:col-span-2 py-2 rounded-lg bg-[#0071E3] text-white text-sm font-medium"
                >
                  Save Account
                </button>
              </form>
            )}

            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {accounts.map((acc) => (
                <div key={acc.id} className="py-3 flex items-center justify-between">
                  <div>
                    <p className="text-sm font-semibold">{acc.name}</p>
                    <p className="text-xs text-slate-500">
                      {acc.bankName} · {acc.accountType} {acc.upiId ? `· ${acc.upiId}` : ''}
                    </p>
                  </div>
                  <p className="text-sm font-bold font-mono tabular-nums">
                    {formatCurrency(acc.balance, acc.currency || currency)}
                  </p>
                </div>
              ))}
            </div>

            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
              <p className="text-xs font-semibold">Bank Statement CSV Import &amp; Reconciliation</p>
              <p className="text-xs text-slate-500">Expected columns: Date, Description, Amount (negative for debit)</p>
              <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800">
                <Upload className="w-3.5 h-3.5" />
                <span>Import Bank Statement CSV</span>
                <input
                  type="file"
                  accept=".csv"
                  onChange={(e) => handleBankCsvImport(e.target.files?.[0])}
                  className="sr-only"
                />
              </label>
              {csvStatus && <p className="text-xs text-emerald-600">{csvStatus}</p>}
            </div>
          </div>

          <div className="lg:col-span-6 p-6 rounded-2xl bg-white dark:bg-[#0D1528] border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex items-center gap-2">
              <QrCode className="w-5 h-5 text-[#0071E3]" />
              <h2 className="text-base font-semibold">UPI Payment Link &amp; Receipt Generator</h2>
            </div>
            <input
              type="text"
              value={qrUpiId}
              onChange={(e) => setQrUpiId(e.target.value)}
              placeholder="Your UPI ID (e.g. sayan@upi)"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm font-mono"
            />
            <div className="grid grid-cols-2 gap-3">
              <input
                type="number"
                min="1"
                value={qrAmount}
                onChange={(e) => setQrAmount(e.target.value)}
                placeholder="Amount (INR)"
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm font-mono"
              />
              <input
                type="text"
                value={qrNote}
                onChange={(e) => setQrNote(e.target.value)}
                placeholder="Payment note"
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060B18] text-sm"
              />
            </div>
            {upiUri ? (
              <div className="p-5 rounded-xl bg-slate-50 dark:bg-[#060B18] border border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Standard NPCI UPI Deep Link Ready</span>
                </div>
                <p className="text-xs font-mono break-all text-slate-700 dark:text-slate-300">
                  {upiUri}
                </p>
                <div className="flex items-center gap-2">
                  <a
                    href={upiUri}
                    className="px-3.5 py-2 rounded-lg bg-[#0071E3] text-white text-xs font-medium"
                  >
                    Open in UPI App
                  </a>
                  <button
                    type="button"
                    onClick={() => navigator.clipboard.writeText(upiUri)}
                    className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium"
                  >
                    Copy UPI URI
                  </button>
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-500">
                Enter your UPI handle above to generate an instant NPCI-compliant payment link for clients.
              </p>
            )}
          </div>
        </div>
      )}

      {subTab === 'reports' && (
        <div className="p-6 rounded-2xl bg-white dark:bg-[#0D1528] border border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold">Profit &amp; Loss Statement (Live Ledger)</h2>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print Statement</span>
            </button>
          </div>
          <div className="divide-y divide-slate-200 dark:divide-slate-800 text-sm font-mono tabular-nums max-w-xl">
            <div className="py-2.5 flex justify-between">
              <span>Gross Realized Income</span>
              <span className="text-emerald-600">{formatCurrency(summary.totalIncome, currency)}</span>
            </div>
            <div className="py-2.5 flex justify-between">
              <span>Less: Total Operating Expenses</span>
              <span className="text-rose-600">({formatCurrency(summary.totalExpenses, currency)})</span>
            </div>
            <div className="py-2.5 flex justify-between font-bold">
              <span>Net Profit / (Loss)</span>
              <span>{formatCurrency(summary.netProfit, currency)}</span>
            </div>
            <div className="py-2.5 flex justify-between text-xs text-slate-500">
              <span>Tax / GST Collected</span>
              <span>{formatCurrency(summary.totalTaxCollected, currency)}</span>
            </div>
            <div className="py-2.5 flex justify-between text-xs text-slate-500">
              <span>Trial Balance Check (Debits / Credits)</span>
              <span>
                {formatCurrency(summary.totalDebits, currency)} / {formatCurrency(summary.totalCredits, currency)}
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
