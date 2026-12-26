import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import {
  Lock,
  Mail,
  Eye,
  EyeOff,
  GraduationCap,
  UserCog,
  Presentation,
  Users,
  Shield,
  LogIn,
  ShieldCheck,
  Building2,
  TreePine
} from 'lucide-react';
import { toast } from 'react-toastify';

export default function SignIn() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [selectedRole, setSelectedRole] = useState('student');
  const [selectedCampus, setSelectedCampus] = useState('Mangalvar Peth');
  const [email, setEmail] = useState('aarav.d@shubham.edu');
  const [password, setPassword] = useState('9876500001');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [loading, setLoading] = useState(false);

  const getRoleEmail = (roleId, campus = selectedCampus) => {
    if (roleId === 'superadmin') {
      // SuperAdmin ID is identical across both branches (Mangalvar Peth & Tarabai Park)
      return 'superadmin@shubham.edu';
    }
    if (roleId === 'student') return campus === 'Tarabai Park' ? 'aarav.tarabai@shubham.edu' : 'aarav.d@shubham.edu';
    if (roleId === 'teacher') return campus === 'Tarabai Park' ? 'priya.tarabai@shubham.edu' : 'priya.k@shubham.edu';
    if (roleId === 'admin') {
      return campus === 'Tarabai Park' ? 'admin.tarabai@shubham.edu' : 'admin@shubham.edu';
    }
    return 'admin@shubham.edu';
  };

  const roles = [
    { id: 'admin', label: 'Academy Admin', icon: UserCog },
    { id: 'teacher', label: 'Teacher', icon: Presentation },
    { id: 'student', label: 'Student', icon: Users },
    { id: 'superadmin', label: 'SuperAdmin', icon: Shield },
  ];

  const handleRoleSelect = (role, campus = selectedCampus) => {
    setSelectedRole(role);
    const targetEmail = getRoleEmail(role, campus);
    setEmail(targetEmail);
    if (role === 'student') {
      setPassword('9876500001');
    } else {
      setPassword('password123');
    }
  };

  const handleCampusChange = (campus) => {
    setSelectedCampus(campus);
    const roleToUse = selectedRole || 'student';
    setSelectedRole(roleToUse);
    setEmail(getRoleEmail(roleToUse, campus));
    if (roleToUse === 'student') {
      setPassword('9876500001');
    } else {
      setPassword('password123');
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await login({ email, password, role: selectedRole, branch: selectedCampus, campus: selectedCampus });
      toast.success(`Welcome back, ${res.user?.name || res.user?.full_name || 'User'}!`);

      const userRole = (res.user?.role || '').toLowerCase();
      if (userRole === 'super-admin' || userRole === 'super_admin') {
        navigate('/super-admin/dashboard');
      } else if (userRole === 'admin') {
        navigate('/admin/dashboard');
      } else if (userRole === 'teacher') {
        navigate('/teacher/dashboard');
      } else {
        navigate('/student/dashboard');
      }
    } catch (err) {
      toast.error('Authentication failed: ' + (err.message || 'Please check credentials'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="w-100 py-0">
      {/* Top Pill Badge: ACADEMY PORTAL */}
      <div className="text-center mb-2">
        <div
          className="d-inline-flex align-items-center gap-1.5 px-3 py-0.5 rounded-pill shadow-2xs"
          style={{
            backgroundColor: '#FDECEB',
            color: '#800F19',
            border: '1px solid rgba(128, 15, 25, 0.12)',
            fontSize: '0.72rem',
            fontWeight: '700',
            letterSpacing: '0.04em'
          }}
        >
          <GraduationCap size={14} color="#800F19" />
          <span>ACADEMY PORTAL</span>
        </div>
      </div>

      {/* Main Title & Subtitle */}
      <div className="text-center mb-3">
        <h2
          className="mb-1"
          style={{
            fontSize: '1.65rem',
            fontWeight: 800,
            letterSpacing: '-0.03em',
            color: '#111827'
          }}
        >
          Welcome Back
        </h2>
        <p className="text-muted small mb-0" style={{ fontSize: '0.82rem', fontWeight: 500 }}>
          Sign in to continue to your dashboard.
        </p>
      </div>

      {/* Campus / Department Selection (Preserved as Required) */}
      <div className="d-flex flex-column flex-sm-row align-items-stretch align-items-sm-center justify-content-between gap-2 mb-3 pb-1">
        <label
          className="form-label d-block text-start mb-0 fw-bold text-nowrap"
          style={{ fontSize: '0.78rem', fontWeight: 700, color: '#1F2937' }}
        >
          Campus / Department
        </label>
        <div className="d-flex gap-2 w-100 w-sm-auto" role="group">
          <button
            type="button"
            className="btn btn-sm py-1.5 px-2.5 transition-all d-flex align-items-center justify-content-center gap-1.5 flex-grow-1 flex-sm-grow-0 text-nowrap"
            style={{
              fontSize: '0.74rem',
              fontWeight: '700',
              backgroundColor: selectedCampus === 'Mangalvar Peth' ? '#800F19' : '#FFFFFF',
              color: selectedCampus === 'Mangalvar Peth' ? '#FFFFFF' : '#374151',
              border: selectedCampus === 'Mangalvar Peth' ? '1.5px solid #800F19' : '1px solid #DDE2EA',
              borderRadius: '7px',
              boxShadow: selectedCampus === 'Mangalvar Peth' ? '0 2px 5px rgba(128, 15, 25, 0.2)' : 'none'
            }}
            onClick={() => handleCampusChange('Mangalvar Peth')}
          >
            <Building2 size={13} className="flex-shrink-0" />
            <span>Mangalvar Peth</span>
          </button>
          <button
            type="button"
            className="btn btn-sm py-1.5 px-2.5 transition-all d-flex align-items-center justify-content-center gap-1.5 flex-grow-1 flex-sm-grow-0 text-nowrap"
            style={{
              fontSize: '0.74rem',
              fontWeight: '700',
              backgroundColor: selectedCampus === 'Tarabai Park' ? '#800F19' : '#FFFFFF',
              color: selectedCampus === 'Tarabai Park' ? '#FFFFFF' : '#374151',
              border: selectedCampus === 'Tarabai Park' ? '1.5px solid #800F19' : '1px solid #DDE2EA',
              borderRadius: '7px',
              boxShadow: selectedCampus === 'Tarabai Park' ? '0 2px 5px rgba(128, 15, 25, 0.2)' : 'none'
            }}
            onClick={() => handleCampusChange('Tarabai Park')}
          >
            <TreePine size={13} className="flex-shrink-0" />
            <span>Tarabai Park</span>
          </button>
        </div>
      </div>

      {/* Role Selector: Sign in as (2x2 on mobile, 4 in a row on sm+) */}
      <div className="mb-3">
        <label
          className="form-label d-block text-start mb-1.5 fw-bold"
          style={{ fontSize: '0.78rem', fontWeight: 700, color: '#1F2937' }}
        >
          Sign in as
        </label>
        <div className="row g-2">
          {roles.map((r) => {
            const Icon = r.icon;
            const isSelected = selectedRole === r.id;
            return (
              <div key={r.id} className="col-6 col-sm-3">
                <button
                  type="button"
                  className="btn w-100 h-100 d-flex flex-column align-items-center justify-content-center p-2 rounded-3 transition-all"
                  style={{
                    backgroundColor: isSelected ? '#FDF2F2' : '#FFFFFF',
                    border: isSelected ? '1.5px solid #800F19' : '1px solid #DDE2EA',
                    color: isSelected ? '#800F19' : '#374151',
                    borderRadius: '8px',
                    minHeight: '58px',
                    boxShadow: isSelected ? '0 2px 6px rgba(128, 15, 25, 0.1)' : 'none'
                  }}
                  onClick={() => handleRoleSelect(r.id, selectedCampus)}
                >
                  <Icon
                    size={17}
                    className="mb-1"
                    color={isSelected ? '#800F19' : '#6B7280'}
                  />
                  <span
                    className="w-100 text-center d-block px-0.5"
                    style={{
                      fontSize: '0.72rem',
                      fontWeight: isSelected ? '700' : '600',
                      lineHeight: 1.2,
                      whiteSpace: 'normal',
                      overflow: 'visible',
                      wordBreak: 'normal'
                    }}
                  >
                    {r.label}
                  </span>
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Login Form */}
      <form onSubmit={handleSubmit}>
        {/* Email Field */}
        <div className="text-start mb-2.5">
          <label
            htmlFor="email"
            className="form-label mb-1 fw-bold"
            style={{ fontSize: '0.78rem', fontWeight: 700, color: '#1F2937' }}
          >
            Email Address
          </label>
          <div className="position-relative">
            <span
              className="position-absolute top-50 start-0 translate-middle-y ps-3 text-muted"
              style={{ pointerEvents: 'none' }}
            >
              <Mail size={15} color="#9CA3AF" />
            </span>
            <input
              id="email"
              type="text"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Enter your email"
              required
              className="form-control"
              style={{
                paddingLeft: '38px',
                height: '40px',
                borderRadius: '8px',
                border: '1px solid #DDE2EA',
                fontSize: '0.85rem'
              }}
            />
          </div>
        </div>

        {/* Password Field with Eye Toggle */}
        <div className="text-start mb-2">
          <label
            htmlFor="password"
            className="form-label mb-1 fw-bold"
            style={{ fontSize: '0.78rem', fontWeight: 700, color: '#1F2937' }}
          >
            Password
          </label>
          <div className="position-relative">
            <span
              className="position-absolute top-50 start-0 translate-middle-y ps-3 text-muted"
              style={{ pointerEvents: 'none' }}
            >
              <Lock size={15} color="#9CA3AF" />
            </span>
            <input
              id="password"
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••••••"
              required
              className="form-control"
              style={{
                paddingLeft: '38px',
                paddingRight: '38px',
                height: '40px',
                borderRadius: '8px',
                border: '1px solid #DDE2EA',
                fontSize: '0.85rem',
                backgroundColor: '#FFFFFF'
              }}
            />
            <button
              type="button"
              className="btn btn-link position-absolute top-50 end-0 translate-middle-y pe-2.5 text-muted p-0"
              style={{ textDecoration: 'none' }}
              onClick={() => setShowPassword(!showPassword)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
            >
              {showPassword ? <EyeOff size={15} color="#6B7280" /> : <Eye size={15} color="#9CA3AF" />}
            </button>
          </div>
        </div>

        {/* Remember Me & Forgot Password Row */}
        <div className="d-flex align-items-center justify-content-between mb-2.5 pt-0.5">
          <div className="form-check d-flex align-items-center mb-0">
            <input
              className="form-check-input mt-0"
              type="checkbox"
              id="rememberMe"
              checked={rememberMe}
              onChange={(e) => setRememberMe(e.target.checked)}
              style={{ cursor: 'pointer', accentColor: '#800F19' }}
            />
            <label
              className="form-check-label text-muted ms-2"
              htmlFor="rememberMe"
              style={{ cursor: 'pointer', fontSize: '0.76rem' }}
            >
              Remember me
            </label>
          </div>
          <Link
            to="/forgot-password"
            className="text-decoration-none fw-semibold"
            style={{ color: '#800F19', fontSize: '0.76rem' }}
          >
            Forgot Password?
          </Link>
        </div>

        {/* Submit Button */}
        <button
          type="submit"
          disabled={loading}
          className="btn w-100 d-flex align-items-center justify-content-center gap-2 text-white fw-bold shadow-sm transition-all"
          style={{
            backgroundColor: '#800F19',
            borderRadius: '8px',
            height: '42px',
            fontSize: '0.92rem',
            boxShadow: '0 4px 12px rgba(128, 15, 25, 0.25)'
          }}
          onMouseOver={(e) => (e.currentTarget.style.backgroundColor = '#570817')}
          onMouseOut={(e) => (e.currentTarget.style.backgroundColor = '#800F19')}
        >
          {loading ? (
            <span className="spinner-border spinner-border-sm" role="status" aria-hidden="true" />
          ) : (
            <>
              <LogIn size={16} strokeWidth={2.4} />
              <span>Sign In</span>
            </>
          )}
        </button>
      </form>

      {/* New student / Registration prompt */}
      <div className="text-center mt-2.5">
        <span className="text-muted small" style={{ fontSize: '0.74rem' }}>
          New student?{' '}
        </span>
        <Link
          to="/register"
          className="text-decoration-none fw-bold"
          style={{ color: '#800F19', fontSize: '0.74rem' }}
        >
          Contact the academy office
        </Link>
        <span className="text-muted small" style={{ fontSize: '0.74rem' }}>
          {' '}for registration.
        </span>
      </div>

      {/* Security Note Divider & Badge */}
      <div className="mt-2.5 pt-1.5 border-top text-center">
        <div
          className="d-inline-flex align-items-center justify-content-center gap-1.5 fw-medium"
          style={{ color: '#16A34A', fontSize: '0.72rem' }}
        >
          <ShieldCheck size={14} />
          <span>Your information is safe and secure</span>
        </div>
      </div>
    </div>
  );
}
