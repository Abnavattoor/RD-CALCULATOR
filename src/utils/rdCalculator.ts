import {
  RDAccountData,
  MonthlyRDInstallmentPeriod,
  MonthlyRDCalculationLog,
  MonthlyRDNonProfitBreakdown,
  MaturityRolloverDetails,
  DailyRD90DayAdjustmentDetails,
} from '../types';
import { calculateDailyRDMaturity } from './rdInterestCalculator';
import { calculateDailyRDNonProfitMaturity, roundMaturityY, parseDate } from './excelParser';

export function roundAmount(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * Maturity Rollover Rule (Business Rule):
 *
 * When a matured RD amount is used as the basis for a subsequent calculation:
 * 1. Determine the applicable maturity amount.
 * 2. Divide it by the applicable number of months for the subsequent term.
 * 3. Use the resulting monthly amount as the calculation base.
 * 4. Clearly distinguish the original RD principal, original interest, original
 *    maturity amount, and the monthly calculation base used for subsequent growth.
 * 5. Prevent double-counting the same maturity amount or interest.
 */
export function calculateMaturityRollover(
  originalMaturityAmount: number,
  subsequentTenureMonths: number = 12,
  annualInterestRate: number = 12.0,
  originalPrincipal?: number,
  originalInterest?: number
): MaturityRolloverDetails {
  const months = Math.max(1, Math.floor(subsequentTenureMonths));
  const safeRate =
    Number.isFinite(annualInterestRate) && annualInterestRate > 0
      ? annualInterestRate
      : 12.0;
  const monthlyRate = (safeRate / 100) / 12;

  // The applicable maturity amount divided by the applicable number of months
  // is the monthly calculation base for the new term
  const monthlyCalculationBase = originalMaturityAmount / months;

  // Subsequent monthly compounding on the calculation base
  let balance = 0;
  for (let m = 1; m <= months; m++) {
    balance += monthlyCalculationBase;
    const periodInterest = balance * monthlyRate;
    balance += periodInterest;
  }

  const subsequentMaturityAmount = roundAmount(balance);
  const subsequentTotalInterest = roundAmount(balance - originalMaturityAmount);

  return {
    originalPrincipal:
      originalPrincipal !== undefined ? roundAmount(originalPrincipal) : 0,
    originalInterest:
      originalInterest !== undefined ? roundAmount(originalInterest) : 0,
    originalMaturityAmount: roundAmount(originalMaturityAmount),
    subsequentTenureMonths: months,
    monthlyCalculationBase: roundAmount(monthlyCalculationBase),
    annualInterestRate: safeRate,
    subsequentTotalInterest,
    subsequentMaturityAmount,
  };
}

/**
 * Convert different date formats into a JavaScript Date.
 *
 * Supported examples:
 * 20-08-2025
 * 20/08/2025
 * 20-08-2025
 * 2025-08-20
 * 20 Aug 2025
 */
function parseFlexibleDate(value: unknown): Date | null {
  if (!value) {
    return null;
  }

  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return new Date(
      value.getFullYear(),
      value.getMonth(),
      value.getDate()
    );
  }

  const text = String(value).trim();

  if (!text) {
    return null;
  }

  // -------------------------------------------------------------------------
  // YYYY-MM-DD
  // -------------------------------------------------------------------------

  let match = text.match(
    /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/
  );

  if (match) {
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);

    const date = new Date(year, month - 1, day);

    if (
      date.getFullYear() === year &&
      date.getMonth() === month - 1 &&
      date.getDate() === day
    ) {
      return date;
    }
  }

  // -------------------------------------------------------------------------
  // DD-MM-YYYY / DD/MM/YYYY
  // -------------------------------------------------------------------------

  match = text.match(
    /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/
  );

  if (match) {
    const day = Number(match[1]);
    const month = Number(match[2]);
    const year = Number(match[3]);

    const date = new Date(year, month - 1, day);

    if (
      date.getFullYear() === year &&
      date.getMonth() === month - 1 &&
      date.getDate() === day
    ) {
      return date;
    }
  }

  // -------------------------------------------------------------------------
  // DD Mon YYYY
  // -------------------------------------------------------------------------

  const parsedNative = new Date(text);

  if (!Number.isNaN(parsedNative.getTime())) {
    return new Date(
      parsedNative.getFullYear(),
      parsedNative.getMonth(),
      parsedNative.getDate()
    );
  }

  return null;
}

/**
 * Add days without changing the local time.
 */
function addDays(date: Date, days: number): Date {
  const result = new Date(date);
  result.setDate(result.getDate() + days);
  return result;
}

/**
 * Add months while keeping the date as close as possible.
 */
function addMonths(date: Date, months: number): Date {
  const result = new Date(date);
  result.setMonth(result.getMonth() + months);
  return result;
}

/**
 * Format a date for internal/debugging purposes.
 */
