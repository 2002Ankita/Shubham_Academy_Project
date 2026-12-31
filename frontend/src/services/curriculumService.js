import api from './api';

const STORAGE_TOPICS_KEY = 'sa_teacher_topic_plans';
const STORAGE_ACTIVITIES_KEY = 'sa_teacher_daily_activities';

export const curriculumService = {
  // -------------------------------------------------------------
  // DAILY TEACHER ACTIVITIES
  // -------------------------------------------------------------

  // Get all daily activities with optional query params
  getDailyActivities: async (params = {}) => {
    try {
      const res = await api.get('/daily-activities', { params });
      if (Array.isArray(res.data)) {
        localStorage.setItem(STORAGE_ACTIVITIES_KEY, JSON.stringify(res.data));
        return res.data;
      }
    } catch (err) {
      console.warn('Backend daily-activities fetch failed, using local storage fallback:', err);
    }

    try {
      const saved = localStorage.getItem(STORAGE_ACTIVITIES_KEY);
      return saved ? JSON.parse(saved) : [];
    } catch (_) {
      return [];
    }
  },

  // Create a new daily activity
  createDailyActivity: async (data) => {
    let result = null;
    try {
      const res = await api.post('/daily-activities', data);
      if (res?.data) {
        try {
          const saved = JSON.parse(localStorage.getItem(STORAGE_ACTIVITIES_KEY) || '[]');
          const updated = [res.data, ...saved.filter(item => item.id !== res.data.id)];
          localStorage.setItem(STORAGE_ACTIVITIES_KEY, JSON.stringify(updated));
        } catch (_) {}
        result = res.data;
      }
    } catch (err) {
      console.warn('Backend create daily-activity failed, saving locally:', err);
      const localItem = { id: `ACT-${Date.now()}`, ...data, created_at: new Date().toISOString() };
      try {
        const saved = JSON.parse(localStorage.getItem(STORAGE_ACTIVITIES_KEY) || '[]');
        const updated = [localItem, ...saved];
        localStorage.setItem(STORAGE_ACTIVITIES_KEY, JSON.stringify(updated));
      } catch (_) {}
      result = localItem;
    }
    try {
      window.dispatchEvent(new CustomEvent('sa_daily_activities_updated', { detail: result }));
    } catch (_) {}
    return result;
  },

  // Bulk create daily activities from Excel import
  bulkCreateDailyActivities: async (activitiesList) => {
    let resultList = null;
    try {
      const res = await api.post('/daily-activities/bulk', activitiesList);
      if (Array.isArray(res.data) && res.data.length > 0) {
        try {
          const saved = JSON.parse(localStorage.getItem(STORAGE_ACTIVITIES_KEY) || '[]');
          const updated = [...res.data, ...saved];
          localStorage.setItem(STORAGE_ACTIVITIES_KEY, JSON.stringify(updated));
        } catch (_) {}
        resultList = res.data;
      }
    } catch (err) {
      console.warn('Backend bulk daily-activities failed, fallback to sequential or local:', err);
    }

    if (!resultList) {
      const createdList = [];
      for (let i = 0; i < activitiesList.length; i++) {
        const item = activitiesList[i];
        try {
          const res = await api.post('/daily-activities', item);
          createdList.push(res.data);
        } catch (_) {
          const localItem = { id: `ACT-${Date.now()}-${i}`, ...item, created_at: new Date().toISOString() };
          createdList.push(localItem);
        }
      }
      try {
        const saved = JSON.parse(localStorage.getItem(STORAGE_ACTIVITIES_KEY) || '[]');
        const updated = [...createdList, ...saved];
        localStorage.setItem(STORAGE_ACTIVITIES_KEY, JSON.stringify(updated));
      } catch (_) {}
      resultList = createdList;
    }
    try {
      window.dispatchEvent(new CustomEvent('sa_daily_activities_updated', { detail: resultList }));
    } catch (_) {}
    return resultList;
  },

  // Update a daily activity
  updateDailyActivity: async (id, data) => {
    let result = null;
    try {
      const res = await api.put(`/daily-activities/${id}`, data);
      if (res?.data) {
        try {
          const saved = JSON.parse(localStorage.getItem(STORAGE_ACTIVITIES_KEY) || '[]');
          const updated = saved.map(item => item.id === id ? { ...item, ...res.data } : item);
          localStorage.setItem(STORAGE_ACTIVITIES_KEY, JSON.stringify(updated));
        } catch (_) {}
        result = res.data;
      }
    } catch (err) {
      console.warn('Backend update daily-activity failed, updating locally:', err);
      try {
        const saved = JSON.parse(localStorage.getItem(STORAGE_ACTIVITIES_KEY) || '[]');
        const updated = saved.map((item) => (item.id === id ? { ...item, ...data } : item));
        localStorage.setItem(STORAGE_ACTIVITIES_KEY, JSON.stringify(updated));
      } catch (_) {}
      result = { id, ...data };
    }
    try {
      window.dispatchEvent(new CustomEvent('sa_daily_activities_updated', { detail: result }));
    } catch (_) {}
    return result;
  },

  // Delete a daily activity
  deleteDailyActivity: async (id) => {
    try {
      await api.delete(`/daily-activities/${id}`);
    } catch (err) {
      console.warn('Backend delete daily-activity failed, removing locally:', err);
    }
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_ACTIVITIES_KEY) || '[]');
      const updated = saved.filter((item) => item.id !== id);
      localStorage.setItem(STORAGE_ACTIVITIES_KEY, JSON.stringify(updated));
    } catch (_) {}
    try {
      window.dispatchEvent(new CustomEvent('sa_daily_activities_updated', { detail: { id, deleted: true } }));
    } catch (_) {}
    return { success: true };
  },

  // -------------------------------------------------------------
  // TOPIC DURATION & PERIOD ALLOCATION MATRIX
  // -------------------------------------------------------------

  // Get all topic duration plans
  getTopicDurations: async (params = {}) => {
    try {
      const res = await api.get('/topic-durations', { params });
      if (Array.isArray(res.data)) {
        localStorage.setItem(STORAGE_TOPICS_KEY, JSON.stringify(res.data));
        return res.data;
      }
    } catch (err) {
      console.warn('Backend topic-durations fetch failed, using local fallback:', err);
    }

    try {
      const saved = localStorage.getItem(STORAGE_TOPICS_KEY);
      return saved ? JSON.parse(saved) : [];
    } catch (_) {
      return [];
    }
  },

  // Get Academic Admin Matrix (Subject + Faculty + Batch)
  getTopicDurationMatrix: async ({ subject, teacher, batch, month, academicYear }) => {
    try {
      const res = await api.get('/topic-durations/matrix', {
        params: {
          subject,
          teacher,
          batch,
          month: month || 'All',
          academic_year: academicYear || '2026-2027'
        }
      });
      return res.data;
    } catch (err) {
      console.warn('Backend matrix endpoint error, using local computation:', err);
      return null;
    }
  },

  // Create a new topic duration plan
  createTopicDuration: async (data) => {
    try {
      const res = await api.post('/topic-durations', data);
      if (res.data) {
        try {
          const saved = JSON.parse(localStorage.getItem(STORAGE_TOPICS_KEY) || '[]');
          const updated = [res.data, ...saved.filter(i => i.id !== res.data.id && i.topic_id !== res.data.topic_id)];
          localStorage.setItem(STORAGE_TOPICS_KEY, JSON.stringify(updated));
        } catch (_) {}
        return res.data;
      }
    } catch (err) {
      console.warn('Backend create topic-duration failed, saving locally:', err);
      const localItem = { id: `TOPIC-${Date.now()}`, ...data };
      try {
        const saved = JSON.parse(localStorage.getItem(STORAGE_TOPICS_KEY) || '[]');
        const updated = [localItem, ...saved];
        localStorage.setItem(STORAGE_TOPICS_KEY, JSON.stringify(updated));
      } catch (_) {}
      return localItem;
    }
  },

  // Bulk create topic duration curriculum plans from Excel import
  bulkCreateTopicDurations: async (topicsList) => {
    try {
      const res = await api.post('/topic-durations/bulk', topicsList);
      if (Array.isArray(res.data) && res.data.length > 0) {
        try {
          const saved = JSON.parse(localStorage.getItem(STORAGE_TOPICS_KEY) || '[]');
          const updated = [...res.data, ...saved];
          localStorage.setItem(STORAGE_TOPICS_KEY, JSON.stringify(updated));
        } catch (_) {}
        return res.data;
      }
    } catch (err) {
      console.warn('Backend bulk topic-durations failed, using sequential or local fallback:', err);
    }

    const createdList = [];
    for (let i = 0; i < topicsList.length; i++) {
      const item = topicsList[i];
      try {
        const res = await api.post('/topic-durations', item);
        createdList.push(res.data);
      } catch (_) {
        const localItem = { id: `TOPIC-${Date.now()}-${i}`, ...item };
        createdList.push(localItem);
      }
    }
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_TOPICS_KEY) || '[]');
      const updated = [...createdList, ...saved];
      localStorage.setItem(STORAGE_TOPICS_KEY, JSON.stringify(updated));
    } catch (_) {}
    return createdList;
  },

  // Update a topic duration plan
  updateTopicDuration: async (id, data) => {
    try {
      const res = await api.put(`/topic-durations/${id}`, data);
      if (res.data) {
        try {
          const saved = JSON.parse(localStorage.getItem(STORAGE_TOPICS_KEY) || '[]');
          const updated = saved.map((item) => ((item.id === id || item.topic_id === id) ? { ...item, ...res.data } : item));
          localStorage.setItem(STORAGE_TOPICS_KEY, JSON.stringify(updated));
        } catch (_) {}
        return res.data;
      }
    } catch (err) {
      console.warn('Backend update topic-duration failed, updating locally:', err);
      try {
        const saved = JSON.parse(localStorage.getItem(STORAGE_TOPICS_KEY) || '[]');
        const updated = saved.map((item) => ((item.id === id || item.topic_id === id) ? { ...item, ...data } : item));
        localStorage.setItem(STORAGE_TOPICS_KEY, JSON.stringify(updated));
      } catch (_) {}
      return { id, ...data };
    }
  },

  // Delete a topic duration plan
  deleteTopicDuration: async (id) => {
    try {
      await api.delete(`/topic-durations/${id}`);
    } catch (err) {
      console.warn('Backend delete topic-duration failed, removing locally:', err);
    }
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_TOPICS_KEY) || '[]');
      const updated = saved.filter((item) => item.id !== id && item.topic_id !== id);
      localStorage.setItem(STORAGE_TOPICS_KEY, JSON.stringify(updated));
    } catch (_) {}
    return { success: true };
  },

  // Retrieve Syllabus & Lecture Breakdown Plan (Boards vs Entrance) for mp/tp
  getSyllabusPlan: async (params = {}) => {
    try {
      const res = await api.get('/topic-durations/syllabus-plan', { params });
      if (Array.isArray(res.data)) {
        return res.data;
      }
    } catch (err) {
      console.warn('Backend getSyllabusPlan failed:', err);
    }
    return [];
  },

  // Save / Update bulk syllabus plans
  saveBulkSyllabusPlan: async (payload) => {
    try {
      const res = await api.post('/topic-durations/syllabus-plan/bulk', payload);
      return res.data;
    } catch (err) {
      console.warn('Backend saveBulkSyllabusPlan failed:', err);
      throw err;
    }
  },

  // Seed default curriculum data on server
  seedCurriculumDatabase: async () => {
    try {
      const res = await api.post('/topic-durations/seed');
      return res.data;
    } catch (err) {
      console.warn('Seeding backend error:', err);
      return null;
    }
  },

  // -------------------------------------------------------------
  // DAILY LOG ACTIVITY - LECTURE SCHEDULES (DATE RANGE + SHIFTS)
  // -------------------------------------------------------------

  getLectureSchedules: async (params = {}) => {
    const res = await api.get('/daily-activities/schedules', { params });
    return Array.isArray(res.data) ? res.data : [];
  },

  createLectureSchedule: async (data) => {
    const res = await api.post('/daily-activities/schedules', data);
    return res.data;
  },

  updateLectureSchedule: async (id, data) => {
    const res = await api.put(`/daily-activities/schedules/${id}`, data);
    return res.data;
  },

  deleteLectureSchedule: async (id) => {
    const res = await api.delete(`/daily-activities/schedules/${id}`);
    return res.data;
  },

  getScheduleSubjects: async () => {
    const res = await api.get('/daily-activities/schedules/subjects');
    return Array.isArray(res.data) ? res.data : [];
  },

  getScheduleTeachers: async (params = {}) => {
    const res = await api.get('/daily-activities/schedules/teachers', { params });
    return Array.isArray(res.data) ? res.data : [];
  },

  getEffectiveSchedules: async (params = {}) => {
    const res = await api.get('/daily-activities/schedules/effective', { params });
    return res.data || { date: params.date || '', schedules: [], lectures: [] };
  },

  setScheduleDateOverride: async (id, data) => {
    const res = await api.put(`/daily-activities/schedules/${id}/date-override`, data);
    return res.data;
  },

  deleteScheduleDateOverride: async (id, overrideDate) => {
    const res = await api.delete(`/daily-activities/schedules/${id}/date-override/${overrideDate}`);
    return res.data;
  }
};

export default curriculumService;

