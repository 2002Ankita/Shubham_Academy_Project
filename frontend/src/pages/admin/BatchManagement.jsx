import React, { useState, useEffect, useMemo, useCallback } from 'react';
import Table from '../../components/common/Table';
import Button from '../../components/common/Button';
import Modal from '../../components/common/Modal';
import Input from '../../components/common/Input';
import {
  Plus,
  Trash2,
  Building,
  Building2,
  Layers,
  Lock,
  Sparkles,
  Sun,
  Sunset,
  Calendar,
  Edit3,
  AlertCircle,
  Save
} from 'lucide-react';
import { toast } from 'react-toastify';
import batchService from '../../services/batchService';
import teacherService from '../../services/teacherService';
import curriculumService from '../../services/curriculumService';
import { useConfirm } from '../../context/ConfirmContext';
import { useAuth } from '../../hooks/useAuth';
import { getUserBranch, filterBatchesByBranch, CAMPUS } from '../../utils/branchUtils';
import {
  expandDaysList,
  ALL_STANDARD_WEEKDAYS
} from '../../utils/timeScheduleUtils';

const todayISO = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};

const toMinutes = (hhmm) => {
  if (!hhmm || !String(hhmm).includes(':')) return null;
  const [h, m] = String(hhmm).trim().split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return null;
  return h * 60 + m;
};

const formatTime12h = (hhmm) => {
  if (!hhmm || !String(hhmm).includes(':')) return hhmm || '';
  const m = String(hhmm).trim().match(/^(\d{1,2}):(\d{2})(?:\s*(AM|PM))?$/i);
  if (!m) return hhmm;
  let h = Number(m[1]);
  const mins = m[2];
  if (m[3]) return `${String(h).padStart(2, '0')}:${mins} ${m[3].toUpperCase()}`;
  const meridiem = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${String(h12).padStart(2, '0')}:${mins} ${meridiem}`;
};

const parse24hToParts = (hhmm) => {
  if (!hhmm || !String(hhmm).includes(':')) return { hour: '', minute: '00', meridiem: 'AM' };
  const [hStr, mStr] = String(hhmm).trim().split(':');
  const h = Number(hStr);
  if (Number.isNaN(h)) return { hour: '', minute: '00', meridiem: 'AM' };
  const meridiem = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return { hour: String(h12).padStart(2, '0'), minute: String(mStr || '00').slice(0, 2).padStart(2, '0'), meridiem };
};

const partsTo24h = (hour12, minute, meridiem) => {
  if (!hour12) return '';
  let h = Number(hour12);
  const m = String(minute || '00').padStart(2, '0');
  const mer = String(meridiem || 'AM').toUpperCase();
  if (mer === 'PM' && h < 12) h += 12;
  if (mer === 'AM' && h === 12) h = 0;
  return `${String(h).padStart(2, '0')}:${m}`;
};

const HOUR_OPTIONS = ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12'];
const MIN_OPTIONS = ['00', '05', '10', '15', '20', '25', '30', '35', '40', '45', '50', '55'];

function TimePicker12h({ value, onChange, defaultMeridiem = 'AM' }) {
  const parsed = parse24hToParts(value);
  const hour = parsed.hour;
  const minute = parsed.minute || '00';
  const meridiem = hour ? parsed.meridiem : defaultMeridiem;

  const emit = (nextH, nextM, nextMer) => {
    if (!nextH) {
      onChange('');
      return;
    }
    onChange(partsTo24h(nextH, nextM, nextMer));
  };

  return (
    <div className="d-flex align-items-center gap-1 flex-nowrap">
      <select
        className="form-select form-select-sm sa-time-select"
        style={{ width: '54px' }}
        value={hour}
        onChange={(e) => emit(e.target.value, minute, meridiem)}
        aria-label="Hour"
      >
        <option value="">HH</option>
        {HOUR_OPTIONS.map((h) => (
          <option key={h} value={h}>{h}</option>
        ))}
      </select>
      <span className="fw-bold text-muted" style={{ fontSize: '11px' }}>:</span>
      <select
        className="form-select form-select-sm sa-time-select"
        style={{ width: '52px' }}
        value={minute}
        onChange={(e) => emit(hour, e.target.value, meridiem)}
        aria-label="Minute"
      >
        {MIN_OPTIONS.map((m) => (
          <option key={m} value={m}>{m}</option>
        ))}
      </select>
      <select
        className="form-select form-select-sm sa-time-select fw-semibold"
        style={{ width: '56px' }}
        value={meridiem}
        onChange={(e) => emit(hour, minute, e.target.value)}
        aria-label="AM or PM"
      >
        <option value="AM">AM</option>
        <option value="PM">PM</option>
      </select>
    </div>
  );
}

const makeBlankLecture = (num) => ({
  lecture_number: num,
  start_time: '',
  end_time: '',
  subject: '',
  lecturer_id: '',
  lecturer_name: '',
  topic: ''
});

const makeBlankSection = (branch = CAMPUS.MANGALVAR_PETH, standard = '11th Science', section = 'PCM', shift = null) => ({
  scheduleId: null,
  standard,
  section,
  room: String(branch || '').toLowerCase().includes('mangal')
    ? (shift === 'Afternoon' ? 'Hall 2 (Mangalwar Peth)' : 'Hall 1 (Mangalwar Peth)')
    : 'Room 101 (Tarabai Park)',
  from_date: todayISO(),
  to_date: todayISO(),
  days: [...ALL_STANDARD_WEEKDAYS],
  lectures: [makeBlankLecture(1)]
});

const computeBatchName = (branch, standard, section, shift = null) => {
  const is12th = String(standard || '').includes('12');
  const std = is12th ? '12th' : '11th';
  const sec = String(section || 'PCM').toLowerCase().trim();
  const isMP = String(branch || '').toLowerCase().includes('mangal');
  const base = isMP ? `${std} ${sec} Mangalwar Peth` : `${std} ${sec} Tarabai Park`;
  return shift ? `${base} (${shift} Batch)` : base;
};

function validateSection(label, sec) {
  if (!sec.from_date || !sec.to_date) return `${label}: Please select both From Date and To Date.`;
  if (sec.from_date > sec.to_date) return `${label}: From Date cannot be later than To Date.`;
  if (!sec.lectures || sec.lectures.length === 0) return `${label}: Add at least one lecture.`;
  const seen = new Set();
  const timed = [];
  for (const lec of sec.lectures) {
    const num = Number(lec.lecture_number);
    if (!num || num < 1) return `${label}: Valid Lecture Number (>= 1) is required.`;
    if (seen.has(num)) return `${label}: Duplicate Lecture Number ${num}.`;
    seen.add(num);
    if (!lec.start_time || !lec.end_time) return `${label} • Lecture ${num}: Start Time and End Time are required.`;
    const s = toMinutes(lec.start_time);
    const e = toMinutes(lec.end_time);
    if (s === null || e === null || s >= e) return `${label} • Lecture ${num}: End Time must be after Start Time.`;
    if (!String(lec.subject || '').trim()) return `${label} • Lecture ${num}: Please select a Subject.`;
    if (!String(lec.lecturer_name || '').trim()) return `${label} • Lecture ${num}: Please select a Teacher.`;
    timed.push({ num, s, e, lec });
  }
  timed.sort((a, b) => a.s - b.s || a.e - b.e);
  for (let i = 1; i < timed.length; i += 1) {
    if (timed[i].s < timed[i - 1].e) {
      return `${label}: Lecture ${timed[i - 1].num} (${timed[i - 1].lec.start_time}–${timed[i - 1].lec.end_time}) overlaps with Lecture ${timed[i].num} (${timed[i].lec.start_time}–${timed[i].lec.end_time}).`;
    }
  }
  return null;
}

function checkMorningAfternoonTeacherOverlap(morningSec, afternoonSec) {
  if (!(morningSec.from_date <= afternoonSec.to_date && afternoonSec.from_date <= morningSec.to_date)) {
    return null;
  }
  for (const ml of morningSec.lectures || []) {
    const ms = toMinutes(ml.start_time);
    const me = toMinutes(ml.end_time);
    if (ms === null || me === null) continue;
    for (const al of afternoonSec.lectures || []) {
      const as = toMinutes(al.start_time);
      const ae = toMinutes(al.end_time);
      if (as === null || ae === null) continue;
      const sameId = ml.lecturer_id && al.lecturer_id && ml.lecturer_id === al.lecturer_id;
      const sameName =
        String(ml.lecturer_name || '').trim().toLowerCase() &&
        String(ml.lecturer_name || '').trim().toLowerCase() === String(al.lecturer_name || '').trim().toLowerCase();
      if ((sameId || sameName) && ms < ae && as < me) {
        return `Teacher conflict between Morning & Afternoon Batch: ${ml.lecturer_name} is assigned to Morning Lec #${ml.lecture_number} (${ml.start_time}–${ml.end_time}) and Afternoon Lec #${al.lecture_number} (${al.start_time}–${al.end_time}).`;
      }
    }
  }
  return null;
}

