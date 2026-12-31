import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'react-toastify';
import BackButton from '../../components/common/BackButton';
import {
  User,
  Phone,
  CreditCard,
  AlertCircle,
  FileText,
  ShieldCheck,
  Lock,
  UserCheck,
  Mail,
  GraduationCap,
  Users,
  Tag,
  ArrowRight,
  RotateCcw,
  Layers,
  Sparkles,
  BookOpen,
  Printer,
  Building2,
  CheckCircle2
} from 'lucide-react';
import studentService from '../../services/studentService';
import batchService from '../../services/batchService';
import feeService from '../../services/feeService';
import notificationService from '../../services/notificationService';
import { useAuth } from '../../hooks/useAuth';
import BranchBatchSelector from '../../components/common/BranchBatchSelector';
import { ADMISSION_TERMS_AND_CONDITIONS } from '../../utils/admissionTerms';
import {
  BRANCH_TARABAI,
  BRANCH_MANGALWAR,
  ACADEMIC_BATCHES,
  isSessionRequired,
  formatStudentBatchDisplay,
  getCenterTypesForBranch,
  getDefaultCenterType
} from '../../config/branchBatchConfig';
import { getFirmsForBranch, getFirmByCode } from '../../config/firmConfig';
import { getUserBranch } from '../../utils/branchUtils';

export const STANDARD_BATCHES = [
  '11th PCM',
  '11th PCB',
  '11th PCMB',
  '12th PCM',
  '12th PCB',
  '12th PCMB'
];

export const getMatchingCourseFee = (structures, branch, academicBatch, standard, fallbackFee = 55000) => {
  if (!structures || structures.length === 0) return fallbackFee;

  const bLower = (branch || '').toLowerCase();
  const isMangal = bLower.includes('mangal');
  const std = standard || (academicBatch?.startsWith('12th') ? '12th Science' : '11th Science');
  const batchStr = (academicBatch || '').toLowerCase();

  // Extract stream: 'pcmb', 'pcb', 'pcm'
  let stream = '';
  if (batchStr.includes('pcmb')) stream = 'pcmb';
  else if (batchStr.includes('pcb')) stream = 'pcb';
  else if (batchStr.includes('pcm')) stream = 'pcm';

  // 1. Exact match: branch + standard + specific stream
  if (stream) {
    const streamMatch = structures.find(s => {
      const sBranch = (s.branch || '').toLowerCase();
      const sBatch = (s.batch || '').toLowerCase();
      const sStd = (s.standard || '').toLowerCase();
      const branchMatches = isMangal ? sBranch.includes('mangal') : (sBranch.includes('tarabai') || !sBranch.includes('mangal'));
      const stdMatches = sStd.includes(std.startsWith('12') ? '12' : '11');
      if (!branchMatches || !stdMatches) return false;

      if (stream === 'pcmb') return sBatch.includes('pcmb');
      if (stream === 'pcm') return sBatch.includes('pcm') && !sBatch.includes('pcmb');
      if (stream === 'pcb') return sBatch.includes('pcb') && !sBatch.includes('pcmb');
      return false;
    });
    if (streamMatch && streamMatch.total_fee > 0) return streamMatch.total_fee;
  }

  // 2. Branch + batch name includes academic batch
  const batchMatch = structures.find(s => {
    const sBranch = (s.branch || '').toLowerCase();
    const sBatch = (s.batch || '').toLowerCase();
    const branchMatches = isMangal ? sBranch.includes('mangal') : (sBranch.includes('tarabai') || !sBranch.includes('mangal'));
    return branchMatches && sBatch.includes(batchStr);
  });
  if (batchMatch && batchMatch.total_fee > 0) return batchMatch.total_fee;

  // 3. Branch + standard match
  const stdMatch = structures.find(s => {
    const sBranch = (s.branch || '').toLowerCase();
    const sStd = (s.standard || '').toLowerCase();
    const branchMatches = isMangal ? sBranch.includes('mangal') : (sBranch.includes('tarabai') || !sBranch.includes('mangal'));
    return branchMatches && sStd.includes(std.startsWith('12') ? '12' : '11');
  });
  if (stdMatch && stdMatch.total_fee > 0) return stdMatch.total_fee;

  return fallbackFee;
};

