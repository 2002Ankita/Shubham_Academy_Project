import api from './api';

export const authService = {
  login: async (credentials) => {
    const email = (credentials.email || '').trim();
    const password = credentials.password || '';
    if (!email || !password) {
      throw new Error('Please enter both email/mobile and password.');
    }

    try {
      const response = await api.post('/auth/login', { email, password });
      const token = response.data?.access_token || response.data?.accessToken;
      if (!token) {
        throw new Error('Authentication failed: no access token received.');
      }

      localStorage.setItem('accessToken', token);

      const meResponse = await api.get('/auth/me', {
        headers: { Authorization: `Bearer ${token}` }
      });
      const u = meResponse.data;
      if (!u || !u.id || !u.role) {
        localStorage.removeItem('accessToken');
        throw new Error('Authentication failed: could not load user profile.');
      }

      const normalizedRole = String(u.role).toLowerCase().replace('_', '-');
      const defaultAvatar = normalizedRole === 'teacher'
        ? 'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?w=150&auto=format&fit=crop&q=80'
        : normalizedRole === 'student'
        ? 'https://images.unsplash.com/photo-1539571696357-5a69c17a67c6?w=150&auto=format&fit=crop&q=80'
        : 'https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?w=150&auto=format&fit=crop&q=80';

      const formattedUser = {
        id: u.id,
        name: u.full_name || u.email,
        email: u.email,
        role: normalizedRole,
        branch: u.branch || credentials.branch || credentials.campus || 'All Campuses',
        batch: u.batch || null,
        academic_batch: u.academic_batch || null,
        session: u.session || null,
        student_id: u.student_id || null,
        avatar: defaultAvatar,
        title: normalizedRole.toUpperCase().replace('-', '_')
      };

      localStorage.removeItem('student_profile_data');
      localStorage.setItem('user', JSON.stringify(formattedUser));
      return { accessToken: token, user: formattedUser };
    } catch (err) {
      localStorage.removeItem('accessToken');
      localStorage.removeItem('user');
      const detail = err?.response?.data?.detail;
      throw new Error(detail || err.message || 'Invalid email or password');
    }
  },

  logout: async () => {
    try {
      const token = localStorage.getItem('accessToken');
      if (token) {
        await api.post('/auth/logout');
      }
    } catch (err) {
      console.warn('Backend logout failed, clearing local session:', err.message);
    } finally {
      localStorage.removeItem('accessToken');
      localStorage.removeItem('user');
      localStorage.removeItem('student_profile_data');
    }
    return { success: true };
  },

  updateProfile: async (userData) => {
    const payload = {};
    if (userData.name) payload.full_name = userData.name;
    if (userData.email) payload.email = userData.email;
    if (userData.password) payload.password = userData.password;
    if (userData.phone) payload.phone = userData.phone;
    if (userData.title) payload.title = userData.title;
    if (userData.branch) payload.branch = userData.branch;
    if (userData.officeRoom) payload.officeRoom = userData.officeRoom;
    if (userData.bio) payload.bio = userData.bio;

    const res = await api.put('/auth/me', payload);
    const updatedUser = res.data;
    const normalizedRole = String(updatedUser.role || '').toLowerCase().replace('_', '-');
    const formattedUser = {
      id: updatedUser.id,
      name: updatedUser.full_name,
      email: updatedUser.email,
      role: normalizedRole,
      avatar: userData.avatar || (normalizedRole === 'teacher'
        ? 'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?w=150&auto=format&fit=crop&q=80'
        : normalizedRole === 'student'
        ? 'https://images.unsplash.com/photo-1539571696357-5a69c17a67c6?w=150&auto=format&fit=crop&q=80'
        : 'https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?w=150&auto=format&fit=crop&q=80'),
      title: updatedUser.role,
      phone: userData.phone,
      branch: updatedUser.branch,
      officeRoom: userData.officeRoom,
      bio: userData.bio
    };
    localStorage.setItem('user', JSON.stringify(formattedUser));
    return formattedUser;
  },

  getCurrentUser: () => {
    const userStr = localStorage.getItem('user');
    try {
      return userStr ? JSON.parse(userStr) : null;
    } catch {
      return null;
    }
  },

  getToken: () => {
    const token = localStorage.getItem('accessToken');
    if (!token || token.toLowerCase().startsWith('mock_token')) {
      return null;
    }
    return token;
  }
};

export default authService;
