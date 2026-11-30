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
                  fontSize: '0.85rem',
                  color: '#8B1216',
                  fontWeight: 600
                }}
              >
                <span>✨</span>
                <span>"Better Teachers • Brighter Futures"</span>
              </div>
              <span
                className="badge rounded-pill d-inline-flex align-items-center gap-1.5 px-3 py-1.5"
                style={{
                  backgroundColor: '#FFFFFF',
                  color: '#8B1216',
                  border: '1px solid rgba(220, 38, 38, 0.25)',
                  fontSize: '0.85rem',
                  fontWeight: '600'
                }}
              >
                <Building2 size={14} />
                <span>{userBranch || 'All'} Campus</span>
              </span>

              <button
                type="button"
                onClick={() => navigate('/teacher/daily-activity', { state: { prefillBranch: 'Mangalwar Peth', prefillSession: 'Morning' } })}
                className="btn btn-sm fw-semibold d-inline-flex align-items-center gap-1.5 shadow-xs"
                style={{ fontSize: '0.82rem', padding: '5px 12px', borderRadius: '8px', backgroundColor: '#FFFBEB', border: '1px solid #FDE68A', color: '#92400E' }}
                title="Log teaching activity for Mangalwar Peth Morning Session"
              >
                <span>☀️ MP Morning Log</span>
              </button>

              <button
                type="button"
                onClick={() => navigate('/teacher/daily-activity', { state: { prefillBranch: 'Mangalwar Peth', prefillSession: 'Afternoon' } })}
                className="btn btn-sm fw-semibold d-inline-flex align-items-center gap-1.5 shadow-xs"
                style={{ fontSize: '0.82rem', padding: '5px 12px', borderRadius: '8px', backgroundColor: '#EFF6FF', border: '1px solid #BFDBFE', color: '#1E40AF' }}
                title="Log teaching activity for Mangalwar Peth Afternoon Session"
              >
                <span>🌅 MP Afternoon Log</span>
              </button>

              <button
                type="button"
                onClick={() => navigate('/teacher/daily-activity')}
                className="btn btn-sm btn-light border text-sa-charcoal fw-semibold d-inline-flex align-items-center gap-1.5 shadow-xs"
                style={{ fontSize: '0.82rem', padding: '5px 13px', borderRadius: '8px' }}
                title="Log topics taught, class batch, and teaching duration"
              >
                <BookOpen size={14} style={{ color: '#8B1216' }} />
                <span>Log Topic & Activity</span>
              </button>

              <button
                type="button"
                onClick={() => setShowHomeworkModal(true)}
                className="btn btn-sm fw-semibold d-inline-flex align-items-center gap-1.5 shadow-xs text-white border-0"
                style={{ fontSize: '0.82rem', padding: '5px 13px', borderRadius: '8px', backgroundColor: '#16A34A' }}
                title="Create & assign homework for students"
              >
                <FileText size={14} />
                <span>+ Create Homework</span>
              </button>

              <button
                type="button"
                onClick={() => setShowAnnounceClassModal(true)}
                className="btn btn-sm fw-semibold d-inline-flex align-items-center gap-1.5 shadow-xs text-white border-0"
                style={{ fontSize: '0.82rem', padding: '5px 13px', borderRadius: '8px', backgroundColor: '#8B1216' }}
                title="Announce a class & notify Admin"
              >
                <Bell size={14} />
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

      {/* 3. TODAY'S CLASS SCHEDULE (FULL WIDTH CARD - NO OVERLAP) */}
      <div
        className="teacher-grid-card d-flex flex-column"
        style={{ minHeight: '190px', padding: '16px 20px' }}
      >
        {/* Header */}
        <div className="d-flex align-items-center justify-content-between pb-2.5 mb-2 border-bottom flex-shrink-0" style={{ borderColor: 'rgba(220, 38, 38, 0.08)' }}>
          <div className="d-flex align-items-center gap-2 min-w-0 flex-shrink-0">
            <Calendar size={17} style={{ color: '#8B1216' }} className="flex-shrink-0" />
            <h3 className="teacher-card-heading">
              Today's Class Schedule
            </h3>
          </div>
          <button
            onClick={() => navigate('/teacher/classes')}
            className="btn btn-link p-0 text-decoration-none fw-semibold flex-shrink-0 ms-2"
            style={{ fontSize: '12px', whiteSpace: 'nowrap', color: '#8B1216' }}
          >
            View Full Schedule &rarr;
          </button>
        </div>

        {/* Schedule Content */}
        {scheduleRows.length === 0 ? (
          <div className="d-flex flex-column align-items-center justify-content-center text-center py-4 flex-grow-1">
            <div
              className="rounded-circle d-flex align-items-center justify-content-center mb-2"
              style={{ width: '42px', height: '42px', backgroundColor: '#FDF0F0', color: '#8B1216' }}
            >
              <Calendar size={20} />
            </div>
            <div className="fw-semibold text-sa-charcoal" style={{ fontSize: '13px' }}>
              No classes scheduled for today
            </div>
            <div className="text-sa-muted mt-0.5" style={{ fontSize: '11.5px' }}>
              Your timetable for today is clear. Relax or prepare upcoming lecture materials!
            </div>
          </div>
        ) : (
          <div className="table-responsive flex-grow-1">
            <table className="table table-borderless table-sm m-0 align-middle w-100" style={{ tableLayout: 'fixed', minWidth: '820px' }}>
              <thead>
                <tr className="text-muted border-bottom" style={{ fontSize: '11px', height: '28px' }}>
                  <th className="fw-semibold ps-2 pe-3 py-1 text-uppercase" style={{ width: '20%', minWidth: '165px', letterSpacing: '0.02em' }}>Time</th>
                  <th className="fw-semibold px-2 py-1 text-uppercase" style={{ width: '26%', letterSpacing: '0.02em' }}>Subject</th>
                  <th className="fw-semibold px-2 py-1 text-uppercase" style={{ width: '18%', letterSpacing: '0.02em' }}>Batch</th>
                  <th className="fw-semibold px-2 py-1 text-uppercase" style={{ width: '11%', letterSpacing: '0.02em' }}>Room</th>
                  <th className="fw-semibold px-2 py-1 text-uppercase" style={{ width: '11%', letterSpacing: '0.02em' }}>Status</th>
                  <th className="fw-semibold pe-2 ps-2 py-1 text-end text-uppercase" style={{ width: '14%', letterSpacing: '0.02em' }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {scheduleRows.map((row, idx) => (
                  <tr key={idx} className="border-bottom border-light" style={{ height: '38px' }}>
                    <td className="fw-semibold text-sa-charcoal ps-2 pe-3 py-1.5" style={{ fontSize: '12px', whiteSpace: 'nowrap' }}>
                      {row.time}
                    </td>
                    <td className="px-2 py-1.5" style={{ overflow: 'hidden' }}>
                      <div className="fw-semibold text-sa-charcoal text-truncate" title={row.subject} style={{ fontSize: '12.5px' }}>
                        {row.subject}
                      </div>
                    </td>
                    <td className="px-2 py-1.5" style={{ overflow: 'hidden' }}>
                      <div className="text-sa-muted text-truncate" title={row.classBatch} style={{ fontSize: '12px' }}>
                        {row.classBatch}
                      </div>
                    </td>
                    <td className="px-2 py-1.5">
                      <span className="badge bg-light text-muted border fw-normal text-truncate d-inline-block" style={{ fontSize: '10.5px', padding: '3px 8px', maxWidth: '100%' }}>
                        {row.room}
                      </span>
                    </td>
                    <td className="px-2 py-1.5">
                      {row.status === 'Completed' ? (
                        <span className="badge rounded-pill fw-medium" style={{ backgroundColor: '#EAF6EF', color: '#168554', fontSize: '10.5px', padding: '3px 8px' }}>
                          Completed
                        </span>
                      ) : row.status === 'Next Class' ? (
                        <span className="badge rounded-pill fw-medium" style={{ backgroundColor: '#FEF8EB', color: '#D97718', fontSize: '10.5px', padding: '3px 8px' }}>
                          Next Class
                        </span>
                      ) : (
                        <span className="badge rounded-pill fw-medium" style={{ backgroundColor: '#F1F5F9', color: '#475569', fontSize: '10.5px', padding: '3px 8px' }}>
                          Scheduled
                        </span>
                      )}
                    </td>
                    <td className="pe-2 ps-2 py-1.5 text-end">
                      {row.actionType === 'start' ? (
                        <button
                          onClick={() => navigate(row.path)}
                          className="btn btn-sm d-inline-flex align-items-center justify-content-center gap-1.5 text-white border-0 fw-semibold"
                          style={{
                            backgroundColor: '#8B1216',
                            fontSize: '11px',
                            padding: '4px 10px',
                            borderRadius: '6px',
                            whiteSpace: 'nowrap'
                          }}
                        >
                          <span>▶</span> Start Class
                        </button>
                      ) : row.actionType === 'exam' ? (
                        <button
                          onClick={() => navigate(row.path)}
                          className="btn btn-sm d-inline-flex align-items-center justify-content-center gap-1.5 text-white border-0 fw-semibold"
                          style={{
                            backgroundColor: '#0284C7',
                            fontSize: '11px',
                            padding: '4px 10px',
                            borderRadius: '6px',
                            whiteSpace: 'nowrap'
                          }}
                        >
                          <FileText size={11} /> View Exam
                        </button>
                      ) : (
                        <button
                          onClick={() => navigate(row.path)}
                          className="btn btn-sm btn-outline-secondary text-decoration-none fw-medium"
                          style={{ fontSize: '11px', padding: '3px 9px', borderRadius: '6px', whiteSpace: 'nowrap' }}
                        >
                          {row.actionText}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* 4. CLASS ATTENDANCE & QUICK ACTIONS (2 EQUAL COLUMNS - ZERO OVERLAP) */}
      <div className="teacher-two-col-grid">
        {/* Card 1: Class Attendance */}
        <div
          className="teacher-grid-card d-flex flex-column overflow-hidden"
          style={{ minHeight: '235px', padding: '16px 18px' }}
        >
          {/* Header */}
          <div className="d-flex align-items-center justify-content-between pb-2 mb-1.5 border-bottom flex-shrink-0" style={{ borderColor: 'rgba(220, 38, 38, 0.08)' }}>
            <div className="d-flex align-items-center gap-2 min-w-0 flex-shrink-0">
              <BarChart2 size={16} style={{ color: '#8B1216' }} className="flex-shrink-0" />
              <h3 className="teacher-card-heading">
                Class Attendance
              </h3>
            </div>
            <div
              className="d-inline-flex align-items-center gap-1.5 px-2 py-0.5 rounded border bg-light text-muted flex-shrink-0 ms-auto"
              style={{ fontSize: '11px', whiteSpace: 'nowrap' }}
            >
              <span>{attendancePeriod}</span>
              <ChevronDown size={11} />
            </div>
          </div>

          {/* Donut Chart with Center Text */}
          <div className="position-relative d-flex align-items-center justify-content-center flex-grow-1" style={{ minHeight: '115px', overflow: 'hidden' }}>
            <ResponsiveContainer width="100%" height={115}>
              <PieChart margin={{ top: 0, right: 0, bottom: 0, left: 0 }}>
                <Pie
                  data={attendanceChartData}
                  cx="50%"
                  cy="50%"
                  innerRadius={36}
                  outerRadius={50}
                  paddingAngle={totalAttendanceStudents > 0 ? 2 : 0}
                  dataKey="value"
                  strokeWidth={0}
                >
                  {attendanceChartData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.color} />
                  ))}
                </Pie>
              </PieChart>
            </ResponsiveContainer>
            <div className="position-absolute text-center" style={{ pointerEvents: 'none', top: '50%', left: '50%', transform: 'translate(-50%, -50%)' }}>
              <div className="fw-bold text-sa-charcoal brand-font" style={{ fontSize: '18px', lineHeight: 1 }}>
                {totalAttendanceStudents}
              </div>
              <div className="text-sa-muted" style={{ fontSize: '10px', lineHeight: 1, marginTop: '2px' }}>
                Students
              </div>
            </div>
          </div>

          {/* Legend Table below Chart */}
          <div className="d-flex align-items-center justify-content-around pt-2 border-top flex-shrink-0" style={{ fontSize: '11.5px', borderColor: 'rgba(220, 38, 38, 0.08)' }}>
            {attendanceDonutData.map((item, idx) => (
              <div key={idx} className="d-flex align-items-center gap-1.5">
                <span className="rounded-circle d-inline-block flex-shrink-0" style={{ width: '8px', height: '8px', backgroundColor: item.color }} />
                <span className="text-sa-charcoal fw-medium">{item.name}:</span>
                <span className="fw-bold text-sa-charcoal">{item.value}</span>
                <span className="text-muted">({item.percentage})</span>
              </div>
            ))}
          </div>
        </div>

        {/* Card 2: Quick Actions */}
        <div
          className="teacher-grid-card d-flex flex-column overflow-hidden"
          style={{ minHeight: '235px', padding: '16px 18px' }}
        >
          {/* Header */}
          <div className="d-flex align-items-center gap-2 pb-2 mb-2 border-bottom flex-shrink-0" style={{ borderColor: 'rgba(220, 38, 38, 0.08)' }}>
            <Zap size={16} style={{ color: '#8B1216' }} className="flex-shrink-0" />
            <h3 className="teacher-card-heading">
              Quick Actions
            </h3>
          </div>

          {/* Action Buttons */}
          <div className="d-flex flex-column justify-content-between flex-grow-1" style={{ gap: '8px' }}>
            {/* Action 1: Take Attendance */}
            <button
              onClick={() => navigate('/teacher/attendance')}
              className="btn teacher-action-card-btn w-100 text-start d-flex align-items-center justify-content-between border shadow-xs"
              style={{
                backgroundColor: '#FDF0F0',
                borderColor: 'rgba(220, 38, 38, 0.16)',
                height: '46px'
              }}
            >
              <div className="d-flex align-items-center gap-2.5 min-w-0">
                <div
                  className="rounded-3 d-flex align-items-center justify-content-center flex-shrink-0"
                  style={{ width: '32px', height: '32px', backgroundColor: 'rgba(139, 18, 22, 0.1)', color: '#8B1216' }}
                >
                  <Users size={16} />
                </div>
                <div className="min-w-0">
                  <span className="fw-bold d-block text-truncate" style={{ fontSize: '12.5px', color: '#8B1216', lineHeight: 1.2 }}>
                    Take Attendance
                  </span>
                  <span className="text-muted d-block text-truncate" style={{ fontSize: '10px', lineHeight: 1.1, marginTop: '1px' }}>
                    Mark student presence
                  </span>
                </div>
              </div>
              <ChevronRight size={15} style={{ color: '#8B1216' }} className="flex-shrink-0 ms-1" />
            </button>

            {/* Action 2: Enter Marks */}
            <button
              onClick={() => navigate('/teacher/marks')}
              className="btn teacher-action-card-btn w-100 text-start d-flex align-items-center justify-content-between border shadow-xs"
              style={{
                backgroundColor: '#FEF8EB',
                borderColor: 'rgba(245, 158, 11, 0.22)',
                height: '46px'
              }}
            >
              <div className="d-flex align-items-center gap-2.5 min-w-0">
                <div
                  className="rounded-3 d-flex align-items-center justify-content-center flex-shrink-0"
                  style={{ width: '32px', height: '32px', backgroundColor: 'rgba(217, 119, 24, 0.12)', color: '#D97718' }}
                >
                  <BarChart2 size={16} />
                </div>
                <div className="min-w-0">
                  <span className="fw-bold d-block text-truncate" style={{ fontSize: '12.5px', color: '#D97718', lineHeight: 1.2 }}>
                    Enter Marks
                  </span>
                  <span className="text-muted d-block text-truncate" style={{ fontSize: '10px', lineHeight: 1.1, marginTop: '1px' }}>
                    Exam & test grading
                  </span>
                </div>
              </div>
              <ChevronRight size={15} style={{ color: '#D97718' }} className="flex-shrink-0 ms-1" />
            </button>

            {/* Action 3: Upload Material */}
            <button
              onClick={() => navigate('/teacher/study-materials')}
              className="btn teacher-action-card-btn w-100 text-start d-flex align-items-center justify-content-between border shadow-xs"
              style={{
                backgroundColor: '#FDF0F0',
                borderColor: 'rgba(220, 38, 38, 0.16)',
                height: '46px'
              }}
            >
              <div className="d-flex align-items-center gap-2.5 min-w-0">
                <div
                  className="rounded-3 d-flex align-items-center justify-content-center flex-shrink-0"
                  style={{ width: '32px', height: '32px', backgroundColor: 'rgba(139, 18, 22, 0.1)', color: '#8B1216' }}
                >
                  <BookOpen size={16} />
                </div>
                <div className="min-w-0">
                  <span className="fw-bold d-block text-truncate" style={{ fontSize: '12.5px', color: '#8B1216', lineHeight: 1.2 }}>
                    Upload Material
                  </span>
                  <span className="text-muted d-block text-truncate" style={{ fontSize: '10px', lineHeight: 1.1, marginTop: '1px' }}>
                    Share notes & worksheets
                  </span>
                </div>
              </div>
              <ChevronRight size={15} style={{ color: '#8B1216' }} className="flex-shrink-0 ms-1" />
            </button>

            {/* Action 4: Books Stock & Handover */}
            <button
              onClick={() => navigate('/teacher/books-stock')}
              className="btn teacher-action-card-btn w-100 text-start d-flex align-items-center justify-content-between border shadow-xs"
              style={{
                backgroundColor: '#F0FDF4',
                borderColor: 'rgba(22, 101, 52, 0.16)',
                height: '46px'
              }}
            >
              <div className="d-flex align-items-center gap-2.5 min-w-0">
                <div
                  className="rounded-3 d-flex align-items-center justify-content-center flex-shrink-0"
                  style={{ width: '32px', height: '32px', backgroundColor: 'rgba(22, 101, 52, 0.1)', color: '#166534' }}
                >
                  <BookMarked size={16} />
                </div>
                <div className="min-w-0">
                  <span className="fw-bold d-block text-truncate" style={{ fontSize: '12.5px', color: '#166534', lineHeight: 1.2 }}>
                    Books Stock & Handover
                  </span>
                  <span className="text-muted d-block text-truncate" style={{ fontSize: '10px', lineHeight: 1.1, marginTop: '1px' }}>
                    Track inventory & handouts
                  </span>
                </div>
              </div>
              <ChevronRight size={15} style={{ color: '#166534' }} className="flex-shrink-0 ms-1" />
            </button>

            {/* Action 5: Add Working Faculty */}
            <button
              onClick={() => setShowAddFacultyModal(true)}
              className="btn teacher-action-card-btn w-100 text-start d-flex align-items-center justify-content-between border shadow-xs"
              style={{
                backgroundColor: '#FEF2F2',
                borderColor: 'rgba(220, 38, 38, 0.2)',
                height: '46px'
              }}
            >
              <div className="d-flex align-items-center gap-2.5 min-w-0">
                <div
                  className="rounded-3 d-flex align-items-center justify-content-center flex-shrink-0"
                  style={{ width: '32px', height: '32px', backgroundColor: 'rgba(139, 18, 22, 0.1)', color: '#8B1216' }}
                >
                  <UserPlus size={16} />
                </div>
                <div className="min-w-0">
                  <span className="fw-bold d-block text-truncate" style={{ fontSize: '12.5px', color: '#8B1216', lineHeight: 1.2 }}>
                    Add Working Faculty
                  </span>
                  <span className="text-muted d-block text-truncate" style={{ fontSize: '10px', lineHeight: 1.1, marginTop: '1px' }}>
                    Onboard new faculty teacher
                  </span>
                </div>
              </div>
              <ChevronRight size={15} style={{ color: '#8B1216' }} className="flex-shrink-0 ms-1" />
            </button>
          </div>
        </div>
      </div>

      {/* 5. WORKING FACULTY & TEACHING STAFF (WITH ADD FACULTY OPTION) */}
      <div
        className="teacher-grid-card d-flex flex-column p-3 p-sm-3.5"
        style={{ minHeight: '190px' }}
      >
        <div className="d-flex flex-column flex-sm-row align-items-start align-items-sm-center justify-content-between gap-2.5 pb-2.5 mb-2 border-bottom flex-shrink-0" style={{ borderColor: 'rgba(220, 38, 38, 0.08)' }}>
          <div className="d-flex align-items-center gap-2 flex-wrap min-w-0">
            <Users size={17} style={{ color: '#8B1216' }} className="flex-shrink-0" />
            <h3 className="teacher-card-heading m-0">
              Working Faculty & Teaching Staff
            </h3>
            <span
              className="badge rounded-pill fw-medium text-nowrap"
              style={{ backgroundColor: '#FDF0F0', color: '#8B1216', fontSize: '11px', border: '1px solid rgba(220, 38, 38, 0.15)' }}
            >
              {workingFaculty.length} Working Faculty
            </span>
          </div>
          <div className="d-flex align-items-center gap-2 flex-wrap w-100 w-sm-auto mt-1 mt-sm-0">
            <button
              type="button"
              onClick={() => setShowAddFacultyModal(true)}
              className="btn btn-sm d-inline-flex align-items-center justify-content-center gap-1.5 text-white border-0 fw-semibold shadow-xs transition-all flex-grow-1 flex-sm-grow-0"
              style={{
                backgroundColor: '#8B1216',
                fontSize: '11.5px',
                padding: '5px 12px',
                borderRadius: '8px',
                height: '30px'
              }}
            >
              <UserPlus size={13} />
              <span>+ Add Faculty</span>
            </button>
            <button
              onClick={() => navigate('/teacher/teachers')}
              className="btn btn-sm btn-outline-secondary d-inline-flex align-items-center justify-content-center text-decoration-none fw-semibold flex-grow-1 flex-sm-grow-0 px-2.5"
              style={{
                fontSize: '11.5px',
                whiteSpace: 'nowrap',
                color: '#8B1216',
                borderColor: 'rgba(139, 18, 22, 0.2)',
                borderRadius: '8px',
                height: '30px'
              }}
            >
              <span>Faculty Directory &rarr;</span>
            </button>
          </div>
        </div>

        {/* Faculty Cards */}
        {workingFaculty.length === 0 ? (
          <div className="d-flex flex-column align-items-center justify-content-center text-center py-4 flex-grow-1">
            <div
              className="rounded-circle d-flex align-items-center justify-content-center mb-2"
              style={{ width: '42px', height: '42px', backgroundColor: '#FDF0F0', color: '#8B1216' }}
            >
              <Users size={20} />
            </div>
            <div className="fw-semibold text-sa-charcoal" style={{ fontSize: '13px' }}>
              No working faculty records found
            </div>
            <div className="text-sa-muted mt-0.5 mb-2" style={{ fontSize: '11.5px' }}>
              Click below to onboard and assign teaching faculty
            </div>
            <button
              type="button"
              onClick={() => setShowAddFacultyModal(true)}
              className="btn btn-sm text-white fw-semibold px-3 py-1 rounded-2 shadow-xs"
              style={{ backgroundColor: '#8B1216', fontSize: '12px' }}
            >
              <UserPlus size={13} className="me-1" /> Add Working Faculty
            </button>
          </div>
        ) : (
          <div className="row g-2.5 pt-1">
            {workingFaculty.slice(0, 4).map((fac, idx) => {
              const initials = (fac.name || 'Faculty Member')
                .split(' ')
                .map(n => n[0])
                .slice(0, 2)
                .join('')
                .toUpperCase();
              return (
                <div key={fac.id || idx} className="col-12 col-sm-6 col-xl-3">
                  <div
                    className="p-3 rounded-3 border d-flex flex-column justify-content-between h-100 transition-all hover-schedule-row shadow-xs"
                    style={{
                      backgroundColor: 'rgba(255, 255, 255, 0.88)',
                      borderColor: 'rgba(220, 38, 38, 0.12)'
                    }}
                  >
                    <div className="d-flex align-items-start gap-2.5 min-w-0">
                      <div
                        className="rounded-circle d-flex align-items-center justify-content-center fw-bold flex-shrink-0 text-white shadow-xs"
                        style={{
                          width: '38px',
                          height: '38px',
                          fontSize: '12.5px',
                          background: 'linear-gradient(135deg, #8B1216 0%, #B91C1C 100%)'
                        }}
                      >
                        {initials}
                      </div>
                      <div className="min-w-0 flex-grow-1">
                        <div className="fw-bold text-sa-charcoal text-truncate" title={fac.name} style={{ fontSize: '13px', lineHeight: 1.25 }}>
                          {fac.name}
                        </div>
                        <span
                          className="badge rounded-pill fw-medium mt-1 d-inline-block text-truncate"
                          style={{
                            backgroundColor: '#FEF8EB',
                            color: '#D97718',
                            fontSize: '10.5px',
                            padding: '2px 8px',
                            maxWidth: '100%'
                          }}
                        >
                          {fac.subject || 'Faculty'}
                        </span>
                      </div>
                    </div>
                    <div className="d-flex align-items-center justify-content-between pt-2 mt-2.5 border-top" style={{ fontSize: '11px', borderColor: 'rgba(220, 38, 38, 0.08)' }}>
                      <span className="d-flex align-items-center gap-1.5 text-success fw-semibold">
                        <span className="rounded-circle d-inline-block" style={{ width: '6px', height: '6px', backgroundColor: '#16A34A', boxShadow: '0 0 0 2px rgba(22, 163, 74, 0.2)' }} />
                        {fac.status || 'Active'}
                      </span>
                      <span className="text-sa-muted text-truncate" style={{ maxWidth: '110px' }}>
                        {fac.phone || fac.email || 'Working'}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 6. UPCOMING EXAMINATIONS & PENDING TASKS (2 EQUAL COLUMNS - ZERO OVERLAP) */}
      <div className="teacher-two-col-grid">
        {/* Card 1: Upcoming Examinations */}
        <div
          className="teacher-grid-card d-flex flex-column overflow-hidden"
          style={{ minHeight: '210px', padding: '14px 18px' }}
        >
          <div className="d-flex align-items-center justify-content-between pb-2 mb-1.5 border-bottom flex-shrink-0" style={{ borderColor: 'rgba(220, 38, 38, 0.08)' }}>
            <div className="d-flex align-items-center gap-2 min-w-0 flex-shrink-0">
              <FileText size={16} style={{ color: '#8B1216' }} className="flex-shrink-0" />
              <h4 className="teacher-card-heading">
                Upcoming Examinations
              </h4>
            </div>
            <button
              onClick={() => navigate('/teacher/exams')}
              className="btn btn-link p-0 text-decoration-none fw-semibold flex-shrink-0 ms-2"
              style={{ fontSize: '11.5px', whiteSpace: 'nowrap', color: '#8B1216' }}
            >
              View All &rarr;
            </button>
          </div>

          <div className="d-flex flex-column justify-content-between flex-grow-1" style={{ fontSize: '11.5px' }}>
            <div className="d-flex justify-content-between text-muted border-bottom pb-1" style={{ fontSize: '10.5px' }}>
              <span style={{ width: '22%' }}>Date</span>
              <span style={{ width: '48%' }}>Subject / Exam</span>
              <span className="text-end" style={{ width: '30%' }}>Batch</span>
            </div>
            {upcomingExams.length === 0 ? (
              <div className="d-flex flex-column align-items-center justify-content-center text-center py-4 flex-grow-1 text-sa-muted" style={{ fontSize: '11.5px' }}>
                <span>No scheduled examinations</span>
              </div>
            ) : (
              <div className="d-flex flex-column justify-content-around flex-grow-1 py-1" style={{ gap: '6px' }}>
                {upcomingExams.map((exam, idx) => (
                  <div
                    key={idx}
                    onClick={() => navigate('/teacher/exams')}
                    className="d-flex justify-content-between align-items-center py-1 cursor-pointer rounded px-1"
                    style={{ transition: 'background-color 0.15s ease' }}
                    onMouseEnter={(e) => e.currentTarget.style.backgroundColor = 'rgba(220, 38, 38, 0.04)'}
                    onMouseLeave={(e) => e.currentTarget.style.backgroundColor = 'transparent'}
                    title={`${exam.title || exam.subject} - Click to view in Examinations`}
                  >
                    <span className="fw-bold text-truncate" style={{ fontSize: '11.5px', width: '22%', color: '#8B1216' }}>{exam.date}</span>
                    <span className="fw-semibold text-sa-charcoal text-truncate pe-2" style={{ fontSize: '12px', width: '48%' }}>{exam.subject}</span>
                    <span className="text-sa-muted text-end text-truncate" style={{ fontSize: '11.5px', width: '30%' }}>{exam.classBatch}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Card 2: Pending Tasks */}
        <div
          className="teacher-grid-card d-flex flex-column overflow-hidden"
          style={{ minHeight: '210px', padding: '14px 18px' }}
        >
          <div className="d-flex align-items-center justify-content-between pb-2 mb-1.5 border-bottom flex-shrink-0" style={{ borderColor: 'rgba(220, 38, 38, 0.08)' }}>
            <div className="d-flex align-items-center gap-2 min-w-0 flex-shrink-0">
              <CheckSquare size={16} style={{ color: '#8B1216' }} className="flex-shrink-0" />
              <h4 className="teacher-card-heading">
                Pending Tasks
              </h4>
            </div>
            <button
              onClick={() => navigate('/teacher/marks')}
              className="btn btn-link p-0 text-decoration-none fw-semibold flex-shrink-0 ms-2"
              style={{ fontSize: '11.5px', whiteSpace: 'nowrap', color: '#8B1216' }}
            >
              View All &rarr;
            </button>
          </div>

          <div className="d-flex flex-column justify-content-around flex-grow-1" style={{ gap: '8px' }}>
            {tasks.map((task) => (
              <div
                key={task.id}
                className="d-flex align-items-center gap-2.5 cursor-pointer p-1 rounded"
                style={{ transition: 'background-color 0.15s ease' }}
                onMouseEnter={(e) => e.currentTarget.style.backgroundColor = 'rgba(220, 38, 38, 0.03)'}
                onMouseLeave={(e) => e.currentTarget.style.backgroundColor = 'transparent'}
                onClick={() => toggleTask(task.id)}
              >
                <div className="flex-shrink-0">
                  {task.completed ? (
                    <CheckSquare size={15} className="text-success" />
                  ) : (
                    <Square size={15} className="text-muted" />
                  )}
                </div>
                <div className="flex-grow-1 min-w-0 pe-2">
                  <div
                    className={`fw-semibold text-truncate ${task.completed ? 'text-decoration-line-through text-muted' : 'text-sa-charcoal'}`}
                    style={{ fontSize: '12px', lineHeight: 1.25 }}
                  >
                    {task.title}
                  </div>
                  <div className="text-muted text-truncate" style={{ fontSize: '11px', lineHeight: 1.2, marginTop: '2px' }}>
                    {task.subtext}
                  </div>
                </div>
                <span
                  className="badge flex-shrink-0 fw-medium rounded-pill ms-auto"
                  style={{
                    fontSize: '10px',
                    padding: '3px 8px',
                    backgroundColor: task.priority === 'High' ? '#FDF0F0' : '#FEF8EB',
                    color: task.priority === 'High' ? '#8B1216' : '#D97718'
                  }}
                >
                  {task.priority}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* 6. RECENT ANNOUNCEMENTS & THIS MONTH'S HOURS (2 EQUAL COLUMNS - ZERO OVERLAP) */}
      <div className="teacher-two-col-grid">
        {/* Card 1: Recent Announcements */}
        <div
          className="teacher-grid-card d-flex flex-column overflow-hidden"
          style={{ minHeight: '210px', padding: '14px 18px' }}
        >
          <div className="d-flex align-items-center justify-content-between pb-2 mb-1.5 border-bottom flex-shrink-0" style={{ borderColor: 'rgba(220, 38, 38, 0.08)' }}>
            <div className="d-flex align-items-center gap-2 min-w-0 flex-shrink-0">
              <Megaphone size={16} style={{ color: '#8B1216' }} className="flex-shrink-0" />
              <h4 className="teacher-card-heading">
                Recent Announcements
              </h4>
            </div>
            <button
              onClick={() => navigate('/teacher/announcements')}
              className="btn btn-link p-0 text-decoration-none fw-semibold flex-shrink-0 ms-2"
              style={{ fontSize: '11.5px', whiteSpace: 'nowrap', color: '#8B1216' }}
            >
              View All &rarr;
            </button>
          </div>

          <div className="d-flex flex-column justify-content-around flex-grow-1" style={{ gap: '8px' }}>
            {recentAnnouncements.length === 0 ? (
              <div className="text-center py-4 text-sa-muted" style={{ fontSize: '11.5px' }}>
                No recent announcements
              </div>
            ) : (
              recentAnnouncements.map((item) => (
                <div key={item.id} className="d-flex align-items-start justify-content-between p-1 rounded" style={{ fontSize: '11.5px', gap: '8px' }}>
                  <div className="d-flex align-items-start gap-2 min-w-0">
                    <span className="rounded-circle flex-shrink-0 mt-1" style={{ width: '6px', height: '6px', backgroundColor: item.dotColor }} />
                    <span className="text-sa-charcoal fw-medium" style={{ fontSize: '12px', lineHeight: 1.35 }}>{item.title}</span>
                  </div>
                  <span className="text-muted flex-shrink-0 ps-2" style={{ fontSize: '11px', whiteSpace: 'nowrap' }}>{item.date}</span>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Card 2: This Month's Hours */}
        <div
          className="teacher-grid-card d-flex flex-column overflow-hidden"
          style={{ minHeight: '210px', padding: '14px 18px' }}
        >
          <div className="d-flex align-items-center justify-content-between pb-2 mb-1.5 border-bottom flex-shrink-0" style={{ borderColor: 'rgba(220, 38, 38, 0.08)' }}>
            <div className="d-flex align-items-center gap-2 min-w-0 flex-shrink-0">
              <Clock size={16} style={{ color: '#8B1216' }} className="flex-shrink-0" />
              <h4 className="teacher-card-heading">
                This Month's Hours
              </h4>
            </div>
            <button
              onClick={() => navigate('/teacher/working-time')}
              className="btn btn-link p-0 text-decoration-none fw-semibold flex-shrink-0 ms-2"
              style={{ fontSize: '11.5px', whiteSpace: 'nowrap', color: '#8B1216' }}
            >
              View Details &rarr;
            </button>
          </div>

          <div className="d-flex flex-column justify-content-between flex-grow-1 pt-1">
            {/* Progress Bar Section */}
            <div>
              <div className="d-flex align-items-baseline justify-content-between">
                <div>
                  <span className="brand-font fw-bold text-sa-charcoal" style={{ fontSize: '16px' }}>{totalWorkingHours}</span>
                  <span className="text-muted" style={{ fontSize: '11.5px' }}> / 160 hrs</span>
                </div>
                <span className="fw-bold" style={{ fontSize: '11.5px', color: '#168554' }}>
                  {Math.min(100, Math.round((parseFloat(totalWorkingHours) / 160) * 100))}%
                </span>
              </div>
              <div className="progress mt-1.5" style={{ height: '6px', backgroundColor: '#F1F5F9', borderRadius: '4px' }}>
                <div
                  className="progress-bar"
                  role="progressbar"
                  style={{
                    width: `${Math.min(100, Math.round((parseFloat(totalWorkingHours) / 160) * 100))}%`,
                    backgroundColor: '#8B1216',
                    borderRadius: '4px'
                  }}
                  aria-valuenow={Math.round((parseFloat(totalWorkingHours) / 160) * 100)}
                  aria-valuemin="0"
                  aria-valuemax="100"
                />
              </div>
            </div>

            {/* Estimated Pay Section */}
            <div
              className="rounded-3 d-flex align-items-center gap-2.5 mt-2"
              style={{
                backgroundColor: 'rgba(255, 255, 255, 0.85)',
                border: '1px solid rgba(220, 38, 38, 0.12)',
                padding: '8px 12px'
              }}
            >
              <div
                className="sa-stat-icon-wrapper sa-stat-icon-amber rounded-circle flex-shrink-0 d-flex align-items-center justify-content-center"
                style={{ width: '32px', height: '32px' }}
              >
                <Coins size={16} />
              </div>
              <div className="flex-grow-1 min-w-0">
                <div className="d-flex align-items-center justify-content-between">
                  <div className="text-sa-muted" style={{ fontSize: '10.5px', lineHeight: 1.2 }}>
                    Pending / Est. Pay
                  </div>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      navigate('/teacher/salary');
                    }}
                    className="btn btn-link p-0 text-decoration-none fw-semibold"
                    style={{ fontSize: '10.5px', lineHeight: 1.2, color: '#8B1216' }}
                  >
                    View Salary &rarr;
                  </button>
                </div>
                <div className="brand-font fw-bold text-sa-charcoal mt-0.5" style={{ fontSize: '15px', lineHeight: 1.2 }}>
                  ₹{salaryDetails.pending.toLocaleString()}
                </div>
                <div className="text-sa-muted" style={{ fontSize: '10px', lineHeight: 1.2 }}>
                  Status: {salaryDetails.status}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* QUICK ADD FACULTY MODAL */}
      {showAddFacultyModal && (
        <div
          className="position-fixed top-0 start-0 w-100 h-100 d-flex align-items-center justify-content-center"
          style={{
            backgroundColor: 'rgba(15, 23, 42, 0.65)',
            backdropFilter: 'blur(8px)',
            zIndex: 2000,
            padding: '16px'
          }}
          onClick={() => setShowAddFacultyModal(false)}
        >
          <div
            className="bg-white rounded-4 shadow-xl border w-100 p-4"
            style={{ maxWidth: '540px', maxHeight: '90vh', overflowY: 'auto' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="d-flex align-items-center justify-content-between pb-3 mb-3 border-bottom">
              <div className="d-flex align-items-center gap-2.5">
                <div
                  className="rounded-3 d-flex align-items-center justify-content-center"
                  style={{ width: '38px', height: '38px', backgroundColor: '#FDF0F0', color: '#8B1216' }}
                >
                  <UserPlus size={20} />
                </div>
                <div>
                  <h4 className="fw-bold text-sa-charcoal m-0" style={{ fontSize: '1.15rem' }}>
                    Onboard Working Faculty
                  </h4>
                  <span className="text-sa-muted small">
                    Add a new faculty teacher to the working roster
                  </span>
                </div>
              </div>
              <button
                type="button"
                className="btn-close"
                onClick={() => setShowAddFacultyModal(false)}
              />
            </div>

            <form onSubmit={handleQuickAddFaculty} className="d-flex flex-column gap-3">
              <div>
                <label className="form-label small fw-semibold text-sa-charcoal mb-1">
                  Faculty Full Name <span className="text-danger">*</span>
                </label>
                <input
                  type="text"
                  required
                  className="form-control"
                  placeholder="e.g. Dr. Priya Kulkarni"
                  value={newFacultyForm.name}
                  onChange={(e) => setNewFacultyForm({ ...newFacultyForm, name: e.target.value })}
                />
              </div>

              <div className="row g-2">
                <div className="col-12 col-md-6">
                  <label className="form-label small fw-semibold text-sa-charcoal mb-1">
                    Official Email <span className="text-danger">*</span>
                  </label>
                  <input
                    type="email"
                    required
                    className="form-control"
                    placeholder="faculty@shubham.edu"
                    value={newFacultyForm.email}
                    onChange={(e) => setNewFacultyForm({ ...newFacultyForm, email: e.target.value })}
                  />
                </div>
                <div className="col-12 col-md-6">
                  <label className="form-label small fw-semibold text-sa-charcoal mb-1">
                    Phone Number <span className="text-danger">*</span>
                  </label>
                  <input
                    type="tel"
                    required
                    className="form-control"
                    placeholder="+91 98220 XXXXX"
                    value={newFacultyForm.phone}
                    onChange={(e) => setNewFacultyForm({ ...newFacultyForm, phone: e.target.value })}
                  />
                </div>
              </div>

              <div className="row g-2">
                <div className="col-12 col-md-6">
                  <label className="form-label small fw-semibold text-sa-charcoal mb-1">
                    Subject Domain <span className="text-danger">*</span>
                  </label>
                  <select
                    className="form-select"
                    value={newFacultyForm.subject}
                    onChange={(e) => setNewFacultyForm({ ...newFacultyForm, subject: e.target.value })}
                  >
                    <option value="Physics">Physics</option>
                    <option value="Chemistry">Chemistry</option>
                    <option value="Mathematics">Mathematics</option>
                    <option value="Biology">Biology</option>
                    <option value="English">English</option>
                    <option value="Computer Science">Computer Science</option>
                  </select>
                </div>
                <div className="col-12 col-md-6">
                  <label className="form-label small fw-semibold text-sa-charcoal mb-1">
                    Monthly Base Salary (₹)
                  </label>
                  <input
                    type="number"
                    className="form-control"
                    placeholder="65000"
                    value={newFacultyForm.monthlySalary}
                    onChange={(e) => setNewFacultyForm({ ...newFacultyForm, monthlySalary: Number(e.target.value) })}
                  />
                </div>
              </div>

              <div>
                <label className="form-label small fw-semibold text-sa-charcoal mb-1">
                  Initial Account Password <span className="text-danger">*</span>
                </label>
                <input
                  type="password"
                  required
                  className="form-control"
                  placeholder="Min 6 characters"
                  value={newFacultyForm.password}
                  onChange={(e) => setNewFacultyForm({ ...newFacultyForm, password: e.target.value })}
                />
              </div>

              <div className="d-flex align-items-center justify-content-end gap-2 pt-2 border-top mt-2">
                <button
                  type="button"
                  className="btn btn-outline-secondary px-3 py-1.5"
                  onClick={() => setShowAddFacultyModal(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={addFacultyLoading}
                  className="btn text-white px-4 py-1.5 fw-semibold shadow-xs"
                  style={{ backgroundColor: '#8B1216' }}
                >
                  {addFacultyLoading ? 'Adding...' : 'Onboard Faculty'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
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
