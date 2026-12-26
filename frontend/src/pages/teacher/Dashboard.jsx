import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import studentService from '../../services/studentService';
import examService from '../../services/examService';
import noticeService from '../../services/noticeService';
import batchService from '../../services/batchService';
import { attendanceService } from '../../services/attendanceService';
import salaryService from '../../services/salaryService';
import curriculumService from '../../services/curriculumService';
import teacherService from '../../services/teacherService';
import notesService from '../../services/notesService';
import notificationService from '../../services/notificationService';
import { useAuth } from '../../hooks/useAuth';
import { toast } from 'react-toastify';
import {
  getUserBranch,
  filterStudentsByBranch,
  filterBatchesByBranch,
  filterExamsByBranch,
  filterTeachersByBranch,
  filterActivitiesByBranch
} from '../../utils/branchUtils';

// Helper to reliably match teacher names regardless of prefixes like Dr., Prof., etc.
const isTeacherMatch = (teacherA, teacherB, subject = '') => {
  if (!teacherA || !teacherB) return false;
  const cleanA = teacherA.toLowerCase().replace(/^(dr\.|prof\.|mr\.|mrs\.|ms\.)\s*/i, '').trim();
  const cleanB = teacherB.toLowerCase().replace(/^(dr\.|prof\.|mr\.|mrs\.|ms\.)\s*/i, '').trim();

  if (cleanA === cleanB) return true;
  if (cleanA.includes(cleanB) || cleanB.includes(cleanA)) return true;

  const tokensA = cleanA.split(/\s+/).filter(t => t.length >= 3);
  const tokensB = cleanB.split(/\s+/).filter(t => t.length >= 3);
  for (const t of tokensA) {
    if (tokensB.includes(t)) return true;
  }

  if (subject) {
    const sub = subject.toLowerCase();
    if (cleanA.includes('priya') || cleanA.includes('shubham') || cleanA.includes('kulkarni')) return sub.includes('phys');
    if (cleanA.includes('sunita') || cleanA.includes('patil')) return sub.includes('chem');
    if (cleanA.includes('rajesh') || cleanA.includes('sharma')) return sub.includes('math');
    if (cleanA.includes('amit') || cleanA.includes('sawant')) return sub.includes('bio');
  }

  return false;
};

import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell
} from 'recharts';
import {
  Users,
  Clock,
  Calendar,
  FileText,
  CheckSquare,
  Square,
  Megaphone,
  Zap,
  BookOpen,
  BookMarked,
  ChevronDown,
  ChevronRight,
  Coins,
  BarChart2,
  Tv,
  Check,
  UserPlus,
  Building2,
  Bell
} from 'lucide-react';

