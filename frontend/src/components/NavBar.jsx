import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function NavBar() {
  const { user, token, role, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  function handleLogout() {
    logout();
    navigate('/');
  }

  return (
    <header className="navbar">
      <div className="navbar-inner">
        <Link to="/" className="navbar-brand">
          <span className="brand-badge">+</span>
          <span>MediSlot</span>
        </Link>

        <nav className="navbar-links">
          {!token && (
            <Link
              to="/"
              className={`nav-link ${location.pathname === '/' ? 'active' : ''}`}
            >
              Login
            </Link>
          )}

          {token && (
            <>
              <Link
                to="/book"
                className={`nav-link ${location.pathname === '/book' ? 'active' : ''}`}
              >
                Book Appointment
              </Link>
              <Link
                to="/my-appointments"
                className={`nav-link ${
                  location.pathname === '/my-appointments' ? 'active' : ''
                }`}
              >
                My Appointments
              </Link>
              {role === 'doctor' && (
                <Link
                  to="/doctor"
                  className={`nav-link ${
                    location.pathname === '/doctor' ? 'active' : ''
                  }`}
                >
                  Doctor Panel
                </Link>
              )}
            </>
          )}
        </nav>

        {token && user && (
          <div className="navbar-user">
            <span className="user-chip">
              {user.name} <small>({role})</small>
            </span>
            <button type="button" className="btn-logout" onClick={handleLogout}>
              Logout
            </button>
          </div>
        )}
      </div>
    </header>
  );
}

