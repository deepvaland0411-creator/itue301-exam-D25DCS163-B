import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import apiClient from '../api/client';
import { useAuth } from '../context/AuthContext';

export default function LoginPage() {
  const { token, role, login } = useAuth();
  const navigate = useNavigate();

  const [mode, setMode] = useState('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [selectedRole, setSelectedRole] = useState('patient');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  if (token) {
    return (
      <section className="page-container">
        <div className="card auth-card">
          <h2>Already Signed In</h2>
          <p className="muted-text">
            You are signed in with role <strong>{role}</strong>.
          </p>
          <div className="button-row">
            <button
              type="button"
              className="btn-primary"
              onClick={() => navigate(role === 'doctor' ? '/doctor' : '/book')}
            >
              Continue to Dashboard
            </button>
          </div>
        </div>
      </section>
    );
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      const endpoint = mode === 'login' ? '/auth/login' : '/auth/register';
      const payload =
        mode === 'login'
          ? { email, password }
          : { name, email, password, phone, role: selectedRole };

      const response = await apiClient.post(endpoint, payload);
      const { user, token: authToken } = response.data;
      login(user, authToken);

      navigate(user.role === 'doctor' ? '/doctor' : '/book');
    } catch (err) {
      setError(
        err.response?.data?.message || 'Unable to authenticate. Please check details.'
      );
    } finally {
      setLoading(false);
    }
  }

  function fillDemoCredentials(demoEmail) {
    setMode('login');
    setEmail(demoEmail);
    setPassword('password123');
    setError('');
  }

  return (
    <section className="page-container auth-layout">
      <div className="card auth-card">
        <div className="auth-header">
          <h1>MediSlot Clinic</h1>
          <p className="muted-text">
            Book consultations, manage slots without double-booking, and track your visit.
          </p>
        </div>

        <div className="tab-switch">
          <button
            type="button"
            className={`tab-btn ${mode === 'login' ? 'active' : ''}`}
            onClick={() => {
              setMode('login');
              setError('');
            }}
          >
            Login
          </button>
          <button
            type="button"
            className={`tab-btn ${mode === 'register' ? 'active' : ''}`}
            onClick={() => {
              setMode('register');
              setError('');
            }}
          >
            Register
          </button>
        </div>

        {error && <div className="alert-error">{error}</div>}

        <form onSubmit={handleSubmit} className="form-stack">
          {mode === 'register' && (
            <>
              <div className="form-group">
                <label htmlFor="name">Full Name</label>
                <input
                  id="name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Riya Patel"
                  required
                />
              </div>
              <div className="form-group">
                <label htmlFor="phone">Phone (10 digits)</label>
                <input
                  id="phone"
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="9876543210"
                  pattern="[6-9][0-9]{9}"
                  required
                />
              </div>
              <div className="form-group">
                <label htmlFor="role">Role</label>
                <select
                  id="role"
                  value={selectedRole}
                  onChange={(e) => setSelectedRole(e.target.value)}
                >
                  <option value="patient">Patient</option>
                  <option value="doctor">Doctor</option>
                  <option value="admin">Admin</option>
                </select>
              </div>
            </>
          )}

          <div className="form-group">
            <label htmlFor="email">Email</label>
            <input
              id="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="patient@medislot.in"
              required
            />
          </div>

          <div className="form-group">
            <label htmlFor="password">Password</label>
            <input
              id="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              minLength={6}
              required
            />
          </div>

          <button type="submit" className="btn-primary" disabled={loading}>
            {loading
              ? mode === 'login'
                ? 'Signing in...'
                : 'Creating account...'
              : mode === 'login'
              ? 'Sign In'
              : 'Create Account'}
          </button>
        </form>

        <div className="demo-box">
          <p className="demo-title">Demo Accounts (password: password123)</p>
          <div className="demo-buttons">
            <button
              type="button"
              className="btn-secondary"
              onClick={() => fillDemoCredentials('patient@medislot.in')}
            >
              Fill Patient
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => fillDemoCredentials('doctor@medislot.in')}
            >
              Fill Doctor
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => fillDemoCredentials('admin@medislot.in')}
            >
              Fill Admin
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}

