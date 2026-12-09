/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, useEffect } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileText,
  Trash2,
  ShieldCheck,
  CheckSquare,
  Square,
} from 'lucide-react';
import { LedgerTransactionRow, SuspectedDuplicateGroup } from '../types';
import { formatCurrency } from '../utils/rdInterestCalculator';

interface DuplicateReviewPanelProps {
  groups: SuspectedDuplicateGroup[];
  transactions: LedgerTransactionRow[];
  duplicatesReviewed: boolean;
  onRemoveConfirmedDuplicates: (entryIdsToRemove: string[]) => void;
  onConfirmKeepAll: () => void;
}

/**
 * Option B Duplicate Review Panel:
 * - Never automatically deletes duplicates.
 * - Highlights suspected duplicate transactions with source document and row details.
 * - Allows the user to explicitly select and confirm which duplicate entries should be removed,
 *   or confirm that all entries are legitimate and should be kept.
 */
export const DuplicateReviewPanel: React.FC<DuplicateReviewPanelProps> = ({
  groups,
  transactions,
  duplicatesReviewed,
  onRemoveConfirmedDuplicates,
  onConfirmKeepAll,
}) => {
  const [selectedIdsToRemove, setSelectedIdsToRemove] = useState<Set<string>>(new Set());

  // Reset selections when the duplicate groups change
  const groupSignature = useMemo(
    () => groups.map((g) => `${g.groupId}:${g.entryIds.join(',')}`).join('|'),
    [groups]
  );

  useEffect(() => {
    setSelectedIdsToRemove(new Set());
  }, [groupSignature]);

  const txByEntryId = useMemo(() => {
    const map = new Map<string, LedgerTransactionRow>();
    transactions.forEach((tx, idx) => {
      const id = tx.entryId || `row-${tx.rowNum}-${idx}`;
      map.set(id, tx);
    });
    return map;
  }, [transactions]);

  if (groups.length === 0) {
    return null;
  }

  const toggleEntry = (entryId: string) => {
    setSelectedIdsToRemove((prev) => {
      const next = new Set(prev);
      if (next.has(entryId)) {
        next.delete(entryId);
      } else {
        next.add(entryId);
      }
      return next;
    });
  };

  // Convenience helper: pre-check extra copies (keeping the 1st entry in each group),
  // WITHOUT deleting anything until the user clicks "Remove Selected Duplicates & Confirm"
  const handleSelectExtraCopies = () => {
    const next = new Set<string>();
    for (const group of groups) {
      group.entryIds.slice(1).forEach((id) => next.add(id));
    }
    setSelectedIdsToRemove(next);
  };

  const handleClearSelection = () => {
    setSelectedIdsToRemove(new Set());
  };

  const selectedCount = selectedIdsToRemove.size;

  const selectedRemovalAmount = Array.from(selectedIdsToRemove).reduce((sum, id) => {
    const tx = txByEntryId.get(id);
    return sum + (Number(tx?.receiptCredit) || 0);
  }, 0);

  return (
    <div
      className={`rounded-2xl border-2 p-5 shadow-xs space-y-4 ${
        duplicatesReviewed
          ? 'bg-emerald-50/60 border-emerald-200'
          : 'bg-amber-50/80 border-amber-300'
      }`}
    >
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
        <div className="flex items-start gap-3">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
              duplicatesReviewed
                ? 'bg-emerald-100 text-emerald-700'
                : 'bg-amber-100 text-amber-700'
            }`}
          >
            {duplicatesReviewed ? (
              <ShieldCheck className="w-5 h-5" />
            ) : (
              <AlertTriangle className="w-5 h-5" />
            )}
          </div>
          <div>
            <h4 className="text-sm font-extrabold text-gray-900 flex items-center gap-2 flex-wrap">
              <span>
                {duplicatesReviewed
                  ? 'Suspected Duplicates Reviewed'
                  : `Suspected Duplicate Transactions Detected (${groups.length} ${
                      groups.length === 1 ? 'group' : 'groups'
                    })`}
              </span>
              {!duplicatesReviewed && (
                <span className="px-2 py-0.5 rounded-md bg-amber-200/80 text-amber-900 text-[10px] font-bold uppercase">
                  Review Required
                </span>
              )}
            </h4>
            <p className="text-xs text-gray-700 mt-1 leading-relaxed">
              Duplicates are <strong>never deleted automatically</strong>. Inspect each entry&apos;s
              source document and transaction details below, select any duplicate rows you want to
              remove, or confirm that all entries should be kept.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <button
            type="button"
            onClick={handleSelectExtraCopies}
            className="px-3 py-1.5 rounded-lg bg-white border border-amber-300 text-xs font-bold text-amber-900 hover:bg-amber-100/70 transition-colors cursor-pointer"
          >
            Select Extra Copies
          </button>
          {selectedCount > 0 && (
            <button
              type="button"
              onClick={handleClearSelection}
              className="px-3 py-1.5 rounded-lg bg-white border border-gray-200 text-xs font-semibold text-gray-600 hover:bg-gray-50 transition-colors cursor-pointer"
            >
              Clear
            </button>
          )}
        </div>
      </div>

      {/* Suspected Duplicate Groups List */}
      <div className="space-y-3">
        {groups.map((group, gIdx) => (
          <div
            key={group.groupId}
            className="bg-white rounded-xl border border-amber-200/90 overflow-hidden shadow-xs"
          >
            <div className="px-4 py-2.5 bg-amber-50/70 border-b border-amber-100 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-amber-900">
                <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-amber-200 text-amber-900 text-[11px]">
                  {gIdx + 1}
                </span>
                <span>{group.reason}</span>
              </div>
              <div className="text-xs font-mono font-bold text-gray-700">
                Date: {group.date} &bull; Amount: {formatCurrency(group.amount)}
              </div>
            </div>

            <div className="divide-y divide-gray-100">
              {group.entryIds.map((entryId, rowIdx) => {
                const tx = txByEntryId.get(entryId);
                if (!tx) return null;
                const isSelected = selectedIdsToRemove.has(entryId);
                return (
                  <label
                    key={entryId}
                    className={`flex items-start sm:items-center gap-3 px-4 py-3 text-xs cursor-pointer transition-colors ${
                      isSelected ? 'bg-red-50/80' : 'hover:bg-slate-50/70'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={(e) => {
                        e.preventDefault();
                        toggleEntry(entryId);
                      }}
                      className="mt-0.5 sm:mt-0 text-gray-500 hover:text-red-600 cursor-pointer shrink-0"
                      aria-label={`Select row ${tx.rowNum} for removal`}
                    >
                      {isSelected ? (
                        <CheckSquare className="w-4 h-4 text-red-600" />
                      ) : (
                        <Square className="w-4 h-4 text-gray-400" />
                      )}
                    </button>

                    <div className="flex-1 grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                      <div className="sm:col-span-4 flex items-center gap-2 min-w-0">
                        <FileText className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                        <div className="min-w-0">
                          <div className="font-bold text-gray-900 truncate">
                            {tx.sourceDocumentName || 'Document 1'}
                          </div>
                          <div className="text-[10px] text-gray-500 truncate">
                            {tx.sourceDocumentType || 'Uploaded Ledger'} &bull; Row #{tx.rowNum}
                            {rowIdx === 0 ? ' (First occurrence)' : ''}
                          </div>
                        </div>
                      </div>

                      <div className="sm:col-span-2 font-mono text-gray-800 font-semibold">
                        {tx.date || '-'}
                      </div>

                      <div className="sm:col-span-2 font-mono font-bold text-emerald-700">
                        {formatCurrency(Number(tx.receiptCredit) || 0)}
                      </div>

                      <div className="sm:col-span-4 text-gray-600 truncate">
                        {tx.receiptNumber ? (
                          <span className="inline-block mr-1.5 px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-mono text-[10px] font-bold">
                            Rcpt: {tx.receiptNumber}
                          </span>
                        ) : null}
                        <span>{tx.particulars || 'Deposit Entry'}</span>
                      </div>
                    </div>

                    {isSelected && (
                      <span className="px-2 py-0.5 rounded bg-red-100 text-red-700 text-[10px] font-bold shrink-0">
                        Will Remove
                      </span>
                    )}
                  </label>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      {/* Confirmation Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-2 border-t border-amber-200/70">
        <div className="text-xs text-gray-700">
          {selectedCount > 0 ? (
            <span>
              Selected <strong>{selectedCount}</strong>{' '}
              {selectedCount === 1 ? 'entry' : 'entries'} for removal (
              <strong className="text-red-700">-{formatCurrency(selectedRemovalAmount)}</strong>).
            </span>
          ) : (
            <span>Select duplicate entries above to remove them, or keep all entries.</span>
          )}
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            type="button"
            onClick={onConfirmKeepAll}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-emerald-300 bg-white text-xs font-bold text-emerald-800 hover:bg-emerald-50 transition-colors cursor-pointer"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>Keep All (Mark as Reviewed)</span>
          </button>

          <button
            type="button"
            disabled={selectedCount === 0}
            onClick={() => onRemoveConfirmedDuplicates(Array.from(selectedIdsToRemove))}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold shadow-xs disabled:opacity-45 disabled:cursor-not-allowed transition-all cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Remove Selected Duplicates &amp; Confirm ({selectedCount})</span>
          </button>
        </div>
      </div>
    </div>
  );
};
