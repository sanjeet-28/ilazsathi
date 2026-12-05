import { useEffect, useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router';
import logo from '../assets/ilazsathi_logo.png';
import { useAuth } from '../context/AuthContext';
import { getUnreadMessagesCountRequest } from '../services/messagesService';
import { getDashboardPathForRole } from '../types/auth';
import { NotificationBell } from './NotificationBell';

export function Header() {
  const [menuOpen, setMenuOpen] = useState(false);
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [unreadCount, setUnreadCount] = useState(0);

  const appointmentsPath = user ? getDashboardPathForRole(user.role) : '/login';

  useEffect(() => {
    if (!user || (user.role !== 'PATIENT' && user.role !== 'DOCTOR')) {
      setUnreadCount(0);
      return;
    }
    let active = true;
    const fetchUnread = () => {
      getUnreadMessagesCountRequest()
        .then((count) => {
          if (active) setUnreadCount(count);
        })
        .catch(() => {
          // ignore if unconfigured or pending migration
        });
    };
    fetchUnread();
    const timer = setInterval(fetchUnread, 15000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [user]);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setMenuOpen(false);
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  async function handleLogout() {
    setMenuOpen(false);
    await logout();
    navigate('/login', { replace: true });
  }

  return (
    <header className="site-header">
      <div className="container header-inner">
        <Link to="/" className="brand" onClick={() => setMenuOpen(false)}>
          <img src={logo} alt="ilajsathi.com logo" className="brand-logo" />
          <div className="brand-text">
            <span className="brand-name">ilajsathi.com</span>
          </div>
        </Link>

        <button
          type="button"
          className="menu-toggle"
          aria-expanded={menuOpen}
          aria-controls="primary-navigation"
          aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
          onClick={() => setMenuOpen((prev) => !prev)}
        >
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            {menuOpen ? (
              <path
                d="M6 6L18 18M18 6L6 18"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              />
            ) : (
              <path
                d="M4 7H20M4 12H20M4 17H20"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              />
            )}
          </svg>
        </button>

        <nav
          id="primary-navigation"
          className={`header-nav ${menuOpen ? 'header-nav--open' : ''}`}
          aria-label="Primary navigation"
        >
          <ul className="nav-list">
            <li>
              <NavLink
                to="/"
                end
                className={({ isActive }) => `nav-link ${isActive ? 'nav-link--active' : ''}`}
                onClick={() => setMenuOpen(false)}
              >
                Home
              </NavLink>
            </li>
            <li>
              <NavLink
                to="/doctors"
                className={({ isActive }) => `nav-link ${isActive ? 'nav-link--active' : ''}`}
                onClick={() => setMenuOpen(false)}
              >
                Find Doctors
              </NavLink>
            </li>
            <li>
              <Link
                to={appointmentsPath}
                className="nav-link"
                onClick={() => setMenuOpen(false)}
              >
                Appointments
              </Link>
            </li>
            <li>
              <a
                href="/#about"
                className="nav-link"
                onClick={() => setMenuOpen(false)}
              >
                About Us
              </a>
            </li>
            <li>
              <NavLink
                to={user?.role === 'ADMIN' ? '/admin/dashboard?tab=support' : '/support'}
                className={({ isActive }) => `nav-link ${isActive ? 'nav-link--active' : ''}`}
                onClick={() => setMenuOpen(false)}
              >
                Contact ILAJ SATHI Support
              </NavLink>
            </li>
          </ul>

          <div className="header-divider" aria-hidden="true" />

          <div className="header-actions">
            {user ? (
              <>
                <NotificationBell />
                {(user.role === 'PATIENT' || user.role === 'DOCTOR') && (
                  <Link
                    to="/messages"
                    className="btn btn-header-ghost"
                    onClick={() => setMenuOpen(false)}
                  >
                    Messages{unreadCount > 0 ? ` (${unreadCount})` : ''}
                  </Link>
                )}
                <Link
                  to={getDashboardPathForRole(user.role)}
                  className="btn btn-header-pill"
                  onClick={() => setMenuOpen(false)}
                >
                  Dashboard
                </Link>
                <button
                  type="button"
                  className="btn btn-header-ghost"
                  onClick={handleLogout}
                >
                  Log Out
                </button>
              </>
            ) : (
              <>
                <Link
                  to="/login"
                  className="btn btn-header-ghost"
                  onClick={() => setMenuOpen(false)}
                >
                  Login / Register
                </Link>
                <Link
                  to="/register/doctor"
                  className="btn btn-header-pill"
                  onClick={() => setMenuOpen(false)}
                >
                  Join as Doctor
                </Link>
              </>
            )}
          </div>
        </nav>
      </div>
    </header>
  );
}
