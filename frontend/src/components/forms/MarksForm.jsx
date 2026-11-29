import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Bookmark, Send, BookText, X, Search, Check, Filter, CheckCircle2 } from 'lucide-react';
import { toast } from 'react-toastify';
import { formatStudentBatchDisplay } from '../../config/branchBatchConfig';

export default function MarksForm({
  students = [],
  exams = [],
  batches = [],
  onSubmit,
  loading = false,
  editingMark = null,
  onCancelEdit = null
}) {
  const [formData, setFormData] = useState({
    studentId: '',
    examId: exams[0]?.id || '',
    subject: 'Mathematics',
    maxMarks: 100,
    obtainedMarks: '',
    remarks: 'Consistent academic performance'
  });

  const [isSubmitting, setIsSubmitting] = useState(false);

  // Direct Student Search Bar states & Filtering
  const [studentSearchQuery, setStudentSearchQuery] = useState('');
  const [studentCampusFilter, setStudentCampusFilter] = useState('All'); // 'All' | 'Mangalvar Peth' | 'Tarabai Park'
  const [studentStandardFilter, setStudentStandardFilter] = useState('All'); // 'All' | '11th' | '12th'
  const [studentSessionFilter, setStudentSessionFilter] = useState('All'); // 'All' | 'Morning' | 'Afternoon'
  const [studentStreamFilter, setStudentStreamFilter] = useState('All'); // 'All' | 'PCM' | 'PCB' | 'PCMB'
  const [isStudentDropdownOpen, setIsStudentDropdownOpen] = useState(false);
  const [isStudentFocused, setIsStudentFocused] = useState(false);
  const studentSearchRef = useRef(null);
  const studentInputRef = useRef(null);

  // Find currently selected student object
  const selectedStudent = useMemo(() => {
    if (!formData.studentId) return null;
    return students.find(s => String(s.id || s._id || s.student_id) === String(formData.studentId)) || null;
  }, [formData.studentId, students]);

  // Close dropdown on outside click
  useEffect(() => {
    function handleClickOutside(event) {
      if (studentSearchRef.current && !studentSearchRef.current.contains(event.target)) {
        setIsStudentDropdownOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const filteredStudents = useMemo(() => {
    return students.filter(s => {
      const sBranch = String(s.branch || '').toLowerCase();
      const sBatch = String(s.batch || s.academicBatch || s.academic_batch || '').toLowerCase();
      const sStd = String(s.standard || '').toLowerCase();
      const sSession = String(s.session || '').toLowerCase();
      const sRoll = String(s.rollNumber || s.student_id || '').toLowerCase();

      // 1. Campus Filter
      if (studentCampusFilter !== 'All') {
        const isMP = studentCampusFilter.toLowerCase().includes('mangal');
        if (isMP && !sBranch.includes('mangal') && !sBatch.includes('mangal') && !sRoll.includes('mp')) {
          return false;
        }
        if (!isMP && !sBranch.includes('tarabai') && !sBatch.includes('tarabai') && !sRoll.includes('tp')) {
          return false;
        }
      }

      // 2. Standard Filter (11th or 12th)
      if (studentStandardFilter !== 'All') {
        if (studentStandardFilter === '11th') {
          if (!sStd.includes('11') && !sBatch.includes('11')) return false;
        } else if (studentStandardFilter === '12th') {
          if (!sStd.includes('12') && !sBatch.includes('12')) return false;
        }
      }

      // 3. Mangalvar Peth Session Filter (Morning or Afternoon)
      const currentBranchIsMP = studentCampusFilter.toLowerCase().includes('mangal') || sBranch.includes('mangal') || sBatch.includes('mangal');
      if (currentBranchIsMP && studentSessionFilter !== 'All') {
        const targetSession = studentSessionFilter.toLowerCase();
        if (!sSession.includes(targetSession) && !sBatch.includes(targetSession)) {
          return false;
        }
      }

      // 4. Stream / Batch Filter (PCM, PCB, PCMB)
      if (studentStreamFilter !== 'All') {
        const strm = studentStreamFilter.toLowerCase();
        if (strm === 'pcmb' && !sBatch.includes('pcmb')) return false;
        if (strm === 'pcm' && (!sBatch.includes('pcm') || sBatch.includes('pcmb'))) return false;
        if (strm === 'pcb' && (!sBatch.includes('pcb') || sBatch.includes('pcmb'))) return false;
      }

      // 5. Search query text
      if (studentSearchQuery.trim()) {
        const q = studentSearchQuery.toLowerCase().trim();
        const name = (s.name || s.fullName || '').toLowerCase();
        const roll = String(s.rollNumber || s.student_id || '').toLowerCase();
        const combined = `${name} ${roll} ${sStd} ${sBatch} ${sSession}`;
        if (!combined.includes(q)) return false;
      }

      return true;
    });
  }, [students, studentCampusFilter, studentStandardFilter, studentSessionFilter, studentStreamFilter, studentSearchQuery]);

  const handleSelectStudent = (student) => {
    const sId = student.id || student._id || student.student_id;
    setFormData(prev => ({ ...prev, studentId: sId }));
    setStudentSearchQuery(''); // Keep input clean with placeholder like 1st image
    setIsStudentDropdownOpen(false);
  };

  const handleClearStudent = (e) => {
    if (e) e.stopPropagation();
    setFormData(prev => ({ ...prev, studentId: '' }));
    setStudentSearchQuery('');
    setIsStudentDropdownOpen(true);
    studentInputRef.current?.focus();
  };

  // Sync initial exam if not set
  useEffect(() => {
    if (exams.length > 0 && !formData.examId && !editingMark) {
      setFormData(prev => ({ ...prev, examId: exams[0].id }));
    }
  }, [exams, editingMark]);

  // Sync when editing a mark from the table
  useEffect(() => {
    if (editingMark) {
      const sId = editingMark.studentId || editingMark.student_id || editingMark.student?._id || '';
      const eId = editingMark.examId || editingMark.exam_id || editingMark.exam?._id || '';
      const subj = editingMark.subject || '';
      const maxM = editingMark.maxMarks || editingMark.max_marks || 100;
      const obtM = editingMark.obtainedMarks !== undefined 
        ? String(editingMark.obtainedMarks) 
        : (editingMark.marks_obtained !== undefined ? String(editingMark.marks_obtained) : '');
      const rem = editingMark.remarks || '';

      setFormData({
        studentId: sId,
        examId: eId,
        subject: subj || 'Mathematics',
        maxMarks: maxM,
        obtainedMarks: obtM,
        remarks: rem
      });
    }
  }, [editingMark]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    if (name === 'examId') {
      const foundExam = exams.find(ex => ex.id === value);
      setFormData(prev => ({
        ...prev,
        examId: value,
        maxMarks: foundExam?.max_marks || foundExam?.maxMarks || prev.maxMarks,
        subject: foundExam?.subject || prev.subject
      }));
    } else {
      setFormData(prev => ({ ...prev, [name]: value }));
    }
  };

  // Dynamically resolve subjects connected to teacher's exams
  const subjectOptions = useMemo(() => {
    const set = new Set();
    const currentExam = exams.find(e => e.id === formData.examId);
    if (currentExam?.subject) {
      set.add(currentExam.subject);
    }
    exams.forEach(e => e.subject && set.add(e.subject));
    if (set.size === 0) {
      ['Mathematics', 'Physics', 'Chemistry', 'Biology'].forEach(s => set.add(s));
    }
    return Array.from(set);
  }, [exams, formData.examId]);

  // Live calculation of Percentage & Grade
  const { percentage, grade } = useMemo(() => {
    const numObtained = parseFloat(formData.obtainedMarks);
    const numMax = parseFloat(formData.maxMarks) || 100;
    if (isNaN(numObtained) || numMax <= 0) {
      return { percentage: null, grade: '-' };
    }
    const pct = Math.round((numObtained / numMax) * 100);
    let grd = 'F';
    if (pct >= 90) grd = 'A+';
    else if (pct >= 80) grd = 'A';
    else if (pct >= 70) grd = 'B';
    else if (pct >= 60) grd = 'C';
    else if (pct >= 50) grd = 'D';
    else grd = 'F';
    return { percentage: pct, grade: grd };
  }, [formData.obtainedMarks, formData.maxMarks]);

  const handleSaveAction = async (status) => {
    if (isSubmitting || loading) return;

    if (!formData.studentId) {
      toast.error('Please select a student');
      return;
    }
    if (!formData.examId) {
      toast.error('Please select an examination');
      return;
    }

    const maxVal = Number(formData.maxMarks);
    if (isNaN(maxVal) || maxVal <= 0) {
      toast.error('Maximum marks must be greater than zero');
      return;
    }

    if (formData.obtainedMarks === '' || formData.obtainedMarks === null) {
      toast.error('Please enter obtained marks');
      return;
    }

    const marksVal = Number(formData.obtainedMarks);
    if (isNaN(marksVal)) {
      toast.error('Obtained marks must be a valid number');
      return;
    }
    if (marksVal < 0) {
      toast.error('Obtained marks cannot be negative');
      return;
    }
    if (marksVal > maxVal) {
      toast.error(`Obtained marks cannot exceed maximum marks (${maxVal})`);
      return;
    }

    const selectedStu = students.find(s => s.id === formData.studentId) || students[0];
    const selectedExam = exams.find(e => e.id === formData.examId) || exams[0];

    try {
      setIsSubmitting(true);
      const studentBranch = selectedStu?.branch || (selectedStu?.rollNumber?.startsWith('MP') ? 'Mangalvar Peth' : (selectedStu?.rollNumber?.startsWith('TP') ? 'Tarabai Park' : (selectedExam?.branch || '')));
      const studentBatch = selectedStu?.batch || selectedExam?.batch || selectedStu?.standard || '';
      const studentStandard = selectedStu?.standard || selectedExam?.standard || '';

      await onSubmit({
        ...formData,
        student: selectedStu,
        studentName: selectedStu?.name,
        rollNumber: selectedStu?.rollNumber,
        branch: studentBranch,
        batch: studentBatch,
        standard: studentStandard,
        parentPhone: selectedStu?.parentPhone || selectedStu?.parent_mobile || selectedStu?.phone,
        parentName: selectedStu?.parentName || selectedStu?.parent_name,
        examTitle: selectedExam?.title || selectedExam?.exam_name,
        maxMarks: maxVal,
        obtainedMarks: marksVal,
        percentage: percentage,
        grade: grade,
        status: status
      });
      if (editingMark && onCancelEdit) {
        onCancelEdit();
      }
    } catch {
      // Error handled by parent or toast
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="sa-card p-4 bg-white border"
      style={{
        borderRadius: '18px',
        borderColor: '#E6EAF0',
        boxShadow: '0 3px 10px rgba(15, 23, 42, 0.04)'
      }}
    >
      <div className="d-flex align-items-center justify-content-between mb-3">
        <div className="d-flex align-items-center gap-2">
          <div
            className="d-flex align-items-center justify-content-center rounded-circle"
            style={{ width: '32px', height: '32px', backgroundColor: '#FDF0F0', color: '#8B1216' }}
          >
            <BookText size={16} />
          </div>
          <div>
            <h2 className="brand-font fw-bold m-0" style={{ fontSize: '18px', color: '#0F172A' }}>
              Student Marks Recording Sheet
            </h2>
          </div>
        </div>

        {editingMark && (
          <div className="d-flex align-items-center gap-2">
            <span
              className="badge"
              style={{
                backgroundColor: editingMark.status === 'Draft' ? '#FEF3C7' : '#DCFCE7',
                color: editingMark.status === 'Draft' ? '#B45309' : '#15803D',
                fontSize: '12px',
                padding: '5px 10px',
                borderRadius: '6px'
              }}
            >
              Editing {editingMark.status || 'Draft'}: {editingMark.studentName}
            </span>
            {onCancelEdit && (
              <button
                type="button"
                onClick={onCancelEdit}
                className="btn btn-sm btn-light border p-1"
                title="Cancel Edit"
                style={{ borderRadius: '6px' }}
              >
                <X size={14} />
              </button>
            )}
          </div>
        )}
      </div>

      {/* Student Search & Quick Batch / Session Filter Panel */}
      <div
        className="p-3 mb-3 rounded-3"
        style={{
          backgroundColor: '#F8FAFC',
          border: '1px solid #E2E8F0'
        }}
      >
        <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-2 pb-2 border-bottom" style={{ borderColor: '#E2E8F0' }}>
          <div className="d-flex align-items-center gap-2">
            <span
              className="d-flex align-items-center justify-content-center rounded-circle"
              style={{ width: '24px', height: '24px', backgroundColor: '#FEF2F2', color: '#8B1216' }}
            >
              <Filter size={13} strokeWidth={2.5} />
            </span>
            <span style={{ fontSize: '12.5px', fontWeight: 700, color: '#1E293B', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
              Student Filters (11th / 12th & Batch Session)
            </span>
          </div>

          <div className="d-flex align-items-center gap-2">
            <span
              className="badge"
              style={{
                backgroundColor: filteredStudents.length > 0 ? '#ECFDF5' : '#FEF2F2',
                color: filteredStudents.length > 0 ? '#047857' : '#B91C1C',
                border: `1px solid ${filteredStudents.length > 0 ? '#A7F3D0' : '#FECACA'}`,
                fontSize: '11.5px',
                fontWeight: 600,
                padding: '4px 10px',
                borderRadius: '6px'
              }}
            >
              {filteredStudents.length} student{filteredStudents.length === 1 ? '' : 's'} match
            </span>
            {(studentCampusFilter !== 'All' || studentStandardFilter !== 'All' || studentSessionFilter !== 'All' || studentStreamFilter !== 'All' || studentSearchQuery) && (
              <button
                type="button"
                onClick={() => {
                  setStudentCampusFilter('All');
                  setStudentStandardFilter('All');
                  setStudentSessionFilter('All');
                  setStudentStreamFilter('All');
                  setStudentSearchQuery('');
                }}
                className="btn btn-sm btn-link text-decoration-none p-0"
                style={{ fontSize: '11.5px', color: '#8B1216', fontWeight: 600 }}
              >
                Reset Filters
              </button>
            )}
          </div>
        </div>

        {/* Filter Buttons Controls */}
        <div className="d-flex flex-wrap align-items-center gap-3 pt-1">
          {/* 1. Campus / Branch Filter */}
          <div className="d-flex align-items-center gap-1.5 flex-wrap">
            <span style={{ fontSize: '12px', fontWeight: 600, color: '#475569' }}>Campus:</span>
            <div className="d-flex align-items-center gap-1 bg-white p-1 rounded-2 border" style={{ borderColor: '#E2E8F0' }}>
              {[
                { id: 'All', label: 'All Campuses' },
                { id: 'Mangalvar Peth', label: 'Mangalvar Peth' },
                { id: 'Tarabai Park', label: 'Tarabai Park' }
              ].map(c => {
                const active = studentCampusFilter === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      setStudentCampusFilter(c.id);
                      if (c.id === 'Tarabai Park') {
                        setStudentSessionFilter('All');
                      }
                    }}
                    style={{
                      border: 'none',
                      outline: 'none',
                      backgroundColor: active ? '#8B1216' : 'transparent',
                      color: active ? '#FFFFFF' : '#475569',
                      fontSize: '11.5px',
                      fontWeight: active ? 700 : 500,
                      padding: '4px 10px',
                      borderRadius: '5px',
                      cursor: 'pointer',
                      transition: 'all 0.15s'
                    }}
                  >
                    {c.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Standard Filter (11th or 12th) */}
          <div className="d-flex align-items-center gap-1.5 flex-wrap">
            <span style={{ fontSize: '12px', fontWeight: 600, color: '#475569' }}>Standard:</span>
            <div className="d-flex align-items-center gap-1 bg-white p-1 rounded-2 border" style={{ borderColor: '#E2E8F0' }}>
              {[
                { id: 'All', label: 'All Standards' },
                { id: '11th', label: '11th Standard' },
                { id: '12th', label: '12th Standard' }
              ].map(std => {
                const active = studentStandardFilter === std.id;
                return (
                  <button
                    key={std.id}
                    type="button"
                    onClick={() => setStudentStandardFilter(std.id)}
                    style={{
                      border: 'none',
                      outline: 'none',
                      backgroundColor: active ? '#8B1216' : 'transparent',
                      color: active ? '#FFFFFF' : '#475569',
                      fontSize: '11.5px',
                      fontWeight: active ? 700 : 500,
                      padding: '4px 10px',
                      borderRadius: '5px',
                      cursor: 'pointer',
                      transition: 'all 0.15s'
                    }}
                  >
                    {std.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3. Session Filter (Morning / Afternoon) - for Mangalvar Peth */}
          {(studentCampusFilter === 'Mangalvar Peth' || studentCampusFilter === 'All') && (
            <div className="d-flex align-items-center gap-1.5 flex-wrap">
              <span style={{ fontSize: '12px', fontWeight: 600, color: '#475569' }}>
                Mangalvar Peth Session:
              </span>
              <div className="d-flex align-items-center gap-1 bg-white p-1 rounded-2 border" style={{ borderColor: '#E2E8F0' }}>
                {[
                  { id: 'All', label: 'All Sessions' },
                  { id: 'Morning', label: '☀️ Morning' },
                  { id: 'Afternoon', label: '🌤️ Afternoon' }
                ].map(sess => {
                  const active = studentSessionFilter === sess.id;
                  return (
                    <button
                      key={sess.id}
                      type="button"
                      onClick={() => setStudentSessionFilter(sess.id)}
                      style={{
                        border: 'none',
                        outline: 'none',
                        backgroundColor: active ? '#8B1216' : 'transparent',
                        color: active ? '#FFFFFF' : '#475569',
                        fontSize: '11.5px',
                        fontWeight: active ? 700 : 500,
                        padding: '4px 10px',
                        borderRadius: '5px',
                        cursor: 'pointer',
                        transition: 'all 0.15s'
                      }}
                    >
                      {sess.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* 4. Stream / Batch Filter (PCM, PCB, PCMB) */}
          <div className="d-flex align-items-center gap-1.5 flex-wrap">
            <span style={{ fontSize: '12px', fontWeight: 600, color: '#475569' }}>
              {studentCampusFilter === 'Tarabai Park' ? 'Tarabai Batch / Stream:' : 'Batch / Stream:'}
            </span>
            <div className="d-flex align-items-center gap-1 bg-white p-1 rounded-2 border" style={{ borderColor: '#E2E8F0' }}>
              {[
                { id: 'All', label: 'All' },
                { id: 'PCM', label: 'PCM' },
                { id: 'PCB', label: 'PCB' },
                { id: 'PCMB', label: 'PCMB' }
              ].map(strm => {
                const active = studentStreamFilter === strm.id;
                return (
                  <button
                    key={strm.id}
                    type="button"
                    onClick={() => setStudentStreamFilter(strm.id)}
                    style={{
                      border: 'none',
                      outline: 'none',
                      backgroundColor: active ? '#8B1216' : 'transparent',
                      color: active ? '#FFFFFF' : '#475569',
                      fontSize: '11.5px',
                      fontWeight: active ? 700 : 500,
                      padding: '4px 10px',
                      borderRadius: '5px',
                      cursor: 'pointer',
                      transition: 'all 0.15s'
                    }}
                  >
                    {strm.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      <div className="row g-3">
        {/* Row 1: Select Student with Direct Search Bar + Button, Examination, Subject */}
        <div className="col-12 col-md-4 position-relative" ref={studentSearchRef}>
          <label className="form-label" style={{ fontSize: '13px', fontWeight: 600, color: '#0F172A', marginBottom: '6px' }}>
            Select Student <span className="text-danger">*</span>
          </label>
          
          <div
            className="d-flex align-items-center bg-white"
            style={{
              height: '42px',
              border: isStudentFocused ? '1.5px solid #8B1216' : '1.5px solid #D8DEE4',
              borderRadius: '8px',
              padding: '4px 6px 4px 10px',
              boxShadow: isStudentFocused ? '0 0 0 3px rgba(139, 18, 22, 0.12)' : 'none',
              transition: 'border-color 0.2s, box-shadow 0.2s'
            }}
          >
            <Search size={15} style={{ color: isStudentFocused ? '#8B1216' : '#94A3B8', flexShrink: 0, marginRight: '8px' }} />
            <input
              ref={studentInputRef}
              type="text"
              className="flex-grow-1"
              placeholder="Search student by name or roll no..."
              value={studentSearchQuery}
              onChange={(e) => {
                setStudentSearchQuery(e.target.value);
                setIsStudentDropdownOpen(true);
              }}
              onFocus={() => {
                setIsStudentFocused(true);
                setIsStudentDropdownOpen(true);
              }}
              onBlur={() => setIsStudentFocused(false)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  setIsStudentDropdownOpen(false);
                } else if (e.key === 'Enter') {
                  e.preventDefault();
                  if (filteredStudents.length > 0) {
                    handleSelectStudent(filteredStudents[0]);
                  }
                }
              }}
              style={{
                border: 'none',
                outline: 'none',
                boxShadow: 'none',
                fontSize: '13px',
                color: '#0F172A',
                backgroundColor: 'transparent',
                width: '100%',
                minWidth: 0
              }}
            />

            {studentSearchQuery && (
              <button
                type="button"
                onClick={handleClearStudent}
                title="Clear student search"
                style={{
                  border: 'none',
                  background: '#F1F5F9',
                  borderRadius: '50%',
                  width: '20px',
                  height: '20px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#64748B',
                  cursor: 'pointer',
                  marginRight: '6px',
                  flexShrink: 0,
                  padding: 0
                }}
              >
                <X size={12} />
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setIsStudentDropdownOpen(!isStudentDropdownOpen);
                studentInputRef.current?.focus();
              }}
              style={{
                background: 'linear-gradient(135deg, #8B1216 0%, #A3191E 100%)',
                color: '#FFFFFF',
                border: 'none',
                borderRadius: '6px',
                padding: '6px 12px',
                fontSize: '12px',
                fontWeight: 600,
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
                cursor: 'pointer',
                flexShrink: 0,
                whiteSpace: 'nowrap'
              }}
            >
              <Search size={12} />
              <span>Search</span>
            </button>
          </div>

          {/* Floating Filtered Suggestions List */}
          {isStudentDropdownOpen && (
            <div
              className="position-absolute start-0 end-0 bg-white"
              style={{
                top: 'calc(100% + 4px)',
                zIndex: 1050,
                borderRadius: '10px',
                border: '1px solid #E2E8F0',
                boxShadow: '0 12px 28px -4px rgba(15, 23, 42, 0.16)',
                maxHeight: '220px',
                overflowY: 'auto',
                padding: '6px'
              }}
            >
              <div className="d-flex justify-content-between align-items-center px-2 py-1 mb-1 border-bottom">
                <span style={{ fontSize: '11px', color: '#64748B' }}>
                  {filteredStudents.length} student{filteredStudents.length === 1 ? '' : 's'} available
                </span>
                {studentSearchQuery && (
                  <button
                    type="button"
                    className="btn btn-link p-0 text-decoration-none"
                    style={{ fontSize: '11px', color: '#8B1216' }}
                    onClick={handleClearStudent}
                  >
                    Clear search
                  </button>
                )}
              </div>

              {filteredStudents.length === 0 ? (
                <div className="text-center py-3 text-muted" style={{ fontSize: '12px' }}>
                  No students found matching &quot;{studentSearchQuery}&quot;
                </div>
              ) : (
                filteredStudents.map(s => {
                  const sId = s.id || s._id || s.student_id;
                  const isSelected = String(sId) === String(formData.studentId);
                  return (
                    <div
                      key={sId}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        handleSelectStudent(s);
                      }}
                      className="d-flex align-items-center justify-content-between"
                      style={{
                        padding: '8px 10px',
                        borderRadius: '6px',
                        marginBottom: '2px',
                        cursor: 'pointer',
                        backgroundColor: isSelected ? '#FEF2F2' : 'transparent',
                        borderLeft: isSelected ? '3px solid #8B1216' : '3px solid transparent'
                      }}
                      onMouseEnter={(e) => {
                        if (!isSelected) e.currentTarget.style.backgroundColor = '#F8FAFC';
                      }}
                      onMouseLeave={(e) => {
                        if (!isSelected) e.currentTarget.style.backgroundColor = 'transparent';
                      }}
                    >
                      <div className="d-flex align-items-center gap-2 overflow-hidden">
                        <div
                          style={{
                            width: '26px',
                            height: '26px',
                            borderRadius: '50%',
                            backgroundColor: isSelected ? '#8B1216' : '#F1F5F9',
                            color: isSelected ? '#FFFFFF' : '#64748B',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: '11px',
                            fontWeight: 700,
                            flexShrink: 0
                          }}
                        >
                          {s.name ? s.name.charAt(0).toUpperCase() : 'S'}
                        </div>
                        <div className="d-flex flex-column text-truncate">
                          <div className="d-flex align-items-center gap-1.5 flex-wrap">
                            <span style={{ fontSize: '13px', fontWeight: isSelected ? 700 : 600, color: isSelected ? '#8B1216' : '#1E293B' }}>
                              {s.name || s.student_id}
                            </span>
                            {s.standard && (
                              <span style={{ fontSize: '10.5px', backgroundColor: '#F1F5F9', color: '#475569', padding: '1px 5px', borderRadius: '4px', fontWeight: 600 }}>
                                {s.standard}
                              </span>
                            )}
                            {s.branch && (
                              <span
                                style={{
                                  fontSize: '10px',
                                  backgroundColor: s.branch.toLowerCase().includes('tarabai') ? '#EFF6FF' : '#FEF2F2',
                                  color: s.branch.toLowerCase().includes('tarabai') ? '#1D4ED8' : '#8B1216',
                                  padding: '1px 5px',
                                  borderRadius: '4px',
                                  fontWeight: 600
                                }}
                              >
                                {s.branch}
                              </span>
                            )}
                            {s.session && (
                              <span style={{ fontSize: '10px', backgroundColor: '#FEF3C7', color: '#B45309', padding: '1px 5px', borderRadius: '4px', fontWeight: 600 }}>
                                {s.session}
                              </span>
                            )}
                          </div>
                          <span style={{ fontSize: '11px', color: '#64748B' }}>
                            Roll: {s.rollNumber || s.student_id || 'N/A'} • {formatStudentBatchDisplay(s)}
                          </span>
                        </div>
                      </div>
                      {isSelected && (
                        <Check size={14} style={{ color: '#8B1216', flexShrink: 0 }} />
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}

          {selectedStudent && (
            <div
              className="d-flex align-items-center justify-content-between px-2.5 py-1 mt-1.5 rounded-2 border"
              style={{
                backgroundColor: '#F8FAFC',
                borderColor: '#E2E8F0',
                fontSize: '12px'
              }}
            >
              <div className="d-flex align-items-center gap-1.5 text-truncate me-2">
                <span className="badge rounded-circle p-1" style={{ backgroundColor: '#8B1216', color: '#FFF' }}>
                  <Check size={9} strokeWidth={3} />
                </span>
                <span className="fw-bold text-sa-charcoal text-truncate">
                  {selectedStudent.name}
                </span>
                <span
                  style={{
                    fontSize: '10.5px',
                    backgroundColor: '#E2E8F0',
                    color: '#334155',
                    padding: '1px 6px',
                    borderRadius: '4px',
                    fontFamily: 'monospace',
                    whiteSpace: 'nowrap'
                  }}
                >
                  Roll: {selectedStudent.rollNumber || selectedStudent.student_id || 'N/A'}
                </span>
                <span className="text-muted small text-truncate d-none d-sm-inline">
                  • {formatStudentBatchDisplay(selectedStudent)}
                </span>
                {selectedStudent.branch && (
                  <span
                    className="badge rounded-pill fw-semibold ms-1"
                    style={{
                      fontSize: '10px',
                      backgroundColor: selectedStudent.branch.toLowerCase().includes('tarabai') ? '#EFF6FF' : '#FEF2F2',
                      color: selectedStudent.branch.toLowerCase().includes('tarabai') ? '#1D4ED8' : '#8B1216',
                      border: `1px solid ${selectedStudent.branch.toLowerCase().includes('tarabai') ? '#BFDBFE' : '#FECACA'}`
                    }}
                  >
                    {selectedStudent.branch}
                  </span>
                )}
              </div>
              <button
                type="button"
                className="btn btn-sm btn-link p-0 text-muted"
                onClick={handleClearStudent}
                title="Remove selected student"
                style={{ color: '#64748B' }}
              >
                <X size={14} />
              </button>
            </div>
          )}
        </div>

        <div className="col-12 col-md-4">
          <label className="form-label" style={{ fontSize: '13px', fontWeight: 600, color: '#0F172A', marginBottom: '6px' }}>
            Examination <span className="text-danger">*</span>
          </label>
          <select
            name="examId"
            value={formData.examId}
            onChange={handleChange}
            className="form-select"
            style={{ height: '42px', borderRadius: '8px', borderColor: '#D9E1EA', fontSize: '13px' }}
            required
          >
            {exams.map(e => (
              <option key={e.id} value={e.id}>
                {e.title || e.exam_name}
              </option>
            ))}
          </select>
        </div>

        <div className="col-12 col-md-4">
          <label className="form-label" style={{ fontSize: '13px', fontWeight: 600, color: '#0F172A', marginBottom: '6px' }}>
            Subject <span className="text-danger">*</span>
          </label>
          <select
            name="subject"
            value={formData.subject}
            onChange={handleChange}
            className="form-select"
            style={{ height: '42px', borderRadius: '8px', borderColor: '#D9E1EA', fontSize: '13px' }}
            required
          >
            {subjectOptions.map(sub => (
              <option key={sub} value={sub}>{sub}</option>
            ))}
          </select>
        </div>

        {/* Row 2: Maximum Marks (3), Obtained Marks (3), Result Preview (6) = 12 */}
        <div className="col-12 col-sm-6 col-md-3">
          <label className="form-label" style={{ fontSize: '13px', fontWeight: 600, color: '#0F172A', marginBottom: '6px' }}>
            Maximum Marks <span className="text-danger">*</span>
          </label>
          <input
            type="number"
            name="maxMarks"
            value={formData.maxMarks}
            onChange={handleChange}
            className="form-control"
            style={{ height: '40px', borderRadius: '8px', borderColor: '#D9E1EA', fontSize: '13.5px' }}
            required
          />
        </div>

        <div className="col-12 col-sm-6 col-md-3">
          <label className="form-label" style={{ fontSize: '13px', fontWeight: 600, color: '#0F172A', marginBottom: '6px' }}>
            Obtained Marks <span className="text-danger">*</span>
          </label>
          <input
            type="number"
            name="obtainedMarks"
            placeholder="e.g. 85"
            value={formData.obtainedMarks}
            onChange={handleChange}
            className="form-control"
            style={{ height: '40px', borderRadius: '8px', borderColor: '#D9E1EA', fontSize: '13.5px' }}
            required
          />
        </div>

        {/* Live Calculation Preview Box on same row as Obtained Marks */}
        <div className="col-12 col-md-6 d-flex flex-column justify-content-end">
          <div
            className="d-flex align-items-center justify-content-around px-3 border"
            style={{
              height: '40px',
              backgroundColor: '#F0FDF4',
              borderColor: '#BBF7D0',
              borderRadius: '8px'
            }}
          >
            <div className="d-flex align-items-center gap-2">
              <span style={{ fontSize: '12px', fontWeight: 600, color: '#166534' }}>Percentage</span>
              <span style={{ fontSize: '16px', fontWeight: 700, color: '#15803D' }}>
                {percentage !== null ? `${percentage}%` : '-'}
              </span>
            </div>
            <div style={{ width: '1px', height: '20px', backgroundColor: '#BBF7D0' }} />
            <div className="d-flex align-items-center gap-2">
              <span style={{ fontSize: '12px', fontWeight: 600, color: '#166534' }}>Grade</span>
              <span
                className="badge"
                style={{
                  backgroundColor: '#DCFCE7',
                  color: '#15803D',
                  fontSize: '12px',
                  fontWeight: 700,
                  padding: '3px 10px',
                  borderRadius: '6px',
                  border: '1px solid #86EFAC'
                }}
              >
                {grade}
              </span>
            </div>
          </div>
        </div>

        {/* Row 3: Faculty Remarks / Feedback */}
        <div className="col-12">
          <div className="d-flex justify-content-between align-items-center mb-1">
            <label className="form-label m-0" style={{ fontSize: '13px', fontWeight: 600, color: '#0F172A' }}>
              Faculty Remarks / Feedback
            </label>
            <span style={{ fontSize: '11px', color: '#94A3B8' }}>
              {(formData.remarks || '').length}/500
            </span>
          </div>
          <input
            type="text"
            name="remarks"
            maxLength={500}
            placeholder="e.g. Excellent performance. Keep it up!"
            value={formData.remarks}
            onChange={handleChange}
            className="form-control"
            style={{ height: '40px', borderRadius: '8px', borderColor: '#D9E1EA', fontSize: '13.5px' }}
          />
        </div>
      </div>

      {/* Row 4: Action Buttons properly aligned at bottom right */}
      <div className="d-flex justify-content-end align-items-center gap-2 mt-4">
        <button
          type="button"
          onClick={() => handleSaveAction('Draft')}
          disabled={isSubmitting || loading}
          className="btn btn-save-draft d-inline-flex align-items-center justify-content-center gap-2 border shadow-xs"
          style={{
            borderColor: '#8B1216',
            color: '#8B1216',
            backgroundColor: '#FFFFFF',
            borderRadius: '8px',
            height: '40px',
            padding: '0 22px',
            fontWeight: 600,
            fontSize: '13px',
            cursor: isSubmitting || loading ? 'not-allowed' : 'pointer',
            opacity: isSubmitting || loading ? 0.7 : 1
          }}
          title="Save as unpublished draft"
        >
          <Bookmark size={15} />
          <span>Save Draft</span>
        </button>

        <button
          type="button"
          onClick={() => handleSaveAction('Published')}
          disabled={isSubmitting || loading}
          className="btn btn-save-publish text-white d-inline-flex align-items-center justify-content-center gap-2 shadow-xs"
          style={{
            backgroundColor: '#8B1216',
            borderColor: '#8B1216',
            borderRadius: '8px',
            height: '40px',
            padding: '0 22px',
            fontWeight: 600,
            fontSize: '13px',
            cursor: isSubmitting || loading ? 'not-allowed' : 'pointer',
            opacity: isSubmitting || loading ? 0.7 : 1
          }}
          title="Save and publish marks"
        >
          <Send size={15} />
          <span>Save & Publish Marks</span>
        </button>
      </div>
    </div>
  );
}
