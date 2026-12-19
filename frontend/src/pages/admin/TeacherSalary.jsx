import React, { useState, useEffect, useMemo } from 'react';
import Table from '../../components/common/Table';
import Button from '../../components/common/Button';
import Modal from '../../components/common/Modal';
import Input from '../../components/common/Input';
import salaryService from '../../services/salaryService';
import teacherService from '../../services/teacherService';
import notificationService from '../../services/notificationService';
import { FIRMS, getFirmByCode, getFirmsForBranch } from '../../config/firmConfig';
import { useAuth } from '../../hooks/useAuth';
import { getUserBranch, isSuperAdminUser } from '../../utils/branchUtils';
import {
  CreditCard,
  CheckCircle,
  Clock,
  Edit2,
  Calendar,
  Search,
  Filter,
  DollarSign,
  TrendingUp,
  AlertCircle,
  Sparkles,
  RefreshCw,
  Users,
  Download,
  Bell,
  Plus,
  Building2
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { toast } from 'react-toastify';

// Helper to check if month matches
const matchesMonth = (m1, m2) => {
  if (!m1 || !m2) return false;
  const s1 = String(m1).trim().toLowerCase();
  const s2 = String(m2).trim().toLowerCase();
  if (s1 === s2) return true;
  return s1.includes(s2) || s2.includes(s1);
};

export default function TeacherSalary() {
  const { user } = useAuth();
  const isSuper = isSuperAdminUser(user);
  const userBranch = getUserBranch(user) || 'Tarabai Park';
  const availableFirms = useMemo(
    () => getFirmsForBranch(isSuper ? 'ALL' : userBranch),
    [isSuper, userBranch]
  );

  const [salaries, setSalaries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [selectedRow, setSelectedRow] = useState(null);
  const [editForm, setEditForm] = useState({
    workingHours: 0,
    hourlyRate: 500,
    deductions: 0,
    recovery: 0,
    yearlySalary: 0,
    accountType: 'Academy',
    paymentMode: 'NEFT',
    netPayable: 0
  });
  const [generating, setGenerating] = useState(false);
  const [disburseModalOpen, setDisburseModalOpen] = useState(false);
  const [disburseForm, setDisburseForm] = useState({
    id: null,
    name: '',
    amount: '',
    firmCode: '',
    batch: 'PCM',
    paymentDate: new Date().toISOString().split('T')[0],
    paymentMode: 'Online',
    cashPaidBy: '',
    cashReceivedBy: '',
    transactionRef: '',
    remarks: ''
  });

  // Standalone firm-wise teacher salary recording (supports multiple firms per teacher)
  const [teachersList, setTeachersList] = useState([]);
  const [firmSalaryModalOpen, setFirmSalaryModalOpen] = useState(false);
  const [firmSalarySaving, setFirmSalarySaving] = useState(false);
  const [firmSalaryForm, setFirmSalaryForm] = useState({
    teacherId: '',
    branch: isSuper ? 'ALL' : userBranch,
    firmCode: '',
    batch: 'PCM',
    salaryMonth: new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric' }),
    salaryAmount: '',
    paymentDate: new Date().toISOString().split('T')[0],
    paymentMode: 'Online',
    cashPaidBy: user?.full_name || user?.name || '',
    cashReceivedBy: '',
    transactionRef: '',
    remarks: ''
  });

  const modalAvailableFirms = useMemo(
    () => getFirmsForBranch(isSuper ? (firmSalaryForm.branch || 'ALL') : userBranch),
    [isSuper, firmSalaryForm.branch, userBranch]
  );

  // Filter & Search states
  const [selectedMonth, setSelectedMonth] = useState('ALL');
  const [selectedFirmFilter, setSelectedFirmFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState('detailed'); // 'detailed' | 'monthly'

  // Determine current calendar month (e.g., 'November 2026')
  const currentMonthName = useMemo(() => {
    return new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  }, []);

  const fetchSalaries = async () => {
    setLoading(true);
    try {
      const [data, tList] = await Promise.all([
        salaryService.getAll(),
        teacherService.getAll().catch(() => [])
      ]);
      setSalaries(Array.isArray(data) ? data : []);
      setTeachersList(Array.isArray(tList) ? tList : []);
    } catch (err) {
      console.error('Failed to load salaries:', err);
      toast.error('Failed to load salary register');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSalaries();
  }, []);

  // Compute unique months list with current month always present at top
  const availableMonths = useMemo(() => {
    const list = [currentMonthName];
    salaries.forEach((s) => {
      if (s.month && !list.some((m) => matchesMonth(m, s.month))) {
        list.push(s.month);
      }
    });

    const now = new Date();
    for (let i = 1; i < 12; i++) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const mStr = d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
      if (!list.some((m) => matchesMonth(m, mStr))) {
        list.push(mStr);
      }
    }
    return list;
  }, [salaries, currentMonthName]);

  // Filtered salaries based on active month selection, firm filter, and search query
  const filteredSalaries = useMemo(() => {
    return salaries.filter((s) => {
      if (selectedMonth !== 'ALL' && !matchesMonth(s.month, selectedMonth)) {
        return false;
      }
      if (selectedFirmFilter !== 'ALL') {
        const matchesDirect = s.firmCode === selectedFirmFilter;
        const matchesInst = (s.installments || []).some((inst) => inst.firmCode === selectedFirmFilter);
        if (!matchesDirect && !matchesInst) return false;
      }
      if (searchQuery) {
        const q = searchQuery.toLowerCase();
        const tName = (s.teacherName || '').toLowerCase();
        const empId = (s.employeeId || '').toLowerCase();
        const sub = (s.subject || '').toLowerCase();
        const m = (s.month || '').toLowerCase();
        const fName = (s.firmName || '').toLowerCase();
        if (!tName.includes(q) && !empId.includes(q) && !sub.includes(q) && !m.includes(q) && !fName.includes(q)) {
          return false;
        }
      }
      return true;
    });
  }, [salaries, selectedMonth, selectedFirmFilter, searchQuery]);

  // Summary statistics for current or filtered view
  const stats = useMemo(() => {
    const targetSet = selectedMonth === 'ALL'
      ? salaries.filter((s) => matchesMonth(s.month, currentMonthName))
      : filteredSalaries;

    const dataset = targetSet.length > 0 ? targetSet : filteredSalaries;

    let totalGross = 0;
    let totalNet = 0;
    let totalPaid = 0;
    let totalPending = 0;
    let fullyPaidCount = 0;
    let pendingCount = 0;

    let totalHoursLogged = 0;
    dataset.forEach((s) => {
      const isPaid = s.status === 'Disbursed' || s.status === 'Fully Paid';
      const net = Number(s.netPayable) || 0;
      const paid = isPaid ? (Number(s.amountPaid) || net) : (Number(s.amountPaid) || 0);
      const pend = isPaid ? 0 : (s.amountPending != null ? Number(s.amountPending) : Math.max(0, net - paid));
      const hrs = Number(s.workingHours) || 0;
      totalGross += net;
      totalNet += net;
      totalPaid += paid;
      totalPending += pend;
      totalHoursLogged += hrs;
      if (isPaid) {
        fullyPaidCount++;
      } else {
        pendingCount++;
      }
    });

    return {
      totalGross,
      totalNet,
      totalPaid,
      totalPending,
      totalHoursLogged,
      fullyPaidCount,
      pendingCount,
      facultyCount: dataset.length
    };
  }, [salaries, filteredSalaries, selectedMonth, currentMonthName]);

  // Monthly Summary View aggregation
  const monthlySummaries = useMemo(() => {
    const map = {};
    salaries.forEach((s) => {
      const m = s.month || currentMonthName;
      if (!map[m]) {
        map[m] = {
          month: m,
          facultyCount: 0,
          totalNet: 0,
          totalPaid: 0,
          totalRecovery: 0,
          totalPending: 0,
          totalHours: 0,
          academyCount: 0,
          tutorialCount: 0,
          neftAmount: 0,
          cashAmount: 0
        };
      }
      const isPaid = s.status === 'Disbursed' || s.status === 'Fully Paid';
      const net = Number(s.netPayable || 0);
      const paid = isPaid ? (Number(s.amountPaid) || net) : (Number(s.amountPaid) || 0);
      const pend = isPaid ? 0 : (s.amountPending != null ? Number(s.amountPending) : Math.max(0, net - paid));
      const rec = Number(s.recovery ?? s.deductions ?? 0);
      const hrs = Number(s.workingHours ?? 0);
      const acc = (s.accountType || 'Academy').toLowerCase();
      const mode = (s.paymentMode || (String(s.transactionRef || '').toUpperCase().startsWith('CASH') ? 'Cash' : 'NEFT')).toLowerCase();

      map[m].facultyCount += 1;
      map[m].totalNet += net;
      map[m].totalPaid += paid;
      map[m].totalRecovery += rec;
      map[m].totalPending += pend;
      map[m].totalHours += hrs;
      if (acc === 'tutorial') map[m].tutorialCount += 1;
      else map[m].academyCount += 1;
      if (mode === 'cash') map[m].cashAmount += paid;
      else map[m].neftAmount += paid;
    });
    return Object.values(map);
  }, [salaries, currentMonthName]);

  const handleDisburseClick = (row) => {
    const inferredMode = String(row.paymentMode || '').toLowerCase().includes('cash') ? 'Cash' : 'Online';
    const tName = row.teacherName || 'Faculty Member';
    setDisburseForm({
      id: row.id,
      name: tName,
      amount: '',
      firmCode: row.firmCode || '',
      batch: row.batch || 'PCM',
      paymentDate: new Date().toISOString().split('T')[0],
      paymentMode: inferredMode,
      cashPaidBy: user?.full_name || user?.name || '',
      cashReceivedBy: tName,
      transactionRef: '',
      remarks: row.remarks || ''
    });
    setDisburseModalOpen(true);
  };

  const submitDisburse = async (e) => {
    e.preventDefault();
    if (!disburseForm.firmCode) {
      toast.error('Paying Firm selection is mandatory.');
      return;
    }
    const isCash = String(disburseForm.paymentMode || '').toLowerCase() === 'cash';
    if (isCash) {
      if (!disburseForm.cashPaidBy || !disburseForm.cashPaidBy.trim()) {
        toast.error('Please enter who paid the cash (Cash Paid By).');
        return;
      }
      if (!disburseForm.cashReceivedBy || !disburseForm.cashReceivedBy.trim()) {
        toast.error('Please enter to whom the cash was paid (Cash Received By).');
        return;
      }
    } else if (!disburseForm.transactionRef || !disburseForm.transactionRef.trim()) {
      toast.error('Transaction ID / Reference Number is required for Online payments.');
      return;
    }
    const selectedFirm = getFirmByCode(disburseForm.firmCode);

    try {
      const updated = await salaryService.disburseSalary(disburseForm.id, {
        amount: Number(disburseForm.amount),
        paymentMode: disburseForm.paymentMode,
        cashPaidBy: isCash ? disburseForm.cashPaidBy.trim() : undefined,
        cashReceivedBy: isCash ? disburseForm.cashReceivedBy.trim() : undefined,
        firmCode: disburseForm.firmCode,
        firmName: selectedFirm?.display_name || '',
        branch: selectedFirm?.branch || '',
        batch: disburseForm.batch,
        paymentDate: disburseForm.paymentDate ? `${disburseForm.paymentDate}T12:00:00` : undefined,
        transactionRef: isCash ? (disburseForm.transactionRef?.trim() || '') : disburseForm.transactionRef.trim(),
        remarks: disburseForm.remarks || '',
        accountType: selectedFirm?.firm_name || 'Academy'
      });
      const targetRow = salaries.find((s) => s.id === disburseForm.id) || {};
      const newPaid = Number(updated?.amountPaid ?? (Number(targetRow.amountPaid || 0) + Number(disburseForm.amount)));
      const net = Number(updated?.netPayable ?? targetRow.netPayable ?? 0);
      const pending = Number(updated?.amountPending ?? Math.max(0, net - newPaid));
      const payStatus = updated?.status || (pending <= 0 ? 'Fully Paid' : 'Partially Paid');
      const instNum = Array.isArray(updated?.installments)
        ? updated.installments.length
        : ((targetRow.installments?.length || 0) + 1);

      try {
        notificationService.notifySalaryDisbursedToSuperAdmin({
          teacherName: updated?.teacherName || targetRow.teacherName || disburseForm.name,
          subject: updated?.subject || targetRow.subject || 'General',
          amount: Number(disburseForm.amount),
          netPayable: net,
          amountPaid: newPaid,
          amountPending: pending,
          paymentStatus: payStatus,
          recovery: updated?.recovery ?? targetRow.recovery ?? targetRow.deductions ?? 0,
          yearlySalary: updated?.yearlySalary ?? targetRow.yearlySalary ?? Math.round(net * 12),
          accountType: selectedFirm?.display_name || updated?.firmName || targetRow.accountType || 'Academy',
          firmName: selectedFirm?.display_name || updated?.firmName || '',
          workingHours: updated?.workingHours ?? targetRow.workingHours ?? 0,
          paymentMode: disburseForm.paymentMode || updated?.paymentMode || 'Online',
          cashPaidBy: isCash ? disburseForm.cashPaidBy.trim() : '',
          cashReceivedBy: isCash ? disburseForm.cashReceivedBy.trim() : '',
          installmentNumber: instNum,
          month: updated?.month || targetRow.month || '',
          paidBy: (isCash ? disburseForm.cashPaidBy.trim() : '') || user?.full_name || user?.name || 'Academy Admin',
          branch: selectedFirm?.branch || user?.branch || 'Kolhapur',
          transactionRef: updated?.transactionRef || disburseForm.transactionRef || ''
        });
      } catch (notifErr) {
        console.warn('Could not send Super Admin salary notification:', notifErr);
      }
      toast.success(`Installment #${instNum} of ₹${Number(disburseForm.amount).toLocaleString()} (${disburseForm.paymentMode}) disbursed & Super Admin notified!`);
      setDisburseModalOpen(false);
      fetchSalaries();
      window.dispatchEvent(new CustomEvent('sa:financial-updated', { detail: { type: 'teacher_salary' } }));
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Failed to disburse salary.');
    }
  };

  const handleRecordFirmSalarySubmit = async (e) => {
    e.preventDefault();
    if (!firmSalaryForm.teacherId) {
      toast.error('Please select a teacher.');
      return;
    }
    if (!firmSalaryForm.firmCode) {
      toast.error('Please select the Paying Firm.');
      return;
    }
    const amt = Number(firmSalaryForm.salaryAmount);
    if (!amt || amt <= 0) {
      toast.error('Please enter a valid salary amount.');
      return;
    }
    const isCash = firmSalaryForm.paymentMode === 'Cash';
    if (isCash) {
      if (!firmSalaryForm.cashPaidBy || !firmSalaryForm.cashPaidBy.trim()) {
        toast.error('Please enter who paid the cash (Cash Paid By).');
        return;
      }
      if (!firmSalaryForm.cashReceivedBy || !firmSalaryForm.cashReceivedBy.trim()) {
        toast.error('Please enter to whom the cash was paid (Cash Received By).');
        return;
      }
    } else if (!firmSalaryForm.transactionRef || !firmSalaryForm.transactionRef.trim()) {
      toast.error('Transaction ID / Reference Number is required for Online payments.');
      return;
    }
    const firmObj = getFirmByCode(firmSalaryForm.firmCode);

    setFirmSalarySaving(true);
    try {
      const recorded = await salaryService.recordFirmSalary({
        teacherId: firmSalaryForm.teacherId,
        firmCode: firmSalaryForm.firmCode,
        branch: firmObj?.branch || '',
        batch: firmSalaryForm.batch,
        salaryMonth: firmSalaryForm.salaryMonth,
        salaryAmount: amt,
        paymentDate: firmSalaryForm.paymentDate ? `${firmSalaryForm.paymentDate}T12:00:00` : undefined,
        paymentMode: firmSalaryForm.paymentMode,
        cashPaidBy: isCash ? firmSalaryForm.cashPaidBy.trim() : undefined,
        cashReceivedBy: isCash ? firmSalaryForm.cashReceivedBy.trim() : undefined,
        transactionRef: isCash ? (firmSalaryForm.transactionRef?.trim() || '') : firmSalaryForm.transactionRef.trim(),
        remarks: firmSalaryForm.remarks || ''
      });
      const tObj = teachersList.find((t) => t.id === firmSalaryForm.teacherId);
      try {
        notificationService.notifySalaryDisbursedToSuperAdmin({
          teacherName: recorded?.teacherName || tObj?.full_name || tObj?.name || 'Faculty',
          subject: recorded?.subject || 'General',
          amount: amt,
          netPayable: amt,
          amountPaid: amt,
          amountPending: 0,
          paymentStatus: 'Disbursed',
          accountType: firmObj?.display_name || 'Academy',
          firmName: firmObj?.display_name || '',
          paymentMode: firmSalaryForm.paymentMode || 'Online',
          cashPaidBy: isCash ? firmSalaryForm.cashPaidBy.trim() : '',
          cashReceivedBy: isCash ? firmSalaryForm.cashReceivedBy.trim() : '',
          month: firmSalaryForm.salaryMonth || '',
          paidBy: (isCash ? firmSalaryForm.cashPaidBy.trim() : '') || user?.full_name || user?.name || 'Academy Admin',
          branch: firmObj?.branch || user?.branch || 'Kolhapur',
          transactionRef: recorded?.transactionRef || firmSalaryForm.transactionRef || ''
        });
      } catch (notifErr) {
        console.warn('Could not send Super Admin firm salary notification:', notifErr);
      }
      toast.success(`Firm-wise salary ₹${amt.toLocaleString()} recorded under ${firmObj?.display_name || 'Firm'} & Super Admin notified!`);
      setFirmSalaryModalOpen(false);
      setFirmSalaryForm((prev) => ({
        ...prev,
        salaryAmount: '',
        transactionRef: '',
        remarks: ''
      }));
      fetchSalaries();
      window.dispatchEvent(new CustomEvent('sa:financial-updated', { detail: { type: 'teacher_salary' } }));
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Failed to record firm salary payment.');
    } finally {
      setFirmSalarySaving(false);
    }
  };

  const handleGenerate = async () => {
    try {
      setGenerating(true);
      const targetMonth = selectedMonth !== 'ALL' ? selectedMonth : currentMonthName;
      await salaryService.generateDrafts(targetMonth);
      toast.success(`Generated/refreshed salary drafts for ${targetMonth}`);
      fetchSalaries();
    } catch (err) {
      toast.error('Failed to generate drafts.');
    } finally {
      setGenerating(false);
    }
  };

  const handleInlineFirmChange = async (row, nextFirmCode) => {
    const firmObj = getFirmByCode(nextFirmCode);
    const nextFirmName = firmObj ? firmObj.display_name : '';
    const nextBranch = firmObj ? firmObj.branch : (row.branch || '');
    const nextAccount = firmObj ? firmObj.firm_name : 'Academy';

    setSalaries((prev) =>
      prev.map((item) =>
        item.id === row.id
          ? {
            ...item,
            firmCode: nextFirmCode,
            firmName: nextFirmName,
            branch: nextBranch,
            accountType: nextAccount
          }
          : item
      )
    );

    if (String(row.id || '').startsWith('syn-') || String(row.id || '').startsWith('fallback-')) {
      return;
    }

    try {
      await salaryService.updateSalary(row.id, {
        baseSalary: Number(row.baseSalary ?? row.netPayable ?? 0),
        allowances: Number(row.allowances ?? 0),
        deductions: Number(row.deductions ?? 0),
        recovery: Number(row.recovery ?? row.deductions ?? 0),
        yearlySalary: Number(row.yearlySalary ?? Math.round(Number(row.netPayable || 0) * 12)),
        accountType: nextAccount,
        paymentMode: row.paymentMode || 'Online',
        workingHours: Number(row.workingHours ?? 0),
        hourlyRate: Number(row.hourlyRate ?? 500),
        netPayable: Number(row.netPayable ?? 0),
        firmCode: nextFirmCode,
        firmName: nextFirmName,
        branch: nextBranch
      });
      toast.success(
        firmObj
          ? `Paying firm updated to ${firmObj.display_name} for ${row.teacherName}!`
          : `Paying firm cleared for ${row.teacherName}.`
      );
    } catch (err) {
      console.error('Failed to update firm on salary row:', err);
      toast.error('Failed to save selected firm.');
      fetchSalaries();
    }
  };

  const handleEditClick = (row) => {
    setSelectedRow(row);
    const inferredMode = row.paymentMode || (String(row.transactionRef || '').toUpperCase().startsWith('CASH') ? 'Cash' : 'NEFT');
    const hrs = Number(row.workingHours ?? 0);
    const rate = Number(row.hourlyRate ?? 500);
    const calcGross = Math.round(hrs * rate);
    const netVal = Number(row.netPayable ?? calcGross);
    setEditForm({
      workingHours: hrs,
      hourlyRate: rate,
      deductions: row.deductions || 0,
      recovery: row.recovery ?? row.deductions ?? 0,
      yearlySalary: row.yearlySalary ?? Math.round(netVal * 12),
      accountType: row.accountType || 'Academy',
      paymentMode: inferredMode,
      netPayable: netVal
    });
    setEditModalOpen(true);
  };

  // Auto calculate net payable & yearly salary strictly based on hours * hourly rate - deductions
  useEffect(() => {
    if (editModalOpen) {
      const gross = Math.round(Number(editForm.workingHours || 0) * Number(editForm.hourlyRate || 0));
      const net = Math.max(0, gross - Number(editForm.deductions || 0));
      setEditForm((prev) => ({
        ...prev,
        netPayable: net,
        yearlySalary: Math.round(net * 12)
      }));
    }
  }, [editForm.workingHours, editForm.hourlyRate, editForm.deductions, editModalOpen]);

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!selectedRow) return;
    try {
      const gross = Math.round(Number(editForm.workingHours || 0) * Number(editForm.hourlyRate || 0));
      await salaryService.updateSalary(selectedRow.id, {
        baseSalary: gross,
        allowances: 0,
        deductions: Number(editForm.deductions || 0),
        recovery: Number(editForm.recovery || 0),
        yearlySalary: Number(editForm.yearlySalary || 0),
        accountType: editForm.accountType,
        paymentMode: editForm.paymentMode,
        workingHours: Number(editForm.workingHours || 0),
        hourlyRate: Number(editForm.hourlyRate || 500),
        netPayable: Number(editForm.netPayable || 0)
      });
      toast.success('Salary updated & notification sent!');
      try {
        notificationService.notifyTeacherSalaryUpdate({
          teacherName: selectedRow.teacherName,
          month: selectedRow.month,
          baseSalary: gross,
          netPayable: Number(editForm.netPayable),
          amountPaid: Number(selectedRow.amountPaid || 0),
          amountPending: Math.max(0, Number(editForm.netPayable) - Number(selectedRow.amountPaid || 0)),
          workingHours: Number(editForm.workingHours),
          accountType: editForm.accountType,
          paymentMode: editForm.paymentMode,
          updatedBy: user?.full_name || user?.name || 'Academy Admin',
          branch: user?.branch || 'Central Campus'
        });
      } catch (e) {
        console.warn('Salary update notification failed:', e);
      }
      setEditModalOpen(false);
      fetchSalaries();
    } catch (err) {
      toast.error('Failed to update salary');
    }
  };

  const handleExportExcel = () => {
    const dataset = filteredSalaries.length > 0 ? filteredSalaries : salaries;
    if (!dataset || dataset.length === 0) {
      toast.warning('No salary records available to export.');
      return;
    }

    const rows = dataset.map((row) => {
      const netAmount = Number(row.netPayable ?? row.baseSalary ?? 0);
      const recoveryVal = Number(row.recovery ?? row.deductions ?? 0);
      const yearlyVal = Number(row.yearlySalary ?? Math.round(netAmount * 12));
      const accType = row.accountType || 'Academy';
      const hoursVal = Number(row.workingHours ?? 0);
      const payMode = row.paymentMode || (String(row.transactionRef || '').toUpperCase().startsWith('CASH') ? 'Cash' : 'NEFT');

      return {
        Name: row.teacherName || 'Academy Faculty',
        Hours: hoursVal,
        'Hourly Rate': Number(row.hourlyRate || 500),
        Amount: netAmount,
        Recovery: recoveryVal,
        'Yearly Salary': yearlyVal,
        'Account Type': accType,
        'NEFT or Cash': payMode,
        Month: row.month || '',
        'Amount Paid': Number(row.amountPaid || 0),
        Pending: Number(row.amountPending || 0),
        Status: row.status || 'Processing'
      };
    });

    const worksheet = XLSX.utils.json_to_sheet(rows);
    worksheet['!cols'] = [
      { wch: 24 }, // Name
      { wch: 14 }, // Amount
      { wch: 14 }, // Recovery
      { wch: 16 }, // Yearly Salary
      { wch: 16 }, // Account Type
      { wch: 10 }, // Hours
      { wch: 14 }, // NEFT or Cash
      { wch: 18 }, // Month
      { wch: 14 }, // Amount Paid
      { wch: 14 }, // Pending
      { wch: 14 }  // Status
    ];

    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Faculty Salary');
    const monthTag = (selectedMonth === 'ALL' ? currentMonthName : selectedMonth).replace(/\s+/g, '_');
    XLSX.writeFile(workbook, `Faculty_Salary_${monthTag}.xlsx`);
    toast.success(`Exported ${rows.length} salary records to Excel!`);
  };

  return (
    <div className="d-flex flex-column gap-4">
      {/* 1. Header with Title & Auto-Draft Trigger */}
      <div className="d-flex flex-column flex-md-row justify-content-between align-items-start align-items-md-center gap-3">
        <div>
          <div className="d-flex align-items-center gap-2 flex-wrap">
            <h3 className="brand-font fw-extrabold text-sa-charcoal m-0 fs-4">
              Faculty Salary & Payroll Register
            </h3>
            <span
              className="badge rounded-pill d-inline-flex align-items-center gap-1.5 px-2.5 py-1"
              style={{
                backgroundColor: '#FDF0F0',
                color: '#8B1216',
                border: '1px solid #FECACA',
                fontSize: '11.5px',
                fontWeight: 600
              }}
            >
              <Calendar size={12} />
              <span>Active Month: {currentMonthName}</span>
            </span>
          </div>
          <span className="small text-sa-muted mt-1 d-block">
            Manage teacher monthly compensation, auto-drafted payroll schedules, deductions, and installment disbursements
          </span>
        </div>

        <div className="d-flex align-items-center gap-2 flex-wrap">
          <div className="btn-group btn-group-sm sa-mobile-btn-wrap" role="group" aria-label="Salary View Mode">
            <button
              type="button"
              className={`btn fw-semibold ${viewMode === 'detailed' ? 'btn-dark' : 'btn-outline-secondary'}`}
              onClick={() => setViewMode('detailed')}
            >
              Detailed Register
            </button>
            <button
              type="button"
              className={`btn fw-semibold ${viewMode === 'monthly' ? 'btn-dark' : 'btn-outline-secondary'}`}
              onClick={() => setViewMode('monthly')}
            >
              Monthly Collection & Payout View
            </button>
          </div>
          <Button
            variant="primary"
            icon={Plus}
            onClick={() => setFirmSalaryModalOpen(true)}
            className="d-inline-flex align-items-center gap-1.5 shadow-sm"
          >
            Record Firm Salary
          </Button>
          <Button
            variant="outline"
            icon={Download}
            onClick={handleExportExcel}
            className="d-inline-flex align-items-center gap-1.5 shadow-xs"
          >
            Export Excel
          </Button>
          <Button
            variant="primary"
            onClick={handleGenerate}
            disabled={generating}
            className="d-inline-flex align-items-center gap-1.5 shadow-sm"
          >
            <RefreshCw size={14} className={generating ? 'spinner-border spinner-border-sm p-0 m-0 border-2' : ''} />
            <span>{generating ? 'Processing...' : `Refresh ${selectedMonth === 'ALL' ? currentMonthName : selectedMonth} Drafts`}</span>
          </Button>
        </div>
      </div>

      {/* 2. Top Summary KPI Cards */}
      <div className="row g-3">
        {/* Card 1: Active Month & Total Payroll */}
        <div className="col-12 col-sm-6 col-lg-3">
          <div
            className="p-3 bg-white border rounded-4 shadow-xs h-100 d-flex flex-column justify-content-between"
            style={{ borderColor: '#E2E8F0', borderLeft: '4px solid #8B1216' }}
          >
            <div className="d-flex align-items-center justify-content-between mb-2">
              <span className="text-sa-muted fw-semibold" style={{ fontSize: '12px' }}>
                {selectedMonth === 'ALL' ? `${currentMonthName} (Net)` : `${selectedMonth} Payroll`}
              </span>
              <div
                className="rounded-3 d-flex align-items-center justify-content-center"
                style={{ width: '34px', height: '34px', backgroundColor: '#FDF0F0', color: '#8B1216' }}
              >
                <DollarSign size={17} />
              </div>
            </div>
            <div>
              <div className="fw-bold brand-font text-sa-charcoal" style={{ fontSize: '22px', lineHeight: 1.15 }}>
                ₹ {stats.totalNet.toLocaleString()}
              </div>
              <span className="text-sa-muted mt-1 d-block" style={{ fontSize: '11px' }}>
                Total Logged: {stats.totalHoursLogged.toFixed(1)} hrs • {stats.facultyCount} faculty members
              </span>
            </div>
          </div>
        </div>

        {/* Card 2: Disbursed / Paid Amount */}
        <div className="col-12 col-sm-6 col-lg-3">
          <div
            className="p-3 bg-white border rounded-4 shadow-xs h-100 d-flex flex-column justify-content-between"
            style={{ borderColor: '#E2E8F0', borderLeft: '4px solid #16A34A' }}
          >
            <div className="d-flex align-items-center justify-content-between mb-2">
              <span className="text-sa-muted fw-semibold" style={{ fontSize: '12px' }}>
                Disbursed Amount
              </span>
              <div
                className="rounded-3 d-flex align-items-center justify-content-center"
                style={{ width: '34px', height: '34px', backgroundColor: '#DCFCE7', color: '#16A34A' }}
              >
                <CheckCircle size={17} />
              </div>
            </div>
            <div>
              <div className="fw-bold brand-font text-success" style={{ fontSize: '22px', lineHeight: 1.15 }}>
                ₹ {stats.totalPaid.toLocaleString()}
              </div>
              <span className="text-muted mt-1 d-block" style={{ fontSize: '11px' }}>
                {stats.fullyPaidCount} faculty fully paid
              </span>
            </div>
          </div>
        </div>

        {/* Card 3: Pending Disbursals */}
        <div className="col-12 col-sm-6 col-lg-3">
          <div
            className="p-3 bg-white border rounded-4 shadow-xs h-100 d-flex flex-column justify-content-between"
            style={{ borderColor: '#E2E8F0', borderLeft: '4px solid #D97706' }}
          >
            <div className="d-flex align-items-center justify-content-between mb-2">
              <span className="text-sa-muted fw-semibold" style={{ fontSize: '12px' }}>
                Pending Balance
              </span>
              <div
                className="rounded-3 d-flex align-items-center justify-content-center"
                style={{ width: '34px', height: '34px', backgroundColor: '#FEF3C7', color: '#D97706' }}
              >
                <Clock size={17} />
              </div>
            </div>
            <div>
              <div className="fw-bold brand-font" style={{ fontSize: '22px', lineHeight: 1.15, color: stats.totalPending > 0 ? '#B45309' : '#16A34A' }}>
                ₹ {stats.totalPending.toLocaleString()}
              </div>
              <span className="text-muted mt-1 d-block" style={{ fontSize: '11px' }}>
                {stats.pendingCount} faculty pending payment
              </span>
            </div>
          </div>
        </div>

        {/* Card 4: Month Status & Auto-Sync */}
        <div className="col-12 col-sm-6 col-lg-3">
          <div
            className="p-3 bg-white border rounded-4 shadow-xs h-100 d-flex flex-column justify-content-between"
            style={{ borderColor: '#E2E8F0', borderLeft: '4px solid #2563EB' }}
          >
            <div className="d-flex align-items-center justify-content-between mb-2">
              <span className="text-sa-muted fw-semibold" style={{ fontSize: '12px' }}>
                Current Active Period
              </span>
              <div
                className="rounded-3 d-flex align-items-center justify-content-center"
                style={{ width: '34px', height: '34px', backgroundColor: '#EFF6FF', color: '#2563EB' }}
              >
                <Sparkles size={17} />
              </div>
            </div>
            <div>
              <div className="fw-bold brand-font text-sa-charcoal" style={{ fontSize: '18px', lineHeight: 1.2 }}>
                {currentMonthName}
              </div>
              <span className="text-success mt-1 d-block fw-semibold" style={{ fontSize: '11px' }}>
                ● Auto-Synchronized on Month Start
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* 3. Filter Bar & Quick Month Pills */}
      <div className="sa-card p-3 d-flex flex-column gap-3">
        <div className="d-flex flex-column flex-md-row align-items-stretch align-items-md-center justify-content-between gap-3">
          {/* Quick Month Filter Pills */}
          <div className="d-flex align-items-center gap-1.5 flex-wrap">
            <span className="small text-muted fw-semibold me-1 d-none d-sm-inline" style={{ fontSize: '12px' }}>
              <Filter size={13} className="me-1 inline-block" /> Filter Month:
            </span>
            <button
              type="button"
              onClick={() => setSelectedMonth('ALL')}
              className="btn btn-sm px-3 py-1.5 rounded-pill fw-semibold"
              style={{
                fontSize: '12px',
                backgroundColor: selectedMonth === 'ALL' ? '#8B1216' : '#F1F5F9',
                color: selectedMonth === 'ALL' ? '#FFFFFF' : '#475569',
                border: selectedMonth === 'ALL' ? '1px solid #8B1216' : '1px solid #E2E8F0'
              }}
            >
              All Months ({salaries.length})
            </button>
            {availableMonths.slice(0, 4).map((m) => {
              const isSelected = selectedMonth !== 'ALL' && matchesMonth(m, selectedMonth);
              const isCurrent = matchesMonth(m, currentMonthName);
              return (
                <button
                  key={m}
                  type="button"
                  onClick={() => setSelectedMonth(m)}
                  className="btn btn-sm px-3 py-1.5 rounded-pill fw-semibold d-inline-flex align-items-center gap-1"
                  style={{
                    fontSize: '12px',
                    backgroundColor: isSelected ? '#8B1216' : '#FFFFFF',
                    color: isSelected ? '#FFFFFF' : '#334155',
                    border: isSelected ? '1px solid #8B1216' : '1px solid #CBD5E1'
                  }}
                >
                  <span>{m}</span>
                  {isCurrent && (
                    <span
                      className="badge rounded-pill"
                      style={{
                        backgroundColor: isSelected ? '#FFFFFF' : '#FEE2E2',
                        color: isSelected ? '#8B1216' : '#B91C1C',
                        fontSize: '9.5px',
                        padding: '1px 5px'
                      }}
                    >
                      Current
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Search, Firm & Month Dropdown */}
          <div className="d-flex align-items-center gap-2 flex-wrap">
            <select
              className="form-select form-select-sm fw-semibold"
              style={{ width: '230px', fontSize: '12px' }}
              value={selectedFirmFilter}
              onChange={(e) => setSelectedFirmFilter(e.target.value)}
            >
              <option value="ALL">All Firms ({availableFirms.length} Firms)</option>
              {availableFirms.map((f) => (
                <option key={f.firm_code} value={f.firm_code}>{f.display_name}</option>
              ))}
            </select>
            <div className="input-group input-group-sm" style={{ width: '220px' }}>
              <span className="input-group-text bg-light border-end-0 text-muted">
                <Search size={14} />
              </span>
              <input
                type="text"
                placeholder="Search faculty or subject..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="form-control bg-light border-start-0"
                style={{ fontSize: '12px' }}
              />
            </div>

            <select
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="form-select form-select-sm"
              style={{ width: '170px', fontSize: '12px', fontWeight: 500 }}
            >
              <option value="ALL">All Months</option>
              {availableMonths.map((m) => (
                <option key={m} value={m}>
                  {m} {matchesMonth(m, currentMonthName) ? '(Current Month)' : ''}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* 4. Monthly Collection & Payout View OR Faculty Salary Register Table */}
      {viewMode === 'monthly' ? (
        <div className="sa-card p-3 p-md-4">
          <div className="d-flex align-items-center justify-content-between mb-3">
            <div>
              <h5 className="brand-font fw-bold text-sa-charcoal m-0 fs-6">
                Monthly Teacher Salary & Staff Payout View
              </h5>
              <span className="small text-sa-muted">
                Month-wise summary of payable, paid (NEFT vs Cash), recovery, hours, and account type split
              </span>
            </div>
          </div>
          <Table
            loading={loading}
            data={monthlySummaries}
            emptyMessage="No monthly salary records available."
            columns={[
              { key: 'month', title: 'Month', render: (v) => <span className="fw-bold text-sa-charcoal">{v}</span> },
              { key: 'facultyCount', title: 'Staff Count', render: (v) => <span className="badge bg-light text-dark border">{v} staff</span> },
              { key: 'totalNet', title: 'Total Payable (₹)', render: (v) => <span className="fw-semibold">₹ {Number(v || 0).toLocaleString()}</span> },
              { key: 'totalPaid', title: 'Paid (₹)', render: (v) => <span className="fw-bold text-success">₹ {Number(v || 0).toLocaleString()}</span> },
              { key: 'totalRecovery', title: 'Recovery (₹)', render: (v) => <span className="text-danger">₹ {Number(v || 0).toLocaleString()}</span> },
              { key: 'totalPending', title: 'Pending (₹)', render: (v) => <span className="fw-semibold text-warning-emphasis">₹ {Number(v || 0).toLocaleString()}</span> },
              {
                key: 'neftAmount',
                title: 'NEFT / Cash',
                render: (_, r) => (
                  <div className="small">
                    <div>NEFT: <strong>₹{Number(r.neftAmount || 0).toLocaleString()}</strong></div>
                    <div className="text-muted">Cash: <strong>₹{Number(r.cashAmount || 0).toLocaleString()}</strong></div>
                  </div>
                )
              },
              {
                key: 'academyCount',
                title: 'Account Split',
                render: (_, r) => (
                  <div className="small text-muted">
                    Academy: <strong>{r.academyCount}</strong> • Tutorial: <strong>{r.tutorialCount}</strong>
                  </div>
                )
              },
              {
                key: 'action',
                title: 'Inspect',
                align: 'end',
                render: (_, r) => (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setSelectedMonth(r.month);
                      setViewMode('detailed');
                    }}
                  >
                    View Month
                  </Button>
                )
              }
            ]}
          />
        </div>
      ) : (
        <div className="sa-card p-4">
          <Table
            columns={[
              {
                key: 'month',
                title: 'Salary Month',
                render: (val) => {
                  const isCurrent = matchesMonth(val, currentMonthName);
                  return (
                    <div className="d-flex align-items-center gap-1.5">
                      <span className="fw-bold text-sa-charcoal">{val}</span>
                      {isCurrent && (
                        <span
                          className="badge rounded-pill fw-semibold"
                          style={{
                            backgroundColor: '#FDF0F0',
                            color: '#8B1216',
                            border: '1px solid #FECACA',
                            fontSize: '10px',
                            padding: '2px 7px'
                          }}
                        >
                          Current Month
                        </span>
                      )}
                    </div>
                  );
                }
              },
              {
                key: 'teacherName',
                title: 'Faculty',
                render: (val, row) => (
                  <div>
                    <div className="fw-semibold text-sa-charcoal">
                      {val || 'Academy Faculty'}
                    </div>
                    <div className="d-flex flex-wrap align-items-center gap-1 mt-0.5">
                      <span className="badge bg-light text-sa-muted border px-1.5 py-0 rounded-pill" style={{ fontSize: '10px' }}>
                        {row.subject || 'General'}
                      </span>
                      {(row.employeeId || row.branch) && (
                        <span className="text-muted" style={{ fontSize: '10.5px' }}>
                          {row.employeeId ? `${row.employeeId}` : ''}{row.employeeId && row.branch ? ' • ' : ''}{row.branch || ''}
                        </span>
                      )}
                    </div>
                  </div>
                )
              },
              {
                key: 'workingHours',
                title: 'Hours',
                render: (val) => {
                  const hrs = Number(val || 0);
                  return (
                    <span className="badge bg-light text-dark border d-inline-flex align-items-center gap-1 fw-semibold text-nowrap" style={{ fontSize: '11px' }}>
                      <Clock size={11} className="text-primary" />
                      <span>{hrs} hrs</span>
                    </span>
                  );
                }
              },
              {
                key: 'firmCode',
                title: 'Select Firm',
                render: (val, row) => {
                  const rowFirms = getFirmsForBranch(!isSuper ? userBranch : (row.branch || 'ALL'));
                  return (
                    <div style={{ minWidth: '215px' }}>
                      <select
                        className="form-select form-select-sm fw-semibold border shadow-2xs"
                        value={val || ''}
                        onChange={(e) => handleInlineFirmChange(row, e.target.value)}
                        style={{
                          fontSize: '11.5px',
                          paddingTop: '4px',
                          paddingBottom: '4px',
                          borderColor: val ? '#CBD5E1' : '#F59E0B',
                          backgroundColor: '#FFFFFF'
                        }}
                        title="Select Paying Firm for this salary entry"
                      >
                        <option value="">-- Select Paying Firm --</option>
                        {rowFirms.map((f) => (
                          <option key={f.firm_code} value={f.firm_code}>
                            {f.display_name} ({f.timing})
                          </option>
                        ))}
                      </select>
                    </div>
                  );
                }
              },
              {
                key: 'accountType',
                title: 'Mode & Batch',
                render: (val, row) => {
                  const mode = row.paymentMode || (String(row.transactionRef || '').toUpperCase().startsWith('CASH') ? 'Cash' : 'Online');
                  return (
                    <div className="d-flex flex-column gap-0.5 text-nowrap">
                      <span className="badge bg-light text-dark border" style={{ fontSize: '10.5px', width: 'fit-content' }}>
                        {mode}
                      </span>
                      {(row.standard || row.batch) && (
                        <span className="text-muted" style={{ fontSize: '10.5px' }}>
                          {[row.standard, row.batch].filter(Boolean).join(' • ')}
                        </span>
                      )}
                    </div>
                  );
                }
              },
              {
                key: 'netPayable',
                title: 'Net / Pending',
                render: (val, row) => (
                  <div>
                    <span className="fw-bold text-sa-primary d-block">
                      ₹ {Number(val || 0).toLocaleString()}
                    </span>
                    <span
                      className="small fw-medium"
                      style={{
                        fontSize: '11px',
                        color: (row.status === 'Disbursed' || row.status === 'Fully Paid' || Number(row.amountPending || 0) <= 0) ? '#16A34A' : '#B45309'
                      }}
                    >
                      Pending: ₹ {Number(
                        (row.status === 'Disbursed' || row.status === 'Fully Paid')
                          ? 0
                          : (row.amountPending != null ? row.amountPending : Math.max(0, Number(val || 0) - Number(row.amountPaid || 0)))
                      ).toLocaleString()}
                    </span>
                  </div>
                )
              },
              {
                key: 'status',
                title: 'Payment Status',
                render: (val, row) => {
                  const isPaid = val === 'Disbursed' || val === 'Fully Paid';
                  const isPartial = val === 'Partially Paid';
                  return (
                    <div>
                      <span
                        className={`badge rounded-pill fw-semibold px-2.5 py-1 ${isPaid ? 'badge-paid' : isPartial ? 'badge text-bg-warning text-dark' : 'badge-pending'
                          }`}
                        style={{ fontSize: '11px' }}
                      >
                        {isPaid ? 'Fully Paid' : val}
                      </span>
                      {row.installments && row.installments.length > 0 && (
                        <div className="mt-2" style={{ fontSize: '0.72rem', minWidth: '120px' }}>
                          <div className="text-muted mb-1 text-uppercase fw-semibold" style={{ fontSize: '0.65rem' }}>
                            History:
                          </div>
                          {row.installments.map((inst, i) => (
                            <div key={i} className="border-bottom pb-1 mb-1">
                              <div className="d-flex justify-content-between">
                                <span className="text-muted">Inst {i + 1} ({inst.paymentMode || 'Online'}):</span>
                                <span className="text-success fw-bold">+₹{Number(inst.amount).toLocaleString()}</span>
                              </div>
                              {(inst.cashPaidBy || inst.cashReceivedBy) && (
                                <div className="text-muted" style={{ fontSize: '0.65rem' }}>
                                  {inst.cashPaidBy ? `Paid by: ${inst.cashPaidBy}` : ''}
                                  {inst.cashPaidBy && inst.cashReceivedBy ? ' • ' : ''}
                                  {inst.cashReceivedBy ? `To: ${inst.cashReceivedBy}` : ''}
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                }
              },
              {
                key: 'id',
                title: 'Action',
                align: 'end',
                render: (val, row) => (
                  <div className="d-flex gap-1.5 justify-content-end flex-wrap">
                    <Button
                      size="sm"
                      variant="outline"
                      icon={Bell}
                      title="Send salary notification"
                      onClick={() => {
                        const mode = row.paymentMode || (String(row.transactionRef || '').toUpperCase().startsWith('CASH') ? 'Cash' : 'NEFT');
                        notificationService.notifySalaryDisbursedToSuperAdmin({
                          teacherName: row.teacherName,
                          subject: row.subject || 'General',
                          amount: Number(row.amountPaid || row.netPayable || 0),
                          netPayable: Number(row.netPayable || 0),
                          amountPaid: Number(row.amountPaid || 0),
                          amountPending: Number(row.amountPending || 0),
                          paymentStatus: row.status,
                          recovery: Number(row.recovery ?? row.deductions ?? 0),
                          yearlySalary: Number(row.yearlySalary ?? Math.round(Number(row.netPayable || 0) * 12)),
                          accountType: row.accountType || 'Academy',
                          firmName: row.firmName || row.accountType || '',
                          workingHours: Number(row.workingHours || 0),
                          paymentMode: mode,
                          cashPaidBy: row.cashPaidBy || '',
                          cashReceivedBy: row.cashReceivedBy || '',
                          month: row.month,
                          paidBy: row.cashPaidBy || user?.full_name || user?.name || 'Academy Admin',
                          branch: row.branch || user?.branch || 'Kolhapur',
                          transactionRef: row.transactionRef || ''
                        });
                        notificationService.notifyTeacherSalaryUpdate({
                          teacherName: row.teacherName,
                          month: row.month,
                          baseSalary: Number(row.netPayable || 0),
                          netPayable: Number(row.netPayable || 0),
                          amountPaid: Number(row.amountPaid || 0),
                          amountPending: Number(row.amountPending || 0),
                          workingHours: Number(row.workingHours || 0),
                          accountType: row.accountType || 'Academy',
                          paymentMode: mode,
                          updatedBy: user?.full_name || user?.name || 'Academy Admin',
                          branch: row.branch || user?.branch || 'Kolhapur'
                        });
                        toast.success(`Salary breakdown notified to Super Admin & ${row.teacherName}!`);
                      }}
                    >
                      Notify
                    </Button>
                    {['Processing', 'Partially Paid'].includes(row.status) ? (
                      <>
                        <Button size="sm" variant="outline" icon={Edit2} onClick={() => handleEditClick(row)}>
                          Edit
                        </Button>
                        <Button size="sm" variant="primary" onClick={() => handleDisburseClick(row)}>
                          Pay Installment
                        </Button>
                      </>
                    ) : (
                      <span className="small text-success fw-bold d-flex align-items-center gap-1 ms-1">
                        <CheckCircle size={14} /> Fully Paid
                      </span>
                    )}
                  </div>
                )
              }
            ]}
            data={filteredSalaries}
            loading={loading}
          />
        </div>
      )}

      {/* Edit Salary Modal */}
      <Modal isOpen={editModalOpen} onClose={() => setEditModalOpen(false)} title={`Edit Salary: ${selectedRow?.teacherName || 'Faculty'}`}>
        <form onSubmit={handleSaveEdit}>
          <div className="p-3 mb-3 rounded-3 border bg-light">
            <div className="d-flex align-items-center justify-content-between mb-1.5">
              <span className="small fw-bold text-sa-charcoal">Monthly Check-In / Out Hours Compensation</span>
              <span className="badge bg-primary text-white">Rate: ₹{Number(editForm.hourlyRate || 500)}/hr</span>
            </div>
            <div className="small text-muted">
              Calculated: <strong>{Number(editForm.workingHours || 0)} hrs × ₹{Number(editForm.hourlyRate || 0)}/hr = ₹{(Number(editForm.workingHours || 0) * Number(editForm.hourlyRate || 0)).toLocaleString()}</strong>
            </div>
          </div>
          <div className="row g-3">
            <div className="col-12 col-md-6">
              <Input
                label="Monthly Logged Hours *"
                type="number"
                step="0.01"
                value={editForm.workingHours}
                onChange={(e) => setEditForm((prev) => ({ ...prev, workingHours: e.target.value }))}
                required
              />
            </div>
            <div className="col-12 col-md-6">
              <Input
                label="Hourly Rate (₹/hr) *"
                type="number"
                step="1"
                value={editForm.hourlyRate}
                onChange={(e) => setEditForm((prev) => ({ ...prev, hourlyRate: e.target.value }))}
                required
              />
            </div>
          </div>
          <div className="row g-3 mt-1">
            <div className="col-6 col-md-4">
              <Input
                label="Deductions / Recovery (₹)"
                type="number"
                value={editForm.deductions}
                onChange={(e) => setEditForm((prev) => ({ ...prev, deductions: e.target.value, recovery: e.target.value }))}
              />
            </div>
            <div className="col-6 col-md-4">
              <Input
                label="Recovery (₹)"
                type="number"
                value={editForm.recovery}
                onChange={(e) => setEditForm((prev) => ({ ...prev, recovery: e.target.value }))}
              />
            </div>
            <div className="col-12 col-md-4">
              <Input
                label="Yearly Projected (₹)"
                type="number"
                value={editForm.yearlySalary}
                onChange={(e) => setEditForm((prev) => ({ ...prev, yearlySalary: e.target.value }))}
              />
            </div>
          </div>
          <div className="row g-3 mt-1">
            <div className="col-12 col-md-6">
              <label className="form-label small fw-semibold text-sa-charcoal mb-1">Account Type</label>
              <select
                className="form-select"
                value={editForm.accountType}
                onChange={(e) => setEditForm((prev) => ({ ...prev, accountType: e.target.value }))}
              >
                <option value="Academy">Academy</option>
                <option value="Tutorial">Tutorial</option>
              </select>
            </div>
            <div className="col-12 col-md-6">
              <label className="form-label small fw-semibold text-sa-charcoal mb-1">Payment Mode (NEFT / Cash)</label>
              <select
                className="form-select"
                value={editForm.paymentMode}
                onChange={(e) => setEditForm((prev) => ({ ...prev, paymentMode: e.target.value }))}
              >
                <option value="NEFT">NEFT</option>
                <option value="Cash">Cash</option>
              </select>
            </div>
          </div>
          <div className="mb-3 mt-3">
            <Input
              label="Net Payable (₹) *"
              type="number"
              value={editForm.netPayable}
              onChange={(e) => {
                const val = e.target.value;
                setEditForm((prev) => ({ ...prev, netPayable: val }));
              }}
              required
            />
          </div>
          <div className="d-flex justify-content-end gap-2 mt-4 pt-3 border-top">
            <Button variant="light" type="button" onClick={() => setEditModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary">
              Save Changes
            </Button>
          </div>
        </form>
      </Modal>

      {/* Disburse Payment Modal */}
      <Modal isOpen={disburseModalOpen} onClose={() => setDisburseModalOpen(false)} title={`Disburse Payment: ${disburseForm.name}`}>
        <form onSubmit={submitDisburse}>
          <div className="row g-3 mb-3">
            <div className="col-12">
              <label className="form-label small fw-bold text-sa-charcoal mb-1">
                Paying Firm (Salary Paid From Which Firm) <span className="text-danger">*</span>
              </label>
              <select
                className="form-select"
                value={disburseForm.firmCode}
                onChange={(e) => setDisburseForm((prev) => ({ ...prev, firmCode: e.target.value }))}
                required
              >
                <option value="">-- Select Paying Firm (Required) --</option>
                {availableFirms.map((f) => (
                  <option key={f.firm_code} value={f.firm_code}>
                    {f.display_name} ({f.timing})
                  </option>
                ))}
              </select>
            </div>
            <div className="col-12">
              <label className="form-label small fw-semibold text-sa-charcoal mb-1">Batch / Stream</label>
              <select
                className="form-select"
                value={disburseForm.batch}
                onChange={(e) => setDisburseForm((prev) => ({ ...prev, batch: e.target.value }))}
              >
                <option value="PCM">PCM</option>
                <option value="PCB">PCB</option>
                <option value="PCMB">PCMB</option>
              </select>
            </div>
            <div className="col-6">
              <Input
                label="Installment Amount (₹) *"
                type="number"
                placeholder="Enter amount to pay..."
                value={disburseForm.amount}
                onChange={(e) => setDisburseForm((prev) => ({ ...prev, amount: e.target.value }))}
                min={1}
                className="mb-0"
                required
              />
            </div>
            <div className="col-6">
              <Input
                label="Payment Date *"
                type="date"
                value={disburseForm.paymentDate}
                onChange={(e) => setDisburseForm((prev) => ({ ...prev, paymentDate: e.target.value }))}
                className="mb-0"
                required
              />
            </div>
            <div className="col-12">
              <label className="form-label small fw-bold text-sa-charcoal mb-1">
                Payment Mode <span className="text-danger">*</span>
              </label>
              <div className="btn-group w-100" role="group" aria-label="Salary Payment Mode">
                {[
                  { value: 'Online', label: 'Online (UPI / Bank Transfer)' },
                  { value: 'Cash', label: 'Cash' }
                ].map((opt) => {
                  const active = disburseForm.paymentMode === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() =>
                        setDisburseForm((prev) => ({
                          ...prev,
                          paymentMode: opt.value,
                          cashPaidBy: opt.value === 'Cash' ? (prev.cashPaidBy || user?.full_name || user?.name || '') : prev.cashPaidBy,
                          cashReceivedBy: opt.value === 'Cash' ? (prev.cashReceivedBy || prev.name || '') : prev.cashReceivedBy
                        }))
                      }
                      className={`btn btn-sm py-2 fw-semibold ${active ? 'btn-danger' : 'btn-outline-secondary bg-white'
                        }`}
                      style={active ? { backgroundColor: '#8B1216', borderColor: '#8B1216' } : {}}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
            {disburseForm.paymentMode === 'Cash' ? (
              <div className="col-12">
                <div className="p-3 rounded-3 border" style={{ backgroundColor: '#FFFBEB', borderColor: '#FDE68A' }}>
                  <div className="fw-bold small text-warning-emphasis mb-2">
                    Cash Handover Details (Required for Cash Payment)
                  </div>
                  <div className="row g-2">
                    <div className="col-12 col-sm-6">
                      <Input
                        label="Cash Paid By (Who Paid Cash) *"
                        placeholder="e.g. Admin / Cashier Name"
                        value={disburseForm.cashPaidBy}
                        onChange={(e) => setDisburseForm((prev) => ({ ...prev, cashPaidBy: e.target.value }))}
                        required
                        className="mb-0"
                      />
                    </div>
                    <div className="col-12 col-sm-6">
                      <Input
                        label="Cash Received By (To Whom Paid) *"
                        placeholder="e.g. Teacher / Faculty Name"
                        value={disburseForm.cashReceivedBy}
                        onChange={(e) => setDisburseForm((prev) => ({ ...prev, cashReceivedBy: e.target.value }))}
                        required
                        className="mb-0"
                      />
                    </div>
                    <div className="col-12">
                      <Input
                        label="Cash Voucher / Ref (Optional)"
                        placeholder="Optional cash voucher reference"
                        value={disburseForm.transactionRef}
                        onChange={(e) => setDisburseForm((prev) => ({ ...prev, transactionRef: e.target.value }))}
                        className="mb-0"
                      />
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="col-12">
                <Input
                  label="Transaction Ref *"
                  placeholder="e.g. UTR / TXN Ref"
                  value={disburseForm.transactionRef}
                  onChange={(e) => setDisburseForm((prev) => ({ ...prev, transactionRef: e.target.value }))}
                  required
                  className="mb-0"
                />
              </div>
            )}
            <div className="col-12">
              <Input
                label="Remarks"
                placeholder="Notes for audit..."
                value={disburseForm.remarks}
                onChange={(e) => setDisburseForm((prev) => ({ ...prev, remarks: e.target.value }))}
                className="mb-0"
              />
            </div>
          </div>
          <div className="d-flex justify-content-end gap-2 mt-4 pt-3 border-top">
            <Button variant="light" type="button" onClick={() => setDisburseModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary">
              Confirm Payment
            </Button>
          </div>
        </form>
      </Modal>

      {/* Record Firm-wise Teacher Salary Modal (Allows separate entries per firm) */}
      <Modal
        isOpen={firmSalaryModalOpen}
        onClose={() => setFirmSalaryModalOpen(false)}
        title="Record Firm-wise Teacher Salary Payment"
        size="lg"
      >
        <form onSubmit={handleRecordFirmSalarySubmit}>
          <div className="row g-3">
            <div className="col-12 col-md-6">
              <label className="form-label small fw-bold text-sa-charcoal mb-1">
                Select Teacher <span className="text-danger">*</span>
              </label>
              <select
                className="form-select"
                value={firmSalaryForm.teacherId}
                onChange={(e) => {
                  const tid = e.target.value;
                  const tObj = teachersList.find((t) => String(t.id) === String(tid));
                  const tName = tObj?.full_name || tObj?.name || '';
                  setFirmSalaryForm((prev) => ({
                    ...prev,
                    teacherId: tid,
                    cashReceivedBy: tName || prev.cashReceivedBy
                  }));
                }}
                required
              >
                <option value="">-- Choose Teacher --</option>
                {teachersList.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.full_name || t.name} {t.employee_id ? `(${t.employee_id})` : ''}
                  </option>
                ))}
              </select>
            </div>

            {isSuper && (
              <div className="col-12">
                <label className="form-label small fw-semibold text-sa-charcoal mb-1">
                  Branch / Campus Filter
                </label>
                <select
                  className="form-select"
                  value={firmSalaryForm.branch}
                  onChange={(e) => setFirmSalaryForm((prev) => ({ ...prev, branch: e.target.value, firmCode: '' }))}
                >
                  <option value="ALL">All Branches (Mangalvar Peth &amp; Tarabai Park)</option>
                  <option value="Mangalvar Peth">Mangalvar Peth Branch</option>
                  <option value="Tarabai Park">Tarabai Park Branch</option>
                </select>
              </div>
            )}

            <div className="col-12 col-md-6">
              <label className="form-label small fw-bold text-sa-charcoal mb-1">
                Paying Firm (Paid From Which Firm) <span className="text-danger">*</span>
              </label>
              <select
                className="form-select"
                value={firmSalaryForm.firmCode}
                onChange={(e) => setFirmSalaryForm((prev) => ({ ...prev, firmCode: e.target.value }))}
                required
              >
                <option value="">-- Select Paying Firm (Required) --</option>
                {modalAvailableFirms.map((f) => (
                  <option key={f.firm_code} value={f.firm_code}>
                    {f.display_name} ({f.timing})
                  </option>
                ))}
              </select>
            </div>

            <div className="col-12 col-md-6">
              <label className="form-label small fw-semibold text-sa-charcoal mb-1">Batch</label>
              <select
                className="form-select"
                value={firmSalaryForm.batch}
                onChange={(e) => setFirmSalaryForm((prev) => ({ ...prev, batch: e.target.value }))}
              >
                <option value="PCM">PCM</option>
                <option value="PCB">PCB</option>
                <option value="PCMB">PCMB</option>
              </select>
            </div>

            <div className="col-12 col-md-6">
              <Input
                label="Salary Month *"
                value={firmSalaryForm.salaryMonth}
                onChange={(e) => setFirmSalaryForm((prev) => ({ ...prev, salaryMonth: e.target.value }))}
                placeholder="e.g. December 2026"
                className="mb-0"
                required
              />
            </div>

            <div className="col-12 col-md-6">
              <Input
                label="Salary Amount (₹) *"
                type="number"
                min="1"
                value={firmSalaryForm.salaryAmount}
                onChange={(e) => setFirmSalaryForm((prev) => ({ ...prev, salaryAmount: e.target.value }))}
                placeholder="e.g. 25000"
                className="mb-0"
                required
              />
            </div>

            <div className="col-12 col-md-6">
              <Input
                label="Payment Date *"
                type="date"
                value={firmSalaryForm.paymentDate}
                onChange={(e) => setFirmSalaryForm((prev) => ({ ...prev, paymentDate: e.target.value }))}
                className="mb-0"
                required
              />
            </div>

            <div className="col-12">
              <label className="form-label small fw-bold text-sa-charcoal mb-1">
                Payment Mode <span className="text-danger">*</span>
              </label>
              <div className="btn-group w-100" role="group" aria-label="Firm Salary Payment Mode">
                {[
                  { value: 'Online', label: 'Online (UPI / Bank Transfer)' },
                  { value: 'Cash', label: 'Cash' }
                ].map((opt) => {
                  const active = firmSalaryForm.paymentMode === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() =>
                        setFirmSalaryForm((prev) => ({
                          ...prev,
                          paymentMode: opt.value,
                          cashPaidBy: opt.value === 'Cash' ? (prev.cashPaidBy || user?.full_name || user?.name || '') : prev.cashPaidBy
                        }))
                      }
                      className={`btn btn-sm py-2 fw-semibold ${active ? 'btn-danger' : 'btn-outline-secondary bg-white'
                        }`}
                      style={active ? { backgroundColor: '#8B1216', borderColor: '#8B1216' } : {}}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {firmSalaryForm.paymentMode === 'Cash' ? (
              <div className="col-12">
                <div className="p-3 rounded-3 border" style={{ backgroundColor: '#FFFBEB', borderColor: '#FDE68A' }}>
                  <div className="fw-bold small text-warning-emphasis mb-2">
                    Cash Handover Details (Required for Cash Payment)
                  </div>
                  <div className="row g-3">
                    <div className="col-12 col-md-4">
                      <Input
                        label="Cash Paid By (Who Paid Cash) *"
                        value={firmSalaryForm.cashPaidBy}
                        onChange={(e) => setFirmSalaryForm((prev) => ({ ...prev, cashPaidBy: e.target.value }))}
                        placeholder="e.g. Admin / Cashier Name"
                        required
                        className="mb-0"
                      />
                    </div>
                    <div className="col-12 col-md-4">
                      <Input
                        label="Cash Received By (To Whom Paid) *"
                        value={firmSalaryForm.cashReceivedBy}
                        onChange={(e) => setFirmSalaryForm((prev) => ({ ...prev, cashReceivedBy: e.target.value }))}
                        placeholder="e.g. Teacher / Faculty Name"
                        required
                        className="mb-0"
                      />
                    </div>
                    <div className="col-12 col-md-4">
                      <Input
                        label="Cash Voucher Ref (Optional)"
                        value={firmSalaryForm.transactionRef}
                        onChange={(e) => setFirmSalaryForm((prev) => ({ ...prev, transactionRef: e.target.value }))}
                        placeholder="Optional cash voucher ref"
                        className="mb-0"
                      />
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="col-12 col-md-6">
                <Input
                  label="Transaction ID / Reference No. *"
                  value={firmSalaryForm.transactionRef}
                  onChange={(e) => setFirmSalaryForm((prev) => ({ ...prev, transactionRef: e.target.value }))}
                  placeholder="e.g. NEFT-884210"
                  required
                  className="mb-0"
                />
              </div>
            )}

            <div className="col-12 col-md-6">
              <Input
                label="Remarks"
                value={firmSalaryForm.remarks}
                onChange={(e) => setFirmSalaryForm((prev) => ({ ...prev, remarks: e.target.value }))}
                placeholder="e.g. Morning batch Physics lecture payout"
                className="mb-0"
              />
            </div>
          </div>

          <div className="d-flex justify-content-end gap-2 mt-4 pt-3 border-top">
            <Button variant="light" type="button" onClick={() => setFirmSalaryModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={firmSalarySaving}>
              Save Teacher Salary Transaction
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
