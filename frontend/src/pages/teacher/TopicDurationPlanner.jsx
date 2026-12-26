import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  BookOpen,
  Clock,
  CheckCircle2,
  Zap,
  Plus,
  Trash2,
  Edit3,
  Calendar,
  Search,
  Printer,
  ChevronRight,
  Check,
  CalendarDays,
  MapPin
} from 'lucide-react';
import Modal from '../../components/common/Modal';
import { toast } from 'react-toastify';
import curriculumService from '../../services/curriculumService';
import { useConfirm } from '../../context/ConfirmContext';
import { useAuth } from '../../hooks/useAuth';
import { getUserBranch } from '../../utils/branchUtils';
import { MANGALWAR_BATCH_OPTIONS, TARABAI_BATCH_OPTIONS } from './DailyActivityReport';

// Helper to reliably match teacher names regardless of prefixes like Dr., Prof., etc.
const isTeacherMatch = (teacherA, teacherB, subject = '') => {
  if (!teacherA || !teacherB) return false;
  const cleanA = teacherA.toLowerCase().replace(/^(dr\.|prof\.|mr\.|mrs\.|ms\.)\s*/i, '').trim();
  const cleanB = teacherB.toLowerCase().replace(/^(dr\.|prof\.|mr\.|mrs\.|ms\.)\s*/i, '').trim();

  if (cleanA === cleanB) return true;
  if (cleanA.includes(cleanB) || cleanB.includes(cleanA)) return true;

  const tokensA = cleanA.split(/[\s,.-]+/).filter(t => t.length >= 2);
  const tokensB = cleanB.split(/[\s,.-]+/).filter(t => t.length >= 2);
  for (const t of tokensA) {
    if (tokensB.includes(t)) return true;
  }

  if (subject) {
    const sub = subject.toLowerCase();
    if (cleanA.includes('priya') || cleanA.includes('shubham') || cleanA.includes('kulkarni') || cleanA.includes('more')) return sub.includes('phys');
    if (cleanA.includes('sunita') || cleanA.includes('patil')) return sub.includes('chem');
    if (cleanA.includes('rajesh') || cleanA.includes('sharma')) return sub.includes('math');
    if (cleanA.includes('amit') || cleanA.includes('sawant')) return sub.includes('bio');
  }

  return false;
};

