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

export default function FirmFinancialReportsPanel({ fixedBranch = null, isSuperAdmin = false }) {
  const now = new Date();
  const [reportPeriod, setReportPeriod] = useState('monthly'); // 'monthly' | 'yearly'
  const [month, setMonth] = useState(String(now.getMonth() + 1));
  const [year, setYear] = useState(String(now.getFullYear()));
  const [yearMode, setYearMode] = useState('calendar'); // 'calendar' | 'financial'
  const [financialYear, setFinancialYear] = useState(`${now.getFullYear()}-${String(now.getFullYear() + 1).slice(-2)}`);

  const [branchFilter, setBranchFilter] = useState(!isSuperAdmin && fixedBranch ? fixedBranch : 'ALL');
  const [firmCode, setFirmCode] = useState('ALL');
  const [standardFilter, setStandardFilter] = useState('ALL');
  const [batchFilter, setBatchFilter] = useState('ALL');
  const [paymentMode, setPaymentMode] = useState('ALL');
  const [reportType, setReportType] = useState('consolidated');

  const [reportData, setReportData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [downloadingExcel, setDownloadingExcel] = useState(false);

  const yearOptions = useMemo(() => {
    const cy = now.getFullYear();
    return [cy - 2, cy - 1, cy, cy + 1].map(String);
  }, []);

  const financialYearOptions = useMemo(() => {
    const cy = now.getFullYear();
    return [cy - 2, cy - 1, cy, cy + 1].map((y) => `${y}-${String(y + 1).slice(-2)}`);
  }, []);

  const availableFirms = useMemo(() => {
    if (branchFilter === 'ALL') return FIRMS;
    const low = branchFilter.toLowerCase();
    return FIRMS.filter((f) =>
      low.includes('mangal') ? f.branch === 'Mangalvar Peth' : f.branch === 'Tarabai Park'
    );
  }, [branchFilter]);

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

  useEffect(() => {
    handleGenerateReport(true);
  }, []);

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
              Four independent accounting firms across Mangalwar Peth &amp; Tarabai Park — live database ledgers &amp; 5-sheet Excel exports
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
          <div className="d-flex align-items-center gap-1.5 mb-2 small fw-bold text-sa-charcoal">
            <Filter size={14} className="text-sa-primary" />
            <span>Report Filters</span>
          </div>
          <div className="row g-2.5">
            {reportPeriod === 'monthly' ? (
              <>
                <div className="col-6 col-md-2">
                  <label className="form-label small fw-semibold mb-1">Month</label>
                  <select className="form-select form-select-sm" value={month} onChange={(e) => setMonth(e.target.value)}>
                    {MONTHS.map((m) => (
                      <option key={m.value} value={m.value}>{m.label}</option>
                    ))}
                  </select>
                </div>
                <div className="col-6 col-md-2">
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
                <div className="col-6 col-md-2">
                  <label className="form-label small fw-semibold mb-1">Year Type</label>
                  <select className="form-select form-select-sm" value={yearMode} onChange={(e) => setYearMode(e.target.value)}>
                    <option value="calendar">Calendar Year</option>
                    <option value="financial">Financial Year (Apr–Mar)</option>
                  </select>
                </div>
                <div className="col-6 col-md-2">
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

            <div className="col-12 col-md-2">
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
                <option value="ALL">All Branches</option>
                <option value="Mangalvar Peth">Mangalvar Peth</option>
                <option value="Tarabai Park">Tarabai Park</option>
              </select>
            </div>

            <div className="col-12 col-md-3">
              <label className="form-label small fw-semibold mb-1">Firm Selection</label>
              <select className="form-select form-select-sm" value={firmCode} onChange={(e) => setFirmCode(e.target.value)}>
                <option value="ALL">All Firms</option>
                {availableFirms.map((f) => (
                  <option key={f.firm_code} value={f.firm_code}>{f.display_name}</option>
                ))}
              </select>
            </div>

            <div className="col-4 col-md-1">
              <label className="form-label small fw-semibold mb-1">Std</label>
              <select className="form-select form-select-sm" value={standardFilter} onChange={(e) => setStandardFilter(e.target.value)}>
                <option value="ALL">All</option>
                <option value="11th">11th</option>
                <option value="12th">12th</option>
              </select>
            </div>

            <div className="col-4 col-md-1">
              <label className="form-label small fw-semibold mb-1">Batch</label>
              <select className="form-select form-select-sm" value={batchFilter} onChange={(e) => setBatchFilter(e.target.value)}>
                <option value="ALL">All</option>
                <option value="PCM">PCM</option>
                <option value="PCB">PCB</option>
                <option value="PCMB">PCMB</option>
              </select>
            </div>

            <div className="col-4 col-md-1">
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
            Consolidated Four-Firm Financial Matrix ({reportData.period_label})
          </h5>
          <div className="table-responsive">
            <table className="table table-bordered table-hover align-middle mb-0" style={{ fontSize: '13px' }}>
              <thead className="table-light">
                <tr>
                  <th className="fw-bold">Financial Category</th>
                  <th className="text-end fw-bold">Shubham Tutorial<br /><span className="text-muted fw-normal small">(Mangalwar • Morning)</span></th>
                  <th className="text-end fw-bold">Shubham Academy<br /><span className="text-muted fw-normal small">(Mangalwar • Afternoon)</span></th>
                  <th className="text-end fw-bold">Shubham Coaching Classes<br /><span className="text-muted fw-normal small">(Tarabai • 11th)</span></th>
                  <th className="text-end fw-bold">Shubham Academy<br /><span className="text-muted fw-normal small">(Tarabai • 12th)</span></th>
                  <th className="text-end fw-bold bg-warning-subtle">Combined Total</th>
                </tr>
              </thead>
              <tbody>
                {(reportData.consolidated_rows || []).map((row) => {
                  const isHighlight = row.category === 'Total Salary Expense' || row.category === 'Student Fee Collection';
                  return (
                    <tr key={row.category} className={isHighlight ? 'table-warning fw-bold' : ''}>
                      <td className="fw-semibold">{row.category}</td>
                      <td className="text-end">{fmtINR(row.SHUBHAM_TUTORIAL_MP)}</td>
                      <td className="text-end">{fmtINR(row.SHUBHAM_ACADEMY_MP)}</td>
                      <td className="text-end">{fmtINR(row.SHUBHAM_COACHING_TP)}</td>
                      <td className="text-end">{fmtINR(row.SHUBHAM_ACADEMY_TP)}</td>
                      <td className="text-end fw-bold bg-warning-subtle">{fmtINR(row.combined_total)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {reportType === 'firm_wise' && (
            <div className="row g-3 mt-3">
              {FIRMS.map((f) => {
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
            Teacher Salary Disbursement Report ({reportData.period_label} • Yearly: {reportData.year_label})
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
            Non-Teaching Staff Salary Report ({reportData.period_label} • Yearly: {reportData.year_label})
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
            Firm-wise Student Fee Collection Report ({reportData.period_label})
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
    </div>
  );
}
