import React, { useState, useEffect, useMemo, useCallback } from 'react';
import reportService from '../../services/reportService';
import { FIRMS } from '../../config/firmConfig';
import {
  Calendar,
  CalendarRange,
  FileSpreadsheet,
  RefreshCw,
  IndianRupee,
  Wallet,
  CreditCard,
  Users,
  Briefcase,
  TrendingDown,
  Building2,
  Filter,
  AlertTriangle,
  Search,
  Eye,
  X,
  ArrowDownLeft,
  ArrowUpRight,
  RotateCcw,
  History,
  CheckCircle2,
  Clock,
  GraduationCap,
  TrendingUp,
  Banknote,
  Landmark,
  Percent,
  UserCheck
} from 'lucide-react';
import { toast } from 'react-toastify';

const MONTHS = [
  { value: '1', label: 'January' },
  { value: '2', label: 'February' },
  { value: '3', label: 'March' },
  { value: '4', label: 'April' },
  { value: '5', label: 'May' },
  { value: '6', label: 'June' },
  { value: '7', label: 'July' },
  { value: '8', label: 'August' },
  { value: '9', label: 'September' },
  { value: '10', label: 'October' },
  { value: '11', label: 'November' },
  { value: '12', label: 'December' }
];

const REPORT_CATEGORIES = [
  { id: 'consolidated', label: 'Consolidated Financial Report' },
  { id: 'firm_wise', label: 'Firm-wise Reports' },
  { id: 'student_fees', label: 'Student Fee Collection Reports' },
  { id: 'teacher_salary', label: 'Teacher Salary Reports' },
  { id: 'staff_salary', label: 'Staff Salary Reports' },
  { id: 'transaction_history', label: 'Transaction History' }
];

const fmtINR = (val) => {
  const n = Number(val || 0);
  const abs = Math.abs(n).toLocaleString('en-IN', { maximumFractionDigits: 2 });
  return n < 0 ? `-₹ ${abs}` : `₹ ${abs}`;
};

const statusBadgeClass = (status) => {
  const s = String(status || '').toLowerCase();
  if (s === 'fully paid' || s === 'success' || s === 'disbursed') {
    return 'bg-success-subtle text-success border border-success-subtle';
  }
  if (s === 'partially paid' || s === 'partial') {
    return 'bg-warning-subtle text-warning-emphasis border border-warning-subtle';
  }
  return 'bg-danger-subtle text-danger border border-danger-subtle';
};

/**
 * Reusable KPI metric card with subtle tinted icon badge, crisp typography,
 * and optional hero styling for primary financial summary indicators.
 */
function KpiCard({
  label,
  value,
  color = '#334155',
  bgTint = '#F8FAFC',
  icon: Icon = null,
  isInt = false,
  raw = false,
  hero = false,
  subtext = null
}) {
  const displayVal = raw ? value : (isInt ? Number(value || 0).toLocaleString('en-IN') : fmtINR(value));
  return (
    <div
      className={`h-100 rounded-3 border transition-all overflow-hidden ${hero ? 'p-3 shadow-xs' : 'p-2.5 bg-white shadow-2xs'}`}
      style={{
        background: hero ? `linear-gradient(135deg, ${bgTint} 0%, #FFFFFF 100%)` : '#FFFFFF',
        borderColor: hero ? `${color}35` : '#E2E8F0',
        borderLeft: `3.5px solid ${color}`,
        minWidth: 0
      }}
    >
      <div className="d-flex align-items-start justify-content-between gap-2" style={{ minWidth: 0 }}>
        <div className="flex-grow-1" style={{ minWidth: 0 }}>
          <div
            className="text-muted fw-semibold"
            style={{ fontSize: hero ? '11.5px' : '11px', letterSpacing: '0.01em', lineHeight: 1.25, wordBreak: 'break-word' }}
            title={label}
          >
            {label}
          </div>
          <div
            className="fw-extrabold mt-1"
            style={{
              color,
              fontSize: hero ? '1.18rem' : (raw ? '12.5px' : '1.02rem'),
              lineHeight: 1.25,
              wordBreak: 'break-word'
            }}
            title={String(displayVal)}
          >
            {displayVal}
          </div>
          {subtext && (
            <div className="text-muted mt-1" style={{ fontSize: '10.5px', lineHeight: 1.3 }}>
              {subtext}
            </div>
          )}
        </div>
        {Icon && (
          <div
            className="rounded-2 d-flex align-items-center justify-content-center flex-shrink-0"
            style={{
              width: hero ? '34px' : '28px',
              height: hero ? '34px' : '28px',
              backgroundColor: bgTint,
              color
            }}
          >
            <Icon size={hero ? 17 : 14} />
          </div>
        )}
      </div>
    </div>
  );
}

