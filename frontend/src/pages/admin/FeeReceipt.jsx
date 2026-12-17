import React, { useEffect, useState, useMemo } from 'react';
import { useSearchParams, useNavigate, useLocation } from 'react-router-dom';
import feeService from '../../services/feeService';
import studentService from '../../services/studentService';
import Button from '../../components/common/Button';
import { Printer, ArrowLeft, CheckCircle2, Download, BookOpen, Layers, CalendarClock } from 'lucide-react';

// Format currency amounts safely without ever rendering "NaN"
const formatCurrency = (val, fallback = 0) => {
  if (val === null || val === undefined || val === '') {
    return Number(fallback || 0).toLocaleString('en-IN');
  }
  if (typeof val === 'number') {
    return isNaN(val) ? Number(fallback || 0).toLocaleString('en-IN') : val.toLocaleString('en-IN');
  }
  if (typeof val === 'string') {
    const cleaned = val.replace(/[^0-9.-]/g, '');
    const num = parseFloat(cleaned);
    return isNaN(num) ? Number(fallback || 0).toLocaleString('en-IN') : num.toLocaleString('en-IN');
  }
  const num = Number(val);
  return isNaN(num) ? Number(fallback || 0).toLocaleString('en-IN') : num.toLocaleString('en-IN');
};

// Extract safe numeric values, defaulting gracefully
const getNumericValue = (val, fallback = 0) => {
  if (val === null || val === undefined || val === '') return fallback;
  if (typeof val === 'number') {
    return isNaN(val) ? fallback : val;
  }
  if (typeof val === 'string') {
    const cleaned = val.replace(/[^0-9.-]/g, '');
    const num = parseFloat(cleaned);
    return isNaN(num) ? fallback : num;
  }
  const num = Number(val);
  return isNaN(num) ? fallback : num;
};

