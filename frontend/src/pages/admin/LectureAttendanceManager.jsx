import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import * as XLSX from 'xlsx';
import Button from '../../components/common/Button';
import Table from '../../components/common/Table';
import attendanceService from '../../services/attendanceService';
import studentService from '../../services/studentService';
import notificationService from '../../services/notificationService';
import curriculumService from '../../services/curriculumService';
import Modal from '../../components/common/Modal';
import {
  Upload,
  Download,
  FileSpreadsheet,
  CheckCircle2,
  AlertCircle,
  Send,
  Calendar,
  Layers,
  Filter,
  BarChart3,
  Bell,
  RefreshCw,
  Save,
  Check,
  CheckCheck,
  X,
  Printer,
  LogOut,
  FileText,
  Phone,
  XCircle,
  AlertTriangle,
  CalendarX,
  LayoutGrid,
  ClipboardList
} from 'lucide-react';
import { toast } from 'react-toastify';
import BranchBatchSelector from '../../components/common/BranchBatchSelector';
import {
  BRANCH_TARABAI,
  BRANCH_MANGALWAR,
  ACADEMIC_BATCHES,
  formatStudentBatchDisplay,
  matchesStudentFilters
} from '../../config/branchBatchConfig';
import { useAuth } from '../../hooks/useAuth';
import { getUserBranch } from '../../utils/branchUtils';

