import React, { useState } from 'react';
import { RDAccountData } from '../types';
import { RDCharts } from './RDCharts';
import { formatCurrency } from '../utils/excelParser';
import { generateRDReport } from '../utils/pdfReport';
import { generateExcelReport } from '../utils/excelReport';
import { calculateMaturityRollover } from '../utils/rdCalculator';

import {
  RotateCcw,
  Info,
  Percent,
  CalendarDays,
  Wallet,
  TrendingUp,
  Calculator,
  CheckCircle2,
  BarChart3,
  FileDown,
  FileSpreadsheet,
  ChevronDown,
  ChevronUp,
  Layers,
  ArrowRightLeft,
  Clock,
  AlertCircle,
} from 'lucide-react';

interface MaturityResultProps {
  data: RDAccountData;
  onReset: () => void;
  onToggleFinal90DayRule?: (apply: boolean) => void;
  onToggleFinal3MonthRule?: (apply: boolean) => void;
}

export const MaturityResult: React.FC<MaturityResultProps> = ({
  data,
  onReset,
  onToggleFinal90DayRule,
  onToggleFinal3MonthRule,
}) => {
  const [showSchedule, setShowSchedule] = useState(false);
  const [showRollover, setShowRollover] = useState(false);
  const [rolloverMonths, setRolloverMonths] = useState<number>(12);
  const [exportError, setExportError] = useState<string | null>(null);
  // ========================================================================
  // RD TYPE
  // ========================================================================

  const isMonthly = data.rdType === 'Monthly RD';
  const isDaily = data.rdType === 'Daily RD';
  const applyFinal90DayRule = data.applyFinal90DayRule !== false;
  const applyFinal3MonthRule = data.applyFinal3MonthRule !== false;
  const monthlyBreakdown = data.monthlyNonProfitBreakdown;

  // ========================================================================
  // INTEREST RATE
  // ========================================================================

  const ratePercent = (data.annualRate * 100).toFixed(2);

  // ========================================================================
  // MONTHLY INSTALLMENT
  // ========================================================================

  const monthlyInstallment =
    data.validTransactionCount > 0
      ? data.totalDeposited / data.validTransactionCount
      : 0;

  // ========================================================================
  // INTEREST PERCENTAGE
  // ========================================================================

  const interestPercentage =
    data.totalDeposited > 0
      ? ((data.totalInterest / data.totalDeposited) * 100).toFixed(2)
      : '0.00';

  // ========================================================================
  // TENURE DISPLAY
  // ========================================================================

  let tenureLabel = '';

  if (isMonthly) {
    const periodText = data.period || '';

    const monthMatch = periodText.match(
      /(\d+)\s*(?:month|months|m\b)/i
    );

    const yearMatch = periodText.match(
      /(\d+)\s*(?:year|years|y\b)/i
    );

    if (monthMatch) {
      tenureLabel = `${monthMatch[1]}-Month Tenure`;
    } else if (yearMatch) {
      tenureLabel = `${yearMatch[1]}-Year Tenure`;
    } else {
      const approximateMonths = Math.max(
        1,
        Math.round((data.tenureDays || 0) / (365 / 12))
      );

      tenureLabel = `${approximateMonths}-Month Tenure`;
    }
  } else {
    tenureLabel = `${data.tenureDays || 365}-Day Tenure`;
  }

  // ========================================================================
  // DISPLAY VALUES
  // ========================================================================

  const contributionLabel = isMonthly
    ? 'Monthly Installment'
    : 'Normalized Daily Amount';

  const contributionValue = isMonthly
    ? monthlyInstallment
    : data.normalizedDailyAmount;

  const contributionDescription = isMonthly
    ? 'Average amount contributed per valid deposit'
    : 'Profit-Eligible Amount ÷ 365';

  const totalInterestDescription = isMonthly
    ? 'Progressive interest on profit-eligible installments'
    : 'Progressive interest across the calculation period';

  // ========================================================================
  // NON-PROFIT AMOUNT
  // ========================================================================

  const nonProfitAmount = data.nonProfitAmount || 0;

  const profitEligibleAmount =
    data.profitEligibleAmount !== undefined
      ? data.profitEligibleAmount
      : Math.max(
          0,
          data.totalDeposited - nonProfitAmount
        );

  // Daily RD 90-Day Adjustment Breakdown details
  const dailyAdj = data.dailyRDAdjustment;
  const final90DayCollectionCount =
    dailyAdj?.final90DayCollectionCount ?? data.final90DayCollectionCount ?? 0;
  const actualFinal90DayDeposits =
    dailyAdj?.actualFinal90DayDeposits ?? data.actualFinal90DayDeposits ?? 0;
  const required90DayAmount =
    dailyAdj?.required90DayAmount ?? data.required90DayAmount ?? (data.normalizedDailyAmount * 90);
  const calculationResultY =
    dailyAdj?.calculationResultY ?? data.calculationResultY ?? (data.totalInterest + profitEligibleAmount);
  const roundedY =
    dailyAdj?.roundedY ?? data.roundedY ?? Math.round(calculationResultY);
  const nonProfitAmountA =
    dailyAdj?.nonProfitAmountA ?? nonProfitAmount;
  const adjustedPrincipalX =
    dailyAdj?.adjustedPrincipalX ?? profitEligibleAmount;
  const finalMaturityAmountYPlusA =
    dailyAdj?.finalMaturityAmount ?? (roundedY + nonProfitAmountA);

  // ========================================================================
  // MONTHLY RD - LAST PROFITABLE PAYMENT DATE
  // ========================================================================
  //
  // Maturity Date - 15 days
  //
  // Example:
  // Maturity = 20-Aug-2026
  // Last profitable payment = 05-Aug-2026
  //
  // ========================================================================

  const getLastProfitablePaymentDate = (): string | null => {
    if (!isMonthly || !data.maturityDate) {
      return null;
    }

    const text = String(data.maturityDate).trim();

    if (!text) {
      return null;
    }

    let maturityDate: Date | null = null;

    // YYYY-MM-DD
    let match = text.match(
      /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/
    );

    if (match) {
      maturityDate = new Date(
        Number(match[1]),
        Number(match[2]) - 1,
        Number(match[3])
      );
    }

    // DD-MM-YYYY / DD/MM/YYYY
    if (!maturityDate || Number.isNaN(maturityDate.getTime())) {
      match = text.match(
        /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/
      );

      if (match) {
        maturityDate = new Date(
          Number(match[3]),
          Number(match[2]) - 1,
          Number(match[1])
        );
      }
    }

    // Native date parsing fallback
    if (!maturityDate || Number.isNaN(maturityDate.getTime())) {
      const parsed = new Date(text);

      if (!Number.isNaN(parsed.getTime())) {
        maturityDate = new Date(
          parsed.getFullYear(),
          parsed.getMonth(),
          parsed.getDate()
        );
      }
    }

    if (!maturityDate || Number.isNaN(maturityDate.getTime())) {
      return null;
    }

    maturityDate.setDate(
      maturityDate.getDate() - 15
    );

    const day = String(
      maturityDate.getDate()
    ).padStart(2, '0');

    const month = String(
      maturityDate.getMonth() + 1
    ).padStart(2, '0');

    const year = maturityDate.getFullYear();

    return `${day}-${month}-${year}`;
  };

  const lastProfitablePaymentDate =
    getLastProfitablePaymentDate();

  // ========================================================================
  // PDF REPORT
  // ========================================================================

  const handleDownloadReport = () => {
    try {
      setExportError(null);
      generateRDReport(data);
    } catch (error) {
      console.error(
        'Failed to generate PDF report:',
        error
      );
      setExportError('Unable to generate the PDF report. Please try again.');
    }
  };

  // ========================================================================
  // EXCEL REPORT
  // ========================================================================

  const handleExportExcel = () => {
    try {
      setExportError(null);
      generateExcelReport(data);
    } catch (error) {
      console.error(
        'Failed to generate Excel report:',
        error
      );
      setExportError('Unable to generate the Excel report. Please try again.');
    }
  };

  // ========================================================================
  // RENDER
  // ========================================================================

  return (
    <div className="w-full max-w-6xl mx-auto px-4 mb-16">

      {/* ====================================================================
          MAIN RESULT CONTAINER
      ==================================================================== */}

      <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">

        {/* ==================================================================
            RESULT HEADER
        ================================================================== */}

        <div className="px-6 sm:px-8 pt-7 pb-6 border-b border-gray-100">

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">

            <div>

              <div className="flex items-center gap-2 mb-2">

                <div className="w-9 h-9 rounded-lg bg-blue-50 flex items-center justify-center">

                  <Calculator className="w-5 h-5 text-blue-600" />

                </div>

                <span className="text-xs font-bold uppercase tracking-widest text-blue-600">
                  Calculation Complete
                </span>

              </div>

              <h2 className="text-xl sm:text-2xl font-bold text-gray-900">
                Maturity Calculation Result
              </h2>

              <p className="text-sm text-gray-500 mt-1">

                {isMonthly
                  ? 'Monthly RD Progressive Interest Calculation'
                  : 'Daily RD Normalized Progressive Interest Calculation'}

              </p>

            </div>

            {/* RD TYPE + TENURE + RULE SELECTION */}

            <div className="flex flex-wrap items-center gap-2">

              <span className="inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-lg bg-blue-50 text-blue-700 border border-blue-200">

                <CheckCircle2 className="w-3.5 h-3.5" />

                {data.rdType}

              </span>

              <span className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg bg-gray-50 text-gray-700 border border-gray-200">

                <CalendarDays className="w-3.5 h-3.5 text-gray-500" />

                {tenureLabel}

              </span>

              {isDaily && (
                <div className="inline-flex items-center gap-1.5 text-xs font-bold px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-800 border border-indigo-200">
                  <span>90-Day Rule:</span>
                  {onToggleFinal90DayRule ? (
                    <div className="inline-flex rounded-md bg-white p-0.5 border border-indigo-200">
                      <button
                        type="button"
                        onClick={() => onToggleFinal90DayRule(true)}
                        className={`px-2 py-0.5 rounded text-[11px] font-extrabold cursor-pointer transition-colors ${
                          applyFinal90DayRule
                            ? 'bg-blue-600 text-white'
                            : 'text-gray-600 hover:bg-gray-100'
                        }`}
                      >
                        YES
                      </button>
                      <button
                        type="button"
                        onClick={() => onToggleFinal90DayRule(false)}
                        className={`px-2 py-0.5 rounded text-[11px] font-extrabold cursor-pointer transition-colors ${
                          !applyFinal90DayRule
                            ? 'bg-slate-800 text-white'
                            : 'text-gray-600 hover:bg-gray-100'
                        }`}
                      >
                        NO
                      </button>
                    </div>
                  ) : (
                    <span className="font-mono">{applyFinal90DayRule ? 'YES' : 'NO'}</span>
                  )}
                </div>
              )}

              {isMonthly && (
                <div className="inline-flex items-center gap-1.5 text-xs font-bold px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200">
                  <span>3-Month Rule:</span>
                  {onToggleFinal3MonthRule ? (
                    <div className="inline-flex rounded-md bg-white p-0.5 border border-emerald-200">
                      <button
                        type="button"
                        onClick={() => onToggleFinal3MonthRule(true)}
                        className={`px-2 py-0.5 rounded text-[11px] font-extrabold cursor-pointer transition-colors ${
                          applyFinal3MonthRule
                            ? 'bg-emerald-600 text-white'
                            : 'text-gray-600 hover:bg-gray-100'
                        }`}
                      >
                        YES
                      </button>
                      <button
                        type="button"
                        onClick={() => onToggleFinal3MonthRule(false)}
                        className={`px-2 py-0.5 rounded text-[11px] font-extrabold cursor-pointer transition-colors ${
                          !applyFinal3MonthRule
                            ? 'bg-slate-800 text-white'
                            : 'text-gray-600 hover:bg-gray-100'
                        }`}
                      >
                        NO
                      </button>
                    </div>
                  ) : (
                    <span className="font-mono">{applyFinal3MonthRule ? 'YES' : 'NO'}</span>
                  )}
                </div>
              )}

            </div>

          </div>

          {exportError && (
            <div className="mt-4 rounded-xl bg-red-50 border border-red-200 px-4 py-2.5 text-xs font-semibold text-red-700 flex items-center justify-between gap-2">
              <span>{exportError}</span>
              <button
                type="button"
                onClick={() => setExportError(null)}
                className="text-red-500 hover:text-red-700 font-bold cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

        </div>

        {/* ==================================================================
            HERO MATURITY AMOUNT
        ================================================================== */}

        <div className="px-6 sm:px-8 pt-7">

          <div className="rounded-2xl bg-blue-600 text-white p-6 sm:p-8 shadow-sm">

            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">

              <div>

                <div className="flex items-center gap-2 mb-2">

                  <Wallet className="w-5 h-5 text-blue-100" />

                  <span className="text-xs font-extrabold uppercase tracking-widest text-blue-100">
                    Final Maturity Amount
                  </span>

                </div>

                <div className="text-4xl sm:text-5xl font-extrabold font-mono tracking-tight">

                  {formatCurrency(data.maturityAmount)}

                </div>

                <p className="text-sm text-blue-100 mt-2">
                  Total deposited amount plus calculated interest
                </p>

              </div>

              {/* INTEREST EARNED */}

              <div className="lg:border-l lg:border-blue-500/70 lg:pl-8">

                <div className="flex items-center gap-2 mb-1">

                  <TrendingUp className="w-4 h-4 text-blue-100" />

                  <span className="text-xs font-bold uppercase tracking-wider text-blue-100">
                    Interest Earned
                  </span>

                </div>

                <div className="text-2xl sm:text-3xl font-bold font-mono">

                  {formatCurrency(data.totalInterest)}

                </div>

                <p className="text-xs text-blue-100 mt-1">
                  {interestPercentage}% of total deposited
                </p>

              </div>

            </div>

          </div>

        </div>

        {/* ==================================================================
            EXPECTED VS FINAL MATURITY COMPARISON (DAILY & MONTHLY RD)
        ================================================================== */}

        {data.expectedMaturityAmount !== undefined && data.expectedMaturityAmount > 0 && (
          <div className="px-6 sm:px-8 pt-4">
            <div className="rounded-2xl bg-indigo-50/80 border border-indigo-200/80 p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="p-2 rounded-xl bg-indigo-100 text-indigo-700 shrink-0 mt-0.5">
                  <Calculator className="w-5 h-5" />
                </div>
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-700 block">
                    Estimated Maturity Amount — Before Ledger Verification
                  </span>
                  <div className="text-xl sm:text-2xl font-bold font-mono text-indigo-950 mt-0.5">
                    {formatCurrency(data.expectedMaturityAmount)}
                  </div>
                  <p className="text-xs text-indigo-700/80 mt-1">
                    {isMonthly
                      ? `Contractual estimate based on ₹${(data.configuredMonthlyInstallment || 1000).toLocaleString()}/month for ${data.tenureMonths || 12} months (preliminary estimate based on contractual schedule before ledger verification).`
                      : `Contractual estimate based on ₹${(data.configuredDailyInstallment || 100).toLocaleString()}/day for ${data.tenureDays || 365} days (does not depend on actual deposits or 90-day adjustment).`}
                  </p>
                </div>
              </div>
              <div className="text-xs text-indigo-900 bg-white/80 border border-indigo-200 rounded-xl px-3.5 py-2 shrink-0">
                <span className="font-bold text-gray-700 block">Final Verified Maturity:</span>
                <span className="font-mono font-extrabold text-blue-700 text-sm block">
                  {formatCurrency(data.maturityAmount)}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* ==================================================================
            FINANCIAL SUMMARY
        ================================================================== */}

        <div className="px-6 sm:px-8 pt-6">

          <div
            className={`
              grid
              grid-cols-1
              sm:grid-cols-2
              ${isDaily || isMonthly ? 'lg:grid-cols-5' : 'lg:grid-cols-4'}
              gap-4
            `}
          >

            {/* ==============================================================
                TOTAL DEPOSITED
            ============================================================== */}

            <div className="rounded-xl bg-gray-50 border border-gray-200 p-5">

              <div className="flex items-center justify-between mb-3">

                <span className="text-xs font-bold uppercase tracking-wider text-gray-500">
                  Total Deposited
                </span>

                <Wallet className="w-4 h-4 text-gray-400" />

              </div>

              <div className="text-2xl font-bold font-mono text-gray-900">

                {formatCurrency(data.totalDeposited)}

              </div>

              <p className="text-xs text-gray-500 mt-2">

                {data.validTransactionCount}{' '}

                {data.validTransactionCount === 1
                  ? 'valid deposit'
                  : 'valid deposits'}

              </p>

            </div>

            {/* ==============================================================
                CONTRIBUTION
            ============================================================== */}

            <div className="rounded-xl bg-blue-50 border border-blue-200 p-5">

              <div className="flex items-center justify-between mb-3">

                <span className="text-xs font-bold uppercase tracking-wider text-blue-700">
                  {contributionLabel}
                </span>

                <CalendarDays className="w-4 h-4 text-blue-500" />

              </div>

              <div className="text-2xl font-bold font-mono text-blue-950">

                {formatCurrency(contributionValue)}

              </div>

              <p className="text-xs text-blue-700 mt-2">

                {contributionDescription}

              </p>

            </div>

            {/* ==============================================================
                INTEREST RATE
            ============================================================== */}

            <div className="rounded-xl bg-amber-50 border border-amber-200 p-5">

              <div className="flex items-center justify-between mb-3">

                <span className="text-xs font-bold uppercase tracking-wider text-amber-800">
                  Interest Rate
                </span>

                <Percent className="w-4 h-4 text-amber-500" />

              </div>

              <div className="text-2xl font-bold font-mono text-amber-950">

                {ratePercent}% p.a.

              </div>

              <p className="text-xs text-amber-700 mt-2">
                % per annum
              </p>

            </div>

            {/* ==============================================================
                NON-PROFIT AMOUNT
                DAILY + MONTHLY
            ============================================================== */}

            {(isDaily || isMonthly) && (

              <div className="rounded-xl bg-orange-50 border border-orange-200 p-5">

                <div className="flex items-center justify-between mb-3">

                  <span className="text-xs font-bold uppercase tracking-wider text-orange-800">
                    Non-Profit Amount
                  </span>

                  <Wallet className="w-4 h-4 text-orange-500" />

                </div>

                <div className="text-2xl font-bold font-mono text-orange-950">

                  {formatCurrency(nonProfitAmount)}

                </div>

                <p className="text-xs text-orange-700 mt-2 leading-relaxed">

                  {isDaily
                    ? applyFinal90DayRule
                      ? 'Final 90-day excess not eligible for Daily RD interest.'
                      : 'Final 90-day rule is disabled (NO).'
                    : 'Combined Final 3-Month excess & late final installment non-profit allocation.'}

                </p>

              </div>

            )}

            {/* ==============================================================
                TOTAL INTEREST
            ============================================================== */}

            <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-5">

              <div className="flex items-center justify-between mb-3">

                <span className="text-xs font-bold uppercase tracking-wider text-emerald-800">
                  Total Interest
                </span>

                <TrendingUp className="w-4 h-4 text-emerald-500" />

              </div>

              <div className="text-2xl font-bold font-mono text-emerald-950">

                {formatCurrency(data.totalInterest)}

              </div>

              <p className="text-xs text-emerald-700 mt-2">

                {totalInterestDescription}

              </p>

            </div>

          </div>

        </div>

        {/* ==================================================================
            MULTI-DOCUMENT RECONCILIATION SUMMARY (When multiple docs combined)
        ================================================================== */}

        {data.uploadedDocuments && data.uploadedDocuments.length > 1 && (
          <div className="px-6 sm:px-8 pt-6">
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2">
                  <Layers className="w-4 h-4 text-blue-600" />
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-gray-800">
                    Combined Documents Summary ({data.uploadedDocuments.length} Sources)
                  </h3>
                </div>
                <span className="text-xs font-mono font-bold text-emerald-700">
                  Combined Total: {formatCurrency(data.totalDeposited)}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {data.uploadedDocuments.map((doc, idx) => (
                  <div
                    key={doc.id}
                    className="rounded-lg bg-white border border-gray-200 px-3 py-2.5 text-xs"
                  >
                    <div className="font-bold text-gray-900 truncate">
                      Doc {idx + 1}: {doc.fileName}
                    </div>
                    <div className="text-[11px] text-gray-500">{doc.originLabel}</div>
                    <div className="mt-1 flex items-center justify-between font-mono text-[11px]">
                      <span className="font-bold text-blue-700">
                        {formatCurrency(doc.totalDeposited)}
                      </span>
                      <span className="text-gray-500">{doc.validTransactionCount} txns</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* ==================================================================
            MONTHLY RD COMPLETE STRUCTURED RESULT SECTIONS
            (Account Details, Deposit Summary, Non-Profit Breakdown, Maturity Summary)
        ================================================================== */}

        {isMonthly && monthlyBreakdown && (
          <div className="px-6 sm:px-8 pt-7 space-y-5">
            {/* 1. Account Details + 2. Deposit Summary */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {/* Account Details */}
              <div className="rounded-xl border border-gray-200 overflow-hidden bg-white">
                <div className="px-4 py-3 bg-gray-50 border-b border-gray-200 flex items-center justify-between">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-gray-800">
                    Account Details
                  </h3>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-extrabold ${
                      monthlyBreakdown.applyFinal3MonthRule
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-slate-200 text-slate-800'
                    }`}
                  >
                    Apply Final 3-Month Rule: {monthlyBreakdown.applyFinal3MonthRule ? 'YES' : 'NO'}
                  </span>
                </div>
                <div className="p-4 divide-y divide-gray-100 text-xs">
                  <div className="py-2 flex justify-between gap-2">
                    <span className="text-gray-500">Monthly Installment</span>
                    <span className="font-bold font-mono text-gray-900">
                      {formatCurrency(monthlyBreakdown.monthlyInstallment)}
                    </span>
                  </div>
                  <div className="py-2 flex justify-between gap-2">
                    <span className="text-gray-500">Starting Date</span>
                    <span className="font-bold font-mono text-gray-900">
                      {data.openingDate || 'Not Specified'}
                    </span>
                  </div>
                  <div className="py-2 flex justify-between gap-2">
                    <span className="text-gray-500">Maturity Date</span>
                    <span className="font-bold font-mono text-gray-900">
                      {data.maturityDate || 'Not Specified'}
                    </span>
                  </div>
                  <div className="py-2 flex justify-between gap-2">
                    <span className="text-gray-500">Tenure</span>
                    <span className="font-bold text-gray-900">{data.period || tenureLabel}</span>
                  </div>
                  <div className="py-2 flex justify-between gap-2">
                    <span className="text-gray-500">Interest Rate</span>
                    <span className="font-bold font-mono text-amber-700">{ratePercent}% p.a.</span>
                  </div>
                  <div className="py-2 flex justify-between gap-2">
                    <span className="text-gray-500">Apply Final 3-Month Rule?</span>
                    <span className="font-extrabold text-emerald-800">
                      {monthlyBreakdown.applyFinal3MonthRule ? 'YES' : 'NO'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Deposit Summary */}
              <div className="rounded-xl border border-gray-200 overflow-hidden bg-white">
                <div className="px-4 py-3 bg-gray-50 border-b border-gray-200">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-gray-800">
                    Deposit Summary
                  </h3>
                </div>
                <div className="p-4 divide-y divide-gray-100 text-xs">
                  <div className="py-2 flex justify-between gap-2">
                    <span className="text-gray-500">Expected Total Deposits</span>
                    <span className="font-bold font-mono text-gray-900">
                      {formatCurrency(monthlyBreakdown.expectedTotalDeposits)}
                    </span>
                  </div>
                  <div className="py-2 flex justify-between gap-2">
                    <span className="text-gray-500">Total Actual Deposits</span>
                    <span className="font-bold font-mono text-gray-900">
                      {formatCurrency(monthlyBreakdown.totalActualDeposits)}
                    </span>
                  </div>
                  <div className="py-2 flex justify-between gap-2">
                    <span className="text-gray-500">Total Eligible RD Deposits</span>
                    <span className="font-extrabold font-mono text-blue-700">
                      {formatCurrency(monthlyBreakdown.eligibleRDDeposits)}
                    </span>
                  </div>
                  <div className="py-2 flex justify-between gap-2">
                    <span className="text-gray-500">Missing Installments</span>
                    <span className="font-bold text-right text-gray-900">
                      {monthlyBreakdown.missedInstallmentsCount > 0 ? (
                        <span className="text-rose-700">
                          {monthlyBreakdown.missedInstallmentsCount} (
                          {monthlyBreakdown.missedInstallmentMonths.join(', ')})
                        </span>
                      ) : (
                        <span className="text-emerald-700">None (0)</span>
                      )}
                    </span>
                  </div>
                  <div className="py-2 flex justify-between gap-2">
                    <span className="text-gray-500">
                      Actual Deposits During Final 3 Months ({monthlyBreakdown.final3MonthsLabel})
                    </span>
                    <span className="font-bold font-mono text-gray-900 shrink-0">
                      {formatCurrency(monthlyBreakdown.actualFinal3MonthDeposits)}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* 3. Non-Profit Breakdown (Both Rules Shown Separately) */}
            <div className="rounded-xl border border-orange-200 overflow-hidden bg-white">
              <div className="px-5 py-3.5 bg-orange-50/80 border-b border-orange-200 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-orange-600" />
                  <h3 className="text-sm font-extrabold text-orange-950">
                    Non-Profit Breakdown (Evaluated Separately)
                  </h3>
                </div>
                <span className="text-xs font-extrabold font-mono text-orange-800">
                  Total Non-Profit Allocation: {formatCurrency(monthlyBreakdown.totalNonProfitAllocation)}
                </span>
              </div>

              <div className="p-5 grid grid-cols-1 lg:grid-cols-2 gap-5 text-xs">
                {/* Rule A: Final 3-Month Excess Rule */}
                <div className="rounded-xl border border-orange-100 bg-orange-50/30 p-4 space-y-2">
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-orange-100">
                    <span className="font-extrabold text-gray-900">
                      1. Final 3-Month Excess Rule
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        monthlyBreakdown.applyFinal3MonthRule
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-gray-200 text-gray-700'
                      }`}
                    >
                      {monthlyBreakdown.applyFinal3MonthRule ? 'APPLIED (YES)' : 'DISABLED (NO)'}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-gray-600">Final 3 Calendar Months</span>
                    <span className="font-semibold text-gray-900">
                      {monthlyBreakdown.final3MonthsLabel}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-gray-600">
                      Required Final 3-Month Amount (Installment × 3)
                    </span>
                    <span className="font-mono font-semibold text-gray-900">
                      {formatCurrency(monthlyBreakdown.requiredFinal3MonthAmount)}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-gray-600">Actual Final 3-Month Deposits</span>
                    <span className="font-mono font-semibold text-gray-900">
                      {formatCurrency(monthlyBreakdown.actualFinal3MonthDeposits)}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2 pt-2 border-t border-orange-100">
                    <span className="font-bold text-orange-900">
                      Excess Amount (3-Month Non-Profit)
                    </span>
                    <span className="font-mono font-extrabold text-orange-700 text-sm">
                      {formatCurrency(monthlyBreakdown.final3MonthExcessNonProfit)}
                    </span>
                  </div>
                </div>

                {/* Rule B: Final Installment 15-Day Rule */}
                <div className="rounded-xl border border-orange-100 bg-orange-50/30 p-4 space-y-2">
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-orange-100">
                    <span className="font-extrabold text-gray-900">
                      2. Final Installment 15-Day Rule
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        monthlyBreakdown.isFinalInstallmentLate
                          ? 'bg-red-100 text-red-800'
                          : 'bg-emerald-100 text-emerald-800'
                      }`}
                    >
                      {monthlyBreakdown.isFinalInstallmentLate ? 'LATE PAYMENT' : 'ON TIME'}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-gray-600">Final Installment Payment Date</span>
                    <span className="font-mono font-semibold text-gray-900">
                      {monthlyBreakdown.finalInstallmentPaymentDate || '—'}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-gray-600">
                      Final Installment Deadline (Maturity − 15 Days)
                    </span>
                    <span className="font-mono font-semibold text-gray-900">
                      {monthlyBreakdown.finalInstallmentDeadline || lastProfitablePaymentDate || '—'}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-gray-600">Final Installment Amount</span>
                    <span className="font-mono font-semibold text-gray-900">
                      {formatCurrency(monthlyBreakdown.finalInstallmentAmount)}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2 pt-2 border-t border-orange-100">
                    <span className="font-bold text-orange-900">
                      Late Final Installment Non-Profit
                    </span>
                    <span className="font-mono font-extrabold text-orange-700 text-sm">
                      {formatCurrency(monthlyBreakdown.lateFinalInstallmentNonProfit)}
                    </span>
                  </div>
                </div>
              </div>

              {monthlyBreakdown.overTenureNonProfit > 0 && (
                <div className="px-5 pb-3 text-xs flex items-center justify-between text-orange-800">
                  <span>Over-Tenure Deposits (Paid after Maturity Date)</span>
                  <span className="font-mono font-bold">
                    {formatCurrency(monthlyBreakdown.overTenureNonProfit)}
                  </span>
                </div>
              )}

              <div className="px-5 py-3 bg-orange-50/70 border-t border-orange-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-bold text-orange-950">
                  Total Non-Profit Allocation (3-Month Excess + Late Final Installment
                  {monthlyBreakdown.overTenureNonProfit > 0 ? ' + Over-Tenure' : ''})
                </span>
                <span className="font-mono font-black text-orange-800 text-sm">
                  {formatCurrency(monthlyBreakdown.totalNonProfitAllocation)}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* ==================================================================
            MATURITY BREAKDOWN
        ================================================================== */}

        <div className="px-6 sm:px-8 pt-7">

          <div className="rounded-xl border border-gray-200 overflow-hidden">

            <div className="px-5 py-4 bg-gray-50 border-b border-gray-200">

              <div className="flex items-center justify-between">

                <div className="flex items-center gap-2">

                  <Calculator className="w-4 h-4 text-blue-600" />

                  <h3 className="text-sm font-bold text-gray-900">
                    {isDaily
                      ? applyFinal90DayRule
                        ? 'Daily RD 90-Day Non-Profit Adjustment Breakdown'
                        : 'Daily RD Standard Maturity Breakdown (90-Day Rule: NO)'
                      : 'Maturity Summary Breakdown'}
                  </h3>

                </div>

                {isDaily && (
                  <span
                    className={`text-xs font-semibold px-2.5 py-1 rounded-md ${
                      applyFinal90DayRule
                        ? 'bg-blue-100 text-blue-800'
                        : 'bg-slate-200 text-slate-800'
                    }`}
                  >
                    {applyFinal90DayRule ? '90-Day Rule: YES (Rounded Y + A)' : '90-Day Rule: NO (Standard)'}
                  </span>
                )}

              </div>

            </div>

            <div className="p-5">

              {isDaily ? (
                /* Daily RD transparent 9-step breakdown */
                <div className="space-y-3 text-sm">

                  {/* 1. Total actual deposits */}
                  <div className="flex items-center justify-between gap-4">
                    <span className="text-gray-700">
                      1. Total Actual Deposits
                    </span>
                    <span className="font-semibold font-mono text-gray-900">
                      {formatCurrency(data.totalDeposited)}
                    </span>
                  </div>

                  {/* 2. Number of qualifying final 90-day collection transactions */}
                  <div className="flex items-center justify-between gap-4">
                    <div className="flex flex-col">
                      <span className="text-gray-700">
                        2. Number of qualifying final 90-day collection transactions
                      </span>
                      <span className="text-xs text-gray-500">
                        Total collection transactions recorded within the final 90-day period
                      </span>
                    </div>
                    <span className="font-semibold font-mono text-blue-800">
                      {final90DayCollectionCount}
                    </span>
                  </div>

                  {/* 3. Actual deposits in final 90 days */}
                  <div className="flex items-center justify-between gap-4">
                    <div className="flex flex-col">
                      <span className="text-gray-700">
                        3. Actual Deposits in Final 90 Days
                      </span>
                      <span className="text-xs text-gray-500">
                        Sum of all qualifying collections ({final90DayCollectionCount} txns) received in final 90 calendar days
                      </span>
                    </div>
                    <span className="font-semibold font-mono text-gray-900">
                      {formatCurrency(actualFinal90DayDeposits)}
                    </span>
                  </div>

                  {/* 4. Required amount for final 90 days */}
                  <div className="flex items-center justify-between gap-4">
                    <div className="flex flex-col">
                      <span className="text-gray-700">
                        4. Required Amount for Final 90 Days
                      </span>
                      <span className="text-xs text-gray-500">
                        Daily Installment ({formatCurrency(data.normalizedDailyAmount)}) × 90
                      </span>
                    </div>
                    <span className="font-semibold font-mono text-gray-900">
                      {formatCurrency(required90DayAmount)}
                    </span>
                  </div>

                  {/* 5. Non-profit amount (A) */}
                  <div className="flex items-center justify-between gap-4 bg-orange-50/70 p-2.5 rounded-lg border border-orange-200">
                    <div className="flex flex-col">
                      <span className="font-medium text-orange-900">
                        5. Non-Profit Amount (A)
                      </span>
                      <span className="text-xs text-orange-700">
                        {applyFinal90DayRule
                          ? 'MAX(0, Actual Deposits in Final 90 Days − Required Amount)'
                          : 'Final 90-Day Rule is NO — standard Daily RD calculation applied (A = ₹0.00)'}
                      </span>
                    </div>
                    <span className="font-bold font-mono text-orange-700 text-base">
                      {formatCurrency(nonProfitAmountA)}
                    </span>
                  </div>

                  {/* 6. Adjusted principal (X) */}
                  <div className="flex items-center justify-between gap-4">
                    <div className="flex flex-col">
                      <span className="text-gray-700">
                        6. Adjusted Principal (X)
                      </span>
                      <span className="text-xs text-gray-500">
                        Total Actual Deposits During RD Period − Non-Profit Amount (A)
                      </span>
                    </div>
                    <span className="font-semibold font-mono text-blue-700">
                      {formatCurrency(adjustedPrincipalX)}
                    </span>
                  </div>

                  {/* 7. Interest/maturity calculation result (Y) */}
                  <div className="flex items-center justify-between gap-4">
                    <div className="flex flex-col">
                      <span className="text-gray-700">
                        7. Maturity Calculation Result (Y)
                      </span>
                      <span className="text-xs text-gray-500">
                        Company Excel Daily RD calculation formula on Adjusted Principal X
                      </span>
                    </div>
                    <span className="font-semibold font-mono text-emerald-700">
                      {formatCurrency(calculationResultY)}
                    </span>
                  </div>

                  {/* 8. Rounded maturity amount */}
                  <div className="flex items-center justify-between gap-4">
                    <div className="flex flex-col">
                      <span className="text-gray-700">
                        8. Rounded Maturity Amount
                      </span>
                      <span className="text-xs text-gray-500">
                        Half-up rounding (&lt;0.50 down, ≥0.50 up) applied to Y
                      </span>
                    </div>
                    <span className="font-semibold font-mono text-emerald-800">
                      {formatCurrency(roundedY)}
                    </span>
                  </div>

                  {/* 9. Final maturity amount */}
                  <div className="border-t border-gray-200 pt-3 flex items-center justify-between gap-4 bg-blue-50/60 p-3 rounded-lg border border-blue-200 mt-2">
                    <div className="flex flex-col">
                      <span className="font-bold text-gray-900 text-base">
                        9. Final Maturity Amount
                      </span>
                      <span className="text-xs text-blue-800 font-medium">
                        Rounded Y ({formatCurrency(roundedY)}) + Non-Profit Amount A ({formatCurrency(nonProfitAmountA)})
                      </span>
                    </div>
                    <span className="font-extrabold font-mono text-blue-700 text-lg">
                      {formatCurrency(finalMaturityAmountYPlusA)}
                    </span>
                  </div>

                  {/* Post-Maturity Deposits (Handled separately) */}
                  {data.postMaturityDeposits !== undefined && data.postMaturityDeposits > 0 && (
                    <div className="flex items-center justify-between gap-4 p-2.5 rounded-lg bg-gray-50 border border-gray-200 text-xs mt-2">
                      <div className="flex flex-col">
                        <span className="font-semibold text-gray-700">
                          Post-Maturity Deposits (Handled Separately)
                        </span>
                        <span className="text-gray-500">
                          Deposits received after maturity date ({data.maturityDate || ''}) are handled separately and not included in A
                        </span>
                      </div>
                      <span className="font-mono font-semibold text-gray-800">
                        {formatCurrency(data.postMaturityDeposits)}
                      </span>
                    </div>
                  )}

                </div>
              ) : (
                /* Monthly RD Maturity Summary */
                <div className="space-y-3 text-sm">

                  {/* TOTAL ACTUAL DEPOSITED */}
                  <div className="flex items-center justify-between gap-4">
                    <span className="text-gray-600">
                      Total Actual Deposits
                    </span>
                    <span className="font-semibold font-mono text-gray-900">
                      {formatCurrency(data.totalDeposited)}
                    </span>
                  </div>

                  {/* ELIGIBLE RD DEPOSITS */}
                  <div className="flex items-center justify-between gap-4">
                    <span className="text-gray-600">
                      Total Eligible RD Deposits (Interest-Bearing)
                    </span>
                    <span className="font-semibold font-mono text-blue-700">
                      {formatCurrency(profitEligibleAmount)}
                    </span>
                  </div>

                  {/* NON-PROFIT */}
                  {nonProfitAmount > 0 && (
                    <div className="flex items-center justify-between gap-4">
                      <span className="text-orange-700">
                        Total Non-Profit Allocation (No Interest)
                      </span>
                      <span className="font-semibold font-mono text-orange-700">
                        {formatCurrency(nonProfitAmount)}
                      </span>
                    </div>
                  )}

                  {/* TOTAL INTEREST */}
                  <div className="flex items-center justify-between gap-4">
                    <span className="text-gray-600">
                      Total Interest Earned (On Eligible Deposits Only)
                    </span>
                    <span className="font-semibold font-mono text-emerald-700">
                      + {formatCurrency(data.totalInterest)}
                    </span>
                  </div>

                  {/* FINAL MATURITY */}
                  <div className="border-t border-gray-200 pt-3 flex items-center justify-between gap-4">
                    <span className="font-bold text-gray-900">
                      Final Maturity Amount
                    </span>
                    <span className="font-bold font-mono text-blue-700 text-base">
                      {formatCurrency(data.maturityAmount)}
                    </span>
                  </div>

                </div>
              )}

            </div>

          </div>

        </div>

        {/* ==================================================================
            LEDGER RECONCILIATION & CLOSURE CARD (If recorded interest exists)
        ================================================================== */}

        {data.recordedInterestPaid !== null &&
          data.recordedInterestPaid !== undefined && (
            <div className="px-6 sm:px-8 pt-7">
              <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-5">
                <div className="flex items-center justify-between pb-3 mb-3 border-b border-indigo-100">
                  <div className="flex items-center gap-2">
                    <Clock className="w-4 h-4 text-indigo-600" />
                    <h3 className="text-sm font-bold text-indigo-950">
                      Ledger Closure & Interest Reconciliation
                    </h3>
                  </div>
                  {data.closureDate && (
                    <span className="text-xs font-semibold px-2.5 py-1 rounded bg-indigo-100 text-indigo-800">
                      Closure: {data.closureDate}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                  <div className="bg-white p-3 rounded-lg border border-indigo-100">
                    <span className="text-gray-500 block">
                      Recorded Interest in Ledger
                    </span>
                    <span className="text-base font-bold font-mono text-gray-900 mt-1 block">
                      {formatCurrency(data.recordedInterestPaid)}
                    </span>
                  </div>

                  <div className="bg-white p-3 rounded-lg border border-indigo-100">
                    <span className="text-gray-500 block">
                      Calculated Scheme Interest
                    </span>
                    <span className="text-base font-bold font-mono text-emerald-700 mt-1 block">
                      {formatCurrency(data.totalInterest)}
                    </span>
                  </div>

                  <div className="bg-white p-3 rounded-lg border border-indigo-100">
                    <span className="text-gray-500 block">
                      Reconciled Difference
                    </span>
                    <span className="text-base font-bold font-mono text-indigo-700 mt-1 block">
                      {formatCurrency(
                        Math.abs(data.totalInterest - data.recordedInterestPaid)
                      )}
                    </span>
                  </div>
                </div>

                <p className="text-xs text-indigo-800 mt-3 leading-relaxed">
                  The uploaded ledger has a recorded closure entry with{' '}
                  <strong>{formatCurrency(data.recordedInterestPaid)}</strong>{' '}
                  interest paid. The company's full-tenure compounding model on
                  the ₹{data.totalDeposited.toLocaleString('en-IN')} deposited
                  principal produces{' '}
                  <strong>{formatCurrency(data.maturityAmount)}</strong>{' '}
                  (interest: {formatCurrency(data.totalInterest)}).
                </p>
              </div>
            </div>
          )}

        {/* ==================================================================
            INSTALLMENT TRACKING & INTERMEDIATE COMPOUNDING SCHEDULE
        ================================================================== */}

        {isMonthly && (
          <div className="px-6 sm:px-8 pt-7">
            <div className="rounded-xl border border-gray-200 overflow-hidden">
              <button
                type="button"
                onClick={() => setShowSchedule(!showSchedule)}
                className="w-full px-5 py-4 bg-gray-50 hover:bg-gray-100/80 transition flex items-center justify-between cursor-pointer border-b border-gray-200 text-left"
              >
                <div className="flex items-center gap-2">
                  <Layers className="w-4 h-4 text-blue-600" />
                  <div>
                    <h3 className="text-sm font-bold text-gray-900">
                      Installment Tracking & Compounding Schedule
                    </h3>
                    <p className="text-xs text-gray-500 mt-0.5">
                      {data.installmentsDue ?? 12} Due •{' '}
                      {data.installmentsPaid ?? data.validTransactionCount} Paid •{' '}
                      {data.overdueInstallmentsCount ?? 0} Combined/Overdue
                      Allocated
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1 text-xs font-semibold text-blue-600">
                  <span>{showSchedule ? 'Hide Schedule' : 'Show Schedule'}</span>
                  {showSchedule ? (
                    <ChevronUp className="w-4 h-4" />
                  ) : (
                    <ChevronDown className="w-4 h-4" />
                  )}
                </div>
              </button>

              {showSchedule && (
                <div className="p-5 space-y-4">
                  {/* Diagnostic notes */}
                  {data.intermediateCalculationLog?.diagnosticNotes &&
                    data.intermediateCalculationLog.diagnosticNotes.length > 0 && (
                      <div className="p-3 rounded-lg bg-blue-50 border border-blue-200 text-xs text-blue-900 space-y-1">
                        <span className="font-bold block">
                          Installment Allocation Diagnostic:
                        </span>
                        {data.intermediateCalculationLog.diagnosticNotes.map(
                          (note, idx) => (
                            <p key={idx}>• {note}</p>
                          )
                        )}
                      </div>
                    )}

                  {/* Monthly Compounding Table */}
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left border-collapse">
                      <thead>
                        <tr className="bg-gray-100 text-gray-700 uppercase font-semibold text-[10px] tracking-wider border-b border-gray-200">
                          <th className="py-2.5 px-3">Month</th>
                          <th className="py-2.5 px-3">Due Date</th>
                          <th className="py-2.5 px-3">Deposit</th>
                          <th className="py-2.5 px-3">Status</th>
                          <th className="py-2.5 px-3">Payment Date</th>
                          <th className="py-2.5 px-3 text-right">
                            Opening Balance
                          </th>
                          <th className="py-2.5 px-3 text-right">
                            Period Interest ({((data.annualRate * 100) / 12).toFixed(2)}%)
                          </th>
                          <th className="py-2.5 px-3 text-right font-bold">
                            Closing Balance
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100 font-mono">
                        {(data.installmentSchedule || []).map((period) => (
                          <tr
                            key={period.monthIndex}
                            className="hover:bg-gray-50/70"
                          >
                            <td className="py-2 px-3 font-semibold text-gray-800">
                              Month {period.monthIndex}
                            </td>
                            <td className="py-2 px-3 text-gray-500">
                              {period.dueDate || '-'}
                            </td>
                            <td className="py-2 px-3 font-bold text-gray-900">
                              {formatCurrency(period.allocatedAmount)}
                            </td>
                            <td className="py-2 px-3 font-sans">
                              <span
                                className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${
                                  period.status === 'on-time'
                                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                    : period.status === 'overdue'
                                    ? 'bg-amber-50 text-amber-800 border border-amber-200'
                                    : 'bg-rose-50 text-rose-700 border border-rose-200'
                                }`}
                              >
                                {period.status}
                              </span>
                            </td>
                            <td className="py-2 px-3 text-gray-500">
                              {period.paymentDate || '-'}
                            </td>
                            <td className="py-2 px-3 text-right text-gray-600">
                              {formatCurrency(period.openingBalance)}
                            </td>
                            <td className="py-2 px-3 text-right text-emerald-700">
                              +{formatCurrency(period.periodInterest)}
                            </td>
                            <td className="py-2 px-3 text-right font-bold text-blue-900">
                              {formatCurrency(period.closingBalance)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <p className="text-[11px] text-gray-500 leading-relaxed">
                    Methodology: In each installment period, the scheduled
                    installment is added to the opening balance, then monthly
                    interest (annual rate ÷ 12) is calculated and added to form
                    the closing balance. Combined payments are allocated across
                    due periods to prevent phantom double-counting.
                  </p>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ==================================================================
            MATURITY ROLLOVER PROJECTION (Business Rule)
        ================================================================== */}

        {isMonthly && (
          <div className="px-6 sm:px-8 pt-7">
            <div className="rounded-xl border border-gray-200 overflow-hidden">
              <button
                type="button"
                onClick={() => setShowRollover(!showRollover)}
                className="w-full px-5 py-4 bg-gray-50 hover:bg-gray-100/80 transition flex items-center justify-between cursor-pointer border-b border-gray-200 text-left"
              >
                <div className="flex items-center gap-2">
                  <ArrowRightLeft className="w-4 h-4 text-purple-600" />
                  <div>
                    <h3 className="text-sm font-bold text-gray-900">
                      Maturity Rollover Rule Projection
                    </h3>
                    <p className="text-xs text-gray-500 mt-0.5">
                      Use matured RD amount as calculation base for subsequent
                      tenure
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1 text-xs font-semibold text-purple-600">
                  <span>{showRollover ? 'Hide Projection' : 'Project Rollover'}</span>
                  {showRollover ? (
                    <ChevronUp className="w-4 h-4" />
                  ) : (
                    <ChevronDown className="w-4 h-4" />
                  )}
                </div>
              </button>

              {showRollover && (
                <div className="p-5 space-y-4">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="text-xs font-semibold text-gray-700">
                      Select Subsequent Duration:
                    </span>
                    {[12, 24, 36].map((months) => (
                      <button
                        key={months}
                        type="button"
                        onClick={() => setRolloverMonths(months)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                          rolloverMonths === months
                            ? 'bg-purple-600 text-white shadow-sm'
                            : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                        }`}
                      >
                        {months} Months
                      </button>
                    ))}
                  </div>

                  {(() => {
                    const rolloverCalc = calculateMaturityRollover(
                      data.maturityAmount,
                      rolloverMonths,
                      Number(ratePercent),
                      data.totalDeposited,
                      data.totalInterest
                    );

                    return (
                      <div className="bg-purple-50/50 rounded-xl p-4 border border-purple-100 space-y-3">
                        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
                          <div className="bg-white p-3 rounded-lg border border-purple-100">
                            <span className="text-gray-500 block">
                              Applicable Maturity Amount
                            </span>
                            <span className="text-sm font-bold font-mono text-gray-900 mt-1 block">
                              {formatCurrency(rolloverCalc.originalMaturityAmount)}
                            </span>
                          </div>

                          <div className="bg-white p-3 rounded-lg border border-purple-100">
                            <span className="text-gray-500 block">
                              Monthly Calculation Base
                            </span>
                            <span className="text-sm font-bold font-mono text-purple-800 mt-1 block">
                              {formatCurrency(rolloverCalc.monthlyCalculationBase)} / mo
                            </span>
                            <span className="text-[10px] text-gray-400 mt-0.5 block">
                              Maturity ÷ {rolloverMonths} months
                            </span>
                          </div>

                          <div className="bg-white p-3 rounded-lg border border-purple-100">
                            <span className="text-gray-500 block">
                              Subsequent Interest ({ratePercent}%)
                            </span>
                            <span className="text-sm font-bold font-mono text-emerald-700 mt-1 block">
                              +{formatCurrency(rolloverCalc.subsequentTotalInterest)}
                            </span>
                          </div>

                          <div className="bg-white p-3 rounded-lg border border-purple-100">
                            <span className="text-gray-500 block">
                              Projected Subsequent Maturity
                            </span>
                            <span className="text-sm font-bold font-mono text-purple-950 mt-1 block">
                              {formatCurrency(rolloverCalc.subsequentMaturityAmount)}
                            </span>
                          </div>
                        </div>

                        <div className="p-3 bg-white rounded-lg border border-purple-100 text-xs text-gray-600 space-y-1 leading-relaxed">
                          <p>
                            <strong>Segregation of Funds (No Double-Counting):</strong>
                          </p>
                          <p>
                            • Original RD Principal:{' '}
                            <strong className="text-gray-900 font-mono">
                              {formatCurrency(rolloverCalc.originalPrincipal)}
                            </strong>
                          </p>
                          <p>
                            • Original RD Interest Earned:{' '}
                            <strong className="text-emerald-700 font-mono">
                              {formatCurrency(rolloverCalc.originalInterest)}
                            </strong>
                          </p>
                          <p>
                            • Total Applicable Rollover Base:{' '}
                            <strong className="text-purple-700 font-mono">
                              {formatCurrency(rolloverCalc.originalMaturityAmount)}
                            </strong>
                          </p>
                          <p>
                            • New Interest Generated in {rolloverMonths}-Month Term:{' '}
                            <strong className="text-emerald-700 font-mono">
                              {formatCurrency(rolloverCalc.subsequentTotalInterest)}
                            </strong>
                          </p>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ==================================================================
            PHASE 3 - CHARTS
        ================================================================== */}

        <div className="px-6 sm:px-8 pt-7">

          <div className="rounded-xl border border-gray-200 overflow-hidden">

            <div className="px-5 py-4 bg-gray-50 border-b border-gray-200">

              <div className="flex items-center gap-2">

                <BarChart3 className="w-4 h-4 text-blue-600" />

                <h3 className="text-sm font-bold text-gray-900">
                  RD Visual Analysis
                </h3>

              </div>

              <p className="text-xs text-gray-500 mt-1">
                Visual breakdown of your deposits and progressive interest growth.
              </p>

            </div>

            <div className="p-5">

              <RDCharts data={data} />

            </div>

          </div>

        </div>

        {/* ==================================================================
            CALCULATION METHODOLOGY
        ================================================================== */}

        <div className="px-6 sm:px-8 pt-7">

          <div className="p-5 rounded-xl bg-gray-50 border border-gray-200">

            <div className="flex items-center gap-2 mb-4">

              <Info className="w-4 h-4 text-blue-600 shrink-0" />

              <h3 className="text-sm font-bold text-gray-900">

                {isMonthly
                  ? 'Monthly RD Calculation Methodology'
                  : 'Daily RD Calculation Methodology'}

              </h3>

            </div>

            {/* ==============================================================
                MONTHLY RD
            ============================================================== */}

            {isMonthly ? (

              <div className="grid grid-cols-1 md:grid-cols-4 gap-3">

                {/* STEP 1 */}

                <div className="bg-white p-4 rounded-lg border border-gray-200">

                  <div className="flex items-center gap-2 mb-2">

                    <span className="w-6 h-6 rounded-full bg-blue-50 text-blue-700 flex items-center justify-center text-xs font-bold">
                      1
                    </span>

                    <span className="font-semibold text-gray-900 text-sm">
                      Monthly Installment
                    </span>

                  </div>

                  <p className="text-gray-600 leading-relaxed font-mono text-[11px]">
                    Monthly Installment = Total Deposited ÷ Number of Deposits
                  </p>

                  <p className="text-gray-500 mt-2 text-[11px] leading-relaxed">
                    Each valid monthly payment is treated as an RD installment.
                  </p>

                </div>

                {/* STEP 2 */}

                <div className="bg-white p-4 rounded-lg border border-gray-200">

                  <div className="flex items-center gap-2 mb-2">

                    <span className="w-6 h-6 rounded-full bg-blue-50 text-blue-700 flex items-center justify-center text-xs font-bold">
                      2
                    </span>

                    <span className="font-semibold text-gray-900 text-sm">
                      15-Day Cutoff
                    </span>

                  </div>

                  <p className="text-gray-600 leading-relaxed font-mono text-[11px]">
                    Last Profitable Date = Maturity Date − 15 Days
                  </p>

                  <p className="text-gray-500 mt-2 text-[11px] leading-relaxed">
                    Payments made after this date during the relaxation period become Non-Profit.
                  </p>

                </div>

                {/* STEP 3 */}

                <div className="bg-white p-4 rounded-lg border border-gray-200">

                  <div className="flex items-center gap-2 mb-2">

                    <span className="w-6 h-6 rounded-full bg-blue-50 text-blue-700 flex items-center justify-center text-xs font-bold">
                      3
                    </span>

                    <span className="font-semibold text-gray-900 text-sm">
                      Progressive Interest
                    </span>

                  </div>

                  <p className="text-gray-600 leading-relaxed font-mono text-[11px]">
                    Interest = Eligible Installment × Monthly Rate × Months Remaining
                  </p>

                  <p className="text-gray-500 mt-2 text-[11px] leading-relaxed">
                    Only profit-eligible installments participate in the Monthly RD interest calculation.
                  </p>

                </div>

                {/* STEP 4 */}

                <div className="bg-white p-4 rounded-lg border border-gray-200">

                  <div className="flex items-center gap-2 mb-2">

                    <span className="w-6 h-6 rounded-full bg-blue-50 text-blue-700 flex items-center justify-center text-xs font-bold">
                      4
                    </span>

                    <span className="font-semibold text-gray-900 text-sm">
                      Final Maturity
                    </span>

                  </div>

                  <p className="text-gray-600 leading-relaxed font-mono text-[11px]">
                    Maturity Amount = Total Deposited + Total Interest
                  </p>

                  <p className="text-gray-500 mt-2 text-[11px] leading-relaxed">
                    Non-Profit amounts remain part of the deposited principal but do not earn Monthly RD profit.
                  </p>

                </div>

              </div>

            ) : (

              /* ============================================================
                  DAILY RD
              ============================================================ */

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">

                {/* STEP 1 */}

                <div className="bg-white p-4 rounded-lg border border-gray-200">

                  <div className="flex items-center gap-2 mb-2">

                    <span className="w-6 h-6 rounded-full bg-blue-50 text-blue-700 flex items-center justify-center text-xs font-bold">
                      1
                    </span>

                    <span className="font-semibold text-gray-900 text-sm">
                      Deposit Normalization
                    </span>

                  </div>

                  <p className="text-gray-600 leading-relaxed font-mono text-[11px]">
                    Profit-Eligible Daily RD Amount = Profit-Eligible Amount ÷ 365
                  </p>

                  <p className="text-gray-500 mt-2 text-[11px] leading-relaxed">
                    Only the profit-eligible portion is used for Daily RD profit calculation. Late or excess payments are shown separately as Non-Profit Amount.
                  </p>

                </div>

                {/* STEP 2 */}

                <div className="bg-white p-4 rounded-lg border border-gray-200">

                  <div className="flex items-center gap-2 mb-2">

                    <span className="w-6 h-6 rounded-full bg-blue-50 text-blue-700 flex items-center justify-center text-xs font-bold">
                      2
                    </span>

                    <span className="font-semibold text-gray-900 text-sm">
                      Progressive Interest
                    </span>

                  </div>

                  <p className="text-gray-600 leading-relaxed font-mono text-[11px]">
                    Day i Interest = Daily Amount × Annual Rate × (i ÷ 365)
                  </p>

                  <p className="text-gray-500 mt-2 text-[11px] leading-relaxed">
                    Interest is progressively accumulated across the calculation period.
                  </p>

                </div>

                {/* STEP 3 */}

                <div className="bg-white p-4 rounded-lg border border-gray-200">

                  <div className="flex items-center gap-2 mb-2">

                    <span className="w-6 h-6 rounded-full bg-blue-50 text-blue-700 flex items-center justify-center text-xs font-bold">
                      3
                    </span>

                    <span className="font-semibold text-gray-900 text-sm">
                      Final Maturity
                    </span>

                  </div>

                  <p className="text-gray-600 leading-relaxed font-mono text-[11px]">
                    Maturity Amount = Total Deposited + Total Interest
                  </p>

                  <p className="text-gray-500 mt-2 text-[11px] leading-relaxed">
                    Full precision is maintained internally and rounded for display.
                  </p>

                </div>

              </div>

            )}

          </div>

        </div>

        {/* ==================================================================
            RESULT STATUS
        ================================================================== */}

        <div className="px-6 sm:px-8 pt-6">

          <div className="flex items-start gap-3 p-4 rounded-xl bg-emerald-50 border border-emerald-200">

            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />

            <div>

              <p className="text-sm font-semibold text-emerald-900">
                Calculation completed successfully
              </p>

              <p className="text-xs text-emerald-700 mt-1 leading-relaxed">

                The result was calculated using {data.validTransactionCount}{' '}

                valid ledger{' '}

                {data.validTransactionCount === 1
                  ? 'transaction'
                  : 'transactions'}.

              </p>

            </div>

          </div>

        </div>

        {/* ==================================================================
            REPORT + UPLOAD BUTTONS
        ================================================================== */}

        <div className="px-6 sm:px-8 py-7 mt-6 border-t border-gray-100">

          <div className="flex flex-col sm:flex-row items-center justify-center gap-3">

            {/* DOWNLOAD PDF REPORT */}

            <button
              type="button"
              id="btn-download-pdf-report"
              onClick={handleDownloadReport}
              className="inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-gray-900 hover:bg-gray-800 rounded-lg shadow-sm transition active:scale-[0.98] cursor-pointer"
            >

              <FileDown className="w-4 h-4" />

              <span>
                Download PDF Report
              </span>

            </button>

            {/* EXPORT EXCEL REPORT */}

            <button
              type="button"
              id="btn-export-excel-report"
              onClick={handleExportExcel}
              className="inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg shadow-sm transition active:scale-[0.98] cursor-pointer"
            >

              <FileSpreadsheet className="w-4 h-4" />

              <span>
                Export Excel Report
              </span>

            </button>

            {/* UPLOAD ANOTHER LEDGER */}

            <button
              type="button"
              id="btn-upload-another-ledger"
              onClick={onReset}
              className="inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-sm transition active:scale-[0.98] cursor-pointer"
            >

              <RotateCcw className="w-4 h-4" />

              <span>
                Upload Another Ledger
              </span>

            </button>

          </div>

        </div>

      </div>

    </div>
  );
};