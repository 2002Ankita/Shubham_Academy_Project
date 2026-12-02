import api from './api';

export const staffService = {
  getStaffList: async (params = {}) => {
    const res = await api.get('/staff', { params });
    return Array.isArray(res.data) ? res.data : [];
  },

  createStaff: async (data) => {
    const res = await api.post('/staff', data);
    return res.data;
  },

  updateStaff: async (id, data) => {
    const res = await api.put(`/staff/${id}`, data);
    return res.data;
  },

  deleteStaff: async (id) => {
    const res = await api.delete(`/staff/${id}`);
    return res.data;
  },

  getSalaries: async (params = {}) => {
    const res = await api.get('/staff/salaries', { params });
    return Array.isArray(res.data) ? res.data : [];
  },

  recordSalary: async (payload) => {
    const res = await api.post('/staff/salaries', payload);
    return res.data;
  },

  deleteSalary: async (id) => {
    const res = await api.delete(`/staff/salaries/${id}`);
    return res.data;
  }
};

export default staffService;