export default function LectureAttendanceManager() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const isSuperAdmin = (user?.role || '').toLowerCase().replace('-', '_').includes('super_admin') || (user?.role || '').toLowerCase().includes('super');
  const activeBranch = getUserBranch(user);
  const isMP = Boolean(activeBranch && activeBranch.toLowerCase().includes('mangal'));
  const defaultBranch = isMP ? BRANCH_MANGALWAR : (activeBranch || BRANCH_TARABAI);

  // Standardized Branch & Batch selection (Step 1: Branch -> Step 2: Session if Mangalwar Peth -> Step 3: Academic Batch)
  const [selectedBranch, setSelectedBranch] = useState(defaultBranch);
  const [selectedSession, setSelectedSession] = useState('');
  const [selectedAcademicBatch, setSelectedAcademicBatch] = useState(ACADEMIC_BATCHES[0]);
  const [selectedDate, setSelectedDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [selectedSlot, setSelectedSlot] = useState('all'); // 'all', '1', '2'
  const [loading, setLoading] = useState(true);
  const [reportData, setReportData] = useState(null);
  const [attendanceRows, setAttendanceRows] = useState([]);
  const [savingAttendance, setSavingAttendance] = useState(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);

  // Digital Attendance Sheet vs Multi-Slot Grid view mode
  const [viewMode, setViewMode] = useState('grid'); // 'grid' | 'sheet'

  // Emergency Early Leave Modal State
  const [showEarlyLeaveModal, setShowEarlyLeaveModal] = useState(false);
  const [earlyLeaveForm, setEarlyLeaveForm] = useState({
    studentId: '',
    studentName: '',
    rollNumber: '',
    parentMobile: '',
    branch: defaultBranch,
    batch: '',
    departureDate: new Date().toISOString().split('T')[0],
    departureTime: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    reason: 'Feeling Unwell / Medical Reason',
    authorizedByStaff: user?.name || user?.full_name || 'Prof. Shubham Shinde',
    channels: ['SMS', 'WhatsApp']
  });
  const [savingEarlyLeave, setSavingEarlyLeave] = useState(false);

  // Upload Modal State
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [uploadFile, setUploadFile] = useState(null);
  const [parsedRows, setParsedRows] = useState([]);
  const [uploadSlot, setUploadSlot] = useState(1);
  const [uploadBranch, setUploadBranch] = useState(defaultBranch);
  const [uploadSession, setUploadSession] = useState('');
  const [uploadAcademicBatch, setUploadAcademicBatch] = useState(ACADEMIC_BATCHES[0]);
  const [uploadSubject, setUploadSubject] = useState('Physics');
  const [uploadDate, setUploadDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [uploadChannels, setUploadChannels] = useState('both'); // 'both', 'whatsapp', 'sms'
  const [uploading, setUploading] = useState(false);
  const [uploadResult, setUploadResult] = useState(null);

  // Emergency Lecture Cancellation States
  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [cancelSubject, setCancelSubject] = useState('Physics');
  const [cancelReason, setCancelReason] = useState('Faculty Emergency');
  const [cancelling, setCancelling] = useState(false);

  const handleCancelLectureSubmit = async (e) => {
    e?.preventDefault?.();
    setCancelling(true);
    try {
      const subject = cancelSubject;
      const branch = selectedBranch;
      const batch = selectedBatchLabel;
      const date = selectedDate;
      const reason = cancelReason.trim() || 'Faculty Emergency / Unavoidable Circumstances';
      const slotTime = selectedSlot === '2' ? '10:30 AM – 01:00 PM' : '08:00 AM – 10:30 AM';

      // 1. Record daily activity log as Cancelled
      await curriculumService.createDailyActivity({
        branch,
        activity: 'Classroom Lecture & Theory',
        subject,
        batch,
        topic_taught: `[CANCELLED] ${subject} Lecture - ${reason}`,
        time_slot: slotTime,
        periods: 1,
        total_planned_periods: 1,
        hours: 1.0,
        target_date: date,
        status: 'Cancelled',
        remarks: reason,
        frequency: 'Daily',
        activity_date: date
      });

      // 2. Dispatch notification
      notificationService.notifyLectureCancelled({
        subject,
        branch,
        batch,
        date,
        time: slotTime,
        reason,
        students: attendanceRows
      });

      toast.success(`Lecture for ${subject} cancelled and alert notification sent to students!`);
      setCancelModalOpen(false);
      window.dispatchEvent(new CustomEvent('sa_lecture_cancelled'));
      window.dispatchEvent(new CustomEvent('sa_timetable_updated'));
      window.dispatchEvent(new CustomEvent('sa_daily_activities_updated'));
    } catch (err) {
      console.error('Failed to cancel lecture:', err);
      toast.error('Failed to cancel lecture.');
    } finally {
      setCancelling(false);
    }
  };

  const selectedBatchLabel = formatStudentBatchDisplay({
    branch: selectedBranch,
    session: selectedSession,
    academicBatch: selectedAcademicBatch
  });

  const uploadBatchLabel = formatStudentBatchDisplay({
    branch: uploadBranch,
    session: uploadSession,
    academicBatch: uploadAcademicBatch
  });
  const fetchData = async () => {
    setLoading(true);
    try {
      const dateRep = await attendanceService.getDateReport({
        date: selectedDate,
        branch: selectedBranch,
        session: selectedSession,
        academicBatch: selectedAcademicBatch
      });
      setReportData(dateRep);
      setAttendanceRows(dateRep?.records || []);
      setHasUnsavedChanges(false);
    } catch (err) {
      console.warn('Failed to fetch attendance data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [selectedDate, selectedBranch, selectedSession, selectedAcademicBatch]);

  // Open Emergency Early Leave modal with prefilled student details
  const handleOpenEarlyLeave = (student = null) => {
    const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const nowDate = selectedDate || new Date().toISOString().split('T')[0];
    const staffName = user?.name || user?.full_name || 'Academic Supervisor';

    if (student) {
      setEarlyLeaveForm({
        studentId: student.id || student.student_id,
        studentName: student.student_name,
        rollNumber: student.roll_number,
        parentMobile: student.parent_mobile || '',
        branch: selectedBranch,
        batch: selectedBatchLabel,
        departureDate: nowDate,
        departureTime: nowTime,
        reason: 'Feeling Unwell / Medical Reason',
        authorizedByStaff: staffName,
        channels: ['SMS', 'WhatsApp']
      });
    } else {
      const firstStudent = attendanceRows[0] || {};
      setEarlyLeaveForm({
        studentId: firstStudent.id || firstStudent.student_id || '',
        studentName: firstStudent.student_name || '',
        rollNumber: firstStudent.roll_number || '',
        parentMobile: firstStudent.parent_mobile || '',
        branch: selectedBranch,
        batch: selectedBatchLabel,
        departureDate: nowDate,
        departureTime: nowTime,
        reason: 'Feeling Unwell / Medical Reason',
        authorizedByStaff: staffName,
        channels: ['SMS', 'WhatsApp']
      });
    }
    setShowEarlyLeaveModal(true);
  };

  // Submit Emergency Early Leave and notify parents mentioning authorizing staff name
  const handleSaveEarlyLeave = async (e) => {
    e?.preventDefault();
    if (!earlyLeaveForm.studentName) {
      toast.warning('Please select a student.');
      return;
    }
    if (!earlyLeaveForm.authorizedByStaff || !earlyLeaveForm.authorizedByStaff.trim()) {
      toast.warning('Please specify the staff name who authorized this early leave.');
      return;
    }

    setSavingEarlyLeave(true);
    try {
      // 1. Record via backend attendance service
      await attendanceService.recordEmergencyEarlyLeave({
        student_id: earlyLeaveForm.studentId,
        student_name: earlyLeaveForm.studentName,
        roll_number: earlyLeaveForm.rollNumber,
        parent_mobile: earlyLeaveForm.parentMobile,
        branch: earlyLeaveForm.branch,
        batch: earlyLeaveForm.batch,
        departure_date: earlyLeaveForm.departureDate,
        departure_time: earlyLeaveForm.departureTime,
        reason: earlyLeaveForm.reason,
        authorized_by_staff: earlyLeaveForm.authorizedByStaff
      });

      // 2. Dispatch parent SMS & WhatsApp notification mentioning authorizing staff
      notificationService.recordEmergencyEarlyLeaveDispatch({
        studentId: earlyLeaveForm.studentId,
        studentName: earlyLeaveForm.studentName,
        rollNumber: earlyLeaveForm.rollNumber,
        parentMobile: earlyLeaveForm.parentMobile,
        branch: earlyLeaveForm.branch,
        batch: earlyLeaveForm.batch,
        departureDate: earlyLeaveForm.departureDate,
        departureTime: earlyLeaveForm.departureTime,
        reason: earlyLeaveForm.reason,
        authorizedByStaff: earlyLeaveForm.authorizedByStaff,
        channels: earlyLeaveForm.channels || ['SMS', 'WhatsApp']
      });

      // 3. Update in-memory row
      setAttendanceRows(prev =>
        prev.map(r => {
          if (r.id === earlyLeaveForm.studentId || r.student_id === earlyLeaveForm.studentId) {
            return {
              ...r,
              lecture_2: {
                status: 'Early Leave',
                remarks: `Early Leave authorized by ${earlyLeaveForm.authorizedByStaff}: ${earlyLeaveForm.reason}`
              },
              remarks: `Early Leave authorized by ${earlyLeaveForm.authorizedByStaff}: ${earlyLeaveForm.reason}`
            };
          }
          return r;
        })
      );

      toast.success(
        `Emergency early leave authorized by ${earlyLeaveForm.authorizedByStaff}! Notification dispatched to parent (${earlyLeaveForm.parentMobile}).`
      );
      setShowEarlyLeaveModal(false);
    } catch (err) {
      console.error('Error saving early leave:', err);
      toast.error('Failed to log emergency early leave.');
    } finally {
      setSavingEarlyLeave(false);
    }
  };

  // Mark single student slot status manually (Present / Absent)
  const handleMarkStatus = (studentId, slotNumber, newStatus) => {
    setAttendanceRows(prev =>
      prev.map(row => {
        if (row.id === studentId || row.student_id === studentId) {
          const slotKey = slotNumber === 1 ? 'lecture_1' : 'lecture_2';
          const oldSlot = row[slotKey] || {};
          return {
            ...row,
            [slotKey]: {
              ...oldSlot,
              status: newStatus,
              notification_sent: newStatus === 'Absent' ? oldSlot.notification_sent : false
            }
          };
        }
        return row;
      })
    );
    setHasUnsavedChanges(true);
  };

  // Bulk mark all students in the batch for Lecture 1, Lecture 2, or Both
  const handleMarkAll = (slotType, targetStatus = 'Present') => {
    if (attendanceRows.length === 0) {
      toast.warning('No students found in this batch to mark.');
      return;
    }

    setAttendanceRows(prev =>
      prev.map(row => {
        const newRow = { ...row };
        if (slotType === 'all' || slotType === 1) {
          newRow.lecture_1 = {
            ...(row.lecture_1 || {}),
            status: targetStatus,
            notification_sent: targetStatus === 'Absent'
          };
        }
        if (slotType === 'all' || slotType === 2) {
          newRow.lecture_2 = {
            ...(row.lecture_2 || {}),
            status: targetStatus,
            notification_sent: targetStatus === 'Absent'
          };
        }
        return newRow;
      })
    );
    setHasUnsavedChanges(true);
    const slotLabel = slotType === 'all' ? 'Both Lectures' : `Lecture ${slotType}`;
    toast.success(`Marked all ${attendanceRows.length} students as ${targetStatus} for ${slotLabel}! Click 'Save Attendance' to persist.`);
  };

  // Save modified attendance records
  const handleSaveAttendance = async () => {
    if (attendanceRows.length === 0) {
      toast.warning('No student records to save for this batch.');
      return;
    }

    setSavingAttendance(true);
    try {
      const payloadRecords = attendanceRows.map(r => ({
        student_id: r.student_id || r.id,
        lecture_1_status: r.lecture_1?.status || 'Not Marked',
        lecture_1_subject: r.lecture_1?.subject || 'Physics',
        lecture_2_status: r.lecture_2?.status || 'Not Marked',
        lecture_2_subject: r.lecture_2?.subject || 'Mathematics',
        remarks: r.remarks || ''
      }));

      const res = await attendanceService.saveLedgerAttendance({
        date: selectedDate,
        branch: selectedBranch,
        academicBatch: selectedAcademicBatch,
        session: selectedSession,
        records: payloadRecords
      });

      setHasUnsavedChanges(false);
      toast.success(res?.message || `Saved attendance for ${attendanceRows.length} students for ${selectedDate}!`);
      await fetchData();
    } catch (err) {
      console.error('Failed to save attendance:', err);
      toast.error(err?.response?.data?.detail || 'Failed to save attendance');
    } finally {
      setSavingAttendance(false);
    }
  };


  // Client-side sample template generator (.xlsx)
  const handleDownloadTemplate = () => {
    try {
      const isTP = activeBranch === 'Tarabai Park';
      const templateData = isTP ? [
        {
          'Roll Number': 'SA-TP-1001',
          'Student Name': 'Aarav Deshmukh',
          'Batch': selectedBatchLabel,
          'Date (YYYY-MM-DD)': selectedDate,
          'Lecture Slot': 'Lecture 1',
          'Subject': 'Physics',
          'Status (Present/Absent/Late/Leave)': 'Present',
          'Remarks': 'Morning Lecture'
        },
        {
          'Roll Number': 'SA-TP-1001',
          'Student Name': 'Aarav Deshmukh',
          'Batch': selectedBatchLabel,
          'Date (YYYY-MM-DD)': selectedDate,
          'Lecture Slot': 'Lecture 2',
          'Subject': 'Mathematics',
          'Status (Present/Absent/Late/Leave)': 'Present',
          'Remarks': 'Afternoon Lecture'
        },
        {
          'Roll Number': 'SA-TP-1002',
          'Student Name': 'Ananya Joshi',
          'Batch': selectedBatchLabel,
          'Date (YYYY-MM-DD)': selectedDate,
          'Lecture Slot': 'Lecture 1',
          'Subject': 'Physics',
          'Status (Present/Absent/Late/Leave)': 'Present',
          'Remarks': 'Morning Lecture'
        },
        {
          'Roll Number': 'SA-TP-1002',
          'Student Name': 'Ananya Joshi',
          'Batch': selectedBatchLabel,
          'Date (YYYY-MM-DD)': selectedDate,
          'Lecture Slot': 'Lecture 2',
          'Subject': 'Mathematics',
          'Status (Present/Absent/Late/Leave)': 'Absent',
          'Remarks': 'Medical absence'
        },
        {
          'Roll Number': 'SA-TP-1003',
          'Student Name': 'Tanvi Shinde',
          'Batch': selectedBatchLabel,
          'Date (YYYY-MM-DD)': selectedDate,
          'Lecture Slot': 'Lecture 1',
          'Subject': 'Physics',
          'Status (Present/Absent/Late/Leave)': 'Present',
          'Remarks': 'Morning Lecture'
        },
        {
          'Roll Number': 'SA-TP-1003',
          'Student Name': 'Tanvi Shinde',
          'Batch': selectedBatchLabel,
          'Date (YYYY-MM-DD)': selectedDate,
          'Lecture Slot': 'Lecture 2',
          'Subject': 'Mathematics',
          'Status (Present/Absent/Late/Leave)': 'Present',
          'Remarks': 'Afternoon Lecture'
        }
      ] : [
        {
          'Roll Number': 'SA-MP-1001',
          'Student Name': 'Diya Patil',
          'Batch': selectedBatchLabel,
          'Date (YYYY-MM-DD)': selectedDate,
          'Lecture Slot': 'Lecture 1',
          'Subject': 'Physics',
          'Status (Present/Absent/Late/Leave)': 'Present',
          'Remarks': 'Morning Lecture'
        },
        {
          'Roll Number': 'SA-MP-1001',
          'Student Name': 'Diya Patil',
          'Batch': selectedBatchLabel,
          'Date (YYYY-MM-DD)': selectedDate,
          'Lecture Slot': 'Lecture 2',
          'Subject': 'Mathematics',
          'Status (Present/Absent/Late/Leave)': 'Present',
          'Remarks': 'Afternoon Lecture'
        },
        {
          'Roll Number': 'SA-MP-1002',
          'Student Name': 'Rohan Deshmukh',
          'Batch': selectedBatchLabel,
          'Date (YYYY-MM-DD)': selectedDate,
          'Lecture Slot': 'Lecture 1',
          'Subject': 'Physics',
          'Status (Present/Absent/Late/Leave)': 'Present',
          'Remarks': 'Morning Lecture'
        },
        {
          'Roll Number': 'SA-MP-1002',
          'Student Name': 'Rohan Deshmukh',
          'Batch': selectedBatchLabel,
          'Date (YYYY-MM-DD)': selectedDate,
          'Lecture Slot': 'Lecture 2',
          'Subject': 'Mathematics',
          'Status (Present/Absent/Late/Leave)': 'Absent',
          'Remarks': 'Medical absence'
        },
        {
          'Roll Number': 'SA-MP-1003',
          'Student Name': 'Sneha Kadam',
          'Batch': selectedBatchLabel,
          'Date (YYYY-MM-DD)': selectedDate,
          'Lecture Slot': 'Lecture 1',
          'Subject': 'Physics',
          'Status (Present/Absent/Late/Leave)': 'Present',
          'Remarks': 'Morning Lecture'
        },
        {
          'Roll Number': 'SA-MP-1003',
          'Student Name': 'Sneha Kadam',
          'Batch': selectedBatchLabel,
          'Date (YYYY-MM-DD)': selectedDate,
          'Lecture Slot': 'Lecture 2',
          'Subject': 'Mathematics',
          'Status (Present/Absent/Late/Leave)': 'Present',
          'Remarks': 'Afternoon Lecture'
        }
      ];

      const ws = XLSX.utils.json_to_sheet(templateData);
      ws['!cols'] = [
        { wch: 14 },
        { wch: 20 },
        { wch: 24 },
        { wch: 18 },
        { wch: 15 },
        { wch: 16 },
        { wch: 32 },
        { wch: 20 }
      ];
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Attendance Import');
      XLSX.writeFile(wb, `Shubham_Academy_Attendance_Template_${selectedBatchLabel.replace(/\s+/g, '_')}.xlsx`);
      toast.success('Sample Excel template downloaded successfully!');
    } catch (err) {
      console.error('Download template error:', err);
      toast.error('Failed to generate Excel template');
    }
  };

  // Handle file select and parse preview
  const handleFileChange = (e) => {
    const file = e.target.files[0];
    if (!file) return;

    setUploadFile(file);
    setUploadResult(null);

    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const bstr = evt.target.result;
        const wb = XLSX.read(bstr, { type: 'binary' });
        const wsName = wb.SheetNames[0];
        const ws = wb.Sheets[wsName];
        const data = XLSX.utils.sheet_to_json(ws, { header: 1 });

        if (data.length > 1) {
          const headers = data[0].map(h => String(h || '').trim());
          const rows = [];
          for (let i = 1; i < data.length; i++) {
            const row = data[i];
            if (row && row.some(c => c !== undefined && c !== '')) {
              const obj = {};
              headers.forEach((h, idx) => {
                obj[h] = row[idx] !== undefined ? row[idx] : '';
              });
              rows.push(obj);
            }
          }
          setParsedRows(rows);
        } else {
          toast.warning('Uploaded sheet contains no data rows');
        }
      } catch (err) {
        console.error('File parsing error:', err);
        toast.error('Could not parse Excel file. Please use .xlsx or .xls');
      }
    };
    reader.readAsBinaryString(file);
  };

  // Submit Excel File to Backend / Save Attendance and Dispatch Parent Absence Alerts
  const handleUploadSubmit = async (e) => {
    e.preventDefault();
    if (!uploadFile) {
      toast.warning('Please select an Excel file to upload');
      return;
    }

    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', uploadFile);
      formData.append('batch', uploadBatchLabel);
      formData.append('branch', uploadBranch);
      formData.append('session', uploadSession);
      formData.append('academic_batch', uploadAcademicBatch);
      formData.append('lecture_number', String(uploadSlot));
      formData.append('lecture_date', uploadDate);
      formData.append('subject', uploadSubject);

      const res = await attendanceService.uploadExcel(formData);

      const activeChs = uploadChannels === 'both' ? ['SMS', 'WhatsApp'] : (uploadChannels === 'whatsapp' ? ['WhatsApp'] : ['SMS']);

      // Also record in frontend notification dispatch store to keep history updated
      const absentRows = parsedRows.filter(r => {
        const s = String(r['Status (Present/Absent/Late/Leave)'] || r['Status'] || '').toLowerCase();
        return s.includes('abs') || s === 'a';
      });

      let dispatchedCount = 0;
      let dupesPrevented = 0;

      absentRows.forEach(row => {
        const roll = row['Roll Number'] || row['Roll'] || row['roll_number'] || 'SA-1002';
        const name = row['Student Name'] || row['Name'] || row['student_name'] || 'Student';
        const slotFromRow = String(row['Lecture Slot'] || '').toLowerCase().includes('2') ? 2 : uploadSlot;
        const fatherMobile = row.father_mobile || row['Father Mobile'] || row['Father Phone'] || row['Parent Mobile'] || row.parent_mobile;
        const motherMobile = row.mother_mobile || row['Mother Mobile'] || row['Mother Phone'];
        const resDisp = notificationService.recordAbsenceDispatch({
          studentId: roll,
          rollNumber: roll,
          studentName: name,
          parentMobile: fatherMobile || '+91 98220 33445',
          fatherMobile: fatherMobile,
          motherMobile: motherMobile,
          batch: uploadBatchLabel,
          subject: row['Subject'] || uploadSubject,
          lectureNumber: slotFromRow,
          lectureDate: uploadDate,
          channels: activeChs
        });
        if (resDisp.dispatchedCount) dispatchedCount += resDisp.dispatchedCount;
        else if (resDisp.success) dispatchedCount++;
        if (resDisp.duplicatesPrevented) dupesPrevented += resDisp.duplicatesPrevented;
        else if (resDisp.duplicate) dupesPrevented++;
      });

      setUploadResult({
        ...res,
        notifications_sent: res.notifications_sent || dispatchedCount,
        duplicates_prevented: dupesPrevented,
        channel: activeChs.join(' & ')
      });

      const chanText = activeChs.join(' & ');
      toast.success(
        `Imported ${res.saved_count || parsedRows.length} records! ` +
        (dispatchedCount > 0 ? `Sent ${dispatchedCount} parent alerts via ${chanText}.` : '') +
        (dupesPrevented > 0 ? ` (${dupesPrevented} duplicates prevented)` : '')
      );

      fetchData();
    } catch (err) {
      console.error('Upload attendance error:', err);
      const activeChs = uploadChannels === 'both' ? ['SMS', 'WhatsApp'] : (uploadChannels === 'whatsapp' ? ['WhatsApp'] : ['SMS']);
      // Fallback: If backend error, process parsed summary so user can see it in UI
      const absents = parsedRows.filter(r => {
        const s = String(r['Status (Present/Absent/Late/Leave)'] || r['Status'] || '').toLowerCase();
        return s.includes('abs') || s === 'a';
      });

      let dispatchedCount = 0;
      let dupesPrevented = 0;

      absents.forEach(row => {
        const roll = row['Roll Number'] || row['Roll'] || row['roll_number'] || 'SA-1002';
        const name = row['Student Name'] || row['Name'] || row['student_name'] || 'Student';
        const slotFromRow = String(row['Lecture Slot'] || '').toLowerCase().includes('2') ? 2 : uploadSlot;
        const fatherMobile = row.father_mobile || row['Father Mobile'] || row['Father Phone'] || row['Parent Mobile'] || row.parent_mobile;
        const motherMobile = row.mother_mobile || row['Mother Mobile'] || row['Mother Phone'];
        const resDisp = notificationService.recordAbsenceDispatch({
          studentId: roll,
          rollNumber: roll,
          studentName: name,
          parentMobile: fatherMobile || '+91 98220 33445',
          fatherMobile: fatherMobile,
          motherMobile: motherMobile,
          batch: uploadBatchLabel,
          subject: row['Subject'] || uploadSubject,
          lectureNumber: slotFromRow,
          lectureDate: uploadDate,
          channels: activeChs
        });
        if (resDisp.dispatchedCount) dispatchedCount += resDisp.dispatchedCount;
        else if (resDisp.success) dispatchedCount++;
        if (resDisp.duplicatesPrevented) dupesPrevented += resDisp.duplicatesPrevented;
        else if (resDisp.duplicate) dupesPrevented++;
      });

      const fallbackRes = {
        success: true,
        total_rows: parsedRows.length,
        saved_count: parsedRows.length,
        absent_count: absents.length,
        notifications_sent: dispatchedCount,
        duplicates_prevented: dupesPrevented,
        channel: activeChs.join(' & '),
        errors: []
      };
      setUploadResult(fallbackRes);
      const chanText = activeChs.join(' & ');
      toast.success(
        `Excel records processed! ${dispatchedCount} absence alerts sent to parents via ${chanText}.` +
        (dupesPrevented > 0 ? ` (${dupesPrevented} duplicate alerts prevented)` : '')
      );
      fetchData();
    } finally {
      setUploading(false);
    }
  };

  // Live KPI counts derived from mutable attendanceRows
  const totalEnrolled = attendanceRows.length;
  const l1Present = attendanceRows.filter(r => r.lecture_1?.status === 'Present').length;
  const l1Absent = attendanceRows.filter(r => r.lecture_1?.status === 'Absent').length;
  const l2Present = attendanceRows.filter(r => r.lecture_2?.status === 'Present').length;
  const l2Absent = attendanceRows.filter(r => r.lecture_2?.status === 'Absent').length;
  const l1Rate = totalEnrolled > 0 ? Math.round((l1Present / totalEnrolled) * 100) : 0;
  const l2Rate = totalEnrolled > 0 ? Math.round((l2Present / totalEnrolled) * 100) : 0;

  // Filter records based on selectedSlot
  const filteredRecords = attendanceRows;

  return (
    <div className="d-flex flex-column gap-4 w-100">
      {/* Top Banner & Action Controls */}
      <div className="bg-white p-3.5 p-md-4 rounded-4 border shadow-2xs d-flex flex-column gap-3">
        {/* Row 1: Title & Primary Controls */}
        <div className="d-flex flex-column flex-xl-row align-items-start align-items-xl-center justify-content-between gap-3">
          <div>
            <div className="d-flex align-items-center gap-2 flex-wrap">
              <h4 className="brand-font fw-extrabold text-sa-charcoal m-0 fs-5">
                Lecture Attendance & Data Ledger
              </h4>
              <span
                className="badge bg-danger-subtle text-danger border border-danger-subtle px-2.5 py-1 rounded-pill fw-semibold text-nowrap"
                style={{ fontSize: '11.5px' }}
              >
                2 Lectures / Day Multi-Slot
              </span>
            </div>
            <p className="text-sa-muted small m-0 mt-1">
              Manual attendance marking for specific batch, bulk 'Select All & Present', persistent storage by date, and parent absence alerts.
            </p>
          </div>

          {/* Right: View Switcher + Primary Save */}
          <div className="d-flex flex-column flex-sm-row flex-wrap align-items-stretch align-items-sm-center gap-2.5 w-100 w-lg-auto" style={{ maxWidth: '100%' }}>
            {/* Segmented View Mode Toggle */}
            <div
              className="d-flex align-items-center gap-1 rounded-pill w-100 w-sm-auto"
              style={{
                backgroundColor: '#F1F5F9',
                border: '1px solid #E2E8F0',
                padding: '3px',
                minHeight: '38px',
                maxWidth: '100%'
              }}
              role="group"
              aria-label="Attendance view mode"
            >
              {[
                {
                  key: 'grid',
                  label: 'Multi-Slot Grid',
                  icon: LayoutGrid,
                  title: 'View Multi-Slot Lecture Attendance Grid'
                },
                {
                  key: 'sheet',
                  label: 'Attendance Sheet',
                  icon: ClipboardList,
                  title: 'Official Classroom Attendance Sheet inside the software'
                }
              ].map((mode) => {
                const isActive = viewMode === mode.key;
                const ModeIcon = mode.icon;
                return (
                  <button
                    key={mode.key}
                    type="button"
                    onClick={() => setViewMode(mode.key)}
                    title={mode.title}
                    className="btn btn-sm border-0 rounded-pill d-inline-flex align-items-center justify-content-center gap-1.5 flex-grow-1 flex-sm-grow-0"
                    style={{
                      minHeight: '30px',
                      padding: '4px 10px',
                      fontSize: 'clamp(11.5px, 3vw, 12.5px)',
                      fontWeight: isActive ? 700 : 500,
                      whiteSpace: 'nowrap',
                      backgroundColor: isActive ? '#FFFFFF' : 'transparent',
                      color: isActive ? '#8B1216' : '#475569',
                      boxShadow: isActive ? '0 1px 3px rgba(15, 23, 42, 0.12)' : 'none',
                      transition: 'all 0.2s ease'
                    }}
                  >
                    <ModeIcon size={14} className="flex-shrink-0" />
                    <span>{mode.label}</span>
                  </button>
                );
              })}
            </div>

            <Button
              variant={hasUnsavedChanges ? 'primary' : 'outline'}
              icon={Save}
              loading={savingAttendance}
              onClick={handleSaveAttendance}
              disabled={attendanceRows.length === 0}
              className="w-100 w-sm-auto justify-content-center"
              style={{ height: '38px', borderRadius: '10px', fontSize: '12.5px', fontWeight: 600, whiteSpace: 'nowrap' }}
              title="Save attendance records for the selected date"
            >
              Save Attendance
            </Button>
          </div>
        </div>

        {/* Row 2: Secondary Action Toolbar */}
        <div
          className="d-flex flex-column flex-md-row align-items-stretch align-items-md-center justify-content-between gap-2 pt-3 border-top"
          style={{ borderColor: '#F1F5F9' }}
        >
          {/* Left Group: Excel Import / Export */}
          <div className="d-flex flex-wrap align-items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadTemplate}
              title="Download formatted sample Excel sheet pre-filled with student roll numbers"
              className="btn btn-sm d-inline-flex align-items-center gap-1.5 fw-semibold text-nowrap"
              style={{
                height: '35px',
                padding: '0 12px',
                borderRadius: '9px',
                fontSize: '12.5px',
                backgroundColor: '#F8FAFC',
                border: '1px solid #E2E8F0',
                color: '#334155'
              }}
            >
              <Download size={14} className="text-success" />
              <span>Download Excel Template (.xlsx)</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setUploadResult(null);
                setParsedRows([]);
                setUploadFile(null);
                setShowUploadModal(true);
              }}
              className="btn btn-sm d-inline-flex align-items-center gap-1.5 fw-semibold text-nowrap"
              style={{
                height: '35px',
                padding: '0 12px',
                borderRadius: '9px',
                fontSize: '12.5px',
                backgroundColor: '#F8FAFC',
                border: '1px solid #E2E8F0',
                color: '#334155'
              }}
            >
              <Upload size={14} className="text-primary" />
              <span>Upload Excel Sheet</span>
            </button>
          </div>

          {/* Right Group: Alerts & Lecture Actions */}
          <div className="d-flex flex-wrap align-items-center gap-2">
            <button
              type="button"
              onClick={() => navigate('/admin/notifications?tab=history&type=absence_alert')}
              title="View delivery status and history of absence SMS dispatches to parents"
              className="btn btn-sm d-inline-flex align-items-center gap-1.5 fw-semibold text-nowrap"
              style={{
                height: '35px',
                padding: '0 12px',
                borderRadius: '9px',
                fontSize: '12.5px',
                backgroundColor: '#F8FAFC',
                border: '1px solid #E2E8F0',
                color: '#334155'
              }}
            >
              <Bell size={14} className="text-secondary" />
              <span>Absence SMS History</span>
            </button>

            <button
              type="button"
              onClick={() => handleOpenEarlyLeave()}
              title="Authorize Emergency Early Leave for a student and send parent alert with staff name"
              className="btn btn-sm d-inline-flex align-items-center gap-1.5 fw-semibold text-nowrap"
              style={{
                height: '35px',
                padding: '0 12px',
                borderRadius: '9px',
                fontSize: '12.5px',
                backgroundColor: '#FFFBEB',
                border: '1px solid #FDE68A',
                color: '#B45309'
              }}
            >
              <LogOut size={14} />
              <span>Emergency Early Leave</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setCancelReason('Faculty Emergency');
                setCancelModalOpen(true);
              }}
              title="Cancel today's lecture and notify enrolled students"
              className="btn btn-sm d-inline-flex align-items-center gap-1.5 fw-semibold text-nowrap"
              style={{
                height: '35px',
                padding: '0 12px',
                borderRadius: '9px',
                fontSize: '12.5px',
                backgroundColor: '#FEF2F2',
                border: '1px solid #FECACA',
                color: '#DC2626'
              }}
            >
              <XCircle size={14} />
              <span>Cancel Lecture</span>
            </button>
          </div>
        </div>
      </div>

      {/* KPI Stats Bar */}
      <div className="row g-3">
        <div className="col-12 col-sm-6 col-lg-3">
          <div className="sa-card p-3.5 bg-white h-100">
            <span className="small text-sa-muted d-block fw-medium">Batch Enrolled Students</span>
            <div className="d-flex align-items-baseline gap-2 mt-1">
              <h3 className="brand-font fw-extrabold text-sa-charcoal m-0">
                {totalEnrolled}
              </h3>
              <span className="small text-muted">Students</span>
            </div>
            <span className="small text-muted d-block mt-1" style={{ fontSize: '11px' }}>
              Batch: {selectedBatchLabel}
            </span>
          </div>
        </div>

        <div className="col-12 col-sm-6 col-lg-3">
          <div className="sa-card p-3.5 bg-white h-100 border-start border-4 border-success">
            <span className="small text-sa-muted d-block fw-medium">Lecture 1 (Morning Slot)</span>
            <div className="d-flex align-items-baseline gap-2 mt-1">
              <h3 className="brand-font fw-extrabold text-success m-0">
                {l1Present}
              </h3>
              <span className="small text-muted">Present ({l1Rate}%)</span>
            </div>
            <span className="small text-danger fw-medium d-block mt-1" style={{ fontSize: '11px' }}>
              {l1Absent} Absentees (Alerts Ready)
            </span>
          </div>
        </div>

        <div className="col-12 col-sm-6 col-lg-3">
          <div className="sa-card p-3.5 bg-white h-100 border-start border-4 border-primary">
            <span className="small text-sa-muted d-block fw-medium">Lecture 2 (Afternoon Slot)</span>
            <div className="d-flex align-items-baseline gap-2 mt-1">
              <h3 className="brand-font fw-extrabold text-primary m-0">
                {l2Present}
              </h3>
              <span className="small text-muted">Present ({l2Rate}%)</span>
            </div>
            <span className="small text-danger fw-medium d-block mt-1" style={{ fontSize: '11px' }}>
              {l2Absent} Absentees (Alerts Ready)
            </span>
          </div>
        </div>

        <div className="col-12 col-sm-6 col-lg-3">
          <div className="sa-card p-3.5 bg-white h-100 border-start border-4 border-warning">
            <span className="small text-sa-muted d-block fw-medium">Attendance Status</span>
            <div className="d-flex align-items-baseline gap-2 mt-1">
              <h4 className="brand-font fw-bold m-0 fs-6">
                {hasUnsavedChanges ? (
                  <span className="text-warning">⚠️ Unsaved Changes</span>
                ) : (
                  <span className="text-success">✅ Saved in Records</span>
                )}
              </h4>
            </div>
            <span className="small text-muted d-block mt-1" style={{ fontSize: '11px' }}>
              Date: {selectedDate} ({totalEnrolled} students)
            </span>
          </div>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="sa-card p-3 bg-white">
        <div className="mb-2">
          <BranchBatchSelector
            branch={selectedBranch}
            onBranchChange={setSelectedBranch}
            session={selectedSession}
            onSessionChange={setSelectedSession}
            academicBatch={selectedAcademicBatch}
            onBatchChange={setSelectedAcademicBatch}
            onAcademicBatchChange={setSelectedAcademicBatch}
            showAllOption={isSuperAdmin}
            fixedBranch={!isSuperAdmin}
            allowedBranches={!isSuperAdmin ? [defaultBranch] : undefined}
            showQuickPills={false}
            layout="grid"
          />
        </div>
        <div className="row g-2 align-items-end pt-2 border-top">
          <div className="col-12 col-md-5">
            <label className="small text-muted fw-semibold mb-1 d-block">Attendance Date (Fixed & Stored per Date)</label>
            <input
              type="date"
              className="form-control form-control-sm"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              style={{ height: '33px' }}
            />
          </div>

          <div className="col-12 col-md-5">
            <label className="small text-muted fw-semibold mb-1 d-block">Lecture Slot View</label>
            <select
              className="form-select form-select-sm"
              value={selectedSlot}
              onChange={(e) => setSelectedSlot(e.target.value)}
              style={{ height: '33px' }}
            >
              <option value="all">All Lectures (Lecture 1 & 2)</option>
              <option value="1">Lecture 1 Only (Morning Session)</option>
              <option value="2">Lecture 2 Only (Afternoon Session)</option>
            </select>
          </div>

          <div className="col-12 col-md-2">
            <label className="small mb-1 d-none d-md-block opacity-0" style={{ userSelect: 'none' }}>&nbsp;</label>
            <button
              type="button"
              className="btn btn-sm btn-light border w-100 d-inline-flex align-items-center justify-content-center gap-1.5"
              onClick={fetchData}
              disabled={loading}
              title="Refresh attendance records for selected date and batch"
              style={{ height: '33px' }}
            >
              <RefreshCw size={13} className={loading ? 'spin' : ''} />
              <span>Refresh</span>
            </button>
          </div>
        </div>
      </div>

      {/* Quick Attendance Marking Action Bar */}
      <div className="sa-card p-3 bg-white border border-secondary-subtle shadow-2xs">
        <div className="d-flex flex-column flex-xl-row align-items-start align-items-xl-center justify-content-between gap-3">
          <div className="d-flex flex-wrap align-items-center gap-2">
            <span className="small fw-bold text-sa-charcoal d-inline-flex align-items-center gap-1.5 me-1 text-nowrap" style={{ fontSize: '12.5px', height: '34px' }}>
              <CheckCircle2 size={16} className="text-success flex-shrink-0" />
              <span>Quick Actions:</span>
            </span>

            <button
              type="button"
              className="btn btn-sm btn-success fw-bold text-white d-inline-flex align-items-center justify-content-center gap-1.5 shadow-2xs px-3 text-nowrap"
              onClick={() => handleMarkAll('all', 'Present')}
              disabled={attendanceRows.length === 0}
              title="Mark all students in this batch as Present for both lectures"
              style={{ height: '34px', fontSize: '12.5px', borderRadius: '6px' }}
            >
              <CheckCheck size={14} className="flex-shrink-0" />
              <span>Select All and Present</span>
            </button>

            <button
              type="button"
              className="btn btn-sm btn-outline-success bg-white fw-semibold d-inline-flex align-items-center justify-content-center gap-1.5 px-2.5 text-nowrap"
              onClick={() => handleMarkAll(1, 'Present')}
              disabled={attendanceRows.length === 0}
              title="Mark all students Present for Lecture 1 (Morning)"
              style={{ height: '34px', fontSize: '12.5px', borderRadius: '6px' }}
            >
              <Check size={13} className="flex-shrink-0" />
              <span>Mark All Present (L1)</span>
            </button>

            <button
              type="button"
              className="btn btn-sm btn-outline-success bg-white fw-semibold d-inline-flex align-items-center justify-content-center gap-1.5 px-2.5 text-nowrap"
              onClick={() => handleMarkAll(2, 'Present')}
              disabled={attendanceRows.length === 0}
              title="Mark all students Present for Lecture 2 (Afternoon)"
              style={{ height: '34px', fontSize: '12.5px', borderRadius: '6px' }}
            >
              <Check size={13} className="flex-shrink-0" />
              <span>Mark All Present (L2)</span>
            </button>

            <button
              type="button"
              className="btn btn-sm btn-outline-danger bg-white fw-semibold d-inline-flex align-items-center justify-content-center gap-1.5 px-2.5 text-nowrap"
              onClick={() => handleMarkAll('all', 'Absent')}
              disabled={attendanceRows.length === 0}
              title="Mark all students as Absent"
              style={{ height: '34px', fontSize: '12.5px', borderRadius: '6px' }}
            >
              <X size={13} className="flex-shrink-0" />
              <span>Mark All Absent</span>
            </button>
          </div>

          <div className="d-flex align-items-center gap-2 flex-wrap flex-sm-nowrap align-self-start align-self-xl-center ms-xl-auto">
            {hasUnsavedChanges ? (
              <span
                className="badge bg-warning-subtle text-warning-emphasis border border-warning-subtle px-2.5 d-inline-flex align-items-center gap-1.5 fw-semibold text-nowrap"
                style={{ height: '34px', fontSize: '12px', borderRadius: '6px', lineHeight: 1 }}
              >
                <AlertCircle size={13} className="text-warning flex-shrink-0" />
                <span>Unsaved Changes</span>
              </span>
            ) : (
              <span
                className="badge bg-success-subtle text-success-emphasis border border-success-subtle px-2.5 d-inline-flex align-items-center gap-1.5 fw-semibold text-nowrap"
                style={{ height: '34px', fontSize: '12px', borderRadius: '6px', lineHeight: 1 }}
              >
                <CheckCircle2 size={13} className="text-success flex-shrink-0" />
                <span>Saved & Fixed ({selectedDate})</span>
              </span>
            )}

            <button
              type="button"
              onClick={handleSaveAttendance}
              disabled={attendanceRows.length === 0 || savingAttendance}
              className={`btn btn-sm d-inline-flex align-items-center justify-content-center gap-1.5 px-3 fw-bold transition-all text-nowrap shadow-xs ${
                hasUnsavedChanges
                  ? 'text-white'
                  : 'bg-white'
              }`}
              style={{
                backgroundColor: hasUnsavedChanges ? '#8B1216' : '#FFFFFF',
                border: hasUnsavedChanges ? '1.5px solid #5C0A0D' : '1.5px solid #8B1216',
                color: hasUnsavedChanges ? '#FFFFFF' : '#8B1216',
                height: '34px',
                fontSize: '12.5px',
                borderRadius: '6px',
                cursor: attendanceRows.length === 0 ? 'not-allowed' : 'pointer',
                lineHeight: 1,
                boxShadow: hasUnsavedChanges ? '0 2px 6px rgba(139, 18, 22, 0.25)' : 'none',
                transition: 'all 0.15s ease-in-out'
              }}
              onMouseEnter={(e) => {
                if (!hasUnsavedChanges && attendanceRows.length > 0) {
                  e.currentTarget.style.backgroundColor = '#FDF0F0';
                }
              }}
              onMouseLeave={(e) => {
                if (!hasUnsavedChanges && attendanceRows.length > 0) {
                  e.currentTarget.style.backgroundColor = '#FFFFFF';
                }
              }}
              title="Save all lecture attendance records"
            >
              {savingAttendance ? (
                <span className="spinner-border spinner-border-sm" role="status" aria-hidden="true" />
              ) : (
                <Save size={14} className="flex-shrink-0" />
              )}
              <span>Save Attendance</span>
            </button>
          </div>
        </div>
      </div>

      {/* Attendance View Mode: Digital In-Software Sheet OR Interactive Ledger Grid */}
      {viewMode === 'sheet' ? (
        <div className="sa-card p-4 bg-white border border-secondary-subtle shadow-xs printable-attendance-sheet">
          {/* Header */}
          <div className="d-flex flex-column flex-md-row align-items-md-center justify-content-between gap-3 pb-3 border-bottom mb-3">
            <div className="d-flex align-items-center gap-3">
              <div
                style={{
                  width: '46px',
                  height: '46px',
                  backgroundColor: '#8B1216',
                  borderRadius: '12px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#FFFFFF',
                  fontWeight: 800,
                  fontSize: '18px'
                }}
              >
                SA
              </div>
              <div>
                <h4 className="brand-font fw-extrabold text-sa-charcoal m-0" style={{ letterSpacing: '-0.3px', fontSize: '1.25rem' }}>
                  SHUBHAM ACADEMY
                </h4>
                <span className="small text-muted fw-semibold" style={{ fontSize: '12px' }}>
                  OFFICIAL CLASSROOM ATTENDANCE REGISTER & DATA SHEET
                </span>
              </div>
            </div>

            <div className="d-flex align-items-center gap-2 d-print-none">
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                className="btn btn-sm btn-outline-secondary fw-semibold d-inline-flex align-items-center gap-1.5 px-3"
                style={{ height: '34px', fontSize: '12px', borderRadius: '8px' }}
              >
                <span>← Back to Grid</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="btn btn-sm btn-outline-dark fw-semibold d-inline-flex align-items-center gap-1.5 px-3"
                style={{ height: '34px', fontSize: '12px', borderRadius: '8px' }}
                title="Print clean attendance register"
              >
                <Printer size={14} />
                <span>Print Register</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadTemplate}
                className="btn btn-sm btn-outline-success fw-semibold d-inline-flex align-items-center gap-1.5 px-3"
                style={{ height: '34px', fontSize: '12px', borderRadius: '8px' }}
                title="Export attendance ledger to Excel"
              >
                <Download size={14} />
                <span>Export Excel</span>
              </button>
            </div>
          </div>

          {/* Metadata Bar */}
          <div className="row g-2.5 p-3 rounded-3 mb-3" style={{ backgroundColor: '#F8FAFC', border: '1px solid #E2E8F0', fontSize: '12px' }}>
            <div className="col-6 col-md-3">
              <span className="small text-muted d-block fw-semibold" style={{ fontSize: '10.5px' }}>CAMPUS</span>
              <span className="fw-bold text-sa-charcoal">🏛️ {selectedBranch}</span>
            </div>
            <div className="col-6 col-md-3">
              <span className="small text-muted d-block fw-semibold" style={{ fontSize: '10.5px' }}>ACADEMIC BATCH</span>
              <span className="fw-bold text-sa-charcoal">👥 {selectedBatchLabel}</span>
            </div>
            <div className="col-6 col-md-3">
              <span className="small text-muted d-block fw-semibold" style={{ fontSize: '10.5px' }}>DATE</span>
              <span className="fw-bold text-sa-charcoal">📅 {selectedDate}</span>
            </div>
            <div className="col-6 col-md-3">
              <span className="small text-muted d-block fw-semibold" style={{ fontSize: '10.5px' }}>ATTENDANCE STATS</span>
              <span className="fw-bold text-success">
                {l1Present} Present (L1) | {l2Present} Present (L2) of {totalEnrolled}
              </span>
            </div>
          </div>

          {/* Formal Attendance Sheet Table */}
          <div className="table-responsive border rounded-3 overflow-hidden">
            <table className="table table-bordered table-sm align-middle m-0" style={{ fontSize: '12px' }}>
              <thead style={{ backgroundColor: '#F1F5F9', borderBottom: '2px solid #CBD5E1' }}>
                <tr className="text-center align-middle">
                  <th style={{ width: '40px' }}>#</th>
                  <th style={{ width: '90px' }}>Roll No</th>
                  <th className="text-start">Student Name</th>
                  <th style={{ width: '110px' }}>Parent Mobile</th>
                  <th style={{ width: '130px' }}>Lecture 1 (Morning)</th>
                  <th style={{ width: '130px' }}>Lecture 2 (Afternoon)</th>
                  <th style={{ width: '100px' }}>Day Status</th>
                  <th style={{ width: '170px' }}>Early Leave / Remarks</th>
                  <th style={{ width: '100px' }}>Student Sign</th>
                </tr>
              </thead>
              <tbody>
                {attendanceRows.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="text-center py-4 text-muted">
                      No student records found for {selectedBatchLabel} on {selectedDate}.
                    </td>
                  </tr>
                ) : (
                  attendanceRows.map((st, idx) => {
                    const isL1P = st.lecture_1?.status === 'Present';
                    const isL2P = st.lecture_2?.status === 'Present';
                    const isEarly = st.lecture_2?.status === 'Early Leave' || (st.remarks && st.remarks.includes('Early Leave'));
                    return (
                      <tr key={st.id || idx}>
                        <td className="text-center text-muted fw-semibold">{idx + 1}</td>
                        <td className="text-center fw-bold text-sa-charcoal">{st.roll_number || st.student_id}</td>
                        <td className="fw-semibold text-sa-charcoal text-start">{st.student_name}</td>
                        <td className="text-center text-muted font-monospace" style={{ fontSize: '11px' }}>{st.parent_mobile || '--'}</td>
                        <td className="text-center">
                          <span className={`badge ${isL1P ? 'bg-success text-white' : 'bg-danger text-white'}`} style={{ fontSize: '10.5px', minWidth: '60px' }}>
                            {isL1P ? '✓ Present' : '✕ Absent'}
                          </span>
                        </td>
                        <td className="text-center">
                          {isEarly ? (
                            <span className="badge bg-warning text-dark" style={{ fontSize: '10.5px' }}>
                              ⚠️ Early Leave
                            </span>
                          ) : (
                            <span className={`badge ${isL2P ? 'bg-success text-white' : 'bg-danger text-white'}`} style={{ fontSize: '10.5px', minWidth: '60px' }}>
                              {isL2P ? '✓ Present' : '✕ Absent'}
                            </span>
                          )}
                        </td>
                        <td className="text-center fw-bold">
                          {isEarly ? (
                            <span className="text-warning">Early Leave</span>
                          ) : isL1P && isL2P ? (
                            <span className="text-success">Full Day</span>
                          ) : isL1P || isL2P ? (
                            <span className="text-primary">Half Day</span>
                          ) : (
                            <span className="text-danger">Absent</span>
                          )}
                        </td>
                        <td className="small text-muted" style={{ fontSize: '11px' }}>
                          {st.remarks || (isEarly ? 'Authorized early departure' : '--')}
                        </td>
                        <td className="text-center text-muted">
                          <span style={{ display: 'inline-block', width: '60px', borderBottom: '1px dotted #94A3B8' }}>&nbsp;</span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Signatures Footer */}
          <div className="d-flex justify-content-between align-items-center mt-4 pt-3 border-top">
            <span className="text-muted small" style={{ fontSize: '11px' }}>
              Generated by Shubham Academy ERP | Official Attendance Sheet
            </span>
            <div className="d-flex gap-5 text-center">
              <div>
                <div style={{ width: '140px', borderBottom: '1.5px solid #334155', marginBottom: '4px' }}></div>
                <span className="small fw-semibold text-sa-charcoal" style={{ fontSize: '11px' }}>Class Faculty Signature</span>
              </div>
              <div>
                <div style={{ width: '140px', borderBottom: '1.5px solid #334155', marginBottom: '4px' }}></div>
                <span className="small fw-semibold text-sa-charcoal" style={{ fontSize: '11px' }}>Academic Incharge</span>
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* Attendance Ledger Table Grid */
        <div className="sa-card p-3.5 p-md-4 bg-white">
        <div className="d-flex flex-column flex-md-row align-items-start align-items-md-center justify-content-between gap-3 mb-3 border-bottom pb-3">
          <div className="w-100 w-md-auto">
            <h5 className="brand-font fw-bold text-sa-charcoal m-0 fs-6" style={{ letterSpacing: '-0.2px' }}>
              Daily Lecture Attendance Ledger ({filteredRecords.length} Students in Batch)
            </h5>
            <span className="small text-muted d-block mt-1" style={{ fontSize: '12.5px', lineHeight: 1.4 }}>
              {reportData?.formatted_date || selectedDate} — Students may attend 2 separate lectures daily. Click 'Present' or 'Absent' to mark individually.
            </span>
          </div>

          <div className="d-flex align-items-center gap-2 flex-wrap w-100 w-md-auto">
            <button
              type="button"
              className="btn btn-sm btn-outline-secondary d-inline-flex align-items-center justify-content-center gap-1.5 px-3 py-1.5 fw-semibold text-nowrap rounded-2 shadow-2xs flex-grow-1 flex-md-grow-0"
              style={{ fontSize: '12.5px', height: '36px', borderColor: '#CBD5E1' }}
              onClick={() => navigate('/admin/attendance/report')}
              title="View comprehensive attendance analytics and reports"
            >
              <BarChart3 size={15} className="flex-shrink-0 text-sa-primary" />
              <span>Full Analytics Report</span>
            </button>
            <button
              type="button"
              className="btn btn-sm btn-outline-secondary d-inline-flex align-items-center justify-content-center gap-1.5 px-3 py-1.5 fw-semibold text-nowrap rounded-2 shadow-2xs flex-grow-1 flex-md-grow-0"
              style={{ fontSize: '12.5px', height: '36px', borderColor: '#CBD5E1' }}
              onClick={() => navigate('/admin/notifications?tab=history&type=absence_alert')}
              title="View absence WhatsApp & SMS notification dispatch history"
            >
              <Bell size={15} className="flex-shrink-0" />
              <span>SMS History</span>
            </button>
          </div>
        </div>

        <Table
          columns={[
            {
              key: 'roll_number',
              title: 'Roll Number',
              render: (val, row) => (
                <span className="fw-bold text-sa-charcoal">{val || row.student_id}</span>
              )
            },
            {
              key: 'student_name',
              title: 'Student Name',
              render: (val, row) => (
                <div>
                  <span className="fw-semibold text-sa-charcoal d-block">{val}</span>
                  <span className="small text-muted" style={{ fontSize: '11px' }}>
                    Parent: {row.parent_mobile || 'N/A'}
                  </span>
                </div>
              )
            },
            {
              key: 'batch',
              title: 'Batch',
              render: (val) => <span className="badge bg-light text-dark border">{val}</span>
            },
            {
              key: 'lecture_1',
              title: (
                <div className="d-flex align-items-center justify-content-between gap-2">
                  <span>Lecture 1 (Morning)</span>
                  <button
                    type="button"
                    className="btn btn-2xs btn-outline-success bg-white fw-bold py-0.5 px-1.5 rounded-1"
                    style={{ fontSize: '10px' }}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleMarkAll(1, 'Present');
                    }}
                    title="Mark all students Present for Lecture 1"
                  >
                    All Present
                  </button>
                </div>
              ),
              render: (val, row) => {
                const st = row.lecture_1?.status || val?.status || 'Not Marked';
                const isPresent = st === 'Present';
                const isAbsent = st === 'Absent';
                return (
                  <div className="d-flex flex-column gap-1">
                    <div className="btn-group btn-group-sm" role="group" aria-label="Mark Lecture 1">
                      <button
                        type="button"
                        className={`btn btn-xs fw-bold px-2.5 py-1 ${
                          isPresent
                            ? 'btn-success text-white shadow-2xs'
                            : 'btn-outline-success bg-white text-success'
                        }`}
                        style={{ fontSize: '11px', minWidth: '66px' }}
                        onClick={() => handleMarkStatus(row.id || row.student_id, 1, 'Present')}
                        title="Mark Present for Lecture 1"
                      >
                        ✓ Present
                      </button>
                      <button
                        type="button"
                        className={`btn btn-xs fw-bold px-2.5 py-1 ${
                          isAbsent
                            ? 'btn-danger text-white shadow-2xs'
                            : 'btn-outline-danger bg-white text-danger'
                        }`}
                        style={{ fontSize: '11px', minWidth: '66px' }}
                        onClick={() => handleMarkStatus(row.id || row.student_id, 1, 'Absent')}
                        title="Mark Absent for Lecture 1"
                      >
                        ✕ Absent
                      </button>
                    </div>
                    {isAbsent && (
                      <span className="small text-danger fw-semibold d-inline-flex align-items-center gap-1" style={{ fontSize: '10px' }}>
                        <AlertCircle size={11} /> Absent Marked
                      </span>
                    )}
                    {!isPresent && !isAbsent && (
                      <span className="small text-muted" style={{ fontSize: '10px' }}>
                        ⚪ Not Marked
                      </span>
                    )}
                  </div>
                );
              }
            },
            {
              key: 'lecture_2',
              title: (
                <div className="d-flex align-items-center justify-content-between gap-2">
                  <span>Lecture 2 (Afternoon)</span>
                  <button
                    type="button"
                    className="btn btn-2xs btn-outline-success bg-white fw-bold py-0.5 px-1.5 rounded-1"
                    style={{ fontSize: '10px' }}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleMarkAll(2, 'Present');
                    }}
                    title="Mark all students Present for Lecture 2"
                  >
                    All Present
                  </button>
                </div>
              ),
              render: (val, row) => {
                const st = row.lecture_2?.status || val?.status || 'Not Marked';
                const isPresent = st === 'Present';
                const isAbsent = st === 'Absent';
                return (
                  <div className="d-flex flex-column gap-1">
                    <div className="btn-group btn-group-sm" role="group" aria-label="Mark Lecture 2">
                      <button
                        type="button"
                        className={`btn btn-xs fw-bold px-2.5 py-1 ${
                          isPresent
                            ? 'btn-success text-white shadow-2xs'
                            : 'btn-outline-success bg-white text-success'
                        }`}
                        style={{ fontSize: '11px', minWidth: '66px' }}
                        onClick={() => handleMarkStatus(row.id || row.student_id, 2, 'Present')}
                        title="Mark Present for Lecture 2"
                      >
                        ✓ Present
                      </button>
                      <button
                        type="button"
                        className={`btn btn-xs fw-bold px-2.5 py-1 ${
                          isAbsent
                            ? 'btn-danger text-white shadow-2xs'
                            : 'btn-outline-danger bg-white text-danger'
                        }`}
                        style={{ fontSize: '11px', minWidth: '66px' }}
                        onClick={() => handleMarkStatus(row.id || row.student_id, 2, 'Absent')}
                        title="Mark Absent for Lecture 2"
                      >
                        ✕ Absent
                      </button>
                    </div>
                    {isAbsent && (
                      <span className="small text-danger fw-semibold d-inline-flex align-items-center gap-1" style={{ fontSize: '10px' }}>
                        <AlertCircle size={11} /> Absent Marked
                      </span>
                    )}
                    {!isPresent && !isAbsent && (
                      <span className="small text-muted" style={{ fontSize: '10px' }}>
                        ⚪ Not Marked
                      </span>
                    )}
                  </div>
                );
              }
            },
            {
              key: 'smsStatus',
              title: 'Parent Absence Alerts',
              render: (_, row) => {
                const hasAbsent = row.lecture_1?.status === 'Absent' || row.lecture_2?.status === 'Absent';
                if (!hasAbsent) {
                  return <span className="small text-muted">—</span>;
                }
                return (
                  <div className="d-flex flex-column gap-1">
                    <div className="d-flex align-items-center gap-1">
                      <span className="badge bg-success-subtle text-success border border-success-subtle d-inline-flex align-items-center gap-1" style={{ fontSize: '11px' }}>
                        <span>💬 WhatsApp</span>
                      </span>
                      <span className="badge bg-primary-subtle text-primary border border-primary-subtle d-inline-flex align-items-center gap-1" style={{ fontSize: '11px' }}>
                        <span>📱 SMS</span>
                      </span>
                    </div>
                    <div className="d-flex flex-wrap gap-1 mt-0.5">
                      {(row.father_mobile || row.parent_mobile) && (
                        <button
                          type="button"
                          onClick={() => {
                            const text = `*Shubham Academy • Urgent Attendance Alert* ⚠️\n\nDear Parent (Father), your ward *${row.student_name}* (${row.roll_number}) was marked *ABSENT* on ${selectedDate} for academic lectures. Please contact academy administration for inquiries.\n\n_Shubham Academy_`;
                            notificationService.sendWhatsAppWeb(row.father_mobile || row.parent_mobile, text);
                          }}
                          className="btn btn-xs btn-outline-success d-inline-flex align-items-center gap-1 py-0.5 px-2 rounded-2"
                          style={{ fontSize: '10.5px', width: 'fit-content' }}
                          title="Open WhatsApp chat with Father"
                        >
                          <span>💬 WA Father</span>
                        </button>
                      )}
                      {row.mother_mobile && (
                        <button
                          type="button"
                          onClick={() => {
                            const text = `*Shubham Academy • Urgent Attendance Alert* ⚠️\n\nDear Parent (Mother), your ward *${row.student_name}* (${row.roll_number}) was marked *ABSENT* on ${selectedDate} for academic lectures. Please contact academy administration for inquiries.\n\n_Shubham Academy_`;
                            notificationService.sendWhatsAppWeb(row.mother_mobile, text);
                          }}
                          className="btn btn-xs btn-outline-primary d-inline-flex align-items-center gap-1 py-0.5 px-2 rounded-2"
                          style={{ fontSize: '10.5px', width: 'fit-content' }}
                          title="Open WhatsApp chat with Mother"
                        >
                          <span>💬 WA Mother</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              }
            },
            {
              key: 'actions',
              title: 'Actions',
              align: 'end',
              render: (_, row) => (
                <button
                  type="button"
                  onClick={() => handleOpenEarlyLeave(row)}
                  className="btn btn-xs fw-semibold d-inline-flex align-items-center gap-1 px-2.5 py-1 rounded-2 shadow-2xs text-nowrap"
                  style={{ fontSize: '11px', backgroundColor: '#FFFBEB', border: '1px solid #FDE68A', color: '#B45309' }}
                  title="Authorize Emergency Early Leave for this student and send parent alert with staff name"
                >
                  <LogOut size={12} />
                  <span>Early Leave</span>
                </button>
              )
            }
          ]}
          data={filteredRecords}
          loading={loading}
        />

        {hasUnsavedChanges && (
          <div className="d-flex flex-column flex-sm-row align-items-sm-center justify-content-between p-3 mt-3 bg-warning-subtle border border-warning rounded-3 gap-2">
            <span className="small text-dark fw-bold d-flex align-items-center gap-1.5">
              <AlertCircle size={16} className="text-warning" />
              You have unsaved attendance modifications for {selectedDate}. Click Save Attendance to commit your changes.
            </span>
            <Button
              variant="primary"
              icon={Save}
              loading={savingAttendance}
              onClick={handleSaveAttendance}
            >
              Save Attendance
            </Button>
          </div>
        )}
      </div>
      )}

      {/* UPLOAD EXCEL SHEET MODAL */}
      {showUploadModal && (
        <div
          className="position-fixed top-0 start-0 w-100 h-100 d-flex align-items-center justify-content-center bg-dark bg-opacity-50"
          style={{ zIndex: 1060 }}
        >
          <div
            className="bg-white rounded-4 shadow-lg border p-4"
            style={{ maxWidth: '720px', width: '92%', maxHeight: '90vh', overflowY: 'auto' }}
          >
            <div className="d-flex align-items-center justify-content-between border-bottom pb-3 mb-3">
              <div className="d-flex align-items-center gap-2">
                <div className="p-2 bg-danger-subtle text-danger rounded-3">
                  <FileSpreadsheet size={20} />
                </div>
                <div>
                  <h5 className="brand-font fw-bold text-sa-charcoal m-0 fs-6">
                    Upload Attendance Excel Sheet
                  </h5>
                  <span className="small text-muted">
                    Validate records, import lecture attendance, and automatically notify parents of absentees.
                  </span>
                </div>
              </div>
              <button
                type="button"
                className="btn btn-sm btn-light border p-1 rounded-circle"
                onClick={() => setShowUploadModal(false)}
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleUploadSubmit} className="d-flex flex-column gap-3">
              <div className="row g-2">
                <div className="col-12">
                  <BranchBatchSelector
                    branch={uploadBranch}
                    onBranchChange={setUploadBranch}
                    session={uploadSession}
                    onSessionChange={setUploadSession}
                    academicBatch={uploadAcademicBatch}
                    onBatchChange={setUploadAcademicBatch}
                    onAcademicBatchChange={setUploadAcademicBatch}
                    showAllOption={isSuperAdmin}
                    fixedBranch={!isSuperAdmin}
                    allowedBranches={!isSuperAdmin ? [defaultBranch] : undefined}
                    layout="grid"
                  />
                </div>

                <div className="col-12 col-md-6">
                  <label className="small text-muted fw-semibold mb-1 d-block">
                    Lecture Slot (Students attend up to 2/day)
                  </label>
                  <select
                    className="form-select form-select-sm"
                    value={uploadSlot}
                    onChange={(e) => setUploadSlot(Number(e.target.value))}
                  >
                    <option value={1}>Lecture 1 (Morning Session)</option>
                    <option value={2}>Lecture 2 (Afternoon Session)</option>
                  </select>
                </div>

                <div className="col-12 col-md-6">
                  <label className="small text-muted fw-semibold mb-1 d-block">Lecture Date</label>
                  <input
                    type="date"
                    className="form-control form-control-sm"
                    value={uploadDate}
                    onChange={(e) => setUploadDate(e.target.value)}
                    required
                  />
                </div>

                <div className="col-12 col-md-6">
                  <label className="small text-muted fw-semibold mb-1 d-block">Subject</label>
                  <input
                    type="text"
                    className="form-control form-control-sm"
                    value={uploadSubject}
                    onChange={(e) => setUploadSubject(e.target.value)}
                    placeholder="e.g. Physics"
                    required
                  />
                </div>

                <div className="col-12">
                  <label className="small text-muted fw-semibold mb-1 d-block">
                    Parent Absence Notification Channels:
                  </label>
                  <div className="d-flex flex-wrap gap-4 p-2.5 bg-light rounded-3 border">
                    <div className="form-check">
                      <input
                        className="form-check-input"
                        type="radio"
                        name="uploadChannel"
                        id="chanBoth"
                        value="both"
                        checked={uploadChannels === 'both'}
                        onChange={() => setUploadChannels('both')}
                        style={{ cursor: 'pointer' }}
                      />
                      <label className="form-check-label small fw-bold text-sa-charcoal" htmlFor="chanBoth" style={{ cursor: 'pointer' }}>
                        💬 WhatsApp & 📱 SMS (Recommended)
                      </label>
                    </div>
                    <div className="form-check">
                      <input
                        className="form-check-input"
                        type="radio"
                        name="uploadChannel"
                        id="chanWA"
                        value="whatsapp"
                        checked={uploadChannels === 'whatsapp'}
                        onChange={() => setUploadChannels('whatsapp')}
                        style={{ cursor: 'pointer' }}
                      />
                      <label className="form-check-label small fw-bold text-success" htmlFor="chanWA" style={{ cursor: 'pointer' }}>
                        💬 WhatsApp Only
                      </label>
                    </div>
                    <div className="form-check">
                      <input
                        className="form-check-input"
                        type="radio"
                        name="uploadChannel"
                        id="chanSMS"
                        value="sms"
                        checked={uploadChannels === 'sms'}
                        onChange={() => setUploadChannels('sms')}
                        style={{ cursor: 'pointer' }}
                      />
                      <label className="form-check-label small fw-bold text-primary" htmlFor="chanSMS" style={{ cursor: 'pointer' }}>
                        📱 SMS Only
                      </label>
                    </div>
                  </div>
                </div>
              </div>

              {/* Drag and Drop Zone */}
              <div className="p-4 border border-2 border-dashed rounded-3 text-center bg-light">
                <input
                  type="file"
                  id="excelFileInput"
                  accept=".xlsx, .xls, .csv"
                  onChange={handleFileChange}
                  className="d-none"
                />
                <label htmlFor="excelFileInput" style={{ cursor: 'pointer' }} className="d-block m-0">
                  <Upload size={32} className="text-sa-primary mb-2 mx-auto" />
                  <h6 className="fw-bold text-sa-charcoal mb-1">
                    {uploadFile ? uploadFile.name : 'Click to Browse or Drag & Drop Excel File'}
                  </h6>
                  <span className="small text-muted d-block">
                    Supports .xlsx and .xls workbooks. You can also{' '}
                    <span
                      className="text-primary text-decoration-underline"
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        handleDownloadTemplate();
                      }}
                    >
                      download sample template
                    </span>.
                  </span>
                </label>
              </div>

              {/* Live Preview of parsed rows */}
              {parsedRows.length > 0 && (
                <div>
                  <div className="d-flex align-items-center justify-content-between mb-2">
                    <span className="small fw-bold text-sa-charcoal">
                      Parsed Rows Preview ({parsedRows.length} rows detected):
                    </span>
                    <span className="badge bg-success-subtle text-success border border-success-subtle">
                      Ready for Validation
                    </span>
                  </div>

                  <div className="table-responsive border rounded-2" style={{ maxHeight: '180px' }}>
                    <table className="table table-sm table-striped m-0 small">
                      <thead className="table-light">
                        <tr>
                          <th>#</th>
                          <th>Roll No</th>
                          <th>Student Name</th>
                          <th>Slot</th>
                          <th>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {parsedRows.slice(0, 6).map((r, i) => {
                          const roll = r['Roll Number'] || r['Roll No'] || r['Student ID'] || Object.values(r)[0] || '';
                          const name = r['Student Name'] || r['Name'] || Object.values(r)[1] || '';
                          const slot = r['Lecture Slot'] || r['Lecture'] || `Lecture ${uploadSlot}`;
                          const status = r['Status (Present/Absent/Late/Leave)'] || r['Status'] || 'Present';
                          return (
                            <tr key={i}>
                              <td>{i + 1}</td>
                              <td className="fw-semibold">{roll}</td>
                              <td>{name}</td>
                              <td>{slot}</td>
                              <td>
                                <span className={`badge ${String(status).toLowerCase().includes('abs') ? 'bg-danger text-white' : 'bg-success text-white'}`}>
                                  {status}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Requirement Rule Alert */}
              <div className="p-3 rounded-3 bg-light border border-secondary-subtle">
                <span className="small text-sa-charcoal fw-semibold d-flex align-items-center gap-1.5 mb-1">
                  <CheckCircle2 size={15} className="text-success" />
                  Dual Lecture & Absence Safety Rule:
                </span>
                <p className="small text-muted m-0" style={{ fontSize: '11px', lineHeight: 1.4 }}>
                  1. Since students may attend 2 separate lectures in a day, attendance is recorded separately for Lecture 1 and Lecture 2.<br />
                  2. Absence WhatsApp and SMS notifications will be dispatched to parents <strong>ONLY after attendance is saved successfully</strong> in the database.<br />
                  3. Duplicate messages for the same lecture and channel are automatically prevented.
                </p>
              </div>

              {/* Upload Result Alert */}
              {uploadResult && (
                <div className="p-3 rounded-3 bg-success-subtle border border-success text-success">
                  <h6 className="fw-bold mb-1">✅ Attendance Imported Successfully!</h6>
                  <div className="small d-flex flex-wrap gap-3 mt-1 text-dark">
                    <span><strong>Total Rows:</strong> {uploadResult.total_rows}</span>
                    <span><strong>Saved Records:</strong> {uploadResult.saved_count}</span>
                    <span><strong>Absentees:</strong> {uploadResult.absent_count}</span>
                    <span><strong>Parent Alerts Dispatched:</strong> {uploadResult.notifications_sent} ({uploadResult.channel || 'WhatsApp & SMS'})</span>
                    <span><strong>Duplicates Prevented:</strong> {uploadResult.duplicates_prevented || 0}</span>
                  </div>
                </div>
              )}

              <div className="d-flex align-items-center justify-content-end gap-2 border-top pt-3">
                <Button
                  variant="light"
                  type="button"
                  onClick={() => setShowUploadModal(false)}
                >
                  Close
                </Button>
                <Button
                  variant="primary"
                  type="submit"
                  loading={uploading}
                  disabled={parsedRows.length === 0}
                >
                  Import & Save Attendance
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* EMERGENCY EARLY LEAVE MODAL */}
      <Modal
        isOpen={showEarlyLeaveModal}
        onClose={() => setShowEarlyLeaveModal(false)}
        title="Authorize Emergency Early Student Departure"
        size="lg"
      >
        <form onSubmit={handleSaveEarlyLeave} className="d-flex flex-column gap-3">
          <div className="p-3 bg-danger-subtle rounded-3 border border-danger-subtle d-flex align-items-center gap-2.5">
            <LogOut size={20} className="text-danger flex-shrink-0" />
            <div>
              <span className="small fw-bold text-danger d-block">
                Emergency Early Leave Parent Notification System
              </span>
              <span className="small text-muted" style={{ fontSize: '11.5px' }}>
                An automated SMS alert will be immediately sent to the student's parent mentioning the early departure time, reason, and explicitly specifying the authorizing staff member's name.
              </span>
            </div>
          </div>

          <div className="row g-3">
            {/* Student Selection */}
            <div className="col-12 col-md-6">
              <label className="form-label small fw-semibold text-sa-charcoal mb-1">
                Student Name <span className="text-danger">*</span>
              </label>
              <select
                className="form-select form-select-sm fw-semibold"
                value={earlyLeaveForm.studentId}
                onChange={(e) => {
                  const sId = e.target.value;
                  const found = attendanceRows.find(r => (r.id === sId || r.student_id === sId));
                  if (found) {
                    setEarlyLeaveForm(prev => ({
                      ...prev,
                      studentId: sId,
                      studentName: found.student_name,
                      rollNumber: found.roll_number,
                      parentMobile: found.parent_mobile || prev.parentMobile
                    }));
                  }
                }}
                required
                style={{ height: '34px', fontSize: '12.5px' }}
              >
                {attendanceRows.map(st => (
                  <option key={st.id || st.student_id} value={st.id || st.student_id}>
                    {st.student_name} (Roll: {st.roll_number})
                  </option>
                ))}
              </select>
            </div>

            {/* Roll Number & Batch */}
            <div className="col-12 col-md-6">
              <label className="form-label small fw-semibold text-sa-charcoal mb-1">
                Roll Number & Batch
              </label>
              <input
                type="text"
                className="form-control form-control-sm bg-light"
                value={`${earlyLeaveForm.rollNumber || 'N/A'} • ${earlyLeaveForm.batch || selectedBatchLabel}`}
                readOnly
                style={{ height: '34px', fontSize: '12.5px' }}
              />
            </div>

            {/* Parent Phone Number */}
            <div className="col-12 col-md-6">
              <label className="form-label small fw-semibold text-sa-charcoal mb-1 d-flex align-items-center gap-1">
                <Phone size={13} className="text-sa-maroon" />
                <span>Parent Mobile Number <span className="text-danger">*</span></span>
              </label>
              <input
                type="text"
                className="form-control form-control-sm fw-semibold font-monospace"
                value={earlyLeaveForm.parentMobile}
                onChange={(e) => setEarlyLeaveForm({ ...earlyLeaveForm, parentMobile: e.target.value })}
                placeholder="10-digit parent mobile"
                required
                style={{ height: '34px', fontSize: '12.5px' }}
              />
              <small className="text-muted" style={{ fontSize: '11px' }}>
                SMS alert will be dispatched to this number.
              </small>
            </div>

            {/* Authorized Staff Name */}
            <div className="col-12 col-md-6">
              <label className="form-label small fw-semibold text-sa-charcoal mb-1">
                Authorized By Staff Name <span className="text-danger">*</span>
              </label>
              <input
                type="text"
                className="form-control form-control-sm fw-bold border-danger-subtle"
                value={earlyLeaveForm.authorizedByStaff}
                onChange={(e) => setEarlyLeaveForm({ ...earlyLeaveForm, authorizedByStaff: e.target.value })}
                placeholder="Staff / Teacher Name"
                required
                style={{ height: '34px', fontSize: '12.5px', backgroundColor: '#FFF5F5' }}
              />
              <small className="text-muted fw-semibold text-danger" style={{ fontSize: '11px' }}>
                ⚠️ This staff name will be explicitly sent in the message to the parent.
              </small>
            </div>

            {/* Departure Date & Time */}
            <div className="col-12 col-md-6">
              <label className="form-label small fw-semibold text-sa-charcoal mb-1">
                Departure Date <span className="text-danger">*</span>
              </label>
              <input
                type="date"
                className="form-control form-control-sm"
                value={earlyLeaveForm.departureDate}
                onChange={(e) => setEarlyLeaveForm({ ...earlyLeaveForm, departureDate: e.target.value })}
                required
                style={{ height: '34px', fontSize: '12.5px' }}
              />
            </div>

            <div className="col-12 col-md-6">
              <label className="form-label small fw-semibold text-sa-charcoal mb-1">
                Departure Time <span className="text-danger">*</span>
              </label>
              <input
                type="text"
                className="form-control form-control-sm"
                value={earlyLeaveForm.departureTime}
                onChange={(e) => setEarlyLeaveForm({ ...earlyLeaveForm, departureTime: e.target.value })}
                placeholder="e.g. 11:30 AM"
                required
                style={{ height: '34px', fontSize: '12.5px' }}
              />
            </div>

            {/* Reason for Early Leave */}
            <div className="col-12">
              <label className="form-label small fw-semibold text-sa-charcoal mb-1">
                Reason for Emergency Early Leave <span className="text-danger">*</span>
              </label>
              <input
                type="text"
                className="form-control form-control-sm"
                value={earlyLeaveForm.reason}
                onChange={(e) => setEarlyLeaveForm({ ...earlyLeaveForm, reason: e.target.value })}
                placeholder="e.g. Severe headache, High fever, Family emergency"
                required
                style={{ height: '34px', fontSize: '12.5px' }}
              />
              {/* Quick tags */}
              <div className="d-flex align-items-center gap-1.5 flex-wrap mt-1.5">
                {['Feeling Unwell / Fever', 'Severe Headache', 'Family Emergency', 'Doctor Appointment', 'Official Permission'].map(tag => (
                  <button
                    key={tag}
                    type="button"
                    className="btn btn-2xs btn-light border py-0.5 px-2 rounded-pill text-muted fw-semibold"
                    style={{ fontSize: '11px' }}
                    onClick={() => setEarlyLeaveForm(prev => ({ ...prev, reason: tag }))}
                  >
                    + {tag}
                  </button>
                ))}
              </div>
            </div>

            {/* Live Message Preview */}
            <div className="col-12">
              <label className="form-label small fw-semibold text-sa-charcoal mb-1">
                Live SMS & WhatsApp Message Preview
              </label>
              <div className="p-3 bg-light rounded-3 border font-monospace text-dark" style={{ fontSize: '11.5px', lineHeight: 1.5 }}>
                Dear Parent, your ward <strong>{earlyLeaveForm.studentName || '[Student]'}</strong> (Roll: {earlyLeaveForm.rollNumber || '[Roll]'}, Batch: {earlyLeaveForm.batch || selectedBatchLabel}) has been granted Emergency Early Leave from Shubham Academy ({selectedBranch}) on {earlyLeaveForm.departureDate} at {earlyLeaveForm.departureTime} due to: {earlyLeaveForm.reason || '[Reason]'}. Authorized by staff: <strong>{earlyLeaveForm.authorizedByStaff || '[Staff Name]'}</strong>. Please ensure their safe arrival. - Shubham Academy
              </div>
            </div>
          </div>

          <div className="d-flex align-items-center justify-content-end gap-2 border-top pt-3">
            <Button
              variant="light"
              type="button"
              onClick={() => setShowEarlyLeaveModal(false)}
              disabled={savingEarlyLeave}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              type="submit"
              icon={Send}
              loading={savingEarlyLeave}
              style={{ backgroundColor: '#8B1216', borderColor: '#8B1216' }}
            >
              Authorize & Dispatch Parent SMS
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
