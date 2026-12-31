import React, { useState, useEffect } from 'react';
import { NavLink, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import { useConfirm } from '../../context/ConfirmContext';
import { useAccountsAuth } from '../../context/AccountsAuthContext';
import studentService from '../../services/studentService';
import feeService from '../../services/feeService';
import { getUserBranch } from '../../utils/branchUtils';
import {
  LayoutDashboard,
  Building2,
  Users,
  FileBarChart,
  ShieldAlert,
  Shield,
  Settings,
  UserCheck,
  GraduationCap,
  CalendarCheck,
  CreditCard,
  BookOpen,
  ClipboardList,
  BookMarked,
  Truck,
  Bell,
  LogOut,
  ChevronRight,
  ChevronDown,
  UserCheck2,
  Award,
  BookCheck,
  Home,
  FileText,
  BarChart3,
  Cloud,
  Megaphone,
  User,
  IndianRupee,
  Package,
  PhoneCall,
  Clock,
  Calendar,
  Crown,
  LifeBuoy,
  StickyNote,
  BadgePercent,
  ShieldCheck,
  Lock,
  Unlock,
  AlertCircle,
  X
} from 'lucide-react';

// Custom Teacher Icon with bust and pen matching reference screenshot for Super Admin
const TeacherPenIcon = ({ size = 21, className = '' }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    style={{ minWidth: size, minHeight: size }}
  >
    <path d="M17 21a7 7 0 0 0-14 0" />
    <circle cx="10" cy="8" r="4.5" />
    <path d="M21.5 15.5l-3 3a1.2 1.2 0 0 1-.8.4l-2.2.6.6-2.2c.1-.3.2-.6.4-.8l3-3a1.4 1.4 0 0 1 2 2z" />
  </svg>
);

// Academy Admin Icons matching user reference screenshot
const OverviewHomeIcon = ({ size = 21, className = '' }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="currentColor"
    className={className}
    style={{ minWidth: size, minHeight: size }}
  >
    <path d="M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8z" />
  </svg>
);

const AdmissionsIcon = ({ size = 21, className = '' }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="currentColor"
    className={className}
    style={{ minWidth: size, minHeight: size }}
  >
    <path d="M14 8c0-2.21-1.79-4-4-4S6 5.79 6 8s1.79 4 4 4 4-1.79 4-4zm-4 6c-3.31 0-6 1.79-6 4v2h12v-2c0-2.21-2.69-4-6-4zm9-3v-2h-2v2h-2v2h2v2h2v-2h2v-2h-2z" />
  </svg>
);

const StudentsIcon = ({ size = 21, className = '' }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="currentColor"
    className={className}
    style={{ minWidth: size, minHeight: size }}
  >
    <path d="M16 11c1.66 0 2.99-1.34 2.99-3S17.66 5 16 5c-1.66 0-3 1.34-3 3s1.34 3 3 3zm-8 0c1.66 0 2.99-1.34 2.99-3S9.66 5 8 5C6.34 5 5 6.34 5 8s1.34 3 3 3zm0 2c-2.33 0-7 1.17-7 3.5V19h14v-2.5c0-2.33-4.67-3.5-7-3.5zm8 0c-.29 0-.62.02-.97.05 1.16.84 1.97 1.97 1.97 3.45V19h6v-2.5c0-2.33-4.67-3.5-7-3.5z" />
  </svg>
);

const AttendanceNavIcon = ({ size = 21, className = '' }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    style={{ minWidth: size, minHeight: size }}
  >
    <rect x="2" y="4" width="20" height="16" rx="3" />
    <path d="M6 8h12M6 12h12M6 16h6" strokeWidth="2.2" />
  </svg>
);

const FeeRupeeIcon = ({ size = 21, className = '' }) => (
  <IndianRupee size={size} strokeWidth={2.5} className={className} style={{ minWidth: size, minHeight: size }} />
);

const NotesStockIcon = ({ size = 21, className = '' }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="currentColor"
    className={className}
    style={{ minWidth: size, minHeight: size }}
  >
    <path d="M12 2L3 7v10l9 5 9-5V7l-9-5zm0 2.2L18.6 8 12 11.6 5.4 8 12 4.2zM4.8 9.3l6.2 3.4v7.7L4.8 17V9.3zm8.4 11.1v-7.7l6.2-3.4V17l-6.2 3.4z" />
  </svg>
);

const ExaminationsDocIcon = ({ size = 21, className = '' }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="currentColor"
    className={className}
    style={{ minWidth: size, minHeight: size }}
  >
    <path d="M14 2H6c-1.1 0-2 .9-2 2v16c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V8l-6-6zm2 16H8v-2h8v2zm0-4H8v-2h8v2zm-3-5V3.5L18.5 9H13z" />
  </svg>
);

const TeachersWritingIcon = ({ size = 21, className = '' }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="currentColor"
    className={className}
    style={{ minWidth: size, minHeight: size }}
  >
    <path d="M10 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM3 19a7 7 0 0 1 11.2-5.6l-1.4 1.4A5.5 5.5 0 0 0 5 19H3zm15.1-4.8l2.1-2.1c.4-.4 1-.4 1.4 0l1.4 1.4c.4.4.4 1 0 1.4l-2.1 2.1-2.8-2.8zm-1.4 1.4l2.8 2.8-5.7 5.7H11v-2.8l5.7-5.7z" />
  </svg>
);

const NotificationsBellIcon = ({ size = 21, className = '' }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="currentColor"
    className={className}
    style={{ minWidth: size, minHeight: size }}
  >
    <path d="M12 22c1.1 0 2-.9 2-2h-4c0 1.1.9 2 2 2zm6-6v-5c0-3.07-1.63-5.64-4.5-6.32V4c0-.83-.67-1.5-1.5-1.5s-1.5.67-1.5 1.5v.68C7.64 5.36 6 7.92 6 11v5l-2 2v1h16v-1l-2-2z" />
  </svg>
);

const ReportsBarIcon = ({ size = 21, className = '' }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="currentColor"
    className={className}
    style={{ minWidth: size, minHeight: size }}
  >
    <path d="M4 19h4v-7H4v7zm6 0h4V5h-4v14zm6 0h4v-10h-4v10z" />
  </svg>
);

const ContactPhoneIcon = ({ size = 21, className = '' }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="currentColor"
    className={className}
    style={{ minWidth: size, minHeight: size }}
  >
    <path d="M20.01 15.38c-1.23 0-2.42-.2-3.53-.56a.977.977 0 0 0-1.01.24l-2.2 2.2a15.053 15.053 0 0 1-6.59-6.59l2.2-2.21a.96.96 0 0 0 .25-1.01A11.36 11.36 0 0 1 8.5 3.92c0-.55-.45-1-1-1H4c-.55 0-1 .45-1 1 0 9.39 7.61 17 17 17 .55 0 1-.45 1-1v-3.54c0-.55-.45-1-.99-1z" />
  </svg>
);

export default function Sidebar({ isOpen, onClose, width, isStudent: propIsStudent, isSuperAdmin: propIsSuperAdmin, isTeacher: propIsTeacher, isAdmin: propIsAdmin }) {
  const { user, logout } = useAuth();
  const { confirm } = useConfirm();
  const navigate = useNavigate();
  const location = useLocation();

  const [pendingDiscountsCount, setPendingDiscountsCount] = useState(0);
  const [pendingOfflineCount, setPendingOfflineCount] = useState(0);

  useEffect(() => {
    const r = (user?.role || '').toLowerCase().replace('-', '_');
    const canSeeAdminBadges = r === 'admin' || r === 'super_admin' || r.includes('super');
    if (!canSeeAdminBadges) {
      return;
    }
    let isMounted = true;
    const fetchPendingDiscounts = async () => {
      try {
        const students = await studentService.getAll();
        if (isMounted && students) {
          const count = students.filter(s => s.discountStatus === 'PENDING').length;
          setPendingDiscountsCount(count);
        }
      } catch (err) {
        // silent fallback
      }
    };
    const fetchPendingOffline = async () => {
      try {
        const reqs = await feeService.getOfflineFeeRequests();
        if (isMounted && reqs) {
          const count = reqs.filter(r => r.status === 'PENDING').length;
          setPendingOfflineCount(count);
        }
      } catch (err) {
        // silent fallback
      }
    };

    fetchPendingDiscounts();
    fetchPendingOffline();

    const handleUpdate = () => {
      fetchPendingDiscounts();
      fetchPendingOffline();
    };
    window.addEventListener('sa_notifications_updated', handleUpdate);
    window.addEventListener('sa_offline_fee_requests_updated', handleUpdate);
    return () => {
      isMounted = false;
      window.removeEventListener('sa_notifications_updated', handleUpdate);
      window.removeEventListener('sa_offline_fee_requests_updated', handleUpdate);
    };
  }, [user?.role]);

  const roleStr = (user?.role || '').toLowerCase().replace('-', '_');
  const isSuperAdmin = propIsSuperAdmin ?? (roleStr === 'super_admin' || roleStr.includes('super') || location.pathname.startsWith('/super-admin'));
  const isStudent = propIsStudent ?? (roleStr === 'student' || location.pathname.startsWith('/student'));
  const isTeacher = propIsTeacher ?? (roleStr === 'teacher' || location.pathname.startsWith('/teacher'));
  const isAdmin = propIsAdmin ?? (!isSuperAdmin && !isStudent && !isTeacher && (roleStr === 'admin' || location.pathname.startsWith('/admin')));
  const usesPearlNavigation = isAdmin || isSuperAdmin || isStudent || isTeacher;
  const sidebarWidth = usesPearlNavigation ? '265px' : (width || 'var(--sa-sidebar-width)');
  const userBranch = getUserBranch(user);
  const { isAccountsUnlocked, openAccountsModal, lockAccounts } = useAccountsAuth();

  const handleLogout = async () => {
    if (onClose) onClose();
    const isConfirmed = await confirm({
      title: 'Sign Out',
      message: 'Are you sure you want to sign out?',
      subtitle: 'You will need to sign in again to access your account.',
      confirmText: 'Sign Out',
      cancelText: 'No',
      type: 'logout'
    });

    if (isConfirmed) {
      await logout();
      navigate('/login');
    }
  };

  const isFeePath = location.pathname.startsWith('/admin/fees');
  const [openSubmenus, setOpenSubmenus] = React.useState(() => ({
    'Fees Collection': true,
    'Fee Collection': true,
    'Fee Collection & Recovery': true,
    'Accounts & Finance': true
  }));

  React.useEffect(() => {
    if (
      location.pathname.startsWith('/admin/fees') ||
      location.pathname.startsWith('/admin/accounts') ||
      location.pathname.startsWith('/admin/teachers/salary')
    ) {
      setOpenSubmenus(prev => ({
        ...prev,
        'Fees Collection': true,
        'Fee Collection': true,
        'Fee Collection & Recovery': true,
        'Accounts & Finance': true
      }));
    }
  }, [location.pathname]);

  const toggleSubmenu = (menuKey) => {
    setOpenSubmenus(prev => ({
      ...prev,
      [menuKey]: !prev[menuKey]
    }));
  };

  const isChildActive = (child) => {
    if (child.exact) {
      return location.pathname === child.path || location.pathname === child.path + '/';
    }
    if (child.path === '/admin/fees/pending') {
      return location.pathname === '/admin/fees/pending' || location.pathname.startsWith('/admin/fees/pending');
    }
    if (child.path === '/admin/fees/receipts') {
      return location.pathname === '/admin/fees/receipts' || location.pathname.startsWith('/admin/fees/receipt');
    }
    if (child.path === '/admin/fees/reminder-settings') {
      return location.pathname.startsWith('/admin/fees/reminder-settings') || location.pathname.startsWith('/admin/fees/reminders/settings');
    }
    if (child.path === '/admin/fees/reminder-history') {
      return location.pathname.startsWith('/admin/fees/reminder-history') || location.pathname.startsWith('/admin/fees/reminders/history');
    }
    if (child.path === '/admin/fees/offline-requests') {
      return location.pathname.startsWith('/admin/fees/offline-requests');
    }
    if (child.path === '/admin/fees/upi-scanner') {
      return location.pathname.startsWith('/admin/fees/upi-scanner');
    }
    if (child.path === '/admin/fees/structure') {
      return location.pathname.startsWith('/admin/fees/structure');
    }
    return location.pathname.startsWith(child.path);
  };

  const getNavLinks = () => {
    const role = (user?.role || 'admin').toLowerCase().replace('-', '_');

    // UNLOCKED: Fee recovery and collection operations accessible to faculty & admin without password
    const feesRecoverySubmenuItem = {
      label: 'Fee Collection & Recovery',
      icon: CreditCard,
      isSubmenu: true,
      menuKey: 'Fee Collection & Recovery',
      path: '/admin/fees/pending',
      badge: pendingOfflineCount > 0 ? pendingOfflineCount : undefined,
      matchPrefixes: [
        '/admin/fees/collect',
        '/admin/fees/pending',
        '/admin/fees/offline-requests',
        '/admin/fees/upi-scanner',
        '/admin/fees/receipt',
        '/admin/fees/reminder-settings',
        '/admin/fees/reminder-history',
        '/admin/fees/reminders'
      ],
      children: [
        { label: 'Fee Collection (Firm-wise)', path: '/admin/fees/collect', isNew: true },
        { label: 'Fee Defaulters & Recovery', path: '/admin/fees/pending' },
        { label: 'Cash & Cheque Requests', path: '/admin/fees/offline-requests', badge: pendingOfflineCount, isNew: true },
        { label: 'Branch UPI Scanner & QR', path: '/admin/fees/upi-scanner', isNew: true },
        { label: 'Fee Receipts', path: '/admin/fees/receipts' },
        { label: 'Fee Reminder Settings', path: '/admin/fees/reminder-settings', isNew: true },
        { label: 'Reminder History', path: '/admin/fees/reminder-history', isNew: true }
      ]
    };

    // LOCKED: Confidential Financial section strictly protected by Accounts ID & Password
    const accountsSubmenuItem = {
      label: 'Accounts & Finance',
      icon: FeeRupeeIcon,
      isSubmenu: true,
      menuKey: 'Accounts & Finance',
      path: '/admin/accounts',
      isAccountsProtected: true,
      matchPrefixes: ['/admin/accounts', '/admin/teachers/salary', '/admin/staff/salary', '/admin/fees/structure', '/admin/fees/structures'],
      exactMatches: ['/admin/fees', '/admin/fees/'],
      children: [
        { label: 'Accounts Dashboard', path: '/admin/accounts', exact: true },
        { label: 'Monthly Fees Counter', path: '/admin/fees', exact: true },
        { label: 'Teacher Salary & Payroll', path: '/admin/teachers/salary', exact: true },
        { label: 'Staff Salary (Non-Teaching)', path: '/admin/staff/salary', exact: true },
        { label: 'Fee Structure', path: '/admin/fees/structure', exact: true }
      ]
    };

    // ONLY Super Admin gets the 10 items matching reference design
    if (isSuperAdmin || role === 'super_admin') {
      return [
        { label: 'Dashboard', path: '/super-admin/dashboard', icon: OverviewHomeIcon, matchPrefixes: ['/super-admin/dashboard'] },
        { label: 'Students', path: '/admin/students', icon: StudentsIcon, matchPrefixes: ['/admin/students'] },
        { label: 'Passout Students', path: '/admin/passout-students', icon: GraduationCap, matchPrefixes: ['/admin/passout-students'] },
        { label: 'Batch Management', path: '/admin/batches', icon: BookOpen, matchPrefixes: ['/admin/batches'] },
        { label: 'Daily Logs & Timetable', path: '/admin/activity-timetable', icon: CalendarCheck, matchPrefixes: ['/admin/activity-timetable', '/admin/daily-activities'] },
        { label: 'Attendance', path: '/admin/attendance', icon: AttendanceNavIcon, matchPrefixes: ['/admin/attendance'] },
        feesRecoverySubmenuItem,
        accountsSubmenuItem,
        { label: 'Discount Approvals', path: '/super-admin/discounts', icon: ShieldCheck, badge: pendingDiscountsCount, matchPrefixes: ['/super-admin/discounts', '/super-admin/discount-approvals'] },
        { label: 'Books Stock', path: '/admin/books/stock', icon: NotesStockIcon, matchPrefixes: ['/admin/books/stock', '/admin/books-stock', '/admin/notes/stock', '/admin/notes-stock'] },
        { label: 'Books Delivery', path: '/admin/books/delivery', icon: Truck, matchPrefixes: ['/admin/books/delivery', '/admin/books-delivery', '/admin/notes/delivery', '/admin/notes-delivery'] },
        { label: 'Examinations', path: '/admin/exams', icon: ExaminationsDocIcon, matchPrefixes: ['/admin/exams', '/admin/results'] },
        { label: 'Enter Marks', path: '/admin/marks', icon: ClipboardList, matchPrefixes: ['/admin/marks'] },
        { label: 'Teachers', path: '/admin/teachers', icon: TeachersWritingIcon, matchPrefixes: ['/admin/teachers'] },
        { label: 'Staff Attendance & Leave', path: '/admin/teachers/attendance', icon: Clock, matchPrefixes: ['/admin/teachers/attendance'] },
        { label: 'Teacher Daily Activities', path: '/admin/teacher-activities', icon: FileText, matchPrefixes: ['/admin/teacher-activities', '/admin/teacher-daily-activities', '/admin/daily-activities'] },
        { label: 'Announcements', path: '/admin/announcements', icon: Bell, matchPrefixes: ['/admin/announcements', '/admin/notices'] },
        { label: 'Notifications', path: '/admin/notifications', icon: NotificationsBellIcon, matchPrefixes: ['/admin/notifications'] },
        { label: 'Topic Duration Matrix', path: '/admin/topic-duration', icon: BookOpen, matchPrefixes: ['/admin/topic-duration'] },
        { label: 'Reports', path: '/super-admin/reports', icon: ReportsBarIcon, matchPrefixes: ['/super-admin/reports'] },
      ];
    }

    // Teacher navigation
    if (isTeacher || role === 'teacher') {
      return [
        { label: 'Dashboard', path: '/teacher/dashboard', icon: LayoutDashboard },
        { label: 'My Classes', path: '/teacher/classes', icon: BookOpen },
        { label: 'Attendance', path: '/teacher/attendance', icon: CalendarCheck },
        { label: 'Daily Activity', path: '/teacher/daily-activity', icon: FileText },
        { label: 'Topic Duration Matrix', path: '/teacher/topic-duration', icon: BookOpen, matchPrefixes: ['/teacher/topic-duration', '/teacher/topic-durations', '/teacher/topic-duration-planner', '/teacher/topic-pacing'] },
        { label: 'Teachers', path: '/teacher/teachers', icon: TeachersWritingIcon },
        { label: 'Examinations', path: '/teacher/exams', icon: BookCheck },
        { label: 'Working Time', path: '/teacher/working-time', icon: Clock },
        { label: 'Study Materials', path: '/teacher/study-materials', icon: BookMarked },
        { label: 'Homework & Notes', path: '/teacher/notes', icon: StickyNote },
        { label: 'My Salary', path: '/teacher/salary', icon: CreditCard },
      ];
    }

    // Academy Admin matching reference screenshot + Contact
    if (isAdmin || role === 'admin') {
      return [
        { label: 'Overview', path: '/admin/dashboard', icon: OverviewHomeIcon, matchPrefixes: ['/admin/dashboard'] },
        { label: 'Admissions', path: '/admin/students/register', icon: AdmissionsIcon, matchPrefixes: ['/admin/students/register'] },
        { label: 'Students', path: '/admin/students', icon: StudentsIcon, matchPrefixes: ['/admin/students'] },
        { label: 'Passout Students', path: '/admin/passout-students', icon: GraduationCap, matchPrefixes: ['/admin/passout-students'] },
        { label: 'Batch Management', path: '/admin/batches', icon: BookOpen, matchPrefixes: ['/admin/batches'] },
        { label: 'Daily Logs & Timetable', path: '/admin/activity-timetable', icon: CalendarCheck, matchPrefixes: ['/admin/activity-timetable', '/admin/daily-activities'] },
        { label: 'Attendance', path: '/admin/attendance', icon: AttendanceNavIcon, matchPrefixes: ['/admin/attendance'] },
        feesRecoverySubmenuItem,
        accountsSubmenuItem,
        { label: 'Discount Approvals', path: '/admin/discounts', icon: ShieldCheck, badge: pendingDiscountsCount, matchPrefixes: ['/admin/discounts', '/admin/discount-approvals'] },
        { label: 'Books Stock', path: '/admin/books/stock', icon: NotesStockIcon, matchPrefixes: ['/admin/books/stock', '/admin/books-stock', '/admin/notes/stock', '/admin/notes-stock'] },
        { label: 'Books Delivery', path: '/admin/books/delivery', icon: Truck, matchPrefixes: ['/admin/books/delivery', '/admin/books-delivery', '/admin/notes/delivery', '/admin/notes-delivery'] },
        { label: 'Examinations', path: '/admin/exams', icon: ExaminationsDocIcon, matchPrefixes: ['/admin/exams', '/admin/results'] },
        { label: 'Enter Marks', path: '/admin/marks', icon: ClipboardList, matchPrefixes: ['/admin/marks'] },
        { label: 'Teachers', path: '/admin/teachers', icon: TeachersWritingIcon, matchPrefixes: ['/admin/teachers'] },
        { label: 'Staff Attendance & Leave', path: '/admin/teachers/attendance', icon: Clock, matchPrefixes: ['/admin/teachers/attendance'] },
        { label: 'Teacher Daily Activities', path: '/admin/teacher-activities', icon: FileText, matchPrefixes: ['/admin/teacher-activities', '/admin/teacher-daily-activities', '/admin/daily-activities'] },
        { label: 'Announcements', path: '/admin/announcements', icon: Bell, matchPrefixes: ['/admin/announcements', '/admin/notices'] },
        { label: 'Notifications', path: '/admin/notifications', icon: NotificationsBellIcon, matchPrefixes: ['/admin/notifications'] },
        { label: 'Topic Duration Matrix', path: '/admin/topic-duration', icon: BookOpen, matchPrefixes: ['/admin/topic-duration'] },
        { label: 'Reports', path: '/admin/reports', icon: ReportsBarIcon, matchPrefixes: ['/admin/reports'] },
        { label: 'Contact', path: '/admin/contact', icon: ContactPhoneIcon, matchPrefixes: ['/admin/contact'] },
      ];
    }

    // Links for Student (My Profile accessible via top-right profile avatar)
    return [
      { label: 'Dashboard', path: '/student/dashboard', icon: OverviewHomeIcon, matchPrefixes: ['/student/dashboard'] },
      { label: 'My Classes', path: '/student/classes', icon: Users, matchPrefixes: ['/student/classes'] },
      { label: 'Attendance', path: '/student/attendance', icon: AttendanceNavIcon, matchPrefixes: ['/student/attendance'] },
      { label: 'Fees & Receipts', path: '/student/fees', icon: FeeRupeeIcon, matchPrefixes: ['/student/fees'] },
      { label: 'Examinations', path: '/student/exams', icon: ExaminationsDocIcon, matchPrefixes: ['/student/exams'] },
      { label: 'Results', path: '/student/results', icon: ReportsBarIcon, matchPrefixes: ['/student/results'] },
      { label: 'Books Delivery', path: '/student/books-delivery', icon: Truck, matchPrefixes: ['/student/books-delivery', '/student/books/delivery', '/student/notes-delivery', '/student/notes/delivery'] },
      { label: 'Announcements', path: '/student/announcements', icon: NotificationsBellIcon, matchPrefixes: ['/student/announcements'] },
      { label: 'Contact', path: '/student/contact', icon: ContactPhoneIcon, matchPrefixes: ['/student/contact'] },
    ];
  };

  const navLinks = getNavLinks();

  const isItemActive = (item) => {
    // If on registration/admission, activate Admissions, not Students
    if (item.path === '/admin/students') {
      return location.pathname.startsWith('/admin/students') && !location.pathname.startsWith('/admin/students/register');
    }
    // If on teacher attendance, leave approvals, or teacher activities, activate those specific items, not Teachers
    if (item.path === '/admin/teachers') {
      return (
        location.pathname.startsWith('/admin/teachers') &&
        !location.pathname.startsWith('/admin/teachers/attendance') &&
        !location.pathname.startsWith('/admin/teachers/leave-approvals') &&
        !location.pathname.startsWith('/admin/teacher-activities')
      );
    }
    if (item.matchPrefixes) {
      return item.matchPrefixes.some(prefix => location.pathname.startsWith(prefix));
    }
    if (isTeacher) {
      if (item.path === '/teacher/dashboard') {
        return location.pathname === '/teacher/dashboard' || location.pathname === '/teacher';
      }
      return location.pathname === item.path || location.pathname.startsWith(item.path + '/');
    }
    if (isStudent) {
      if (item.path === '/student/dashboard') {
        return location.pathname === '/student/dashboard' || location.pathname === '/student' || location.pathname === '/student/';
      }
      return location.pathname === item.path || location.pathname.startsWith(item.path + '/');
    }
    return location.pathname === item.path;
  };

  return (
    <>
      {/* Mobile Backdrop */}
      {isOpen && (
        <div
          className="d-md-none position-fixed top-0 start-0 w-100 h-100 bg-dark bg-opacity-50"
          style={{ zIndex: 1040 }}
          onClick={onClose}
        />
      )}

      <aside
        className={`d-flex flex-column text-white transition-all ${isOpen ? 'position-fixed top-0 start-0 h-100 shadow-lg' : 'd-none d-md-flex position-fixed top-0 start-0'
          }`}
        style={{
          width: sidebarWidth,
          minWidth: isOpen ? 'min(265px, 85vw)' : sidebarWidth,
          maxWidth: '85vw',
          height: '100vh',
          maxHeight: '100vh',
          bottom: 0,
          overflowY: 'hidden',
          overflowX: 'hidden',
          background: usesPearlNavigation
            ? 'linear-gradient(180deg, rgba(139, 18, 22, 0.76) 0%, rgba(98, 11, 14, 0.84) 40%, rgba(45, 6, 8, 0.92) 100%)'
            : 'var(--sa-primary-red)',
          backdropFilter: usesPearlNavigation ? 'blur(24px) saturate(190%)' : 'none',
          WebkitBackdropFilter: usesPearlNavigation ? 'blur(24px) saturate(190%)' : 'none',
          zIndex: 1045,
          borderRight: usesPearlNavigation
            ? '1px solid rgba(255, 255, 255, 0.18)'
            : '1px solid rgba(255,255,255,0.08)',
          boxShadow: usesPearlNavigation
            ? '0 8px 32px 0 rgba(0, 0, 0, 0.38), inset 1px 0 1px 0 rgba(255, 255, 255, 0.16)'
            : '4px 0 20px rgba(0,0,0,0.15)',
          flexShrink: 0
        }}
      >
        {/* BRAND HEADER: Actual shubham-logo.png from assets for Admin, Super Admin, Student & Teacher */}
        {(isAdmin || isSuperAdmin || isStudent || isTeacher) ? (
          <div
            className="d-flex flex-column align-items-center text-center px-3 pt-4 pb-3 flex-shrink-0 position-relative"
            style={usesPearlNavigation ? {
              background: 'radial-gradient(ellipse at 50% 15%, rgba(255, 255, 255, 0.14), transparent 70%)',
              borderBottom: '1px solid rgba(255, 255, 255, 0.12)'
            } : {}}
          >
            {isOpen && (
              <button
                type="button"
                className="btn btn-sm d-md-none position-absolute top-0 end-0 mt-2 me-2 text-white border-0 p-1.5 rounded-circle"
                style={{ backgroundColor: 'rgba(255, 255, 255, 0.16)', zIndex: 5 }}
                onClick={onClose}
                aria-label="Close navigation menu"
              >
                <X size={18} />
              </button>
            )}
            <div
              className="d-flex align-items-center justify-content-center p-2 rounded-3 shadow-sm bg-white"
              style={{
                width: '100%',
                maxWidth: usesPearlNavigation ? '175px' : '160px',
                boxShadow: '0 4px 14px rgba(0,0,0,0.22)'
              }}
            >
              <img
                src="/assets/shubham-logo.png"
                alt="Shubham Academy"
                style={{
                  width: '100%',
                  height: 'auto',
                  maxHeight: '62px',
                  objectFit: 'contain'
                }}
              />
            </div>
            <div
              className="text-white text-opacity-90 mt-1.5 text-center"
              style={{ fontSize: '0.75rem', letterSpacing: '0.03em', fontWeight: 500 }}
            >
              <div>The Path to Success</div>
              <div className="text-white fw-bold mt-0.5" style={{ fontSize: '0.76rem', letterSpacing: '0.06em' }}>
                Kolhapur
              </div>
            </div>
            {/* Role Badge for Super Admin */}
            {isSuperAdmin && (
              <div
                className="d-flex flex-wrap align-items-center justify-content-center gap-1 mt-2.5 px-2.5 py-1.5 rounded-pill fw-bold text-uppercase text-center w-100"
                style={{
                  fontSize: '0.67rem',
                  lineHeight: 1.25,
                  letterSpacing: '0.04em',
                  background: 'linear-gradient(135deg, rgba(217, 155, 38, 0.32) 0%, rgba(180, 83, 9, 0.40) 100%)',
                  border: '1px solid rgba(245, 169, 0, 0.50)',
                  color: '#FDE047',
                  boxShadow: '0 2px 10px rgba(0, 0, 0, 0.25), inset 0 1px 1px rgba(255, 255, 255, 0.2)',
                  borderRadius: '9999px'
                }}
              >
                <Crown size={13} className="flex-shrink-0" style={{ color: '#FDE047' }} />
                <span>SUPER ADMIN • MP &amp; TP</span>
              </div>
            )}

            {/* Role Badge for Academy Admin */}
            {isAdmin && !isSuperAdmin && (
              <div
                className="d-flex align-items-center justify-content-center gap-1.5 mt-2.5 px-3 py-1.5 rounded-pill fw-bold text-uppercase w-100"
                style={{
                  fontSize: '0.74rem',
                  letterSpacing: '0.08em',
                  background: 'linear-gradient(135deg, rgba(217, 155, 38, 0.32) 0%, rgba(180, 83, 9, 0.40) 100%)',
                  border: '1px solid rgba(245, 169, 0, 0.50)',
                  color: '#FDE047',
                  boxShadow: '0 2px 10px rgba(0, 0, 0, 0.25), inset 0 1px 1px rgba(255, 255, 255, 0.2)',
                  borderRadius: '9999px'
                }}
              >
                <Shield size={14} style={{ color: '#FDE047' }} />
                <span>ACADEMY ADMIN {userBranch ? `• ${userBranch.toUpperCase()}` : ''}</span>
              </div>
            )}

            {/* Role Badge for Teacher */}
            {isTeacher && (
              <div
                className="d-flex align-items-center justify-content-center gap-1.5 mt-2.5 px-3 py-1.5 rounded-pill fw-bold text-uppercase w-100"
                style={{
                  fontSize: '0.74rem',
                  letterSpacing: '0.08em',
                  background: 'linear-gradient(135deg, rgba(217, 155, 38, 0.32) 0%, rgba(180, 83, 9, 0.40) 100%)',
                  border: '1px solid rgba(245, 169, 0, 0.50)',
                  color: '#FDE047',
                  boxShadow: '0 2px 10px rgba(0, 0, 0, 0.25), inset 0 1px 1px rgba(255, 255, 255, 0.2)',
                  borderRadius: '9999px'
                }}
              >
                <BookOpen size={14} style={{ color: '#FDE047' }} />
                <span>FACULTY {userBranch ? `• ${userBranch.toUpperCase()}` : ''}</span>
              </div>
            )}

            {/* Role Badge for Student */}
            {isStudent && (
              <div
                className="d-flex align-items-center justify-content-center gap-1.5 mt-2.5 px-3 py-1.5 rounded-pill fw-bold text-uppercase w-100"
                style={{
                  fontSize: '0.74rem',
                  letterSpacing: '0.08em',
                  background: 'linear-gradient(135deg, rgba(217, 155, 38, 0.32) 0%, rgba(180, 83, 9, 0.40) 100%)',
                  border: '1px solid rgba(245, 169, 0, 0.50)',
                  color: '#FDE047',
                  boxShadow: '0 2px 10px rgba(0, 0, 0, 0.25), inset 0 1px 1px rgba(255, 255, 255, 0.2)',
                  borderRadius: '9999px'
                }}
              >
                <GraduationCap size={14} style={{ color: '#FDE047' }} />
                <span>STUDENT PORTAL</span>
              </div>
            )}
          </div>
        ) : (
          <div
            className="d-flex align-items-center justify-content-center px-3 py-2 border-bottom border-white border-opacity-10"
            style={{ height: 'var(--sa-header-height)' }}
          >
            <div
              className="d-flex align-items-center justify-content-center px-2 py-1 rounded-2 bg-white shadow-xs"
              style={{ maxHeight: '42px' }}
            >
              <img
                src="/assets/shubham-logo.png"
                alt="Shubham Academy"
                style={{ maxHeight: '34px', maxWidth: '100%', objectFit: 'contain' }}
              />
            </div>
          </div>
        )}

        {/* User Role Tag - Hidden for Admin, Student, Super Admin & Teacher */}
        {!isAdmin && !isStudent && !isSuperAdmin && !isTeacher && (
          <div className="px-4 py-2 d-flex align-items-center justify-content-between">
            <span className="text-white small text-capitalize fw-bold">
              {user?.role?.replace('-', ' ')}
            </span>
            <span className="badge bg-success small py-1 px-2" style={{ fontSize: '0.65rem' }}>Active</span>
          </div>
        )}

        {/* NAV LINKS */}
        {(isAdmin || isSuperAdmin || isStudent || isTeacher) ? (
          /* Admin, Super Admin, Student & Teacher Nav Links matching reference design */
          <div
            className="flex-grow-1 overflow-y-auto no-scrollbar px-3 py-2 d-flex flex-column"
            style={{ gap: usesPearlNavigation ? '9px' : '8px', minHeight: 0 }}
          >
            {navLinks.map((item) => {
              const Icon = item.icon;

              if (item.isSubmenu) {
                const isSubmenuOpen = !!openSubmenus[item.menuKey];
                const active = (item.matchPrefixes && item.matchPrefixes.some(p => location.pathname.startsWith(p))) ||
                  (item.exactMatches && item.exactMatches.includes(location.pathname)) ||
                  (!item.matchPrefixes && !item.exactMatches && location.pathname.startsWith(item.path));

                const handleSubmenuToggle = () => {
                  if (item.isAccountsProtected && !isAccountsUnlocked) {
                    openAccountsModal(item.path, userBranch);
                    return;
                  }
                  toggleSubmenu(item.menuKey);
                };

                return (
                  <div key={item.menuKey} className="d-flex flex-column" style={{ gap: '3px' }}>
                    <div
                      onClick={handleSubmenuToggle}
                      role="button"
                      className="d-flex align-items-center justify-content-between text-decoration-none transition-all cursor-pointer"
                      style={{
                        backgroundColor: active
                          ? (usesPearlNavigation ? 'rgba(255, 255, 255, 0.20)' : 'rgba(255, 255, 255, 0.16)')
                          : 'transparent',
                        border: active
                          ? (usesPearlNavigation ? '1px solid rgba(255, 255, 255, 0.35)' : '1px solid rgba(255, 255, 255, 0.16)')
                          : '1px solid transparent',
                        color: active ? '#FFFFFF' : 'rgba(255, 255, 255, 0.92)',
                        fontWeight: active ? 600 : 500,
                        borderRadius: '12px',
                        padding: usesPearlNavigation ? '10px 14px' : '9px 12px',
                        backdropFilter: usesPearlNavigation ? 'blur(14px)' : 'none',
                        cursor: 'pointer',
                        userSelect: 'none',
                        minHeight: '44px'
                      }}
                      onMouseEnter={(e) => {
                        if (!active) {
                          e.currentTarget.style.backgroundColor = usesPearlNavigation ? 'rgba(255, 255, 255, 0.14)' : 'rgba(255, 255, 255, 0.09)';
                          if (usesPearlNavigation) e.currentTarget.style.border = '1px solid rgba(255, 255, 255, 0.22)';
                          e.currentTarget.style.color = '#FFFFFF';
                        }
                      }}
                      onMouseLeave={(e) => {
                        if (!active) {
                          e.currentTarget.style.backgroundColor = 'transparent';
                          if (usesPearlNavigation) e.currentTarget.style.border = '1px solid transparent';
                          e.currentTarget.style.color = 'rgba(255, 255, 255, 0.92)';
                        }
                      }}
                    >
                      <div className="d-flex align-items-center min-w-0 flex-grow-1" style={{ gap: usesPearlNavigation ? '12px' : '10px' }}>
                        <div className="flex-shrink-0 d-flex align-items-center justify-content-center">
                          <Icon size={20} className={active ? 'text-white' : 'text-white text-opacity-90'} />
                        </div>
                        <span
                          className="text-truncate"
                          style={{
                            letterSpacing: '0.01em',
                            fontSize: item.label.length > 20 ? '0.87rem' : (usesPearlNavigation ? '0.95rem' : '0.93rem'),
                            lineHeight: 1.2
                          }}
                          title={item.label}
                        >
                          {item.label}
                        </span>
                      </div>
                      <div className="d-flex align-items-center flex-shrink-0 gap-1.5 ms-1">
                        {item.badge !== undefined && item.badge > 0 && (
                          <span
                            className="badge bg-danger rounded-pill px-1.5 py-0.5"
                            style={{ fontSize: '9.5px', lineHeight: 1 }}
                          >
                            {item.badge}
                          </span>
                        )}
                        {item.isAccountsProtected && (
                          isAccountsUnlocked ? (
                            <span
                              className="badge d-inline-flex align-items-center gap-1 py-0.5 px-1.5 rounded-pill"
                              style={{ backgroundColor: 'rgba(34, 197, 94, 0.25)', color: '#86EFAC', fontSize: '9.5px', border: '1px solid rgba(34, 197, 94, 0.4)' }}
                              title="Accounts Unlocked - Click to Lock Session"
                              onClick={(e) => {
                                e.stopPropagation();
                                lockAccounts();
                              }}
                            >
                              <Unlock size={10} />
                              <span>Lock</span>
                            </span>
                          ) : (
                            <span
                              className="badge d-inline-flex align-items-center gap-1 py-0.5 px-1.5 rounded-pill"
                              style={{ backgroundColor: 'rgba(239, 68, 68, 0.25)', color: '#FCA5A5', fontSize: '9.5px', border: '1px solid rgba(239, 68, 68, 0.4)' }}
                            >
                              <Lock size={10} />
                              <span>Locked</span>
                            </span>
                          )
                        )}
                        <div className="text-white text-opacity-80 transition-all d-flex align-items-center justify-content-center" style={{ width: '16px' }}>
                          {isSubmenuOpen ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                        </div>
                      </div>
                    </div>

                    {/* Submenu child links */}
                    {isSubmenuOpen && (
                      <div
                        className="d-flex flex-column transition-all ps-2 my-1"
                        style={{
                          borderLeft: '2px solid rgba(255, 255, 255, 0.25)',
                          marginLeft: '16px',
                          gap: '2.5px'
                        }}
                      >
                        {item.children.map((child) => {
                          const childActive = isChildActive(child);
                          return (
                            <NavLink
                              key={child.path}
                              to={child.path}
                              onClick={(e) => {
                                if (item.isAccountsProtected && !isAccountsUnlocked) {
                                  e.preventDefault();
                                  openAccountsModal(child.path, userBranch);
                                  return;
                                }
                                if (onClose) onClose();
                              }}
                              className="d-flex align-items-center justify-content-between text-decoration-none transition-all py-1.5 px-2 rounded-2"
                              style={{
                                backgroundColor: childActive
                                  ? 'rgba(255, 255, 255, 0.26)'
                                  : 'transparent',
                                border: childActive
                                  ? '1px solid rgba(255, 255, 255, 0.38)'
                                  : '1px solid transparent',
                                color: childActive ? '#FFFFFF' : 'rgba(255, 255, 255, 0.88)',
                                fontWeight: childActive ? 600 : 500,
                                fontSize: '0.84rem',
                                boxShadow: childActive ? '0 2px 8px rgba(0, 0, 0, 0.20)' : 'none'
                              }}
                              onMouseEnter={(e) => {
                                if (!childActive) {
                                  e.currentTarget.style.backgroundColor = 'rgba(255, 255, 255, 0.12)';
                                  e.currentTarget.style.color = '#FFFFFF';
                                  e.currentTarget.style.transform = 'translateX(2px)';
                                }
                              }}
                              onMouseLeave={(e) => {
                                if (!childActive) {
                                  e.currentTarget.style.backgroundColor = 'transparent';
                                  e.currentTarget.style.color = 'rgba(255, 255, 255, 0.88)';
                                  e.currentTarget.style.transform = 'translateX(0)';
                                }
                              }}
                            >
                              <span className="text-truncate me-1" style={{ letterSpacing: '0.01em' }}>{child.label}</span>
                              <div className="d-flex align-items-center flex-shrink-0 gap-1.5">
                                {item.isAccountsProtected && !isAccountsUnlocked && (
                                  <Lock size={11} className="text-white text-opacity-50" />
                                )}
                                {child.badge !== undefined && child.badge > 0 && (
                                  <span
                                    className="badge bg-danger rounded-pill px-1.5 py-0.5"
                                    style={{ fontSize: '9.5px', lineHeight: 1 }}
                                  >
                                    {child.badge}
                                  </span>
                                )}
                                {child.isNew && (
                                  <span
                                    style={{
                                      fontSize: '0.60rem',
                                      background: 'linear-gradient(135deg, #10B981 0%, #059669 100%)',
                                      color: '#FFFFFF',
                                      padding: '1px 5px',
                                      borderRadius: '999px',
                                      fontWeight: 700,
                                      letterSpacing: '0.03em',
                                      lineHeight: 1.2
                                    }}
                                  >
                                    NEW
                                  </span>
                                )}
                              </div>
                            </NavLink>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              }

              const active = isItemActive(item);

              return (
                <NavLink
                  key={item.path}
                  to={item.path}
                  onClick={onClose}
                  className="d-flex align-items-center text-decoration-none transition-all"
                  style={{
                    backgroundColor: active
                      ? (usesPearlNavigation ? 'rgba(255, 255, 255, 0.24)' : 'rgba(255, 255, 255, 0.18)')
                      : 'transparent',
                    border: active
                      ? (usesPearlNavigation ? '1px solid rgba(255, 255, 255, 0.38)' : '1px solid rgba(255, 255, 255, 0.18)')
                      : '1px solid transparent',
                    color: active ? '#FFFFFF' : 'rgba(255, 255, 255, 0.92)',
                    fontWeight: active ? 600 : 500,
                    fontSize: usesPearlNavigation ? '0.96rem' : '0.95rem',
                    borderRadius: '12px',
                    boxShadow: active
                      ? (usesPearlNavigation
                        ? '0 8px 24px -4px rgba(0, 0, 0, 0.35), inset 0 1px 2px rgba(255, 255, 255, 0.45), 0 0 12px rgba(255, 255, 255, 0.14)'
                        : '0 4px 15px rgba(0, 0, 0, 0.18)')
                      : 'none',
                    padding: usesPearlNavigation ? '11px 16px' : '10px 15px',
                    gap: usesPearlNavigation ? '16px' : '15px',
                    backdropFilter: usesPearlNavigation ? 'blur(14px)' : (active ? 'blur(8px)' : 'none')
                  }}
                  onMouseEnter={(e) => {
                    if (!active) {
                      e.currentTarget.style.backgroundColor = usesPearlNavigation ? 'rgba(255, 255, 255, 0.14)' : 'rgba(255, 255, 255, 0.09)';
                      if (usesPearlNavigation) e.currentTarget.style.border = '1px solid rgba(255, 255, 255, 0.22)';
                      e.currentTarget.style.color = '#FFFFFF';
                      if (usesPearlNavigation) e.currentTarget.style.transform = 'translateX(3px)';
                    }
                  }}
                  onMouseLeave={(e) => {
                    if (!active) {
                      e.currentTarget.style.backgroundColor = 'transparent';
                      if (usesPearlNavigation) e.currentTarget.style.border = '1px solid transparent';
                      e.currentTarget.style.color = 'rgba(255, 255, 255, 0.92)';
                      if (usesPearlNavigation) e.currentTarget.style.transform = 'translateX(0)';
                    }
                  }}
                >
                  <Icon size={21} className={active ? 'text-white' : 'text-white text-opacity-90'} />
                  <span style={{ letterSpacing: '0.01em', whiteSpace: 'nowrap' }}>{item.label}</span>
                  {item.badge !== undefined && item.badge > 0 && (
                    <span
                      className="badge rounded-pill bg-warning text-dark fw-bold ms-auto"
                      style={{ fontSize: '0.70rem', padding: '0.22em 0.55em' }}
                    >
                      {item.badge}
                    </span>
                  )}
                </NavLink>
              );
            })}
          </div>
        ) : (
          /* Original Nav Links for Fallback */
          <div className="flex-grow-1 overflow-y-auto no-scrollbar px-2 py-2.5 d-flex flex-column gap-1">
            {navLinks.map((item) => {
              const Icon = item.icon;

              if (item.isSubmenu) {
                const isSubmenuOpen = !!openSubmenus[item.menuKey];
                const active = location.pathname.startsWith('/admin/fees');

                return (
                  <div key={item.menuKey} className="d-flex flex-column gap-1">
                    <div
                      onClick={() => toggleSubmenu(item.menuKey)}
                      role="button"
                      className="d-flex align-items-center justify-content-between px-2.5 py-2 rounded-2 text-white text-decoration-none transition-all cursor-pointer"
                      style={{
                        backgroundColor: active ? 'rgba(255, 255, 255, 0.2)' : 'transparent',
                        color: active ? '#FFFFFF' : 'rgba(255,255,255,0.92)',
                        fontWeight: active ? 600 : 500,
                        fontSize: '0.84rem'
                      }}
                    >
                      <div className="d-flex align-items-center gap-2.5">
                        <Icon size={17} />
                        <span>{item.label}</span>
                      </div>
                      {isSubmenuOpen ? <ChevronDown size={14} className="opacity-75" /> : <ChevronRight size={14} className="opacity-50" />}
                    </div>

                    {isSubmenuOpen && (
                      <div className="d-flex flex-column gap-1 ps-3 ms-2 border-start border-white border-opacity-25 my-1">
                        {item.children.map((child) => {
                          const childActive = isChildActive(child);
                          return (
                            <NavLink
                              key={child.path}
                              to={child.path}
                              onClick={onClose}
                              className="d-flex align-items-center justify-content-between px-2 py-1 rounded text-white text-decoration-none small"
                              style={{
                                backgroundColor: childActive ? 'rgba(255, 255, 255, 0.25)' : 'transparent',
                                color: childActive ? '#FFFFFF' : 'rgba(255,255,255,0.85)',
                                fontWeight: childActive ? 600 : 400,
                                fontSize: '0.80rem'
                              }}
                            >
                              <span>{child.label}</span>
                              {child.isNew && (
                                <span className="badge bg-success rounded-pill" style={{ fontSize: '0.6rem' }}>
                                  NEW
                                </span>
                              )}
                            </NavLink>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              }

              return (
                <NavLink
                  key={item.path}
                  to={item.path}
                  onClick={onClose}
                  className={({ isActive }) =>
                    `d-flex align-items-center justify-content-between px-2.5 py-2 rounded-2 text-white text-decoration-none transition-all ${isActive
                      ? 'bg-white text-sa-primary fw-bold shadow-sm'
                      : 'hover-sidebar-item text-opacity-90'
                    }`
                  }
                  style={({ isActive }) => ({
                    backgroundColor: isActive
                      ? '#FFFFFF'
                      : 'transparent',
                    color: isActive
                      ? 'var(--sa-primary-red)'
                      : 'rgba(255,255,255,0.92)',
                    fontWeight: isActive ? 600 : 500,
                    fontSize: '0.84rem'
                  })}
                >
                  <div className="d-flex align-items-center gap-2.5">
                    <Icon size={17} />
                    <span>{item.label}</span>
                  </div>
                  <ChevronRight size={14} className="opacity-50" />
                </NavLink>
              );
            })}
          </div>
        )}

        {/* BOTTOM AREA */}
        {(isAdmin || isSuperAdmin || isStudent || isTeacher) ? (
          <div className="flex-shrink-0 mt-auto border-top border-white border-opacity-10">
            {/* Logout Button placed above the divider */}
            <div className="px-3 pt-2 pb-2">
              <button
                onClick={handleLogout}
                className="btn w-100 d-flex align-items-center justify-content-center gap-2 text-white border-0 transition-all shadow-sm"
                style={{
                  backgroundColor: usesPearlNavigation ? 'rgba(255, 255, 255, 0.16)' : 'rgba(255, 255, 255, 0.12)',
                  border: usesPearlNavigation ? '1px solid rgba(255, 255, 255, 0.25)' : '1px solid rgba(255, 255, 255, 0.14)',
                  fontSize: usesPearlNavigation ? '0.92rem' : '0.90rem',
                  fontWeight: 500,
                  padding: usesPearlNavigation ? '10px 16px' : '9px 14px',
                  borderRadius: '12px',
                  backdropFilter: 'blur(12px)',
                  boxShadow: usesPearlNavigation ? '0 4px 16px rgba(0, 0, 0, 0.22), inset 0 1px 1px rgba(255, 255, 255, 0.25)' : 'none',
                  cursor: 'pointer'
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.backgroundColor = usesPearlNavigation ? 'rgba(255, 255, 255, 0.26)' : 'rgba(255, 255, 255, 0.22)';
                  e.currentTarget.style.borderColor = usesPearlNavigation ? 'rgba(255, 255, 255, 0.35)' : 'rgba(255, 255, 255, 0.25)';
                  e.currentTarget.style.color = '#FFFFFF';
                  e.currentTarget.style.transform = 'translateY(-1px)';
                  if (usesPearlNavigation) e.currentTarget.style.boxShadow = '0 6px 20px rgba(0, 0, 0, 0.28), inset 0 1px 1px rgba(255, 255, 255, 0.35)';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.backgroundColor = usesPearlNavigation ? 'rgba(255, 255, 255, 0.16)' : 'rgba(255, 255, 255, 0.12)';
                  e.currentTarget.style.borderColor = usesPearlNavigation ? 'rgba(255, 255, 255, 0.25)' : 'rgba(255, 255, 255, 0.14)';
                  e.currentTarget.style.color = '#FFFFFF';
                  e.currentTarget.style.transform = 'translateY(0)';
                  if (usesPearlNavigation) e.currentTarget.style.boxShadow = '0 4px 16px rgba(0, 0, 0, 0.22), inset 0 1px 1px rgba(255, 255, 255, 0.25)';
                }}
              >
                <LogOut size={17} />
                <span style={{ letterSpacing: '0.02em' }}>Sign Out</span>
              </button>
            </div>

            {/* Brand Motto */}
            <div className="px-3 pt-2.5 pb-3 text-center border-top border-white border-opacity-10">
              <div
                className="fw-bold text-white text-opacity-90"
                style={{ fontSize: '0.72rem', letterSpacing: '0.14em' }}
              >
                LEARN &nbsp;|&nbsp; GROW &nbsp;|&nbsp; SUCCEED
              </div>
            </div>
          </div>
        ) : (
          /* Footer Brand Motto for Admin & Teacher */
          <div className="px-3 pt-3 pb-3 text-center border-top border-white border-opacity-10 mt-auto">
            <div
              className="fw-bold text-white text-opacity-90"
              style={{ fontSize: '0.72rem', letterSpacing: '0.14em' }}
            >
              LEARN &nbsp;|&nbsp; GROW &nbsp;|&nbsp; SUCCEED
            </div>
          </div>
        )}
      </aside>
    </>
  );
}
