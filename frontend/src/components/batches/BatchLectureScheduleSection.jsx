import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Plus,
  Trash2,
  Edit3,
  Save,
  Calendar,
  Clock,
  Sun,
  Sunset,
  Building2,
  AlertCircle,
  CalendarCog,
  RotateCcw,
  X
} from 'lucide-react';
import { toast } from 'react-toastify';
import curriculumService from '../../services/curriculumService';
import { useConfirm } from '../../context/ConfirmContext';
import { CAMPUS } from '../../utils/branchUtils';
import { ACADEMIC_BATCHES } from '../../config/branchBatchConfig';

const todayISO = () => {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

const toMinutes = (hhmm) => {
  if (!hhmm || !String(hhmm).includes(':')) return null;
  const [h, m] = String(hhmm).trim().split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return null;
  return h * 60 + m;
};

const makeBlankLecture = (nextNum) => ({
  lecture_number: nextNum,
  start_time: '',
  end_time: '',
  subject: '',
  lecturer_id: '',
  lecturer_name: '',
  topic: ''
});

function validateLocalSchedule(fromDate, toDate, lectures) {
  if (!fromDate || !toDate) return 'Please select both From Date and To Date.';
  if (fromDate > toDate) return 'From Date cannot be later than To Date.';
  if (!Array.isArray(lectures) || lectures.length === 0) {
    return 'Please add at least one lecture.';
  }
  const seenNums = new Set();
  const timed = [];
  for (const lec of lectures) {
    const num = Number(lec.lecture_number);
    if (!num || num < 1) return 'Each lecture must have a valid Lecture Number (>= 1).';
    if (seenNums.has(num)) return `Duplicate Lecture Number: Lecture ${num}.`;
    seenNums.add(num);
    if (!lec.start_time || !lec.end_time) {
      return `Lecture ${num}: Start Time and End Time are required.`;
    }
    const s = toMinutes(lec.start_time);
    const e = toMinutes(lec.end_time);
    if (s === null || e === null || s >= e) {
      return `Lecture ${num}: End Time must be after Start Time.`;
    }
    if (!String(lec.subject || '').trim()) {
      return `Lecture ${num}: Please select a Subject.`;
    }
    if (!String(lec.lecturer_name || '').trim()) {
      return `Lecture ${num}: Please select a Teacher.`;
    }
    timed.push({ num, s, e, start_time: lec.start_time, end_time: lec.end_time });
  }
  timed.sort((a, b) => a.s - b.s || a.e - b.e);
  for (let i = 1; i < timed.length; i += 1) {
    if (timed[i].s < timed[i - 1].e) {
      return `Overlapping lecture timings: Lecture ${timed[i - 1].num} (${timed[i - 1].start_time}–${timed[i - 1].end_time}) overlaps with Lecture ${timed[i].num} (${timed[i].start_time}–${timed[i].end_time}).`;
    }
  }
  return null;
}

function ScheduleSectionCard({
  branch,
  shift = null,
  title,
  accentColor,
  bgTint,
  icon: Icon,
  subjects,
  teachers,
  schedules,
  onChanged,
  onOpenOverride
}) {
  const { confirm } = useConfirm();
  const [editingId, setEditingId] = useState(null);
  const [fromDate, setFromDate] = useState(todayISO());
  const [toDate, setToDate] = useState(todayISO());
  const [batchName, setBatchName] = useState('');
  const [lectures, setLectures] = useState([makeBlankLecture(1)]);
  const [editingRowIdx, setEditingRowIdx] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [saving, setSaving] = useState(false);

  const sectionSchedules = useMemo(() => {
    return (schedules || []).filter((s) => {
      const sIsMP = String(s.branch || '').toLowerCase().includes('mangal');
      const targetIsMP = String(branch || '').toLowerCase().includes('mangal');
      if (sIsMP !== targetIsMP) return false;
      if (targetIsMP) {
        return String(s.shift || '').toLowerCase() === String(shift || '').toLowerCase();
      }
      return true;
    });
  }, [schedules, branch, shift]);

  const resetForm = () => {
    setEditingId(null);
    setFromDate(todayISO());
    setToDate(todayISO());
    setBatchName('');
    setLectures([makeBlankLecture(1)]);
    setEditingRowIdx(null);
    setErrorMsg('');
  };

  const handleAddLecture = () => {
    const maxNum = lectures.reduce((m, l) => Math.max(m, Number(l.lecture_number) || 0), 0);
    setLectures((prev) => [...prev, makeBlankLecture(maxNum + 1)]);
    setEditingRowIdx(lectures.length);
  };

  const handleLectureChange = (idx, field, value) => {
    setLectures((prev) =>
      prev.map((row, i) => {
        if (i !== idx) return row;
        if (field === 'lecturer_id') {
          const matched = teachers.find((t) => t.id === value);
          return {
            ...row,
            lecturer_id: value,
            lecturer_name: matched ? matched.name : ''
          };
        }
        return { ...row, [field]: value };
      })
    );
    setErrorMsg('');
  };

  const handleRemoveLecture = (idx) => {
    if (lectures.length <= 1) {
      toast.info('A schedule must contain at least one lecture.');
      return;
    }
    setLectures((prev) => prev.filter((_, i) => i !== idx));
    if (editingRowIdx === idx) setEditingRowIdx(null);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    const localErr = validateLocalSchedule(fromDate, toDate, lectures);
    if (localErr) {
      setErrorMsg(localErr);
      toast.error(localErr);
      return;
    }
    setSaving(true);
    setErrorMsg('');
    try {
      const payload = {
        title: shift ? `${branch} — ${shift} Batch` : `${branch}${batchName ? ` — ${batchName}` : ''}`,
        branch,
        shift: shift || null,
        batch: batchName || null,
        from_date: fromDate,
        to_date: toDate,
        lectures: lectures.map((l) => ({
          lecture_number: Number(l.lecture_number),
          start_time: l.start_time,
          end_time: l.end_time,
          subject: String(l.subject || '').trim(),
          lecturer_id: l.lecturer_id || null,
          lecturer_name: String(l.lecturer_name || '').trim(),
          topic: String(l.topic || '').trim() || null
        }))
      };
      if (editingId) {
        await curriculumService.updateLectureSchedule(editingId, payload);
        toast.success(`${title} updated successfully.`);
      } else {
        await curriculumService.createLectureSchedule(payload);
        toast.success(`${title} saved successfully.`);
      }
      resetForm();
      await onChanged();
    } catch (err) {
      const detail = err.response?.data?.detail || err.message || 'Failed to save schedule.';
      setErrorMsg(detail);
      toast.error(detail);
    } finally {
      setSaving(false);
    }
  };

  const handleEditExisting = (sched) => {
    setEditingId(sched.id);
    setFromDate(sched.from_date || todayISO());
    setToDate(sched.to_date || todayISO());
    setBatchName(sched.batch || '');
    setLectures(
      (sched.lectures || []).map((l) => ({
        lecture_number: l.lecture_number,
        start_time: l.start_time || '',
        end_time: l.end_time || '',
        subject: l.subject || '',
        lecturer_id: l.lecturer_id || '',
        lecturer_name: l.lecturer_name || '',
        topic: l.topic || ''
      }))
    );
    setEditingRowIdx(null);
    setErrorMsg('');
  };

  const handleDeleteExisting = async (sched) => {
    const ok = await confirm({
      title: `Delete ${title}`,
      message: `Delete schedule covering ${sched.from_date} to ${sched.to_date}?`,
      subtitle: 'This removes the schedule from Student & Teacher dashboards.',
      confirmText: 'Delete Schedule',
      cancelText: 'Cancel',
      type: 'danger'
    });
    if (!ok) return;
    try {
      await curriculumService.deleteLectureSchedule(sched.id);
      toast.success('Schedule deleted.');
      if (editingId === sched.id) resetForm();
      await onChanged();
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Failed to delete schedule.');
    }
  };

  return (
    <div
      className="sa-card p-3 p-md-4 h-100 d-flex flex-column gap-3"
      style={{ borderTop: `4px solid ${accentColor}` }}
    >
      {/* Section Header */}
      <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 pb-2 border-bottom">
        <div className="d-flex align-items-center gap-2">
          <div
            className="rounded-3 d-flex align-items-center justify-content-center flex-shrink-0"
            style={{ width: '36px', height: '36px', backgroundColor: bgTint, color: accentColor }}
          >
            <Icon size={18} />
          </div>
          <div>
            <h5 className="brand-font fw-bold m-0 fs-6 text-sa-charcoal">{title}</h5>
            <span className="small text-muted" style={{ fontSize: '11.5px' }}>
              {shift
                ? `Fixed independent ${shift.toLowerCase()} schedule • ${branch}`
                : `Independent dynamic lecture schedule • ${branch}`}
            </span>
          </div>
        </div>
        {editingId && (
          <button type="button" className="btn btn-xs btn-outline-secondary d-inline-flex align-items-center gap-1" onClick={resetForm}>
            <RotateCcw size={12} /> Cancel Edit
          </button>
        )}
      </div>

      {/* Form */}
      <form onSubmit={handleSave} className="d-flex flex-column gap-3">
        {errorMsg && (
          <div className="alert alert-danger py-2 px-3 mb-0 small d-flex align-items-start gap-2 rounded-3">
            <AlertCircle size={15} className="flex-shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        <div className="row g-2">
          <div className="col-6 col-sm-4">
            <label className="form-label small fw-semibold mb-1 d-flex align-items-center gap-1">
              <Calendar size={12} /> From Date *
            </label>
            <input
              type="date"
              className="form-control form-control-sm"
              value={fromDate}
              onChange={(e) => { setFromDate(e.target.value); setErrorMsg(''); }}
              required
            />
          </div>
          <div className="col-6 col-sm-4">
            <label className="form-label small fw-semibold mb-1 d-flex align-items-center gap-1">
              <Calendar size={12} /> To Date *
            </label>
            <input
              type="date"
              className="form-control form-control-sm"
              value={toDate}
              min={fromDate || undefined}
              onChange={(e) => { setToDate(e.target.value); setErrorMsg(''); }}
              required
            />
          </div>
          <div className="col-12 col-sm-4">
            <label className="form-label small fw-semibold mb-1">Batch (Optional)</label>
            <select
              className="form-select form-select-sm"
              value={batchName}
              onChange={(e) => setBatchName(e.target.value)}
            >
              <option value="">All Batches</option>
              {ACADEMIC_BATCHES.map((b) => (
                <option key={b} value={b}>{b}</option>
              ))}
            </select>
          </div>
        </div>

        {/* Dynamic Lectures Table */}
        <div className="table-responsive border rounded-3">
          <table className="table table-sm align-middle mb-0" style={{ fontSize: '12px', minWidth: '580px' }}>
            <thead className="table-light">
              <tr>
                <th style={{ width: '70px' }}>Lec #</th>
                <th style={{ width: '115px' }}>Start Time</th>
                <th style={{ width: '115px' }}>End Time</th>
                <th>Subject</th>
                <th>Teacher Name</th>
                <th className="text-end" style={{ width: '80px' }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {lectures.map((lec, idx) => (
                <tr key={idx} className={editingRowIdx === idx ? 'table-warning-subtle' : ''}>
                  <td>
                    <input
                      type="number"
                      min="1"
                      className="form-control form-control-sm px-2"
                      value={lec.lecture_number}
                      onChange={(e) => handleLectureChange(idx, 'lecture_number', e.target.value)}
                      required
                    />
                  </td>
                  <td>
                    <input
                      type="time"
                      className="form-control form-control-sm px-1.5"
                      value={lec.start_time}
                      onChange={(e) => handleLectureChange(idx, 'start_time', e.target.value)}
                      required
                    />
                  </td>
                  <td>
                    <input
                      type="time"
                      className="form-control form-control-sm px-1.5"
                      value={lec.end_time}
                      onChange={(e) => handleLectureChange(idx, 'end_time', e.target.value)}
                      required
                    />
                  </td>
                  <td>
                    <select
                      className="form-select form-select-sm"
                      value={lec.subject}
                      onChange={(e) => handleLectureChange(idx, 'subject', e.target.value)}
                      required
                    >
                      <option value="">-- Select Subject --</option>
                      {subjects.map((sub) => (
                        <option key={sub} value={sub}>{sub}</option>
                      ))}
                      {lec.subject && !subjects.includes(lec.subject) && (
                        <option value={lec.subject}>{lec.subject}</option>
                      )}
                    </select>
                  </td>
                  <td>
                    <select
                      className="form-select form-select-sm"
                      value={lec.lecturer_id || ''}
                      onChange={(e) => handleLectureChange(idx, 'lecturer_id', e.target.value)}
                      required
                    >
                      <option value="">-- Select Teacher --</option>
                      {teachers.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}{t.subject ? ` (${t.subject})` : ''}
                        </option>
                      ))}
                      {!lec.lecturer_id && lec.lecturer_name && (
                        <option value="">{lec.lecturer_name}</option>
                      )}
                    </select>
                  </td>
                  <td className="text-end">
                    <div className="d-inline-flex gap-1">
                      <button
                        type="button"
                        className="btn btn-xs btn-outline-primary p-1"
                        title="Focus / Edit Lecture"
                        onClick={() => setEditingRowIdx(editingRowIdx === idx ? null : idx)}
                      >
                        <Edit3 size={12} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-xs btn-outline-danger p-1"
                        title="Delete Lecture"
                        onClick={() => handleRemoveLecture(idx)}
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Actions */}
        <div className="d-flex flex-wrap justify-content-between align-items-center gap-2">
          <button
            type="button"
            className="btn btn-sm btn-outline-dark fw-semibold d-inline-flex align-items-center gap-1.5"
            onClick={handleAddLecture}
          >
            <Plus size={14} /> Add Lecture
          </button>

          <button
            type="submit"
            disabled={saving}
            className="btn btn-sm text-white fw-semibold d-inline-flex align-items-center gap-1.5 px-3"
            style={{ backgroundColor: accentColor }}
          >
            <Save size={14} />
            <span>{saving ? 'Saving...' : (editingId ? 'Update Schedule' : 'Save Schedule')}</span>
          </button>
        </div>
      </form>

      {/* Saved Schedules List for this Section */}
      <div className="mt-2 pt-2 border-top">
        <div className="small fw-bold text-sa-charcoal mb-2 d-flex justify-content-between align-items-center">
          <span>Saved {shift ? `${shift} Batch` : branch} Schedules ({sectionSchedules.length})</span>
        </div>
        {sectionSchedules.length === 0 ? (
          <div className="p-3 rounded-3 border bg-light-subtle text-center small text-muted">
            No saved schedules yet. Add lectures above and click <strong>Save Schedule</strong>.
          </div>
        ) : (
          <div className="d-flex flex-column gap-2">
            {sectionSchedules.map((sched) => {
              const overrideDates = Object.keys(sched.date_overrides || {}).sort();
              return (
                <div key={sched.id} className="p-2.5 rounded-3 border bg-white shadow-2xs">
                  <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
                    <div>
                      <div className="fw-bold small text-sa-charcoal d-flex align-items-center gap-1.5 flex-wrap">
                        <span>{sched.from_date} → {sched.to_date}</span>
                        {sched.batch && (
                          <span className="badge bg-light text-dark border" style={{ fontSize: '10px' }}>
                            {sched.batch}
                          </span>
                        )}
                        {overrideDates.length > 0 && (
                          <span className="badge bg-warning-subtle text-warning-emphasis border border-warning-subtle" style={{ fontSize: '10px' }}>
                            {overrideDates.length} Date Override(s)
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="d-flex flex-wrap gap-1">
                      <button
                        type="button"
                        className="btn btn-xs btn-outline-warning text-dark fw-semibold d-inline-flex align-items-center gap-1"
                        title="Change schedule for a specific date without modifying full range"
                        onClick={() => onOpenOverride(sched)}
                      >
                        <CalendarCog size={12} /> Date Change
                      </button>
                      <button
                        type="button"
                        className="btn btn-xs btn-outline-primary fw-semibold d-inline-flex align-items-center gap-1"
                        onClick={() => handleEditExisting(sched)}
                      >
                        <Edit3 size={12} /> Edit
                      </button>
                      <button
                        type="button"
                        className="btn btn-xs btn-outline-danger p-1"
                        onClick={() => handleDeleteExisting(sched)}
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                  <div className="table-responsive">
                    <table className="table table-sm table-bordered mb-0" style={{ fontSize: '11.5px' }}>
                      <thead className="table-light">
                        <tr>
                          <th>#</th><th>Time</th><th>Subject</th><th>Teacher</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(sched.lectures || []).map((l, i) => (
                          <tr key={i}>
                            <td className="fw-semibold">{l.lecture_number}</td>
                            <td>
                              <span className="d-inline-flex align-items-center gap-1">
                                <Clock size={11} className="text-muted" /> {l.start_time} – {l.end_time}
                              </span>
                            </td>
                            <td>{l.subject || '--'}</td>
                            <td className="fw-semibold">{l.lecturer_name}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {overrideDates.length > 0 && (
                    <div className="mt-2 d-flex flex-wrap gap-1.5">
                      {overrideDates.map((d) => (
                        <button
                          key={d}
                          type="button"
                          className="btn btn-xs btn-light border text-warning-emphasis fw-semibold"
                          style={{ fontSize: '10.5px' }}
                          onClick={() => onOpenOverride(sched, d)}
                        >
                          Override: {d}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

export default function BatchLectureScheduleSection({ activeCampus = CAMPUS.MANGALVAR_PETH, isSuperAdmin = false }) {
  const [schedules, setSchedules] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [teachers, setTeachers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [overrideModal, setOverrideModal] = useState(null);
  const [overrideSaving, setOverrideSaving] = useState(false);
  const [overrideError, setOverrideError] = useState('');

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [schedData, subjData, teachData] = await Promise.all([
        curriculumService.getLectureSchedules(),
        curriculumService.getScheduleSubjects().catch(() => []),
        curriculumService.getScheduleTeachers().catch(() => [])
      ]);
      setSchedules(Array.isArray(schedData) ? schedData : []);
      setSubjects(Array.isArray(subjData) ? subjData : []);
      setTeachers(Array.isArray(teachData) ? teachData : []);
    } catch (err) {
      toast.error('Failed to load lecture schedules.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleChanged = async () => {
    await loadAll();
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('sa:schedules-updated'));
    }
  };

  const openOverride = (sched, initialDate = '') => {
    const pickDate = initialDate || (todayISO() >= sched.from_date && todayISO() <= sched.to_date ? todayISO() : sched.from_date);
    const existingOverride = (sched.date_overrides || {})[pickDate];
    const sourceLectures = existingOverride || sched.lectures || [makeBlankLecture(1)];
    setOverrideError('');
    setOverrideModal({
      schedule: sched,
      date: pickDate,
      hasExistingOverride: Boolean(existingOverride),
      lectures: sourceLectures.map((l) => ({
        lecture_number: l.lecture_number,
        start_time: l.start_time || '',
        end_time: l.end_time || '',
        subject: l.subject || '',
        lecturer_id: l.lecturer_id || '',
        lecturer_name: l.lecturer_name || '',
        topic: l.topic || ''
      }))
    });
  };

  const handleSaveOverride = async (e) => {
    e.preventDefault();
    if (!overrideModal) return;
    const { schedule, date, lectures } = overrideModal;
    if (!date || date < schedule.from_date || date > schedule.to_date) {
      setOverrideError(`Date must be between ${schedule.from_date} and ${schedule.to_date}.`);
      return;
    }
    const localErr = validateLocalSchedule(date, date, lectures);
    if (localErr) {
      setOverrideError(localErr);
      return;
    }
    setOverrideSaving(true);
    setOverrideError('');
    try {
      await curriculumService.setScheduleDateOverride(schedule.id, {
        date,
        lectures: lectures.map((l) => ({
          lecture_number: Number(l.lecture_number),
          start_time: l.start_time,
          end_time: l.end_time,
          subject: String(l.subject || '').trim(),
          lecturer_id: l.lecturer_id || null,
          lecturer_name: String(l.lecturer_name || '').trim(),
          topic: String(l.topic || '').trim() || null
        }))
      });
      toast.success(`Saved schedule override for ${date}.`);
      setOverrideModal(null);
      await handleChanged();
    } catch (err) {
      const msg = err.response?.data?.detail || 'Failed to save date override.';
      setOverrideError(msg);
      toast.error(msg);
    } finally {
      setOverrideSaving(false);
    }
  };

  const handleDeleteOverride = async () => {
    if (!overrideModal) return;
    const { schedule, date } = overrideModal;
    setOverrideSaving(true);
    try {
      await curriculumService.deleteScheduleDateOverride(schedule.id, date);
      toast.info(`Reverted ${date} back to the base schedule.`);
      setOverrideModal(null);
      await handleChanged();
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Failed to remove override.');
    } finally {
      setOverrideSaving(false);
    }
  };

  const isMangalSelected = String(activeCampus || '').toLowerCase().includes('mangal');
  const showMangalwarDual = isMangalSelected || activeCampus === 'All';
  const showTarabai = !isMangalSelected || activeCampus === 'All';

  return (
    <div className="d-flex flex-column gap-3">
      <div className="d-flex flex-wrap align-items-center justify-content-between gap-2">
        <div>
          <h4 className="brand-font fw-bold text-sa-charcoal m-0 fs-5 d-flex align-items-center gap-2">
            <Building2 size={19} className="text-sa-primary" />
            <span>Dynamic Lecture Schedule Manager</span>
          </h4>
          <span className="small text-muted">
            Subjects ({subjects.length}) &amp; Teachers ({teachers.length}) loaded live from database • Cross-branch teacher overlap checks enabled
          </span>
        </div>
        {loading && <span className="badge bg-light text-muted border">Syncing schedules...</span>}
      </div>

      {/* Mangalwar Peth: TWO FIXED SIMULTANEOUS SECTIONS (Morning & Afternoon) — NO dropdown */}
      {showMangalwarDual && (
        <div>
          <div className="small fw-bold text-uppercase text-muted mb-2" style={{ fontSize: '11px', letterSpacing: '0.05em' }}>
            Mangalwar Peth — Fixed Morning &amp; Afternoon Batches (Independent Schedules)
          </div>
          <div className="row g-3">
            <div className="col-12 col-xl-6">
              <ScheduleSectionCard
                branch={CAMPUS.MANGALVAR_PETH}
                shift="Morning"
                title="Morning Batch"
                accentColor="#D97706"
                bgTint="#FEF3C7"
                icon={Sun}
                subjects={subjects}
                teachers={teachers}
                schedules={schedules}
                onChanged={handleChanged}
                onOpenOverride={openOverride}
              />
            </div>
            <div className="col-12 col-xl-6">
              <ScheduleSectionCard
                branch={CAMPUS.MANGALVAR_PETH}
                shift="Afternoon"
                title="Afternoon Batch"
                accentColor="#8B1216"
                bgTint="#FEE2E2"
                icon={Sunset}
                subjects={subjects}
                teachers={teachers}
                schedules={schedules}
                onChanged={handleChanged}
                onOpenOverride={openOverride}
              />
            </div>
          </div>
        </div>
      )}

      {/* Tarabai Park: Existing batch structure retained with dynamic lecture scheduling */}
      {showTarabai && (
        <div className="mt-2">
          <div className="small fw-bold text-uppercase text-muted mb-2" style={{ fontSize: '11px', letterSpacing: '0.05em' }}>
            Tarabai Park — Dynamic Batch Lecture Schedule
          </div>
          <ScheduleSectionCard
            branch={CAMPUS.TARABAI_PARK}
            shift={null}
            title="Tarabai Park Lecture Schedule"
            accentColor="#1D4ED8"
            bgTint="#DBEAFE"
            icon={Building2}
            subjects={subjects}
            teachers={teachers}
            schedules={schedules}
            onChanged={handleChanged}
            onOpenOverride={openOverride}
          />
        </div>
      )}

      {/* Specific-Date Schedule Override Modal */}
      {overrideModal && (
        <div className="modal d-block" tabIndex="-1" style={{ backgroundColor: 'rgba(15,23,42,0.55)', zIndex: 1060 }} onClick={() => setOverrideModal(null)}>
          <div className="modal-dialog modal-lg modal-dialog-centered modal-dialog-scrollable" onClick={(e) => e.stopPropagation()}>
            <div className="modal-content border-0 shadow-lg rounded-4">
              <div className="modal-header border-bottom">
                <div>
                  <h6 className="modal-title fw-bold mb-0">
                    Date-Specific Schedule Change — {overrideModal.schedule.branch}
                    {overrideModal.schedule.shift ? ` (${overrideModal.schedule.shift} Batch)` : ''}
                  </h6>
                  <small className="text-muted">
                    Modifies only the selected date inside {overrideModal.schedule.from_date} to {overrideModal.schedule.to_date} without altering other dates.
                  </small>
                </div>
                <button type="button" className="btn btn-sm btn-light rounded-circle p-1" onClick={() => setOverrideModal(null)}>
                  <X size={16} />
                </button>
              </div>
              <form onSubmit={handleSaveOverride} className="modal-body d-flex flex-column gap-3">
                {overrideError && (
                  <div className="alert alert-danger py-2 px-3 small mb-0">{overrideError}</div>
                )}
                <div className="row g-2 align-items-end">
                  <div className="col-12 col-sm-5">
                    <label className="form-label small fw-semibold mb-1">Target Date *</label>
                    <input
                      type="date"
                      className="form-control form-control-sm"
                      min={overrideModal.schedule.from_date}
                      max={overrideModal.schedule.to_date}
                      value={overrideModal.date}
                      onChange={(e) => {
                        const d = e.target.value;
                        const ex = (overrideModal.schedule.date_overrides || {})[d];
                        setOverrideModal((prev) => ({
                          ...prev,
                          date: d,
                          hasExistingOverride: Boolean(ex),
                          lectures: (ex || prev.schedule.lectures || [makeBlankLecture(1)]).map((l) => ({ ...l }))
                        }));
                        setOverrideError('');
                      }}
                      required
                    />
                  </div>
                  <div className="col-12 col-sm-7 text-sm-end">
                    <button
                      type="button"
                      className="btn btn-sm btn-outline-dark fw-semibold d-inline-flex align-items-center gap-1"
                      onClick={() => {
                        const maxN = overrideModal.lectures.reduce((m, l) => Math.max(m, Number(l.lecture_number) || 0), 0);
                        setOverrideModal((prev) => ({ ...prev, lectures: [...prev.lectures, makeBlankLecture(maxN + 1)] }));
                      }}
                    >
                      <Plus size={14} /> Add Lecture
                    </button>
                  </div>
                </div>

                <div className="table-responsive border rounded-3">
                  <table className="table table-sm align-middle mb-0" style={{ fontSize: '12px', minWidth: '580px' }}>
                    <thead className="table-light">
                      <tr>
                        <th style={{ width: '70px' }}>Lec #</th>
                        <th style={{ width: '115px' }}>Start</th>
                        <th style={{ width: '115px' }}>End</th>
                        <th>Subject</th>
                        <th>Teacher</th>
                        <th style={{ width: '50px' }}></th>
                      </tr>
                    </thead>
                    <tbody>
                      {overrideModal.lectures.map((lec, idx) => (
                        <tr key={idx}>
                          <td>
                            <input
                              type="number"
                              min="1"
                              className="form-control form-control-sm"
                              value={lec.lecture_number}
                              onChange={(e) =>
                                setOverrideModal((prev) => ({
                                  ...prev,
                                  lectures: prev.lectures.map((r, i) => (i === idx ? { ...r, lecture_number: e.target.value } : r))
                                }))
                              }
                            />
                          </td>
                          <td>
                            <input
                              type="time"
                              className="form-control form-control-sm"
                              value={lec.start_time}
                              onChange={(e) =>
                                setOverrideModal((prev) => ({
                                  ...prev,
                                  lectures: prev.lectures.map((r, i) => (i === idx ? { ...r, start_time: e.target.value } : r))
                                }))
                              }
                            />
                          </td>
                          <td>
                            <input
                              type="time"
                              className="form-control form-control-sm"
                              value={lec.end_time}
                              onChange={(e) =>
                                setOverrideModal((prev) => ({
                                  ...prev,
                                  lectures: prev.lectures.map((r, i) => (i === idx ? { ...r, end_time: e.target.value } : r))
                                }))
                              }
                            />
                          </td>
                          <td>
                            <select
                              className="form-select form-select-sm"
                              value={lec.subject}
                              onChange={(e) =>
                                setOverrideModal((prev) => ({
                                  ...prev,
                                  lectures: prev.lectures.map((r, i) => (i === idx ? { ...r, subject: e.target.value } : r))
                                }))
                              }
                            >
                              <option value="">-- Subject --</option>
                              {subjects.map((s) => <option key={s} value={s}>{s}</option>)}
                            </select>
                          </td>
                          <td>
                            <select
                              className="form-select form-select-sm"
                              value={lec.lecturer_id || ''}
                              onChange={(e) => {
                                const t = teachers.find((x) => x.id === e.target.value);
                                setOverrideModal((prev) => ({
                                  ...prev,
                                  lectures: prev.lectures.map((r, i) =>
                                    i === idx ? { ...r, lecturer_id: e.target.value, lecturer_name: t ? t.name : '' } : r
                                  )
                                }));
                              }}
                            >
                              <option value="">-- Teacher --</option>
                              {teachers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                            </select>
                          </td>
                          <td className="text-end">
                            <button
                              type="button"
                              className="btn btn-xs btn-outline-danger p-1"
                              onClick={() =>
                                overrideModal.lectures.length > 1 &&
                                setOverrideModal((prev) => ({ ...prev, lectures: prev.lectures.filter((_, i) => i !== idx) }))
                              }
                            >
                              <Trash2 size={12} />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="d-flex flex-wrap justify-content-between gap-2 pt-2 border-top">
                  <div>
                    {overrideModal.hasExistingOverride && (
                      <button type="button" className="btn btn-sm btn-outline-danger" disabled={overrideSaving} onClick={handleDeleteOverride}>
                        Revert Date to Base Schedule
                      </button>
                    )}
                  </div>
                  <div className="d-flex gap-2">
                    <button type="button" className="btn btn-sm btn-light border" onClick={() => setOverrideModal(null)}>Cancel</button>
                    <button type="submit" className="btn btn-sm btn-primary fw-semibold" disabled={overrideSaving} style={{ backgroundColor: '#8B1216', borderColor: '#8B1216' }}>
                      {overrideSaving ? 'Saving...' : 'Save Date Override'}
                    </button>
                  </div>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
