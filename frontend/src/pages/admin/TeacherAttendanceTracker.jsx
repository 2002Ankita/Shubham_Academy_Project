import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import Table from '../../components/common/Table';
import SearchBar from '../../components/common/SearchBar';
import Button from '../../components/common/Button';
import BackButton from '../../components/common/BackButton';
import Modal from '../../components/common/Modal';
import attendanceService from '../../services/attendanceService';
import teacherService from '../../services/teacherService';
import salaryService from '../../services/salaryService';
import leaveService from '../../services/leaveService';
import {
  Users,
  Clock,
  CheckCircle,
  CheckCircle2,
  XCircle,
  AlertCircle,
  CalendarDays,
  Calendar,
  Download,
  PlusCircle,
  RefreshCw,
  LogOut,
  Edit2,
  Trash2,
  ArrowRight,
  ArrowLeft,
  Filter,
  Activity,
  Check,
  IndianRupee,
  Layers,
  ChevronLeft,
  ChevronRight,
  Briefcase,
  FileSpreadsheet,
  FileText,
  Calculator,
  ArrowUpRight,
  Printer,
  Building2,
  Send
} from 'lucide-react';
import { toast } from 'react-toastify';
import { useConfirm } from '../../context/ConfirmContext';
import useAuth from '../../hooks/useAuth';
import { getUserBranch, isSuperAdminUser, filterTeachersByBranch, isTeacherInBranch, CAMPUS } from '../../utils/branchUtils';

