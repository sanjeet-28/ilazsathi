import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import logo from '../assets/ilazsathi_logo.png';
import { useAuth } from '../context/AuthContext';
import { getDashboardPathForRole } from '../types/auth';

const NAV_LINKS = [
  { href: '/#top', label: 'Home' },
  { href: '/#find-doctors', label: 'Find Doctors' },
  { href: '/#specialities', label: 'Specialities' },
  { href: '/#help-advice', label: 'Help & Advice' },
  { href: '/#about', label: 'About Us' },
] as const;

export function Header() {
  const [menuOpen, setMenuOpen] = useState(false);
  const { user, logout } = useAuth();
  const navigate = useNavigate();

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
            <span className="brand-tagline">Affordable Healthcare for All.</span>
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
            {NAV_LINKS.map((link) => (
              <li key={link.href}>
                <a
                  href={link.href}
                  className="nav-link"
                  onClick={() => setMenuOpen(false)}
                >
                  {link.label}
                </a>
              </li>
            ))}
          </ul>

          <div className="header-actions">
            {user ? (
              <>
                <Link
                  to={getDashboardPathForRole(user.role)}
                  className="btn btn-outline"
                  onClick={() => setMenuOpen(false)}
                >
                  Dashboard
                </Link>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={handleLogout}
                >
                  Log Out
                </button>
              </>
            ) : (
              <>
                <Link
                  to="/login"
                  className="btn btn-outline"
                  onClick={() => setMenuOpen(false)}
                >
                  Login
                </Link>
                <Link
                  to="/register/patient"
                  className="btn btn-ghost"
                  onClick={() => setMenuOpen(false)}
                >
                  Register
                </Link>
                <Link
                  to="/register/doctor"
                  className="btn btn-primary"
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
