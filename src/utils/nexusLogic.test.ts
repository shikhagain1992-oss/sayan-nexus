import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateInvoiceTotal,
  computeDashboardKPIs,
  computeFinancialSummary,
  computeLoginCooldownSeconds,
  deriveGroupNameFromFiles,
  evaluatePasswordStrength,
  hasRolePermission,
  inferFileKind,
  isSuperAdminAccount,
  resolveGroupCoverThumbnail,
  resolveUniqueFileName,
  sanitizeExternalUrl,
  slugifyText,
  sortGroupsAlphabetically,
} from './nexusLogic';
import type { DocumentGroupRecord, InvoiceRecord, TransactionRecord } from '../types/nexus';

test('invoice GST and total calculation handles precision accurately', () => {
  const res = calculateInvoiceTotal(10000, 18);
  assert.equal(res.subtotal, 10000);
  assert.equal(res.taxAmount, 1800);
  assert.equal(res.total, 11800);

  const zero = calculateInvoiceTotal(-50, 18);
  assert.equal(zero.total, 0);
});

test('double-entry financial summary computes P&L, pending payments, and balanced ledger', () => {
  const txs: TransactionRecord[] = [
    {
      id: 't1',
      ownerId: 'u1',
      type: 'income',
      title: 'Client Milestone 1',
      amount: 50000,
      taxAmount: 9000,
      currency: 'INR',
      category: 'Development',
      debitAccount: 'HDFC Business',
      creditAccount: 'Service Revenue',
      paymentMethod: 'upi',
      status: 'paid',
      date: '2026-06-01',
    },
    {
      id: 't2',
      ownerId: 'u1',
      type: 'expense',
      title: 'Cloud Infrastructure',
      amount: 8500,
      taxAmount: 0,
      currency: 'INR',
      category: 'Hosting',
      debitAccount: 'Infrastructure Expense',
      creditAccount: 'HDFC Business',
      paymentMethod: 'card',
      status: 'reconciled',
      date: '2026-06-02',
    },
    {
      id: 't3',
      ownerId: 'u1',
      type: 'income',
      title: 'Retainer Pending',
      amount: 12000,
      currency: 'INR',
      category: 'Retainer',
      debitAccount: 'Accounts Receivable',
      creditAccount: 'Service Revenue',
      paymentMethod: 'bank_transfer',
      status: 'pending',
      date: '2026-06-05',
    },
  ];
  const invoices: InvoiceRecord[] = [
    {
      id: 'inv1',
      ownerId: 'u1',
      invoiceNumber: 'INV-101',
      clientName: 'Acme Corp',
      subtotal: 10000,
      gstRate: 18,
      total: 11800,
      currency: 'INR',
      status: 'sent',
      dueDate: '2026-06-20',
    },
  ];

  const summary = computeFinancialSummary(txs, invoices);
  assert.equal(summary.totalIncome, 50000);
  assert.equal(summary.totalExpenses, 8500);
  assert.equal(summary.netProfit, 41500);
  assert.equal(summary.totalTaxCollected, 9000);
  assert.equal(summary.pendingPayments, 23800);
  assert.equal(summary.isLedgerBalanced, true);
  assert.equal(summary.totalDebits, summary.totalCredits);
});

test('document vault never overwrites duplicate filenames and sorts groups A-Z', () => {
  const existing = ['Aadhaar_Digital.pdf', 'Aadhaar_Camera_Photo.jpg', 'Aadhaar_Digital (2).pdf'];
  assert.equal(resolveUniqueFileName('Aadhaar_Back_Side.jpg', existing), 'Aadhaar_Back_Side.jpg');
  assert.equal(resolveUniqueFileName('Aadhaar_Digital.pdf', existing), 'Aadhaar_Digital (3).pdf');
  assert.equal(inferFileKind('application/pdf', 'doc.pdf'), 'pdf');
  assert.equal(inferFileKind('image/jpeg', 'front.jpg'), 'image');
  assert.equal(inferFileKind('application/zip', 'archive.zip'), 'archive');

  const groups: DocumentGroupRecord[] = [
    { id: 'g2', ownerId: 'u1', name: 'PAN Card', category: 'Identity', isSensitive: true, isDeleted: false, fileCount: 2 },
    { id: 'g1', ownerId: 'u1', name: 'Aadhaar Card', category: 'Identity', isSensitive: true, isDeleted: false, fileCount: 3 },
    { id: 'g3', ownerId: 'u1', name: 'Degree Certificate', category: 'Education', isSensitive: false, isDeleted: false, fileCount: 1 },
  ];
  const sorted = sortGroupsAlphabetically(groups);
  assert.deepEqual(sorted.map((g) => g.name), ['Aadhaar Card', 'Degree Certificate', 'PAN Card']);
});

