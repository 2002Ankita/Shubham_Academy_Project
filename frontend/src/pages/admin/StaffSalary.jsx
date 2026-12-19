import React, { useState, useEffect, useMemo } from 'react';
import Table from '../../components/common/Table';
import Button from '../../components/common/Button';
import Modal from '../../components/common/Modal';
import Input from '../../components/common/Input';
import staffService from '../../services/staffService';
import notificationService from '../../services/notificationService';
import { FIRMS, getFirmByCode, getFirmsForBranch } from '../../config/firmConfig';
import { useAuth } from '../../hooks/useAuth';
import { getUserBranch, isSuperAdminUser } from '../../utils/branchUtils';
import {
  Users,
  Plus,
  Search,
  IndianRupee,
  Wallet,
  CreditCard,
  Building2,
  UserPlus,
  Trash2
} from 'lucide-react';
import { toast } from 'react-toastify';

export default function StaffSalary() {
  const { user } = useAuth();
  const isSuper = isSuperAdminUser(user);
  const userBranch = getUserBranch(user) || 'Tarabai Park';
  const availableFirms = useMemo(
    () => getFirmsForBranch(isSuper ? 'ALL' : userBranch),
    [isSuper, userBranch]
  );

  const [staffList, setStaffList] = useState([]);
  const [salaries, setSalaries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('ledger'); // 'ledger' | 'directory'

  const [firmFilter, setFirmFilter] = useState('ALL');
  const [modeFilter, setModeFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // Add Staff Modal
  const [staffModalOpen, setStaffModalOpen] = useState(false);
  const [savingStaff, setSavingStaff] = useState(false);
  const [staffForm, setStaffForm] = useState({
    staff_name: '',
    employee_id: '',
    designation: 'Office Staff',
    branch: isSuper ? 'Tarabai Park' : userBranch,
    default_firm_code: '',
    mobile_number: '',
    monthly_salary: '15000'
  });

  // Record Staff Salary Modal
  const [payModalOpen, setPayModalOpen] = useState(false);
  const [savingPay, setSavingPay] = useState(false);
  const [payForm, setPayForm] = useState({
    staff_id: '',
    staff_name: '',
    employee_id: '',
    designation: 'Office Staff',
    branch: isSuper ? 'Tarabai Park' : userBranch,
    firm_code: '',
    salary_month: new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric' }),
    salary_amount: '',
    payment_date: new Date().toISOString().split('T')[0],
    payment_mode: 'Cash',
    transaction_ref: '',
    remarks: ''
  });

  const loadData = async () => {
    setLoading(true);
    try {
      const [sList, pList] = await Promise.all([
        staffService.getStaffList().catch(() => []),
        staffService.getSalaries().catch(() => [])
      ]);
      setStaffList(sList);
      setSalaries(pList);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const filteredSalaries = useMemo(() => {
    return (salaries || []).filter((r) => {
      if (firmFilter !== 'ALL' && r.firm_code !== firmFilter) return false;
      if (modeFilter !== 'ALL' && String(r.payment_mode || '').toLowerCase() !== modeFilter.toLowerCase()) return false;
      if (searchQuery) {
        const q = searchQuery.toLowerCase();
        const hit =
          (r.staff_name || '').toLowerCase().includes(q) ||
          (r.employee_id || '').toLowerCase().includes(q) ||
          (r.designation || '').toLowerCase().includes(q) ||
          (r.firm_name || '').toLowerCase().includes(q) ||
          (r.salary_month || '').toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [salaries, firmFilter, modeFilter, searchQuery]);

  const stats = useMemo(() => {
    let totalPaid = 0;
    let cashTotal = 0;
    let onlineTotal = 0;
    filteredSalaries.forEach((r) => {
      const amt = Number(r.salary_amount || 0);
      totalPaid += amt;
      if (String(r.payment_mode || '').toLowerCase() === 'cash') cashTotal += amt;
      else onlineTotal += amt;
    });
    return {
      staffCount: staffList.length,
      totalPaid,
      cashTotal,
      onlineTotal
    };
  }, [filteredSalaries, staffList]);

  const handleStaffSelectForPay = (staffId) => {
    const member = staffList.find((m) => m.id === staffId);
    if (!member) {
      setPayForm((prev) => ({ ...prev, staff_id: '' }));
      return;
    }
    setPayForm((prev) => ({
      ...prev,
      staff_id: member.id,
      staff_name: member.staff_name,
      employee_id: member.employee_id,
      designation: member.designation,
      branch: member.branch,
      salary_amount: String(member.monthly_salary || prev.salary_amount || '')
    }));
  };

  const handleCreateStaff = async (e) => {
    e.preventDefault();
    if (!staffForm.staff_name.trim()) {
      toast.error('Staff name is required.');
      return;
    }
    setSavingStaff(true);
    try {
      await staffService.createStaff({
        ...staffForm,
        monthly_salary: Number(staffForm.monthly_salary || 0)
      });
      toast.success(`Non-teaching staff "${staffForm.staff_name}" added!`);
      setStaffModalOpen(false);
      setStaffForm({
        staff_name: '',
        employee_id: '',
        designation: 'Office Staff',
        branch: isSuper ? 'Tarabai Park' : userBranch,
        default_firm_code: '',
        mobile_number: '',
        monthly_salary: '15000'
      });
      loadData();
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Failed to add staff member.');
    } finally {
      setSavingStaff(false);
    }
  };

  const handleRecordSalary = async (e) => {
    e.preventDefault();
    if (!payForm.firm_code) {
      toast.error('Please select the Paying Firm (Mandatory).');
      return;
    }
    if (!payForm.staff_name.trim()) {
      toast.error('Please select or enter Staff Name.');
      return;
    }
    const amt = Number(payForm.salary_amount);
    if (!amt || amt <= 0) {
      toast.error('Please enter a valid salary amount.');
      return;
    }
    const isOnline = payForm.payment_mode === 'Online';
    if (isOnline && (!payForm.transaction_ref || !payForm.transaction_ref.trim())) {
      toast.error('Transaction Reference Number is required for Online payments.');
      return;
    }
    const firmObj = getFirmByCode(payForm.firm_code);
    setSavingPay(true);
    try {
      const rec = await staffService.recordSalary({
        staff_id: payForm.staff_id || undefined,
        staff_name: payForm.staff_name.trim(),
        employee_id: payForm.employee_id.trim() || undefined,
        designation: payForm.designation.trim() || 'Office Staff',
        branch: firmObj?.branch || payForm.branch,
        firm_code: payForm.firm_code,
        salary_month: payForm.salary_month.trim(),
        salary_amount: amt,
        payment_date: payForm.payment_date ? `${payForm.payment_date}T12:00:00` : undefined,
        payment_mode: payForm.payment_mode,
        transaction_ref: isOnline ? payForm.transaction_ref.trim() : (payForm.transaction_ref?.trim() || ''),
        remarks: payForm.remarks.trim()
      });
      try {
        notificationService.notifySalaryDisbursedToSuperAdmin({
          teacherName: `${payForm.staff_name.trim()} (${payForm.designation.trim() || 'Staff'})`,
          subject: payForm.designation.trim() || 'Non-Teaching Staff',
          amount: amt,
          netPayable: amt,
          amountPaid: amt,
          amountPending: 0,
          paymentStatus: 'Disbursed',
          accountType: firmObj?.display_name || 'Academy',
          paymentMode: payForm.payment_mode || 'Cash',
          month: payForm.salary_month.trim(),
          paidBy: user?.full_name || user?.name || 'Academy Admin',
          branch: firmObj?.branch || payForm.branch || 'Kolhapur',
          transactionRef: rec?.transaction_ref || payForm.transaction_ref || ''
        });
      } catch (notifErr) {
        console.warn('Could not send Super Admin staff salary notification:', notifErr);
      }
      toast.success(`Staff salary ₹${amt.toLocaleString()} recorded under ${firmObj?.display_name || 'Firm'}!`);
      setPayModalOpen(false);
      setPayForm((prev) => ({
        ...prev,
        salary_amount: '',
        transaction_ref: '',
        remarks: ''
      }));
      loadData();
      window.dispatchEvent(new CustomEvent('sa:financial-updated', { detail: { type: 'staff_salary' } }));
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Failed to record staff salary.');
    } finally {
      setSavingPay(false);
    }
  };

  return (
    <div className="d-flex flex-column gap-4">
      <div className="d-flex flex-column flex-md-row justify-content-between align-items-start align-items-md-center gap-3">
        <div>
          <h3 className="brand-font fw-extrabold text-sa-charcoal m-0 fs-4">
            Firm-wise Non-Teaching Staff Salary Management
          </h3>
          <span className="small text-sa-muted">
            Separate payroll register for non-teaching staff with mandatory paying firm &amp; Cash/Online tracking
          </span>
        </div>

        <div className="d-flex flex-wrap gap-2">
          <Button variant="outline" icon={UserPlus} onClick={() => setStaffModalOpen(true)}>
            Add Staff Member
          </Button>
          <Button variant="primary" icon={Plus} onClick={() => setPayModalOpen(true)}>
            Record Staff Salary
          </Button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="row g-3">
        <div className="col-12 col-sm-6 col-lg-3">
          <div className="p-3 bg-white border rounded-4 shadow-xs h-100" style={{ borderLeft: '4px solid #8B1216' }}>
            <div className="d-flex justify-content-between align-items-center mb-1">
              <span className="small text-muted fw-semibold">Non-Teaching Staff</span>
              <Users size={16} className="text-sa-primary" />
            </div>
            <div className="fs-4 fw-bold brand-font text-sa-charcoal">{stats.staffCount}</div>
            <span className="text-muted" style={{ fontSize: '11px' }}>Registered office &amp; support staff</span>
          </div>
        </div>
        <div className="col-12 col-sm-6 col-lg-3">
          <div className="p-3 bg-white border rounded-4 shadow-xs h-100" style={{ borderLeft: '4px solid #16A34A' }}>
            <div className="d-flex justify-content-between align-items-center mb-1">
              <span className="small text-muted fw-semibold">Total Staff Salary Paid</span>
              <IndianRupee size={16} className="text-success" />
            </div>
            <div className="fs-4 fw-bold brand-font text-success">₹ {stats.totalPaid.toLocaleString()}</div>
            <span className="text-muted" style={{ fontSize: '11px' }}>{filteredSalaries.length} disbursement entries</span>
          </div>
        </div>
        <div className="col-12 col-sm-6 col-lg-3">
          <div className="p-3 bg-white border rounded-4 shadow-xs h-100" style={{ borderLeft: '4px solid #D97706' }}>
            <div className="d-flex justify-content-between align-items-center mb-1">
              <span className="small text-muted fw-semibold">Cash Salary Disbursed</span>
              <Wallet size={16} className="text-warning" />
            </div>
            <div className="fs-4 fw-bold brand-font text-warning-emphasis">₹ {stats.cashTotal.toLocaleString()}</div>
            <span className="text-muted" style={{ fontSize: '11px' }}>Direct cash counter payouts</span>
          </div>
        </div>
        <div className="col-12 col-sm-6 col-lg-3">
          <div className="p-3 bg-white border rounded-4 shadow-xs h-100" style={{ borderLeft: '4px solid #2563EB' }}>
            <div className="d-flex justify-content-between align-items-center mb-1">
              <span className="small text-muted fw-semibold">Online Salary Disbursed</span>
              <CreditCard size={16} className="text-primary" />
            </div>
            <div className="fs-4 fw-bold brand-font text-primary">₹ {stats.onlineTotal.toLocaleString()}</div>
            <span className="text-muted" style={{ fontSize: '11px' }}>UPI / Bank Transfer / NEFT</span>
          </div>
        </div>
      </div>

      {/* Filters & View Switcher */}
      <div className="sa-card p-3 d-flex flex-column flex-lg-row align-items-stretch align-items-lg-center justify-content-between gap-3">
        <div className="btn-group btn-group-sm sa-mobile-btn-wrap" role="group">
          <button
            type="button"
            className={`btn fw-semibold ${activeTab === 'ledger' ? 'btn-dark' : 'btn-outline-secondary'}`}
            onClick={() => setActiveTab('ledger')}
          >
            Salary Disbursements ({filteredSalaries.length})
          </button>
          <button
            type="button"
            className={`btn fw-semibold ${activeTab === 'directory' ? 'btn-dark' : 'btn-outline-secondary'}`}
            onClick={() => setActiveTab('directory')}
          >
            Staff Directory ({staffList.length})
          </button>
        </div>

        <div className="d-flex flex-wrap gap-2 align-items-center">
          <select
            className="form-select form-select-sm fw-semibold"
            style={{ width: '100%', maxWidth: '280px', fontSize: '12px' }}
            value={firmFilter}
            onChange={(e) => setFirmFilter(e.target.value)}
          >
            <option value="ALL">All Firms ({availableFirms.length} Firms)</option>
            {availableFirms.map((f) => (
              <option key={f.firm_code} value={f.firm_code}>{f.display_name}</option>
            ))}
          </select>

          <select
            className="form-select form-select-sm fw-semibold"
            style={{ width: '140px', fontSize: '12px' }}
            value={modeFilter}
            onChange={(e) => setModeFilter(e.target.value)}
          >
            <option value="ALL">All Modes</option>
            <option value="Cash">Cash Only</option>
            <option value="Online">Online Only</option>
          </select>

          <div className="input-group input-group-sm" style={{ width: '210px' }}>
            <span className="input-group-text bg-light border-end-0 text-muted">
              <Search size={14} />
            </span>
            <input
              type="text"
              className="form-control bg-light border-start-0"
              placeholder="Search staff, emp ID..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
        </div>
      </div>

      {/* Main Content Table */}
      <div className="sa-card p-4">
        {activeTab === 'ledger' ? (
          <Table
            loading={loading}
            data={filteredSalaries}
            columns={[
              {
                key: 'staff_name',
                title: 'Staff Member',
                render: (v, r) => (
                  <div>
                    <div className="fw-semibold text-sa-charcoal">{v}</div>
                    <div className="text-muted" style={{ fontSize: '11px' }}>
                      {r.employee_id} • {r.designation}
                    </div>
                  </div>
                )
              },
              {
                key: 'firm_name',
                title: 'Paying Firm & Branch',
                render: (v, r) => (
                  <div>
                    <span className="badge bg-light text-dark border fw-semibold" style={{ fontSize: '11px' }}>
                      <Building2 size={11} className="me-1 inline-block text-sa-primary" />
                      {v}
                    </span>
                    <div className="text-muted mt-0.5" style={{ fontSize: '11px' }}>{r.branch}</div>
                  </div>
                )
              },
              { key: 'salary_month', title: 'Salary Month' },
              { key: 'payment_date', title: 'Payment Date' },
              {
                key: 'payment_mode',
                title: 'Mode & Ref',
                render: (v, r) => (
                  <div>
                    <span className={`badge rounded-pill ${v === 'Cash' ? 'bg-warning-subtle text-warning-emphasis' : 'bg-primary-subtle text-primary'}`}>
                      {v}
                    </span>
                    <div className="text-muted font-monospace mt-0.5" style={{ fontSize: '10.5px' }}>
                      {r.transaction_ref}
                    </div>
                  </div>
                )
              },
              {
                key: 'salary_amount',
                title: 'Amount Paid',
                render: (v) => <span className="fw-bold text-success">₹ {Number(v || 0).toLocaleString()}</span>
              },
              {
                key: 'remarks',
                title: 'Remarks',
                render: (v) => <span className="small text-muted">{v || '--'}</span>
              }
            ]}
          />
        ) : (
          <Table
            loading={loading}
            data={staffList}
            columns={[
              {
                key: 'staff_name',
                title: 'Staff Name',
                render: (v, r) => (
                  <div>
                    <div className="fw-semibold text-sa-charcoal">{v}</div>
                    <div className="text-muted" style={{ fontSize: '11px' }}>{r.employee_id}</div>
                  </div>
                )
              },
              { key: 'designation', title: 'Designation' },
              { key: 'branch', title: 'Branch' },
              { key: 'mobile_number', title: 'Mobile', render: (v) => v || '--' },
              {
                key: 'monthly_salary',
                title: 'Monthly Base Salary',
                render: (v) => <span className="fw-bold">₹ {Number(v || 0).toLocaleString()}</span>
              },
              {
                key: 'id',
                title: 'Action',
                align: 'end',
                render: (val, r) => (
                  <div className="d-inline-flex gap-1.5">
                    <Button
                      size="sm"
                      variant="primary"
                      onClick={() => {
                        handleStaffSelectForPay(r.id);
                        setPayModalOpen(true);
                      }}
                    >
                      Pay Salary
                    </Button>
                    <button
                      type="button"
                      className="btn btn-sm btn-outline-danger"
                      onClick={async () => {
                        await staffService.deleteStaff(val);
                        toast.success('Staff member removed.');
                        loadData();
                      }}
                      title="Delete Staff Member"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                )
              }
            ]}
          />
        )}
      </div>

      {/* Add Non-Teaching Staff Modal */}
      <Modal isOpen={staffModalOpen} onClose={() => setStaffModalOpen(false)} title="Add Non-Teaching Staff Member" size="md">
        <form onSubmit={handleCreateStaff}>
          <div className="row g-3">
            <div className="col-12 col-md-7">
              <Input
                label="Staff Full Name *"
                value={staffForm.staff_name}
                onChange={(e) => setStaffForm({ ...staffForm, staff_name: e.target.value })}
                placeholder="e.g. Suresh Joshi"
                className="mb-0"
                required
              />
            </div>
            <div className="col-12 col-md-5">
              <Input
                label="Employee ID (Auto if blank)"
                value={staffForm.employee_id}
                onChange={(e) => setStaffForm({ ...staffForm, employee_id: e.target.value })}
                placeholder="e.g. STF-1001"
                className="mb-0"
              />
            </div>
            <div className="col-12 col-md-6">
              <label className="form-label small fw-semibold mb-1">Designation *</label>
              <select
                className="form-select"
                value={staffForm.designation}
                onChange={(e) => setStaffForm({ ...staffForm, designation: e.target.value })}
              >
                <option value="Office Staff">Office Staff</option>
                <option value="Receptionist">Receptionist</option>
                <option value="Accountant">Accountant</option>
                <option value="Lab Assistant">Lab Assistant</option>
                <option value="Counsellor">Counsellor</option>
                <option value="Peon / Support Staff">Peon / Support Staff</option>
                <option value="Security">Security</option>
              </select>
            </div>
            <div className="col-12 col-md-6">
              <label className="form-label small fw-semibold mb-1">Branch *</label>
              <select
                className="form-select"
                value={staffForm.branch}
                disabled={!isSuper}
                onChange={(e) => setStaffForm({ ...staffForm, branch: e.target.value })}
              >
                <option value="Tarabai Park">Tarabai Park</option>
                <option value="Mangalvar Peth">Mangalvar Peth</option>
              </select>
            </div>
            <div className="col-12 col-md-6">
              <Input
                label="Mobile Number"
                value={staffForm.mobile_number}
                onChange={(e) => setStaffForm({ ...staffForm, mobile_number: e.target.value })}
                placeholder="10-digit mobile"
                className="mb-0"
              />
            </div>
            <div className="col-12 col-md-6">
              <Input
                label="Monthly Base Salary (₹) *"
                type="number"
                min="1"
                value={staffForm.monthly_salary}
                onChange={(e) => setStaffForm({ ...staffForm, monthly_salary: e.target.value })}
                className="mb-0"
                required
              />
            </div>
          </div>
          <div className="d-flex justify-content-end gap-2 mt-4 pt-3 border-top">
            <Button variant="light" type="button" onClick={() => setStaffModalOpen(false)}>Cancel</Button>
            <Button type="submit" variant="primary" loading={savingStaff}>Save Staff Member</Button>
          </div>
        </form>
      </Modal>

      {/* Record Non-Teaching Staff Salary Payment Modal */}
      <Modal isOpen={payModalOpen} onClose={() => setPayModalOpen(false)} title="Record Firm-wise Staff Salary Payment" size="lg">
        <form onSubmit={handleRecordSalary}>
          <div className="row g-3">
            <div className="col-12 col-md-6">
              <label className="form-label small fw-bold text-sa-charcoal mb-1">
                Paying Firm (Mandatory) <span className="text-danger">*</span>
              </label>
              <select
                className="form-select"
                value={payForm.firm_code}
                onChange={(e) => {
                  const fc = e.target.value;
                  const fObj = getFirmByCode(fc);
                  setPayForm((prev) => ({
                    ...prev,
                    firm_code: fc,
                    branch: fObj ? fObj.branch : prev.branch
                  }));
                }}
                required
              >
                <option value="">-- Select Paying Firm (Required) --</option>
                {getFirmsForBranch(isSuper ? 'ALL' : userBranch).map((f) => (
                  <option key={f.firm_code} value={f.firm_code}>
                    {f.display_name} ({f.timing})
                  </option>
                ))}
              </select>
            </div>

            <div className="col-12 col-md-6">
              <label className="form-label small fw-semibold mb-1">Select Registered Staff (Optional)</label>
              <select
                className="form-select"
                value={payForm.staff_id}
                onChange={(e) => handleStaffSelectForPay(e.target.value)}
              >
                <option value="">-- Enter manually or select existing --</option>
                {staffList.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.staff_name} ({m.employee_id}) — {m.designation}
                  </option>
                ))}
              </select>
            </div>

            <div className="col-12 col-md-4">
              <Input
                label="Staff Name *"
                value={payForm.staff_name}
                onChange={(e) => setPayForm({ ...payForm, staff_name: e.target.value })}
                placeholder="Full name"
                className="mb-0"
                required
              />
            </div>

            <div className="col-12 col-md-4">
              <Input
                label="Employee ID"
                value={payForm.employee_id}
                onChange={(e) => setPayForm({ ...payForm, employee_id: e.target.value })}
                placeholder="e.g. STF-1001"
                className="mb-0"
              />
            </div>

            <div className="col-12 col-md-4">
              <Input
                label="Designation *"
                value={payForm.designation}
                onChange={(e) => setPayForm({ ...payForm, designation: e.target.value })}
                placeholder="e.g. Receptionist"
                className="mb-0"
                required
              />
            </div>

            <div className="col-12 col-md-4">
              <Input
                label="Salary Month *"
                value={payForm.salary_month}
                onChange={(e) => setPayForm({ ...payForm, salary_month: e.target.value })}
                placeholder="e.g. December 2026"
                className="mb-0"
                required
              />
            </div>

            <div className="col-12 col-md-4">
              <Input
                label="Salary Amount (₹) *"
                type="number"
                min="1"
                value={payForm.salary_amount}
                onChange={(e) => setPayForm({ ...payForm, salary_amount: e.target.value })}
                placeholder="e.g. 15000"
                className="mb-0"
                required
              />
            </div>

            <div className="col-12 col-md-4">
              <Input
                label="Payment Date *"
                type="date"
                value={payForm.payment_date}
                onChange={(e) => setPayForm({ ...payForm, payment_date: e.target.value })}
                className="mb-0"
                required
              />
            </div>

            <div className="col-12 col-md-4">
              <label className="form-label small fw-semibold mb-1">Payment Mode *</label>
              <select
                className="form-select"
                value={payForm.payment_mode}
                onChange={(e) => setPayForm({ ...payForm, payment_mode: e.target.value })}
              >
                <option value="Cash">Cash</option>
                <option value="Online">Online (UPI / Bank Transfer)</option>
              </select>
            </div>

            <div className="col-12 col-md-4">
              <Input
                label={`Transaction Reference ${payForm.payment_mode === 'Online' ? '*' : '(Optional)'}`}
                value={payForm.transaction_ref}
                onChange={(e) => setPayForm({ ...payForm, transaction_ref: e.target.value })}
                placeholder={payForm.payment_mode === 'Online' ? 'e.g. UTR-451092' : 'Optional cash voucher'}
                required={payForm.payment_mode === 'Online'}
                className="mb-0"
              />
            </div>

            <div className="col-12 col-md-4">
              <Input
                label="Remarks"
                value={payForm.remarks}
                onChange={(e) => setPayForm({ ...payForm, remarks: e.target.value })}
                placeholder="Notes..."
                className="mb-0"
              />
            </div>
          </div>

          <div className="d-flex justify-content-end gap-2 mt-4 pt-3 border-top">
            <Button variant="light" type="button" onClick={() => setPayModalOpen(false)}>Cancel</Button>
            <Button type="submit" variant="primary" loading={savingPay}>Save Staff Salary Transaction</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
