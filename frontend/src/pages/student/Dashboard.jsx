import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import {
  Calendar,
  Clock,
  TrendingUp,
  Users,
  UserCheck,
  ReceiptIndianRupee,
  FileText,
  Coins,
  BarChart3,
  Zap,
  BookOpen,
  Award,
  ChevronRight,
  ChevronDown,
  Download,
  CreditCard,
  Bell,
  ArrowRight,
  Megaphone,
  Truck,
  CheckCircle2,
  AlertCircle,
  BookMarked,
  ShieldAlert,
  Sparkles,
  AlertTriangle,
  CalendarX,
  XCircle,
  X,
  User,
  MapPin
} from 'lucide-react';
import { ResponsiveContainer, PieChart, Pie, Cell, Tooltip } from 'recharts';
import { toast } from 'react-toastify';

// Service Integrations
import studentService from '../../services/studentService';
import attendanceService from '../../services/attendanceService';
import feeService from '../../services/feeService';
import examService from '../../services/examService';
import marksService from '../../services/marksService';
import noticeService from '../../services/noticeService';
import batchService from '../../services/batchService';
import inventoryService from '../../services/inventoryService';
import curriculumService from '../../services/curriculumService';
import LiveScheduleCard from '../../components/batches/LiveScheduleCard';
import notificationService, { isPermittedForStudent } from '../../services/notificationService';