function formatDate(date: Date | null): string {
  if (!date) {
    return '';
  }

  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const year = date.getFullYear();

  return `${day}-${month}-${year}`;
}

const SHORT_MONTH_NAMES = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

function formatMonthYear(date: Date): string {
  return `${SHORT_MONTH_NAMES[date.getMonth()]} ${date.getFullYear()}`;
}

/**
 * Determine the final 3 calendar months window for a Monthly RD.
 *
 * - If maturityDate is on the 1st of a month (e.g. 01 Jan 2027), the final 3 full
 *   calendar months preceding maturity are M-3, M-2, M-1 (Oct, Nov, Dec 2026).
 * - Otherwise (e.g. 31 Dec 2026 or 20 Aug 2026), the final 3 calendar months are
 *   M-2, M-1, M (Oct, Nov, Dec 2026 or Jun, Jul, Aug 2026).
 */
export function getFinal3CalendarMonthsWindow(maturityDate: Date): {
  startDate: Date;
  endDate: Date;
  label: string;
} {
  const year = maturityDate.getFullYear();
  const month = maturityDate.getMonth();
  const day = maturityDate.getDate();

  const startOffset = day === 1 ? -3 : -2;
  const startDate = new Date(year, month + startOffset, 1);
  const endDate = new Date(year, month, day);

  const monthLabels: string[] = [];
  for (let i = 0; i < 3; i++) {
    monthLabels.push(formatMonthYear(new Date(year, month + startOffset + i, 1)));
  }

  return {
    startDate,
    endDate,
    label: monthLabels.join(', '),
  };
}

/**
 * Recalculate an already parsed RD ledger using a user-selected
 * annual interest rate.
 *
 * Rate is supplied as a percentage:
 *
 * 12 = 12%
 * 15 = 15%
 * 18 = 18%
 */