function ModalScheduleBlock({
  branch,
  shift = null,
  title,
  accentColor,
  bgTint,
  icon: Icon,
  section,
  setSection,
  subjects,
  teachers,
  onSaveSingle,
  onDeleteSingle,
  savingSingle,
  showSectionSave
}) {
  const [editingIdx, setEditingIdx] = useState(null);
  const autoName = computeBatchName(branch, section.standard || '11th Science', section.section || 'PCM', shift);

  const updateLecture = (idx, field, value) => {
    setSection((prev) => ({
      ...prev,
      lectures: prev.lectures.map((row, i) => {
        if (i !== idx) return row;
        if (field === 'lecturer_id') {
          const matched = teachers.find((t) => t.id === value);
          return { ...row, lecturer_id: value, lecturer_name: matched ? matched.name : '' };
        }
        return { ...row, [field]: value };
      })
    }));
  };

  const addLecture = () => {
    const maxN = (section.lectures || []).reduce((m, l) => Math.max(m, Number(l.lecture_number) || 0), 0);
    setSection((prev) => ({ ...prev, lectures: [...prev.lectures, makeBlankLecture(maxN + 1)] }));
    setEditingIdx(section.lectures.length);
  };

  const removeLecture = (idx) => {
    if (section.lectures.length <= 1) {
      toast.info('At least one lecture is required.');
      return;
    }
    setSection((prev) => ({ ...prev, lectures: prev.lectures.filter((_, i) => i !== idx) }));
    if (editingIdx === idx) setEditingIdx(null);
  };

  return (
    <div className="p-3 rounded-3 border bg-white d-flex flex-column gap-2.5" style={{ borderTop: `3.5px solid ${accentColor}` }}>
      <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 pb-2 border-bottom">
        <div className="d-flex align-items-center gap-2">
          <div className="rounded-2 d-flex align-items-center justify-content-center" style={{ width: '30px', height: '30px', backgroundColor: bgTint, color: accentColor }}>
            <Icon size={16} />
          </div>
          <div>
            <div className="fw-bold text-sa-charcoal" style={{ fontSize: '13.5px' }}>{title}</div>
            <div className="text-muted" style={{ fontSize: '10.5px' }}>
              {section.scheduleId ? 'Saved schedule linked (Update/Delete available)' : 'Independent date range & dynamic lectures'}
            </div>
          </div>
        </div>
        {showSectionSave && (
          <div className="d-flex flex-wrap gap-1.5">
            <button
              type="button"
              disabled={savingSingle}
              onClick={onSaveSingle}
              className="btn btn-xs text-white fw-semibold d-inline-flex align-items-center gap-1 px-2.5"
              style={{ backgroundColor: accentColor, fontSize: '11px' }}
            >
              <Save size={11} />
              <span>{section.scheduleId ? `Update ${title}` : `Save ${title}`}</span>
            </button>
            {section.scheduleId && (
              <button
                type="button"
                disabled={savingSingle}
                onClick={onDeleteSingle}
                className="btn btn-xs btn-outline-danger d-inline-flex align-items-center gap-1"
                style={{ fontSize: '11px' }}
              >
                <Trash2 size={11} /> Delete
              </button>
            )}
          </div>
        )}
      </div>

      {/* Independent Class / Standard, Section (Stream), Lecture Hall & Auto-Fixed Batch Name */}
      <div className="row g-2">
        <div className="col-6 col-md-4">
          <label className="form-label small fw-semibold mb-1" style={{ fontSize: '11.5px' }}>Class / Standard *</label>
          <select
            className="form-select form-select-sm"
            value={section.standard || '11th Science'}
            onChange={(e) => setSection((prev) => ({ ...prev, standard: e.target.value }))}
          >
            <option value="11th Science">11th Science</option>
            <option value="12th Science">12th Science</option>
          </select>
        </div>
        <div className="col-6 col-md-4">
          <label className="form-label small fw-semibold mb-1" style={{ fontSize: '11.5px' }}>Section (Stream) *</label>
          <select
            className="form-select form-select-sm"
            value={section.section || 'PCM'}
            onChange={(e) => setSection((prev) => ({ ...prev, section: e.target.value }))}
          >
            <option value="PCM">PCM</option>
            <option value="PCB">PCB</option>
            <option value="PCMB">PCMB</option>
          </select>
        </div>
        <div className="col-12 col-md-4">
          <label className="form-label small fw-semibold mb-1" style={{ fontSize: '11.5px' }}>Lecture Hall *</label>
          <input
            type="text"
            className="form-control form-control-sm"
            value={section.room || ''}
            placeholder={shift === 'Afternoon' ? 'Hall 2 (Mangalwar Peth)' : 'Hall 1 (Mangalwar Peth)'}
            onChange={(e) => setSection((prev) => ({ ...prev, room: e.target.value }))}
          />
        </div>
        <div className="col-12">
          <div className="input-group input-group-sm">
            <span className="input-group-text bg-light fw-semibold text-muted" style={{ fontSize: '11px' }}>
              Batch Name
            </span>
            <input
              type="text"
              className="form-control form-control-sm bg-light fw-bold"
              style={{ color: accentColor }}
              value={autoName}
              readOnly
            />
            <span className="input-group-text bg-light text-muted">
              <Lock size={12} />
            </span>
          </div>
        </div>
      </div>

      {/* From Date & To Date */}
      <div className="row g-2">
        <div className="col-6">
          <label className="form-label small fw-semibold mb-1 d-flex align-items-center gap-1" style={{ fontSize: '11.5px' }}>
            <Calendar size={11} /> From Date *
          </label>
          <input
            type="date"
            className="form-control form-control-sm"
            value={section.from_date || ''}
            onChange={(e) => setSection((prev) => ({ ...prev, from_date: e.target.value }))}
          />
        </div>
        <div className="col-6">
          <label className="form-label small fw-semibold mb-1 d-flex align-items-center gap-1" style={{ fontSize: '11.5px' }}>
            <Calendar size={11} /> To Date *
          </label>
          <input
            type="date"
            className="form-control form-control-sm"
            min={section.from_date || undefined}
            value={section.to_date || ''}
            onChange={(e) => setSection((prev) => ({ ...prev, to_date: e.target.value }))}
          />
        </div>
      </div>

      {/* Independent Batch Schedule Days for this Section */}
      <div>
        <label className="form-label small fw-semibold text-sa-charcoal mb-1 d-flex justify-content-between align-items-center" style={{ fontSize: '11.5px' }}>
          <span>{title} — Schedule Days *</span>
          <span className="small text-muted" style={{ fontSize: '10.5px' }}>
            Active: <strong>{(section.days || []).length} days/week</strong>
          </span>
        </label>
        <div className="d-flex flex-wrap gap-1.5 mb-1.5">
          {[
            { label: 'All Weekdays (Mon – Sat)', value: 'ALL', days: ALL_STANDARD_WEEKDAYS },
            { label: 'Tue, Thu, Sat (TTS)', value: 'TTS', days: ['Tuesday', 'Thursday', 'Saturday'] },
            { label: 'Mon, Wed, Fri (MWF)', value: 'MWF', days: ['Monday', 'Wednesday', 'Friday'] }
          ].map((preset) => {
            const currentDays = Array.isArray(section.days) ? section.days : [];
            const isSelected = currentDays.length === preset.days.length && preset.days.every((d) => currentDays.includes(d));
            return (
              <button
                key={preset.value}
                type="button"
                onClick={() => setSection((prev) => ({ ...prev, days: [...preset.days] }))}
                className="btn btn-xs px-2 py-0.5 rounded-pill fw-semibold"
                style={{
                  fontSize: '10.5px',
                  backgroundColor: isSelected ? accentColor : '#F1F5F9',
                  color: isSelected ? '#FFFFFF' : '#475569',
                  border: isSelected ? `1px solid ${accentColor}` : '1px solid #E2E8F0'
                }}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
        <div className="d-flex flex-wrap gap-1 p-1.5 bg-light rounded-2 border">
          {['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].map((day) => {
            const active = Array.isArray(section.days) && section.days.includes(day);
            return (
              <button
                key={day}
                type="button"
                onClick={() => {
                  setSection((prev) => {
                    const current = Array.isArray(prev.days) ? [...prev.days] : [...ALL_STANDARD_WEEKDAYS];
                    const idx = current.indexOf(day);
                    if (idx >= 0) {
                      if (current.length > 1) current.splice(idx, 1);
                    } else {
                      current.push(day);
                    }
                    return { ...prev, days: current };
                  });
                }}
                className="btn btn-xs px-2 py-0.5 rounded-2 fw-medium"
                style={{
                  fontSize: '10.5px',
                  backgroundColor: active ? bgTint : '#FFFFFF',
                  color: active ? accentColor : '#64748B',
                  border: active ? `1px solid ${accentColor}` : '1px solid #CBD5E1'
                }}
              >
                {day.substring(0, 3)}
              </button>
            );
          })}
        </div>
      </div>

      {/* Dynamic Lectures Table */}
      <div className="table-responsive border rounded-2">
        <table className="table table-sm align-middle mb-0" style={{ fontSize: '12px', minWidth: '890px' }}>
          <thead className="table-light">
            <tr>
              <th style={{ width: '64px' }}>Lec #</th>
              <th style={{ width: '192px' }}>Start Time (AM/PM)</th>
              <th style={{ width: '192px' }}>End Time (AM/PM)</th>
              <th style={{ minWidth: '150px' }}>Subject</th>
              <th style={{ minWidth: '185px' }}>Teacher Name</th>
              <th className="text-end" style={{ width: '80px' }}>Action</th>
            </tr>
          </thead>
          <tbody>
            {section.lectures.map((lec, idx) => (
              <tr key={idx} className={editingIdx === idx ? 'table-warning-subtle' : ''}>
                <td>
                  <input
                    type="number"
                    min="1"
                    className="form-control form-control-sm px-1.5"
                    value={lec.lecture_number}
                    onChange={(e) => updateLecture(idx, 'lecture_number', e.target.value)}
                  />
                </td>
                <td>
                  <TimePicker12h
                    value={lec.start_time}
                    defaultMeridiem={String(title || '').toLowerCase().includes('afternoon') ? 'PM' : 'AM'}
                    onChange={(val) => updateLecture(idx, 'start_time', val)}
                  />
                </td>
                <td>
                  <TimePicker12h
                    value={lec.end_time}
                    defaultMeridiem={String(title || '').toLowerCase().includes('afternoon') ? 'PM' : 'AM'}
                    onChange={(val) => updateLecture(idx, 'end_time', val)}
                  />
                </td>
                <td>
                  <select
                    className="form-select form-select-sm"
                    value={lec.subject}
                    onChange={(e) => updateLecture(idx, 'subject', e.target.value)}
                  >
                    <option value="">-- Subject --</option>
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
                    onChange={(e) => updateLecture(idx, 'lecturer_id', e.target.value)}
                  >
                    <option value="">-- Teacher --</option>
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
                      title="Edit Lecture"
                      onClick={() => setEditingIdx(editingIdx === idx ? null : idx)}
                    >
                      <Edit3 size={11} />
                    </button>
                    <button
                      type="button"
                      className="btn btn-xs btn-outline-danger p-1"
                      title="Delete Lecture"
                      onClick={() => removeLecture(idx)}
                    >
                      <Trash2 size={11} />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div>
        <button
          type="button"
          className="btn btn-xs btn-outline-dark fw-semibold d-inline-flex align-items-center gap-1 px-2.5 py-1"
          onClick={addLecture}
        >
          <Plus size={12} /> Add Lecture
        </button>
      </div>
    </div>
  );
}

export default function BatchManagement() {
  const { user } = useAuth();
  const { confirm } = useConfirm();

  const isSuperAdmin = (user?.role || '').toLowerCase().includes('super');
  const rawBranch = getUserBranch(user) || user?.branch;
  const userBranch = rawBranch
    ? (rawBranch.toLowerCase().includes('mangal') ? CAMPUS.MANGALVAR_PETH : CAMPUS.TARABAI_PARK)
    : CAMPUS.TARABAI_PARK;

  const [selectedCampus, setSelectedCampus] = useState(isSuperAdmin ? 'All' : userBranch);
  const effectiveCampus = isSuperAdmin ? selectedCampus : userBranch;

  const [batches, setBatches] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [teachers, setTeachers] = useState([]);
  const [allSchedules, setAllSchedules] = useState([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [savingShift, setSavingShift] = useState(null);
  const [modalError, setModalError] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingBatch, setEditingBatch] = useState(null);

  const [formData, setFormData] = useState({
    name: '',
    standard: '11th Science',
    section: 'PCM',
    branch: userBranch,
    room: '',
    days: ALL_STANDARD_WEEKDAYS
  });

  // Independent schedule states inside modal:
  // Mangalwar Peth -> BOTH Morning Batch & Afternoon Batch visible simultaneously (each with own Standard, Stream, Hall, Name, Dates, Days & Lectures)
  // Tarabai Park -> Single dynamic schedule state
  const [morningSec, setMorningSec] = useState(makeBlankSection(CAMPUS.MANGALVAR_PETH, '11th Science', 'PCM', 'Morning'));
  const [afternoonSec, setAfternoonSec] = useState(makeBlankSection(CAMPUS.MANGALVAR_PETH, '11th Science', 'PCMB', 'Afternoon'));
  const [tarabaiSec, setTarabaiSec] = useState(makeBlankSection(CAMPUS.TARABAI_PARK, '11th Science', 'PCM', null));

  const getAutoBatchName = (branch, standard, section) => {
    const is12th = String(standard || '').includes('12');
    const std = is12th ? '12th' : '11th';
    const sec = String(section || 'PCM').toLowerCase().trim();
    const isMP = String(branch || '').toLowerCase().includes('mangal');
    return isMP ? `${std} ${sec} Mangalwar Peth` : `${std} ${sec} Tarabai Park`;
  };

  const getAcademicBatchLabel = (standard, section) => {
    const is12th = String(standard || '').includes('12');
    return `${is12th ? '12th' : '11th'} ${String(section || 'PCM').toUpperCase()}`;
  };

  const fetchBatches = useCallback(async () => {
    try {
      setLoading(true);
      const branchParam = isSuperAdmin ? selectedCampus : userBranch;
      const [batchData, subjData, teachData, schedData] = await Promise.all([
        batchService.getBatches({ branch: branchParam }),
        curriculumService.getScheduleSubjects().catch(() => []),
        curriculumService.getScheduleTeachers().catch(() => []),
        curriculumService.getLectureSchedules().catch(() => [])
      ]);
      const safeBatches = Array.isArray(batchData) ? batchData : [];
      setBatches(safeBatches);

      if (Array.isArray(subjData) && subjData.length > 0) {
        setSubjects(subjData);
      } else {
        // Derive unique subjects dynamically from existing DB batches & topics (no hardcoded list)
        const subjMap = new Map();
        const addSubj = (raw) => {
          if (!raw) return;
          String(raw).split(/[,/&]+/).forEach((part) => {
            const clean = part.replace(/\s+/g, ' ').trim();
            if (clean && clean.length >= 2 && !['all', 'general', 'none', 'n/a', 'tbd'].includes(clean.toLowerCase())) {
              if (!subjMap.has(clean.toLowerCase())) subjMap.set(clean.toLowerCase(), clean);
            }
          });
        };
        safeBatches.forEach((b) => {
          addSubj(b.subject);
          if (Array.isArray(b.timetable)) b.timetable.forEach((slot) => addSubj(slot?.subject));
        });
        const tdList = await curriculumService.getTopicDurations?.().catch(() => []) || [];
        if (Array.isArray(tdList)) tdList.forEach((td) => addSubj(td?.subject));
        setSubjects(Array.from(subjMap.values()).sort((a, b) => a.localeCompare(b)));
      }
      if (Array.isArray(teachData) && teachData.length > 0) {
        setTeachers(teachData);
      } else {
        const fallbackTeachers = await teacherService.getAll().catch(() => []);
        setTeachers(
          (Array.isArray(fallbackTeachers) ? fallbackTeachers : []).map((t) => ({
            id: t.id || t._id || '',
            name: t.full_name || t.name || '',
            subject: t.subject || '',
            branch: t.branch || ''
          })).filter((t) => t.name)
        );
      }
      setAllSchedules(Array.isArray(schedData) ? schedData : []);
    } catch (err) {
      toast.error('Failed to load batches', { toastId: 'load-batches-error' });
    } finally {
      setLoading(false);
    }
  }, [isSuperAdmin, selectedCampus, userBranch]);

  useEffect(() => {
    fetchBatches();
  }, [fetchBatches]);

  const mpCount = useMemo(() => filterBatchesByBranch(batches, CAMPUS.MANGALVAR_PETH).length, [batches]);
  const tpCount = useMemo(() => filterBatchesByBranch(batches, CAMPUS.TARABAI_PARK).length, [batches]);

  const displayedBatches = useMemo(() => {
    if (!isSuperAdmin) return filterBatchesByBranch(batches, userBranch);
    if (!effectiveCampus || effectiveCampus === 'All') return batches;
    return filterBatchesByBranch(batches, effectiveCampus);
  }, [batches, effectiveCampus, isSuperAdmin, userBranch]);

  const isModalMangal = String(formData.branch || '').toLowerCase().includes('mangal');

  const handleSectionOrStandardChange = (field, value) => {
    setFormData((prev) => {
      const nextStd = field === 'standard' ? value : prev.standard;
      const nextSec = field === 'section' ? value : prev.section;
      return {
        ...prev,
        [field]: value,
        name: getAutoBatchName(prev.branch, nextStd, nextSec)
      };
    });
  };

  const handleBranchChange = (newBranch) => {
    const autoName = getAutoBatchName(newBranch, formData.standard, formData.section);
    const defaultRoom = newBranch.toLowerCase().includes('mangal')
      ? 'Hall 1 (Mangalwar Peth)'
      : 'Room 101 (Tarabai Park)';
    setFormData((prev) => ({
      ...prev,
      branch: newBranch,
      name: autoName,
      room: defaultRoom
    }));
    if (editingBatch) {
      loadMatchingSchedulesIntoModal(newBranch, formData.standard, formData.section);
    } else {
      setMorningSec(makeBlankSection(newBranch, formData.standard, 'PCM', 'Morning'));
      setAfternoonSec(makeBlankSection(newBranch, formData.standard, 'PCMB', 'Afternoon'));
      setTarabaiSec(makeBlankSection(newBranch, formData.standard, formData.section || 'PCM', null));
    }
    setModalError('');
  };

  const loadMatchingSchedulesIntoModal = (targetBranch, std, sec) => {
    const batchLabel = getAcademicBatchLabel(std, sec).toLowerCase();
    const isMP = String(targetBranch || '').toLowerCase().includes('mangal');
    const branchSchedules = (allSchedules || []).filter((s) => {
      const sMP = String(s.branch || '').toLowerCase().includes('mangal');
      if (sMP !== isMP) return false;
      const sb = String(s.batch || '').toLowerCase().trim();
      return !sb || sb === batchLabel;
    });

    const toSec = (s, defaultShift, defaultRoom) =>
      s
        ? {
            scheduleId: s.id,
            standard: s.standard || (String(s.batch || '').includes('12') ? '12th Science' : '11th Science'),
            section: String(s.batch || '').toUpperCase().includes('PCMB') ? 'PCMB' : String(s.batch || '').toUpperCase().includes('PCB') ? 'PCB' : 'PCM',
            room: defaultRoom,
            from_date: s.from_date || todayISO(),
            to_date: s.to_date || todayISO(),
            days: Array.isArray(s.days) && s.days.length > 0 ? expandDaysList(s.days) : [...ALL_STANDARD_WEEKDAYS],
            lectures:
              Array.isArray(s.lectures) && s.lectures.length > 0
                ? s.lectures.map((l) => ({
                    lecture_number: l.lecture_number,
                    start_time: l.start_time || '',
                    end_time: l.end_time || '',
                    subject: l.subject || '',
                    lecturer_id: l.lecturer_id || '',
                    lecturer_name: l.lecturer_name || '',
                    topic: l.topic || ''
                  }))
                : [makeBlankLecture(1)]
          }
        : makeBlankSection(targetBranch, std, sec, defaultShift);

    if (isMP) {
      setMorningSec(toSec(branchSchedules.find((s) => String(s.shift || '').toLowerCase() === 'morning'), 'Morning', 'Hall 1 (Mangalwar Peth)'));
      setAfternoonSec(toSec(branchSchedules.find((s) => String(s.shift || '').toLowerCase() === 'afternoon'), 'Afternoon', 'Hall 2 (Mangalwar Peth)'));
    } else {
      setTarabaiSec(toSec(branchSchedules[0], null, 'Room 101 (Tarabai Park)'));
    }
  };

  const openCreateModal = () => {
    const targetBranch = isSuperAdmin
      ? (selectedCampus !== 'All' ? selectedCampus : (userBranch || CAMPUS.MANGALVAR_PETH))
      : (userBranch || CAMPUS.MANGALVAR_PETH);
    const defaultStd = '11th Science';
    const defaultSec = 'PCM';
    setFormData({
      name: getAutoBatchName(targetBranch, defaultStd, defaultSec),
      standard: defaultStd,
      section: defaultSec,
      branch: targetBranch,
      room: targetBranch.toLowerCase().includes('mangal')
        ? 'Hall 1 (Mangalwar Peth)'
        : 'Room 101 (Tarabai Park)',
      days: ALL_STANDARD_WEEKDAYS
    });
    setMorningSec(makeBlankSection(targetBranch, defaultStd, 'PCM', 'Morning'));
    setAfternoonSec(makeBlankSection(targetBranch, defaultStd, 'PCMB', 'Afternoon'));
    setTarabaiSec(makeBlankSection(targetBranch, defaultStd, 'PCM', null));
    setModalError('');
    setEditingBatch(null);
    setModalOpen(true);
  };

  const handleEdit = (batch) => {
    const rawBr = batch.branch || batch.name || '';
    const batchBranch = rawBr.toLowerCase().includes('mangal') ? CAMPUS.MANGALVAR_PETH : CAMPUS.TARABAI_PARK;
    const std = batch.standard || (String(batch.name || '').includes('12') ? '12th Science' : '11th Science');
    const nameLower = String(batch.name || '').toLowerCase();
    let sec = 'PCM';
    if (nameLower.includes('pcmb')) sec = 'PCMB';
    else if (nameLower.includes('pcb')) sec = 'PCB';
    else if (batch.section) sec = batch.section;

    setFormData({
      name: batch.name || getAutoBatchName(batchBranch, std, sec),
      standard: std,
      section: sec,
      branch: batchBranch,
      room: batch.room || '',
      days: expandDaysList(batch.days || ALL_STANDARD_WEEKDAYS)
    });
    loadMatchingSchedulesIntoModal(batchBranch, std, sec);
    setModalError('');
    setEditingBatch(batch);
    setModalOpen(true);
  };

  const hasSectionData = (sec) =>
    Array.isArray(sec?.lectures) &&
    sec.lectures.some(
      (l) => String(l.start_time || '').trim() || String(l.end_time || '').trim() || String(l.subject || '').trim() || String(l.lecturer_name || '').trim()
    );

  const getShiftBatchName = (baseName, shift) => {
    const clean = String(baseName || '').replace(/\s*\((Morning|Afternoon)(\s+Batch)?\)\s*$/i, '').trim();
    if (!shift) return clean;
    return `${clean} (${shift} Batch)`;
  };

  const upsertShiftBatch = async (shift, secState) => {
    const secStd = secState.standard || formData.standard || '11th Science';
    const secStream = secState.section || formData.section || 'PCM';
    const batchLabel = getAcademicBatchLabel(secStd, secStream);
    const stdNum = String(secStd).includes('12') ? '12' : '11';
    const branchCode = isModalMangal ? 'MP' : 'TP';
    const shiftSuffix = shift ? `-${shift.toUpperCase()}` : '';
    const code = `${stdNum}-${secStream}-${branchCode}${shiftSuffix}`;
    const shiftBatchName = computeBatchName(formData.branch, secStd, secStream, shift);
    const lecList = (secState.lectures || []).map((l) => ({
      ...l,
      ...(shift ? { shift } : {}),
      days: expandDaysList(secState.days && secState.days.length > 0 ? secState.days : ALL_STANDARD_WEEKDAYS),
      from_date: secState.from_date,
      to_date: secState.to_date
    }));
    const uniqueSubjects = [...new Set(lecList.map((l) => l.subject).filter(Boolean))].join(', ');
    const uniqueTeachers = [...new Set(lecList.map((l) => l.lecturer_name).filter(Boolean))].join(', ');
    const sortedTimes = [...lecList].sort((a, b) => (toMinutes(a.start_time) || 0) - (toMinutes(b.start_time) || 0));
    const firstStart = sortedTimes[0]?.start_time || '';
    const lastEnd = sortedTimes[sortedTimes.length - 1]?.end_time || '';
    const timeSummary = firstStart && lastEnd
      ? `${formatTime12h(firstStart)} – ${formatTime12h(lastEnd)} (${lecList.length} lec)`
      : `${lecList.length} lecture(s)`;
    const activeDays = expandDaysList(secState.days && secState.days.length > 0 ? secState.days : ALL_STANDARD_WEEKDAYS);

    const payload = {
      name: shiftBatchName,
      standard: secStd,
      subject: uniqueSubjects || batchLabel,
      room: secState.room || formData.room || (isModalMangal ? (shift === 'Afternoon' ? 'Hall 2 (Mangalwar Peth)' : 'Hall 1 (Mangalwar Peth)') : 'Room 101 (Tarabai Park)'),
      time: timeSummary,
      date: `${secState.from_date} to ${secState.to_date}`,
      teacher_name: uniqueTeachers,
      days: activeDays,
      timetable: lecList,
      batch_name: code,
      class_code: code,
      branch: formData.branch
    };

    const existingForShift = (editingBatch && (
      (!shift) ||
      String(editingBatch.name || '').toLowerCase().includes(`(${shift.toLowerCase()}`) ||
      String(editingBatch.class_code || '').toUpperCase().endsWith(`-${shift.toUpperCase()}`)
    ))
      ? editingBatch
      : batches.find(
          (b) =>
            String(b.name || '').trim().toLowerCase() === shiftBatchName.toLowerCase() ||
            String(b.class_code || '').toUpperCase() === code.toUpperCase()
        );

    const existingId = existingForShift?.id || existingForShift?._id;
    if (existingId) {
      await batchService.updateBatch(existingId, payload);
    } else {
      await batchService.createBatch(payload);
    }
    return shiftBatchName;
  };

  const saveSingleLectureSchedule = async (shift, secState, setSecState, alsoSaveBatch = true) => {
    const label = shift ? `${shift} Batch` : 'Tarabai Park Schedule';
    const err = validateSection(label, secState);
    if (err) {
      setModalError(err);
      toast.error(err);
      return null;
    }
    setSavingShift(shift || 'TP');
    setModalError('');
    try {
      const secStd = secState.standard || formData.standard || '11th Science';
      const secStream = secState.section || formData.section || 'PCM';
      const batchLabel = getAcademicBatchLabel(secStd, secStream);
      const payload = {
        title: shift ? `${formData.branch} — ${shift} Batch (${batchLabel})` : `${formData.branch} — ${batchLabel}`,
        branch: formData.branch,
        shift: shift || null,
        standard: secStd,
        batch: batchLabel,
        from_date: secState.from_date,
        to_date: secState.to_date,
        days: expandDaysList(secState.days && secState.days.length > 0 ? secState.days : ALL_STANDARD_WEEKDAYS),
        lectures: secState.lectures.map((l) => ({
          lecture_number: Number(l.lecture_number),
          start_time: l.start_time,
          end_time: l.end_time,
          subject: String(l.subject || '').trim(),
          lecturer_id: l.lecturer_id || null,
          lecturer_name: String(l.lecturer_name || '').trim(),
          topic: String(l.topic || '').trim() || null
        }))
      };
      const saved = secState.scheduleId
        ? await curriculumService.updateLectureSchedule(secState.scheduleId, payload)
        : await curriculumService.createLectureSchedule(payload);
      setSecState((prev) => ({ ...prev, scheduleId: saved.id }));
      if (alsoSaveBatch) {
        const savedName = await upsertShiftBatch(shift, secState);
        toast.success(`${savedName} saved independently!`);
      }
      window.dispatchEvent(new CustomEvent('sa:schedules-updated'));
      await fetchBatches();
      return saved;
    } catch (e) {
      const detail = e.response?.data?.detail || e.message || `Failed to save ${label}.`;
      setModalError(detail);
      toast.error(detail);
      return null;
    } finally {
      setSavingShift(null);
    }
  };

  const deleteSingleLectureSchedule = async (shift, secState, setSecState) => {
    if (!secState.scheduleId) return;
    const label = shift ? `${shift} Batch` : 'Tarabai Park Schedule';
    const ok = await confirm({
      title: `Delete ${label}`,
      message: `Remove this ${label} schedule (${secState.from_date} to ${secState.to_date})?`,
      confirmText: 'Delete',
      cancelText: 'Cancel',
      type: 'danger'
    });
    if (!ok) return;
    setSavingShift(shift || 'TP');
    try {
      await curriculumService.deleteLectureSchedule(secState.scheduleId);
      setSecState(makeBlankSection());
      toast.success(`${label} deleted.`);
      window.dispatchEvent(new CustomEvent('sa:schedules-updated'));
      await fetchBatches();
    } catch (e) {
      toast.error(e.response?.data?.detail || `Failed to delete ${label}.`);
    } finally {
      setSavingShift(null);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    setModalError('');

    if (isModalMangal) {
      const hasMorning = hasSectionData(morningSec);
      const hasAfternoon = hasSectionData(afternoonSec);
      if (!hasMorning && !hasAfternoon) {
        const msg = 'Please fill in at least Morning Batch or Afternoon Batch schedule.';
        setModalError(msg);
        toast.error(msg);
        return;
      }
      if (hasMorning) {
        const mErr = validateSection('Morning Batch', morningSec);
        if (mErr) { setModalError(mErr); toast.error(mErr); return; }
      }
      if (hasAfternoon) {
        const aErr = validateSection('Afternoon Batch', afternoonSec);
        if (aErr) { setModalError(aErr); toast.error(aErr); return; }
      }
      if (hasMorning && hasAfternoon) {
        const crossErr = checkMorningAfternoonTeacherOverlap(morningSec, afternoonSec);
        if (crossErr) { setModalError(crossErr); toast.error(crossErr); return; }
      }
    } else {
      const tErr = validateSection('Tarabai Park Schedule', tarabaiSec);
      if (tErr) {
        setModalError(tErr);
        toast.error(tErr);
        return;
      }
    }

    setSubmitting(true);
    try {
      const savedNames = [];
      if (isModalMangal) {
        if (hasSectionData(morningSec)) {
          const mSaved = await saveSingleLectureSchedule('Morning', morningSec, setMorningSec, true);
          if (!mSaved) { setSubmitting(false); return; }
          savedNames.push(computeBatchName(formData.branch, morningSec.standard, morningSec.section, 'Morning'));
        }
        if (hasSectionData(afternoonSec)) {
          const aSaved = await saveSingleLectureSchedule('Afternoon', afternoonSec, setAfternoonSec, true);
          if (!aSaved) { setSubmitting(false); return; }
          savedNames.push(computeBatchName(formData.branch, afternoonSec.standard, afternoonSec.section, 'Afternoon'));
        }
      } else {
        const tSaved = await saveSingleLectureSchedule(null, tarabaiSec, setTarabaiSec, true);
        if (!tSaved) { setSubmitting(false); return; }
        savedNames.push(computeBatchName(formData.branch, tarabaiSec.standard, tarabaiSec.section, null));
      }

      if (savedNames.length > 0) {
        toast.success(`Saved separate batch schedule(s): ${savedNames.join(' & ')}`);
      }
      window.dispatchEvent(new CustomEvent('sa:schedules-updated'));
      setModalOpen(false);
      setEditingBatch(null);
      await fetchBatches();
    } catch (err) {
      const detail = err.response?.data?.detail;
      const errMsg = typeof detail === 'string' ? detail : (err.message || 'Failed to save batch schedule');
      setModalError(errMsg);
      toast.error(errMsg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id, batchObj = null) => {
    const isConfirmed = await confirm({
      title: 'Delete Class Batch',
      message: 'Are you sure you want to delete this batch?',
      subtitle: 'This will remove the batch allocation from your schedule.',
      confirmText: 'Delete Batch',
      cancelText: 'Cancel',
      type: 'danger'
    });
    if (isConfirmed) {
      try {
        await batchService.deleteBatch(id, batchObj);
        toast.success('Batch deleted successfully');
        window.dispatchEvent(new CustomEvent('sa:schedules-updated'));
        fetchBatches();
      } catch (err) {
        toast.error('Failed to delete batch');
      }
    }
  };

  return (
    <div className="d-flex flex-column gap-4">
      {/* Page Header */}
      <div className="d-flex flex-column flex-md-row justify-content-between align-items-md-center gap-3">
        <div>
          <h3 className="brand-font fw-bold text-sa-charcoal m-0 fs-4">Batch Schedule &amp; Management</h3>
          <span className="small text-sa-muted">
            {isSuperAdmin
              ? 'Manage class batches, sections, dynamic Morning/Afternoon schedules, and faculty allocations separately for Mangalwar Peth and Tarabai Park'
              : `Manage class batches, sections, schedules, and faculty allocations for ${effectiveCampus}`}
          </span>
        </div>

        <div className="d-flex flex-column flex-sm-row flex-wrap align-items-stretch align-items-sm-center justify-content-md-end gap-2.5 w-100 w-md-auto flex-shrink-0">
          {isSuperAdmin && (
            <div className="position-relative d-inline-flex align-items-center w-100 w-sm-auto flex-grow-1 flex-md-grow-0" style={{ minWidth: '180px', maxWidth: '100%' }}>
              <Building2
                size={15}
                className="position-absolute"
                style={{
                  left: '12px',
                  pointerEvents: 'none',
                  color: selectedCampus === 'All' ? '#64748B' : (selectedCampus.toLowerCase().includes('mangal') ? '#8B1216' : '#1D4ED8')
                }}
              />
              <select
                value={selectedCampus}
                onChange={(e) => setSelectedCampus(e.target.value)}
                className="form-select fw-semibold w-100"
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
                <option value="All">All Branches ({batches.length} Batches)</option>
                <option value={CAMPUS.MANGALVAR_PETH}>Mangalwar Peth ({mpCount} Batches)</option>
                <option value={CAMPUS.TARABAI_PARK}>Tarabai Park ({tpCount} Batches)</option>
              </select>
            </div>
          )}

          <button
            type="button"
            onClick={openCreateModal}
            className="btn d-inline-flex align-items-center justify-content-center gap-2 text-white border-0 fw-semibold shadow-xs w-100 w-sm-auto text-nowrap flex-shrink-0"
            style={{
              backgroundColor: '#8B1216',
              fontSize: '13px',
              height: '40px',
              padding: '0 18px',
              borderRadius: '10px',
              whiteSpace: 'nowrap',
              cursor: 'pointer',
              lineHeight: 1
            }}
          >
            <Plus size={16} strokeWidth={2.4} />
            <span>Create Batch Schedule</span>
          </button>
        </div>
      </div>

      {/* Batches Table Card */}
      <div className="sa-card p-3 p-md-4">
        <div className="d-flex align-items-center justify-content-between mb-3 pb-2 border-bottom flex-wrap gap-2">
          <h5 className="brand-font fw-bold text-sa-charcoal m-0 fs-6">Active Batch Schedules</h5>
          <span className="small text-muted">
            {isSuperAdmin
              ? `Showing ${displayedBatches.length} of ${batches.length} total batches`
              : `Showing ${displayedBatches.length} batches for ${effectiveCampus}`}
          </span>
        </div>
        <Table
          columns={[
            {
              key: 'name',
              title: 'Batch Name',
              render: (val, row) => {
                const low = String(val || '').toLowerCase();
                const isMorning = low.includes('morning');
                const isAfternoon = low.includes('afternoon');
                return (
                  <div>
                    <div className="d-flex align-items-center gap-1.5 flex-wrap">
                      <span className="fw-bold text-sa-charcoal">{val}</span>
                      {isMorning && (
                        <span className="badge rounded-pill px-2 py-0.5 fw-semibold" style={{ backgroundColor: '#FEF3C7', color: '#B45309', fontSize: '10px' }}>
                          Morning Batch
                        </span>
                      )}
                      {isAfternoon && (
                        <span className="badge rounded-pill px-2 py-0.5 fw-semibold" style={{ backgroundColor: '#FEE2E2', color: '#8B1216', fontSize: '10px' }}>
                          Afternoon Batch
                        </span>
                      )}
                    </div>
                    <div className="small text-muted" style={{ fontSize: '11px' }}>
                      {row.standard || 'Science'} • {Array.isArray(row.days) && row.days.length > 0 ? row.days.map((d) => d.slice(0, 3)).join(', ') : (row.section || 'General')}
                    </div>
                  </div>
                );
              }
            },
            {
              key: 'branch',
              title: 'Branch',
              render: (val, row) => {
                const br = val || row.branch || (row.name && row.name.toLowerCase().includes('mangal') ? 'Mangalwar Peth' : 'Tarabai Park');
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
                    {isMP ? 'Mangalwar Peth' : 'Tarabai Park'}
                  </span>
                );
              }
            },
            { key: 'standard', title: 'Standard' },
            { key: 'subject', title: 'Subject' },
            { key: 'room', title: 'Lecture Hall' },
            {
              key: 'time',
              title: 'Schedule / Time',
              render: (val, row) => (
                <div>
                  <div style={{ color: '#0F172A', fontWeight: 500 }}>{row.time || 'N/A'}</div>
                  <div className="text-muted" style={{ fontSize: '11.5px' }}>{row.date || 'Regular'}</div>
                </div>
              )
            },
            { key: 'student_count', title: 'Students' },
            { key: 'teacher_name', title: 'Teacher' },
            {
              key: 'id',
              title: 'Action',
              align: 'end',
              render: (val, row) => (
                <div className="d-flex justify-content-end gap-2">
                  <button className="btn btn-sm btn-outline-primary" onClick={() => handleEdit(row)}>
                    Edit
                  </button>
                  <button className="btn btn-sm btn-outline-danger" onClick={() => handleDelete(val || row._id || row.id, row)}>
                    <Trash2 size={14} />
                  </button>
                </div>
              )
            }
          ]}
          data={displayedBatches}
          loading={loading}
        />
      </div>

      {/* Create / Edit Batch Modal — Dynamic Morning & Afternoon Sections for Mangalwar Peth */}
      <Modal
        isOpen={modalOpen}
        onClose={() => { setModalOpen(false); setEditingBatch(null); }}
        title={editingBatch ? 'Edit Batch Schedule' : 'Create New Batch Schedule'}
        size="xl"
      >
        <form onSubmit={handleSubmit} className="d-flex flex-column gap-3">
          {modalError && (
            <div className="alert alert-danger py-2 px-3 small mb-0 d-flex align-items-start gap-2 rounded-3">
              <AlertCircle size={15} className="flex-shrink-0 mt-0.5" />
              <span>{modalError}</span>
            </div>
          )}

          {/* Branch Selection */}
          <div>
            <label className="form-label small fw-semibold text-sa-charcoal d-flex align-items-center justify-content-between mb-1">
              <span className="d-flex align-items-center gap-1.5">
                <Building size={14} className="text-sa-primary" />
                Branch Location *
              </span>
              <span className="badge bg-light text-sa-primary border px-2 py-0.5 rounded-pill" style={{ fontSize: '11px' }}>
                {isSuperAdmin ? 'Separate Schedule' : 'Fixed to Your Branch'}
              </span>
            </label>
            {isSuperAdmin ? (
              <select
                name="branch"
                value={formData.branch}
                onChange={(e) => handleBranchChange(e.target.value)}
                className="form-select fw-semibold"
                required
              >
                <option value={CAMPUS.MANGALVAR_PETH}>Mangalwar Peth (MP)</option>
                <option value={CAMPUS.TARABAI_PARK}>Tarabai Park (TP)</option>
              </select>
            ) : (
              <div className="d-flex align-items-center justify-content-between p-2.5 rounded-3 border bg-light">
                <span className="fw-semibold text-sa-charcoal" style={{ fontSize: '13.5px' }}>
                  {isModalMangal ? 'Mangalwar Peth (MP)' : 'Tarabai Park (TP)'}
                </span>
                <span className="badge bg-success-subtle text-success border border-success-subtle px-2 py-0.5 rounded-pill" style={{ fontSize: '11px' }}>
                  Active Campus
                </span>
              </div>
            )}
          </div>

          {/* Dynamic Schedule Sections inside the Modal (each has independent Standard, Stream, Hall, Batch Name, Dates, Days & Lectures) */}
          {isModalMangal ? (
            <div className="d-flex flex-column gap-3 p-2.5 rounded-3 bg-light-subtle border">
              <div className="small fw-bold text-uppercase text-muted" style={{ fontSize: '10.8px', letterSpacing: '0.04em' }}>
                Mangalwar Peth — Fixed Morning &amp; Afternoon Batches (Independent Batch Name, Stream, Dates, Days &amp; Lectures)
              </div>
              <ModalScheduleBlock
                branch={formData.branch}
                shift="Morning"
                title="Morning Batch"
                accentColor="#D97706"
                bgTint="#FEF3C7"
                icon={Sun}
                section={morningSec}
                setSection={setMorningSec}
                subjects={subjects}
                teachers={teachers}
                showSectionSave
                savingSingle={savingShift === 'Morning'}
                onSaveSingle={() => saveSingleLectureSchedule('Morning', morningSec, setMorningSec)}
                onDeleteSingle={() => deleteSingleLectureSchedule('Morning', morningSec, setMorningSec)}
              />
              <ModalScheduleBlock
                branch={formData.branch}
                shift="Afternoon"
                title="Afternoon Batch"
                accentColor="#8B1216"
                bgTint="#FEE2E2"
                icon={Sunset}
                section={afternoonSec}
                setSection={setAfternoonSec}
                subjects={subjects}
                teachers={teachers}
                showSectionSave
                savingSingle={savingShift === 'Afternoon'}
                onSaveSingle={() => saveSingleLectureSchedule('Afternoon', afternoonSec, setAfternoonSec)}
                onDeleteSingle={() => deleteSingleLectureSchedule('Afternoon', afternoonSec, setAfternoonSec)}
              />
            </div>
          ) : (
            <ModalScheduleBlock
              branch={formData.branch}
              shift={null}
              title="Tarabai Park Lecture Schedule"
              accentColor="#1D4ED8"
              bgTint="#DBEAFE"
              icon={Building2}
              section={tarabaiSec}
              setSection={setTarabaiSec}
              subjects={subjects}
              teachers={teachers}
              showSectionSave
              savingSingle={savingShift === 'TP'}
              onSaveSingle={() => saveSingleLectureSchedule(null, tarabaiSec, setTarabaiSec)}
              onDeleteSingle={() => deleteSingleLectureSchedule(null, tarabaiSec, setTarabaiSec)}
            />
          )}

          <div className="d-flex justify-content-end gap-2 mt-2 pt-3 border-top">
            <Button
              variant="light"
              onClick={() => { setModalOpen(false); setEditingBatch(null); }}
              disabled={submitting}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              loading={submitting}
              disabled={submitting}
              id="btn-update-batch"
            >
              {editingBatch ? 'Update Batch & Schedules' : 'Create Batch & Schedules'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