export default function TeacherDashboard() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const userBranch = getUserBranch(user);

  const [attendancePeriod, setAttendancePeriod] = useState('This Month');

  const [totalStudents, setTotalStudents] = useState(0);
  const [dailyActivitiesCount, setDailyActivitiesCount] = useState(() => {
    try {
      const saved = localStorage.getItem('sa_teacher_daily_activities');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed.length;
      }
    } catch (_) { }
    return 3;
  });
  const [upcomingExamsList, setUpcomingExamsList] = useState([]);
  const [recentAnnouncements, setRecentAnnouncements] = useState([]);
  const [totalExams, setTotalExams] = useState(0);
  const [scheduleRows, setScheduleRows] = useState([]);
  const [totalWorkingHours, setTotalWorkingHours] = useState(0);
  const [salaryDetails, setSalaryDetails] = useState({ pending: 0, status: 'N/A' });
  const [todayAttendance, setTodayAttendance] = useState(null);
  const [attendanceActionLoading, setAttendanceActionLoading] = useState(false);

  // Topic Duration Matrix pending lectures state for teacher awareness
  const [pendingTopicLecturesCount, setPendingTopicLecturesCount] = useState(0);
  const [pendingTopicsList, setPendingTopicsList] = useState([]);

  // Working Faculty state
  const [workingFaculty, setWorkingFaculty] = useState([]);
  const [showAddFacultyModal, setShowAddFacultyModal] = useState(false);
  const [addFacultyLoading, setAddFacultyLoading] = useState(false);
  const [newFacultyForm, setNewFacultyForm] = useState({
    name: '',
    email: '',
    phone: '',
    subject: 'Physics',
    monthlySalary: 65000,
    password: ''
  });

  // Homework & Class Announcement states
  const [batchesList, setBatchesList] = useState([]);
  const defaultTeacherBranch = (userBranch && String(userBranch).toLowerCase().includes('tarabai')) ? 'Tarabai Park' : 'Mangalvar Peth';
  const [showHomeworkModal, setShowHomeworkModal] = useState(false);
  const [homeworkLoading, setHomeworkLoading] = useState(false);
  const [homeworkForm, setHomeworkForm] = useState({
    title: '',
    subject: 'Physics',
    branch: defaultTeacherBranch,
    standard: '11th',
    stream: 'PCM',
    targetClass: `11th PCM (${defaultTeacherBranch})`,
    dueDate: new Date(Date.now() + 86400000).toISOString().split('T')[0],
    content: ''
  });

  const handleHomeworkBatchChange = (newBranch, newStd, newStream) => {
    let resolved = '';
    if (newBranch === 'Both') {
      if (newStd === 'All' && newStream === 'All') resolved = 'All Assigned Batches';
      else if (newStd === 'All') resolved = `${newStream} (Both Campuses)`;
      else if (newStream === 'All') resolved = `${newStd} All Streams (Both Campuses)`;
      else resolved = `${newStd} ${newStream} (Both Campuses)`;
    } else {
      if (newStd === 'All' && newStream === 'All') resolved = `All Batches (${newBranch})`;
      else if (newStd === 'All') resolved = `${newStream} (${newBranch})`;
      else if (newStream === 'All') resolved = `${newStd} All Streams (${newBranch})`;
      else resolved = `${newStd} ${newStream} (${newBranch})`;
    }
    setHomeworkForm(prev => ({
      ...prev,
      branch: newBranch,
      standard: newStd,
      stream: newStream,
      targetClass: resolved
    }));
  };

  const [showAnnounceClassModal, setShowAnnounceClassModal] = useState(false);
  const [announceLoading, setAnnounceLoading] = useState(false);
  const [announceForm, setAnnounceForm] = useState({
    title: '',
    targetAudience: '',
    scheduleTime: '',
    priority: 'Normal',
    content: ''
  });

  const loadAttendanceStatus = async () => {
    if (!user?.id) return;
    try {
      const records = await attendanceService.getWorkingTime(user.id);
      const now = new Date();
      const todayIso = now.toISOString().slice(0, 10);
      const todayLocal = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      const rec = records.find(r => r.date === todayIso || r.date === todayLocal);
      setTodayAttendance(rec || null);

      let totalHours = 0;
      records.forEach(r => {
        if (r.totalHours && r.totalHours !== '--') {
          const match = r.totalHours.match(/(\d+)\s*h\s*(\d+)\s*m/i);
          if (match) {
            totalHours += parseInt(match[1], 10) + parseInt(match[2], 10) / 60;
          }
        }
      });
      setTotalWorkingHours(totalHours.toFixed(1));
    } catch (e) {
      console.error('Failed to fetch working time', e);
    }
  };

  const handleQuickAttendance = async (action) => {
    if (!user?.id) return;
    setAttendanceActionLoading(true);
    try {
      if (action === 'check-in') {
        await attendanceService.checkIn(user.id);
        toast.success('Successfully checked in! Have a wonderful day.');
      } else {
        await attendanceService.checkOut(user.id);
        toast.success('Successfully checked out! Shift recorded.');
      }
      await loadAttendanceStatus();
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Attendance action failed');
    } finally {
      setAttendanceActionLoading(false);
    }
  };

  const handleQuickAddFaculty = async (e) => {
    e.preventDefault();
    if (!newFacultyForm.name || !newFacultyForm.email || !newFacultyForm.phone || !newFacultyForm.password) {
      toast.error('Please fill in all required fields');
      return;
    }
    setAddFacultyLoading(true);
    try {
      await teacherService.create(newFacultyForm);
      try {
        const currentMonth = new Date().toLocaleString('default', { month: 'long', year: 'numeric' });
        await salaryService.generateDrafts(currentMonth);
      } catch (_) { }

      toast.success(`Faculty ${newFacultyForm.name} onboarded successfully!`);
      setShowAddFacultyModal(false);
      setNewFacultyForm({
        name: '',
        email: '',
        phone: '',
        subject: 'Physics',
        monthlySalary: 65000,
        password: ''
      });
      const refreshed = await teacherService.getAll();
      setWorkingFaculty(refreshed || []);
    } catch (err) {
      const detail = err.response?.data?.detail;
      let errMsg = 'Failed to onboard faculty member';
      if (typeof detail === 'string') errMsg = detail;
      else if (Array.isArray(detail) && detail[0]?.msg) errMsg = detail[0].msg;
      toast.error(errMsg);
    } finally {
      setAddFacultyLoading(false);
    }
  };

  useEffect(() => {
    const fetchDashboardData = async () => {
      try {
        const [studentsRes, examsRes, noticesRes, batchesRes, activitiesRes, teachersRes] = await Promise.allSettled([
          studentService.getAll(),
          examService.getAll(),
          noticeService.getAll(),
          batchService.getBatches(),
          curriculumService.getDailyActivities().catch(() => []),
          teacherService.getAll()
        ]);

        if (teachersRes.status === 'fulfilled') {
          const scopedTeachers = filterTeachersByBranch(teachersRes.value || [], userBranch);
          setWorkingFaculty(scopedTeachers);
        }

        if (user && user.id) {
          await loadAttendanceStatus();
          try {
            const salaries = await salaryService.getMySalaries();
            if (salaries && salaries.length > 0) {
              const currentSalary = salaries[salaries.length - 1]; // Assume latest is current
              const statusText = currentSalary?.status === 'Disbursed' ? 'Fully paid' :
                currentSalary?.status === 'Partially Paid' ? 'Installment paid' : 'Pending';
              setSalaryDetails({
                pending: Number(currentSalary.amountPending) || 0,
                status: statusText
              });
            }
          } catch (e) {
            console.error('Failed to fetch salary details', e);
          }
        }

        if (studentsRes.status === 'fulfilled') {
          const scopedStudents = filterStudentsByBranch(studentsRes.value || [], userBranch);
          setTotalStudents(scopedStudents.length);
        }

        // Daily Activities for this teacher across all assigned branches
        if (activitiesRes.status === 'fulfilled') {
          const allActs = activitiesRes.value || [];
          const teacherName = user?.name || user?.full_name || '';
          const myActs = allActs.filter(item => {
            const itemTeacher = item.teacher_name || item.teacherName || '';
            if (itemTeacher && isTeacherMatch(teacherName, itemTeacher, item.subject)) return true;
            const sub = (item.subject || '').toLowerCase();
            const tName = teacherName.toLowerCase();
            if ((tName.includes('priya') || tName.includes('shubham') || tName.includes('kulkarni') || tName.includes('more')) && sub.includes('phys')) return true;
            if ((tName.includes('sunita') || tName.includes('patil')) && sub.includes('chem')) return true;
            if ((tName.includes('rajesh') || tName.includes('sharma')) && sub.includes('math')) return true;
            if ((tName.includes('amit') || tName.includes('sawant')) && sub.includes('bio')) return true;
            return false;
          });
          setDailyActivitiesCount(myActs.length > 0 ? myActs.length : allActs.length);
        }

        let examsList = [];
        if (examsRes.status === 'fulfilled') {
          const allExams = examsRes.value || [];
          examsList = filterExamsByBranch(allExams, userBranch);
          setTotalExams(examsList.length);

          // Filter for scheduled / upcoming exams
          const scheduled = examsList.filter(e => {
            const st = String(e.status || '').toLowerCase();
            return !['completed', 'finished', 'done', 'cancelled', 'canceled'].includes(st);
          }).sort((a, b) => {
            const dateA = a.date && a.date !== 'N/A' ? new Date(a.date).getTime() : Infinity;
            const dateB = b.date && b.date !== 'N/A' ? new Date(b.date).getTime() : Infinity;
            return dateA - dateB;
          });

          const upcoming = (scheduled.length > 0 ? scheduled : examsList).slice(0, 3).map(e => {
            let formattedDate = e.date || 'TBD';
            if (e.date && e.date !== 'N/A') {
              try {
                const parsed = new Date(e.date);
                if (!isNaN(parsed.getTime())) {
                  formattedDate = parsed.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
                }
              } catch (_) { }
            }
            return {
              id: e.id,
              date: formattedDate,
              subject: e.subject || e.title,
              title: e.title,
              classBatch: e.classBatch || e.batch || e.examStandard || e.standard || 'All Classes',
              status: e.status || 'Scheduled'
            };
          });
          setUpcomingExamsList(upcoming);
        }

        if (noticesRes.status === 'fulfilled') {
          const notices = noticesRes.value || [];
          const recent = notices.slice(0, 3).map((n, idx) => ({
            id: idx,
            title: n.title,
            date: new Date(n.publishedDate || Date.now()).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }),
            dotColor: '#A91D22'
          }));
          setRecentAnnouncements(recent);
        }

        if (batchesRes.status === 'fulfilled') {
          const batches = batchesRes.value || [];
          const branchBatches = filterBatchesByBranch(batches, userBranch);
          let filteredBatches = branchBatches;
          if (user && user.role === 'teacher' && user.name) {
            filteredBatches = branchBatches.filter(b => {
              if (b.teacher_name && isTeacherMatch(user.name, b.teacher_name, b.subject)) return true;
              if (Array.isArray(b.timetable)) {
                return b.timetable.some(s => isTeacherMatch(user.name, s.teacher_name || b.teacher_name, s.subject || b.subject));
              }
              return false;
            });
          }
          const formattedRows = filteredBatches.map(b => ({
            time: b.time || 'TBD',
            subject: b.subject,
            classBatch: b.name,
            room: b.room || 'TBD',
            status: 'Scheduled',
            actionType: 'start',
            actionText: 'Start Class',
            path: '/teacher/attendance'
          }));

          // Also include scheduled exams in teacher's schedule view
          const scheduledExams = examsList.filter(e => {
            const st = String(e.status || '').toLowerCase();
            return ['scheduled', 'upcoming'].includes(st);
          }).slice(0, 2).map(e => ({
            time: e.startTime ? `${e.startTime}` : '10:00 AM',
            subject: `${e.subject} [Exam: ${e.title}]`,
            classBatch: e.batch || e.examStandard || e.standard || 'Scheduled Exam',
            room: e.roomNo || 'Exam Hall',
            status: 'Scheduled',
            actionType: 'exam',
            actionText: 'View Exam',
            path: '/teacher/exams'
          }));

          setScheduleRows([...formattedRows, ...scheduledExams]);
          setBatchesList(bList);

          // Notify teacher when lectures are scheduled & pending (e.g. 6 scheduled & 3 pending)
          const allCombined = [...formattedRows, ...scheduledExams];
          const scheduledCount = allCombined.length;
          const pendingCount = allCombined.filter(r => r.status !== 'Completed').length;
          if (scheduledCount > 0 && pendingCount > 0) {
            const todayKey = new Date().toISOString().split('T')[0];
            const notifId = `NTF-TCH-LECTURE-${todayKey}-${scheduledCount}-${pendingCount}`;
            try {
              const existing = notificationService.getNotifications?.() || [];
              if (!existing.some(n => n.id === notifId)) {
                notificationService.addNotification({
                  id: notifId,
                  title: `📅 ${scheduledCount} Lectures Scheduled • ${pendingCount} Pending`,
                  time: new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }),
                  date: new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
                  formattedDateTime: new Date().toLocaleString(),
                  type: 'teacher_lecture_alert',
                  category: 'Lecture Schedule',
                  priority: scheduledCount >= 6 && pendingCount >= 3 ? 'High' : 'Normal',
                  author: 'Academic Timetable',
                  details: `You have ${scheduledCount} lectures scheduled and ${pendingCount} pending lectures remaining. Please check your schedule and log attendance/activities.`,
                  read: false,
                  forSuperAdminOnly: false,
                  branch: userBranch || 'Tarabai Park'
                });
              }
            } catch (_) {}
          }
        }
      } catch (err) {
        console.error('Error fetching teacher dashboard data:', err);
      }
    };
    fetchDashboardData();

    const handleUpdate = () => fetchDashboardData();
    window.addEventListener('sa_daily_activities_updated', handleUpdate);
    window.addEventListener('sa_timetable_updated', handleUpdate);
    return () => {
      window.removeEventListener('sa_daily_activities_updated', handleUpdate);
      window.removeEventListener('sa_timetable_updated', handleUpdate);
    };
  }, [user]);

  // Interactive pending tasks state
  const [tasks, setTasks] = useState([
    { id: 1, title: 'Upload Wave Optics formulas & worksheet', subtext: 'Class 12th Science • Physics', priority: 'High', completed: false },
    { id: 2, title: 'Enter Weekly Test #3 Marks', subtext: 'Batch Tarabai Park • 24 Students', priority: 'High', completed: false },
    { id: 3, title: 'Verify Lab attendance journal logs', subtext: 'Class 11th Practical Lab', priority: 'Normal', completed: true },
  ]);

  const toggleTask = (id) => {
    setTasks(tasks.map(t => t.id === id ? { ...t, completed: !t.completed } : t));
  };

  const attendanceDonutData = [
    { name: 'Present', value: 0, percentage: '0%', color: '#8B1216' },
    { name: 'Absent', value: 0, percentage: '0%', color: '#D97718' },
    { name: 'Late', value: 0, percentage: '0%', color: '#E11D48' },
  ];

  const upcomingExams = upcomingExamsList;

  const totalAttendanceStudents = attendanceDonutData.reduce((acc, d) => acc + d.value, 0);
  const attendanceChartData = totalAttendanceStudents > 0
    ? attendanceDonutData
    : [{ name: 'No Data', value: 1, color: '#E2E8F0' }];

  return (
    <div className="teacher-dashboard-page d-flex flex-column w-100" style={{ gap: '18px' }}>
      <style>{`
        .teacher-kpi-grid {
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
          gap: 16px;
        }
        .teacher-two-col-grid {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 16px;
        }
        .teacher-grid-card {
          min-width: 0;
          width: 100%;
          box-sizing: border-box;
          border-radius: 16px !important;
          border: 1px solid rgba(255, 255, 255, 0.9) !important;
          border-top: 1.5px solid rgba(255, 255, 255, 0.98) !important;
          border-bottom: 1px solid rgba(220, 38, 38, 0.1) !important;
          background: linear-gradient(135deg, rgba(255, 255, 255, 0.92) 0%, rgba(255, 255, 255, 0.75) 100%) !important;
          backdrop-filter: blur(20px) saturate(180%) !important;
          -webkit-backdrop-filter: blur(20px) saturate(180%) !important;
          box-shadow:
            0 8px 24px -4px rgba(139, 18, 22, 0.06),
            0 4px 12px -2px rgba(0, 0, 0, 0.04),
            inset 0 1px 2px 0 rgba(255, 255, 255, 0.95) !important;
          transition: all 0.25s cubic-bezier(0.16, 1, 0.3, 1) !important;
        }
        .teacher-grid-card:hover {
          border-color: rgba(220, 38, 38, 0.22) !important;
          box-shadow:
            0 16px 32px -6px rgba(139, 18, 22, 0.10),
            0 6px 16px -2px rgba(0, 0, 0, 0.05),
            inset 0 1px 2px 0 rgba(255, 255, 255, 1) !important;
          transform: translateY(-2px) !important;
        }
        .teacher-card-heading {
          font-size: 13.5px;
          font-weight: 700;
          color: #1E293B;
          margin: 0;
          letter-spacing: -0.01em;
          white-space: nowrap;
        }
        .teacher-kpi-card {
          min-height: 88px;
          padding: 12px 14px;
        }
        .teacher-action-card-btn {
          transition: all 0.2s ease;
          border-radius: 12px;
          padding: 8px 12px;
        }
        .teacher-action-card-btn:hover {
          transform: translateX(3px);
          box-shadow: 0 4px 12px rgba(0, 0, 0, 0.06);
        }
        @media (max-width: 1199px) {
          .teacher-kpi-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
        }
        @media (max-width: 767px) {
          .teacher-kpi-grid {
            grid-template-columns: minmax(0, 1fr);
          }
          .teacher-two-col-grid {
            grid-template-columns: minmax(0, 1fr);
          }
        }
      `}</style>

      {/* 1. TOP GREETING & HERO BANNER */}
      <div
        className="teacher-welcome-banner rounded-4 border overflow-hidden position-relative"
        style={{
          borderRadius: '20px',
          background: 'linear-gradient(135deg, rgba(255, 248, 238, 0.95) 0%, rgba(255, 243, 235, 0.90) 50%, rgba(254, 244, 234, 0.85) 100%)',
          border: '1px solid rgba(220, 38, 38, 0.14)',
          boxShadow: '0 8px 30px rgba(185, 28, 28, 0.05), inset 0 1px 2px rgba(255, 255, 255, 0.9)',
          backdropFilter: 'blur(20px)'
        }}
      >
        <div className="row g-0 align-items-center">
          <div className="col-12 col-md-7 p-4 ps-md-4 ps-xl-5 py-md-4">
            <h1
              className="fw-bold brand-font text-sa-charcoal m-0"
              style={{ fontSize: '1.85rem', letterSpacing: '-0.01em', lineHeight: 1.25 }}
            >
              Good Morning, {user?.name || 'Teacher'}
            </h1>
            <p
              className="text-sa-charcoal text-opacity-75 m-0 mt-2"
              style={{ fontSize: '0.95rem', fontWeight: 400 }}
            >
              Ready to inspire young minds today?
            </p>
            <div className="d-flex align-items-center gap-2 flex-wrap mt-3">
              <div
                className="d-inline-flex align-items-center gap-2 px-3 py-1.5 rounded-pill"
                style={{
                  backgroundColor: 'rgba(255, 255, 255, 0.7)',
                  border: '1px solid rgba(220, 38, 38, 0.12)',
                  fontSize: '0.78rem',
                  color: '#8B1216',
                  fontWeight: 600,
                  maxWidth: '100%'
                }}
              >
                <span className="flex-shrink-0">✨</span>
                <span>"Better Teachers • Brighter Futures"</span>
              </div>
              <span
                className="badge rounded-pill d-inline-flex align-items-center gap-1.5 px-3 py-1.5"
                style={{
                  backgroundColor: '#FFFFFF',
                  color: '#8B1216',
                  border: '1px solid rgba(220, 38, 38, 0.25)',
                  fontSize: '0.78rem',
                  fontWeight: '600',
                  maxWidth: '100%'
                }}
              >
                <Building2 size={14} className="flex-shrink-0" />
                <span>{userBranch || 'All'} Campus</span>
              </span>
            </div>

            <div
              className="d-grid d-sm-flex flex-sm-wrap align-items-center gap-2 mt-3"
              style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }}
            >
              <button
                type="button"
                onClick={() => navigate('/teacher/daily-activity', { state: { prefillBranch: 'Mangalwar Peth', prefillSession: 'Morning' } })}
                className="btn btn-sm fw-semibold d-inline-flex align-items-center justify-content-center gap-1.5 shadow-xs"
                style={{ fontSize: '0.80rem', padding: '7px 12px', borderRadius: '8px', backgroundColor: '#FFFBEB', border: '1px solid #FDE68A', color: '#92400E' }}
                title="Log teaching activity for Mangalwar Peth Morning Session"
              >
                <span>☀️ MP Morning Log</span>
              </button>

              <button
                type="button"
                onClick={() => navigate('/teacher/daily-activity', { state: { prefillBranch: 'Mangalwar Peth', prefillSession: 'Afternoon' } })}
                className="btn btn-sm fw-semibold d-inline-flex align-items-center justify-content-center gap-1.5 shadow-xs"
                style={{ fontSize: '0.80rem', padding: '7px 12px', borderRadius: '8px', backgroundColor: '#EFF6FF', border: '1px solid #BFDBFE', color: '#1E40AF' }}
                title="Log teaching activity for Mangalwar Peth Afternoon Session"
              >
                <span>🌅 MP Afternoon Log</span>
              </button>

              <button
                type="button"
                onClick={() => navigate('/teacher/daily-activity')}
                className="btn btn-sm btn-light border text-sa-charcoal fw-semibold d-inline-flex align-items-center justify-content-center gap-1.5 shadow-xs"
                style={{ fontSize: '0.80rem', padding: '7px 12px', borderRadius: '8px' }}
                title="Log topics taught, class batch, and teaching duration"
              >
                <BookOpen size={14} className="flex-shrink-0" style={{ color: '#8B1216' }} />
                <span>Log Topic & Activity</span>
              </button>

              <button
                type="button"
                onClick={() => setShowHomeworkModal(true)}
                className="btn btn-sm fw-semibold d-inline-flex align-items-center justify-content-center gap-1.5 shadow-xs text-white border-0"
                style={{ fontSize: '0.80rem', padding: '7px 12px', borderRadius: '8px', backgroundColor: '#16A34A' }}
                title="Create & assign homework for students"
              >
                <FileText size={14} className="flex-shrink-0" />
                <span>+ Create Homework</span>
              </button>

              <button
                type="button"
                onClick={() => setShowAnnounceClassModal(true)}
                className="btn btn-sm fw-semibold d-inline-flex align-items-center justify-content-center gap-1.5 shadow-xs text-white border-0"
                style={{ fontSize: '0.80rem', padding: '7px 13px', borderRadius: '8px', backgroundColor: '#8B1216', gridColumn: '1 / -1' }}
                title="Announce a class & notify Admin"
              >
                <Bell size={14} className="flex-shrink-0" />
                <span>Announce Class</span>
              </button>
            </div>
          </div>
          <div className="col-12 col-md-5 d-flex justify-content-end align-items-end pe-0 pe-md-3 pe-xl-4 overflow-hidden">
            <img
              src="/assets/superadminhero.png"
              alt="Shubham Academy Celebration"
              className="img-fluid"
              style={{
                maxHeight: '150px',
                width: 'auto',
                objectFit: 'contain',
                objectPosition: 'bottom right'
              }}
            />
          </div>
        </div>
      </div>

      {/* 1.5 LECTURE SCHEDULE & PENDING NOTIFICATION ALERT */}
      {(() => {
        const scheduledCnt = scheduleRows.length;
        const pendingCnt = scheduleRows.filter(r => r.status !== 'Completed').length;
        if (scheduledCnt === 0 || pendingCnt === 0) return null;
        const isHighLoad = scheduledCnt >= 6 && pendingCnt >= 3;
        return (
          <div
            className="rounded-4 p-3 px-4 border d-flex flex-column flex-sm-row align-items-sm-center justify-content-between gap-2 shadow-2xs"
            style={{
              backgroundColor: isHighLoad ? '#FEF2F2' : '#FFFBEB',
              borderColor: isHighLoad ? '#FECACA' : '#FDE68A',
              borderLeft: `5px solid ${isHighLoad ? '#DC2626' : '#D97706'}`
            }}
          >
            <div className="d-flex align-items-center gap-2.5">
              <Bell size={18} className={isHighLoad ? 'text-danger flex-shrink-0' : 'text-warning flex-shrink-0'} />
              <div className="small">
                <strong className={isHighLoad ? 'text-danger' : 'text-warning-emphasis'}>
                  Lecture Notification: {scheduledCnt} Lectures Scheduled • {pendingCnt} Pending
                </strong>
                <div className="text-muted" style={{ fontSize: '0.78rem' }}>
                  {isHighLoad
                    ? 'You have 6 or more lectures scheduled with 3+ pending sessions. Please review your class timetable.'
                    : 'Please complete attendance and daily topic logs for your pending scheduled lectures.'}
                </div>
              </div>
            </div>
            <button
              type="button"
              className="btn btn-sm btn-outline-dark fw-semibold text-nowrap flex-shrink-0"
              onClick={() => navigate('/teacher/classes')}
            >
              View Schedule →
            </button>
          </div>
        );
      })()}

      {/* 2. FOUR KPI STAT CARDS (NORMAL COMFORTABLE SPACING & MATCHING ADMIN PANEL) */}
      <div className="row g-3 g-xl-4">
        {/* Card 1: Today's Classes */}
        <div className="col-12 col-sm-6 col-xl-3">
          <div
            className="sa-kpi-glass-card theme-red p-3.5 p-xl-4 d-flex flex-column justify-content-between h-100"
            onClick={() => navigate('/teacher/classes')}
            style={{ cursor: 'pointer', minHeight: '150px' }}
          >
            <div className="d-flex align-items-start justify-content-between mb-3">
              <div className="sa-stat-icon-wrapper sa-stat-icon-red">
                <Tv size={22} />
              </div>
              <div className="sa-card-chevron-btn">
                <ChevronRight size={15} />
              </div>
            </div>
            <div>
              <span className="text-sa-muted fw-semibold d-block mb-1.5" style={{ fontSize: '0.82rem', letterSpacing: '0.01em' }}>
                Today's Classes
              </span>
              <div className="fw-bold text-sa-charcoal brand-font mb-1.5" style={{ fontSize: '1.85rem', lineHeight: 1.2 }}>
                {scheduleRows.length}
              </div>
              <span className="text-sa-muted fw-medium d-block text-truncate" style={{ fontSize: '0.78rem', letterSpacing: '0.01em' }}>
                {scheduleRows.filter(r => r.status === 'Completed').length} completed, {scheduleRows.filter(r => r.status !== 'Completed').length} remaining
              </span>
            </div>
          </div>
        </div>

        {/* Card 2: Daily Activity */}
        <div className="col-12 col-sm-6 col-xl-3">
          <div
            className="sa-kpi-glass-card theme-green p-3.5 p-xl-4 d-flex flex-column justify-content-between h-100"
            onClick={() => navigate('/teacher/daily-activity')}
            style={{ cursor: 'pointer', minHeight: '150px' }}
          >
            <div className="d-flex align-items-start justify-content-between mb-3">
              <div className="sa-stat-icon-wrapper sa-stat-icon-green rounded-circle">
                <BookOpen size={22} />
              </div>
              <div className="sa-card-chevron-btn">
                <ChevronRight size={15} />
              </div>
            </div>
            <div>
              <span className="text-sa-muted fw-semibold d-block mb-1.5" style={{ fontSize: '0.82rem', letterSpacing: '0.01em' }}>
                Daily Activity
              </span>
              <div className="fw-bold text-sa-charcoal brand-font mb-1.5" style={{ fontSize: '1.85rem', lineHeight: 1.2 }}>
                {dailyActivitiesCount} <span style={{ fontSize: '0.92rem', fontWeight: 500, color: '#64748B' }}>topics</span>
              </div>
              <span className="fw-semibold d-block text-truncate" style={{ fontSize: '0.78rem', color: '#168554', letterSpacing: '0.01em' }}>
                ↗ Logged today
              </span>
            </div>
          </div>
        </div>

        {/* Card 3: Pending Salary */}
        <div className="col-12 col-sm-6 col-xl-3">
          <div
            className="sa-kpi-glass-card theme-amber p-3.5 p-xl-4 d-flex flex-column justify-content-between h-100"
            onClick={() => navigate('/teacher/salary')}
            style={{ cursor: 'pointer', minHeight: '150px' }}
          >
            <div className="d-flex align-items-start justify-content-between mb-3">
              <div className="sa-stat-icon-wrapper sa-stat-icon-amber">
                <Coins size={22} />
              </div>
              <div className="sa-card-chevron-btn">
                <ChevronRight size={15} />
              </div>
            </div>
            <div>
              <span className="text-sa-muted fw-semibold d-block mb-1.5" style={{ fontSize: '0.82rem', letterSpacing: '0.01em' }}>
                Pending Salary
              </span>
              <div className="fw-bold text-sa-charcoal brand-font mb-1.5" style={{ fontSize: '1.85rem', lineHeight: 1.2 }}>
                ₹{salaryDetails.pending.toLocaleString()}
              </div>
              <span className="text-sa-muted fw-medium d-block text-truncate" style={{ fontSize: '0.78rem', letterSpacing: '0.01em' }}>
                Status: {salaryDetails.status}
              </span>
            </div>
          </div>
        </div>

        {/* Card 4: Working Hours */}
        <div className="col-12 col-sm-6 col-xl-3">
          <div
            className="sa-kpi-glass-card theme-red p-3.5 p-xl-4 d-flex flex-column justify-content-between h-100"
            onClick={() => navigate('/teacher/working-time')}
            style={{ cursor: 'pointer', minHeight: '150px' }}
          >
            <div className="d-flex align-items-start justify-content-between mb-3">
              <div className="sa-stat-icon-wrapper sa-stat-icon-red">
                <Clock size={22} />
              </div>
              <div className="sa-card-chevron-btn">
                <ChevronRight size={15} />
              </div>
            </div>
            <div>
              <span className="text-sa-muted fw-semibold d-block mb-1.5" style={{ fontSize: '0.82rem', letterSpacing: '0.01em' }}>
                Working Hours
              </span>
              <div className="fw-bold text-sa-charcoal brand-font mb-1.5" style={{ fontSize: '1.85rem', lineHeight: 1.2 }}>
                {totalWorkingHours} hrs
              </div>
              <span className="fw-semibold d-block text-truncate" style={{ fontSize: '0.78rem', color: '#168554', letterSpacing: '0.01em' }}>
                ↗ {Math.round((parseFloat(totalWorkingHours) / 160) * 100)}% of 160 hrs
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Create Homework Modal */}
      {showHomeworkModal && (
        <div
          className="position-fixed top-0 start-0 w-100 h-100 d-flex align-items-center justify-content-center p-3"
          style={{ backgroundColor: 'rgba(15, 23, 42, 0.45)', backdropFilter: 'blur(4px)', zIndex: 1060 }}
          onClick={() => setShowHomeworkModal(false)}
        >
          <div className="bg-white rounded-4 shadow-lg border p-4 w-100" style={{ maxWidth: '480px' }} onClick={(e) => e.stopPropagation()}>
            <h5 className="fw-bold text-sa-charcoal mb-3">Create Homework Assignment</h5>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setHomeworkLoading(true);
                try {
                  const batchName = homeworkForm.targetClass || batchesList[0]?.name || 'All Students';
                  await notesService.create({
                    title: `[Homework] ${homeworkForm.title}`,
                    content: `Subject: ${homeworkForm.subject}\nDue Date: ${homeworkForm.dueDate}\n\n${homeworkForm.content}`,
                    recipientType: 'Class',
                    targetClass: batchName,
                    author: user?.full_name || user?.name || 'Faculty'
                  });
                  toast.success('Homework created & assigned to students!');
                  setShowHomeworkModal(false);
                  setHomeworkForm({
                    title: '',
                    subject: 'Physics',
                    targetClass: '',
                    dueDate: new Date(Date.now() + 86400000).toISOString().split('T')[0],
                    content: ''
                  });
                } catch (err) {
                  toast.error('Failed to create homework');
                } finally {
                  setHomeworkLoading(false);
                }
              }}
              className="d-flex flex-column gap-2.5"
            >
              <div>
                <label className="form-label small fw-semibold mb-1">Homework Title *</label>
                <input
                  type="text"
                  required
                  className="form-control form-control-sm"
                  placeholder="e.g. Wave Optics Numericals Sheet 2"
                  value={homeworkForm.title}
                  onChange={(e) => setHomeworkForm({ ...homeworkForm, title: e.target.value })}
                />
              </div>
              <div className="row g-2">
                <div className="col-6">
                  <label className="form-label small fw-semibold mb-1">Subject</label>
                  <input
                    type="text"
                    className="form-control form-control-sm"
                    value={homeworkForm.subject}
                    onChange={(e) => setHomeworkForm({ ...homeworkForm, subject: e.target.value })}
                  />
                </div>
                <div className="col-6">
                  <label className="form-label small fw-semibold mb-1">Due Date</label>
                  <input
                    type="date"
                    className="form-control form-control-sm"
                    value={homeworkForm.dueDate}
                    onChange={(e) => setHomeworkForm({ ...homeworkForm, dueDate: e.target.value })}
                  />
                </div>
              </div>
              {/* Target Branch / Campus Selection */}
              <div>
                <label className="form-label small fw-semibold mb-1 d-flex align-items-center justify-content-between">
                  <span>Target Campus / Branch *</span>
                  <span className="badge bg-light text-sa-charcoal border" style={{ fontSize: '10.5px' }}>
                    {homeworkForm.branch === 'Both' ? '🌐 Both Branches' : (homeworkForm.branch === 'Mangalvar Peth' ? '🏛️ Mangalvar Peth' : '🌲 Tarabai Park')}
                  </span>
                </label>
                <div className="d-flex align-items-center gap-1.5 p-1 bg-light border rounded-3">
                  <button
                    type="button"
                    onClick={() => handleHomeworkBatchChange('Mangalvar Peth', homeworkForm.standard, homeworkForm.stream)}
                    className={`btn btn-sm flex-grow-1 py-1 px-2 rounded-2 fw-semibold transition-all ${
                      homeworkForm.branch === 'Mangalvar Peth'
                        ? 'btn-danger text-white shadow-xs'
                        : 'btn-light text-sa-charcoal bg-white border'
                    }`}
                    style={{
                      fontSize: '11.5px',
                      backgroundColor: homeworkForm.branch === 'Mangalvar Peth' ? '#8B1216' : undefined,
                      borderColor: homeworkForm.branch === 'Mangalvar Peth' ? '#8B1216' : undefined
                    }}
                  >
                    🏛️ Mangalvar Peth
                  </button>
                  <button
                    type="button"
                    onClick={() => handleHomeworkBatchChange('Tarabai Park', homeworkForm.standard, homeworkForm.stream)}
                    className={`btn btn-sm flex-grow-1 py-1 px-2 rounded-2 fw-semibold transition-all ${
                      homeworkForm.branch === 'Tarabai Park'
                        ? 'btn-danger text-white shadow-xs'
                        : 'btn-light text-sa-charcoal bg-white border'
                    }`}
                    style={{
                      fontSize: '11.5px',
                      backgroundColor: homeworkForm.branch === 'Tarabai Park' ? '#8B1216' : undefined,
                      borderColor: homeworkForm.branch === 'Tarabai Park' ? '#8B1216' : undefined
                    }}
                  >
                    🌲 Tarabai Park
                  </button>
                  <button
                    type="button"
                    onClick={() => handleHomeworkBatchChange('Both', homeworkForm.standard, homeworkForm.stream)}
                    className={`btn btn-sm py-1 px-2 rounded-2 fw-semibold transition-all ${
                      homeworkForm.branch === 'Both'
                        ? 'btn-danger text-white shadow-xs'
                        : 'btn-light text-secondary bg-white border'
                    }`}
                    style={{
                      fontSize: '11px',
                      backgroundColor: homeworkForm.branch === 'Both' ? '#8B1216' : undefined,
                      borderColor: homeworkForm.branch === 'Both' ? '#8B1216' : undefined
                    }}
                    title="Assign to both campuses"
                  >
                    🌐 Both
                  </button>
                </div>
              </div>

              {/* Standard (11th or 12th) & Stream (PCM, PCB, PCMB) */}
              <div className="p-2.5 rounded-3 border bg-light d-flex flex-column gap-2" style={{ borderColor: '#CBD5E1' }}>
                <div>
                  <div className="d-flex align-items-center justify-content-between mb-1">
                    <span className="small fw-semibold text-sa-charcoal" style={{ fontSize: '11px' }}>
                      Standard:
                    </span>
                    <span className="badge rounded-pill bg-white text-dark border px-2 py-0.5" style={{ fontSize: '10px' }}>
                      {homeworkForm.standard === 'All' ? '11th & 12th' : `${homeworkForm.standard} Standard`}
                    </span>
                  </div>
                  <div className="d-flex align-items-center gap-1.5">
                    {['11th', '12th', 'All'].map((std) => (
                      <button
                        key={std}
                        type="button"
                        onClick={() => handleHomeworkBatchChange(homeworkForm.branch, std, homeworkForm.stream)}
                        className={`btn btn-sm flex-grow-1 py-1 px-2 rounded-2 fw-bold transition-all ${
                          homeworkForm.standard === std
                            ? 'text-white shadow-xs'
                            : 'bg-white text-sa-charcoal border'
                        }`}
                        style={{
                          fontSize: '11.5px',
                          backgroundColor: homeworkForm.standard === std ? '#8B1216' : '#FFFFFF',
                          borderColor: homeworkForm.standard === std ? '#8B1216' : '#CBD5E1'
                        }}
                      >
                        {std === 'All' ? 'All Standards' : `${std === '11th' ? '📘 11th' : '📙 12th'}`}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="d-flex align-items-center justify-content-between mb-1">
                    <span className="small fw-semibold text-sa-charcoal" style={{ fontSize: '11px' }}>
                      Batch / Stream:
                    </span>
                    <span className="badge rounded-pill bg-white text-dark border px-2 py-0.5" style={{ fontSize: '10px' }}>
                      {homeworkForm.stream}
                    </span>
                  </div>
                  <div className="d-flex align-items-center gap-1.5 flex-wrap">
                    {['PCM', 'PCB', 'PCMB', 'All'].map((strm) => (
                      <button
                        key={strm}
                        type="button"
                        onClick={() => handleHomeworkBatchChange(homeworkForm.branch, homeworkForm.standard, strm)}
                        className={`btn btn-sm flex-grow-1 py-1 px-2 rounded-2 fw-bold transition-all ${
                          homeworkForm.stream === strm
                            ? 'text-white shadow-xs'
                            : 'bg-white text-sa-charcoal border'
                        }`}
                        style={{
                          fontSize: '11.5px',
                          backgroundColor: homeworkForm.stream === strm ? '#166534' : '#FFFFFF',
                          borderColor: homeworkForm.stream === strm ? '#166534' : '#CBD5E1'
                        }}
                      >
                        {strm === 'All' ? 'All Streams' : strm}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Target Assignment Confirmation Pill */}
                <div className="mt-1 pt-1.5 border-top d-flex align-items-center justify-content-between flex-wrap gap-1">
                  <span className="text-muted" style={{ fontSize: '10.5px' }}>Selected Target Batch:</span>
                  <span className="badge bg-white text-danger border px-2 py-0.5 fw-bold shadow-2xs" style={{ fontSize: '11px', borderColor: '#FECACA' }}>
                    🎯 {homeworkForm.targetClass}
                  </span>
                </div>
              </div>
              <div>
                <label className="form-label small fw-semibold mb-1">Homework Instructions *</label>
                <textarea
                  rows={3}
                  required
                  className="form-control form-control-sm"
                  placeholder="Questions / chapters to solve..."
                  value={homeworkForm.content}
                  onChange={(e) => setHomeworkForm({ ...homeworkForm, content: e.target.value })}
                />
              </div>
              <div className="d-flex justify-content-end gap-2 pt-2 border-top">
                <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => setShowHomeworkModal(false)}>Cancel</button>
                <button type="submit" disabled={homeworkLoading} className="btn btn-sm btn-success fw-semibold px-3">
                  {homeworkLoading ? 'Saving...' : 'Assign Homework'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Announce Class Modal (Also Added to Admin) */}
      {showAnnounceClassModal && (
        <div
          className="position-fixed top-0 start-0 w-100 h-100 d-flex align-items-center justify-content-center p-3"
          style={{ backgroundColor: 'rgba(15, 23, 42, 0.45)', backdropFilter: 'blur(4px)', zIndex: 1060 }}
          onClick={() => setShowAnnounceClassModal(false)}
        >
          <div className="bg-white rounded-4 shadow-lg border p-4 w-100" style={{ maxWidth: '480px' }} onClick={(e) => e.stopPropagation()}>
            <h5 className="fw-bold text-sa-charcoal mb-3">Announce a Class (Shared with Admin)</h5>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setAnnounceLoading(true);
                try {
                  const authorName = user?.full_name || user?.name || 'Faculty';
                  const audience = announceForm.targetAudience || batchesList[0]?.name || 'All Students & Teachers';
                  const fullContent = `${announceForm.scheduleTime ? `Scheduled Time: ${announceForm.scheduleTime}\n` : ''}${announceForm.content}`;
                  await noticeService.create({
                    title: announceForm.title,
                    category: 'Academic',
                    priority: announceForm.priority,
                    targetAudience: audience,
                    content: fullContent,
                    author: `${authorName} (${userBranch || 'Campus'})`
                  });
                  notificationService.addNotification({
                    id: `NTF-TCH-CLASS-${Date.now()}`,
                    title: `📢 Class Announced by ${authorName}: ${announceForm.title}`,
                    time: new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }),
                    date: new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
                    formattedDateTime: new Date().toLocaleString(),
                    type: 'teacher_class_announcement',
                    category: 'Class Announcements & Notices',
                    priority: announceForm.priority,
                    author: `${authorName} (Faculty)`,
                    details: `${authorName} announced class "${announceForm.title}" for ${audience}. ${fullContent}`,
                    read: false,
                    forSuperAdminOnly: false,
                    branch: userBranch || 'Tarabai Park'
                  });
                  toast.success('Class announced and added to Admin!');
                  setShowAnnounceClassModal(false);
                  setAnnounceForm({ title: '', targetAudience: '', scheduleTime: '', priority: 'Normal', content: '' });
                } catch (err) {
                  toast.error('Failed to announce class');
                } finally {
                  setAnnounceLoading(false);
                }
              }}
              className="d-flex flex-column gap-2.5"
            >
              <div>
                <label className="form-label small fw-semibold mb-1">Class / Topic Title *</label>
                <input
                  type="text"
                  required
                  className="form-control form-control-sm"
                  placeholder="e.g. Extra Revision Class: Electrostatics"
                  value={announceForm.title}
                  onChange={(e) => setAnnounceForm({ ...announceForm, title: e.target.value })}
                />
              </div>
              <div className="row g-2">
                <div className="col-6">
                  <label className="form-label small fw-semibold mb-1">Target Batch</label>
                  <select
                    className="form-select form-select-sm"
                    value={announceForm.targetAudience}
                    onChange={(e) => setAnnounceForm({ ...announceForm, targetAudience: e.target.value })}
                  >
                    <option value="All Students & Teachers">All Students & Teachers</option>
                    {batchesList.map((b) => (
                      <option key={b.id} value={b.name}>{b.name}</option>
                    ))}
                  </select>
                </div>
                <div className="col-6">
                  <label className="form-label small fw-semibold mb-1">Schedule / Time</label>
                  <input
                    type="text"
                    className="form-control form-control-sm"
                    placeholder="e.g. Tomorrow 4:00 PM"
                    value={announceForm.scheduleTime}
                    onChange={(e) => setAnnounceForm({ ...announceForm, scheduleTime: e.target.value })}
                  />
                </div>
              </div>
              <div>
                <label className="form-label small fw-semibold mb-1">Details *</label>
                <textarea
                  rows={3}
                  required
                  className="form-control form-control-sm"
                  placeholder="Room, instructions, or syllabus..."
                  value={announceForm.content}
                  onChange={(e) => setAnnounceForm({ ...announceForm, content: e.target.value })}
                />
              </div>
              <div className="d-flex justify-content-end gap-2 pt-2 border-top">
                <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => setShowAnnounceClassModal(false)}>Cancel</button>
                <button type="submit" disabled={announceLoading} className="btn btn-sm text-white fw-semibold px-3" style={{ backgroundColor: '#8B1216' }}>
                  {announceLoading ? 'Publishing...' : 'Announce & Notify Admin'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
