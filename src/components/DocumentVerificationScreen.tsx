/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  RDAccountData,
  LedgerTransactionRow,
  DaySheetCustomer,
  UploadedDocumentSource,
  ReconciliationSummary,
} from '../types';
import {
  calculateReconciliationSummary,
  removeConfirmedDuplicates,
  isEligibleDepositRow,
} from '../utils/ledgerReconciliation';
import { formatCurrency } from '../utils/rdInterestCalculator';
import { DuplicateReviewPanel } from './DuplicateReviewPanel';
import {
  FileText,
  FileSpreadsheet,
  Image as ImageIcon,
  CheckCircle2,
  AlertTriangle,
  Edit2,
  Trash2,
  Plus,
  ArrowRight,
  RotateCcw,
  User,
  Coins,
  ShieldCheck,
  Check,
  X,
  Users,
  Upload,
  Layers,
  XCircle,
  Lock,
  Loader2,
  Calendar,
} from 'lucide-react';

export interface VerificationRuleOptions {
  applyFinal90DayRule: boolean;
  applyFinal3MonthRule: boolean;
  reconciliationSummary: ReconciliationSummary;
  uploadedDocuments: UploadedDocumentSource[];
}

interface DocumentVerificationScreenProps {
  data: RDAccountData;
  contractualDailyInstallment: number;
  calculationMode?: 'Maturity' | 'Pre-Closure' | 'Daily-Interest' | null;
  uploadedDocuments?: UploadedDocumentSource[];
  initialApplyFinal90DayRule?: boolean;
  initialApplyFinal3MonthRule?: boolean;
  isUploadingAdditional?: boolean;
  additionalUploadStatus?: string;
  additionalUploadError?: string | null;
  onUploadAdditionalDocument?: (file: File, originLabel?: string) => Promise<void>;
  onRemoveDocument?: (docId: string) => void;
  onConfirmAndCalculate: (
    verifiedData: RDAccountData,
    updatedInstallment: number,
    options: VerificationRuleOptions
  ) => void;
  onSelectCustomer?: (customerKey: string) => void;
  onCancel: () => void;
}

const ORIGIN_OPTIONS = [
  { value: '', label: 'Auto-Detect Source' },
  { value: 'Software-Generated Ledger', label: 'Software-Generated Ledger' },
  { value: 'Excel Ledger', label: 'Excel Ledger' },
  { value: 'PDF Statement', label: 'PDF Statement' },
  { value: 'Scanned Document / Photo', label: 'Scanned Document / Photo' },
];

