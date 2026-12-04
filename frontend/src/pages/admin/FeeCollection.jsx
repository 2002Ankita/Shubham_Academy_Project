import React, { useState, useEffect, useMemo, useRef } from 'react';
import FeeForm from '../../components/forms/FeeForm';
import Table from '../../components/common/Table';
import Button from '../../components/common/Button';
import BackButton from '../../components/common/BackButton';
import feeService from '../../services/feeService';
import {
  Printer,
  AlertCircle,
  History,
  Receipt,
  Info,
  Coins,
  ReceiptIndianRupee,
  CreditCard,
  TrendingUp,
  ChevronRight,
  QrCode,
  FileCheck,
  Calendar,
  BookOpen,
  FileSpreadsheet,
  Building2,
  CheckCircle2
} from 'lucide-react';
import { exportBooksFeesToExcel } from '../../utils/excelExporter';
import { useAuth } from '../../hooks/useAuth';
import { getUserBranch } from '../../utils/branchUtils';
import { BRANCH_MANGALWAR, BRANCH_TARABAI } from '../../config/branchBatchConfig';
import { getFirmsForBranch, getFirmByCode } from '../../config/firmConfig';
import { useNavigate } from 'react-router-dom';
import { toast } from 'react-toastify';

export default function FeeCollection() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const activeBranch = getUserBranch(user);
  const isSuperAdmin = (user?.role || '').toLowerCase().replace('-', '_').includes('super_admin');
  const isMangal = Boolean(activeBranch && activeBranch.toLowerCase().includes('mangal'));
  const currentBranch = isMangal ? BRANCH_MANGALWAR : BRANCH_TARABAI;
  const [selectedCampus, setSelectedCampus] = useState(isMangal ? BRANCH_MANGALWAR : BRANCH_TARABAI);
  const [selectedFirmCode, setSelectedFirmCode] = useState('ALL');
  const [targetFormFirmCode, setTargetFormFirmCode] = useState('');
  const feeFormSectionRef = useRef(null);

  const branchFirms = useMemo(() => getFirmsForBranch(selectedCampus), [selectedCampus]);

  // Automatically keep campus synchronized with user's assigned branch
  useEffect(() => {
    if (!isSuperAdmin && activeBranch) {
      const isM = Boolean(activeBranch.toLowerCase().includes('mangal'));
      setSelectedCampus(isM ? BRANCH_MANGALWAR : BRANCH_TARABAI);
    }
  }, [activeBranch, isSuperAdmin]);

  useEffect(() => {
    setSelectedFirmCode('ALL');
    setTargetFormFirmCode((prev) => {
      if (!prev) return '';
      return branchFirms.some((f) => f.firm_code === prev) ? prev : '';
    });
  }, [selectedCampus, branchFirms]);

  const [selectedStudent, setSelectedStudent] = useState(null);
  const [feeDetails, setFeeDetails] = useState(null);
  const [paymentHistory, setPaymentHistory] = useState([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [feeStats, setFeeStats] = useState({
    totalTarget: 0,
    collected: 0,
    pending: 0,
    collectionRate: 0
  });
  const [loadingStats, setLoadingStats] = useState(true);
  const [allReceipts, setAllReceipts] = useState([]);
  const [selectedCollectionMonth, setSelectedCollectionMonth] = useState('ALL');
  const [booksExportFilters, setBooksExportFilters] = useState({
    standard: 'ALL',
    batch: 'ALL',
    academicYear: 'ALL'
  });

  const booksAcademicYearOptions = useMemo(() => {
    const startY = Math.min(2024, new Date().getFullYear() - 2);
    const endY = new Date().getFullYear() + 15;
    const years = [];
    for (let y = startY; y <= endY; y++) {
      years.push(`${y}-${y + 1}`);
    }
    return years;
  }, []);
  const [exportingBooks, setExportingBooks] = useState(false);

  const fetchStats = async (branchToFetch = selectedCampus) => {
    try {
      setLoadingStats(true);
      const [stats, receiptsRes] = await Promise.all([
        feeService.getFeeStats(branchToFetch),
        feeService.getAll({ branch: branchToFetch }).catch(() => [])
      ]);
      if (stats) {
        setFeeStats({
          totalTarget: Number(stats.totalTarget) || 0,
          collected: Number(stats.collected) || 0,
          pending: Number(stats.pending) || 0,
          collectionRate: stats.collectionRate || 0
        });
      }
      setAllReceipts(Array.isArray(receiptsRes) ? receiptsRes : []);
    } catch (err) {
      console.error('Failed to load fee stats:', err);
    } finally {
      setLoadingStats(false);
    }
  };

  const resolveReceiptFirmCode = (r) => {
    const fc = String(r.firmCode || r.firm_code || '').toUpperCase();
    if (fc && branchFirms.some((f) => f.firm_code === fc)) return fc;
    const fn = String(r.firmName || r.firm_name || '').toLowerCase();
    const std = String(r.standard || r.batch || '').toLowerCase();
    if (selectedCampus === BRANCH_MANGALWAR) {
      if (fn.includes('academy')) return 'SHUBHAM_ACADEMY_MP';
      if (fn.includes('tutorial')) return 'SHUBHAM_TUTORIAL_MP';
      return 'SHUBHAM_TUTORIAL_MP';
    }
    if (fn.includes('coaching') || std.includes('11')) return 'SHUBHAM_COACHING_TP';
    return 'SHUBHAM_ACADEMY_TP';
  };

  const firmSummaries = useMemo(() => {
    const summaryMap = {};
    branchFirms.forEach((f) => {
      summaryMap[f.firm_code] = {
        ...f,
        totalCollected: 0,
        cashCollected: 0,
        onlineCollected: 0,
        receiptsCount: 0
      };
    });
    (allReceipts || []).forEach((r) => {
      const fc = resolveReceiptFirmCode(r);
      const bkt = summaryMap[fc];
      if (!bkt) return;
      const amt = Number(r.amount || r.amountPaid || r.amount_paid || 0);
      const mode = String(r.paymentMode || r.paymentMethod || r.payment_mode || 'Cash').toLowerCase();
      bkt.receiptsCount += 1;
      bkt.totalCollected += amt;
      if (mode.includes('cash')) {
        bkt.cashCollected += amt;
      } else {
        bkt.onlineCollected += amt;
      }
    });
    return branchFirms.map((f) => summaryMap[f.firm_code]);
  }, [allReceipts, branchFirms, selectedCampus]);

  const monthlyCollections = useMemo(() => {
    const map = {};
    (allReceipts || []).forEach((r) => {
      if (selectedFirmCode !== 'ALL' && resolveReceiptFirmCode(r) !== selectedFirmCode) {
        return;
      }
      const rawDate = r.date || r.paymentDate || r.created_at || r.createdAt;
      const d = rawDate ? new Date(rawDate) : new Date();
      const validDate = isNaN(d.getTime()) ? new Date() : d;
      const monthKey = validDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
      const sortKey = validDate.getFullYear() * 100 + validDate.getMonth();

      if (!map[monthKey]) {
        map[monthKey] = {
          month: monthKey,
          sortKey,
          receiptsCount: 0,
          totalAmount: 0,
          cashAmount: 0,
          upiAmount: 0,
          otherAmount: 0
        };
      }
      const amt = Number(r.amount || r.amountPaid || r.amount_paid || 0);
      const mode = String(r.paymentMode || r.paymentMethod || r.payment_mode || 'Cash').toLowerCase();
      map[monthKey].receiptsCount += 1;
      map[monthKey].totalAmount += amt;
      if (mode.includes('cash')) {
        map[monthKey].cashAmount += amt;
      } else if (mode.includes('upi') || mode.includes('online') || mode.includes('qr')) {
        map[monthKey].upiAmount += amt;
      } else {
        map[monthKey].otherAmount += amt;
      }
    });
    return Object.values(map).sort((a, b) => b.sortKey - a.sortKey);
  }, [allReceipts]);

  useEffect(() => {
    fetchStats(selectedCampus);
  }, [selectedCampus]);

  const [pendingOfflineCount, setPendingOfflineCount] = useState(0);

  useEffect(() => {
    const fetchOfflineCount = async () => {
      try {
        const reqs = await feeService.getOfflineFeeRequests();
        const count = (reqs || []).filter(r => r.status === 'PENDING').length;
        setPendingOfflineCount(count);
      } catch (err) {
        // silent
      }
    };
    fetchOfflineCount();
    const handleUpdate = () => fetchOfflineCount();
    window.addEventListener('sa_offline_fee_requests_updated', handleUpdate);
    return () => window.removeEventListener('sa_offline_fee_requests_updated', handleUpdate);
  }, []);

  // Callback triggered when student selection changes in FeeForm
  const handleStudentSelectChange = (student, details, payments) => {
    setSelectedStudent(student);
    setFeeDetails(details);
    setPaymentHistory(payments || []);
  };

  const handleFeeSubmit = async (formData) => {
    try {
      const res = await feeService.collectFee({
        ...formData,
        collectedBy: formData.collectedBy || user?.full_name || user?.name || 'Academy Admin'
      });
      toast.success(`Fee collected! Receipt #${res.receipt.receiptNo} generated.`);

      // Refresh payment history and fee details for this student
      if (selectedStudent?.id) {
        setLoadingHistory(true);
        try {
          const [updatedDetails, updatedPayments] = await Promise.all([
            feeService.getFeeDetails(selectedStudent.id, {
              branch: formData.branch,
              standard: formData.standard
            }),
            feeService.getAll({
              student_id: selectedStudent.id,
              branch: formData.branch,
              standard: formData.standard
            })
          ]);
          setFeeDetails(updatedDetails);
          const stuPayments = (updatedPayments || []).filter(
            (p) => String(p.studentId) === String(selectedStudent.id)
          );
          setPaymentHistory(stuPayments);
        } catch (err) {
          console.error('Failed to refresh student payment history:', err);
        } finally {
          setLoadingHistory(false);
        }
      }

      // Refresh overall fee stats
      fetchStats();

      // Navigate to printable receipt
      navigate(`/admin/fees/receipt?receiptNo=${res.receipt.receiptNo}`, {
        state: { receipt: res.receipt }
      });
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Failed to record fee payment.');
      throw err;
    }
  };

  return (
    <div className="d-flex flex-column gap-4">
      {/* Top Header */}
      <div className="d-flex flex-column flex-sm-row align-items-sm-center justify-content-between gap-3">
        <div>
          <BackButton to="/admin/dashboard" label="Back to Dashboard" />
          <h3 className="brand-font fw-extrabold text-sa-charcoal m-0 fs-4">
            Fee Collection Counter
          </h3>
          <span className="small text-sa-muted">
            Record tuition payments, generate GST receipts, and manage student fee ledgers
          </span>
        </div>

        <div className="d-flex gap-2 flex-wrap align-items-center">
          {isSuperAdmin && (
            <div className="btn-group btn-group-sm" role="group" aria-label="Campus selector">
              {[BRANCH_MANGALWAR, BRANCH_TARABAI].map((bName) => (
                <button
                  key={bName}
                  type="button"
                  onClick={() => setSelectedCampus(bName)}
                  className={`btn fw-semibold ${
                    selectedCampus === bName ? 'btn-danger' : 'btn-outline-secondary'
                  }`}
                  style={
                    selectedCampus === bName
                      ? { backgroundColor: '#8B1216', borderColor: '#8B1216' }
                      : {}
                  }
                >
                  {bName}
                </button>
              ))}
            </div>
          )}

          <Button
            variant="primary"
            onClick={() => navigate('/admin/fees/offline-requests')}
            className="d-flex align-items-center gap-1.5"
          >
            <FileCheck size={16} />
            <span>Cash & Cheque Requests</span>
            {pendingOfflineCount > 0 && (
              <span className="badge bg-warning text-dark ms-1 px-1.5 py-0.5 rounded-pill fw-bold" style={{ fontSize: '0.72rem' }}>
                {pendingOfflineCount}
              </span>
            )}
          </Button>

          <Button
            variant="outline"
            onClick={() => navigate('/admin/fees/upi-scanner')}
            className="d-flex align-items-center gap-1.5"
          >
            <QrCode size={16} /> Branch UPI Scanner
          </Button>

          <Button variant="outline" onClick={() => navigate('/admin/fees/pending')}>
            <AlertCircle size={16} /> View Pending Overdues
          </Button>
        </div>
      </div>

      {/* Fees Overview Section */}
      <div id="fees-overview" className="d-flex flex-column gap-3">
        <div className="d-flex flex-column flex-sm-row align-items-start align-items-sm-center justify-content-between gap-2">
          <div className="d-flex align-items-center gap-2">
            <div
              className="rounded-3 d-flex align-items-center justify-content-center text-white shadow-xs"
              style={{ width: '32px', height: '32px', background: 'linear-gradient(135deg, #D97718 0%, #B45309 100%)' }}
            >
              <Coins size={17} />
            </div>
            <div>
              <div className="d-flex align-items-center gap-2">
                <h4 className="brand-font fw-bold text-sa-charcoal m-0" style={{ fontSize: '1.05rem', lineHeight: 1.2 }}>
                  Fees Overview
                </h4>
                <span
                  className="badge rounded-pill fw-semibold px-2 py-0.5"
                  style={{
                    backgroundColor: selectedCampus === BRANCH_MANGALWAR ? '#F0FDFA' : '#FDF0F0',
                    color: selectedCampus === BRANCH_MANGALWAR ? '#0D9488' : '#8B1216',
                    border: selectedCampus === BRANCH_MANGALWAR ? '1px solid #99F6E4' : '1px solid #F5C2C4',
                    fontSize: '0.70rem'
                  }}
                >
                  {selectedCampus === BRANCH_MANGALWAR ? '🏛️ Mangalvar Peth Campus' : '🌲 Tarabai Park Campus'}
                </span>
              </div>
              <span className="text-sa-muted" style={{ fontSize: '0.78rem' }}>
                Summary of total target fees, collections, and pending dues for {selectedCampus}
              </span>
            </div>
          </div>
          <div className="d-flex align-items-center gap-2 flex-wrap">

            <button
              type="button"
              onClick={() => navigate('/admin/fees/pending')}
              className="btn btn-sm btn-outline-danger d-inline-flex align-items-center gap-1.5 rounded-2 px-2.5 py-1"
              style={{ fontSize: '0.76rem', fontWeight: 600 }}
            >
              <AlertCircle size={13} />
              <span>Pending Defaulters List</span>
            </button>
            <button
              type="button"
              onClick={() => navigate('/admin/fees/receipts')}
              className="btn btn-sm btn-outline-secondary d-inline-flex align-items-center gap-1.5 rounded-2 px-2.5 py-1"
              style={{ fontSize: '0.76rem', fontWeight: 600 }}
            >
              <Receipt size={13} />
              <span>All Receipts</span>
            </button>
          </div>
        </div>

        {/* KPI Cards Row */}
        <div className="row g-3 g-xl-4">
          {/* 1. Total Target Fees */}
          <div className="col-12 col-sm-6 col-xl-3">
            <div className="sa-kpi-glass-card theme-blue p-3 p-xl-3.5 d-flex flex-column justify-content-between h-100">
              <div className="d-flex align-items-start justify-content-between">
                <div className="sa-stat-icon-wrapper sa-stat-icon-blue">
                  <CreditCard size={22} />
                </div>
                <div className="sa-card-chevron-btn">
                  <ChevronRight size={15} />
                </div>
              </div>
              <div className="mt-2.5">
                <span className="text-sa-muted fw-semibold d-block" style={{ fontSize: '0.80rem' }}>
                  Total Target Fees
                </span>
                <div className="fw-bold text-sa-charcoal brand-font" style={{ fontSize: '1.75rem', lineHeight: 1.15 }}>
                  {loadingStats ? '...' : `₹${feeStats.totalTarget.toLocaleString('en-IN')}`}
                </div>
                <span className="fw-semibold" style={{ fontSize: '0.76rem', color: '#2563EB' }}>
                  ↗ Total Academic Revenue
                </span>
              </div>
            </div>
          </div>

          {/* 2. Monthly Fees Collected (from Dashboard) */}
          <div className="col-12 col-sm-6 col-xl-3">
            <div className="sa-kpi-glass-card theme-amber p-3 p-xl-3.5 d-flex flex-column justify-content-between h-100">
              <div className="d-flex align-items-start justify-content-between">
                <div className="sa-stat-icon-wrapper sa-stat-icon-amber">
                  <Coins size={22} />
                </div>
                <div className="sa-card-chevron-btn">
                  <ChevronRight size={15} />
                </div>
              </div>
              <div className="mt-2.5">
                <span className="text-sa-muted fw-semibold d-block" style={{ fontSize: '0.80rem' }}>
                  Fees Collected ({isMangal ? 'Mangalvar' : 'Tarabai'})
                </span>
                <div className="fw-bold text-sa-charcoal brand-font" style={{ fontSize: '1.75rem', lineHeight: 1.15 }}>
                  {loadingStats ? '...' : `₹${feeStats.collected.toLocaleString('en-IN')}`}
                </div>
                <span className="fw-semibold" style={{ fontSize: '0.76rem', color: '#168554' }}>
                  ▲ {loadingStats ? '0' : feeStats.collectionRate}% Realized Payments
                </span>
              </div>
            </div>
          </div>

          {/* 3. Pending Fees (from Dashboard) */}
          <div className="col-12 col-sm-6 col-xl-3">
            <div
              className="sa-kpi-glass-card theme-red p-3 p-xl-3.5 d-flex flex-column justify-content-between h-100 cursor-pointer"
              onClick={() => navigate('/admin/fees/pending')}
              title="Click to view pending defaulters & send reminders"
            >
              <div className="d-flex align-items-start justify-content-between">
                <div className="sa-stat-icon-wrapper sa-stat-icon-red">
                  <ReceiptIndianRupee size={22} />
                </div>
                <div className="sa-card-chevron-btn">
                  <ChevronRight size={15} />
                </div>
              </div>
              <div className="mt-2.5">
                <span className="text-sa-muted fw-semibold d-block" style={{ fontSize: '0.80rem' }}>
                  Pending Fees ({isMangal ? 'Mangalvar' : 'Tarabai'})
                </span>
                <div className="fw-bold text-sa-charcoal brand-font" style={{ fontSize: '1.75rem', lineHeight: 1.15 }}>
                  {loadingStats ? '...' : `₹${feeStats.pending.toLocaleString('en-IN')}`}
                </div>
                <span className="fw-semibold" style={{ fontSize: '0.76rem', color: '#DC2626' }}>
                  ▲ Outstanding Overdue • Click to view
                </span>
              </div>
            </div>
          </div>

          {/* 4. Collection Rate */}
          <div className="col-12 col-sm-6 col-xl-3">
            <div className="sa-kpi-glass-card theme-green p-3 p-xl-3.5 d-flex flex-column justify-content-between h-100">
              <div className="d-flex align-items-start justify-content-between">
                <div className="sa-stat-icon-wrapper sa-stat-icon-green rounded-circle">
                  <TrendingUp size={22} />
                </div>
                <div className="sa-card-chevron-btn">
                  <ChevronRight size={15} />
                </div>
              </div>
              <div className="mt-2.5">
                <span className="text-sa-muted fw-semibold d-block" style={{ fontSize: '0.80rem' }}>
                  Collection Rate
                </span>
                <div className="fw-bold text-sa-charcoal brand-font" style={{ fontSize: '1.75rem', lineHeight: 1.15 }}>
                  {loadingStats ? '...' : `${feeStats.collectionRate}%`}
                </div>
                <span className="fw-semibold" style={{ fontSize: '0.76rem', color: '#168554' }}>
                  ✓ Overall Recovery Progress
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Strict Branch Firms Panel — Select Specific Firm to Collect Fees */}
      <div className="sa-card p-3.5 p-md-4 border shadow-xs bg-white">
        <div className="d-flex flex-column flex-sm-row align-items-sm-center justify-content-between gap-2 mb-3">
          <div className="d-flex align-items-center gap-2">
            <div
              className="rounded-3 d-flex align-items-center justify-content-center text-white shadow-xs"
              style={{ width: '32px', height: '32px', background: 'linear-gradient(135deg, #8B1216 0%, #A91D22 100%)' }}
            >
              <Building2 size={17} />
            </div>
            <div>
              <h4 className="brand-font fw-bold text-sa-charcoal m-0" style={{ fontSize: '1.02rem' }}>
                Authorized Firms — {selectedCampus} Branch
              </h4>
              <span className="text-muted" style={{ fontSize: '0.77rem' }}>
                Select a specific firm below to view collections or record a fee strictly under that firm
              </span>
            </div>
          </div>
          {targetFormFirmCode && (
            <span className="badge bg-success-subtle text-success border border-success-subtle px-3 py-1.5 small fw-semibold">
              Active Target Firm: {getFirmByCode(targetFormFirmCode)?.display_name}
            </span>
          )}
        </div>

        <div className="row g-3">
          {firmSummaries.map((firm) => {
            const isTarget = targetFormFirmCode === firm.firm_code;
            return (
              <div key={firm.firm_code} className="col-12 col-md-6">
                <div
                  className={`p-3.5 rounded-3 border h-100 d-flex flex-column justify-content-between transition-all ${
                    isTarget ? 'border-2 shadow-sm' : 'bg-light-subtle'
                  }`}
                  style={isTarget ? { borderColor: '#8B1216', backgroundColor: '#FFF5F5' } : {}}
                >
                  <div>
                    <div className="d-flex justify-content-between align-items-start gap-2 mb-2">
                      <div>
                        <h6 className="fw-bold text-sa-charcoal m-0">{firm.display_name}</h6>
                        <span className="small text-muted">
                          {firm.timing} • Standards: {firm.standards.join(' & ')} • Batches: {firm.batches.join(', ')}
                        </span>
                      </div>
                      <span className="badge bg-white text-dark border small fw-semibold">
                        {firm.receiptsCount} Receipts
                      </span>
                    </div>

                    <div className="d-flex flex-wrap gap-3 my-2.5 py-2 border-top border-bottom small">
                      <div>
                        <span className="text-muted d-block" style={{ fontSize: '11px' }}>Total Collected</span>
                        <strong className="text-success fs-6">₹ {firm.totalCollected.toLocaleString('en-IN')}</strong>
                      </div>
                      <div>
                        <span className="text-muted d-block" style={{ fontSize: '11px' }}>Cash</span>
                        <strong className="text-sa-charcoal">₹ {firm.cashCollected.toLocaleString('en-IN')}</strong>
                      </div>
                      <div>
                        <span className="text-muted d-block" style={{ fontSize: '11px' }}>Online / UPI</span>
                        <strong className="text-primary">₹ {firm.onlineCollected.toLocaleString('en-IN')}</strong>
                      </div>
                    </div>
                  </div>

                  <div className="d-flex gap-2 mt-1">
                    <button
                      type="button"
                      className={`btn btn-sm fw-semibold flex-fill d-inline-flex align-items-center justify-content-center gap-1.5 ${
                        isTarget ? 'btn-danger' : 'btn-outline-danger'
                      }`}
                      style={isTarget ? { backgroundColor: '#8B1216', borderColor: '#8B1216' } : {}}
                      onClick={() => {
                        setTargetFormFirmCode(firm.firm_code);
                        setSelectedFirmCode(firm.firm_code);
                        feeFormSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                      }}
                    >
                      <CheckCircle2 size={14} />
                      <span>{isTarget ? `Collecting in ${firm.firm_name}` : `Add Fee in ${firm.firm_name}`}</span>
                    </button>
                    <button
                      type="button"
                      className={`btn btn-sm fw-semibold ${
                        selectedFirmCode === firm.firm_code ? 'btn-dark' : 'btn-outline-secondary'
                      }`}
                      onClick={() =>
                        setSelectedFirmCode((prev) => (prev === firm.firm_code ? 'ALL' : firm.firm_code))
                      }
                    >
                      {selectedFirmCode === firm.firm_code ? 'Show All Firms' : 'Filter Monthly'}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Monthly Collection View */}
      <div className="sa-card p-3.5 p-md-4 border shadow-xs">
        <div className="d-flex flex-column flex-sm-row align-items-sm-center justify-content-between gap-2 mb-3">
          <div className="d-flex align-items-center gap-2">
            <Calendar size={18} className="text-danger" />
            <div>
              <h5 className="brand-font fw-bold text-sa-charcoal m-0 fs-6">
                Monthly Amount Collection View ({selectedCampus}
                {selectedFirmCode !== 'ALL' ? ` • ${getFirmByCode(selectedFirmCode)?.firm_name}` : ''})
              </h5>
              <span className="text-muted" style={{ fontSize: '0.76rem' }}>
                Month-by-month breakdown of realized fee collections by firm &amp; payment mode
              </span>
            </div>
          </div>
          <div className="d-flex flex-wrap gap-2">
            <select
              className="form-select form-select-sm fw-semibold"
              style={{ width: 'auto', minWidth: '185px' }}
              value={selectedFirmCode}
              onChange={(e) => setSelectedFirmCode(e.target.value)}
            >
              <option value="ALL">All {selectedCampus} Firms</option>
              {branchFirms.map((f) => (
                <option key={f.firm_code} value={f.firm_code}>{f.display_name}</option>
              ))}
            </select>
            <select
              className="form-select form-select-sm fw-semibold"
              style={{ width: 'auto', minWidth: '175px' }}
              value={selectedCollectionMonth}
              onChange={(e) => setSelectedCollectionMonth(e.target.value)}
            >
              <option value="ALL">All Months ({monthlyCollections.length})</option>
              {monthlyCollections.map((m) => (
                <option key={m.month} value={m.month}>{m.month}</option>
              ))}
            </select>
          </div>
        </div>

        <Table
          loading={loadingStats}
          emptyMessage="No monthly fee collections recorded yet."
          data={
            selectedCollectionMonth === 'ALL'
              ? monthlyCollections
              : monthlyCollections.filter((m) => m.month === selectedCollectionMonth)
          }
          columns={[
            { key: 'month', title: 'Month', render: (v) => <span className="fw-bold text-sa-charcoal">{v}</span> },
            { key: 'receiptsCount', title: 'Receipts', render: (v) => <span className="badge bg-light text-dark border">{v} receipts</span> },
            { key: 'cashAmount', title: 'Cash (₹)', render: (v) => <span>₹ {Number(v || 0).toLocaleString('en-IN')}</span> },
            { key: 'upiAmount', title: 'UPI / Online (₹)', render: (v) => <span>₹ {Number(v || 0).toLocaleString('en-IN')}</span> },
            { key: 'otherAmount', title: 'NEFT / Cheque (₹)', render: (v) => <span>₹ {Number(v || 0).toLocaleString('en-IN')}</span> },
            {
              key: 'totalAmount',
              title: 'Total Collected',
              align: 'end',
              render: (v) => <span className="fw-extrabold text-success">₹ {Number(v || 0).toLocaleString('en-IN')}</span>
            }
          ]}
        />
      </div>

      {/* Fee Collection Form with Branch + Standard Filter and Student Selection */}
      <div ref={feeFormSectionRef}>
        <FeeForm
          onSubmit={handleFeeSubmit}
          onStudentSelectChange={handleStudentSelectChange}
          preferredFirmCode={targetFormFirmCode}
          onFirmSelect={setTargetFormFirmCode}
        />
      </div>

      {/* Books Fee – Abhishek Traders Excel Report Export */}
      <div className="sa-card p-4 border shadow-sm" style={{ backgroundColor: '#FFFBEB', borderColor: '#FDE68A' }}>
        <div className="d-flex flex-column flex-md-row align-items-md-center justify-content-between gap-3 mb-3">
          <div className="d-flex align-items-center gap-2">
            <BookOpen size={18} className="text-warning-emphasis" />
            <div>
              <h5 className="brand-font fw-bold text-sa-charcoal m-0 fs-6">
                Books Fee – Abhishek Traders (Excel Report)
              </h5>
              <span className="text-muted small">
                Filter and export Books Fee collections separately from tuition fees
              </span>
            </div>
          </div>
          <Button
            size="sm"
            variant="primary"
            icon={FileSpreadsheet}
            loading={exportingBooks}
            onClick={async () => {
              try {
                setExportingBooks(true);
                const records = await feeService.getBooksFees({
                  branch: selectedCampus,
                  standard: booksExportFilters.standard,
                  batch: booksExportFilters.batch,
                  academic_year: booksExportFilters.academicYear
                });
                if (!records || records.length === 0) {
                  toast.info('No Books Fee records found matching the selected filters.');
                  return;
                }
                exportBooksFeesToExcel(records, selectedCampus);
                toast.success(`Exported ${records.length} Books Fee records to Excel (.xlsx)!`);
              } catch (err) {
                toast.error('Failed to export Books Fee report.');
              } finally {
                setExportingBooks(false);
              }
            }}
          >
            Export Books Fee Excel (.xlsx)
          </Button>
        </div>

        <div className="row g-2">
          <div className="col-12 col-md-4">
            <label className="form-label small fw-semibold text-muted mb-1">Standard</label>
            <select
              className="form-select form-select-sm"
              value={booksExportFilters.standard}
              onChange={(e) => setBooksExportFilters(prev => ({ ...prev, standard: e.target.value }))}
            >
              <option value="ALL">All Standards</option>
              <option value="11th Science">11th Science</option>
              <option value="12th Science">12th Science</option>
            </select>
          </div>
          <div className="col-12 col-md-4">
            <label className="form-label small fw-semibold text-muted mb-1">Batch</label>
            <select
              className="form-select form-select-sm"
              value={booksExportFilters.batch}
              onChange={(e) => setBooksExportFilters(prev => ({ ...prev, batch: e.target.value }))}
            >
              <option value="ALL">All Batches</option>
              <option value="PCM">PCM</option>
              <option value="PCB">PCB</option>
              <option value="PCMB">PCMB</option>
            </select>
          </div>
          <div className="col-12 col-md-4">
            <label className="form-label small fw-semibold text-muted mb-1">Academic Year</label>
            <select
              className="form-select form-select-sm"
              value={booksExportFilters.academicYear}
              onChange={(e) => setBooksExportFilters(prev => ({ ...prev, academicYear: e.target.value }))}
            >
              <option value="ALL">All Years</option>
              {booksAcademicYearOptions.map((ay) => (
                <option key={ay} value={ay}>{ay}</option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Selected Student Payment History Section */}
      <div className="sa-card p-4 p-lg-4 border shadow-sm">
        <div className="d-flex align-items-center justify-content-between mb-3">
          <div className="d-flex align-items-center gap-2">
            <History size={18} className="text-sa-primary" />
            <h5 className="brand-font fw-bold text-sa-charcoal m-0 fs-6">
              {selectedStudent
                ? `Payment History — ${selectedStudent.name} (${selectedStudent.rollNumber})`
                : 'Student Payment History'}
            </h5>
          </div>
          {selectedStudent && paymentHistory.length > 0 && (
            <span className="badge bg-light text-sa-charcoal border px-2.5 py-1 small">
              {paymentHistory.length} {paymentHistory.length === 1 ? 'Record' : 'Records'} Found
            </span>
          )}
        </div>

        {selectedStudent ? (
          paymentHistory.length > 0 ? (
            <Table
              columns={[
                {
                  key: 'receiptNo',
                  title: 'Receipt No.',
                  render: (val) => <span className="fw-bold text-sa-primary">{val}</span>
                },
                { key: 'paymentDate', title: 'Payment Date' },
                { key: 'feeHead', title: 'Fee Particulars / Remarks' },
                {
                  key: 'amountPaid',
                  title: 'Amount Paid',
                  render: (val) => (
                    <span className="fw-bold text-success">
                      ₹ {Number(val || 0).toLocaleString()}
                    </span>
                  )
                },
                {
                  key: 'pendingAmount',
                  title: 'Balance Due',
                  render: (val) => (
                    <span
                      className={
                        Number(val) > 0 ? 'text-danger fw-semibold' : 'text-success fw-semibold'
                      }
                    >
                      ₹ {Number(val || 0).toLocaleString()}
                    </span>
                  )
                },
                {
                  key: 'firmName',
                  title: 'Receiving Firm',
                  render: (val) => (
                    <span className="badge bg-light text-dark border fw-semibold" style={{ fontSize: '11px' }}>
                      {val || '--'}
                    </span>
                  )
                },
                {
                  key: 'paymentMode',
                  title: 'Payment Mode',
                  render: (val, row) => (
                    <div>
                      <span className="fw-semibold">{val || 'Cash'}</span>
                      {(row.cashPaidBy || row.cashReceivedBy) && (
                        <div className="text-muted" style={{ fontSize: '11px' }}>
                          {row.cashPaidBy ? `Paid by: ${row.cashPaidBy}` : ''}
                          {row.cashPaidBy && row.cashReceivedBy ? ' • ' : ''}
                          {row.cashReceivedBy ? `To: ${row.cashReceivedBy}` : ''}
                        </div>
                      )}
                    </div>
                  )
                },
                {
                  key: 'transactionId',
                  title: 'Reference / Txn ID',
                  render: (val) => <span className="text-muted small">{val || 'N/A'}</span>
                },
                {
                  key: 'receiptNo',
                  title: 'Action',
                  align: 'end',
                  render: (val, row) => (
                    <Button
                      size="sm"
                      variant="outline"
                      icon={Printer}
                      onClick={() => navigate(`/admin/fees/receipt?receiptNo=${val}`, { state: { receipt: row } })}
                    >
                      Print Receipt
                    </Button>
                  )
                }
              ]}
              data={paymentHistory}
              loading={loadingHistory}
            />
          ) : (
            <div className="alert alert-light border border-dashed rounded-3 p-4 text-center my-2">
              <Receipt size={28} className="text-secondary opacity-75 mb-2" />
              <h6 className="fw-bold text-sa-charcoal mb-1">
                No payment history found for this student.
              </h6>
              <p className="text-muted small mb-0">
                This student has not made any fee payments yet. You can record their first tuition installment using the form above.
              </p>
            </div>
          )
        ) : (
          <div className="alert alert-light border border-dashed rounded-3 p-4 text-center my-2 text-muted">
            <Info size={28} className="text-secondary opacity-75 mb-2" />
            <h6 className="fw-bold text-sa-charcoal mb-1">
              No Student Selected
            </h6>
            <p className="small mb-0">
              Select Branch, Standard, and an eligible student above to view their fee ledger and past payment receipts.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
