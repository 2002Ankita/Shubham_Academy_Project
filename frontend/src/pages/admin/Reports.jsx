import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import Table from '../../components/common/Table';
import Button from '../../components/common/Button';
import Modal from '../../components/common/Modal';
import Input from '../../components/common/Input';
import Select from '../../components/common/Select';
import FirmFinancialReportsPanel from '../../components/reports/FirmFinancialReportsPanel';
import reportService from '../../services/reportService';
import studentService from '../../services/studentService';
import feeService from '../../services/feeService';
import salaryService from '../../services/salaryService';
import teacherService from '../../services/teacherService';
import passoutService from '../../services/passoutService';
import marksService from '../../services/marksService';
import { useAuth } from '../../hooks/useAuth';
import { getUserBranch, isSuperAdminUser, normalizeBranch } from '../../utils/branchUtils';
import { getFirmByCode, getFirmsForBranch } from '../../config/firmConfig';
import {
  exportStudentsToExcel,
  exportFeesToExcel,
  exportSalariesToExcel,
  exportDiscountsToExcel,
  exportBooksFeesToExcel,
  exportStudentTestsToExcel,
  exportToExcel
} from '../../utils/excelExporter';
import {
  FileText,
  Download,
  Plus,
  BookOpen,
  ChevronRight,
  FileSpreadsheet,
  Building2,
  ShieldCheck,
  Users,
  CreditCard,
  IndianRupee,
  GraduationCap,
  Calendar,
  CheckCircle2,
  Clock,
  Sparkles
} from 'lucide-react';
import { toast } from 'react-toastify';

