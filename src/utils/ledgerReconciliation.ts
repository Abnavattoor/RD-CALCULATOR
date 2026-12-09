/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  RDAccountData,
  LedgerTransactionRow,
  UploadedDocumentSource,
  SuspectedDuplicateGroup,
  ReconciliationSummary,
  ReconciliationStatus,
} from '../types';
import { parseDate, formatDateDisplay } from './excelParser';

function roundMoney(val: number): number {
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

function getTxDate(tx: LedgerTransactionRow): Date | null {
  if (tx.depositDateObj && !Number.isNaN(tx.depositDateObj.getTime())) {
    return new Date(
      tx.depositDateObj.getFullYear(),
      tx.depositDateObj.getMonth(),
      tx.depositDateObj.getDate()
    );
  }
  return parseDate(tx.date);
}

function toIsoDateKey(d: Date | null, fallbackStr?: string): string {
  if (d) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }
  return (fallbackStr || '').trim().toLowerCase();
}

export function isEligibleDepositRow(tx: LedgerTransactionRow): boolean {
  if (!tx) return false;
  if (tx.isSummaryRow || tx.isClosureRow) return false;
  if (tx.validationStatus === 'Excluded') return false;
  if (!tx.isValidPayment) return false;
  const amt = Number(tx.receiptCredit);
  return Number.isFinite(amt) && amt > 0;
}

/**
 * Derive a clear human-readable source origin label for an uploaded document.
 */
export function inferDocumentOriginLabel(data: RDAccountData, originOverride?: string): string {
  if (originOverride && originOverride.trim()) {
    return originOverride.trim();
  }
  const format = data.documentFormat || 'Excel';
  const category = data.documentCategory || '';

  if (format === 'PDF') {
    if (category.toLowerCase().includes('scanned')) {
      return 'Scanned PDF Document';
    }
    return 'Software-Generated PDF Ledger';
  }
  if (format === 'Image') {
    return data.isNitcTemplate ? 'Software-Generated Statement (Image)' : 'Scanned Document Image';
  }
  if (data.isDaySheet || category.toLowerCase().includes('day sheet')) {
    return 'Excel Branch Day Sheet';
  }
  return 'Excel Ledger';
}

/**
 * Compute summary statistics (date range, count, total deposits) for a set of transactions.
 */
export function computeTransactionDateBounds(transactions: LedgerTransactionRow[]): {
  firstTransactionDate?: string;
  lastTransactionDate?: string;
} {
  const validDates = transactions
    .filter(isEligibleDepositRow)
    .map((tx) => getTxDate(tx))
    .filter((d): d is Date => d !== null)
    .sort((a, b) => a.getTime() - b.getTime());

  if (validDates.length === 0) {
    return {};
  }

  return {
    firstTransactionDate: formatDateDisplay(validDates[0]),
    lastTransactionDate: formatDateDisplay(validDates[validDates.length - 1]),
  };
}

/**
 * Tag every transaction in a newly parsed document with immutable source document metadata
 * and create the corresponding UploadedDocumentSource descriptor.
 */
