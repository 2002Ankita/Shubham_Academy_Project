import React, { useState, useEffect, useCallback } from 'react';
import { Calendar, Clock, RefreshCw } from 'lucide-react';
import curriculumService from '../../services/curriculumService';

const formatTime12h = (hhmm) => {
  if (!hhmm || !String(hhmm).includes(':')) return hhmm || '';
  const m = String(hhmm).trim().match(/^(\d{1,2}):(\d{2})(?:\s*(AM|PM))?$/i);
  if (!m) return hhmm;
  const h = Number(m[1]);
  const mins = m[2];
  if (m[3]) return `${String(h).padStart(2, '0')}:${mins} ${m[3].toUpperCase()}`;
  const meridiem = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${String(h12).padStart(2, '0')}:${mins} ${meridiem}`;
};

const getTodayLocalISO = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};

export default function LiveScheduleCard({
  mode = 'student', // 'student' | 'teacher'
  branch = '',
  shift = '',
  batch = '',
  standard = '',
  teacherId = '',
  teacherName = ''
}) {
  const [selectedDate, setSelectedDate] = useState(getTodayLocalISO());
  const [lectures, setLectures] = useState([]);
  const [loading, setLoading] = useState(true);

  const loadSchedule = useCallback(async () => {
    setLoading(true);
    try {
      const params = { date: selectedDate };
      if (mode === 'student') {
        if (branch) params.branch = branch;
        if (shift) params.shift = shift;
        if (batch) params.batch = batch;
        if (standard) params.standard = standard;
      } else {
        if (teacherId) params.teacher_id = teacherId;
        if (teacherName) params.teacher_name = teacherName;
      }
      const data = await curriculumService.getEffectiveSchedules(params);
      setLectures(Array.isArray(data?.lectures) ? data.lectures : []);
    } catch (err) {
      setLectures([]);
    } finally {
      setLoading(false);
    }
  }, [mode, selectedDate, branch, shift, batch, standard, teacherId, teacherName]);

  useEffect(() => {
    loadSchedule();
  }, [loadSchedule]);

  useEffect(() => {
    const onUpdate = () => loadSchedule();
    window.addEventListener('sa:schedules-updated', onUpdate);
    window.addEventListener('focus', onUpdate);
    return () => {
      window.removeEventListener('sa:schedules-updated', onUpdate);
      window.removeEventListener('focus', onUpdate);
    };
  }, [loadSchedule]);

  return (
    <div className="sa-card p-3 p-md-4 bg-white border rounded-4 shadow-xs">
      <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3 pb-2 border-bottom">
        <div>
          <h5 className="brand-font fw-bold text-sa-charcoal m-0 fs-6 d-flex align-items-center gap-2">
            <Calendar size={18} className="text-sa-primary" />
            <span>
              {mode === 'teacher' ? 'Assigned Lecture Schedule' : 'Batch Lecture Schedule'}
            </span>
          </h5>
          <span className="small text-muted" style={{ fontSize: '11.5px' }}>
            {mode === 'teacher'
              ? 'Live assigned lectures across branches & batches (auto-updated)'
              : `${branch || 'Your Campus'}${shift ? ` • ${shift} Batch` : ''}${batch ? ` • ${batch}` : ''}`}
          </span>
        </div>
        <div className="d-flex align-items-center gap-1.5">
          <input
            type="date"
            className="form-control form-control-sm"
            style={{ width: 'auto' }}
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            aria-label="Select schedule date"
          />
          <button
            type="button"
            className="btn btn-sm btn-outline-secondary p-1.5"
            onClick={loadSchedule}
            title="Refresh schedule"
          >
            <RefreshCw size={14} className={loading ? 'spin' : ''} />
          </button>
        </div>
      </div>

      {loading ? (
        <div className="text-center py-4 small text-muted">Loading schedule...</div>
      ) : lectures.length === 0 ? (
        <div className="p-3 rounded-3 border bg-light-subtle text-center small text-muted">
          No lectures scheduled for <strong>{selectedDate}</strong>.
        </div>
      ) : (
        <div className="table-responsive">
          <table className="table table-sm table-hover align-middle mb-0" style={{ fontSize: '12.5px' }}>
            <thead className="table-light">
              <tr>
                <th>Lec #</th>
                <th>Timing</th>
                <th>Subject</th>
                {mode === 'teacher' ? (
                  <>
                    <th>Branch</th>
                    <th>Batch</th>
                  </>
                ) : (
                  <th>Teacher</th>
                )}
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {lectures.map((lec, i) => (
                <tr key={`${lec.schedule_id}-${lec.lecture_number}-${i}`}>
                  <td className="fw-bold text-sa-primary">#{lec.lecture_number}</td>
                  <td className="text-nowrap">
                    <span className="d-inline-flex align-items-center gap-1 fw-semibold">
                      <Clock size={12} className="text-muted" />
                      {formatTime12h(lec.start_time)} – {formatTime12h(lec.end_time)}
                    </span>
                  </td>
                  <td className="fw-semibold">{lec.subject || '--'}</td>
                  {mode === 'teacher' ? (
                    <>
                      <td>{lec.branch}</td>
                      <td>
                        {lec.shift ? `${lec.shift} Batch` : (lec.batch || lec.standard || 'All Batches')}
                        {lec.shift && lec.batch ? ` • ${lec.batch}` : ''}
                      </td>
                    </>
                  ) : (
                    <td>{lec.lecturer_name}</td>
                  )}
                  <td>
                    {lec.is_date_override ? (
                      <span className="badge bg-warning-subtle text-warning-emphasis border border-warning-subtle">
                        Date Override
                      </span>
                    ) : (
                      <span className="badge bg-success-subtle text-success border border-success-subtle">
                        Scheduled
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