export function recalculateRDWithRate(
  data: RDAccountData,
  ratePercent: number
): RDAccountData {
  const safeRate =
    Number.isFinite(ratePercent) && ratePercent > 0
      ? ratePercent
      : 12;

  const annualRate = safeRate / 100;

  const totalDeposited = roundAmount(
    data.totalDeposited || 0
  );

  // ===========================================================================
  // DAILY RD
  // ===========================================================================
  //
  // IMPORTANT:
  // Daily RD logic remains exactly as previously established.
  //
  // On each actual payment date:
  //
  //     eligible = min(payment, daily scheme amount)
  //     non-profit = amount above daily scheme amount
  //
  // Missed days are NOT backfilled.
  //
  // ===========================================================================

  if (data.rdType === 'Daily RD') {
    const tenureDays =
      data.configuredTenureDays && data.configuredTenureDays > 0
        ? data.configuredTenureDays
        : data.tenureDays && data.tenureDays > 0
        ? data.tenureDays
        : 365;

    const applyFinal90DayRule =
      data.applyFinal90DayRule !== undefined ? data.applyFinal90DayRule : true;

    const authoritativeOpeningDate = data.configuredOpeningDate || data.openingDate;
    const openingDateObj = parseDate(authoritativeOpeningDate);
    const computedMaturityDateObj =
      parseDate(data.configuredMaturityDate) ||
      (openingDateObj
        ? new Date(
            openingDateObj.getFullYear(),
            openingDateObj.getMonth(),
            openingDateObj.getDate() + tenureDays
          )
        : parseDate(data.maturityDate));

    let effectiveTotalDeposited = totalDeposited;
    let profitEligibleAmount: number;
    let nonProfitAmount: number;
    let nonProfitAmountA: number;
    let adjustedPrincipalX: number;
    let normalizedDailyAmount: number;
    let totalInterest: number;
    let maturityAmount: number;
    let actualFinal90DayDeposits: number;
    let required90DayAmount: number;
    let calculationResultY: number;
    let roundedY: number;
    let postMaturityDeposits: number | undefined;
    let final90DayCollectionCount: number;
    let dailyRDAdjustment: DailyRD90DayAdjustmentDetails | undefined;

    if (data.transactions && data.transactions.length > 0) {
      const nonProfitRes = calculateDailyRDNonProfitMaturity(
        data.transactions,
        totalDeposited,
        data.configuredDailyInstallment || data.dailySchemeAmount || data.normalizedDailyAmount || 100,
        safeRate,
        tenureDays,
        openingDateObj,
        computedMaturityDateObj,
        data.schemeCode,
        applyFinal90DayRule
      );
      effectiveTotalDeposited = nonProfitRes.totalActualDeposits;
      profitEligibleAmount = nonProfitRes.profitEligibleAmount;
      nonProfitAmount = nonProfitRes.nonProfitAmount;
      nonProfitAmountA = nonProfitRes.nonProfitAmountA;
      adjustedPrincipalX = nonProfitRes.adjustedPrincipalX;
      normalizedDailyAmount = nonProfitRes.normalizedDailyAmount;
      totalInterest = nonProfitRes.totalInterest;
      maturityAmount = nonProfitRes.maturityAmount;
      actualFinal90DayDeposits = nonProfitRes.actualFinal90DayDeposits;
      final90DayCollectionCount = nonProfitRes.final90DayCollectionCount;
      required90DayAmount = nonProfitRes.required90DayAmount;
      calculationResultY = nonProfitRes.calculationResultY;
      roundedY = nonProfitRes.roundedY;
      postMaturityDeposits = nonProfitRes.postMaturityDeposits;
      dailyRDAdjustment = nonProfitRes.dailyRDAdjustment;
    } else {
      const rawNonProfit = roundAmount(
        data.nonProfitAmount !== undefined
          ? data.nonProfitAmount
          : 0
      );
      nonProfitAmount = applyFinal90DayRule ? rawNonProfit : 0;
      nonProfitAmountA = nonProfitAmount;
      postMaturityDeposits = roundAmount(data.postMaturityDeposits || 0);
      const depositsDuringRDPeriod = roundAmount(Math.max(0, effectiveTotalDeposited - postMaturityDeposits));
      profitEligibleAmount = roundAmount(
        applyFinal90DayRule && data.profitEligibleAmount !== undefined
          ? data.profitEligibleAmount
          : Math.max(0, depositsDuringRDPeriod - nonProfitAmount)
      );
      adjustedPrincipalX = profitEligibleAmount;
      normalizedDailyAmount = roundAmount(
        data.normalizedDailyAmount !== undefined && data.normalizedDailyAmount > 0
          ? data.normalizedDailyAmount
          : (data.dailySchemeAmount || profitEligibleAmount / tenureDays)
      );
      const calcResult = calculateDailyRDMaturity(tenureDays, profitEligibleAmount / tenureDays, safeRate);
      const rawY = calcResult.rawMaturityAmount || 0;
      calculationResultY = roundAmount(rawY);
      roundedY = roundMaturityY(rawY);
      maturityAmount = roundAmount(roundedY + nonProfitAmount);
      totalInterest = roundAmount(maturityAmount - depositsDuringRDPeriod);
      required90DayAmount = data.required90DayAmount !== undefined ? data.required90DayAmount : roundAmount(normalizedDailyAmount * 90);
      actualFinal90DayDeposits = data.actualFinal90DayDeposits !== undefined ? data.actualFinal90DayDeposits : (rawNonProfit + required90DayAmount);
      final90DayCollectionCount = data.final90DayCollectionCount !== undefined
        ? data.final90DayCollectionCount
        : (actualFinal90DayDeposits > 0 ? Math.round(actualFinal90DayDeposits / (normalizedDailyAmount || 100)) : 0);
      dailyRDAdjustment = {
        totalActualDeposits: effectiveTotalDeposited,
        depositsDuringRDPeriod,
        postMaturityDeposits,
        final90DayCollectionCount,
        actualFinal90DayDeposits,
        required90DayAmount,
        nonProfitAmountA: nonProfitAmount,
        adjustedPrincipalX: profitEligibleAmount,
        calculationResultY,
        roundedY,
        finalMaturityAmount: maturityAmount,
        totalInterest,
        dailyInstallment: normalizedDailyAmount,
        applyFinal90DayRule,
      };
    }

    return {
      ...data,

      openingDate: authoritativeOpeningDate || data.openingDate,

      maturityDate: computedMaturityDateObj ? formatDate(computedMaturityDateObj) : data.maturityDate,

      tenureDays,

      annualRate,

      interestRate: `${safeRate.toFixed(2)}%`,

      selectedInterestRate: safeRate,

      applyFinal90DayRule,

      totalDeposited: effectiveTotalDeposited,

      profitEligibleAmount,

      nonProfitAmount,

      nonProfitAmountA,

      adjustedPrincipalX,

      normalizedDailyAmount,

      totalInterest,

      maturityAmount,

      actualFinal90DayDeposits,

      final90DayCollectionCount,

      required90DayAmount,

      calculationResultY,

      roundedY,

      postMaturityDeposits,

      dailyRDAdjustment,

      returnRate: safeRate,

      returnAmount: totalInterest,
    };
  }

  // ===========================================================================
  // MONTHLY RD
  // ===========================================================================
  //
  // MONTHLY RD BUSINESS RULE
  //
  // Example:
  //
  // Opening Date   : 20-08-2025
  // Maturity Date  : 20-08-2026
  //
  // Last profitable payment date:
  //
  // 20-08-2026 - 15 days
  // = 05-08-2026
  //
  // Payment on/before 05-08-2026
  //     -> PROFIT ELIGIBLE
  //
  // Payment from 06-08-2026 onward
  //     -> NON-PROFIT
  //
  // The payment is still included in Total Deposited.
  // It simply does NOT contribute to Monthly RD interest.
  //
  // ===========================================================================

  if (data.rdType === 'Monthly RD') {
    const applyFinal3MonthRule =
      data.applyFinal3MonthRule !== undefined ? data.applyFinal3MonthRule : true;

    // -------------------------------------------------------------------------
    // Determine tenure in months
    // -------------------------------------------------------------------------

    const periodText = data.period || '';

    let tenureMonths = data.configuredTenureMonths || 0;

    if (tenureMonths <= 0) {
      const monthMatch = periodText.match(
        /(\d+)\s*(?:month|months|m\b)/i
      );

      const yearMatch = periodText.match(
        /(\d+)\s*(?:year|years|y\b)/i
      );

      if (monthMatch) {
        tenureMonths = parseInt(
          monthMatch[1],
          10
        );
      } else if (yearMatch) {
        tenureMonths =
          parseInt(yearMatch[1], 10) * 12;
      } else if (
        data.tenureDays &&
        data.tenureDays > 0
      ) {
        tenureMonths = Math.max(
          1,
          Math.round(data.tenureDays / (365 / 12))
        );
      }
    }

    if (tenureMonths <= 0) {
      tenureMonths = Math.max(
        1,
        data.validTransactionCount || 1
      );
    }

    // -------------------------------------------------------------------------
    // Determine maturity date
    // -------------------------------------------------------------------------

    const authoritativeOpeningDate = data.configuredOpeningDate || data.openingDate;
    const openingDate = parseFlexibleDate(authoritativeOpeningDate);

    let maturityDate =
      parseFlexibleDate(data.configuredMaturityDate) ||
      (data.configuredOpeningDate && openingDate
        ? parseFlexibleDate(data.expectedMaturityDate) || addMonths(openingDate, tenureMonths)
        : parseFlexibleDate(data.maturityDate));

    if (!maturityDate && openingDate) {
      maturityDate = addMonths(
        openingDate,
        tenureMonths
      );
    }

    // -------------------------------------------------------------------------
    // Final Installment 15-Day Rule Deadline: Maturity Date - 15 calendar days
    // -------------------------------------------------------------------------

    const lastProfitablePaymentDate: Date | null = maturityDate
      ? addDays(maturityDate, -15)
      : null;

    // -------------------------------------------------------------------------
    // Monthly interest rate
    // -------------------------------------------------------------------------

    const monthlyRate = annualRate / 12;

    // -------------------------------------------------------------------------
    // Inspect transactions for closure / settlement / debit entries and recorded interest
    // -------------------------------------------------------------------------

    let recordedInterestPaid: number | null =
      data.recordedInterestPaid !== undefined ? data.recordedInterestPaid : null;
    let closureDate: string | undefined = data.closureDate;
    let closureAmount: number | undefined = data.closureAmount;

    for (const tx of data.transactions || []) {
      const partLower = String(tx.particulars || '').toLowerCase();
      const debitNum =
        tx.paymentDebit !== null && tx.paymentDebit !== undefined
          ? Number(String(tx.paymentDebit).replace(/[^0-9.]/g, ''))
          : null;
      const isDebit = debitNum !== null && !isNaN(debitNum) && debitNum > 0;
      const isClosureKeywords =
        partLower.includes('close') ||
        partLower.includes('closure') ||
        partLower.includes('maturity') ||
        partLower.includes('settle') ||
        partLower.includes('payout') ||
        partLower.includes('paid to');

      if (isDebit || isClosureKeywords) {
        if (isDebit) {
          closureAmount = debitNum;
        }
        if (tx.date) {
          closureDate = tx.date;
        }
      }

      if (tx.intPaid !== null && tx.intPaid !== undefined && tx.intPaid !== '') {
        const intNum =
          typeof tx.intPaid === 'number'
            ? tx.intPaid
            : parseFloat(String(tx.intPaid).replace(/[^0-9.]/g, ''));
        if (Number.isFinite(intNum) && intNum > 0) {
          recordedInterestPaid = intNum;
        }
      }
    }

    // -------------------------------------------------------------------------
    // Get all valid receipt transactions (excluding closure / debit rows)
    // -------------------------------------------------------------------------

    const monthlyDeposits = (data.transactions || [])
      .filter((transaction) => {
        if (transaction.isSummaryRow || transaction.isClosureRow) return false;
        const partLower = String(transaction.particulars || '').toLowerCase();
        const debitNum =
          transaction.paymentDebit !== null && transaction.paymentDebit !== undefined
            ? Number(String(transaction.paymentDebit).replace(/[^0-9.]/g, ''))
            : null;
        const isDebit = debitNum !== null && !isNaN(debitNum) && debitNum > 0;
        const isClosureKeywords =
          partLower.includes('closure') ||
          partLower.includes('maturity payout') ||
          partLower.includes('a/c close') ||
          partLower.includes('settlement');

        if (isDebit || isClosureKeywords) {
          return false;
        }

        return (
          transaction.isValidPayment &&
          transaction.receiptCredit !== null &&
          transaction.receiptCredit > 0
        );
      })
      .map((transaction) => {
        const amount = Number(transaction.receiptCredit);
        const paymentDate =
          parseFlexibleDate(transaction.depositDateObj) ||
          parseFlexibleDate(transaction.date);

        return {
          amount,
          date: paymentDate,
          dateStr: transaction.date || (paymentDate ? formatDate(paymentDate) : ''),
          particulars: transaction.particulars,
          originalTransaction: transaction,
        };
      })
      .filter((deposit) => Number.isFinite(deposit.amount) && deposit.amount > 0)
      .sort((a, b) => {
        if (!a.date && !b.date) return 0;
        if (!a.date) return 1;
        if (!b.date) return -1;
        return a.date.getTime() - b.date.getTime();
      });

    // Compute authoritative total actual deposits from valid transactions when present
    const txTotalDeposited = roundAmount(
      monthlyDeposits.reduce((sum, d) => sum + d.amount, 0)
    );
    const effectiveTotalDeposited =
      monthlyDeposits.length > 0 ? txTotalDeposited : totalDeposited;

    const numberOfMonths = Math.max(1, tenureMonths);

    // -------------------------------------------------------------------------
    // Classify over-tenure payments (> maturityDate) BEFORE inferring fallback installment
    // -------------------------------------------------------------------------

    let overTenureNonProfit = 0;

    const classifiedDeposits = monthlyDeposits.map((deposit) => {
      const isOverTenure =
        maturityDate && deposit.date
          ? deposit.date.getTime() > maturityDate.getTime()
          : false;

      if (isOverTenure) {
        overTenureNonProfit += deposit.amount;
      }

      return {
        ...deposit,
        isOverTenure,
        isNonProfit: isOverTenure,
      };
    });

    overTenureNonProfit = roundAmount(overTenureNonProfit);
    const inTenureDeposits = classifiedDeposits.filter((d) => !d.isOverTenure);
    const inTenureTotal = roundAmount(
      inTenureDeposits.reduce((sum, d) => sum + d.amount, 0)
    );

    let expectedInstallment =
      data.configuredMonthlyInstallment && data.configuredMonthlyInstallment > 0
        ? data.configuredMonthlyInstallment
        : data.schemeAmount && data.schemeAmount > 0
        ? data.schemeAmount
        : inTenureTotal > 0
        ? inTenureTotal / numberOfMonths
        : effectiveTotalDeposited > 0
        ? effectiveTotalDeposited / numberOfMonths
        : 2000;

    if (expectedInstallment <= 0) {
      expectedInstallment = 2000;
    }

    const expectedTotalDeposits = roundAmount(expectedInstallment * numberOfMonths);

    // -------------------------------------------------------------------------
    // RULE 1: Monthly RD Final 3-Month Excess Rule (Controlled by applyFinal3MonthRule)
    //   Required Final 3-Month Amount = Monthly Installment * 3
    //   (Missed earlier installments are NOT added to the required 3-month amount)
    //   Final 3-Month Non-Profit = MAX(0, Actual Final 3-Month Deposits - Required)
    // -------------------------------------------------------------------------

    const final3Window = maturityDate
      ? getFinal3CalendarMonthsWindow(maturityDate)
      : null;

    const requiredFinal3MonthAmount = roundAmount(expectedInstallment * 3);
    let actualFinal3MonthDeposits = 0;

    if (final3Window) {
      const wStart = final3Window.startDate.getTime();
      const wEnd = final3Window.endDate.getTime();
      for (const dep of inTenureDeposits) {
        if (dep.date) {
          const t = dep.date.getTime();
          if (t >= wStart && t <= wEnd) {
            actualFinal3MonthDeposits += dep.amount;
          }
        }
      }
    }
    actualFinal3MonthDeposits = roundAmount(actualFinal3MonthDeposits);

    const final3MonthExcessNonProfit = applyFinal3MonthRule
      ? roundAmount(Math.max(0, actualFinal3MonthDeposits - requiredFinal3MonthAmount))
      : 0;

    // -------------------------------------------------------------------------
    // RULE 2: Monthly RD Final Installment 15-Day Rule (ALWAYS evaluated separately)
    //   Deadline = Maturity Date - 15 calendar days
    //   Applies ONLY to the final installment (chronologically last in-tenure deposit)
    //   Paid <= Deadline -> RD eligible
    //   Paid > Deadline  -> Final installment amount goes to non-profit
    // -------------------------------------------------------------------------

    const datedInTenureDeposits = inTenureDeposits.filter((d) => d.date !== null);
    const finalInstallmentDeposit =
      datedInTenureDeposits.length > 0
        ? datedInTenureDeposits[datedInTenureDeposits.length - 1]
        : null;

    const isFinalInstallmentLate = Boolean(
      finalInstallmentDeposit &&
        finalInstallmentDeposit.date &&
        lastProfitablePaymentDate &&
        finalInstallmentDeposit.date.getTime() > lastProfitablePaymentDate.getTime()
    );

    const finalInstallmentAmount = finalInstallmentDeposit
      ? roundAmount(Math.min(finalInstallmentDeposit.amount, expectedInstallment))
      : 0;

    const lateFinalInstallmentNonProfit = isFinalInstallmentLate
      ? finalInstallmentAmount
      : 0;

    // -------------------------------------------------------------------------
    // Combine Non-Profit Allocations Separately (DO NOT merge or cap together)
    // -------------------------------------------------------------------------

    const rawTotalNonProfit = roundAmount(
      final3MonthExcessNonProfit + lateFinalInstallmentNonProfit + overTenureNonProfit
    );
    const nonProfitAmount = roundAmount(
      Math.min(effectiveTotalDeposited, rawTotalNonProfit)
    );
    const profitEligibleAmount = roundAmount(
      Math.max(0, effectiveTotalDeposited - nonProfitAmount)
    );

    // -------------------------------------------------------------------------
    // Detect calendar-missed installment months across the RD tenure
    // -------------------------------------------------------------------------

    const openingDateObj = parseFlexibleDate(authoritativeOpeningDate);
    const depositedMonthKeys = new Set<string>();
    for (const dep of inTenureDeposits) {
      if (dep.date) {
        depositedMonthKeys.add(`${dep.date.getFullYear()}-${dep.date.getMonth()}`);
      }
    }

    const missedInstallmentMonths: string[] = [];
    if (openingDateObj && inTenureDeposits.length > 0) {
      for (let m = 0; m < numberOfMonths; m++) {
        const slotDate = addMonths(openingDateObj, m);
        const key = `${slotDate.getFullYear()}-${slotDate.getMonth()}`;
        if (!depositedMonthKeys.has(key)) {
          missedInstallmentMonths.push(formatMonthYear(slotDate));
        }
      }
    }

    // -------------------------------------------------------------------------
    // MONTHLY RD COMPOUNDING CALCULATION WITH INSTALLMENT ALLOCATION
    // -------------------------------------------------------------------------

    const installmentSchedule: MonthlyRDInstallmentPeriod[] = [];

    for (let m = 1; m <= numberOfMonths; m++) {
      let dueDateStr = '';
      if (openingDateObj) {
        const d = addMonths(openingDateObj, m - 1);
        dueDateStr = formatDate(d);
      }
      installmentSchedule.push({
        installmentNumber: m,
        monthIndex: m,
        dueDate: dueDateStr,
        expectedAmount: expectedInstallment,
        allocatedAmount: 0,
        status: 'missed',
        openingBalance: 0,
        periodInterest: 0,
        closingBalance: 0,
      });
    }

    let currentSlot = 0;
    let combinedPaymentsDetected = 0;
    let onTimeCount = 0;
    let overdueCount = 0;
    const diagnosticNotes: string[] = [];

    if (final3MonthExcessNonProfit > 0) {
      diagnosticNotes.push(
        `Final 3-Month Rule (${final3Window?.label || 'Final 3 Months'}): Actual deposits ₹${actualFinal3MonthDeposits.toFixed(
          2
        )} exceeded required ₹${requiredFinal3MonthAmount.toFixed(
          2
        )} by ₹${final3MonthExcessNonProfit.toFixed(2)} (Non-Profit).`
      );
    } else if (!applyFinal3MonthRule && actualFinal3MonthDeposits > requiredFinal3MonthAmount) {
      diagnosticNotes.push(
        `Final 3-Month Rule is set to NO: ₹${roundAmount(
          actualFinal3MonthDeposits - requiredFinal3MonthAmount
        ).toFixed(2)} final 3-month excess remains eligible for RD interest.`
      );
    }

    if (isFinalInstallmentLate && finalInstallmentDeposit) {
      diagnosticNotes.push(
        `Final Installment 15-Day Rule: Final installment paid on ${
          finalInstallmentDeposit.dateStr
        } is after deadline ${formatDate(
          lastProfitablePaymentDate
        )}; ₹${lateFinalInstallmentNonProfit.toFixed(2)} allocated to Non-Profit.`
      );
    }

    const hasMonthlyRuleNonProfit =
      final3MonthExcessNonProfit > 0 || lateFinalInstallmentNonProfit > 0;
    const useCalendarMonthAllocation =
      hasMonthlyRuleNonProfit || inTenureTotal > expectedTotalDeposits;

    if (!useCalendarMonthAllocation) {
      // Preserve exact existing sequential + combined-payment allocation behavior
      for (const dep of inTenureDeposits) {
        const installmentsCovered = Math.max(
          1,
          Math.round(dep.amount / expectedInstallment)
        );

        if (installmentsCovered > 1) {
          combinedPaymentsDetected++;
          diagnosticNotes.push(
            `Combined payment of ₹${dep.amount.toFixed(
              2
            )} on ${dep.dateStr || 'ledger date'} allocated to ${installmentsCovered} installments of ₹${expectedInstallment.toFixed(
              2
            )} each.`
          );
        }

        for (
          let k = 0;
          k < installmentsCovered && currentSlot < numberOfMonths;
          k++
        ) {
          const slot = installmentSchedule[currentSlot];
          slot.allocatedAmount = expectedInstallment;
          slot.paymentDate = dep.dateStr;

          const slotDueDate = openingDateObj
            ? addMonths(openingDateObj, currentSlot)
            : null;
          const isLate =
            slotDueDate && dep.date
              ? dep.date.getTime() >
                slotDueDate.getTime() + 7 * 24 * 60 * 60 * 1000
              : false;

          if (installmentsCovered > 1 && k < installmentsCovered - 1) {
            slot.status = 'overdue';
            overdueCount++;
          } else if (isLate) {
            slot.status = 'overdue';
            overdueCount++;
          } else {
            slot.status = 'on-time';
            onTimeCount++;
          }

          currentSlot++;
        }
      }
    } else if (openingDateObj) {
      // Calendar-month allocation when Monthly RD 3-Month or 15-Day non-profit applies:
      // Ensures missed months earn no interest and total allocated principal === profitEligibleAmount
      const rawSlotAmounts = new Array<number>(numberOfMonths).fill(0);
      const slotLatestDates = new Array<string | undefined>(numberOfMonths).fill(undefined);

      for (const dep of inTenureDeposits) {
        let monthIdx = 0;
        if (dep.date) {
          monthIdx =
            (dep.date.getFullYear() - openingDateObj.getFullYear()) * 12 +
            (dep.date.getMonth() - openingDateObj.getMonth());
          monthIdx = Math.max(0, Math.min(numberOfMonths - 1, monthIdx));
        }
        rawSlotAmounts[monthIdx] = roundAmount(rawSlotAmounts[monthIdx] + dep.amount);
        slotLatestDates[monthIdx] = dep.dateStr;
        if (dep.amount > expectedInstallment * 1.5) {
          combinedPaymentsDetected++;
        }
      }

      // Deduct the Monthly RD non-profit allocation (3-month excess + late final installment)
      // from the latest months backward so exact eligible principal enters compounding.
      let remainingDeduction = roundAmount(
        final3MonthExcessNonProfit + lateFinalInstallmentNonProfit
      );

      for (let m = numberOfMonths - 1; m >= 0; m--) {
        const rawAmt = rawSlotAmounts[m];
        const deduct = Math.min(rawAmt, remainingDeduction);
        const eligibleForSlot = roundAmount(Math.max(0, rawAmt - deduct));
        remainingDeduction = roundAmount(Math.max(0, remainingDeduction - deduct));

        const slot = installmentSchedule[m];
        slot.allocatedAmount = eligibleForSlot;
        slot.paymentDate = slotLatestDates[m];

        if (rawAmt <= 0) {
          slot.status = 'missed';
        } else if (eligibleForSlot <= 0) {
          slot.status = 'overdue';
          overdueCount++;
        } else {
          slot.status = rawAmt > expectedInstallment ? 'advance' : 'on-time';
          onTimeCount++;
          currentSlot++;
        }
      }
    } else {
      // Fallback when no openingDate is present: cap sequential allocation at profitEligibleAmount
      let remainingEligible = profitEligibleAmount;
      for (const dep of inTenureDeposits) {
        if (remainingEligible <= 0 || currentSlot >= numberOfMonths) break;
        const alloc = roundAmount(Math.min(dep.amount, remainingEligible));
        const slot = installmentSchedule[currentSlot];
        slot.allocatedAmount = alloc;
        slot.paymentDate = dep.dateStr;
        slot.status = 'on-time';
        onTimeCount++;
        remainingEligible = roundAmount(remainingEligible - alloc);
        currentSlot++;
      }
    }

    const installmentsPaid = useCalendarMonthAllocation
      ? installmentSchedule.filter((s) => s.paymentDate).length
      : currentSlot;
    const missedCount = useCalendarMonthAllocation
      ? missedInstallmentMonths.length
      : Math.max(0, numberOfMonths - installmentsPaid);

    // Progressive monthly balance accumulation on the allocated eligible installment schedule
    let balance = 0;
    for (let m = 0; m < numberOfMonths; m++) {
      const slot = installmentSchedule[m];
      slot.openingBalance = roundAmount(balance);
      balance += slot.allocatedAmount;
      const periodInterest = balance * monthlyRate;
      slot.periodInterest = roundAmount(periodInterest);
      balance += periodInterest;
      slot.closingBalance = roundAmount(balance);
    }

    // Add non-profit principal back without interest (3-month excess + late final installment + over-tenure)
    balance += nonProfitAmount;

    const rawMaturityAmount = balance;
    const rawTotalInterest = balance - effectiveTotalDeposited;

    const totalInterest = roundAmount(rawTotalInterest);
    const maturityAmount = roundAmount(rawMaturityAmount);

    const monthlyNonProfitBreakdown: MonthlyRDNonProfitBreakdown = {
      applyFinal3MonthRule,
      monthlyInstallment: roundAmount(expectedInstallment),
      expectedTotalDeposits,
      totalActualDeposits: effectiveTotalDeposited,
      final3MonthsLabel: final3Window ? final3Window.label : 'Final 3 Months',
      final3MonthsStartDate: final3Window ? formatDate(final3Window.startDate) : '',
      final3MonthsEndDate: final3Window ? formatDate(final3Window.endDate) : '',
      requiredFinal3MonthAmount,
      actualFinal3MonthDeposits,
      final3MonthExcessNonProfit,
      finalInstallmentPaymentDate: finalInstallmentDeposit?.dateStr || undefined,
      finalInstallmentDeadline: lastProfitablePaymentDate
        ? formatDate(lastProfitablePaymentDate)
        : undefined,
      finalInstallmentAmount,
      isFinalInstallmentLate,
      lateFinalInstallmentNonProfit,
      overTenureNonProfit,
      totalNonProfitAllocation: nonProfitAmount,
      eligibleRDDeposits: profitEligibleAmount,
      missedInstallmentMonths,
      missedInstallmentsCount: missedInstallmentMonths.length,
    };

    // Intermediate calculation logging for complete diagnostic exposure
    const intermediateLog: MonthlyRDCalculationLog = {
      tenureMonths: numberOfMonths,
      monthlyInstallment: expectedInstallment,
      annualRate,
      monthlyRate,
      totalDeposited: effectiveTotalDeposited,
      profitEligiblePrincipal: profitEligibleAmount,
      nonProfitPrincipal: nonProfitAmount,
      installmentsDue: numberOfMonths,
      installmentsPaid,
      combinedPaymentsDetected,
      periods: installmentSchedule,
      rawFinalBalance: rawMaturityAmount,
      calculatedMaturityAmount: maturityAmount,
      calculatedTotalInterest: totalInterest,
      recordedInterestInLedger: recordedInterestPaid,
      interestVariance:
        recordedInterestPaid !== null
          ? roundAmount(totalInterest - recordedInterestPaid)
          : undefined,
      closureDate,
      closureAmount,
      diagnosticNotes,
    };

    // Maturity Rollover Rule projection (business rule)
    const rolloverCalculation = calculateMaturityRollover(
      maturityAmount,
      numberOfMonths,
      safeRate,
      effectiveTotalDeposited,
      totalInterest
    );

    // -------------------------------------------------------------------------
    // Return updated Monthly RD data
    // -------------------------------------------------------------------------

    return {
      ...data,

      annualRate,

      interestRate: `${safeRate.toFixed(2)}%`,

      selectedInterestRate: safeRate,

      applyFinal3MonthRule,

      monthlyNonProfitBreakdown,

      totalDeposited: effectiveTotalDeposited,

      profitEligibleAmount,

      nonProfitAmount,

      dailySchemeAmount: 0,

      normalizedDailyAmount: 0,

      totalInterest,

      maturityAmount,

      returnRate: safeRate,

      returnAmount: totalInterest,

      installmentsDue: numberOfMonths,

      installmentsPaid,

      onTimeInstallmentsCount: onTimeCount,

      overdueInstallmentsCount: overdueCount,

      missedInstallmentsCount: missedCount,

      overTenureDepositsCount: classifiedDeposits.filter((d) => d.isOverTenure).length,

      recordedInterestPaid,

      closureDate,

      closureAmount,

      installmentSchedule,

      intermediateCalculationLog: intermediateLog,

      rolloverCalculation,

      openingDate: authoritativeOpeningDate || data.openingDate,

      maturityDate: maturityDate
        ? formatDate(maturityDate)
        : data.maturityDate,

      period: `${numberOfMonths} Months`,

      configuredMonthlyInstallment: data.configuredMonthlyInstallment,
      configuredOpeningDate: data.configuredOpeningDate,
      configuredMaturityDate: data.configuredMaturityDate,
      configuredTenureMonths: data.configuredTenureMonths,
      expectedMaturityAmount: data.expectedMaturityAmount,
      expectedMaturityDate: data.expectedMaturityDate,
    };
  }

  // ===========================================================================
  // FALLBACK
  // ===========================================================================

  return {
    ...data,

    annualRate,

    interestRate: `${safeRate.toFixed(2)}%`,

    selectedInterestRate: safeRate,

    totalDeposited,

    totalInterest: 0,

    maturityAmount: totalDeposited,

    returnRate: safeRate,

    returnAmount: 0,
  };
}