export function createTaggedDocumentBundle(
  parsedData: RDAccountData,
  docIndex: number,
  originOverride?: string
): {
  documentSource: UploadedDocumentSource;
  taggedTransactions: LedgerTransactionRow[];
} {
  const docId = `doc-${docIndex}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const originLabel = inferDocumentOriginLabel(parsedData, originOverride);
  const fileName = parsedData.fileName || `Document ${docIndex}`;

  const taggedTransactions: LedgerTransactionRow[] = (parsedData.transactions || []).map(
    (tx, idx) => ({
      ...tx,
      entryId: tx.entryId || `${docId}-row-${idx + 1}`,
      sourceDocumentId: tx.sourceDocumentId || docId,
      sourceDocumentName: tx.sourceDocumentName || fileName,
      sourceDocumentType: tx.sourceDocumentType || originLabel,
    })
  );

  const validRows = taggedTransactions.filter(isEligibleDepositRow);
  const totalDeposited = roundMoney(
    validRows.reduce((sum, tx) => sum + (Number(tx.receiptCredit) || 0), 0)
  );
  const { firstTransactionDate, lastTransactionDate } =
    computeTransactionDateBounds(taggedTransactions);

  const documentSource: UploadedDocumentSource = {
    id: docId,
    fileName,
    fileSize: parsedData.fileSize || 0,
    format: parsedData.documentFormat || 'Excel',
    originLabel,
    category: parsedData.documentCategory,
    uploadedAt: new Date().toISOString(),
    transactionCount: taggedTransactions.length,
    validTransactionCount: validRows.length,
    totalDeposited,
    firstTransactionDate,
    lastTransactionDate,
  };

  return { documentSource, taggedTransactions };
}

/**
 * Combine an additional uploaded document into the existing combined RD ledger
 * WITHOUT deleting any existing transactions or automatically dropping duplicates (Option B).
 */
export function mergeDocumentIntoLedger(
  existingDocuments: UploadedDocumentSource[],
  existingTransactions: LedgerTransactionRow[],
  newParsedData: RDAccountData,
  originOverride?: string
): {
  documents: UploadedDocumentSource[];
  transactions: LedgerTransactionRow[];
  addedDocument: UploadedDocumentSource;
} {
  const nextIndex = existingDocuments.length + 1;
  const { documentSource, taggedTransactions } = createTaggedDocumentBundle(
    newParsedData,
    nextIndex,
    originOverride
  );

  const combinedRaw = [...existingTransactions, ...taggedTransactions];

  // Sort chronologically while preserving original relative order for equal/missing dates
  const indexed = combinedRaw.map((tx, idx) => ({
    tx,
    idx,
    time: getTxDate(tx)?.getTime() ?? Number.MAX_SAFE_INTEGER,
  }));

  indexed.sort((a, b) => {
    if (a.time !== b.time) return a.time - b.time;
    return a.idx - b.idx;
  });

  // Re-index consolidated rowNum cleanly while preserving sourceDocumentId / sourceDocumentName / rowPageRef
  const consolidated: LedgerTransactionRow[] = indexed.map((item, idx) => ({
    ...item.tx,
    rowNum: idx + 1,
  }));

  return {
    documents: [...existingDocuments, documentSource],
    transactions: consolidated,
    addedDocument: documentSource,
  };
}

/**
 * Option B Duplicate Detection:
 * Highlight suspected duplicate transactions WITHOUT automatically deleting them.
 *
 * Detection rules:
 * 1. Identical non-empty receiptNumber across multiple valid transactions.
 * 2. Identical deposit date + identical deposit amount across DIFFERENT source documents
 *    (unless both entries carry distinct non-empty receipt numbers).
 * 3. Exact duplicate within the same document when date, amount, AND non-empty particulars match
 *    and they do not have distinct receipt numbers.
 */
export function detectSuspectedDuplicates(
  transactions: LedgerTransactionRow[]
): SuspectedDuplicateGroup[] {
  const validRows = transactions.filter(isEligibleDepositRow);
  const groups: SuspectedDuplicateGroup[] = [];
  const assignedEntryIds = new Set<string>();

  // Pass 1: Duplicate receipt numbers
  const byReceipt = new Map<string, LedgerTransactionRow[]>();
  for (const tx of validRows) {
    const rcpt = (tx.receiptNumber || '').trim().toUpperCase();
    if (!rcpt) continue;
    const list = byReceipt.get(rcpt) || [];
    list.push(tx);
    byReceipt.set(rcpt, list);
  }

  let groupCounter = 1;
  for (const [rcpt, list] of byReceipt.entries()) {
    if (list.length > 1) {
      const entryIds = list.map((tx, idx) => tx.entryId || `row-${tx.rowNum}-${idx}`);
      entryIds.forEach((id) => assignedEntryIds.add(id));
      groups.push({
        groupId: `dup-rcpt-${groupCounter++}`,
        reason: `Matching receipt number (${rcpt})`,
        date: list[0].date || '-',
        amount: roundMoney(Number(list[0].receiptCredit) || 0),
        entryIds,
      });
    }
  }

  // Pass 2: Same date + same amount across different documents (or exact same date+amount+particulars)
  const byDateAmount = new Map<string, LedgerTransactionRow[]>();
  for (const tx of validRows) {
    const entryId = tx.entryId || `row-${tx.rowNum}`;
    if (assignedEntryIds.has(entryId)) continue;

    const d = getTxDate(tx);
    const dateKey = toIsoDateKey(d, tx.date);
    const amt = roundMoney(Number(tx.receiptCredit) || 0);
    if (!dateKey || amt <= 0) continue;

    const key = `${dateKey}|${amt.toFixed(2)}`;
    const list = byDateAmount.get(key) || [];
    list.push(tx);
    byDateAmount.set(key, list);
  }

  for (const list of byDateAmount.values()) {
    if (list.length < 2) continue;

    // If every entry has a distinct non-empty receipt number, treat as distinct legitimate collections
    const receiptNums = list.map((tx) => (tx.receiptNumber || '').trim().toUpperCase());
    const allHaveReceipts = receiptNums.every((r) => r.length > 0);
    const uniqueReceipts = new Set(receiptNums);
    if (allHaveReceipts && uniqueReceipts.size === list.length) {
      continue;
    }

    const distinctSources = new Set(
      list.map((tx) => tx.sourceDocumentId || tx.sourceDocumentName || 'doc-1')
    );

    if (distinctSources.size > 1) {
      // Appears across multiple uploaded documents on the exact same date with the same amount
      groups.push({
        groupId: `dup-cross-${groupCounter++}`,
        reason: 'Same date & deposit amount across multiple uploaded documents',
        date: list[0].date || '-',
        amount: roundMoney(Number(list[0].receiptCredit) || 0),
        entryIds: list.map((tx, idx) => tx.entryId || `row-${tx.rowNum}-${idx}`),
      });
    } else {
      // Within a single document: only flag if particulars also match identically and are non-generic
      const byParticulars = new Map<string, LedgerTransactionRow[]>();
      for (const tx of list) {
        const part = (tx.particulars || '').trim().toLowerCase();
        const sub = byParticulars.get(part) || [];
        sub.push(tx);
        byParticulars.set(part, sub);
      }
      for (const [part, sub] of byParticulars.entries()) {
        if (sub.length > 1 && part.length > 0) {
          groups.push({
            groupId: `dup-same-${groupCounter++}`,
            reason: 'Identical date, amount & particulars within document',
            date: sub[0].date || '-',
            amount: roundMoney(Number(sub[0].receiptCredit) || 0),
            entryIds: sub.map((tx, idx) => tx.entryId || `row-${tx.rowNum}-${idx}`),
          });
        }
      }
    }
  }

  return groups;
}

/**
 * Remove only the user-confirmed duplicate transaction entries (Option B)
 * and re-index consolidated row numbers while preserving all remaining document references.
 */
export function removeConfirmedDuplicates(
  transactions: LedgerTransactionRow[],
  entryIdsToRemove: Set<string> | string[]
): LedgerTransactionRow[] {
  const removeSet =
    entryIdsToRemove instanceof Set ? entryIdsToRemove : new Set(entryIdsToRemove);

  return transactions
    .filter((tx, idx) => {
      const id = tx.entryId || `row-${tx.rowNum}-${idx}`;
      return !removeSet.has(id);
    })
    .map((tx, idx) => ({
      ...tx,
      rowNum: idx + 1,
    }));
}

/**
 * Calculate live reconciliation status comparing combined extracted deposits against
 * expected payable amount for the configured RD period.
 *
 * Rules:
 * - Combined > Expected -> STRICTLY REJECTED ('excess', isReconciled = false)
 * - Combined < Expected -> 'insufficient' until additional document uploaded OR user explicitly confirms shortage due to missed installments
 * - Combined === Expected -> 'matched' (reconciled once any suspected duplicates are reviewed)
 */
export function calculateReconciliationSummary(params: {
  documents: UploadedDocumentSource[];
  transactions: LedgerTransactionRow[];
  expectedPayableAmount: number;
  confirmedWithShortage?: boolean;
  duplicatesReviewed?: boolean;
}): {
  summary: ReconciliationSummary;
  suspectedDuplicateGroups: SuspectedDuplicateGroup[];
} {
  const {
    documents,
    transactions,
    expectedPayableAmount,
    confirmedWithShortage = false,
    duplicatesReviewed = false,
  } = params;

  const expected = roundMoney(Math.max(0, expectedPayableAmount || 0));
  const validRows = transactions.filter(isEligibleDepositRow);
  const combinedDepositTotal = roundMoney(
    validRows.reduce((sum, tx) => sum + (Number(tx.receiptCredit) || 0), 0)
  );

  // Recompute per-document live totals from current transactions
  const updatedDocuments: UploadedDocumentSource[] = documents.map((doc) => {
    const docRows = transactions.filter(
      (tx) => tx.sourceDocumentId === doc.id || (!tx.sourceDocumentId && documents.length === 1)
    );
    const docValid = docRows.filter(isEligibleDepositRow);
    const docTotal = roundMoney(
      docValid.reduce((sum, tx) => sum + (Number(tx.receiptCredit) || 0), 0)
    );
    const bounds = computeTransactionDateBounds(docRows);
    return {
      ...doc,
      transactionCount: docRows.length,
      validTransactionCount: docValid.length,
      totalDeposited: docTotal,
      firstTransactionDate: bounds.firstTransactionDate || doc.firstTransactionDate,
      lastTransactionDate: bounds.lastTransactionDate || doc.lastTransactionDate,
    };
  });

  const suspectedDuplicateGroups = detectSuspectedDuplicates(transactions);
  const hasUnreviewedDuplicates =
    suspectedDuplicateGroups.length > 0 && !duplicatesReviewed;

  const difference = roundMoney(combinedDepositTotal - expected);
  const shortageAmount = difference < -0.01 ? roundMoney(Math.abs(difference)) : 0;
  const excessAmount = difference > 0.01 ? roundMoney(difference) : 0;

  let status: ReconciliationStatus;
  let isReconciled = false;

  if (excessAmount > 0) {
    status = 'excess';
    isReconciled = false;
  } else if (shortageAmount > 0) {
    if (confirmedWithShortage && !hasUnreviewedDuplicates && validRows.length > 0) {
      status = 'confirmed_with_shortage';
      isReconciled = true;
    } else {
      status = 'insufficient';
      isReconciled = false;
    }
  } else {
    status = 'matched';
    isReconciled = !hasUnreviewedDuplicates && validRows.length > 0;
  }

  const combinedBounds = computeTransactionDateBounds(transactions);

  return {
    summary: {
      documents: updatedDocuments,
      combinedDepositTotal,
      expectedPayableAmount: expected,
      difference,
      shortageAmount,
      excessAmount,
      totalTransactionCount: transactions.length,
      validTransactionCount: validRows.length,
      status,
      isReconciled,
      suspectedDuplicateGroupsCount: suspectedDuplicateGroups.length,
      duplicatesReviewed: suspectedDuplicateGroups.length === 0 ? true : duplicatesReviewed,
      firstTransactionDate: combinedBounds.firstTransactionDate,
      lastTransactionDate: combinedBounds.lastTransactionDate,
    },
    suspectedDuplicateGroups,
  };
}
