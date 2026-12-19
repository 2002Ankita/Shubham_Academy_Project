import React, { useState, useEffect, useMemo } from 'react';
import { toast } from 'react-toastify';
import Input from '../common/Input';
import Select from '../common/Select';
import Button from '../common/Button';
import feeService from '../../services/feeService';
import studentService from '../../services/studentService';
import BranchBatchSelector from '../common/BranchBatchSelector';
import { useAuth } from '../../hooks/useAuth';
import { getUserBranch } from '../../utils/branchUtils';
import {
  BRANCH_TARABAI,
  BRANCH_MANGALWAR,
  isSessionRequired,
  matchesStudentFilters,
  formatStudentBatchDisplay
} from '../../config/branchBatchConfig';
import { FIRMS, getFirmByCode, getFirmsForBranch } from '../../config/firmConfig';
import {
  Building,
  GraduationCap,
  Search,
  X,
  CheckCircle2,
  AlertCircle,
  IndianRupee,
  Clock,
  Percent,
  Receipt,
  User,
  Phone,
  Layers
} from 'lucide-react';

export default function FeeForm({
  onSubmit,
  loading: externalLoading,
  onStudentSelectChange,
  preferredFirmCode = '',
  onFirmSelect = null
}) {
  const { user } = useAuth();
  const isSuperAdmin = (user?.role || '').toLowerCase().replace('-', '_').includes('super_admin');
  const activeBranch = getUserBranch(user);
  const isMangal = Boolean(activeBranch && activeBranch.toLowerCase().includes('mangal'));
  const initialBranch = activeBranch
    ? (isMangal ? BRANCH_MANGALWAR : BRANCH_TARABAI)
    : BRANCH_TARABAI;
  const defaultSession = (!isSuperAdmin && isMangal) ? 'Morning' : '';

  // 1. Standardized Branch, Session & Academic Batch State
  const [selectedBranch, setSelectedBranch] = useState(initialBranch);
  const [selectedSession, setSelectedSession] = useState(defaultSession);
  const [selectedAcademicBatch, setSelectedAcademicBatch] = useState('11th PCM');

  useEffect(() => {
    if (!isSuperAdmin && activeBranch) {
      const b = isMangal ? BRANCH_MANGALWAR : BRANCH_TARABAI;
      setSelectedBranch(b);
      if (b === BRANCH_MANGALWAR && !selectedSession) {
        setSelectedSession('Morning');
      }
    }
  }, [activeBranch, isSuperAdmin, isMangal]);

  // Derived Standard
  const selectedStandard = (selectedAcademicBatch || '').startsWith('12th') ? '12th Science' : '11th Science';
  const isFilterComplete = Boolean(
    selectedBranch && selectedAcademicBatch && (!isSessionRequired(selectedBranch) || selectedSession)
  );

  // 2. Student Data State
  const [eligibleStudents, setEligibleStudents] = useState([]);
  const [loadingStudents, setLoadingStudents] = useState(false);
  const [studentSearch, setStudentSearch] = useState('');
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [selectedStudent, setSelectedStudent] = useState(null);

  // 3. Fee Details & Form State
  const [feeDetails, setFeeDetails] = useState(null);
  const [loadingFeeDetails, setLoadingFeeDetails] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [formData, setFormData] = useState({
    feeHead: 'Installment 1',
    firmCode: '',
    amountPaid: '',
    paymentDate: new Date().toISOString().split('T')[0],
    paymentMode: 'Online',
    onlineChannel: 'Online - UPI',
    cashPaidBy: '',
    cashReceivedBy: user?.full_name || user?.name || '',
    transactionRef: '',
    remarks: 'Payment acknowledged',
    totalFees: 0,
    alreadyPaid: 0,
    pendingAmount: 0
  });

  // Fetch eligible students when Branch, Session, and Batch are selected
  useEffect(() => {
    if (!isFilterComplete) {
      setEligibleStudents([]);
      setSelectedStudentId('');
      setSelectedStudent(null);
      setFeeDetails(null);
      if (onStudentSelectChange) {
        onStudentSelectChange(null, null, []);
      }
      return;
    }

    let isMounted = true;
    setLoadingStudents(true);
    setSelectedStudentId('');
    setSelectedStudent(null);
    setFeeDetails(null);
    setStudentSearch('');
    if (onStudentSelectChange) {
      onStudentSelectChange(null, null, []);
    }

    studentService
      .getAll({
        branch: selectedBranch,
        academic_batch: selectedAcademicBatch,
        session: selectedSession
      })
      .then((data) => {
        if (!isMounted) return;
        const filtered = (data || []).filter((s) =>
          matchesStudentFilters(s, {
            branch: selectedBranch,
            session: selectedSession,
            academicBatch: selectedAcademicBatch
          })
        );
        setEligibleStudents(filtered);
      })
      .catch((err) => {
        console.error('Failed to load eligible students:', err);
        if (isMounted) setEligibleStudents([]);
      })
      .finally(() => {
        if (isMounted) setLoadingStudents(false);
      });

    return () => {
      isMounted = false;
    };
  }, [selectedBranch, selectedSession, selectedAcademicBatch, isFilterComplete]);

  // Filter eligible students based on search term
  const searchFilteredStudents = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    if (!q) return eligibleStudents;
    return eligibleStudents.filter((s) => {
      const nameMatch = (s.name || '').toLowerCase().includes(q);
      const rollMatch = (s.rollNumber || '').toLowerCase().includes(q);
      const phoneMatch = (s.phone || '').toLowerCase().includes(q);
      return nameMatch || rollMatch || phoneMatch;
    });
  }, [eligibleStudents, studentSearch]);

  // When a student is selected, load fee details and payments
  const handleStudentSelect = async (studentId) => {
    setSelectedStudentId(studentId);
    if (!studentId) {
      setSelectedStudent(null);
      setFeeDetails(null);
      setFormData((prev) => ({
        ...prev,
        amountPaid: '',
        totalFees: 0,
        alreadyPaid: 0,
        pendingAmount: 0
      }));
      if (onStudentSelectChange) {
        onStudentSelectChange(null, null, []);
      }
      return;
    }

    const studentObj = eligibleStudents.find((s) => s.id === studentId);
    setSelectedStudent(studentObj || null);
    setLoadingFeeDetails(true);

    try {
      const [details, allPayments] = await Promise.all([
        feeService.getFeeDetails(studentId, {
          branch: selectedBranch,
          standard: selectedStandard
        }),
        feeService.getAll({
          student_id: studentId,
          branch: selectedBranch,
          standard: selectedStandard
        })
      ]);

      setFeeDetails(details);

      // Student-specific payment history
      const studentPayments = (allPayments || []).filter(
        (p) => String(p.studentId) === String(studentId) ||
          (details?.roll_number && p.rollNumber === details.roll_number) ||
          (studentObj?.rollNumber && p.rollNumber === studentObj.rollNumber)
      );

      const totalApplicableFees = Number(details?.total_fees || studentObj?.totalFees || studentObj?.total_fees || 0);
      const paidSoFar = Number(details?.amount_paid != null ? details.amount_paid : (studentObj?.paidFees || studentObj?.paid_fees || 0));
      const balanceRemaining = details?.pending_fees != null ? Number(details.pending_fees) : Math.max(0, totalApplicableFees - paidSoFar);

      const resolvedStudentFirmCode = (() => {
        if (studentObj?.firm_code && branchFirms.some((f) => f.firm_code === studentObj.firm_code)) {
          return studentObj.firm_code;
        }
        const ctLow = String(studentObj?.firm_name || studentObj?.center_type || studentObj?.institution_name || '').toLowerCase();
        const brLow = String(studentObj?.branch || selectedBranch || '').toLowerCase();
        const sessLow = String(studentObj?.session || '').toLowerCase();
        const stdStr = String(studentObj?.standard || selectedStandard || '').toLowerCase();
        if (brLow.includes('mangal')) {
          if (ctLow.includes('tutorial') || (!ctLow.includes('academy') && sessLow.includes('morning'))) return 'SHUBHAM_TUTORIAL_MP';
          if (ctLow.includes('academy') || sessLow.includes('afternoon')) return 'SHUBHAM_ACADEMY_MP';
        } else {
          if (ctLow.includes('coaching') || (!ctLow.includes('academy') && stdStr.includes('11'))) return 'SHUBHAM_COACHING_TP';
          if (ctLow.includes('academy') || stdStr.includes('12')) return 'SHUBHAM_ACADEMY_TP';
        }
        return '';
      })();

      setFormData((prev) => ({
        ...prev,
        studentId,
        firmCode: resolvedStudentFirmCode && branchFirms.some((f) => f.firm_code === resolvedStudentFirmCode)
          ? resolvedStudentFirmCode
          : prev.firmCode,
        amountPaid: '',
        cashPaidBy: studentObj?.parentName || studentObj?.fatherName || studentObj?.name || '',
        cashReceivedBy: prev.cashReceivedBy || user?.full_name || user?.name || '',
        totalFees: totalApplicableFees,
        originalFees: details?.original_fees || studentObj?.originalFees || studentObj?.original_fees || totalApplicableFees,
        discountAmount: details?.discount_amount || studentObj?.discountAmount || studentObj?.discount_amount || 0,
        discountReason: details?.discount_reason || studentObj?.discountReason || '',
        discountStatus: details?.discount_status || studentObj?.discountStatus || 'NONE',
        discountApprovedBy: details?.discount_approved_by || studentObj?.discountApprovedBy || '',
        alreadyPaid: paidSoFar,
        pendingAmount: balanceRemaining
      }));

      if (onStudentSelectChange) {
        onStudentSelectChange(studentObj, details, studentPayments);
      }
    } catch (err) {
      console.error('Error fetching student fee details:', err);
    } finally {
      setLoadingFeeDetails(false);
    }
  };

  // Computed outstanding balance (before new payment is applied)
  const currentOutstanding = Math.max(
    0,
    Number(formData.totalFees || 0) - Number(formData.alreadyPaid || 0)
  );
  const isAlreadyFullySettled = Boolean(selectedStudent && currentOutstanding <= 0);

  // User-entered payment amount and remaining balance projection
  const payAmtNumber = Number(formData.amountPaid) || 0;
  const remainingAfterPayment = Math.max(0, currentOutstanding - payAmtNumber);

  const branchFirms = useMemo(() => getFirmsForBranch(selectedBranch), [selectedBranch]);

  useEffect(() => {
    if (!preferredFirmCode) return;
    if (branchFirms.some((f) => f.firm_code === preferredFirmCode)) {
      setFormData((prev) =>
        prev.firmCode === preferredFirmCode ? prev : { ...prev, firmCode: preferredFirmCode }
      );
    }
  }, [preferredFirmCode, branchFirms]);

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: value
    }));
    if (name === 'firmCode' && onFirmSelect) {
      onFirmSelect(value);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!selectedStudent) return;

    if (currentOutstanding <= 0) {
      toast.error('All course fees for this student are already fully settled.');
      return;
    }

    if (!formData.firmCode) {
      toast.error('Please select the Receiving Firm (which firm received this payment).');
      return;
    }

    const isCashMode = String(formData.paymentMode || '').toLowerCase().includes('cash');
    if (isCashMode) {
      if (!formData.cashPaidBy || !formData.cashPaidBy.trim()) {
        toast.error('Please enter who paid the cash (Cash Paid By).');
        return;
      }
      if (!formData.cashReceivedBy || !formData.cashReceivedBy.trim()) {
        toast.error('Please enter to whom the cash was paid (Cash Received By).');
        return;
      }
    } else if (!formData.transactionRef || !formData.transactionRef.trim()) {
      toast.error('Please enter the Transaction ID / Reference Number for Online payments.');
      return;
    }

    const selectedFirmObj = getFirmByCode(formData.firmCode);

    const payAmt = Number(formData.amountPaid);
    if (!payAmt || payAmt <= 0) {
      toast.error('Please enter a valid amount to pay.');
      return;
    }

    if (payAmt > currentOutstanding) {
      toast.error(`Payment amount (₹${payAmt.toLocaleString()}) cannot exceed outstanding balance of ₹${currentOutstanding.toLocaleString()}.`);
      return;
    }

    const finalPaymentMode = isCashMode ? 'Cash' : (formData.onlineChannel || 'Online - UPI');

    setSubmitting(true);
    try {
      await onSubmit({
        ...formData,
        paymentMode: finalPaymentMode,
        firmCode: formData.firmCode,
        firmName: selectedFirmObj?.display_name || '',
        enforceFirm: true,
        paymentDate: formData.paymentDate,
        transactionRef: isCashMode ? (formData.transactionRef?.trim() || `CASH-${Date.now()}`) : formData.transactionRef.trim(),
        cashPaidBy: isCashMode ? formData.cashPaidBy.trim() : undefined,
        cashReceivedBy: isCashMode ? formData.cashReceivedBy.trim() : undefined,
        amountPaid: payAmt,
        pendingAmount: Math.max(0, currentOutstanding - payAmt),
        studentId: selectedStudent.id,
        studentName: selectedStudent.name,
        rollNumber: selectedStudent.rollNumber,
        parentName: selectedStudent.parentName || selectedStudent.fatherName || selectedStudent.parent_name || '',
        standard: selectedStudent.standard || selectedStandard,
        branch: selectedBranch,
        academic_batch: selectedAcademicBatch,
        session: selectedSession,
        batch: selectedAcademicBatch || selectedStudent.batch || `${selectedAcademicBatch} ${selectedBranch}`,
        collectedBy: (isCashMode ? formData.cashReceivedBy.trim() : '') || user?.full_name || user?.name || user?.username || 'Academy Admin'
      });
      window.dispatchEvent(new CustomEvent('sa:financial-updated', { detail: { type: 'fee_payment', studentId: selectedStudent.id } }));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="sa-card p-3 p-sm-4 border shadow-sm">
      {/* Top Card Header */}
      <div className="d-flex flex-column flex-sm-row align-items-sm-center justify-content-between gap-3 mb-4 pb-3 border-bottom">
        <div>
          <h5 className="brand-font fw-bold text-sa-charcoal m-0 fs-5 d-flex align-items-center gap-2">
            <Receipt className="text-sa-primary flex-shrink-0" size={22} />
            Student Fee Collection Counter
          </h5>
          <p className="text-muted small m-0 mt-1">
            Select branch, session (if Mangalwar Peth), and academic batch to locate eligible students.
          </p>
        </div>
        {selectedStudent && (
          <span className="badge bg-success-subtle text-success border border-success-subtle px-3 py-2 rounded-pill fw-semibold small align-self-start align-self-sm-center">
            ● Active Student: {selectedStudent.name} ({formatStudentBatchDisplay(selectedStudent)})
          </span>
        )}
      </div>

      {/* 1. Standardized Branch & Academic Batch Selector */}
      <div className="p-3 p-md-4 rounded-3 border bg-light-subtle mb-4">
        <div className="d-flex flex-column flex-sm-row align-items-start align-items-sm-center justify-content-between gap-2 mb-2.5">
          <label className="form-label fw-bold small text-sa-charcoal d-inline-flex align-items-center gap-1.5 m-0">
            <Building size={16} className="text-sa-primary flex-shrink-0" />
            <span>Branch & Batch Selection (Admission Filter)</span>
          </label>
          {isFilterComplete && (
            <span
              className="badge py-1 px-2.5 rounded-pill fw-bold text-wrap text-start"
              style={{ backgroundColor: '#8B1216', color: '#FFFFFF', maxWidth: '100%' }}
            >
              {selectedBranch} • {selectedSession ? `${selectedSession} • ` : ''}{selectedAcademicBatch}
            </span>
          )}
        </div>
        <BranchBatchSelector
          branch={selectedBranch}
          session={selectedSession}
          academicBatch={selectedAcademicBatch}
          onBranchChange={(b) => {
            setSelectedBranch(b);
            setFormData((prev) => ({ ...prev, firmCode: '' }));
            if (onFirmSelect) onFirmSelect('');
            if (!isSessionRequired(b)) setSelectedSession('');
          }}
          onSessionChange={setSelectedSession}
          onBatchChange={setSelectedAcademicBatch}
          required={true}
          showAllOption={false}
          fixedBranch={!isSuperAdmin}
          allowedBranches={!isSuperAdmin ? [initialBranch] : undefined}
        />

        {/* Strict Branch Firm Quick Selector */}
        <div className="mt-3 pt-3 border-top">
          <div className="d-flex flex-column flex-sm-row align-items-sm-center justify-content-between gap-2 mb-2">
            <label className="form-label fw-bold small text-sa-charcoal m-0">
              Receiving Firm ({selectedBranch} Branch Only) <span className="text-danger">*</span>
              {selectedStudent && (selectedStudent.firm_name || selectedStudent.center_type) && (
                <span className="badge bg-info-subtle text-info-emphasis border border-info-subtle ms-2 fw-semibold" style={{ fontSize: '10.5px' }}>
                  Registered: {selectedStudent.firm_name || selectedStudent.center_type}
                </span>
              )}
            </label>
            <span className="text-muted" style={{ fontSize: '11.5px' }}>
              Strictly select the firm receiving this student&apos;s fee payment
            </span>
          </div>
          <div className="d-flex flex-wrap gap-2">
            {branchFirms.map((f) => {
              const active = formData.firmCode === f.firm_code;
              return (
                <button
                  key={f.firm_code}
                  type="button"
                  onClick={() => {
                    setFormData((prev) => ({ ...prev, firmCode: f.firm_code }));
                    if (onFirmSelect) onFirmSelect(f.firm_code);
                  }}
                  className={`btn btn-sm px-3 py-2 fw-semibold d-inline-flex align-items-center gap-2 ${active ? 'btn-danger shadow-xs' : 'btn-outline-secondary bg-white'
                    }`}
                  style={active ? { backgroundColor: '#8B1216', borderColor: '#8B1216' } : {}}
                >
                  <CheckCircle2 size={14} />
                  <span>{f.display_name}</span>
                  <span className={`badge ${active ? 'bg-white text-danger' : 'bg-light text-muted border'}`} style={{ fontSize: '10px' }}>
                    {f.timing}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* 2. Initial State Notice (Before required fields selected) */}
      {!isFilterComplete && (
        <div className="alert alert-light border border-dashed rounded-3 p-4 text-center my-3 bg-light">
          <div className="text-sa-muted mb-2">
            <AlertCircle size={36} className="text-secondary opacity-75" />
          </div>
          <h6 className="fw-bold text-sa-charcoal mb-1">
            Complete Branch and Academic Batch selection to view students.
          </h6>
          <p className="text-muted small mb-0">
            Student fee records remain restricted until the valid branch and batch are chosen.
          </p>
        </div>
      )}

      {/* 3. Student Search and Dropdown Selection (When Filter Complete) */}
      {isFilterComplete && (
        <div className="p-3 p-md-4 rounded-3 border bg-white shadow-xs mb-4">
          <div className="d-flex flex-column flex-sm-row align-items-start align-items-sm-center justify-content-between gap-2 mb-3 pb-2 border-bottom">
            <div className="d-flex align-items-center gap-2">
              <User size={16} className="text-sa-primary flex-shrink-0" />
              <h6 className="fw-bold text-sa-charcoal m-0 small">
                Search & Select Student from Enrolled Batch
              </h6>
            </div>
            <span className="badge bg-light text-sa-charcoal border small text-wrap text-start" style={{ maxWidth: '100%' }}>
              Campus: <strong>{selectedBranch}</strong> • <strong>{selectedSession ? `${selectedSession} • ` : ''}{selectedAcademicBatch}</strong>
            </span>
          </div>

          <div className="row g-3">
            {/* Search Student Input */}
            <div className="col-12 col-md-5">
              <label
                htmlFor="student-search-input"
                className="form-label fw-bold small text-sa-charcoal mb-1"
              >
                Search Within Eligible Students
              </label>
              <div className="position-relative">
                <Search
                  size={16}
                  className="position-absolute top-50 start-0 translate-middle-y ms-3 text-muted pointer-events-none"
                  style={{ zIndex: 3 }}
                />
                <input
                  id="student-search-input"
                  type="text"
                  className="form-control ps-5 pe-5 py-2.5"
                  placeholder="Search student by name, roll no..."
                  value={studentSearch}
                  onChange={(e) => setStudentSearch(e.target.value)}
                  disabled={loadingStudents || eligibleStudents.length === 0}
                />
                {studentSearch && (
                  <button
                    type="button"
                    className="btn btn-link position-absolute top-50 end-0 translate-middle-y text-muted pe-3 p-0"
                    onClick={() => setStudentSearch('')}
                    title="Clear search"
                  >
                    <X size={16} />
                  </button>
                )}
              </div>
            </div>

            {/* Select Student Dropdown */}
            <div className="col-12 col-md-7">
              <label
                htmlFor="student-select-dropdown"
                className="form-label fw-bold small text-sa-charcoal mb-1"
              >
                Select Student List
              </label>
              <select
                id="student-select-dropdown"
                className="form-select py-2.5"
                value={selectedStudentId}
                onChange={(e) => handleStudentSelect(e.target.value)}
                disabled={loadingStudents || eligibleStudents.length === 0}
              >
                {loadingStudents ? (
                  <option value="">Loading students...</option>
                ) : eligibleStudents.length === 0 ? (
                  <option value="">-- No students found for this branch and batch --</option>
                ) : searchFilteredStudents.length === 0 ? (
                  <option value="">-- No matching student found --</option>
                ) : (
                  <>
                    <option value="">
                      -- Select eligible student ({searchFilteredStudents.length} available) --
                    </option>
                    {searchFilteredStudents.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.rollNumber} - {s.name} • {formatStudentBatchDisplay(s)}
                      </option>
                    ))}
                  </>
                )}
              </select>
            </div>
          </div>

          {/* Feedback messages for edge cases */}
          {!loadingStudents && eligibleStudents.length === 0 && (
            <div className="mt-3 text-warning-emphasis bg-warning-subtle border border-warning-subtle rounded-2 px-3 py-2.5 small d-flex align-items-center gap-2">
              <AlertCircle size={16} className="flex-shrink-0" />
              <span>
                <strong>No students found for this batch.</strong> There are currently
                no registered students matching {selectedBranch} • {selectedSession ? `${selectedSession} • ` : ''}{selectedAcademicBatch}.
              </span>
            </div>
          )}

          {!loadingStudents && eligibleStudents.length > 0 && studentSearch && searchFilteredStudents.length === 0 && (
            <div className="mt-3 text-danger bg-danger-subtle border border-danger-subtle rounded-2 px-3 py-2.5 small d-flex align-items-center gap-2">
              <AlertCircle size={16} className="flex-shrink-0" />
              <span>
                <strong>No matching student found.</strong> No student matches &ldquo;{studentSearch}&rdquo; in this selected batch.
              </span>
            </div>
          )}
        </div>
      )}

      {/* 5. Display Student Overview & Fee Details Cards (When Student is Selected) */}
      {selectedStudent && (
        <div className="mb-4">
          {/* Selected Student Banner */}
          <div className="p-3 p-md-4 mb-4 rounded-3 bg-white border d-flex flex-column flex-sm-row align-items-start align-items-sm-center justify-content-between gap-3 shadow-xs">
            <div className="d-flex align-items-center gap-3">
              <div
                className="rounded-circle d-flex align-items-center justify-content-center text-white fw-bold shadow-xs flex-shrink-0"
                style={{
                  width: '48px',
                  height: '48px',
                  background: 'linear-gradient(135deg, #8B1216 0%, #A91D22 100%)',
                  fontSize: '1.2rem'
                }}
              >
                {(selectedStudent.name || 'S').charAt(0).toUpperCase()}
              </div>
              <div>
                <h5 className="fw-bold text-sa-charcoal m-0 fs-6">
                  {selectedStudent.name}
                </h5>
                <div className="d-flex flex-wrap gap-2 align-items-center mt-1">
                  <span className="badge bg-light text-sa-charcoal border small">
                    Student ID: <strong>{selectedStudent.rollNumber}</strong>
                  </span>
                  {(selectedStudent.parentName || selectedStudent.fatherName || selectedStudent.parent_name) && (
                    <span className="badge bg-light text-sa-charcoal border small">
                      Parent: <strong>{selectedStudent.parentName || selectedStudent.fatherName || selectedStudent.parent_name}</strong>
                    </span>
                  )}
                  <span className="badge bg-light text-sa-charcoal border small">
                    Campus: <strong>{selectedBranch}</strong>
                  </span>
                  <span className="badge bg-light text-sa-charcoal border small">
                    Class: <strong>{selectedStudent.standard}</strong>
                  </span>
                  {selectedStudent.batch && (
                    <span className="badge bg-light text-sa-charcoal border small">
                      Batch: <strong>{selectedStudent.batch}</strong>
                    </span>
                  )}
                  {selectedStudent.phone && (
                    <span className="badge bg-light text-sa-charcoal border small">
                      Phone: <strong>{selectedStudent.phone}</strong>
                    </span>
                  )}
                  {(selectedStudent.admissionType || feeDetails?.admission_type) && (
                    <span className="badge bg-primary-subtle text-primary border border-primary-subtle small fw-bold">
                      🎓 {selectedStudent.admissionType || feeDetails?.admission_type}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="d-flex align-items-center gap-2">
              <span className="badge bg-light-subtle text-sa-charcoal border px-3 py-1.5 small">
                Academic Year: 2025-2026
              </span>
            </div>
          </div>

          {/* Multi-Year Integrated Admission Banner */}
          {((feeDetails?.admissions && feeDetails.admissions.length > 1) || (selectedStudent?.admissions && selectedStudent.admissions.length > 1) || ((feeDetails?.admission_type || selectedStudent?.admissionType || '').includes('Two-Year'))) && (
            <div className="p-3 mb-4 rounded-3 border bg-light-subtle d-flex flex-column flex-sm-row align-items-sm-center justify-content-between gap-2 shadow-xs">
              <div className="d-flex align-items-center gap-2">
                <Layers size={18} className="text-sa-primary flex-shrink-0" />
                <div>
                  <h6 className="fw-bold text-sa-charcoal m-0 small">
                    Two-Year Integrated Admission (11th + 12th Standard)
                  </h6>
                  <span className="text-muted" style={{ fontSize: '0.75rem' }}>
                    Single combined fee ledger with unified installment balance
                  </span>
                </div>
              </div>
              <div className="d-flex align-items-center gap-1.5 flex-wrap">
                <span className="badge bg-primary-subtle text-primary border border-primary-subtle small">
                  Year 1: {selectedStudent?.academicBatch || selectedStudent?.batch || '11th Science'} (Active)
                </span>
                <span className="badge bg-secondary-subtle text-secondary border border-secondary-subtle small">
                  Year 2: {feeDetails?.admissions?.[1]?.academic_batch || selectedStudent?.admissions?.[1]?.academic_batch || '12th Science'} (Upcoming)
                </span>
              </div>
            </div>
          )}

          {/* Fee Details 4-Column Display */}
          <div className="row g-3 g-lg-4 mb-4">
            {/* 1. Total Fees */}
            <div className="col-12 col-sm-6 col-lg-3">
              <div className="p-3.5 rounded-3 border bg-white h-100 shadow-xs">
                <div className="d-flex align-items-center justify-content-between text-muted small mb-2">
                  <span className="fw-semibold">Total Applicable Fees</span>
                  <div className="p-1.5 rounded-circle bg-danger-subtle text-sa-primary">
                    <IndianRupee size={16} />
                  </div>
                </div>
                <div className="fs-4 fw-extrabold text-sa-charcoal">
                  ₹ {Number(formData.totalFees || 0).toLocaleString()}
                </div>
                {formData.discountStatus === 'APPROVED' && Number(formData.discountAmount) > 0 ? (
                  <div className="text-muted small mt-1.5" style={{ fontSize: '0.72rem' }}>
                    Original: <del>₹{Number(formData.originalFees || 0).toLocaleString()}</del>
                  </div>
                ) : (
                  <div className="text-muted small mt-1.5" style={{ fontSize: '0.72rem' }}>
                    Standard course fee
                  </div>
                )}
              </div>
            </div>

            {/* 2. Approved Discount */}
            <div className="col-12 col-sm-6 col-lg-3">
              <div className="p-3.5 rounded-3 border bg-white h-100 shadow-xs">
                <div className="d-flex align-items-center justify-content-between text-muted small mb-2">
                  <span className="fw-semibold">Approved Discount</span>
                  <div className="p-1.5 rounded-circle bg-success-subtle text-success">
                    <Percent size={16} />
                  </div>
                </div>
                <div className="fs-4 fw-extrabold text-success">
                  ₹{' '}
                  {formData.discountStatus === 'APPROVED'
                    ? Number(formData.discountAmount || 0).toLocaleString()
                    : '0'}
                </div>
                <div className="mt-1.5" style={{ fontSize: '0.72rem' }}>
                  {formData.discountStatus === 'APPROVED' && Number(formData.discountAmount) > 0 ? (
                    <span className="badge bg-success-subtle text-success">
                      ✓ Approved {formData.discountApprovedBy ? `by ${formData.discountApprovedBy}` : ''}
                    </span>
                  ) : formData.discountStatus === 'PENDING' && Number(formData.discountAmount) > 0 ? (
                    <span className="badge bg-warning-subtle text-warning-emphasis">
                      ⏳ Pending Approval
                    </span>
                  ) : (
                    <span className="text-muted">No concession applied</span>
                  )}
                </div>
              </div>
            </div>

            {/* 3. Amount Paid */}
            <div className="col-12 col-sm-6 col-lg-3">
              <div className="p-3.5 rounded-3 border bg-white h-100 shadow-xs">
                <div className="d-flex align-items-center justify-content-between text-muted small mb-2">
                  <span className="fw-semibold">Amount Paid</span>
                  <div className="p-1.5 rounded-circle bg-success-subtle text-success">
                    <CheckCircle2 size={16} />
                  </div>
                </div>
                <div className="fs-4 fw-extrabold text-success">
                  ₹ {Number(formData.alreadyPaid || 0).toLocaleString()}
                </div>
                <div className="mt-1.5" style={{ fontSize: '0.72rem' }}>
                  <div className="d-flex justify-content-between text-muted mb-1">
                    <span>Progress</span>
                    <span>
                      {Number(formData.totalFees) > 0
                        ? `${Math.round(((formData.alreadyPaid || 0) / formData.totalFees) * 100)}%`
                        : '0%'}
                    </span>
                  </div>
                  <div className="progress" style={{ height: '4px' }}>
                    <div
                      className="progress-bar bg-success"
                      style={{
                        width: `${Number(formData.totalFees) > 0
                          ? Math.min(100, Math.round(((formData.alreadyPaid || 0) / formData.totalFees) * 100))
                          : 0
                          }%`
                      }}
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* 4. Pending Balance */}
            <div className="col-12 col-sm-6 col-lg-3">
              <div className="p-3.5 rounded-3 border bg-white h-100 shadow-xs">
                <div className="d-flex align-items-center justify-content-between text-muted small mb-2">
                  <span className="fw-semibold">Pending Balance</span>
                  <div
                    className={`p-1.5 rounded-circle ${currentOutstanding > 0 ? 'bg-danger-subtle text-danger' : 'bg-success-subtle text-success'
                      }`}
                  >
                    <Clock size={16} />
                  </div>
                </div>
                <div
                  className={`fs-4 fw-extrabold ${currentOutstanding > 0 ? 'text-danger' : 'text-success'
                    }`}
                >
                  ₹ {Number(currentOutstanding).toLocaleString()}
                </div>
                <div className="mt-1.5" style={{ fontSize: '0.72rem' }}>
                  {currentOutstanding <= 0 ? (
                    <span className="badge bg-success-subtle text-success">Fully Settled</span>
                  ) : payAmtNumber > 0 ? (
                    <span className="text-secondary fw-semibold">
                      Remaining after payment: ₹{remainingAfterPayment.toLocaleString()}
                    </span>
                  ) : (
                    <span className="badge bg-danger-subtle text-danger">Payment Due</span>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* 6. Payment Collection Input Fields (When Student is Selected) */}
          <div className="p-3 p-md-4 rounded-3 border bg-light-subtle">
            <div className="d-flex flex-column flex-sm-row align-items-start align-items-sm-center justify-content-between gap-1 gap-sm-2 mb-3 pb-2 border-bottom">
              <div className="d-flex align-items-center gap-2">
                <Receipt size={18} className="text-sa-primary flex-shrink-0" />
                <h6 className="brand-font fw-bold text-sa-charcoal m-0 fs-6">
                  Record New Payment Entry
                </h6>
              </div>
              <span className="text-muted small">
                Enter installment details to generate receipt
              </span>
            </div>

            {isAlreadyFullySettled && (
              <div className="alert alert-success d-flex align-items-center gap-2 mb-3 py-2.5 px-3">
                <CheckCircle2 size={18} className="text-success flex-shrink-0" />
                <span className="small">
                  <strong>Course Fees Fully Settled:</strong> All tuition and academic fees for {selectedStudent.name} have been completely paid. No outstanding balance remains.
                </span>
              </div>
            )}

            <form onSubmit={handleSubmit}>
              <div className="row g-3 g-md-4">
                <div className="col-12 col-md-6">
                  <label className="form-label small fw-bold text-sa-charcoal mb-1">
                    Receiving Firm (Payment Received By Which Firm) <span className="text-danger">*</span>
                  </label>
                  <select
                    name="firmCode"
                    className={`form-select border ${!formData.firmCode ? 'border-warning' : ''}`}
                    value={formData.firmCode}
                    onChange={handleInputChange}
                    disabled={isAlreadyFullySettled}
                    required
                  >
                    <option value="">-- Select Receiving Firm (Required) --</option>
                    {getFirmsForBranch(selectedBranch).map((f) => (
                      <option key={f.firm_code} value={f.firm_code}>
                        {f.display_name} ({f.timing})
                      </option>
                    ))}
                  </select>
                  <span className="text-muted d-block mt-1" style={{ fontSize: '11px' }}>
                    Select the exact firm that actually received this fee payment.
                  </span>
                </div>

                <div className="col-12 col-md-6">
                  <Select
                    label="Fee Head / Category"
                    name="feeHead"
                    value={formData.feeHead}
                    onChange={handleInputChange}
                    disabled={isAlreadyFullySettled}
                    className="mb-0"
                    options={[
                      'Installment 1',
                      'Installment 2',
                      'Installment 3',
                      'Installment 4',
                      'Installment 5'
                    ]}
                  />
                </div>

                <div className="col-12 col-md-4">
                  <label className="form-label small fw-bold text-sa-charcoal mb-1">
                    Payment Mode <span className="text-danger">*</span>
                  </label>
                  <div className="btn-group w-100" role="group" aria-label="Payment Mode">
                    {['Online', 'Cash'].map((modeOpt) => {
                      const active = formData.paymentMode === modeOpt;
                      return (
                        <button
                          key={modeOpt}
                          type="button"
                          disabled={isAlreadyFullySettled}
                          onClick={() => setFormData((prev) => ({ ...prev, paymentMode: modeOpt }))}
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

                <div className="col-12 col-md-4">
                  <Input
                    label="Payment Date"
                    name="paymentDate"
                    type="date"
                    value={formData.paymentDate}
                    onChange={handleInputChange}
                    disabled={isAlreadyFullySettled}
                    className="mb-0"
                    required
                  />
                </div>

                <div className="col-12 col-md-4">
                  <Input
                    label="New Amount to Pay (₹)"
                    name="amountPaid"
                    type="number"
                    min="1"
                    max={currentOutstanding > 0 ? currentOutstanding : undefined}
                    value={formData.amountPaid}
                    onChange={handleInputChange}
                    disabled={isAlreadyFullySettled}
                    className="mb-0"
                    placeholder={currentOutstanding > 0 ? `Enter amount (up to ₹${currentOutstanding.toLocaleString()})` : 'Enter amount'}
                    helperText={
                      currentOutstanding > 0 && payAmtNumber > 0 && payAmtNumber <= currentOutstanding
                        ? `Remaining after payment: ₹${remainingAfterPayment.toLocaleString()}`
                        : currentOutstanding > 0
                          ? `Maximum allowable balance: ₹${currentOutstanding.toLocaleString()}`
                          : undefined
                    }
                    required
                  />
                </div>

                {formData.paymentMode === 'Cash' ? (
                  <div className="col-12">
                    <div className="p-3 rounded-3 border" style={{ backgroundColor: '#FFFBEB', borderColor: '#FDE68A' }}>
                      <div className="fw-bold small text-warning-emphasis mb-2">
                        Cash Handover Details (Required for Cash Payment)
                      </div>
                      <div className="row g-3">
                        <div className="col-12 col-md-4">
                          <Input
                            label="Cash Paid By (Who Paid Cash) *"
                            name="cashPaidBy"
                            placeholder="e.g. Parent / Student Name"
                            value={formData.cashPaidBy}
                            onChange={handleInputChange}
                            disabled={isAlreadyFullySettled}
                            className="mb-0"
                            required
                          />
                        </div>
                        <div className="col-12 col-md-4">
                          <Input
                            label="Cash Received By (To Whom Paid) *"
                            name="cashReceivedBy"
                            placeholder="e.g. Staff / Admin Name"
                            value={formData.cashReceivedBy}
                            onChange={handleInputChange}
                            disabled={isAlreadyFullySettled}
                            className="mb-0"
                            required
                          />
                        </div>
                        <div className="col-12 col-md-4">
                          <Input
                            label="Cash Receipt Ref (Optional)"
                            name="transactionRef"
                            placeholder="Optional cash receipt ref"
                            value={formData.transactionRef}
                            onChange={handleInputChange}
                            disabled={isAlreadyFullySettled}
                            className="mb-0"
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="col-12 col-md-6">
                      <Select
                        label="Online Payment Channel"
                        name="onlineChannel"
                        value={formData.onlineChannel}
                        onChange={handleInputChange}
                        disabled={isAlreadyFullySettled}
                        className="mb-0"
                        options={[
                          'Online - UPI',
                          'Online - Bank Transfer / NEFT',
                          'Online - Debit / Credit Card',
                          'Online - Other'
                        ]}
                      />
                    </div>
                    <div className="col-12 col-md-6">
                      <Input
                        label="Transaction ID / Reference Number *"
                        name="transactionRef"
                        placeholder="e.g. UPI-984210029 / UTR Ref"
                        value={formData.transactionRef}
                        onChange={handleInputChange}
                        disabled={isAlreadyFullySettled}
                        required
                        className="mb-0"
                      />
                    </div>
                  </>
                )}

                <div className="col-12">
                  <Input
                    label="Remarks / Notes"
                    name="remarks"
                    value={formData.remarks}
                    onChange={handleInputChange}
                    disabled={isAlreadyFullySettled}
                    className="mb-0"
                  />
                </div>
              </div>

              <div className="d-flex justify-content-end mt-4 pt-3 border-top">
                <Button
                  type="submit"
                  variant="primary"
                  loading={submitting || externalLoading}
                  disabled={
                    isAlreadyFullySettled ||
                    !formData.amountPaid ||
                    payAmtNumber <= 0 ||
                    payAmtNumber > currentOutstanding ||
                    submitting ||
                    externalLoading
                  }
                  className="px-4 py-2.5 fw-semibold shadow-sm d-inline-flex align-items-center gap-2"
                >
                  <CheckCircle2 size={16} />
                  <span>
                    {isAlreadyFullySettled
                      ? 'Fees Fully Settled'
                      : payAmtNumber >= currentOutstanding && currentOutstanding > 0
                        ? `Settle Remaining Fees (₹${payAmtNumber.toLocaleString()})`
                        : 'Record Payment & Generate Receipt'}
                  </span>
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