export default function StudentDashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();

  // Data States
  const [student, setStudent] = useState(null);
  const [notices, setNotices] = useState([]);
  const [exams, setExams] = useState([]);
  const [results, setResults] = useState([]);
  const [fees, setFees] = useState([]);
  const [feeDetails, setFeeDetails] = useState({ total_fees: 0, amount_paid: 0, pending_fees: 0 });
  const [todaysClasses, setTodaysClasses] = useState([]);
  const [cancelledLectures, setCancelledLectures] = useState([]);
  const [dismissedCancellationIds, setDismissedCancellationIds] = useState([]);
  const [attendanceLogs, setAttendanceLogs] = useState([]);
  const [selectedMonth, setSelectedMonth] = useState('This Month');
  const [loading, setLoading] = useState(true);
  const [bookDeliveryData, setBookDeliveryData] = useState({
    theory: {
      Physics: { delivered: false, status: 'Not Delivered', date: null, handed_over_by: null },
      Chemistry: { delivered: false, status: 'Not Delivered', date: null, handed_over_by: null },
      Biology: { delivered: false, status: 'Not Delivered', date: null, handed_over_by: null },
      Maths: { delivered: false, status: 'Not Delivered', date: null, handed_over_by: null }
    },
    cet: {
      Physics: { delivered: false, status: 'Not Delivered', date: null, handed_over_by: null },
      Chemistry: { delivered: false, status: 'Not Delivered', date: null, handed_over_by: null },
      Biology: { delivered: false, status: 'Not Delivered', date: null, handed_over_by: null },
      Maths: { delivered: false, status: 'Not Delivered', date: null, handed_over_by: null }
    },
    summary: { total_books: 8, delivered_count: 0, pending_count: 0, not_delivered_count: 8 }
  });

  useEffect(() => {
    const loadDashboardData = async () => {
      setLoading(true);
      try {
        const studentId = user?.id || 'STU-001';

        const [
          studentData,
          noticesData,
          examsData,
          marksData,
          feesData,
          attendanceData,
          detailsData,
          batchesDataRes,
          deliveryDataRes,
          dailyActivitiesRes
        ] = await Promise.allSettled([
          studentService.getById(studentId),
          noticeService.getAll(),
          examService.getAll(),
          marksService.getStudentResults(studentId),
          feeService.getAll(),
          studentId ? attendanceService.getStudentAttendance(studentId).catch(() => attendanceService.getLogs()) : attendanceService.getLogs(),
          feeService.getFeeDetails(studentId),
          batchService.getBatches(),
          inventoryService.getStudentDeliveryStatus(studentId).catch(() => inventoryService.getMyDeliveryStatus().catch(() => null)),
          curriculumService.getDailyActivities().catch(() => [])
        ]);

        if (studentData.status === 'fulfilled' && studentData.value) {
          setStudent(studentData.value);
        }
        let activeNotices = [];
        if (noticesData.status === 'fulfilled' && Array.isArray(noticesData.value)) {
          const stu = studentData.status === 'fulfilled' ? studentData.value : null;
          const activeBranch = stu?.branch || user?.branch || (user?.email === 'priya@gmail.com' || user?.email === 'rucha@gmail.com' || (user?.email || '').includes('mangal') ? 'Mangalvar Peth' : 'Tarabai Park');
          const isMangalvar = activeBranch.toLowerCase().includes('mangal');
          const isTarabai = activeBranch.toLowerCase().includes('tarabai');
          const sBatch = (stu?.batch || stu?.academic_batch || user?.batch || '').toLowerCase();
          const sStd = (stu?.standard || (sBatch.includes('12') ? '12th' : '11th')).toLowerCase();
          const is12th = sStd.includes('12') || sBatch.includes('12');

          const filteredNotices = noticesData.value
            .filter(n => isPermittedForStudent(n, user))
            .filter(n => {
              const nAud = (Array.isArray(n.target_audiences) && n.target_audiences.length > 0
                ? n.target_audiences.join(' ')
                : (n.targetAudience || '')).toLowerCase();
              const nBranch = (n.branch || '').toLowerCase();
              const nBatch = (n.batch || '').toLowerCase();
              const nStd = (n.standard || '').toLowerCase();
              const nTargetBatches = (n.target_batches || []).map(b => String(b).toLowerCase());

              // 1. Exclude faculty-only notices
              if (nAud.includes('teacher') && !nAud.includes('student') && !nAud.includes('all')) {
                return false;
              }

              // 2. Branch filtering
              if (isMangalvar) {
                if (nAud.includes('tarabai') && !nAud.includes('mangal') && !nAud.includes('all branches')) return false;
                if (nBranch && !nBranch.includes('mangal') && !nBranch.includes('all') && !nBranch.includes('both')) return false;
              }
              if (isTarabai) {
                if ((nAud.includes('mangalvar') || nAud.includes('mangalwar')) && !nAud.includes('tarabai') && !nAud.includes('all branches')) return false;
                if (nBranch && !nBranch.includes('tarabai') && !nBranch.includes('all') && !nBranch.includes('both')) return false;
              }

              // 3. Standard / Batch filtering (only when student has standard/batch assigned)
              const hasAssignedStandard = sStd && sStd !== 'pending selection' && sStd !== 'null';
              if (hasAssignedStandard && (sBatch || user?.standard)) {
                if (is12th) {
                  if ((nAud.includes('11th') || nStd.includes('11')) && !nAud.includes('12') && !nAud.includes('all students') && !nAud.includes('all branches')) {
                    return false;
                  }
                } else {
                  if ((nAud.includes('12th') || nStd.includes('12')) && !nAud.includes('11') && !nAud.includes('all students') && !nAud.includes('all branches')) {
                    return false;
                  }
                }
              }

              // 4. Exact Stream filtering (check PCMB before PCM/PCB so PCM students do NOT see PCMB notices!)
              const extractStream = (txt) => {
                const s = String(txt || '').toLowerCase();
                if (s.includes('pcmb')) return 'pcmb';
                if (s.includes('pcb')) return 'pcb';
                if (s.includes('pcm')) return 'pcm';
                return '';
              };
              const stuStream = extractStream(sBatch);
              const noticeStream = extractStream(nBatch) || extractStream(nAud) || extractStream(n.title);
              if (stuStream && noticeStream && stuStream !== noticeStream && !nAud.includes('all batches')) {
                return false;
              }

              // 4b. Shift filtering (Morning vs Afternoon Batch on Mangalwar Peth)
              const sShift = String(stu?.session || user?.session || (sBatch.includes('afternoon') ? 'afternoon' : (sBatch.includes('morning') ? 'morning' : ''))).toLowerCase();
              const noticeTextForShift = `${nBatch} ${n.title || ''} ${nAud}`.toLowerCase();
              const noticeShift = noticeTextForShift.includes('afternoon') ? 'afternoon' : (noticeTextForShift.includes('morning') ? 'morning' : '');
              if (sShift && noticeShift && sShift !== noticeShift) {
                return false;
              }

              // 5. Explicit target_batches match check
              if (nTargetBatches.length > 0 && sBatch && sBatch !== 'pending selection') {
                const matched = nTargetBatches.some(tb => {
                  const tbStream = extractStream(tb);
                  if (tbStream && stuStream) return tbStream === stuStream;
                  return tb.includes(sBatch) || sBatch.includes(tb) || tb.includes('all');
                });
                if (!matched && !nAud.includes('all students') && !nAud.includes('all branches')) {
                  return false;
                }
              }

              return true;
            });

          activeNotices = filteredNotices;
          setNotices(filteredNotices);
        }
        if (examsData.status === 'fulfilled' && Array.isArray(examsData.value)) {
          const stu = studentData.status === 'fulfilled' ? studentData.value : null;
          const activeBranch = stu?.branch || user?.branch || (user?.email === 'priya@gmail.com' || user?.email === 'rucha@gmail.com' || (user?.email || '').includes('mangal') ? 'Mangalvar Peth' : 'Tarabai Park');
          const isMangalvar = activeBranch.toLowerCase().includes('mangal');
          const isTarabai = activeBranch.toLowerCase().includes('tarabai');
          const sBatch = (stu?.batch || stu?.academic_batch || user?.batch || '').toLowerCase();
          const sStream = sBatch.split(' ')[1] || (sBatch.includes('pcmb') ? 'pcmb' : sBatch.includes('pcm') ? 'pcm' : sBatch.includes('pcb') ? 'pcb' : '');

          const filteredExams = examsData.value.filter(e => {
            const combo = `${e.branch || ''} ${e.batch || ''} ${e.standard || ''} ${e.title || ''} ${e.exam_name || ''}`.toLowerCase();
            if (isMangalvar) {
              if (combo.includes('tarabai') || combo.includes(' tp ') || combo.endsWith(' tp') || combo.includes('-tp')) return false;
              if (e.branch && !e.branch.toLowerCase().includes('mangal')) return false;
            }
            if (isTarabai) {
              if (combo.includes('mangalvar') || combo.includes('mangalwar') || combo.includes(' mp ') || combo.endsWith(' mp') || combo.includes('-mp')) return false;
              if (e.branch && !e.branch.toLowerCase().includes('tarabai')) return false;
            }

            const subj = (e.subject || e.title || '').toLowerCase();
            let hasSubjectCheck = false;
            let subjectMatched = false;

            if (subj.includes('physics')) { hasSubjectCheck = true; if (sStream.includes('p')) subjectMatched = true; }
            if (subj.includes('chemistry')) { hasSubjectCheck = true; if (sStream.includes('c')) subjectMatched = true; }
            if (subj.includes('math')) { hasSubjectCheck = true; if (sStream.includes('m')) subjectMatched = true; }
            if (subj.includes('biology') || subj.includes('bio')) { hasSubjectCheck = true; if (sStream.includes('b')) subjectMatched = true; }

            if (hasSubjectCheck && sStream) return subjectMatched;
            return true;
          });
          setExams(filteredExams);
        }
        if (marksData.status === 'fulfilled' && Array.isArray(marksData.value)) {
          setResults(marksData.value);
        }
        const stu = studentData.status === 'fulfilled' ? studentData.value : null;

        if (feesData.status === 'fulfilled' && Array.isArray(feesData.value)) {
          const studentFees = feesData.value.filter(
            f => (stu?.id && String(f.studentId) === String(stu.id)) ||
              (user?.id && String(f.studentId) === String(user.id)) ||
              (stu?.rollNumber && f.rollNumber === stu.rollNumber) ||
              (stu?.student_id && f.rollNumber === stu.student_id) ||
              (user?.rollNumber && f.rollNumber === user.rollNumber)
          );
          setFees(studentFees);
        }
        if (attendanceData.status === 'fulfilled' && Array.isArray(attendanceData.value)) {
          setAttendanceLogs(attendanceData.value);
        }

        if (detailsData?.status === 'fulfilled' && detailsData.value) {
          setFeeDetails(detailsData.value);
        } else if (stu) {
          setFeeDetails({
            total_fees: stu.totalFees || stu.total_fees || 0,
            amount_paid: stu.paidFees || stu.paid_fees || 0,
            pending_fees: stu.remainingFees != null ? stu.remainingFees : (stu.remaining_fees || 0),
            original_fees: stu.originalFees || stu.original_fees || 0,
            discount_amount: stu.discountAmount || stu.discount_amount || 0,
            discount_status: stu.discountStatus || stu.discount_status || 'NONE',
            discount_reason: stu.discountReason || stu.discount_reason,
            discount_approved_by: stu.discountApprovedBy || stu.discount_approved_by
          });
        }
        if (batchesDataRes?.status === 'fulfilled' && Array.isArray(batchesDataRes.value)) {
          const stu = studentData.status === 'fulfilled' ? studentData.value : null;
          if (stu) {
            const activeBranch = stu?.branch || user?.branch || (user?.email === 'priya@gmail.com' || user?.email === 'rucha@gmail.com' || (user?.email || '').includes('mangal') ? 'Mangalvar Peth' : 'Tarabai Park');
            const isMangalvar = activeBranch.toLowerCase().includes('mangal');
            const isTarabai = activeBranch.toLowerCase().includes('tarabai');

            const isMatch = (b, stu) => {
              const bName = (b.name || '').toLowerCase();
              const bBranch = (b.branch || '').toLowerCase();

              // Strict campus isolation: never show Tarabai Park to Mangalvar Peth students
              if (isMangalvar) {
                if (bName.includes('tarabai') || bName.includes(' tp ') || bName.endsWith(' tp') || bName.includes('-tp')) return false;
                if (bBranch && !bBranch.includes('mangal')) return false;
              }
              if (isTarabai) {
                if (bName.includes('mangalvar') || bName.includes('mangalwar') || bName.includes(' mp ') || bName.endsWith(' mp') || bName.includes('-mp')) return false;
                if (bBranch && !bBranch.includes('tarabai')) return false;
              }

              const bStd = (b.standard || '').toLowerCase();
              const sBatch = (stu.batch || stu.academic_batch || '').toLowerCase();
              const sStd = (stu.standard || '').toLowerCase();
              const subj = (b.subject || '').toLowerCase();

              if (bName === sBatch && bName !== '') return true;

              const bStdPrefix = (bName.split(' ')[0] || bStd.split(' ')[0] || '').replace(/\s+/g, '').replace('th', '').replace('st', '').replace('nd', '').replace('rd', '');
              const sStdPrefix = (sBatch.split(' ')[0] || sStd.split(' ')[0] || '').replace(/\s+/g, '').replace('th', '').replace('st', '').replace('nd', '').replace('rd', '');
              const sStream = sBatch.split(' ')[1] || '';

              if (bStdPrefix === sStdPrefix && sStream) {
                let subjectMatched = false;
                let hasSubjectCheck = false;

                if (subj.includes('physics')) { hasSubjectCheck = true; if (sStream.includes('p')) subjectMatched = true; }
                if (subj.includes('chemistry')) { hasSubjectCheck = true; if (sStream.includes('c')) subjectMatched = true; }
                if (subj.includes('math')) { hasSubjectCheck = true; if (sStream.includes('m')) subjectMatched = true; }
                if (subj.includes('biology')) { hasSubjectCheck = true; if (sStream.includes('b')) subjectMatched = true; }

                if (hasSubjectCheck) return subjectMatched;

                if (sStream.includes('pcmb') && (bName.includes('pcm') || bName.includes('pcb'))) return true;
                if (bName.includes('pcmb') && (sStream.includes('pcm') || sStream.includes('pcb'))) return true;
              }

              if (bStd === sStd && bStd !== '' && !bName.includes('pcm') && !bName.includes('pcb')) return true;
              return false;
            };
            const matchedBatches = batchesDataRes.value.filter(b => isMatch(b, stu));
            setTodaysClasses(matchedBatches.map(b => ({
              id: b.id || Math.random().toString(),
              time: b.time || '10:00 AM',
              date: b.date || '',
              subject: b.subject,
              teacher: b.teacher_name,
              room: b.room || 'N/A',
              status: 'Scheduled',
              isOngoing: false
            })));
          }
        }
        if (deliveryDataRes?.status === 'fulfilled' && deliveryDataRes.value) {
          setBookDeliveryData(deliveryDataRes.value);
        }

        const currentBranch = (studentData.status === 'fulfilled' ? studentData.value?.branch : null) || user?.branch || 'Mangalvar Peth';
        const currentBatch = (studentData.status === 'fulfilled' ? (studentData.value?.batch || studentData.value?.academic_batch) : null) || user?.batch || '';
        const notifCancellations = notificationService.getCancelledLectures(currentBranch, currentBatch);

        // Also extract any cancellations from active notices
        const noticeCancellations = (activeNotices || [])
          .filter(n =>
            String(n.title || '').toLowerCase().includes('cancel') ||
            String(n.content || '').toLowerCase().includes('cancel')
          )
          .map(n => ({
            id: `NOTICE-CANCEL-${n.id}`,
            subject: n.title,
            details: n.content,
            branch: n.branch || currentBranch,
            batch: n.batch || currentBatch || 'All Batches',
            cancellationReason: n.content || 'Official Lecture Cancellation Notice',
            time: 'Today',
            date: n.publishedDate
          }));

        const mergedCancellations = [...notifCancellations];
        noticeCancellations.forEach(nc => {
          if (!mergedCancellations.some(c => c.id === nc.id || c.subject === nc.subject)) {
            mergedCancellations.push(nc);
          }
        });

        setCancelledLectures(mergedCancellations);
      } catch (err) {
        console.warn('Dashboard service loading fallback:', err);
      } finally {
        setLoading(false);
      }
    };

    loadDashboardData();

    const handleRealtimeUpdate = () => {
      loadDashboardData();
    };

    window.addEventListener('sa_lecture_cancelled', handleRealtimeUpdate);
    window.addEventListener('sa_notifications_updated', handleRealtimeUpdate);
    window.addEventListener('sa_timetable_updated', handleRealtimeUpdate);
    window.addEventListener('sa_daily_activities_updated', handleRealtimeUpdate);
    window.addEventListener('sa:schedules-updated', handleRealtimeUpdate);

    return () => {
      window.removeEventListener('sa_lecture_cancelled', handleRealtimeUpdate);
      window.removeEventListener('sa_notifications_updated', handleRealtimeUpdate);
      window.removeEventListener('sa_timetable_updated', handleRealtimeUpdate);
      window.removeEventListener('sa_daily_activities_updated', handleRealtimeUpdate);
      window.removeEventListener('sa:schedules-updated', handleRealtimeUpdate);
    };
  }, [user]);

  const handleDismissCancellation = (id) => {
    setDismissedCancellationIds(prev => [...prev, id]);
  };

  // Derived Dynamic Greeting & Student Name
  const currentHour = new Date().getHours();
  const greeting =
    currentHour < 12 ? 'Good Morning' : currentHour < 17 ? 'Good Afternoon' : 'Good Evening';
  const studentFullName = user?.full_name || user?.name || student?.name || 'Student';
  const studentFirstName = studentFullName.split(' ')[0] || 'Student';

  // Dynamic Date string matching reference format
  const formattedDate = new Date().toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  });

  // 1. Dynamic Metric Calculations from Services
  const totalDays = attendanceLogs.length;
  const presentDays = attendanceLogs.filter(l => (l.status || '').toLowerCase() === 'present').length;
  const absentDays = attendanceLogs.filter(l => (l.status || '').toLowerCase() === 'absent').length;
  const lateDays = attendanceLogs.filter(l => (l.status || '').toLowerCase() === 'late').length;

  const attendanceRate = totalDays > 0
    ? Number(((presentDays / totalDays) * 100).toFixed(1))
    : (Number(student?.attendancePercent || 0) > 0 ? Number(student.attendancePercent) : 0);

  const scheduledExams = exams.filter(e => e.status === 'Scheduled' || !e.status);
  const upcomingExamsCount = scheduledExams.length > 0 ? scheduledExams.length : 0;

  const nextExamDaysRemaining = (() => {
    if (scheduledExams.length > 0 && scheduledExams[0].date) {
      const examDate = new Date(scheduledExams[0].date);
      const today = new Date();
      const diffTime = examDate.getTime() - today.getTime();
      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
      return diffDays > 0 ? diffDays : 0;
    }
    return 0;
  })();

  const totalFeeAmount = feeDetails.total_fees || student?.totalFees || student?.total_fees || 0;
  const paidFeeAmount = feeDetails.amount_paid != null ? feeDetails.amount_paid : (student?.paidFees || student?.paid_fees || 0);
  const pendingFeeAmount = feeDetails.pending_fees != null ? feeDetails.pending_fees : (student?.remainingFees != null ? student.remainingFees : (student?.remaining_fees || 0));

  const overallScore = (() => {
    if (results.length > 0) {
      const totalScore = results.reduce((acc, r) => {
        const val = r.percentage != null
          ? Number(r.percentage)
          : (r.obtainedMarks && r.maxMarks ? (Number(r.obtainedMarks) / Number(r.maxMarks)) * 100 : 0);
        return acc + val;
      }, 0);
      return (totalScore / results.length).toFixed(1);
    }
    return '0.0';
  })();

  // 2. Donut Chart Breakdown (Attendance Overview — real DB counts only)
  const donutData = [
    { name: 'Present', value: presentDays, color: '#16a34a' },
    { name: 'Absent', value: absentDays, color: '#dc2626' },
    { name: 'Late', value: lateDays, color: '#f59e0b' }
  ];

  // 3. Upcoming Examinations List
  const upcomingExaminations = scheduledExams.slice(0, 5).map(e => {
    const examDate = new Date(e.exam_date || e.date);
    const diffDays = Math.ceil((examDate - new Date()) / (1000 * 60 * 60 * 24));
    return {
      date: examDate.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }),
      subject: e.subject || e.exam_name,
      class: e.standard || 'All',
      countdown: diffDays > 0 ? `${diffDays} Days` : diffDays === 0 ? 'Today' : 'Passed'
    };
  });



  return (
    <div className="d-flex flex-column gap-3 pb-3">
      {/* ========================================================================= */}
      {/* 1. TOP WELCOME SECTION WITH DYNAMIC GREETING                              */}
      {/* ========================================================================= */}
      <div
        className="bg-white rounded-4 border overflow-hidden shadow-xs"
        style={{
          borderRadius: '18px',
          boxShadow: '0 2px 14px rgba(0, 0, 0, 0.04)',
          borderColor: 'rgba(0, 0, 0, 0.08)'
        }}
      >
        <div className="row g-0 align-items-center">
          <div className="col-12 col-md-6 col-lg-6 p-4 ps-md-4 ps-xl-5 py-md-4">
            <h1
              className="fw-bold brand-font text-sa-charcoal m-0"
              style={{ fontSize: '1.85rem', letterSpacing: '-0.01em', lineHeight: 1.25 }}
            >
              {greeting}, {studentFirstName}!
            </h1>
            <p
              className="text-sa-charcoal text-opacity-75 m-0 mt-2"
              style={{ fontSize: '0.95rem', fontWeight: 400 }}
            >
              Keep learning—your progress looks great.
            </p>
          </div>
          <div className="col-12 col-md-6 col-lg-6 d-flex justify-content-end align-items-end pe-0 pe-md-2 pe-xl-3 overflow-hidden">
            <img
              src="/assets/superadminhero.png"
              alt="Shubham Academy Celebration"
              className="img-fluid"
              style={{
                maxHeight: '160px',
                width: 'auto',
                objectFit: 'contain',
                objectPosition: 'bottom right'
              }}
            />
          </div>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* 1.1 LECTURE CANCELLATION EMERGENCY ALERT BANNER                         */}
      {/* ========================================================================= */}
      {cancelledLectures.filter(c => !dismissedCancellationIds.includes(c.id)).length > 0 && (
        <div className="d-flex flex-column gap-2.5">
          {cancelledLectures.filter(c => !dismissedCancellationIds.includes(c.id)).map((item, idx) => (
            <div
              key={item.id || idx}
              className="rounded-4 p-3.5 p-md-4 border shadow-xs position-relative overflow-hidden"
              style={{
                background: 'linear-gradient(135deg, #FFF1F2 0%, #FFE4E6 100%)',
                borderColor: '#FDA4AF',
                borderLeft: '6px solid #DC2626'
              }}
            >
              <div className="d-flex flex-column flex-md-row align-items-md-center justify-content-between gap-3">
                <div className="d-flex align-items-start gap-3">
                  <div
                    className="rounded-circle d-flex align-items-center justify-content-center flex-shrink-0 mt-0.5"
                    style={{
                      width: '46px',
                      height: '46px',
                      backgroundColor: '#FEE2E2',
                      color: '#E11D48',
                      border: '1px solid #FECDD3',
                      boxShadow: '0 2px 8px rgba(225, 29, 72, 0.12)'
                    }}
                  >
                    <CalendarX size={24} />
                  </div>
                  <div>
                    <div className="d-flex align-items-center gap-2 mb-1 flex-wrap">
                      <h5 className="fw-bold m-0 text-danger brand-font" style={{ fontSize: '1.1rem', letterSpacing: '-0.01em' }}>
                        ⚠️ Lecture Cancelled: {item.subject || 'Class'}
                      </h5>
                      <span className="badge bg-danger text-white px-2.5 py-1 rounded-pill small fw-bold text-uppercase" style={{ fontSize: '0.68rem', letterSpacing: '0.04em' }}>
                        Cancelled Notice
                      </span>
                      {(item.time || item.timeSlot) && (
                        <span className="badge bg-white text-dark border px-2.5 py-1 rounded-pill small fw-semibold" style={{ fontSize: '0.72rem' }}>
                          🕒 {item.time || item.timeSlot}
                        </span>
                      )}
                    </div>
                    <p className="text-sa-charcoal small m-0 mb-1.5 fw-medium" style={{ maxWidth: '680px', lineHeight: 1.45, fontSize: '0.86rem' }}>
                      {item.details || `The scheduled ${item.subject} lecture for ${item.batch || 'your batch'} today has been officially cancelled.`}
                    </p>
                    <div className="d-flex align-items-center gap-3 text-muted small flex-wrap" style={{ fontSize: '0.78rem' }}>
                      <span className="text-danger fw-bold d-inline-flex align-items-center gap-1">
                        <AlertTriangle size={13} />
                        Reason: {item.cancellationReason || 'Faculty Emergency / Unavoidable Circumstances'}
                      </span>
                      {item.batch && (
                        <span className="text-secondary fw-medium">
                          • Batch: <strong>{item.batch}</strong>
                        </span>
                      )}
                      {item.branch && (
                        <span className="text-secondary fw-medium">
                          • Campus: <strong>{item.branch}</strong>
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="d-flex align-items-center gap-2 flex-shrink-0">
                  <button
                    type="button"
                    className="btn btn-sm btn-outline-danger d-inline-flex align-items-center gap-1.5 px-3 py-2 rounded-3 fw-semibold shadow-xs"
                    onClick={() => navigate('/student/classes')}
                    style={{ fontSize: '0.82rem' }}
                  >
                    <span>View Timetable</span>
                    <ArrowRight size={14} />
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-light border p-2 rounded-3 text-secondary"
                    onClick={() => handleDismissCancellation(item.id || idx)}
                    title="Dismiss alert"
                  >
                    <X size={15} />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ========================================================================= */}
      {/* 2. TOP 4 KPI CARDS (Attendance, Upcoming Exams, Pending Fees, Overall Score) */}
      {/* ========================================================================= */}

      <div className="row g-3 g-xl-4">
        {/* KPI 1: Attendance */}
        <div className="col-12 col-sm-6 col-xl-3">
          <div
            className="sa-kpi-glass-card theme-green p-3 p-xl-3.5 d-flex flex-column justify-content-between h-100"
            onClick={() => navigate('/student/attendance')}
          >
            <div className="d-flex align-items-start justify-content-between">
              <div className="sa-stat-icon-wrapper sa-stat-icon-green rounded-circle">
                <UserCheck size={22} />
              </div>
              <div className="sa-card-chevron-btn">
                <ChevronRight size={15} />
              </div>
            </div>
            <div className="mt-2.5">
              <span className="text-sa-muted fw-semibold d-block" style={{ fontSize: '0.80rem' }}>
                Attendance
              </span>
              <div className="fw-bold text-sa-charcoal brand-font" style={{ fontSize: '1.75rem', lineHeight: 1.15 }}>
                {attendanceRate}%
              </div>
              <span className="fw-semibold" style={{ fontSize: '0.76rem', color: totalDays > 0 ? (attendanceRate >= 75 ? '#168554' : '#DC2626') : '#64748B' }}>
                {totalDays > 0
                  ? `${presentDays} of ${totalDays} lectures present`
                  : 'No attendance recorded yet'}
              </span>
            </div>
          </div>
        </div>

        {/* KPI 2: Upcoming Exams */}
        <div className="col-12 col-sm-6 col-xl-3">
          <div
            className="sa-kpi-glass-card theme-red p-3 p-xl-3.5 d-flex flex-column justify-content-between h-100"
            onClick={() => navigate('/student/exams')}
          >
            <div className="d-flex align-items-start justify-content-between">
              <div className="sa-stat-icon-wrapper sa-stat-icon-red">
                <FileText size={22} />
              </div>
              <div className="sa-card-chevron-btn">
                <ChevronRight size={15} />
              </div>
            </div>
            <div className="mt-2.5">
              <span className="text-sa-muted fw-semibold d-block" style={{ fontSize: '0.80rem' }}>
                Upcoming Exams
              </span>
              <div className="fw-bold text-sa-charcoal brand-font" style={{ fontSize: '1.75rem', lineHeight: 1.15 }}>
                {upcomingExamsCount}
              </div>
              <span className="fw-semibold" style={{ fontSize: '0.76rem', color: '#8B1216' }}>
                🗓 Next in {nextExamDaysRemaining} days
              </span>
            </div>
          </div>
        </div>

        {/* KPI 3: Pending Fees */}
        <div className="col-12 col-sm-6 col-xl-3">
          <div
            className="sa-kpi-glass-card theme-amber p-3 p-xl-3.5 d-flex flex-column justify-content-between h-100"
            onClick={() => navigate('/student/fees')}
          >
            <div className="d-flex align-items-start justify-content-between">
              <div className="sa-stat-icon-wrapper sa-stat-icon-amber">
                <ReceiptIndianRupee size={22} />
              </div>
              <div className="sa-card-chevron-btn">
                <ChevronRight size={15} />
              </div>
            </div>
            <div className="mt-2.5">
              <div className="d-flex align-items-center justify-content-between">
                <span className="text-sa-muted fw-semibold d-block" style={{ fontSize: '0.80rem' }}>
                  Pending Fees
                </span>
                {totalFeeAmount > 0 && (
                  <span className="text-muted" style={{ fontSize: '0.70rem' }}>
                    Fee: ₹{Number(totalFeeAmount).toLocaleString('en-IN')}
                  </span>
                )}
              </div>
              <div className="fw-bold text-sa-charcoal brand-font" style={{ fontSize: '1.75rem', lineHeight: 1.15 }}>
                ₹{Number(pendingFeeAmount).toLocaleString('en-IN')}
              </div>
              <div className="d-flex flex-wrap align-items-center justify-content-between gap-1 mt-1">
                <span className="fw-semibold" style={{ fontSize: '0.76rem', color: Number(pendingFeeAmount) > 0 ? '#DC2626' : '#168554' }}>
                  {Number(pendingFeeAmount) > 0 ? '▲ Outstanding Due' : '✓ No pending fees'}
                </span>
                {((feeDetails.discount_status === 'APPROVED' || student?.discount_status === 'APPROVED') && Number(feeDetails.discount_amount || student?.discount_amount) > 0) ? (
                  <span className="badge bg-success-subtle text-success border border-success-subtle" style={{ fontSize: '0.67rem' }}>
                    -₹{Number(feeDetails.discount_amount || student?.discount_amount).toLocaleString()} Concession Approved
                  </span>
                ) : ((feeDetails.discount_status === 'PENDING' || student?.discount_status === 'PENDING') && Number(feeDetails.discount_amount || student?.discount_amount) > 0) ? (
                  <span className="badge bg-warning-subtle text-warning-emphasis border border-warning-subtle" style={{ fontSize: '0.67rem' }}>
                    ⏳ ₹{Number(feeDetails.discount_amount || student?.discount_amount).toLocaleString()} Concession Pending
                  </span>
                ) : null}
              </div>
            </div>
          </div>
        </div>

        {/* KPI 4: Overall Score */}
        <div className="col-12 col-sm-6 col-xl-3">
          <div
            className="sa-kpi-glass-card theme-blue p-3 p-xl-3.5 d-flex flex-column justify-content-between h-100"
            onClick={() => navigate('/student/results')}
          >
            <div className="d-flex align-items-start justify-content-between">
              <div className="sa-stat-icon-wrapper sa-stat-icon-blue">
                <Award size={22} />
              </div>
              <div className="sa-card-chevron-btn">
                <ChevronRight size={15} />
              </div>
            </div>
            <div className="mt-2.5">
              <span className="text-sa-muted fw-semibold d-block" style={{ fontSize: '0.80rem' }}>
                Overall Score
              </span>
              <div className="fw-bold text-sa-charcoal brand-font" style={{ fontSize: '1.75rem', lineHeight: 1.15 }}>
                {overallScore}%
              </div>
              <span className="fw-semibold" style={{ fontSize: '0.76rem', color: results.length > 0 ? '#168554' : '#64748B' }}>
                {results.length > 0
                  ? `Based on ${results.length} test result(s)`
                  : 'No test results yet'}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Live Batch Lecture Schedule (auto-reflects Admin updates & date overrides) */}
      <LiveScheduleCard
        mode="student"
        branch={student?.branch || user?.branch || ''}
        shift={student?.session || ''}
        batch={student?.batch || student?.academic_batch || user?.batch || ''}
        standard={student?.standard || user?.standard || ''}
      />

      {/* Batch Schedule Notifications & Recent Alerts (strictly filtered for this student's branch, shift & batch) */}
      <div className="sa-card p-3 p-md-4 bg-white border rounded-4 shadow-xs">
        <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3 pb-2 border-bottom">
          <div className="d-flex align-items-center gap-2">
            <Bell size={18} className="text-sa-primary" />
            <div>
              <h5 className="brand-font fw-bold text-sa-charcoal m-0 fs-6">
                Batch Schedule &amp; Recent Notifications
              </h5>
              <span className="small text-muted" style={{ fontSize: '11.5px' }}>
                Updates specific to your branch, shift &amp; batch
              </span>
            </div>
          </div>
          <span className="badge rounded-pill bg-danger-subtle text-danger border border-danger-subtle fw-semibold">
            {notices.length} Alert{notices.length === 1 ? '' : 's'}
          </span>
        </div>

        {notices.length === 0 ? (
          <div className="p-3 rounded-3 border bg-light-subtle text-center small text-muted">
            No batch schedule notifications or announcements for your batch yet.
          </div>
        ) : (
          <div className="d-flex flex-column gap-2.5">
            {notices.slice(0, 6).map((n, idx) => {
              const isSched = String(n.category || '').toLowerCase().includes('schedule') || String(n.title || '').toLowerCase().includes('schedule');
              const dateText = n.created_at || n.date || '';
              const fmtDate = dateText ? new Date(dateText).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
              return (
                <div
                  key={n.id || n._id || idx}
                  className="p-3 rounded-3 border"
                  style={{
                    backgroundColor: isSched ? '#FFF8F8' : '#F8FAFC',
                    borderColor: isSched ? '#FECACA' : '#E2E8F0',
                    borderLeft: `4px solid ${isSched ? '#8B1216' : '#3B82F6'}`
                  }}
                >
                  <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-1">
                    <div className="d-flex align-items-center gap-1.5 flex-wrap">
                      <span
                        className="badge rounded-pill px-2 py-0.5 fw-semibold"
                        style={{
                          fontSize: '10.5px',
                          backgroundColor: isSched ? '#FEE2E2' : '#DBEAFE',
                          color: isSched ? '#8B1216' : '#1D4ED8'
                        }}
                      >
                        {isSched ? 'Batch Schedule' : (n.category || 'Announcement')}
                      </span>
                      <span className="fw-bold text-sa-charcoal small">{n.title}</span>
                    </div>
                    {fmtDate && (
                      <span className="text-muted" style={{ fontSize: '11px' }}>{fmtDate}</span>
                    )}
                  </div>
                  <div className="small text-secondary" style={{ whiteSpace: 'pre-line', lineHeight: 1.45 }}>
                    {n.content || n.message || ''}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
