import { Link, useNavigate } from 'react-router';
import { Footer } from '../components/Footer';
import { Header } from '../components/Header';
import { useAuth } from '../context/AuthContext';

export function PatientDashboardPage() {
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
              <p className="section-eyebrow">Patient Dashboard</p>
              <h1>Welcome, {user?.patientProfile?.fullName || user?.email}</h1>
            </div>
            <button type="button" className="btn btn-outline" onClick={handleLogout}>
              Log Out
            </button>
          </div>

          <div className="dashboard-grid">
            <section className="dashboard-card">
              <h2>Account &amp; Profile Summary</h2>
              <dl className="profile-dl">
                <div>
                  <dt>Full Name</dt>
                  <dd>{user?.patientProfile?.fullName || 'Not set'}</dd>
                </div>
                <div>
                  <dt>Email</dt>
                  <dd>{user?.email}</dd>
                </div>
                <div>
                  <dt>Phone</dt>
                  <dd>{user?.patientProfile?.phone || 'Not set'}</dd>
                </div>
                <div>
                  <dt>Account Status</dt>
                  <dd>{user?.accountStatus}</dd>
                </div>
              </dl>
            </section>

            <section className="dashboard-card">
              <span className="status-pill">Upcoming Feature</span>
              <h2>Appointments</h2>
              <p>
                Appointment booking and history will appear here once verified doctor discovery
                and scheduling modules are connected.
              </p>
              <div className="dashboard-card-actions">
                <Link to="/" className="btn btn-primary">
                  Back to Homepage
                </Link>
              </div>
            </section>
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