export default function StudentRegistration() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const isSuperAdmin = (user?.role || '').toLowerCase().includes('super');
  const activeBranch = getUserBranch(user);
  const isMangal = Boolean(activeBranch && activeBranch.toLowerCase().includes('mangal'));
  const initialBranch = isMangal ? BRANCH_MANGALWAR : (activeBranch || BRANCH_TARABAI);
  const [loading, setLoading] = useState(false);
  const [confirmationDispatch, setConfirmationDispatch] = useState(null);
  const [batches, setBatches] = useState([]);
  const [loadingBatches, setLoadingBatches] = useState(false);
  const [feeStructures, setFeeStructures] = useState([]);

  // Admin Role-Based Form State:
  // Admin fills: Student Name, Student Email ID, Student Mobile, Parent Mobile, Branch, Session, Academic Batch, Fee Details
  const [formData, setFormData] = useState({
    fullName: '',
    email: '',
    mobileNumber: '',
    fatherPhone: '',
    motherPhone: '',
    parentPhone: '',
    rollNumber: '',
    admissionType: '11th Standard Only', // '11th Standard Only', '12th Standard Only', '11th + 12th Standard (Two-Year Admission)'
    branch: initialBranch,
    centerType: isMangal ? 'Shubham Tutorial' : 'Shubham Academy',
    institution_name: isMangal ? 'Shubham Tutorial' : 'Shubham Academy',
    session: isMangal ? 'Morning' : '',
    academicBatch: '11th PCM',
    standard: '11th Science',
    batch: `${initialBranch} • ${isMangal ? 'Morning • ' : ''}11th PCM`,
    secondYearAcademicBatch: '12th PCM',
    secondYearAcademicYear: '2026-2027',
    secondYearSession: isMangal ? 'Morning' : '',
    originalFees: 55000,
    concessionType: 'fixed', // 'fixed', 'percentage', 'custom'
    concessionValue: 0,
    concessionApprovalMode: 'ADMIN_APPROVED', // 'ADMIN_APPROVED' or 'REQUEST_SUPERADMIN'
    discountAmount: 0,
    discountReason: '',
    discountRecommendedBy: 'Miss Shilpa (Counselor)',
    totalFees: 55000,
    paidFees: 15000,
    remainingFees: 40000,
    initialFeeFirmCode: isMangal ? 'SHUBHAM_TUTORIAL_MP' : 'SHUBHAM_COACHING_TP',
    initialFeePaymentMode: 'Cash',
    initialFeeOnlineChannel: 'Online - UPI',
    initialFeeTransactionRef: '',
    initialFeeCashPaidBy: '',
    initialFeeCashReceivedBy: user?.full_name || user?.name || '',
    booksFeeTotal: '',
    booksFeePaid: '',
    booksFeePaymentMode: 'Cash',
    booksFeePaymentDate: new Date().toISOString().split('T')[0],
    booksFeeTransactionRef: '',
    password: '',
    admissionDate: new Date().toISOString().split('T')[0]
  });

  const [errors, setErrors] = useState({});
  const [existingStudents, setExistingStudents] = useState([]);
  const [isRollNumberManuallyEdited, setIsRollNumberManuallyEdited] = useState(false);

  // Dynamic fee calculation engine
  const computeAdmissionFees = (
    admType,
    branch,
    batch1,
    batch2,
    cType,
    cVal,
    paidInput,
    customOrig = null
  ) => {
    const isTwo = admType === '11th + 12th Standard (Two-Year Admission)';
    const is12 = admType === '12th Standard Only';

    const y1Std = is12 ? '12th Science' : '11th Science';
    const fee1 = getMatchingCourseFee(feeStructures, branch, batch1, y1Std, is12 ? 65000 : 55000);

    let fee2 = 0;
    if (isTwo) {
      const y2Std = '12th Science';
      const b2 = batch2 || '12th PCM';
      fee2 = getMatchingCourseFee(feeStructures, branch, b2, y2Std, 65000);
    }

    const grossOriginal = customOrig !== null && customOrig > 0 ? customOrig : (isTwo ? (fee1 + fee2) : fee1);

    let disc = 0;
    const numericVal = Number(cVal) || 0;
    if (cType === 'percentage') {
      disc = Math.round((grossOriginal * numericVal) / 100);
    } else if (cType === 'custom') {
      disc = numericVal;
    } else {
      disc = numericVal;
    }
    disc = Math.min(grossOriginal, Math.max(0, disc));

    const net = Math.max(0, grossOriginal - disc);
    const paid = Number(paidInput) || 0;
    const rem = Math.max(0, net - paid);

    return {
      fee1,
      fee2,
      grossOriginal,
      discountAmount: disc,
      netTotal: net,
      paidFees: paid,
      remainingFees: rem
    };
  };

  useEffect(() => {
    studentService.getAll()
      .then((data) => {
        if (Array.isArray(data)) {
          setExistingStudents(data);
        }
      })
      .catch((err) => console.warn('Could not load existing students for uniqueness check:', err));
  }, []);

  useEffect(() => {
    studentService.getNextRollNumber(activeBranch, formData.academicBatch, formData.standard)
      .then((nextRoll) => {
        if (nextRoll) {
          setFormData(prev => ({
            ...prev,
            rollNumber: isRollNumberManuallyEdited ? prev.rollNumber : (prev.rollNumber || nextRoll)
          }));
        }
      })
      .catch((err) => console.warn('Could not fetch next roll number:', err));
  }, [activeBranch]);

  useEffect(() => {
    if (activeBranch) {
      const isMP = activeBranch.toLowerCase().includes('mangal');
      const targetBranch = isMP ? BRANCH_MANGALWAR : BRANCH_TARABAI;
      const targetSession = isMP ? (formData.session || 'Morning') : '';
      const currentAcademic = formData.academicBatch || '11th PCM';
      const std = currentAcademic.startsWith('12th') ? '12th Science' : '11th Science';
      const fullBatch = `${currentAcademic} ${targetBranch}${targetSession ? ` (${targetSession})` : ''}`;

      setFormData(prev => {
        const calc = computeAdmissionFees(
          prev.admissionType,
          targetBranch,
          currentAcademic,
          prev.secondYearAcademicBatch,
          prev.concessionType,
          prev.concessionValue,
          prev.paidFees
        );
        const targetCenterType = prev.centerType || (isMP ? 'Shubham Tutorial' : 'Shubham Academy');
        return {
          ...prev,
          branch: targetBranch,
          centerType: targetCenterType,
          institution_name: targetCenterType,
          session: targetSession,
          academicBatch: currentAcademic,
          standard: std,
          batch: fullBatch,
          originalFees: calc.grossOriginal,
          discountAmount: calc.discountAmount,
          totalFees: calc.netTotal,
          remainingFees: calc.remainingFees
        };
      });
    }
  }, [activeBranch]);

  useEffect(() => {
    feeService.getStructures(activeBranch).then((data) => {
      if (Array.isArray(data)) {
        setFeeStructures(data);
        setFormData(prev => {
          const isTwo = prev.admissionType === '11th + 12th Standard (Two-Year Admission)';
          const is12 = prev.admissionType === '12th Standard Only';
          const y1Std = is12 ? '12th Science' : '11th Science';
          const fee1 = getMatchingCourseFee(data, prev.branch, prev.academicBatch, y1Std, is12 ? 65000 : 55000);
          const fee2 = isTwo ? getMatchingCourseFee(data, prev.branch, prev.secondYearAcademicBatch || '12th PCM', '12th Science', 65000) : 0;
          const gross = isTwo ? (fee1 + fee2) : fee1;

          let disc = 0;
          const numericVal = Number(prev.concessionValue) || Number(prev.discountAmount) || 0;
          if (prev.concessionType === 'percentage') {
            disc = Math.round((gross * numericVal) / 100);
          } else {
            disc = numericVal;
          }
          disc = Math.min(gross, Math.max(0, disc));
          const net = Math.max(0, gross - disc);
          const paid = Number(prev.paidFees) || 0;

          return {
            ...prev,
            originalFees: gross,
            discountAmount: disc,
            totalFees: net,
            remainingFees: Math.max(0, net - paid)
          };
        });
      }
    }).catch((err) => console.warn('Could not load fee structures:', err));
  }, [activeBranch]);

  const handleAutoAssignRollNumber = async () => {
    try {
      setIsRollNumberManuallyEdited(false);
      const nextRoll = await studentService.getNextRollNumber(
        formData.branch || activeBranch,
        formData.academicBatch,
        formData.standard
      );
      if (nextRoll) {
        setFormData(prev => ({ ...prev, rollNumber: nextRoll }));
        setErrors(prev => ({ ...prev, rollNumber: null }));
        toast.info(`Assigned next Roll Number: ${nextRoll}`);
      }
    } catch (err) {
      console.warn('Could not auto-assign roll number:', err);
    }
  };

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    let updated = { ...formData, [name]: value };

    if (errors[name] && name !== 'rollNumber') {
      setErrors(prev => ({ ...prev, [name]: null }));
    }

    if (name === 'rollNumber') {
      setIsRollNumberManuallyEdited(true);
      const cleanVal = (value || '').trim();
      if (cleanVal) {
        const found = existingStudents.find(s => (s.student_id || s.roll_number || '').trim().toLowerCase() === cleanVal.toLowerCase());
        if (found) {
          setErrors(prev => ({ ...prev, rollNumber: `Roll Number '${cleanVal}' is already assigned to ${found.full_name || 'another student'}` }));
        } else {
          setErrors(prev => ({ ...prev, rollNumber: null }));
        }
      } else {
        setErrors(prev => ({ ...prev, rollNumber: null }));
      }
    }

    // When mobile number is typed, keep password synced to mobile number
    if (name === 'mobileNumber') {
      const clean = value.replace(/\D/g, '');
      updated.password = clean;
    }

    if (name === 'admissionType') {
      const is12 = value === '12th Standard Only';
      const curBatch = is12 ? (formData.academicBatch.startsWith('12') ? formData.academicBatch : '12th PCM') : (formData.academicBatch.startsWith('11') ? formData.academicBatch : '11th PCM');
      const curStd = is12 ? '12th Science' : '11th Science';
      const stream = curBatch.includes('PCMB') ? 'PCMB' : (curBatch.includes('PCB') ? 'PCB' : 'PCM');
      const y2Batch = `12th ${stream}`;

      const calc = computeAdmissionFees(value, formData.branch, curBatch, y2Batch, formData.concessionType, formData.concessionValue, formData.paidFees);
      updated.admissionType = value;
      updated.academicBatch = curBatch;
      updated.standard = curStd;
      updated.secondYearAcademicBatch = y2Batch;
      updated.originalFees = calc.grossOriginal;
      updated.discountAmount = calc.discountAmount;
      updated.totalFees = calc.netTotal;
      updated.remainingFees = calc.remainingFees;
    }

    if (name === 'concessionType' || name === 'concessionValue') {
      const cType = name === 'concessionType' ? value : updated.concessionType;
      const cVal = name === 'concessionValue' ? Number(value) : Number(updated.concessionValue);
      const calc = computeAdmissionFees(updated.admissionType, updated.branch, updated.academicBatch, updated.secondYearAcademicBatch, cType, cVal, updated.paidFees, Number(updated.originalFees));
      updated.concessionType = cType;
      updated.concessionValue = cVal;
      updated.discountAmount = calc.discountAmount;
      updated.totalFees = calc.netTotal;
      updated.remainingFees = calc.remainingFees;
    }

    if (name === 'secondYearAcademicBatch') {
      const calc = computeAdmissionFees(updated.admissionType, updated.branch, updated.academicBatch, value, updated.concessionType, updated.concessionValue, updated.paidFees);
      updated.secondYearAcademicBatch = value;
      updated.originalFees = calc.grossOriginal;
      updated.discountAmount = calc.discountAmount;
      updated.totalFees = calc.netTotal;
      updated.remainingFees = calc.remainingFees;
    }

    // Real-time calculation for Fees with Discount
    if (name === 'originalFees' || name === 'discountAmount' || name === 'totalFees' || name === 'paidFees') {
      const orig = Number(name === 'originalFees' ? value : updated.originalFees) || 0;
      const disc = Number(name === 'discountAmount' ? value : updated.discountAmount) || 0;
      const net = Math.max(0, orig - disc);
      const paid = Number(name === 'paidFees' ? value : updated.paidFees) || 0;
      updated.totalFees = net;
      updated.remainingFees = Math.max(0, net - paid);
    }

    setFormData(updated);

    if (errors[name]) {
      setErrors((prev) => ({ ...prev, [name]: '' }));
    }
  };

  const handleBranchChange = (newBranch) => {
    const sessionNeeded = isSessionRequired(newBranch);
    const newSession = sessionNeeded ? (formData.session || 'Morning') : '';
    const currentAcademic = formData.academicBatch || '11th PCM';
    const is12 = formData.admissionType === '12th Standard Only';
    const std = is12 ? '12th Science' : '11th Science';
    const fullBatch = `${currentAcademic} ${newBranch}${newSession ? ` (${newSession})` : ''}`;

    const validCenterTypes = getCenterTypesForBranch(newBranch);
    const branchFirms = getFirmsForBranch(newBranch);
    const currentFirmValid = branchFirms.some((f) => f.firm_code === formData.initialFeeFirmCode);
    if (!currentFirmValid) {
      setFormData((prev) => ({
        ...prev,
        initialFeeFirmCode: branchFirms[0]?.firm_code || ''
      }));
    }
    const newCenterType = validCenterTypes.includes(formData.centerType)
      ? formData.centerType
      : (validCenterTypes[0] || getDefaultCenterType(newBranch));

    const calc = computeAdmissionFees(formData.admissionType, newBranch, currentAcademic, formData.secondYearAcademicBatch, formData.concessionType, formData.concessionValue, formData.paidFees);

    setFormData((prev) => ({
      ...prev,
      branch: newBranch,
      centerType: newCenterType,
      institution_name: newCenterType,
      session: newSession,
      academicBatch: currentAcademic,
      batch: fullBatch,
      standard: std,
      originalFees: calc.grossOriginal,
      discountAmount: calc.discountAmount,
      totalFees: calc.netTotal,
      remainingFees: calc.remainingFees
    }));

    if (!isRollNumberManuallyEdited) {
      studentService.getNextRollNumber(newBranch, currentAcademic, std)
        .then((nextRoll) => {
          if (nextRoll) {
            setFormData((prev) => ({ ...prev, rollNumber: nextRoll }));
            setErrors((prev) => ({ ...prev, rollNumber: null }));
          }
        })
        .catch((err) => console.warn('Could not fetch next roll number on branch change:', err));
    }

    setErrors((prev) => ({ ...prev, branch: '', session: '', academicBatch: '', centerType: '' }));
  };

  const handleCenterTypeChange = (newCenterType) => {
    setFormData((prev) => ({
      ...prev,
      centerType: newCenterType,
      institution_name: newCenterType
    }));
    setErrors((prev) => ({ ...prev, centerType: '' }));
  };

  const handleSessionChange = (newSession) => {
    const currentAcademic = formData.academicBatch || '11th PCM';
    const fullBatch = `${currentAcademic} ${formData.branch}${newSession ? ` (${newSession})` : ''}`;
    setFormData((prev) => ({
      ...prev,
      session: newSession,
      batch: fullBatch
    }));
    setErrors((prev) => ({ ...prev, session: '' }));
  };

  const handleAcademicBatchChange = (newAcademicBatch) => {
    const is12 = formData.admissionType === '12th Standard Only';
    const std = is12 ? '12th Science' : '11th Science';
    const stream = newAcademicBatch.includes('PCMB') ? 'PCMB' : (newAcademicBatch.includes('PCB') ? 'PCB' : 'PCM');
    const y2Batch = `12th ${stream}`;
    const fullBatch = `${newAcademicBatch} ${formData.branch}${formData.session ? ` (${formData.session})` : ''}`;

    const calc = computeAdmissionFees(formData.admissionType, formData.branch, newAcademicBatch, y2Batch, formData.concessionType, formData.concessionValue, formData.paidFees);

    setFormData((prev) => ({
      ...prev,
      academicBatch: newAcademicBatch,
      batch: fullBatch,
      standard: std,
      secondYearAcademicBatch: y2Batch,
      originalFees: calc.grossOriginal,
      discountAmount: calc.discountAmount,
      totalFees: calc.netTotal,
      remainingFees: calc.remainingFees
    }));

    setErrors((prev) => ({ ...prev, academicBatch: '', batch: '' }));
  };

  const validate = () => {
    const errs = {};
    if (!formData.fullName.trim()) {
      errs.fullName = 'Student Full Name is required';
    } else if (formData.fullName.trim().length < 3) {
      errs.fullName = 'Full Name must be at least 3 characters';
    }

    const cleanRoll = (formData.rollNumber || '').trim();
    if (cleanRoll) {
      const matchStudent = existingStudents.find(
        s => (s.student_id || s.roll_number || '').trim().toLowerCase() === cleanRoll.toLowerCase()
      );
      if (matchStudent) {
        errs.rollNumber = `Roll Number '${cleanRoll}' is already assigned to ${matchStudent.full_name || 'another student'}`;
      }
    }

    const cleanEmail = (formData.email || '').trim().toLowerCase();
    if (!cleanEmail) {
      errs.email = 'Student Email ID is required (Used as portal User ID)';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      errs.email = 'Please enter a valid email address';
    } else if (existingStudents.some(s => (s.email || '').trim().toLowerCase() === cleanEmail)) {
      errs.email = 'This Email ID is already registered for another student';
    }

    const cleanMobile = formData.mobileNumber.replace(/\D/g, '');
    if (!cleanMobile) {
      errs.mobileNumber = 'Student Mobile Number is required (Used as default Password)';
    } else if (cleanMobile.length !== 10) {
      errs.mobileNumber = 'Must be a valid 10-digit mobile number';
    } else if (existingStudents.some(s => {
      const sMob = (s.mobile_number || s.phone || '').replace(/\D/g, '');
      return sMob && sMob.endsWith(cleanMobile);
    })) {
      errs.mobileNumber = 'This Mobile Number is already registered for another student';
    }

    const cleanFatherMobile = (formData.fatherPhone || formData.parentPhone || '').replace(/\D/g, '');
    if (!cleanFatherMobile) {
      errs.fatherPhone = 'Father Mobile Number is required for alerts';
    } else if (cleanFatherMobile.length !== 10) {
      errs.fatherPhone = 'Must be a valid 10-digit mobile number';
    } else if (cleanMobile && cleanMobile === cleanFatherMobile) {
      errs.fatherPhone = 'Father mobile must be different from student mobile';
    }

    const cleanMotherMobile = (formData.motherPhone || '').replace(/\D/g, '');
    if (!cleanMotherMobile) {
      errs.motherPhone = 'Mother Mobile Number is required';
    } else if (cleanMotherMobile.length !== 10) {
      errs.motherPhone = 'Must be a valid 10-digit mobile number';
    } else if (cleanMobile && cleanMobile === cleanMotherMobile) {
      errs.motherPhone = 'Mother mobile must be different from student mobile';
    }

    if (!formData.branch) {
      errs.branch = 'Please select a branch';
    }
    if (isSessionRequired(formData.branch) && !formData.session) {
      errs.session = 'Please select Morning or Afternoon session';
    }
    if (!formData.academicBatch) {
      errs.academicBatch = 'Please select an academic batch';
    }

    const orig = Number(formData.originalFees);
    const disc = Number(formData.discountAmount);
    const total = Number(formData.totalFees);
    const paid = Number(formData.paidFees);

    if (isNaN(orig) || orig < 0) {
      errs.originalFees = 'Course fee must be a valid positive amount';
    }
    if (isNaN(disc) || disc < 0) {
      errs.discountAmount = 'Discount amount cannot be negative';
    } else if (disc > orig) {
      errs.discountAmount = 'Discount cannot exceed course fee';
    }
    if (isNaN(total) || total < 0) {
      errs.totalFees = 'Total fee must be a valid positive amount';
    }
    if (isNaN(paid) || paid < 0) {
      errs.paidFees = 'Paid fee amount cannot be negative';
    } else if (paid > total) {
      errs.paidFees = 'Paid amount cannot exceed total course fee';
    }

    if (paid > 0) {
      if (!formData.initialFeeFirmCode) {
        errs.initialFeeFirmCode = 'Please select the Receiving Firm for initial fee payment';
      }
      if (formData.initialFeePaymentMode === 'Cash') {
        if (!formData.initialFeeCashPaidBy || !formData.initialFeeCashPaidBy.trim()) {
          errs.initialFeeCashPaidBy = 'Please enter who paid the cash';
        }
        if (!formData.initialFeeCashReceivedBy || !formData.initialFeeCashReceivedBy.trim()) {
          errs.initialFeeCashReceivedBy = 'Please enter to whom cash was paid';
        }
      } else if (!formData.initialFeeTransactionRef || !formData.initialFeeTransactionRef.trim()) {
        errs.initialFeeTransactionRef = 'Transaction ID / Reference is required for Online payment';
      }
    }

    const bkTotal = formData.booksFeeTotal === '' ? 0 : Number(formData.booksFeeTotal);
    const bkPaid = formData.booksFeePaid === '' ? 0 : Number(formData.booksFeePaid);
    if (isNaN(bkTotal) || bkTotal < 0) {
      errs.booksFeeTotal = 'Books fee amount cannot be negative';
    }
    if (isNaN(bkPaid) || bkPaid < 0) {
      errs.booksFeePaid = 'Books fee paid amount cannot be negative';
    } else if (bkTotal > 0 && bkPaid > bkTotal) {
      errs.booksFeePaid = 'Books fee paid cannot exceed Books fee total';
    }

    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validate()) {
      toast.error('Please correct the highlighted fields before submitting.');
      return;
    }

    setLoading(true);
    try {
      const cleanMobile = formData.mobileNumber.replace(/\D/g, '');
      const cleanFatherMobile = (formData.fatherPhone || formData.parentPhone || '').replace(/\D/g, '');
      const cleanMotherMobile = (formData.motherPhone || '').replace(/\D/g, '');
      const cleanParentMobile = cleanFatherMobile || cleanMotherMobile;
      const discAmount = Number(formData.discountAmount) || 0;
      const origFees = Number(formData.originalFees) || 0;
      const paidFees = Number(formData.paidFees) || 0;
      const effectiveTotalFees = Math.max(0, origFees - discAmount);
      const remainingFees = Math.max(0, effectiveTotalFees - paidFees);
      const booksTotal = Number(formData.booksFeeTotal) || 0;
      const booksPaid = Number(formData.booksFeePaid) || 0;
      const effectiveBooksTotal = booksTotal > 0 ? booksTotal : booksPaid;

      const payload = {
        name: formData.fullName.trim(),
        full_name: formData.fullName.trim(),
        rollNumber: formData.rollNumber?.trim() || undefined,
        student_id: formData.rollNumber?.trim() || undefined,
        email: formData.email?.trim() || undefined,
        phone: cleanMobile,
        mobile_number: cleanMobile,
        parentPhone: cleanParentMobile,
        parent_mobile: cleanParentMobile,
        fatherPhone: cleanFatherMobile,
        father_mobile: cleanFatherMobile,
        motherPhone: cleanMotherMobile,
        mother_mobile: cleanMotherMobile,
        branch: formData.branch,
        center_type: formData.centerType || (formData.branch?.toLowerCase().includes('mangal') ? 'Shubham Tutorial' : 'Shubham Academy'),
        centerType: formData.centerType || (formData.branch?.toLowerCase().includes('mangal') ? 'Shubham Tutorial' : 'Shubham Academy'),
        institution_name: formData.centerType || (formData.branch?.toLowerCase().includes('mangal') ? 'Shubham Tutorial' : 'Shubham Academy'),
        institutionName: formData.centerType || (formData.branch?.toLowerCase().includes('mangal') ? 'Shubham Tutorial' : 'Shubham Academy'),
        sub_branch: formData.centerType || (formData.branch?.toLowerCase().includes('mangal') ? 'Shubham Tutorial' : 'Shubham Academy'),
        session: formData.session || undefined,
        academic_batch: formData.academicBatch,
        academicBatch: formData.academicBatch,
        standard: formData.standard || undefined,
        batch: formData.batch || `${formData.academicBatch} ${formData.branch}`,
        totalFees: effectiveTotalFees,
        total_fees: effectiveTotalFees,
        original_fees: origFees,
        discountAmount: discAmount,
        discount_amount: discAmount,
        discountRequestedAmount: discAmount,
        discount_requested_amount: discAmount,
        discountReason: formData.discountReason || (discAmount > 0 ? 'Scholarship / Merit Concession' : ''),
        discount_reason: formData.discountReason || (discAmount > 0 ? 'Scholarship / Merit Concession' : ''),
        discountRecommendedBy: discAmount > 0 ? (formData.discountRecommendedBy || 'Miss Shilpa (Counselor)') : '',
        discount_recommended_by: discAmount > 0 ? (formData.discountRecommendedBy || 'Miss Shilpa (Counselor)') : '',
        discountOfferedBy: discAmount > 0 ? (formData.discountRecommendedBy || 'Miss Shilpa (Counselor)') : '',
        discount_offered_by: discAmount > 0 ? (formData.discountRecommendedBy || 'Miss Shilpa (Counselor)') : '',
        discount_approval_mode: isSuperAdmin ? 'SUPERADMIN_APPROVED' : (formData.concessionApprovalMode || 'ADMIN_APPROVED'),
        discountApprovalMode: isSuperAdmin ? 'SUPERADMIN_APPROVED' : (formData.concessionApprovalMode || 'ADMIN_APPROVED'),
        discount_status: isSuperAdmin ? 'APPROVED' : (formData.concessionApprovalMode === 'ADMIN_APPROVED' ? 'APPROVED' : 'PENDING'),
        discount_approved_by: isSuperAdmin ? (user?.full_name || user?.name || 'Super Admin') : (formData.concessionApprovalMode === 'ADMIN_APPROVED' ? (user?.name || user?.full_name || 'Campus Admin') : null),
        discountApprovedBy: isSuperAdmin ? (user?.full_name || user?.name || 'Super Admin') : (formData.concessionApprovalMode === 'ADMIN_APPROVED' ? (user?.name || user?.full_name || 'Campus Admin') : null),
        discount_approved_at: (isSuperAdmin || formData.concessionApprovalMode === 'ADMIN_APPROVED') ? new Date().toISOString() : null,
        paidFees: paidFees,
        paid_fees: paidFees,
        remainingFees: remainingFees,
        remaining_fees: remainingFees,
        initial_fee_firm_code: formData.initialFeeFirmCode || undefined,
        initial_fee_firm_name: getFirmByCode(formData.initialFeeFirmCode)?.display_name || undefined,
        initial_fee_payment_mode:
          formData.initialFeePaymentMode === 'Cash'
            ? 'Cash'
            : (formData.initialFeeOnlineChannel || 'Online - UPI'),
        initial_fee_transaction_ref: formData.initialFeeTransactionRef?.trim() || undefined,
        initial_fee_cash_paid_by:
          formData.initialFeePaymentMode === 'Cash' ? formData.initialFeeCashPaidBy?.trim() : undefined,
        initial_fee_cash_received_by:
          formData.initialFeePaymentMode === 'Cash' ? formData.initialFeeCashReceivedBy?.trim() : undefined,
        booksFeeTotal: effectiveBooksTotal,
        books_fee_total: effectiveBooksTotal,
        booksFeePaid: booksPaid,
        books_fee_paid: booksPaid,
        booksFeePaymentMode: formData.booksFeePaymentMode || 'Cash',
        books_fee_payment_mode: formData.booksFeePaymentMode || 'Cash',
        booksFeePaymentDate: formData.booksFeePaymentDate ? new Date(formData.booksFeePaymentDate).toISOString() : undefined,
        books_fee_payment_date: formData.booksFeePaymentDate ? new Date(formData.booksFeePaymentDate).toISOString() : undefined,
        booksFeeTransactionRef: formData.booksFeeTransactionRef?.trim() || undefined,
        books_fee_transaction_ref: formData.booksFeeTransactionRef?.trim() || undefined,
        password: formData.password || formData.mobileNumber?.replace(/\D/g, '') || undefined,
        admission_date: new Date(formData.admissionDate).toISOString(),
        admission_type: formData.admissionType,
        admissionType: formData.admissionType,
        concession_type: formData.concessionType,
        concessionType: formData.concessionType,
        concession_value: Number(formData.concessionValue) || discAmount,
        second_year_standard: '12th Science',
        second_year_academic_batch: formData.admissionType === '11th + 12th Standard (Two-Year Admission)' ? formData.secondYearAcademicBatch : undefined,
        second_year_academic_year: formData.admissionType === '11th + 12th Standard (Two-Year Admission)' ? (formData.secondYearAcademicYear || '2026-2027') : undefined,
        second_year_batch: formData.admissionType === '11th + 12th Standard (Two-Year Admission)' ? `${formData.secondYearAcademicBatch} ${formData.branch}` : undefined,
        second_year_session: formData.admissionType === '11th + 12th Standard (Two-Year Admission)' ? (formData.secondYearSession || formData.session) : undefined
      };

      const result = await studentService.create(payload);

      // Concession Notification Engine (Notifies Super Admin who approved, how much, and whom)
      if (discAmount > 0) {
        try {
          const now = new Date();
          const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
          const dateStr = now.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
          const pct = origFees > 0 ? `${Math.round((discAmount / origFees) * 100)}%` : '';
          const adminApproverName = user?.name || user?.full_name || 'Campus Admin';

          if (formData.concessionApprovalMode === 'ADMIN_APPROVED' && !isSuperAdmin) {
            // Admin approved directly -> Notify Superadmin who approved, how much, and whom
            notificationService.notifyAdminDiscountApprovedToSuperAdmin({
              studentId: result?.id || result?.student_id,
              studentName: formData.fullName,
              rollNumber: result?.student_id || formData.rollNumber || 'N/A',
              discountAmount: discAmount,
              discountPercentage: pct,
              adminName: adminApproverName,
              branch: formData.branch || activeBranch,
              approvalDate: dateStr,
              approvalTime: timeStr,
              batch: formData.academicBatch || formData.batch,
              originalFees: origFees,
              finalFees: effectiveTotalFees,
              reason: formData.discountReason || 'Concession'
            });
          } else if (formData.concessionApprovalMode === 'REQUEST_SUPERADMIN' && !isSuperAdmin) {
            // Requested Super Admin approval -> Add to pending queue
            notificationService.addNotification({
              id: `NTF-DISC-${result?.id || Date.now()}`,
              title: `🔔 Fee Concession Request: ${formData.fullName}`,
              time: timeStr,
              date: dateStr,
              formattedDateTime: `${dateStr}, ${timeStr}`,
              type: 'discount_approval',
              category: 'Discount & Fees',
              priority: 'High',
              author: formData.discountRecommendedBy?.trim() || adminApproverName,
              details: `Admin ${adminApproverName} requested Super Admin approval for a concession of ₹${discAmount.toLocaleString()} (${pct}) for ${formData.fullName} (Roll: ${result?.student_id || formData.rollNumber || 'N/A'}, ${formData.batch || formData.standard}). Awaiting Super Admin sign-off.`,
              read: false,
              forSuperAdminOnly: true,
              branch: activeBranch,
              studentId: result?.id,
              studentName: formData.fullName,
              discountAmount: discAmount,
              recommendedBy: formData.discountRecommendedBy?.trim() || adminApproverName
            });
          }
        } catch (notifErr) {
          console.warn('Could not add concession notification:', notifErr);
        }
      }

      // Send Admission Confirmation (all inquiry details + Terms & Conditions) to BOTH Father & Mother
      let dispatchInfo = null;
      try {
        dispatchInfo = notificationService.notifyAdmissionConfirmationToParents(result || payload);
      } catch (admNotifErr) {
        console.warn('Could not dispatch parent admission confirmation:', admNotifErr);
      }

      const isDirectApproved = isSuperAdmin || formData.concessionApprovalMode === 'ADMIN_APPROVED';
      toast.success(
        discAmount > 0
          ? (isDirectApproved
              ? `Student ${formData.fullName} registered! Concession of ₹${discAmount.toLocaleString()} approved by Admin and notified to Super Admin.`
              : `Student ${formData.fullName} registered! Concession request of ₹${discAmount.toLocaleString()} submitted for Super Admin approval.`)
          : `Student ${formData.fullName} registered successfully!`
      );
      if (dispatchInfo) {
        setConfirmationDispatch({ student: result || payload, ...dispatchInfo });
      } else {
        navigate('/admin/students');
      }
    } catch (error) {
      console.error('Registration failed:', error);
      const detail = error.response?.data?.detail;
      let errMsg = 'Failed to register student';
      if (typeof detail === 'string') {
        errMsg = detail;
      } else if (Array.isArray(detail) && detail.length > 0) {
        const item = detail[0];
        const fieldName = Array.isArray(item.loc) ? item.loc.filter(l => l !== 'body' && l !== 'response').join(' ') : '';
        errMsg = fieldName ? `${fieldName}: ${item.msg}` : (item.msg || 'Validation error');
      } else if (error.response?.status >= 500 && !detail) {
        errMsg = 'Cannot reach backend API server (HTTP 500). Please verify the backend server is running on port 8000 (or Render is awake) and MongoDB is connected.';
      } else if (error.message === 'Network Error') {
        errMsg = 'Network Error: Cannot reach backend server. Please verify backend is active at port 8000.';
      } else if (error.message) {
        errMsg = error.message;
      }

      // Convert any raw database duplicate key error into clear, actionable guidance
      if (errMsg.includes('DuplicateKeyError') || errMsg.includes('E11000')) {
        if (errMsg.includes('student_id')) {
          errMsg = `Roll Number / Admission ID '${formData.rollNumber || 'provided'}' is already registered to another student. Please click 'Auto-assign Next' or enter a unique Roll Number.`;
          setErrors(prev => ({ ...prev, rollNumber: errMsg }));
        } else if (errMsg.includes('email')) {
          errMsg = `The Email ID '${formData.email}' is already registered in the system.`;
          setErrors(prev => ({ ...prev, email: errMsg }));
        } else if (errMsg.includes('mobile')) {
          errMsg = `The Mobile Number '${formData.mobileNumber}' is already registered.`;
          setErrors(prev => ({ ...prev, mobileNumber: errMsg }));
        }
      } else {
        const lowerMsg = errMsg.toLowerCase();
        if (lowerMsg.includes('roll number') || lowerMsg.includes('student id')) {
          setErrors(prev => ({ ...prev, rollNumber: errMsg }));
        }
        if (lowerMsg.includes('email id') || lowerMsg.includes('email')) {
          setErrors(prev => ({ ...prev, email: errMsg }));
        }
        if (lowerMsg.includes('mobile number') || lowerMsg.includes('mobile')) {
          setErrors(prev => ({ ...prev, mobileNumber: errMsg }));
        }
      }
      toast.error(errMsg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="container-fluid px-0 px-md-3 py-2" style={{ maxWidth: '1100px' }}>
      {/* Top Header & Breadcrumb */}
      <div className="mb-3">
        <BackButton to="/admin/students" label="Back to Student Directory" />
        <div className="d-flex flex-column flex-sm-row justify-content-between align-items-sm-center gap-2 mt-2">
          <div>
            <h3 className="brand-font fw-extrabold text-sa-charcoal m-0 fs-4">
              Student Registration
            </h3>
            <span className="small text-sa-muted">
              Admin Entry: Fill in initial basic details and fee structure. Student completes the rest after login.
            </span>
          </div>

          <div className="d-flex align-items-center gap-2">
            <button
              type="button"
              onClick={() => navigate('/admin/students')}
              className="btn d-inline-flex align-items-center gap-2 px-3 py-1.5 rounded-2 fw-semibold transition-all shadow-sm"
              style={{
                border: '1.5px solid #8B1216',
                color: '#8B1216',
                fontSize: '0.85rem',
                backgroundColor: '#FFFFFF'
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.backgroundColor = '#8B1216';
                e.currentTarget.style.color = '#FFFFFF';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.backgroundColor = '#FFFFFF';
                e.currentTarget.style.color = '#8B1216';
              }}
            >
              <span>View All Students</span>
              <ArrowRight size={14} />
            </button>

            <span
              className="badge py-2 px-3 rounded-pill fw-semibold"
              style={{
                backgroundColor: 'rgba(139, 18, 22, 0.08)',
                color: '#8B1216',
                border: '1px solid rgba(139, 18, 22, 0.2)'
              }}
            >
              <ShieldCheck size={14} className="me-1 inline-block" /> Role-Based Data Entry
            </span>
          </div>
        </div>
      </div>

      {/* Info Notice Box */}
      <div
        className="rounded-3 p-3 mb-4 d-flex align-items-start gap-3"
        style={{
          backgroundColor: '#FFF8F0',
          border: '1px solid #FFE0B2'
        }}
      >
        <AlertCircle size={20} className="text-warning flex-shrink-0 mt-0.5" />
        <div className="small text-sa-charcoal">
          <strong>Workflow Note:</strong> The Admin registers the student with their name, contact details, assigned
          study batch, and course fees. These fields are permanently locked (read-only) for the student. The student
          will log in to their dashboard to complete their remaining personal and profile details.
        </div>
      </div>

      {/* Registration Form & Summary Container */}
      <div className="row g-4">
        {/* Main Form Column */}
        <div className="col-12 col-lg-8">
          <form onSubmit={handleSubmit} noValidate>
            <div className="bg-white rounded-3 border shadow-sm p-4 mb-4">
              {/* Section 1: Basic Information */}
              <div className="d-flex align-items-center gap-2 mb-3 pb-2 border-bottom">
                <div
                  className="rounded-circle d-flex align-items-center justify-content-center"
                  style={{ width: '32px', height: '32px', backgroundColor: '#FDF0F0', color: '#8B1216' }}
                >
                  <User size={18} />
                </div>
                <div>
                  <h6 className="fw-bold m-0 text-sa-charcoal">1. Student & Parent Contact Details</h6>
                  <span className="text-muted small" style={{ fontSize: '0.8rem' }}>
                    Admin-entered basic identification
                  </span>
                </div>
              </div>

              <div className="row g-3 mb-4">
                {/* Student Full Name */}
                <div className="col-12 col-md-6">
                  <div className="d-flex justify-content-between align-items-center mb-1.5" style={{ minHeight: '24px' }}>
                    <label className="form-label small fw-semibold text-sa-charcoal m-0 text-nowrap">
                      Student Full Name <span className="text-danger">*</span>
                    </label>
                  </div>
                  <div className="input-group">
                    <span className="input-group-text bg-light text-muted" style={{ height: '38px' }}>
                      <User size={16} />
                    </span>
                    <input
                      type="text"
                      name="fullName"
                      value={formData.fullName}
                      onChange={handleInputChange}
                      placeholder="e.g., Rohan Ajay Sharma"
                      className={`form-control ${errors.fullName ? 'is-invalid' : ''}`}
                      style={{ height: '38px' }}
                      disabled={loading}
                    />
                    {errors.fullName && <div className="invalid-feedback">{errors.fullName}</div>}
                  </div>
                  <span className="text-muted small d-block mt-1" style={{ fontSize: '0.75rem', minHeight: '18px' }}>
                    Enter official name as per previous records.
                  </span>
                </div>

                {/* Roll Number / Admission ID (Auto-assigned per entry) */}
                <div className="col-12 col-md-6">
                  <div className="d-flex justify-content-between align-items-center mb-1.5" style={{ minHeight: '24px' }}>
                    <label className="form-label small fw-semibold text-sa-charcoal m-0 text-nowrap">
                      Roll Number / Admission ID
                    </label>
                    <button
                      type="button"
                      onClick={handleAutoAssignRollNumber}
                      className="btn btn-link p-0 text-decoration-none d-inline-flex align-items-center gap-1 text-success fw-semibold"
                      style={{ fontSize: '0.72rem' }}
                      title="Fetch next available unique roll number"
                    >
                      <RotateCcw size={11} /> Auto-assign Next
                    </button>
                  </div>
                  <div className="input-group">
                    <span className="input-group-text bg-light fw-bold text-muted" style={{ fontSize: '0.85rem', height: '38px' }}>
                      #
                    </span>
                    <input
                      type="text"
                      name="rollNumber"
                      value={formData.rollNumber}
                      onChange={handleInputChange}
                      placeholder="e.g. 11, 01, or custom"
                      className={`form-control ${errors.rollNumber ? 'is-invalid' : ''}`}
                      style={{ height: '38px' }}
                      disabled={loading}
                    />
                  </div>
                  {errors.rollNumber ? (
                    <div className="text-danger small mt-1" style={{ fontSize: '0.75rem' }}>
                      {errors.rollNumber}
                    </div>
                  ) : (
                    <span className="text-muted small d-block mt-1" style={{ fontSize: '0.75rem', minHeight: '18px' }}>
                      Sequential roll number (auto-incremented from previous student).
                    </span>
                  )}
                </div>

                {/* Student Email ID - Required Unique User ID */}
                <div className="col-12 col-md-6">
                  <div className="d-flex justify-content-between align-items-center mb-1.5" style={{ minHeight: '24px' }}>
                    <label className="form-label small fw-semibold text-sa-charcoal m-0 text-nowrap">
                      Student Email ID (User ID) <span className="text-danger">*</span>
                    </label>
                  </div>
                  <div className="input-group">
                    <span className="input-group-text bg-light text-muted" style={{ height: '38px' }}>
                      <Mail size={16} />
                    </span>
                    <input
                      type="email"
                      name="email"
                      value={formData.email}
                      onChange={handleInputChange}
                      placeholder="e.g., student.name@gmail.com"
                      className={`form-control ${errors.email ? 'is-invalid' : ''}`}
                      style={{ height: '38px' }}
                      disabled={loading}
                    />
                    {errors.email && <div className="invalid-feedback">{errors.email}</div>}
                  </div>
                  <span className="text-muted small d-block mt-1" style={{ fontSize: '0.75rem', minHeight: '18px' }}>
                    Student portal login User ID. Must be unique.
                  </span>
                </div>

                {/* Student Mobile Number - Required Unique Password & Contact */}
                <div className="col-12 col-md-6">
                  <div className="d-flex justify-content-between align-items-center mb-1.5" style={{ minHeight: '24px' }}>
                    <label className="form-label small fw-semibold text-sa-charcoal m-0 text-nowrap">
                      Student Mobile Number (Password) <span className="text-danger">*</span>
                    </label>
                  </div>
                  <div className="input-group">
                    <span className="input-group-text bg-light text-muted" style={{ height: '38px' }}>
                      <Phone size={16} />
                    </span>
                    <input
                      type="tel"
                      name="mobileNumber"
                      value={formData.mobileNumber}
                      onChange={handleInputChange}
                      maxLength={10}
                      placeholder="10-digit mobile number"
                      className={`form-control ${errors.mobileNumber ? 'is-invalid' : ''}`}
                      style={{ height: '38px' }}
                      disabled={loading}
                    />
                    {errors.mobileNumber && <div className="invalid-feedback">{errors.mobileNumber}</div>}
                  </div>
                  <span className="text-muted small d-block mt-1" style={{ fontSize: '0.75rem', minHeight: '18px' }}>
                    Default portal Password & contact. Must be unique.
                  </span>
                </div>

                {/* Father Mobile Number */}
                <div className="col-12 col-md-6">
                  <div className="d-flex justify-content-between align-items-center mb-1.5" style={{ minHeight: '24px' }}>
                    <label className="form-label small fw-semibold text-sa-charcoal m-0 text-nowrap">
                      Father Mobile Number <span className="text-danger">*</span>
                    </label>
                  </div>
                  <div className="input-group">
                    <span className="input-group-text bg-light text-muted" style={{ height: '38px' }}>
                      <Phone size={16} />
                    </span>
                    <input
                      type="tel"
                      name="fatherPhone"
                      value={formData.fatherPhone}
                      onChange={handleInputChange}
                      maxLength={10}
                      placeholder="Father 10-digit mobile"
                      className={`form-control ${errors.fatherPhone ? 'is-invalid' : ''}`}
                      style={{ height: '38px' }}
                      disabled={loading}
                    />
                    {errors.fatherPhone && <div className="invalid-feedback">{errors.fatherPhone}</div>}
                  </div>
                  <span className="text-muted small d-block mt-1" style={{ fontSize: '0.75rem', minHeight: '18px' }}>
                    Primary alert contact for gate entry & fee receipts.
                  </span>
                </div>

                {/* Mother Mobile Number */}
                <div className="col-12 col-md-6">
                  <div className="d-flex justify-content-between align-items-center mb-1.5" style={{ minHeight: '24px' }}>
                    <label className="form-label small fw-semibold text-sa-charcoal m-0 text-nowrap">
                      Mother Mobile Number <span className="text-danger">*</span>
                    </label>
                  </div>
                  <div className="input-group">
                    <span className="input-group-text bg-light text-muted" style={{ height: '38px' }}>
                      <Phone size={16} />
                    </span>
                    <input
                      type="tel"
                      name="motherPhone"
                      value={formData.motherPhone}
                      onChange={handleInputChange}
                      maxLength={10}
                      placeholder="Mother 10-digit mobile"
                      className={`form-control ${errors.motherPhone ? 'is-invalid' : ''}`}
                      style={{ height: '38px' }}
                      disabled={loading}
                    />
                    {errors.motherPhone && <div className="invalid-feedback">{errors.motherPhone}</div>}
                  </div>
                  <span className="text-muted small d-block mt-1" style={{ fontSize: '0.75rem', minHeight: '18px' }}>
                    Secondary parent contact for emergency & academic notices.
                  </span>
                </div>
              </div>

              {/* Section 2: Admission Type Selection */}
              <div className="d-flex align-items-center gap-2 mb-3 pb-2 border-bottom">
                <div
                  className="rounded-circle d-flex align-items-center justify-content-center"
                  style={{ width: '32px', height: '32px', backgroundColor: '#FDF0F0', color: '#8B1216' }}
                >
                  <Layers size={18} />
                </div>
                <div>
                  <h6 className="fw-bold m-0 text-sa-charcoal">2. Admission Type & Academic Program</h6>
                  <span className="text-muted small" style={{ fontSize: '0.8rem' }}>
                    Select single-year standard or integrated two-year program (11th + 12th)
                  </span>
                </div>
              </div>

              <div className="row g-3 mb-4">
                {[
                  {
                    id: '11th Standard Only',
                    title: '11th Standard Only',
                    subtitle: 'Single Year (2025-2026)',
                    desc: 'Admission for 11th Standard curriculum only.',
                    badge: 'Standard 1-Year'
                  },
                  {
                    id: '12th Standard Only',
                    title: '12th Standard Only',
                    subtitle: 'Single Year (2025-2026)',
                    desc: 'Direct admission for 12th Standard board / entrance prep.',
                    badge: 'Standard 1-Year'
                  },
                  {
                    id: '11th + 12th Standard (Two-Year Admission)',
                    title: '11th + 12th Standard',
                    subtitle: 'Two-Year Admission (2025-2027)',
                    desc: 'Combined 2-year integrated course with linked academic records & concession.',
                    badge: '✨ Integrated 2-Year'
                  }
                ].map(opt => {
                  const isSelected = formData.admissionType === opt.id;
                  return (
                    <div key={opt.id} className="col-12 col-md-4">
                      <div
                        onClick={() => handleInputChange({ target: { name: 'admissionType', value: opt.id } })}
                        className="p-3 rounded-3 border h-100 transition-all"
                        style={{
                          backgroundColor: isSelected ? '#FFF8F8' : '#FFFFFF',
                          borderColor: isSelected ? '#8B1216' : '#E2E8F0',
                          borderWidth: isSelected ? '2px' : '1px',
                          cursor: 'pointer',
                          boxShadow: isSelected ? '0 2px 8px rgba(139, 18, 22, 0.12)' : 'none'
                        }}
                      >
                        <div className="d-flex justify-content-between align-items-center mb-1">
                          <span
                            className="badge"
                            style={{
                              backgroundColor: isSelected ? 'rgba(139,18,22,0.1)' : '#F1F5F9',
                              color: isSelected ? '#8B1216' : '#475569',
                              fontSize: '10px'
                            }}
                          >
                            {opt.badge}
                          </span>
                          <input
                            type="radio"
                            name="admissionType"
                            checked={isSelected}
                            onChange={() => { }}
                            className="form-check-input"
                            style={{ accentColor: '#8B1216' }}
                          />
                        </div>
                        <h6 className="fw-bold mb-1" style={{ color: isSelected ? '#8B1216' : '#1E293B', fontSize: '13.5px' }}>
                          {opt.title}
                        </h6>
                        <span className="text-muted d-block small mb-1" style={{ fontSize: '11px' }}>
                          {opt.subtitle}
                        </span>
                        <p className="text-muted m-0" style={{ fontSize: '11px', lineHeight: 1.35 }}>
                          {opt.desc}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Section 3: Branch & Batch Allocation */}
              <div className="d-flex align-items-center gap-2 mb-3 pb-2 border-bottom">
                <div
                  className="rounded-circle d-flex align-items-center justify-content-center"
                  style={{ width: '32px', height: '32px', backgroundColor: '#FDF0F0', color: '#8B1216' }}
                >
                  <GraduationCap size={18} />
                </div>
                <div>
                  <h6 className="fw-bold m-0 text-sa-charcoal">
                    {formData.admissionType === '11th + 12th Standard (Two-Year Admission)'
                      ? '3. Academic Batch Allocation (Year 1 & Year 2)'
                      : '3. Branch, Institute & Batch Allocation (Admission Source of Truth)'}
                  </h6>
                  <span className="text-muted small" style={{ fontSize: '0.8rem' }}>
                    {formData.admissionType === '11th + 12th Standard (Two-Year Admission)'
                      ? 'Configure 11th Standard Active batch and linked 12th Standard Upcoming batch'
                      : 'Select Campus & Institute Unit, followed by Session (if Mangalvar Peth) and Academic Batch'}
                  </span>
                </div>
              </div>

              <div className="p-3 bg-light rounded-3 border mb-4">
                <div className="d-flex align-items-center gap-2 mb-2">
                  <span className="badge bg-primary bg-opacity-10 text-primary border border-primary border-opacity-25 px-2 py-1 fw-bold" style={{ fontSize: '11px' }}>
                    {formData.admissionType === '11th + 12th Standard (Two-Year Admission)' ? 'Year 1: 11th Standard (Active)' : 'Enrolled Standard'}
                  </span>
                </div>
                <BranchBatchSelector
                  branch={formData.branch}
                  session={formData.session}
                  academicBatch={formData.academicBatch}
                  centerType={formData.centerType}
                  onBranchChange={handleBranchChange}
                  onSessionChange={handleSessionChange}
                  onBatchChange={handleAcademicBatchChange}
                  onCenterTypeChange={handleCenterTypeChange}
                  showCenterType={true}
                  required={true}
                  disabled={loading}
                  fixedBranch={!isSuperAdmin}
                  allowedBranches={!isSuperAdmin ? [initialBranch] : undefined}
                  showAllOption={false}
                />

                {(errors.branch || errors.session || errors.academicBatch) && (
                  <div className="text-danger small mt-2">
                    {errors.branch || errors.session || errors.academicBatch}
                  </div>
                )}

                {/* If Two-Year Admission, show 2nd Year Linked Allocation Box */}
                {formData.admissionType === '11th + 12th Standard (Two-Year Admission)' && (
                  <div className="mt-3 pt-3 border-top">
                    <div className="d-flex align-items-center justify-content-between mb-2">
                      <span className="badge bg-success bg-opacity-10 text-success border border-success border-opacity-25 px-2 py-1 fw-bold" style={{ fontSize: '11px' }}>
                        Year 2: 12th Standard (Linked Academic Record - Upcoming)
                      </span>
                      <span className="small text-muted" style={{ fontSize: '11px' }}>
                        Academic Year: <strong>{formData.secondYearAcademicYear || '2026-2027'}</strong>
                      </span>
                    </div>

                    <div className="row g-2 align-items-center">
                      <div className="col-12 col-md-6">
                        <label className="form-label small fw-semibold text-sa-charcoal m-0 mb-1">
                          12th Academic Batch Stream
                        </label>
                        <select
                          name="secondYearAcademicBatch"
                          value={formData.secondYearAcademicBatch}
                          onChange={handleInputChange}
                          className="form-select form-select-sm"
                          style={{ height: '36px' }}
                        >
                          <option value="12th PCM">12th PCM (Physics, Chemistry, Maths)</option>
                          <option value="12th PCB">12th PCB (Physics, Chemistry, Biology)</option>
                          <option value="12th PCMB">12th PCMB (Integrated All-4)</option>
                        </select>
                      </div>

                      <div className="col-12 col-md-6">
                        <label className="form-label small fw-semibold text-sa-charcoal m-0 mb-1">
                          Linked Placement Tag
                        </label>
                        <input
                          type="text"
                          readOnly
                          value={`${formData.secondYearAcademicBatch || '12th PCM'} ${formData.branch}${formData.session ? ` (${formData.session})` : ''}`}
                          className="form-control form-control-sm bg-white"
                          style={{ height: '36px' }}
                        />
                      </div>
                    </div>
                  </div>
                )}

                <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mt-3 pt-2 border-top">
                  <div className="small text-sa-charcoal">
                    <span className="text-muted">Enrolled Program:</span>{' '}
                    <span className="badge bg-white text-dark border px-2 py-1 fw-bold">
                      {formData.admissionType}
                    </span>
                  </div>
                  <div className="small text-sa-charcoal">
                    <span className="text-muted">Primary Active Placement:</span>{' '}
                    <span className="badge py-1 px-2.5 rounded-pill fw-bold" style={{ backgroundColor: '#8B1216', color: '#FFFFFF' }}>
                      {formData.branch} • {formData.centerType ? `${formData.centerType} • ` : ''}{formData.session ? `${formData.session} • ` : ''}{formData.academicBatch}
                    </span>
                  </div>
                </div>
              </div>

              {/* Section 4: Fee Details */}
              <div className="d-flex align-items-center gap-2 mb-3 pb-2 border-bottom">
                <div
                  className="rounded-circle d-flex align-items-center justify-content-center"
                  style={{ width: '32px', height: '32px', backgroundColor: '#FDF0F0', color: '#8B1216' }}
                >
                  <CreditCard size={18} />
                </div>
                <div>
                  <h6 className="fw-bold m-0 text-sa-charcoal">4. Fee Details & Initial Collection</h6>
                  <span className="text-muted small" style={{ fontSize: '0.8rem' }}>
                    {formData.admissionType === '11th + 12th Standard (Two-Year Admission)'
                      ? 'Combined two-year course pricing, initial deposit, and remaining balance'
                      : 'Course pricing, initial deposit, and remaining balance'}
                  </span>
                </div>
              </div>

              <div className="row g-3 mb-4">
                {/* Total / Course Fees */}
                <div className="col-12 col-md-4">
                  <div className="d-flex justify-content-between align-items-center mb-1.5" style={{ minHeight: '24px' }}>
                    <label className="form-label small fw-semibold text-sa-charcoal m-0 text-nowrap">
                      {formData.admissionType === '11th + 12th Standard (Two-Year Admission)'
                        ? 'Combined Gross Fee (₹)'
                        : 'Course Fee (Gross) (₹)'} <span className="text-danger">*</span>
                    </label>
                  </div>
                  <div className="input-group">
                    <span className="input-group-text bg-light text-muted fw-bold" style={{ height: '38px' }}>₹</span>
                    <input
                      type="number"
                      name="originalFees"
                      value={formData.originalFees}
                      onChange={handleInputChange}
                      min="0"
                      step="500"
                      placeholder="e.g. 45000"
                      className={`form-control ${errors.originalFees ? 'is-invalid' : ''}`}
                      style={{ height: '38px' }}
                      disabled={loading}
                    />
                    {errors.originalFees && <div className="invalid-feedback">{errors.originalFees}</div>}
                  </div>
                  <span className="text-muted small d-block mt-1" style={{ fontSize: '0.75rem', minHeight: '18px' }}>
                    {formData.admissionType === '11th + 12th Standard (Two-Year Admission)'
                      ? 'Combined 11th + 12th catalog fee'
                      : 'Standard course catalog fee'}
                  </span>
                </div>

                {/* Paid Fees */}
                <div className="col-12 col-md-4">
                  <div className="d-flex justify-content-between align-items-center mb-1.5" style={{ minHeight: '24px' }}>
                    <label className="form-label small fw-semibold text-sa-charcoal m-0 text-nowrap">
                      Paid Fees (Initial) (₹) <span className="text-danger">*</span>
                    </label>
                  </div>
                  <div className="input-group">
                    <span className="input-group-text bg-light text-muted fw-bold" style={{ height: '38px' }}>₹</span>
                    <input
                      type="number"
                      name="paidFees"
                      value={formData.paidFees}
                      onChange={handleInputChange}
                      min="0"
                      step="500"
                      placeholder="e.g. 15000"
                      className={`form-control ${errors.paidFees ? 'is-invalid' : ''}`}
                      style={{ height: '38px' }}
                      disabled={loading}
                    />
                    {errors.paidFees && <div className="invalid-feedback">{errors.paidFees}</div>}
                  </div>
                  <span className="text-muted small d-block mt-1" style={{ fontSize: '0.75rem', minHeight: '18px' }}>
                    Initial deposit collected at admission
                  </span>
                </div>

                {/* Remaining Fees */}
                <div className="col-12 col-md-4">
                  <div className="d-flex justify-content-between align-items-center mb-1.5" style={{ minHeight: '24px' }}>
                    <label className="form-label small fw-semibold text-sa-charcoal m-0 text-nowrap">
                      Remaining Fees (₹)
                    </label>
                  </div>
                  <div className="input-group">
                    <span className="input-group-text bg-light text-muted fw-bold" style={{ height: '38px' }}>₹</span>
                    <input
                      type="text"
                      name="remainingFees"
                      value={formData.remainingFees}
                      readOnly
                      className="form-control fw-bold text-danger bg-light"
                      style={{ height: '38px' }}
                    />
                  </div>
                  <span className="text-muted small d-block mt-1" style={{ fontSize: '0.75rem', minHeight: '18px' }}>
                    Auto-calculated balance
                  </span>
                </div>
              </div>

              {/* Strict Firm & Payment Mode (Cash / Online + Who Paid & To Whom) for Initial Downpayment */}
              {Number(formData.paidFees) > 0 && (
                <div className="p-3 p-md-3.5 rounded-3 border bg-light-subtle mb-4">
                  <div className="d-flex flex-column flex-sm-row align-items-sm-center justify-content-between gap-2 mb-3 pb-2 border-bottom">
                    <div className="d-flex align-items-center gap-2">
                      <Building2 size={16} className="text-sa-primary" />
                      <span className="fw-bold small text-sa-charcoal">
                        Initial Fee Collection — Firm &amp; Payment Details ({formData.branch})
                      </span>
                    </div>
                    <span className="badge bg-danger-subtle text-danger border border-danger-subtle" style={{ fontSize: '11px' }}>
                      Strict Firm Assignment
                    </span>
                  </div>

                  {/* Receiving Firm Selection (Strictly scoped to active branch) */}
                  <div className="mb-3">
                    <label className="form-label small fw-semibold text-sa-charcoal mb-1.5 d-block">
                      Receiving Firm ({formData.branch} Branch Only) <span className="text-danger">*</span>
                    </label>
                    <div className="d-flex flex-wrap gap-2">
                      {getFirmsForBranch(formData.branch).map((f) => {
                        const active = formData.initialFeeFirmCode === f.firm_code;
                        return (
                          <button
                            key={f.firm_code}
                            type="button"
                            disabled={loading}
                            onClick={() => {
                              setFormData((prev) => ({ ...prev, initialFeeFirmCode: f.firm_code }));
                              if (errors.initialFeeFirmCode) {
                                setErrors((prev) => ({ ...prev, initialFeeFirmCode: '' }));
                              }
                            }}
                            className={`btn btn-sm px-3 py-2 fw-semibold d-inline-flex align-items-center gap-2 ${
                              active ? 'btn-danger shadow-xs' : 'btn-outline-secondary bg-white'
                            }`}
                            style={active ? { backgroundColor: '#8B1216', borderColor: '#8B1216' } : {}}
                          >
                            <CheckCircle2 size={14} />
                            <span>{f.display_name}</span>
                            <span
                              className={`badge ${active ? 'bg-white text-danger' : 'bg-light text-muted border'}`}
                              style={{ fontSize: '10px' }}
                            >
                              {f.timing}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                    {errors.initialFeeFirmCode && (
                      <div className="text-danger small mt-1">{errors.initialFeeFirmCode}</div>
                    )}
                  </div>

                  {/* Payment Mode: Cash or Online */}
                  <div className="row g-3">
                    <div className="col-12 col-md-4">
                      <label className="form-label small fw-semibold text-sa-charcoal mb-1">
                        Payment Mode <span className="text-danger">*</span>
                      </label>
                      <div className="btn-group w-100" role="group" aria-label="Initial Payment Mode">
                        {['Cash', 'Online'].map((modeOpt) => {
                          const active = formData.initialFeePaymentMode === modeOpt;
                          return (
                            <button
                              key={modeOpt}
                              type="button"
                              disabled={loading}
                              onClick={() =>
                                setFormData((prev) => ({ ...prev, initialFeePaymentMode: modeOpt }))
                              }
                              className={`btn btn-sm py-2 fw-semibold ${
                                active ? 'btn-danger' : 'btn-outline-secondary bg-white'
                              }`}
                              style={active ? { backgroundColor: '#8B1216', borderColor: '#8B1216' } : {}}
                            >
                              {modeOpt}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {formData.initialFeePaymentMode === 'Cash' ? (
                      <>
                        <div className="col-12 col-md-4">
                          <label className="form-label small fw-semibold text-sa-charcoal mb-1">
                            Cash Paid By (Who Paid Cash) <span className="text-danger">*</span>
                          </label>
                          <input
                            type="text"
                            name="initialFeeCashPaidBy"
                            value={formData.initialFeeCashPaidBy}
                            onChange={handleInputChange}
                            placeholder="e.g. Parent / Student Name"
                            className={`form-control form-control-sm ${errors.initialFeeCashPaidBy ? 'is-invalid' : ''}`}
                            style={{ height: '38px' }}
                            disabled={loading}
                          />
                          {errors.initialFeeCashPaidBy && (
                            <div className="invalid-feedback">{errors.initialFeeCashPaidBy}</div>
                          )}
                        </div>
                        <div className="col-12 col-md-4">
                          <label className="form-label small fw-semibold text-sa-charcoal mb-1">
                            Cash Received By (To Whom Paid) <span className="text-danger">*</span>
                          </label>
                          <input
                            type="text"
                            name="initialFeeCashReceivedBy"
                            value={formData.initialFeeCashReceivedBy}
                            onChange={handleInputChange}
                            placeholder="e.g. Staff / Admin Name"
                            className={`form-control form-control-sm ${errors.initialFeeCashReceivedBy ? 'is-invalid' : ''}`}
                            style={{ height: '38px' }}
                            disabled={loading}
                          />
                          {errors.initialFeeCashReceivedBy && (
                            <div className="invalid-feedback">{errors.initialFeeCashReceivedBy}</div>
                          )}
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="col-12 col-md-4">
                          <label className="form-label small fw-semibold text-sa-charcoal mb-1">
                            Online Channel
                          </label>
                          <select
                            name="initialFeeOnlineChannel"
                            value={formData.initialFeeOnlineChannel}
                            onChange={handleInputChange}
                            className="form-select form-select-sm"
                            style={{ height: '38px' }}
                            disabled={loading}
                          >
                            <option value="Online - UPI">Online - UPI</option>
                            <option value="Online - Bank Transfer / NEFT">Online - Bank Transfer / NEFT</option>
                            <option value="Online - Debit / Credit Card">Online - Debit / Credit Card</option>
                            <option value="Online - Other">Online - Other</option>
                          </select>
                        </div>
                        <div className="col-12 col-md-4">
                          <label className="form-label small fw-semibold text-sa-charcoal mb-1">
                            Transaction ID / Reference No. <span className="text-danger">*</span>
                          </label>
                          <input
                            type="text"
                            name="initialFeeTransactionRef"
                            value={formData.initialFeeTransactionRef}
                            onChange={handleInputChange}
                            placeholder="e.g. UPI-984210029 / UTR Ref"
                            className={`form-control form-control-sm ${errors.initialFeeTransactionRef ? 'is-invalid' : ''}`}
                            style={{ height: '38px' }}
                            disabled={loading}
                          />
                          {errors.initialFeeTransactionRef && (
                            <div className="invalid-feedback">{errors.initialFeeTransactionRef}</div>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                </div>
              )}

              {/* Books Fee – Abhishek Traders (Separate from Tuition Fees) */}
              <div
                className="p-3 p-md-4 rounded-3 border mb-4"
                style={{ backgroundColor: '#FFFBEB', borderColor: '#FDE68A' }}
              >
                <div className="d-flex flex-column flex-sm-row align-items-start align-items-sm-center justify-content-between gap-2 mb-3 pb-2 border-bottom border-warning border-opacity-25">
                  <div className="d-flex align-items-center gap-2">
                    <div
                      className="rounded-circle d-flex align-items-center justify-content-center"
                      style={{ width: '30px', height: '30px', backgroundColor: '#FEF3C7', color: '#B45309' }}
                    >
                      <BookOpen size={16} />
                    </div>
                    <div>
                      <h6 className="fw-bold m-0 text-sa-charcoal" style={{ fontSize: '0.92rem' }}>
                        Books Fee – Abhishek Traders
                      </h6>
                      <span className="text-muted small" style={{ fontSize: '0.76rem' }}>
                        Vendor: <strong>Abhishek Traders</strong> • Recorded separately from tuition &amp; admission fees
                      </span>
                    </div>
                  </div>
                  <span className="badge bg-warning-subtle text-warning-emphasis border border-warning-subtle px-2.5 py-1 rounded-pill fw-semibold" style={{ fontSize: '0.72rem' }}>
                    Separate Books Ledger
                  </span>
                </div>

                <div className="row g-3">
                  <div className="col-12 col-md-4">
                    <label className="form-label small fw-semibold text-sa-charcoal mb-1">
                      Books Fee Amount (₹)
                    </label>
                    <div className="input-group">
                      <span className="input-group-text bg-white text-muted fw-bold" style={{ height: '38px' }}>₹</span>
                      <input
                        type="number"
                        name="booksFeeTotal"
                        value={formData.booksFeeTotal}
                        onChange={handleInputChange}
                        min="0"
                        step="1"
                        placeholder="e.g. 4500"
                        className={`form-control ${errors.booksFeeTotal ? 'is-invalid' : ''}`}
                        style={{ height: '38px' }}
                        disabled={loading}
                      />
                      {errors.booksFeeTotal && <div className="invalid-feedback">{errors.booksFeeTotal}</div>}
                    </div>
                  </div>

                  <div className="col-12 col-md-4">
                    <label className="form-label small fw-semibold text-sa-charcoal mb-1">
                      Books Fee Paid (₹)
                    </label>
                    <div className="input-group">
                      <span className="input-group-text bg-white text-muted fw-bold" style={{ height: '38px' }}>₹</span>
                      <input
                        type="number"
                        name="booksFeePaid"
                        value={formData.booksFeePaid}
                        onChange={handleInputChange}
                        min="0"
                        step="1"
                        placeholder="e.g. 4500"
                        className={`form-control ${errors.booksFeePaid ? 'is-invalid' : ''}`}
                        style={{ height: '38px' }}
                        disabled={loading}
                      />
                      {errors.booksFeePaid && <div className="invalid-feedback">{errors.booksFeePaid}</div>}
                    </div>
                  </div>

                  <div className="col-12 col-md-4">
                    <label className="form-label small fw-semibold text-sa-charcoal mb-1">
                      Books Fee Pending (₹)
                    </label>
                    <div className="input-group">
                      <span className="input-group-text bg-white text-muted fw-bold" style={{ height: '38px' }}>₹</span>
                      <input
                        type="text"
                        readOnly
                        value={Math.max(0, (Number(formData.booksFeeTotal) || 0) - (Number(formData.booksFeePaid) || 0))}
                        className="form-control fw-bold bg-light text-warning-emphasis"
                        style={{ height: '38px' }}
                      />
                    </div>
                  </div>

                  <div className="col-12 col-md-4">
                    <label className="form-label small fw-semibold text-sa-charcoal mb-1">
                      Books Payment Mode
                    </label>
                    <select
                      name="booksFeePaymentMode"
                      value={formData.booksFeePaymentMode}
                      onChange={handleInputChange}
                      className="form-select"
                      style={{ height: '38px' }}
                      disabled={loading}
                    >
                      <option value="Cash">Cash</option>
                      <option value="UPI / Online Transfer">UPI / Online Transfer</option>
                      <option value="Cheque">Cheque</option>
                      <option value="Card">Card</option>
                    </select>
                  </div>

                  <div className="col-12 col-md-4">
                    <label className="form-label small fw-semibold text-sa-charcoal mb-1">
                      Books Payment Date
                    </label>
                    <input
                      type="date"
                      name="booksFeePaymentDate"
                      value={formData.booksFeePaymentDate}
                      onChange={handleInputChange}
                      className="form-control"
                      style={{ height: '38px' }}
                      disabled={loading}
                    />
                  </div>

                  <div className="col-12 col-md-4">
                    <label className="form-label small fw-semibold text-sa-charcoal mb-1">
                      Transaction / Reference No.
                    </label>
                    <input
                      type="text"
                      name="booksFeeTransactionRef"
                      value={formData.booksFeeTransactionRef}
                      onChange={handleInputChange}
                      placeholder="UTR / Cheque / Receipt Ref (optional)"
                      className="form-control"
                      style={{ height: '38px' }}
                      disabled={loading}
                    />
                  </div>
                </div>
              </div>

              {/* Section 5: Fee Concession & Scholarship (Configurable) */}
              <div className="d-flex align-items-center gap-2 mb-3 pb-2 border-bottom">
                <div
                  className="rounded-circle d-flex align-items-center justify-content-center"
                  style={{ width: '32px', height: '32px', backgroundColor: '#FDF0F0', color: '#8B1216' }}
                >
                  <Tag size={18} />
                </div>
                <div>
                  <h6 className="fw-bold m-0 text-sa-charcoal">5. Fee Concession & Scholarship (Configurable)</h6>
                  <span className="text-muted small" style={{ fontSize: '0.8rem' }}>
                    Configure concession as Fixed Amount, Percentage, or Custom Amount (Requires Superadmin approval)
                  </span>
                </div>
              </div>

              {/* Concession Type Switcher */}
              <div className="mb-3">
                <label className="form-label small fw-semibold text-sa-charcoal mb-1.5 d-block">
                  Concession Mode:
                </label>
                <div className="btn-group w-100" role="group">
                  {[
                    { id: 'fixed', label: 'Fixed Amount (₹)' },
                    { id: 'percentage', label: 'Percentage (%)' },
                    { id: 'custom', label: 'Custom Amount (₹)' }
                  ].map(m => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => handleInputChange({ target: { name: 'concessionType', value: m.id } })}
                      className="btn btn-sm py-1.5 fw-semibold transition-all"
                      style={{
                        backgroundColor: formData.concessionType === m.id ? '#8B1216' : '#FFFFFF',
                        color: formData.concessionType === m.id ? '#FFFFFF' : '#475569',
                        borderColor: '#CBD5E1',
                        fontSize: '12px'
                      }}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="row g-3 mb-4">
                {/* Concession Value Input */}
                <div className="col-12 col-md-4">
                  <div className="d-flex justify-content-between align-items-center mb-1.5" style={{ minHeight: '24px' }}>
                    <label className="form-label small fw-semibold text-sa-charcoal m-0 text-nowrap">
                      {formData.concessionType === 'percentage'
                        ? 'Concession (%)'
                        : 'Concession Amount (₹)'}
                    </label>
                    {Number(formData.discountAmount) > 0 ? (
                      <span className="badge bg-warning-subtle text-warning-emphasis border border-warning-subtle fw-bold text-nowrap" style={{ fontSize: '10px' }}>
                        - ₹{Number(formData.discountAmount).toLocaleString('en-IN')}
                      </span>
                    ) : (
                      <span className="badge bg-light text-muted border fw-normal text-nowrap" style={{ fontSize: '10px' }}>
                        ₹0
                      </span>
                    )}
                  </div>
                  <div className="input-group">
                    <span className="input-group-text bg-light text-muted fw-bold" style={{ height: '38px' }}>
                      {formData.concessionType === 'percentage' ? '%' : '₹'}
                    </span>
                    <input
                      type="number"
                      name="concessionValue"
                      value={formData.concessionValue}
                      onChange={handleInputChange}
                      min="0"
                      step={formData.concessionType === 'percentage' ? '1' : '500'}
                      placeholder={formData.concessionType === 'percentage' ? 'e.g. 10' : 'e.g. 5000'}
                      className="form-control"
                      style={{ height: '38px' }}
                      disabled={loading}
                    />
                  </div>
                  <span className="text-muted small d-block mt-1 text-truncate" style={{ fontSize: '11px', minHeight: '17px' }}>
                    {formData.concessionType === 'percentage'
                      ? `Calculates ₹${Number(formData.discountAmount).toLocaleString('en-IN')} off combined course fee`
                      : 'Deducted from gross course fee'}
                  </span>
                </div>

                {/* Concession Reason */}
                <div className="col-12 col-md-4">
                  <div className="d-flex justify-content-between align-items-center mb-1.5" style={{ minHeight: '24px' }}>
                    <label className="form-label small fw-semibold text-sa-charcoal m-0 text-nowrap">
                      Concession Reason
                    </label>
                    <span className="badge bg-light text-muted border fw-normal text-nowrap" style={{ fontSize: '10px' }}>
                      Optional
                    </span>
                  </div>
                  <input
                    type="text"
                    name="discountReason"
                    value={formData.discountReason}
                    onChange={handleInputChange}
                    placeholder="e.g., Merit Scholarship, Two-Year Package"
                    className="form-control"
                    style={{ height: '38px' }}
                    disabled={loading}
                  />
                  <span className="text-muted small d-block mt-1 text-truncate" style={{ fontSize: '11px', minHeight: '17px' }}>
                    Reason for Admin / Superadmin approval
                  </span>
                </div>

                {/* Recommended By */}
                <div className="col-12 col-md-4">
                  <div className="d-flex justify-content-between align-items-center mb-1.5" style={{ minHeight: '24px' }}>
                    <label className="form-label small fw-semibold text-sa-charcoal m-0 text-nowrap">
                      Recommended By
                    </label>
                    <span className="badge bg-light text-muted border fw-normal text-nowrap" style={{ fontSize: '10px' }}>
                      Authorized Officer
                    </span>
                  </div>
                  <input
                    type="text"
                    name="discountRecommendedBy"
                    value={formData.discountRecommendedBy}
                    onChange={handleInputChange}
                    placeholder="e.g., Miss Shilpa (Counselor)"
                    className="form-control"
                    style={{ height: '38px' }}
                    disabled={loading}
                  />
                  <span className="text-muted small d-block mt-1 text-truncate" style={{ fontSize: '11px', minHeight: '17px' }}>
                    Authorizing officer recommending concession
                  </span>
                </div>

                {/* Quick Presets based on concession type */}
                <div className="col-12 mt-1">
                  <div
                    className="d-flex align-items-center gap-1.5 flex-wrap p-2 rounded-2"
                    style={{ backgroundColor: '#F8FAFC', border: '1px solid #E2E8F0' }}
                  >
                    <span className="text-muted small fw-semibold me-1" style={{ fontSize: '11px' }}>
                      ⚡ Quick Presets:
                    </span>
                    {(formData.concessionType === 'percentage'
                      ? [
                        { label: '5%', val: 5 },
                        { label: '10%', val: 10 },
                        { label: '15%', val: 15 },
                        { label: '20%', val: 20 },
                        { label: '25%', val: 25 },
                        { label: '0%', val: 0 }
                      ]
                      : [
                        { label: '₹2,000', val: 2000 },
                        { label: '₹5,000', val: 5000 },
                        { label: '₹10,000', val: 10000 },
                        { label: '₹15,000', val: 15000 },
                        { label: '₹20,000', val: 20000 },
                        { label: 'Clear (₹0)', val: 0 }
                      ]
                    ).map((p) => (
                      <button
                        key={p.label}
                        type="button"
                        onClick={() => {
                          handleInputChange({ target: { name: 'concessionValue', value: p.val } });
                        }}
                        className="btn btn-xs py-0.5 px-2.5 rounded-pill fw-semibold transition-all"
                        style={{
                          fontSize: '11px',
                          backgroundColor: Number(formData.concessionValue) === p.val ? '#FEF3C7' : '#FFFFFF',
                          color: Number(formData.concessionValue) === p.val ? '#B45309' : '#475569',
                          border: Number(formData.concessionValue) === p.val ? '1.5px solid #F59E0B' : '1px solid #CBD5E1'
                        }}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Combined Course Fee Calculation for Two-Year Admission */}
                {formData.admissionType === '11th + 12th Standard (Two-Year Admission)' && (
                  <div className="col-12 mt-2">
                    <div className="p-3 rounded-2 border" style={{ backgroundColor: '#F0FDF4', borderColor: '#BBF7D0' }}>
                      <div className="d-flex align-items-center justify-content-between mb-2">
                        <span className="fw-bold text-success small d-flex align-items-center gap-1.5">
                          <Sparkles size={16} />
                          Two-Year Combined Course Fee Calculation:
                        </span>
                        <span className="badge bg-success text-white" style={{ fontSize: '10px' }}>
                          Single Combined Fee
                        </span>
                      </div>
                      <div className="row g-2 text-center small">
                        <div className="col-12 col-md-4">
                          <div className="p-2.5 bg-white rounded border h-100 d-flex flex-column justify-content-center">
                            <span className="text-muted d-block" style={{ fontSize: '11px' }}>Combined Course Fee (Gross)</span>
                            <strong className="text-sa-charcoal" style={{ fontSize: '15px' }}>
                              ₹{Number(formData.originalFees).toLocaleString('en-IN')}
                            </strong>
                          </div>
                        </div>
                        <div className="col-12 col-md-4">
                          <div className="p-2.5 bg-white rounded border h-100 d-flex flex-column justify-content-center">
                            <span className="text-muted d-block" style={{ fontSize: '11px' }}>Total Concession Applied</span>
                            <strong className="text-success" style={{ fontSize: '15px' }}>
                              {Number(formData.discountAmount) > 0 ? `- ₹${Number(formData.discountAmount).toLocaleString('en-IN')}` : '₹0'}
                            </strong>
                          </div>
                        </div>
                        <div className="col-12 col-md-4">
                          <div className="p-2.5 bg-white rounded border h-100 d-flex flex-column justify-content-center" style={{ borderColor: '#86EFAC' }}>
                            <span className="text-muted d-block" style={{ fontSize: '11px' }}>Final Net Payable (Single Combined Amount)</span>
                            <strong className="text-success fw-extrabold" style={{ fontSize: '17px' }}>
                              ₹{Number(formData.totalFees).toLocaleString('en-IN')}
                            </strong>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* Concession Approval Decision: Admin Approval vs Super Admin Request */}
                {Number(formData.discountAmount) > 0 && (
                  <div className="col-12 mt-2">
                    <div className="p-3 rounded-2" style={{ backgroundColor: '#F8FAFC', border: '1px solid #CBD5E1' }}>
                      <div className="d-flex align-items-center justify-content-between mb-2 flex-wrap gap-1">
                        <label className="form-label small fw-bold text-sa-charcoal m-0 d-flex align-items-center gap-1.5">
                          <ShieldCheck size={16} style={{ color: '#8B1216' }} />
                          <span>Concession Approval Option:</span>
                        </label>
                        <span
                          className="badge rounded-pill fw-semibold"
                          style={{
                            backgroundColor: formData.concessionApprovalMode === 'ADMIN_APPROVED' ? '#DCFCE7' : '#FEF3C7',
                            color: formData.concessionApprovalMode === 'ADMIN_APPROVED' ? '#15803D' : '#B45309',
                            border: `1px solid ${formData.concessionApprovalMode === 'ADMIN_APPROVED' ? '#86EFAC' : '#FDE68A'}`,
                            fontSize: '11px',
                            padding: '4px 10px'
                          }}
                        >
                          {formData.concessionApprovalMode === 'ADMIN_APPROVED'
                            ? '✓ Approved by Admin Itself (Notifies Super Admin)'
                            : '⏳ Request for Super Admin Approval'}
                        </span>
                      </div>

                      <div className="row g-2">
                        {/* Option A: Approved by Admin Itself */}
                        <div className="col-12 col-md-6">
                          <div
                            role="button"
                            onClick={() => handleInputChange({ target: { name: 'concessionApprovalMode', value: 'ADMIN_APPROVED' } })}
                            className="p-2.5 rounded-2 border transition-all h-100 d-flex flex-column justify-content-between"
                            style={{
                              cursor: 'pointer',
                              backgroundColor: formData.concessionApprovalMode === 'ADMIN_APPROVED' ? '#FFFFFF' : '#F1F5F9',
                              borderColor: formData.concessionApprovalMode === 'ADMIN_APPROVED' ? '#16A34A' : '#CBD5E1',
                              borderWidth: formData.concessionApprovalMode === 'ADMIN_APPROVED' ? '2px' : '1px',
                              boxShadow: formData.concessionApprovalMode === 'ADMIN_APPROVED' ? '0 2px 8px rgba(22, 163, 74, 0.14)' : 'none'
                            }}
                          >
                            <div className="d-flex align-items-center gap-2 mb-1">
                              <input
                                type="radio"
                                className="form-check-input m-0"
                                name="concessionApprovalMode"
                                value="ADMIN_APPROVED"
                                checked={formData.concessionApprovalMode === 'ADMIN_APPROVED'}
                                onChange={() => handleInputChange({ target: { name: 'concessionApprovalMode', value: 'ADMIN_APPROVED' } })}
                                style={{ accentColor: '#16A34A', cursor: 'pointer', width: '16px', height: '16px' }}
                              />
                              <strong className="text-success small" style={{ fontSize: '13px' }}>
                                Approved by Admin Itself
                              </strong>
                            </div>
                            <span className="text-muted small ps-4" style={{ fontSize: '11px', lineHeight: 1.4 }}>
                              Admin approves this concession directly. Super Admin receives an instant notification detailing <strong>who approved</strong> ({user?.name || 'Admin'}), <strong>how much</strong> (₹{Number(formData.discountAmount).toLocaleString()}), and <strong>to whom</strong> ({formData.fullName || 'Student'}).
                            </span>
                          </div>
                        </div>

                        {/* Option B: Request for Super Admin Approval */}
                        <div className="col-12 col-md-6">
                          <div
                            role="button"
                            onClick={() => handleInputChange({ target: { name: 'concessionApprovalMode', value: 'REQUEST_SUPERADMIN' } })}
                            className="p-2.5 rounded-2 border transition-all h-100 d-flex flex-column justify-content-between"
                            style={{
                              cursor: 'pointer',
                              backgroundColor: formData.concessionApprovalMode === 'REQUEST_SUPERADMIN' ? '#FFFFFF' : '#F1F5F9',
                              borderColor: formData.concessionApprovalMode === 'REQUEST_SUPERADMIN' ? '#D97706' : '#CBD5E1',
                              borderWidth: formData.concessionApprovalMode === 'REQUEST_SUPERADMIN' ? '2px' : '1px',
                              boxShadow: formData.concessionApprovalMode === 'REQUEST_SUPERADMIN' ? '0 2px 8px rgba(217, 119, 6, 0.14)' : 'none'
                            }}
                          >
                            <div className="d-flex align-items-center gap-2 mb-1">
                              <input
                                type="radio"
                                className="form-check-input m-0"
                                name="concessionApprovalMode"
                                value="REQUEST_SUPERADMIN"
                                checked={formData.concessionApprovalMode === 'REQUEST_SUPERADMIN'}
                                onChange={() => handleInputChange({ target: { name: 'concessionApprovalMode', value: 'REQUEST_SUPERADMIN' } })}
                                style={{ accentColor: '#D97706', cursor: 'pointer', width: '16px', height: '16px' }}
                              />
                              <strong className="text-warning-emphasis small" style={{ fontSize: '13px' }}>
                                Request Super Admin Approval
                              </strong>
                            </div>
                            <span className="text-muted small ps-4" style={{ fontSize: '11px', lineHeight: 1.4 }}>
                              Forward this concession request to the Super Admin approval queue. Concession remains pending until Super Admin review &amp; sign-off.
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {Number(formData.discountAmount) > 0 && (
                  <div className="col-12">
                    <div
                      className="p-2.5 rounded-2 d-flex align-items-center gap-2 small"
                      style={{
                        backgroundColor: formData.concessionApprovalMode === 'ADMIN_APPROVED' ? '#F0FDF4' : '#FEF3C7',
                        border: `1px solid ${formData.concessionApprovalMode === 'ADMIN_APPROVED' ? '#BBF7D0' : '#FDE68A'}`,
                        color: formData.concessionApprovalMode === 'ADMIN_APPROVED' ? '#166534' : '#92400E'
                      }}
                    >
                      <ShieldCheck
                        size={16}
                        className={`${formData.concessionApprovalMode === 'ADMIN_APPROVED' ? 'text-success' : 'text-warning-emphasis'} flex-shrink-0`}
                      />
                      <span style={{ fontSize: '11.5px', lineHeight: 1.4 }}>
                        {formData.concessionApprovalMode === 'ADMIN_APPROVED' ? (
                          <>
                            <strong>Concession Policy (Approved by Admin):</strong> Concession of <strong>₹{Number(formData.discountAmount).toLocaleString('en-IN')}</strong> will be approved by <strong>{user?.name || user?.full_name || 'Admin'}</strong> directly, reducing gross fees from ₹{Number(formData.originalFees).toLocaleString('en-IN')} to ₹{Math.max(0, Number(formData.originalFees) - Number(formData.discountAmount)).toLocaleString('en-IN')}. Super Admin will receive an automated notification with full approval details.
                          </>
                        ) : (
                          <>
                            <strong>Concession Policy (Super Admin Requested):</strong> Concession request of <strong>₹{Number(formData.discountAmount).toLocaleString('en-IN')}</strong> reduces gross fees to ₹{Math.max(0, Number(formData.originalFees) - Number(formData.discountAmount)).toLocaleString('en-IN')} upon Super Admin review &amp; approval.
                          </>
                        )}
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {/* Fee Breakdown Visual Indicator (Gross Tuition + Abhishek Traders Books Fees) */}
              {(() => {
                const tuitionOrig = Number(formData.originalFees || 0);
                const concessionAmt = Number(formData.discountAmount || 0);
                const tuitionNet = Math.max(0, tuitionOrig - concessionAmt);
                const tuitionPaid = Number(formData.paidFees || 0);
                const booksTotalVal = Math.max(0, Number(formData.booksFeeTotal) || Number(formData.booksFeePaid) || 0);
                const booksPaidVal = Math.max(0, Number(formData.booksFeePaid) || 0);
                const grossCombined = tuitionOrig + booksTotalVal;
                const netCombined = tuitionNet + booksTotalVal;
                const paidCombined = tuitionPaid + booksPaidVal;
                const pendingCombined = Math.max(0, netCombined - paidCombined);
                const pctCombined = netCombined > 0 ? Math.min(100, Math.round((paidCombined / netCombined) * 100)) : 0;

                return (
                  <div
                    className="mt-4 p-3 rounded-3"
                    style={{ backgroundColor: '#F8F9FA', border: '1px solid #E9ECEF' }}
                  >
                    <div className="d-flex justify-content-between align-items-center mb-1 small">
                      <span className="text-muted fw-semibold">Fee Collection Progress:</span>
                      <span className="fw-bold text-sa-charcoal">
                        ₹{paidCombined.toLocaleString('en-IN')} of ₹{netCombined.toLocaleString('en-IN')} ({pctCombined}%)
                      </span>
                    </div>
                    <div className="progress" style={{ height: '8px', borderRadius: '4px' }}>
                      <div
                        className="progress-bar transition-all"
                        role="progressbar"
                        style={{
                          width: `${pctCombined}%`,
                          backgroundColor: '#8B1216',
                          borderRadius: '4px'
                        }}
                      />
                    </div>

                    {/* 5-Card Financial Breakdown Banner */}
                    <div className="row g-2 mt-2 pt-2 border-top">
                      <div className="col-6 col-md">
                        <div className="p-2 rounded-2 bg-white border text-center h-100 shadow-2xs">
                          <span className="small text-muted d-block" style={{ fontSize: '10.5px' }}>
                            1. Gross Tuition{booksTotalVal > 0 ? ' + Books' : ''}
                          </span>
                          <strong className="text-sa-charcoal d-block mt-0.5" style={{ fontSize: '14.5px' }}>
                            ₹{grossCombined.toLocaleString('en-IN')}
                          </strong>
                          <span className="text-muted text-xs" style={{ fontSize: '10px' }}>
                            {booksTotalVal > 0
                              ? `Tuition ₹${tuitionOrig.toLocaleString('en-IN')} + Books ₹${booksTotalVal.toLocaleString('en-IN')}`
                              : 'Standard Fee'}
                          </span>
                        </div>
                      </div>

                      <div className="col-6 col-md">
                        <div
                          className="p-2 rounded-2 bg-white border text-center h-100 shadow-2xs"
                          style={{ borderColor: concessionAmt > 0 ? '#FCD34D' : '#E2E8F0' }}
                        >
                          <span className="small text-muted d-block" style={{ fontSize: '10.5px' }}>2. Concession</span>
                          <strong className="d-block mt-0.5 text-warning-emphasis" style={{ fontSize: '14.5px' }}>
                            {concessionAmt > 0 ? `- ₹${concessionAmt.toLocaleString('en-IN')}` : '₹0'}
                          </strong>
                          <span className="text-muted text-xs" style={{ fontSize: '10px' }}>
                            {concessionAmt > 0 ? 'Concession Applied' : 'No Concession'}
                          </span>
                        </div>
                      </div>

                      <div className="col-6 col-md">
                        <div className="p-2 rounded-2 bg-white border text-center h-100 shadow-2xs" style={{ borderColor: '#93C5FD', backgroundColor: '#F0F9FF' }}>
                          <span className="small text-muted d-block" style={{ fontSize: '10.5px' }}>
                            3. Net Course{booksTotalVal > 0 ? ' + Books' : ' Fee'}
                          </span>
                          <strong className="d-block mt-0.5 text-primary fw-bold" style={{ fontSize: '14.5px' }}>
                            ₹{netCombined.toLocaleString('en-IN')}
                          </strong>
                          <span className="text-primary text-opacity-75 text-xs fw-semibold" style={{ fontSize: '10px' }}>
                            {booksTotalVal > 0
                              ? `Tuition ₹${tuitionNet.toLocaleString('en-IN')} + Books ₹${booksTotalVal.toLocaleString('en-IN')}`
                              : 'Net Payable'}
                          </span>
                        </div>
                      </div>

                      <div className="col-6 col-md">
                        <div className="p-2 rounded-2 bg-white border text-center h-100 shadow-2xs">
                          <span className="small text-muted d-block" style={{ fontSize: '10.5px' }}>4. Downpayment</span>
                          <strong className="d-block mt-0.5 text-success" style={{ fontSize: '14.5px' }}>
                            ₹{paidCombined.toLocaleString('en-IN')}
                          </strong>
                          <span className="text-success text-opacity-75 text-xs" style={{ fontSize: '10px' }}>
                            {booksPaidVal > 0
                              ? `Tuition ₹${tuitionPaid.toLocaleString('en-IN')} + Books ₹${booksPaidVal.toLocaleString('en-IN')}`
                              : 'Paid to Date'}
                          </span>
                        </div>
                      </div>

                      <div className="col-12 col-md">
                        <div
                          className="p-2 rounded-2 border text-center h-100 shadow-2xs"
                          style={{ backgroundColor: '#FFF5F5', borderColor: '#FCA5A5' }}
                        >
                          <span className="small text-danger d-block fw-semibold" style={{ fontSize: '10.5px' }}>5. Pending Dues</span>
                          <strong className="d-block mt-0.5 text-danger fw-extrabold" style={{ fontSize: '15px' }}>
                            ₹{pendingCombined.toLocaleString('en-IN')}
                          </strong>
                          <span className="text-danger text-opacity-75 text-xs" style={{ fontSize: '10px' }}>
                            Net − Paid
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* Submit Button Section */}
              <div className="d-flex flex-column-reverse flex-sm-row align-items-stretch align-items-sm-center justify-content-between gap-3 mt-4 pt-3 border-top">
                <button
                  type="button"
                  className="btn btn-outline-secondary px-4 py-2.5 fw-semibold d-inline-flex align-items-center justify-content-center gap-2 text-nowrap rounded-3 transition-all"
                  style={{ minHeight: '44px', fontSize: '14px' }}
                  onClick={() => {
                    const isMP = activeBranch && activeBranch.toLowerCase().includes('mangal');
                    const branchToUse = isMP ? BRANCH_MANGALWAR : (activeBranch || BRANCH_TARABAI);
                    const sessionToUse = isMP ? 'Morning' : '';
                    setIsRollNumberManuallyEdited(false);
                    studentService.getNextRollNumber(branchToUse, '11th PCM', '11th Science')
                      .then((nextRoll) => {
                        if (nextRoll) {
                          setFormData(prev => ({ ...prev, rollNumber: nextRoll }));
                        }
                      })
                      .catch(err => console.warn('Could not reset roll number:', err));
                    setFormData({
                      fullName: '',
                      rollNumber: '',
                      email: '',
                      mobileNumber: '',
                      parentPhone: '',
                      branch: branchToUse,
                      centerType: sessionToUse ? 'Shubham Tutorial' : 'Shubham Academy',
                      institution_name: sessionToUse ? 'Shubham Tutorial' : 'Shubham Academy',
                      session: sessionToUse,
                      academicBatch: '11th PCM',
                      standard: '11th Science',
                      batch: `${branchToUse} • ${sessionToUse ? `${sessionToUse} • ` : ''}11th PCM`,
                      originalFees: 55000,
                      discountAmount: 0,
                      discountReason: '',
                      discountRecommendedBy: 'Miss Shilpa (Counselor)',
                      totalFees: 55000,
                      paidFees: 15000,
                      remainingFees: 40000,
                      initialFeeFirmCode: getFirmsForBranch(branchToUse)[0]?.firm_code || '',
                      initialFeePaymentMode: 'Cash',
                      initialFeeOnlineChannel: 'Online - UPI',
                      initialFeeTransactionRef: '',
                      initialFeeCashPaidBy: '',
                      initialFeeCashReceivedBy: user?.full_name || user?.name || '',
                      booksFeeTotal: '',
                      booksFeePaid: '',
                      booksFeePaymentMode: 'Cash',
                      booksFeePaymentDate: new Date().toISOString().split('T')[0],
                      booksFeeTransactionRef: '',
                      password: '',
                      admissionDate: new Date().toISOString().split('T')[0]
                    });
                  }}
                  disabled={loading}
                >
                  <RotateCcw size={16} className="flex-shrink-0" />
                  <span>Clear Form</span>
                </button>

                <button
                  type="submit"
                  className="btn text-white px-4 py-2.5 fw-semibold d-inline-flex align-items-center justify-content-center gap-2 text-nowrap rounded-3 shadow-sm transition-all"
                  style={{
                    backgroundColor: '#8B1216',
                    border: '1.5px solid #8B1216',
                    minHeight: '44px',
                    fontSize: '14px'
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.backgroundColor = '#700E12';
                    e.currentTarget.style.borderColor = '#700E12';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.backgroundColor = '#8B1216';
                    e.currentTarget.style.borderColor = '#8B1216';
                  }}
                  disabled={loading}
                >
                  {loading ? (
                    <>
                      <span className="spinner-border spinner-border-sm flex-shrink-0" role="status" aria-hidden="true" />
                      <span>Creating Student Account...</span>
                    </>
                  ) : (
                    <>
                      <UserCheck size={18} className="flex-shrink-0" />
                      <span>Register Student Account</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </form>
        </div>

        {/* Sidebar Summary & Live Preview */}
        <div className="col-12 col-lg-4">
          <div className="bg-white rounded-3 border shadow-sm p-4 sticky-top" style={{ top: '20px' }}>
            <div className="d-flex align-items-center gap-2 mb-3 pb-2 border-bottom">
              <FileText size={20} style={{ color: '#8B1216' }} />
              <h6 className="fw-bold m-0 text-sa-charcoal">Registration Summary</h6>
            </div>

            <div className="d-flex flex-column gap-3 small">
              <div className="d-flex justify-content-between border-bottom pb-2">
                <span className="text-muted">Student Name:</span>
                <span className="fw-bold text-sa-charcoal text-end">
                  {formData.fullName || <em className="text-muted fw-normal">Not entered</em>}
                </span>
              </div>

              <div className="d-flex justify-content-between border-bottom pb-2">
                <span className="text-muted">Student Email:</span>
                <span className="fw-semibold text-sa-charcoal text-end text-truncate" style={{ maxWidth: '170px' }} title={formData.email}>
                  {formData.email || <em className="text-muted fw-normal">Auto-generated</em>}
                </span>
              </div>

              <div className="d-flex justify-content-between border-bottom pb-2">
                <span className="text-muted">Student Mobile:</span>
                <span className="fw-semibold text-sa-charcoal">
                  {formData.mobileNumber || <em className="text-muted fw-normal">Pending</em>}
                </span>
              </div>

              <div className="d-flex justify-content-between border-bottom pb-2">
                <span className="text-muted">Parent Mobile:</span>
                <span className="fw-semibold text-sa-charcoal">
                  {formData.parentPhone || <em className="text-muted fw-normal">Pending</em>}
                </span>
              </div>

              <div className="d-flex justify-content-between border-bottom pb-2">
                <span className="text-muted">Admission Program:</span>
                <span className="badge py-1 px-2 rounded fw-bold text-nowrap" style={{ backgroundColor: '#FDF0F0', color: '#8B1216', border: '1px solid rgba(139,18,22,0.2)' }}>
                  {formData.admissionType}
                </span>
              </div>

              <div className="d-flex justify-content-between border-bottom pb-2">
                <span className="text-muted">Branch:</span>
                <span className="fw-bold text-sa-charcoal">
                  {formData.branch}
                </span>
              </div>

              <div className="d-flex justify-content-between border-bottom pb-2">
                <span className="text-muted">Institute / Unit:</span>
                <span className="badge py-1 px-2 rounded fw-bold text-nowrap" style={{ backgroundColor: '#EFF6FF', color: '#1D4ED8', border: '1px solid #BFDBFE' }}>
                  {formData.centerType || (formData.branch?.toLowerCase().includes('mangal') ? 'Shubham Tutorial' : 'Shubham Academy')}
                </span>
              </div>

              {formData.session ? (
                <div className="d-flex justify-content-between border-bottom pb-2">
                  <span className="text-muted">Session:</span>
                  <span className="badge bg-primary-subtle text-primary border">
                    {formData.session}
                  </span>
                </div>
              ) : null}

              <div className="d-flex justify-content-between border-bottom pb-2">
                <span className="text-muted">Academic Batch:</span>
                <span className="fw-bold text-sa-primary">
                  {formData.academicBatch}
                </span>
              </div>

              <div className="d-flex justify-content-between border-bottom pb-2">
                <span className="text-muted">Standard / Class:</span>
                <span className="fw-semibold text-sa-charcoal">
                  {formData.standard || '11th Science'}
                </span>
              </div>

              <div className="d-flex justify-content-between border-bottom pb-2">
                <span className="text-muted">Tuition Fee (Gross):</span>
                <span className="fw-bold text-sa-charcoal">
                  ₹{Number(formData.originalFees || formData.totalFees || 0).toLocaleString('en-IN')}
                </span>
              </div>

              {Number(formData.discountAmount) > 0 && (
                <div className="d-flex justify-content-between border-bottom pb-2">
                  <span className="text-muted">Recommended Discount:</span>
                  <span className="fw-bold text-success">
                    -₹{Number(formData.discountAmount).toLocaleString('en-IN')}
                    <span className="badge bg-warning-subtle text-warning ms-1" style={{ fontSize: '0.7rem' }}>
                      Pending Approval
                    </span>
                  </span>
                </div>
              )}

              <div className="d-flex justify-content-between border-bottom pb-2">
                <span className="text-muted">Tuition Net Payable:</span>
                <span className="fw-bold text-sa-charcoal">
                  ₹{Number(formData.totalFees || 0).toLocaleString('en-IN')}
                </span>
              </div>

              <div className="d-flex justify-content-between border-bottom pb-2">
                <span className="text-muted">Tuition Paid / Remaining:</span>
                <span>
                  <strong className="text-success">₹{Number(formData.paidFees || 0).toLocaleString('en-IN')}</strong>
                  {' / '}
                  <strong className="text-danger">₹{Number(formData.remainingFees || 0).toLocaleString('en-IN')}</strong>
                </span>
              </div>

              {/* Separate Books Fee Box — Abhishek Traders */}
              <div className="p-2.5 rounded-3 border" style={{ backgroundColor: '#FFFBEB', borderColor: '#FDE68A' }}>
                <div className="fw-bold text-warning-emphasis small mb-1.5">
                  📚 Books Fee — Abhishek Traders (Separate)
                </div>
                <div className="d-flex justify-content-between small py-0.5">
                  <span className="text-muted">Books Total:</span>
                  <span className="fw-bold text-dark">
                    ₹{Number(formData.booksFeeTotal || formData.booksFeePaid || 0).toLocaleString('en-IN')}
                  </span>
                </div>
                <div className="d-flex justify-content-between small py-0.5">
                  <span className="text-muted">Books Paid:</span>
                  <span className="fw-bold text-success">
                    ₹{Number(formData.booksFeePaid || 0).toLocaleString('en-IN')}
                  </span>
                </div>
                <div className="d-flex justify-content-between small py-0.5">
                  <span className="text-muted">Books Remaining:</span>
                  <span className="fw-bold text-danger">
                    ₹{Math.max(0, (Number(formData.booksFeeTotal) || Number(formData.booksFeePaid) || 0) - (Number(formData.booksFeePaid) || 0)).toLocaleString('en-IN')}
                  </span>
                </div>
              </div>

              <div className="d-flex justify-content-between border-bottom pb-2">
                <span className="text-muted">Combined Total (Tuition + Books):</span>
                <span className="fw-bold text-sa-charcoal">
                  ₹{(Number(formData.totalFees || 0) + (Number(formData.booksFeeTotal) || Number(formData.booksFeePaid) || 0)).toLocaleString('en-IN')}
                </span>
              </div>

              <div className="d-flex justify-content-between border-bottom pb-2">
                <span className="text-muted">Combined Remaining Balance:</span>
                <span className="fw-bold text-danger">
                  ₹{(
                    Number(formData.remainingFees || 0) +
                    Math.max(0, (Number(formData.booksFeeTotal) || Number(formData.booksFeePaid) || 0) - (Number(formData.booksFeePaid) || 0))
                  ).toLocaleString('en-IN')}
                </span>
              </div>

              <div className="d-flex justify-content-between border-bottom pb-2">
                <span className="text-muted">Default Password:</span>
                <span className="badge bg-light text-dark font-monospace border">
                  {formData.mobileNumber ? formData.mobileNumber.replace(/\D/g, '') : <span className="text-muted">Same as Mobile No.</span>}
                </span>
              </div>

              <div className="d-flex justify-content-between border-bottom pb-2">
                <span className="text-muted">Profile Status:</span>
                <span className="badge bg-warning text-dark fw-semibold">
                  Pending Student Entry
                </span>
              </div>

              <div className="d-flex justify-content-between">
                <span className="text-muted">Admission Status:</span>
                <span className="badge bg-warning-subtle text-warning-emphasis border border-warning-subtle fw-semibold">
                  Pending Parent Acceptance
                </span>
              </div>
            </div>

            {/* Terms & Conditions Summary */}
            <div className="mt-3 p-3 rounded-3 bg-light border">
              <div className="fw-bold small text-sa-charcoal mb-1.5 d-flex align-items-center gap-1.5">
                <ShieldCheck size={14} style={{ color: '#8B1216' }} />
                <span>Terms & Conditions (Sent to Parents)</span>
              </div>
              <ul className="list-unstyled m-0 d-flex flex-column gap-1 text-muted" style={{ fontSize: '0.73rem' }}>
                {ADMISSION_TERMS_AND_CONDITIONS.slice(0, 4).map((t, i) => (
                  <li key={i}>{t}</li>
                ))}
              </ul>
              <div className="text-danger fw-semibold mt-1.5" style={{ fontSize: '0.72rem' }}>
                * Admission will confirm only after the parent reviews these details & accepts Terms & Conditions.
              </div>
            </div>

            {/* Role Responsibility Card */}
            <div
              className="mt-4 p-3 rounded-3"
              style={{ backgroundColor: '#FDF0F0', border: '1px solid rgba(139, 18, 22, 0.15)' }}
            >
              <div className="d-flex align-items-center gap-2 mb-1" style={{ color: '#8B1216' }}>
                <Lock size={15} />
                <span className="fw-bold small">Read-Only Enforced</span>
              </div>
              <p className="text-muted small m-0" style={{ fontSize: '0.78rem' }}>
                Once registered, Student Name, Student Mobile, Parent Mobile, Assigned Batch, and Fees will be strictly read-only for
                the student.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Parent Admission Confirmation Dispatch Modal */}
      {confirmationDispatch && (
        <div className="modal show d-block" tabIndex="-1" style={{ backgroundColor: 'rgba(15, 23, 42, 0.55)', zIndex: 1060 }}>
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content border-0 shadow-lg rounded-4 overflow-hidden">
              <div className="modal-header text-white border-0" style={{ background: 'linear-gradient(135deg, #8B1216 0%, #5F0A0D 100%)' }}>
                <h5 className="modal-title fw-bold d-flex align-items-center gap-2 fs-6">
                  <ShieldCheck size={18} />
                  <span>Admission Confirmation Sent to Parents</span>
                </h5>
              </div>
              <div className="modal-body p-4 d-flex flex-column gap-3">
                <div className="alert alert-warning py-2 px-3 small m-0">
                  <strong>Status: Pending Parent Acceptance</strong> — Admission for{' '}
                  <strong>{confirmationDispatch.student?.full_name || formData.fullName}</strong> will be confirmed once the parent opens the link below, reviews all inquiry details, and accepts the Terms & Conditions.
                </div>

                <div>
                  <label className="form-label small fw-semibold text-muted mb-1">Parent Confirmation & Terms Link</label>
                  <div className="input-group input-group-sm">
                    <input type="text" className="form-control bg-light" readOnly value={confirmationDispatch.confirmUrl || ''} />
                    <button
                      type="button"
                      className="btn btn-outline-secondary fw-semibold"
                      onClick={() => {
                        navigator.clipboard?.writeText(confirmationDispatch.confirmUrl || '');
                        toast.success('Confirmation link copied!');
                      }}
                    >
                      Copy Link
                    </button>
                  </div>
                </div>

                <div className="d-flex flex-wrap gap-2">
                  {confirmationDispatch.fatherUrl && (
                    <a
                      href={confirmationDispatch.fatherUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn btn-success btn-sm flex-grow-1 fw-semibold d-inline-flex align-items-center justify-content-center gap-1.5"
                    >
                      💬 Send WhatsApp (Father)
                    </a>
                  )}
                  {confirmationDispatch.motherUrl && (
                    <a
                      href={confirmationDispatch.motherUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn btn-success btn-sm flex-grow-1 fw-semibold d-inline-flex align-items-center justify-content-center gap-1.5"
                    >
                      💬 Send WhatsApp (Mother)
                    </a>
                  )}
                </div>
              </div>
              <div className="modal-footer border-top bg-light d-flex justify-content-between gap-2 flex-wrap">
                <div className="d-flex flex-wrap gap-2">
                  {(confirmationDispatch.student?.initial_fee_receipt_number || Number(formData.paidFees) > 0) && (
                    <button
                      type="button"
                      className="btn btn-outline-danger btn-sm px-3 fw-semibold d-inline-flex align-items-center gap-1.5"
                      onClick={() => {
                        const stuObj = confirmationDispatch.student || {};
                        const feeRecNo = stuObj.initial_fee_receipt_number || `REC-INIT-${stuObj.student_id || formData.rollNumber || Date.now()}`;
                        const receiptState = {
                          receiptNo: feeRecNo,
                          feeType: 'TUITION_FEE',
                          studentId: stuObj.id || '',
                          studentName: stuObj.full_name || formData.fullName,
                          rollNumber: stuObj.student_id || formData.rollNumber || 'N/A',
                          branch: stuObj.branch || formData.branch,
                          batch: stuObj.academic_batch || formData.academicBatch,
                          standard: stuObj.standard || formData.standard,
                          firmName: stuObj.initial_fee_firm_name || getFirmByCode(formData.initialFeeFirmCode)?.display_name || '',
                          amountPaid: Number(stuObj.paid_fees ?? formData.paidFees ?? 0),
                          totalFees: Number(stuObj.total_fees ?? formData.totalFees ?? 0),
                          originalFees: Number(stuObj.original_fees ?? formData.originalFees ?? 0),
                          discountAmount: Number(stuObj.discount_amount ?? formData.discountAmount ?? 0),
                          discountStatus: stuObj.discount_status || 'NONE',
                          pendingAmount: Number(stuObj.remaining_fees ?? formData.remainingFees ?? 0),
                          paymentMode: stuObj.initial_fee_payment_method || (formData.initialFeePaymentMode === 'Cash' ? 'Cash' : formData.initialFeeOnlineChannel),
                          cashPaidBy: stuObj.initial_fee_cash_paid_by || formData.initialFeeCashPaidBy || '',
                          cashReceivedBy: stuObj.initial_fee_cash_received_by || formData.initialFeeCashReceivedBy || '',
                          transactionId: formData.initialFeeTransactionRef || `ADM-INIT-${stuObj.student_id || ''}`,
                          paymentDate: formData.admissionDate || new Date().toISOString().split('T')[0],
                          feeHead: `Initial Fee Paid at Admission (${stuObj.standard || formData.standard})`
                        };
                        setConfirmationDispatch(null);
                        navigate(`/admin/fees/receipt?receiptNo=${feeRecNo}`, { state: { receipt: receiptState } });
                      }}
                    >
                      <Printer size={14} />
                      <span>Print Fee Receipt</span>
                    </button>
                  )}

                  {(confirmationDispatch.student?.books_fee_receipt_number || Number(formData.booksFeePaid) > 0) && (
                    <button
                      type="button"
                      className="btn btn-warning btn-sm px-3 fw-semibold d-inline-flex align-items-center gap-1.5"
                      onClick={() => {
                        const stuObj = confirmationDispatch.student || {};
                        const bkRecNo = stuObj.books_fee_receipt_number || `BK-REC-${stuObj.student_id || Date.now()}`;
                        const bkState = {
                          receiptNo: bkRecNo,
                          feeType: 'BOOKS_FEE',
                          vendorName: 'Abhishek Traders',
                          feeDescription: 'Books Fee – Abhishek Traders',
                          studentId: stuObj.id || '',
                          studentName: stuObj.full_name || formData.fullName,
                          rollNumber: stuObj.student_id || formData.rollNumber || 'N/A',
                          branch: stuObj.branch || formData.branch,
                          batch: stuObj.academic_batch || formData.academicBatch,
                          standard: stuObj.standard || formData.standard,
                          amountPaid: Number(stuObj.books_fee_paid ?? formData.booksFeePaid ?? 0),
                          totalFees: Number(stuObj.books_fee_total ?? formData.booksFeeTotal ?? formData.booksFeePaid ?? 0),
                          pendingAmount: Number(stuObj.books_fee_remaining ?? Math.max(0, (Number(formData.booksFeeTotal) || Number(formData.booksFeePaid) || 0) - (Number(formData.booksFeePaid) || 0))),
                          paymentMode: formData.booksFeePaymentMode || 'Cash',
                          transactionId: formData.booksFeeTransactionRef || `BK-INIT-${stuObj.student_id || ''}`,
                          paymentDate: formData.booksFeePaymentDate || new Date().toISOString().split('T')[0]
                        };
                        setConfirmationDispatch(null);
                        navigate(`/admin/fees/receipt?receiptNo=${bkRecNo}&type=books`, { state: { receipt: bkState } });
                      }}
                    >
                      <Printer size={14} />
                      <span>Print Books Fee Receipt</span>
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  className="btn btn-dark btn-sm px-4 fw-semibold"
                  onClick={() => {
                    setConfirmationDispatch(null);
                    navigate('/admin/students');
                  }}
                >
                  Done &amp; Go to Student Directory
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
