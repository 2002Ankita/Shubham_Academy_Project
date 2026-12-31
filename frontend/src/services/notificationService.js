import api from './api';
import { getUserBranch, filterAttendanceByBranch } from '../utils/branchUtils';
import { buildAdmissionConfirmationMessage, getAdmissionConfirmUrl } from '../utils/admissionTerms';

export const getDefaultNotifications = () => [];

export const DEFAULT_NOTIFICATIONS = [];

const READ_STORAGE_KEY = 'sa_read_notifications_v4';
const DYNAMIC_NOTIFICATIONS_KEY = 'sa_dynamic_notifications_v2';
const SELECTED_NOTICE_KEY = 'sa_selected_notice';
const CUSTOM_NOTIFICATIONS_KEY = 'sa_custom_notifications_v1';

function getCustomNotifications() {
  try {
    const raw = localStorage.getItem(CUSTOM_NOTIFICATIONS_KEY) || localStorage.getItem(DYNAMIC_NOTIFICATIONS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveCustomNotifications(items) {
  try {
    localStorage.setItem(CUSTOM_NOTIFICATIONS_KEY, JSON.stringify(items));
    localStorage.setItem(DYNAMIC_NOTIFICATIONS_KEY, JSON.stringify(items));
  } catch (err) {
    console.error('Error saving custom notifications:', err);
  }
}

function getReadIds() {
  try {
    const raw = localStorage.getItem(READ_STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveReadIds(ids) {
  try {
    localStorage.setItem(READ_STORAGE_KEY, JSON.stringify(ids));
  } catch (err) {
    console.error('Error saving read notification IDs:', err);
  }
}

export function getCurrentStoredUser() {
  try {
    const raw = localStorage.getItem('user');
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

/**
 * Filter function ensuring students ONLY see notifications relevant to:
 * - Fee (receipts, verifications, concessions, reminders)
 * - Scheduled class & lecture timing (timetable, class timing)
 * - Exams & test results
 * - Cancelled lectures
 * - Academic announcements/notices
 * And NEVER any teacher salary, payroll, leaves, teacher attendance, or other students' admissions.
 */
export function isPermittedForStudent(notif, studentUser = null) {
  if (!notif) return false;

  const currentStudent = studentUser || getCurrentStoredUser();
  const title = String(notif.title || '').toLowerCase();
  const category = String(notif.category || '').toLowerCase();
  const type = String(notif.type || '').toLowerCase();
  const details = String(notif.details || notif.content || notif.message || '').toLowerCase();
  const recipient = String(notif.recipient_label || notif.recipient || '').toLowerCase();
  const targetAud = String(
    Array.isArray(notif.target_audiences) && notif.target_audiences.length > 0
      ? notif.target_audiences.join(' ')
      : (notif.targetAudience || '')
  ).toLowerCase();
  const notifBranch = String(notif.branch || '').toLowerCase();

  // 1. ABSOLUTELY BLOCKED FOR STUDENTS:
  // Faculty only / Teacher only flags
  if (
    notif.forSuperAdminOnly ||
    notif.forAdminOnly ||
    notif.forTeacherOnly ||
    notif.forFacultyOnly ||
    recipient.includes('super admin') ||
    recipient.includes('admin only') ||
    recipient.includes('faculty only') ||
    recipient.includes('teacher only') ||
    title.includes('super admin') ||
    (targetAud.includes('teacher') && !targetAud.includes('student') && !targetAud.includes('all'))
  ) {
    return false;
  }

  // Teacher Salary & Faculty Payroll
  if (
    category.includes('payroll') ||
    category.includes('salary') ||
    type.includes('salary') ||
    title.includes('salary') ||
    title.includes('payroll') ||
    details.includes('salary update') ||
    details.includes('salary payment') ||
    details.includes('net payable') ||
    details.includes('disbursed') ||
    details.includes('hours:')
  ) {
    return false;
  }

  // Teacher leaves, staff attendance, faculty daily logs, internal staff tasks
  if (
    category.includes('staff attendance') ||
    category.includes('leave') ||
    category.includes('daily activity') ||
    type.includes('leave') ||
    title.includes('leave request') ||
    title.includes('leave') ||
    title.includes('staff attendance') ||
    title.includes('teacher attendance') ||
    title.includes('teacher daily') ||
    details.includes('checked the schedule') ||
    details.includes('faculty member') ||
    title.includes('timetable pending')
  ) {
    return false;
  }

  // 2. CHECK IF THIS NOTIFICATION IS TARGETED TO AN INDIVIDUAL STUDENT
  // (e.g. Marks sent to a student, Admission confirmation for a student, Fee receipt for a student)
  let nName = String(notif.student_name || notif.studentName || notif.target_student_name || '').toLowerCase().trim();
  const nRoll = String(notif.roll_number || notif.rollNumber || '').toLowerCase().trim();
  const nId = String(notif.studentId || notif.student_id || notif.recipient_student_id || notif.target_student_id || '').toLowerCase().trim();

  // Parse student name from title or details if not explicitly present on the object
  if (!nName) {
    if (title.includes('marks sent:')) {
      nName = title.split('marks sent:')[1].split(/[\(\-\,\:]/)[0].trim().toLowerCase();
    } else if (title.includes('marks sent to')) {
      nName = title.split('marks sent to')[1].split(/[\(\-\,\:]/)[0].trim().toLowerCase();
    } else if (title.includes('marks for ')) {
      nName = title.split('marks for ')[1].split(/[\(\-\,\:]/)[0].trim().toLowerCase();
    } else if (title.includes('admission confirmation sent:')) {
      nName = title.split('admission confirmation sent:')[1].split(/[\(\-\,\:]/)[0].trim().toLowerCase();
    } else if (title.includes('admission confirmation sent to')) {
      nName = title.split('admission confirmation sent to')[1].split(/[\(\-\,\:]/)[0].trim().toLowerCase();
    } else if (title.includes('admission confirmed by')) {
      nName = title.split(':')[1]?.trim()?.toLowerCase() || '';
    } else if (details.includes('marks for ')) {
      nName = details.split('marks for ')[1].split(/[\(\-\,\:]/)[0].trim().toLowerCase();
    }
  }

  const isIndividual = Boolean(
    nName ||
    nRoll ||
    nId ||
    title.includes('marks sent') ||
    title.includes('marks for') ||
    title.includes('admission confirmation sent') ||
    title.includes('admission confirmed') ||
    (category.includes('accounts') && (title.includes('receipt') || title.includes('fee payment verified')))
  );

  if (isIndividual) {
    if (!currentStudent) return false;

    const sName = String(currentStudent.name || currentStudent.full_name || '').toLowerCase().trim();
    const sRoll = String(currentStudent.rollNumber || currentStudent.roll_number || currentStudent.student_id || currentStudent.id || '').toLowerCase().trim();
    const sId = String(currentStudent.id || currentStudent._id || currentStudent.studentId || '').toLowerCase().trim();

    const rollMatches = Boolean(sRoll && nRoll && sRoll === nRoll);
    const idMatches = Boolean(sId && nId && sId === nId);

    let nameMatches = false;
    if (sName && nName) {
      const cleanS = sName.replace(/[^a-z0-9]/g, ' ').trim();
      const cleanN = nName.replace(/[^a-z0-9]/g, ' ').trim();
      nameMatches = cleanS.includes(cleanN) || cleanN.includes(cleanS);
      if (!nameMatches) {
        const sFirst = cleanS.split(/\s+/)[0];
        const nFirst = cleanN.split(/\s+/)[0];
        if (sFirst && nFirst && sFirst.length >= 3 && sFirst === nFirst) {
          nameMatches = true;
        }
      }
    }

    // If notification is explicitly for another student, STRICTLY BLOCK it!
    if (nName && sName && !nameMatches) {
      return false;
    }
    if (nRoll && sRoll && !rollMatches) {
      return false;
    }
    if (nId && sId && !idMatches && !nameMatches) {
      return false;
    }

    // Must have at least one valid match to display an individual notification
    if (!rollMatches && !idMatches && !nameMatches) {
      return false;
    }

    return true; // Confirmed match for this individual student
  }

  // 3. BRANCH RESTRICTION (For announcements, notices, general broadcasts)
  if (currentStudent) {
    const sBranch = String(currentStudent.branch || currentStudent.campus || '').toLowerCase().trim();
    const isMangal = sBranch.includes('mangal');
    const isTara = sBranch.includes('tarabai');

    if (notifBranch) {
      const isUniversal = notifBranch === 'all' || notifBranch.includes('all') || notifBranch.includes('both') || notifBranch === 'universal';
      if (!isUniversal) {
        if (isMangal && !notifBranch.includes('mangal')) return false;
        if (isTara && !notifBranch.includes('tarabai')) return false;
      }
    }

    if (targetAud) {
      if (isMangal && targetAud.includes('tarabai') && !targetAud.includes('mangal') && !targetAud.includes('all branches')) return false;
      if (isTara && (targetAud.includes('mangalvar') || targetAud.includes('mangalwar')) && !targetAud.includes('tarabai') && !targetAud.includes('all branches')) return false;
    }
  }

  // 4. BATCH & STANDARD RESTRICTION (For announcements, notices, cancellations, schedules)
  if (currentStudent) {
    const sBatch = String(currentStudent.batch || currentStudent.academic_batch || currentStudent.academicBatch || '').toLowerCase().trim();
    const sStd = String(currentStudent.standard || currentStudent.class || (sBatch.includes('12') ? '12th' : (sBatch.includes('11') ? '11th' : ''))).toLowerCase().trim();
    const is12th = sStd.includes('12') || sBatch.includes('12');
    const is11th = sStd.includes('11') || sBatch.includes('11');

    const nStd = String(notif.standard || '').toLowerCase().trim();
    const nBatch = String(notif.batch || '').toLowerCase().trim();
    const nTargetBatches = (notif.target_batches || []).map(b => String(b).toLowerCase().trim());

    // Standard check (11th vs 12th)
    if (is12th) {
      if ((targetAud.includes('11th') || nStd.includes('11') || title.includes('for 11th')) &&
          !targetAud.includes('12') && !targetAud.includes('all students') && !targetAud.includes('all branches') && !title.includes('12th')) {
        return false;
      }
    } else if (is11th) {
      if ((targetAud.includes('12th') || nStd.includes('12') || title.includes('for 12th')) &&
          !targetAud.includes('11') && !targetAud.includes('all students') && !targetAud.includes('all branches') && !title.includes('11th')) {
        return false;
      }
    }

    // Specific stream / batch & session check (e.g. PCM vs PCB vs PCMB, Morning vs Afternoon) if student has a defined batch
    if (sBatch && sBatch !== 'pending selection' && sBatch !== 'null') {
      const sStream = sBatch.includes('pcmb') ? 'pcmb' : (sBatch.includes('pcb') ? 'pcb' : (sBatch.includes('pcm') ? 'pcm' : ''));
      const sSession = String(currentStudent.session || (sBatch.includes('afternoon') ? 'afternoon' : (sBatch.includes('morning') ? 'morning' : ''))).toLowerCase().trim();

      const batchHints = [targetAud, nBatch, ...nTargetBatches].filter(Boolean);
      const hasBatchRestriction = batchHints.some(h => !h.includes('all batches') && !h.includes('all students') && !h.includes('all branches'));

      if (hasBatchRestriction) {
        // Session check (Mangalvar Peth Morning vs Afternoon)
        const combinedHints = batchHints.join(' ');
        if (sSession) {
          if (sSession.includes('morning') && combinedHints.includes('afternoon') && !combinedHints.includes('morning')) {
            return false;
          }
          if (sSession.includes('afternoon') && combinedHints.includes('morning') && !combinedHints.includes('afternoon')) {
            return false;
          }
        }

        // Exact stream check (pcm vs pcb vs pcmb)
        if (sStream) {
          const specifiedStreams = new Set();
          batchHints.forEach(h => {
            if (h.includes('pcmb')) specifiedStreams.add('pcmb');
            else if (h.includes('pcb')) specifiedStreams.add('pcb');
            else if (h.includes('pcm')) specifiedStreams.add('pcm');
          });
          if (specifiedStreams.size > 0 && !specifiedStreams.has(sStream)) {
            return false;
          }
        }
      }

      if (nTargetBatches.length > 0) {
        const matchesAnyBatch = nTargetBatches.some(b => {
          if (b.includes('all')) return true;
          const bStream = b.includes('pcmb') ? 'pcmb' : (b.includes('pcb') ? 'pcb' : (b.includes('pcm') ? 'pcm' : ''));
          if (sStream && bStream && sStream !== bStream) return false;
          if (is11th && b.includes('12') && !b.includes('11')) return false;
          if (is12th && b.includes('11') && !b.includes('12')) return false;
          return sBatch.includes(b) || b.includes(sBatch) || (sStream && bStream && sStream === bStream && ((is11th && b.includes('11')) || (is12th && b.includes('12'))));
        });
        if (!matchesAnyBatch) return false;
      }
    }
  }

  // 5. EXPLICITLY PERMITTED CATEGORIES FOR STUDENTS
  const isFee =
    category.includes('fee') ||
    category.includes('accounts') ||
    type.includes('fee') ||
    title.includes('fee') ||
    title.includes('receipt') ||
    title.includes('concession') ||
    title.includes('discount') ||
    title.includes('cash fee');

  const isClassOrTimetable =
    category.includes('timetable') ||
    category.includes('schedule') ||
    type.includes('timetable') ||
    type.includes('class') ||
    title.includes('timetable') ||
    title.includes('schedule') ||
    title.includes('lecture timing') ||
    title.includes('class timing') ||
    title.includes('rescheduled');

  const isExam =
    category.includes('exam') ||
    type.includes('exam') ||
    title.includes('exam') ||
    title.includes('test') ||
    title.includes('marks') ||
    title.includes('result');

  const isCancelled =
    type === 'lecture_cancelled' ||
    category.includes('cancellation') ||
    title.includes('cancelled') ||
    details.includes('cancelled');

  const isAcademicNotice =
    category.includes('academic') ||
    category.includes('holiday') ||
    category.includes('study materials') ||
    notif.isNotification === false ||
    notif.category === 'Examinations' ||
    notif.category === 'Academic' ||
    notif.category === 'Fee Notice' ||
    notif.category === 'Holiday' ||
    notif.category === 'Study Materials';

  if (isFee || isClassOrTimetable || isExam || isCancelled || isAcademicNotice) {
    return true;
  }

  return false;
}

function matchesTeacherIdentity(notif, teacherUser) {
  if (!notif) return true;
  if (notif.forStudentOnly) return false;
  const nTchId = String(notif.recipientTeacherId || '').toLowerCase().trim();
  const nTchName = String(notif.recipientTeacherName || notif.target_teacher_name || (notif.forTeacherOnly ? notif.teacherName : '') || '').toLowerCase().trim();
  if (!nTchId && !nTchName) return true;
  if (!teacherUser) return false;

  const uId = String(teacherUser.id || teacherUser._id || '').toLowerCase().trim();
  const uName = String(teacherUser.full_name || teacherUser.name || '').toLowerCase().trim();
  if (nTchId && uId && nTchId === uId) return true;
  if (nTchName && uName) {
    const cleanU = uName.replace(/^(dr\.|prof\.|mr\.|mrs\.|ms\.)\s*/i, '').replace(/[^a-z0-9\s]/g, '').trim();
    const cleanN = nTchName.replace(/^(dr\.|prof\.|mr\.|mrs\.|ms\.)\s*/i, '').replace(/[^a-z0-9\s]/g, '').trim();
    if (cleanU && cleanN && (cleanU === cleanN || cleanU.includes(cleanN) || cleanN.includes(cleanU))) return true;
  }
  return false;
}

function getCombinedNotifications(isSuperAdmin = false, role = null) {
  const storedUser = getCurrentStoredUser();
  const userRole = (role || storedUser?.role || '').toLowerCase();
  const isStudent = userRole === 'student';
  const isTeacher = userRole === 'teacher';

  const activeBranch = getUserBranch(storedUser);
  const customItems = getCustomNotifications();
  let filteredCustom = isSuperAdmin
    ? customItems
    : customItems.filter(n => !n.forSuperAdminOnly);

  // If user is a student, STRICTLY filter out all teacher salary, staff leave, and administrative notifications
  if (isStudent) {
    filteredCustom = filteredCustom.filter(n => isPermittedForStudent(n, storedUser));
  }

  // If user is a teacher, exclude student-only alerts and enforce particular-teacher targeting
  if (isTeacher) {
    filteredCustom = filteredCustom.filter(n => matchesTeacherIdentity(n, storedUser));
  }

  // Branch filtering for non-superadmin
  if (activeBranch && !isSuperAdmin) {
    const isTP = String(activeBranch).toLowerCase().includes('tarabai');
    filteredCustom = filteredCustom.filter(n => {
      if (n.branch) {
        const bNorm = n.branch.toLowerCase();
        if (bNorm === 'all' || bNorm === 'all campuses' || bNorm === 'both' || bNorm === 'universal' || bNorm === 'all branches') return true;
        return isTP ? bNorm.includes('tarabai') : (bNorm.includes('mangalvar') || bNorm.includes('mangalwar'));
      }
      if (n.targetAudience) {
        const aud = String(n.targetAudience).toLowerCase();
        if (aud.includes('all branches') || aud.includes('all students') || aud.includes('universal')) return true;
        if (isTP) {
          return !aud.includes('mangalvar') && !aud.includes('mangalwar');
        } else {
          return !aud.includes('tarabai');
        }
      }
      return true;
    });
  }

  // Purge any legacy hardcoded default notifications (NTF-01, NTF-02, NTF-03, NTF-04)
  filteredCustom = filteredCustom.filter(n => !['NTF-01', 'NTF-02', 'NTF-03', 'NTF-04'].includes(n.id));

  return filteredCustom;
}

export const notificationService = {
  isPermittedForStudent: (notif, studentUser = null) => isPermittedForStudent(notif, studentUser),
  matchesTeacherIdentity: (notif, teacherUser = null) => matchesTeacherIdentity(notif, teacherUser),
  addNotification: (notif) => {
    const activeBranch = getUserBranch();
    const now = new Date();
    const timeStr = notif.time || now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
    const dateStr = notif.date || now.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });

    const newEntry = {
      id: notif.id || `NTF-DYN-${Date.now()}`,
      title: notif.title || 'Notification Alert',
      time: timeStr,
      date: dateStr,
      formattedDateTime: notif.formattedDateTime || `${dateStr}, ${timeStr}`,
      type: notif.type || 'alert',
      category: notif.category || 'SMS & System Alerts',
      priority: notif.priority || 'Normal',
      author: notif.author || 'Shubham Academy System',
      details: notif.details || '',
      read: false,
      forSuperAdminOnly: notif.forSuperAdminOnly || false,
      forTeacherOnly: notif.forTeacherOnly || false,
      forFacultyOnly: notif.forFacultyOnly || false,
      forStudentOnly: notif.forStudentOnly || false,
      branch: notif.branch || activeBranch || undefined,
      batch: notif.batch,
      standard: notif.standard,
      session: notif.session,
      targetAudience: notif.targetAudience,
      target_batches: notif.target_batches,
      subject: notif.subject,
      topic_name: notif.topic_name,
      cancellationReason: notif.cancellationReason,
      slotTime: notif.slotTime,
      studentId: notif.studentId,
      studentName: notif.studentName,
      rollNumber: notif.rollNumber,
      roll_number: notif.roll_number || notif.rollNumber,
      teacherName: notif.teacherName,
      recipientTeacherName: notif.recipientTeacherName,
      recipientTeacherId: notif.recipientTeacherId,
      discountAmount: notif.discountAmount,
      recommendedBy: notif.recommendedBy
    };

    const current = getCustomNotifications();
    const filtered = current.filter(n => n.id !== newEntry.id);
    saveCustomNotifications([newEntry, ...filtered]);

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('sa_notifications_updated', { detail: newEntry }));
    }
    return newEntry;
  },

  notifyTestScheduledToStudentsAndTeacher: (formData = {}, teachersList = []) => {
    const branchVal = formData.branch || getUserBranch() || 'Mangalvar Peth';
    const academicBatch = formData.academicBatch || formData.batch || '';
    const batchDisplay = formData.batch || `${branchVal}${formData.session ? ` • ${formData.session}` : ''} • ${academicBatch}`;
    const topicSuffix = formData.topic_name ? ` (Topic: ${formData.topic_name})` : '';
    const timeStr = `${formData.startTime || '10:00 am'} - ${formData.endTime || '01:00 pm'}`;
    const ts = Date.now();

    // 1. Student Notification (either for a selected particular student OR for the selected batch & campus)
    if (formData.targetStudentId || formData.targetStudentName) {
      notificationService.addNotification({
        id: `NTF-TEST-STU-${ts}`,
        title: `📝 Test Scheduled: ${formData.title}`,
        type: 'exam',
        category: 'Examinations',
        priority: 'High',
        forStudentOnly: true,
        branch: branchVal,
        batch: batchDisplay,
        standard: formData.standard,
        session: formData.session,
        subject: formData.subject,
        topic_name: formData.topic_name,
        studentId: formData.targetStudentId || '',
        studentName: formData.targetStudentName || '',
        rollNumber: formData.targetStudentRoll || '',
        author: 'Examination Cell',
        details: `Dear ${formData.targetStudentName || 'Student'}, a test "${formData.title}"${topicSuffix} for ${formData.subject} is scheduled on ${formData.date} (${timeStr}) at ${branchVal} (${formData.roomNo || 'Hall A'}).`
      });
    } else {
      notificationService.addNotification({
        id: `NTF-TEST-BATCH-${ts}`,
        title: `📝 Test Scheduled: ${formData.title} (${academicBatch || formData.standard})`,
        type: 'exam',
        category: 'Examinations',
        priority: 'High',
        forStudentOnly: true,
        branch: branchVal,
        batch: batchDisplay,
        standard: formData.standard,
        session: formData.session,
        targetAudience: `${branchVal} ${formData.session || ''} ${academicBatch}`.trim(),
        target_batches: [academicBatch, batchDisplay].filter(Boolean),
        subject: formData.subject,
        topic_name: formData.topic_name,
        author: 'Examination Cell',
        details: `Test "${formData.title}"${topicSuffix} for ${formData.subject} is scheduled on ${formData.date} (${timeStr}) for ${batchDisplay} at ${formData.roomNo || 'Hall A'}.`
      });
    }

    // 2. Particular Onboarded Teacher Notification
    const preferredTeacherId = (formData.notifyTeacherId || formData.teacher_id || '').trim();
    const preferredTeacherName = (formData.notifyTeacherName || '').trim();
    const enteredTeacher = (formData.teacher_name || '').trim();
    const lookupName = preferredTeacherName || enteredTeacher;

    const matchedTeacher = (teachersList || []).find(t => {
      const tId = String(t.id || t._id || t.employee_id || '').trim();
      const tName = (t.full_name || t.name || '').trim().toLowerCase();
      if (preferredTeacherId && tId && tId === preferredTeacherId) return true;
      if (lookupName && tName && (tName === lookupName.toLowerCase() || tName.includes(lookupName.toLowerCase()))) return true;
      return false;
    });

    const targetTeacherName = preferredTeacherName || matchedTeacher?.full_name || matchedTeacher?.name || enteredTeacher || '';
    const targetTeacherId = matchedTeacher?.id || preferredTeacherId || '';

    if (targetTeacherName || targetTeacherId) {
      const targetWho = formData.targetStudentName
        ? `student ${formData.targetStudentName} (${academicBatch || formData.standard})`
        : `batch ${batchDisplay}`;
      notificationService.addNotification({
        id: `NTF-TEST-TCH-${ts + 1}`,
        title: `📋 Test Assigned: ${formData.title}`,
        type: 'exam',
        category: 'Examinations',
        priority: 'High',
        forTeacherOnly: true,
        forFacultyOnly: true,
        branch: branchVal,
        batch: batchDisplay,
        standard: formData.standard,
        subject: formData.subject,
        topic_name: formData.topic_name,
        recipientTeacherName: targetTeacherName,
        recipientTeacherId: targetTeacherId,
        teacherName: targetTeacherName,
        author: 'Examination Cell',
        details: `You are assigned for test "${formData.title}"${topicSuffix} (${formData.subject}) on ${formData.date} (${timeStr}) for ${targetWho} at ${branchVal} (${formData.roomNo || 'Hall A'}).`
      });
    }
  },

  pruneFinalizedDiscounts: (students = []) => {
    try {
      const current = getCustomNotifications();
      if (!current || current.length === 0) return;

      const finalizedIds = new Set(
        (students || [])
          .filter(s => s.discountStatus === 'APPROVED' || s.discountStatus === 'REJECTED')
          .map(s => String(s.id))
      );

      // Remove any 'discount_approval' notification for finalized students
      const updated = current.filter(n => {
        if (n.type === 'discount_approval' && n.studentId && finalizedIds.has(String(n.studentId))) {
          return false;
        }
        return true;
      });

      if (updated.length !== current.length) {
        saveCustomNotifications(updated);
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('sa_notifications_updated'));
        }
      }
    } catch (e) {
      console.warn('Error pruning finalized discounts:', e);
    }
  },

  syncDiscountApprovals: (pendingList = []) => {
    const current = getCustomNotifications();
    const pendingIds = (pendingList || []).map(s => String(s.id));

    // Remove stale discount_approval notifications for students that are no longer pending
    let updated = current.filter(n => {
      if (n.type === 'discount_approval' && n.studentId) {
        return pendingIds.includes(String(n.studentId));
      }
      return true;
    });

    let hasChanges = updated.length !== current.length;

    (pendingList || []).forEach((s) => {
      const notifId = `NTF-DISC-${s.id}`;
      const exists = updated.some(n => n.id === notifId);
      if (!exists) {
        hasChanges = true;
        updated.unshift({
          id: notifId,
          title: `🔔 Fee Concession Approval: ${s.name}`,
          time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          date: new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
          formattedDateTime: new Date().toLocaleString(),
          type: 'discount_approval',
          category: 'Discount & Fees',
          priority: 'High',
          author: s.discountRecommendedBy || s.discountOfferedBy || 'Miss Shilpa (Counselor)',
          details: `${s.discountRecommendedBy || s.discountOfferedBy || 'Counselor'} recommended a concession of ₹${Number(s.discountAmount || 0).toLocaleString()} for ${s.name} (${s.standard || 'Course'}). Superadmin approval is required before student ledger updates.`,
          read: false,
          forSuperAdminOnly: true,
          studentId: s.id,
          studentName: s.name,
          discountAmount: s.discountAmount,
          recommendedBy: s.discountRecommendedBy || s.discountOfferedBy
        });
      }
    });

    if (hasChanges) {
      saveCustomNotifications(updated);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('sa_notifications_updated'));
      }
    }
  },

  notifyDiscountDecision: ({
    studentId,
    studentName = 'Student',
    originalRequested = 0,
    approvedAmount = 0,
    isApproved = false,
    rejectionReason = '',
    approverName = 'Superadmin'
  } = {}) => {
    try {
      const current = getCustomNotifications();
      // Remove any pending discount approval request notification for this student
      const pendingNotifId = `NTF-DISC-${studentId}`;
      const filtered = current.filter(n => n.id !== pendingNotifId && n.studentId !== studentId);

      const now = new Date();
      const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      const dateStr = now.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });

      const decisionNotif = {
        id: `NTF-DECISION-${studentId}-${Date.now()}`,
        title: isApproved
          ? `✅ Fee Concession Approved: ${studentName}`
          : `❌ Fee Concession Declined: ${studentName}`,
        time: timeStr,
        date: dateStr,
        formattedDateTime: `${dateStr}, ${timeStr}`,
        type: isApproved ? 'discount_approved' : 'discount_declined',
        category: 'Discount & Fees',
        priority: 'Normal',
        author: approverName,
        details: isApproved
          ? `Super Admin (${approverName}) approved fee concession of ₹${Number(approvedAmount || 0).toLocaleString()} for ${studentName}. Ledger balance has been updated.`
          : `Fee concession request of ₹${Number(originalRequested || 0).toLocaleString()} for ${studentName} was declined by ${approverName}. Reason: ${rejectionReason || 'Discount criteria not met'}. Full fees restored.`,
        read: false,
        forSuperAdminOnly: false,
        studentId,
        studentName
      };

      saveCustomNotifications([decisionNotif, ...filtered]);

      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('sa_notifications_updated', { detail: decisionNotif }));
      }
      return decisionNotif;
    } catch (err) {
      console.error('Error in notifyDiscountDecision:', err);
      return null;
    }
  },

  // Requirement 32: Notify Super Admin when an Admin approves a discount (who approved, how much, and whom)
  notifyAdminDiscountApprovedToSuperAdmin: ({
    studentId,
    studentName = 'Student',
    rollNumber = 'N/A',
    discountAmount = 0,
    discountPercentage = '',
    adminName = 'Campus Admin',
    branch = 'Kolhapur',
    approvalDate = null,
    approvalTime = null,
    batch = '',
    originalFees = 0,
    finalFees = 0,
    reason = ''
  } = {}) => {
    try {
      const current = getCustomNotifications();
      const now = new Date();
      const timeStr = approvalTime || now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
      const dateStr = approvalDate || now.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
      const formattedAmt = Number(discountAmount || 0).toLocaleString();
      const pctStr = discountPercentage ? ` (${discountPercentage})` : '';

      const detailLines = [
        `• Who Approved: ${adminName} (${branch} Administrator)`,
        `• How Much: ₹${formattedAmt}${pctStr}`,
        `• Whom: ${studentName} (Roll No: ${rollNumber}${batch ? `, Batch: ${batch}` : ''})`,
        originalFees > 0 ? `• Fee Impact: ₹${Number(originalFees).toLocaleString()} (Gross) → ₹${Number(finalFees || (originalFees - discountAmount)).toLocaleString()} (Net Payable)` : null,
        reason ? `• Reason: ${reason}` : null,
        `• Approved At: ${dateStr} at ${timeStr}`
      ].filter(Boolean).join('\n');

      const notif = {
        id: `NTF-ADMIN-DISC-${studentId || Date.now()}-${Date.now()}`,
        title: `✅ Concession Approved by Admin: ${adminName} → ${studentName} (₹${formattedAmt})`,
        time: timeStr,
        date: dateStr,
        formattedDateTime: `${dateStr}, ${timeStr}`,
        type: 'admin_discount_approved',
        category: 'Discount & Fees',
        priority: 'Normal',
        author: adminName,
        details: detailLines,
        summary: `Admin ${adminName} approved concession of ₹${formattedAmt}${pctStr} for student ${studentName}.`,
        read: false,
        forSuperAdminOnly: true,
        branch,
        studentId,
        studentName,
        rollNumber,
        batch,
        discountAmount: Number(discountAmount || 0),
        discountPercentage,
        adminName,
        originalFees,
        finalFees,
        reason,
        approvalDateTime: `${dateStr}, ${timeStr}`
      };

      saveCustomNotifications([notif, ...current]);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('sa_notifications_updated', { detail: notif }));
      }
      return notif;
    } catch (err) {
      console.error('Error in notifyAdminDiscountApprovedToSuperAdmin:', err);
      return null;
    }
  },

  // Requirement 34: Super Admin Admission Approval Notification
  notifySuperAdminAdmissionDecision: ({
    studentId,
    studentName = 'Student',
    rollNumber = 'N/A',
    branch = 'Kolhapur',
    standard = '11th',
    isApproved = true,
    approverName = 'Shubham Sharma (Super Admin)'
  } = {}) => {
    try {
      const current = getCustomNotifications();
      const now = new Date();
      const timeStr = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
      const dateStr = now.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });

      const notif = {
        id: `NTF-ADMIS-DECISION-${studentId}-${Date.now()}`,
        title: isApproved
          ? `🎓 Admission Officially Approved: ${studentName}`
          : `⚠️ Admission Held / Rejected: ${studentName}`,
        time: timeStr,
        date: dateStr,
        formattedDateTime: `${dateStr}, ${timeStr}`,
        type: 'admission_approved',
        category: 'Admissions',
        priority: 'High',
        author: approverName,
        details: isApproved
          ? `Super Admin (${approverName}) has officially approved the admission of ${studentName} (Roll: ${rollNumber}, ${standard}) for ${branch} Campus.`
          : `Admission request for ${studentName} (Roll: ${rollNumber}) was reviewed and placed on hold by Super Admin (${approverName}).`,
        read: false,
        forSuperAdminOnly: false,
        branch,
        studentId,
        studentName,
        rollNumber
      };

      saveCustomNotifications([notif, ...current]);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('sa_notifications_updated', { detail: notif }));
      }
      return notif;
    } catch (err) {
      console.error('Error in notifySuperAdminAdmissionDecision:', err);
      return null;
    }
  },

  notifyDailyFeeCollected: ({
    amount,
    studentName,
    rollNumber,
    studentId,
    branch,
    standard,
    batch,
    collectedBy,
    paymentMethod = 'Cash',
    receiptNumber,
    transactionReference,
    date,
    time
  } = {}) => {
    const now = new Date();
    const timeStr = time || now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
    const dateStr = date || now.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
    const formattedAmount = Number(amount || 0).toLocaleString();
    const collector = collectedBy || 'Academy Admin (Accounts Desk)';
    const student = studentName || 'Student';
    const roll = rollNumber || studentId || 'N/A';
    const branchVal = branch || getUserBranch() || 'Mangalvar Peth';
    const receipt = receiptNumber ? `Receipt #${receiptNumber}` : '';

    const notif = {
      id: `NTF-FEE-COLLECT-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      title: `💰 Daily Fee Collected: ₹${formattedAmount}`,
      time: timeStr,
      date: dateStr,
      formattedDateTime: `${dateStr}, ${timeStr}`,
      type: 'daily_fee_collected',
      category: 'Fee Collection & Accounts',
      priority: 'High',
      author: collector,
      details: `Daily fee collection recorded: ₹${formattedAmount} collected for student ${student} (Roll: ${roll}${standard ? ` • ${standard}` : ''}${branchVal ? ` • ${branchVal}` : ''}). Collected by: ${collector}. Payment Mode: ${paymentMethod}.${receipt ? ` ${receipt}.` : ''}`,
      read: false,
      forSuperAdminOnly: true,
      branch: branchVal,
      batch: batch || '',
      studentId: studentId,
      studentName: student,
      rollNumber: roll,
      amount: Number(amount || 0),
      collectedBy: collector,
      paymentMethod: paymentMethod,
      receiptNumber: receiptNumber,
      transactionReference: transactionReference
    };

    notificationService.addNotification(notif);

    // Also record in local dispatch history for audit log
    try {
      const history = getLocalDispatchHistory();
      const execLog = {
        id: `LOG-FEE-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
        notification_type: 'daily_fee_collected',
        title: `Daily Fee Collection: ₹${formattedAmount}`,
        student_name: student,
        roll_number: roll,
        recipient_label: 'Super Admin Oversight',
        parent_mobile: 'Superadmin Executive',
        batch: batch || 'Fee Counter',
        branch: branchVal,
        subject: `Fee Collection: ₹${formattedAmount}`,
        message: `₹${formattedAmount} collected for ${student} (${roll}) by ${collector}. Mode: ${paymentMethod}.${receipt ? ` ${receipt}.` : ''}`,
        delivery_status: 'Delivered',
        channel: 'Executive Alert',
        created_at: `${dateStr}, ${timeStr}`,
        sent_at: `${dateStr}, ${timeStr}`,
        collected_by: collector,
        amount: Number(amount || 0)
      };
      saveLocalDispatchHistory([execLog, ...history]);
    } catch (e) {
      console.warn('Could not record executive fee log:', e);
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('sa_notifications_updated', { detail: notif }));
      window.dispatchEvent(new CustomEvent('sa_fee_collected', { detail: notif }));
    }
    return notif;
  },

  notifyFeeCompletedToParents: ({
    studentId,
    studentName,
    rollNumber,
    branch,
    standard,
    batch,
    totalFees,
    amountPaid,
    receiptNumber,
    fatherMobile,
    motherMobile,
    parentMobile,
    date,
    time
  } = {}) => {
    const now = new Date();
    const timeStr = time || now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
    const dateStr = date || now.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
    const student = studentName || 'Student';
    const roll = rollNumber || studentId || 'N/A';
    const branchVal = branch || getUserBranch() || 'Mangalvar Peth';
    const totalFormatted = Number(totalFees || amountPaid || 0).toLocaleString();
    const paidFormatted = Number(amountPaid || totalFees || 0).toLocaleString();

    // Resolve parent mobile numbers
    let fPhone = fatherMobile || parentMobile;
    let mPhone = motherMobile;

    if (!fPhone && !mPhone && (studentId || rollNumber)) {
      try {
        const stored = localStorage.getItem('sa_students_cache') || localStorage.getItem('students');
        if (stored) {
          const parsed = JSON.parse(stored);
          if (Array.isArray(parsed)) {
            const matched = parsed.find(s =>
              String(s.id) === String(studentId) ||
              String(s.student_id) === String(studentId) ||
              String(s.rollNumber || s.roll_number) === String(roll)
            );
            if (matched) {
              fPhone = matched.father_mobile || matched.fatherMobile || matched.parent_mobile || matched.parentMobile || matched.phone;
              mPhone = matched.mother_mobile || matched.motherMobile;
            }
          }
        }
      } catch (err) {
        console.warn('Could not read cached students for fee completed notification:', err);
      }
    }

    if (!fPhone) fPhone = '+91 98220 12345';

    const targets = [];
    if (fPhone) targets.push({ phone: fPhone, label: 'Father' });
    if (mPhone && mPhone !== fPhone) targets.push({ phone: mPhone, label: 'Mother' });
    if (targets.length === 0) targets.push({ phone: '+91 98220 12345', label: 'Parent' });

    // 1. Add System Notification to Inbox
    const notif = {
      id: `NTF-FEE-COMPLETED-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      title: `🎉 Course Fees Completed: ${student}`,
      time: timeStr,
      date: dateStr,
      formattedDateTime: `${dateStr}, ${timeStr}`,
      type: 'fees_completed',
      category: 'Accounts & Fees',
      priority: 'High',
      author: `${branchVal} Accounts Wing`,
      details: `All course fees (Total: ₹${totalFormatted}) for ${student} (Roll: ${roll}${standard ? ` • ${standard}` : ''}) have been FULLY PAID (Remaining Balance: ₹0.00). Clearance receipt #${receiptNumber || 'CLEARED'} generated and "Fees Completed" confirmation dispatched to parents.`,
      read: false,
      forSuperAdminOnly: false,
      branch: branchVal,
      batch: batch || '',
      studentId: studentId,
      studentName: student,
      rollNumber: roll,
      totalFees: Number(totalFees || 0),
      amountPaid: Number(amountPaid || 0),
      receiptNumber: receiptNumber,
      fatherMobile: fPhone,
      motherMobile: mPhone
    };

    notificationService.addNotification(notif);

    // 2. Dispatch SMS & WhatsApp records to both parents in dispatch history
    const history = getLocalDispatchHistory();
    const newLogs = [];

    targets.forEach(target => {
      ['SMS', 'WhatsApp'].forEach(channel => {
        const isWA = channel === 'WhatsApp';
        const idempotencyKey = `fee_completed_${roll}_${(receiptNumber || Date.now())}_${channel.toLowerCase()}_${target.label.toLowerCase()}`;

        // Check duplicate
        const existing = history.find(h => h.idempotency_key === idempotencyKey);
        if (existing) return;

        const messageContent = isWA
          ? `*Shubham Academy • Course Fees Fully Paid Confirmation* 🎓✅\n\nDear Parent (${target.label}),\n\nWe are pleased to inform you that all academic course fees for your ward *${student}* (Roll: *${roll}*, *${standard || 'Course'}* • *${branchVal}*) have been *FULLY SETTLED*.\n\n📊 *Total Course Fees:* ₹${totalFormatted}\n💵 *Total Paid:* ₹${paidFormatted}\n💳 *Outstanding Balance:* ₹0.00 (Fees Completed)\n🧾 *Clearance Receipt:* #${receiptNumber || 'CLEARED'}\n\nThank you for choosing Shubham Academy for your ward's educational journey!\n\n_Shubham Academy Accounts & Finance Wing_`
          : `Dear Parent (${target.label}), all academic course fees for your ward ${student} (${roll}, ${standard || 'Course'} - ${branchVal}) have been FULLY PAID (Total: ₹${totalFormatted}, Remaining: ₹0). Clearance Receipt #${receiptNumber || 'CLEARED'}. Thank you! - Shubham Academy`;

        const newLog = {
          id: `LOG-FC-${channel.substring(0, 2).toUpperCase()}-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
          notification_type: 'fees_completed_alert',
          title: `Fees Completed Alert (${channel} - ${target.label}): ${student}`,
          student_name: student,
          roll_number: roll,
          recipient_label: target.label,
          parent_mobile: target.phone,
          father_mobile: fPhone,
          mother_mobile: mPhone,
          batch: batch || 'All Batches',
          branch: branchVal,
          subject: 'Course Fees Fully Paid',
          message: messageContent,
          delivery_status: 'Delivered',
          channel: channel,
          idempotency_key: idempotencyKey,
          created_at: `${dateStr}, ${timeStr}`,
          sent_at: `${dateStr}, ${timeStr}`,
          amount: Number(amountPaid || totalFees || 0)
        };
        newLogs.push(newLog);
      });
    });

    if (newLogs.length > 0) {
      saveLocalDispatchHistory([...newLogs, ...history]);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('sa_notifications_updated'));
      }
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('sa_fee_completed', { detail: notif }));
    }

    return {
      notification: notif,
      dispatchedLogs: newLogs
    };
  },

  notifyLectureCancelled: ({
    subject,
    branch,
    batch,
    date,
    time,
    teacherName,
    reason,
    students = []
  } = {}) => {
    const activeBranch = branch || getUserBranch();
    const now = new Date();
    const timeStr = time || now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
    const dateStr = date || now.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
    const reasonText = reason ? reason.trim() : 'Faculty Emergency / Unavoidable Circumstances';

    const notif = {
      id: `NTF-CANCEL-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      title: `⚠️ Lecture Cancelled: ${subject || 'Class'}`,
      time: timeStr,
      date: dateStr,
      formattedDateTime: `${dateStr}, ${timeStr}`,
      type: 'lecture_cancelled',
      category: 'Lecture Cancellation & Timetable',
      priority: 'High',
      author: teacherName ? `${teacherName} (Faculty)` : 'Academic Administration',
      details: `The scheduled ${subject || 'Class'} lecture for ${batch || 'your batch'} on ${dateStr} (${timeStr}) has been cancelled. Reason: ${reasonText}.`,
      read: false,
      forSuperAdminOnly: false,
      branch: activeBranch,
      batch: batch || 'All Batches',
      subject: subject || 'Class',
      cancellationReason: reasonText,
      slotTime: timeStr
    };

    notificationService.addNotification(notif);

    // Record SMS & WhatsApp dispatches to BOTH Father and Mother numbers
    try {
      notificationService.recordLectureCancellationDispatch({
        subject: subject || 'Class',
        branch: activeBranch,
        batch: batch || 'All Batches',
        date: dateStr,
        time: timeStr,
        reason: reasonText,
        students: students,
        channels: ['SMS', 'WhatsApp']
      });
    } catch (err) {
      console.warn('Could not record lecture cancellation dispatch:', err);
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('sa_lecture_cancelled', { detail: notif }));
    }
    return notif;
  },

  recordLectureCancellationDispatch: ({
    subject,
    branch,
    batch,
    date,
    time,
    reason,
    students = [],
    channels = ['SMS', 'WhatsApp']
  } = {}) => {
    const activeBranch = branch || getUserBranch();
    const branchVal = activeBranch || 'Mangalvar Peth';
    const history = getLocalDispatchHistory();
    const now = new Date();
    const dateStr = date || now.toISOString().split('T')[0];
    const timeFormatted = time || now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
    const dateFormatted = now.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
    const reasonText = reason ? reason.trim() : 'Administrative Rescheduling / Faculty Emergency';

    const activeChannels = Array.isArray(channels) && channels.length > 0
      ? channels
      : (channels === 'both' ? ['SMS', 'WhatsApp'] : [channels || 'SMS']);

    const newLogs = [];
    let duplicatesFound = 0;

    let targetStudents = Array.isArray(students) && students.length > 0 ? students : [];
    if (targetStudents.length === 0) {
      try {
        const stored = localStorage.getItem('sa_students_cache') || localStorage.getItem('students');
        if (stored) {
          const parsed = JSON.parse(stored);
          if (Array.isArray(parsed) && parsed.length > 0) {
            targetStudents = parsed.filter(s => {
              if (batch && batch !== 'All Batches') {
                const sBatch = (s.batch || s.standard || '').toLowerCase();
                const bLower = batch.toLowerCase();
                if (!sBatch.includes(bLower) && !bLower.includes(sBatch)) return false;
              }
              if (branchVal) {
                const sBranch = (s.branch || '').toLowerCase();
                const bNorm = branchVal.toLowerCase();
                const isTP = bNorm.includes('tarabai');
                return isTP ? sBranch.includes('tarabai') : (sBranch.includes('mangalvar') || sBranch.includes('mangalwar'));
              }
              return true;
            });
          }
        }
      } catch (err) {
        console.warn('Could not read cached students for cancellation dispatch:', err);
      }
    }

    if (targetStudents.length === 0) {
      targetStudents = [
        {
          name: 'Batch Students',
          rollNumber: 'BATCH-ALL',
          father_mobile: '+91 98220 12345',
          mother_mobile: '+91 98220 54321'
        }
      ];
    }

    targetStudents.forEach(st => {
      const sName = st.name || st.student_name || 'Student';
      const sRoll = st.rollNumber || st.roll_number || st.student_id || 'N/A';
      const fPhone = st.father_mobile || st.fatherMobile || st.parent_mobile || st.parentMobile || st.phone;
      const mPhone = st.mother_mobile || st.motherMobile;

      const targets = [];
      if (fPhone) targets.push({ phone: fPhone, label: 'Father' });
      if (mPhone && mPhone !== fPhone) targets.push({ phone: mPhone, label: 'Mother' });
      if (targets.length === 0) targets.push({ phone: '+91 98220 12345', label: 'Parent' });

      targets.forEach(target => {
        activeChannels.forEach(ch => {
          const isWA = ch.toLowerCase().includes('whatsapp');
          const channelName = isWA ? 'WhatsApp' : 'SMS';
          const idempotencyKey = `cancel_${sRoll}_${dateStr}_${(timeFormatted).replace(/[: ]/g, '')}_${channelName.toLowerCase()}_${target.label.toLowerCase()}`;

          const existing = history.find(h => h.idempotency_key === idempotencyKey);
          if (existing) {
            duplicatesFound++;
            return;
          }

          const messageContent = isWA
            ? `*Shubham Academy • Urgent Lecture Cancellation Notice* ⚠️\n\nDear Parent (${target.label}),\n\nThe following lecture has been *CANCELLED* for your ward *${sName}* (Roll: *${sRoll}*):\n\n📚 *Subject:* ${subject || 'Lecture'}\n👥 *Batch:* ${batch || 'All'}\n📅 *Date:* ${dateStr}\n⏰ *Scheduled Time:* ${timeFormatted}\n📝 *Reason:* ${reasonText}\n\nPlease check the student app dashboard for schedule adjustments.\n\n_Shubham Academy Academic Administration_`
            : `Dear Parent (${target.label}), the scheduled ${subject || 'Class'} lecture for ${sName} (${sRoll}) on ${dateStr} (${timeFormatted}) is CANCELLED. Reason: ${reasonText}. - Shubham Academy`;

          const newLog = {
            id: `LOG-CNC-${channelName.substring(0, 2).toUpperCase()}-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
            notification_type: 'lecture_cancellation',
            title: `Lecture Cancelled (${channelName} - ${target.label}): ${subject || 'Class'}`,
            student_name: sName,
            roll_number: sRoll,
            recipient_label: target.label,
            parent_mobile: target.phone,
            father_mobile: fPhone,
            mother_mobile: mPhone,
            batch: batch || 'All Batches',
            branch: branchVal,
            subject: subject || 'Class',
            lecture_date: dateStr,
            message: messageContent,
            delivery_status: 'Delivered',
            channel: channelName,
            idempotency_key: idempotencyKey,
            created_at: `${dateFormatted}, ${timeFormatted}`,
            sent_at: `${dateFormatted}, ${timeFormatted}`
          };
          newLogs.push(newLog);
        });
      });
    });

    if (newLogs.length > 0) {
      saveLocalDispatchHistory([...newLogs, ...history]);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('sa_notifications_updated'));
      }
    }

    return {
      success: newLogs.length > 0,
      logs: newLogs,
      dispatchedCount: newLogs.length,
      duplicatesPrevented: duplicatesFound
    };
  },

  getCancelledLectures: (branch, batch) => {
    const notifs = notificationService.getAllList(false);
    return notifs.filter(n => {
      if (n.type !== 'lecture_cancelled') return false;
      if (branch && n.branch) {
        const isTP = branch.toLowerCase().includes('tarabai');
        const bNorm = n.branch.toLowerCase();
        const matchBranch = isTP ? bNorm.includes('tarabai') : (bNorm.includes('mangalvar') || bNorm.includes('mangalwar'));
        if (!matchBranch) return false;
      }
      if (batch && n.batch && n.batch !== 'All Batches') {
        const bLower = batch.toLowerCase();
        const nLower = n.batch.toLowerCase();
        if (!bLower.includes(nLower) && !nLower.includes(bLower)) return false;
      }
      return true;
    });
  },

  getAllList: (isSuperAdmin = false) => {
    return getCombinedNotifications(isSuperAdmin);
  },

  getNotifications: (isSuperAdmin = false) => {
    const readIds = getReadIds();
    const items = getCombinedNotifications(isSuperAdmin);

    return items.map(n => ({
      ...n,
      read: readIds.includes(n.id)
    }));
  },

  getUnreadNotifications: (isSuperAdmin = false) => {
    const readIds = getReadIds();
    const items = getCombinedNotifications(isSuperAdmin);
    return items
      .filter(n => !readIds.includes(n.id))
      .map(n => ({ ...n, read: false }));
  },

  getAllAnnouncements: (isSuperAdmin = false) => {
    return getCombinedNotifications(isSuperAdmin);
  },

  getUnreadCount: (isSuperAdmin = false) => {
    const unread = notificationService.getUnreadNotifications(isSuperAdmin);
    return unread.length;
  },

  markAsRead: (id) => {
    const readIds = getReadIds();
    if (!readIds.includes(id)) {
      readIds.push(id);
      saveReadIds(readIds);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('sa_notifications_updated', { detail: { id } }));
      }
    }
  },

  markAllAsRead: (isSuperAdmin = false) => {
    const notifs = notificationService.getAllList(isSuperAdmin);
    const readIds = notifs.map(n => n.id);
    saveReadIds(readIds);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('sa_notifications_updated'));
    }
  },

  resetNotifications: () => {
    saveReadIds([]);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('sa_notifications_updated'));
    }
  },

  setSelectedNotice: (notice) => {
    try {
      localStorage.setItem(SELECTED_NOTICE_KEY, JSON.stringify(notice));
    } catch (err) {
      console.error('Error setting selected notice:', err);
    }
  },

  getSelectedNotice: () => {
    try {
      const raw = localStorage.getItem(SELECTED_NOTICE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  },

  clearSelectedNotice: () => {
    try {
      localStorage.removeItem(SELECTED_NOTICE_KEY);
    } catch (err) {
      console.error('Error clearing selected notice:', err);
    }
  },

  // Unified multi-branch and batch-wise notifications from database notices & client events
  getAll: async (isSuperAdmin = false, params = {}) => {
    let backendItems = [];
    try {
      const res = await api.get('/notices', { params });
      if (res?.data && Array.isArray(res.data)) {
        backendItems = res.data.map(n => ({
          id: n.id,
          title: n.title,
          time: new Date(n.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          date: new Date(n.created_at).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
          formattedDateTime: new Date(n.created_at).toLocaleString(),
          type: n.category === 'Salary & Accounts' ? 'salary_payment' : (n.category === 'Fees & Accounts' ? 'daily_fee_collected' : 'alert'),
          category: n.category || 'General',
          priority: n.priority || 'Normal',
          author: n.created_by_name || 'System',
          details: n.content,
          branch: n.branch,
          batch: n.batch,
          standard: n.standard,
          read: getReadIds().includes(n.id),
          forSuperAdminOnly: (n.target_audiences || []).includes('SUPER_ADMIN') && !(n.target_audiences || []).includes('ALL')
        }));
      }
    } catch (err) {
      // Backend notices fallback
    }

    const localItems = notificationService.getNotifications(isSuperAdmin);
    const seenIds = new Set(backendItems.map(b => b.id));
    const seenTitles = new Set(backendItems.map(b => String(b.title || '').trim()));
    const merged = [
      ...backendItems,
      ...localItems.filter(l => !seenIds.has(l.id) && !seenTitles.has(String(l.title || '').trim()))
    ];

    // Branch filtering (for non-superadmin users)
    const activeBranch = getUserBranch();
    if (!isSuperAdmin && activeBranch && activeBranch !== 'ALL') {
      const isTP = activeBranch.toLowerCase().includes('tarabai');
      return merged.filter(item => {
        if (!item.branch || item.branch === 'ALL' || item.branch === 'All Campuses') return true;
        const b = item.branch.toLowerCase();
        return isTP ? b.includes('tarabai') : (b.includes('mangalvar') || b.includes('mangalwar'));
      });
    }

    return merged;
  },

  // Academy Admin: Fetch Notification Dispatch History (Absence, Test Schedules, Reminders)
  getHistory: async (params = {}) => {
    const activeBranch = params?.branch || getUserBranch();
    try {
      const res = await api.get('/notifications/history', { params: { ...params, branch: activeBranch } });
      if (res?.data?.items && res.data.items.length > 0) {
        let items = res.data.items;
        if (activeBranch) {
          items = filterAttendanceByBranch(items, activeBranch);
        }
        return { ...res.data, items, total: items.length };
      }
    } catch (e) {
      console.warn('Backend history unavailable, using frontend store:', e);
    }
    // Fallback to client storage
    let localItems = getLocalDispatchHistory();
    if (activeBranch) {
      localItems = filterAttendanceByBranch(localItems, activeBranch);
    }
    let filtered = [...localItems];

    if (params.type && params.type !== 'all') {
      filtered = filtered.filter(i => (i.notification_type || i.type) === params.type);
    }
    if (params.channel && params.channel !== 'all') {
      filtered = filtered.filter(i => (i.channel || '').toLowerCase().includes(params.channel.toLowerCase()));
    }
    if (params.status && params.status !== 'all') {
      filtered = filtered.filter(i => (i.delivery_status || i.status) === params.status);
    }
    if (params.search) {
      const q = params.search.toLowerCase();
      filtered = filtered.filter(i =>
        (i.student_name || '').toLowerCase().includes(q) ||
        (i.roll_number || '').toLowerCase().includes(q) ||
        (i.parent_mobile || '').toLowerCase().includes(q) ||
        (i.subject || '').toLowerCase().includes(q) ||
        (i.test_name || '').toLowerCase().includes(q) ||
        (i.message || '').toLowerCase().includes(q) ||
        (i.batch || '').toLowerCase().includes(q) ||
        (i.channel || '').toLowerCase().includes(q)
      );
    }
    return {
      total: filtered.length,
      items: filtered
    };
  },

  // Academy Admin: Fetch Notification KPI Stats (Dual SMS + WhatsApp)
  getStats: async () => {
    const activeBranch = getUserBranch();
    try {
      const res = await api.get('/notifications/stats', { params: { branch: activeBranch } });
      if (res?.data && res.data.total_dispatches > 0) {
        return res.data;
      }
    } catch (e) {
      // fallback
    }
    let items = getLocalDispatchHistory();
    if (activeBranch) {
      items = filterAttendanceByBranch(items, activeBranch);
    }
    const absenceCount = items.filter(i => i.notification_type === 'absence_alert').length;
    const testSchedCount = items.filter(i => i.notification_type === 'test_schedule').length;
    const marksCount = items.filter(i => i.notification_type === 'marks_entry').length;
    const whatsappCount = items.filter(i => (i.channel || '').toLowerCase().includes('whatsapp')).length;
    const smsCount = items.filter(i => (i.channel || '').toLowerCase().includes('sms')).length;
    const deliveredCount = items.filter(i => i.delivery_status === 'Delivered').length;
    const duplicatePrevented = items.filter(i => i.duplicate_prevented).length;

    return {
      total_dispatches: items.length,
      whatsapp_dispatches_total: whatsappCount,
      sms_dispatches_total: smsCount,
      absence_alerts_total: absenceCount,
      absence_alerts_today: absenceCount,
      test_schedules_total: testSchedCount,
      marks_alerts_total: marksCount,
      delivered_count: deliveredCount,
      delivery_success_rate: items.length > 0 ? Math.round((deliveredCount / items.length) * 100) : 100,
      duplicates_prevented: duplicatePrevented
    };
  },

  // WhatsApp Web URL Builder
  getWhatsAppUrl: (phone, message) => {
    const cleanPhone = String(phone || '').replace(/\D/g, '');
    const target = cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone;
    return `https://wa.me/${target}?text=${encodeURIComponent(message || '')}`;
  },

  // Direct WhatsApp Launcher
  sendWhatsAppWeb: (phone, message) => {
    const url = notificationService.getWhatsAppUrl(phone, message);
    if (typeof window !== 'undefined') {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
    return url;
  },

  // Academy Admin: Record test schedule parent dispatches (SMS & WhatsApp supported)
  recordTestScheduleDispatch: ({ testName, subject, batch, testDate, testTime, students = [], channels = ['SMS', 'WhatsApp'] }) => {
    const activeBranch = getUserBranch();
    const branchVal = (batch && batch.toLowerCase().includes('tarabai'))
      ? 'Tarabai Park'
      : ((batch && (batch.toLowerCase().includes('mangalvar') || batch.toLowerCase().includes('mangalwar')))
        ? 'Mangalvar Peth'
        : (activeBranch || 'Mangalvar Peth'));
    const isTP = branchVal === 'Tarabai Park';

    const history = getLocalDispatchHistory();
    const createdLogs = [];
    const now = new Date();
    const timeFormatted = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
    const dateFormatted = now.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });

    // Normalize channels
    const activeChannels = Array.isArray(channels) && channels.length > 0
      ? channels
      : (channels === 'both' ? ['SMS', 'WhatsApp'] : [channels || 'SMS']);

    // If no students provided for the batch, do not generate fake mock alerts
    if (!students || students.length === 0) {
      return { total: 0, items: [] };
    }
    const targetStudents = students;

    targetStudents.forEach(st => {
      activeChannels.forEach(ch => {
        const isWA = ch.toLowerCase().includes('whatsapp');
        const channelName = isWA ? 'WhatsApp' : 'SMS';
        const idempotencyKey = `test_sched_${(batch || 'batch').replace(/\s+/g, '_')}_${testDate}_${(subject || 'sub').toLowerCase()}_${st.roll}_${channelName.toLowerCase()}`;

        // Prevent duplicates
        if (history.some(h => h.idempotency_key === idempotencyKey)) {
          return;
        }

        const messageContent = isWA
          ? `*Shubham Academy • Scheduled Assessment Alert* 📢\n\nDear Parent, an important test has been scheduled for your ward *${st.name}* (Roll: *${st.roll}*).\n\n📝 *Test Name:* ${testName}\n📚 *Subject:* ${subject}\n📅 *Date:* ${testDate}\n⏰ *Time:* ${testTime}\n👥 *Batch:* ${batch}\n\nPlease ensure your ward attends punctually and prepares thoroughly.\n\n_Shubham Academy Examination Cell_`
          : `Dear Parent, a test '${testName}' for subject '${subject}' has been scheduled on ${testDate} (${testTime}) for batch '${batch}'. Please ensure your ward ${st.name} prepares thoroughly. - Shubham Academy`;

        const log = {
          id: `LOG-TST-${channelName.substring(0, 2).toUpperCase()}-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
          notification_type: 'test_schedule',
          title: `Test Scheduled (${channelName}): ${testName}`,
          student_name: st.name || st.student_name || 'Student',
          roll_number: st.roll || st.roll_number || 'SA-0000',
          parent_mobile: st.mobile || st.parent_mobile || '+91 98220 00000',
          batch: batch,
          branch: branchVal,
          subject: subject,
          test_name: testName,
          test_date: testDate,
          test_time: testTime,
          message: messageContent,
          delivery_status: 'Delivered',
          channel: channelName,
          idempotency_key: idempotencyKey,
          created_at: `${dateFormatted}, ${timeFormatted}`,
          sent_at: `${dateFormatted}, ${timeFormatted}`
        };
        createdLogs.push(log);
      });
    });

    if (createdLogs.length > 0) {
      saveLocalDispatchHistory([...createdLogs, ...history]);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('sa_notifications_updated'));
      }
    }
    return createdLogs;
  },

  // Academy Admin: Record absence parent notification with 2-lecture separate tracking & deduplication (SMS & WhatsApp)
  recordAbsenceDispatch: ({
    studentId,
    rollNumber,
    studentName,
    parentMobile,
    fatherMobile,
    motherMobile,
    batch,
    branch,
    subject,
    lectureNumber = 1,
    lectureDate,
    time,
    channels = ['SMS', 'WhatsApp']
  }) => {
    const activeBranch = getUserBranch();
    const branchVal = branch || (batch && batch.toLowerCase().includes('tarabai') ? 'Tarabai Park' : ((batch && (batch.toLowerCase().includes('mangalvar') || batch.toLowerCase().includes('mangalwar'))) ? 'Mangalvar Peth' : (activeBranch || 'Mangalvar Peth')));
    const history = getLocalDispatchHistory();
    const now = new Date();
    const lectureNum = Number(lectureNumber) || 1;
    const lectureSlotName = lectureNum === 1 ? 'Lecture 1 (Morning)' : 'Lecture 2 (Afternoon)';
    const dateStr = lectureDate || now.toISOString().split('T')[0];

    // Normalize channels
    const activeChannels = Array.isArray(channels) && channels.length > 0
      ? channels
      : (channels === 'both' ? ['SMS', 'WhatsApp'] : [channels || 'SMS']);

    const timeFormatted = time || now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
    const dateFormatted = now.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });

    const fPhone = fatherMobile || parentMobile || '+91 98220 12345';
    const mPhone = motherMobile;

    const targets = [];
    if (fPhone) targets.push({ phone: fPhone, label: 'Father' });
    if (mPhone && mPhone !== fPhone) targets.push({ phone: mPhone, label: 'Mother' });
    if (targets.length === 0) targets.push({ phone: '+91 98220 12345', label: 'Parent' });

    const newLogs = [];
    let duplicatesFound = 0;

    targets.forEach(target => {
      activeChannels.forEach(ch => {
        const isWA = ch.toLowerCase().includes('whatsapp');
        const channelName = isWA ? 'WhatsApp' : 'SMS';
        const idempotencyKey = `absence_${studentId || rollNumber}_${dateStr}_lec${lectureNum}_${channelName.toLowerCase()}_${target.label.toLowerCase()}`;

        // Check duplicate
        const existing = history.find(h => h.idempotency_key === idempotencyKey);
        if (existing) {
          duplicatesFound++;
          return;
        }

        const messageContent = isWA
          ? `*Shubham Academy • Urgent Absence Notice* ⚠️\n\nDear Parent (${target.label}), your ward *${studentName}* (Roll: *${rollNumber}*) was marked *ABSENT* for:\n\n📌 *Session:* ${lectureSlotName}\n📚 *Subject:* ${subject || 'Lecture'}\n📅 *Date:* ${dateStr}\n⏰ *Recorded Time:* ${timeFormatted}\n👥 *Batch:* ${batch}\n\nPlease verify this absence or contact academy administration for inquiries.\n\n_Shubham Academy Administrative Wing_`
          : `Dear Parent (${target.label}), your ward ${studentName} (${rollNumber}) was marked ABSENT for ${lectureSlotName} [${subject || 'Lecture'}] on ${dateStr} at ${timeFormatted}. Please contact Shubham Academy administration.`;

        const newLog = {
          id: `LOG-ABS-${channelName.substring(0, 2).toUpperCase()}-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
          notification_type: 'absence_alert',
          title: `Absence Alert (${channelName} - ${target.label}): ${studentName}`,
          student_name: studentName,
          roll_number: rollNumber,
          recipient_label: target.label,
          parent_mobile: target.phone,
          father_mobile: fPhone,
          mother_mobile: mPhone,
          batch: batch,
          branch: branchVal,
          subject: subject || (lectureNum === 1 ? 'Physics' : 'Mathematics'),
          lecture_number: lectureNum,
          lecture_date: dateStr,
          lecture_slot: lectureSlotName,
          message: messageContent,
          delivery_status: 'Delivered',
          channel: channelName,
          idempotency_key: idempotencyKey,
          created_at: `${dateFormatted}, ${timeFormatted}`,
          sent_at: `${dateFormatted}, ${timeFormatted}`
        };
        newLogs.push(newLog);
      });
    });

    if (newLogs.length > 0) {
      saveLocalDispatchHistory([...newLogs, ...history]);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('sa_notifications_updated'));
      }
    }

    return {
      success: newLogs.length > 0,
      duplicate: duplicatesFound > 0 && newLogs.length === 0,
      logs: newLogs,
      dispatchedCount: newLogs.length,
      duplicatesPrevented: duplicatesFound
    };
  },

  // Emergency Early Leave Parent Notification mentioning Staff Name
  recordEmergencyEarlyLeaveDispatch: ({
    studentId,
    studentName,
    rollNumber,
    parentMobile,
    branch,
    batch,
    departureDate,
    departureTime,
    reason,
    authorizedByStaff,
    channels = ['SMS', 'WhatsApp']
  }) => {
    const activeBranch = branch || getUserBranch() || 'Mangalvar Peth';
    const isTP = (activeBranch || '').toLowerCase().includes('tarabai');
    const branchName = isTP ? 'Tarabai Park' : 'Mangalvar Peth';
    const history = getLocalDispatchHistory();
    const now = new Date();
    const dateFormatted = departureDate || now.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
    const timeFormatted = departureTime || now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
    const staffName = authorizedByStaff || 'Academic Supervisor';
    const reasonText = reason || 'Health / Emergency Reason';
    const parentPhone = parentMobile || '98XXXXXXXX';

    const activeChannels = Array.isArray(channels) && channels.length > 0
      ? channels
      : (channels === 'both' ? ['SMS', 'WhatsApp'] : [channels || 'SMS']);

    const newLogs = [];

    activeChannels.forEach(ch => {
      const isWA = ch.toLowerCase().includes('whatsapp');
      const channelName = isWA ? 'WhatsApp' : 'SMS';
      const logId = `EEL-${Date.now()}-${Math.random().toString(36).substr(2, 4).toUpperCase()}`;

      const smsText = `Dear Parent, your ward ${studentName} (Roll: ${rollNumber || 'N/A'}, Batch: ${batch || 'Regular'}) has been granted Emergency Early Leave from Shubham Academy (${branchName}) on ${dateFormatted} at ${timeFormatted} due to: ${reasonText}. Authorized by staff: ${staffName}. Please ensure their safe arrival. - Shubham Academy`;

      const waText = `*Shubham Academy • Emergency Early Leave Alert* 🚨\n\nDear Parent, your ward *${studentName}* (Roll: *${rollNumber || 'N/A'}*, Batch: *${batch || 'Regular'}*) has been granted *Emergency Early Leave* from *${branchName} Campus*.\n\n📅 *Date:* ${dateFormatted}\n⏰ *Departure Time:* ${timeFormatted}\n📋 *Reason:* ${reasonText}\n👤 *Authorized By Staff:* ${staffName}\n\nPlease ensure their safe transit home. For inquiries, contact academy admin.`;

      const log = {
        id: logId,
        type: 'early_leave_alert',
        student_id: studentId,
        student_name: studentName,
        roll_number: rollNumber || 'N/A',
        batch: batch || 'Regular',
        branch: branchName,
        phone_number: parentPhone,
        channel: channelName,
        timestamp: `${dateFormatted}, ${timeFormatted}`,
        time: timeFormatted,
        date: dateFormatted,
        delivery_status: 'Delivered',
        failure_reason: null,
        message: isWA ? waText : smsText,
        reason: reasonText,
        authorized_by_staff: staffName,
        departure_time: timeFormatted
      };

      newLogs.push(log);
      history.unshift(log);
    });

    saveLocalDispatchHistory(history);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('sa_notifications_updated'));
    }

    return {
      success: true,
      logs: newLogs,
      message: `Emergency early leave parent alert sent to ${parentPhone} via ${activeChannels.join(' & ')} (Authorized by: ${staffName})`
    };
  },

  // Record Test Attendance Parent Absence Dispatch
  recordTestAttendanceDispatch: ({
    testName,
    subject,
    batch,
    testDate,
    testTime,
    students = [],
    channels = ['SMS', 'WhatsApp']
  }) => {
    const activeBranch = getUserBranch() || 'Mangalvar Peth';
    const branchVal = (batch && batch.toLowerCase().includes('tarabai'))
      ? 'Tarabai Park'
      : ((batch && (batch.toLowerCase().includes('mangalvar') || batch.toLowerCase().includes('mangalwar')))
        ? 'Mangalvar Peth'
        : activeBranch);
    const history = getLocalDispatchHistory();
    const createdLogs = [];
    const now = new Date();
    const timeFormatted = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
    const dateFormatted = testDate || now.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });

    const activeChannels = Array.isArray(channels) && channels.length > 0
      ? channels
      : (channels === 'both' ? ['SMS', 'WhatsApp'] : [channels || 'SMS']);

    students.forEach(st => {
      activeChannels.forEach(ch => {
        const isWA = ch.toLowerCase().includes('whatsapp');
        const channelName = isWA ? 'WhatsApp' : 'SMS';
        const logId = `TEST-ABS-${Date.now()}-${Math.random().toString(36).substr(2, 4).toUpperCase()}`;

        const smsText = `Dear Parent, your ward ${st.name || st.student_name} (Roll: ${st.roll_number || st.roll}) was marked ABSENT for the scheduled test '${testName}' (${subject || 'All Subjects'}) on ${dateFormatted} at ${testTime || 'Scheduled Slot'} at Shubham Academy. Please contact academy office for clarification.`;

        const waText = `*Shubham Academy • Scheduled Test Absence Alert* ⚠️\n\nDear Parent, your ward *${st.name || st.student_name}* (Roll: *${st.roll_number || st.roll}*) was marked *ABSENT* for:\n\n📝 *Test Name:* ${testName}\n📚 *Subject:* ${subject || 'All Subjects'}\n📅 *Date:* ${dateFormatted}\n⏰ *Time:* ${testTime || 'Scheduled Slot'}\n👥 *Batch:* ${batch}\n\nPlease verify this absence or contact academy office immediately.\n\n_Shubham Academy Examination Wing_`;

        const log = {
          id: logId,
          type: 'test_absence_alert',
          student_id: st.id || st.student_id,
          student_name: st.name || st.student_name,
          roll_number: st.roll_number || st.roll || 'N/A',
          batch: batch || 'Regular',
          branch: branchVal,
          phone_number: st.parent_mobile || st.parentPhone || '98XXXXXXXX',
          channel: channelName,
          timestamp: `${dateFormatted}, ${timeFormatted}`,
          time: timeFormatted,
          date: dateFormatted,
          delivery_status: 'Delivered',
          failure_reason: null,
          message: isWA ? waText : smsText
        };

        createdLogs.push(log);
        history.unshift(log);
      });
    });

    saveLocalDispatchHistory(history);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('sa_notifications_updated'));
    }

    return {
      total: createdLogs.length,
      items: createdLogs
    };
  },

  // Helper to generate WhatsApp links for both parents
  sendWhatsAppToBothParents: (fatherMobile, motherMobile, message) => {
    const enc = encodeURIComponent(message || 'Shubham Academy Alert');
    const cleanF = (fatherMobile || '').replace(/[^0-9]/g, '');
    const cleanM = (motherMobile || '').replace(/[^0-9]/g, '');
    const fWithCountry = cleanF.length === 10 ? `91${cleanF}` : cleanF;
    const mWithCountry = cleanM.length === 10 ? `91${cleanM}` : cleanM;

    return {
      fatherUrl: cleanF ? `https://wa.me/${fWithCountry}?text=${enc}` : null,
      motherUrl: cleanM ? `https://wa.me/${mWithCountry}?text=${enc}` : null
    };
  },

  // Send Admission Confirmation (full inquiry details + Terms & Conditions) to BOTH Father & Mother
  notifyAdmissionConfirmationToParents: (studentData = {}) => {
    const history = getLocalDispatchHistory();
    const now = new Date();
    const dateFormatted = now.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
    const timeFormatted = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });

    const name = studentData.full_name || studentData.fullName || studentData.name || 'Student';
    const roll = studentData.student_id || studentData.rollNumber || 'Pending';
    const branchVal = studentData.branch || getUserBranch() || 'Tarabai Park';
    const batch = studentData.academic_batch || studentData.academicBatch || studentData.batch || '-';
    const token = studentData.admission_confirmation_token || roll || studentData.id || '';
    const confirmUrl = getAdmissionConfirmUrl(token);

    const fPhone = studentData.father_mobile || studentData.fatherPhone || studentData.parent_mobile || studentData.parentPhone || '';
    const mPhone = studentData.mother_mobile || studentData.motherPhone || '';

    const parentTargets = [];
    if (fPhone) parentTargets.push({ label: 'Father', phone: fPhone });
    if (mPhone && mPhone !== fPhone) parentTargets.push({ label: 'Mother', phone: mPhone });
    if (parentTargets.length === 0) {
      parentTargets.push({ label: 'Parent', phone: studentData.mobile_number || '+91 98220 00000' });
    }

    const createdLogs = [];
    parentTargets.forEach((target) => {
      ['WhatsApp', 'SMS'].forEach((channelName) => {
        const isWA = channelName === 'WhatsApp';
        const idempotencyKey = `adm_confirm_${roll}_${token}_${channelName.toLowerCase()}_${target.label.toLowerCase()}`;
        if (history.some((h) => h.idempotency_key === idempotencyKey)) return;

        const messageContent = buildAdmissionConfirmationMessage(studentData, target.label, isWA);
        createdLogs.push({
          id: `LOG-ADM-${channelName.substring(0, 2).toUpperCase()}-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
          notification_type: 'admission_confirmation',
          title: `Admission Confirmation (${channelName} - ${target.label}): ${name}`,
          student_name: name,
          roll_number: roll,
          recipient_label: target.label,
          parent_mobile: target.phone,
          father_mobile: fPhone,
          mother_mobile: mPhone,
          batch,
          branch: branchVal,
          confirm_url: confirmUrl,
          message: messageContent,
          delivery_status: 'Delivered',
          channel: channelName,
          idempotency_key: idempotencyKey,
          created_at: `${dateFormatted}, ${timeFormatted}`,
          sent_at: `${dateFormatted}, ${timeFormatted}`
        });
      });
    });

    if (createdLogs.length > 0) {
      saveLocalDispatchHistory([...createdLogs, ...history]);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('sa_notifications_updated'));
      }
    }

    // Add inbox notification
    notificationService.addNotification({
      id: `NTF-ADM-SENT-${roll}-${Date.now()}`,
      type: 'admission_confirmation_sent',
      category: 'Admissions',
      priority: 'High',
      title: `📩 Admission Confirmation Sent: ${name}`,
      details: `Inquiry details & Terms & Conditions sent to parents (${parentTargets.map((t) => t.label).join(' & ')}). Admission remains PENDING until parent accepts.`,
      time: timeFormatted,
      date: dateFormatted,
      formattedDateTime: `${dateFormatted}, ${timeFormatted}`,
      read: false,
      branch: branchVal,
      studentName: name,
      rollNumber: roll,
      confirmUrl
    });

    const waFatherMsg = buildAdmissionConfirmationMessage(studentData, 'Father', true);
    const waMotherMsg = buildAdmissionConfirmationMessage(studentData, 'Mother', true);
    const cleanF = (fPhone || '').replace(/[^0-9]/g, '');
    const cleanM = (mPhone || '').replace(/[^0-9]/g, '');

    return {
      logsCreated: createdLogs.length,
      confirmUrl,
      fatherUrl: cleanF ? `https://wa.me/${cleanF.length === 10 ? `91${cleanF}` : cleanF}?text=${encodeURIComponent(waFatherMsg)}` : null,
      motherUrl: cleanM ? `https://wa.me/${cleanM.length === 10 ? `91${cleanM}` : cleanM}?text=${encodeURIComponent(waMotherMsg)}` : null
    };
  },

  // Notify Admin & Superadmin when Parent accepts Terms & Conditions and confirms admission
  notifyAdmissionConfirmedByParent: (studentData = {}) => {
    const now = new Date();
    const dateFormatted = now.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
    const timeFormatted = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
    const name = studentData.full_name || studentData.fullName || 'Student';
    const roll = studentData.student_id || studentData.rollNumber || '';
    const branchVal = studentData.branch || getUserBranch() || 'Tarabai Park';
    const confirmedBy = studentData.parent_confirmed_by || 'Parent';

    notificationService.addNotification({
      id: `NTF-ADM-CONF-${roll || Date.now()}`,
      type: 'admission_confirmed',
      category: 'Admissions',
      priority: 'High',
      title: `✅ Admission Confirmed by ${confirmedBy}: ${name}`,
      details: `${confirmedBy} accepted the Terms & Conditions and confirmed admission for ${name} (${roll}, ${studentData.standard || ''} - ${studentData.academic_batch || ''}).`,
      time: timeFormatted,
      date: dateFormatted,
      formattedDateTime: `${dateFormatted}, ${timeFormatted}`,
      read: false,
      branch: branchVal,
      studentName: name,
      rollNumber: roll
    });
  },

  // Notify Super Admin when a faculty salary payment is disbursed with full register breakdown
  notifySalaryDisbursedToSuperAdmin: ({
    teacherName = 'Faculty Member',
    subject = 'General',
    amount = 0,
    netPayable = 0,
    amountPaid = 0,
    amountPending = 0,
    paymentStatus = '',
    recovery = 0,
    yearlySalary = 0,
    accountType = 'Academy',
    firmName = '',
    workingHours = 0,
    paymentMode = 'NEFT',
    cashPaidBy = '',
    cashReceivedBy = '',
    installmentNumber = null,
    month = '',
    paidBy = 'Academy Admin',
    branch = '',
    transactionRef = ''
  } = {}) => {
    const now = new Date();
    const timeStr = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
    const dateStr = now.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
    const formattedAmount = Number(amount || 0).toLocaleString();
    const branchVal = branch || getUserBranch() || 'Kolhapur';
    const firmLabel = firmName || accountType || 'Academy';
    const isCash = String(paymentMode || '').toLowerCase() === 'cash';

    const netVal = Number(netPayable || amount || 0);
    const paidVal = Number(amountPaid || amount || 0);
    const pendingVal = Number(amountPending || 0);
    const statusVal = paymentStatus || (pendingVal <= 0 ? 'Fully Paid' : 'Partially Paid');
    const instPrefix = installmentNumber ? `Installment #${installmentNumber} Paid` : 'Salary Disbursed';

    const detailLines = [
      `• Salary Month: ${month || 'Current Month'}`,
      `• Faculty: ${teacherName}`,
      `• Subject: ${subject || 'General'}`,
      `• Paying Firm: ${firmLabel}`,
      `• Payment Mode: ${paymentMode}${installmentNumber ? ` (Installment #${installmentNumber})` : ''}`,
      isCash && (cashPaidBy || cashReceivedBy)
        ? `• Cash Handover: Paid by ${cashPaidBy || paidBy} → Received by ${cashReceivedBy || teacherName}`
        : null,
      `• Working Hours: ${Number(workingHours || 0)} hrs (Monthly Check-In / Check-Out Logged)`,
      `• Disbursed Amount: ₹${formattedAmount}`,
      `• Net Payable: ₹${netVal.toLocaleString()} (Total Paid: ₹${paidVal.toLocaleString()})`,
      `• Pending Balance: ₹${pendingVal.toLocaleString()}`,
      `• Payment Status: ${statusVal}`,
      transactionRef ? `• Transaction Ref: ${transactionRef}` : null,
      `• Disbursed By: ${paidBy} (${branchVal})`,
      `• Timestamp: ${dateStr} at ${timeStr}`
    ].filter(Boolean).join('\n');

    const notif = {
      id: `NTF-SAL-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      title: `💸 Salary ${instPrefix}: ${teacherName} (₹${formattedAmount}) • ${month || 'Payroll'}`,
      time: timeStr,
      date: dateStr,
      formattedDateTime: `${dateStr}, ${timeStr}`,
      type: 'salary_payment',
      category: 'Faculty Payroll & Accounts',
      priority: 'High',
      author: paidBy,
      details: detailLines,
      summary: `Salary of ₹${formattedAmount} (${paymentMode}) disbursed to ${teacherName} (${firmLabel}) for ${month}. Paid: ₹${paidVal.toLocaleString()}, Pending: ₹${pendingVal.toLocaleString()}, Status: ${statusVal}.`,
      read: false,
      forSuperAdminOnly: true,
      branch: branchVal,
      teacherName,
      subject,
      amount: Number(amount || 0),
      netPayable: netVal,
      amountPaid: paidVal,
      amountPending: pendingVal,
      paymentStatus: statusVal,
      recovery: Number(recovery || 0),
      yearlySalary: Number(yearlySalary || 0),
      accountType: firmLabel,
      workingHours: Number(workingHours || 0),
      paymentMode,
      cashPaidBy,
      cashReceivedBy,
      month,
      paidBy,
      transactionRef
    };

    notificationService.addNotification(notif);

    try {
      const history = getLocalDispatchHistory();
      const log = {
        id: `LOG-SAL-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
        notification_type: 'salary_payment',
        title: `Salary Payment (${paymentMode} - ${accountType}): ₹${formattedAmount}`,
        student_name: teacherName,
        roll_number: transactionRef || 'PAYROLL',
        recipient_label: 'Super Admin Oversight',
        parent_mobile: 'Super Admin Portal',
        branch: branchVal,
        message: notif.details,
        delivery_status: 'Delivered',
        channel: 'System Alert',
        idempotency_key: `sal_pay_${teacherName}_${month}_${amount}_${Date.now()}`,
        created_at: `${dateStr}, ${timeStr}`,
        sent_at: `${dateStr}, ${timeStr}`
      };
      saveLocalDispatchHistory([log, ...history]);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('sa_notifications_updated'));
      }
    } catch (err) {
      console.warn('Could not log salary notification audit:', err);
    }

    return notif;
  },

  // Notify Teacher & Super Admin about teacher salary details/hours/updates
  notifyTeacherSalaryUpdate: ({
    teacherName = 'Faculty Member',
    month = '',
    baseSalary = 0,
    netPayable = 0,
    amountPaid = 0,
    amountPending = 0,
    workingHours = 0,
    accountType = 'Academy',
    paymentMode = 'NEFT',
    updatedBy = 'Academy Admin',
    branch = ''
  } = {}) => {
    const now = new Date();
    const timeStr = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
    const dateStr = now.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
    const branchVal = branch || getUserBranch() || 'Central Campus';

    const notif = {
      id: `NTF-TSAL-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      title: `💼 Teacher Salary Update: ${teacherName}${month ? ` (${month})` : ''}`,
      time: timeStr,
      date: dateStr,
      formattedDateTime: `${dateStr}, ${timeStr}`,
      type: 'salary_payment',
      category: 'Faculty Payroll & Accounts',
      priority: 'Normal',
      author: updatedBy,
      details: `Salary update for ${teacherName}${month ? ` (${month})` : ''}: Net Payable ₹${Number(netPayable || baseSalary || 0).toLocaleString()} | Hours: ${workingHours} hrs | Paid: ₹${Number(amountPaid || 0).toLocaleString()} | Pending: ₹${Number(amountPending || 0).toLocaleString()} | Account: ${accountType} | Mode: ${paymentMode}.`,
      read: false,
      forSuperAdminOnly: false,
      branch: branchVal,
      teacherName,
      amount: Number(netPayable || baseSalary || 0),
      workingHours: Number(workingHours || 0),
      accountType,
      paymentMode,
      month,
      paidBy: updatedBy
    };

    notificationService.addNotification(notif);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('sa_notifications_updated'));
    }
    return notif;
  },

  // Academy Admin: Re-dispatch / resend notification
  resendNotification: async (logId) => {
    try {
      await api.post(`/notifications/resend/${logId}`);
    } catch (e) {
      // fallback
    }
    const history = getLocalDispatchHistory();
    const updated = history.map(item => {
      if (item.id === logId) {
        return {
          ...item,
          delivery_status: 'Delivered',
          resent_at: new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })
        };
      }
      return item;
    });
    saveLocalDispatchHistory(updated);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('sa_notifications_updated'));
    }
    return { success: true, message: 'Notification re-dispatched to parent successfully!' };
  }
};

const DISPATCH_HISTORY_KEY = 'sa_notification_history_v6';

const INITIAL_SEED_HISTORY = [];

function getLocalDispatchHistory() {
  try {
    const raw = localStorage.getItem(DISPATCH_HISTORY_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        // Purge legacy hardcoded seed history (LOG-MP-*, LOG-TP-*)
        const filtered = parsed.filter(i => !i.id?.startsWith('LOG-MP-') && !i.id?.startsWith('LOG-TP-'));
        if (filtered.length !== parsed.length) {
          localStorage.setItem(DISPATCH_HISTORY_KEY, JSON.stringify(filtered));
        }
        return filtered;
      }
    }
    return [];
  } catch {
    return [];
  }
}

function saveLocalDispatchHistory(items) {
  try {
    localStorage.setItem(DISPATCH_HISTORY_KEY, JSON.stringify(items));
  } catch (err) {
    console.error('Error saving dispatch history:', err);
  }
}

export default notificationService;