export default function TeacherAttendanceTracker() {
  const navigate = useNavigate();
  const { confirm } = useConfirm();
  const { user } = useAuth();
  const userBranch = getUserBranch(user);
  const isSuperAdmin = isSuperAdminUser(user);

  // Branch filter state
  const [selectedBranch, setSelectedBranch] = useState(isSuperAdmin ? 'ALL' : userBranch);
  const effectiveBranch = isSuperAdmin ? selectedBranch : userBranch;

  // Search state
  const [search, setSearch] = useState('');

  // Staff Leave Requests & Approvals State
  const [leaveRequests, setLeaveRequests] = useState([]);
  const [leaveLoading, setLeaveLoading] = useState(false);
  const [leaveStatusFilter, setLeaveStatusFilter] = useState('ALL');
  const [leaveModalOpen, setLeaveModalOpen] = useState(false);
  const [leaveForm, setLeaveForm] = useState({
    teacher_name: '',
    teacher_id: '',
    leave_type: 'Casual Leave',
    from_date: new Date().toISOString().split('T')[0],
    to_date: new Date().toISOString().split('T')[0],
    reason: ''
  });
  const [leaveSubmitting, setLeaveSubmitting] = useState(false);

  const fetchLeaves = async () => {
    setLeaveLoading(true);
    try {
      const data = await leaveService.getAllLeaveRequests({
        branch: effectiveBranch === 'ALL' ? undefined : effectiveBranch
      });
      setLeaveRequests(Array.isArray(data) ? data : []);
    } catch {
      setLeaveRequests([]);
    } finally {
      setLeaveLoading(false);
    }
  };

  useEffect(() => {
    fetchLeaves();
  }, [effectiveBranch]);

  const pendingLeavesCount = useMemo(
    () => leaveRequests.filter((l) => String(l.status || '').toLowerCase() === 'pending').length,
    [leaveRequests]
  );

  const filteredLeaves = useMemo(() => {
    return leaveRequests.filter((l) => {
      if (leaveStatusFilter !== 'ALL' && String(l.status || '').toLowerCase() !== leaveStatusFilter.toLowerCase()) {
        return false;
      }
      if (search) {
        const q = search.toLowerCase();
        const hay = `${l.teacher_name || ''} ${l.leave_type || ''} ${l.reason || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [leaveRequests, leaveStatusFilter, search]);

  const handleSubmitLeaveRequest = async (e) => {
    e.preventDefault();
    if (!leaveForm.teacher_name.trim() || !leaveForm.from_date || !leaveForm.to_date || !leaveForm.reason.trim()) {
      toast.error('Please fill staff member, dates, and reason.');
      return;
    }
    setLeaveSubmitting(true);
    try {
      await leaveService.applyLeave({
        teacher_id: leaveForm.teacher_id || 'STAFF',
        teacher_name: leaveForm.teacher_name.trim(),
        branch: effectiveBranch === 'ALL' ? (userBranch || CAMPUS.TARABAI_PARK) : effectiveBranch,
        leave_type: leaveForm.leave_type,
        from_date: leaveForm.from_date,
        to_date: leaveForm.to_date,
        reason: leaveForm.reason.trim()
      });
      toast.success(`Leave request submitted for ${leaveForm.teacher_name}!`);
      setLeaveModalOpen(false);
      setLeaveForm({
        teacher_name: '',
        teacher_id: '',
        leave_type: 'Casual Leave',
        from_date: new Date().toISOString().split('T')[0],
        to_date: new Date().toISOString().split('T')[0],
        reason: ''
      });
      fetchLeaves();
    } catch (err) {
      toast.error('Failed to submit leave request.');
    } finally {
      setLeaveSubmitting(false);
    }
  };

  const handleApproveLeave = async (leave) => {
    try {
      await leaveService.approveLeave(leave.id, `Approved by ${user?.full_name || 'Academy Admin'}`);
      toast.success(`Leave approved for ${leave.teacher_name}`);
      fetchLeaves();
    } catch {
      toast.error('Failed to approve leave.');
    }
  };

  const handleRejectLeave = async (leave) => {
    try {
      await leaveService.rejectLeave(leave.id, `Rejected by ${user?.full_name || 'Academy Admin'}`);
      toast.info(`Leave rejected for ${leave.teacher_name}`);
      fetchLeaves();
    } catch {
      toast.error('Failed to reject leave.');
    }
  };

  useEffect(() => {
    if (!isSuperAdmin && userBranch) {
      setSelectedBranch(userBranch);
    }
  }, [userBranch, isSuperAdmin]);

  // View Mode: 'daily' (Daily Punch Ledger) or 'monthly' (Monthly Working Hours & Salary Calculator)
  const [viewMode, setViewMode] = useState('daily');

  // Daily State
  const [selectedDate, setSelectedDate] = useState(() => {
    const today = new Date();
    return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  });
  const [statusFilter, setStatusFilter] = useState('All');
  const [records, setRecords] = useState([]);
  const [summary, setSummary] = useState(null);
  const [teachersList, setTeachersList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Monthly Working Hours & Salary State
  const [selectedMonth, setSelectedMonth] = useState(() => {
    const today = new Date();
    return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
  });
  const [monthlyData, setMonthlyData] = useState(null);
  const [loadingMonthly, setLoadingMonthly] = useState(false);
  const [monthlySearch, setMonthlySearch] = useState('');
  const [monthlyFilter, setMonthlyFilter] = useState('All');
  const [syncingPayroll, setSyncingPayroll] = useState(false);

  // Modal State for Day-by-Day Daily Attendance & Month-End Hours Breakdown
  const [dailyBreakdownModalOpen, setDailyBreakdownModalOpen] = useState(false);
  const [selectedFacultyForBreakdown, setSelectedFacultyForBreakdown] = useState(null);
  const [breakdownDailyRecords, setBreakdownDailyRecords] = useState([]);
  const [loadingBreakdown, setLoadingBreakdown] = useState(false);

  // Modal State for Manual / Edit Punch Entry
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState('create'); // 'create' or 'edit'
  const [editingRecordId, setEditingRecordId] = useState(null);
  const [formData, setFormData] = useState({
    teacher_id: '',
    date: selectedDate,
    status: 'Present',
    check_in_time: '',
    check_out_time: '',
    remarks: ''
  });
  const [formSubmitting, setFormSubmitting] = useState(false);

  // Modal State for Quick Hourly Rate Editing
  const [isRateModalOpen, setIsRateModalOpen] = useState(false);
  const [rateEditTeacher, setRateEditTeacher] = useState({ id: '', name: '', hourly_rate: 500 });
  const [rateSubmitting, setRateSubmitting] = useState(false);

  // 1. Load teachers list for dropdowns (scoped by branch)
  useEffect(() => {
    const fetchTeachers = async () => {
      try {
        const teachers = await teacherService.getAll();
        setTeachersList(teachers || []);
      } catch (err) {
        console.error('Failed to load teachers list', err);
      }
    };
    fetchTeachers();
  }, []);

  const scopedTeachers = useMemo(() => {
    return filterTeachersByBranch(teachersList, effectiveBranch);
  }, [teachersList, effectiveBranch]);

  // 2. Fetch Daily Attendance Records and Summary
  const fetchDailyData = async () => {
    setLoading(true);
    try {
      const [recs, sum] = await Promise.all([
        attendanceService.getTeachersAttendance({ date: selectedDate }).catch(() => []),
        attendanceService.getTeachersSummary({ date: selectedDate }).catch(() => null)
      ]);
      setRecords(recs || []);
      setSummary(sum);
    } catch (error) {
      toast.error('Failed to load teacher attendance records');
      setRecords([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  // 3. Fetch Monthly Working Hours and Salary Calculations
  const fetchMonthlyData = async () => {
    setLoadingMonthly(true);
    try {
      const data = await attendanceService.getTeachersMonthlyHours({ month: selectedMonth });
      setMonthlyData(data);
    } catch (error) {
      console.warn('Failed to load monthly hours summary:', error);
      // Construct fallback summary from teachers list
      setMonthlyData({
        month: selectedMonth,
        month_label: new Date(`${selectedMonth}-01`).toLocaleString('default', { month: 'long', year: 'numeric' }),
        total_teachers: teachersList.length,
        active_teachers_this_month: 0,
        total_hours_worked: 0.0,
        total_hours_formatted: '0h 00m',
        total_calculated_payroll: 0.0,
        average_hours_per_teacher: 0.0,
        faculty_records: teachersList.map(t => ({
          teacher_id: t.id,
          teacher_name: t.name || t.full_name,
          employee_id: t.employee_id || '--',
          subjects: t.subjects || [t.subject],
          days_worked: 0,
          total_minutes: 0,
          total_hours: 0.0,
          total_hours_formatted: '0h 00m',
          hourly_rate: t.hourly_rate || 500.0,
          calculated_salary: 0.0,
          salary_status: 'Calculated (Hourly)'
        }))
      });
    } finally {
      setLoadingMonthly(false);
    }
  };

  useEffect(() => {
    fetchDailyData();
  }, [selectedDate]);

  useEffect(() => {
    fetchMonthlyData();
  }, [selectedMonth, teachersList.length]);

  const handleRefresh = () => {
    setRefreshing(true);
    fetchDailyData();
    fetchMonthlyData();
  };

  // Quick lookup map: teacher_id or name -> monthly stats for daily table pill
  const monthlyFacultyMap = useMemo(() => {
    const map = {};
    if (monthlyData?.faculty_records) {
      monthlyData.faculty_records.forEach(f => {
        if (f.teacher_id) map[f.teacher_id] = f;
        if (f.teacher_name) map[f.teacher_name.toLowerCase()] = f;
      });
    }
    return map;
  }, [monthlyData]);

  // Navigate months
  const handleMonthStep = (offset) => {
    try {
      const [y, m] = selectedMonth.split('-').map(Number);
      const d = new Date(y, m - 1 + offset, 1);
      const newMonth = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      setSelectedMonth(newMonth);
    } catch {}
  };

  // Sync Monthly Hours with Payroll Register
  const handleSyncPayroll = async () => {
    try {
      setSyncingPayroll(true);
      const monthLabel = monthlyData?.month_label || new Date(`${selectedMonth}-01`).toLocaleString('default', { month: 'long', year: 'numeric' });
      await salaryService.generateDrafts(monthLabel);
      toast.success(`Successfully synchronized faculty hours & calculated salaries for ${monthLabel}!`);
      fetchMonthlyData();
    } catch (err) {
      toast.error('Failed to synchronize with payroll register.');
    } finally {
      setSyncingPayroll(false);
    }
  };

  // Open Modal for Hourly Rate Edit
  const handleOpenRateModal = (faculty) => {
    setRateEditTeacher({
      id: faculty.teacher_id,
      name: faculty.teacher_name,
      hourly_rate: faculty.hourly_rate || 500
    });
    setIsRateModalOpen(true);
  };

  const handleSaveRate = async (e) => {
    e.preventDefault();
    if (!rateEditTeacher.id) return;
    setRateSubmitting(true);
    try {
      await teacherService.update(rateEditTeacher.id, {
        hourly_rate: Number(rateEditTeacher.hourly_rate)
      });
      toast.success(`Updated hourly rate for ${rateEditTeacher.name} to ₹${rateEditTeacher.hourly_rate}/hr`);
      setIsRateModalOpen(false);
      fetchMonthlyData();
    } catch (err) {
      toast.error('Failed to update faculty hourly rate.');
    } finally {
      setRateSubmitting(false);
    }
  };

  // Open Day-by-Day Breakdown Modal for a specific faculty member
  const handleOpenDailyBreakdown = async (faculty) => {
    if (!faculty) return;
    setSelectedFacultyForBreakdown(faculty);
    setDailyBreakdownModalOpen(true);
    setLoadingBreakdown(true);
    try {
      const [year, month] = selectedMonth.split('-').map(Number);
      const lastDay = new Date(year, month, 0).getDate();
      const startDate = `${selectedMonth}-01`;
      const endDate = `${selectedMonth}-${String(lastDay).padStart(2, '0')}`;

      let recs = [];
      const tid = faculty.teacher_id;
      if (tid && !tid.startsWith('ext_')) {
        recs = await attendanceService.getTeachersAttendance({
          teacher_id: tid,
          start_date: startDate,
          end_date: endDate
        });
      }

      if (!recs || recs.length === 0) {
        // Fallback or external faculty: query all month records and filter
        const allMonthRecs = await attendanceService.getTeachersAttendance({
          start_date: startDate,
          end_date: endDate
        });
        const targetName = (faculty.teacher_name || '').toLowerCase().trim();
        recs = (allMonthRecs || []).filter(r => 
          (r.teacher_id && r.teacher_id === tid) ||
          (r.teacher_name && r.teacher_name.toLowerCase().trim() === targetName)
        );
      }

      // Sort chronologically ascending
      const sorted = (recs || []).sort((a, b) => new Date(a.date) - new Date(b.date));
      setBreakdownDailyRecords(sorted);
    } catch (err) {
      console.error('Failed to load faculty daily breakdown', err);
      toast.error('Could not load daily records for this faculty member.');
      setBreakdownDailyRecords([]);
    } finally {
      setLoadingBreakdown(false);
    }
  };

  // Open Modal for new manual punch entry
  const handleOpenCreateModal = () => {
    setModalMode('create');
    setEditingRecordId(null);
    const now = new Date();
    const curHM = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    setFormData({
      teacher_id: teachersList[0]?.id || '',
      date: selectedDate,
      status: 'Working',
      check_in_time: curHM,
      check_out_time: '',
      remarks: 'Campus Duty & Lectures'
    });
    setIsModalOpen(true);
  };

  // Real-time automatic working duration calculation for modal
  const modalCalculatedDuration = useMemo(() => {
    if (!formData.check_in_time) return null;
    if (formData.check_out_time) {
      const [inH, inM] = formData.check_in_time.split(':').map(Number);
      const [outH, outM] = formData.check_out_time.split(':').map(Number);
      let diff = (outH * 60 + outM) - (inH * 60 + inM);
      if (diff < 0) diff += 24 * 60;
      const h = Math.floor(diff / 60);
      const m = diff % 60;
      return `${h}h ${m}m`;
    }
    if (formData.status === 'Working') {
      return 'Active / In Progress';
    }
    return null;
  }, [formData.check_in_time, formData.check_out_time, formData.status]);

  // Open Modal to edit existing record
  const handleOpenEditModal = (rec) => {
    setModalMode('edit');
    setEditingRecordId(rec.id);

    const getHM = (isoStr) => {
      if (!isoStr) return '';
      const s = typeof isoStr === 'string' && !isoStr.endsWith('Z') && !/[+-]\d{2}:\d{2}$/.test(isoStr)
        ? isoStr + 'Z'
        : isoStr;
      const d = new Date(s);
      if (isNaN(d.getTime())) return '';
      return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    };

    setFormData({
      teacher_id: rec.teacher_id,
      date: rec.date ? rec.date.split('T')[0] : selectedDate,
      status: rec.status || 'Present',
      check_in_time: getHM(rec.check_in_time),
      check_out_time: getHM(rec.check_out_time),
      remarks: rec.remarks || ''
    });
    setIsModalOpen(true);
  };

  // Handle Punch Form Submit
  const handleFormSubmit = async (e) => {
    e.preventDefault();
    if (!formData.teacher_id) {
      toast.error('Please select a faculty member');
      return;
    }

    setFormSubmitting(true);
    try {
      const baseDate = formData.date || selectedDate;
      let checkInIso = null;
      let checkOutIso = null;

      if (formData.check_in_time) {
        const timePart = formData.check_in_time.length === 5 
          ? `${formData.check_in_time}:00` 
          : formData.check_in_time;
        const d = new Date(`${baseDate}T${timePart}`);
        if (!isNaN(d.getTime())) {
          checkInIso = d.toISOString();
        }
      }

      if (formData.check_out_time) {
        const timePart = formData.check_out_time.length === 5 
          ? `${formData.check_out_time}:00` 
          : formData.check_out_time;
        const d = new Date(`${baseDate}T${timePart}`);
        if (!isNaN(d.getTime())) {
          checkOutIso = d.toISOString();
        }
      }

      let finalStatus = formData.status;
      if (checkOutIso && finalStatus === 'Working') {
        finalStatus = 'Present';
      } else if (!checkOutIso && checkInIso && finalStatus === 'Present') {
        finalStatus = 'Working';
      }

      if (modalMode === 'create') {
        await attendanceService.markTeacherManual({
          teacher_id: formData.teacher_id,
          date: new Date(baseDate).toISOString(),
          status: finalStatus,
          check_in_time: checkInIso,
          check_out_time: checkOutIso,
          remarks: formData.remarks
        });
        toast.success('Teacher attendance logged successfully!');
      } else {
        await attendanceService.updateAttendance(editingRecordId, {
          teacher_id: formData.teacher_id,
          date: new Date(baseDate).toISOString(),
          status: finalStatus,
          check_in_time: checkInIso,
          check_out_time: checkOutIso,
          remarks: formData.remarks
        });
        toast.success('Attendance record updated successfully!');
      }

      setIsModalOpen(false);
      fetchDailyData();
      fetchMonthlyData();
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Failed to save attendance record');
    } finally {
      setFormSubmitting(false);
    }
  };

  // Quick 1-click Check Out action
  const handleQuickCheckOut = async (rec) => {
    const isConfirmed = await confirm({
      title: 'Check Out Faculty',
      message: `Check out faculty member: ${rec.teacher_name} now?`,
      subtitle: 'This will record the official check-out time.',
      confirmText: 'Check Out',
      cancelText: 'Cancel',
      type: 'warning'
    });

    if (isConfirmed) {
      try {
        await attendanceService.checkOut(rec.teacher_id, 'Checked out by Admin');
        toast.success(`${rec.teacher_name} successfully checked out!`);
        fetchDailyData();
        fetchMonthlyData();
      } catch (err) {
        toast.error(err.response?.data?.detail || 'Failed to check out teacher');
      }
    }
  };

  // Delete record
  const handleDeleteRecord = async (id, name) => {
    const isConfirmed = await confirm({
      title: 'Delete Attendance Record',
      message: `Are you sure you want to delete attendance record for ${name}?`,
      subtitle: 'This action cannot be undone.',
      confirmText: 'Delete Record',
      cancelText: 'Cancel',
      type: 'danger'
    });

    if (isConfirmed) {
      try {
        await attendanceService.deleteAttendance(id);
        toast.success('Attendance record deleted');
        setRecords(records.filter((r) => r.id !== id));
        fetchMonthlyData();
      } catch (err) {
        toast.error('Failed to delete attendance record');
      }
    }
  };

  // Export CSV (Daily or Monthly)
  const handleExportCSV = () => {
    if (viewMode === 'monthly') {
      const facList = monthlyData?.faculty_records || [];
      if (facList.length === 0) {
        toast.info('No faculty records to export for this month');
        return;
      }
      const headers = ['Faculty Name,Employee ID,Month,Days Worked,Total Working Hours,Hourly Rate (INR),Calculated Monthly Salary (INR),Status\n'];
      const rows = facList.map((f) => {
        const cleanName = (f.teacher_name || '').replace(/,/g, ' ');
        return `"${cleanName}","${f.employee_id}","${monthlyData?.month_label || selectedMonth}","${f.days_worked}","${f.total_hours_formatted} (${f.total_hours} hrs)","${f.hourly_rate}","${f.calculated_salary}","${f.salary_status}"`;
      });
      const csvContent = headers.concat(rows).join('\n');
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `Faculty_Monthly_Hours_Salary_${selectedMonth}.csv`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      toast.success(`Exported monthly hours & salary report for ${monthlyData?.month_label || selectedMonth}!`);
      return;
    }

    if (records.length === 0) {
      toast.info('No records to export for selected date');
      return;
    }

    const headers = ['Faculty Name,Employee ID,Date,Check In,Check Out,Total Hours,Status,Remarks\n'];
    const rows = records.map((r) => {
      const inTime = r.check_in_time ? new Date(r.check_in_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '--';
      const outTime = r.check_out_time ? new Date(r.check_out_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : (r.check_in_time ? 'Working' : '--');
      const cleanRemarks = (r.remarks || '').replace(/,/g, ';');
      return `"${r.teacher_name}","${r.employee_id}","${selectedDate}","${inTime}","${outTime}","${r.total_hours}","${r.status}","${cleanRemarks}"`;
    });

    const csvContent = headers.concat(rows).join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Faculty_Attendance_${selectedDate}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    toast.success('Attendance report downloaded successfully!');
  };

  // Filtered Daily Records (scoped by branch & search)
  const filteredDailyRecords = useMemo(() => {
    const branchTeacherIds = new Set(scopedTeachers.map(t => String(t.id)));
    return records.filter((r) => {
      // Branch check
      if (effectiveBranch && effectiveBranch !== 'ALL') {
        const matchesTeacher = r.teacher_id && branchTeacherIds.has(String(r.teacher_id));
        const matchesBranchField = isTeacherInBranch(r, effectiveBranch);
        if (!matchesTeacher && !matchesBranchField && scopedTeachers.length > 0) {
          return false;
        }
      }

      const matchesSearch =
        (r.teacher_name || '').toLowerCase().includes(search.toLowerCase()) ||
        (r.employee_id || '').toLowerCase().includes(search.toLowerCase()) ||
        (r.subjects || []).join(' ').toLowerCase().includes(search.toLowerCase());

      const statusLower = (r.status || '').toLowerCase();
      let matchesStatus = true;
      if (statusFilter === 'Working') {
        matchesStatus = statusLower === 'working' || (r.check_in_time && !r.check_out_time);
      } else if (statusFilter === 'Completed' || statusFilter === 'Present') {
        matchesStatus = statusLower === 'present' || statusLower === 'completed';
      } else if (statusFilter === 'Absent') {
        matchesStatus = statusLower === 'absent';
      } else if (statusFilter === 'On Leave') {
        matchesStatus = statusLower.includes('leave');
      }

      return matchesSearch && matchesStatus;
    });
  }, [records, search, statusFilter, effectiveBranch, scopedTeachers]);

  // Filtered Monthly Records
  const filteredMonthlyFaculty = useMemo(() => {
    const list = monthlyData?.faculty_records || [];
    return list.filter((f) => {
      const q = monthlySearch.toLowerCase();
      const matchesSearch =
        (f.teacher_name || '').toLowerCase().includes(q) ||
        (f.employee_id || '').toLowerCase().includes(q) ||
        (f.subjects || []).join(' ').toLowerCase().includes(q);

      if (!matchesSearch) return false;

      if (monthlyFilter === 'Active') {
        return f.total_minutes > 0 || f.days_worked > 0;
      }
      if (monthlyFilter === 'Zero') {
        return f.total_minutes === 0 && f.days_worked === 0;
      }
      return true;
    });
  }, [monthlyData, monthlySearch, monthlyFilter]);

  // Helpers for formatting
  const formatTime = (isoStr) => {
    if (!isoStr) return '--';
    try {
      const s = typeof isoStr === 'string' && !isoStr.endsWith('Z') && !/[+-]\d{2}:\d{2}$/.test(isoStr)
        ? isoStr + 'Z'
        : isoStr;
      return new Date(s).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } catch {
      return '--';
    }
  };

  const getStatusBadge = (status, hasCheckIn, hasCheckOut) => {
    const s = (status || '').toLowerCase();
    if (s === 'working' || (hasCheckIn && !hasCheckOut)) {
      return (
        <span
          className="badge d-inline-flex align-items-center gap-1.5 px-2.5 py-1 fw-semibold"
          style={{ backgroundColor: '#EAF6EF', color: '#168554', border: '1px solid #B7E4C7', borderRadius: '14px', fontSize: '11.5px' }}
        >
          <span
            className="rounded-circle"
            style={{
              width: '7px',
              height: '7px',
              backgroundColor: '#168554',
              boxShadow: '0 0 0 2px rgba(22, 133, 84, 0.25)',
              animation: 'pulse 1.8s infinite'
            }}
          />
          Working Now
        </span>
      );
    }
    if (s === 'present' || s === 'completed') {
      return (
        <span
          className="badge d-inline-flex align-items-center gap-1 px-2.5 py-1 fw-semibold"
          style={{ backgroundColor: '#E8F3FF', color: '#1E40AF', border: '1px solid #BFDBFE', borderRadius: '14px', fontSize: '11.5px' }}
        >
          <Check size={12} strokeWidth={2.5} />
          Present
        </span>
      );
    }
    if (s === 'absent') {
      return (
        <span
          className="badge px-2.5 py-1 fw-semibold"
          style={{ backgroundColor: '#FDF0F0', color: '#DC2626', border: '1px solid #FECACA', borderRadius: '14px', fontSize: '11.5px' }}
        >
          Absent
        </span>
      );
    }
    if (s.includes('leave')) {
      return (
        <span
          className="badge px-2.5 py-1 fw-semibold"
          style={{ backgroundColor: '#F3E8FF', color: '#7E22CE', border: '1px solid #E9D5FF', borderRadius: '14px', fontSize: '11.5px' }}
        >
          On Leave
        </span>
      );
    }
    return (
      <span
        className="badge bg-light text-dark border px-2.5 py-1 fw-semibold"
        style={{ borderRadius: '14px', fontSize: '11.5px' }}
      >
        {status}
      </span>
    );
  };

  return (
    <div className="d-flex flex-column gap-4 w-100">
      {/* 1. Header & View Mode Switcher */}
      <div className="d-flex flex-column flex-lg-row align-items-start align-items-lg-center justify-content-between gap-3 pt-1 w-100">
        <div className="min-w-0 flex-grow-1 w-100">
          <div className="w-100 mb-1.5">
            <BackButton to="/admin/teachers" label="Back to Faculty" />
          </div>
          <div className="d-flex align-items-center gap-2 flex-wrap">
            <h1 className="fw-bold brand-font text-sa-charcoal m-0" style={{ fontSize: 'clamp(1.15rem, 3.5vw, 1.375rem)', lineHeight: 1.25, wordBreak: 'break-word' }}>
              Teacher Check-In & Check-Out Tracking
            </h1>
              {isSuperAdmin ? (
                <div className="d-flex align-items-center gap-1.5 ms-sm-2 flex-wrap">
                  <span className="small fw-semibold text-sa-muted d-flex align-items-center gap-1 text-nowrap">
                    <Building2 size={14} /> Campus:
                  </span>
                  <select
                    value={selectedBranch}
                    onChange={(e) => setSelectedBranch(e.target.value)}
                    className="form-select form-select-sm shadow-xs border"
                    style={{ minWidth: '150px', borderRadius: '8px', height: '32px', fontSize: '12px' }}
                  >
                    <option value="ALL">All Campuses</option>
                    <option value={CAMPUS.MANGALVAR_PETH}>{CAMPUS.MANGALVAR_PETH}</option>
                    <option value={CAMPUS.TARABAI_PARK}>{CAMPUS.TARABAI_PARK}</option>
                  </select>
                </div>
              ) : (
                <span
                  className="badge rounded-pill d-inline-flex align-items-center gap-1 px-2.5 py-1 text-nowrap"
                  style={{
                    backgroundColor: '#FDF0F0',
                    color: '#8B1216',
                    border: '1px solid #F5C2C4',
                    fontSize: '11.5px',
                    fontWeight: 600
                  }}
                >
                  <Building2 size={12} />
                  <span>{userBranch} Campus</span>
                </span>
              )}
            </div>
            <p className="text-sa-muted m-0 mt-1" style={{ fontSize: '13px' }}>
              Real-time faculty punch records, monthly on-duty hours & automated salary compensation ledger for {effectiveBranch === 'ALL' ? 'all campuses' : `${effectiveBranch} Campus`}
            </p>
          </div>

        {/* View Mode Segmented Controls */}
        <div className="d-flex flex-column flex-sm-row flex-wrap align-items-stretch align-items-sm-center bg-light p-1.5 rounded-3 border w-100 w-lg-auto gap-1" style={{ maxWidth: '100%' }}>
          <button
            type="button"
            onClick={() => setViewMode('daily')}
            className={`btn btn-sm d-inline-flex align-items-center justify-content-center gap-1.5 px-2.5 py-1.5 rounded-2 fw-semibold transition-all w-100 w-sm-auto flex-grow-1 flex-lg-grow-0 text-nowrap ${
              viewMode === 'daily'
                ? 'bg-white text-sa-charcoal shadow-xs border'
                : 'text-sa-muted border-0'
            }`}
            style={{ fontSize: 'clamp(11.5px, 2.8vw, 12.5px)' }}
          >
            <Calendar size={14} className={viewMode === 'daily' ? 'text-sa-primary flex-shrink-0' : 'flex-shrink-0'} />
            <span>Daily Punch Ledger</span>
          </button>

          <button
            type="button"
            onClick={() => setViewMode('monthly')}
            className={`btn btn-sm d-inline-flex align-items-center justify-content-center gap-1.5 px-2.5 py-1.5 rounded-2 fw-semibold transition-all w-100 w-sm-auto flex-grow-1 flex-lg-grow-0 text-nowrap ${
              viewMode === 'monthly'
                ? 'bg-white text-sa-charcoal shadow-xs border'
                : 'text-sa-muted border-0'
            }`}
            style={{ fontSize: 'clamp(11.5px, 2.8vw, 12.5px)' }}
          >
            <Calculator size={14} className={viewMode === 'monthly' ? 'text-sa-primary flex-shrink-0' : 'flex-shrink-0'} />
            <span>Monthly Hours & Salary</span>
          </button>

          <button
            type="button"
            onClick={() => setViewMode('leaves')}
            className={`btn btn-sm d-inline-flex align-items-center justify-content-center gap-1.5 px-2.5 py-1.5 rounded-2 fw-semibold transition-all w-100 w-sm-auto flex-grow-1 flex-lg-grow-0 text-nowrap ${
              viewMode === 'leaves'
                ? 'bg-white text-sa-charcoal shadow-xs border'
                : 'text-sa-muted border-0'
            }`}
            style={{ fontSize: 'clamp(11.5px, 2.8vw, 12.5px)' }}
          >
            <FileText size={14} className={viewMode === 'leaves' ? 'text-sa-primary flex-shrink-0' : 'flex-shrink-0'} />
            <span>Leave & Approvals</span>
            {pendingLeavesCount > 0 && (
              <span className="badge bg-danger text-white rounded-pill" style={{ fontSize: '10px', padding: '2px 6px' }}>
                {pendingLeavesCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* 2. Top Control Bar: Contextual to Selected View Mode */}
      <div className="d-flex flex-column flex-md-row align-items-start align-items-md-center justify-content-between gap-3 bg-white border p-3 rounded-4 shadow-2xs">
        {/* Left: Current Filter & Target Label */}
        <div className="d-flex align-items-center gap-2 flex-wrap">
          {viewMode === 'leaves' ? (
            <>
              <div className="d-flex align-items-center gap-1.5 flex-wrap">
                {['ALL', 'Pending', 'Approved', 'Rejected'].map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setLeaveStatusFilter(st)}
                    className={`btn btn-sm rounded-pill px-3 py-1 fw-semibold ${
                      leaveStatusFilter === st ? 'btn-dark text-white' : 'btn-light border text-sa-muted'
                    }`}
                    style={{ fontSize: '12px' }}
                  >
                    {st === 'ALL' ? `All (${leaveRequests.length})` : st}
                  </button>
                ))}
              </div>
            </>
          ) : viewMode === 'daily' ? (
            <>
              <div className="d-flex align-items-center gap-2 bg-light border px-2.5 py-1.5 rounded-3">
                <Calendar size={15} className="text-sa-primary" />
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  className="border-0 bg-transparent text-sa-charcoal fw-semibold"
                  style={{ fontSize: '13px', outline: 'none', cursor: 'pointer' }}
                  aria-label="Select attendance date"
                />
              </div>
              {selectedDate !== new Date().toISOString().slice(0, 10) && (
                <button
                  type="button"
                  onClick={() => {
                    const today = new Date();
                    setSelectedDate(`${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`);
                  }}
                  className="btn btn-sm btn-link text-decoration-none p-0 text-primary fw-medium small"
                >
                  Reset to Today
                </button>
              )}
            </>
          ) : (
            <>
              {/* Monthly Selector */}
              <div className="d-flex align-items-center gap-1.5 bg-light border p-1 rounded-3">
                <button
                  type="button"
                  onClick={() => handleMonthStep(-1)}
                  className="btn btn-sm btn-light border-0 p-1 rounded-2"
                  title="Previous Month"
                >
                  <ChevronLeft size={16} />
                </button>

                <div className="d-flex align-items-center gap-1 px-2">
                  <CalendarDays size={15} className="text-sa-primary" />
                  <input
                    type="month"
                    value={selectedMonth}
                    onChange={(e) => setSelectedMonth(e.target.value)}
                    className="border-0 bg-transparent text-sa-charcoal fw-bold"
                    style={{ fontSize: '13px', outline: 'none', cursor: 'pointer' }}
                  />
                </div>

                <button
                  type="button"
                  onClick={() => handleMonthStep(1)}
                  className="btn btn-sm btn-light border-0 p-1 rounded-2"
                  title="Next Month"
                >
                  <ChevronRight size={16} />
                </button>
              </div>

              {selectedMonth !== new Date().toISOString().slice(0, 7) && (
                <button
                  type="button"
                  onClick={() => {
                    const today = new Date();
                    setSelectedMonth(`${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`);
                  }}
                  className="btn btn-sm btn-link text-decoration-none p-0 text-primary fw-medium small"
                >
                  Current Month
                </button>
              )}
            </>
          )}

          {/* Refresh Button */}
          <button
            type="button"
            onClick={handleRefresh}
            disabled={refreshing || loadingMonthly}
            className="btn btn-sm btn-light border d-inline-flex align-items-center justify-content-center p-2 rounded-2"
            title="Refresh records"
            aria-label="Refresh records"
          >
            <RefreshCw size={15} className={refreshing || loadingMonthly ? 'spin-animation' : ''} />
          </button>
        </div>

        {/* Right: Actions */}
        <div className="d-flex align-items-center gap-2 flex-wrap">
          {viewMode === 'leaves' ? (
            <>
              <Button
                variant="outline"
                icon={RefreshCw}
                onClick={fetchLeaves}
                disabled={leaveLoading}
                style={{ fontSize: '13px', padding: '7px 13px', whiteSpace: 'nowrap' }}
              >
                Refresh Leaves
              </Button>
              <Button
                variant="primary"
                icon={PlusCircle}
                onClick={() => setLeaveModalOpen(true)}
                style={{ fontSize: '13px', padding: '7px 14px', whiteSpace: 'nowrap' }}
              >
                Apply Staff Leave
              </Button>
            </>
          ) : viewMode === 'monthly' ? (
            <>
              {/* Sync With Payroll Register */}
              <Button
                variant="outline"
                icon={Briefcase}
                onClick={handleSyncPayroll}
                disabled={syncingPayroll}
                style={{ fontSize: '13px', padding: '7px 13px', whiteSpace: 'nowrap' }}
                title="Push calculated monthly hours to payroll register"
              >
                {syncingPayroll ? 'Syncing...' : 'Sync with Payroll'}
              </Button>

              {/* Export Monthly Report */}
              <Button
                variant="primary"
                icon={Download}
                onClick={handleExportCSV}
                style={{ fontSize: '13px', padding: '7px 14px', whiteSpace: 'nowrap' }}
              >
                Export Monthly Salary (CSV)
              </Button>
            </>
          ) : (
            <>
              {/* Export Daily CSV */}
              <Button
                variant="outline"
                icon={Download}
                onClick={handleExportCSV}
                style={{ fontSize: '13px', padding: '7px 13px', whiteSpace: 'nowrap' }}
              >
                Export Timesheet
              </Button>

              {/* Manual Entry */}
              <Button
                variant="primary"
                icon={PlusCircle}
                onClick={handleOpenCreateModal}
                style={{ fontSize: '13px', padding: '7px 14px', whiteSpace: 'nowrap' }}
              >
                Manual Punch / Entry
              </Button>
            </>
          )}
        </div>
      </div>

      {/* ===================================================================== */}
      {/* 3. VIEW MODE A: DAILY PUNCH LEDGER VIEW                               */}
      {/* ===================================================================== */}
      {viewMode === 'daily' && (
        <>
          {/* Daily Key Metrics Summary Cards */}
          <div className="row g-3">
            {/* Total Faculty */}
            <div className="col-12 col-sm-6 col-xl-3">
              <div
                className="sa-card bg-white border p-3 d-flex align-items-center gap-3 h-100"
                style={{ borderRadius: '14px', borderColor: '#E2E8F0', boxShadow: '0 2px 6px rgba(15, 23, 42, 0.03)' }}
              >
                <div
                  className="d-flex align-items-center justify-content-center rounded-circle flex-shrink-0"
                  style={{ width: '44px', height: '44px', backgroundColor: '#F1F5F9', color: '#475569' }}
                >
                  <Users size={20} />
                </div>
                <div>
                  <div className="text-sa-muted fw-medium" style={{ fontSize: '11.5px' }}>
                    Total Active Faculty
                  </div>
                  <div className="brand-font fw-bold text-sa-charcoal" style={{ fontSize: '24px', lineHeight: 1.15 }}>
                    {summary?.total_teachers ?? teachersList.length}
                  </div>
                  <div className="text-sa-muted small" style={{ fontSize: '11px', marginTop: '2px' }}>
                    Assigned to campus
                  </div>
                </div>
              </div>
            </div>

            {/* Working Now */}
            <div className="col-12 col-sm-6 col-xl-3">
              <div
                className="sa-card bg-white border p-3 d-flex align-items-center gap-3 h-100"
                style={{ borderRadius: '14px', borderColor: '#BBF7D0', boxShadow: '0 2px 6px rgba(15, 23, 42, 0.03)' }}
              >
                <div
                  className="d-flex align-items-center justify-content-center rounded-circle flex-shrink-0"
                  style={{ width: '44px', height: '44px', backgroundColor: '#EAF6EF', color: '#168554' }}
                >
                  <Activity size={20} />
                </div>
                <div>
                  <div className="fw-semibold text-success d-flex align-items-center gap-1.5" style={{ fontSize: '11.5px' }}>
                    <span
                      className="rounded-circle"
                      style={{ width: '6px', height: '6px', backgroundColor: '#168554' }}
                    />
                    Currently Working
                  </div>
                  <div className="brand-font fw-bold text-success" style={{ fontSize: '24px', lineHeight: 1.15 }}>
                    {summary?.working_count ?? records.filter((r) => r.status === 'Working' || (r.check_in_time && !r.check_out_time)).length}
                  </div>
                  <div className="text-sa-muted small" style={{ fontSize: '11px', marginTop: '2px' }}>
                    Checked in, on duty now
                  </div>
                </div>
              </div>
            </div>

            {/* Shift Completed */}
            <div className="col-12 col-sm-6 col-xl-3">
              <div
                className="sa-card bg-white border p-3 d-flex align-items-center gap-3 h-100"
                style={{ borderRadius: '14px', borderColor: '#BFDBFE', boxShadow: '0 2px 6px rgba(15, 23, 42, 0.03)' }}
              >
                <div
                  className="d-flex align-items-center justify-content-center rounded-circle flex-shrink-0"
                  style={{ width: '44px', height: '44px', backgroundColor: '#EFF6FF', color: '#2563EB' }}
                >
                  <CheckCircle2 size={20} />
                </div>
                <div>
                  <div className="text-sa-muted fw-medium" style={{ fontSize: '11.5px' }}>
                    Completed Shift Today
                  </div>
                  <div className="brand-font fw-bold text-primary" style={{ fontSize: '24px', lineHeight: 1.15 }}>
                    {summary?.completed_count ?? records.filter((r) => r.check_out_time).length}
                  </div>
                  <div className="text-sa-muted small" style={{ fontSize: '11px', marginTop: '2px' }}>
                    Punched out successfully
                  </div>
                </div>
              </div>
            </div>

            {/* Absent / Pending */}
            <div className="col-12 col-sm-6 col-xl-3">
              <div
                className="sa-card bg-white border p-3 d-flex align-items-center gap-3 h-100"
                style={{ borderRadius: '14px', borderColor: '#FECACA', boxShadow: '0 2px 6px rgba(15, 23, 42, 0.03)' }}
              >
                <div
                  className="d-flex align-items-center justify-content-center rounded-circle flex-shrink-0"
                  style={{ width: '44px', height: '44px', backgroundColor: '#FDF0F0', color: '#DC2626' }}
                >
                  <AlertCircle size={20} />
                </div>
                <div>
                  <div className="text-sa-muted fw-medium" style={{ fontSize: '11.5px' }}>
                    Absent / No Punch
                  </div>
                  <div className="brand-font fw-bold text-danger" style={{ fontSize: '24px', lineHeight: 1.15 }}>
                    {summary?.absent_count ?? Math.max(0, (summary?.total_teachers || teachersList.length) - records.length)}
                  </div>
                  <div className="text-sa-muted small" style={{ fontSize: '11px', marginTop: '2px' }}>
                    {summary?.on_leave_count ? `${summary.on_leave_count} on approved leave` : 'Not punched today'}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Daily Filter Bar & Table */}
          <div className="sa-card bg-white border rounded-4 p-3 p-md-4 shadow-sm" style={{ borderColor: '#E2E8F0' }}>
            <div className="d-flex flex-column flex-md-row align-items-stretch align-items-md-center justify-content-between gap-3 mb-3 pb-3 border-bottom">
              <div style={{ maxWidth: '380px', width: '100%' }}>
                <SearchBar
                  value={search}
                  onChange={setSearch}
                  placeholder="Search by faculty name, ID, or subject..."
                />
              </div>

              <div className="d-flex align-items-center gap-1.5 flex-wrap">
                {['All', 'Working', 'Completed', 'Absent', 'On Leave'].map((pill) => (
                  <button
                    key={pill}
                    type="button"
                    onClick={() => setStatusFilter(pill)}
                    className={`btn btn-sm rounded-pill px-3 py-1 fw-medium transition-all ${
                      statusFilter === pill
                        ? 'btn-dark text-white'
                        : 'btn-light text-sa-charcoal border bg-white'
                    }`}
                    style={{ fontSize: '12px' }}
                  >
                    {pill}
                  </button>
                ))}
              </div>
            </div>

            {/* Daily Ledger Table */}
            <div className="table-responsive">
              <table className="table align-middle table-hover mb-0">
                <thead style={{ backgroundColor: '#F8FAFC' }}>
                  <tr style={{ fontSize: '12px', color: '#64748B', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
                    <th scope="col" className="py-3 px-3">Faculty Member</th>
                    <th scope="col" className="py-3 px-3">Date</th>
                    <th scope="col" className="py-3 px-3">Check-In Time</th>
                    <th scope="col" className="py-3 px-3">Check-Out Time</th>
                    <th scope="col" className="py-3 px-3">Daily Calculated Duration</th>
                    <th scope="col" className="py-3 px-3">Status</th>
                    <th scope="col" className="py-3 px-3">Remarks / Location</th>
                    <th scope="col" className="py-3 px-3 text-end">Action</th>
                  </tr>
                </thead>
                <tbody style={{ fontSize: '13px' }}>
                  {loading ? (
                    <tr>
                      <td colSpan="8" className="text-center py-5 text-sa-muted">
                        <div className="spinner-border spinner-border-sm text-primary me-2" role="status" />
                        Loading faculty check-in & check-out records…
                      </td>
                    </tr>
                  ) : filteredDailyRecords.length === 0 ? (
                    <tr>
                      <td colSpan="8" className="text-center py-5">
                        <div className="d-flex flex-column align-items-center justify-content-center gap-2">
                          <Clock size={36} className="text-sa-muted opacity-50" />
                          <div className="fw-semibold text-sa-charcoal">No check-in records found for this date</div>
                          <p className="text-sa-muted small m-0" style={{ maxWidth: '360px' }}>
                            Teachers who check in via their portal will automatically appear here. You can also manually log a punch record.
                          </p>
                          <button
                            type="button"
                            onClick={handleOpenCreateModal}
                            className="btn btn-sm btn-outline-primary mt-2 d-inline-flex align-items-center gap-1.5"
                          >
                            <PlusCircle size={14} />
                            <span>Log Manual Check-In</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    filteredDailyRecords.map((rec) => {
                      const isCurrentlyWorking = rec.status === 'Working' || (rec.check_in_time && !rec.check_out_time);
                      const monthStat = monthlyFacultyMap[rec.teacher_id] || monthlyFacultyMap[(rec.teacher_name || '').toLowerCase()];

                      return (
                        <tr key={rec.id} style={{ verticalAlign: 'middle' }}>
                          {/* Teacher Profile */}
                          <td className="px-3 py-3">
                            <div className="d-flex align-items-center gap-2.5">
                              <div
                                className="rounded-circle d-flex align-items-center justify-content-center fw-bold text-white flex-shrink-0"
                                style={{
                                  width: '38px',
                                  height: '38px',
                                  backgroundColor: '#8B1216',
                                  fontSize: '13px'
                                }}
                              >
                                {(rec.teacher_name || 'T')
                                  .split(' ')
                                  .map((n) => n[0])
                                  .slice(0, 2)
                                  .join('')
                                  .toUpperCase()}
                              </div>
                              <div>
                                <div className="fw-bold text-sa-charcoal" style={{ fontSize: '13.5px' }}>
                                  {rec.teacher_name}
                                </div>
                                <div className="d-flex align-items-center gap-1.5 mt-0.5">
                                  <span className="badge bg-light text-sa-muted border" style={{ fontSize: '10.5px' }}>
                                    {rec.employee_id}
                                  </span>
                                  {rec.subjects && rec.subjects.length > 0 && (
                                    <span className="badge" style={{ backgroundColor: '#FEF3C7', color: '#92400E', fontSize: '10.5px' }}>
                                      {rec.subjects[0]}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>
                          </td>

                          {/* Date */}
                          <td className="px-3 py-3 text-sa-charcoal fw-medium">
                            {new Date(rec.date).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}
                          </td>

                          {/* Check-In */}
                          <td className="px-3 py-3">
                            {rec.check_in_time ? (
                              <div className="d-inline-flex align-items-center gap-1.5 fw-semibold text-sa-charcoal">
                                <span
                                  className="rounded-circle"
                                  style={{ width: '8px', height: '8px', backgroundColor: '#16A34A' }}
                                />
                                {formatTime(rec.check_in_time)}
                              </div>
                            ) : (
                              <span className="text-sa-muted">--</span>
                            )}
                          </td>

                          {/* Check-Out */}
                          <td className="px-3 py-3">
                            {rec.check_out_time ? (
                              <div className="d-inline-flex align-items-center gap-1.5 fw-semibold text-sa-charcoal">
                                <span
                                  className="rounded-circle"
                                  style={{ width: '8px', height: '8px', backgroundColor: '#DC2626' }}
                                />
                                {formatTime(rec.check_out_time)}
                              </div>
                            ) : isCurrentlyWorking ? (
                              <span className="text-success fw-medium small d-inline-flex align-items-center gap-1">
                                <Clock size={13} className="text-success" />
                                In Progress
                              </span>
                            ) : (
                              <span className="text-sa-muted">--</span>
                            )}
                          </td>

                          {/* Daily Calculated Duration & Monthly Cumulative */}
                          <td className="px-3 py-3">
                            <div className="d-flex flex-column">
                              <span className="fw-bold text-sa-charcoal d-inline-flex align-items-center gap-1" style={{ fontSize: '13.5px' }}>
                                <Clock size={12} className="text-sa-primary" />
                                {rec.total_hours || '--'}
                              </span>
                              {monthStat && (
                                <button
                                  type="button"
                                  onClick={() => handleOpenDailyBreakdown(monthStat)}
                                  className="btn btn-link text-decoration-none p-0 text-start d-inline-flex align-items-center gap-1 text-primary fw-semibold mt-0.5"
                                  style={{ fontSize: '11px' }}
                                  title="View full day-by-day calculated breakdown for this month"
                                >
                                  <span>Month Total: {monthStat.total_hours_formatted}</span>
                                  <ArrowUpRight size={11} />
                                </button>
                              )}
                            </div>
                          </td>

                          {/* Status */}
                          <td className="px-3 py-3">
                            {getStatusBadge(rec.status, Boolean(rec.check_in_time), Boolean(rec.check_out_time))}
                          </td>

                          {/* Remarks */}
                          <td className="px-3 py-3 text-sa-muted" style={{ maxWidth: '220px' }}>
                            <div className="text-truncate" title={rec.remarks || 'None'}>
                              {rec.remarks || '--'}
                            </div>
                          </td>

                          {/* Action */}
                          <td className="px-3 py-3 text-end">
                            <div className="d-inline-flex align-items-center gap-1.5 justify-content-end">
                              {/* Quick Checkout button if currently working */}
                              {isCurrentlyWorking && (
                                <button
                                  type="button"
                                  onClick={() => handleQuickCheckOut(rec)}
                                  className="btn btn-sm btn-outline-danger d-inline-flex align-items-center gap-1 px-2 py-1"
                                  style={{ fontSize: '11.5px', borderRadius: '6px' }}
                                  title="Mark Check Out for teacher"
                                >
                                  <LogOut size={12} />
                                  <span>Check Out</span>
                                </button>
                              )}

                              {/* View Day-by-Day Monthly Breakdown */}
                              <button
                                type="button"
                                onClick={() => {
                                  const facultyObj = monthStat || {
                                    teacher_id: rec.teacher_id,
                                    teacher_name: rec.teacher_name,
                                    employee_id: rec.employee_id,
                                    subjects: rec.subjects,
                                    hourly_rate: 500
                                  };
                                  handleOpenDailyBreakdown(facultyObj);
                                }}
                                className="btn btn-sm btn-light border p-1 text-primary"
                                style={{ borderRadius: '6px' }}
                                title="View Day-by-Day Monthly Hours Breakdown"
                                aria-label="View Day-by-Day Monthly Hours Breakdown"
                              >
                                <CalendarDays size={14} />
                              </button>

                              {/* View Timesheet */}
                              <button
                                type="button"
                                onClick={() => navigate(`/admin/teachers/${rec.teacher_id}/working-time`)}
                                className="btn btn-sm btn-light border p-1 text-secondary"
                                style={{ borderRadius: '6px' }}
                                title="View Full Monthly Timesheet"
                                aria-label="View Full Monthly Timesheet"
                              >
                                <Clock size={14} />
                              </button>

                              {/* Edit Record */}
                              <button
                                type="button"
                                onClick={() => handleOpenEditModal(rec)}
                                className="btn btn-sm btn-light border p-1 text-secondary"
                                style={{ borderRadius: '6px' }}
                                title="Edit Attendance Record"
                                aria-label="Edit Attendance Record"
                              >
                                <Edit2 size={14} />
                              </button>

                              {/* Delete */}
                              <button
                                type="button"
                                onClick={() => handleDeleteRecord(rec.id, rec.teacher_name)}
                                className="btn btn-sm btn-light border p-1 text-danger"
                                style={{ borderRadius: '6px' }}
                                title="Delete Record"
                                aria-label="Delete Record"
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* ===================================================================== */}
      {/* 4. VIEW MODE B: MONTHLY WORKING HOURS & SALARY CALCULATOR             */}
      {/* ===================================================================== */}
      {viewMode === 'monthly' && (
        <>
          {/* Monthly Summary KPI Cards */}
          <div className="row g-3">
            {/* 1. Total Faculty Members */}
            <div className="col-12 col-sm-6 col-xl-3">
              <div
                className="sa-card bg-white border p-3 d-flex align-items-center gap-3 h-100"
                style={{ borderRadius: '14px', borderColor: '#E2E8F0', boxShadow: '0 2px 6px rgba(15, 23, 42, 0.03)' }}
              >
                <div
                  className="d-flex align-items-center justify-content-center rounded-circle flex-shrink-0"
                  style={{ width: '44px', height: '44px', backgroundColor: '#F1F5F9', color: '#475569' }}
                >
                  <Users size={20} />
                </div>
                <div>
                  <div className="text-sa-muted fw-medium" style={{ fontSize: '11.5px' }}>
                    Total Faculty Roster
                  </div>
                  <div className="brand-font fw-bold text-sa-charcoal" style={{ fontSize: '24px', lineHeight: 1.15 }}>
                    {monthlyData?.total_teachers || teachersList.length}
                  </div>
                  <div className="text-sa-muted small" style={{ fontSize: '11px', marginTop: '2px' }}>
                    Registered faculty members
                  </div>
                </div>
              </div>
            </div>

            {/* 2. Active Teachers This Month */}
            <div className="col-12 col-sm-6 col-xl-3">
              <div
                className="sa-card bg-white border p-3 d-flex align-items-center gap-3 h-100"
                style={{ borderRadius: '14px', borderColor: '#BFDBFE', boxShadow: '0 2px 6px rgba(15, 23, 42, 0.03)' }}
              >
                <div
                  className="d-flex align-items-center justify-content-center rounded-circle flex-shrink-0"
                  style={{ width: '44px', height: '44px', backgroundColor: '#EFF6FF', color: '#2563EB' }}
                >
                  <Briefcase size={20} />
                </div>
                <div>
                  <div className="text-sa-muted fw-medium" style={{ fontSize: '11.5px' }}>
                    Active Duty Faculty
                  </div>
                  <div className="brand-font fw-bold text-primary" style={{ fontSize: '24px', lineHeight: 1.15 }}>
                    {monthlyData?.active_teachers_this_month || 0}
                  </div>
                  <div className="text-sa-muted small" style={{ fontSize: '11px', marginTop: '2px' }}>
                    Punched in during {monthlyData?.month_label || selectedMonth}
                  </div>
                </div>
              </div>
            </div>

            {/* 3. Total Monthly Hours Worked */}
            <div className="col-12 col-sm-6 col-xl-3">
              <div
                className="sa-card bg-white border p-3 d-flex align-items-center gap-3 h-100"
                style={{ borderRadius: '14px', borderColor: '#BBF7D0', boxShadow: '0 2px 6px rgba(15, 23, 42, 0.03)' }}
              >
                <div
                  className="d-flex align-items-center justify-content-center rounded-circle flex-shrink-0"
                  style={{ width: '44px', height: '44px', backgroundColor: '#EAF6EF', color: '#168554' }}
                >
                  <Clock size={20} />
                </div>
                <div>
                  <div className="fw-semibold text-success d-flex align-items-center gap-1.5" style={{ fontSize: '11.5px' }}>
                    Total Working Hours
                  </div>
                  <div className="brand-font fw-bold text-success" style={{ fontSize: '24px', lineHeight: 1.15 }}>
                    {monthlyData?.total_hours_formatted || '0h 00m'}
                  </div>
                  <div className="text-sa-muted small" style={{ fontSize: '11px', marginTop: '2px' }}>
                    {monthlyData?.total_hours_worked || 0} cumulative hours logged
                  </div>
                </div>
              </div>
            </div>

            {/* 4. Calculated Monthly Salary / Payroll */}
            <div className="col-12 col-sm-6 col-xl-3">
              <div
                className="sa-card bg-white border p-3 d-flex align-items-center gap-3 h-100"
                style={{ borderRadius: '14px', borderColor: '#FDE68A', boxShadow: '0 2px 6px rgba(15, 23, 42, 0.03)' }}
              >
                <div
                  className="d-flex align-items-center justify-content-center rounded-circle flex-shrink-0"
                  style={{ width: '44px', height: '44px', backgroundColor: '#FEF3C7', color: '#B45309' }}
                >
                  <IndianRupee size={20} />
                </div>
                <div>
                  <div className="text-sa-muted fw-medium" style={{ fontSize: '11.5px' }}>
                    Calculated Monthly Payroll
                  </div>
                  <div className="brand-font fw-bold" style={{ fontSize: '24px', lineHeight: 1.15, color: '#8B1216' }}>
                    ₹{Number(monthlyData?.total_calculated_payroll || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </div>
                  <div className="text-sa-muted small" style={{ fontSize: '11px', marginTop: '2px' }}>
                    Calculated strictly: Hours × Hourly Rate
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Monthly Faculty Hours & Salary Ledger */}
          <div className="sa-card bg-white border rounded-4 p-3 p-md-4 shadow-sm" style={{ borderColor: '#E2E8F0' }}>
            <div className="d-flex flex-column flex-md-row align-items-stretch align-items-md-center justify-content-between gap-3 mb-3 pb-3 border-bottom">
              <div>
                <h5 className="fw-bold brand-font text-sa-charcoal m-0" style={{ fontSize: '16px' }}>
                  Faculty Monthly Working Hours & Salary Calculation Register
                </h5>
                <span className="small text-sa-muted">
                  Official breakdown for <strong>{monthlyData?.month_label || selectedMonth}</strong>. Faculty compensation is computed from verified duty hours.
                </span>
              </div>

              {/* Search & Filter */}
              <div className="d-flex align-items-center gap-2 flex-wrap">
                <div style={{ maxWidth: '280px', width: '100%' }}>
                  <SearchBar
                    value={monthlySearch}
                    onChange={setMonthlySearch}
                    placeholder="Search by faculty name or ID..."
                  />
                </div>

                <div className="d-flex align-items-center gap-1 bg-light p-1 rounded-pill border">
                  {[
                    { key: 'All', label: 'All Faculty' },
                    { key: 'Active', label: 'Worked Hours' },
                    { key: 'Zero', label: 'Zero Hours' }
                  ].map((pill) => (
                    <button
                      key={pill.key}
                      type="button"
                      onClick={() => setMonthlyFilter(pill.key)}
                      className={`btn btn-sm rounded-pill px-2.5 py-1 fw-medium transition-all ${
                        monthlyFilter === pill.key
                          ? 'btn-dark text-white'
                          : 'btn-light text-sa-charcoal border-0 bg-transparent'
                      }`}
                      style={{ fontSize: '11.5px' }}
                    >
                      {pill.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Monthly Hours & Salary Table */}
            <div className="table-responsive">
              <table className="table align-middle table-hover mb-0">
                <thead style={{ backgroundColor: '#F8FAFC' }}>
                  <tr style={{ fontSize: '12px', color: '#64748B', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
                    <th scope="col" className="py-3 px-3">Faculty Member</th>
                    <th scope="col" className="py-3 px-3 text-center">Duty Days in Month</th>
                    <th scope="col" className="py-3 px-3">Monthly Working Hours</th>
                    <th scope="col" className="py-3 px-3">Hourly Rate (₹/hr)</th>
                    <th scope="col" className="py-3 px-3">Calculated Monthly Salary</th>
                    <th scope="col" className="py-3 px-3">Payroll Status</th>
                    <th scope="col" className="py-3 px-3 text-end">Actions</th>
                  </tr>
                </thead>
                <tbody style={{ fontSize: '13px' }}>
                  {loadingMonthly ? (
                    <tr>
                      <td colSpan="7" className="text-center py-5 text-sa-muted">
                        <div className="spinner-border spinner-border-sm text-primary me-2" role="status" />
                        Calculating monthly hours and salary compensation for faculty…
                      </td>
                    </tr>
                  ) : filteredMonthlyFaculty.length === 0 ? (
                    <tr>
                      <td colSpan="7" className="text-center py-5 text-sa-muted">
                        <div className="d-flex flex-column align-items-center justify-content-center gap-2">
                          <Users size={36} className="opacity-50" />
                          <div className="fw-semibold text-sa-charcoal">No faculty records match the selected filter</div>
                          <p className="text-sa-muted small m-0">Try clearing your search query or selecting a different month.</p>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    filteredMonthlyFaculty.map((f) => {
                      const hasHours = f.total_minutes > 0;
                      return (
                        <tr key={f.teacher_id} style={{ verticalAlign: 'middle' }}>
                          {/* Faculty Member */}
                          <td className="px-3 py-3">
                            <div className="d-flex align-items-center gap-2.5">
                              <div
                                className="rounded-circle d-flex align-items-center justify-content-center fw-bold text-white flex-shrink-0"
                                style={{
                                  width: '40px',
                                  height: '40px',
                                  backgroundColor: '#8B1216',
                                  fontSize: '13.5px'
                                }}
                              >
                                {(f.teacher_name || 'T')
                                  .split(' ')
                                  .map((n) => n[0])
                                  .slice(0, 2)
                                  .join('')
                                  .toUpperCase()}
                              </div>
                              <div>
                                <button
                                  type="button"
                                  onClick={() => handleOpenDailyBreakdown(f)}
                                  className="btn btn-link text-decoration-none p-0 text-start fw-bold text-sa-charcoal d-inline-flex align-items-center gap-1"
                                  style={{ fontSize: '14px' }}
                                  title="Click to view daily attendance breakdown for this month"
                                >
                                  <span>{f.teacher_name}</span>
                                  <ArrowUpRight size={12} className="text-sa-muted" />
                                </button>
                                <div className="d-flex align-items-center gap-1.5 mt-0.5">
                                  <span className="badge bg-light text-sa-muted border" style={{ fontSize: '10.5px' }}>
                                    {f.employee_id}
                                  </span>
                                  {f.subjects && f.subjects.length > 0 && (
                                    <span className="badge" style={{ backgroundColor: '#FEF3C7', color: '#92400E', fontSize: '10.5px' }}>
                                      {f.subjects[0]}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>
                          </td>

                          {/* Duty Days */}
                          <td className="px-3 py-3 text-center">
                            <button
                              type="button"
                              onClick={() => handleOpenDailyBreakdown(f)}
                              className="btn btn-link text-decoration-none p-0"
                              title="Click to view day-by-day records"
                            >
                              <span
                                className={`badge px-2.5 py-1 fw-semibold ${
                                  f.days_worked > 0
                                    ? 'bg-light text-dark border'
                                    : 'bg-light text-muted border'
                                }`}
                                style={{ fontSize: '12px', cursor: 'pointer' }}
                              >
                                {f.days_worked} {f.days_worked === 1 ? 'Day' : 'Days'}
                              </span>
                            </button>
                          </td>

                          {/* Monthly Working Hours */}
                          <td className="px-3 py-3">
                            <button
                              type="button"
                              onClick={() => handleOpenDailyBreakdown(f)}
                              className="btn btn-link text-decoration-none p-0 text-start d-flex flex-column"
                              title="Click to view day-by-day daily hours breakdown"
                            >
                              <span
                                className={`fw-extrabold ${hasHours ? 'text-sa-charcoal' : 'text-sa-muted'}`}
                                style={{ fontSize: '14.5px' }}
                              >
                                {f.total_hours_formatted}
                              </span>
                              <span className="text-sa-muted" style={{ fontSize: '11px' }}>
                                {f.total_hours} decimal hours
                              </span>
                            </button>
                          </td>

                          {/* Hourly Rate */}
                          <td className="px-3 py-3">
                            <div className="d-inline-flex align-items-center gap-1.5">
                              <span className="fw-bold text-sa-charcoal">
                                ₹{Number(f.hourly_rate).toFixed(2)}
                              </span>
                              <span className="text-sa-muted small">/ hr</span>
                              <button
                                type="button"
                                onClick={() => handleOpenRateModal(f)}
                                className="btn btn-sm btn-link p-0 text-muted ms-1"
                                title="Edit hourly rate"
                              >
                                <Edit2 size={12} />
                              </button>
                            </div>
                          </td>

                          {/* Calculated Monthly Salary */}
                          <td className="px-3 py-3">
                            <div className="d-flex flex-column">
                              <span
                                className="fw-extrabold"
                                style={{
                                  fontSize: '15.5px',
                                  color: f.calculated_salary > 0 ? '#168554' : '#64748B'
                                }}
                              >
                                ₹{Number(f.calculated_salary).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                              </span>
                              <span className="text-sa-muted" style={{ fontSize: '10.5px' }}>
                                {f.total_hours}h × ₹{f.hourly_rate}
                              </span>
                            </div>
                          </td>

                          {/* Status */}
                          <td className="px-3 py-3">
                            {f.salary_status === 'Disbursed' ? (
                              <span
                                className="badge px-2.5 py-1 fw-semibold"
                                style={{ backgroundColor: '#EAF6EF', color: '#168554', border: '1px solid #B7E4C7', borderRadius: '12px' }}
                              >
                                Disbursed
                              </span>
                            ) : f.salary_status === 'Payroll Draft Ready' ? (
                              <span
                                className="badge px-2.5 py-1 fw-semibold"
                                style={{ backgroundColor: '#EFF6FF', color: '#1E40AF', border: '1px solid #BFDBFE', borderRadius: '12px' }}
                              >
                                Draft Ready
                              </span>
                            ) : (
                              <span
                                className="badge bg-light text-dark border px-2.5 py-1 fw-semibold"
                                style={{ borderRadius: '12px', fontSize: '11px' }}
                              >
                                Calculated (Hourly)
                              </span>
                            )}
                          </td>

                          {/* Actions */}
                          <td className="px-3 py-3 text-end">
                            <div className="d-inline-flex align-items-center gap-1.5 justify-content-end">
                              {/* Daily Breakdown */}
                              <button
                                type="button"
                                onClick={() => handleOpenDailyBreakdown(f)}
                                className="btn btn-sm btn-outline-dark d-inline-flex align-items-center gap-1 px-2.5 py-1"
                                style={{ fontSize: '11.5px', borderRadius: '6px' }}
                                title="View day-by-day daily calculated hours for this month"
                              >
                                <CalendarDays size={13} className="text-sa-primary" />
                                <span>Daily Breakdown</span>
                              </button>

                              {/* View Timesheet */}
                              <button
                                type="button"
                                onClick={() => navigate(`/admin/teachers/${f.teacher_id}/working-time`)}
                                className="btn btn-sm btn-outline-primary d-inline-flex align-items-center gap-1 px-2 py-1"
                                style={{ fontSize: '11.5px', borderRadius: '6px' }}
                                title="View detailed timesheet for this teacher"
                              >
                                <Clock size={13} />
                                <span>Timesheet</span>
                              </button>

                              {/* Edit Hourly Rate */}
                              <button
                                type="button"
                                onClick={() => handleOpenRateModal(f)}
                                className="btn btn-sm btn-light border p-1 text-secondary"
                                style={{ borderRadius: '6px' }}
                                title="Adjust Hourly Rate"
                              >
                                <Edit2 size={13} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* ===================================================================== */}
      {/* 5. MODAL: LOG MANUAL TEACHER PUNCH / ATTENDANCE                       */}
      {/* ===================================================================== */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => {
          if (!formSubmitting) setIsModalOpen(false);
        }}
        title={modalMode === 'create' ? 'Log Manual Teacher Punch / Attendance' : 'Edit Faculty Attendance Record'}
      >
        <form onSubmit={handleFormSubmit} className="d-flex flex-column gap-3">
          {/* Teacher Selection */}
          <div>
            <label className="form-label small fw-semibold text-sa-charcoal mb-1">
              Faculty Member <span className="text-danger">*</span>
            </label>
            <select
              className="form-select form-select-sm"
              value={formData.teacher_id}
              onChange={(e) => setFormData({ ...formData, teacher_id: e.target.value })}
              disabled={modalMode === 'edit'}
              required
            >
              <option value="">Select Faculty...</option>
              {teachersList.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name || t.full_name} ({t.employee_id || t.subject || 'Faculty'})
                </option>
              ))}
            </select>
          </div>

          {/* Date */}
          <div>
            <label className="form-label small fw-semibold text-sa-charcoal mb-1">
              Date <span className="text-danger">*</span>
            </label>
            <input
              type="date"
              className="form-control form-control-sm"
              value={formData.date}
              onChange={(e) => setFormData({ ...formData, date: e.target.value })}
              required
            />
          </div>

          {/* Status */}
          <div>
            <label className="form-label small fw-semibold text-sa-charcoal mb-1">
              Attendance Status <span className="text-danger">*</span>
            </label>
            <select
              className="form-select form-select-sm"
              value={formData.status}
              onChange={(e) => setFormData({ ...formData, status: e.target.value })}
              required
            >
              <option value="Present">Present (Completed)</option>
              <option value="Working">Working (Currently In Campus)</option>
              <option value="Absent">Absent</option>
              <option value="On Leave">On Leave</option>
            </select>
          </div>

          {/* Check-In and Check-Out Times */}
          <div className="row g-2">
            <div className="col-6">
              <label className="form-label small fw-semibold text-sa-charcoal mb-1">
                Check-In Time
              </label>
              <input
                type="time"
                className="form-control form-control-sm"
                value={formData.check_in_time}
                onChange={(e) => setFormData({ ...formData, check_in_time: e.target.value })}
              />
            </div>
            <div className="col-6">
              <label className="form-label small fw-semibold text-sa-charcoal mb-1">
                Check-Out Time
              </label>
              <input
                type="time"
                className="form-control form-control-sm"
                value={formData.check_out_time}
                onChange={(e) => setFormData({ ...formData, check_out_time: e.target.value })}
              />
            </div>
          </div>

          {/* Calculated Duration Preview */}
          {modalCalculatedDuration && (
            <div className="p-2.5 rounded-3 bg-light border d-flex align-items-center justify-content-between">
              <span className="small text-sa-muted fw-semibold">Calculated Duration:</span>
              <span className="badge bg-primary-subtle text-primary border border-primary-subtle fw-bold">
                {modalCalculatedDuration}
              </span>
            </div>
          )}

          {/* Remarks */}
          <div>
            <label className="form-label small fw-semibold text-sa-charcoal mb-1">
              Remarks / Classroom / Task
            </label>
            <input
              type="text"
              className="form-control form-control-sm"
              value={formData.remarks}
              onChange={(e) => setFormData({ ...formData, remarks: e.target.value })}
              placeholder="e.g. Physics lecture conducted in Hall 101"
            />
          </div>

          <div className="d-flex align-items-center justify-content-end gap-2 mt-2 pt-2 border-top">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsModalOpen(false)}
              disabled={formSubmitting}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              disabled={formSubmitting}
            >
              {formSubmitting ? 'Saving...' : modalMode === 'create' ? 'Save Punch Entry' : 'Update Record'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* ===================================================================== */}
      {/* 6. MODAL: EDIT FACULTY HOURLY RATE                                   */}
      {/* ===================================================================== */}
      <Modal
        isOpen={isRateModalOpen}
        onClose={() => {
          if (!rateSubmitting) setIsRateModalOpen(false);
        }}
        title={`Adjust Hourly Rate • ${rateEditTeacher.name}`}
      >
        <form onSubmit={handleSaveRate} className="d-flex flex-column gap-3">
          <p className="text-sa-muted small m-0">
            Faculty compensation is calculated based on total logged hours multiplied by this hourly rate.
          </p>

          <div>
            <label className="form-label small fw-semibold text-sa-charcoal mb-1">
              Hourly Compensation Rate (₹ / Hour) <span className="text-danger">*</span>
            </label>
            <div className="input-group input-group-sm">
              <span className="input-group-text bg-light text-sa-muted fw-bold">₹</span>
              <input
                type="number"
                step="0.5"
                min="0"
                className="form-control"
                value={rateEditTeacher.hourly_rate}
                onChange={(e) => setRateEditTeacher({ ...rateEditTeacher, hourly_rate: e.target.value })}
                required
              />
              <span className="input-group-text bg-light text-sa-muted">per hour</span>
            </div>
          </div>

          <div className="p-3 rounded-3 bg-light border small text-sa-muted">
            <div className="d-flex justify-content-between mb-1">
              <span>Standard Full-Month Basis (160 Hours):</span>
              <strong className="text-sa-charcoal">
                ₹{(Number(rateEditTeacher.hourly_rate || 0) * 160).toLocaleString('en-IN')}
              </strong>
            </div>
            <div className="d-flex justify-content-between">
              <span>Hourly Rate Applied:</span>
              <strong className="text-success">
                ₹{Number(rateEditTeacher.hourly_rate || 0).toFixed(2)} / hr
              </strong>
            </div>
          </div>

          <div className="d-flex align-items-center justify-content-end gap-2 mt-2 pt-2 border-top">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsRateModalOpen(false)}
              disabled={rateSubmitting}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              disabled={rateSubmitting}
            >
              {rateSubmitting ? 'Updating...' : 'Save Hourly Rate'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* ===================================================================== */}
      {/* 7. MODAL: DAY-BY-DAY DAILY ATTENDANCE & MONTH-END HOURS BREAKDOWN     */}
      {/* ===================================================================== */}
      <Modal
        isOpen={dailyBreakdownModalOpen}
        onClose={() => setDailyBreakdownModalOpen(false)}
        title={
          selectedFacultyForBreakdown
            ? `${selectedFacultyForBreakdown.teacher_name} • Daily Attendance & Month-End Hours Breakdown`
            : 'Faculty Daily Attendance Breakdown'
        }
        size="xl"
      >
        {selectedFacultyForBreakdown && (
          <div className="d-flex flex-column gap-3">
            {/* Header info bar */}
            <div className="p-3 rounded-4 bg-light border d-flex flex-column flex-md-row align-items-start align-items-md-center justify-content-between gap-3">
              <div className="d-flex align-items-center gap-3">
                <div
                  className="rounded-circle d-flex align-items-center justify-content-center fw-bold text-white flex-shrink-0"
                  style={{ width: '48px', height: '48px', backgroundColor: '#8B1216', fontSize: '16px' }}
                >
                  {(selectedFacultyForBreakdown.teacher_name || 'T')
                    .split(' ')
                    .map((n) => n[0])
                    .slice(0, 2)
                    .join('')
                    .toUpperCase()}
                </div>
                <div>
                  <h6 className="fw-bold text-sa-charcoal m-0" style={{ fontSize: '16px' }}>
                    {selectedFacultyForBreakdown.teacher_name}
                  </h6>
                  <div className="d-flex align-items-center gap-2 mt-1">
                    <span className="badge bg-white text-sa-muted border small">
                      {selectedFacultyForBreakdown.employee_id || 'ID: --'}
                    </span>
                    {selectedFacultyForBreakdown.subjects && selectedFacultyForBreakdown.subjects.length > 0 && (
                      <span className="badge" style={{ backgroundColor: '#FEF3C7', color: '#92400E', fontSize: '11px' }}>
                        {selectedFacultyForBreakdown.subjects.join(', ')}
                      </span>
                    )}
                    <span className="badge bg-primary-subtle text-primary border border-primary-subtle" style={{ fontSize: '11px' }}>
                      Month: {monthlyData?.month_label || selectedMonth}
                    </span>
                  </div>
                </div>
              </div>

              {/* Quick Actions */}
              <div className="d-flex align-items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleOpenRateModal(selectedFacultyForBreakdown)}
                  className="btn btn-sm btn-outline-secondary d-inline-flex align-items-center gap-1.5"
                  style={{ fontSize: '12px' }}
                  title="Adjust faculty hourly rate"
                >
                  <Edit2 size={13} />
                  <span>Rate: ₹{selectedFacultyForBreakdown.hourly_rate}/hr</span>
                </button>

                <button
                  type="button"
                  onClick={() => window.print()}
                  className="btn btn-sm btn-light border d-inline-flex align-items-center gap-1.5"
                  style={{ fontSize: '12px' }}
                  title="Print monthly timesheet report"
                >
                  <Printer size={13} />
                  <span>Print</span>
                </button>
              </div>
            </div>

            {/* 4 KPI Highlight Metric Cards */}
            <div className="row g-2">
              <div className="col-6 col-md-3">
                <div className="p-2.5 rounded-3 border bg-white text-center">
                  <div className="text-sa-muted small fw-medium" style={{ fontSize: '11px' }}>
                    Duty Days in Month
                  </div>
                  <div className="brand-font fw-bold text-sa-charcoal" style={{ fontSize: '20px' }}>
                    {selectedFacultyForBreakdown.days_worked || breakdownDailyRecords.length} Days
                  </div>
                  <div className="text-sa-muted" style={{ fontSize: '10.5px' }}>
                    Daily verified logs
                  </div>
                </div>
              </div>

              <div className="col-6 col-md-3">
                <div className="p-2.5 rounded-3 border bg-white text-center" style={{ borderColor: '#BBF7D0' }}>
                  <div className="text-success small fw-medium" style={{ fontSize: '11px' }}>
                    Total Monthly Hours
                  </div>
                  <div className="brand-font fw-bold text-success" style={{ fontSize: '20px' }}>
                    {selectedFacultyForBreakdown.total_hours_formatted || '0h 00m'}
                  </div>
                  <div className="text-sa-muted" style={{ fontSize: '10.5px' }}>
                    {selectedFacultyForBreakdown.total_hours || 0} decimal hrs
                  </div>
                </div>
              </div>

              <div className="col-6 col-md-3">
                <div className="p-2.5 rounded-3 border bg-white text-center">
                  <div className="text-sa-muted small fw-medium" style={{ fontSize: '11px' }}>
                    Hourly Pay Rate
                  </div>
                  <div className="brand-font fw-bold text-primary" style={{ fontSize: '20px' }}>
                    ₹{Number(selectedFacultyForBreakdown.hourly_rate || 500).toFixed(2)}
                  </div>
                  <div className="text-sa-muted" style={{ fontSize: '10.5px' }}>
                    Per logged hour
                  </div>
                </div>
              </div>

              <div className="col-6 col-md-3">
                <div className="p-2.5 rounded-3 border bg-white text-center" style={{ borderColor: '#FDE68A' }}>
                  <div className="text-warning-emphasis small fw-medium" style={{ fontSize: '11px' }}>
                    Calculated Monthly Salary
                  </div>
                  <div className="brand-font fw-bold" style={{ fontSize: '20px', color: '#8B1216' }}>
                    ₹{Number(selectedFacultyForBreakdown.calculated_salary || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </div>
                  <div className="text-sa-muted" style={{ fontSize: '10.5px' }}>
                    Hours × ₹{selectedFacultyForBreakdown.hourly_rate}
                  </div>
                </div>
              </div>
            </div>

            {/* Daily Records Breakdown Table */}
            <div className="border rounded-3 overflow-hidden">
              <div className="bg-light px-3 py-2 border-bottom d-flex align-items-center justify-content-between">
                <span className="fw-bold small text-sa-charcoal d-flex align-items-center gap-1.5">
                  <Calendar size={14} className="text-sa-primary" />
                  Day-by-Day Calculated Attendance & Cumulative Hours Log
                </span>
                <span className="badge bg-white text-sa-muted border small">
                  {breakdownDailyRecords.length} {breakdownDailyRecords.length === 1 ? 'Day Record' : 'Day Records'}
                </span>
              </div>

              <div className="table-responsive" style={{ maxHeight: '340px' }}>
                <table className="table table-sm align-middle mb-0 table-hover">
                  <thead style={{ backgroundColor: '#F8FAFC', position: 'sticky', top: 0, zIndex: 1 }}>
                    <tr style={{ fontSize: '11.5px', color: '#64748B', textTransform: 'uppercase' }}>
                      <th className="py-2.5 px-3">#</th>
                      <th className="py-2.5 px-3">Date & Day</th>
                      <th className="py-2.5 px-3">Check-In</th>
                      <th className="py-2.5 px-3">Check-Out</th>
                      <th className="py-2.5 px-3">Daily Duration</th>
                      <th className="py-2.5 px-3">Daily Salary</th>
                      <th className="py-2.5 px-3">Month Cumulative</th>
                      <th className="py-2.5 px-3">Status & Remarks</th>
                    </tr>
                  </thead>
                  <tbody style={{ fontSize: '12.5px' }}>
                    {loadingBreakdown ? (
                      <tr>
                        <td colSpan="8" className="text-center py-4 text-sa-muted">
                          <div className="spinner-border spinner-border-sm text-primary me-2" role="status" />
                          Loading daily calculated attendance logs…
                        </td>
                      </tr>
                    ) : breakdownDailyRecords.length === 0 ? (
                      <tr>
                        <td colSpan="8" className="text-center py-4 text-sa-muted">
                          <div className="d-flex flex-column align-items-center justify-content-center gap-1 py-2">
                            <Clock size={28} className="text-sa-muted opacity-50" />
                            <div className="fw-semibold text-sa-charcoal">No attendance records logged for this month</div>
                            <span className="small text-sa-muted">
                              Attendance will automatically calculate daily when faculty checks in or conducts lectures.
                            </span>
                          </div>
                        </td>
                      </tr>
                    ) : (
                      (() => {
                        let runningMins = 0;
                        const hrRate = Number(selectedFacultyForBreakdown.hourly_rate || 500);

                        return breakdownDailyRecords.map((r, idx) => {
                          const dObj = new Date(r.date);
                          const dayName = dObj.toLocaleDateString('en-US', { weekday: 'short' });
                          const dateFormatted = dObj.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });

                          let dayMins = 0;
                          const hStr = r.total_hours || '';
                          if (hStr.includes('h')) {
                            const p = hStr.split('h');
                            const h = parseInt(p[0].trim(), 10) || 0;
                            const m = p[1] && p[1].includes('m') ? parseInt(p[1].replace('m', '').trim(), 10) || 0 : 0;
                            dayMins = h * 60 + m;
                          } else if (r.check_in_time && r.check_out_time) {
                            try {
                              const cin = new Date(r.check_in_time);
                              const cout = new Date(r.check_out_time);
                              dayMins = Math.max(0, Math.floor((cout - cin) / (1000 * 60)));
                            } catch {}
                          }

                          runningMins += dayMins;
                          const runH = Math.floor(runningMins / 60);
                          const runM = runningMins % 60;
                          const runningFormatted = `${runH}h ${String(runM).padStart(2, '0')}m`;

                          const dailyDec = dayMins / 60;
                          const dailySal = dailyDec * hrRate;

                          return (
                            <tr key={r.id || idx}>
                              <td className="px-3 py-2 text-sa-muted small">{idx + 1}</td>
                              <td className="px-3 py-2">
                                <span className="fw-bold text-sa-charcoal">{dateFormatted}</span>
                                <span className="text-sa-muted ms-1 small">({dayName})</span>
                              </td>
                              <td className="px-3 py-2">
                                {r.check_in_time ? (
                                  <span className="fw-semibold text-success d-inline-flex align-items-center gap-1">
                                    <span className="rounded-circle" style={{ width: '6px', height: '6px', backgroundColor: '#16A34A' }} />
                                    {formatTime(r.check_in_time)}
                                  </span>
                                ) : (
                                  <span className="text-sa-muted">--</span>
                                )}
                              </td>
                              <td className="px-3 py-2">
                                {r.check_out_time ? (
                                  <span className="fw-semibold text-danger d-inline-flex align-items-center gap-1">
                                    <span className="rounded-circle" style={{ width: '6px', height: '6px', backgroundColor: '#DC2626' }} />
                                    {formatTime(r.check_out_time)}
                                  </span>
                                ) : (
                                  <span className="badge bg-light text-sa-muted border" style={{ fontSize: '10.5px' }}>
                                    {r.status === 'Working' ? 'In Progress' : '--'}
                                  </span>
                                )}
                              </td>
                              <td className="px-3 py-2">
                                <span
                                  className="badge px-2 py-1 fw-bold"
                                  style={{
                                    backgroundColor: dayMins > 0 ? '#EAF6EF' : '#F1F5F9',
                                    color: dayMins > 0 ? '#168554' : '#64748B',
                                    border: `1px solid ${dayMins > 0 ? '#B7E4C7' : '#CBD5E1'}`,
                                    fontSize: '11.5px'
                                  }}
                                >
                                  {r.total_hours || (dayMins > 0 ? `${Math.floor(dayMins / 60)}h ${dayMins % 60}m` : '--')}
                                </span>
                              </td>
                              <td className="px-3 py-2">
                                <span className="fw-bold text-sa-charcoal">
                                  ₹{dailySal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                </span>
                                <span className="text-sa-muted small ms-1" style={{ fontSize: '10px' }}>
                                  ({dailyDec.toFixed(2)}h)
                                </span>
                              </td>
                              <td className="px-3 py-2">
                                <span className="fw-extrabold text-primary" style={{ fontSize: '12px' }}>
                                  {runningFormatted}
                                </span>
                              </td>
                              <td className="px-3 py-2" style={{ maxWidth: '240px' }}>
                                <div className="d-flex align-items-center gap-1.5 flex-wrap">
                                  {getStatusBadge(r.status, Boolean(r.check_in_time), Boolean(r.check_out_time))}
                                  {r.remarks && (
                                    <span className="text-truncate text-sa-muted small" title={r.remarks} style={{ maxWidth: '140px' }}>
                                      {r.remarks}
                                    </span>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        });
                      })()
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Month-End Total Calculation Card */}
            <div
              className="p-3 rounded-4 border d-flex flex-column flex-md-row align-items-stretch align-items-md-center justify-content-between gap-3"
              style={{ backgroundColor: '#F0FDF4', borderColor: '#BBF7D0' }}
            >
              <div className="d-flex align-items-center gap-3">
                <div
                  className="rounded-circle d-flex align-items-center justify-content-center text-success flex-shrink-0"
                  style={{ width: '42px', height: '42px', backgroundColor: '#DCFCE7' }}
                >
                  <Calculator size={22} />
                </div>
                <div>
                  <div className="fw-bold text-success" style={{ fontSize: '14px' }}>
                    Month-End Hours & Salary Aggregation
                  </div>
                  <div className="text-sa-muted small mt-0.5">
                    Sum of all daily calculated durations in {monthlyData?.month_label || selectedMonth}:{' '}
                    <strong className="text-sa-charcoal">{selectedFacultyForBreakdown.total_hours_formatted}</strong> ({selectedFacultyForBreakdown.total_hours} decimal hours).
                  </div>
                </div>
              </div>

              {/* Exact Formula Banner */}
              <div className="bg-white border rounded-3 px-3 py-2 text-md-end flex-shrink-0" style={{ borderColor: '#86EFAC' }}>
                <div className="text-sa-muted small" style={{ fontSize: '11px' }}>
                  Total Hours ({selectedFacultyForBreakdown.total_hours} hrs) × ₹{selectedFacultyForBreakdown.hourly_rate}/hr
                </div>
                <div className="fw-bold brand-font" style={{ fontSize: '18px', color: '#168554' }}>
                  = ₹{Number(selectedFacultyForBreakdown.calculated_salary || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </div>
              </div>
            </div>

            {/* Modal Actions */}
            <div className="d-flex align-items-center justify-content-between pt-2 border-top">
              <span className="small text-sa-muted">
                Official faculty payroll is automatically derived from these verified duty hours.
              </span>
              <div className="d-flex align-items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setDailyBreakdownModalOpen(false)}
                >
                  Close
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  onClick={() => {
                    setDailyBreakdownModalOpen(false);
                    handleSyncPayroll();
                  }}
                  disabled={syncingPayroll}
                >
                  <RefreshCw size={13} className={syncingPayroll ? 'spin-animation me-1' : 'me-1'} />
                  {syncingPayroll ? 'Syncing...' : 'Sync With Payroll'}
                </Button>
              </div>
            </div>
          </div>
        )}
      </Modal>
      {/* ===================================================================== */}
      {/* 5. VIEW MODE C: STAFF LEAVE REQUESTS & APPROVALS VIEW                 */}
      {/* ===================================================================== */}
      {viewMode === 'leaves' && (
        <div className="d-flex flex-column gap-3">
          <div className="row g-3">
            <div className="col-6 col-md-3">
              <div className="sa-card bg-white border p-3 rounded-4">
                <div className="small text-muted fw-semibold">Total Leave Requests</div>
                <div className="fw-bold fs-4 text-sa-charcoal">{leaveRequests.length}</div>
              </div>
            </div>
            <div className="col-6 col-md-3">
              <div className="sa-card bg-warning-subtle border border-warning-subtle p-3 rounded-4">
                <div className="small text-warning-emphasis fw-semibold">Pending Approval</div>
                <div className="fw-bold fs-4 text-warning-emphasis">{pendingLeavesCount}</div>
              </div>
            </div>
            <div className="col-6 col-md-3">
              <div className="sa-card bg-success-subtle border border-success-subtle p-3 rounded-4">
                <div className="small text-success fw-semibold">Approved Leaves</div>
                <div className="fw-bold fs-4 text-success">
                  {leaveRequests.filter((l) => String(l.status || '').toLowerCase() === 'approved').length}
                </div>
              </div>
            </div>
            <div className="col-6 col-md-3">
              <div className="sa-card bg-danger-subtle border border-danger-subtle p-3 rounded-4">
                <div className="small text-danger fw-semibold">Rejected</div>
                <div className="fw-bold fs-4 text-danger">
                  {leaveRequests.filter((l) => String(l.status || '').toLowerCase() === 'rejected').length}
                </div>
              </div>
            </div>
          </div>

          <div className="sa-card p-3 p-md-4">
            <Table
              loading={leaveLoading}
              data={filteredLeaves}
              emptyMessage="No staff leave requests found."
              columns={[
                {
                  key: 'teacher_name',
                  title: 'Staff / Faculty',
                  render: (v, row) => (
                    <div>
                      <div className="fw-bold text-sa-charcoal">{v}</div>
                      <div className="small text-muted">{row.branch || effectiveBranch}</div>
                    </div>
                  )
                },
                {
                  key: 'leave_type',
                  title: 'Leave Type',
                  render: (v) => <span className="badge bg-light text-dark border">{v}</span>
                },
                {
                  key: 'from_date',
                  title: 'Duration',
                  render: (_, row) => (
                    <div className="small">
                      <div className="fw-semibold">
                        {String(row.from_date || '').split('T')[0]} → {String(row.to_date || '').split('T')[0]}
                      </div>
                      <div className="text-muted">{row.number_of_days || 1} day(s)</div>
                    </div>
                  )
                },
                {
                  key: 'reason',
                  title: 'Reason',
                  render: (v, row) => (
                    <div className="small" style={{ maxWidth: '240px' }}>
                      <div>{v}</div>
                      {row.admin_comment && (
                        <div className="text-muted fst-italic mt-0.5" style={{ fontSize: '0.72rem' }}>
                          Note: {row.admin_comment}
                        </div>
                      )}
                    </div>
                  )
                },
                {
                  key: 'status',
                  title: 'Status',
                  render: (v) => {
                    const st = String(v || 'Pending').toLowerCase();
                    return (
                      <span
                        className={`badge rounded-pill px-2.5 py-1 fw-semibold ${
                          st === 'approved'
                            ? 'bg-success-subtle text-success'
                            : st === 'rejected'
                            ? 'bg-danger-subtle text-danger'
                            : 'bg-warning-subtle text-warning-emphasis'
                        }`}
                      >
                        {v || 'Pending'}
                      </span>
                    );
                  }
                },
                {
                  key: 'actions',
                  title: 'Approval',
                  align: 'end',
                  render: (_, row) => {
                    const isPending = String(row.status || 'Pending').toLowerCase() === 'pending';
                    if (!isPending) {
                      return <span className="small text-muted fw-medium">Processed</span>;
                    }
                    return (
                      <div className="d-flex justify-content-end gap-1.5">
                        <Button size="sm" variant="primary" icon={CheckCircle} onClick={() => handleApproveLeave(row)}>
                          Approve
                        </Button>
                        <Button size="sm" variant="outline" icon={XCircle} onClick={() => handleRejectLeave(row)}>
                          Reject
                        </Button>
                      </div>
                    );
                  }
                }
              ]}
            />
          </div>
        </div>
      )}

      {/* Apply Staff Leave Modal */}
      <Modal isOpen={leaveModalOpen} onClose={() => setLeaveModalOpen(false)} title="Apply Staff Leave Request">
        <form onSubmit={handleSubmitLeaveRequest} className="d-flex flex-column gap-3">
          <div>
            <label className="form-label small fw-semibold">Staff / Faculty Member *</label>
            <input
              type="text"
              className="form-control form-control-sm"
              list="staff-leave-options"
              required
              placeholder="Select or type staff name..."
              value={leaveForm.teacher_name}
              onChange={(e) => {
                const val = e.target.value;
                const teacherPool = scopedTeachers || teachersList || [];
                const matched = teacherPool.find((t) => (t.name || t.full_name) === val);
                setLeaveForm((prev) => ({
                  ...prev,
                  teacher_name: val,
                  teacher_id: matched ? (matched.id || matched.teacher_id || '') : prev.teacher_id
                }));
              }}
            />
            <datalist id="staff-leave-options">
              {(scopedTeachers || teachersList || []).map((t) => (
                <option key={t.id} value={t.name || t.full_name} />
              ))}
            </datalist>
          </div>
          <div className="row g-2">
            <div className="col-12 col-md-4">
              <label className="form-label small fw-semibold">Leave Type</label>
              <select
                className="form-select form-select-sm"
                value={leaveForm.leave_type}
                onChange={(e) => setLeaveForm((prev) => ({ ...prev, leave_type: e.target.value }))}
              >
                <option value="Casual Leave">Casual Leave</option>
                <option value="Sick Leave">Sick Leave</option>
                <option value="Medical Leave">Medical Leave</option>
                <option value="Earned Leave">Earned Leave</option>
                <option value="Academic Leave">Academic Leave</option>
              </select>
            </div>
            <div className="col-6 col-md-4">
              <label className="form-label small fw-semibold">From Date *</label>
              <input
                type="date"
                className="form-control form-control-sm"
                required
                value={leaveForm.from_date}
                onChange={(e) => setLeaveForm((prev) => ({ ...prev, from_date: e.target.value }))}
              />
            </div>
            <div className="col-6 col-md-4">
              <label className="form-label small fw-semibold">To Date *</label>
              <input
                type="date"
                className="form-control form-control-sm"
                required
                value={leaveForm.to_date}
                onChange={(e) => setLeaveForm((prev) => ({ ...prev, to_date: e.target.value }))}
              />
            </div>
          </div>
          <div>
            <label className="form-label small fw-semibold">Reason *</label>
            <textarea
              className="form-control form-control-sm"
              rows={3}
              required
              placeholder="Enter leave purpose..."
              value={leaveForm.reason}
              onChange={(e) => setLeaveForm((prev) => ({ ...prev, reason: e.target.value }))}
            />
          </div>
          <div className="d-flex justify-content-end gap-2 pt-2 border-top">
            <Button variant="outline" type="button" onClick={() => setLeaveModalOpen(false)}>Cancel</Button>
            <Button variant="primary" type="submit" icon={Send} loading={leaveSubmitting}>
              Submit Leave Request
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
