import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { RDAccountData } from '../types';
import { formatCurrency } from './excelParser';

export const generateRDReport = (data: RDAccountData) => {
  const doc = new jsPDF();

  const accountData = data as any;
  const transactions = accountData.transactions || [];

  const customerName =
    accountData.customerName || 'Not Specified';

  const accountNumber =
    accountData.accountNumber || 'Not Specified';

  const rdType =
    accountData.rdType || 'Recurring Deposit (RD)';

  const openingDate =
    accountData.openingDate || 'Not Specified';

  const maturityDate =
    accountData.maturityDate || 'Not Specified';

  const period =
    accountData.period || 'Not Specified';

  const interestRate =
    typeof accountData.annualRate === 'number'
      ? `${(accountData.annualRate * 100).toFixed(2)}% per annum`
      : 'Not Specified';

  const totalDeposited =
    Number(accountData.totalDeposited || 0);

  const totalInterest =
    Number(accountData.totalInterest || 0);

  const maturityAmount =
    Number(accountData.maturityAmount || 0);

  const isMonthly = rdType === 'Monthly RD';

  // --------------------------------------------------
  // TITLE
  // --------------------------------------------------

  doc.setFontSize(20);
  doc.setFont('helvetica', 'bold');
  doc.text('RD Calculator Report', 105, 20, {
    align: 'center',
  });

  doc.setFontSize(10);
  doc.setFont('helvetica', 'normal');
  doc.text(
    'Recurring Deposit Calculation Statement',
    105,
    27,
    { align: 'center' }
  );

  // --------------------------------------------------
  // CUSTOMER DETAILS
  // --------------------------------------------------

  doc.setFontSize(13);
  doc.setFont('helvetica', 'bold');
  doc.text('Customer & RD Details', 14, 40);

  autoTable(doc, {
    startY: 45,
    theme: 'grid',
    styles: {
      fontSize: 9,
      cellPadding: 3,
    },
    headStyles: {
      fontStyle: 'bold',
    },
    columnStyles: {
      0: { cellWidth: 45 },
      1: { cellWidth: 55 },
      2: { cellWidth: 45 },
      3: { cellWidth: 45 },
    },
    head: [['Field', 'Value', 'Field', 'Value']],
    body: [
      ['Customer Name', customerName, 'Account Number', accountNumber],
      ['RD Type', rdType, 'Period', period],
      ['Opening Date', openingDate, 'Maturity Date', maturityDate],
      ['Interest Rate', interestRate, 'Transactions', String(accountData.validTransactionCount || transactions.length)],
      [
        isMonthly ? 'Apply Final 3-Month Rule?' : 'Apply Final 90-Day Rule?',
        isMonthly
          ? (accountData.applyFinal3MonthRule === false ? 'NO' : 'YES')
          : (accountData.applyFinal90DayRule === false ? 'NO' : 'YES'),
        'Document Sources',
        accountData.uploadedDocuments?.length
          ? `${accountData.uploadedDocuments.length} document(s)`
          : (accountData.fileName || '1 document'),
      ],
    ],
  });

  // --------------------------------------------------
  // FINANCIAL SUMMARY
  // --------------------------------------------------

  const financialStartY =
    (doc as any).lastAutoTable.finalY + 10;

  doc.setFontSize(13);
  doc.setFont('helvetica', 'bold');
  doc.text('Financial Summary', 14, financialStartY);

  const eligibleAmount = Number(
    accountData.profitEligibleAmount ?? Math.max(0, totalDeposited - Number(accountData.nonProfitAmount || 0))
  );
  const nonProfitAmount = Number(accountData.nonProfitAmount || 0);

  autoTable(doc, {
    startY: financialStartY + 5,
    theme: 'grid',
    styles: {
      fontSize: 9,
      cellPadding: 3.5,
    },
    headStyles: {
      fontStyle: 'bold',
    },
    head: [
      ['Total Deposited', 'Eligible RD Deposits', 'Non-Profit Allocation', 'Total Interest', 'Maturity Amount'],
    ],
    body: [
      [
        `Rs. ${formatCurrency(totalDeposited).replace('₹', '')}`,
        `Rs. ${formatCurrency(eligibleAmount).replace('₹', '')}`,
        `Rs. ${formatCurrency(nonProfitAmount).replace('₹', '')}`,
        `Rs. ${formatCurrency(totalInterest).replace('₹', '')}`,
        `Rs. ${formatCurrency(maturityAmount).replace('₹', '')}`,
      ],
    ],
  });

  // --------------------------------------------------
  // MONTHLY RD NON-PROFIT BREAKDOWN (IF APPLICABLE)
  // --------------------------------------------------

  if (isMonthly && accountData.monthlyNonProfitBreakdown) {
    const mb = accountData.monthlyNonProfitBreakdown;
    const npStartY = (doc as any).lastAutoTable.finalY + 8;

    doc.setFontSize(12);
    doc.setFont('helvetica', 'bold');
    doc.text('Monthly RD Non-Profit & Deposit Breakdown', 14, npStartY);

    autoTable(doc, {
      startY: npStartY + 4,
      theme: 'grid',
      styles: { fontSize: 8.5, cellPadding: 2.5 },
      headStyles: { fontStyle: 'bold' },
      head: [['Rule / Item', 'Value']],
      body: [
        ['Expected Total Deposits', `Rs. ${formatCurrency(mb.expectedTotalDeposits).replace('₹', '')}`],
        ['Missing Installments', mb.missedInstallmentsCount > 0 ? `${mb.missedInstallmentsCount} (${mb.missedInstallmentMonths.join(', ')})` : 'None (0)'],
        [`Required Final 3-Month Amount (${mb.final3MonthsLabel})`, `Rs. ${formatCurrency(mb.requiredFinal3MonthAmount).replace('₹', '')}`],
        ['Actual Final 3-Month Deposits', `Rs. ${formatCurrency(mb.actualFinal3MonthDeposits).replace('₹', '')}`],
        ['Final 3-Month Excess Non-Profit', `Rs. ${formatCurrency(mb.final3MonthExcessNonProfit).replace('₹', '')}`],
        ['Final Installment Payment Date / Deadline', `${mb.finalInstallmentPaymentDate || '-'} (Deadline: ${mb.finalInstallmentDeadline || '-'})`],
        ['Late Final Installment Non-Profit (15-Day Rule)', `Rs. ${formatCurrency(mb.lateFinalInstallmentNonProfit).replace('₹', '')}`],
        ['Total Non-Profit Allocation', `Rs. ${formatCurrency(mb.totalNonProfitAllocation).replace('₹', '')}`],
      ],
    });
  }

  // --------------------------------------------------
  // CALCULATION METHODOLOGY
  // --------------------------------------------------

  const methodologyStartY =
    (doc as any).lastAutoTable.finalY + 10;

  doc.setFontSize(13);
  doc.setFont('helvetica', 'bold');
  doc.text('Calculation Methodology', 14, methodologyStartY);

  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');

  const methodology = isMonthly
    ? [
        `RD Type: Monthly Recurring Deposit (Apply Final 3-Month Rule: ${accountData.applyFinal3MonthRule === false ? 'NO' : 'YES'})`,
        'Monthly installments earn interest only on eligible RD deposits at the monthly compounding rate.',
        'Final 3-Month Excess Rule and Final Installment 15-Day Rule (Maturity Date - 15 days) are evaluated separately.',
      ]
    : [
        `RD Type: Daily Recurring Deposit (Apply Final 90-Day Rule: ${accountData.applyFinal90DayRule === false ? 'NO' : 'YES'})`,
        'Maturity is calculated strictly from actual deposited amounts using the company Daily RD formula.',
        accountData.applyFinal90DayRule === false
          ? 'Final 90-Day Rule is set to NO: standard Daily RD calculation applied with Non-Profit A = Rs. 0.00.'
          : 'Final 90-Day Rule is set to YES: excess final 90-day deposits above Daily Installment x 90 are separated into Non-Profit A.',
      ];

  let methodologyY = methodologyStartY + 7;

  methodology.forEach((line) => {
    const wrapped = doc.splitTextToSize(line, 180);
    doc.text(wrapped, 16, methodologyY);
    methodologyY += wrapped.length * 5 + 2;
  });

  // --------------------------------------------------
  // LEDGER TRANSACTIONS
  // --------------------------------------------------

  let ledgerStartY = methodologyY + 5;

  if (ledgerStartY > 250) {
    doc.addPage();
    ledgerStartY = 20;
  }

  doc.setFontSize(13);
  doc.setFont('helvetica', 'bold');
  doc.text('Ledger Transaction Summary', 14, ledgerStartY);

  const ledgerRows = transactions.map((transaction: any, index: number) => {
    const creditVal =
      transaction.receiptCredit != null
        ? `Rs. ${Number(transaction.receiptCredit).toFixed(2)}`
        : String(transaction.rawReceiptCredit || transaction.rawReceipt || transaction.payment || '');
    const debitVal =
      transaction.paymentDebit != null && transaction.paymentDebit !== ''
        ? `Rs. ${Number(transaction.paymentDebit).toFixed(2)}`
        : transaction.debit != null
        ? `Rs. ${Number(transaction.debit).toFixed(2)}`
        : '';
    return [
      String(transaction.rowNum || index + 1),
      String(transaction.date || ''),
      String(transaction.sourceDocumentName || accountData.fileName || ''),
      String(transaction.particulars || ''),
      debitVal,
      creditVal,
      transaction.balance != null && transaction.balance !== ''
        ? `Rs. ${Number(transaction.balance).toFixed(2)}`
        : '',
    ];
  });

  if (ledgerRows.length === 0) {
    ledgerRows.push([
      '-',
      '-',
      '-',
      'No transaction records available',
      '-',
      '-',
      '-',
    ]);
  }

  autoTable(doc, {
    startY: ledgerStartY + 5,
    theme: 'grid',
    styles: {
      fontSize: 7,
      cellPadding: 2,
      overflow: 'linebreak',
    },
    headStyles: {
      fontStyle: 'bold',
    },
    head: [
      [
        '#',
        'Date',
        'Source Document',
        'Particulars',
        'Debit',
        'Receipt/Credit',
        'Balance',
      ],
    ],
    body: ledgerRows,
    margin: {
      left: 10,
      right: 10,
    },
  });

  // --------------------------------------------------
  // FOOTER ON EVERY PAGE
  // --------------------------------------------------

  const pageCount = doc.getNumberOfPages();

  for (let page = 1; page <= pageCount; page++) {
    doc.setPage(page);

    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');

    doc.text(
      `RD Calculator Report | Page ${page} of ${pageCount}`,
      105,
      290,
      { align: 'center' }
    );
  }

  // --------------------------------------------------
  // SAVE PDF
  // --------------------------------------------------

  const safeCustomerName = customerName
    .replace(/[^a-z0-9]/gi, '_')
    .substring(0, 30);

  doc.save(`RD_Report_${safeCustomerName}.pdf`);
};