import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import studentService from '../../services/studentService';
import marksService from '../../services/marksService';
import feeService from '../../services/feeService';
import notificationService from '../../services/notificationService';
import Loader from '../../components/common/Loader';
import Button from '../../components/common/Button';
import Modal from '../../components/common/Modal';
import Input from '../../components/common/Input';
import { useAuth } from '../../hooks/useAuth';
import { toast } from 'react-toastify';
import { formatStudentBatchDisplay } from '../../config/branchBatchConfig';
import { getAdmissionConfirmUrl, buildAdmissionConfirmationMessage, buildAbhishekTradersBooksMessage } from '../../utils/admissionTerms';
import {
  ArrowLeft,
  GraduationCap,
  CalendarCheck,
  CreditCard,
  Award,
  Phone,
  Mail,
  MapPin,
  CheckCircle2,
  ShieldCheck,
  AlertTriangle,
  XCircle,
  Tag,
  Plus,
  Clock,
  Layers,
  Sparkles,
  ArrowRight,
  Crown,
  BookOpen,
  Printer
} from 'lucide-react';

export default function StudentDetails() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [student, setStudent] = useState(null);
  const [results, setResults] = useState([]);
  const [feeDetails, setFeeDetails] = useState(null);
  const [booksFeeDetails, setBooksFeeDetails] = useState(null);
  const [booksModalOpen, setBooksModalOpen] = useState(false);
  const [booksForm, setBooksForm] = useState({
    booksFeeTotal: '',
    amountPaid: '',
    paymentMode: 'Cash',
    paymentDate: new Date().toISOString().split('T')[0],
    transactionRef: ''
  });
  const [submittingBooks, setSubmittingBooks] = useState(false);
  const [loading, setLoading] = useState(true);

  // Discount modal state
  const [discountModalOpen, setDiscountModalOpen] = useState(false);
  const [discountForm, setDiscountForm] = useState({
    discountAmount: '',
    discountReason: 'Academic Merit Scholarship',
    customReason: '',
    approvalMode: 'ADMIN_APPROVED'
  });
  const [submittingDiscount, setSubmittingDiscount] = useState(false);

  // Multi-Year Conversion modal state
  const [convertModalOpen, setConvertModalOpen] = useState(false);
  const [converting, setConverting] = useState(false);
  const [conversionForm, setConversionForm] = useState({
    secondYearAcademicBatch: '12th PCM',
    secondYearAcademicYear: '2026-2027',
    secondYearSession: '',
    concessionType: 'fixed',
    concessionValue: 10000,
    concessionReason: 'Two-Year Integrated Package Discount',
    customReason: '',
    recommendedBy: 'Miss Shilpa (Counselor)'
  });

  const roleStr = (user?.role || '').toLowerCase().replace('-', '_');
  const isSuperAdmin = roleStr === 'super_admin' || roleStr.includes('super');
  const [approvingAdmission, setApprovingAdmission] = useState(false);

  const handleSuperAdminAdmissionApproval = async (isApproved = true) => {
    if (!isSuperAdmin) {
      toast.error('Unauthorized: Admission approval is restricted exclusively to Super Admin.');
      return;
    }
    setApprovingAdmission(true);
    try {
      const approverName = user?.full_name || user?.name || 'Shubham Sharma (Superadmin)';
      const timestamp = new Date().toISOString();
      const updatedStatus = isApproved ? 'APPROVED' : 'REJECTED';

      await studentService.update(student.id || student.student_id, {
        admission_approval_status: updatedStatus,
        admission_approved_by: approverName,
        admission_approved_at: timestamp
      });

      setStudent(prev => ({
        ...prev,
        admission_approval_status: updatedStatus,
        admission_approved_by: approverName,
        admission_approved_at: timestamp
      }));

      notificationService.notifySuperAdminAdmissionDecision({
        studentId: student.id || student.student_id,
        studentName: student.name || student.full_name,
        rollNumber: student.rollNumber || student.student_id,
        branch: student.branch,
        standard: student.standard,
        isApproved,
        approverName
      });

      toast.success(isApproved ? 'Admission officially approved by Super Admin!' : 'Admission marked rejected by Super Admin.');
    } catch (err) {
      console.error('Admission approval error:', err);
      toast.error('Failed to update admission approval status: ' + (err.message || ''));
    } finally {
      setApprovingAdmission(false);
    }
  };

  const getCatalogFee = (branch, batch, standard) => {
    const isMangal = (branch || '').toLowerCase().includes('mangal');
    const bStr = (batch || '').toLowerCase();
    const isPCMB = bStr.includes('pcmb');
    const isPCB = bStr.includes('pcb') && !isPCMB;
    const is12th = (standard || '').includes('12') || bStr.includes('12');

    if (isMangal) {
      if (is12th) {
        return isPCMB ? 65000 : 60000;
      } else {
        return isPCMB ? 58000 : 52000;
      }
    } else {
      if (is12th) {
        return isPCMB ? 70000 : 65000;
      } else {
        return isPCMB ? 60000 : 55000;
      }
    }
  };

  const handleConversionSubmit = async (e) => {
    e.preventDefault();
    if (!student) return;

    const reason = conversionForm.concessionReason === 'Other'
      ? (conversionForm.customReason || 'Special Multi-Year Concession')
      : conversionForm.concessionReason;

    try {
      setConverting(true);
      await studentService.convertToTwoYear(student.id, {
        second_year_standard: '12th Science',
        second_year_academic_batch: conversionForm.secondYearAcademicBatch,
        second_year_batch: `${conversionForm.secondYearAcademicBatch} ${student.branch || 'Tarabai Park'}`,
        second_year_session: conversionForm.secondYearSession || student.session || undefined,
        second_year_academic_year: conversionForm.secondYearAcademicYear || '2026-2027',
        concession_type: conversionForm.concessionType,
        concession_value: Number(conversionForm.concessionValue) || 0,
        concession_reason: reason,
        recommended_by: conversionForm.recommendedBy || (user?.full_name || user?.name || 'Miss Shilpa')
      });
      toast.success(`Successfully converted ${student.name} to Two-Year Admission! 12th Standard admission linked.`);
      setConvertModalOpen(false);
      await loadDetails();
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Failed to convert to Two-Year Admission');
    } finally {
      setConverting(false);
    }
  };

  const loadDetails = async () => {
    try {
      const [stu, res] = await Promise.all([
        studentService.getById(id),
        marksService.getStudentResults(id),
      ]);
      setStudent(stu);
      setResults(res);

      try {
        const [fees, booksFees] = await Promise.all([
          feeService.getFeeDetails(id),
          feeService.getStudentBooksFeeDetails(id).catch(() => null)
        ]);
        setFeeDetails(fees);
        setBooksFeeDetails(booksFees);
      } catch (e) {
        console.warn('Fee details fetch failed:', e);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDetails();
  }, [id]);

  const handleApproveDiscount = async () => {
    try {
      setSubmittingDiscount(true);
      const discAmt = student.discountRequestedAmount || student.discountAmount || 0;
      await studentService.approveDiscount(student.id, {
        approved_amount: Number(discAmt) || 0,
        discount_amount: Number(discAmt) || 0
      });
      try {
        notificationService.notifyDiscountDecision({
          studentId: student.id,
          studentName: student.name,
          originalRequested: discAmt,
          approvedAmount: discAmt,
          isApproved: true,
          approverName: user?.full_name || user?.name || 'Superadmin'
        });
      } catch (syncErr) {
        console.warn('Sync notification error:', syncErr);
      }
      toast.success(`Discount approved successfully by Superadmin (${user?.name || user?.full_name || 'Superadmin'})!`);
      await loadDetails();
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Failed to approve discount');
    } finally {
      setSubmittingDiscount(false);
    }
  };

  const handleRejectDiscount = async () => {
    const reason = window.prompt('Please enter the reason for rejecting this discount:', 'Not eligible per academic policy');
    if (reason === null) return;
    try {
      setSubmittingDiscount(true);
      await studentService.rejectDiscount(student.id, reason);
      try {
        notificationService.notifyDiscountDecision({
          studentId: student.id,
          studentName: student.name,
          originalRequested: student.discountRequestedAmount || student.discountAmount || 0,
          approvedAmount: 0,
          isApproved: false,
          rejectionReason: reason,
          approverName: user?.full_name || user?.name || 'Superadmin'
        });
      } catch (syncErr) {
        console.warn('Sync notification error:', syncErr);
      }
      toast.info('Discount request has been rejected');
      await loadDetails();
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Failed to reject discount');
    } finally {
      setSubmittingDiscount(false);
    }
  };

  const handleOfferDiscountSubmit = async (e) => {
    e.preventDefault();
    const amount = Number(discountForm.discountAmount);
    if (!amount || amount <= 0) {
      toast.error('Please enter a valid discount amount greater than 0');
      return;
    }

    const reason = discountForm.discountReason === 'Other' 
      ? (discountForm.customReason || 'Special Concession')
      : discountForm.discountReason;

    try {
      setSubmittingDiscount(true);
      const originalFees = Number(student.originalFees) || Number(student.totalFees) || (amount + Number(student.totalFees));
      const isApprovedByAdmin = !isSuperAdmin && discountForm.approvalMode === 'ADMIN_APPROVED';
      const adminApprover = user?.full_name || user?.name || 'Campus Admin';

      await studentService.offerDiscount(student.id, {
        discount_amount: amount,
        discount_reason: reason,
        original_fees: originalFees,
        discount_approval_mode: isSuperAdmin ? 'SUPERADMIN_APPROVED' : (isApprovedByAdmin ? 'ADMIN_APPROVED' : 'REQUEST_SUPERADMIN'),
        discount_approved_by: isSuperAdmin ? adminApprover : (isApprovedByAdmin ? adminApprover : null)
      });

      if (isSuperAdmin) {
        toast.success(`Discount of ₹${amount.toLocaleString()} granted and approved by Superadmin!`);
      } else if (isApprovedByAdmin) {
        const now = new Date();
        const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        const dateStr = now.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
        const pct = originalFees > 0 ? `${Math.round((amount / originalFees) * 100)}%` : '';

        notificationService.notifyAdminDiscountApprovedToSuperAdmin({
          studentId: student.id,
          studentName: student.name,
          rollNumber: student.rollNumber || 'N/A',
          discountAmount: amount,
          discountPercentage: pct,
          adminName: adminApprover,
          branch: student.branch,
          approvalDate: dateStr,
          approvalTime: timeStr,
          batch: student.batch || student.academic_batch,
          originalFees,
          finalFees: Math.max(0, originalFees - amount),
          reason
        });
        toast.success(`Discount of ₹${amount.toLocaleString()} approved by Admin and notified to Super Admin.`);
      } else {
        notificationService.addNotification({
          id: `NTF-DISC-${student.id}-${Date.now()}`,
          title: `🔔 Fee Concession Request: ${student.name}`,
          type: 'discount_approval',
          category: 'Discount & Fees',
          priority: 'High',
          author: adminApprover,
          details: `Admin ${adminApprover} requested Super Admin approval for a concession of ₹${amount.toLocaleString()} for ${student.name} (Roll: ${student.rollNumber || 'N/A'}). Awaiting Super Admin sign-off.`,
          read: false,
          forSuperAdminOnly: true,
          studentId: student.id,
          studentName: student.name,
          discountAmount: amount,
          recommendedBy: adminApprover
        });
        toast.info(`Discount request of ₹${amount.toLocaleString()} submitted for Super Admin approval.`);
      }
      setDiscountModalOpen(false);
      await loadDetails();
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Failed to submit discount request');
    } finally {
      setSubmittingDiscount(false);
    }
  };

  if (loading) return <Loader fullPage message="Loading student profile..." />;
  if (!student) return <div className="p-4 text-center">Student record not found.</div>;

  const totalFees = feeDetails?.total_fees ?? student.totalFees ?? 0;
  const originalFees = student.originalFees || (student.discountAmount ? totalFees + student.discountAmount : totalFees);
  const paidFees = feeDetails?.amount_paid ?? 0;
  const pendingFees = feeDetails?.pending_fees ?? Math.max(0, totalFees - paidFees);

  const admissionsList = student.admissions?.length > 0
    ? student.admissions
    : (feeDetails?.admissions?.length > 0 ? feeDetails.admissions : []);
  const isTwoYear = Boolean(
    student.admissionType?.includes('Two-Year') ||
    student.admissionType?.includes('11th + 12th') ||
    admissionsList.length > 1
  );
  const is11th = Boolean(
    (student.standard || '').includes('11') ||
    (student.academicBatch || '').includes('11th') ||
    (student.batch || '').includes('11th')
  );
  const canConvertToTwoYear = !isTwoYear && is11th;

  return (
    <div className="d-flex flex-column gap-4">
      <div>
        <button
          type="button"
          className="btn btn-link p-0 d-inline-flex align-items-center gap-1 small text-sa-muted mb-2 text-decoration-none"
          onClick={() => navigate('/admin/students')}
        >
          <ArrowLeft size={16} /> Back to Directory
        </button>
        <div className="d-flex flex-column flex-sm-row align-items-sm-center justify-content-between gap-3">
          <div>
            <h3 className="brand-font fw-extrabold text-sa-charcoal m-0 fs-4">
              {student.name}
            </h3>
            <div className="d-flex align-items-center gap-2 mt-1 flex-wrap">
              <span className="small text-sa-muted">
                Roll No: <strong className="text-sa-primary">{student.rollNumber}</strong> • Class: {student.standard || 'N/A'}
              </span>
              <span className="badge bg-light text-sa-charcoal border px-2 py-0.5 rounded-pill small fw-bold">
                📍 {formatStudentBatchDisplay(student)}
              </span>
              {isTwoYear ? (
                <span className="badge bg-primary-subtle text-primary border border-primary-subtle px-2.5 py-0.5 rounded-pill small fw-bold d-inline-flex align-items-center gap-1">
                  <Layers size={13} />
                  11th + 12th Two-Year Admission
                </span>
              ) : (
                <span className="badge bg-secondary-subtle text-secondary border border-secondary-subtle px-2 py-0.5 rounded-pill small">
                  {student.admissionType || (student.standard?.includes('12') ? '12th Standard Only' : '11th Standard Only')}
                </span>
              )}
              {student.profileCompleted ? (
                <span className="badge bg-success bg-opacity-10 text-success border border-success border-opacity-25 px-2 py-0.5 rounded-pill small">
                  Profile Complete ✓
                </span>
              ) : (
                <span className="badge bg-warning bg-opacity-10 text-warning border border-warning border-opacity-25 px-2 py-0.5 rounded-pill small">
                  Pending Student Profile Entry
                </span>
              )}
            </div>
          </div>

          <div className="d-flex gap-2 flex-wrap">
            {canConvertToTwoYear && (
              <Button
                variant="outline"
                className="border-primary text-primary fw-semibold d-inline-flex align-items-center gap-1.5"
                onClick={() => {
                  const y1Batch = student.academicBatch || student.batch || '11th PCM';
                  let y2Batch = '12th PCM';
                  if (y1Batch.toLowerCase().includes('pcmb')) y2Batch = '12th PCMB';
                  else if (y1Batch.toLowerCase().includes('pcb')) y2Batch = '12th PCB';
                  setConversionForm(prev => ({
                    ...prev,
                    secondYearAcademicBatch: y2Batch,
                    secondYearSession: student.session || ''
                  }));
                  setConvertModalOpen(true);
                }}
              >
                <Layers size={16} />
                <span>Convert to Two-Year</span>
              </Button>
            )}
            <Button variant="outline" onClick={() => navigate('/admin/fees')}>
              Collect Fee
            </Button>
            <Button variant="primary" onClick={() => navigate('/admin/marks/entry')}>
              Record Marks
            </Button>
          </div>
        </div>
      </div>

      {/* Profile Overview Card */}
      <div className="row g-3">
        <div className="col-12 col-lg-4">
          <div className="sa-card p-4 h-100">
            <h6 className="fw-bold text-sa-charcoal mb-3 fs-6">Personal & Contact Info</h6>
            <div className="d-flex flex-column gap-2 small">
              <div className="d-flex align-items-center gap-2 text-sa-muted">
                <Mail size={16} className="text-sa-primary flex-shrink-0" />
                <span className="text-truncate">{student.email || 'Email pending student entry'}</span>
              </div>
              <div className="d-flex align-items-center gap-2 text-sa-muted">
                <Phone size={16} className="text-sa-primary flex-shrink-0" />
                <span>{student.phone} <small className="text-muted">(Student Mobile)</small></span>
              </div>
              <div className="d-flex align-items-start gap-2 text-sa-muted">
                <MapPin size={16} className="text-sa-primary flex-shrink-0 mt-1" />
                <span>{student.address || 'Kolhapur, Maharashtra'}</span>
              </div>
              {student.date_of_birth && (
                <div className="d-flex align-items-center gap-2 text-sa-muted">
                  <CalendarCheck size={16} className="text-sa-primary flex-shrink-0" />
                  <span>DOB: {new Date(student.date_of_birth).toLocaleDateString()} ({student.gender || 'N/A'})</span>
                </div>
              )}
            </div>

            <hr className="my-3 opacity-25" />

            <h6 className="fw-bold text-sa-charcoal mb-2 fs-6">Parent Details (SMS Alert)</h6>
            <p className="small text-sa-muted mb-1">
              <strong>Parent Name:</strong> {student.parent_name || student.parentName || 'Pending entry'}
            </p>
            <p className="small text-sa-muted mb-1">
              <strong>Father Mobile (Alerts):</strong> {student.father_mobile || student.fatherPhone || student.parent_mobile || student.parentPhone || '+91 98220 00000'}
            </p>
            <p className="small text-sa-muted mb-0">
              <strong>Mother Mobile:</strong> {student.mother_mobile || student.motherPhone || 'Not registered'}
            </p>

            <hr className="my-3 opacity-25" />

            <h6 className="fw-bold text-sa-charcoal mb-2 fs-6">Admission Placement Details</h6>
            <p className="small text-sa-muted mb-1">
              <strong>Program:</strong> <span className="fw-bold text-dark">{student.admissionType || (isTwoYear ? '11th + 12th Standard (Two-Year Admission)' : (student.standard?.includes('12') ? '12th Standard Only' : '11th Standard Only'))}</span>
            </p>
            <p className="small text-sa-muted mb-1">
              <strong>Branch:</strong> <span className="fw-bold text-dark">{student.branch || 'Tarabai Park'}</span>
            </p>
            {(student.center_type || student.institution_name) && (
              <p className="small text-sa-muted mb-1">
                <strong>Institute / Unit:</strong> <span className="badge bg-primary-subtle text-primary border border-primary-subtle">{student.center_type || student.institution_name}</span>
              </p>
            )}
            <p className="small text-sa-muted mb-1">
              <strong>Academic Batch:</strong> <span className="fw-bold text-dark">{student.academicBatch || student.academic_batch || student.batch || student.standard || '11th PCM'}</span>
            </p>
            {student.session && (
              <p className="small text-sa-muted mb-1">
                <strong>Session:</strong> <span className="badge bg-primary-subtle text-primary border border-primary-subtle">{student.session}</span>
              </p>
            )}
            {isTwoYear && admissionsList[1] && (
              <p className="small text-sa-muted mb-1">
                <strong>Linked Year 2 Batch:</strong> <span className="badge bg-info-subtle text-info-emphasis border border-info-subtle">{admissionsList[1].academic_batch || admissionsList[1].batch || '12th Science'}</span>
              </p>
            )}
            <p className="small text-sa-muted mb-0">
              <strong>Placement Summary:</strong> <span className="badge bg-dark text-white ms-1">{formatStudentBatchDisplay(student)}</span>
            </p>

            <hr className="my-3 opacity-25" />

            {/* Requirement 34: Super Admin Admission Approval Exclusive Authority */}
            <div className="mb-3 p-3 rounded-3" style={{ backgroundColor: '#FFFDF9', border: '1px solid #F1E5D1' }}>
              <div className="d-flex align-items-center justify-content-between mb-2">
                <span className="fw-bold text-sa-charcoal d-flex align-items-center gap-1.5" style={{ fontSize: '0.84rem' }}>
                  <Crown size={15} style={{ color: '#D97706' }} />
                  <span>Super Admin Admission Authority</span>
                </span>
                <span className="badge" style={{
                  backgroundColor: student.admission_approval_status === 'APPROVED' ? '#DCFCE7' : '#FEF3C7',
                  color: student.admission_approval_status === 'APPROVED' ? '#15803D' : '#B45309',
                  border: `1px solid ${student.admission_approval_status === 'APPROVED' ? '#86EFAC' : '#FDE68A'}`,
                  fontSize: '0.70rem'
                }}>
                  {student.admission_approval_status === 'APPROVED' ? '✓ Super Admin Approved' : 'Pending Super Admin Sign-off'}
                </span>
              </div>

              {student.admission_approval_status === 'APPROVED' ? (
                <div className="p-2 rounded-2 bg-success-subtle border border-success-subtle text-success small">
                  <div className="fw-bold d-flex align-items-center gap-1" style={{ fontSize: '0.78rem' }}>
                    <CheckCircle2 size={13} />
                    <span>Admission Officially Ratified</span>
                  </div>
                  <div className="text-muted mt-0.5" style={{ fontSize: '0.72rem' }}>
                    Approved by <strong>{student.admission_approved_by || 'Super Admin'}</strong>
                    {student.admission_approved_at ? ` on ${new Date(student.admission_approved_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}` : ''}
                  </div>
                </div>
              ) : isSuperAdmin ? (
                <div className="d-flex flex-column gap-2">
                  <p className="text-muted mb-0" style={{ fontSize: '0.74rem', lineHeight: '1.3' }}>
                    As Super Admin, you hold executive authority to ratify and activate this student's official academy enrollment.
                  </p>
                  <div className="d-flex gap-2">
                    <button
                      type="button"
                      disabled={approvingAdmission}
                      className="btn btn-sm text-white fw-bold d-inline-flex align-items-center gap-1.5"
                      style={{ backgroundColor: '#8B1216', fontSize: '0.76rem', borderRadius: '6px' }}
                      onClick={() => handleSuperAdminAdmissionApproval(true)}
                    >
                      <Crown size={13} />
                      {approvingAdmission ? 'Approving...' : 'Approve Admission (Super Admin)'}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="p-2 rounded-2 bg-light border text-muted small" style={{ fontSize: '0.74rem' }}>
                  <ShieldCheck size={13} className="me-1 text-secondary" />
                  Reserved Authority: Admission approval can only be authorized by <strong>Super Admin</strong>.
                </div>
              )}
            </div>

            <h6 className="fw-bold text-sa-charcoal mb-2 fs-6 d-flex align-items-center gap-1.5">
              <ShieldCheck size={16} style={{ color: '#8B1216' }} />
              <span>Parent Admission Confirmation</span>
            </h6>
            {(student.admission_confirmation_status || 'CONFIRMED') === 'CONFIRMED' ? (
              <div className="p-2.5 rounded-3 bg-success-subtle border border-success-subtle text-success small">
                <div className="fw-bold d-flex align-items-center gap-1">
                  <CheckCircle2 size={14} />
                  <span>Admission Confirmed (Terms Accepted)</span>
                </div>
                {student.parent_confirmed_by && (
                  <div className="mt-1" style={{ fontSize: '0.75rem' }}>
                    Confirmed by <strong>{student.parent_confirmed_by}</strong>
                    {student.parent_confirmed_at ? ` on ${new Date(student.parent_confirmed_at).toLocaleString()}` : ''}
                  </div>
                )}
              </div>
            ) : (
              <div className="p-2.5 rounded-3 bg-warning-subtle border border-warning-subtle text-warning-emphasis small d-flex flex-column gap-2">
                <div className="fw-bold d-flex align-items-center gap-1">
                  <Clock size={14} />
                  <span>Pending Parent Acceptance</span>
                </div>
                <div style={{ fontSize: '0.75rem' }}>
                  Admission is provisional until parent reviews inquiry details & accepts Terms & Conditions.
                </div>
                <div className="d-flex flex-wrap gap-1.5 mt-1">
                  <button
                    type="button"
                    className="btn btn-outline-dark btn-sm py-1 px-2 fw-semibold"
                    style={{ fontSize: '0.72rem' }}
                    onClick={() => {
                      const url = getAdmissionConfirmUrl(student.admission_confirmation_token || student.student_id || student.id);
                      navigator.clipboard?.writeText(url);
                      toast.success('Parent confirmation link copied!');
                    }}
                  >
                    Copy Confirm Link
                  </button>
                  <button
                    type="button"
                    className="btn btn-success btn-sm py-1 px-2 fw-semibold"
                    style={{ fontSize: '0.72rem' }}
                    onClick={() => {
                      const res = notificationService.notifyAdmissionConfirmationToParents(student);
                      if (res.fatherUrl) window.open(res.fatherUrl, '_blank', 'noopener,noreferrer');
                      toast.info('Admission confirmation dispatched to parents.');
                    }}
                  >
                    💬 WA Father
                  </button>
                  {(student.mother_mobile || student.motherPhone) && (
                    <a
                      href={`https://wa.me/${((student.mother_mobile || student.motherPhone).replace(/\D/g, '').length === 10 ? '91' : '') + (student.mother_mobile || student.motherPhone).replace(/\D/g, '')}?text=${encodeURIComponent(buildAdmissionConfirmationMessage(student, 'Mother', true))}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn btn-success btn-sm py-1 px-2 fw-semibold"
                      style={{ fontSize: '0.72rem' }}
                    >
                      💬 WA Mother
                    </a>
                  )}
                  {(student.father_mobile || student.fatherPhone || student.parent_mobile) && (
                    <a
                      href={`https://wa.me/${((student.father_mobile || student.fatherPhone || student.parent_mobile).replace(/\D/g, '').length === 10 ? '91' : '') + (student.father_mobile || student.fatherPhone || student.parent_mobile).replace(/\D/g, '')}?text=${encodeURIComponent(buildAbhishekTradersBooksMessage(student, 'Father'))}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn btn-warning text-dark btn-sm py-1 px-2 fw-semibold"
                      style={{ fontSize: '0.72rem' }}
                    >
                      📚 WA Books (Abhishek Traders)
                    </a>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Academics & Fees Summary */}
        <div className="col-12 col-lg-8">
          <div className="row g-3">
            <div className="col-12 col-sm-6">
              <div className="sa-card p-4">
                <div className="d-flex align-items-center justify-content-between mb-2">
                  <span className="small text-sa-muted fw-semibold">ATTENDANCE LOG</span>
                  <CalendarCheck size={20} className="text-success" />
                </div>
                <h3 className="brand-font fw-bold text-sa-charcoal m-0 fs-3">
                  {student.attendancePercent || 0}%
                </h3>
                <span className="small text-sa-muted">
                  Total gate attendance taps verified this term
                </span>
              </div>
            </div>

            <div className="col-12 col-sm-6">
              <div className="sa-card p-4">
                <div className="d-flex align-items-center justify-content-between mb-2">
                  <span className="small text-sa-muted fw-semibold">FEE LEDGER</span>
                  <CreditCard size={20} className="text-sa-primary" />
                </div>
                <h3 className="brand-font fw-bold text-sa-charcoal m-0 fs-3">
                  ₹ {paidFees.toLocaleString()} / ₹ {totalFees.toLocaleString()}
                </h3>
                <div className="d-flex justify-content-between align-items-center mt-1 flex-wrap gap-1">
                  <span className="small text-sa-muted">
                    Outstanding Due: <strong className={pendingFees > 0 ? 'text-danger' : 'text-success'}>₹ {pendingFees.toLocaleString()}</strong>
                  </span>
                  <span className="small text-sa-muted">
                    Status: <strong className="text-success">{student.feesStatus || (pendingFees <= 0 ? 'Paid' : 'Pending')}</strong>
                  </span>
                </div>
              </div>
            </div>

            {/* Linked Academic Admissions (Multi-Year Admission Breakdown) */}
            {admissionsList.length > 0 && (
              <div className="col-12">
                <div className="sa-card p-4 border" style={{ backgroundColor: '#FAFBFD' }}>
                  <div className="d-flex flex-column flex-sm-row align-items-start align-items-sm-center justify-content-between gap-2 mb-3 pb-2 border-bottom">
                    <div className="d-flex align-items-center gap-2">
                      <Layers size={20} className="text-sa-primary" />
                      <div>
                        <h6 className="brand-font fw-bold text-sa-charcoal m-0 fs-6">
                          Linked Academic Programs ({admissionsList.length} Academic {admissionsList.length === 1 ? 'Year' : 'Years'})
                        </h6>
                        <small className="text-muted">
                          Multi-year fee breakdown and status records for Student ID: <strong>{student.rollNumber}</strong>
                        </small>
                      </div>
                    </div>
                    <span className="badge bg-primary-subtle text-primary border border-primary-subtle px-3 py-1.5 rounded-pill fw-semibold small">
                      🎓 {student.admissionType || (admissionsList.length > 1 ? 'Two-Year Admission' : 'Standard Admission')}
                    </span>
                  </div>

                  <div className="row g-3">
                    {admissionsList.map((adm, idx) => {
                      const isYear1 = idx === 0 || (adm.standard || '').includes('11');
                      const isUpcoming = adm.status === 'Upcoming';

                      return (
                        <div key={adm.admission_id || idx} className="col-12 col-md-6">
                          <div
                            className="p-3.5 rounded-3 border bg-white h-100 shadow-xs position-relative"
                            style={{
                              borderLeft: isUpcoming ? '4px solid #F59E0B' : '4px solid #168554'
                            }}
                          >
                            <div className="d-flex align-items-center justify-content-between mb-2 pb-2 border-bottom">
                              <div>
                                <span className="badge bg-light text-sa-charcoal border me-2 small fw-bold">
                                  {isYear1 ? 'Year 1' : 'Year 2'}
                                </span>
                                <strong className="text-sa-charcoal">{adm.standard}</strong>
                              </div>
                              <span
                                className={`badge ${
                                  isUpcoming
                                    ? 'bg-warning-subtle text-warning-emphasis border border-warning-subtle'
                                    : 'bg-success-subtle text-success border border-success-subtle'
                                } rounded-pill px-2.5 py-1 small`}
                              >
                                ● {isUpcoming ? 'Upcoming' : 'Active'}
                              </span>
                            </div>

                            <div className="small text-muted mb-2">
                              <div><strong>Academic Batch:</strong> {adm.academic_batch || adm.batch}</div>
                              <div><strong>Academic Year:</strong> {adm.academic_year} • <strong>Campus:</strong> {adm.branch || student.branch}</div>
                              {adm.admission_id && (
                                <div className="text-secondary mt-1" style={{ fontSize: '11px' }}>
                                  Admission Ref: <code>{adm.admission_id}</code>
                                </div>
                              )}
                            </div>

                            <div className="p-2 rounded bg-light border text-muted small" style={{ fontSize: '11.5px' }}>
                              <span>Academic Enrollment: <strong>{isYear1 ? 'Primary Curriculum (Year 1)' : 'Linked Continuation (Year 2)'}</strong></span>
                            </div>
                          </div>
                        </div>
                      );
                    })}

                    {/* Single Combined Fee Ledger Summary */}
                    <div className="col-12">
                      <div className="p-3 rounded-2 border bg-white small">
                        <div className="d-flex justify-content-between align-items-center mb-2 pb-2 border-bottom">
                          <span className="fw-bold text-sa-charcoal d-flex align-items-center gap-1.5">
                            <CreditCard size={15} className="text-sa-primary" />
                            <span>Combined Two-Year Course Fee Ledger (Single Combined Amount)</span>
                          </span>
                          <span className="badge bg-success-subtle text-success border border-success-subtle">
                            Unified Ledger
                          </span>
                        </div>
                        <div className="row g-2 text-center">
                          <div className="col-6 col-md-3">
                            <span className="text-muted d-block" style={{ fontSize: '11px' }}>Combined Course Fee</span>
                            <span className="fw-semibold text-secondary" style={{ fontSize: '14px' }}>₹{Number(originalFees).toLocaleString()}</span>
                          </div>
                          <div className="col-6 col-md-3">
                            <span className="text-muted d-block" style={{ fontSize: '11px' }}>Total Concession</span>
                            <span className="fw-bold text-success" style={{ fontSize: '14px' }}>
                              {student.discountAmount > 0 ? `- ₹${Number(student.discountAmount).toLocaleString()}` : '₹0'}
                            </span>
                          </div>
                          <div className="col-6 col-md-3">
                            <span className="text-muted d-block" style={{ fontSize: '11px' }}>Final Net Payable Fee</span>
                            <span className="fw-extrabold text-sa-charcoal" style={{ fontSize: '14px' }}>₹{Number(totalFees).toLocaleString()}</span>
                          </div>
                          <div className="col-6 col-md-3">
                            <span className="text-muted d-block" style={{ fontSize: '11px' }}>Total Remaining Balance</span>
                            <span className={`fw-extrabold ${pendingFees > 0 ? 'text-danger' : 'text-success'}`} style={{ fontSize: '14px' }}>
                              ₹{Number(pendingFees).toLocaleString()}
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Student Discount Approval Card */}
            <div className="col-12">
              <div className="sa-card p-4 border" style={{ backgroundColor: '#FDFBFB' }}>
                <div className="d-flex flex-column flex-sm-row align-items-sm-center justify-content-between gap-2 mb-3">
                  <div className="d-flex align-items-center gap-2">
                    <Tag size={18} style={{ color: '#8B1216' }} />
                    <h6 className="brand-font fw-bold text-sa-charcoal m-0 fs-6">
                      Student Discount & Superadmin Approval
                    </h6>
                  </div>

                  {student.discountStatus !== 'PENDING' && (
                    <button
                      type="button"
                      className="btn btn-sm d-inline-flex align-items-center gap-1 fw-semibold"
                      style={{ color: '#8B1216', backgroundColor: '#FDF0F0', border: '1px solid #FECACA', borderRadius: '6px' }}
                      onClick={() => {
                        setDiscountForm({
                          discountAmount: student.discountAmount || '',
                          discountReason: student.discountReason || 'Academic Merit Scholarship',
                          customReason: ''
                        });
                        setDiscountModalOpen(true);
                      }}
                    >
                      <Plus size={14} />
                      <span>{student.discountAmount > 0 ? 'Revise / Offer New Discount' : 'Offer Discount'}</span>
                    </button>
                  )}
                </div>

                {/* Scenario 1: Approved Discount */}
                {student.discountStatus === 'APPROVED' && (
                  <div className="p-3 rounded-3 border" style={{ backgroundColor: '#F0FDF4', borderColor: '#BBF7D0' }}>
                    <div className="d-flex flex-column flex-md-row align-items-start align-items-md-center justify-content-between gap-3">
                      <div>
                        <div className="d-flex align-items-center gap-2 mb-1">
                          <span className="badge d-inline-flex align-items-center gap-1 py-1.5 px-2.5" style={{ backgroundColor: '#168554', color: '#fff', fontSize: '12px' }}>
                            <ShieldCheck size={14} />
                            Discount Approved
                          </span>
                          <span className="fw-bold" style={{ color: '#168554', fontSize: '15px' }}>
                            - ₹{Number(student.discountAmount).toLocaleString()} Concession Applied
                          </span>
                        </div>
                        <div className="small text-secondary mt-1">
                          <span><strong>Reason:</strong> {student.discountReason || 'Academic Scholarship'}</span>
                          {(student.discountRecommendedBy || student.discountOfferedBy) && (
                            <span className="ms-3 text-muted">• Recommended by: <strong>{student.discountRecommendedBy || student.discountOfferedBy}</strong></span>
                          )}
                        </div>
                      </div>

                      {/* Prominent display of who approved it */}
                      <div className="text-md-end p-2 px-3 rounded-2 bg-white border" style={{ minWidth: '220px' }}>
                        <span className="text-muted d-block" style={{ fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                          Final Approval Authority
                        </span>
                        <div className="d-flex align-items-center gap-1.5 justify-content-md-end text-success fw-bold" style={{ fontSize: '13.5px' }}>
                          <CheckCircle2 size={16} />
                          <span>{student.discountApprovedBy || 'Shubham Sharma (Superadmin)'}</span>
                        </div>
                        {student.discountApprovedAt && (
                          <span className="text-muted d-block" style={{ fontSize: '11px' }}>
                            {new Date(student.discountApprovedAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="row g-2 mt-2 pt-2 border-top small" style={{ borderColor: '#DCFCE7' }}>
                      <div className="col-4">
                        <span className="text-muted d-block">Original Course Fee:</span>
                        <span className="fw-semibold text-secondary">₹{Number(originalFees).toLocaleString()}</span>
                      </div>
                      <div className="col-4">
                        <span className="text-muted d-block">Approved Discount:</span>
                        <span className="fw-bold text-success">- ₹{Number(student.discountAmount).toLocaleString()}</span>
                      </div>
                      <div className="col-4">
                        <span className="text-muted d-block">Net Payable Fee:</span>
                        <span className="fw-bold text-sa-charcoal">₹{Number(totalFees).toLocaleString()}</span>
                      </div>
                    </div>
                  </div>
                )}

                {/* Scenario 2: Pending Approval */}
                {student.discountStatus === 'PENDING' && (
                  <div className="p-3 rounded-3 border" style={{ backgroundColor: '#FFFBEB', borderColor: '#FDE68A' }}>
                    <div className="d-flex flex-column flex-md-row align-items-start align-items-md-center justify-content-between gap-3">
                      <div>
                        <div className="d-flex align-items-center gap-2 mb-1">
                          <span className="badge d-inline-flex align-items-center gap-1 py-1.5 px-2.5" style={{ backgroundColor: '#D97706', color: '#fff', fontSize: '12px' }}>
                            <Clock size={14} />
                            Pending Superadmin Approval
                          </span>
                          <span className="fw-bold" style={{ color: '#B45309', fontSize: '15px' }}>
                            ₹{Number(student.discountAmount).toLocaleString()} Proposed
                          </span>
                        </div>
                        <div className="small text-secondary mt-1">
                          <span><strong>Reason:</strong> {student.discountReason || 'Fee Concession'}</span>
                          <span className="ms-3 text-muted">• Recommended by: <strong>{student.discountRecommendedBy || student.discountOfferedBy || 'Miss Shilpa'}</strong></span>
                        </div>
                        <div className="alert alert-warning py-1.5 px-2.5 mb-0 mt-2 small d-inline-flex align-items-center gap-1.5" style={{ fontSize: '12px', border: '1px solid #FCD34D' }}>
                          <AlertTriangle size={14} className="text-warning flex-shrink-0" />
                          <span>The final approval must be given by the <strong>Superadmin</strong> before this discount is applied to the student's ledger.</span>
                        </div>
                      </div>

                      {/* Approval Actions (Active for Superadmin) */}
                      <div className="d-flex flex-column gap-2" style={{ minWidth: '180px' }}>
                        {isSuperAdmin ? (
                          <>
                            <Button
                              variant="primary"
                              size="sm"
                              icon={CheckCircle2}
                              loading={submittingDiscount}
                              onClick={handleApproveDiscount}
                              style={{ backgroundColor: '#168554', borderColor: '#168554' }}
                            >
                              Approve Discount
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              icon={XCircle}
                              loading={submittingDiscount}
                              onClick={handleRejectDiscount}
                              className="text-danger border-danger"
                            >
                              Reject
                            </Button>
                          </>
                        ) : (
                          <div className="text-center p-2 rounded bg-white border text-muted small" style={{ fontSize: '11.5px' }}>
                            <span className="d-block fw-semibold text-sa-charcoal">Superadmin Action Required</span>
                            <span>Awaiting review</span>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {/* Scenario 3: Rejected */}
                {student.discountStatus === 'REJECTED' && (
                  <div className="p-3 rounded-3 border" style={{ backgroundColor: '#FEF2F2', borderColor: '#FECACA' }}>
                    <div className="d-flex align-items-center gap-2 mb-1">
                      <span className="badge bg-danger d-inline-flex align-items-center gap-1">
                        <XCircle size={14} /> Discount Rejected
                      </span>
                      <span className="small text-muted">
                        Reason: {student.discountRejectionReason || 'Rejected per academy guidelines'}
                      </span>
                    </div>
                    <span className="small text-muted d-block mt-1">
                      Original course fees of ₹{Number(totalFees).toLocaleString()} remain fully applicable.
                    </span>
                  </div>
                )}

                {/* Scenario 4: No Discount offered yet */}
                {(!student.discountStatus || student.discountStatus === 'NONE') && !student.discountAmount && (
                  <div className="text-muted small py-2 d-flex align-items-center justify-content-between">
                    <span>No scholarship or fee discount currently applied for this student.</span>
                    <button
                      type="button"
                      className="btn btn-link p-0 text-decoration-none fw-semibold small"
                      style={{ color: '#8B1216' }}
                      onClick={() => setDiscountModalOpen(true)}
                    >
                      + Offer Student Discount
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Books Fee – Abhishek Traders (Separate Ledger) */}
            <div className="col-12">
              <div className="sa-card p-4 border" style={{ backgroundColor: '#FFFBEB', borderColor: '#FDE68A' }}>
                <div className="d-flex flex-column flex-sm-row align-items-start align-items-sm-center justify-content-between gap-2 mb-3 pb-2 border-bottom border-warning border-opacity-25">
                  <div className="d-flex align-items-center gap-2">
                    <BookOpen size={20} className="text-warning-emphasis" />
                    <div>
                      <h6 className="brand-font fw-bold text-sa-charcoal m-0 fs-6">
                        Books Fee – Abhishek Traders
                      </h6>
                      <small className="text-muted">
                        Vendor: <strong>Abhishek Traders</strong> • Isolated from tuition &amp; admission fee totals
                      </small>
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    icon={Plus}
                    onClick={() => {
                      const existingTotal = booksFeeDetails?.books_fee_total ?? student?.booksFeeTotal ?? 0;
                      const existingRemaining = booksFeeDetails?.books_fee_remaining ?? student?.booksFeeRemaining ?? 0;
                      setBooksForm({
                        booksFeeTotal: existingTotal > 0 ? String(existingTotal) : '',
                        amountPaid: existingRemaining > 0 ? String(existingRemaining) : '',
                        paymentMode: 'Cash',
                        paymentDate: new Date().toISOString().split('T')[0],
                        transactionRef: ''
                      });
                      setBooksModalOpen(true);
                    }}
                  >
                    Collect Books Fee
                  </Button>
                </div>

                <div className="row g-3 mb-3">
                  <div className="col-6 col-md-3">
                    <span className="text-muted small d-block">Books Fee Total</span>
                    <strong className="text-sa-charcoal fs-6">
                      ₹ {Number(booksFeeDetails?.books_fee_total ?? student?.booksFeeTotal ?? 0).toLocaleString('en-IN')}
                    </strong>
                  </div>
                  <div className="col-6 col-md-3">
                    <span className="text-muted small d-block">Amount Paid</span>
                    <strong className="text-success fs-6">
                      ₹ {Number(booksFeeDetails?.books_fee_paid ?? student?.booksFeePaid ?? 0).toLocaleString('en-IN')}
                    </strong>
                  </div>
                  <div className="col-6 col-md-3">
                    <span className="text-muted small d-block">Pending Balance</span>
                    <strong className={(booksFeeDetails?.books_fee_remaining ?? student?.booksFeeRemaining ?? 0) > 0 ? 'text-danger fs-6' : 'text-success fs-6'}>
                      ₹ {Number(booksFeeDetails?.books_fee_remaining ?? student?.booksFeeRemaining ?? 0).toLocaleString('en-IN')}
                    </strong>
                  </div>
                  <div className="col-6 col-md-3">
                    <span className="text-muted small d-block">Status</span>
                    <span className="badge bg-warning-subtle text-warning-emphasis border border-warning-subtle fw-semibold">
                      {booksFeeDetails?.payment_status || (Number(student?.booksFeeTotal || 0) > 0 ? (Number(student?.booksFeeRemaining || 0) <= 0 ? 'Paid' : 'Partial') : 'Not Recorded')}
                    </span>
                  </div>
                </div>

                {(booksFeeDetails?.payments || []).length > 0 ? (
                  <div className="table-responsive bg-white rounded-3 border">
                    <table className="table table-sm sa-table mb-0">
                      <thead>
                        <tr>
                          <th>Receipt No.</th>
                          <th>Payment Date</th>
                          <th>Amount Paid</th>
                          <th>Mode</th>
                          <th>Ref / Txn ID</th>
                          <th className="text-end">Receipt</th>
                        </tr>
                      </thead>
                      <tbody>
                        {booksFeeDetails.payments.map((bp) => (
                          <tr key={bp.id}>
                            <td className="fw-bold text-sa-primary font-monospace">{bp.receiptNo}</td>
                            <td>{bp.paymentDate}</td>
                            <td className="fw-bold text-success">₹ {Number(bp.amountPaid || 0).toLocaleString('en-IN')}</td>
                            <td>{bp.paymentMode}</td>
                            <td className="small text-muted">{bp.transactionId}</td>
                            <td className="text-end">
                              <button
                                type="button"
                                className="btn btn-sm btn-outline-primary d-inline-flex align-items-center gap-1 py-0.5 px-2"
                                onClick={() => navigate(`/admin/fees/receipt?receiptNo=${bp.receiptNo}&type=books`, { state: { receipt: bp } })}
                              >
                                <Printer size={13} /> Print
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="small text-muted">No Books Fee payments recorded for this student yet.</div>
                )}
              </div>
            </div>

            {/* Exam Results Table */}
            <div className="col-12">
              <div className="sa-card p-4">
                <h6 className="brand-font fw-bold text-sa-charcoal mb-3 fs-6">
                  Published Examination Records
                </h6>
                <div className="table-responsive">
                  <table className="table table-sm sa-table mb-0">
                    <thead>
                      <tr>
                        <th>Exam Title</th>
                        <th>Subject</th>
                        <th>Max</th>
                        <th>Obtained</th>
                        <th>%</th>
                        <th>Grade</th>
                      </tr>
                    </thead>
                    <tbody>
                      {results.length === 0 ? (
                        <tr>
                          <td colSpan="6" className="text-center py-3 text-muted">
                            No exam marks recorded yet.
                          </td>
                        </tr>
                      ) : (
                        results.map((r, i) => (
                          <tr key={i}>
                            <td className="fw-semibold">{r.examTitle}</td>
                            <td>{r.subject}</td>
                            <td>{r.maxMarks}</td>
                            <td className="fw-bold text-sa-primary">{r.obtainedMarks}</td>
                            <td>{r.percentage}%</td>
                            <td>
                              <span className="badge bg-success small">{r.grade}</span>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Offer Discount Modal */}
      <Modal
        isOpen={discountModalOpen}
        onClose={() => setDiscountModalOpen(false)}
        title="Offer Student Fee Discount"
      >
        <form onSubmit={handleOfferDiscountSubmit} className="d-flex flex-column gap-3">
          <div className="alert alert-light border small p-2.5 mb-1">
            <div className="d-flex justify-content-between mb-1">
              <span className="text-muted">Student:</span>
              <strong className="text-sa-charcoal">{student.name} ({student.rollNumber})</strong>
            </div>
            <div className="d-flex justify-content-between">
              <span className="text-muted">Base Course Fee:</span>
              <strong className="text-sa-charcoal">₹{Number(originalFees).toLocaleString()}</strong>
            </div>
          </div>

          <Input
            label="Discount Concession Amount (₹)"
            type="number"
            min="100"
            max={originalFees}
            value={discountForm.discountAmount}
            onChange={(e) => setDiscountForm({ ...discountForm, discountAmount: e.target.value })}
            placeholder="e.g. 5000"
            required
          />

          <div className="mb-1">
            <label className="form-label small fw-semibold text-sa-charcoal mb-1">
              Discount / Scholarship Reason
            </label>
            <select
              className="form-select form-select-sm"
              value={discountForm.discountReason}
              onChange={(e) => setDiscountForm({ ...discountForm, discountReason: e.target.value })}
            >
              <option value="Academic Merit Scholarship">Academic Merit Scholarship (90%+ 10th)</option>
              <option value="Economically Weaker Section (EWS) Concession">Economically Weaker Section (EWS) Concession</option>
              <option value="Sibling Concession">Sibling Concession (Sibling enrolled in Academy)</option>
              <option value="Staff Ward Discount">Staff / Faculty Ward Concession</option>
              <option value="Early Bird Registration Offer">Early Bird Registration Offer</option>
              <option value="Sports & Extra-Curricular Achievement">Sports & Extra-Curricular Achievement</option>
              <option value="Other">Other (Custom Reason)</option>
            </select>
          </div>

          {discountForm.discountReason === 'Other' && (
            <Input
              label="Specify Custom Reason"
              value={discountForm.customReason}
              onChange={(e) => setDiscountForm({ ...discountForm, customReason: e.target.value })}
              placeholder="Enter concession details..."
              required
            />
          )}

          {/* Role-based notice and Approval Authority Options */}
          {isSuperAdmin ? (
            <div className="p-2.5 rounded-2 small text-success" style={{ backgroundColor: '#F0FDF4', border: '1px solid #BBF7D0' }}>
              <div className="d-flex align-items-center gap-2">
                <ShieldCheck size={16} className="flex-shrink-0" />
                <span>You are logged in as <strong>Superadmin</strong>. This discount will be instantly approved under your credentials.</span>
              </div>
            </div>
          ) : (
            <div className="p-2.5 rounded-2 border" style={{ backgroundColor: '#F8FAFC', borderColor: '#CBD5E1' }}>
              <label className="form-label small fw-bold text-sa-charcoal mb-2 d-flex align-items-center justify-content-between">
                <span>Approval Authority Option:</span>
                <span
                  className="badge rounded-pill fw-semibold"
                  style={{
                    backgroundColor: discountForm.approvalMode === 'ADMIN_APPROVED' ? '#DCFCE7' : '#FEF3C7',
                    color: discountForm.approvalMode === 'ADMIN_APPROVED' ? '#15803D' : '#B45309',
                    border: `1px solid ${discountForm.approvalMode === 'ADMIN_APPROVED' ? '#86EFAC' : '#FDE68A'}`,
                    fontSize: '11px'
                  }}
                >
                  {discountForm.approvalMode === 'ADMIN_APPROVED' ? '✓ Approve by Admin Itself' : '⏳ Request Superadmin Approval'}
                </span>
              </label>

              <div className="d-flex flex-column gap-2">
                <div
                  role="button"
                  onClick={() => setDiscountForm({ ...discountForm, approvalMode: 'ADMIN_APPROVED' })}
                  className="p-2 rounded border transition-all"
                  style={{
                    cursor: 'pointer',
                    backgroundColor: discountForm.approvalMode === 'ADMIN_APPROVED' ? '#FFFFFF' : '#F1F5F9',
                    borderColor: discountForm.approvalMode === 'ADMIN_APPROVED' ? '#16A34A' : '#CBD5E1',
                    borderWidth: discountForm.approvalMode === 'ADMIN_APPROVED' ? '2px' : '1px'
                  }}
                >
                  <div className="d-flex align-items-center gap-2 mb-1">
                    <input
                      type="radio"
                      name="approvalMode"
                      value="ADMIN_APPROVED"
                      checked={discountForm.approvalMode === 'ADMIN_APPROVED'}
                      onChange={() => setDiscountForm({ ...discountForm, approvalMode: 'ADMIN_APPROVED' })}
                      style={{ accentColor: '#16A34A', cursor: 'pointer' }}
                    />
                    <strong className="text-success small" style={{ fontSize: '12.5px' }}>
                      Approve by Admin Itself
                    </strong>
                  </div>
                  <span className="text-muted d-block ps-4" style={{ fontSize: '11px', lineHeight: 1.35 }}>
                    Admin approves directly. The discount applies immediately to the student fee ledger, and Super Admin is notified in real-time with who approved, how much, and for whom.
                  </span>
                </div>

                <div
                  role="button"
                  onClick={() => setDiscountForm({ ...discountForm, approvalMode: 'REQUEST_SUPERADMIN' })}
                  className="p-2 rounded border transition-all"
                  style={{
                    cursor: 'pointer',
                    backgroundColor: discountForm.approvalMode === 'REQUEST_SUPERADMIN' ? '#FFFFFF' : '#F1F5F9',
                    borderColor: discountForm.approvalMode === 'REQUEST_SUPERADMIN' ? '#D97706' : '#CBD5E1',
                    borderWidth: discountForm.approvalMode === 'REQUEST_SUPERADMIN' ? '2px' : '1px'
                  }}
                >
                  <div className="d-flex align-items-center gap-2 mb-1">
                    <input
                      type="radio"
                      name="approvalMode"
                      value="REQUEST_SUPERADMIN"
                      checked={discountForm.approvalMode === 'REQUEST_SUPERADMIN'}
                      onChange={() => setDiscountForm({ ...discountForm, approvalMode: 'REQUEST_SUPERADMIN' })}
                      style={{ accentColor: '#D97706', cursor: 'pointer' }}
                    />
                    <strong className="text-warning-emphasis small" style={{ fontSize: '12.5px' }}>
                      Request Super Admin Approval
                    </strong>
                  </div>
                  <span className="text-muted d-block ps-4" style={{ fontSize: '11px', lineHeight: 1.35 }}>
                    Forward request to the Super Admin approval console. Student ledger reflects the discount only after Super Admin sign-off.
                  </span>
                </div>
              </div>
            </div>
          )}

          {discountForm.discountAmount > 0 && (
            <div className="d-flex justify-content-between p-2 rounded bg-light border small fw-bold">
              <span>Net Fee After Discount:</span>
              <span className="text-sa-primary">₹{Math.max(0, originalFees - Number(discountForm.discountAmount)).toLocaleString()}</span>
            </div>
          )}

          <div className="d-flex justify-content-end gap-2 mt-2 pt-2 border-top">
            <Button variant="light" type="button" onClick={() => setDiscountModalOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" type="submit" loading={submittingDiscount}>
              {isSuperAdmin
                ? 'Grant & Approve Discount'
                : (discountForm.approvalMode === 'ADMIN_APPROVED' ? 'Approve Concession (Admin)' : 'Submit for Superadmin Approval')}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Convert to Two-Year Admission Modal */}
      <Modal
        isOpen={convertModalOpen}
        onClose={() => setConvertModalOpen(false)}
        title="Convert to Two-Year Integrated Admission"
      >
        {(() => {
          const convBranch = student.branch || 'Tarabai Park';
          const convY1Batch = student.academicBatch || student.batch || '11th PCM';
          const convFee1 = Number(student.originalFees) || getCatalogFee(convBranch, convY1Batch, '11th Science');
          const convFee2 = getCatalogFee(convBranch, conversionForm.secondYearAcademicBatch, '12th Science');
          const convGross = convFee1 + convFee2;
          const convVal = Number(conversionForm.concessionValue) || 0;
          let convDisc = 0;
          if (conversionForm.concessionType === 'percentage') {
            convDisc = Math.round((convGross * convVal) / 100);
          } else {
            convDisc = convVal;
          }
          convDisc = Math.min(convGross, Math.max(0, convDisc));
          const convFinal = Math.max(0, convGross - convDisc);
          const convPaid = paidFees;
          const convRemaining = Math.max(0, convFinal - convPaid);

          return (
            <form onSubmit={handleConversionSubmit} className="d-flex flex-column gap-3">
              {/* Student Summary Banner */}
              <div className="p-2.5 rounded-2 bg-light border small">
                <div className="d-flex justify-content-between mb-1">
                  <span className="text-muted">Student Name & Roll No:</span>
                  <strong className="text-sa-charcoal">{student.name} ({student.rollNumber})</strong>
                </div>
                <div className="d-flex justify-content-between mb-1">
                  <span className="text-muted">Campus & Current 11th Program:</span>
                  <span className="fw-semibold text-secondary">{convBranch} • {convY1Batch}</span>
                </div>
                <div className="d-flex justify-content-between">
                  <span className="text-muted">Current Payments Logged:</span>
                  <span className="fw-bold text-success">₹{convPaid.toLocaleString()} (Fully Preserved)</span>
                </div>
              </div>

              {/* 12th Academic Batch Stream Selection */}
              <div>
                <label className="form-label small fw-semibold text-sa-charcoal mb-1">
                  12th Standard Academic Stream & Batch *
                </label>
                <select
                  className="form-select form-select-sm"
                  value={conversionForm.secondYearAcademicBatch}
                  onChange={(e) => setConversionForm({ ...conversionForm, secondYearAcademicBatch: e.target.value })}
                  required
                >
                  <option value="12th PCM">12th PCM (Physics, Chemistry, Mathematics)</option>
                  <option value="12th PCB">12th PCB (Physics, Chemistry, Biology)</option>
                  <option value="12th PCMB">12th PCMB (Physics, Chemistry, Maths, Biology)</option>
                </select>
                <small className="text-muted">
                  A linked 12th Standard admission record will be created under this student's profile.
                </small>
              </div>

              {/* Concession Type Selector */}
              <div>
                <label className="form-label small fw-semibold text-sa-charcoal mb-1">
                  Two-Year Concession Discount Type
                </label>
                <div className="btn-group w-100" role="group">
                  <button
                    type="button"
                    className={`btn btn-sm ${conversionForm.concessionType === 'fixed' ? 'btn-primary' : 'btn-outline-secondary'}`}
                    onClick={() => setConversionForm({ ...conversionForm, concessionType: 'fixed', concessionValue: 10000 })}
                  >
                    Fixed ₹ Amount
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm ${conversionForm.concessionType === 'percentage' ? 'btn-primary' : 'btn-outline-secondary'}`}
                    onClick={() => setConversionForm({ ...conversionForm, concessionType: 'percentage', concessionValue: 10 })}
                  >
                    Percentage (%)
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm ${conversionForm.concessionType === 'custom' ? 'btn-primary' : 'btn-outline-secondary'}`}
                    onClick={() => setConversionForm({ ...conversionForm, concessionType: 'custom', concessionValue: 15000 })}
                  >
                    Custom Concession
                  </button>
                </div>
              </div>

              {/* Concession Value Input */}
              <div>
                <Input
                  label={conversionForm.concessionType === 'percentage' ? 'Concession Percentage (%)' : 'Concession Amount (₹)'}
                  type="number"
                  min="0"
                  max={conversionForm.concessionType === 'percentage' ? 50 : convGross}
                  value={conversionForm.concessionValue}
                  onChange={(e) => setConversionForm({ ...conversionForm, concessionValue: e.target.value })}
                  placeholder={conversionForm.concessionType === 'percentage' ? 'e.g. 10' : 'e.g. 10000'}
                  required
                />
                <div className="d-flex gap-1.5 mt-1.5 flex-wrap">
                  {conversionForm.concessionType === 'percentage' ? (
                    [5, 10, 15, 20].map((pct) => (
                      <button
                        key={pct}
                        type="button"
                        className="btn btn-xs btn-outline-secondary py-0.5 px-2 rounded-pill"
                        style={{ fontSize: '11px' }}
                        onClick={() => setConversionForm({ ...conversionForm, concessionValue: pct })}
                      >
                        {pct}%
                      </button>
                    ))
                  ) : (
                    [5000, 10000, 15000, 20000].map((amt) => (
                      <button
                        key={amt}
                        type="button"
                        className="btn btn-xs btn-outline-secondary py-0.5 px-2 rounded-pill"
                        style={{ fontSize: '11px' }}
                        onClick={() => setConversionForm({ ...conversionForm, concessionValue: amt })}
                      >
                        ₹{amt.toLocaleString()}
                      </button>
                    ))
                  )}
                </div>
              </div>

              {/* Concession Reason Dropdown */}
              <div>
                <label className="form-label small fw-semibold text-sa-charcoal mb-1">
                  Concession Reason / Category
                </label>
                <select
                  className="form-select form-select-sm"
                  value={conversionForm.concessionReason}
                  onChange={(e) => setConversionForm({ ...conversionForm, concessionReason: e.target.value })}
                >
                  <option value="Two-Year Integrated Package Discount">Two-Year Integrated Package Discount</option>
                  <option value="Academic Merit Scholarship (Two-Year)">Academic Merit Scholarship (Two-Year)</option>
                  <option value="Sibling Two-Year Concession">Sibling Two-Year Concession</option>
                  <option value="Early Enrolment Multi-Year Benefit">Early Enrolment Multi-Year Benefit</option>
                  <option value="Other">Other (Custom Reason)</option>
                </select>
              </div>

              {conversionForm.concessionReason === 'Other' && (
                <Input
                  label="Specify Concession Reason"
                  value={conversionForm.customReason}
                  onChange={(e) => setConversionForm({ ...conversionForm, customReason: e.target.value })}
                  placeholder="Enter details..."
                  required
                />
              )}

              {/* Combined Fee Calculation Preview Card */}
              <div className="p-3 rounded-2 border bg-white small">
                <div className="fw-bold text-sa-charcoal mb-2 d-flex align-items-center gap-1.5">
                  <Sparkles size={15} className="text-sa-primary" />
                  <span>Two-Year Combined Fee Calculation Preview (Single Amount)</span>
                </div>
                <div className="row g-2">
                  <div className="col-12 d-flex justify-content-between text-secondary">
                    <span>Combined Course Fee (Gross):</span>
                    <strong>₹{convGross.toLocaleString()}</strong>
                  </div>
                  <div className="col-12 d-flex justify-content-between text-success">
                    <span>Approved Concession ({conversionForm.concessionType}):</span>
                    <strong>- ₹{convDisc.toLocaleString()}</strong>
                  </div>
                  <div className="col-12 d-flex justify-content-between text-sa-charcoal fw-bold pt-1 border-top">
                    <span>Final Net Course Fee (Single Combined Amount):</span>
                    <span className="text-success fs-6">₹{convFinal.toLocaleString()}</span>
                  </div>
                  <div className="col-12 d-flex justify-content-between text-muted">
                    <span>Previous Paid Payments (Preserved):</span>
                    <span className="text-success fw-bold">- ₹{convPaid.toLocaleString()}</span>
                  </div>
                  <div className="col-12 d-flex justify-content-between pt-1 border-top">
                    <span className="fw-bold text-danger">New Outstanding Balance:</span>
                    <span className="fw-extrabold text-danger fs-6">₹{convRemaining.toLocaleString()}</span>
                  </div>
                </div>
              </div>

              {/* Role Notice */}
              <div className="p-2.5 rounded-2 small" style={{ backgroundColor: isSuperAdmin ? '#F0FDF4' : '#FEF8EB', border: isSuperAdmin ? '1px solid #BBF7D0' : '1px solid #FDE68A' }}>
                {isSuperAdmin ? (
                  <div className="d-flex align-items-center gap-2 text-success">
                    <ShieldCheck size={16} className="flex-shrink-0" />
                    <span>You are logged in as <strong>Superadmin</strong>. The Two-Year admission and concession will be approved instantly.</span>
                  </div>
                ) : (
                  <div className="d-flex align-items-center gap-2 text-warning">
                    <AlertTriangle size={16} className="flex-shrink-0 text-warning" />
                    <span><strong>Superadmin Approval Policy:</strong> As an Admin, this multi-year concession will be logged with status <em>Pending Superadmin Approval</em>.</span>
                  </div>
                )}
              </div>

              <div className="d-flex justify-content-end gap-2 mt-2 pt-2 border-top">
                <Button variant="light" type="button" onClick={() => setConvertModalOpen(false)}>
                  Cancel
                </Button>
                <Button variant="primary" type="submit" loading={converting} icon={Layers}>
                  Confirm & Convert to Two-Year
                </Button>
              </div>
            </form>
          );
        })()}
      </Modal>

      {/* Collect Books Fee – Abhishek Traders Modal */}
      <Modal
        isOpen={booksModalOpen}
        onClose={() => setBooksModalOpen(false)}
        title="Collect Books Fee – Abhishek Traders"
        size="md"
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const amt = Number(booksForm.amountPaid);
            const tot = booksForm.booksFeeTotal !== '' ? Number(booksForm.booksFeeTotal) : undefined;
            if (!amt || amt <= 0) {
              toast.error('Please enter a valid Books Fee payment amount.');
              return;
            }
            try {
              setSubmittingBooks(true);
              const receipt = await feeService.collectBooksFee({
                studentId: student.id,
                booksFeeTotal: tot,
                amountPaid: amt,
                paymentMode: booksForm.paymentMode,
                paymentDate: booksForm.paymentDate,
                transactionRef: booksForm.transactionRef || 'N/A',
                branch: student.branch,
                standard: student.standard,
                batch: student.academicBatch || student.batch,
                academicYear: student.academic_year || '2025-2026',
                collectedBy: user?.full_name || user?.name || 'Academy Admin'
              });
              toast.success(`Books Fee recorded! Receipt #${receipt.receiptNo}`);
              setBooksModalOpen(false);
              await loadDetails();
              navigate(`/admin/fees/receipt?receiptNo=${receipt.receiptNo}&type=books`, {
                state: { receipt }
              });
            } catch (err) {
              toast.error(err.response?.data?.detail || 'Failed to record Books Fee payment.');
            } finally {
              setSubmittingBooks(false);
            }
          }}
          className="d-flex flex-column gap-3"
        >
          <div className="p-2.5 rounded-2 border small" style={{ backgroundColor: '#FFFBEB', borderColor: '#FDE68A' }}>
            Vendor: <strong>Abhishek Traders</strong> • Student: <strong>{student?.name}</strong> ({student?.rollNumber})
          </div>

          <Input
            label="Total Books Fee (₹)"
            type="number"
            min="0"
            value={booksForm.booksFeeTotal}
            onChange={(e) => setBooksForm(prev => ({ ...prev, booksFeeTotal: e.target.value }))}
            placeholder="e.g. 4500"
          />

          <Input
            label="Amount Paid Now (₹) *"
            type="number"
            min="1"
            required
            value={booksForm.amountPaid}
            onChange={(e) => setBooksForm(prev => ({ ...prev, amountPaid: e.target.value }))}
            placeholder="Enter amount paid"
          />

          <div className="row g-2">
            <div className="col-6">
              <label className="form-label small fw-semibold">Payment Mode</label>
              <select
                className="form-select"
                value={booksForm.paymentMode}
                onChange={(e) => setBooksForm(prev => ({ ...prev, paymentMode: e.target.value }))}
              >
                <option value="Cash">Cash</option>
                <option value="UPI / Online Transfer">UPI / Online Transfer</option>
                <option value="Cheque">Cheque</option>
                <option value="Card">Card</option>
              </select>
            </div>
            <div className="col-6">
              <Input
                label="Payment Date"
                type="date"
                value={booksForm.paymentDate}
                onChange={(e) => setBooksForm(prev => ({ ...prev, paymentDate: e.target.value }))}
              />
            </div>
          </div>

          <Input
            label="Transaction / Reference No."
            type="text"
            value={booksForm.transactionRef}
            onChange={(e) => setBooksForm(prev => ({ ...prev, transactionRef: e.target.value }))}
            placeholder="UTR / Cheque / Reference (optional)"
          />

          <div className="d-flex justify-content-end gap-2 pt-2 border-top">
            <Button variant="light" type="button" onClick={() => setBooksModalOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" type="submit" loading={submittingBooks}>
              Record &amp; Generate Receipt
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