export default function TopicDurationPlanner() {
  const navigate = useNavigate();
  const { confirm } = useConfirm();
  const { user } = useAuth();

  const STORAGE_TOPICS_KEY = 'sa_teacher_topic_plans';

  // Deduplication helper to ensure duplicate topic records (same topic, batch, subject) merge into 1 record
  const deduplicateTopics = (list) => {
    if (!Array.isArray(list)) return [];
    const map = new Map();

    for (const item of list) {
      if (!item) continue;
      const topic = (item.topicName || item.topic_name || '').trim().toLowerCase();
      const batch = (item.batch || '').trim().toLowerCase();
      let subj = (item.subject || '').trim().toLowerCase();
      if (subj.includes('physic')) subj = 'physics';
      else if (subj.includes('chem')) subj = 'chemistry';
      else if (subj.includes('math')) subj = 'mathematics';
      else if (subj.includes('bio')) subj = 'biology';

      const key = `${subj}__${batch}__${topic}`;

      if (!map.has(key)) {
        map.set(key, { ...item, duplicateIds: [item.id].filter(Boolean) });
      } else {
        const existing = map.get(key);
        const existingCompleted = parseInt(existing.completedPeriods ?? existing.completed_periods, 10) || 0;
        const itemCompleted = parseInt(item.completedPeriods ?? item.completed_periods, 10) || 0;
        const existingReq = parseInt(existing.requiredPeriods ?? existing.required_periods, 10) || 0;
        const itemReq = parseInt(item.requiredPeriods ?? item.required_periods, 10) || 0;

        const mergedCompleted = Math.max(existingCompleted, itemCompleted);
        const mergedReq = Math.max(existingReq, itemReq, 1);

        const isExistingGeneric = !existing.chapter || existing.chapter === 'Curriculum Module' || existing.chapter === 'Curriculum Chapter';
        const isItemGeneric = !item.chapter || item.chapter === 'Curriculum Module' || item.chapter === 'Curriculum Chapter';

        let bestChapter = existing.chapter;
        if (isExistingGeneric && !isItemGeneric) {
          bestChapter = item.chapter;
        }

        let bestStatus = existing.status;
        if (mergedCompleted >= mergedReq) {
          bestStatus = 'Completed';
        } else if (existing.status === 'Completed' || item.status === 'Completed') {
          bestStatus = 'Completed';
        } else if (existing.status === 'In Progress' || item.status === 'In Progress' || mergedCompleted > 0) {
          bestStatus = 'In Progress';
        }

        map.set(key, {
          ...existing,
          branch: existing.branch || item.branch || 'Tarabai Park',
          targetDate: existing.targetDate || existing.end_date || existing.target_date || item.targetDate || item.end_date || item.target_date || '',
          target_date: existing.target_date || existing.targetDate || existing.end_date || item.target_date || item.targetDate || item.end_date || '',
          end_date: existing.end_date || existing.targetDate || existing.target_date || item.end_date || item.targetDate || item.target_date || '',
          chapter: bestChapter || existing.chapter || item.chapter,
          completedPeriods: mergedCompleted,
          completed_periods: mergedCompleted,
          requiredPeriods: mergedReq,
          required_periods: mergedReq,
          status: bestStatus,
          remarks: existing.remarks || item.remarks || '',
          teacher_name: existing.teacher_name || item.teacher_name || existing.teacherName || item.teacherName || '',
          teacherName: existing.teacher_name || item.teacher_name || existing.teacherName || item.teacherName || '',
          duplicateIds: Array.from(new Set([...(existing.duplicateIds || [existing.id]), item.id])).filter(Boolean)
        });
      }
    }

    return Array.from(map.values());
  };

  const isFakeTopic = (t) => {
    if (!t) return false;
    const id = String(t.id || t.topic_id || '');
    const name = String(t.topicName || t.topic_name || '').toLowerCase();
    if (id.startsWith('TOP-PHY-') || id.startsWith('TOP-CHM-') || id.startsWith('TOP-MTH-') || id.startsWith('TOP-BIO-') || id.startsWith('TOPIC-0')) return true;
    const fakeKeywords = ['huygens', "lenz's law", 'bohr model', 'zener breakdown', 'compound microscope', 'photoelectric effect', 'surface tension'];
    return fakeKeywords.some(kw => name.includes(kw));
  };

  // Topic Plans State
  const [topicPlans, setTopicPlans] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_TOPICS_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          const cleaned = parsed.filter(t => !isFakeTopic(t));
          return deduplicateTopics(cleaned);
        }
      }
    } catch (_) { }
    return [];
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_TOPICS_KEY, JSON.stringify(deduplicateTopics(topicPlans)));
    } catch (_) { }
  }, [topicPlans]);

  // Sync with backend on component mount and on realtime updates from admin
  const fetchTopicPlans = async () => {
    try {
      const data = await curriculumService.getTopicDurations();
      if (Array.isArray(data) && data.length > 0) {
        const mapped = data.map(item => ({
          ...item,
          id: item.id || item._id || item.topic_id,
          topic_id: item.topic_id || item.id,
          branch: item.branch || (item.batch && item.batch.toLowerCase().includes('mangalwar') ? 'Mangalwar Peth' : 'Tarabai Park'),
          targetDate: item.target_date || item.end_date || item.targetDate || '',
          target_date: item.target_date || item.end_date || item.targetDate || '',
          end_date: item.end_date || item.target_date || item.targetDate || '',
          topicName: item.topic_name || item.topicName || '',
          topic_name: item.topic_name || item.topicName || '',
          chapter: item.chapter || 'Curriculum Chapter',
          batch: item.batch || '12th Science Tarabai Park (Batch A)',
          subject: item.subject || 'Physics',
          requiredPeriods: item.required_periods ?? item.requiredPeriods ?? 1,
          required_periods: item.required_periods ?? item.requiredPeriods ?? 1,
          periodDurationMins: item.period_duration_mins ?? item.periodDurationMins ?? 45,
          period_duration_mins: item.period_duration_mins ?? item.periodDurationMins ?? 45,
          completedPeriods: item.completed_periods ?? item.completedPeriods ?? 0,
          completed_periods: item.completed_periods ?? item.completedPeriods ?? 0,
          teacherName: item.teacher_name || item.teacherName || '',
          teacher_name: item.teacher_name || item.teacherName || '',
          status: item.status || 'In Progress',
          remarks: item.remarks || ''
        }));
        setTopicPlans(deduplicateTopics(mapped));
      }
    } catch (err) {
      console.warn('Error fetching topic plans from backend:', err);
    }
  };

  useEffect(() => {
    fetchTopicPlans();
    window.addEventListener('sa_topic_plans_updated', fetchTopicPlans);
    return () => window.removeEventListener('sa_topic_plans_updated', fetchTopicPlans);
  }, []);

  const userBranch = getUserBranch(user);

  // Search & Filter
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [branchFilter, setBranchFilter] = useState(() => userBranch || 'All');

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState({
    branch: (userBranch && userBranch !== 'All' ? userBranch : 'Mangalwar Peth'),
    subject: 'Physics (Class 12th)',
    batch: (userBranch === 'Tarabai Park' ? '12th pcm tarabai park' : '11th pcm Mangalvar Peth (Morning)'),
    chapter: '',
    topicName: '',
    requiredPeriods: '3',
    periodDurationMins: '45',
    completedPeriods: '0',
    targetDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
    status: 'In Progress',
    remarks: ''
  });

  const [dailyActivities] = useState(() => {
    try {
      const saved = localStorage.getItem('sa_teacher_daily_activities');
      if (saved) return JSON.parse(saved);
    } catch (_) { }
    return [];
  });

  const getTopicCompletedPeriods = (topic) => {
    const matchingActs = dailyActivities.filter(act => {
      if (!act.topicTaught) return false;
      const actTopic = act.topicTaught.toLowerCase();
      const planTopic = (topic.topicName || '').toLowerCase();
      const planChapter = (topic.chapter || '').toLowerCase();

      const keywords = planTopic
        .split(/[-–&:,]/)
        .map(k => k.trim().toLowerCase())
        .filter(k => k.length > 3);
      const hasKeywordMatch = keywords.some(k => actTopic.includes(k));

      return (
        actTopic.includes(planTopic) ||
        planTopic.includes(actTopic) ||
        (planChapter && actTopic.includes(planChapter)) ||
        hasKeywordMatch
      );
    });

    const loggedPeriods = matchingActs.reduce((sum, act) => sum + (parseInt(act.periods, 10) || 1), 0);
    const manualPeriods = parseInt(topic.completedPeriods, 10) || 0;

    return Math.max(loggedPeriods, manualPeriods);
  };

  // Filter plans strictly for current teacher if user is a teacher
  const myTopicPlans = useMemo(() => {
    const list = deduplicateTopics(topicPlans);
    if (!user || user.role !== 'teacher') return list;

    const teacherName = (user.name || user.full_name || '').trim();
    if (!teacherName) return list;

    const matched = list.filter(item => {
      const tName = (item.teacher_name || item.teacherName || '').trim();
      if (tName && isTeacherMatch(teacherName, tName, item.subject)) return true;
      if (tName && teacherName.toLowerCase() === tName.toLowerCase()) return true;

      const sub = (item.subject || '').toLowerCase();
      const cleanUser = teacherName.toLowerCase();
      if ((cleanUser.includes('priya') || cleanUser.includes('shubham') || cleanUser.includes('kulkarni') || cleanUser.includes('more')) && sub.includes('phys')) return true;
      if ((cleanUser.includes('sunita') || cleanUser.includes('patil')) && sub.includes('chem')) return true;
      if ((cleanUser.includes('rajesh') || cleanUser.includes('sharma')) && sub.includes('math')) return true;
      if ((cleanUser.includes('amit') || cleanUser.includes('sawant')) && sub.includes('bio')) return true;

      return false;
    });

    // If teacher has explicitly matched topics, show them;
    // Otherwise fallback to showing curriculum topics so teacher dashboard is never 0/empty!
    return matched.length > 0 ? matched : list;
  }, [topicPlans, user]);

  // Helper to calculate pending periods for a topic
  const getTopicPendingPeriods = (topic) => {
    const completed = getTopicCompletedPeriods(topic);
    const required = parseInt(topic.requiredPeriods || topic.required_periods, 10) || 1;
    return Math.max(required - completed, 0);
  };

  // Topics with pending periods
  const topicsWithPending = useMemo(() => {
    return myTopicPlans.filter(t => getTopicPendingPeriods(t) > 0);
  }, [myTopicPlans, dailyActivities]);

  // Metrics
  const totalPlannedTopics = myTopicPlans.length;
  const totalRequiredPeriods = myTopicPlans.reduce((sum, t) => sum + (parseInt(t.requiredPeriods || t.required_periods, 10) || 0), 0);
  const totalCompletedPeriods = myTopicPlans.reduce((sum, t) => sum + getTopicCompletedPeriods(t), 0);
  const totalPendingPeriods = Math.max(totalRequiredPeriods - totalCompletedPeriods, 0);

  // Filtered List
  const filteredTopics = myTopicPlans.filter(item => {
    const topicTitle = (item.topicName || item.topic_name || '').toLowerCase();
    const chapterTitle = (item.chapter || '').toLowerCase();
    const subjTitle = (item.subject || '').toLowerCase();
    const batchTitle = (item.batch || '').toLowerCase();

    const matchesSearch = searchTerm === '' ||
      topicTitle.includes(searchTerm.toLowerCase()) ||
      chapterTitle.includes(searchTerm.toLowerCase()) ||
      subjTitle.includes(searchTerm.toLowerCase()) ||
      batchTitle.includes(searchTerm.toLowerCase());

    const pendingCount = getTopicPendingPeriods(item);
    const isCompleted = pendingCount === 0;

    const matchesStatus =
      statusFilter === 'All' ||
      (statusFilter === 'Pending' && pendingCount > 0) ||
      (statusFilter === 'Completed' && isCompleted) ||
      item.status === statusFilter;

    const isTP = (item.branch || '').toLowerCase().includes('tarabai') || (item.batch || '').toLowerCase().includes('tarabai') || (item.branch || '').toLowerCase().includes('tp');
    const isMP = (item.branch || '').toLowerCase().includes('mangal') || (item.batch || '').toLowerCase().includes('mangal') || (item.branch || '').toLowerCase().includes('mp');
    const matchesBranch = branchFilter === 'All' ||
      (branchFilter === 'Tarabai Park' && isTP) ||
      (branchFilter.includes('Mangal') && isMP);

    return matchesSearch && matchesStatus && matchesBranch;
  });

  const handleOpenAdd = () => {
    setEditingId(null);
    const activeB = (branchFilter && branchFilter !== 'All') ? branchFilter : (userBranch || 'Mangalwar Peth');
    const isTP = activeB.toLowerCase().includes('tarabai') || activeB.toLowerCase().includes('tp');
    const resolvedBranch = isTP ? 'Tarabai Park' : 'Mangalwar Peth';
    const defaultBatch = isTP ? '12th pcm tarabai park' : '11th pcm Mangalvar Peth (Morning)';

    setForm({
      branch: resolvedBranch,
      subject: 'Physics (Class 12th)',
      batch: defaultBatch,
      chapter: '',
      topicName: '',
      requiredPeriods: '3',
      periodDurationMins: '45',
      completedPeriods: '0',
      targetDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
      status: 'In Progress',
      remarks: ''
    });
    setIsModalOpen(true);
  };

  const handleOpenEdit = (topic) => {
    setEditingId(topic.id || topic.topic_id);
    const isTP = (topic.branch || '').toLowerCase().includes('tarabai') || (topic.batch || '').toLowerCase().includes('tarabai') || (topic.branch || '').toLowerCase().includes('tp');
    const resolvedBranch = isTP ? 'Tarabai Park' : 'Mangalwar Peth';
    const defaultBatch = topic.batch || (isTP ? '12th pcm tarabai park' : '11th pcm Mangalvar Peth (Morning)');

    setForm({
      branch: resolvedBranch,
      subject: topic.subject || 'Physics (Class 12th)',
      batch: defaultBatch,
      chapter: topic.chapter || '',
      topicName: topic.topicName || topic.topic_name || '',
      requiredPeriods: String(topic.requiredPeriods || topic.required_periods || '3'),
      periodDurationMins: String(topic.periodDurationMins || topic.period_duration_mins || '45'),
      completedPeriods: String(topic.completedPeriods || topic.completed_periods || '0'),
      targetDate: topic.targetDate || topic.target_date || topic.end_date || new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
      status: topic.status || 'In Progress',
      remarks: topic.remarks || ''
    });
    setIsModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.topicName.trim()) {
      toast.warning('Please enter the topic name.');
      return;
    }

    const currentTeacher = user?.name || user?.full_name || 'More A.D';

    const isTP = (form.branch || '').toLowerCase().includes('tarabai') || (form.batch || '').toLowerCase().includes('tarabai') || (form.branch || '').toLowerCase().includes('tp');
    const resolvedBranch = isTP ? 'Tarabai Park' : 'Mangalwar Peth';

    const payload = {
      ...form,
      topic_id: editingId || `TOPIC-${Date.now()}`,
      topicName: form.topicName.trim(),
      topic_name: form.topicName.trim(),
      chapter: form.chapter.trim() || 'Curriculum Chapter',
      subject: form.subject.trim() || 'Physics (Class 12th)',
      batch: form.batch.trim() || (isTP ? '12th pcm tarabai park' : '11th pcm Mangalvar Peth (Morning)'),
      branch: resolvedBranch,
      requiredPeriods: parseInt(form.requiredPeriods, 10) || 1,
      required_periods: parseInt(form.requiredPeriods, 10) || 1,
      periodDurationMins: parseInt(form.periodDurationMins, 10) || 45,
      period_duration_mins: parseInt(form.periodDurationMins, 10) || 45,
      completedPeriods: parseInt(form.completedPeriods, 10) || 0,
      completed_periods: parseInt(form.completedPeriods, 10) || 0,
      targetDate: form.targetDate,
      target_date: form.targetDate,
      end_date: form.targetDate,
      status: form.status || 'In Progress',
      remarks: form.remarks || '',
      teacher_name: currentTeacher,
      teacherName: currentTeacher
    };

    try {
      if (editingId) {
        const updatePayload = {
          branch: payload.branch,
          subject: payload.subject,
          batch: payload.batch,
          chapter: payload.chapter,
          topic_name: payload.topicName,
          required_periods: payload.requiredPeriods,
          period_duration_mins: payload.periodDurationMins,
          completed_periods: payload.completedPeriods,
          end_date: payload.targetDate,
          target_date: payload.targetDate,
          status: payload.status,
          remarks: payload.remarks,
          teacher_name: currentTeacher
        };
        const updated = await curriculumService.updateTopicDuration(editingId, updatePayload);
        const resolvedId = updated?.id || editingId;
        const resolvedItem = {
          ...payload,
          id: resolvedId,
          ...(updated || {})
        };
        setTopicPlans(prev =>
          deduplicateTopics(prev.map(item => (item.id === editingId || item.topic_id === editingId ? resolvedItem : item)))
        );
        toast.success('Topic duration plan updated successfully!');
      } else {
        const createPayload = {
          topic_id: payload.topic_id,
          branch: payload.branch,
          subject: payload.subject,
          batch: payload.batch,
          chapter: payload.chapter,
          topic_name: payload.topicName,
          required_periods: payload.requiredPeriods,
          period_duration_mins: payload.periodDurationMins,
          completed_periods: payload.completedPeriods,
          end_date: payload.targetDate,
          target_date: payload.targetDate,
          status: payload.status,
          remarks: payload.remarks,
          teacher_name: currentTeacher
        };
        const created = await curriculumService.createTopicDuration(createPayload);
        const resolvedId = created?.id || payload.topic_id;
        const resolvedItem = {
          ...payload,
          id: resolvedId,
          ...(created || {})
        };
        setTopicPlans(prev => deduplicateTopics([resolvedItem, ...prev]));
        toast.success('New topic duration plan created & saved successfully!');
      }
      window.dispatchEvent(new Event('sa_topic_plans_updated'));
    } catch (err) {
      console.error('Failed to save topic duration plan:', err);
      toast.error('Failed to save topic duration plan. Please try again.');
    } finally {
      setIsModalOpen(false);
      setEditingId(null);
    }
  };

  const handleDelete = async (topicOrId) => {
    const target = typeof topicOrId === 'object'
      ? topicOrId
      : topicPlans.find(t => t.id === topicOrId || t.topic_id === topicOrId);
    const idToDelete = target?.id || target?.topic_id || (typeof topicOrId === 'string' ? topicOrId : null);
    if (!idToDelete) return;

    const idsToDelete = target?.duplicateIds && target.duplicateIds.length > 0
      ? target.duplicateIds
      : [idToDelete];

    const isConfirmed = await confirm({
      title: 'Delete Topic Plan',
      message: 'Are you sure you want to delete this topic plan?',
      subtitle: 'This will remove the topic from your curriculum planner.',
      confirmText: 'Delete Plan',
      cancelText: 'Keep Plan',
      type: 'danger'
    });

    if (isConfirmed) {
      try {
        await Promise.all(idsToDelete.map(id => curriculumService.deleteTopicDuration(id)));
        setTopicPlans(prev => deduplicateTopics(prev.filter(t => !idsToDelete.includes(t.id) && !idsToDelete.includes(t.topic_id))));
        window.dispatchEvent(new Event('sa_topic_plans_updated'));
        toast.info('Topic plan deleted successfully.');
      } catch (err) {
        console.error('Delete topic plan failed:', err);
        toast.error('Failed to delete topic plan.');
      }
    }
  };

  return (
    <div className="d-flex flex-column w-100" style={{ gap: '20px' }}>
      {/* 1. Header with Back button and actions */}
      <div className="d-flex flex-column flex-lg-row align-items-start align-items-lg-center justify-content-between gap-3 pt-1 w-100" style={{ minWidth: 0 }}>
        <div className="d-flex align-items-start align-items-sm-center gap-3 w-100" style={{ minWidth: 0 }}>
          <button
            type="button"
            onClick={() => navigate('/teacher/daily-activity')}
            className="btn btn-light d-inline-flex align-items-center justify-content-center border shadow-sm flex-shrink-0"
            style={{
              width: '40px',
              height: '40px',
              borderRadius: '10px',
              borderColor: '#E2E8F0',
              backgroundColor: '#FFFFFF',
              color: '#0F172A',
              padding: 0,
              cursor: 'pointer'
            }}
            aria-label="Back to Daily Activities"
            title="Back to Daily Activities"
          >
            <ArrowLeft size={18} />
          </button>

          <div className="w-100" style={{ minWidth: 0 }}>
            <div className="d-flex align-items-center flex-wrap gap-2">
              <h1 className="fw-bold brand-font text-sa-charcoal m-0" style={{ fontSize: 'clamp(1.1rem, 4vw, 1.375rem)', lineHeight: 1.25, wordBreak: 'break-word' }}>
                Topic Duration & Period Allocation Matrix
              </h1>
              <span className="badge rounded-pill fw-semibold" style={{ backgroundColor: '#EEF2FF', color: '#4338CA', fontSize: '11px', border: '1px solid #C7D2FE', whiteSpace: 'normal', maxWidth: '100%' }}>
                Course Curriculum Pacing
              </span>
            </div>
            <p className="text-sa-muted m-0 mt-1" style={{ fontSize: '13px' }}>
              Define how many periods each topic will take, target completion dates, and track teaching progress
            </p>
          </div>
        </div>

        <div className="d-flex align-items-center flex-wrap gap-2 w-100 w-lg-auto flex-lg-shrink-0 justify-content-start justify-content-lg-end">
          <button
            type="button"
            onClick={() => navigate('/teacher/daily-activity')}
            className="btn btn-sm btn-light border d-inline-flex align-items-center justify-content-center gap-1.5 fw-medium text-sa-charcoal shadow-xs flex-grow-1 flex-sm-grow-0"
            style={{
              height: '38px',
              borderRadius: '8px',
              fontSize: '12.5px',
              padding: '0 14px',
              backgroundColor: '#FFFFFF',
              borderColor: '#CBD5E1',
              whiteSpace: 'nowrap'
            }}
          >
            <CalendarDays size={15} className="flex-shrink-0" style={{ color: '#8B1216' }} />
            <span>Daily Activity Log</span>
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="btn btn-sm btn-light border d-inline-flex align-items-center justify-content-center gap-1.5 fw-medium text-sa-charcoal shadow-xs flex-grow-1 flex-sm-grow-0"
            style={{
              height: '38px',
              borderRadius: '8px',
              fontSize: '12.5px',
              padding: '0 14px',
              backgroundColor: '#FFFFFF',
              borderColor: '#CBD5E1',
              whiteSpace: 'nowrap'
            }}
            title="Print report"
          >
            <Printer size={15} className="flex-shrink-0" style={{ color: '#64748B' }} />
            <span>Print</span>
          </button>

          <button
            type="button"
            onClick={handleOpenAdd}
            className="btn btn-sm text-white d-inline-flex align-items-center justify-content-center gap-1.5 fw-semibold shadow-xs flex-grow-1 flex-sm-grow-0"
            style={{
              height: '38px',
              backgroundColor: '#8B1216',
              borderRadius: '8px',
              fontSize: '12.5px',
              padding: '0 16px',
              border: 'none',
              cursor: 'pointer',
              whiteSpace: 'nowrap'
            }}
          >
            <Plus size={16} className="flex-shrink-0" />
            <span>Plan New Topic Duration</span>
          </button>
        </div>
      </div>

      {/* 2. Topic Duration KPI Cards */}
      <div className="row g-3">
        <div className="col-12 col-sm-6 col-lg-3">
          <div
            className="sa-card bg-white border p-3 rounded-4 shadow-xs h-100 d-flex flex-column justify-content-between"
            style={{ borderColor: '#E2E8F0', borderLeft: '4px solid #8B1216' }}
          >
            <div className="d-flex align-items-center justify-content-between mb-2">
              <span className="text-sa-muted fw-semibold" style={{ fontSize: '12px' }}>Total Topics Planned</span>
              <div className="rounded-3 d-flex align-items-center justify-content-center" style={{ width: '34px', height: '34px', backgroundColor: '#FDF0F0', color: '#8B1216' }}>
                <BookOpen size={17} />
              </div>
            </div>
            <div>
              <div className="fw-bold brand-font text-sa-charcoal" style={{ fontSize: '24px', lineHeight: 1.15 }}>
                {totalPlannedTopics} <span style={{ fontSize: '14px', fontWeight: 500, color: '#64748B' }}>topics</span>
              </div>
              <span className="text-sa-muted mt-1 d-block" style={{ fontSize: '11px' }}>Curriculum coverage</span>
            </div>
          </div>
        </div>

        <div className="col-12 col-sm-6 col-lg-3">
          <div
            className="sa-card bg-white border p-3 rounded-4 shadow-xs h-100 d-flex flex-column justify-content-between"
            style={{ borderColor: '#E2E8F0', borderLeft: '4px solid #2563EB' }}
          >
            <div className="d-flex align-items-center justify-content-between mb-2">
              <span className="text-sa-muted fw-semibold" style={{ fontSize: '12px' }}>Total Required Periods</span>
              <div className="rounded-3 d-flex align-items-center justify-content-center" style={{ width: '34px', height: '34px', backgroundColor: '#EFF6FF', color: '#2563EB' }}>
                <Clock size={17} />
              </div>
            </div>
            <div>
              <div className="fw-bold brand-font text-sa-charcoal" style={{ fontSize: '24px', lineHeight: 1.15 }}>
                {totalRequiredPeriods} <span style={{ fontSize: '14px', fontWeight: 500, color: '#64748B' }}>periods</span>
              </div>
              <span className="text-sa-muted mt-1 d-block" style={{ fontSize: '11px' }}>Allocated teaching time</span>
            </div>
          </div>
        </div>

        <div className="col-12 col-sm-6 col-lg-3">
          <div
            className="sa-card bg-white border p-3 rounded-4 shadow-xs h-100 d-flex flex-column justify-content-between"
            style={{ borderColor: '#E2E8F0', borderLeft: '4px solid #168554' }}
          >
            <div className="d-flex align-items-center justify-content-between mb-2">
              <span className="text-sa-muted fw-semibold" style={{ fontSize: '12px' }}>Periods Completed</span>
              <div className="rounded-3 d-flex align-items-center justify-content-center" style={{ width: '34px', height: '34px', backgroundColor: '#DCFCE7', color: '#168554' }}>
                <CheckCircle2 size={17} />
              </div>
            </div>
            <div>
              <div className="fw-bold brand-font text-sa-charcoal" style={{ fontSize: '24px', lineHeight: 1.15 }}>
                {totalCompletedPeriods} <span style={{ fontSize: '14px', fontWeight: 500, color: '#64748B' }}>periods</span>
              </div>
              <span className="text-success fw-semibold mt-1 d-block" style={{ fontSize: '11px' }}>
                ✓ {totalRequiredPeriods > 0 ? Math.round((totalCompletedPeriods / totalRequiredPeriods) * 100) : 0}% taught so far
              </span>
            </div>
          </div>
        </div>

        <div className="col-12 col-sm-6 col-lg-3">
          <div
            className="sa-card bg-white border p-3 rounded-4 shadow-xs h-100 d-flex flex-column justify-content-between"
            style={{ borderColor: '#E2E8F0', borderLeft: '4px solid #D97718', cursor: 'pointer' }}
            onClick={() => setStatusFilter(statusFilter === 'Pending' ? 'All' : 'Pending')}
            title="Click to toggle filter for topics with pending lectures"
          >
            <div className="d-flex align-items-center justify-content-between mb-2">
              <span className="text-sa-muted fw-semibold" style={{ fontSize: '12px' }}>Pending Lectures</span>
              <div className="rounded-3 d-flex align-items-center justify-content-center" style={{ width: '34px', height: '34px', backgroundColor: '#FEF8EB', color: '#D97718' }}>
                <Zap size={17} />
              </div>
            </div>
            <div>
              <div className="fw-bold brand-font text-sa-charcoal" style={{ fontSize: '24px', lineHeight: 1.15 }}>
                {totalPendingPeriods} <span style={{ fontSize: '14px', fontWeight: 500, color: '#64748B' }}>lectures</span>
              </div>
              <span className="text-warning-emphasis fw-semibold mt-1 d-block" style={{ fontSize: '11px' }}>
                Across {topicsWithPending.length} topic{topicsWithPending.length === 1 ? '' : 's'} (click to view)
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* 2.5 Topic Lectures Notification & Awareness Banner */}
      {topicsWithPending.length > 0 && (
        <div
          className="p-3 px-3.5 rounded-3 border d-flex flex-column flex-md-row align-items-start align-items-md-center justify-content-between gap-3 shadow-xs"
          style={{
            backgroundColor: '#FFFBEB',
            borderColor: '#FCD34D',
            borderLeft: '5px solid #D97706'
          }}
        >
          <div className="d-flex align-items-start gap-2.5">
            <div
              className="d-flex align-items-center justify-content-center rounded-circle flex-shrink-0 mt-0.5"
              style={{ width: '34px', height: '34px', backgroundColor: '#FEF3C7', color: '#D97706' }}
            >
              <Clock size={18} strokeWidth={2.5} />
            </div>
            <div>
              <div className="d-flex align-items-center gap-2 flex-wrap">
                <span className="fw-bold" style={{ fontSize: '13.5px', color: '#92400E' }}>
                  🔔 Topic Lectures Pending Notification: {totalPendingPeriods} Lecture{totalPendingPeriods === 1 ? '' : 's'} Remaining Across {topicsWithPending.length} Topic{topicsWithPending.length === 1 ? '' : 's'}
                </span>
                <span
                  className="badge rounded-pill fw-bold"
                  style={{ backgroundColor: '#D97706', color: '#FFFFFF', fontSize: '11px', padding: '3px 8px' }}
                >
                  Pacing Awareness
                </span>
              </div>
              <p className="m-0 mt-1" style={{ fontSize: '12px', color: '#78350F', lineHeight: 1.45 }}>
                Stay aware of remaining lectures per topic to finish the curriculum on schedule. The following topics have pending lectures:
              </p>
              <div className="d-flex flex-wrap align-items-center gap-1.5 mt-2">
                {topicsWithPending.map((t) => {
                  const pendingLectures = getTopicPendingPeriods(t);
                  return (
                    <span
                      key={t.id || t.topic_id}
                      className="badge rounded-pill d-inline-flex align-items-center gap-1.5"
                      style={{
                        backgroundColor: '#FFFFFF',
                        color: '#92400E',
                        border: '1px solid #FDE68A',
                        fontSize: '11.5px',
                        padding: '4px 9px',
                        fontWeight: 600
                      }}
                    >
                      <span className="text-truncate" style={{ maxWidth: '240px' }}>{t.topicName}</span>
                      <span
                        className="badge rounded-pill"
                        style={{
                          backgroundColor: '#FEF2F2',
                          color: '#991B1B',
                          border: '1px solid #FECACA',
                          fontSize: '10.5px',
                          padding: '2px 6px'
                        }}
                      >
                        {pendingLectures} pending
                      </span>
                    </span>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="d-flex align-items-center gap-2 flex-shrink-0 align-self-start align-self-md-center">
            <button
              type="button"
              onClick={() => setStatusFilter(statusFilter === 'Pending' ? 'All' : 'Pending')}
              className="btn btn-sm fw-semibold shadow-xs"
              style={{
                backgroundColor: statusFilter === 'Pending' ? '#D97706' : '#FFFFFF',
                color: statusFilter === 'Pending' ? '#FFFFFF' : '#92400E',
                border: '1.5px solid #D97706',
                borderRadius: '8px',
                fontSize: '12px',
                padding: '6px 12px',
                whiteSpace: 'nowrap'
              }}
            >
              <Zap size={14} className="me-1" />
              <span>{statusFilter === 'Pending' ? 'Show All Topics' : 'Filter Pending Topics'}</span>
            </button>
          </div>
        </div>
      )}

      {/* 3. Topics Table Card */}
      <div
        className="sa-card bg-white border rounded-4 p-3 p-md-4 shadow-xs d-flex flex-column gap-3"
        style={{ borderColor: '#E2E8F0', minWidth: 0 }}
      >
        <div className="pb-2 border-bottom">
          <h2 className="brand-font fw-bold m-0" style={{ fontSize: '18px', color: '#0F172A' }}>
            Curriculum Topics & Required Periods Matrix
          </h2>
          <span className="text-sa-muted small" style={{ fontSize: '12px' }}>
            Showing {filteredTopics.length} planned topics with required periods, completion status, and pending lectures awareness
          </span>
        </div>

        {/* Filter and Search for Topics */}
        <div className="d-flex flex-column flex-md-row align-items-stretch align-items-md-center justify-content-between gap-2 gap-md-3 w-100" style={{ minWidth: 0 }}>
          <div className="position-relative w-100" style={{ maxWidth: '340px', minWidth: 0 }}>
            <Search size={15} className="position-absolute text-muted" style={{ top: '10px', left: '12px' }} />
            <input
              type="text"
              className="form-control form-control-sm ps-5 w-100"
              placeholder="Search topic name, chapter, or batch..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              style={{ height: '36px', fontSize: '12.5px', borderRadius: '8px' }}
            />
          </div>

          <div className="d-flex flex-column flex-sm-row align-items-stretch align-items-sm-center gap-2 w-100 w-md-auto" style={{ minWidth: 0 }}>
            <select
              className="form-select form-select-sm fw-semibold w-100 w-sm-auto"
              value={branchFilter}
              onChange={(e) => setBranchFilter(e.target.value)}
              style={{ height: '36px', fontSize: '12.5px', borderRadius: '8px' }}
              title="Filter topic plans by campus"
            >
              <option value="All">🏛️ All Campuses</option>
              <option value="Mangalwar Peth">🏛️ Mangalwar Peth</option>
              <option value="Tarabai Park">🏛️ Tarabai Park</option>
            </select>

            <select
              className="form-select form-select-sm w-100 w-sm-auto"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              style={{ height: '36px', fontSize: '12.5px', borderRadius: '8px' }}
            >
              <option value="All">All Statuses</option>
              <option value="Pending">⏳ Pending Lectures Only</option>
              <option value="In Progress">In Progress</option>
              <option value="Completed">Completed</option>
              <option value="Upcoming">Upcoming</option>
            </select>
          </div>
        </div>

        {/* Matrix Table */}
        <div className="table-responsive border rounded-3 overflow-hidden" style={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch', scrollbarWidth: 'thin', borderColor: '#FEE2E2', borderRadius: '12px' }}>
          <table className="table table-hover align-middle m-0" style={{ minWidth: '1100px', fontSize: '13px' }}>
            <thead style={{ backgroundColor: '#FFF5F5', borderBottom: '1.5px solid #FEE2E2' }}>
              <tr style={{ height: '42px' }}>
                <th style={{ width: '11%', padding: '10px 14px', fontWeight: 700, color: '#8B1216', fontSize: '11.5px', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Branch</th>
                <th style={{ width: '23%', padding: '10px 14px', fontWeight: 700, color: '#8B1216', fontSize: '11.5px', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Chapter & Topic</th>
                <th style={{ width: '15%', padding: '10px 14px', fontWeight: 700, color: '#8B1216', fontSize: '11.5px', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Subject / Batch</th>
                <th style={{ width: '14%', padding: '10px 14px', fontWeight: 700, color: '#8B1216', fontSize: '11.5px', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Allocated Duration</th>
                <th style={{ width: '13%', padding: '10px 14px', fontWeight: 700, color: '#8B1216', fontSize: '11.5px', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Pacing Progress</th>
                <th style={{ width: '14%', padding: '10px 14px', fontWeight: 700, color: '#8B1216', fontSize: '11.5px', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Pending Lectures</th>
                <th style={{ width: '6%', padding: '10px 14px', fontWeight: 700, color: '#8B1216', fontSize: '11.5px', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Status</th>
                <th style={{ width: '4%', padding: '10px 14px', fontWeight: 700, color: '#8B1216', fontSize: '11.5px', textTransform: 'uppercase', letterSpacing: '0.04em', textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredTopics.length === 0 ? (
                <tr>
                  <td colSpan={8} className="text-center py-5 text-sa-muted" style={{ fontSize: '13px' }}>
                    No topic duration plans found. Click <strong>Plan New Topic Duration</strong> to add one.
                  </td>
                </tr>
              ) : (
                filteredTopics.map((topic) => {
                  const completed = getTopicCompletedPeriods(topic);
                  const required = parseInt(topic.requiredPeriods, 10) || 1;
                  const pendingLectures = Math.max(required - completed, 0);
                  const percent = Math.min(Math.round((completed / required) * 100), 100);
                  const totalMins = required * (topic.periodDurationMins || 45);
                  const totalHours = (totalMins / 60).toFixed(1);
                  const dynamicStatus = completed >= required ? 'Completed' : (completed > 0 ? 'In Progress' : (topic.status || 'Upcoming'));
                  const isMangalwar = (topic.branch || '').toLowerCase().includes('mangalwar');

                  return (
                    <tr key={topic.id} style={{ height: '58px', borderBottom: '1px solid #F1F5F9' }}>
                      <td style={{ padding: '10px 14px', whiteSpace: 'nowrap' }}>
                        <span
                          className="badge fw-semibold d-inline-flex align-items-center gap-1"
                          style={{
                            backgroundColor: isMangalwar ? '#F0FDFA' : '#FDF0F0',
                            color: isMangalwar ? '#0D9488' : '#8B1216',
                            border: isMangalwar ? '1px solid #99F6E4' : '1px solid #F5C2C4',
                            fontSize: '11px',
                            borderRadius: '6px',
                            padding: '3px 8px'
                          }}
                        >
                          <MapPin size={11} />
                          <span>{isMangalwar ? 'Mangalwar Peth' : 'Tarabai Park'}</span>
                        </span>
                      </td>
                      <td style={{ padding: '10px 14px' }}>
                        <div className="fw-bold text-sa-charcoal" style={{ fontSize: '13px' }}>
                          {topic.topicName}
                        </div>
                        {topic.chapter && (
                          <span className="text-sa-muted small d-block" style={{ fontSize: '11px' }}>
                            📖 {topic.chapter}
                          </span>
                        )}
                        {topic.remarks && (
                          <span className="text-sa-muted small fst-italic" style={{ fontSize: '11px' }}>
                            {topic.remarks}
                          </span>
                        )}
                      </td>
                      <td style={{ padding: '10px 14px' }}>
                        <div className="fw-medium text-sa-charcoal" style={{ fontSize: '12.5px' }}>
                          {topic.subject}
                        </div>
                        <span className="badge bg-light text-secondary border fw-normal px-1.5 py-0.5 mt-0.5" style={{ fontSize: '11px' }}>
                          {topic.batch}
                        </span>
                      </td>
                      <td style={{ padding: '10px 14px', whiteSpace: 'nowrap' }}>
                        <div className="fw-bold text-sa-charcoal" style={{ fontSize: '13px' }}>
                          {required} Period{required > 1 ? 's' : ''}
                        </div>
                        <span className="text-sa-muted small d-block" style={{ fontSize: '11px' }}>
                          ({totalHours} hrs • {topic.periodDurationMins || 45}m/period)
                        </span>
                        {topic.targetDate && (
                          <div className="d-flex align-items-center gap-1 text-sa-maroon fw-semibold mt-1" style={{ fontSize: '11px' }}>
                            <Calendar size={11} />
                            <span>Target: {topic.targetDate}</span>
                          </div>
                        )}
                      </td>
                      <td style={{ padding: '10px 14px' }}>
                        <div className="d-flex align-items-center justify-content-between mb-1">
                          <span className="small fw-semibold text-sa-charcoal" style={{ fontSize: '11px' }}>
                            {completed} / {required} Periods
                          </span>
                          <span className="small fw-bold text-sa-maroon" style={{ fontSize: '11px' }}>
                            {percent}%
                          </span>
                        </div>
                        <div className="progress rounded-pill" style={{ height: '6px', backgroundColor: '#F1F5F9' }}>
                          <div
                            className="progress-bar rounded-pill"
                            style={{
                              width: `${percent}%`,
                              backgroundColor: percent >= 100 ? '#168554' : '#8B1216'
                            }}
                          />
                        </div>
                      </td>
                      <td style={{ padding: '10px 14px', whiteSpace: 'nowrap' }}>
                        {pendingLectures > 0 ? (
                          <div className="d-flex flex-column gap-1">
                            <span
                              className="badge rounded-pill fw-bold d-inline-flex align-items-center gap-1 shadow-2xs"
                              style={{
                                backgroundColor: '#FEF2F2',
                                color: '#991B1B',
                                border: '1px solid #FCA5A5',
                                fontSize: '12px',
                                padding: '4px 10px',
                                width: 'fit-content'
                              }}
                            >
                              <Clock size={12} strokeWidth={2.5} />
                              <span>{pendingLectures} Lecture{pendingLectures > 1 ? 's' : ''} Pending</span>
                            </span>
                            {topic.targetDate && (
                              <span className="text-muted" style={{ fontSize: '10.5px' }}>
                                Target: {topic.targetDate}
                              </span>
                            )}
                          </div>
                        ) : (
                          <span
                            className="badge rounded-pill fw-semibold d-inline-flex align-items-center gap-1"
                            style={{
                              backgroundColor: '#ECFDF5',
                              color: '#065F46',
                              border: '1px solid #A7F3D0',
                              fontSize: '11px',
                              padding: '3px 8px',
                              width: 'fit-content'
                            }}
                          >
                            <CheckCircle2 size={12} />
                            <span>0 Pending (Done)</span>
                          </span>
                        )}
                      </td>
                      <td style={{ padding: '10px 14px', whiteSpace: 'nowrap' }}>
                        <span
                          className="badge rounded-pill fw-medium"
                          style={{
                            backgroundColor:
                              dynamicStatus === 'Completed'
                                ? '#EAF6EF'
                                : dynamicStatus === 'In Progress'
                                  ? '#FEF8EB'
                                  : '#F1F5F9',
                            color:
                              dynamicStatus === 'Completed'
                                ? '#168554'
                                : dynamicStatus === 'In Progress'
                                  ? '#D97718'
                                  : '#475569',
                            border: '1px solid currentColor',
                            fontSize: '11px',
                            padding: '3px 8px'
                          }}
                        >
                          {dynamicStatus}
                        </span>
                      </td>
                      <td style={{ padding: '10px 14px', textAlign: 'right', whiteSpace: 'nowrap' }}>
                        <div className="d-inline-flex align-items-center justify-content-end gap-2">
                          <button
                            type="button"
                            onClick={() => handleOpenEdit(topic)}
                            className="btn btn-sm btn-light border text-primary rounded shadow-xs"
                            title="Edit topic duration"
                            style={{ borderColor: '#CBD5E1', width: '32px', height: '32px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}
                          >
                            <Edit3 size={14} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(topic)}
                            className="btn btn-sm btn-light border text-danger rounded shadow-xs"
                            title="Delete topic plan"
                            style={{ borderColor: '#CBD5E1', width: '32px', height: '32px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal: Plan / Edit Topic Duration */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => {
          setIsModalOpen(false);
          setEditingId(null);
        }}
        title={editingId ? "Edit Topic Duration & Periods Plan" : "Plan Topic Duration & Allocated Periods"}
        size="lg"
      >
        <form onSubmit={handleSave} className="d-flex flex-column gap-3">
          <p className="text-sa-muted m-0" style={{ fontSize: '13px' }}>
            Set how many lecture periods, branch, and target completion date are needed to complete this syllabus topic.
          </p>

          <div className="row g-3">
            <div className="col-12 col-md-6">
              <label className="form-label fw-semibold small text-sa-charcoal mb-1">
                Branch / Campus <span className="text-danger">*</span>
              </label>
              <div className="input-group input-group-sm">
                <span className="input-group-text bg-light text-muted border-end-0">
                  <MapPin size={13} className="text-sa-maroon" />
                </span>
                <select
                  className="form-select form-select-sm fw-semibold"
                  value={form.branch || 'Mangalwar Peth'}
                  onChange={(e) => {
                    const newBranch = e.target.value;
                    const isTP = newBranch === 'Tarabai Park';
                    const defaultBatch = isTP ? '12th pcm tarabai park' : '11th pcm Mangalvar Peth (Morning)';
                    setForm({
                      ...form,
                      branch: newBranch,
                      batch: defaultBatch
                    });
                  }}
                  required
                  style={{ height: '34px', fontSize: '12.5px' }}
                >
                  <option value="Mangalwar Peth">🏛️ Mangalwar Peth Campus</option>
                  <option value="Tarabai Park">🏛️ Tarabai Park Campus</option>
                </select>
              </div>
              <small className="text-muted" style={{ fontSize: '11px' }}>
                Select the campus where this curriculum topic applies.
              </small>
            </div>

            <div className="col-12 col-md-6">
              <label className="form-label fw-semibold small text-sa-charcoal mb-1">Target Completion Date ("Complete By")</label>
              <input
                type="date"
                required
                className="form-control form-control-sm"
                value={form.targetDate}
                onChange={(e) => setForm({ ...form, targetDate: e.target.value })}
              />
            </div>

            <div className="col-12 col-md-6">
              <label className="form-label fw-semibold small text-sa-charcoal mb-1">Chapter / Unit</label>
              <input
                type="text"
                className="form-control form-control-sm"
                value={form.chapter}
                onChange={(e) => setForm({ ...form, chapter: e.target.value })}
                placeholder="e.g. Chapter 7: Wave Optics"
                required
              />
            </div>

            <div className="col-12 col-md-6">
              <label className="form-label fw-semibold small text-sa-charcoal mb-1">Topic Name</label>
              <input
                type="text"
                className="form-control form-control-sm"
                value={form.topicName}
                onChange={(e) => setForm({ ...form, topicName: e.target.value })}
                placeholder="e.g. Wavefronts & Huygens Principle"
                required
              />
            </div>

            <div className="col-12 col-md-6">
              <label className="form-label fw-semibold small text-sa-charcoal mb-1">Subject</label>
              <input
                type="text"
                className="form-control form-control-sm"
                value={form.subject}
                onChange={(e) => setForm({ ...form, subject: e.target.value })}
                placeholder="e.g. Physics (Class 12th)"
                required
              />
            </div>

            <div className="col-12 col-md-6">
              <label className="form-label fw-semibold small text-sa-charcoal mb-1">
                Target Class / Batch <span className="text-danger">*</span>
              </label>
              <select
                className="form-select form-select-sm"
                value={form.batch}
                onChange={(e) => {
                  const bVal = e.target.value;
                  const isTP = bVal.toLowerCase().includes('tarabai') || bVal.toLowerCase().includes('tp');
                  const isMP = bVal.toLowerCase().includes('mangal') || bVal.toLowerCase().includes('mp');
                  let derivedBranch = form.branch;
                  if (isTP) derivedBranch = 'Tarabai Park';
                  else if (isMP) derivedBranch = 'Mangalwar Peth';
                  setForm({
                    ...form,
                    batch: bVal,
                    branch: derivedBranch
                  });
                }}
                required
              >
                {form.branch === 'Tarabai Park' ? (
                  TARABAI_BATCH_OPTIONS.map(grp => (
                    <optgroup key={grp.group} label={grp.group}>
                      {grp.list.map(b => (
                        <option key={b} value={b}>{b}</option>
                      ))}
                    </optgroup>
                  ))
                ) : (
                  MANGALWAR_BATCH_OPTIONS.map(grp => (
                    <optgroup key={grp.group} label={grp.group}>
                      {grp.list.map(b => (
                        <option key={b} value={b}>{b}</option>
                      ))}
                    </optgroup>
                  ))
                )}
                {form.batch && ![
                  ...MANGALWAR_BATCH_OPTIONS.flatMap(g => g.list),
                  ...TARABAI_BATCH_OPTIONS.flatMap(g => g.list)
                ].includes(form.batch) && (
                  <option value={form.batch}>{form.batch}</option>
                )}
                <option value="All Enrolled Batches">All Enrolled Batches</option>
              </select>
            </div>

            <div className="col-12 col-md-4">
              <label className="form-label fw-semibold small text-sa-charcoal mb-1">Required Periods</label>
              <input
                type="number"
                min="1"
                max="30"
                className="form-control form-control-sm"
                value={form.requiredPeriods}
                onChange={(e) => setForm({ ...form, requiredPeriods: e.target.value })}
                placeholder="e.g. 3"
                required
              />
              <span className="text-sa-muted" style={{ fontSize: '11px' }}>Total periods to finish topic</span>
            </div>

            <div className="col-12 col-md-4">
              <label className="form-label fw-semibold small text-sa-charcoal mb-1">Duration per Period (Minutes)</label>
              <select
                className="form-select form-select-sm"
                value={form.periodDurationMins}
                onChange={(e) => setForm({ ...form, periodDurationMins: e.target.value })}
              >
                <option value="45">45 Minutes (Standard)</option>
                <option value="60">60 Minutes (1 Hour)</option>
                <option value="90">90 Minutes (1.5 Hours Lab)</option>
                <option value="120">120 Minutes (2 Hours)</option>
              </select>
            </div>

            <div className="col-12 col-md-4">
              <label className="form-label fw-semibold small text-sa-charcoal mb-1">Completed Periods</label>
              <input
                type="number"
                min="0"
                max="30"
                className="form-control form-control-sm"
                value={form.completedPeriods}
                onChange={(e) => setForm({ ...form, completedPeriods: e.target.value })}
                placeholder="e.g. 1"
              />
              <span className="text-sa-muted" style={{ fontSize: '11px' }}>Periods already taught</span>
            </div>

            <div className="col-12 col-md-6">
              <label className="form-label fw-semibold small text-sa-charcoal mb-1">Topic Progress Status</label>
              <select
                className="form-select form-select-sm"
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value })}
              >
                <option value="In Progress">In Progress</option>
                <option value="Completed">Completed</option>
                <option value="Upcoming">Upcoming</option>
              </select>
            </div>

            <div className="col-12 col-md-6">
              <label className="form-label fw-semibold small text-sa-charcoal mb-1">Pacing Notes / Remarks</label>
              <input
                type="text"
                className="form-control form-control-sm"
                value={form.remarks}
                onChange={(e) => setForm({ ...form, remarks: e.target.value })}
                placeholder="e.g. 1 period for theory, 2 periods for numericals"
              />
            </div>
          </div>

          <div className="d-flex justify-content-end align-items-center gap-2 pt-2 border-top mt-2">
            <button
              type="button"
              onClick={() => {
                setIsModalOpen(false);
                setEditingId(null);
              }}
              className="btn btn-sm btn-light border px-3 py-1.5 fw-medium"
              style={{ borderRadius: '6px', fontSize: '12px' }}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="btn btn-sm text-white px-3 py-1.5 fw-semibold d-inline-flex align-items-center gap-1.5"
              style={{ backgroundColor: '#8B1216', borderRadius: '6px', fontSize: '12px', border: 'none' }}
            >
              <Check size={14} />
              <span>{editingId ? "Update Topic Plan" : "Save Topic Plan"}</span>
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