export default function FeeReceipt() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();

  const receiptNo = searchParams.get('receiptNo') || '';
  const receiptTypeParam = searchParams.get('type') || '';
  const stateReceipt = location.state?.receipt;

  const [receipt, setReceipt] = useState(stateReceipt || null);
  const [loading, setLoading] = useState(!stateReceipt);
  const [studentFeeLedger, setStudentFeeLedger] = useState({
    loading: false,
    installments: [],
    feeDetails: null,
    booksDetails: null,
    studentProfile: null
  });

  useEffect(() => {
    let isMounted = true;
    const fetchRec = async () => {
      // If we already have a matching receipt from route state, use it immediately
      if (stateReceipt && (stateReceipt.receiptNo === receiptNo || !receiptNo)) {
        setReceipt(stateReceipt);
        setLoading(false);
        return;
      }

      if (!receiptNo) {
        setLoading(false);
        return;
      }

      setLoading(true);
      try {
        const isBooksQuery = receiptTypeParam === 'books' || receiptNo.toUpperCase().startsWith('BK-REC');
        const data = isBooksQuery
          ? await feeService.getBooksReceipt(receiptNo)
          : await feeService.getReceipt(receiptNo);
        if (isMounted) {
          setReceipt(data);
        }
      } catch (err) {
        console.error('Failed to load receipt:', err);
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    };

    fetchRec();
    return () => {
      isMounted = false;
    };
  }, [receiptNo, receiptTypeParam, stateReceipt]);

  // Fetch complete student fee breakdown: all installments (1st, 2nd...), Books fee (Abhishek Traders), and upcoming due
  useEffect(() => {
    const stuId = receipt?.studentId || receipt?.student_id;
    if (!stuId) return;
    let active = true;

    const loadStudentLedger = async () => {
      setStudentFeeLedger((prev) => ({ ...prev, loading: true }));
      try {
        const [paymentsRes, detailsRes, booksRes, studentRes] = await Promise.all([
          feeService.getAll({ student_id: stuId, branch: receipt?.branch || 'ALL' }).catch(() => []),
          feeService.getFeeDetails(stuId).catch(() => null),
          feeService.getStudentBooksFeeDetails(stuId).catch(() => null),
          studentService.getById(stuId).catch(() => null)
        ]);
        if (!active) return;

        const stuPayments = (Array.isArray(paymentsRes) ? paymentsRes : [])
          .filter((p) => String(p.studentId) === String(stuId) && Number(p.amountPaid || 0) > 0)
          .sort((a, b) => {
            const da = new Date(a.paymentDate || 0).getTime();
            const db = new Date(b.paymentDate || 0).getTime();
            if (da !== db) return da - db;
            return String(a.id || a.receiptNo || '').localeCompare(String(b.id || b.receiptNo || ''));
          });

        setStudentFeeLedger({
          loading: false,
          installments: stuPayments,
          feeDetails: detailsRes,
          booksDetails: booksRes,
          studentProfile: studentRes
        });
      } catch (err) {
        if (active) {
          setStudentFeeLedger((prev) => ({ ...prev, loading: false }));
        }
      }
    };

    loadStudentLedger();
    return () => {
      active = false;
    };
  }, [receipt?.studentId, receipt?.student_id, receipt?.branch, receipt?.receiptNo]);

  const handlePrint = () => {
    window.print();
  };

  const handleDownloadReceipt = () => {
    const el = document.getElementById('printable-receipt');
    if (!el) {
      window.print();
      return;
    }
    const htmlContent = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Receipt ${rData.receiptNo || receiptNo}</title><link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/css/bootstrap.min.css"></head><body class="p-4">${el.outerHTML}</body></html>`;
    const blob = new Blob([htmlContent], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(rData.receiptNo || receiptNo || 'Receipt').replace(/[^a-zA-Z0-9_-]/g, '_')}.html`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  if (loading && !receipt) {
    return <div className="p-5 text-center text-sa-muted">Loading official fee receipt...</div>;
  }

  if (!loading && !receipt) {
    return (
      <div className="p-5 text-center d-flex flex-column align-items-center gap-3">
        <div className="text-danger fw-bold fs-5">Receipt Not Found</div>
        <p className="text-muted small">
          No official receipt could be located matching identifier "{receiptNo || 'N/A'}".
        </p>
        <Button variant="outline" onClick={() => navigate('/admin/fees/receipts')}>
          Return to Fee Receipts Archive
        </Button>
      </div>
    );
  }

  // Safe field extractions
  const rData = receipt || {};
  const isBooksFee =
    rData.feeType === 'BOOKS_FEE' ||
    receiptTypeParam === 'books' ||
    (rData.receiptNo || receiptNo || '').toUpperCase().startsWith('BK-REC');
  const studentName = rData.studentName || rData.student_name || 'Student';
  const rollNumber = rData.rollNumber || rData.roll_number || 'N/A';
  const branchName = rData.branch || 'Tarabai Park';
  const batchName = rData.batch || '';
  const standard = rData.standard || rData.batch || 'Higher Secondary Coaching';
  const paymentMode = rData.paymentMode || rData.payment_method || 'Online / Cash Counter';
  const transactionId = rData.transactionId || rData.transaction_reference || 'N/A';
  const paymentDate = rData.paymentDate || (rData.payment_date ? rData.payment_date.split('T')[0] : new Date().toISOString().split('T')[0]);
  const receiptGeneratedAt = rData.receiptGeneratedAt || paymentDate;
  const vendorName = rData.vendorName || 'Abhishek Traders';
  const collectedBy = rData.collectedBy || rData.collected_by || 'Academy Admin';
  const cashPaidBy = rData.cashPaidBy || rData.cash_paid_by || '';
  const cashReceivedBy = rData.cashReceivedBy || rData.cash_received_by || '';
  const feeHead = isBooksFee
    ? (rData.feeDescription || 'Books Fee – Abhishek Traders')
    : (rData.feeHead || rData.remarks || 'Tuition & Academic Facilities Fee');

  // Safe numerical calculations ensuring NO "NaN" ever appears in table
  const amountPaidNum = getNumericValue(rData.amountPaid ?? rData.amount_paid, 0);
  const ledgerDetails = studentFeeLedger.feeDetails;
  const studentProf = studentFeeLedger.studentProfile;
  const booksDet = studentFeeLedger.booksDetails;

  const totalFeesNum = getNumericValue(
    ledgerDetails?.total_fees ?? rData.totalFees ?? rData.total_fees,
    0
  );
  const discountStatusVal = ledgerDetails?.discount_status || rData.discountStatus || 'NONE';
  const discountApprovedByVal = ledgerDetails?.discount_approved_by || rData.discountApprovedBy || 'Superadmin';
  const discountReasonVal = ledgerDetails?.discount_reason || rData.discountReason || 'Approved Concession';
  const discountAmountNum = getNumericValue(
    ledgerDetails?.discount_amount ?? rData.discountAmount ?? rData.discount_amount,
    0
  );
  const originalFeesNum = getNumericValue(
    ledgerDetails?.original_fees ?? rData.originalFees ?? rData.original_fees,
    (totalFeesNum + discountAmountNum) || totalFeesNum
  );

  // Installment history calculations (1st installment, subsequent installments, cumulative paid, upcoming balance)
  const paidInstallments = useMemo(() => {
    const list = studentFeeLedger.installments || [];
    if (list.length > 0) return list;
    if (!isBooksFee && amountPaidNum > 0) {
      return [
        {
          id: rData.id || 'current',
          receiptNo: rData.receiptNo || receiptNo,
          paymentDate,
          paymentMode,
          feeHead,
          amountPaid: amountPaidNum
        }
      ];
    }
    return [];
  }, [studentFeeLedger.installments, isBooksFee, amountPaidNum, rData.id, rData.receiptNo, receiptNo, paymentDate, paymentMode, feeHead]);

  const cumulativeTuitionPaid = useMemo(() => {
    if (ledgerDetails?.amount_paid != null && !isBooksFee) {
      return getNumericValue(ledgerDetails.amount_paid, 0);
    }
    if (paidInstallments.length > 0) {
      return paidInstallments.reduce((sum, item) => sum + getNumericValue(item.amountPaid, 0), 0);
    }
    return getNumericValue(rData.cumulativePaid, amountPaidNum);
  }, [ledgerDetails?.amount_paid, isBooksFee, paidInstallments, rData.cumulativePaid, amountPaidNum]);

  const totalReceivedDisplay = isBooksFee
    ? getNumericValue(booksDet?.books_fee_paid ?? rData.cumulativePaid, amountPaidNum)
    : cumulativeTuitionPaid;

  const effectiveTotalForMainTable = isBooksFee
    ? getNumericValue(booksDet?.books_fee_total ?? totalFeesNum, totalFeesNum)
    : totalFeesNum;

  const pendingAmountNum = isBooksFee
    ? getNumericValue(
        booksDet?.books_fee_remaining ?? rData.pendingAmount ?? rData.pending_fees,
        Math.max(0, effectiveTotalForMainTable - totalReceivedDisplay)
      )
    : getNumericValue(
        ledgerDetails?.pending_fees ?? rData.pendingAmount ?? rData.pending_fees,
        Math.max(0, totalFeesNum - cumulativeTuitionPaid)
      );

  const firstInstallment = paidInstallments[0] || null;
  const firstInstallmentAmount = firstInstallment ? getNumericValue(firstInstallment.amountPaid, 0) : 0;
  const otherInstallmentsPaidAmount = Math.max(0, cumulativeTuitionPaid - firstInstallmentAmount);

  // Books Fee (Abhishek Traders) metrics
  const booksTotalNum = getNumericValue(
    booksDet?.books_fee_total ?? studentProf?.booksFeeTotal ?? studentProf?.books_fee_total ?? (isBooksFee ? totalFeesNum : 0),
    0
  );
  const booksPaidNum = getNumericValue(
    booksDet?.books_fee_paid ?? studentProf?.booksFeePaid ?? studentProf?.books_fee_paid ?? (isBooksFee ? totalReceivedDisplay : 0),
    0
  );
  const booksRemainingNum = getNumericValue(
    booksDet?.books_fee_remaining ?? studentProf?.booksFeeRemaining ?? studentProf?.books_fee_remaining,
    Math.max(0, booksTotalNum - booksPaidNum)
  );
  const booksPaymentsList = booksDet?.payments || [];

  // Upcoming Installment metrics (up to 5 installments allowed)
  const MAX_INSTALLMENTS = 5;
  const remainingTuitionDue = isBooksFee
    ? getNumericValue(ledgerDetails?.pending_fees ?? studentProf?.remainingFees, 0)
    : pendingAmountNum;
  const completedInstallmentCount = paidInstallments.length;
  const nextInstallmentNumber = completedInstallmentCount + 1;
  const remainingInstallmentSlots = Math.max(0, MAX_INSTALLMENTS - completedInstallmentCount);
  const combinedGrossTotal = (isBooksFee ? getNumericValue(ledgerDetails?.total_fees ?? studentProf?.totalFees, 0) : totalFeesNum) + booksTotalNum;
  const combinedPaidTotal = cumulativeTuitionPaid + booksPaidNum;
  const combinedUpcomingDue = remainingTuitionDue + booksRemainingNum;

  return (
    <div className="d-flex flex-column gap-4 align-items-center">
      <div className="w-100 d-flex align-items-center justify-content-between print-hidden" style={{ maxWidth: '720px' }}>
        <button
          type="button"
          className="btn btn-link p-0 d-inline-flex align-items-center gap-1 small text-sa-muted text-decoration-none"
          onClick={() => navigate('/admin/fees/collect')}
        >
          <ArrowLeft size={16} /> Back to Fee Collection
        </button>

        <div className="d-flex align-items-center gap-2">
          <Button variant="outline" icon={Download} onClick={handleDownloadReceipt}>
            Download Receipt
          </Button>
          <Button variant="primary" icon={Printer} onClick={handlePrint}>
            Print Official Receipt
          </Button>
        </div>
      </div>

      {/* Printable Receipt Paper Container */}
      <div
        className="sa-card p-5 bg-white border shadow-sm w-100"
        style={{ maxWidth: '720px', color: '#111' }}
        id="printable-receipt"
      >
        {/* Receipt Header */}
        <div className="d-flex align-items-center justify-content-between pb-4 border-bottom">
          <div className="d-flex align-items-center gap-3">
            <img
              src="/assets/shubham-logo.png"
              alt="Shubham Academy"
              style={{ maxHeight: '65px', width: 'auto', objectFit: 'contain' }}
              onError={(e) => {
                e.target.style.display = 'none';
              }}
            />
            <div>
              <h5 className="brand-font fw-extrabold m-0 text-sa-primary" style={{ letterSpacing: '0.02em' }}>
                SHUBHAM ACADEMY
              </h5>
              <span className="small text-muted d-block">Kolhapur Campuses (Mangalvar Peth &amp; Tarabai Park) • The Path to Success</span>
              <span className="text-xs text-muted" style={{ fontSize: '0.72rem' }}>
                Affiliation No: SA-EDU-2026 • GSTIN: 27AABCS1429M1ZQ
              </span>
            </div>
          </div>
          <div className="text-end">
            {isBooksFee && (
              <div className="mb-1">
                <span className="badge bg-warning text-dark border border-warning fw-bold px-2.5 py-1 d-inline-flex align-items-center gap-1" style={{ fontSize: '0.74rem' }}>
                  <BookOpen size={12} /> BOOKS FEE RECEIPT
                </span>
              </div>
            )}
            <span className="badge bg-light text-dark border fw-bold px-3 py-2 fs-6">
              {rData.receiptNo || receiptNo}
            </span>
            <span className="small text-muted d-block mt-1">Payment Date: {paymentDate}</span>
            <span className="small text-muted d-block" style={{ fontSize: '0.75rem' }}>Generated: {receiptGeneratedAt}</span>
          </div>
        </div>

        {/* Student Particulars */}
        <div className="row g-3 py-4 border-bottom small">
          <div className="col-6">
            <span className="text-muted d-block">Student Name:</span>
            <strong className="fs-6">{studentName}</strong>
          </div>
          <div className="col-6 text-end">
            <span className="text-muted d-block">Admission / Roll Number:</span>
            <strong className="fs-6 text-sa-primary">{rollNumber}</strong>
          </div>
          <div className="col-6">
            <span className="text-muted d-block">Branch{!isBooksFee && rData.firmName ? ' & Receiving Firm' : ''}:</span>
            <strong>{branchName}</strong>
            {!isBooksFee && rData.firmName && (
              <span className="d-block small text-sa-primary fw-semibold">{rData.firmName}</span>
            )}
          </div>
          <div className="col-6 text-end">
            <span className="text-muted d-block">Standard &amp; Batch:</span>
            <span>{standard}{batchName && batchName !== standard ? ` • ${batchName}` : ''}</span>
          </div>
          <div className="col-6">
            <span className="text-muted d-block">Payment Mode:</span>
            <span>{paymentMode}</span>
          </div>
          <div className="col-6 text-end">
            <span className="text-muted d-block">Transaction / Reference No.:</span>
            <span className="font-monospace">{transactionId}</span>
          </div>
          {String(paymentMode).toLowerCase().includes('cash') && (cashPaidBy || cashReceivedBy) && (
            <div className="col-12">
              <div className="p-2.5 rounded-2 border d-flex flex-wrap justify-content-between gap-2" style={{ backgroundColor: '#FFFBEB', borderColor: '#FDE68A' }}>
                <div>
                  <span className="text-muted small d-block">Cash Paid By (Who Paid):</span>
                  <strong className="text-dark">{cashPaidBy || '--'}</strong>
                </div>
                <div className="text-end">
                  <span className="text-muted small d-block">Cash Received By (To Whom):</span>
                  <strong className="text-dark">{cashReceivedBy || collectedBy}</strong>
                </div>
              </div>
            </div>
          )}
          {isBooksFee && (
            <div className="col-12">
              <div className="p-2.5 rounded-2 border d-flex justify-content-between align-items-center" style={{ backgroundColor: '#FFFBEB', borderColor: '#FDE68A' }}>
                <div>
                  <span className="text-muted small d-block">Books Supplier / Vendor Name:</span>
                  <strong className="text-dark">{vendorName}</strong>
                </div>
                <div className="text-end">
                  <span className="text-muted small d-block">Fee Category:</span>
                  <strong className="text-warning-emphasis">Books Fee – Abhishek Traders</strong>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Particulars Table */}
        <div className="py-4">
          <table className="table table-bordered mb-0">
            <thead className="table-light">
              <tr>
                <th>Description / Fee Head</th>
                <th className="text-end" style={{ width: '160px' }}>Amount (₹)</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>
                  <div className="fw-semibold">
                    Current Receipt Payment — {feeHead}
                  </div>
                  <div className="text-muted" style={{ fontSize: '0.76rem' }}>
                    Receipt #{rData.receiptNo || receiptNo} ({paymentDate})
                  </div>
                </td>
                <td className="text-end fw-bold text-primary">₹ {formatCurrency(amountPaidNum)}</td>
              </tr>
              {!isBooksFee && discountAmountNum > 0 && discountStatusVal === 'APPROVED' && (
                <>
                  <tr>
                    <td className="text-muted">Original Gross Course Fees</td>
                    <td className="text-end text-muted">
                      ₹ {formatCurrency(originalFeesNum)}
                    </td>
                  </tr>
                  <tr className="table-light">
                    <td>
                      <div className="fw-semibold text-success">
                        Approved Discount Concession ({discountReasonVal})
                      </div>
                      <div className="small mt-0.5" style={{ fontSize: '0.80rem' }}>
                        <span className="text-success fw-semibold">
                          ✓ Approved by: <strong>{discountApprovedByVal}</strong>
                        </span>
                      </div>
                    </td>
                    <td className="text-end fw-bold text-success">
                      -₹ {formatCurrency(discountAmountNum)}
                    </td>
                  </tr>
                </>
              )}
              {!isBooksFee && discountAmountNum > 0 && discountStatusVal === 'PENDING' && (
                <tr className="table-warning bg-warning bg-opacity-10">
                  <td colSpan="2" className="small text-warning-emphasis">
                    ⏳ Concession request of ₹{formatCurrency(discountAmountNum)} is pending Superadmin approval. Official standard fee applies until approved.
                  </td>
                </tr>
              )}
              <tr>
                <td className="text-muted fw-bold">
                  {isBooksFee
                    ? 'Total Books Fee (Abhishek Traders)'
                    : (discountStatusVal === 'APPROVED' ? 'Approved Net Course Fees' : 'Total Course Fees')}
                </td>
                <td className="text-end fw-bold fs-6">₹ {formatCurrency(effectiveTotalForMainTable)}</td>
              </tr>
              {!isBooksFee && firstInstallment && (
                <tr>
                  <td>
                    <span className="fw-semibold text-dark">
                      1st Installment Paid (Initial / Admission)
                    </span>
                    <span className="text-muted d-block" style={{ fontSize: '0.75rem' }}>
                      {firstInstallment.receiptNo ? `${firstInstallment.receiptNo} • ` : ''}
                      {firstInstallment.paymentDate || ''} • {firstInstallment.paymentMode || 'Cash/Online'}
                    </span>
                  </td>
                  <td className="text-end fw-semibold text-success">
                    ₹ {formatCurrency(firstInstallmentAmount)}
                  </td>
                </tr>
              )}
              {!isBooksFee && paidInstallments.length > 1 && (
                <tr>
                  <td>
                    <span className="fw-semibold text-dark">
                      Subsequent Installments Paid ({paidInstallments.length - 1} {paidInstallments.length - 1 === 1 ? 'entry' : 'entries'})
                    </span>
                    <span className="text-muted d-block" style={{ fontSize: '0.75rem' }}>
                      {paidInstallments
                        .slice(1)
                        .map((inst, idx) => `Inst ${idx + 2}: ₹${formatCurrency(inst.amountPaid)}`)
                        .join(' + ')}
                    </span>
                  </td>
                  <td className="text-end fw-semibold text-success">
                    ₹ {formatCurrency(otherInstallmentsPaidAmount)}
                  </td>
                </tr>
              )}
              <tr>
                <td className="fw-bold">
                  {isBooksFee ? 'Total Books Amount Received (Paid)' : 'Total Tuition Received to Date (All Installments)'}
                </td>
                <td className="text-end fw-extrabold text-success fs-6">
                  ₹ {formatCurrency(totalReceivedDisplay)}
                </td>
              </tr>
              <tr className={pendingAmountNum <= 0 ? 'bg-success-subtle' : ''}>
                <td className={pendingAmountNum <= 0 ? 'fw-bold text-success d-flex align-items-center gap-1.5' : 'text-dark fw-semibold'}>
                  <span>
                    {isBooksFee
                      ? 'Books Fee Balance Due'
                      : 'Upcoming Installment(s) Balance Due'}
                  </span>
                  {pendingAmountNum <= 0 && (
                    <span className="badge bg-success text-white px-2 py-0.5 rounded-pill fw-bold" style={{ fontSize: '0.72rem' }}>
                      Fees Completed ✓
                    </span>
                  )}
                  {pendingAmountNum > 0 && !isBooksFee && (
                    <span className="text-muted d-block fw-normal" style={{ fontSize: '0.75rem' }}>
                      {remainingInstallmentSlots > 0
                        ? `Payable in Upcoming Installment #${nextInstallmentNumber} (up to ${remainingInstallmentSlots} of ${MAX_INSTALLMENTS} installments remaining)`
                        : `Final balance remaining (5 of 5 installment slots used)`}
                    </span>
                  )}
                </td>
                <td className={`text-end fw-bold ${pendingAmountNum <= 0 ? 'text-success fs-6' : 'text-danger fs-6'}`}>
                  ₹ {pendingAmountNum <= 0 ? '0.00' : formatCurrency(pendingAmountNum)}
                </td>
              </tr>
              {booksTotalNum > 0 && !isBooksFee && (
                <tr className="table-warning bg-warning bg-opacity-10">
                  <td>
                    <div className="fw-semibold text-warning-emphasis">
                      Books Fee – Abhishek Traders (Separate Books Ledger)
                    </div>
                    <div className="text-muted" style={{ fontSize: '0.75rem' }}>
                      Total Books: ₹{formatCurrency(booksTotalNum)} • Paid: ₹{formatCurrency(booksPaidNum)} • Pending: ₹{formatCurrency(booksRemainingNum)}
                    </div>
                  </td>
                  <td className="text-end fw-bold text-warning-emphasis">
                    ₹ {formatCurrency(booksTotalNum)}
                  </td>
                </tr>
              )}
              {booksTotalNum > 0 && !isBooksFee && (
                <tr className="table-light">
                  <td>
                    <div className="fw-bold text-dark">
                      Combined Summary (Net Tuition + Books Fee)
                    </div>
                    <div className="text-muted" style={{ fontSize: '0.75rem' }}>
                      Combined Paid: ₹{formatCurrency(combinedPaidTotal)} • Combined Upcoming Due: ₹{formatCurrency(combinedUpcomingDue)}
                    </div>
                  </td>
                  <td className="text-end fw-bold text-dark">
                    ₹ {formatCurrency(combinedGrossTotal)}
                  </td>
                </tr>
              )}
            </tbody>
          </table>

          {/* Complete Installment Schedule, Books Fee & Upcoming Installments Breakdown */}
          {!isBooksFee && (paidInstallments.length > 0 || booksTotalNum > 0 || remainingTuitionDue > 0) && (
            <div className="mt-4 p-3 rounded-3 border bg-light bg-opacity-50">
              <div className="d-flex align-items-center justify-content-between mb-2 pb-2 border-bottom">
                <div className="d-flex align-items-center gap-2 fw-bold small text-dark">
                  <Layers size={15} className="text-danger" />
                  <span>Complete Fee &amp; Installment Breakdown (Paid, Books &amp; Upcoming)</span>
                </div>
                <span className="badge bg-white text-dark border" style={{ fontSize: '0.70rem' }}>
                  {completedInstallmentCount} of {MAX_INSTALLMENTS} Installments Paid
                </span>
              </div>

              {/* 1. Paid Tuition Installments */}
              {paidInstallments.length > 0 && (
                <div className="mb-3">
                  <div className="text-muted fw-semibold mb-1.5" style={{ fontSize: '0.74rem' }}>
                    Tuition Installments Paid:
                  </div>
                  <div className="table-responsive">
                    <table className="table table-sm table-bordered bg-white mb-0" style={{ fontSize: '0.78rem' }}>
                      <thead className="table-light">
                        <tr>
                          <th>Installment</th>
                          <th>Receipt No.</th>
                          <th>Date</th>
                          <th>Mode / Firm</th>
                          <th className="text-end">Paid (₹)</th>
                        </tr>
                      </thead>
                      <tbody>
                        {paidInstallments.map((inst, idx) => {
                          const isCurrent =
                            (inst.receiptNo && (inst.receiptNo === (rData.receiptNo || receiptNo))) ||
                            (rData.id && inst.id === rData.id);
                          return (
                            <tr key={inst.id || inst.receiptNo || idx} className={isCurrent ? 'table-primary bg-opacity-10' : ''}>
                              <td className="fw-semibold">
                                {idx === 0 ? '1st Installment (Initial)' : `Installment #${idx + 1}`}
                                {isCurrent && (
                                  <span className="badge bg-primary text-white ms-1" style={{ fontSize: '0.62rem' }}>
                                    This Receipt
                                  </span>
                                )}
                              </td>
                              <td className="font-monospace">{inst.receiptNo || '--'}</td>
                              <td>{inst.paymentDate || '--'}</td>
                              <td>
                                <span>{inst.paymentMode || 'Online'}</span>
                                {inst.firmName && (
                                  <span className="text-muted d-block" style={{ fontSize: '0.68rem' }}>
                                    {inst.firmName}
                                  </span>
                                )}
                              </td>
                              <td className="text-end fw-bold text-success">
                                ₹ {formatCurrency(inst.amountPaid)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* 2. Books Fee (Abhishek Traders) & 3. Upcoming Installment Summary */}
              <div className="row g-2">
                <div className="col-12 col-md-6">
                  <div className="p-2.5 rounded-2 border bg-white h-100" style={{ borderColor: '#FDE68A' }}>
                    <div className="d-flex align-items-center justify-content-between mb-1">
                      <span className="fw-bold small text-warning-emphasis d-flex align-items-center gap-1">
                        <BookOpen size={14} /> Books Fee (Abhishek Traders)
                      </span>
                      <span
                        className={`badge ${booksRemainingNum <= 0 && booksTotalNum > 0 ? 'bg-success' : 'bg-warning text-dark'}`}
                        style={{ fontSize: '0.65rem' }}
                      >
                        {booksTotalNum <= 0 ? 'Not Configured' : (booksRemainingNum <= 0 ? 'Paid' : 'Balance Due')}
                      </span>
                    </div>
                    <div className="d-flex justify-content-between small text-muted">
                      <span>Total Books Fee:</span>
                      <strong className="text-dark">₹ {formatCurrency(booksTotalNum)}</strong>
                    </div>
                    <div className="d-flex justify-content-between small text-muted">
                      <span>Books Paid:</span>
                      <strong className="text-success">₹ {formatCurrency(booksPaidNum)}</strong>
                    </div>
                    <div className="d-flex justify-content-between small text-muted border-top pt-1 mt-1">
                      <span>Books Pending:</span>
                      <strong className={booksRemainingNum > 0 ? 'text-danger' : 'text-success'}>
                        ₹ {formatCurrency(booksRemainingNum)}
                      </strong>
                    </div>
                    {booksPaymentsList.length > 0 && (
                      <div className="mt-1.5 pt-1 border-top print-hidden" style={{ fontSize: '0.72rem' }}>
                        {booksPaymentsList.map((bp, i) => (
                          <div key={bp.receiptNo || i} className="d-flex justify-content-between align-items-center">
                            <span className="text-muted font-monospace">{bp.receiptNo}</span>
                            <button
                              type="button"
                              className="btn btn-link btn-sm p-0 text-decoration-none fw-semibold"
                              style={{ fontSize: '0.72rem' }}
                              onClick={() => navigate(`/admin/fees/receipt?receiptNo=${bp.receiptNo}&type=books`, { state: { receipt: bp } })}
                            >
                              View Books Receipt
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                <div className="col-12 col-md-6">
                  <div className="p-2.5 rounded-2 border bg-white h-100">
                    <div className="d-flex align-items-center justify-content-between mb-1">
                      <span className="fw-bold small text-dark d-flex align-items-center gap-1">
                        <CalendarClock size={14} className="text-danger" /> Upcoming Installment Due
                      </span>
                      <span
                        className={`badge ${combinedUpcomingDue <= 0 ? 'bg-success' : 'bg-danger'}`}
                        style={{ fontSize: '0.65rem' }}
                      >
                        {combinedUpcomingDue <= 0 ? 'All Settled' : `${remainingInstallmentSlots} Slots Left`}
                      </span>
                    </div>
                    <div className="d-flex justify-content-between small text-muted">
                      <span>Upcoming Tuition Balance:</span>
                      <strong className={remainingTuitionDue > 0 ? 'text-danger' : 'text-success'}>
                        ₹ {formatCurrency(remainingTuitionDue)}
                      </strong>
                    </div>
                    <div className="d-flex justify-content-between small text-muted">
                      <span>Upcoming Books Balance:</span>
                      <strong className={booksRemainingNum > 0 ? 'text-danger' : 'text-success'}>
                        ₹ {formatCurrency(booksRemainingNum)}
                      </strong>
                    </div>
                    <div className="d-flex justify-content-between small fw-bold border-top pt-1 mt-1">
                      <span className="text-dark">Total Upcoming Due (Tuition + Books):</span>
                      <span className={combinedUpcomingDue > 0 ? 'text-danger' : 'text-success'}>
                        ₹ {formatCurrency(combinedUpcomingDue)}
                      </span>
                    </div>
                    {remainingTuitionDue > 0 && remainingInstallmentSlots > 0 && (
                      <div className="text-muted mt-1" style={{ fontSize: '0.70rem' }}>
                        Next Due: <strong>Installment #{nextInstallmentNumber}</strong> (approx. ₹{formatCurrency(Math.round(remainingTuitionDue / remainingInstallmentSlots))}/inst if split across {remainingInstallmentSlots} remaining installments)
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
          {pendingAmountNum <= 0 && (
            <div className="alert alert-success d-flex align-items-center gap-2 py-2 px-3 mt-3 mb-0 rounded-3 shadow-2xs" style={{ fontSize: '0.84rem' }}>
              <CheckCircle2 size={18} className="text-success flex-shrink-0" />
              <span>
                <strong>100% Course Fees Fully Settled!</strong> Official "Fees Completed" confirmation dispatched to parents (Father & Mother).
              </span>
            </div>
          )}
        </div>

        {/* Footer & Signature */}
        <div className="d-flex align-items-end justify-content-between pt-4 border-top">
          <div>
            <div className="d-flex align-items-center gap-2 text-success small mb-1">
              <CheckCircle2 size={18} />
              <span className="fw-semibold">Electronically Verified Payment</span>
            </div>
            <div className="text-muted small" style={{ fontSize: '0.78rem' }}>
              Received by: <strong className="text-dark">{collectedBy}</strong>
            </div>
            {receipt.collectedByFaculty && (
              <div className="text-muted small" style={{ fontSize: '0.78rem' }}>
                Collected by Faculty: <strong className="text-dark">{receipt.collectedByFaculty}</strong>
              </div>
            )}
            {receipt.verifiedBy && (
              <div className="text-muted small" style={{ fontSize: '0.78rem' }}>
                Verified by Admin: <strong className="text-dark">{receipt.verifiedBy}</strong>
              </div>
            )}
            {(discountAmountNum > 0 || Number(receipt.discountAmount) > 0) && (rData.discountApprovedBy || receipt.discountApprovedBy) && (
              <div className="text-muted small" style={{ fontSize: '0.78rem' }}>
                Discount Concession Approved by:{' '}
                <strong className="text-dark">{rData.discountApprovedBy || receipt.discountApprovedBy}</strong>
              </div>
            )}
          </div>
          <div className="text-center" style={{ minWidth: '160px' }}>
            <div className="border-bottom pb-4 mb-1" />
            <span className="small text-muted d-block">Accounts Officer</span>
            <span className="small text-muted fw-bold">Shubham Academy</span>
          </div>
        </div>
      </div>
    </div>
  );
}
