import { useNavigate } from 'react-router';
import { Footer } from '../components/Footer';
import { Header } from '../components/Header';
import { useAuth } from '../context/AuthContext';

export function AdminDashboardPage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  async function handleLogout() {
    await logout();
    navigate('/login', { replace: true });
  }

  return (
    <div className="page">
      <Header />

      <main className="dashboard-main">
        <div className="container">
          <div className="dashboard-header">
            <div>
              <p className="section-eyebrow">Administrator Dashboard</p>
              <h1>Platform Administration</h1>
            </div>
            <button type="button" className="btn btn-outline" onClick={handleLogout}>
              Log Out
            </button>
          </div>

          <div className="dashboard-grid">
            <section className="dashboard-card">
              <h2>Administrator Account</h2>
              <dl className="profile-dl">
                <div>
                  <dt>Email</dt>
                  <dd>{user?.email}</dd>
                </div>
                <div>
                  <dt>Role</dt>
                  <dd>{user?.role}</dd>
                </div>
                <div>
                  <dt>Account Status</dt>
                  <dd>{user?.accountStatus}</dd>
                </div>
              </dl>
            </section>

            <section className="dashboard-card">
              <span className="status-pill">Upcoming Feature</span>
              <h2>Doctor Verification Queue</h2>
              <p>
                Pending doctor credential review, document inspection, approval/rejection actions,
                and administrative audit logs will be connected here in the next phase.
              </p>
            </section>
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
