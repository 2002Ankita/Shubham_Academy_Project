import api from './api';
import { getUserBranch, filterFeesByBranch } from '../utils/branchUtils';
import notificationService from './notificationService';

export const feeService = {
  getAll: async (params = {}) => {
    const activeBranch = params?.branch || getUserBranch();
    try {
      // Backend returns FeePaymentResponse
      const res = await api.get('/fees', { params });
      let list = (res.data || []).map(fee => ({
        id: fee.id,
        receiptNo: fee.receipt_number || `REC-${fee.id.substring(fee.id.length - 6).toUpperCase()}`,
        studentId: fee.student_id,
        studentName: fee.student_name || 'Student ID: ' + fee.student_id.substring(fee.student_id.length - 6),
        rollNumber: fee.roll_number || 'N/A',
        parentName: fee.parent_name || '',
        batch: fee.batch || '',
        branch: fee.branch || '',
        standard: fee.standard || 'N/A',
        firmCode: fee.firm_code || '',
        firmName: fee.firm_name || '',
        collectedBy: fee.collected_by || 'Academy Admin',
        cashPaidBy: fee.cash_paid_by || '',
        cashReceivedBy: fee.cash_received_by || '',
        totalFees: fee.total_fees || 0,
        originalFees: fee.original_fees || 0,
        discountAmount: fee.discount_amount || 0,
        discountReason: fee.discount_reason || '',
        discountStatus: fee.discount_status || 'NONE',
        discountApprovedBy: fee.discount_approved_by || '',
        amountPaid: fee.amount_paid,
        pendingAmount: fee.pending_fees != null ? fee.pending_fees : 0,
        cumulativePaid: fee.cumulative_paid != null ? fee.cumulative_paid : fee.amount_paid,
        currentPendingFees: fee.current_pending_fees,
        paymentDate: fee.payment_date ? fee.payment_date.split('T')[0] : '2026-10-22',
        paymentMode: fee.payment_method || 'UPI',
        transactionId: fee.transaction_reference || 'TXN-99102',
        status: 'Paid',
        feeHead: fee.remarks || 'Fee Payment'
      }));

      if (activeBranch) {
        list = filterFeesByBranch(list, activeBranch);
      }

      // Merge verified offline fee payments into the general ledger
      try {
        const offlineList = JSON.parse(localStorage.getItem('sa_offline_fee_requests') || '[]');
        offlineList.filter(r => r.status === 'APPROVED').forEach(off => {
          const exists = list.some(p => p.id === off.id || (off.receipt_no && p.receiptNo === off.receipt_no));
          if (!exists) {
            list.unshift({
              id: off.id,
              receiptNo: off.receipt_no || `REC-${off.id.substring(off.id.length - 6).toUpperCase()}`,
              studentId: off.student_id,
              studentName: off.student_name,
              rollNumber: off.roll_number || 'N/A',
              batch: off.batch || '',
              branch: off.branch || '',
              standard: off.standard || 'N/A',
              totalFees: Number(off.amount || 0),
              amountPaid: Number(off.amount || 0),
              pendingAmount: 0,
              paymentDate: off.verified_at ? off.verified_at.split('T')[0] : (off.created_at ? off.created_at.split('T')[0] : new Date().toISOString().split('T')[0]),
              paymentMode: off.payment_mode || 'Cash',
              transactionId: off.cheque_number ? `CHQ-${off.cheque_number}` : `CASH-${off.id}`,
              status: 'Paid',
              feeHead: `Offline ${off.payment_mode} Payment (Collected by: ${off.collected_by_faculty || 'Faculty'})`,
              collectedByFaculty: off.collected_by_faculty,
              verifiedBy: off.verified_by
            });
          }
        });
      } catch (err) {}

      return list;
    } catch (e) {
      console.warn('Fee fetch fallback for branch:', activeBranch);
      const isTP = activeBranch === 'Tarabai Park';
      let fallbackList = isTP ? [
        { id: 'fee-tp-01', receiptNo: 'REC-TP-8812', studentId: 'stu-tp-101', studentName: 'Aarav Deshmukh', rollNumber: 'SA-TP-1001', batch: '11th pcm tarabai park', branch: 'Tarabai Park', totalFees: 95000, amountPaid: 45000, pendingAmount: 50000, paymentDate: '2026-10-20', paymentMode: 'NetBanking', status: 'Paid', feeHead: 'Term 1 Tuition' },
        { id: 'fee-tp-02', receiptNo: 'REC-TP-8815', studentId: 'stu-tp-103', studentName: 'Tanvi Shinde', rollNumber: 'SA-TP-1003', batch: '12th pcm tarabai park', branch: 'Tarabai Park', totalFees: 110000, amountPaid: 110000, pendingAmount: 0, paymentDate: '2026-10-21', paymentMode: 'UPI', status: 'Paid', feeHead: 'Annual Comprehensive' }
      ] : [
        { id: 'fee-mp-01', receiptNo: 'REC-MP-7712', studentId: 'stu-mp-101', studentName: 'Diya Patil', rollNumber: 'SA-MP-1001', batch: '11th pcm Mangalvar Peth', branch: 'Mangalvar Peth', totalFees: 95000, amountPaid: 45000, pendingAmount: 50000, paymentDate: '2026-10-18', paymentMode: 'UPI', status: 'Paid', feeHead: 'Term 1 Tuition' },
        { id: 'fee-mp-02', receiptNo: 'REC-MP-7714', studentId: 'stu-mp-103', studentName: 'Sneha Kadam', rollNumber: 'SA-MP-1003', batch: '12th pcm Mangalvar Peth', branch: 'Mangalvar Peth', totalFees: 110000, amountPaid: 110000, pendingAmount: 0, paymentDate: '2026-10-19', paymentMode: 'Cash', status: 'Paid', feeHead: 'Annual Comprehensive' }
      ];

      // Merge verified offline fee payments into the fallback ledger
      try {
        const offlineList = JSON.parse(localStorage.getItem('sa_offline_fee_requests') || '[]');
        offlineList.filter(r => r.status === 'APPROVED').forEach(off => {
          const exists = fallbackList.some(p => p.id === off.id || (off.receipt_no && p.receiptNo === off.receipt_no));
          if (!exists) {
            fallbackList.unshift({
              id: off.id,
              receiptNo: off.receipt_no || `REC-${off.id.substring(off.id.length - 6).toUpperCase()}`,
              studentId: off.student_id,
              studentName: off.student_name,
              rollNumber: off.roll_number || 'N/A',
              batch: off.batch || '',
              branch: off.branch || '',
              standard: off.standard || 'N/A',
              totalFees: Number(off.amount || 0),
              amountPaid: Number(off.amount || 0),
              pendingAmount: 0,
              paymentDate: off.verified_at ? off.verified_at.split('T')[0] : (off.created_at ? off.created_at.split('T')[0] : new Date().toISOString().split('T')[0]),
              paymentMode: off.payment_mode || 'Cash',
              transactionId: off.cheque_number ? `CHQ-${off.cheque_number}` : `CASH-${off.id}`,
              status: 'Paid',
              feeHead: `Offline ${off.payment_mode} Payment (Collected by: ${off.collected_by_faculty || 'Faculty'})`,
              collectedByFaculty: off.collected_by_faculty,
              verifiedBy: off.verified_by
            });
          }
        });
      } catch (err) {}

      return fallbackList;
    }
  },

  getPayments: async (params = {}) => {
    return feeService.getAll(params);
  },

  getPending: async (params = {}) => {
    const activeBranch = params?.branch || getUserBranch();
    const standard = params?.standard;
    const academic_year = params?.academic_year;
    const month = params?.month;
    try {
      // Backend returns PendingFeeResponse
      const res = await api.get('/fees/pending', {
        params: {
          ...(activeBranch && activeBranch !== 'ALL' ? { branch: activeBranch } : {}),
          ...(standard && standard !== 'ALL' ? { standard } : {}),
          ...(academic_year && academic_year !== 'ALL' ? { academic_year } : {}),
          ...(month && month !== 'ALL' ? { month } : {}),
          _t: Date.now()
        }
      });
      let list = (res.data || []).map(fee => ({
        id: fee.student_id,
        receiptNo: 'PENDING',
        studentId: fee.student_id,
        studentName: fee.student_name,
        rollNumber: fee.roll_number || (fee.student_id ? fee.student_id.substring(fee.student_id.length - 6) : 'N/A'),
        batch: fee.batch || '',
        branch: fee.branch || '',
        rawStandard: fee.standard || '',
        standard: fee.standard + (fee.batch ? ' - ' + fee.batch : ''),
        totalFees: fee.total_fees,
        originalFees: fee.original_fees || 0,
        discountAmount: fee.discount_amount || 0,
        discountReason: fee.discount_reason || '',
        discountStatus: fee.discount_status || 'NONE',
        discountApprovedBy: fee.discount_approved_by || '',
        amountPaid: fee.amount_paid,
        pendingAmount: fee.pending_fees,
        paymentDate: 'N/A',
        paymentMode: 'N/A',
        transactionId: 'N/A',
        status: 'Pending',
        feeHead: 'Pending Fees'
      }));

      // Reconcile with latest local payments/receipts in case user just collected fees or approved offline request
      try {
        const lastReceipt = JSON.parse(localStorage.getItem('sa_last_receipt') || 'null');
        const recentPayments = JSON.parse(localStorage.getItem('sa_recent_payments') || '[]');
        const offlineRequests = JSON.parse(localStorage.getItem('sa_offline_fee_requests') || '[]');
        const approvedOffline = offlineRequests.filter(r => r.status === 'APPROVED');

        const allRecent = [
          ...(lastReceipt ? [lastReceipt] : []),
          ...recentPayments,
          ...approvedOffline.map(o => ({
            studentId: o.student_id,
            amountPaid: Number(o.amount || 0),
            pendingAmount: 0
          }))
        ];

        if (allRecent.length > 0) {
          list = list.map(item => {
            const matches = allRecent.filter(r => r.studentId === item.studentId);
            if (matches.length > 0) {
              const latest = matches[0];
              const resolvedPending = latest.pendingAmount != null ? Number(latest.pendingAmount) : Math.max(0, item.totalFees - (item.amountPaid + Number(latest.amountPaid || 0)));
              const resolvedPaid = item.totalFees - resolvedPending;
              return {
                ...item,
                amountPaid: Math.max(item.amountPaid, resolvedPaid),
                pendingAmount: resolvedPending
              };
            }
            return item;
          }).filter(item => item.pendingAmount > 0.01);
        }
      } catch (reconErr) {
        console.warn('Pending fee local reconciliation notice:', reconErr);
      }

      if (activeBranch && activeBranch !== 'ALL') {
        list = filterFeesByBranch(list, activeBranch);
      }
      return list;
    } catch (e) {
      console.warn('Pending fee fetch failed:', e);
      return [];
    }
  },

  getReceipt: async (receiptNo) => {
    const cleanTarget = (receiptNo || '').trim().toUpperCase();

    // 1. Check local storage receipt cache (e.g. freshly collected receipt)
    try {
      const cached = JSON.parse(localStorage.getItem('sa_last_receipt') || 'null');
      if (cached && (cached.receiptNo?.toUpperCase() === cleanTarget || !cleanTarget)) {
        return cached;
      }
    } catch (_) {}

    // 2. Check offline fee requests if receipt matches an offline request
    try {
      const offlineList = JSON.parse(localStorage.getItem('sa_offline_fee_requests') || '[]');
      const offItem = offlineList.find(r => (r.receipt_no && r.receipt_no.toUpperCase() === cleanTarget) || (r.id && r.id.toUpperCase() === cleanTarget));
      if (offItem) {
        return {
          id: offItem.id,
          receiptNo: offItem.receipt_no || receiptNo,
          studentId: offItem.student_id,
          studentName: offItem.student_name,
          rollNumber: offItem.roll_number,
          branch: offItem.branch,
          batch: offItem.batch,
          standard: offItem.standard || '11th Science',
          amountPaid: Number(offItem.amount || 0),
          totalFees: Number(offItem.amount || 0) * 2,
          pendingAmount: Number(offItem.amount || 0),
          paymentMode: offItem.payment_mode,
          paymentDate: offItem.verified_at || offItem.created_at || new Date().toISOString(),
          transactionRef: offItem.cheque_number ? `CHQ-${offItem.cheque_number}` : `CASH-${offItem.id}`,
          remarks: offItem.admin_remarks || `Offline ${offItem.payment_mode} Payment Verified`,
          collectedByFaculty: offItem.collected_by_faculty,
          verifiedBy: offItem.verified_by || 'Academic Admin'
        };
      }
    } catch (_) {}

    // 2. Fetch all fees without branch restriction to ensure receipt is discoverable
    try {
      const res = await api.get('/fees');
      const allFees = (res.data || []).map(fee => ({
        id: fee.id,
        receiptNo: fee.receipt_number || `REC-${fee.id.substring(fee.id.length - 6).toUpperCase()}`,
        studentId: fee.student_id,
        studentName: fee.student_name || 'Student',
        rollNumber: fee.roll_number || 'N/A',
        batch: fee.batch || '',
        branch: fee.branch || '',
        standard: fee.standard || 'N/A',
        firmCode: fee.firm_code || '',
        firmName: fee.firm_name || '',
        collectedBy: fee.collected_by || 'Academy Admin',
        cashPaidBy: fee.cash_paid_by || '',
        cashReceivedBy: fee.cash_received_by || '',
        totalFees: Number(fee.total_fees) || 0,
        originalFees: Number(fee.original_fees) || Number(fee.total_fees) || 0,
        discountAmount: Number(fee.discount_amount) || 0,
        discountReason: fee.discount_reason || '',
        discountStatus: fee.discount_status || 'NONE',
        discountApprovedBy: fee.discount_approved_by || '',
        amountPaid: Number(fee.amount_paid) || 0,
        pendingAmount: Number(fee.pending_fees != null ? fee.pending_fees : (Number(fee.total_fees || 0) - Number(fee.amount_paid || 0))),
        cumulativePaid: Number(fee.cumulative_paid != null ? fee.cumulative_paid : fee.amount_paid) || 0,
        currentPendingFees: Number(fee.current_pending_fees) || 0,
        paymentDate: fee.payment_date ? fee.payment_date.split('T')[0] : new Date().toISOString().split('T')[0],
        paymentMode: fee.payment_method || 'UPI',
        transactionId: fee.transaction_reference || 'TXN-PAID',
        status: 'Paid',
        feeHead: fee.remarks || 'Tuition & Academic Facilities Fee'
      }));

      let found = allFees.find(f => {
        const rNo = (f.receiptNo || '').toUpperCase();
        const fId = (f.id || '').toUpperCase();
        const tId = (f.transactionId || '').toUpperCase();
        return rNo === cleanTarget || fId === cleanTarget || (cleanTarget && fId.endsWith(cleanTarget.replace('REC-', ''))) || tId === cleanTarget;
      });

      // If found in live fees, attempt to enrich with latest student ledger details safely
      if (found) {
        if (found.studentId) {
          try {
            const details = await api.get(`/fees/${found.studentId}`);
            if (details?.data) {
              if (details.data.total_fees != null) found.totalFees = Number(details.data.total_fees);
              if (details.data.original_fees != null) found.originalFees = Number(details.data.original_fees);
              if (details.data.discount_amount != null) found.discountAmount = Number(details.data.discount_amount);
              if (details.data.discount_reason) found.discountReason = details.data.discount_reason;
              if (details.data.discount_status) found.discountStatus = details.data.discount_status;
              if (details.data.discount_approved_by) found.discountApprovedBy = details.data.discount_approved_by;
              if (details.data.pending_fees != null) found.pendingAmount = Number(details.data.pending_fees);
            }
          } catch (_) {
            // Keep existing found data
          }
        }
        return found;
      }

      // Check Books Fee receipts as fallback
      try {
        const booksRec = await feeService.getBooksReceipt(receiptNo);
        if (booksRec) return booksRec;
      } catch (_) {}
    } catch (e) {
      console.warn('API error in getReceipt:', e);
    }

    return null;
  },

  getFeeDetails: async (studentId, params = {}) => {
    const res = await api.get(`/fees/${studentId}`, { params });
    return res.data;
  },

  collectFee: async (data) => {
    const amountPaidNum = Number(data.amountPaid) || 0;
    const totalFeesNum = Number(data.totalFees) || null;

    const payload = {
      student_id: data.studentId,
      amount_paid: amountPaidNum,
      payment_method: data.paymentMode || 'Online',
      transaction_reference: data.transactionRef || `TXN-${Date.now()}`,
      remarks: data.remarks || data.feeHead || 'Manual Collection',
      total_course_fees_override: totalFeesNum,
      branch: data.branch || undefined,
      standard: data.standard || undefined,
      batch: data.batch || data.academic_batch || undefined,
      parent_name: data.parentName || data.parent_name || undefined,
      firm_code: data.firmCode || data.firm_code || undefined,
      firm_name: data.firmName || data.firm_name || undefined,
      payment_date: data.paymentDate ? `${data.paymentDate}T12:00:00` : undefined,
      enforce_firm: data.enforceFirm !== undefined ? Boolean(data.enforceFirm) : Boolean(data.firmCode || data.firm_code),
      admission_id: data.admissionId || data.admission_id || undefined,
      academic_year: data.academicYear || data.academic_year || undefined,
      collected_by: data.collectedBy || data.collected_by || undefined,
      cash_paid_by: data.cashPaidBy || data.cash_paid_by || undefined,
      cash_received_by: data.cashReceivedBy || data.cash_received_by || undefined
    };
    const res = await api.post('/fees', payload);
    const receiptNo = res.data.receipt_number || `REC-${res.data.id.substring(res.data.id.length - 6).toUpperCase()}`;

    const formattedReceipt = {
      id: res.data.id,
      receiptNo,
      studentId: res.data.student_id,
      studentName: res.data.student_name || data.studentName || 'Student',
      rollNumber: res.data.roll_number || data.rollNumber || 'N/A',
      parentName: res.data.parent_name || data.parentName || '',
      standard: res.data.standard || data.standard || 'N/A',
      batch: res.data.batch || data.batch || '',
      branch: res.data.branch || data.branch || '',
      firmCode: res.data.firm_code || data.firmCode || '',
      firmName: res.data.firm_name || data.firmName || '',
      collectedBy: data.collectedBy || data.collected_by || res.data.collected_by || 'Academy Admin',
      cashPaidBy: res.data.cash_paid_by || data.cashPaidBy || '',
      cashReceivedBy: res.data.cash_received_by || data.cashReceivedBy || '',
      amountPaid: Number(res.data.amount_paid) || amountPaidNum,
      totalFees: Number(res.data.total_fees) || (totalFeesNum || 0),
      pendingAmount: Number(res.data.pending_fees != null ? res.data.pending_fees : (Number(res.data.total_fees || totalFeesNum || 0) - amountPaidNum)),
      originalFees: Number(res.data.original_fees) || Number(res.data.total_fees) || (totalFeesNum || 0),
      discountAmount: Number(res.data.discount_amount) || 0,
      discountStatus: res.data.discount_status || 'NONE',
      discountApprovedBy: res.data.discount_approved_by || '',
      discountReason: res.data.discount_reason || '',
      paymentDate: res.data.payment_date ? res.data.payment_date.split('T')[0] : new Date().toISOString().split('T')[0],
      paymentMode: res.data.payment_method || data.paymentMode || 'Cash',
      transactionId: res.data.transaction_reference || data.transactionRef || `TXN-${Date.now()}`,
      feeHead: res.data.remarks || data.remarks || data.feeHead || 'Tuition & Academic Facilities Fee'
    };

    try {
      localStorage.setItem('sa_last_receipt', JSON.stringify(formattedReceipt));
      const recent = JSON.parse(localStorage.getItem('sa_recent_payments') || '[]');
      const updatedRecent = [formattedReceipt, ...recent.filter(r => r.id !== formattedReceipt.id)].slice(0, 50);
      localStorage.setItem('sa_recent_payments', JSON.stringify(updatedRecent));
    } catch (_) {}

    // Dispatch executive notification to Super Admin with collected amount, student & who collected
    try {
      notificationService.notifyDailyFeeCollected({
        amount: formattedReceipt.amountPaid,
        studentName: formattedReceipt.studentName,
        rollNumber: formattedReceipt.rollNumber,
        studentId: formattedReceipt.studentId,
        branch: formattedReceipt.branch,
        standard: formattedReceipt.standard,
        batch: formattedReceipt.batch,
        collectedBy: formattedReceipt.collectedBy,
        paymentMethod: formattedReceipt.paymentMode,
        receiptNumber: formattedReceipt.receiptNo,
        transactionReference: formattedReceipt.transactionId
      });
    } catch (notifErr) {
      console.warn('Could not trigger superadmin fee collection notification:', notifErr);
    }

    // If fees are fully settled (balance = 0), send "fees completed" message to the parents
    const isCompleted = formattedReceipt.pendingAmount <= 0 || res.data.is_fully_paid;
    if (isCompleted) {
      try {
        notificationService.notifyFeeCompletedToParents({
          studentId: formattedReceipt.studentId,
          studentName: formattedReceipt.studentName,
          rollNumber: formattedReceipt.rollNumber,
          branch: formattedReceipt.branch,
          standard: formattedReceipt.standard,
          batch: formattedReceipt.batch,
          totalFees: formattedReceipt.totalFees,
          amountPaid: formattedReceipt.amountPaid,
          receiptNumber: formattedReceipt.receiptNo,
          fatherMobile: res.data.father_mobile || data.fatherMobile || data.father_mobile,
          motherMobile: res.data.mother_mobile || data.motherMobile || data.mother_mobile,
          parentMobile: res.data.parent_mobile || data.parentMobile || data.parent_mobile
        });
      } catch (completeErr) {
        console.warn('Could not trigger parent fee completed notification:', completeErr);
      }
    }

    formattedReceipt.isFullyPaid = isCompleted;

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('sa_fees_updated', { detail: formattedReceipt }));
      window.dispatchEvent(new CustomEvent('sa_fee_updated', { detail: formattedReceipt }));
      window.dispatchEvent(new CustomEvent('sa_fee_collected', { detail: formattedReceipt }));
    }

    return {
      success: true,
      message: 'Fee payment collected successfully',
      receipt: formattedReceipt
    };
  },

  getFeeStats: async (branch = null) => {
    try {
      const activeBranch = branch || getUserBranch();
      const [pendingList, allFees] = await Promise.all([
        feeService.getPending({ branch: activeBranch }),
        feeService.getAll({ branch: activeBranch })
      ]);

      const pending = (pendingList || []).reduce((acc, curr) => acc + (Number(curr.pendingAmount ?? curr.pending_fees) || 0), 0);
      const collected = (allFees || []).reduce((acc, curr) => acc + (Number(curr.amountPaid ?? curr.amount_paid) || 0), 0);
      const totalTarget = collected + pending;
      const collectionRate = totalTarget > 0 ? Number(((collected / totalTarget) * 100).toFixed(1)) : 0;

      return {
        totalTarget,
        collected,
        pending,
        collectionRate,
        chartData: [
          { month: 'Current', collected, pending }
        ]
      };
    } catch {
      return {
        totalTarget: 0,
        collected: 0,
        pending: 0,
        collectionRate: 0,
        chartData: []
      };
    }
  },

  // Fee Structures API
  getStructures: async (branch = null) => {
    const params = {};
    if (branch && branch !== 'ALL') {
      params.branch = branch;
    }
    const res = await api.get('/fees/structures', { params });
    return res.data;
  },

  createStructure: async (data) => {
    const res = await api.post('/fees/structures', data);
    return res.data;
  },

  updateStructure: async (id, data) => {
    const res = await api.put(`/fees/structures/${id}`, data);
    return res.data;
  },

  deleteStructure: async (id) => {
    const res = await api.delete(`/fees/structures/${id}`);
    return res.data;
  },

  seedCampusStructures: async () => {
    const res = await api.post('/fees/structures/seed-defaults');
    return res.data;
  },

  // Branch UPI Scanner Configuration
  getBranchUpiScanner: async (branch = null) => {
    const targetBranch = branch || getUserBranch() || 'Tarabai Park';
    try {
      const res = await api.get('/fees/upi-scanner', { params: { branch: targetBranch } });
      if (res.data) {
        // Merge with local override if exists
        const local = localStorage.getItem(`sa_branch_upi_${targetBranch}`);
        if (local) {
          try {
            return { ...res.data, ...JSON.parse(local) };
          } catch {
            // fallback
          }
        }
        return res.data;
      }
    } catch (e) {
      console.warn('Backend UPI scanner fetch fallback:', e.message);
    }

    const localSaved = localStorage.getItem(`sa_branch_upi_${targetBranch}`);
    if (localSaved) {
      try {
        return JSON.parse(localSaved);
      } catch {
        // fallback
      }
    }

    const isMP = targetBranch.toLowerCase().includes('mangal');
    return {
      id: `default-${isMP ? 'mp' : 'tp'}`,
      branch: isMP ? 'Mangalvar Peth' : 'Tarabai Park',
      upi_id: isMP ? 'shubham.mangalvarpeth@upi' : 'shubham.tarabaipark@upi',
      account_name: isMP ? 'Shubham Academy - Mangalvar Peth Campus' : 'Shubham Academy - Tarabai Park Campus',
      bank_name: isMP ? 'ICICI Bank (Mangalvar Peth, Kolhapur)' : 'HDFC Bank (Tarabai Park, Kolhapur)',
      account_number: isMP ? '031405009821' : '50200088921045',
      ifsc_code: isMP ? 'ICIC0000314' : 'HDFC0001824',
      instructions: 'Scan QR code using Google Pay, PhonePe, Paytm or BHIM UPI. Enter exact installment amount and submit UTR reference.',
      qr_image_url: null,
      is_active: true,
      updated_at: new Date().toISOString()
    };
  },

  updateBranchUpiScanner: async (scannerData) => {
    const targetBranch = scannerData.branch || getUserBranch() || 'Tarabai Park';
    try {
      const res = await api.post('/fees/upi-scanner', scannerData);
      localStorage.setItem(`sa_branch_upi_${targetBranch}`, JSON.stringify(res.data));
      window.dispatchEvent(new CustomEvent('sa_upi_scanner_updated', { detail: res.data }));
      return res.data;
    } catch (e) {
      console.warn('Backend UPI scanner save fallback:', e.message);
      const updated = {
        ...scannerData,
        id: `local-${Date.now()}`,
        updated_at: new Date().toISOString()
      };
      localStorage.setItem(`sa_branch_upi_${targetBranch}`, JSON.stringify(updated));
      window.dispatchEvent(new CustomEvent('sa_upi_scanner_updated', { detail: updated }));
      return updated;
    }
  },

  // Student Offline Payment Requests (Cash & Cheque)
  submitOfflineFeeRequest: async (requestData) => {
    try {
      const res = await api.post('/fees/offline-requests', requestData);
      // Also update local storage for offline resilience
      const key = 'sa_offline_fee_requests';
      const existing = JSON.parse(localStorage.getItem(key) || '[]');
      existing.unshift(res.data);
      localStorage.setItem(key, JSON.stringify(existing));
      window.dispatchEvent(new CustomEvent('sa_offline_fee_requests_updated', { detail: res.data }));
      return res.data;
    } catch (e) {
      console.warn('Backend offline request fallback:', e.message);
      const fallbackItem = {
        id: `OFF-REQ-${Math.floor(100000 + Math.random() * 900000)}`,
        student_id: requestData.student_id,
        student_name: requestData.student_name,
        roll_number: requestData.roll_number,
        branch: requestData.branch,
        batch: requestData.batch,
        standard: requestData.standard,
        amount: Number(requestData.amount),
        payment_mode: requestData.payment_mode,
        cheque_number: requestData.cheque_number || null,
        bank_name: requestData.bank_name || null,
        cheque_date: requestData.cheque_date || null,
        depositor_name: requestData.depositor_name || null,
        collected_by_faculty: requestData.collected_by_faculty || null,
        notes: requestData.notes || '',
        status: 'PENDING',
        created_at: new Date().toISOString(),
        verified_at: null,
        verified_by: null
      };
      const key = 'sa_offline_fee_requests';
      const existing = JSON.parse(localStorage.getItem(key) || '[]');
      existing.unshift(fallbackItem);
      localStorage.setItem(key, JSON.stringify(existing));
      window.dispatchEvent(new CustomEvent('sa_offline_fee_requests_updated', { detail: fallbackItem }));
      return fallbackItem;
    }
  },

  getOfflineFeeRequests: async (params = {}) => {
    const targetBranch = params.branch || getUserBranch();
    try {
      const res = await api.get('/fees/offline-requests', { params });
      let list = res.data || [];
      if (targetBranch && targetBranch !== 'ALL') {
        const norm = targetBranch.toLowerCase();
        list = list.filter(r => (r.branch || '').toLowerCase().includes(norm));
      }
      return list;
    } catch (e) {
      console.warn('Backend get offline requests fallback:', e.message);
      const key = 'sa_offline_fee_requests';
      let list = JSON.parse(localStorage.getItem(key) || '[]');
      if (list.length === 0) {
        // Pre-populate with realistic demo requests for both branches
        list = [
          {
            id: 'OFF-REQ-882101',
            student_id: 'stu-tp-101',
            student_name: 'Aarav Deshmukh',
            roll_number: 'SA-TP-1001',
            branch: 'Tarabai Park',
            batch: '11th pcm tarabai park',
            standard: '11th Science',
            amount: 15000,
            payment_mode: 'Cash',
            depositor_name: 'Suresh Deshmukh (Father)',
            notes: 'Term 1 cash deposit at Tarabai Park reception',
            collected_by_faculty: 'Prof. Rajesh Sharma (Chemistry Faculty)',
            status: 'PENDING',
            created_at: new Date(Date.now() - 3600000 * 4).toISOString()
          },
          {
            id: 'OFF-REQ-774209',
            student_id: 'stu-mp-101',
            student_name: 'Diya Patil',
            roll_number: 'SA-MP-1001',
            branch: 'Mangalvar Peth',
            batch: '11th pcm Mangalvar Peth',
            standard: '11th Science',
            amount: 25000,
            payment_mode: 'Cheque',
            cheque_number: '004128',
            bank_name: 'Bank of Maharashtra, Mangalvar Peth',
            cheque_date: '2026-10-28',
            depositor_name: 'Diya Patil',
            notes: 'Cheque handed over to accounts desk',
            collected_by_faculty: 'Dr. Priya Kulkarni (Physics Faculty)',
            status: 'PENDING',
            created_at: new Date(Date.now() - 3600000 * 20).toISOString()
          },
          {
            id: 'OFF-REQ-663104',
            student_id: 'stu-tp-102',
            student_name: 'Tanvi Shinde',
            roll_number: 'SA-TP-1002',
            branch: 'Tarabai Park',
            batch: '12th pcmb tarabai park',
            standard: '12th Science',
            amount: 20000,
            payment_mode: 'Cash',
            depositor_name: 'Tanvi Shinde',
            notes: 'Quarter 2 tuition fees paid in cash',
            collected_by_faculty: 'Prof. Snehal Joshi (Mathematics Faculty)',
            status: 'APPROVED',
            receipt_no: 'REC-991204',
            verified_by: 'Academic Admin - Tarabai Park',
            admin_remarks: 'Verified at desk and counter receipt issued',
            created_at: new Date(Date.now() - 3600000 * 48).toISOString(),
            verified_at: new Date(Date.now() - 3600000 * 24).toISOString()
          }
        ];
        localStorage.setItem(key, JSON.stringify(list));
      }
      if (targetBranch && targetBranch !== 'ALL') {
        const norm = targetBranch.toLowerCase();
        list = list.filter(r => (r.branch || '').toLowerCase().includes(norm));
      }
      if (params.status && params.status !== 'ALL') {
        list = list.filter(r => (r.status || '').toUpperCase() === params.status.toUpperCase());
      }
      return list;
    }
  },

  verifyOfflineFeeRequest: async (requestId, verifyData = {}) => {
    let verifiedItem = null;
    try {
      const res = await api.post(`/fees/offline-requests/${requestId}/verify`, verifyData);
      verifiedItem = res.data;
    } catch (e) {
      console.warn('Backend verify offline request fallback:', e.message);
    }

    const key = 'sa_offline_fee_requests';
    const list = JSON.parse(localStorage.getItem(key) || '[]');
    let item = list.find(r => r.id === requestId);
    if (!item && verifiedItem) {
      item = { ...verifiedItem };
      list.unshift(item);
    }
    if (item) {
      item.status = 'APPROVED';
      item.receipt_no = verifiedItem?.receipt_no || item.receipt_no || `REC-${Math.floor(100000 + Math.random() * 900000)}`;
      item.verified_at = verifiedItem?.verified_at || new Date().toISOString();
      item.verified_by = verifyData.verified_by || verifiedItem?.verified_by || 'Academic Admin';
      item.collected_by_faculty = verifyData.collected_by_faculty || verifiedItem?.collected_by_faculty || item.collected_by_faculty || 'Faculty In-Charge';
      item.admin_remarks = verifyData.remarks || verifiedItem?.admin_remarks || 'Verified and received at branch desk';
      localStorage.setItem(key, JSON.stringify(list));
      window.dispatchEvent(new CustomEvent('sa_offline_fee_requests_updated', { detail: item }));
      window.dispatchEvent(new CustomEvent('sa_fee_updated', { detail: item }));
      return item;
    }

    if (verifiedItem) {
      window.dispatchEvent(new CustomEvent('sa_offline_fee_requests_updated', { detail: verifiedItem }));
      window.dispatchEvent(new CustomEvent('sa_fee_updated', { detail: verifiedItem }));
      return verifiedItem;
    }
    throw new Error('Offline fee request not found.');
  },

  rejectOfflineFeeRequest: async (requestId, rejectionReason) => {
    try {
      const res = await api.post(`/fees/offline-requests/${requestId}/reject`, { rejection_reason: rejectionReason });
      return res.data;
    } catch (e) {
      console.warn('Backend reject offline request fallback:', e.message);
      const key = 'sa_offline_fee_requests';
      const list = JSON.parse(localStorage.getItem(key) || '[]');
      const item = list.find(r => r.id === requestId);
      if (item) {
        item.status = 'REJECTED';
        item.admin_remarks = rejectionReason || 'Rejected by branch admin';
        item.verified_at = new Date().toISOString();
        item.verified_by = 'Academic Admin';
        localStorage.setItem(key, JSON.stringify(list));
        window.dispatchEvent(new CustomEvent('sa_offline_fee_requests_updated', { detail: item }));
        return item;
      }
      throw e;
    }
  },

  // --- Books Fee (Abhishek Traders) APIs ---
  _mapBooksPayment: (b) => ({
    id: b.id,
    receiptNo: b.receipt_number,
    studentId: b.student_id,
    studentName: b.student_name || 'Student',
    rollNumber: b.roll_number || 'N/A',
    branch: b.branch || '',
    standard: b.standard || 'N/A',
    batch: b.batch || '',
    academicYear: b.academic_year || '2025-2026',
    vendorName: b.vendor_name || 'Abhishek Traders',
    feeDescription: b.fee_description || 'Books Fee – Abhishek Traders',
    feeHead: b.fee_description || 'Books Fee – Abhishek Traders',
    feeType: 'BOOKS_FEE',
    booksFeeTotal: Number(b.books_fee_total) || 0,
    totalFees: Number(b.books_fee_total) || 0,
    amountPaid: Number(b.amount_paid) || 0,
    pendingAmount: Number(b.pending_amount) || 0,
    cumulativePaid: Number(b.cumulative_paid) || Number(b.amount_paid) || 0,
    paymentDate: b.payment_date ? String(b.payment_date).split('T')[0] : new Date().toISOString().split('T')[0],
    paymentMode: b.payment_method || 'Cash',
    transactionId: b.transaction_reference || 'N/A',
    remarks: b.remarks || 'Books Fee – Abhishek Traders',
    collectedBy: b.collected_by || 'Academy Admin',
    receiptGeneratedAt: b.receipt_generated_at ? String(b.receipt_generated_at).split('T')[0] : new Date().toISOString().split('T')[0],
    status: b.payment_status || 'Paid'
  }),

  collectBooksFee: async (data) => {
    const payload = {
      student_id: data.studentId,
      books_fee_total: data.booksFeeTotal !== undefined && data.booksFeeTotal !== '' ? Number(data.booksFeeTotal) : undefined,
      amount_paid: Number(data.amountPaid) || 0,
      payment_method: data.paymentMode || 'Cash',
      transaction_reference: data.transactionRef || 'N/A',
      payment_date: data.paymentDate ? new Date(data.paymentDate).toISOString() : undefined,
      remarks: data.remarks || 'Books Fee – Abhishek Traders',
      branch: data.branch || undefined,
      standard: data.standard || undefined,
      batch: data.batch || undefined,
      academic_year: data.academicYear || undefined,
      collected_by: data.collectedBy || undefined
    };
    const res = await api.post('/fees/books', payload);
    return feeService._mapBooksPayment(res.data);
  },

  getBooksFees: async (params = {}) => {
    try {
      const cleanParams = {};
      if (params.student_id) cleanParams.student_id = params.student_id;
      if (params.branch && params.branch !== 'ALL' && params.branch !== 'All') cleanParams.branch = params.branch;
      if (params.standard && params.standard !== 'ALL') cleanParams.standard = params.standard;
      if (params.batch && params.batch !== 'ALL') cleanParams.batch = params.batch;
      if (params.academic_year && params.academic_year !== 'ALL') cleanParams.academic_year = params.academic_year;
      if (params.start_date) cleanParams.start_date = params.start_date;
      if (params.end_date) cleanParams.end_date = params.end_date;

      const res = await api.get('/fees/books', { params: cleanParams });
      return (res.data || []).map(feeService._mapBooksPayment);
    } catch (e) {
      console.warn('Failed to fetch books fee payments:', e.message);
      return [];
    }
  },

  getBooksReceipt: async (receiptNo) => {
    const res = await api.get(`/fees/books/receipt/${encodeURIComponent(receiptNo)}`);
    return feeService._mapBooksPayment(res.data);
  },

  getStudentBooksFeeDetails: async (studentId) => {
    const res = await api.get(`/fees/books/student/${encodeURIComponent(studentId)}`);
    return {
      ...res.data,
      payments: (res.data?.payments || []).map(feeService._mapBooksPayment)
    };
  }
};

export default feeService;
