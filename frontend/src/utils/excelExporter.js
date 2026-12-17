import * as XLSX from 'xlsx';

/**
 * Utility to export academy datasets to Excel (.xlsx) spreadsheets
 * with formatted headers, auto-adjusted column widths, and metadata.
 */

export function exportToExcel({
  filename = 'Shubham_Classes_Report',
  sheetName = 'Report Data',
  title = 'SHUBHAM CLASSES - KOLHAPUR',
  subtitle = 'OFFICIAL ACADEMY AUDIT REPORT',
  campus = 'All Campuses (Consolidated)',
  headers = [],
  rows = [],
  summaryRows = []
}) {
  try {
    const wb = XLSX.utils.book_new();

    // Build structured worksheet rows
    const wsData = [
      [title],
      [subtitle],
      [`Generated: ${new Date().toLocaleString('en-GB')} | Campus: ${campus}`],
      [], // blank line
      headers,
      ...rows
    ];

    if (summaryRows && summaryRows.length > 0) {
      wsData.push([]);
      summaryRows.forEach(sr => wsData.push(sr));
    }

    const ws = XLSX.utils.aoa_to_sheet(wsData);

    // Auto-calculate column widths
    const colWidths = headers.map((h, colIdx) => {
      let maxLen = String(h || '').length;
      rows.forEach(r => {
        const val = r[colIdx];
        if (val !== undefined && val !== null) {
          const len = String(val).length;
          if (len > maxLen) maxLen = len;
        }
      });
      return { wch: Math.min(Math.max(maxLen + 3, 12), 45) };
    });
    ws['!cols'] = colWidths;

    XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));

    const finalFileName = filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`;
    XLSX.writeFile(wb, finalFileName);
    return true;
  } catch (err) {
    console.error('Error generating Excel report:', err);
    throw err;
  }
}

/**
 * Standardized Export Helpers for Academy Modules
 */

export function exportStudentsToExcel(students = [], campus = 'All Campuses', periodLabel = '') {
  const headers = [
    'Roll Number',
    'Student Name',
    'Standard',
    'Academic Batch',
    'Campus Branch',
    'Parent Mobile',
    'Admission Date',
    'Total Fees (₹)',
    'Fees Paid (₹)',
    'Balance Dues (₹)',
    'Admission Approval Status'
  ];

  const rows = students.map(s => [
    s.rollNumber || s.roll_number || s.student_id || 'N/A',
    s.name || s.full_name || 'N/A',
    s.standard || 'General',
    s.academic_batch || s.batch || 'Regular',
    s.branch || campus,
    s.parentMobile || s.parent_mobile || s.contact_number || 'N/A',
    s.admission_date ? new Date(s.admission_date).toLocaleDateString('en-GB') : 'N/A',
    Number(s.totalFees || s.total_fees || 0),
    Number(s.amountPaid || s.paid_fees || 0),
    Number(s.pendingFees || s.balance_due || Math.max(0, (s.totalFees || s.total_fees || 0) - (s.amountPaid || s.paid_fees || 0))),
    s.admission_approval_status || (s.admission_confirmation_status === 'CONFIRMED' ? 'Approved' : 'Pending Super Admin')
  ]);

  const totalFee = rows.reduce((acc, r) => acc + (Number(r[7]) || 0), 0);
  const totalPaid = rows.reduce((acc, r) => acc + (Number(r[8]) || 0), 0);
  const totalDues = rows.reduce((acc, r) => acc + (Number(r[9]) || 0), 0);

  const summary = [
    ['TOTAL STUDENTS:', rows.length, '', '', '', '', 'SUMMARY TOTALS:', totalFee, totalPaid, totalDues, '']
  ];

  const safePeriod = periodLabel ? `_${periodLabel.replace(/[^a-zA-Z0-9]+/g, '_')}` : '';
  return exportToExcel({
    filename: `Shubham_Classes_Kolhapur_Students${safePeriod}_${new Date().toISOString().slice(0, 10)}`,
    sheetName: 'Students Directory',
    title: 'SHUBHAM CLASSES - KOLHAPUR',
    subtitle: periodLabel ? `STUDENT ROSTER & FEE LEDGER AUDIT (${periodLabel.toUpperCase()})` : 'STUDENT ROSTER & FEE LEDGER AUDIT',
    campus: periodLabel ? `${campus} | Period: ${periodLabel}` : campus,
    headers,
    rows,
    summaryRows: summary
  });
}

export function exportFeesToExcel(payments = [], campus = 'All Campuses', periodLabel = '') {
  const headers = [
    'Receipt / Txn ID',
    'Student Name',
    'Roll Number',
    'Campus Branch',
    'Receiving Firm',
    'Amount Paid (₹)',
    'Payment Mode',
    'Cash Paid By',
    'Cash Received By',
    'Payment Date',
    'Fee Head / Category',
    'Academic Year',
    'Balance Remaining (₹)'
  ];

  const rows = payments.map(p => [
    p.receiptNo || p.receipt_number || p.transactionId || p.transaction_reference || p.id || 'TXN',
    p.studentName || p.student_name || 'Student',
    p.rollNumber || p.roll_number || 'N/A',
    p.branch || campus,
    p.firmName || p.firm_name || p.center_type || p.institution_name || 'Unassigned Firm',
    Number(p.amountPaid || p.amount || p.amount_paid || 0),
    p.paymentMode || p.payment_method || 'Cash / Counter',
    p.cashPaidBy || p.cash_paid_by || '',
    p.cashReceivedBy || p.cash_received_by || p.collectedBy || p.collected_by || '',
    p.paymentDate || p.payment_date || p.date || new Date().toISOString().slice(0, 10),
    p.feeHead || p.fee_category || p.remarks || 'Tuition & Coaching Fee',
    p.academicYear || p.academic_year || '2026-2027',
    Number(p.pendingAmount || p.pending_fees || 0)
  ]);

  const totalCollected = rows.reduce((acc, r) => acc + (Number(r[5]) || 0), 0);
  const summary = [
    ['TOTAL RECEIPTS:', rows.length, '', '', 'TOTAL COLLECTED:', totalCollected, '', '', '', '', '', '', '']
  ];

  // Build Firm-wise Summary sheet inside the workbook
  const firmMap = {};
  rows.forEach(r => {
    const firm = r[4] || 'Unassigned Firm';
    const branch = r[3] || '';
    const amt = Number(r[5]) || 0;
    const isCash = String(r[6] || '').toLowerCase().includes('cash');
    if (!firmMap[firm]) firmMap[firm] = { firm, branch, count: 0, cash: 0, online: 0, total: 0 };
    firmMap[firm].count += 1;
    firmMap[firm].total += amt;
    if (isCash) firmMap[firm].cash += amt;
    else firmMap[firm].online += amt;
  });

  const safePeriod = periodLabel ? `_${periodLabel.replace(/[^a-zA-Z0-9]+/g, '_')}` : '';
  const wb = XLSX.utils.book_new();
  const firmHeaders = ['Receiving Firm', 'Branch', 'Receipts Count', 'Cash Collected (₹)', 'Online Collected (₹)', 'Total Collected (₹)'];
  const firmRows = Object.values(firmMap).map(f => [f.firm, f.branch, f.count, f.cash, f.online, f.total]);
  const wsFirm = XLSX.utils.aoa_to_sheet([
    ['SHUBHAM ACADEMY GROUP — FIRM-WISE FEE COLLECTION SUMMARY'],
    [periodLabel ? `Period: ${periodLabel} | Campus: ${campus}` : `Campus: ${campus}`],
    [],
    firmHeaders,
    ...firmRows,
    [],
    ['ALL FIRMS TOTAL', '', rows.length, firmRows.reduce((s, r) => s + r[3], 0), firmRows.reduce((s, r) => s + r[4], 0), totalCollected]
  ]);
  wsFirm['!cols'] = [{ wch: 36 }, { wch: 18 }, { wch: 16 }, { wch: 20 }, { wch: 20 }, { wch: 22 }];
  XLSX.utils.book_append_sheet(wb, wsFirm, 'Firm-wise Summary');

  const wsLedger = XLSX.utils.aoa_to_sheet([
    ['SHUBHAM ACADEMY GROUP — KOLHAPUR'],
    [periodLabel ? `FEE COLLECTIONS & AUDIT REGISTER (${periodLabel.toUpperCase()})` : 'FEE COLLECTIONS & AUDIT REGISTER'],
    [`Generated: ${new Date().toLocaleString('en-GB')} | Campus: ${campus}`],
    [],
    headers,
    ...rows,
    [],
    ...summary
  ]);
  wsLedger['!cols'] = headers.map((h, colIdx) => {
    let maxLen = String(h || '').length;
    rows.forEach(r => {
      if (r[colIdx] != null) maxLen = Math.max(maxLen, String(r[colIdx]).length);
    });
    return { wch: Math.min(Math.max(maxLen + 3, 12), 42) };
  });
  XLSX.utils.book_append_sheet(wb, wsLedger, 'Fee Collections');

  XLSX.writeFile(wb, `Shubham_Classes_Kolhapur_Fees_Collection${safePeriod}_${new Date().toISOString().slice(0, 10)}.xlsx`);
  return true;
}

export function exportSalariesToExcel(salaries = [], campus = 'All Campuses', periodLabel = '') {
  const headers = [
    'Faculty / Staff Name',
    'Subject',
    'Campus Branch',
    'Paying Firm (From Which Firm)',
    'Salary Month',
    'Working Hours',
    'Hourly Rate (₹)',
    'Calculated Salary (₹)',
    'Recovery / Deduction (₹)',
    'Net Payable (₹)',
    'Amount Disbursed (₹)',
    'Pending Balance (₹)',
    'Payment Mode',
    'Cash Paid By',
    'Cash Received By',
    'Transaction Ref',
    'Status'
  ];

  const rows = salaries.map(s => {
    const hrs = Number(s.workingHours ?? s.working_hours ?? 0);
    const rate = Number(s.hourlyRate ?? s.hourly_rate ?? 500) || 500;
    const calcSal = Number(s.calculatedSalary ?? Math.round(hrs * rate));
    const rec = Number(s.recovery ?? s.deductions ?? 0);
    const net = Number(s.netPayable ?? s.net_payable ?? Math.max(0, calcSal - rec));
    const paid = Number(s.amountPaid ?? s.amount_paid ?? s.amount ?? 0);
    const pend = s.amountPending != null
      ? Number(s.amountPending)
      : (s.status === 'Disbursed' || s.status === 'Fully Paid' ? 0 : Math.max(0, net - paid));

    return [
      s.teacherName || s.teacher_name || 'Faculty',
      s.subject || 'General',
      s.branch || campus,
      s.firmName || s.firm_name || s.accountType || s.account_type || 'Unassigned Firm',
      s.month || s.month_name || 'Current Month',
      hrs,
      rate,
      calcSal,
      rec,
      net,
      paid,
      pend,
      s.paymentMode || s.payment_mode || 'Online',
      s.cashPaidBy || s.cash_paid_by || '',
      s.cashReceivedBy || s.cash_received_by || '',
      s.transactionRef || s.transaction_ref || '--',
      s.status || 'Processing'
    ];
  });

  const totalNet = rows.reduce((acc, r) => acc + (Number(r[9]) || 0), 0);
  const totalPaid = rows.reduce((acc, r) => acc + (Number(r[10]) || 0), 0);
  const totalPending = rows.reduce((acc, r) => acc + (Number(r[11]) || 0), 0);
  const summary = [
    ['TOTAL RECORDS:', rows.length, '', '', '', '', '', '', 'TOTALS:', totalNet, totalPaid, totalPending, '', '', '', '', '']
  ];

  const firmMap = {};
  rows.forEach(r => {
    const firm = r[3] || 'Unassigned Firm';
    const branch = r[2] || '';
    const paidAmt = Number(r[10]) || 0;
    const isCash = String(r[12] || '').toLowerCase().includes('cash');
    if (!firmMap[firm]) firmMap[firm] = { firm, branch, count: 0, cash: 0, online: 0, total: 0 };
    firmMap[firm].count += 1;
    firmMap[firm].total += paidAmt;
    if (isCash) firmMap[firm].cash += paidAmt;
    else firmMap[firm].online += paidAmt;
  });

  const safePeriod = periodLabel ? `_${periodLabel.replace(/[^a-zA-Z0-9]+/g, '_')}` : '';
  const wb = XLSX.utils.book_new();
  const firmHeaders = ['Paying Firm (From Which Firm)', 'Branch', 'Records', 'Cash Disbursed (₹)', 'Online Disbursed (₹)', 'Total Salary Disbursed (₹)'];
  const firmRows = Object.values(firmMap).map(f => [f.firm, f.branch, f.count, f.cash, f.online, f.total]);
  const wsFirm = XLSX.utils.aoa_to_sheet([
    ['SHUBHAM ACADEMY GROUP — FIRM-WISE SALARY DISBURSEMENT SUMMARY'],
    [periodLabel ? `Period: ${periodLabel} | Campus: ${campus}` : `Campus: ${campus}`],
    [],
    firmHeaders,
    ...firmRows,
    [],
    ['ALL FIRMS TOTAL', '', rows.length, firmRows.reduce((s, r) => s + r[3], 0), firmRows.reduce((s, r) => s + r[4], 0), totalPaid]
  ]);
  wsFirm['!cols'] = [{ wch: 36 }, { wch: 18 }, { wch: 12 }, { wch: 20 }, { wch: 20 }, { wch: 26 }];
  XLSX.utils.book_append_sheet(wb, wsFirm, 'Firm-wise Summary');

  const wsPayroll = XLSX.utils.aoa_to_sheet([
    ['SHUBHAM ACADEMY GROUP — KOLHAPUR'],
    [periodLabel ? `FACULTY SALARY & DISBURSEMENT AUDIT (${periodLabel.toUpperCase()})` : 'FACULTY SALARY & DISBURSEMENT AUDIT'],
    [`Generated: ${new Date().toLocaleString('en-GB')} | Campus: ${campus}`],
    [],
    headers,
    ...rows,
    [],
    ...summary
  ]);
  wsPayroll['!cols'] = headers.map((h, colIdx) => {
    let maxLen = String(h || '').length;
    rows.forEach(r => {
      if (r[colIdx] != null) maxLen = Math.max(maxLen, String(r[colIdx]).length);
    });
    return { wch: Math.min(Math.max(maxLen + 3, 12), 42) };
  });
  XLSX.utils.book_append_sheet(wb, wsPayroll, 'Faculty Payroll');

  XLSX.writeFile(wb, `Shubham_Classes_Kolhapur_Faculty_Payroll${safePeriod}_${new Date().toISOString().slice(0, 10)}.xlsx`);
  return true;
}

export function exportDiscountsToExcel(discounts = [], campus = 'All Campuses', periodLabel = '') {
  const headers = [
    'Roll Number',
    'Student Name',
    'Standard',
    'Campus Branch',
    'Original Fees (₹)',
    'Concession Amount (₹)',
    'Concession %',
    'Net Fees (₹)',
    'Reason / Justification',
    'Approval Status',
    'Approved By',
    'Approval Date'
  ];

  const rows = discounts.map(d => {
    const orig = Number(d.originalFees || d.totalFees || 0);
    const disc = Number(d.discountAmount || d.discountRequestedAmount || 0);
    const pct = orig > 0 ? ((disc / orig) * 100).toFixed(1) + '%' : '0%';
    return [
      d.rollNumber || d.roll_number || 'N/A',
      d.name || d.student_name || 'Student',
      d.standard || 'General',
      d.branch || campus,
      orig,
      disc,
      pct,
      Math.max(0, orig - disc),
      d.discountReason || 'Fee Concession',
      d.discountStatus || 'PENDING',
      d.discountApprovedBy || d.discountOfferedBy || 'Pending',
      d.discountApprovedAt ? new Date(d.discountApprovedAt).toLocaleDateString('en-GB') : 'N/A'
    ];
  });

  const totalConcession = rows.reduce((acc, r) => acc + (Number(r[5]) || 0), 0);
  const summary = [
    ['TOTAL CONCESSIONS LISTED:', rows.length, '', '', 'TOTAL CONCESSION VALUE:', totalConcession, '', '', '', '', '', '']
  ];

  const safePeriod = periodLabel ? `_${periodLabel.replace(/[^a-zA-Z0-9]+/g, '_')}` : '';
  return exportToExcel({
    filename: `Shubham_Classes_Kolhapur_Fee_Concessions${safePeriod}_${new Date().toISOString().slice(0, 10)}`,
    sheetName: 'Fee Concessions',
    title: 'SHUBHAM CLASSES - KOLHAPUR',
    subtitle: periodLabel ? `STUDENT FEE CONCESSIONS & APPROVALS AUDIT (${periodLabel.toUpperCase()})` : 'STUDENT FEE CONCESSIONS & APPROVALS AUDIT',
    campus: periodLabel ? `${campus} | Period: ${periodLabel}` : campus,
    headers,
    rows,
    summaryRows: summary
  });
}

export function exportBooksFeesToExcel(payments = [], campus = 'All Campuses', periodLabel = '') {
  const headers = [
    'Student Name',
    'Admission / Roll No.',
    'Branch',
    'Standard',
    'Batch',
    'Academic Year',
    'Vendor Name',
    'Books Fee Amount (₹)',
    'Amount Paid (₹)',
    'Pending Amount (₹)',
    'Payment Date',
    'Payment Mode',
    'Receipt Number',
    'Payment Status'
  ];

  const rows = payments.map(p => [
    p.studentName || p.student_name || 'Student',
    p.rollNumber || p.roll_number || 'N/A',
    p.branch || campus,
    p.standard || 'N/A',
    p.batch || 'Regular',
    p.academicYear || p.academic_year || '2025-2026',
    p.vendorName || p.vendor_name || 'Abhishek Traders',
    Number(p.booksFeeTotal ?? p.books_fee_total ?? p.totalFees ?? 0),
    Number(p.amountPaid ?? p.amount_paid ?? 0),
    Number(p.pendingAmount ?? p.pending_amount ?? 0),
    p.paymentDate || (p.payment_date ? String(p.payment_date).split('T')[0] : 'N/A'),
    p.paymentMode || p.payment_method || 'Cash',
    p.receiptNo || p.receipt_number || 'N/A',
    p.status || p.payment_status || 'Paid'
  ]);

  const totalPaid = rows.reduce((acc, r) => acc + (Number(r[8]) || 0), 0);

  // Deduplicate student-level Books Fee total and latest pending balance so partial payments don't double count
  const studentTotalsMap = new Map();
  payments.forEach(p => {
    const key = p.studentId || p.student_id || p.rollNumber || p.roll_number;
    if (!key) return;
    const feeTotal = Number(p.booksFeeTotal ?? p.books_fee_total ?? p.totalFees ?? 0);
    const pending = Number(p.pendingAmount ?? p.pending_amount ?? 0);
    if (!studentTotalsMap.has(key)) {
      studentTotalsMap.set(key, { feeTotal, pending });
    } else {
      const existing = studentTotalsMap.get(key);
      studentTotalsMap.set(key, {
        feeTotal: Math.max(existing.feeTotal, feeTotal),
        pending: Math.min(existing.pending, pending)
      });
    }
  });
  let totalBooksFee = 0;
  let totalPending = 0;
  studentTotalsMap.forEach(v => {
    totalBooksFee += v.feeTotal;
    totalPending += v.pending;
  });

  const summary = [
    [
      'TOTAL BOOKS FEE RECEIPTS:',
      rows.length,
      '',
      '',
      '',
      '',
      'ABHISHEK TRADERS TOTALS:',
      totalBooksFee,
      totalPaid,
      totalPending,
      '',
      '',
      '',
      ''
    ]
  ];

  const safePeriod = periodLabel ? `_${periodLabel.replace(/[^a-zA-Z0-9]+/g, '_')}` : '';
  return exportToExcel({
    filename: `Shubham_Academy_Books_Fee_Abhishek_Traders${safePeriod}_${new Date().toISOString().slice(0, 10)}`,
    sheetName: 'Books Fee Collection',
    title: 'SHUBHAM ACADEMY - KOLHAPUR',
    subtitle: periodLabel ? `BOOKS FEE COLLECTION REPORT — VENDOR: ABHISHEK TRADERS (${periodLabel.toUpperCase()})` : 'BOOKS FEE COLLECTION REPORT (VENDOR: ABHISHEK TRADERS)',
    campus: periodLabel ? `${campus} | Period: ${periodLabel}` : campus,
    headers,
    rows,
    summaryRows: summary
  });
}

export function exportStudentTestsToExcel(records = [], campus = 'All Campuses', periodLabel = '') {
  const headers = [
    'Student Name',
    'Admission / Roll No.',
    'Branch',
    'Standard',
    'Batch',
    'Test Name',
    'Subject',
    'Test Date',
    'Maximum Marks',
    'Obtained Marks',
    'Percentage (%)',
    'Result / Status'
  ];

  const rows = records.map(r => {
    const maxM = r.maxMarks ?? r.max_marks ?? 100;
    const hasMarks = r.obtainedMarks !== undefined && r.obtainedMarks !== null && r.obtainedMarks !== '';
    const obtM = hasMarks ? Number(r.obtainedMarks) : 'N/A';
    const pctVal = hasMarks && Number(maxM) > 0
      ? Number(r.percentage ?? ((Number(obtM) / Number(maxM)) * 100).toFixed(1))
      : 'N/A';
    const resultStatus = hasMarks
      ? (r.resultStatus || r.grade || (Number(pctVal) >= 35 ? 'Pass' : 'Fail'))
      : (r.status || 'Absent / Pending');

    return [
      r.studentName || r.student_name || 'Student',
      r.rollNumber || r.roll_number || 'N/A',
      r.branch || campus,
      r.standard || 'N/A',
      r.batch || 'N/A',
      r.examName || r.examTitle || r.exam_name || 'Test',
      r.subject || 'N/A',
      r.date || r.exam_date || 'N/A',
      Number(maxM) || 0,
      obtM,
      pctVal !== 'N/A' ? `${pctVal}%` : 'N/A',
      resultStatus
    ];
  });

  const validScores = records.filter(r => r.obtainedMarks !== undefined && r.obtainedMarks !== null && r.obtainedMarks !== '');
  const totalMax = validScores.reduce((acc, r) => acc + (Number(r.maxMarks ?? r.max_marks ?? 0)), 0);
  const totalObtained = validScores.reduce((acc, r) => acc + (Number(r.obtainedMarks ?? 0)), 0);
  const overallPct = totalMax > 0 ? ((totalObtained / totalMax) * 100).toFixed(1) + '%' : 'N/A';

  const summary = [
    [
      'TOTAL TEST RECORDS:',
      rows.length,
      '',
      '',
      '',
      '',
      '',
      'TOTAL MARKS:',
      totalMax,
      totalObtained,
      overallPct,
      ''
    ]
  ];

  const safePeriod = periodLabel ? `_${periodLabel.replace(/[^a-zA-Z0-9]+/g, '_')}` : '';
  return exportToExcel({
    filename: `Shubham_Academy_Student_Test_Report${safePeriod}_${new Date().toISOString().slice(0, 10)}`,
    sheetName: 'Student Test Results',
    title: 'SHUBHAM ACADEMY - KOLHAPUR',
    subtitle: periodLabel ? `STUDENT TEST RECORDS & EXAMINATION RESULTS (${periodLabel.toUpperCase()})` : 'STUDENT TEST RECORDS & EXAMINATION RESULTS REPORT',
    campus: periodLabel ? `${campus} | Period: ${periodLabel}` : campus,
    headers,
    rows,
    summaryRows: summary
  });
}
