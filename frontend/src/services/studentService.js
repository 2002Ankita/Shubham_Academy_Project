import api from './api';
import { getUserBranch, isStudentInBranch } from '../utils/branchUtils';

export const studentService = {
  getAll: async (params = {}) => {
    const activeBranch = params?.branch || getUserBranch();
    try {
      const res = await api.get('/students', { params });
      let list = (res.data || []).map(student => {
        const totalFees = Number(student.total_fees) || 0;
        const paidFees = Number(student.paid_fees) || 0;
        const remainingFees = Number(student.remaining_fees) || Math.max(0, totalFees - paidFees);
        
        let feesStatus = 'Pending';
        if (totalFees > 0 && paidFees >= totalFees) {
          feesStatus = 'Paid';
        } else if (paidFees > 0) {
          feesStatus = 'Partial';
        }

        return {
          ...student,
          name: student.full_name,
          phone: student.mobile_number,
          parentPhone: student.father_mobile || student.parent_mobile || '',
          fatherPhone: student.father_mobile || student.parent_mobile || '',
          motherPhone: student.mother_mobile || '',
          parentName: student.parent_name,
          standard: student.standard || '11th Science',
          batch: student.academic_batch || student.academicBatch || student.batch || '11th PCM',
          academicBatch: student.academic_batch || student.academicBatch || student.batch || '11th PCM',
          academic_batch: student.academic_batch || student.academicBatch || student.batch || '11th PCM',
          session: student.session || null,
          branch: student.branch || (activeBranch || 'Tarabai Park'),
          firm_code: student.firm_code || null,
          firm_name: student.firm_name || student.center_type || student.institution_name || '',
          status: student.is_active !== false ? 'Active' : 'Inactive',
          rollNumber: student.student_id || 'N/A',
          totalFees,
          paidFees,
          remainingFees,
          booksFeeTotal: Number(student.books_fee_total) || 0,
          booksFeePaid: Number(student.books_fee_paid) || 0,
          booksFeeRemaining: Number(student.books_fee_remaining) || 0,
          booksFeeVendor: student.books_fee_vendor || 'Abhishek Traders',
          booksFeeReceiptNumber: student.books_fee_receipt_number || null,
          feesStatus,
          profileCompleted: Boolean(student.profile_completed),
          attendancePercent: student.attendancePercent || 0,
          originalFees: student.original_fees || student.total_fees || 0,
          discountAmount: student.discount_amount || 0,
          discountRequestedAmount: student.discount_requested_amount || student.discount_amount || 0,
          discountReason: student.discount_reason || '',
          discountStatus: student.discount_status || 'NONE',
          discountOfferedBy: student.discount_offered_by || '',
          discountRecommendedBy: student.discount_recommended_by || student.discount_offered_by || '',
          discountOfferedAt: student.discount_offered_at || null,
          discountApprovedBy: student.discount_approved_by || '',
          discountApprovedAt: student.discount_approved_at || null,
          discountRejectionReason: student.discount_rejection_reason || '',
          admissionType: student.admission_type || '11th Standard Only',
          admission_type: student.admission_type || '11th Standard Only',
          admissions: student.admissions || [],
          concessionType: student.concession_type || 'fixed',
          concessionValue: student.concession_value || 0,
          concessionApprovedBy: student.concession_approved_by || '',
          concessionApprovedAt: student.concession_approved_at || null
        };
      });

      if (activeBranch && activeBranch !== 'ALL') {
        list = list.filter(st => isStudentInBranch(st, activeBranch));
      }

      return list;
    } catch (err) {
      console.warn('Student fetch fallback for branch:', activeBranch, err.message);
      return [];
    }
  },

  getById: async (id) => {
    const res = await api.get(`/students/${id}`);
    const student = res.data;
    const totalFees = Number(student.total_fees) || 0;
    const paidFees = Number(student.paid_fees) || 0;
    const remainingFees = Number(student.remaining_fees) || Math.max(0, totalFees - paidFees);
    
    let feesStatus = 'Pending';
    if (totalFees > 0 && paidFees >= totalFees) {
      feesStatus = 'Paid';
    } else if (paidFees > 0) {
      feesStatus = 'Partial';
    }

    return {
      ...student,
      name: student.full_name,
      phone: student.mobile_number,
      parentPhone: student.father_mobile || student.parent_mobile || '',
      fatherPhone: student.father_mobile || student.parent_mobile || '',
      motherPhone: student.mother_mobile || '',
      parentName: student.parent_name,
      standard: student.standard || '11th Science',
      batch: student.academic_batch || student.academicBatch || student.batch || '11th PCM',
      academicBatch: student.academic_batch || student.academicBatch || student.batch || '11th PCM',
      academic_batch: student.academic_batch || student.academicBatch || student.batch || '11th PCM',
      session: student.session || null,
      branch: student.branch || 'Tarabai Park',
      firm_code: student.firm_code || null,
      firm_name: student.firm_name || student.center_type || student.institution_name || '',
      status: student.is_active !== false ? 'Active' : 'Inactive',
      rollNumber: student.student_id || 'N/A',
      totalFees,
      paidFees,
      remainingFees,
      booksFeeTotal: Number(student.books_fee_total) || 0,
      booksFeePaid: Number(student.books_fee_paid) || 0,
      booksFeeRemaining: Number(student.books_fee_remaining) || 0,
      booksFeeVendor: student.books_fee_vendor || 'Abhishek Traders',
      booksFeeReceiptNumber: student.books_fee_receipt_number || null,
      feesStatus,
      profileCompleted: Boolean(student.profile_completed),
      originalFees: student.original_fees || student.total_fees || 0,
      discountAmount: student.discount_amount || 0,
      discountRequestedAmount: student.discount_requested_amount || student.discount_amount || 0,
      discountReason: student.discount_reason || '',
      discountStatus: student.discount_status || 'NONE',
      discountOfferedBy: student.discount_offered_by || '',
      discountRecommendedBy: student.discount_recommended_by || student.discount_offered_by || '',
      discountOfferedAt: student.discount_offered_at || null,
      discountApprovedBy: student.discount_approved_by || '',
      discountApprovedAt: student.discount_approved_at || null,
      discountRejectionReason: student.discount_rejection_reason || '',
      admissionType: student.admission_type || '11th Standard Only',
      admission_type: student.admission_type || '11th Standard Only',
      admissions: student.admissions || [],
      concessionType: student.concession_type || 'fixed',
      concessionValue: student.concession_value || 0,
      concessionApprovedBy: student.concession_approved_by || '',
      concessionApprovedAt: student.concession_approved_at || null
    };
  },

  getNextRollNumber: async (branch, academic_batch, standard) => {
    try {
      const params = {};
      if (branch) params.branch = branch;
      if (academic_batch) params.academic_batch = academic_batch;
      if (standard) params.standard = standard;
      const res = await api.get('/students/next-roll-number', { params });
      return res.data?.next_roll_number || '01';
    } catch (err) {
      console.warn('Could not fetch next roll number:', err);
      return '01';
    }
  },

  create: async (data) => {
    const totalFees = Number(data.totalFees ?? data.total_fees ?? 0);
    const paidFees = Number(data.paidFees ?? data.paid_fees ?? data.downPayment ?? 0);
    const remainingFees = Number(data.remainingFees ?? data.remaining_fees ?? Math.max(0, totalFees - paidFees));

    const cleanMobile = String(data.phone || data.mobile_number || data.mobileNumber || '').replace(/\D/g, '');
    const cleanFatherMobile = String(data.fatherPhone || data.father_mobile || data.fatherMobile || data.parentPhone || data.parent_mobile || data.parentMobile || '').replace(/\D/g, '');
    const cleanMotherMobile = String(data.motherPhone || data.mother_mobile || data.motherMobile || '').replace(/\D/g, '');
    const cleanParentMobile = cleanFatherMobile || cleanMotherMobile;

    const discAmount = Number(
      data.discount_amount ?? data.discountAmount ?? data.discount_requested_amount ?? data.discountRequestedAmount ?? 0
    ) || 0;
    const origFees = Number(
      data.original_fees ?? data.originalFees ?? (totalFees + discAmount)
    ) || totalFees;
    const discReason = data.discount_reason || data.discountReason || (discAmount > 0 ? 'Scholarship / Merit Concession' : '');
    const recommender = data.discount_recommended_by || data.discountRecommendedBy || data.discount_offered_by || data.discountOfferedBy || '';

    const chosenBatch = data.academicBatch || data.academic_batch || data.batch || '11th PCM';
    const chosenStandard = data.standard || (chosenBatch.startsWith('12') ? '12th Science' : '11th Science');

    const payload = {
      student_id: data.rollNumber || data.student_id || undefined,
      rollNumber: data.rollNumber || data.student_id || undefined,
      full_name: (data.name || data.full_name || data.fullName || '').trim(),
      email: data.email?.trim() ? data.email.trim() : undefined,
      password: data.password || cleanMobile || undefined,
      mobile_number: cleanMobile || data.phone || data.mobile_number,
      parent_mobile: cleanParentMobile || undefined,
      father_mobile: cleanFatherMobile || undefined,
      mother_mobile: cleanMotherMobile || undefined,
      total_fees: totalFees,
      paid_fees: paidFees,
      remaining_fees: remainingFees,
      initial_fee_firm_code: data.initial_fee_firm_code || data.initialFeeFirmCode || undefined,
      initial_fee_firm_name: data.initial_fee_firm_name || data.initialFeeFirmName || undefined,
      initial_fee_payment_mode: data.initial_fee_payment_mode || data.initialFeePaymentMode || 'Cash',
      initial_fee_transaction_ref: data.initial_fee_transaction_ref || data.initialFeeTransactionRef || undefined,
      initial_fee_cash_paid_by: data.initial_fee_cash_paid_by || data.initialFeeCashPaidBy || undefined,
      initial_fee_cash_received_by: data.initial_fee_cash_received_by || data.initialFeeCashReceivedBy || undefined,
      books_fee_total: Number(data.books_fee_total ?? data.booksFeeTotal ?? 0) || 0,
      books_fee_paid: Number(data.books_fee_paid ?? data.booksFeePaid ?? 0) || 0,
      books_fee_payment_mode: data.books_fee_payment_mode || data.booksFeePaymentMode || 'Cash',
      books_fee_payment_date: data.books_fee_payment_date || data.booksFeePaymentDate || undefined,
      books_fee_transaction_ref: data.books_fee_transaction_ref || data.booksFeeTransactionRef || undefined,
      date_of_birth: data.date_of_birth || data.dob || undefined,
      gender: data.gender || undefined,
      address: data.address || undefined,
      parent_name: data.parentName || data.parent_name || undefined,
      standard: chosenStandard,
      batch: chosenBatch,
      academic_batch: chosenBatch,
      session: data.session || undefined,
      branch: data.branch || 'Tarabai Park',
      academic_year: data.academic_year || '2025-2026',
      admission_date: data.admission_date || data.admissionDate || new Date().toISOString(),
      original_fees: origFees,
      discount_amount: discAmount,
      discount_requested_amount: discAmount,
      discount_reason: discReason,
      discount_recommended_by: recommender,
      discount_offered_by: recommender,
      discount_approved_by: data.discountApprovedBy || data.discount_approved_by || '',
      superadmin_auth_code: data.superadminAuthCode || data.superadmin_auth_code || '',
      admission_type: data.admissionType || data.admission_type || '11th Standard Only',
      admissionType: data.admissionType || data.admission_type || '11th Standard Only',
      concession_type: data.concessionType || data.concession_type || 'fixed',
      concession_value: Number(data.concessionValue ?? data.concession_value ?? discAmount),
      second_year_standard: data.secondYearStandard || data.second_year_standard || '12th Science',
      second_year_academic_batch: data.secondYearAcademicBatch || data.second_year_academic_batch || undefined,
      second_year_academic_year: data.secondYearAcademicYear || data.second_year_academic_year || '2026-2027',
      second_year_batch: data.secondYearBatch || data.second_year_batch || undefined,
      second_year_session: data.secondYearSession || data.second_year_session || undefined
    };
    const res = await api.post('/students', payload);
    return res.data;
  },

  convertToTwoYear: async (id, data) => {
    const res = await api.post(`/students/${id}/convert-to-two-year`, data);
    return res.data;
  },

  update: async (id, data) => {
    const payload = { ...data };
    if (data.name) payload.full_name = data.name;
    if (data.fullName) payload.full_name = data.fullName;
    if (data.phone) payload.mobile_number = data.phone;
    if (data.mobileNumber) payload.mobile_number = data.mobileNumber;
    if (data.parentPhone) payload.parent_mobile = data.parentPhone;
    if (data.parentMobile) payload.parent_mobile = data.parentMobile;
    if (data.fatherPhone) payload.father_mobile = data.fatherPhone;
    if (data.fatherMobile) payload.father_mobile = data.fatherMobile;
    if (data.father_mobile) payload.father_mobile = data.father_mobile;
    if (data.motherPhone) payload.mother_mobile = data.motherPhone;
    if (data.motherMobile) payload.mother_mobile = data.motherMobile;
    if (data.mother_mobile) payload.mother_mobile = data.mother_mobile;
    if (data.parentName) payload.parent_name = data.parentName;
    if (data.relation) payload.relation = data.relation;
    if (data.standard) payload.standard = data.standard;
    if (data.batch) payload.batch = data.batch;
    if (data.academicBatch) payload.academic_batch = data.academicBatch;
    if (data.academic_batch) payload.academic_batch = data.academic_batch;
    if (data.session !== undefined) payload.session = data.session;
    if (data.branch) payload.branch = data.branch;
    if (data.dob) payload.date_of_birth = data.dob;
    if (data.date_of_birth) payload.date_of_birth = data.date_of_birth;
    if (data.gender) payload.gender = data.gender;
    if (data.address) payload.address = data.address;
    if (data.rfidCard) payload.rfid_tag = data.rfidCard;
    if (data.rfid_tag) payload.rfid_tag = data.rfid_tag;
    if (data.rollNumber) payload.student_id = data.rollNumber;
    if (data.originalFees !== undefined) payload.original_fees = Number(data.originalFees);
    if (data.original_fees !== undefined) payload.original_fees = Number(data.original_fees);
    if (data.discountAmount !== undefined) payload.discount_amount = Number(data.discountAmount);
    if (data.discount_amount !== undefined) payload.discount_amount = Number(data.discount_amount);
    if (data.discountReason) payload.discount_reason = data.discountReason;
    if (data.discount_reason) payload.discount_reason = data.discount_reason;
    if (data.discountRecommendedBy) payload.discount_recommended_by = data.discountRecommendedBy;
    if (data.discount_recommended_by) payload.discount_recommended_by = data.discount_recommended_by;
    if (data.totalFees !== undefined) payload.total_fees = Number(data.totalFees);
    if (data.total_fees !== undefined) payload.total_fees = Number(data.total_fees);
    if (data.paidFees !== undefined) payload.paid_fees = Number(data.paidFees);
    if (data.paid_fees !== undefined) payload.paid_fees = Number(data.paid_fees);
    if (data.remainingFees !== undefined) payload.remaining_fees = Number(data.remainingFees);
    if (data.profileCompleted !== undefined) payload.profile_completed = Boolean(data.profileCompleted);
    
    const res = await api.put(`/students/${id}`, payload);
    return res.data;
  },

  delete: async (id) => {
    const res = await api.delete(`/students/${id}`);
    return res.data;
  },

  offerDiscount: async (id, data) => {
    const res = await api.post(`/students/${id}/offer-discount`, data);
    return res.data;
  },

  approveDiscount: async (id, payload = {}) => {
    const res = await api.post(`/students/${id}/approve-discount`, payload);
    return res.data;
  },

  rejectDiscount: async (id, reason) => {
    const res = await api.post(`/students/${id}/reject-discount`, { reason });
    return res.data;
  },

  getDiscountApprovals: async (status = '') => {
    const activeBranch = getUserBranch();
    try {
      const res = await api.get('/students/discounts/approvals', { params: { status } });
      let data = res.data || [];
      if (activeBranch && Array.isArray(data)) {
        data = data.filter(item => {
          const b = (item.batch || item.standard || '').toLowerCase();
          const br = (item.branch || '').toLowerCase();
          if (activeBranch === 'Tarabai Park') {
            return b.includes('tarabai') || br.includes('tarabai') || (!b.includes('mangalvar') && !br.includes('mangalvar'));
          }
          if (activeBranch === 'Mangalvar Peth') {
            return b.includes('mangalvar') || b.includes('mangalwar') || br.includes('mangalvar') || br.includes('mangalwar');
          }
          return true;
        });
      }
      return data;
    } catch (e) {
      return [];
    }
  },

  getAdmissionConfirmation: async (tokenOrId) => {
    const res = await api.get(`/students/admission-confirmation/${encodeURIComponent(tokenOrId)}`);
    return res.data;
  },

  acceptAdmissionConfirmation: async (tokenOrId, payload = {}) => {
    const res = await api.post(`/students/admission-confirmation/${encodeURIComponent(tokenOrId)}/accept`, payload);
    return res.data;
  }
};

export default studentService;
