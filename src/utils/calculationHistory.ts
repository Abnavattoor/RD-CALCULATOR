/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { CalculationHistoryRecord, RDAccountData } from '../types';

const STORAGE_KEY = 'rd_calculator_history_v1';
const MAX_HISTORY_RECORDS = 50;

function hasLocalStorage(): boolean {
  try {
    return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
  } catch {
    return false;
  }
}

export function buildCalculationHistoryRecord(
  accountData: RDAccountData
): CalculationHistoryRecord {
  const isDaily = accountData.rdType === 'Daily RD';
  const isMonthly = accountData.rdType === 'Monthly RD';
  const sources =
    accountData.uploadedDocuments && accountData.uploadedDocuments.length > 0
      ? accountData.uploadedDocuments.map((d) => `${d.fileName} (${d.originLabel})`)
      : [accountData.fileName || 'Uploaded Ledger'];

  return {
    id: `calc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    savedAt: new Date().toISOString(),
    rdType: accountData.rdType,
    customerName: accountData.customerName || 'Not Specified',
    accountNumber: accountData.accountNumber || 'Not Specified',
    openingDate: accountData.openingDate,
    maturityDate: accountData.maturityDate,
    period: accountData.period,
    annualInterestRate:
      accountData.selectedInterestRate ?? Math.round((accountData.annualRate || 0.12) * 10000) / 100,
    applyFinal90DayRule: isDaily ? (accountData.applyFinal90DayRule ?? true) : undefined,
    applyFinal3MonthRule: isMonthly ? (accountData.applyFinal3MonthRule ?? true) : undefined,
    totalDeposited: accountData.totalDeposited,
    profitEligibleAmount: accountData.profitEligibleAmount,
    nonProfitAmount: accountData.nonProfitAmount,
    totalInterest: accountData.totalInterest,
    maturityAmount: accountData.maturityAmount,
    documentSources: sources,
    accountSnapshot: accountData,
  };
}

export function loadCalculationHistory(): CalculationHistoryRecord[] {
  if (!hasLocalStorage()) return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCalculationToHistory(
  accountData: RDAccountData
): CalculationHistoryRecord {
  const record = buildCalculationHistoryRecord(accountData);
  if (!hasLocalStorage()) return record;

  try {
    const existing = loadCalculationHistory();
    const updated = [record, ...existing].slice(0, MAX_HISTORY_RECORDS);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
  } catch {
    // Ignore quota errors gracefully
  }
  return record;
}

export function deleteCalculationHistoryRecord(id: string): CalculationHistoryRecord[] {
  if (!hasLocalStorage()) return [];
  try {
    const filtered = loadCalculationHistory().filter((r) => r.id !== id);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(filtered));
    return filtered;
  } catch {
    return [];
  }
}

export function clearCalculationHistory(): void {
  if (!hasLocalStorage()) return;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}
