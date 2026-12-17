import React, { useState, useEffect, useMemo } from 'react';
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
  Filter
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
  { id: 'teacher_salary', label: 'Teacher Salary Reports' },
  { id: 'staff_salary', label: 'Staff Salary Reports' },
  { id: 'student_fees', label: 'Student Fee Collection Reports' }
];

const fmtINR = (val) => `₹ ${Number(val || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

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
  const [reportPeriod, setReportPeriod] = useState(sharedPeriod?.reportPeriod || 'monthly'); // 'monthly' | 'yearly'
  const [month, setMonth] = useState(sharedPeriod?.month || String(now.getMonth() + 1));
  const [year, setYear] = useState(sharedPeriod?.year || String(now.getFullYear()));
  const [yearMode, setYearMode] = useState(sharedPeriod?.yearMode || 'calendar'); // 'calendar' | 'financial'
  const [financialYear, setFinancialYear] = useState(
    sharedPeriod?.financialYear || `${now.getFullYear()}-${String(now.getFullYear() + 1).slice(-2)}`
  );

  const [branchFilter, setBranchFilter] = useState(
    !isSuperAdmin && fixedBranch ? fixedBranch : (sharedBranch || 'ALL')
  );
  const [firmCode, setFirmCode] = useState(sharedFilters?.firmCode || 'ALL');
  const [standardFilter, setStandardFilter] = useState(sharedFilters?.standard || 'ALL');
  const [batchFilter, setBatchFilter] = useState(sharedFilters?.batch || 'ALL');
  const [paymentMode, setPaymentMode] = useState(sharedFilters?.paymentMode || 'ALL');
  const [reportType, setReportType] = useState('consolidated');

  // Sync upward whenever period filter changes
  useEffect(() => {
    if (onPeriodChange) {
      onPeriodChange({ reportPeriod, month, year, yearMode, financialYear });
    }
  }, [reportPeriod, month, year, yearMode, financialYear]);

  // Sync upward whenever dimension filters change
  useEffect(() => {
    if (onFiltersChange) {
      onFiltersChange({
        firmCode,
        standard: standardFilter,
        batch: batchFilter,
        paymentMode
      });
    }
  }, [firmCode, standardFilter, batchFilter, paymentMode]);

  useEffect(() => {
    if (onBranchChange && isSuperAdmin) {
      onBranchChange(branchFilter);
    }
  }, [branchFilter]);

  useEffect(() => {
    if (isSuperAdmin && sharedBranch && sharedBranch !== branchFilter) {
      setBranchFilter(sharedBranch);
      setFirmCode('ALL');
    }
  }, [sharedBranch]);

  // Sync downward if parent sharedPeriod or sharedFilters is updated externally
  useEffect(() => {
    if (!sharedPeriod) return;
    if (sharedPeriod.reportPeriod && sharedPeriod.reportPeriod !== reportPeriod && sharedPeriod.reportPeriod !== 'all') {
      setReportPeriod(sharedPeriod.reportPeriod);
    }
    if (sharedPeriod.month && sharedPeriod.month !== month) setMonth(sharedPeriod.month);
    if (sharedPeriod.year && sharedPeriod.year !== year) setYear(sharedPeriod.year);
    if (sharedPeriod.yearMode && sharedPeriod.yearMode !== yearMode) setYearMode(sharedPeriod.yearMode);
    if (sharedPeriod.financialYear && sharedPeriod.financialYear !== financialYear) {
      setFinancialYear(sharedPeriod.financialYear);
    }
  }, [
    sharedPeriod?.reportPeriod,
    sharedPeriod?.month,
    sharedPeriod?.year,
    sharedPeriod?.yearMode,
    sharedPeriod?.financialYear
  ]);

  useEffect(() => {
    if (!sharedFilters) return;
    if (sharedFilters.firmCode !== undefined && sharedFilters.firmCode !== firmCode) setFirmCode(sharedFilters.firmCode);
    if (sharedFilters.standard !== undefined && sharedFilters.standard !== standardFilter) setStandardFilter(sharedFilters.standard);
    if (sharedFilters.batch !== undefined && sharedFilters.batch !== batchFilter) setBatchFilter(sharedFilters.batch);
    if (sharedFilters.paymentMode !== undefined && sharedFilters.paymentMode !== paymentMode) setPaymentMode(sharedFilters.paymentMode);
  }, [
    sharedFilters?.firmCode,
    sharedFilters?.standard,
    sharedFilters?.batch,
    sharedFilters?.paymentMode
  ]);

  const [reportData, setReportData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [downloadingExcel, setDownloadingExcel] = useState(false);
  const [downloadingKey, setDownloadingKey] = useState(null);

  const yearOptions = useMemo(() => {
    const startYear = Math.min(2024, now.getFullYear() - 2);
    const endYear = now.getFullYear() + 15;
    const years = [];
    for (let y = startYear; y <= endYear; y++) {
      years.push(String(y));
    }
    return years;
  }, []);

  const financialYearOptions = useMemo(() => {
    const startYear = Math.min(2024, now.getFullYear() - 2);
    const endYear = now.getFullYear() + 15;
    const fys = [];
    for (let y = startYear; y <= endYear; y++) {
      fys.push(`${y}-${String(y + 1).slice(-2)}`);
    }
    return fys;
  }, []);

  const availableFirms = useMemo(() => {
    if (branchFilter === 'ALL') return FIRMS;
    const low = branchFilter.toLowerCase();
    return FIRMS.filter((f) =>
      low.includes('mangal') ? f.branch === 'Mangalvar Peth' : f.branch === 'Tarabai Park'
    );
  }, [branchFilter]);

  const displayedFirms = useMemo(() => {
    if (firmCode !== 'ALL') {
      const matched = availableFirms.filter((f) => f.firm_code === firmCode);
      if (matched.length > 0) return matched;
    }
    return availableFirms;
  }, [availableFirms, firmCode]);

  const buildQueryParams = () => ({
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
    report_type: reportType
  });

  const handleGenerateReport = async (silent = false) => {
    setLoading(true);
    try {
      const data = await reportService.getFirmFinancialReport(buildQueryParams());
      setReportData(data);
      if (!silent) {
        toast.success(`Generated ${data.period_label} Financial Report from live database records.`);
      }
    } catch (err) {
      console.error('Failed to generate financial report:', err);
      if (!silent) {
        toast.error(err.response?.data?.detail || 'Failed to generate firm financial report.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleDownloadExcel = async () => {
    setDownloadingExcel(true);
    try {
      await reportService.downloadFirmFinancialExcel(buildQueryParams());
      toast.success('Multi-sheet Firm Financial Excel workbook (.xlsx) downloaded!');
    } catch (err) {
      console.error('Excel export failed:', err);
      toast.error(err.response?.data?.detail || 'Failed to download financial Excel report.');
    } finally {
      setDownloadingExcel(false);
    }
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
      const labelMap = {
        teacher_salary: 'Teacher Salary',
        staff_salary: 'Staff Salary',
        student_fees: 'Student Fee Collection',
        consolidated: 'Consolidated Financial'
      };
      toast.success(`Downloaded ${savedName || `${targetPeriod === 'monthly' ? 'Monthly' : 'Yearly'} ${labelMap[targetType] || ''} Excel (.xlsx)`}!`);
    } catch (err) {
      console.error('Specific Excel export failed:', err);
      toast.error(err.response?.data?.detail || 'Failed to download Excel report.');
    } finally {
      setDownloadingKey(null);
    }
  };

  const handleDownloadFirmSeparateExcel = async (targetFirmObj, targetPeriod) => {
    const key = `firm_${targetFirmObj.firm_code}_${targetPeriod}`;
    setDownloadingKey(key);
    try {
      const params = {
        ...buildQueryParams(),
        firm_code: targetFirmObj.firm_code,
        branch: targetFirmObj.branch,
        report_period: targetPeriod,
        report_type: 'firm_wise',
        month: targetPeriod === 'monthly' ? month : undefined,
        year_mode: targetPeriod === 'yearly' ? yearMode : 'calendar',
        financial_year: targetPeriod === 'yearly' && yearMode === 'financial' ? financialYear : undefined
      };
      const savedName = await reportService.downloadFirmFinancialExcel(params);
      toast.success(
        `Downloaded ${savedName || `${targetPeriod === 'monthly' ? 'Monthly' : 'Yearly'} Excel for ${targetFirmObj.display_name}`}!`
      );
    } catch (err) {
      console.error('Firm separate Excel export failed:', err);
      toast.error(err.response?.data?.detail || `Failed to export Excel for ${targetFirmObj.display_name}.`);
    } finally {
      setDownloadingKey(null);
    }
  };

  const handleDownloadAllFirmsSeparately = async (targetPeriod) => {
    const key = `all_firms_separate_${targetPeriod}`;
    setDownloadingKey(key);
    try {
      const targetFirms = availableFirms;
      toast.info(`Preparing ${targetFirms.length} separate ${targetPeriod} Excel files (1 per firm)...`);
      for (let i = 0; i < targetFirms.length; i++) {
        const f = targetFirms[i];
        const params = {
          ...buildQueryParams(),
          firm_code: f.firm_code,
          branch: f.branch,
          report_period: targetPeriod,
          report_type: 'firm_wise',
          month: targetPeriod === 'monthly' ? month : undefined,
          year_mode: targetPeriod === 'yearly' ? yearMode : 'calendar',
          financial_year: targetPeriod === 'yearly' && yearMode === 'financial' ? financialYear : undefined
        };
        await reportService.downloadFirmFinancialExcel(params);
        if (i < targetFirms.length - 1) {
          await new Promise((r) => setTimeout(r, 450));
        }
      }
      toast.success(`Downloaded ${targetFirms.length} separate ${targetPeriod} Excel workbooks!`);
    } catch (err) {
      console.error('Batch separate firm Excel export failed:', err);
      toast.error(err.response?.data?.detail || err.message || 'Failed to download separate firm Excel files.');
    } finally {
      setDownloadingKey(null);
    }
  };

  const handleDownloadSeparateByFilter = async (dimension) => {
    const key = `split_filter_${dimension}`;
    setDownloadingKey(key);
    try {
      const base = buildQueryParams();
      let slices = [];

      if (dimension === 'branch') {
        const branches = isSuperAdmin && (!fixedBranch || fixedBranch === 'ALL')
          ? ['Mangalvar Peth', 'Tarabai Park']
          : [branchFilter !== 'ALL' ? branchFilter : (fixedBranch || 'Tarabai Park')];
        slices = branches.map((br) => ({ ...base, branch: br, firm_code: 'ALL' }));
      } else if (dimension === 'firm') {
        slices = availableFirms.map((f) => ({ ...base, branch: f.branch, firm_code: f.firm_code }));
      } else if (dimension === 'standard') {
        slices = ['11th', '12th'].map((std) => ({ ...base, standard: std }));
      } else if (dimension === 'batch') {
        slices = ['PCM', 'PCB', 'PCMB'].map((bt) => ({ ...base, batch: bt }));
      } else if (dimension === 'mode') {
        slices = ['Cash', 'Online'].map((md) => ({ ...base, payment_mode: md }));
      } else if (dimension === 'category') {
        slices = ['teacher_salary', 'staff_salary', 'student_fees', 'consolidated'].map((rt) => ({
          ...base,
          report_type: rt
        }));
      }

      if (slices.length === 0) return;
      toast.info(`Preparing ${slices.length} separate Excel files by ${dimension}...`);
      for (let i = 0; i < slices.length; i++) {
        await reportService.downloadFirmFinancialExcel(slices[i]);
        if (i < slices.length - 1) {
          await new Promise((r) => setTimeout(r, 450));
        }
      }
      toast.success(`Downloaded ${slices.length} separate Excel files (split by ${dimension})!`);
    } catch (err) {
      console.error(`Split export by ${dimension} failed:`, err);
      toast.error(err.response?.data?.detail || err.message || `Failed to export separate Excel files by ${dimension}.`);
    } finally {
      setDownloadingKey(null);
    }
  };

  useEffect(() => {
    handleGenerateReport(true);
  }, [
    reportPeriod,
    month,
    year,
    yearMode,
    financialYear,
    branchFilter,
    firmCode,
    standardFilter,
    batchFilter,
    paymentMode,
    reportType
  ]);

  const summary = reportData?.summary || {
    total_fees_collected: 0,
    total_cash_collection: 0,
    total_online_collection: 0,
    total_teacher_salary_paid: 0,
    total_staff_salary_paid: 0,
    total_salary_expenses: 0,
    net_surplus: 0
  };

  return (
    <div className="d-flex flex-column gap-4">
      {/* Section Header */}
      <div className="sa-card p-4 bg-white border rounded-4 shadow-xs">
        <div className="d-flex flex-column flex-lg-row justify-content-between align-items-lg-center gap-3 mb-3 pb-3 border-bottom">
          <div>
            <div className="d-flex align-items-center gap-2 flex-wrap">
              <Building2 size={20} className="text-sa-primary" />
              <h4 className="fw-bold text-sa-charcoal m-0 fs-5">
                Firm-wise Financial Management &amp; Reports
              </h4>
              {reportData?.period_label && (
                <span className="badge rounded-pill bg-danger-subtle text-danger border border-danger-subtle fw-semibold">
                  {reportData.period_label}
                </span>
              )}
            </div>
            <span className="text-muted small d-block mt-1">
              {branchFilter !== 'ALL'
                ? `${branchFilter} branch firms (${displayedFirms.map((f) => f.firm_name).join(' & ')}) — live database ledgers & Excel exports`
                : 'Four independent accounting firms across Mangalwar Peth & Tarabai Park — live database ledgers & 5-sheet Excel exports'}
            </span>
          </div>

          <div className="d-flex flex-wrap gap-2">
            <button
              type="button"
              className="btn btn-sm btn-primary fw-semibold px-3 py-2 d-inline-flex align-items-center gap-1.5 shadow-xs"
              style={{ backgroundColor: '#8B1216', borderColor: '#8B1216' }}
              onClick={() => handleGenerateReport(false)}
              disabled={loading}
            >
              <RefreshCw size={14} className={loading ? 'spinner-border spinner-border-sm p-0 m-0 border-2' : ''} />
              <span>{loading ? 'Generating...' : 'Generate Report'}</span>
            </button>
            <button
              type="button"
              className="btn btn-sm btn-success fw-semibold px-3 py-2 d-inline-flex align-items-center gap-1.5 shadow-xs"
              onClick={handleDownloadExcel}
              disabled={downloadingExcel}
            >
              <FileSpreadsheet size={15} />
              <span>{downloadingExcel ? 'Preparing Excel...' : 'Download Excel (.xlsx)'}</span>
            </button>
          </div>
        </div>

        {/* Monthly Reports vs Yearly Reports Switcher Cards */}
        <div className="row g-3 mb-3">
          <div className="col-12 col-md-6">
            <button
              type="button"
              onClick={() => setReportPeriod('monthly')}
              className="w-100 text-start p-3 rounded-3 border transition-all d-flex align-items-start gap-3"
              style={{
                backgroundColor: reportPeriod === 'monthly' ? '#EFF6FF' : '#F8FAFC',
                borderColor: reportPeriod === 'monthly' ? '#2563EB' : '#E2E8F0',
                borderWidth: reportPeriod === 'monthly' ? '2px' : '1px'
              }}
            >
              <div className="p-2 rounded-2 bg-primary-subtle text-primary">
                <Calendar size={18} />
              </div>
              <div>
                <div className="fw-bold text-sa-charcoal">Monthly Reports</div>
                <div className="small text-muted">Select month, year and firm for monthly fee &amp; salary breakdown</div>
              </div>
            </button>
          </div>
          <div className="col-12 col-md-6">
            <button
              type="button"
              onClick={() => setReportPeriod('yearly')}
              className="w-100 text-start p-3 rounded-3 border transition-all d-flex align-items-start gap-3"
              style={{
                backgroundColor: reportPeriod === 'yearly' ? '#ECFDF5' : '#F8FAFC',
                borderColor: reportPeriod === 'yearly' ? '#16A34A' : '#E2E8F0',
                borderWidth: reportPeriod === 'yearly' ? '2px' : '1px'
              }}
            >
              <div className="p-2 rounded-2 bg-success-subtle text-success">
                <CalendarRange size={18} />
              </div>
              <div>
                <div className="fw-bold text-sa-charcoal">Yearly Reports</div>
                <div className="small text-muted">Select Financial Year or Calendar Year and firm for annual audit</div>
              </div>
            </button>
          </div>
        </div>

        {/* Report Categories Pills */}
        <div className="mb-3">
          <div className="small fw-bold text-muted text-uppercase mb-2" style={{ fontSize: '11px', letterSpacing: '0.04em' }}>
            Report Categories
          </div>
          <div className="d-flex flex-wrap gap-2">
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
        </div>

        {/* Comprehensive Filters Grid */}
        <div className="p-3 rounded-3 border bg-light-subtle">
          <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-2">
            <div className="d-flex align-items-center gap-1.5 small fw-bold text-sa-charcoal">
              <Filter size={14} className="text-sa-primary" />
              <span>Report Filters</span>
            </div>
            {(firmCode !== 'ALL' || standardFilter !== 'ALL' || batchFilter !== 'ALL' || paymentMode !== 'ALL') && (
              <div className="d-flex align-items-center gap-1.5 flex-wrap">
                <span className="badge bg-danger-subtle text-danger border border-danger-subtle" style={{ fontSize: '11px' }}>
                  Active:{' '}
                  {[
                    firmCode !== 'ALL' ? availableFirms.find((f) => f.firm_code === firmCode)?.firm_name || firmCode : null,
                    standardFilter !== 'ALL' ? standardFilter : null,
                    batchFilter !== 'ALL' ? batchFilter : null,
                    paymentMode !== 'ALL' ? paymentMode : null
                  ]
                    .filter(Boolean)
                    .join(' • ')}
                </span>
                <button
                  type="button"
                  className="btn btn-link btn-sm p-0 text-decoration-none text-muted fw-semibold"
                  style={{ fontSize: '11px' }}
                  onClick={() => {
                    setFirmCode('ALL');
                    setStandardFilter('ALL');
                    setBatchFilter('ALL');
                    setPaymentMode('ALL');
                  }}
                >
                  Reset
                </button>
              </div>
            )}
          </div>
          <div className="d-flex flex-wrap gap-2.5 align-items-end">
            {reportPeriod === 'monthly' ? (
              <>
                <div style={{ flex: '1 1 130px', minWidth: '120px' }}>
                  <label className="form-label small fw-semibold mb-1">Month</label>
                  <select className="form-select form-select-sm" value={month} onChange={(e) => setMonth(e.target.value)}>
                    {MONTHS.map((m) => (
                      <option key={m.value} value={m.value}>{m.label}</option>
                    ))}
                  </select>
                </div>
                <div style={{ flex: '1 1 105px', minWidth: '100px' }}>
                  <label className="form-label small fw-semibold mb-1">Year</label>
                  <select className="form-select form-select-sm" value={year} onChange={(e) => setYear(e.target.value)}>
                    {yearOptions.map((y) => (
                      <option key={y} value={y}>{y}</option>
                    ))}
                  </select>
                </div>
              </>
            ) : (
              <>
                <div style={{ flex: '1.2 1 150px', minWidth: '140px' }}>
                  <label className="form-label small fw-semibold mb-1">Year Type</label>
                  <select className="form-select form-select-sm" value={yearMode} onChange={(e) => setYearMode(e.target.value)}>
                    <option value="calendar">Calendar Year</option>
                    <option value="financial">Financial Year (Apr–Mar)</option>
                  </select>
                </div>
                <div style={{ flex: '1 1 125px', minWidth: '115px' }}>
                  <label className="form-label small fw-semibold mb-1">
                    {yearMode === 'financial' ? 'Financial Year' : 'Calendar Year'}
                  </label>
                  {yearMode === 'financial' ? (
                    <select className="form-select form-select-sm" value={financialYear} onChange={(e) => setFinancialYear(e.target.value)}>
                      {financialYearOptions.map((fy) => (
                        <option key={fy} value={fy}>FY {fy}</option>
                      ))}
                    </select>
                  ) : (
                    <select className="form-select form-select-sm" value={year} onChange={(e) => setYear(e.target.value)}>
                      {yearOptions.map((y) => (
                        <option key={y} value={y}>{y}</option>
                      ))}
                    </select>
                  )}
                </div>
              </>
            )}

            <div style={{ flex: '1.2 1 150px', minWidth: '140px' }}>
              <label className="form-label small fw-semibold mb-1">Branch</label>
              <select
                className="form-select form-select-sm"
                value={branchFilter}
                disabled={!isSuperAdmin && Boolean(fixedBranch)}
                onChange={(e) => {
                  setBranchFilter(e.target.value);
                  setFirmCode('ALL');
                }}
              >
                {!isSuperAdmin && fixedBranch ? (
                  <option value={fixedBranch}>{fixedBranch}</option>
                ) : (
                  <>
                    <option value="ALL">All Branches</option>
                    <option value="Mangalvar Peth">Mangalvar Peth</option>
                    <option value="Tarabai Park">Tarabai Park</option>
                  </>
                )}
              </select>
            </div>

            <div style={{ flex: '1.8 1 210px', minWidth: '190px' }}>
              <label className="form-label small fw-semibold mb-1">Firm Selection</label>
              <select className="form-select form-select-sm" value={firmCode} onChange={(e) => setFirmCode(e.target.value)}>
                <option value="ALL">
                  {branchFilter !== 'ALL' ? `All ${branchFilter} Firms` : 'All Firms'}
                </option>
                {availableFirms.map((f) => (
                  <option key={f.firm_code} value={f.firm_code}>{f.display_name}</option>
                ))}
              </select>
            </div>

            <div style={{ flex: '0.8 1 95px', minWidth: '92px' }}>
              <label className="form-label small fw-semibold mb-1">Std</label>
              <select className="form-select form-select-sm" value={standardFilter} onChange={(e) => setStandardFilter(e.target.value)}>
                <option value="ALL">All</option>
                <option value="11th">11th</option>
                <option value="12th">12th</option>
              </select>
            </div>

            <div style={{ flex: '0.9 1 105px', minWidth: '100px' }}>
              <label className="form-label small fw-semibold mb-1">Batch</label>
              <select className="form-select form-select-sm" value={batchFilter} onChange={(e) => setBatchFilter(e.target.value)}>
                <option value="ALL">All</option>
                <option value="PCM">PCM</option>
                <option value="PCB">PCB</option>
                <option value="PCMB">PCMB</option>
              </select>
            </div>

            <div style={{ flex: '0.9 1 105px', minWidth: '100px' }}>
              <label className="form-label small fw-semibold mb-1">Mode</label>
              <select className="form-select form-select-sm" value={paymentMode} onChange={(e) => setPaymentMode(e.target.value)}>
                <option value="ALL">All</option>
                <option value="Cash">Cash</option>
                <option value="Online">Online</option>
              </select>
            </div>
          </div>
        </div>
      </div>

      {/* Dedicated Separate Excel Exports Bar (Monthly & Yearly across All Categories) */}
      <div className="sa-card p-3.5 bg-white border rounded-4 shadow-xs">
        <div className="d-flex flex-column flex-md-row align-items-md-center justify-content-between gap-2 mb-2.5">
          <div className="d-flex align-items-center gap-2">
            <FileSpreadsheet size={17} className="text-success" />
            <span className="fw-bold text-sa-charcoal" style={{ fontSize: '13.5px' }}>
              Separate Excel Workbooks — Monthly &amp; Yearly
            </span>
          </div>
          <span className="text-muted small">
            Each workbook includes Consolidated Summary, Monthly Breakdown, dedicated category sheets &amp; {branchFilter !== 'ALL' ? branchFilter : 'all scoped'} firm sheets
          </span>
        </div>
        <div className="row g-2">
          {[
            { id: 'teacher_salary', title: 'Teacher Salary Report' },
            { id: 'staff_salary', title: 'Staff Salary Report' },
            { id: 'student_fees', title: 'Student Fee Collection Report' },
            { id: 'consolidated', title: 'Consolidated Financial Report' }
          ].map((item) => (
            <div key={item.id} className="col-12 col-sm-6 col-xl-3">
              <div className="p-2.5 border rounded-3 bg-light-subtle d-flex flex-column gap-2 h-100">
                <div className="fw-semibold text-sa-charcoal" style={{ fontSize: '12.5px' }}>{item.title}</div>
                <div className="d-flex gap-1.5">
                  <button
                    type="button"
                    className={`btn btn-xs flex-fill fw-semibold d-inline-flex align-items-center justify-content-center gap-1 ${reportPeriod === 'monthly' ? 'btn-outline-danger' : 'btn-outline-secondary'
                      }`}
                    style={{ fontSize: '11.5px', padding: '4px 8px' }}
                    disabled={Boolean(downloadingKey)}
                    onClick={() => handleDownloadSpecificExcel(item.id, 'monthly')}
                  >
                    <FileSpreadsheet size={12} />
                    <span>{downloadingKey === `${item.id}_monthly` ? 'Exporting...' : 'Monthly .xlsx'}</span>
                  </button>
                  <button
                    type="button"
                    className={`btn btn-xs flex-fill fw-semibold d-inline-flex align-items-center justify-content-center gap-1 ${reportPeriod === 'yearly' ? 'btn-outline-success' : 'btn-outline-secondary'
                      }`}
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

        {/* Download Separate Excel Files By Every Filter Dimension */}
        <div className="mt-3 pt-3 border-top">
          <div className="d-flex flex-column flex-md-row align-items-md-center justify-content-between gap-2 mb-2">
            <span className="fw-bold text-sa-charcoal" style={{ fontSize: '12.5px' }}>
              Download Separate Excel Files By Filter ({reportPeriod === 'monthly' ? 'Monthly' : 'Yearly'} • {REPORT_CATEGORIES.find((c) => c.id === reportType)?.label || reportType}):
            </span>
            <span className="text-muted" style={{ fontSize: '11px' }}>
              Generates individual .xlsx files for each value in the chosen filter
            </span>
          </div>
          <div className="d-flex flex-wrap gap-2">
            {[
              { id: 'firm', label: `Each Firm Separately (${availableFirms.length} files)` },
              ...(isSuperAdmin && (!fixedBranch || fixedBranch === 'ALL')
                ? [{ id: 'branch', label: 'Each Branch Separately (MP & TP)' }]
                : []),
              { id: 'standard', label: 'Each Std Separately (11th & 12th)' },
              { id: 'batch', label: 'Each Batch Separately (PCM, PCB, PCMB)' },
              { id: 'mode', label: 'Each Mode Separately (Cash & Online)' },
              { id: 'category', label: 'All 4 Categories Separately' }
            ].map((btn) => (
              <button
                key={btn.id}
                type="button"
                className="btn btn-xs btn-outline-primary fw-semibold d-inline-flex align-items-center gap-1.5"
                style={{ fontSize: '11.5px', padding: '5px 10px' }}
                disabled={Boolean(downloadingKey)}
                onClick={() => handleDownloadSeparateByFilter(btn.id)}
              >
                <FileSpreadsheet size={12} />
                <span>{downloadingKey === `split_filter_${btn.id}` ? 'Downloading...' : btn.label}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Dedicated Separate Excel Files Per Firm (Fees Collected vs Salary Disbursed — Monthly & Yearly) */}
      <div className="sa-card p-3.5 bg-white border rounded-4 shadow-xs">
        <div className="d-flex flex-column flex-lg-row align-items-lg-center justify-content-between gap-2 mb-3">
          <div>
            <div className="d-flex align-items-center gap-2">
              <Building2 size={17} className="text-sa-primary" />
              <span className="fw-bold text-sa-charcoal" style={{ fontSize: '13.8px' }}>
                Separate Firm-wise Excel Files — Monthly &amp; Yearly (Fee Collected vs Salary Disbursed)
              </span>
            </div>
            <span className="text-muted small d-block mt-0.5">
              Download an individual sophisticated Excel (.xlsx) file per firm with Period &amp; Yearly Total Collected, Salary Disbursed from that firm, Monthly Ledger, and Cash Handover details.
            </span>
          </div>
          <div className="d-flex flex-wrap gap-2">
            <button
              type="button"
              className="btn btn-sm btn-outline-danger fw-semibold d-inline-flex align-items-center gap-1.5"
              disabled={Boolean(downloadingKey)}
              onClick={() => handleDownloadAllFirmsSeparately('monthly')}
            >
              <FileSpreadsheet size={14} />
              <span>
                {downloadingKey === 'all_firms_separate_monthly'
                  ? 'Downloading Monthly...'
                  : `All ${availableFirms.length} Firms Monthly (.xlsx)`}
              </span>
            </button>
            <button
              type="button"
              className="btn btn-sm btn-success fw-semibold d-inline-flex align-items-center gap-1.5"
              disabled={Boolean(downloadingKey)}
              onClick={() => handleDownloadAllFirmsSeparately('yearly')}
            >
              <FileSpreadsheet size={14} />
              <span>
                {downloadingKey === 'all_firms_separate_yearly'
                  ? 'Downloading Yearly...'
                  : `All ${availableFirms.length} Firms Yearly (.xlsx)`}
              </span>
            </button>
          </div>
        </div>

        <div className="row g-2.5">
          {availableFirms.map((f) => {
            const bPeriod = reportData?.by_firm?.[f.firm_code] || {};
            const bYearly = reportData?.yearly_by_firm?.[f.firm_code] || bPeriod;
            const periodFees = Number(bPeriod.fee_total || 0);
            const periodSal = Number(bPeriod.total_salary_expense || 0);
            const yearlyFees = Number(bYearly.fee_total || 0);
            const yearlySal = Number(bYearly.total_salary_expense || 0);
            const mKey = `firm_${f.firm_code}_monthly`;
            const yKey = `firm_${f.firm_code}_yearly`;

            return (
              <div key={f.firm_code} className="col-12 col-md-6 col-xl-3">
                <div className="p-3 border rounded-3 bg-light-subtle h-100 d-flex flex-column justify-content-between gap-2">
                  <div>
                    <div className="fw-bold text-sa-charcoal" style={{ fontSize: '12.8px' }}>
                      {f.firm_name}
                    </div>
                    <div className="text-muted mb-2" style={{ fontSize: '11px' }}>
                      {f.branch} • {f.timing}
                    </div>
                    <div className="p-2 rounded-2 bg-white border mb-1.5" style={{ fontSize: '11.2px' }}>
                      <div className="d-flex justify-content-between">
                        <span className="text-muted">Period Collected:</span>
                        <strong className="text-success">{fmtINR(periodFees)}</strong>
                      </div>
                      <div className="d-flex justify-content-between">
                        <span className="text-muted">Period Salary Paid:</span>
                        <strong className="text-danger">{fmtINR(periodSal)}</strong>
                      </div>
                    </div>
                    <div className="p-2 rounded-2 bg-white border" style={{ fontSize: '11.2px' }}>
                      <div className="fw-semibold text-sa-charcoal mb-0.5" style={{ fontSize: '10.5px' }}>
                        Yearly Total ({reportData?.year_label || year}):
                      </div>
                      <div className="d-flex justify-content-between">
                        <span className="text-muted">Yearly Collected:</span>
                        <strong className="text-success">{fmtINR(yearlyFees)}</strong>
                      </div>
                      <div className="d-flex justify-content-between">
                        <span className="text-muted">Yearly Disbursed:</span>
                        <strong className="text-danger">{fmtINR(yearlySal)}</strong>
                      </div>
                    </div>
                  </div>
                  <div className="d-flex gap-1.5 mt-1">
                    <button
                      type="button"
                      className="btn btn-xs flex-fill fw-semibold btn-outline-danger d-inline-flex align-items-center justify-content-center gap-1"
                      style={{ fontSize: '11.2px', padding: '5px 8px' }}
                      disabled={Boolean(downloadingKey)}
                      onClick={() => handleDownloadFirmSeparateExcel(f, 'monthly')}
                    >
                      <FileSpreadsheet size={12} />
                      <span>{downloadingKey === mKey ? 'Exporting...' : 'Monthly .xlsx'}</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn-xs flex-fill fw-semibold btn-outline-success d-inline-flex align-items-center justify-content-center gap-1"
                      style={{ fontSize: '11.2px', padding: '5px 8px' }}
                      disabled={Boolean(downloadingKey)}
                      onClick={() => handleDownloadFirmSeparateExcel(f, 'yearly')}
                    >
                      <FileSpreadsheet size={12} />
                      <span>{downloadingKey === yKey ? 'Exporting...' : 'Yearly .xlsx'}</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 6 Financial Summary KPI Cards */}
      <div className="row g-3">
        <div className="col-12 col-sm-6 col-lg-4 col-xl-2">
          <div className="p-3 bg-white border rounded-3 shadow-2xs h-100" style={{ borderTop: '3px solid #16A34A' }}>
            <div className="d-flex justify-content-between align-items-center mb-1">
              <span className="text-muted fw-semibold" style={{ fontSize: '11.5px' }}>Total Fees Collected</span>
              <IndianRupee size={15} className="text-success" />
            </div>
            <div className="fw-extrabold fs-5 text-success">{fmtINR(summary.total_fees_collected)}</div>
          </div>
        </div>
        <div className="col-12 col-sm-6 col-lg-4 col-xl-2">
          <div className="p-3 bg-white border rounded-3 shadow-2xs h-100" style={{ borderTop: '3px solid #D97706' }}>
            <div className="d-flex justify-content-between align-items-center mb-1">
              <span className="text-muted fw-semibold" style={{ fontSize: '11.5px' }}>Total Cash Collection</span>
              <Wallet size={15} className="text-warning" />
            </div>
            <div className="fw-extrabold fs-5 text-warning-emphasis">{fmtINR(summary.total_cash_collection)}</div>
          </div>
        </div>
        <div className="col-12 col-sm-6 col-lg-4 col-xl-2">
          <div className="p-3 bg-white border rounded-3 shadow-2xs h-100" style={{ borderTop: '3px solid #2563EB' }}>
            <div className="d-flex justify-content-between align-items-center mb-1">
              <span className="text-muted fw-semibold" style={{ fontSize: '11.5px' }}>Total Online Collection</span>
              <CreditCard size={15} className="text-primary" />
            </div>
            <div className="fw-extrabold fs-5 text-primary">{fmtINR(summary.total_online_collection)}</div>
          </div>
        </div>
        <div className="col-12 col-sm-6 col-lg-4 col-xl-2">
          <div className="p-3 bg-white border rounded-3 shadow-2xs h-100" style={{ borderTop: '3px solid #8B1216' }}>
            <div className="d-flex justify-content-between align-items-center mb-1">
              <span className="text-muted fw-semibold" style={{ fontSize: '11.5px' }}>Teacher Salary Paid</span>
              <Users size={15} style={{ color: '#8B1216' }} />
            </div>
            <div className="fw-extrabold fs-5" style={{ color: '#8B1216' }}>{fmtINR(summary.total_teacher_salary_paid)}</div>
          </div>
        </div>
        <div className="col-12 col-sm-6 col-lg-4 col-xl-2">
          <div className="p-3 bg-white border rounded-3 shadow-2xs h-100" style={{ borderTop: '3px solid #7C3AED' }}>
            <div className="d-flex justify-content-between align-items-center mb-1">
              <span className="text-muted fw-semibold" style={{ fontSize: '11.5px' }}>Staff Salary Paid</span>
              <Briefcase size={15} style={{ color: '#7C3AED' }} />
            </div>
            <div className="fw-extrabold fs-5" style={{ color: '#7C3AED' }}>{fmtINR(summary.total_staff_salary_paid)}</div>
          </div>
        </div>
        <div className="col-12 col-sm-6 col-lg-4 col-xl-2">
          <div className="p-3 bg-white border rounded-3 shadow-2xs h-100" style={{ borderTop: '3px solid #DC2626' }}>
            <div className="d-flex justify-content-between align-items-center mb-1">
              <span className="text-muted fw-semibold" style={{ fontSize: '11.5px' }}>Total Salary Expenses</span>
              <TrendingDown size={15} className="text-danger" />
            </div>
            <div className="fw-extrabold fs-5 text-danger">{fmtINR(summary.total_salary_expenses)}</div>
          </div>
        </div>
      </div>

      {/* Category Data Views */}
      {reportData && (reportType === 'consolidated' || reportType === 'firm_wise') && (
        <div className="sa-card p-4 bg-white border rounded-4 shadow-xs">
          <h5 className="fw-bold text-sa-charcoal mb-3 fs-6">
            {displayedFirms.length === 4
              ? 'Consolidated Four-Firm Financial Matrix'
              : branchFilter !== 'ALL'
                ? `Consolidated ${branchFilter} Financial Matrix`
                : 'Consolidated Financial Matrix'}{' '}
            ({reportData.period_label})
          </h5>
          <div className="table-responsive">
            <table className="table table-bordered table-hover align-middle mb-0" style={{ fontSize: '13px' }}>
              <thead className="table-light">
                <tr>
                  <th className="fw-bold">Financial Category</th>
                  {displayedFirms.map((f) => (
                    <th key={f.firm_code} className="text-end fw-bold">
                      {f.firm_name}
                      <br />
                      <span className="text-muted fw-normal small">
                        {f.branch === 'Mangalvar Peth'
                          ? `(Mangalwar • ${f.timing.replace(' Batch', '')})`
                          : `(Tarabai • ${f.standards.join(', ')})`}
                      </span>
                    </th>
                  ))}
                  <th className="text-end fw-bold bg-warning-subtle">Combined Total</th>
                </tr>
              </thead>
              <tbody>
                {(reportData.consolidated_rows || []).map((row) => {
                  const isHighlight = row.category === 'Total Salary Expense' || row.category === 'Student Fee Collection';
                  const rowTotal = displayedFirms.reduce((acc, f) => acc + Number(row[f.firm_code] || 0), 0);
                  return (
                    <tr key={row.category} className={isHighlight ? 'table-warning fw-bold' : ''}>
                      <td className="fw-semibold">{row.category}</td>
                      {displayedFirms.map((f) => (
                        <td key={f.firm_code} className="text-end">{fmtINR(row[f.firm_code])}</td>
                      ))}
                      <td className="text-end fw-bold bg-warning-subtle">{fmtINR(rowTotal)}</td>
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
                const netBal = Number(b.fee_total || 0) - Number(b.total_salary_expense || 0);
                return (
                  <div key={f.firm_code} className="col-12 col-md-6">
                    <div className="p-3.5 border rounded-3 bg-light-subtle h-100">
                      <div className="d-flex justify-content-between align-items-start mb-2 pb-2 border-bottom">
                        <div>
                          <h6 className="fw-bold text-sa-charcoal m-0">{f.display_name}</h6>
                          <span className="small text-muted">{f.timing} • Standards: {f.standards.join(', ')}</span>
                        </div>
                        <span className={`badge ${netBal >= 0 ? 'bg-success-subtle text-success' : 'bg-danger-subtle text-danger'}`}>
                          Net: {fmtINR(netBal)}
                        </span>
                      </div>
                      <div className="row g-2 small">
                        <div className="col-6">Fee Collection: <strong className="text-success">{fmtINR(b.fee_total)}</strong> ({b.fee_count || 0} txns)</div>
                        <div className="col-6">Cash / Online: <strong>{fmtINR(b.fee_cash)}</strong> / <strong>{fmtINR(b.fee_online)}</strong></div>
                        <div className="col-6">Teacher Salary: <strong className="text-danger">{fmtINR(b.teacher_salary_total)}</strong></div>
                        <div className="col-6">Staff Salary: <strong className="text-danger">{fmtINR(b.staff_salary_total)}</strong></div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {reportData && reportType === 'teacher_salary' && (
        <div className="sa-card p-4 bg-white border rounded-4 shadow-xs">
          <h5 className="fw-bold text-sa-charcoal mb-3 fs-6">
            {reportPeriod === 'yearly'
              ? `Teacher Salary Disbursement Report (${reportData.period_label} • Annual Summary)`
              : `Teacher Salary Disbursement Report (${reportData.period_label} • Yearly Context: ${reportData.year_label})`}
          </h5>
          {reportData.teacher_salary?.teacher_wise?.length > 0 && (
            <div className="table-responsive mb-4">
              <table className="table table-sm table-bordered align-middle" style={{ fontSize: '12.5px' }}>
                <thead className="table-light">
                  <tr>
                    <th>Teacher Name</th>
                    <th>Employee ID</th>
                    <th>Firm Name</th>
                    <th>Branch</th>
                    <th className="text-end">Cash Paid</th>
                    <th className="text-end">Online Paid</th>
                    <th className="text-end">Period Total</th>
                    <th className="text-end">Yearly Total</th>
                  </tr>
                </thead>
                <tbody>
                  {reportData.teacher_salary.teacher_wise.map((tw, i) => (
                    <tr key={i}>
                      <td className="fw-semibold">{tw.teacher_name}</td>
                      <td>{tw.employee_id}</td>
                      <td>{tw.firm_name}</td>
                      <td>{tw.branch}</td>
                      <td className="text-end">{fmtINR(tw.cash_paid)}</td>
                      <td className="text-end">{fmtINR(tw.online_paid)}</td>
                      <td className="text-end fw-bold">{fmtINR(tw.period_total)}</td>
                      <td className="text-end fw-bold text-primary">{fmtINR(tw.yearly_total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="table-responsive">
            <table className="table table-sm table-striped align-middle" style={{ fontSize: '12.5px' }}>
              <thead className="table-light">
                <tr>
                  <th>Date</th>
                  <th>Teacher Name</th>
                  <th>Employee ID</th>
                  <th>Firm Name</th>
                  <th>Std / Batch</th>
                  <th>Salary Month</th>
                  <th>Mode</th>
                  <th>Txn Ref</th>
                  <th className="text-end">Amount</th>
                </tr>
              </thead>
              <tbody>
                {(reportData.teacher_salary?.rows || []).length === 0 ? (
                  <tr><td colSpan={9} className="text-center text-muted py-4">No teacher salary disbursements match the selected filters.</td></tr>
                ) : (
                  reportData.teacher_salary.rows.map((r) => (
                    <tr key={r.id}>
                      <td>{r.payment_date}</td>
                      <td className="fw-semibold">{r.teacher_name}</td>
                      <td>{r.employee_id}</td>
                      <td>{r.firm_name}</td>
                      <td>{[r.standard, r.batch].filter(Boolean).join(' • ')}</td>
                      <td>{r.salary_month}</td>
                      <td><span className={`badge ${r.payment_mode === 'Cash' ? 'bg-warning-subtle text-warning-emphasis' : 'bg-primary-subtle text-primary'}`}>{r.payment_mode}</span></td>
                      <td className="font-monospace small">{r.transaction_ref}</td>
                      <td className="text-end fw-bold text-success">{fmtINR(r.salary_amount)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {reportData && reportType === 'staff_salary' && (
        <div className="sa-card p-4 bg-white border rounded-4 shadow-xs">
          <h5 className="fw-bold text-sa-charcoal mb-3 fs-6">
            {reportPeriod === 'yearly'
              ? `Non-Teaching Staff Salary Report (${reportData.period_label} • Annual Summary)`
              : `Non-Teaching Staff Salary Report (${reportData.period_label} • Yearly Context: ${reportData.year_label})`}
          </h5>
          {reportData.staff_salary?.staff_wise?.length > 0 && (
            <div className="table-responsive mb-4">
              <table className="table table-sm table-bordered align-middle" style={{ fontSize: '12.5px' }}>
                <thead className="table-light">
                  <tr>
                    <th>Staff Name</th>
                    <th>Employee ID</th>
                    <th>Designation</th>
                    <th>Firm Name</th>
                    <th className="text-end">Cash Paid</th>
                    <th className="text-end">Online Paid</th>
                    <th className="text-end">Period Total</th>
                    <th className="text-end">Yearly Total</th>
                  </tr>
                </thead>
                <tbody>
                  {reportData.staff_salary.staff_wise.map((sw, i) => (
                    <tr key={i}>
                      <td className="fw-semibold">{sw.staff_name}</td>
                      <td>{sw.employee_id}</td>
                      <td>{sw.designation}</td>
                      <td>{sw.firm_name}</td>
                      <td className="text-end">{fmtINR(sw.cash_paid)}</td>
                      <td className="text-end">{fmtINR(sw.online_paid)}</td>
                      <td className="text-end fw-bold">{fmtINR(sw.period_total)}</td>
                      <td className="text-end fw-bold text-primary">{fmtINR(sw.yearly_total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="table-responsive">
            <table className="table table-sm table-striped align-middle" style={{ fontSize: '12.5px' }}>
              <thead className="table-light">
                <tr>
                  <th>Date</th>
                  <th>Staff Name</th>
                  <th>Employee ID</th>
                  <th>Designation</th>
                  <th>Firm Name</th>
                  <th>Salary Month</th>
                  <th>Mode</th>
                  <th>Txn Ref</th>
                  <th className="text-end">Amount</th>
                </tr>
              </thead>
              <tbody>
                {(reportData.staff_salary?.rows || []).length === 0 ? (
                  <tr><td colSpan={9} className="text-center text-muted py-4">No staff salary disbursements match the selected filters.</td></tr>
                ) : (
                  reportData.staff_salary.rows.map((r) => (
                    <tr key={r.id}>
                      <td>{r.payment_date}</td>
                      <td className="fw-semibold">{r.staff_name}</td>
                      <td>{r.employee_id}</td>
                      <td>{r.designation}</td>
                      <td>{r.firm_name}</td>
                      <td>{r.salary_month}</td>
                      <td><span className={`badge ${r.payment_mode === 'Cash' ? 'bg-warning-subtle text-warning-emphasis' : 'bg-primary-subtle text-primary'}`}>{r.payment_mode}</span></td>
                      <td className="font-monospace small">{r.transaction_ref}</td>
                      <td className="text-end fw-bold text-success">{fmtINR(r.salary_amount)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {reportData && reportType === 'student_fees' && (
        <div className="sa-card p-4 bg-white border rounded-4 shadow-xs">
          <h5 className="fw-bold text-sa-charcoal mb-3 fs-6">
            {reportPeriod === 'yearly'
              ? `Firm-wise Student Fee Collection Report (${reportData.period_label} • Annual Summary)`
              : `Firm-wise Student Fee Collection Report (${reportData.period_label} • Yearly Context: ${reportData.year_label})`}
          </h5>
          {reportData.student_fees?.standard_batch_summary?.length > 0 && (
            <div className="table-responsive mb-4">
              <table className="table table-sm table-bordered align-middle" style={{ fontSize: '12.5px' }}>
                <thead className="table-light">
                  <tr>
                    <th>Firm Name</th>
                    <th>Branch</th>
                    <th>Standard</th>
                    <th>Batch</th>
                    <th className="text-end">Cash Total</th>
                    <th className="text-end">Online Total</th>
                    <th className="text-end">Total Collected</th>
                  </tr>
                </thead>
                <tbody>
                  {reportData.student_fees.standard_batch_summary.map((sb, i) => (
                    <tr key={i}>
                      <td className="fw-semibold">{sb.firm_name}</td>
                      <td>{sb.branch}</td>
                      <td>{sb.standard}</td>
                      <td>{sb.batch}</td>
                      <td className="text-end">{fmtINR(sb.cash_total)}</td>
                      <td className="text-end">{fmtINR(sb.online_total)}</td>
                      <td className="text-end fw-bold text-success">{fmtINR(sb.total_collected)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {reportData.student_fees?.student_wise?.length > 0 && (
            <div className="table-responsive mb-4">
              <h6 className="fw-bold text-sa-charcoal mb-2" style={{ fontSize: '13px' }}>
                Student-wise Fee Collection Summary ({reportPeriod === 'yearly' ? 'Annual Breakdown' : 'Period vs Yearly'})
              </h6>
              <table className="table table-sm table-bordered align-middle" style={{ fontSize: '12.5px' }}>
                <thead className="table-light">
                  <tr>
                    <th>Student Name</th>
                    <th>Student ID</th>
                    <th>Firm Name</th>
                    <th>Std / Batch</th>
                    <th className="text-end">Cash Paid</th>
                    <th className="text-end">Online Paid</th>
                    <th className="text-end">Period Paid</th>
                    <th className="text-end">Yearly Total</th>
                  </tr>
                </thead>
                <tbody>
                  {reportData.student_fees.student_wise.map((sw, i) => (
                    <tr key={i}>
                      <td className="fw-semibold">{sw.student_name}</td>
                      <td>{sw.student_id}</td>
                      <td>{sw.firm_name}</td>
                      <td>{sw.standard} • {sw.batch}</td>
                      <td className="text-end">{fmtINR(sw.cash_paid)}</td>
                      <td className="text-end">{fmtINR(sw.online_paid)}</td>
                      <td className="text-end fw-bold">{fmtINR(sw.period_total ?? sw.total_paid)}</td>
                      <td className="text-end fw-bold text-primary">{fmtINR(sw.yearly_total ?? sw.total_paid)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="table-responsive">
            <table className="table table-sm table-striped align-middle" style={{ fontSize: '12.5px' }}>
              <thead className="table-light">
                <tr>
                  <th>Date</th>
                  <th>Receipt No</th>
                  <th>Student Name</th>
                  <th>Student ID</th>
                  <th>Parent Name</th>
                  <th>Firm Name</th>
                  <th>Std / Batch</th>
                  <th>Mode</th>
                  <th>Txn Ref</th>
                  <th className="text-end">Amount Paid</th>
                </tr>
              </thead>
              <tbody>
                {(reportData.student_fees?.rows || []).length === 0 ? (
                  <tr><td colSpan={10} className="text-center text-muted py-4">No fee collection transactions match the selected filters.</td></tr>
                ) : (
                  reportData.student_fees.rows.map((r) => (
                    <tr key={r.id}>
                      <td>{r.payment_date}</td>
                      <td className="fw-bold">{r.receipt_number}</td>
                      <td className="fw-semibold">{r.student_name}</td>
                      <td>{r.student_id}</td>
                      <td>{r.parent_name}</td>
                      <td>{r.firm_name}</td>
                      <td>{r.standard} • {r.batch}</td>
                      <td><span className={`badge ${r.payment_mode === 'Cash' ? 'bg-warning-subtle text-warning-emphasis' : 'bg-primary-subtle text-primary'}`}>{r.payment_mode}</span></td>
                      <td className="font-monospace small">{r.transaction_ref}</td>
                      <td className="text-end fw-bold text-success">{fmtINR(r.amount_paid)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Month-by-Month Summary Across Selected Year (Monthly highlights selected month; Yearly shows full 12-month audit) */}
      {reportData?.monthly_breakdown?.length > 0 && (
        <div className="sa-card p-4 bg-white border rounded-4 shadow-xs">
          <div className="d-flex flex-column flex-sm-row justify-content-between align-items-sm-center gap-2 mb-3">
            <div>
              <h5 className="fw-bold text-sa-charcoal m-0 fs-6">
                Month-by-Month{' '}
                {reportType === 'teacher_salary'
                  ? 'Teacher Salary Breakdown'
                  : reportType === 'staff_salary'
                    ? 'Staff Salary Breakdown'
                    : reportType === 'student_fees'
                      ? 'Student Fee Collection Breakdown'
                      : 'Financial Summary'}{' '}
                ({reportData.year_label})
              </h5>
              <span className="text-muted small">
                {reportPeriod === 'monthly'
                  ? `Showing monthly comparison for ${reportData.year_label} (selected month highlighted)`
                  : `Complete 12-month distribution for ${reportData.year_label}`}
              </span>
            </div>
            <span className={`badge rounded-pill px-3 py-1.5 ${reportPeriod === 'yearly' ? 'bg-success-subtle text-success' : 'bg-primary-subtle text-primary'}`}>
              Mode: {reportPeriod === 'yearly' ? 'Yearly View' : 'Monthly View'}
            </span>
          </div>

          <div className="table-responsive">
            <table className="table table-sm table-bordered table-hover align-middle mb-0" style={{ fontSize: '12.5px' }}>
              <thead className="table-light">
                <tr>
                  <th>Month</th>
                  {reportType === 'teacher_salary' ? (
                    <>
                      <th className="text-end">Cash Paid</th>
                      <th className="text-end">Online Paid</th>
                      <th className="text-end bg-warning-subtle">Total Teacher Salary</th>
                    </>
                  ) : reportType === 'staff_salary' ? (
                    <>
                      <th className="text-end">Cash Paid</th>
                      <th className="text-end">Online Paid</th>
                      <th className="text-end bg-warning-subtle">Total Staff Salary</th>
                    </>
                  ) : reportType === 'student_fees' ? (
                    <>
                      <th className="text-end">Cash Collection</th>
                      <th className="text-end">Online Collection</th>
                      <th className="text-end bg-warning-subtle">Total Fee Collection</th>
                    </>
                  ) : (
                    <>
                      <th className="text-end">Fee Cash</th>
                      <th className="text-end">Fee Online</th>
                      <th className="text-end">Total Fees</th>
                      <th className="text-end">Teacher Salary</th>
                      <th className="text-end">Staff Salary</th>
                      <th className="text-end">Total Salary</th>
                      <th className="text-end bg-warning-subtle">Net Balance</th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody>
                {reportData.monthly_breakdown.map((m) => (
                  <tr key={m.month_key} className={m.is_selected ? 'table-warning fw-bold' : ''}>
                    <td>
                      <span className="fw-semibold">{m.month_label}</span>
                      {m.is_selected && (
                        <span className="badge bg-danger ms-2" style={{ fontSize: '10px' }}>Selected</span>
                      )}
                    </td>
                    {reportType === 'teacher_salary' ? (
                      <>
                        <td className="text-end">{fmtINR(m.teacher_salary_cash)}</td>
                        <td className="text-end">{fmtINR(m.teacher_salary_online)}</td>
                        <td className="text-end fw-bold bg-warning-subtle">{fmtINR(m.teacher_salary_total)}</td>
                      </>
                    ) : reportType === 'staff_salary' ? (
                      <>
                        <td className="text-end">{fmtINR(m.staff_salary_cash)}</td>
                        <td className="text-end">{fmtINR(m.staff_salary_online)}</td>
                        <td className="text-end fw-bold bg-warning-subtle">{fmtINR(m.staff_salary_total)}</td>
                      </>
                    ) : reportType === 'student_fees' ? (
                      <>
                        <td className="text-end">{fmtINR(m.fee_cash)}</td>
                        <td className="text-end">{fmtINR(m.fee_online)}</td>
                        <td className="text-end fw-bold text-success bg-warning-subtle">{fmtINR(m.fee_total)}</td>
                      </>
                    ) : (
                      <>
                        <td className="text-end">{fmtINR(m.fee_cash)}</td>
                        <td className="text-end">{fmtINR(m.fee_online)}</td>
                        <td className="text-end text-success fw-semibold">{fmtINR(m.fee_total)}</td>
                        <td className="text-end text-danger">{fmtINR(m.teacher_salary_total)}</td>
                        <td className="text-end text-danger">{fmtINR(m.staff_salary_total)}</td>
                        <td className="text-end fw-semibold text-danger">{fmtINR(m.total_salary_expense)}</td>
                        <td className={`text-end fw-bold bg-warning-subtle ${m.net_surplus >= 0 ? 'text-success' : 'text-danger'}`}>
                          {fmtINR(m.net_surplus)}
                        </td>
                      </>
                    )}
                  </tr>
                ))}
              </tbody>
              <tfoot className="table-light fw-bold">
                <tr>
                  <td>Yearly Total ({reportData.year_label})</td>
                  {reportType === 'teacher_salary' ? (
                    <>
                      <td className="text-end">{fmtINR(reportData.monthly_breakdown.reduce((a, b) => a + b.teacher_salary_cash, 0))}</td>
                      <td className="text-end">{fmtINR(reportData.monthly_breakdown.reduce((a, b) => a + b.teacher_salary_online, 0))}</td>
                      <td className="text-end bg-warning-subtle">{fmtINR(reportData.monthly_breakdown.reduce((a, b) => a + b.teacher_salary_total, 0))}</td>
                    </>
                  ) : reportType === 'staff_salary' ? (
                    <>
                      <td className="text-end">{fmtINR(reportData.monthly_breakdown.reduce((a, b) => a + b.staff_salary_cash, 0))}</td>
                      <td className="text-end">{fmtINR(reportData.monthly_breakdown.reduce((a, b) => a + b.staff_salary_online, 0))}</td>
                      <td className="text-end bg-warning-subtle">{fmtINR(reportData.monthly_breakdown.reduce((a, b) => a + b.staff_salary_total, 0))}</td>
                    </>
                  ) : reportType === 'student_fees' ? (
                    <>
                      <td className="text-end">{fmtINR(reportData.monthly_breakdown.reduce((a, b) => a + b.fee_cash, 0))}</td>
                      <td className="text-end">{fmtINR(reportData.monthly_breakdown.reduce((a, b) => a + b.fee_online, 0))}</td>
                      <td className="text-end bg-warning-subtle text-success">{fmtINR(reportData.monthly_breakdown.reduce((a, b) => a + b.fee_total, 0))}</td>
                    </>
                  ) : (
                    <>
                      <td className="text-end">{fmtINR(reportData.monthly_breakdown.reduce((a, b) => a + b.fee_cash, 0))}</td>
                      <td className="text-end">{fmtINR(reportData.monthly_breakdown.reduce((a, b) => a + b.fee_online, 0))}</td>
                      <td className="text-end text-success">{fmtINR(reportData.monthly_breakdown.reduce((a, b) => a + b.fee_total, 0))}</td>
                      <td className="text-end text-danger">{fmtINR(reportData.monthly_breakdown.reduce((a, b) => a + b.teacher_salary_total, 0))}</td>
                      <td className="text-end text-danger">{fmtINR(reportData.monthly_breakdown.reduce((a, b) => a + b.staff_salary_total, 0))}</td>
                      <td className="text-end text-danger">{fmtINR(reportData.monthly_breakdown.reduce((a, b) => a + b.total_salary_expense, 0))}</td>
                      <td className="text-end bg-warning-subtle">{fmtINR(reportData.monthly_breakdown.reduce((a, b) => a + b.net_surplus, 0))}</td>
                    </>
                  )}
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
