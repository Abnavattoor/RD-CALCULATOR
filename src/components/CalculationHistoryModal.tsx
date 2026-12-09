/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { CalculationHistoryRecord } from '../types';
import { formatCurrency } from '../utils/rdInterestCalculator';
import {
  History,
  X,
  Trash2,
  ArrowUpRight,
  Calendar,
  FileText,
  ShieldCheck,
} from 'lucide-react';

interface CalculationHistoryModalProps {
  isOpen: boolean;
  records: CalculationHistoryRecord[];
  onClose: () => void;
  onLoadRecord: (record: CalculationHistoryRecord) => void;
  onDeleteRecord: (id: string) => void;
  onClearAll: () => void;
}

export const CalculationHistoryModal: React.FC<CalculationHistoryModalProps> = ({
  isOpen,
  records,
  onClose,
  onLoadRecord,
  onDeleteRecord,
  onClearAll,
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white border border-gray-200 rounded-3xl w-full max-w-3xl max-h-[85vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-6 py-5 border-b border-gray-100 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
              <History className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-extrabold text-gray-900">
                Saved Calculation History
              </h2>
              <p className="text-xs text-gray-500">
                Stored locally in this browser ({records.length}{' '}
                {records.length === 1 ? 'record' : 'records'}) with selected rule options.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {records.length > 0 && (
              <button
                type="button"
                onClick={onClearAll}
                className="px-3 py-1.5 rounded-lg border border-red-200 text-xs font-bold text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
              >
                Clear All
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition-colors cursor-pointer"
              aria-label="Close history"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-3">
          {records.length === 0 ? (
            <div className="text-center py-12 text-gray-400">
              <History className="w-10 h-10 mx-auto mb-3 opacity-40" />
              <p className="text-sm font-semibold text-gray-600">No calculations saved yet</p>
              <p className="text-xs text-gray-400 mt-1">
                Completed Daily RD and Monthly RD maturity calculations are saved automatically with their rule selections.
              </p>
            </div>
          ) : (
            records.map((rec) => {
              const savedDate = new Date(rec.savedAt);
              const savedLabel = isNaN(savedDate.getTime())
                ? rec.savedAt
                : savedDate.toLocaleString('en-IN', {
                    day: '2-digit',
                    month: 'short',
                    year: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  });

              return (
                <div
                  key={rec.id}
                  className="rounded-2xl border border-gray-200 bg-slate-50/60 hover:bg-white hover:border-blue-200 p-4 transition-all"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase ${
                            rec.rdType === 'Daily RD'
                              ? 'bg-blue-100 text-blue-800'
                              : 'bg-emerald-100 text-emerald-800'
                          }`}
                        >
                          {rec.rdType}
                        </span>
                        <span className="text-sm font-extrabold text-gray-900 truncate">
                          {rec.customerName}
                        </span>
                        <span className="text-xs font-mono text-gray-500">
                          ({rec.accountNumber})
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-gray-500">
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="w-3 h-3" />
                          {savedLabel}
                        </span>
                        <span>Rate: {rec.annualInterestRate.toFixed(2)}%</span>
                        {rec.rdType === 'Daily RD' && (
                          <span className="inline-flex items-center gap-1 font-bold text-blue-700">
                            <ShieldCheck className="w-3 h-3" />
                            90-Day Rule: {rec.applyFinal90DayRule === false ? 'NO' : 'YES'}
                          </span>
                        )}
                        {rec.rdType === 'Monthly RD' && (
                          <span className="inline-flex items-center gap-1 font-bold text-emerald-700">
                            <ShieldCheck className="w-3 h-3" />
                            3-Month Rule: {rec.applyFinal3MonthRule === false ? 'NO' : 'YES'}
                          </span>
                        )}
                      </div>

                      {rec.documentSources.length > 0 && (
                        <div className="flex items-center gap-1.5 text-[10px] text-gray-400 truncate">
                          <FileText className="w-3 h-3 shrink-0" />
                          <span className="truncate">{rec.documentSources.join(' + ')}</span>
                        </div>
                      )}
                    </div>

                    <div className="flex sm:flex-col items-end justify-between gap-2 shrink-0">
                      <div className="text-right">
                        <div className="text-[10px] font-bold uppercase text-gray-400">
                          Final Maturity
                        </div>
                        <div className="text-lg font-black font-mono text-gray-900">
                          {formatCurrency(rec.maturityAmount)}
                        </div>
                        <div className="text-[10px] text-gray-500 font-mono">
                          Dep: {formatCurrency(rec.totalDeposited)} &bull; Int: +
                          {formatCurrency(rec.totalInterest)}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onLoadRecord(rec)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition-colors cursor-pointer"
                        >
                          <span>View</span>
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteRecord(rec.id)}
                          className="p-1.5 rounded-lg border border-gray-200 text-gray-400 hover:text-red-600 hover:border-red-200 hover:bg-red-50 transition-colors cursor-pointer"
                          title="Delete saved calculation"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