test('RBAC, Super Admin verification, password strength, and rate limiting work strictly', () => {
  assert.equal(isSuperAdminAccount('shikhagain1992@gmail.com', true), true);
  assert.equal(isSuperAdminAccount('shikhagain1992@gmail.com', false), false);
  assert.equal(isSuperAdminAccount('other@example.com', true), false);

  assert.equal(hasRolePermission('super_admin', [], 'finance'), true);
  assert.equal(hasRolePermission('viewer', [], 'finance'), false);
  assert.equal(hasRolePermission('viewer', ['finance'], 'finance'), true);

  assert.equal(evaluatePasswordStrength('abc').score, 0);
  assert.equal(evaluatePasswordStrength('SayanNexus!2026').score, 4);

  assert.equal(computeLoginCooldownSeconds(2), 0);
  assert.equal(computeLoginCooldownSeconds(3), 15);
  assert.equal(computeLoginCooldownSeconds(4), 30);
  assert.equal(slugifyText('Building SAYAN NEXUS v2!'), 'building-sayan-nexus-v2');
});

test('dashboard KPIs return honest zeros on empty database', () => {
  const kpis = computeDashboardKPIs({
    projects: [],
    clients: [],
    proposals: [],
    transactions: [],
    invoices: [],
    authorizations: [],
    documents: [],
    tasks: [],
  });
  assert.equal(kpis.totalProjects, 0);
  assert.equal(kpis.totalIncome, 0);
  assert.equal(kpis.documentsUploaded, 0);
  assert.equal(kpis.githubContributions, null);
});

test('vault photo thumbnail resolution prioritizes image thumbnails and handles mobile formats', () => {
  assert.equal(inferFileKind('', 'IMG_2026.HEIC'), 'image');
  assert.equal(inferFileKind('', 'scan_front.avif'), 'image');
  assert.equal(deriveGroupNameFromFiles(['Aadhaar_Front_Scan.jpg']), 'Aadhaar Front Scan');
  assert.equal(deriveGroupNameFromFiles([]), 'Untitled Document');

  const cover = resolveGroupCoverThumbnail(
    { id: 'grp1', thumbnailUrl: '' },
    [
      { id: 'd1', groupId: 'grp1', fileKind: 'pdf', fileUrl: '', isDeleted: false },
      { id: 'd2', groupId: 'grp1', fileKind: 'image', fileUrl: '', isDeleted: false },
    ],
    { d2: 'data:image/webp;base64,abc123' }
  );
  assert.equal(cover, 'data:image/webp;base64,abc123');
});

test('sanitizeExternalUrl allows safe web and hash URLs and blocks javascript/data injection', () => {
  assert.equal(
    sanitizeExternalUrl('https://github.com/shikhagain1992-oss/sayan-nexus'),
    'https://github.com/shikhagain1992-oss/sayan-nexus'
  );
  assert.equal(sanitizeExternalUrl('#projects'), '#projects');
  assert.equal(sanitizeExternalUrl('./assets/images/profile-photo.jpg'), './assets/images/profile-photo.jpg');
  assert.equal(sanitizeExternalUrl('javascript:alert(1)'), null);
  assert.equal(sanitizeExternalUrl('JAVASCRIPT:void(0)'), null);
  assert.equal(sanitizeExternalUrl('data:text/html,<script>alert(1)</script>'), null);
  assert.equal(sanitizeExternalUrl('//evil.example.com/phish'), null);
});