export default function FirmFinancialReportsPanel({
  fixedBranch = null,
  isSuperAdmin = false,
  sharedBranch = null,
  onBranchChange = null,
  sharedPeriod = null,
  onPeriodChange = null,
  sharedFilters = null,
  onFiltersChange = null
}) {
  const now = new Date();
  const [reportPeriod, setReportPeriod] = useState(sharedPeriod?.reportPeriod || 'monthly');
  const [month, setMonth] = useState(sharedPeriod?.month || String(now.getMonth() + 1));
  const [year, setYear] = useState(sharedPeriod?.year || String(now.getFullYear()));
  const [yearMode, setYearMode] = useState(sharedPeriod?.yearMode || 'calendar');
  const [financialYear, setFinancialYear] = useState(
    sharedPeriod?.financialYear || `${now.getFullYear()}-${String(now.getFullYear() + 1).slice(-2)}`
  );

  const defaultBranch = !isSuperAdmin && fixedBranch ? fixedBranch : 'ALL';
  const [branchFilter, setBranchFilter] = useState(
    !isSuperAdmin && fixedBranch ? fixedBranch : (sharedBranch || 'ALL')
  );
  const [firmCode, setFirmCode] = useState(sharedFilters?.firmCode || 'ALL');
  const [standardFilter, setStandardFilter] = useState(sharedFilters?.standard || 'ALL');
  const [batchFilter, setBatchFilter] = useState(sharedFilters?.batch || 'ALL');
  const [paymentMode, setPaymentMode] = useState(sharedFilters?.paymentMode || 'ALL');
  const [studentFeeStatus, setStudentFeeStatus] = useState('ALL');
  const [teacherSalaryStatus, setTeacherSalaryStatus] = useState('ALL');
  const [staffSalaryStatus, setStaffSalaryStatus] = useState('ALL');
  const [searchText, setSearchText] = useState('');
  const [reportType, setReportType] = useState('consolidated');

  const [reportData, setReportData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState('');
  const [downloadingExcel, setDownloadingExcel] = useState(false);
  const [downloadingKey, setDownloadingKey] = useState(null);
  const [showDiscrepancies, setShowDiscrepancies] = useState(false);

  // Detail modal state (student installment history / employee salary history)
  const [detailModal, setDetailModal] = useState(null);

  useEffect(() => {
    if (onPeriodChange) onPeriodChange({ reportPeriod, month, year, yearMode, financialYear });
  }, [reportPeriod, month, year, yearMode, financialYear]);

  useEffect(() => {
    if (onFiltersChange) {
      onFiltersChange({ firmCode, standard: standardFilter, batch: batchFilter, paymentMode });
    }
  }, [firmCode, standardFilter, batchFilter, paymentMode]);

  useEffect(() => {
    if (onBranchChange && isSuperAdmin) onBranchChange(branchFilter);
  }, [branchFilter]);

  useEffect(() => {
    if (isSuperAdmin && sharedBranch && sharedBranch !== branchFilter) {
      setBranchFilter(sharedBranch);
      setFirmCode('ALL');
    }
  }, [sharedBranch]);

  useEffect(() => {
    if (!sharedPeriod) return;
    if (sharedPeriod.reportPeriod && sharedPeriod.reportPeriod !== reportPeriod && sharedPeriod.reportPeriod !== 'all') {
      setReportPeriod(sharedPeriod.reportPeriod);
    }
    if (sharedPeriod.month && sharedPeriod.month !== month) setMonth(sharedPeriod.month);
    if (sharedPeriod.year && sharedPeriod.year !== year) setYear(sharedPeriod.year);
    if (sharedPeriod.yearMode && sharedPeriod.yearMode !== yearMode) setYearMode(sharedPeriod.yearMode);
    if (sharedPeriod.financialYear && sharedPeriod.financialYear !== financialYear) setFinancialYear(sharedPeriod.financialYear);
  }, [sharedPeriod?.reportPeriod, sharedPeriod?.month, sharedPeriod?.year, sharedPeriod?.yearMode, sharedPeriod?.financialYear]);

  useEffect(() => {
    if (!sharedFilters) return;
    if (sharedFilters.firmCode !== undefined && sharedFilters.firmCode !== firmCode) setFirmCode(sharedFilters.firmCode);
    if (sharedFilters.standard !== undefined && sharedFilters.standard !== standardFilter) setStandardFilter(sharedFilters.standard);
    if (sharedFilters.batch !== undefined && sharedFilters.batch !== batchFilter) setBatchFilter(sharedFilters.batch);
    if (sharedFilters.paymentMode !== undefined && sharedFilters.paymentMode !== paymentMode) setPaymentMode(sharedFilters.paymentMode);
  }, [sharedFilters?.firmCode, sharedFilters?.standard, sharedFilters?.batch, sharedFilters?.paymentMode]);

  const yearOptions = useMemo(() => {
    const startYear = Math.min(2024, now.getFullYear() - 2);
    const endYear = now.getFullYear() + 10;
    const years = [];
    for (let y = startYear; y <= endYear; y++) years.push(String(y));
    return years;
  }, []);

  const financialYearOptions = useMemo(() => {
    const startYear = Math.min(2024, now.getFullYear() - 2);
    const endYear = now.getFullYear() + 10;
    const fys = [];
    for (let y = startYear; y <= endYear; y++) fys.push(`${y}-${String(y + 1).slice(-2)}`);
    return fys;
  }, []);

  const availableFirms = useMemo(() => {
    if (branchFilter === 'ALL') return FIRMS;
    const low = branchFilter.toLowerCase();
    return FIRMS.filter((f) => (low.includes('mangal') ? f.branch === 'Mangalvar Peth' : f.branch === 'Tarabai Park'));
  }, [branchFilter]);

  // Dependent Standard options based on selected Firm
  const availableStandards = useMemo(() => {
    if (firmCode !== 'ALL') {
      const f = FIRMS.find((x) => x.firm_code === firmCode);
      if (f?.standards?.length) return f.standards;
    }
    return ['11th', '12th'];
  }, [firmCode]);

  const displayedFirms = useMemo(() => {
    if (firmCode !== 'ALL') {
      const matched = availableFirms.filter((f) => f.firm_code === firmCode);
      if (matched.length > 0) return matched;
    }
    return availableFirms;
  }, [availableFirms, firmCode]);

  const buildQueryParams = useCallback(() => ({
    report_period: reportPeriod,
    month: reportPeriod === 'monthly' ? month : undefined,
    year: Number(year),
    year_mode: reportPeriod === 'yearly' ? yearMode : 'calendar',
    financial_year: reportPeriod === 'yearly' && yearMode === 'financial' ? financialYear : undefined,
    branch: branchFilter,
    firm_code: firmCode,
    standard: standardFilter,
    batch: batchFilter,
    payment_mode: paymentMode,
    student_fee_status: studentFeeStatus,
    teacher_salary_status: teacherSalaryStatus,
    staff_salary_status: staffSalaryStatus,
    search: searchText.trim() || undefined,
    report_type: reportType
  }), [
    reportPeriod, month, year, yearMode, financialYear,
    branchFilter, firmCode, standardFilter, batchFilter, paymentMode,
    studentFeeStatus, teacherSalaryStatus, staffSalaryStatus, searchText, reportType
  ]);

  const handleGenerateReport = useCallback(async (silent = false) => {
    setLoading(true);
    setApiError('');
    try {
      const data = await reportService.getFirmFinancialReport(buildQueryParams());
      setReportData(data);
      if (!silent) toast.success(`Refreshed ${data.period_label} financial report from live database.`);
    } catch (err) {
      const msg = err.response?.data?.detail || err.message || 'Failed to load financial report from server.';
      setApiError(msg);
      console.error('Failed to generate financial report:', err);
      if (!silent) toast.error(msg);
    } finally {
      setLoading(false);
    }
  }, [buildQueryParams]);

  useEffect(() => {
    handleGenerateReport(true);
  }, [
    reportPeriod, month, year, yearMode, financialYear,
    branchFilter, firmCode, standardFilter, batchFilter, paymentMode,
    studentFeeStatus, teacherSalaryStatus, staffSalaryStatus, reportType
  ]);

  // Live auto-synchronization whenever fees, discounts, registrations, or salaries change anywhere in the app
  useEffect(() => {
    const onFinancialUpdate = () => {
      handleGenerateReport(true);
    };
    window.addEventListener('sa:financial-updated', onFinancialUpdate);
    return () => window.removeEventListener('sa:financial-updated', onFinancialUpdate);
  }, [handleGenerateReport]);

  const handleResetFilters = () => {
    setBranchFilter(defaultBranch);
    setFirmCode('ALL');
    setStandardFilter('ALL');
    setBatchFilter('ALL');
    setPaymentMode('ALL');
    setStudentFeeStatus('ALL');
    setTeacherSalaryStatus('ALL');
    setStaffSalaryStatus('ALL');
    setSearchText('');
  };

  const handleDownloadSpecificExcel = async (targetType, targetPeriod) => {
    const key = `${targetType}_${targetPeriod}`;
    setDownloadingKey(key);
    try {
      const params = {
        ...buildQueryParams(),
        report_period: targetPeriod,
        report_type: targetType,
        month: targetPeriod === 'monthly' ? month : undefined,
        year_mode: targetPeriod === 'yearly' ? yearMode : 'calendar',
        financial_year: targetPeriod === 'yearly' && yearMode === 'financial' ? financialYear : undefined
      };
      const savedName = await reportService.downloadFirmFinancialExcel(params);
      toast.success(`Downloaded ${savedName || `${targetPeriod} ${targetType} Excel (.xlsx)`}!`);
    } catch (err) {
      toast.error(err.response?.data?.detail || err.message || 'Failed to download Excel report.');
    } finally {
      setDownloadingKey(null);
    }
  };

  const handleDownloadExcel = async () => {
    setDownloadingExcel(true);
    try {
      const savedName = await reportService.downloadFirmFinancialExcel(buildQueryParams());
      toast.success(`Downloaded ${savedName || 'Financial Excel Report (.xlsx)'}!`);
    } catch (err) {
      toast.error(err.response?.data?.detail || err.message || 'Failed to download Excel report.');
    } finally {
      setDownloadingExcel(false);
    }
  };

  const handleDownloadFirmSeparateExcel = async (targetFirmObj, targetPeriod) => {
    const key = `firm_${targetFirmObj.firm_code}_${targetPeriod}`;
    setDownloadingKey(key);
    try {
      const savedName = await reportService.downloadFirmFinancialExcel({
        ...buildQueryParams(),
        firm_code: targetFirmObj.firm_code,
        branch: targetFirmObj.branch,
        report_period: targetPeriod,
        report_type: 'firm_wise',
        month: targetPeriod === 'monthly' ? month : undefined,
        year_mode: targetPeriod === 'yearly' ? yearMode : 'calendar',
        financial_year: targetPeriod === 'yearly' && yearMode === 'financial' ? financialYear : undefined
      });
      toast.success(`Downloaded ${savedName || targetFirmObj.display_name}!`);
    } catch (err) {
      toast.error(err.response?.data?.detail || err.message || `Failed to export Excel for ${targetFirmObj.display_name}.`);
    } finally {
      setDownloadingKey(null);
    }
  };

  const handleDownloadAllFirmsSeparately = async (targetPeriod) => {
    const key = `all_firms_separate_${targetPeriod}`;
    setDownloadingKey(key);
    try {
      const savedName = await reportService.downloadFirmFinancialZip({
        ...buildQueryParams(),
        branch: branchFilter,
        firm_code: firmCode,
        report_period: targetPeriod,
        report_type: 'firm_wise',
        month: targetPeriod === 'monthly' ? month : undefined,
        year_mode: targetPeriod === 'yearly' ? yearMode : 'calendar',
        financial_year: targetPeriod === 'yearly' && yearMode === 'financial' ? financialYear : undefined
      });
      toast.success(`Downloaded ${savedName} (separate ${targetPeriod} .xlsx file per firm inside ZIP)!`);
    } catch (err) {
      toast.error(err.response?.data?.detail || err.message || 'Failed to download separate firm Excel files.');
    } finally {
      setDownloadingKey(null);
    }
  };

  const summary = reportData?.summary || {};
  const discrepancies = reportData?.discrepancies || [];

  // Group student/teacher/staff lists cleanly by firm when All Firms selected
  const groupByFirm = (rows = [], keyField = 'firm_code') => {
    if (firmCode !== 'ALL') {
      const target = displayedFirms[0];
      return target ? [{ firm: target, rows }] : [];
    }
    return displayedFirms.map((f) => ({
      firm: f,
      rows: rows.filter((r) => r[keyField] === f.firm_code || (keyField === 'firm_code' && r.paying_firm && r.paying_firm.includes(f.display_name)))
    }));
  };

  const studentGroups = useMemo(() => {
    const allStu = reportData?.student_fees?.student_wise || [];
    if (firmCode !== 'ALL') return displayedFirms[0] ? [{ firm: displayedFirms[0], rows: allStu }] : [];
    return displayedFirms.map((f) => ({ firm: f, rows: allStu.filter((r) => r.firm_code === f.firm_code) }));
  }, [reportData, displayedFirms, firmCode]);

  const teacherGroups = useMemo(() => groupByFirm(reportData?.teacher_salary?.teacher_wise || [], 'firm_code'), [reportData, displayedFirms, firmCode]);
  const staffGroups = useMemo(() => groupByFirm(reportData?.staff_salary?.staff_wise || [], 'firm_code'), [reportData, displayedFirms, firmCode]);

  const showStudentSection = reportType === 'consolidated' || reportType === 'firm_wise' || reportType === 'student_fees';
  const showTeacherSection = reportType === 'consolidated' || reportType === 'firm_wise' || reportType === 'teacher_salary';
  const showStaffSection = reportType === 'consolidated' || reportType === 'firm_wise' || reportType === 'staff_salary';
  const showSummarySection = reportType === 'consolidated' || reportType === 'firm_wise' || reportType === 'transaction_history';

  return (
    <div className="d-flex flex-column gap-4">
      {/* Error Banner (never silently show zeros on API failure) */}
      {apiError && (
        <div className="alert alert-danger d-flex align-items-center justify-content-between gap-2 mb-0 rounded-3 shadow-xs">
          <div className="d-flex align-items-center gap-2">
            <AlertTriangle size={18} />
            <span className="fw-semibold small">{apiError}</span>
          </div>
          <button type="button" className="btn btn-sm btn-outline-danger" onClick={() => handleGenerateReport(false)}>
            Retry
          </button>
        </div>
      )}

      {/* Header, Period Switcher, Category Pills & Dependent Filters */}
      <div className="sa-card p-3 p-md-4 bg-white border rounded-4 shadow-xs">
        <div className="d-flex flex-column flex-lg-row justify-content-between align-items-lg-center gap-3 mb-3 pb-3 border-bottom">
          <div>
            <div className="d-flex align-items-center gap-2 flex-wrap">
              <Building2 size={20} className="text-sa-primary" />
              <h4 className="fw-bold text-sa-charcoal m-0 fs-5">Firm-wise Financial Management &amp; Reports</h4>
              {reportData?.period_label && (
                <span className="badge rounded-pill bg-danger-subtle text-danger border border-danger-subtle fw-semibold">
                  {reportData.period_label}
                </span>
              )}
              <span className="badge rounded-pill bg-light text-secondary border" style={{ fontSize: '10.5px' }}>
                IST (Asia/Kolkata)
              </span>
            </div>
            <span className="text-muted small d-block mt-1">
              {branchFilter !== 'ALL'
                ? `${branchFilter} branch (${displayedFirms.map((f) => f.firm_name).join(' & ')}) — real MongoDB transactions, auto-synced`
                : 'Four independent firms across Mangalwar Peth & Tarabai Park — centralized real-time ledger & Excel exports'}
            </span>
          </div>
          <div className="d-flex flex-wrap gap-2">
            <button
              type="button"
              className="btn btn-sm btn-primary fw-semibold px-3 py-2 d-inline-flex align-items-center gap-1.5"
              style={{ backgroundColor: '#8B1216', borderColor: '#8B1216' }}
              onClick={() => handleGenerateReport(false)}
              disabled={loading}
            >
              <RefreshCw size={14} className={loading ? 'spinner-border spinner-border-sm p-0 m-0 border-2' : ''} />
              <span>{loading ? 'Refreshing...' : 'Refresh Data'}</span>
            </button>
            <button
              type="button"
              className="btn btn-sm btn-success fw-semibold px-3 py-2 d-inline-flex align-items-center gap-1.5"
              onClick={handleDownloadExcel}
              disabled={downloadingExcel}
            >
              <FileSpreadsheet size={15} />
              <span>{downloadingExcel ? 'Generating...' : 'Download Current Excel (.xlsx)'}</span>
            </button>
          </div>
        </div>

        {/* Monthly vs Yearly Switcher */}
        <div className="row g-3 mb-3">
          <div className="col-12 col-md-6">
            <button
              type="button"
              onClick={() => setReportPeriod('monthly')}
              className="w-100 text-start p-3 rounded-3 border d-flex align-items-start gap-3"
              style={{
                backgroundColor: reportPeriod === 'monthly' ? '#EFF6FF' : '#F8FAFC',
                borderColor: reportPeriod === 'monthly' ? '#2563EB' : '#E2E8F0',
                borderWidth: reportPeriod === 'monthly' ? '2px' : '1px'
              }}
            >
              <div className="p-2 rounded-2 bg-primary-subtle text-primary"><Calendar size={18} /></div>
              <div>
                <div className="fw-bold text-sa-charcoal">Monthly Reports</div>
                <div className="small text-muted">Actual transactions in the selected month &amp; year</div>
              </div>
            </button>
          </div>
          <div className="col-12 col-md-6">
            <button
              type="button"
              onClick={() => setReportPeriod('yearly')}
              className="w-100 text-start p-3 rounded-3 border d-flex align-items-start gap-3"
              style={{
                backgroundColor: reportPeriod === 'yearly' ? '#ECFDF5' : '#F8FAFC',
                borderColor: reportPeriod === 'yearly' ? '#16A34A' : '#E2E8F0',
                borderWidth: reportPeriod === 'yearly' ? '2px' : '1px'
              }}
            >
              <div className="p-2 rounded-2 bg-success-subtle text-success"><CalendarRange size={18} /></div>
              <div>
                <div className="fw-bold text-sa-charcoal">Yearly Reports</div>
                <div className="small text-muted">Calendar Year (Jan–Dec) or Financial Year (Apr–Mar)</div>
              </div>
            </button>
          </div>
        </div>

        {/* Report Category Pills */}
        <div className="mb-3 d-flex flex-wrap gap-2">
          {REPORT_CATEGORIES.map((cat) => {
            const active = reportType === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setReportType(cat.id)}
                className="btn btn-sm rounded-pill px-3 py-1.5 fw-semibold"
                style={{
                  fontSize: '12px',
                  backgroundColor: active ? '#8B1216' : '#FFFFFF',
                  color: active ? '#FFFFFF' : '#334155',
                  border: active ? '1px solid #8B1216' : '1px solid #CBD5E1'
                }}
              >
                {cat.label}
              </button>
            );
          })}
        </div>

        {/* Dependent Filters Bar */}
        <div className="p-3 rounded-3 border bg-light-subtle">
          <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-2">
            <div className="d-flex align-items-center gap-1.5 small fw-bold text-sa-charcoal">
              <Filter size={14} className="text-sa-primary" />
              <span>Report Filters (Backend Applied)</span>
            </div>
            <button type="button" className="btn btn-xs btn-outline-secondary d-inline-flex align-items-center gap-1" style={{ fontSize: '11px' }} onClick={handleResetFilters}>
              <RotateCcw size={12} /> Reset Filters
            </button>
          </div>

          <div className="row g-2 align-items-end">
            {reportPeriod === 'monthly' ? (
              <>
                <div className="col-6 col-sm-4 col-md-4 col-lg-3 col-xl-2" style={{ minWidth: '132px' }}>
                  <label className="form-label small fw-semibold mb-1">Month</label>
                  <select className="form-select form-select-sm" value={month} onChange={(e) => setMonth(e.target.value)}>
                    {MONTHS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
                  </select>
                </div>
                <div className="col-6 col-sm-4 col-md-2 col-lg-2 col-xl-2" style={{ minWidth: '96px' }}>
                  <label className="form-label small fw-semibold mb-1">Year</label>
                  <select className="form-select form-select-sm" value={year} onChange={(e) => setYear(e.target.value)}>
                    {yearOptions.map((y) => <option key={y} value={y}>{y}</option>)}
                  </select>
                </div>
              </>
            ) : (
              <>
                <div className="col-6 col-sm-4 col-md-3 col-lg-2">
                  <label className="form-label small fw-semibold mb-1">Year Type</label>
                  <select className="form-select form-select-sm" value={yearMode} onChange={(e) => setYearMode(e.target.value)}>
                    <option value="calendar">Calendar Year</option>
                    <option value="financial">Financial Year</option>
                  </select>
                </div>
                <div className="col-6 col-sm-4 col-md-2 col-lg-2">
                  <label className="form-label small fw-semibold mb-1">{yearMode === 'financial' ? 'FY' : 'Year'}</label>
                  {yearMode === 'financial' ? (
                    <select className="form-select form-select-sm" value={financialYear} onChange={(e) => setFinancialYear(e.target.value)}>
                      {financialYearOptions.map((fy) => <option key={fy} value={fy}>FY {fy}</option>)}
                    </select>
                  ) : (
                    <select className="form-select form-select-sm" value={year} onChange={(e) => setYear(e.target.value)}>
                      {yearOptions.map((y) => <option key={y} value={y}>{y}</option>)}
                    </select>
                  )}
                </div>
              </>
            )}

            <div className="col-12 col-sm-4 col-md-3 col-lg-3">
              <label className="form-label small fw-semibold mb-1">Branch</label>
              <select
                className="form-select form-select-sm"
                value={branchFilter}
                disabled={!isSuperAdmin && Boolean(fixedBranch)}
                onChange={(e) => { setBranchFilter(e.target.value); setFirmCode('ALL'); setStandardFilter('ALL'); }}
              >
                {!isSuperAdmin && fixedBranch ? (
                  <option value={fixedBranch}>{fixedBranch}</option>
                ) : (
                  <>
                    <option value="ALL">All Branches</option>
                    <option value="Mangalvar Peth">Mangalwar Peth</option>
                    <option value="Tarabai Park">Tarabai Park</option>
                  </>
                )}
              </select>
            </div>

            <div className="col-12 col-md-4 col-lg-5">
              <label className="form-label small fw-semibold mb-1">Firm Selection</label>
              <select className="form-select form-select-sm" value={firmCode} onChange={(e) => { setFirmCode(e.target.value); setStandardFilter('ALL'); }}>
                <option value="ALL">{branchFilter !== 'ALL' ? `All ${branchFilter} Firms` : 'All 4 Firms'}</option>
                {availableFirms.map((f) => (
                  <option key={f.firm_code} value={f.firm_code}>
                    {f.firm_name} — {f.branch === 'Mangalvar Peth' ? f.timing : f.standards.join(', ')}
                  </option>
                ))}
              </select>
            </div>

            <div className="col-6 col-sm-4 col-md-2">
              <label className="form-label small fw-semibold mb-1">Std</label>
              <select className="form-select form-select-sm" value={standardFilter} onChange={(e) => setStandardFilter(e.target.value)}>
                <option value="ALL">All</option>
                {availableStandards.map((std) => <option key={std} value={std}>{std}</option>)}
              </select>
            </div>

            <div className="col-6 col-sm-4 col-md-2">
              <label className="form-label small fw-semibold mb-1">Batch</label>
              <select className="form-select form-select-sm" value={batchFilter} onChange={(e) => setBatchFilter(e.target.value)}>
                <option value="ALL">All</option>
                <option value="PCM">PCM</option>
                <option value="PCB">PCB</option>
                <option value="PCMB">PCMB</option>
              </select>
            </div>

            <div className="col-12 col-sm-4 col-md-2">
              <label className="form-label small fw-semibold mb-1">Mode</label>
              <select className="form-select form-select-sm" value={paymentMode} onChange={(e) => setPaymentMode(e.target.value)}>
                <option value="ALL">All</option>
                <option value="Cash">Cash</option>
                <option value="Online">Online</option>
              </select>
            </div>

            {reportType === 'student_fees' && (
              <div className="col-6 col-md-2">
                <label className="form-label small fw-semibold mb-1">Fee Status</label>
                <select className="form-select form-select-sm" value={studentFeeStatus} onChange={(e) => setStudentFeeStatus(e.target.value)}>
                  <option value="ALL">All Statuses</option>
                  <option value="Fully Paid">Fully Paid</option>
                  <option value="Partially Paid">Partially Paid</option>
                  <option value="Unpaid">Unpaid</option>
                </select>
              </div>
            )}

            {reportType === 'teacher_salary' && (
              <div className="col-6 col-md-2">
                <label className="form-label small fw-semibold mb-1">Salary Status</label>
                <select className="form-select form-select-sm" value={teacherSalaryStatus} onChange={(e) => setTeacherSalaryStatus(e.target.value)}>
                  <option value="ALL">All Statuses</option>
                  <option value="Fully Paid">Fully Paid</option>
                  <option value="Partially Paid">Partially Paid</option>
                  <option value="Unpaid">Unpaid</option>
                </select>
              </div>
            )}

            {reportType === 'staff_salary' && (
              <div className="col-6 col-md-2">
                <label className="form-label small fw-semibold mb-1">Salary Status</label>
                <select className="form-select form-select-sm" value={staffSalaryStatus} onChange={(e) => setStaffSalaryStatus(e.target.value)}>
                  <option value="ALL">All Statuses</option>
                  <option value="Fully Paid">Fully Paid</option>
                  <option value="Partially Paid">Partially Paid</option>
                  <option value="Unpaid">Unpaid</option>
                </select>
              </div>
            )}

            <div className={`col-12 ${(reportType === 'student_fees' || reportType === 'teacher_salary' || reportType === 'staff_salary') ? 'col-md-4' : 'col-md-6'}`}>
              <label className="form-label small fw-semibold mb-1">Search Name / ID / Receipt</label>
              <div className="input-group input-group-sm">
                <input
                  type="text"
                  className="form-control"
                  placeholder="Name, ID, REC..."
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') handleGenerateReport(true); }}
                />
                <button type="button" className="btn btn-outline-secondary" onClick={() => handleGenerateReport(true)} title="Apply search">
                  <Search size={13} />
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Historical Data Reconciliation Alert */}
      {discrepancies.length > 0 && (
        <div className="p-3 bg-warning-subtle border border-warning rounded-3">
          <div className="d-flex align-items-center justify-content-between flex-wrap gap-2">
            <div className="d-flex align-items-center gap-2 text-warning-emphasis fw-semibold small">
              <AlertTriangle size={16} />
              <span>{discrepancies.length} Historical Data Reconciliation Notice(s) detected (verified receipts only are counted in totals).</span>
            </div>
            <button type="button" className="btn btn-xs btn-outline-warning text-dark fw-semibold" onClick={() => setShowDiscrepancies((v) => !v)}>
              {showDiscrepancies ? 'Hide Details' : 'Review Notices'}
            </button>
          </div>
          {showDiscrepancies && (
            <ul className="mb-0 mt-2 small text-dark ps-3">
              {discrepancies.map((d, i) => (
                <li key={i}><strong>[{d.type}] {d.entity}:</strong> {d.message}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Separate Excel Workbooks Bar (Monthly & Yearly) */}
      <div className="sa-card p-3.5 bg-white border rounded-4 shadow-xs">
        <div className="d-flex flex-column flex-md-row align-items-md-center justify-content-between gap-2 mb-2.5">
          <div className="d-flex align-items-center gap-2">
            <FileSpreadsheet size={17} className="text-success" />
            <span className="fw-bold text-sa-charcoal" style={{ fontSize: '13.5px' }}>Separate Excel Workbooks — Monthly &amp; Yearly</span>
          </div>
          <span className="text-muted small">Pre-computed INR totals (Protected-View safe) • Strict category isolation • Firm tabs included</span>
        </div>
        <div className="row g-2">
          {[
            { id: 'student_fees', title: 'Student Fee Collection Report' },
            { id: 'teacher_salary', title: 'Teacher Salary Report' },
            { id: 'staff_salary', title: 'Staff Salary Report' },
            { id: 'consolidated', title: 'Consolidated Financial Report' }
          ].map((item) => (
            <div key={item.id} className="col-12 col-sm-6 col-xl-3">
              <div className="p-2.5 border rounded-3 bg-light-subtle d-flex flex-column gap-2 h-100">
                <div className="fw-semibold text-sa-charcoal" style={{ fontSize: '12.5px' }}>{item.title}</div>
                <div className="d-flex gap-1.5">
                  <button
                    type="button"
                    className={`btn btn-xs flex-fill fw-semibold d-inline-flex align-items-center justify-content-center gap-1 ${reportPeriod === 'monthly' ? 'btn-outline-danger' : 'btn-outline-secondary'}`}
                    style={{ fontSize: '11.5px', padding: '4px 8px' }}
                    disabled={Boolean(downloadingKey)}
                    onClick={() => handleDownloadSpecificExcel(item.id, 'monthly')}
                  >
                    <FileSpreadsheet size={12} />
                    <span>{downloadingKey === `${item.id}_monthly` ? 'Exporting...' : 'Monthly .xlsx'}</span>
                  </button>
                  <button
                    type="button"
                    className={`btn btn-xs flex-fill fw-semibold d-inline-flex align-items-center justify-content-center gap-1 ${reportPeriod === 'yearly' ? 'btn-outline-success' : 'btn-outline-secondary'}`}
                    style={{ fontSize: '11.5px', padding: '4px 8px' }}
                    disabled={Boolean(downloadingKey)}
                    onClick={() => handleDownloadSpecificExcel(item.id, 'yearly')}
                  >
                    <FileSpreadsheet size={12} />
                    <span>{downloadingKey === `${item.id}_yearly` ? 'Exporting...' : 'Yearly .xlsx'}</span>
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Organized KPI Card Sections */}
      {showStudentSection && (() => {
        const payable = Number(summary.total_payable_fees || 0);
        const collected = Number(summary.total_fees_collected || 0);
        const collectionPct = payable > 0 ? Math.min(100, Math.round((collected / payable) * 100)) : 0;
        return (
          <div className="sa-card p-3.5 bg-white border rounded-4 shadow-xs">
            <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3 pb-2 border-bottom">
              <div className="d-flex align-items-center gap-2">
                <div className="p-1.5 rounded-2 bg-success-subtle text-success">
                  <GraduationCap size={17} />
                </div>
                <div>
                  <h6 className="fw-bold text-sa-charcoal m-0" style={{ fontSize: '13.5px' }}>
                    Student Fee Collection KPIs
                  </h6>
                  <span className="text-muted" style={{ fontSize: '11px' }}>
                    Enrollment status, fee structure, and mode-wise collection breakdown
                  </span>
                </div>
              </div>
              <div className="d-flex align-items-center gap-2">
                <span className="badge rounded-pill bg-success-subtle text-success border border-success-subtle px-2.5 py-1 fw-semibold" style={{ fontSize: '11px' }}>
                  Collection Rate: {collectionPct}%
                </span>
              </div>
            </div>

            {/* Row 1: 4 Student Count Cards */}
            <div className="row g-2.5 mb-2.5">
              {[
                { label: 'Registered Students', val: summary.total_students || 0, color: '#334155', bgTint: '#F1F5F9', icon: Users, isInt: true },
                { label: 'Fully Paid', val: summary.fully_paid_students || 0, color: '#16A34A', bgTint: '#DCFCE7', icon: CheckCircle2, isInt: true },
                { label: 'Partially Paid', val: summary.partially_paid_students || 0, color: '#D97706', bgTint: '#FEF3C7', icon: Clock, isInt: true },
                { label: 'Unpaid Students', val: summary.unpaid_students || 0, color: '#DC2626', bgTint: '#FEE2E2', icon: AlertTriangle, isInt: true }
              ].map((k) => (
                <div key={k.label} className="col-6 col-lg-3">
                  <KpiCard label={k.label} value={k.val} color={k.color} bgTint={k.bgTint} icon={k.icon} isInt={k.isInt} />
                </div>
              ))}
            </div>

            {/* Row 2: 4 Fee Structure & Dues Cards */}
            <div className="row g-2.5 mb-2.5">
              {[
                { label: 'Total Assigned Fees', val: summary.total_assigned_fees || 0, color: '#334155', bgTint: '#F1F5F9', icon: IndianRupee },
                { label: 'Approved Discounts', val: summary.total_approved_discounts || 0, color: '#7C3AED', bgTint: '#EDE9FE', icon: Percent },
                { label: 'Final Payable Fees', val: summary.total_payable_fees || 0, color: '#1D4ED8', bgTint: '#DBEAFE', icon: Wallet },
                { label: 'Total Pending Fees', val: summary.total_pending_fees || 0, color: '#DC2626', bgTint: '#FEE2E2', icon: TrendingDown }
              ].map((k) => (
                <div key={k.label} className="col-6 col-lg-3">
                  <KpiCard label={k.label} value={k.val} color={k.color} bgTint={k.bgTint} icon={k.icon} />
                </div>
              ))}
            </div>

            {/* Row 3: 3 Collection Mode Cards (Full-width symmetrical) */}
            <div className="row g-2.5">
              {[
                { label: 'Total Fees Collected', val: summary.total_fees_collected || 0, color: '#16A34A', bgTint: '#ECFDF5', icon: TrendingUp, hero: true },
                { label: 'Cash Collection', val: summary.total_cash_collection || 0, color: '#D97706', bgTint: '#FFFBEB', icon: Banknote, hero: true },
                { label: 'Online Collection', val: summary.total_online_collection || 0, color: '#2563EB', bgTint: '#EFF6FF', icon: Landmark, hero: true }
              ].map((k) => (
                <div key={k.label} className="col-12 col-md-4">
                  <KpiCard label={k.label} value={k.val} color={k.color} bgTint={k.bgTint} icon={k.icon} hero={k.hero} />
                </div>
              ))}
            </div>
          </div>
        );
      })()}

      {showTeacherSection && (
        <div className="sa-card p-3.5 bg-white border rounded-4 shadow-xs">
          <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3 pb-2 border-bottom">
            <div className="d-flex align-items-start gap-2">
              <div className="p-1.5 rounded-2 bg-danger-subtle text-danger flex-shrink-0 mt-0.5">
                <UserCheck size={17} />
              </div>
              <div style={{ minWidth: 0 }}>
                <h6 className="fw-bold text-sa-charcoal m-0" style={{ fontSize: '13.5px' }}>
                  Teacher Salary KPIs
                </h6>
                <span className="text-muted d-block" style={{ fontSize: '11px', lineHeight: 1.35 }}>
                  Faculty payroll obligations, cash/online disbursements, and pending dues
                </span>
              </div>
            </div>
          </div>
          <div className="row g-2.5">
            {[
              { label: 'Total Teachers', val: summary.total_teachers || 0, color: '#334155', bgTint: '#F1F5F9', icon: Users, isInt: true },
              { label: 'Salary Payable', val: summary.total_teacher_salary_payable || 0, color: '#1D4ED8', bgTint: '#DBEAFE', icon: Wallet },
              { label: 'Salary Paid (Total)', val: summary.total_teacher_salary_paid || 0, color: '#8B1216', bgTint: '#FEE2E2', icon: CreditCard },
              { label: 'Paid in Cash', val: summary.total_teacher_salary_cash || 0, color: '#D97706', bgTint: '#FEF3C7', icon: Banknote },
              { label: 'Paid Online', val: summary.total_teacher_salary_online || 0, color: '#2563EB', bgTint: '#DBEAFE', icon: Landmark },
              { label: 'Pending Teacher Salary', val: summary.total_pending_teacher_salary || 0, color: '#DC2626', bgTint: '#FEE2E2', icon: Clock }
            ].map((k) => (
              <div key={k.label} className="col-6 col-md-4 col-xl-2">
                <KpiCard label={k.label} value={k.val} color={k.color} bgTint={k.bgTint} icon={k.icon} isInt={k.isInt} />
              </div>
            ))}
          </div>
        </div>
      )}

      {showStaffSection && (
        <div className="sa-card p-3.5 bg-white border rounded-4 shadow-xs">
          <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3 pb-2 border-bottom">
            <div className="d-flex align-items-start gap-2">
              <div className="p-1.5 rounded-2 flex-shrink-0 mt-0.5" style={{ backgroundColor: '#EDE9FE', color: '#7C3AED' }}>
                <Briefcase size={17} />
              </div>
              <div style={{ minWidth: 0 }}>
                <h6 className="fw-bold text-sa-charcoal m-0" style={{ fontSize: '13.5px' }}>
                  Non-Teaching Staff Salary KPIs
                </h6>
                <span className="text-muted d-block" style={{ fontSize: '11px', lineHeight: 1.35 }}>
                  Administrative &amp; support staff payroll summary
                </span>
              </div>
            </div>
          </div>
          <div className="row g-2.5">
            {[
              { label: 'Total Staff Members', val: summary.total_staff || 0, color: '#334155', bgTint: '#F1F5F9', icon: Users, isInt: true },
              { label: 'Salary Payable', val: summary.total_staff_salary_payable || 0, color: '#1D4ED8', bgTint: '#DBEAFE', icon: Wallet },
              { label: 'Salary Paid (Total)', val: summary.total_staff_salary_paid || 0, color: '#7C3AED', bgTint: '#EDE9FE', icon: CreditCard },
              { label: 'Paid in Cash', val: summary.total_staff_salary_cash || 0, color: '#D97706', bgTint: '#FEF3C7', icon: Banknote },
              { label: 'Paid Online', val: summary.total_staff_salary_online || 0, color: '#2563EB', bgTint: '#DBEAFE', icon: Landmark },
              { label: 'Pending Staff Salary', val: summary.total_pending_staff_salary || 0, color: '#DC2626', bgTint: '#FEE2E2', icon: Clock }
            ].map((k) => (
              <div key={k.label} className="col-6 col-md-4 col-xl-2">
                <KpiCard label={k.label} value={k.val} color={k.color} bgTint={k.bgTint} icon={k.icon} isInt={k.isInt} />
              </div>
            ))}
          </div>
        </div>
      )}

      {showSummarySection && (
        <div className="sa-card p-3.5 bg-white border rounded-4 shadow-xs">
          <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3 pb-2 border-bottom">
            <div className="d-flex align-items-center gap-2">
              <div className="p-1.5 rounded-2 bg-primary-subtle text-primary">
                <Building2 size={17} />
              </div>
              <div>
                <h6 className="fw-bold text-sa-charcoal m-0" style={{ fontSize: '13.5px' }}>
                  Firm Financial Summary
                </h6>
                <span className="text-muted" style={{ fontSize: '11px' }}>
                  {reportData?.balance_label || 'Net Fee Collection After Salary Expenses'}
                </span>
              </div>
            </div>
            <span
              className={`badge rounded-pill px-2.5 py-1 fw-semibold border ${
                (summary.net_surplus || 0) >= 0
                  ? 'bg-success-subtle text-success border-success-subtle'
                  : 'bg-danger-subtle text-danger border-danger-subtle'
              }`}
              style={{ fontSize: '11px' }}
            >
              Net Balance: {fmtINR(summary.net_surplus || 0)}
            </span>
          </div>

          {/* Row 1: 3 Primary Financial Highlights */}
          <div className="row g-2.5 mb-2.5">
            {[
              { label: 'Total Income Received', val: summary.total_income || 0, color: '#16A34A', bgTint: '#ECFDF5', icon: TrendingUp },
              {
                label: 'Net Fee Collection After Salary',
                val: summary.net_surplus || 0,
                color: (summary.net_surplus || 0) >= 0 ? '#059669' : '#DC2626',
                bgTint: (summary.net_surplus || 0) >= 0 ? '#ECFDF5' : '#FEF2F2',
                icon: IndianRupee
              },
              {
                label: 'Expected After Pending Salary',
                val: summary.expected_surplus_after_pending_salary || 0,
                color: (summary.expected_surplus_after_pending_salary || 0) >= 0 ? '#0D9488' : '#DC2626',
                bgTint: (summary.expected_surplus_after_pending_salary || 0) >= 0 ? '#F0FDFA' : '#FEF2F2',
                icon: Wallet
              }
            ].map((k) => (
              <div key={k.label} className="col-12 col-md-4">
                <KpiCard label={k.label} value={k.val} color={k.color} bgTint={k.bgTint} icon={k.icon} hero />
              </div>
            ))}
          </div>

          {/* Row 2: 6 Expense & Movement Breakdown Cards */}
          <div className="row g-2.5">
            {[
              { label: 'Total Salary Expenses', val: summary.total_salary_expenses || 0, color: '#DC2626', bgTint: '#FEE2E2', icon: CreditCard },
              { label: 'Total Pending Salary', val: summary.total_pending_salary || 0, color: '#B45309', bgTint: '#FEF3C7', icon: Clock },
              { label: 'Cash Income / Expenses', val: `${fmtINR(summary.total_cash_collection)} / ${fmtINR(summary.total_cash_expenses)}`, color: '#D97706', bgTint: '#FEF3C7', icon: Banknote, raw: true },
              { label: 'Online Income / Expenses', val: `${fmtINR(summary.total_online_collection)} / ${fmtINR(summary.total_online_expenses)}`, color: '#2563EB', bgTint: '#DBEAFE', icon: Landmark, raw: true },
              { label: 'Net Cash Movement', val: summary.net_cash_movement || 0, color: '#334155', bgTint: '#F1F5F9', icon: ArrowDownLeft },
              { label: 'Net Online Movement', val: summary.net_online_movement || 0, color: '#334155', bgTint: '#F1F5F9', icon: ArrowUpRight }
            ].map((k) => (
              <div key={k.label} className="col-6 col-md-4 col-xl-2">
                <KpiCard label={k.label} value={k.val} color={k.color} bgTint={k.bgTint} icon={k.icon} raw={k.raw} />
              </div>
            ))}
          </div>

          {(summary.unallocated_teacher_salary_pending > 0 || summary.unallocated_staff_salary_pending > 0) && (
            <div className="small text-warning-emphasis mt-2.5 p-2 rounded-2 bg-warning-subtle border border-warning-subtle">
              <strong>Note:</strong> Unallocated pending salary obligations (no assigned firm): Teacher {fmtINR(summary.unallocated_teacher_salary_pending)}, Staff {fmtINR(summary.unallocated_staff_salary_pending)}.
            </div>
          )}
        </div>
      )}

      {/* VIEW 1 & 2: Complete 24-Row Consolidated Financial Matrix + Firm Cards */}
      {reportData && (reportType === 'consolidated' || reportType === 'firm_wise') && (
        <div className="sa-card p-3 p-md-4 bg-white border rounded-4 shadow-xs">
          <div className="d-flex flex-column flex-md-row justify-content-between align-items-md-center gap-2 mb-3">
            <h5 className="fw-bold text-sa-charcoal m-0 fs-6">
              Consolidated Firm-Wise Financial Matrix ({reportData.period_label})
            </h5>
            <div className="d-flex flex-wrap gap-2">
              <button type="button" className="btn btn-xs btn-outline-danger fw-semibold" disabled={Boolean(downloadingKey)} onClick={() => handleDownloadAllFirmsSeparately('monthly')}>
                All Firms Monthly (.xlsx)
              </button>
              <button type="button" className="btn btn-xs btn-success fw-semibold" disabled={Boolean(downloadingKey)} onClick={() => handleDownloadAllFirmsSeparately('yearly')}>
                All Firms Yearly (.xlsx)
              </button>
            </div>
          </div>
          <div className="table-responsive">
            <table className="table table-bordered table-hover table-sm align-middle mb-0" style={{ fontSize: '12.5px' }}>
              <thead className="table-light">
                <tr>
                  <th className="fw-bold">Financial Category</th>
                  {displayedFirms.map((f) => (
                    <th key={f.firm_code} className="text-end fw-bold">
                      {f.firm_name}
                      <div className="text-muted fw-normal" style={{ fontSize: '10.5px' }}>
                        {f.branch === 'Mangalvar Peth' ? f.timing : `${f.branch} • ${f.standards.join(', ')}`}
                      </div>
                    </th>
                  ))}
                  <th className="text-end fw-bold bg-warning-subtle">Combined Total</th>
                </tr>
              </thead>
              <tbody>
                {(reportData.consolidated_rows || []).map((row) => {
                  const isNet = row.category.includes('Net Financial Surplus') || row.category.includes('Expected Surplus');
                  const isSubtotal = ['Final Payable Fees', 'Total Fees Collected', 'Total Teacher Salary Paid', 'Total Staff Salary Paid', 'Total Salary Expenses', 'Total Income', 'Total Actual Expenses'].includes(row.category);
                  const rowClass = isNet ? 'table-success fw-bold' : (isSubtotal ? 'table-warning fw-bold' : '');
                  return (
                    <tr key={row.category} className={rowClass}>
                      <td className={isNet || isSubtotal ? 'fw-bold' : 'fw-semibold'}>{row.category}</td>
                      {displayedFirms.map((f) => {
                        const val = row[f.firm_code] ?? 0;
                        return (
                          <td key={f.firm_code} className={`text-end ${val < 0 ? 'text-danger' : ''}`}>
                            {row.is_currency === false ? Number(val).toLocaleString('en-IN') : fmtINR(val)}
                          </td>
                        );
                      })}
                      <td className={`text-end fw-bold bg-warning-subtle ${row.combined_total < 0 ? 'text-danger' : ''}`}>
                        {row.is_currency === false ? Number(row.combined_total).toLocaleString('en-IN') : fmtINR(row.combined_total)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {reportType === 'firm_wise' && (
            <div className="row g-3 mt-3">
              {displayedFirms.map((f) => {
                const b = reportData.by_firm?.[f.firm_code] || {};
                const y = reportData.yearly_by_firm?.[f.firm_code] || b;
                return (
                  <div key={f.firm_code} className="col-12 col-md-6">
                    <div className="p-3.5 border rounded-3 bg-light-subtle h-100 d-flex flex-column justify-content-between gap-2">
                      <div>
                        <div className="d-flex justify-content-between align-items-start mb-2 pb-2 border-bottom">
                          <div>
                            <h6 className="fw-bold text-sa-charcoal m-0">{f.display_name}</h6>
                            <span className="small text-muted">{f.timing} • {b.student_count || 0} Students</span>
                          </div>
                          <span className={`badge ${b.net_surplus >= 0 ? 'bg-success-subtle text-success' : 'bg-danger-subtle text-danger'}`}>
                            Net: {fmtINR(b.net_surplus)}
                          </span>
                        </div>
                        <div className="row g-1.5 small">
                          <div className="col-12 col-sm-6">Income (Cash / Online): <strong className="text-success">{fmtINR(b.fee_cash)} / {fmtINR(b.fee_online)}</strong></div>
                          <div className="col-12 col-sm-6">Pending Fees: <strong className="text-danger">{fmtINR(b.student_pending_fees)}</strong></div>
                          <div className="col-12 col-sm-6">Teacher Paid / Pending: <strong>{fmtINR(b.teacher_salary_total)} / {fmtINR(b.teacher_salary_pending)}</strong></div>
                          <div className="col-12 col-sm-6">Staff Paid / Pending: <strong>{fmtINR(b.staff_salary_total)} / {fmtINR(b.staff_salary_pending)}</strong></div>
                          <div className="col-12 col-sm-6">Expected After Pending: <strong>{fmtINR(b.expected_surplus_after_pending_salary)}</strong></div>
                          <div className="col-12 col-sm-6">Yearly Income / Exp: <strong>{fmtINR(y.fee_total)} / {fmtINR(y.total_salary_expense)}</strong></div>
                        </div>
                      </div>
                      <div className="d-flex gap-2 mt-2">
                        <button type="button" className="btn btn-xs btn-outline-danger flex-fill fw-semibold" disabled={Boolean(downloadingKey)} onClick={() => handleDownloadFirmSeparateExcel(f, 'monthly')}>
                          Monthly .xlsx
                        </button>
                        <button type="button" className="btn btn-xs btn-outline-success flex-fill fw-semibold" disabled={Boolean(downloadingKey)} onClick={() => handleDownloadFirmSeparateExcel(f, 'yearly')}>
                          Yearly .xlsx
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* VIEW 3: Separate Firm-Wise Student-Wise Fee Collection Report (18 columns, incl. Unpaid!) */}
      {reportData && reportType === 'student_fees' && (
        <div className="d-flex flex-column gap-3">
          {studentGroups.map(({ firm, rows }) => (
            <div key={firm.firm_code} className="sa-card p-4 bg-white border rounded-4 shadow-xs">
              <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
                <div>
                  <h5 className="fw-bold text-sa-charcoal m-0 fs-6">{firm.display_name} — Student-Wise Fee Collection</h5>
                  <span className="text-muted small">{firm.timing} • {rows.length} student(s) (includes Fully Paid, Partially Paid &amp; Unpaid)</span>
                </div>
                <button
                  type="button"
                  className="btn btn-xs btn-outline-success fw-semibold d-inline-flex align-items-center gap-1"
                  onClick={() => handleDownloadSpecificExcel('student_fees', reportPeriod)}
                  disabled={Boolean(downloadingKey)}
                >
                  <FileSpreadsheet size={13} /> Download Excel (.xlsx)
                </button>
              </div>
              <div className="table-responsive">
                <table className="table table-sm table-bordered table-hover align-middle mb-0" style={{ fontSize: '11.5px', whiteSpace: 'nowrap' }}>
                  <thead className="table-light">
                    <tr>
                      <th>Sr.</th>
                      <th>Student ID</th>
                      <th>Student Name</th>
                      <th>Admission</th>
                      <th>Branch</th>
                      <th>Firm</th>
                      <th>Std</th>
                      <th>Batch</th>
                      <th className="text-end">Assigned</th>
                      <th className="text-end">Discount</th>
                      <th className="text-end">Payable</th>
                      <th className="text-end">Cash Paid</th>
                      <th className="text-end">Online Paid</th>
                      <th className="text-end">Total Paid</th>
                      <th className="text-end">Pending</th>
                      <th className="text-end">Period Col.</th>
                      <th>Last Paid</th>
                      <th>Status</th>
                      <th>Details</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.length === 0 ? (
                      <tr><td colSpan={19} className="text-center text-muted py-4">No registered students under {firm.display_name} for the selected filters.</td></tr>
                    ) : rows.map((r, i) => (
                      <tr key={r.id}>
                        <td>{i + 1}</td>
                        <td className="font-monospace fw-semibold">{r.student_id}</td>
                        <td className="fw-semibold">{r.student_name}</td>
                        <td>{r.admission_date || '--'}</td>
                        <td>{r.branch}</td>
                        <td>{r.firm_name}</td>
                        <td>{r.standard}</td>
                        <td>{r.batch}</td>
                        <td className="text-end">{fmtINR(r.total_assigned_fees)}</td>
                        <td className="text-end text-muted">{fmtINR(r.approved_discount)}</td>
                        <td className="text-end fw-semibold">{fmtINR(r.final_payable_fees)}</td>
                        <td className="text-end">{fmtINR(r.cash_paid)}</td>
                        <td className="text-end">{fmtINR(r.online_paid)}</td>
                        <td className="text-end fw-bold text-success">{fmtINR(r.total_paid_fees)}</td>
                        <td className="text-end fw-bold text-danger">{fmtINR(r.pending_fees)}</td>
                        <td className="text-end fw-semibold text-primary">{fmtINR(r.period_collection)}</td>
                        <td>{r.last_payment_date}</td>
                        <td><span className={`badge ${statusBadgeClass(r.payment_status)}`}>{r.payment_status}</span></td>
                        <td>
                          <button type="button" className="btn btn-xs btn-outline-primary py-0 px-2 d-inline-flex align-items-center gap-1" onClick={() => setDetailModal({ kind: 'student', item: r })}>
                            <Eye size={12} /> View
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* VIEW 4: Separate Firm-Wise Teacher Salary Report */}
      {reportData && reportType === 'teacher_salary' && (
        <div className="d-flex flex-column gap-3">
          {teacherGroups.map(({ firm, rows }) => (
            <div key={firm.firm_code} className="sa-card p-4 bg-white border rounded-4 shadow-xs">
              <h5 className="fw-bold text-sa-charcoal mb-2 fs-6">{firm.display_name} — Teacher-Wise Salary Report ({rows.length})</h5>
              <div className="table-responsive">
                <table className="table table-sm table-bordered table-hover align-middle mb-0" style={{ fontSize: '11.5px', whiteSpace: 'nowrap' }}>
                  <thead className="table-light">
                    <tr>
                      <th>Sr.</th><th>Emp ID</th><th>Teacher Name</th><th>Designation</th><th>Branch</th>
                      <th>Assigned Firm</th><th>Paying Firm</th><th>Salary Month</th>
                      <th className="text-end">Net Payable</th><th className="text-end">Cash Paid</th>
                      <th className="text-end">Online Paid</th><th className="text-end">Total Paid</th>
                      <th className="text-end">Pending</th><th>Payment Date</th><th>Status</th><th>Details</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.length === 0 ? (
                      <tr><td colSpan={16} className="text-center text-muted py-4">No teacher salary records under {firm.display_name}.</td></tr>
                    ) : rows.map((r, i) => (
                      <tr key={r.id}>
                        <td>{i + 1}</td>
                        <td className="font-monospace">{r.employee_id}</td>
                        <td className="fw-semibold">{r.teacher_name}</td>
                        <td>{r.designation}</td>
                        <td>{r.branch}</td>
                        <td>{r.assigned_firm}</td>
                        <td>{r.paying_firm}</td>
                        <td>{r.salary_month}</td>
                        <td className="text-end fw-semibold">{fmtINR(r.net_payable)}</td>
                        <td className="text-end">{fmtINR(r.cash_paid)}</td>
                        <td className="text-end">{fmtINR(r.online_paid)}</td>
                        <td className="text-end fw-bold text-success">{fmtINR(r.period_total)}</td>
                        <td className="text-end fw-bold text-danger">{fmtINR(r.pending_salary)}</td>
                        <td>{r.payment_date}</td>
                        <td><span className={`badge ${statusBadgeClass(r.payment_status)}`}>{r.payment_status}</span></td>
                        <td>
                          <button type="button" className="btn btn-xs btn-outline-primary py-0 px-2 d-inline-flex align-items-center gap-1" onClick={() => setDetailModal({ kind: 'teacher', item: r })}>
                            <Eye size={12} /> View
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* VIEW 5: Separate Firm-Wise Staff Salary Report */}
      {reportData && reportType === 'staff_salary' && (
        <div className="d-flex flex-column gap-3">
          {staffGroups.map(({ firm, rows }) => (
            <div key={firm.firm_code} className="sa-card p-4 bg-white border rounded-4 shadow-xs">
              <h5 className="fw-bold text-sa-charcoal mb-2 fs-6">{firm.display_name} — Non-Teaching Staff Salary Report ({rows.length})</h5>
              <div className="table-responsive">
                <table className="table table-sm table-bordered table-hover align-middle mb-0" style={{ fontSize: '11.5px', whiteSpace: 'nowrap' }}>
                  <thead className="table-light">
                    <tr>
                      <th>Sr.</th><th>Emp ID</th><th>Staff Name</th><th>Designation</th><th>Branch</th>
                      <th>Assigned Firm</th><th>Paying Firm</th><th>Salary Month</th>
                      <th className="text-end">Net Payable</th><th className="text-end">Cash Paid</th>
                      <th className="text-end">Online Paid</th><th className="text-end">Total Paid</th>
                      <th className="text-end">Pending</th><th>Payment Date</th><th>Status</th><th>Details</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.length === 0 ? (
                      <tr><td colSpan={16} className="text-center text-muted py-4">No staff salary records under {firm.display_name}.</td></tr>
                    ) : rows.map((r, i) => (
                      <tr key={r.id}>
                        <td>{i + 1}</td>
                        <td className="font-monospace">{r.employee_id}</td>
                        <td className="fw-semibold">{r.staff_name}</td>
                        <td>{r.designation}</td>
                        <td>{r.branch}</td>
                        <td>{r.assigned_firm}</td>
                        <td>{r.paying_firm}</td>
                        <td>{r.salary_month}</td>
                        <td className="text-end fw-semibold">{fmtINR(r.net_payable)}</td>
                        <td className="text-end">{fmtINR(r.cash_paid)}</td>
                        <td className="text-end">{fmtINR(r.online_paid)}</td>
                        <td className="text-end fw-bold text-success">{fmtINR(r.period_total)}</td>
                        <td className="text-end fw-bold text-danger">{fmtINR(r.pending_salary)}</td>
                        <td>{r.payment_date}</td>
                        <td><span className={`badge ${statusBadgeClass(r.payment_status)}`}>{r.payment_status}</span></td>
                        <td>
                          <button type="button" className="btn btn-xs btn-outline-primary py-0 px-2 d-inline-flex align-items-center gap-1" onClick={() => setDetailModal({ kind: 'staff', item: r })}>
                            <Eye size={12} /> View
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* VIEW 6: Chronological Financial Transaction History */}
      {reportData && reportType === 'transaction_history' && (
        <div className="sa-card p-4 bg-white border rounded-4 shadow-xs">
          <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
            <div>
              <h5 className="fw-bold text-sa-charcoal m-0 fs-6 d-flex align-items-center gap-2">
                <History size={18} className="text-sa-primary" />
                Financial Transaction History ({reportData.transaction_history?.length || 0} entries)
              </h5>
              <span className="text-muted small">Cumulative net transaction movement (no opening balance configured)</span>
            </div>
            <button
              type="button"
              className="btn btn-sm btn-outline-success fw-semibold d-inline-flex align-items-center gap-1.5"
              onClick={() => handleDownloadSpecificExcel('transaction_history', reportPeriod)}
              disabled={Boolean(downloadingKey)}
            >
              <FileSpreadsheet size={14} /> Export Transaction History (.xlsx)
            </button>
          </div>
          <div className="table-responsive">
            <table className="table table-sm table-bordered table-hover align-middle mb-0" style={{ fontSize: '11.5px', whiteSpace: 'nowrap' }}>
              <thead className="table-light">
                <tr>
                  <th>Date &amp; Time (IST)</th><th>Firm</th><th>Branch</th><th>Type</th><th>Category</th>
                  <th>Name</th><th>Description</th><th>Ref / Receipt</th><th>Mode</th>
                  <th className="text-end">Incoming</th><th className="text-end">Outgoing</th>
                  <th>Status</th><th>Processed By</th><th className="text-end">Cumulative Net</th>
                </tr>
              </thead>
              <tbody>
                {(reportData.transaction_history || []).length === 0 ? (
                  <tr><td colSpan={14} className="text-center text-muted py-4">No financial transactions found in this period.</td></tr>
                ) : reportData.transaction_history.map((t) => (
                  <tr key={t.transaction_id}>
                    <td>{t.datetime}</td>
                    <td>{t.firm_name}</td>
                    <td>{t.branch}</td>
                    <td>{t.transaction_type}</td>
                    <td>{t.category}</td>
                    <td className="fw-semibold">{t.party_name}</td>
                    <td>{t.description}</td>
                    <td className="font-monospace">{t.reference}</td>
                    <td><span className={`badge ${t.payment_mode === 'Cash' ? 'bg-warning-subtle text-warning-emphasis' : 'bg-primary-subtle text-primary'}`}>{t.payment_mode}</span></td>
                    <td className="text-end text-success fw-semibold">
                      {t.incoming_amount > 0 ? <span className="d-inline-flex align-items-center gap-0.5"><ArrowDownLeft size={11} />{fmtINR(t.incoming_amount)}</span> : '₹ 0'}
                    </td>
                    <td className="text-end text-danger fw-semibold">
                      {t.outgoing_amount > 0 ? <span className="d-inline-flex align-items-center gap-0.5"><ArrowUpRight size={11} />{fmtINR(t.outgoing_amount)}</span> : '₹ 0'}
                    </td>
                    <td><span className={`badge ${statusBadgeClass(t.status)}`}>{t.status}</span></td>
                    <td>{t.processed_by}</td>
                    <td className={`text-end fw-bold ${t.cumulative_net_movement < 0 ? 'text-danger' : 'text-dark'}`}>{fmtINR(t.cumulative_net_movement)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* View Details Modal (Installment & Payout History) */}
      {detailModal && (
        <div className="modal d-block" tabIndex="-1" style={{ backgroundColor: 'rgba(15,23,42,0.55)' }} onClick={() => setDetailModal(null)}>
          <div className="modal-dialog modal-lg modal-dialog-centered modal-dialog-scrollable" onClick={(e) => e.stopPropagation()}>
            <div className="modal-content border-0 shadow-lg rounded-4">
              <div className="modal-header border-bottom">
                <h6 className="modal-title fw-bold">
                  {detailModal.kind === 'student'
                    ? `Fee Payment History — ${detailModal.item.student_name} (${detailModal.item.student_id})`
                    : `Salary Payment History — ${detailModal.item.employee_name} (${detailModal.item.employee_id})`}
                </h6>
                <button type="button" className="btn btn-sm btn-light rounded-circle p-1" onClick={() => setDetailModal(null)}><X size={16} /></button>
              </div>
              <div className="modal-body">
                <div className="table-responsive">
                  <table className="table table-sm table-bordered align-middle mb-0" style={{ fontSize: '12px' }}>
                    <thead className="table-light">
                      {detailModal.kind === 'student' ? (
                        <tr>
                          <th>Date</th><th>Receipt No</th><th>Receiving Firm</th><th>Mode</th><th>Ref</th><th className="text-end">Amount</th><th>Status</th><th>Collected By</th>
                        </tr>
                      ) : (
                        <tr>
                          <th>Date</th><th>Salary Month</th><th>Paying Firm</th><th>Mode</th><th>Ref</th><th className="text-end">Amount</th><th>Status</th><th>Remarks</th>
                        </tr>
                      )}
                    </thead>
                    <tbody>
                      {(detailModal.item.payment_history || []).length === 0 ? (
                        <tr><td colSpan={8} className="text-center text-muted py-3">No payment transactions recorded yet.</td></tr>
                      ) : (detailModal.item.payment_history || []).map((h, i) => (
                        <tr key={h.id || i}>
                          <td>{h.payment_date || '--'}</td>
                          <td className="font-monospace">{detailModal.kind === 'student' ? h.receipt_number : h.salary_month}</td>
                          <td>{detailModal.kind === 'student' ? h.receiving_firm : h.paying_firm}</td>
                          <td>{h.payment_mode_detail || h.payment_mode}</td>
                          <td className="font-monospace">{h.transaction_ref || '--'}</td>
                          <td className="text-end fw-bold">{fmtINR(h.amount)}</td>
                          <td><span className={`badge ${statusBadgeClass(h.status)}`}>{h.status}</span></td>
                          <td>{detailModal.kind === 'student' ? h.collected_by : (h.remarks || '--')}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