export default function AdminReports() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const isSuper = isSuperAdminUser(user);
  const userBranch = getUserBranch(user);

  const [campusFilter, setCampusFilter] = useState(isSuper ? 'ALL' : (userBranch || 'Tarabai Park'));
  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(true);
  const [exportingModule, setExportingModule] = useState(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [newReport, setNewReport] = useState({ name: '', type: 'Attendance', fileFormat: 'PDF' });
  const [summaryData, setSummaryData] = useState(null);
  const [studentsByFirmData, setStudentsByFirmData] = useState(null);
  const [lastDownload, setLastDownload] = useState(null);

  useEffect(() => {
    const onLastDownload = (ev) => {
      if (ev?.detail?.url && ev?.detail?.filename) {
        setLastDownload(ev.detail);
      }
    };
    window.addEventListener('sa:last-download', onLastDownload);
    return () => window.removeEventListener('sa:last-download', onLastDownload);
  }, []);

  const nowDate = new Date();
  const [instantPeriod, setInstantPeriod] = useState({
    reportPeriod: 'monthly', // 'monthly' | 'yearly' | 'all'
    month: String(nowDate.getMonth() + 1),
    year: String(nowDate.getFullYear()),
    yearMode: 'calendar', // 'calendar' | 'financial'
    financialYear: `${nowDate.getFullYear()}-${String(nowDate.getFullYear() + 1).slice(-2)}`
  });
  const [instantFilters, setInstantFilters] = useState({
    firmCode: 'ALL',
    standard: 'ALL',
    batch: 'ALL',
    paymentMode: 'ALL'
  });

  const instantAvailableFirms = useMemo(
    () => getFirmsForBranch(campusFilter === 'ALL' ? null : campusFilter),
    [campusFilter]
  );

  const normalizeStdShort = (rawStd = '', fallbackBatch = '') => {
    const s = String(rawStd || '').toLowerCase();
    if (s.includes('11') && !s.includes('12')) return '11th';
    if (s.includes('12') && !s.includes('11')) return '12th';
    const combined = `${s} ${String(fallbackBatch || '').toLowerCase()}`;
    if (combined.includes('12')) return '12th';
    if (combined.includes('11')) return '11th';
    return '';
  };

  const normalizeBatchStream = (rawBatch = '') => {
    const b = String(rawBatch || '').toLowerCase();
    if (b.includes('pcmb') || (b.includes('math') && b.includes('bio'))) return 'PCMB';
    if (b.includes('pcb') || b.includes('bio')) return 'PCB';
    if (b.includes('pcm') || b.includes('math')) return 'PCM';
    return '';
  };

  const normalizePayModeCat = (rawMode = 'Cash') => {
    const m = String(rawMode || 'Cash').toLowerCase();
    return m.includes('cash') ? 'Cash' : 'Online';
  };

  const matchesFirmFilter = (record) => {
    if (!instantFilters.firmCode || instantFilters.firmCode === 'ALL') return true;
    const fc = String(record.firm_code || record.firmCode || '').toUpperCase();
    if (fc) return fc === instantFilters.firmCode;

    const selectedFirm = getFirmByCode(instantFilters.firmCode);
    if (!selectedFirm) return true;

    const brNorm = normalizeBranch(record.branch);
    if (brNorm && brNorm !== selectedFirm.branch) return false;

    const fnLow = String(
      record.firm_name || record.firmName || record.center_type || record.institution_name || record.accountType || ''
    ).toLowerCase();
    const sessLow = String(record.session || '').toLowerCase();

    if (fnLow.includes('tutorial') || sessLow.includes('morning')) {
      return selectedFirm.firm_code === 'SHUBHAM_TUTORIAL_MP';
    }
    if (fnLow.includes('coaching')) {
      return selectedFirm.firm_code === 'SHUBHAM_COACHING_TP';
    }
    if (fnLow.includes('academy') || sessLow.includes('afternoon')) {
      return selectedFirm.firm_code === (brNorm === 'Mangalvar Peth' ? 'SHUBHAM_ACADEMY_MP' : 'SHUBHAM_ACADEMY_TP');
    }
    // Check TP 11th vs 12th by standard
    if (selectedFirm.branch === 'Tarabai Park') {
      const recStd = normalizeStdShort(record.standard, record.academic_batch || record.batch);
      if (recStd === '11th') return selectedFirm.firm_code === 'SHUBHAM_COACHING_TP';
      if (recStd === '12th') return selectedFirm.firm_code === 'SHUBHAM_ACADEMY_TP';
    }
    return false;
  };

  const matchesDimensionFilters = (record, { checkMode = false, checkFirm = true } = {}) => {
    if (checkFirm && !matchesFirmFilter(record)) return false;

    if (instantFilters.standard && instantFilters.standard !== 'ALL') {
      const recStd = normalizeStdShort(record.standard, record.academic_batch || record.batch || '');
      if (recStd !== instantFilters.standard) return false;
    }

    if (instantFilters.batch && instantFilters.batch !== 'ALL') {
      const recBatch = normalizeBatchStream(record.academic_batch || record.batch || record.stream || '');
      if (recBatch !== instantFilters.batch) return false;
    }

    if (checkMode && instantFilters.paymentMode && instantFilters.paymentMode !== 'ALL') {
      const modeRaw = record.paymentMode || record.payment_mode || record.payment_method || 'Cash';
      if (normalizePayModeCat(modeRaw) !== instantFilters.paymentMode) return false;
    }

    return true;
  };

  const MONTH_NAMES = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
  ];

  const instantYearOptions = useMemo(() => {
    const startYear = Math.min(2024, nowDate.getFullYear() - 2);
    const endYear = nowDate.getFullYear() + 15;
    const arr = [];
    for (let y = startYear; y <= endYear; y++) arr.push(String(y));
    return arr;
  }, []);

  const instantFYOptions = useMemo(() => {
    const startYear = Math.min(2024, nowDate.getFullYear() - 2);
    const endYear = nowDate.getFullYear() + 15;
    const arr = [];
    for (let y = startYear; y <= endYear; y++) arr.push(`${y}-${String(y + 1).slice(-2)}`);
    return arr;
  }, []);

  const activeInstantPeriodLabel = useMemo(() => {
    let base = 'All Time';
    if (instantPeriod.reportPeriod === 'yearly') {
      base = instantPeriod.yearMode === 'financial'
        ? `Yearly (FY ${instantPeriod.financialYear})`
        : `Yearly (Calendar Year ${instantPeriod.year})`;
    } else if (instantPeriod.reportPeriod === 'monthly') {
      const mIdx = Math.max(0, Math.min(11, Number(instantPeriod.month || 1) - 1));
      base = `Monthly (${MONTH_NAMES[mIdx]} ${instantPeriod.year})`;
    }
    const extra = [];
    if (instantFilters.firmCode !== 'ALL') {
      const fObj = getFirmByCode(instantFilters.firmCode);
      extra.push(fObj ? fObj.firm_name : instantFilters.firmCode);
    }
    if (instantFilters.standard !== 'ALL') extra.push(instantFilters.standard);
    if (instantFilters.batch !== 'ALL') extra.push(instantFilters.batch);
    if (instantFilters.paymentMode !== 'ALL') extra.push(instantFilters.paymentMode);
    return extra.length > 0 ? `${base} • ${extra.join(' • ')}` : base;
  }, [instantPeriod, instantFilters]);

  const parseFlexibleDate = (raw) => {
    if (!raw || raw === '--' || raw === 'N/A') return null;
    if (raw instanceof Date) return isNaN(raw.getTime()) ? null : raw;
    const s = String(raw).trim();
    if (!s) return null;
    // Handle "December 2026" or "Dec 2026"
    const mNameMatch = s.match(/^([A-Za-z]+)\s+(\d{4})$/);
    if (mNameMatch) {
      const mIdx = MONTH_NAMES.findIndex((m) => m.toLowerCase().startsWith(mNameMatch[1].slice(0, 3).toLowerCase()));
      if (mIdx >= 0) return new Date(Number(mNameMatch[2]), mIdx, 1);
    }
    // Handle DD/MM/YYYY or DD-MM-YYYY
    const dmyMatch = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
    if (dmyMatch) {
      return new Date(Number(dmyMatch[3]), Number(dmyMatch[2]) - 1, Number(dmyMatch[1]));
    }
    // Handle YYYY-MM
    const ymMatch = s.match(/^(\d{4})-(\d{2})$/);
    if (ymMatch) {
      return new Date(Number(ymMatch[1]), Number(ymMatch[2]) - 1, 1);
    }
    const parsed = new Date(s);
    return isNaN(parsed.getTime()) ? null : parsed;
  };

  const matchesInstantPeriod = (rawDate, fallbackYear = null) => {
    if (instantPeriod.reportPeriod === 'all') return true;

    let startDt;
    let endDt;
    if (instantPeriod.reportPeriod === 'monthly') {
      const y = Number(instantPeriod.year);
      const m = Number(instantPeriod.month) - 1;
      startDt = new Date(y, m, 1, 0, 0, 0, 0);
      endDt = new Date(y, m + 1, 0, 23, 59, 59, 999);
    } else if (instantPeriod.yearMode === 'financial') {
      const startY = Number(String(instantPeriod.financialYear || '').split('-')[0]) || Number(instantPeriod.year);
      startDt = new Date(startY, 3, 1, 0, 0, 0, 0);
      endDt = new Date(startY + 1, 2, 31, 23, 59, 59, 999);
    } else {
      const y = Number(instantPeriod.year);
      startDt = new Date(y, 0, 1, 0, 0, 0, 0);
      endDt = new Date(y, 11, 31, 23, 59, 59, 999);
    }

    const dt = parseFlexibleDate(rawDate);
    if (dt) {
      return dt >= startDt && dt <= endDt;
    }
    if (fallbackYear !== null && fallbackYear !== undefined && String(fallbackYear).trim() !== '') {
      const yrNum = Number(String(fallbackYear).slice(0, 4));
      if (!isNaN(yrNum)) {
        if (instantPeriod.reportPeriod === 'yearly') {
          return yrNum >= startDt.getFullYear() && yrNum <= endDt.getFullYear();
        }
        return yrNum === startDt.getFullYear();
      }
    }
    return false;
  };

  const activeCampusName = isSuper
    ? (campusFilter === 'ALL' ? 'Both Campuses (Consolidated)' : campusFilter)
    : (userBranch || 'Tarabai Park');

  const fetchReports = async () => {
    setLoading(true);
    try {
      const [list, summary, firmStudents] = await Promise.all([
        reportService.getAll().catch(() => []),
        reportService.getSummary(isSuper && campusFilter !== 'ALL' ? campusFilter : null).catch(() => null),
        reportService.getStudentsByFirmReport({
          branch: isSuper ? campusFilter : (userBranch || 'Tarabai Park'),
          firm_code: instantFilters.firmCode || 'ALL',
          standard: instantFilters.standard || 'ALL',
          batch: instantFilters.batch || 'ALL'
        }).catch(() => null)
      ]);
      setReports(list);
      setSummaryData(summary);
      setStudentsByFirmData(firmStudents);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchReports();
  }, [campusFilter, instantFilters.firmCode, instantFilters.standard, instantFilters.batch]);

  const handleGenerate = async (e) => {
    e.preventDefault();
    await reportService.generateReport({
      ...newReport,
      campus: activeCampusName,
      generatedBy: user?.full_name || 'Admin'
    });
    toast.success('Custom report generated and archived!');
    setModalOpen(false);
    setNewReport({ name: '', type: 'Attendance', fileFormat: 'PDF' });
    fetchReports();
  };

  const handleDownload = async (id) => {
    try {
      const savedName = await reportService.downloadReport(id, {
        report_period: instantPeriod.reportPeriod === 'yearly' ? 'yearly' : 'monthly',
        month: instantPeriod.month,
        year: Number(instantPeriod.year),
        branch: campusFilter,
        report_type: 'consolidated'
      });
      toast.success(`Downloaded ${savedName || 'report.xlsx'}!`);
    } catch (err) {
      toast.error(err.response?.data?.detail || err.message || 'Failed to download report Excel file.');
    }
  };

  const matchesSelectedCampus = (itemBranch, fallbackText = '') => {
    if (campusFilter === 'ALL') return true;
    const targetNorm = normalizeBranch(campusFilter);
    const itemNorm = normalizeBranch(itemBranch) || normalizeBranch(fallbackText);
    if (targetNorm && itemNorm) return targetNorm === itemNorm;
    if (targetNorm && !itemNorm) return true; // Keep campus-agnostic records when no branch metadata exists
    return (itemBranch || '').toLowerCase().includes(campusFilter.toLowerCase());
  };

  // Module Excel Exporters
  const handleExportStudents = async () => {
    setExportingModule('students');
    try {
      toast.info('Generating Firm-wise Registered Students Excel (.xlsx)...');
      const savedName = await reportService.downloadStudentsByFirmExcel({
        branch: campusFilter,
        firm_code: instantFilters.firmCode || 'ALL',
        standard: instantFilters.standard || 'ALL',
        batch: instantFilters.batch || 'ALL'
      });
      toast.success(`Downloaded ${savedName || 'Registered Students Firm-wise Excel (.xlsx)'}!`);
    } catch (err) {
      console.error(err);
      toast.error(err.response?.data?.detail || 'Failed to export students report');
    } finally {
      setExportingModule(null);
    }
  };

  const handleExportSeparateStudentsPerFirm = async (singleFirm = null) => {
    const key = singleFirm ? `stu_firm_${singleFirm.firm_code}` : 'students_separate_firms';
    setExportingModule(key);
    try {
      if (singleFirm) {
        const savedName = await reportService.downloadStudentsByFirmExcel({
          branch: singleFirm.branch,
          firm_code: singleFirm.firm_code,
          standard: instantFilters.standard || 'ALL',
          batch: instantFilters.batch || 'ALL'
        });
        toast.success(`Downloaded ${savedName || `${singleFirm.display_name} Registered Students (.xlsx)`}!`);
      } else {
        const savedName = await reportService.downloadStudentsByFirmZip({
          branch: campusFilter,
          firm_code: instantFilters.firmCode || 'ALL',
          standard: instantFilters.standard || 'ALL',
          batch: instantFilters.batch || 'ALL'
        });
        toast.success(`Downloaded ${savedName} (separate .xlsx file per firm inside ZIP)!`);
      }
    } catch (err) {
      console.error(err);
      toast.error(err.response?.data?.detail || 'Failed to export separate firm student Excel files.');
    } finally {
      setExportingModule(null);
    }
  };

  const handleExportFees = async () => {
    setExportingModule('fees');
    try {
      toast.info(`Compiling ${activeInstantPeriodLabel} fee collection ledger for Excel export...`);
      const [payments, students] = await Promise.all([
        feeService.getAll({ branch: campusFilter !== 'ALL' ? campusFilter : undefined }).catch(() => []),
        studentService.getAll().catch(() => [])
      ]);
      const studentMap = new Map();
      (students || []).forEach(st => {
        if (st.id) studentMap.set(String(st.id), st);
        if (st._id) studentMap.set(String(st._id), st);
        const roll = (st.rollNumber || st.student_id || '').trim().toLowerCase();
        if (roll) studentMap.set(roll, st);
      });

      let filtered = (payments || []).map(p => {
        const stu =
          studentMap.get(String(p.student_id || p.studentId || '')) ||
          studentMap.get(String(p.rollNumber || p.roll_number || '').trim().toLowerCase());
        return {
          ...p,
          branch: p.branch || stu?.branch || '',
          standard: p.standard || stu?.standard || '',
          batch: p.batch || stu?.academic_batch || stu?.batch || '',
          session: p.session || stu?.session || '',
          center_type: p.center_type || stu?.center_type || ''
        };
      });
      if (campusFilter !== 'ALL') {
        filtered = filtered.filter(p => matchesSelectedCampus(p.branch, p.batch || p.rollNumber));
      }
      filtered = filtered.filter(p =>
        matchesInstantPeriod(p.paymentDate || p.payment_date || p.date || p.created_at, p.academicYear || p.academic_year) &&
        matchesDimensionFilters(p, { checkMode: true, checkFirm: true })
      );
      if (instantPeriod.reportPeriod !== 'all') {
        const savedName = await reportService.downloadFirmFinancialExcel({
          report_period: instantPeriod.reportPeriod,
          month: instantPeriod.reportPeriod === 'monthly' ? instantPeriod.month : undefined,
          year: Number(instantPeriod.year),
          year_mode: instantPeriod.reportPeriod === 'yearly' ? instantPeriod.yearMode : 'calendar',
          financial_year: instantPeriod.reportPeriod === 'yearly' && instantPeriod.yearMode === 'financial' ? instantPeriod.financialYear : undefined,
          branch: campusFilter,
          firm_code: instantFilters.firmCode || 'ALL',
          standard: instantFilters.standard || 'ALL',
          batch: instantFilters.batch || 'ALL',
          payment_mode: instantFilters.paymentMode || 'ALL',
          report_type: 'student_fees'
        });
        toast.success(`Downloaded ${savedName}!`);
      } else {
        const savedName = exportFeesToExcel(filtered, activeCampusName, activeInstantPeriodLabel);
        toast.success(`Downloaded ${savedName} (${filtered.length} receipt(s))!`);
      }
    } catch (err) {
      console.error(err);
      toast.error('Failed to export fees report');
    } finally {
      setExportingModule(null);
    }
  };

  const handleExportSalary = async () => {
    setExportingModule('salary');
    try {
      toast.info(`Compiling ${activeInstantPeriodLabel} faculty payroll records for Excel export...`);
      const [salaries, teachers] = await Promise.all([
        salaryService.getAll().catch(() => []),
        teacherService.getAll().catch(() => [])
      ]);

      const teacherMap = new Map();
      (teachers || []).forEach(t => {
        if (t.id) teacherMap.set(String(t.id), t);
        if (t._id) teacherMap.set(String(t._id), t);
        const tName = (t.name || t.full_name || '').trim().toLowerCase();
        if (tName) teacherMap.set(tName, t);
      });

      const enriched = (salaries || []).map(s => {
        const matchedTeacher =
          teacherMap.get(String(s.teacherId || '')) ||
          teacherMap.get((s.teacherName || '').trim().toLowerCase());
        const singleAssignedBatch =
          Array.isArray(matchedTeacher?.assigned_batches) && matchedTeacher.assigned_batches.length === 1
            ? matchedTeacher.assigned_batches[0]
            : '';
        return {
          ...s,
          branch: s.branch || matchedTeacher?.branch || '',
          standard: s.standard || normalizeStdShort('', singleAssignedBatch),
          batch: s.batch || normalizeBatchStream(singleAssignedBatch)
        };
      });

      let filtered = enriched;
      if (campusFilter !== 'ALL') {
        filtered = filtered.filter(s => matchesSelectedCampus(s.branch, s.teacherName));
      }
      filtered = filtered.filter(s =>
        matchesInstantPeriod(
          s.disbursedDate && s.disbursedDate !== '--' ? s.disbursedDate : (s.month || s.month_name)
        ) &&
        matchesDimensionFilters(s, { checkMode: true, checkFirm: true })
      );

      if (instantPeriod.reportPeriod !== 'all') {
        const savedName = await reportService.downloadFirmFinancialExcel({
          report_period: instantPeriod.reportPeriod,
          month: instantPeriod.reportPeriod === 'monthly' ? instantPeriod.month : undefined,
          year: Number(instantPeriod.year),
          year_mode: instantPeriod.reportPeriod === 'yearly' ? instantPeriod.yearMode : 'calendar',
          financial_year: instantPeriod.reportPeriod === 'yearly' && instantPeriod.yearMode === 'financial' ? instantPeriod.financialYear : undefined,
          branch: campusFilter,
          firm_code: instantFilters.firmCode || 'ALL',
          standard: instantFilters.standard || 'ALL',
          batch: instantFilters.batch || 'ALL',
          payment_mode: instantFilters.paymentMode || 'ALL',
          report_type: 'teacher_salary'
        });
        toast.success(`Downloaded ${savedName}!`);
      } else {
        const savedName = exportSalariesToExcel(filtered, activeCampusName, activeInstantPeriodLabel);
        toast.success(`Downloaded ${savedName} (${filtered.length} salary record(s))!`);
      }
    } catch (err) {
      console.error(err);
      toast.error('Failed to export salary report');
    } finally {
      setExportingModule(null);
    }
  };

  const handleDownloadSeparateFirmExcel = async (firmObj, periodOverride) => {
    const key = `sep_firm_${firmObj.firm_code}_${periodOverride}`;
    setExportingModule(key);
    try {
      await reportService.downloadFirmFinancialExcel({
        report_period: periodOverride,
        month: periodOverride === 'monthly' ? instantPeriod.month : undefined,
        year: Number(instantPeriod.year),
        year_mode: periodOverride === 'yearly' ? instantPeriod.yearMode : 'calendar',
        financial_year: periodOverride === 'yearly' && instantPeriod.yearMode === 'financial' ? instantPeriod.financialYear : undefined,
        branch: firmObj.branch,
        firm_code: firmObj.firm_code,
        standard: instantFilters.standard,
        batch: instantFilters.batch,
        payment_mode: instantFilters.paymentMode,
        report_type: 'firm_wise'
      });
      toast.success(`Downloaded ${periodOverride === 'monthly' ? 'Monthly' : 'Yearly'} Excel for ${firmObj.display_name}!`);
    } catch (err) {
      toast.error(err.response?.data?.detail || `Failed to export Excel for ${firmObj.display_name}`);
    } finally {
      setExportingModule(null);
    }
  };

  const handleDownloadAllSeparateFirmExcels = async (periodOverride) => {
    const key = `sep_all_firms_${periodOverride}`;
    setExportingModule(key);
    try {
      const savedName = await reportService.downloadFirmFinancialZip({
        report_period: periodOverride,
        month: periodOverride === 'monthly' ? instantPeriod.month : undefined,
        year: Number(instantPeriod.year),
        year_mode: periodOverride === 'yearly' ? instantPeriod.yearMode : 'calendar',
        financial_year: periodOverride === 'yearly' && instantPeriod.yearMode === 'financial' ? instantPeriod.financialYear : undefined,
        branch: campusFilter,
        firm_code: instantFilters.firmCode || 'ALL',
        standard: instantFilters.standard,
        batch: instantFilters.batch,
        payment_mode: instantFilters.paymentMode,
        report_type: 'firm_wise'
      });
      toast.success(`Downloaded ${savedName} (separate ${periodOverride} .xlsx file per firm inside ZIP)!`);
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Failed to download separate firm Excel files');
    } finally {
      setExportingModule(null);
    }
  };

  const handleExportDiscounts = async () => {
    setExportingModule('discounts');
    try {
      toast.info(`Compiling ${activeInstantPeriodLabel} concessions dataset for Excel export...`);
      const students = await studentService.getAll().catch(() => []);
      let withDisc = (students || []).filter(s => Number(s.discountAmount || s.discountRequestedAmount || 0) > 0 || s.discountStatus === 'APPROVED');
      if (campusFilter !== 'ALL') {
        withDisc = withDisc.filter(s => matchesSelectedCampus(s.branch, s.batch || s.rollNumber));
      }
      withDisc = withDisc.filter(s =>
        matchesInstantPeriod(
          s.discountApprovedAt || s.discountRequestedAt || s.updated_at || s.admission_date || s.created_at,
          s.academic_year || s.academicYear
        ) &&
        matchesDimensionFilters(s, { checkMode: false, checkFirm: true })
      );
      const savedName = exportDiscountsToExcel(withDisc, activeCampusName, activeInstantPeriodLabel);
      toast.success(`Downloaded ${savedName} (${withDisc.length} concession record(s))!`);
    } catch (err) {
      console.error(err);
      toast.error('Failed to export concessions report');
    } finally {
      setExportingModule(null);
    }
  };

  const handleExportPassout = async () => {
    setExportingModule('passout');
    try {
      toast.info(`Fetching ${activeInstantPeriodLabel} passout alumni records for Excel export...`);
      const list = await passoutService.getAll().catch(() => []);
      let filtered = list || [];
      if (campusFilter !== 'ALL') {
        filtered = filtered.filter(p => matchesSelectedCampus(p.branch, p.batch || p.roll_number));
      }
      filtered = filtered.filter(p =>
        matchesInstantPeriod(p.passing_date || p.created_at, p.passing_year) &&
        matchesDimensionFilters(p, { checkMode: false, checkFirm: false })
      );

      const headers = ['Roll Number', 'Student Name', 'Standard', 'Passing Year', 'Final Grade / %', 'Stream', 'Campus Branch', 'Alumni Contact'];
      const rows = filtered.map(p => [
        p.roll_number || p.student_id || 'N/A',
        p.full_name || p.name || 'Alumni',
        p.standard || '12th',
        p.passing_year || '2025',
        p.final_percentage ? `${p.final_percentage}%` : (p.grade || 'A+'),
        p.stream || 'Science',
        p.branch || activeCampusName,
        p.mobile || p.contact_number || 'N/A'
      ]);

      const safePeriod = activeInstantPeriodLabel.replace(/[^a-zA-Z0-9]+/g, '_');
      const savedName = exportToExcel({
        filename: `Shubham_Classes_Kolhapur_Passout_Students_${safePeriod}_${new Date().toISOString().slice(0, 10)}`,
        sheetName: 'Passout Students',
        title: 'SHUBHAM CLASSES - KOLHAPUR',
        subtitle: `PASSOUT ALUMNI & ACADEMIC ACHIEVERS REGISTER (${activeInstantPeriodLabel.toUpperCase()})`,
        campus: `${activeCampusName} | Period: ${activeInstantPeriodLabel}`,
        headers,
        rows
      });
      toast.success(`Downloaded ${savedName} (${filtered.length} passout record(s))!`);
    } catch (err) {
      console.error(err);
      toast.error('Failed to export passout report');
    } finally {
      setExportingModule(null);
    }
  };

  const handleExportBooksFees = async () => {
    setExportingModule('books_fees');
    try {
      toast.info(`Compiling ${activeInstantPeriodLabel} Books Fee records for Excel export...`);
      const branchArg = campusFilter !== 'ALL' ? campusFilter : undefined;
      const records = await feeService.getBooksFees({ branch: branchArg });
      const filtered = (records || []).filter(p =>
        matchesInstantPeriod(p.paymentDate || p.payment_date || p.created_at, p.academicYear || p.academic_year) &&
        matchesDimensionFilters(p, { checkMode: true, checkFirm: false })
      );
      const savedName = exportBooksFeesToExcel(filtered, activeCampusName, activeInstantPeriodLabel);
      toast.success(`Downloaded ${savedName} (${filtered.length} Books Fee record(s))!`);
    } catch (err) {
      console.error(err);
      toast.error('Failed to export Books Fee report');
    } finally {
      setExportingModule(null);
    }
  };

  const handleExportStudentTests = async () => {
    setExportingModule('student_tests');
    try {
      toast.info(`Compiling ${activeInstantPeriodLabel} student test records for Excel export...`);
      const branchArg = campusFilter !== 'ALL' ? campusFilter : undefined;
      const records = await marksService.getAll({ branch: branchArg });
      let filtered = records || [];
      if (campusFilter !== 'ALL') {
        filtered = filtered.filter(r => (r.branch || '').toLowerCase().includes(campusFilter.toLowerCase()));
      }
      filtered = filtered.filter(r =>
        matchesInstantPeriod(r.date || r.exam_date || r.created_at) &&
        matchesDimensionFilters(r, { checkMode: false, checkFirm: false })
      );
      const savedName = exportStudentTestsToExcel(filtered, activeCampusName, activeInstantPeriodLabel);
      toast.success(`Downloaded ${savedName} (${filtered.length} test record(s))!`);
    } catch (err) {
      console.error(err);
      toast.error('Failed to export student test records');
    } finally {
      setExportingModule(null);
    }
  };

  return (
    <div className="d-flex flex-column gap-4">
      {/* Header Banner with Official Branding */}
      <div
        className="p-3 p-md-4 rounded-4 shadow-sm text-white position-relative overflow-hidden"
        style={{
          background: 'linear-gradient(135deg, #8B1216 0%, #600B0E 60%, #3D0406 100%)',
          border: '1px solid rgba(255, 255, 255, 0.15)'
        }}
      >
        <div className="d-flex flex-column flex-lg-row align-items-lg-center justify-content-between gap-3 position-relative" style={{ zIndex: 1 }}>
          <div className="d-flex flex-column flex-sm-row align-items-start align-items-sm-center gap-2.5 gap-sm-3">
            <div
              className="d-flex align-items-center justify-content-center p-2 rounded-3 shadow-sm bg-white flex-shrink-0"
              style={{ maxHeight: '64px' }}
            >
              <img
                src="/assets/shubham-logo.png"
                alt="Shubham Academy"
                style={{
                  maxHeight: '46px',
                  width: 'auto',
                  objectFit: 'contain'
                }}
              />
            </div>
            <div style={{ minWidth: 0 }}>
              <div className="d-flex align-items-center gap-2 flex-wrap mb-1">
                <span className="badge rounded-pill bg-white text-danger fw-bold px-2.5 py-0.5" style={{ fontSize: '0.72rem' }}>
                  🎓 SHUBHAM ACADEMY
                </span>
                <span className="badge rounded-pill bg-warning text-dark fw-bold px-2.5 py-0.5" style={{ fontSize: '0.72rem' }}>
                  {isSuper ? '👑 SUPER ADMIN AUDIT' : '🏛️ CAMPUS ADMIN ACCESS'}
                </span>
              </div>
              <h2 className="m-0 fw-bold text-white" style={{ fontSize: 'clamp(1.15rem, 2.6vw, 1.45rem)', letterSpacing: '-0.02em' }}>
                Official Academy Audit &amp; Reports Center
              </h2>
              <span className="text-white text-opacity-80 d-block mt-0.5" style={{ fontSize: '0.82rem' }}>
                Generate official Excel reports and view cross-campus ledgers for <strong>Mangalvar Peth</strong> &amp; <strong>Tarabai Park</strong>.
              </span>
            </div>
          </div>

          {/* Campus Switcher for Super Admin */}
          {isSuper && (
            <div className="d-flex flex-wrap justify-content-center align-items-center p-1.5 rounded-4 bg-white bg-opacity-15 border border-white border-opacity-25 w-100 w-lg-auto" style={{ gap: '4px' }}>
              <button
                type="button"
                onClick={() => setCampusFilter('ALL')}
                className={`btn btn-sm rounded-pill px-3 py-1 fw-bold transition-all ${
                  campusFilter === 'ALL'
                    ? 'btn-light text-danger shadow-xs'
                    : 'text-white border-0 bg-transparent'
                }`}
                style={{ fontSize: '0.74rem' }}
              >
                🌐 Both Campuses
              </button>
              <button
                type="button"
                onClick={() => setCampusFilter('Mangalvar Peth')}
                className={`btn btn-sm rounded-pill px-3 py-1 fw-bold transition-all ${
                  campusFilter === 'Mangalvar Peth'
                    ? 'btn-light text-danger shadow-xs'
                    : 'text-white border-0 bg-transparent'
                }`}
                style={{ fontSize: '0.74rem' }}
              >
                🏛️ Mangalvar Peth
              </button>
              <button
                type="button"
                onClick={() => setCampusFilter('Tarabai Park')}
                className={`btn btn-sm rounded-pill px-3 py-1 fw-bold transition-all ${
                  campusFilter === 'Tarabai Park'
                    ? 'btn-light text-danger shadow-xs'
                    : 'text-white border-0 bg-transparent'
                }`}
                style={{ fontSize: '0.74rem' }}
              >
                🌲 Tarabai Park
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Direct Clickable Download Fallback Banner */}
      {lastDownload && (
        <div className="p-3 bg-success-subtle border border-success rounded-3 d-flex flex-wrap align-items-center justify-content-between gap-2">
          <div className="small text-success-emphasis fw-semibold d-flex align-items-center gap-2">
            <FileSpreadsheet size={16} />
            <span>Ready: <strong>{lastDownload.filename}</strong></span>
          </div>
          <div className="d-flex align-items-center gap-2">
            <a
              href={lastDownload.url}
              download={lastDownload.filename}
              className="btn btn-sm btn-success fw-semibold d-inline-flex align-items-center gap-1.5"
            >
              <Download size={14} /> Click Here to Save File
            </a>
            <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => setLastDownload(null)}>
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Firm-wise Financial Management & Reports Section */}
      <FirmFinancialReportsPanel
        fixedBranch={!isSuper ? userBranch : null}
        isSuperAdmin={isSuper}
        sharedBranch={isSuper ? campusFilter : null}
        onBranchChange={isSuper ? setCampusFilter : null}
        sharedPeriod={instantPeriod}
        onPeriodChange={setInstantPeriod}
        sharedFilters={instantFilters}
        onFiltersChange={setInstantFilters}
      />

      {/* Registered Students by Different Firms & Firm-wise Excel Export */}
      {studentsByFirmData?.by_firm?.length > 0 && (
        <div className="sa-card p-3.5 bg-white border rounded-4 shadow-xs">
          <div className="d-flex flex-column flex-lg-row align-items-lg-center justify-content-between gap-2 mb-3">
            <div>
              <h4 className="fw-bold text-sa-charcoal m-0 fs-5 d-flex align-items-center gap-2">
                <Users size={19} className="text-primary" />
                <span>Registered Students by Firm ({studentsByFirmData.summary?.total_students || 0} Total)</span>
              </h4>
              <span className="text-muted small d-block mt-0.5">
                Live breakdown of registered students across {studentsByFirmData.by_firm.length} firm(s) with individual and combined Excel (.xlsx) reports.
              </span>
            </div>
            <div className="d-flex flex-wrap gap-2">
              <button
                type="button"
                className="btn btn-sm btn-outline-success fw-semibold d-inline-flex align-items-center gap-1.5"
                disabled={Boolean(exportingModule)}
                onClick={handleExportStudents}
              >
                <FileSpreadsheet size={14} />
                <span>{exportingModule === 'students' ? 'Exporting...' : 'All Firms Combined (.xlsx)'}</span>
              </button>
              <button
                type="button"
                className="btn btn-sm btn-primary fw-semibold d-inline-flex align-items-center gap-1.5"
                disabled={Boolean(exportingModule)}
                onClick={() => handleExportSeparateStudentsPerFirm(null)}
              >
                <FileSpreadsheet size={14} />
                <span>
                  {exportingModule === 'students_separate_firms'
                    ? 'Downloading...'
                    : `All ${studentsByFirmData.by_firm.length} Firms Separate (.xlsx)`}
                </span>
              </button>
            </div>
          </div>

          <div className="row g-2.5">
            {studentsByFirmData.by_firm.map((fb) => {
              const btnKey = `stu_firm_${fb.firm_code}`;
              return (
                <div key={fb.firm_code} className="col-12 col-md-6 col-xl-3">
                  <div className="p-3 border rounded-3 bg-light-subtle h-100 d-flex flex-column justify-content-between gap-2">
                    <div>
                      <div className="d-flex justify-content-between align-items-start gap-2 mb-1">
                        <div className="fw-bold text-sa-charcoal" style={{ fontSize: '12.8px' }}>{fb.firm_name}</div>
                        <span className="badge bg-primary-subtle text-primary border border-primary-subtle fw-bold" style={{ fontSize: '11px' }}>
                          {fb.student_count} Student{fb.student_count === 1 ? '' : 's'}
                        </span>
                      </div>
                      <div className="text-muted mb-2" style={{ fontSize: '11px' }}>
                        {fb.branch} • {fb.timing}
                      </div>
                      <div className="p-2 rounded-2 bg-white border" style={{ fontSize: '11.2px' }}>
                        <div className="d-flex justify-content-between">
                          <span className="text-muted">Net Tuition:</span>
                          <strong>₹ {Number(fb.total_fees || 0).toLocaleString('en-IN')}</strong>
                        </div>
                        <div className="d-flex justify-content-between">
                          <span className="text-muted">Tuition Paid:</span>
                          <strong className="text-success">₹ {Number(fb.paid_fees || 0).toLocaleString('en-IN')}</strong>
                        </div>
                        <div className="d-flex justify-content-between">
                          <span className="text-muted">Tuition Dues:</span>
                          <strong className="text-danger">₹ {Number(fb.pending_fees || 0).toLocaleString('en-IN')}</strong>
                        </div>
                        <div className="d-flex justify-content-between">
                          <span className="text-muted">Books Paid:</span>
                          <strong className="text-primary">₹ {Number(fb.books_fee_paid || 0).toLocaleString('en-IN')}</strong>
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-xs btn-outline-success fw-semibold w-100 d-inline-flex align-items-center justify-content-center gap-1"
                      style={{ fontSize: '11.5px', padding: '5px 8px' }}
                      disabled={Boolean(exportingModule)}
                      onClick={() => handleExportSeparateStudentsPerFirm(fb)}
                    >
                      <FileSpreadsheet size={12} />
                      <span>{exportingModule === btnKey ? 'Exporting...' : 'Download Firm Students (.xlsx)'}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Row 1: Excel Generation Suite (Requirement 36) */}
      <div>
        <div className="d-flex flex-column flex-lg-row align-items-lg-center justify-content-between gap-3 mb-3 p-3.5 bg-white border rounded-4 shadow-xs">
          <div>
            <h4 className="fw-bold text-sa-charcoal m-0 fs-5 d-flex align-items-center gap-2">
              <FileSpreadsheet size={20} className="text-success" />
              <span>Instant Excel Reports Generation</span>
            </h4>
            <span className="text-muted small d-block mt-0.5">
              All exports below dynamically filter by <strong>{activeInstantPeriodLabel}</strong> and <strong>{activeCampusName}</strong>.
            </span>
          </div>

          <div className="d-flex flex-wrap align-items-center gap-2">
            {/* Period Type Toggle */}
            <div className="btn-group btn-group-sm" role="group" aria-label="Report period filter">
              {[
                { id: 'monthly', label: 'Monthly' },
                { id: 'yearly', label: 'Yearly' },
                { id: 'all', label: 'All Time' }
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setInstantPeriod((prev) => ({ ...prev, reportPeriod: opt.id }))}
                  className={`btn fw-semibold ${
                    instantPeriod.reportPeriod === opt.id ? 'btn-danger' : 'btn-outline-secondary'
                  }`}
                  style={
                    instantPeriod.reportPeriod === opt.id
                      ? { backgroundColor: '#8B1216', borderColor: '#8B1216' }
                      : {}
                  }
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {instantPeriod.reportPeriod === 'monthly' && (
              <>
                <select
                  className="form-select form-select-sm w-auto"
                  value={instantPeriod.month}
                  onChange={(e) => setInstantPeriod((prev) => ({ ...prev, month: e.target.value }))}
                >
                  {MONTH_NAMES.map((mName, idx) => (
                    <option key={mName} value={String(idx + 1)}>{mName}</option>
                  ))}
                </select>
                <select
                  className="form-select form-select-sm w-auto"
                  value={instantPeriod.year}
                  onChange={(e) => setInstantPeriod((prev) => ({ ...prev, year: e.target.value }))}
                >
                  {instantYearOptions.map((y) => (
                    <option key={y} value={y}>{y}</option>
                  ))}
                </select>
              </>
            )}

            {instantPeriod.reportPeriod === 'yearly' && (
              <>
                <select
                  className="form-select form-select-sm w-auto"
                  value={instantPeriod.yearMode}
                  onChange={(e) => setInstantPeriod((prev) => ({ ...prev, yearMode: e.target.value }))}
                >
                  <option value="calendar">Calendar Year</option>
                  <option value="financial">Financial Year (Apr–Mar)</option>
                </select>
                {instantPeriod.yearMode === 'financial' ? (
                  <select
                    className="form-select form-select-sm w-auto"
                    value={instantPeriod.financialYear}
                    onChange={(e) => setInstantPeriod((prev) => ({ ...prev, financialYear: e.target.value }))}
                  >
                    {instantFYOptions.map((fy) => (
                      <option key={fy} value={fy}>FY {fy}</option>
                    ))}
                  </select>
                ) : (
                  <select
                    className="form-select form-select-sm w-auto"
                    value={instantPeriod.year}
                    onChange={(e) => setInstantPeriod((prev) => ({ ...prev, year: e.target.value }))}
                  >
                    {instantYearOptions.map((y) => (
                      <option key={y} value={y}>{y}</option>
                    ))}
                  </select>
                )}
              </>
            )}

            <span className="badge bg-light text-secondary border px-2.5 py-1.5 fw-semibold small">
              Scope: {activeCampusName}
            </span>

            {/* Synced Firm / Std / Batch / Mode Filters for Instant Excel Exports */}
            <select
              className="form-select form-select-sm w-auto"
              title="Filter by Firm"
              value={instantFilters.firmCode}
              onChange={(e) => setInstantFilters((prev) => ({ ...prev, firmCode: e.target.value }))}
            >
              <option value="ALL">All Firms</option>
              {instantAvailableFirms.map((f) => (
                <option key={f.firm_code} value={f.firm_code}>{f.firm_name} ({f.branch === 'Mangalvar Peth' ? f.timing.replace(' Batch', '') : f.standards.join('/')})</option>
              ))}
            </select>
            <select
              className="form-select form-select-sm w-auto"
              title="Filter by Standard"
              value={instantFilters.standard}
              onChange={(e) => setInstantFilters((prev) => ({ ...prev, standard: e.target.value }))}
            >
              <option value="ALL">All Std</option>
              <option value="11th">11th</option>
              <option value="12th">12th</option>
            </select>
            <select
              className="form-select form-select-sm w-auto"
              title="Filter by Batch"
              value={instantFilters.batch}
              onChange={(e) => setInstantFilters((prev) => ({ ...prev, batch: e.target.value }))}
            >
              <option value="ALL">All Batch</option>
              <option value="PCM">PCM</option>
              <option value="PCB">PCB</option>
              <option value="PCMB">PCMB</option>
            </select>
            <select
              className="form-select form-select-sm w-auto"
              title="Filter by Payment Mode"
              value={instantFilters.paymentMode}
              onChange={(e) => setInstantFilters((prev) => ({ ...prev, paymentMode: e.target.value }))}
            >
              <option value="ALL">All Modes</option>
              <option value="Cash">Cash</option>
              <option value="Online">Online</option>
            </select>
          </div>
        </div>

        <div className="row g-3">
          {/* Card 1: Students Roster & Fee Ledger */}
          <div className="col-12 col-md-6 col-xl-4">
            <div className="sa-card p-3.5 bg-white border rounded-3 h-100 d-flex flex-column justify-content-between shadow-2xs hover-lift transition-all">
              <div>
                <div className="d-flex align-items-center justify-content-between mb-2">
                  <div className="p-2 rounded-2 bg-primary-subtle text-primary">
                    <Users size={18} />
                  </div>
                  <span className="badge bg-light text-primary border small fw-bold">Students Module</span>
                </div>
                <h6 className="fw-bold text-sa-charcoal mb-1 fs-6">Registered Students (Firm-wise Roster)</h6>
                <p className="text-muted small mb-3" style={{ fontSize: '12px', lineHeight: 1.4 }}>
                  Complete firm-wise directory with separate firm tabs, roll numbers, parent contacts, tuition &amp; books fees, and dues.
                </p>
              </div>
              <div className="d-flex flex-column gap-1.5">
                <button
                  type="button"
                  className="btn btn-sm btn-outline-success w-100 d-flex align-items-center justify-content-center gap-1.5 fw-semibold py-2 rounded-2"
                  onClick={handleExportStudents}
                  disabled={Boolean(exportingModule)}
                >
                  <FileSpreadsheet size={15} />
                  <span>{exportingModule === 'students' ? 'Exporting...' : 'Download Firm-wise Excel (.xlsx)'}</span>
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-outline-primary w-100 d-flex align-items-center justify-content-center gap-1.5 fw-semibold py-1.5 rounded-2"
                  onClick={() => handleExportSeparateStudentsPerFirm(null)}
                  disabled={Boolean(exportingModule)}
                >
                  <FileSpreadsheet size={14} />
                  <span>{exportingModule === 'students_separate_firms' ? 'Downloading...' : `Separate Excel Per Firm (${instantAvailableFirms.length} files)`}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Dedicated Card: Separate Students Data Registered in Separate Firms */}
          <div className="col-12 col-md-6 col-xl-4">
            <div className="sa-card p-3.5 bg-white border rounded-3 h-100 d-flex flex-column justify-content-between shadow-2xs hover-lift transition-all" style={{ borderColor: '#BFDBFE' }}>
              <div>
                <div className="d-flex align-items-center justify-content-between mb-2">
                  <div className="p-2 rounded-2 bg-primary-subtle text-primary">
                    <Building2 size={18} />
                  </div>
                  <span className="badge bg-primary-subtle text-primary border border-primary-subtle small fw-bold">Separate Firms</span>
                </div>
                <h6 className="fw-bold text-sa-charcoal mb-1 fs-6">Separate Students Data by Firm</h6>
                <p className="text-muted small mb-2.5" style={{ fontSize: '12px', lineHeight: 1.4 }}>
                  Download a dedicated Excel (.xlsx) report for students registered under each individual firm.
                </p>
                <div className="d-flex flex-column gap-1.5 mb-2">
                  {instantAvailableFirms.map((f) => {
                    const btnKey = `stu_firm_${f.firm_code}`;
                    return (
                      <button
                        key={f.firm_code}
                        type="button"
                        className="btn btn-xs btn-outline-primary w-100 d-flex align-items-center justify-content-between px-2.5 py-1.5 fw-semibold rounded-2"
                        style={{ fontSize: '11.5px' }}
                        onClick={() => handleExportSeparateStudentsPerFirm(f)}
                        disabled={Boolean(exportingModule)}
                      >
                        <span className="text-truncate">{f.display_name}</span>
                        <span className="ms-1 flex-shrink-0">{exportingModule === btnKey ? '...' : '.xlsx'}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
              <button
                type="button"
                className="btn btn-sm btn-primary w-100 d-flex align-items-center justify-content-center gap-1.5 fw-semibold py-2 rounded-2"
                onClick={() => handleExportSeparateStudentsPerFirm(null)}
                disabled={Boolean(exportingModule)}
              >
                <FileSpreadsheet size={15} />
                <span>{exportingModule === 'students_separate_firms' ? 'Downloading...' : `Download All ${instantAvailableFirms.length} Firm Files (.xlsx)`}</span>
              </button>
            </div>
          </div>

          {/* Card 2: Fee Collections & Payments */}
          <div className="col-12 col-md-6 col-xl-4">
            <div className="sa-card p-3.5 bg-white border rounded-3 h-100 d-flex flex-column justify-content-between shadow-2xs hover-lift transition-all">
              <div>
                <div className="d-flex align-items-center justify-content-between mb-2">
                  <div className="p-2 rounded-2 bg-success-subtle text-success">
                    <IndianRupee size={18} />
                  </div>
                  <span className="badge bg-light text-success border small fw-bold">Finance Module</span>
                </div>
                <h6 className="fw-bold text-sa-charcoal mb-1 fs-6">Fee Collections &amp; Audit Trail</h6>
                <p className="text-muted small mb-3" style={{ fontSize: '12px', lineHeight: 1.4 }}>
                  Every receipt transaction, mode (UPI/Cash/Cheque), transaction references, dates, and balance reconciliation.
                </p>
              </div>
              <button
                type="button"
                className="btn btn-sm btn-outline-success w-100 d-flex align-items-center justify-content-center gap-1.5 fw-semibold py-2 rounded-2"
                onClick={handleExportFees}
                disabled={exportingModule === 'fees'}
              >
                <FileSpreadsheet size={15} />
                <span>{exportingModule === 'fees' ? 'Exporting...' : 'Download Fees Excel (.xlsx)'}</span>
              </button>
            </div>
          </div>

          {/* Card 3: Faculty Payroll & Salary */}
          <div className="col-12 col-md-6 col-xl-4">
            <div className="sa-card p-3.5 bg-white border rounded-3 h-100 d-flex flex-column justify-content-between shadow-2xs hover-lift transition-all">
              <div>
                <div className="d-flex align-items-center justify-content-between mb-2">
                  <div className="p-2 rounded-2 bg-warning-subtle text-dark">
                    <CreditCard size={18} />
                  </div>
                  <span className="badge bg-light text-warning-emphasis border small fw-bold">Payroll Module</span>
                </div>
                <h6 className="fw-bold text-sa-charcoal mb-1 fs-6">Faculty Salary &amp; Payroll Register</h6>
                <p className="text-muted small mb-3" style={{ fontSize: '12px', lineHeight: 1.4 }}>
                  Disbursement audit: working hours logged, hourly rate (₹500/hr), advance recovery, net payable, and transaction status.
                </p>
              </div>
              <button
                type="button"
                className="btn btn-sm btn-outline-success w-100 d-flex align-items-center justify-content-center gap-1.5 fw-semibold py-2 rounded-2"
                onClick={handleExportSalary}
                disabled={exportingModule === 'salary'}
              >
                <FileSpreadsheet size={15} />
                <span>{exportingModule === 'salary' ? 'Exporting...' : 'Download Salary Excel (.xlsx)'}</span>
              </button>
            </div>
          </div>

          {/* Card 4: Fee Concessions & Approvals */}
          <div className="col-12 col-md-6 col-xl-4">
            <div className="sa-card p-3.5 bg-white border rounded-3 h-100 d-flex flex-column justify-content-between shadow-2xs hover-lift transition-all">
              <div>
                <div className="d-flex align-items-center justify-content-between mb-2">
                  <div className="p-2 rounded-2 bg-danger-subtle text-danger">
                    <ShieldCheck size={18} />
                  </div>
                  <span className="badge bg-light text-danger border small fw-bold">Discounts &amp; Limits</span>
                </div>
                <h6 className="fw-bold text-sa-charcoal mb-1 fs-6">Fee Concessions &amp; Approvals Audit</h6>
                <p className="text-muted small mb-3" style={{ fontSize: '12px', lineHeight: 1.4 }}>
                  Audit log of discounts approved by Admin (within ₹10,000 limit) and exceptional cases approved by Super Admin.
                </p>
              </div>
              <button
                type="button"
                className="btn btn-sm btn-outline-success w-100 d-flex align-items-center justify-content-center gap-1.5 fw-semibold py-2 rounded-2"
                onClick={handleExportDiscounts}
                disabled={exportingModule === 'discounts'}
              >
                <FileSpreadsheet size={15} />
                <span>{exportingModule === 'discounts' ? 'Exporting...' : 'Download Concessions Excel (.xlsx)'}</span>
              </button>
            </div>
          </div>

          {/* Card 5b: Books Fee – Abhishek Traders */}
          <div className="col-12 col-md-6 col-xl-4">
            <div className="sa-card p-3.5 bg-white border rounded-3 h-100 d-flex flex-column justify-content-between shadow-2xs hover-lift transition-all">
              <div>
                <div className="d-flex align-items-center justify-content-between mb-2">
                  <div className="p-2 rounded-2 bg-warning-subtle text-warning-emphasis">
                    <BookOpen size={18} />
                  </div>
                  <span className="badge bg-light text-warning-emphasis border small fw-bold">Abhishek Traders</span>
                </div>
                <h6 className="fw-bold text-sa-charcoal mb-1 fs-6">Books Fee Collection Report</h6>
                <p className="text-muted small mb-3" style={{ fontSize: '12px', lineHeight: 1.4 }}>
                  Separate Books Fee ledger for books supplied by Abhishek Traders: receipt numbers, paid/pending amounts, and modes.
                </p>
              </div>
              <button
                type="button"
                className="btn btn-sm btn-outline-success w-100 d-flex align-items-center justify-content-center gap-1.5 fw-semibold py-2 rounded-2"
                onClick={handleExportBooksFees}
                disabled={exportingModule === 'books_fees'}
              >
                <FileSpreadsheet size={15} />
                <span>{exportingModule === 'books_fees' ? 'Exporting...' : 'Download Books Fee Excel (.xlsx)'}</span>
              </button>
            </div>
          </div>

          {/* Card 6: Student Test Records & Results */}
          <div className="col-12 col-md-6 col-xl-4">
            <div className="sa-card p-3.5 bg-white border rounded-3 h-100 d-flex flex-column justify-content-between shadow-2xs hover-lift transition-all">
              <div>
                <div className="d-flex align-items-center justify-content-between mb-2">
                  <div className="p-2 rounded-2 bg-info-subtle text-info-emphasis">
                    <GraduationCap size={18} />
                  </div>
                  <span className="badge bg-light text-info-emphasis border small fw-bold">Examinations</span>
                </div>
                <h6 className="fw-bold text-sa-charcoal mb-1 fs-6">Student Test Records &amp; Results</h6>
                <p className="text-muted small mb-3" style={{ fontSize: '12px', lineHeight: 1.4 }}>
                  Complete student test scores: test name, subject, date, max marks, obtained marks, percentage, and pass/fail status.
                </p>
              </div>
              <button
                type="button"
                className="btn btn-sm btn-outline-success w-100 d-flex align-items-center justify-content-center gap-1.5 fw-semibold py-2 rounded-2"
                onClick={handleExportStudentTests}
                disabled={exportingModule === 'student_tests'}
              >
                <FileSpreadsheet size={15} />
                <span>{exportingModule === 'student_tests' ? 'Exporting...' : 'Download Test Results Excel (.xlsx)'}</span>
              </button>
            </div>
          </div>

          {/* Card 5: Passout Alumni Students */}
          <div className="col-12 col-md-6 col-xl-4">
            <div className="sa-card p-3.5 bg-white border rounded-3 h-100 d-flex flex-column justify-content-between shadow-2xs hover-lift transition-all">
              <div>
                <div className="d-flex align-items-center justify-content-between mb-2">
                  <div className="p-2 rounded-2 bg-info-subtle text-info-emphasis">
                    <GraduationCap size={18} />
                  </div>
                  <span className="badge bg-light text-info-emphasis border small fw-bold">Alumni Module</span>
                </div>
                <h6 className="fw-bold text-sa-charcoal mb-1 fs-6">Passout Students &amp; Alumni Archive</h6>
                <p className="text-muted small mb-3" style={{ fontSize: '12px', lineHeight: 1.4 }}>
                  Archive of passed-out batches, passing years, academic scores/grades, stream, and alumni contact records.
                </p>
              </div>
              <button
                type="button"
                className="btn btn-sm btn-outline-success w-100 d-flex align-items-center justify-content-center gap-1.5 fw-semibold py-2 rounded-2"
                onClick={handleExportPassout}
                disabled={exportingModule === 'passout'}
              >
                <FileSpreadsheet size={15} />
                <span>{exportingModule === 'passout' ? 'Exporting...' : 'Download Passout Excel (.xlsx)'}</span>
              </button>
            </div>
          </div>

          {/* Card 6: Syllabus Pacing & Topic Duration Matrix */}
          <div className="col-12 col-md-6 col-xl-4">
            <div className="sa-card p-3.5 bg-white border rounded-3 h-100 d-flex flex-column justify-content-between shadow-2xs hover-lift transition-all">
              <div>
                <div className="d-flex align-items-center justify-content-between mb-2">
                  <div className="p-2 rounded-2 text-white" style={{ backgroundColor: '#8B1216' }}>
                    <BookOpen size={18} />
                  </div>
                  <span className="badge bg-danger-subtle text-danger border small fw-bold">Syllabus Module</span>
                </div>
                <h6 className="fw-bold text-sa-charcoal mb-1 fs-6">Topic Duration &amp; Curriculum Matrix</h6>
                <p className="text-muted small mb-3" style={{ fontSize: '12px', lineHeight: 1.4 }}>
                  Annual academic pacing matrix, period consumption, subject progression, and curriculum targets.
                </p>
              </div>
              <button
                type="button"
                className="btn btn-sm text-white w-100 d-flex align-items-center justify-content-center gap-1.5 fw-semibold py-2 rounded-2 shadow-xs"
                style={{ backgroundColor: '#8B1216' }}
                onClick={() => navigate('/admin/topic-duration')}
              >
                <span>Open Matrix &amp; Excel Exporter</span>
                <ChevronRight size={15} />
              </button>
            </div>
          </div>

          {/* Card 7: Separate Firm-wise Monthly & Yearly Excel Workbooks */}
          <div className="col-12 col-xl-8">
            <div className="sa-card p-3.5 bg-white border rounded-3 h-100 d-flex flex-column justify-content-between shadow-2xs">
              <div>
                <div className="d-flex flex-column flex-sm-row align-items-sm-center justify-content-between gap-2 mb-2">
                  <div className="d-flex align-items-center gap-2">
                    <div className="p-2 rounded-2 bg-danger-subtle text-danger">
                      <Building2 size={18} />
                    </div>
                    <div>
                      <h6 className="fw-bold text-sa-charcoal m-0 fs-6">Separate Firm-wise Excel Files (Monthly &amp; Yearly)</h6>
                      <span className="text-muted" style={{ fontSize: '11.5px' }}>
                        Individual .xlsx file per firm: Fees Collected, Salary Disbursed from firm, Yearly Total &amp; Net Balance
                      </span>
                    </div>
                  </div>
                  <div className="d-flex gap-1.5 flex-wrap">
                    <button
                      type="button"
                      className="btn btn-xs btn-outline-danger fw-semibold d-inline-flex align-items-center gap-1"
                      style={{ fontSize: '11px', padding: '4px 8px' }}
                      disabled={Boolean(exportingModule)}
                      onClick={() => handleDownloadAllSeparateFirmExcels('monthly')}
                    >
                      <FileSpreadsheet size={12} />
                      <span>All Firms Monthly</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn-xs btn-success fw-semibold d-inline-flex align-items-center gap-1"
                      style={{ fontSize: '11px', padding: '4px 8px' }}
                      disabled={Boolean(exportingModule)}
                      onClick={() => handleDownloadAllSeparateFirmExcels('yearly')}
                    >
                      <FileSpreadsheet size={12} />
                      <span>All Firms Yearly</span>
                    </button>
                  </div>
                </div>

                <div className="row g-2 mt-1">
                  {instantAvailableFirms.map((f) => (
                    <div key={f.firm_code} className="col-12 col-sm-6">
                      <div className="p-2 rounded-2 border bg-light-subtle d-flex align-items-center justify-content-between gap-2">
                        <div className="overflow-hidden">
                          <div className="fw-semibold text-sa-charcoal text-truncate" style={{ fontSize: '12px' }}>
                            {f.firm_name}
                          </div>
                          <div className="text-muted text-truncate" style={{ fontSize: '10.5px' }}>
                            {f.branch} • {f.timing}
                          </div>
                        </div>
                        <div className="d-flex gap-1 flex-shrink-0">
                          <button
                            type="button"
                            className="btn btn-xs btn-outline-danger fw-semibold"
                            style={{ fontSize: '10.5px', padding: '3px 7px' }}
                            disabled={Boolean(exportingModule)}
                            onClick={() => handleDownloadSeparateFirmExcel(f, 'monthly')}
                          >
                            {exportingModule === `sep_firm_${f.firm_code}_monthly` ? '...' : 'Monthly'}
                          </button>
                          <button
                            type="button"
                            className="btn btn-xs btn-outline-success fw-semibold"
                            style={{ fontSize: '10.5px', padding: '3px 7px' }}
                            disabled={Boolean(exportingModule)}
                            onClick={() => handleDownloadSeparateFirmExcel(f, 'yearly')}
                          >
                            {exportingModule === `sep_firm_${f.firm_code}_yearly` ? '...' : 'Yearly'}
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Row 2: Archived Report Documents Table */}
      <div className="sa-card p-3 p-md-4 bg-white border rounded-3 shadow-2xs">
        <div className="d-flex align-items-center justify-content-between mb-3 pb-2 border-bottom flex-wrap gap-2">
          <div>
            <h5 className="fw-bold text-sa-charcoal m-0 fs-6">Official Archived Report Documents</h5>
            <span className="text-muted small">Generated internal audits and signed certificates</span>
          </div>
          <Button variant="primary" icon={Plus} onClick={() => setModalOpen(true)}>
            Generate Custom Archive Report
          </Button>
        </div>

        <Table
          columns={[
            { key: 'id', title: 'Ref No.', render: (val) => <span className="fw-bold text-sa-charcoal">{val}</span> },
            {
              key: 'name',
              title: 'Report Title',
              render: (val) => (
                <span className="fw-semibold text-sa-charcoal d-flex align-items-center gap-2">
                  <FileText size={16} className="text-sa-primary" />
                  {val}
                </span>
              )
            },
            {
              key: 'type',
              title: 'Domain / Type',
              render: (val) => <span className="badge bg-light text-dark border">{val}</span>
            },
            { key: 'fileFormat', title: 'Format' },
            { key: 'size', title: 'Size' },
            { key: 'generatedDate', title: 'Date' },
            { key: 'generatedBy', title: 'Issued By' },
            {
              key: 'id',
              title: 'Action',
              align: 'end',
              render: (val) => (
                <button
                  type="button"
                  className="btn btn-sm btn-outline-secondary d-flex align-items-center gap-1 rounded-2"
                  onClick={() => handleDownload(val)}
                >
                  <Download size={14} /> Download
                </button>
              )
            }
          ]}
          data={reports}
          loading={loading}
        />
      </div>

      {/* Modal: Generate Custom Report */}
      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title="Generate Custom Academy Report">
        <form onSubmit={handleGenerate}>
          <Input
            label="Report Title / Name"
            name="name"
            value={newReport.name}
            onChange={(e) => setNewReport({ ...newReport, name: e.target.value })}
            placeholder="e.g. Term 1 Class-Wise Attendance Analysis"
            required
          />
          <div className="row g-2">
            <div className="col-6">
              <Select
                label="Domain / Category"
                name="type"
                value={newReport.type}
                onChange={(e) => setNewReport({ ...newReport, type: e.target.value })}
                options={['Attendance', 'Financial', 'Academic', 'Security', 'General']}
              />
            </div>
            <div className="col-6">
              <Select
                label="File Format"
                name="fileFormat"
                value={newReport.fileFormat}
                onChange={(e) => setNewReport({ ...newReport, fileFormat: e.target.value })}
                options={['PDF', 'Excel (.xlsx)', 'CSV', 'JSON']}
              />
            </div>
          </div>
          <div className="d-flex justify-content-end gap-2 mt-4 pt-3 border-top">
            <Button variant="light" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit" variant="primary">Generate &amp; Archive</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