export const DocumentVerificationScreen: React.FC<DocumentVerificationScreenProps> = ({
  data,
  contractualDailyInstallment,
  calculationMode = 'Maturity',
  uploadedDocuments = [],
  initialApplyFinal90DayRule = true,
  initialApplyFinal3MonthRule = true,
  isUploadingAdditional = false,
  additionalUploadStatus = '',
  additionalUploadError = null,
  onUploadAdditionalDocument,
  onRemoveDocument,
  onConfirmAndCalculate,
  onSelectCustomer,
  onCancel,
}) => {
  const isDailyRD = data.rdType === 'Daily RD';
  const isMonthlyRD = data.rdType === 'Monthly RD';
  const isPreClosure = calculationMode === 'Pre-Closure';

  // Top-level editable metadata
  const [customerName, setCustomerName] = useState(data.customerName || 'Not Specified');
  const [accountNumber, setAccountNumber] = useState(data.accountNumber || 'Not Specified');
  const [openingDate, setOpeningDate] = useState(data.openingDate || '');
  const [maturityDate, setMaturityDate] = useState(data.maturityDate || '');
  const [dailyInstallment, setDailyInstallment] = useState<number>(contractualDailyInstallment || 100);

  // Transactions state
  const [transactions, setTransactions] = useState<LedgerTransactionRow[]>(
    data.transactions ? [...data.transactions] : []
  );

  // Reconciliation & Option B duplicate review state
  const [duplicatesReviewed, setDuplicatesReviewed] = useState<boolean>(false);
  const [confirmedWithShortage, setConfirmedWithShortage] = useState<boolean>(false);
  const [selectedOriginOverride, setSelectedOriginOverride] = useState<string>('');
  const additionalFileInputRef = useRef<HTMLInputElement | null>(null);

  // Rule selections (Daily RD 90-day rule default YES; Monthly RD 3-month rule default YES)
  const [applyFinal90DayRule, setApplyFinal90DayRule] = useState<boolean>(
    initialApplyFinal90DayRule !== undefined ? initialApplyFinal90DayRule : true
  );
  const [applyFinal3MonthRule, setApplyFinal3MonthRule] = useState<boolean>(
    initialApplyFinal3MonthRule !== undefined ? initialApplyFinal3MonthRule : true
  );

  // Sync transactions when parent merges additional documents or switches Day Sheet customer
  const dataSyncSignature = useMemo(() => {
    const docIds = uploadedDocuments.map((d) => d.id).join(',');
    const txLen = data.transactions?.length || 0;
    const customerKey = data.selectedCustomerKey || data.customerName || '';
    return `${docIds}|${txLen}|${customerKey}`;
  }, [uploadedDocuments, data.transactions?.length, data.selectedCustomerKey, data.customerName]);

  useEffect(() => {
    setTransactions(data.transactions ? [...data.transactions] : []);
    setCustomerName(data.customerName || 'Not Specified');
    setAccountNumber(data.accountNumber || 'Not Specified');
    if (data.openingDate) setOpeningDate(data.openingDate);
    if (data.maturityDate) setMaturityDate(data.maturityDate);
    // Reset review flags when document set changes so user explicitly reviews newly combined rows
    setDuplicatesReviewed(false);
    setConfirmedWithShortage(false);
  }, [dataSyncSignature]);

  // Row inline edit state
  const [editingRowIndex, setEditingRowIndex] = useState<number | null>(null);
  const [editDate, setEditDate] = useState<string>('');
  const [editAmount, setEditAmount] = useState<string>('');
  const [editParticulars, setEditParticulars] = useState<string>('');
  const [editReceiptNo, setEditReceiptNo] = useState<string>('');

  // Add Row modal/form state
  const [isAddingRow, setIsAddingRow] = useState<boolean>(false);
  const [newDate, setNewDate] = useState<string>('');
  const [newAmount, setNewAmount] = useState<string>('');
  const [newParticulars, setNewParticulars] = useState<string>(
    isMonthlyRD ? 'Monthly RD Collection' : 'Daily RD Collection'
  );
  const [newReceiptNo, setNewReceiptNo] = useState<string>('');

  // Expected payable amount for reconciliation comparison
  const tenureDays = data.configuredTenureDays || data.tenureDays || 365;
  const tenureMonths = data.configuredTenureMonths || data.tenureMonths || 12;
  const expectedPayableAmount = useMemo(() => {
    if (isDailyRD) {
      return Math.round((dailyInstallment * tenureDays + Number.EPSILON) * 100) / 100;
    }
    return Math.round((dailyInstallment * tenureMonths + Number.EPSILON) * 100) / 100;
  }, [isDailyRD, dailyInstallment, tenureDays, tenureMonths]);

  // Effective documents list (fallback to single current document descriptor if parent didn't pass one)
  const effectiveDocuments: UploadedDocumentSource[] = useMemo(() => {
    if (uploadedDocuments.length > 0) {
      return uploadedDocuments;
    }
    return [
      {
        id: 'doc-1',
        fileName: data.fileName || 'Document 1',
        fileSize: data.fileSize || 0,
        format: data.documentFormat || 'Excel',
        originLabel:
          data.documentFormat === 'PDF'
            ? 'PDF Document'
            : data.documentFormat === 'Image'
            ? 'Scanned Image'
            : 'Excel Ledger',
        category: data.documentCategory,
        uploadedAt: new Date().toISOString(),
        transactionCount: transactions.length,
        validTransactionCount: transactions.filter(isEligibleDepositRow).length,
        totalDeposited: data.totalDeposited || 0,
      },
    ];
  }, [uploadedDocuments, data, transactions]);

  // Live Reconciliation + Option B Suspected Duplicates calculation
  const { summary: reconciliationSummary, suspectedDuplicateGroups } = useMemo(
    () =>
      calculateReconciliationSummary({
        documents: effectiveDocuments,
        transactions,
        expectedPayableAmount,
        confirmedWithShortage: isPreClosure ? true : confirmedWithShortage,
        duplicatesReviewed,
      }),
    [
      effectiveDocuments,
      transactions,
      expectedPayableAmount,
      isPreClosure,
      confirmedWithShortage,
      duplicatesReviewed,
    ]
  );

  // Set of entryIds that belong to any suspected duplicate group (for table highlighting)
  const suspectedEntryIdSet = useMemo(() => {
    const set = new Set<string>();
    for (const g of suspectedDuplicateGroups) {
      g.entryIds.forEach((id) => set.add(id));
    }
    return set;
  }, [suspectedDuplicateGroups]);

  const roundedTotalDeposits = reconciliationSummary.combinedDepositTotal;
  const validTxnCount = reconciliationSummary.validTransactionCount;

  // Determine whether the user is allowed to proceed to calculation:
  // - Daily RD (Maturity): strictly requires reconciliationSummary.isReconciled === true
  //   (rejects excess deposits, requires shortage confirmation or extra upload, requires Option B duplicate review)
  // - Monthly RD (Maturity): requires Option B duplicate review if suspected duplicates exist and >= 1 valid transaction
  // - Pre-Closure: requires Option B duplicate review if suspected duplicates exist and >= 1 valid transaction
  const hasUnreviewedDuplicates =
    suspectedDuplicateGroups.length > 0 && !duplicatesReviewed;

  const canProceedToCalculation = isDailyRD && !isPreClosure
    ? reconciliationSummary.isReconciled
    : !hasUnreviewedDuplicates && validTxnCount > 0;

  // Step 8 (Daily RD Final 90-Day Rule Yes/No) MUST appear ONLY after reconciliation succeeds
  const showDaily90DayRuleSelection =
    isDailyRD && !isPreClosure && reconciliationSummary.isReconciled;

  const startEditRow = (index: number) => {
    const t = transactions[index];
    setEditingRowIndex(index);
    setEditDate(t.date || '');
    setEditAmount(String(t.receiptCredit || ''));
    setEditParticulars(t.particulars || '');
    setEditReceiptNo(t.receiptNumber || '');
  };

  const saveEditRow = () => {
    if (editingRowIndex === null) return;
    const numAmt = parseFloat(editAmount);
    const updated = [...transactions];
    const original = updated[editingRowIndex];

    updated[editingRowIndex] = {
      ...original,
      date: editDate.trim(),
      depositDateObj: undefined,
      receiptCredit: !isNaN(numAmt) ? numAmt : original.receiptCredit,
      amount: !isNaN(numAmt) ? numAmt : original.amount,
      particulars: editParticulars.trim(),
      receiptNumber: editReceiptNo.trim(),
      validationStatus: !isNaN(numAmt) && numAmt > 0 ? 'Valid' : 'Uncertain',
    };

    setTransactions(updated);
    setEditingRowIndex(null);
  };

  const cancelEditRow = () => {
    setEditingRowIndex(null);
  };

  const toggleRowExcluded = (index: number) => {
    const updated = [...transactions];
    const t = updated[index];
    const newStatus = t.validationStatus === 'Excluded' ? 'Valid' : 'Excluded';
    updated[index] = {
      ...t,
      isValidPayment: newStatus === 'Valid',
      validationStatus: newStatus,
    };
    setTransactions(updated);
  };

  const handleDeleteRow = (index: number) => {
    const updated = transactions.filter((_, idx) => idx !== index);
    setTransactions(updated);
  };

  const handleRemoveConfirmedDuplicates = (entryIdsToRemove: string[]) => {
    const cleaned = removeConfirmedDuplicates(transactions, entryIdsToRemove);
    setTransactions(cleaned);
    setDuplicatesReviewed(true);
  };

  const handleConfirmKeepAllDuplicates = () => {
    setDuplicatesReviewed(true);
  };

  const handleAddRow = (e: React.FormEvent) => {
    e.preventDefault();
    const num = parseFloat(newAmount);
    if (isNaN(num) || num <= 0) return;

    const newTx: LedgerTransactionRow = {
      rowNum: transactions.length + 1,
      entryId: `manual-${Date.now()}-${transactions.length + 1}`,
      rowPageRef: `Manual #${transactions.length + 1}`,
      date: newDate.trim(),
      particulars: newParticulars.trim() || 'Manual Collection Entry',
      receiptCredit: num,
      rawReceiptCredit: num,
      amount: num,
      receiptNumber: newReceiptNo.trim(),
      sourceDocumentId: 'manual-entry',
      sourceDocumentName: 'Manual Entry',
      sourceDocumentType: 'Verified Manual Addition',
      isSummaryRow: false,
      isValidPayment: true,
      validationStatus: 'Valid',
      type: 'COLLECTION',
      transactionType: 'COLLECTION',
    };

    setTransactions([...transactions, newTx]);
    setIsAddingRow(false);
    setNewDate('');
    setNewAmount('');
    setNewParticulars(isMonthlyRD ? 'Monthly RD Collection' : 'Daily RD Collection');
    setNewReceiptNo('');
  };

  const handleAdditionalFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !onUploadAdditionalDocument) return;
    e.target.value = '';
    await onUploadAdditionalDocument(file, selectedOriginOverride || undefined);
  };

  const handleConfirm = () => {
    if (!canProceedToCalculation) return;

    const verifiedData: RDAccountData = {
      ...data,
      customerName: customerName.trim(),
      accountNumber: accountNumber.trim(),
      openingDate: openingDate.trim(),
      maturityDate: maturityDate.trim(),
      configuredMaturityDate: maturityDate.trim() || data.configuredMaturityDate,
      transactions,
      totalDeposited: roundedTotalDeposits,
      validTransactionCount: validTxnCount,
      configuredDailyInstallment: isDailyRD ? dailyInstallment : undefined,
      configuredMonthlyInstallment: isMonthlyRD ? dailyInstallment : undefined,
      applyFinal90DayRule: isDailyRD ? applyFinal90DayRule : undefined,
      applyFinal3MonthRule: isMonthlyRD ? applyFinal3MonthRule : undefined,
      uploadedDocuments: reconciliationSummary.documents,
      reconciliationSummary,
    };

    onConfirmAndCalculate(verifiedData, dailyInstallment, {
      applyFinal90DayRule,
      applyFinal3MonthRule,
      reconciliationSummary,
      uploadedDocuments: reconciliationSummary.documents,
    });
  };

  const renderFormatIcon = (format?: 'Excel' | 'PDF' | 'Image') => {
    if (format === 'PDF') return <FileText className="w-4 h-4 text-rose-600 shrink-0" />;
    if (format === 'Image') return <ImageIcon className="w-4 h-4 text-indigo-600 shrink-0" />;
    return <FileSpreadsheet className="w-4 h-4 text-emerald-600 shrink-0" />;
  };

  return (
    <div className="w-full max-w-6xl mx-auto px-4 py-8 space-y-7">
      {/* ================================================================= */}
      {/* HEADER BANNER                                                     */}
      {/* ================================================================= */}
      <div className="bg-white border border-gray-200 rounded-3xl p-6 sm:p-8 shadow-xs">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-50 border border-blue-100 text-xs font-bold text-blue-700 mb-2">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>
                {isDailyRD
                  ? 'Daily RD Document Reconciliation & Verification'
                  : 'Monthly RD Ledger Verification & Reconciliation'}
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-gray-900 tracking-tight">
              Verify &amp; Reconcile Documents
            </h1>
            <p className="mt-1 text-sm text-gray-500">
              {isDailyRD
                ? 'Compare extracted deposits against the expected payable amount, upload additional documents if deposits are incomplete, review suspected duplicates, then select the Final 90-Day Rule.'
                : 'Review extracted customer details and transactions, upload supplementary documents if needed, and verify Final 3-Month & 15-Day rule settings.'}
            </p>
          </div>

          <div className="flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-gray-50 border border-gray-200 text-xs font-semibold text-gray-700 self-start md:self-center shrink-0">
            <Layers className="w-4 h-4 text-blue-600" />
            <span>
              {reconciliationSummary.documents.length}{' '}
              {reconciliationSummary.documents.length === 1 ? 'Document' : 'Documents'} Loaded
            </span>
          </div>
        </div>

        {/* Multi-Customer Day Sheet Selector */}
        {data.daySheetCustomers && data.daySheetCustomers.length > 1 && onSelectCustomer && (
          <div className="mt-6 pt-6 border-t border-gray-100">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-gray-700">
                <Users className="w-4 h-4 text-blue-600" />
                <span>Branch Day Sheet: {data.daySheetCustomers.length} Customers Detected</span>
              </div>
              <span className="text-xs text-gray-500">Select target customer from sheet:</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
              {data.daySheetCustomers.map((c: DaySheetCustomer) => {
                const isSelected =
                  c.customerName === customerName ||
                  c.bondNumber === accountNumber ||
                  c.customerName === data.customerName;
                return (
                  <button
                    key={`${c.customerName}-${c.bondNumber}`}
                    type="button"
                    onClick={() => onSelectCustomer(c.bondNumber || c.customerName)}
                    className={`text-left p-3 rounded-xl border text-xs transition-all cursor-pointer ${
                      isSelected
                        ? 'border-blue-500 bg-blue-50 font-bold text-blue-900 ring-2 ring-blue-100'
                        : 'border-gray-200 bg-white text-gray-700 hover:border-gray-300 hover:bg-gray-50'
                    }`}
                  >
                    <div className="font-bold text-sm truncate">{c.customerName}</div>
                    <div className="text-[11px] text-gray-500 flex items-center justify-between mt-1">
                      <span>Bond: {c.bondNumber || 'N/A'}</span>
                      <span className="font-semibold text-gray-700">₹{c.totalDeposited.toLocaleString()}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* ================================================================= */}
      {/* UPLOADED DOCUMENTS & RECONCILIATION SUMMARY PANEL                 */}
      {/* ================================================================= */}
      <div className="bg-white border border-gray-200 rounded-3xl p-6 sm:p-7 shadow-xs space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-extrabold text-gray-900 flex items-center gap-2">
              <Layers className="w-5 h-5 text-blue-600" />
              <span>Document Reconciliation Summary</span>
            </h2>
            <p className="text-xs text-gray-500 mt-0.5">
              Each uploaded document is tracked independently and combined chronologically into one verified ledger.
            </p>
          </div>

          {/* Reconciliation Status Badge */}
          {reconciliationSummary.status === 'excess' && isDailyRD && !isPreClosure ? (
            <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-red-100 border border-red-200 text-xs font-extrabold text-red-800 shrink-0">
              <XCircle className="w-4 h-4" />
              <span>Reconciliation Rejected — Excess Deposits</span>
            </span>
          ) : reconciliationSummary.isReconciled ? (
            <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-100 border border-emerald-200 text-xs font-extrabold text-emerald-800 shrink-0">
              <CheckCircle2 className="w-4 h-4" />
              <span>
                {reconciliationSummary.status === 'confirmed_with_shortage'
                  ? 'Reconciled (Actual Deposits Confirmed)'
                  : 'Reconciled — Exact Match'}
              </span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-amber-100 border border-amber-200 text-xs font-extrabold text-amber-800 shrink-0">
              <AlertTriangle className="w-4 h-4" />
              <span>
                {hasUnreviewedDuplicates
                  ? 'Duplicate Review Pending'
                  : reconciliationSummary.shortageAmount > 0
                  ? 'Deposits Insufficient — Action Needed'
                  : 'Verification Pending'}
              </span>
            </span>
          )}
        </div>

        {/* Uploaded Documents Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {reconciliationSummary.documents.map((doc, idx) => (
            <div
              key={doc.id}
              className="rounded-2xl border border-gray-200 bg-slate-50/70 p-4 flex flex-col justify-between gap-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2.5 min-w-0">
                  <div className="p-2 rounded-xl bg-white border border-gray-200 shrink-0">
                    {renderFormatIcon(doc.format)}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="px-1.5 py-0.5 rounded bg-blue-100 text-blue-800 text-[10px] font-extrabold uppercase">
                        Doc {idx + 1}
                      </span>
                      <span className="text-xs font-bold text-gray-900 truncate" title={doc.fileName}>
                        {doc.fileName}
                      </span>
                    </div>
                    <div className="text-[11px] text-gray-500 mt-0.5">
                      Source: <strong className="text-gray-700">{doc.originLabel}</strong>
                    </div>
                  </div>
                </div>

                {onRemoveDocument && reconciliationSummary.documents.length > 1 && (
                  <button
                    type="button"
                    onClick={() => onRemoveDocument(doc.id)}
                    className="p-1.5 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                    title="Remove this document from combined ledger"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="grid grid-cols-3 gap-2 pt-2 border-t border-gray-200/80 text-[11px]">
                <div>
                  <span className="text-gray-400 block uppercase font-bold text-[9px]">Extracted</span>
                  <span className="font-extrabold font-mono text-gray-900">
                    {formatCurrency(doc.totalDeposited)}
                  </span>
                </div>
                <div>
                  <span className="text-gray-400 block uppercase font-bold text-[9px]">Transactions</span>
                  <span className="font-bold text-emerald-700">{doc.validTransactionCount} rows</span>
                </div>
                <div>
                  <span className="text-gray-400 block uppercase font-bold text-[9px]">Date Range</span>
                  <span className="font-mono text-gray-700">
                    {doc.firstTransactionDate && doc.lastTransactionDate
                      ? `${doc.firstTransactionDate} – ${doc.lastTransactionDate}`
                      : doc.firstTransactionDate || '—'}
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Reconciliation Comparison Metrics */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="rounded-2xl border border-gray-200 bg-white p-4">
            <div className="text-[10px] font-bold uppercase tracking-wider text-gray-400">
              Combined Deposit Total
            </div>
            <div className="text-xl font-black font-mono text-gray-900 mt-1">
              {formatCurrency(reconciliationSummary.combinedDepositTotal)}
            </div>
            <div className="text-[11px] text-gray-500 mt-0.5">
              {reconciliationSummary.validTransactionCount} valid deposits
            </div>
          </div>

          <div className="rounded-2xl border border-gray-200 bg-white p-4">
            <div className="text-[10px] font-bold uppercase tracking-wider text-gray-400">
              Expected Payable Amount
            </div>
            <div className="text-xl font-black font-mono text-blue-700 mt-1">
              {formatCurrency(reconciliationSummary.expectedPayableAmount)}
            </div>
            <div className="text-[11px] text-gray-500 mt-0.5">
              {isDailyRD
                ? `₹${dailyInstallment.toLocaleString()} × ${tenureDays} days`
                : `₹${dailyInstallment.toLocaleString()} × ${tenureMonths} months`}
            </div>
          </div>

          <div
            className={`rounded-2xl border p-4 ${
              reconciliationSummary.excessAmount > 0
                ? 'border-red-200 bg-red-50/70'
                : reconciliationSummary.shortageAmount > 0
                ? 'border-amber-200 bg-amber-50/70'
                : 'border-emerald-200 bg-emerald-50/70'
            }`}
          >
            <div className="text-[10px] font-bold uppercase tracking-wider text-gray-500">
              {reconciliationSummary.excessAmount > 0
                ? 'Excess Amount'
                : reconciliationSummary.shortageAmount > 0
                ? 'Shortage Amount'
                : 'Difference'}
            </div>
            <div
              className={`text-xl font-black font-mono mt-1 ${
                reconciliationSummary.excessAmount > 0
                  ? 'text-red-700'
                  : reconciliationSummary.shortageAmount > 0
                  ? 'text-amber-700'
                  : 'text-emerald-700'
              }`}
            >
              {reconciliationSummary.excessAmount > 0
                ? `+${formatCurrency(reconciliationSummary.excessAmount)}`
                : reconciliationSummary.shortageAmount > 0
                ? `-${formatCurrency(reconciliationSummary.shortageAmount)}`
                : formatCurrency(0)}
            </div>
            <div className="text-[11px] text-gray-600 mt-0.5">
              {reconciliationSummary.excessAmount > 0
                ? 'Exceeds expected payable'
                : reconciliationSummary.shortageAmount > 0
                ? 'Below expected payable'
                : 'Matches expected payable'}
            </div>
          </div>

          <div className="rounded-2xl border border-gray-200 bg-white p-4">
            <div className="text-[10px] font-bold uppercase tracking-wider text-gray-400">
              Combined Date Range
            </div>
            <div className="text-sm font-extrabold font-mono text-gray-900 mt-1.5 flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-gray-400 shrink-0" />
              <span>{reconciliationSummary.firstTransactionDate || '—'}</span>
            </div>
            <div className="text-[11px] font-mono text-gray-500 mt-0.5">
              to {reconciliationSummary.lastTransactionDate || '—'}
            </div>
          </div>
        </div>

        {/* EXCESS REJECTION ALERT (Daily RD Maturity) */}
        {isDailyRD && !isPreClosure && reconciliationSummary.excessAmount > 0 && (
          <div className="rounded-2xl bg-red-50 border-2 border-red-200 p-4.5 flex items-start gap-3">
            <XCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
            <div className="text-xs text-red-900 space-y-1">
              <h4 className="font-extrabold text-sm text-red-950">
                Reconciliation Rejected: Combined Deposits Exceed Expected Amount by{' '}
                {formatCurrency(reconciliationSummary.excessAmount)}
              </h4>
              <p className="leading-relaxed">
                Combined deposits ({formatCurrency(reconciliationSummary.combinedDepositTotal)}) exceed the expected payable amount ({formatCurrency(reconciliationSummary.expectedPayableAmount)}). You cannot proceed to the Final 90-Day Rule or maturity calculation until this excess is resolved. Please review and remove any duplicate entries below, exclude erroneous rows, or remove an overlapping document.
              </p>
            </div>
          </div>
        )}

        {/* INSUFFICIENT DEPOSITS / ADDITIONAL DOCUMENT UPLOAD BAR */}
        {onUploadAdditionalDocument && (
          <div
            className={`rounded-2xl border p-4.5 space-y-3.5 ${
              reconciliationSummary.shortageAmount > 0 && isDailyRD && !isPreClosure
                ? 'bg-amber-50/70 border-amber-200'
                : 'bg-slate-50 border-slate-200'
            }`}
          >
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <h4 className="text-xs font-extrabold uppercase tracking-wider text-gray-800">
                  {reconciliationSummary.shortageAmount > 0
                    ? `Shortage of ${formatCurrency(reconciliationSummary.shortageAmount)} Detected — Upload Another Document`
                    : 'Combine Additional Supporting Document (Optional)'}
                </h4>
                <p className="text-xs text-gray-600 mt-0.5">
                  Upload another Excel, PDF, or scanned ledger (e.g. a software-generated statement covering remaining dates) without restarting configuration.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <select
                  value={selectedOriginOverride}
                  onChange={(e) => setSelectedOriginOverride(e.target.value)}
                  className="bg-white border border-gray-300 rounded-xl px-3 py-2 text-xs font-semibold text-gray-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  aria-label="Document Source Type"
                >
                  {ORIGIN_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>

                <input
                  ref={additionalFileInputRef}
                  type="file"
                  accept=".xlsx,.xls,.pdf,.jpg,.jpeg,.png"
                  onChange={handleAdditionalFileSelected}
                  className="hidden"
                />

                <button
                  type="button"
                  disabled={isUploadingAdditional}
                  onClick={() => additionalFileInputRef.current?.click()}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-xs disabled:opacity-60 transition-all cursor-pointer"
                >
                  {isUploadingAdditional ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>{additionalUploadStatus || 'Processing...'}</span>
                    </>
                  ) : (
                    <>
                      <Upload className="w-3.5 h-3.5" />
                      <span>Upload Additional Document</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {additionalUploadError && (
              <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2 text-xs font-semibold text-red-700">
                {additionalUploadError}
              </div>
            )}

            {/* Explicit shortage confirmation for genuine missed installments (Daily RD Maturity) */}
            {isDailyRD &&
              !isPreClosure &&
              reconciliationSummary.shortageAmount > 0 &&
              reconciliationSummary.excessAmount === 0 && (
                <div className="pt-3 border-t border-amber-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <label className="flex items-start gap-2.5 text-xs text-amber-950 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={confirmedWithShortage}
                      onChange={(e) => setConfirmedWithShortage(e.target.checked)}
                      className="mt-0.5 rounded border-amber-400 text-blue-600 focus:ring-blue-500 cursor-pointer"
                    />
                    <span>
                      <strong>All customer documents have been uploaded</strong> — confirm reconciliation with{' '}
                      <strong>{formatCurrency(reconciliationSummary.combinedDepositTotal)}</strong> actual deposits (shortage of{' '}
                      {formatCurrency(reconciliationSummary.shortageAmount)} represents missed installments, which will not earn interest).
                    </span>
                  </label>
                </div>
              )}
          </div>
        )}

        {/* OPTION B SUSPECTED DUPLICATE REVIEW PANEL */}
        {suspectedDuplicateGroups.length > 0 && (
          <DuplicateReviewPanel
            groups={suspectedDuplicateGroups}
            transactions={transactions}
            duplicatesReviewed={duplicatesReviewed}
            onRemoveConfirmedDuplicates={handleRemoveConfirmedDuplicates}
            onConfirmKeepAll={handleConfirmKeepAllDuplicates}
          />
        )}
      </div>

      {/* ================================================================= */}
      {/* WARNINGS & NOTICES                                                */}
      {/* ================================================================= */}
      {data.extractionWarnings && data.extractionWarnings.length > 0 && (
        <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4.5">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <div className="text-xs text-amber-900">
              <h4 className="font-bold text-amber-950 text-sm mb-1">Extraction Notices</h4>
              <ul className="list-disc list-inside space-y-0.5">
                {data.extractionWarnings.map((w, idx) => (
                  <li key={idx}>{w}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* CUSTOMER & ACCOUNT DETAILS CARD (EDITABLE)                        */}
      {/* ================================================================= */}
      <div className="bg-white border border-gray-200 rounded-3xl p-6 sm:p-8 shadow-xs">
        <div className="flex items-center justify-between mb-5">
          <h2 className="text-lg font-bold text-gray-900 flex items-center gap-2">
            <User className="w-5 h-5 text-blue-600" />
            <span>Account &amp; Scheme Details</span>
          </h2>
          <span className="text-xs text-gray-400 font-medium">Fields are editable before calculating</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-2xl border border-gray-200 p-3.5 bg-gray-50/50">
            <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-1">
              Customer Name
            </label>
            <input
              type="text"
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              className="w-full bg-white border border-gray-200 rounded-xl px-3 py-1.5 text-sm font-bold text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div className="rounded-2xl border border-gray-200 p-3.5 bg-gray-50/50">
            <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-1">
              Account / Bond Number
            </label>
            <input
              type="text"
              value={accountNumber}
              onChange={(e) => setAccountNumber(e.target.value)}
              className="w-full bg-white border border-gray-200 rounded-xl px-3 py-1.5 text-sm font-bold text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div className="rounded-2xl border border-gray-200 p-3.5 bg-gray-50/50">
            <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-1">
              Opening / First Deposit Date
            </label>
            <input
              type="text"
              value={openingDate}
              onChange={(e) => setOpeningDate(e.target.value)}
              placeholder="DD-MM-YYYY"
              className="w-full bg-white border border-gray-200 rounded-xl px-3 py-1.5 text-sm font-bold text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div className="rounded-2xl border border-gray-200 p-3.5 bg-gray-50/50">
            <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-1">
              Maturity Date
            </label>
            <input
              type="text"
              value={maturityDate}
              onChange={(e) => setMaturityDate(e.target.value)}
              placeholder="DD-MM-YYYY"
              className="w-full bg-white border border-gray-200 rounded-xl px-3 py-1.5 text-sm font-bold text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
        </div>

        {/* Daily RD Contractual Installment */}
        {isDailyRD && (
          <div className="mt-5 p-4 rounded-2xl bg-blue-50/60 border border-blue-100 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-xl bg-blue-600 text-white shrink-0">
                <Coins className="w-5 h-5" />
              </div>
              <div>
                <div className="text-xs font-bold text-blue-900">Contractual Daily Installment</div>
                <div className="text-[11px] text-blue-700">
                  Required 90-day amount = ₹{dailyInstallment.toLocaleString()} × 90 ={' '}
                  <span className="font-extrabold text-blue-900">
                    ₹{(dailyInstallment * 90).toLocaleString()}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 self-start sm:self-center">
              <span className="text-xs font-bold text-blue-800">₹</span>
              <input
                type="number"
                min="1"
                step="1"
                value={dailyInstallment}
                onChange={(e) => setDailyInstallment(Math.max(1, parseFloat(e.target.value) || 100))}
                className="w-24 bg-white border border-blue-200 rounded-xl px-3 py-1.5 text-sm font-bold text-blue-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <span className="text-xs text-blue-700">/ day</span>
            </div>
          </div>
        )}

        {/* Monthly RD Contractual Installment & Final 3-Month Rule Confirmation */}
        {isMonthlyRD && (
          <div className="mt-5 space-y-3">
            <div className="p-4 rounded-2xl bg-emerald-50/60 border border-emerald-100 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-xl bg-emerald-600 text-white shrink-0">
                  <Coins className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-xs font-bold text-emerald-900">Contractual Monthly Installment</div>
                  <div className="text-[11px] text-emerald-700">
                    Total scheduled deposits ({tenureMonths} months) = ₹{dailyInstallment.toLocaleString()} × {tenureMonths} ={' '}
                    <span className="font-extrabold text-emerald-900">
                      ₹{(dailyInstallment * tenureMonths).toLocaleString()}
                    </span>{' '}
                    &bull; Required Final 3-Month Amount ={' '}
                    <span className="font-extrabold text-emerald-900">
                      ₹{(dailyInstallment * 3).toLocaleString()}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 self-start sm:self-center">
                <span className="text-xs font-bold text-emerald-800">₹</span>
                <input
                  type="number"
                  min="100"
                  step="100"
                  value={dailyInstallment}
                  onChange={(e) => setDailyInstallment(Math.max(100, parseFloat(e.target.value) || 1000))}
                  className="w-28 bg-white border border-emerald-200 rounded-xl px-3 py-1.5 text-sm font-bold text-emerald-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
                <span className="text-xs text-emerald-700">/ month</span>
              </div>
            </div>

            {!isPreClosure && (
              <div className="p-4 rounded-2xl bg-slate-50 border border-emerald-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-extrabold text-gray-900">
                    Apply Final 3-Month Rule?
                  </div>
                  <div className="text-[11px] text-gray-600 mt-0.5">
                    {applyFinal3MonthRule
                      ? `YES — Deposits above ₹${(dailyInstallment * 3).toLocaleString()} in the final 3 calendar months go to non-profit.`
                      : 'NO — Final 3-month excess limit disabled.'}{' '}
                    Final Installment 15-Day Rule applies separately.
                  </div>
                </div>

                <div className="inline-flex rounded-xl bg-white p-1 border border-emerald-200 shadow-xs shrink-0" role="radiogroup" aria-label="Apply Final 3-Month Rule?">
                  <button
                    type="button"
                    role="radio"
                    aria-checked={applyFinal3MonthRule}
                    onClick={() => setApplyFinal3MonthRule(true)}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      applyFinal3MonthRule
                        ? 'bg-emerald-600 text-white'
                        : 'text-gray-600 hover:bg-gray-50'
                    }`}
                  >
                    Yes
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={!applyFinal3MonthRule}
                    onClick={() => setApplyFinal3MonthRule(false)}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      !applyFinal3MonthRule
                        ? 'bg-slate-800 text-white'
                        : 'text-gray-600 hover:bg-gray-50'
                    }`}
                  >
                    No
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* ================================================================= */}
      {/* CONSOLIDATED TRANSACTIONS TABLE                                   */}
      {/* ================================================================= */}
      <div className="bg-white border border-gray-200 rounded-3xl overflow-hidden shadow-xs">
        <div className="p-6 sm:p-7 border-b border-gray-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-lg font-bold text-gray-900">
              Consolidated Transactions ({transactions.length} rows)
            </h3>
            <p className="mt-0.5 text-xs text-gray-500">
              Combined chronologically across all uploaded documents with original source references preserved.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setIsAddingRow(!isAddingRow)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-gray-200 bg-gray-50 hover:bg-gray-100 text-xs font-bold text-gray-700 transition-colors self-start sm:self-auto cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 text-blue-600" />
            <span>Add Transaction</span>
          </button>
        </div>

        {/* Add Row Form */}
        {isAddingRow && (
          <form onSubmit={handleAddRow} className="p-4 bg-blue-50/50 border-b border-blue-100">
            <div className="text-xs font-bold text-blue-900 mb-2">Add Missing Transaction</div>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 mb-3">
              <input
                type="text"
                placeholder="Date (DD-MM-YYYY)"
                value={newDate}
                onChange={(e) => setNewDate(e.target.value)}
                required
                className="bg-white border border-gray-200 rounded-xl px-3 py-1.5 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <input
                type="number"
                step="0.01"
                placeholder="Deposit Amount (₹)"
                value={newAmount}
                onChange={(e) => setNewAmount(e.target.value)}
                required
                className="bg-white border border-gray-200 rounded-xl px-3 py-1.5 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <input
                type="text"
                placeholder="Particulars / Scheme"
                value={newParticulars}
                onChange={(e) => setNewParticulars(e.target.value)}
                className="bg-white border border-gray-200 rounded-xl px-3 py-1.5 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <input
                type="text"
                placeholder="Receipt / Voucher No"
                value={newReceiptNo}
                onChange={(e) => setNewReceiptNo(e.target.value)}
                className="bg-white border border-gray-200 rounded-xl px-3 py-1.5 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsAddingRow(false)}
                className="px-3 py-1.5 rounded-lg border border-gray-200 bg-white text-xs text-gray-600 hover:bg-gray-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-bold hover:bg-blue-700 cursor-pointer"
              >
                Add Row
              </button>
            </div>
          </form>
        )}

        <div className="overflow-x-auto max-h-[480px]">
          <table className="w-full text-left text-xs text-gray-700">
            <thead className="bg-gray-50/90 sticky top-0 border-b border-gray-100 text-[11px] font-bold uppercase tracking-wider text-gray-500 z-10">
              <tr>
                <th className="py-3 px-4">Ref</th>
                <th className="py-3 px-4">Date</th>
                <th className="py-3 px-4">Source Document</th>
                <th className="py-3 px-4">Particulars</th>
                <th className="py-3 px-4">Receipt (₹)</th>
                <th className="py-3 px-4">Receipt #</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 font-medium">
              {transactions.map((tx, idx) => {
                const isEditing = editingRowIndex === idx;
                const isExcluded = tx.validationStatus === 'Excluded' || !tx.isValidPayment;
                const entryId = tx.entryId || `row-${tx.rowNum}-${idx}`;
                const isSuspectedDup = suspectedEntryIdSet.has(entryId);

                if (isEditing) {
                  return (
                    <tr key={entryId} className="bg-blue-50/40">
                      <td className="py-2.5 px-4 font-mono text-gray-400">#{idx + 1}</td>
                      <td className="py-2.5 px-4">
                        <input
                          type="text"
                          value={editDate}
                          onChange={(e) => setEditDate(e.target.value)}
                          className="w-28 bg-white border border-blue-300 rounded-lg px-2 py-1 text-xs font-bold"
                        />
                      </td>
                      <td className="py-2.5 px-4 text-[11px] text-gray-500">
                        {tx.sourceDocumentName || effectiveDocuments[0]?.fileName || 'Doc 1'}
                      </td>
                      <td className="py-2.5 px-4">
                        <input
                          type="text"
                          value={editParticulars}
                          onChange={(e) => setEditParticulars(e.target.value)}
                          className="w-full bg-white border border-blue-300 rounded-lg px-2 py-1 text-xs"
                        />
                      </td>
                      <td className="py-2.5 px-4">
                        <input
                          type="number"
                          step="0.01"
                          value={editAmount}
                          onChange={(e) => setEditAmount(e.target.value)}
                          className="w-24 bg-white border border-blue-300 rounded-lg px-2 py-1 text-xs font-bold"
                        />
                      </td>
                      <td className="py-2.5 px-4">
                        <input
                          type="text"
                          value={editReceiptNo}
                          onChange={(e) => setEditReceiptNo(e.target.value)}
                          className="w-20 bg-white border border-blue-300 rounded-lg px-2 py-1 text-xs"
                        />
                      </td>
                      <td className="py-2.5 px-4">
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-blue-100 text-blue-700">
                          Editing
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={saveEditRow}
                          className="p-1 rounded text-emerald-600 hover:bg-emerald-50 mr-1 cursor-pointer"
                          title="Save changes"
                        >
                          <Check className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={cancelEditRow}
                          className="p-1 rounded text-gray-400 hover:bg-gray-100 cursor-pointer"
                          title="Cancel"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  );
                }

                return (
                  <tr
                    key={entryId}
                    className={`transition-colors hover:bg-gray-50/70 ${
                      isExcluded
                        ? 'opacity-50 bg-gray-50/40 line-through'
                        : isSuspectedDup
                        ? 'bg-amber-50/60'
                        : ''
                    }`}
                  >
                    <td className="py-2.5 px-4 font-mono text-[11px] text-gray-400">
                      {tx.rowPageRef || `#${idx + 1}`}
                    </td>
                    <td className="py-2.5 px-4 font-semibold text-gray-900 whitespace-nowrap">
                      {tx.date || '—'}
                    </td>
                    <td className="py-2.5 px-4 max-w-[170px]">
                      <div
                        className="font-semibold text-indigo-800 truncate text-[11px]"
                        title={tx.sourceDocumentName || effectiveDocuments[0]?.fileName}
                      >
                        {tx.sourceDocumentName || effectiveDocuments[0]?.fileName || 'Document 1'}
                      </div>
                      <div className="text-[10px] text-gray-400 truncate">
                        {tx.sourceDocumentType || effectiveDocuments[0]?.originLabel || 'Ledger'}
                      </div>
                    </td>
                    <td className="py-2.5 px-4 text-gray-600 max-w-xs truncate" title={tx.particulars}>
                      {tx.particulars || 'Deposit'}
                    </td>
                    <td className="py-2.5 px-4 font-bold text-gray-900 font-mono">
                      ₹{(Number(tx.receiptCredit) || 0).toLocaleString()}
                    </td>
                    <td className="py-2.5 px-4 text-gray-500 font-mono text-[11px]">
                      {tx.receiptNumber || '—'}
                    </td>
                    <td className="py-2.5 px-4">
                      {isSuspectedDup && !isExcluded ? (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                          Suspected Dup
                        </span>
                      ) : (
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            tx.validationStatus === 'Valid' || (!tx.validationStatus && tx.isValidPayment)
                              ? 'bg-emerald-50 text-emerald-700'
                              : tx.validationStatus === 'Uncertain'
                              ? 'bg-amber-50 text-amber-700'
                              : 'bg-gray-100 text-gray-600'
                          }`}
                        >
                          {tx.validationStatus || (tx.isValidPayment ? 'Valid' : 'Excluded')}
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => startEditRow(idx)}
                        className="p-1 rounded text-blue-600 hover:bg-blue-50 mr-1 cursor-pointer"
                        title="Edit row values"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleRowExcluded(idx)}
                        className="p-1 rounded text-amber-600 hover:bg-amber-50 mr-1 text-[11px] font-semibold cursor-pointer"
                        title={isExcluded ? 'Include in calculation' : 'Exclude from calculation'}
                      >
                        {isExcluded ? 'Include' : 'Exclude'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteRow(idx)}
                        className="p-1 rounded text-red-500 hover:bg-red-50 cursor-pointer"
                        title="Delete row"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* ================================================================= */}
      {/* STEP 8 (DAILY RD ONLY): APPLY FINAL 90-DAY RULE SELECTION         */}
      {/* Appears ONLY after document reconciliation succeeds!              */}
      {/* ================================================================= */}
      {isDailyRD && !isPreClosure && (
        showDaily90DayRuleSelection ? (
          <div className="bg-gradient-to-br from-blue-50 via-indigo-50/50 to-white border-2 border-blue-300 rounded-3xl p-6 shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <span className="inline-block px-2.5 py-0.5 rounded-md bg-emerald-100 text-emerald-800 text-[10px] font-extrabold uppercase tracking-wider mb-1">
                    Reconciliation Complete • Final Calculation Option
                  </span>
                  <h3 className="text-lg font-extrabold text-gray-900">
                    Apply Final 90-Day Rule?
                  </h3>
                  <p className="text-xs text-gray-600 mt-0.5">
                    Starting Date: <strong className="font-mono">{openingDate || '—'}</strong> &bull; Maturity Date:{' '}
                    <strong className="font-mono">{maturityDate || '—'}</strong> &bull; Required 90-Day Limit:{' '}
                    <strong className="font-mono text-blue-800">{formatCurrency(dailyInstallment * 90)}</strong>
                  </p>
                </div>
              </div>

              <div
                className="inline-flex rounded-xl bg-white p-1 border-2 border-blue-200 shadow-xs shrink-0"
                role="radiogroup"
                aria-label="Apply Final 90-Day Rule?"
              >
                <button
                  type="button"
                  role="radio"
                  aria-checked={applyFinal90DayRule}
                  onClick={() => setApplyFinal90DayRule(true)}
                  className={`px-5 py-2.5 rounded-lg text-sm font-extrabold transition-all cursor-pointer ${
                    applyFinal90DayRule
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'text-gray-600 hover:bg-gray-50'
                  }`}
                >
                  Yes (Default)
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={!applyFinal90DayRule}
                  onClick={() => setApplyFinal90DayRule(false)}
                  className={`px-5 py-2.5 rounded-lg text-sm font-extrabold transition-all cursor-pointer ${
                    !applyFinal90DayRule
                      ? 'bg-slate-800 text-white shadow-xs'
                      : 'text-gray-600 hover:bg-gray-50'
                  }`}
                >
                  No
                </button>
              </div>
            </div>

            <div className="rounded-2xl bg-white/90 border border-blue-100 px-4 py-3 text-xs text-gray-700 leading-relaxed">
              {applyFinal90DayRule ? (
                <span>
                  <strong className="text-blue-900">YES selected:</strong> Apply the existing Daily RD final 90-day adjustment rule. Deposits exceeding{' '}
                  <strong>{formatCurrency(dailyInstallment * 90)}</strong> in the final 90 calendar days are separated as non-profit amount (A), and interest is computed on adjusted principal (X = Total Deposits − A).
                </span>
              ) : (
                <span>
                  <strong className="text-slate-900">NO selected:</strong> Do not apply the final 90-day non-profit adjustment (A = ₹0). Use the standard Daily RD maturity calculation on all eligible deposits during the RD period.
                </span>
              )}
            </div>
          </div>
        ) : (
          <div className="rounded-2xl bg-slate-100/80 border border-slate-200 px-5 py-4 flex items-center gap-3 text-xs text-slate-600">
            <Lock className="w-4 h-4 text-slate-400 shrink-0" />
            <span>
              <strong>Step 8 (Apply Final 90-Day Rule?)</strong> will unlock automatically once document reconciliation is completed above
              {reconciliationSummary.excessAmount > 0
                ? ' (resolve the excess deposit amount first).'
                : hasUnreviewedDuplicates
                ? ' (complete the suspected duplicate review first).'
                : reconciliationSummary.shortageAmount > 0
                ? ' (upload additional supporting documents or confirm actual deposits with missed installments).'
                : '.'}
            </span>
          </div>
        )
      )}

      {/* ================================================================= */}
      {/* BOTTOM ACTION BAR                                                 */}
      {/* ================================================================= */}
      <div className="bg-white border border-gray-200 rounded-3xl p-5 sm:p-6 shadow-md flex flex-col sm:flex-row items-center justify-between gap-4">
        <button
          type="button"
          onClick={onCancel}
          className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl border border-gray-200 bg-white text-sm font-semibold text-gray-700 hover:bg-gray-50 transition-colors cursor-pointer"
        >
          <RotateCcw className="w-4 h-4 text-gray-400" />
          <span>Start Over / Upload Different Document</span>
        </button>

        <div className="flex flex-col sm:flex-row items-center gap-3 w-full sm:w-auto">
          {!canProceedToCalculation && (
            <span className="text-xs font-semibold text-amber-700">
              {reconciliationSummary.excessAmount > 0 && isDailyRD && !isPreClosure
                ? 'Resolve excess deposits to continue'
                : hasUnreviewedDuplicates
                ? 'Confirm duplicate review to continue'
                : 'Complete reconciliation to continue'}
            </span>
          )}
          <button
            type="button"
            disabled={!canProceedToCalculation}
            onClick={handleConfirm}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-8 py-3.5 rounded-xl bg-blue-600 hover:bg-blue-700 active:scale-[0.99] text-white text-base font-extrabold shadow-lg shadow-blue-200 disabled:opacity-45 disabled:cursor-not-allowed transition-all cursor-pointer"
          >
            <span>
              {isPreClosure ? 'Confirm & Calculate Pre-Closure' : 'Confirm & Calculate Maturity'}
            </span>
            <ArrowRight className="w-5 h-5" />
          </button>
        </div>
      </div>
    </div>
  );
};
