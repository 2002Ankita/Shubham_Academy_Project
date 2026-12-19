import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import ExamForm from '../../components/forms/ExamForm';
import Table from '../../components/common/Table';
import Button from '../../components/common/Button';
import examService from '../../services/examService';
import teacherService from '../../services/teacherService';
import studentService from '../../services/studentService';
import notificationService from '../../services/notificationService';
import { Calendar, Trash2, Bell, Building, Building2, ClipboardList } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { useConfirm } from '../../context/ConfirmContext';
import { getUserBranch, filterExamsByBranch, CAMPUS } from '../../utils/branchUtils';
import { matchesStudentFilters } from '../../config/branchBatchConfig';
import { toast } from 'react-toastify';
import TestAttendanceModal from '../../components/common/TestAttendanceModal';

export default function CreateExam() {
  const navigate = useNavigate();
  const { confirm } = useConfirm();
  const { user } = useAuth();
  const userBranch = getUserBranch(user);
  const isSuperAdmin = (user?.role || '').toLowerCase().includes('super');
  const [selectedBranch, setSelectedBranch] = useState(isSuperAdmin ? 'All' : (userBranch || CAMPUS.MANGALVAR_PETH));

  // Regular admin is strictly auto-scoped to their login campus
  const effectiveBranch = isSuperAdmin ? selectedBranch : (userBranch || CAMPUS.MANGALVAR_PETH);

  const [exams, setExams] = useState([]);
  const [teachers, setTeachers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [createLoading, setCreateLoading] = useState(false);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [editingExam, setEditingExam] = useState(null);
  const [showTestAttendanceModal, setShowTestAttendanceModal] = useState(false);
  const [selectedTestExam, setSelectedTestExam] = useState(null);

  const fetchData = async () => {
    setLoading(true);
    try {
      const [eList, tList] = await Promise.all([
        examService.getAll({ branch: 'ALL' }),
        teacherService.getAll()
      ]);
      setExams(eList || []);
      setTeachers(tList || []);
    } catch (err) {
      console.error('Failed to load examinations data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  // Branch statistics
  const mpCount = React.useMemo(() => {
    return filterExamsByBranch(exams, CAMPUS.MANGALVAR_PETH).length;
  }, [exams]);

  const tpCount = React.useMemo(() => {
    return filterExamsByBranch(exams, CAMPUS.TARABAI_PARK).length;
  }, [exams]);

  const displayedExams = React.useMemo(() => {
    if (!effectiveBranch || effectiveBranch === 'All') return exams;
    return filterExamsByBranch(exams, effectiveBranch);
  }, [exams, effectiveBranch]);

  const handleCreate = async (formData) => {
    setCreateLoading(true);
    try {
      const createdExam = await examService.create(formData);

      // Send portal notifications strictly to selected batch/campus (or particular student) and particular teacher
      try {
        notificationService.notifyTestScheduledToStudentsAndTeacher(formData, teachers);
      } catch (pErr) {
        console.warn('Portal test notification note:', pErr);
      }

      // Record in notification dispatch history
      if (formData.notify_parents !== false) {
        try {
          const allStudents = await studentService.getAll();
          let batchStudents = (allStudents || []).filter(s =>
            matchesStudentFilters(s, {
              branch: formData.branch,
              academicBatch: formData.academicBatch,
              session: formData.session
            })
          );
          if (formData.targetStudentId) {
            batchStudents = batchStudents.filter(s =>
              String(s.id || s.student_id) === String(formData.targetStudentId)
            );
          }
          notificationService.recordTestScheduleDispatch({
            testName: formData.title,
            subject: formData.subject,
            batch: formData.batch,
            testDate: formData.date,
            testTime: `${formData.startTime || '10:00 am'} - ${formData.endTime || '01:00 pm'}`,
            students: batchStudents.length > 0 ? batchStudents : [],
            channels: formData.channels || ['SMS', 'WhatsApp']
          });
        } catch (ne) {
          console.warn('Dispatch history record note:', ne);
        }
      }

      const channelLabel = (formData.channels && formData.channels.length > 0)
        ? formData.channels.join(' & ')
        : 'SMS & WhatsApp';
      const waStatus = createdExam?.whatsapp_status || 'Pending';
      const waSent = Number(createdExam?.whatsapp_sent_count || 0);
      const waNote = waStatus === 'Delivered'
        ? ` — WhatsApp Delivered (${waSent})`
        : (waStatus === 'Partial'
          ? ` — WhatsApp Delivered (${waSent}/${createdExam?.whatsapp_attempted_count || waSent})`
          : (waStatus === 'Disabled' ? '' : ` — WhatsApp Pending${createdExam?.whatsapp_last_error ? ` (${createdExam.whatsapp_last_error})` : ''}`));

      toast.success(
        formData.notify_parents !== false
          ? `Test '${formData.title}' scheduled! Parents alert (${channelLabel})${waNote}.`
          : 'Assessment scheduled successfully!'
      );
      setShowCreateForm(false);
      fetchData();
    } catch (err) {
      console.error('Failed to schedule examination:', err);
      const detail = err.response?.data?.detail;
      if (detail) {
        toast.error(detail);
      } else {
        // Fallback for demo when backend is offline or uncontactable
        try {
          notificationService.notifyTestScheduledToStudentsAndTeacher(formData, teachers);
        } catch (_) {}
        if (formData.notify_parents !== false) {
          notificationService.recordTestScheduleDispatch({
            testName: formData.title,
            subject: formData.subject,
            batch: formData.batch,
            testDate: formData.date,
            testTime: `${formData.startTime || '10:00 am'} - ${formData.endTime || '01:00 pm'}`,
            channels: formData.channels || ['SMS', 'WhatsApp']
          });
        }
        const channelLabel = (formData.channels && formData.channels.length > 0)
          ? formData.channels.join(' & ')
          : 'SMS & WhatsApp';
        toast.warning(`Network notice: Server offline, notification recorded locally for '${formData.title}'.`);
        setShowCreateForm(false);
        fetchData();
      }
    } finally {
      setCreateLoading(false);
    }
  };

  const handleDelete = async (id) => {
    const isConfirmed = await confirm({
      title: 'Cancel Exam Schedule',
      message: 'Are you sure you want to delete this exam?',
      subtitle: 'This will remove the exam schedule from the academic calendar.',
      confirmText: 'Delete Exam',
      cancelText: 'Cancel',
      type: 'danger'
    });

    if (isConfirmed) {
      try {
        await examService.delete(id);
        toast.success('Exam schedule cancelled');
        fetchData();
      } catch (err) {
        toast.error(err.response?.data?.detail || 'Failed to cancel exam');
      }
    }
  };

  const handleUpdate = async (e) => {
    e.preventDefault();
    try {
      await examService.update(editingExam.id, { status: editingExam.status });
      toast.success('Exam updated successfully');
      setEditingExam(null);
      fetchData();
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Failed to update exam');
    }
  };

  return (
    <div className="d-flex flex-column gap-4">
      <div className="d-flex flex-column flex-sm-row align-items-sm-center justify-content-between gap-3">
        <div>
          <h3 className="brand-font fw-extrabold text-sa-charcoal m-0 fs-4">
            Test Scheduling & Examination Management
          </h3>
          <span className="small text-sa-muted">
            Schedule tests with automatic parent SMS notifications, hall allocations, and syllabus tracking
          </span>
        </div>

<div className="d-flex flex-wrap align-items-center gap-2 w-100 w-sm-auto">
          {/* Branch badge for regular admin */}
          {!isSuperAdmin && (
            <div
              className="d-inline-flex align-items-center gap-1.5 px-3 py-1.5 rounded-pill shadow-xs"
              style={{
                backgroundColor: effectiveBranch.toLowerCase().includes('mangal') ? '#FDF0F0' : '#EFF6FF',
                border: effectiveBranch.toLowerCase().includes('mangal') ? '1px solid #FECACA' : '1px solid #BFDBFE',
                color: effectiveBranch.toLowerCase().includes('mangal') ? '#8B1216' : '#1D4ED8',
                fontSize: '12.5px',
                fontWeight: 600
              }}
            >
              <Building2 size={14} />
              <span>{effectiveBranch}</span>
            </div>
          )}

          {/* Unified Branch Filter Dropdown - Only shown to SuperAdmin */}
          {isSuperAdmin && (
            <div className="position-relative d-inline-flex align-items-center" style={{ minWidth: '220px' }}>
              <Building2
                size={15}
                className="position-absolute"
                style={{
                  left: '12px',
                  pointerEvents: 'none',
                  color: selectedBranch === 'All' ? '#64748B' : (selectedBranch.toLowerCase().includes('mangal') ? '#8B1216' : '#1D4ED8')
                }}
              />
              <select
                value={selectedBranch}
                onChange={(e) => setSelectedBranch(e.target.value)}
                className="form-select fw-semibold"
                style={{
                  paddingLeft: '36px',
                  paddingRight: '32px',
                  height: '40px',
                  borderRadius: '10px',
                  borderColor: '#D8DEE4',
                  backgroundColor: '#FFFFFF',
                  color: '#0F172A',
                  fontSize: '13px',
                  boxShadow: '0 1px 3px rgba(15, 23, 42, 0.05)',
                  cursor: 'pointer'
                }}
                aria-label="Filter by Branch Campus"
              >
                <option value="All">All Branches ({exams.length} Exams)</option>
                <option value={CAMPUS.MANGALVAR_PETH}>Manglavar Peth ({mpCount} Exams)</option>
                <option value={CAMPUS.TARABAI_PARK}>Tarabai Park ({tpCount} Exams)</option>
              </select>
            </div>
          )}
          <Button
            variant="outline"
            icon={ClipboardList}
            onClick={() => {
              setSelectedTestExam(displayedExams[0] || null);
              setShowTestAttendanceModal(true);
            }}
            className="flex-grow-1 flex-sm-grow-0 d-inline-flex align-items-center justify-content-center text-nowrap"
            title="Mark and record test attendance for scheduled exams"
          >
            Test Attendance
          </Button>

          <Button
            variant="outline"
            icon={Bell}
            onClick={() => navigate('/admin/notifications?tab=history&type=test_schedule')}
            className="flex-grow-1 flex-sm-grow-0 d-inline-flex align-items-center justify-content-center text-nowrap"
          >
            SMS Dispatch History
          </Button>

          <Button
            variant="primary"
            onClick={() => setShowCreateForm(!showCreateForm)}
            className="flex-grow-1 flex-sm-grow-0 d-inline-flex align-items-center justify-content-center text-nowrap"
          >
            {showCreateForm ? 'Close Form' : '+ Schedule Test'}
          </Button>
        </div>
      </div>

      {showCreateForm && (
        <ExamForm
          teachers={teachers}
          initialBranch={effectiveBranch !== 'All' ? effectiveBranch : undefined}
          fixedBranch={!isSuperAdmin}
          onSubmit={handleCreate}
          loading={createLoading}
          onCancel={() => setShowCreateForm(false)}
        />
      )}

      {editingExam && (
        <form onSubmit={handleUpdate} className="sa-card p-4 bg-light">
          <h5>Edit Exam: {editingExam.title}</h5>
          <div className="d-flex align-items-center gap-3 mt-3">
            <select 
              className="form-select w-auto"
              value={editingExam.status}
              onChange={e => setEditingExam({...editingExam, status: e.target.value})}
            >
              <option value="Scheduled">Scheduled</option>
              <option value="Completed">Completed</option>
              <option value="Cancelled">Cancelled</option>
            </select>
            <Button type="submit" variant="primary">Save Changes</Button>
            <Button variant="outline" onClick={() => setEditingExam(null)}>Cancel</Button>
          </div>
        </form>
      )}

      <div className="sa-card p-3.5 p-sm-4">
        <div className="d-flex flex-column flex-sm-row align-items-start align-items-sm-center justify-content-between gap-2.5 mb-3">
          <h5 className="brand-font fw-bold text-sa-charcoal m-0 fs-6">
            Scheduled & Completed Examinations ({displayedExams.length})
            {!isSuperAdmin && (
              <span className="text-sa-muted fw-normal ms-2" style={{ fontSize: '13px' }}>
                ({effectiveBranch})
              </span>
            )}
          </h5>
          <span className="badge bg-success-subtle text-success border border-success-subtle fw-semibold px-2.5 py-1 text-nowrap" style={{ fontSize: '11px' }}>
            Parent SMS Gateway Active
          </span>
        </div>

        <Table
          minWidth="1000px"
          columns={[
            { key: 'title', title: 'Test / Exam Name', render: (val, row) => (
              <div>
                <span className="fw-bold text-sa-charcoal d-block">{val || row.exam_name}</span>
                <div className="d-flex align-items-center gap-1.5 flex-wrap mt-0.5">
                  <span className="small text-muted">{row.duration || '2 Hours'}</span>
                  {row.topic_name && (
                    <span className="badge bg-success-subtle text-success border border-success-subtle fw-semibold" style={{ fontSize: '10px' }}>
                      Topic: {row.topic_name}
                    </span>
                  )}
                </div>
              </div>
            )},
            {
              key: 'branch',
              title: 'Branch',
              render: (val, row) => {
                const br = val || row.branch || (row.batch && row.batch.toLowerCase().includes('mangal') ? 'Manglavar Peth' : 'Tarabai Park');
                const isMP = br.toLowerCase().includes('mangal');
                return (
                  <span
                    className="badge rounded-pill fw-semibold px-2.5 py-1"
                    style={{
                      backgroundColor: isMP ? '#FDF0F0' : '#EFF6FF',
                      color: isMP ? '#8B1216' : '#1D4ED8',
                      border: isMP ? '1px solid #F5C2C7' : '1px solid #BFDBFE',
                      fontSize: '11px'
                    }}
                  >
                    {isMP ? 'Manglavar Peth' : 'Tarabai Park'}
                  </span>
                );
              }
            },
            { key: 'batch', title: 'Batch / Class', render: (val, row) => (
              <span className="badge bg-light text-dark border fw-medium">
                {val || row.standard || 'General'}
              </span>
            )},
            { key: 'subject', title: 'Subject', render: (val) => <span className="fw-semibold text-sa-primary">{val}</span> },
            { key: 'date', title: 'Date', render: (val, row) => val || (row.exam_date ? String(row.exam_date).split('T')[0] : '--') },
            { key: 'startTime', title: 'Timing', render: (val, row) => `${val || '10:00 AM'}` },
            { key: 'roomNo', title: 'Hall / Room', render: (val) => val || 'Hall A' },
            { key: 'maxMarks', title: 'Max Marks', render: (val, row) => `${val || row.max_marks || 100} M` },
            {
              key: 'whatsapp_status',
              title: 'Parent Alert',
              render: (val, row) => {
                const status = val || row.whatsapp_status || 'Pending';
                const sent = Number(row.whatsapp_sent_count || 0);
                const attempted = Number(row.whatsapp_attempted_count || 0);
                const errHint = row.whatsapp_last_error || '';

                if (status === 'Delivered') {
                  return (
                    <span
                      className="badge bg-success-subtle text-success border border-success-subtle d-inline-flex align-items-center gap-1"
                      style={{ fontSize: '11px' }}
                      title={sent > 0 ? `Delivered via WhatsApp to ${sent} parent(s)` : 'WhatsApp message delivered'}
                    >
                      <span>✓</span> WhatsApp Delivered{sent > 0 ? ` (${sent})` : ''}
                    </span>
                  );
                }
                if (status === 'Partial') {
                  return (
                    <span
                      className="badge bg-warning-subtle text-warning-emphasis border border-warning-subtle d-inline-flex align-items-center gap-1"
                      style={{ fontSize: '11px' }}
                      title={errHint || `Delivered to ${sent} of ${attempted}`}
                    >
                      <span>✓</span> WhatsApp {sent}/{attempted}
                    </span>
                  );
                }
                if (status === 'Disabled') {
                  return (
                    <span
                      className="badge bg-light text-secondary border d-inline-flex align-items-center gap-1"
                      style={{ fontSize: '11px' }}
                    >
                      WhatsApp Off
                    </span>
                  );
                }
                return (
                  <span
                    className="badge bg-warning-subtle text-warning-emphasis border border-warning-subtle d-inline-flex align-items-center gap-1"
                    style={{ fontSize: '11px' }}
                    title={errHint || 'WhatsApp delivery is pending'}
                  >
                    <span>⏳</span> WhatsApp Pending
                  </span>
                );
              }
            },
            {
              key: 'status',
              title: 'Status',
              render: (val) => (
                <span className={val === 'Scheduled' ? 'badge-pending' : 'badge-active'}>
                  {val}
                </span>
              )
            },
            {
              key: 'id',
              title: 'Action',
              align: 'end',
              render: (val, row) => (
                <div className="d-flex gap-2 justify-content-end align-items-center">
                  <button
                    type="button"
                    className="btn btn-sm btn-outline-success fw-semibold d-inline-flex align-items-center gap-1 px-2.5 py-1 rounded-2 shadow-2xs"
                    style={{ fontSize: '11.5px', height: '29px' }}
                    onClick={() => {
                      setSelectedTestExam(row);
                      setShowTestAttendanceModal(true);
                    }}
                    title="Mark student test attendance and question paper submission"
                  >
                    <ClipboardList size={13} />
                    <span>Attendance</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-light border p-1 text-primary"
                    onClick={() => setEditingExam(row)}
                    title="Edit Status"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-light border p-1 text-danger"
                    onClick={() => handleDelete(val)}
                    title="Delete Exam"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              )
            }
          ]}
          data={displayedExams}
          loading={loading}
        />
      </div>

      {/* TEST ATTENDANCE MODAL */}
      <TestAttendanceModal
        isOpen={showTestAttendanceModal}
        onClose={() => {
          setShowTestAttendanceModal(false);
          setSelectedTestExam(null);
        }}
        exam={selectedTestExam}
        initialBranch={effectiveBranch}
      />
    </div>
  );
}

