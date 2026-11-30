import { useNavigate } from 'react-router';
import { Footer } from '../components/Footer';
import { Header } from '../components/Header';
import { useAuth } from '../context/AuthContext';

export function DoctorDashboardPage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const doctor = user?.doctorProfile;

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
              <p className="section-eyebrow">Doctor Dashboard</p>
              <h1>{doctor?.fullName || user?.email}</h1>
            </div>
            <button type="button" className="btn btn-outline" onClick={handleLogout}>
              Log Out
            </button>
          </div>

          <div className="dashboard-grid">
            <section className="dashboard-card">
              <h2>Professional Profile</h2>
              <dl className="profile-dl">
                <div>
                  <dt>Email</dt>
                  <dd>{user?.email}</dd>
                </div>
                <div>
                  <dt>Qualification</dt>
                  <dd>{doctor?.qualification || 'Not set'}</dd>
                </div>
                <div>
                  <dt>Registration</dt>
                  <dd>
                    {doctor
                      ? `${doctor.registrationNumber} (${doctor.registrationCouncil})`
                      : 'Not set'}
                  </dd>
                </div>
                <div>
                  <dt>Location</dt>
                  <dd>
                    {doctor ? `${doctor.area}, ${doctor.city} - ${doctor.pinCode}` : 'Not set'}
                  </dd>
                </div>
              </dl>
            </section>

            <section className="dashboard-card">
              <span className="status-pill">
                Verification: {doctor?.verificationStatus || 'PENDING'}
              </span>
              <h2>Verification &amp; Next Steps</h2>
              <p>
                Your profile is currently <strong>{doctor?.verificationStatus || 'PENDING'}</strong>
                . Only admin-approved doctors appear in public search or accept patient
                appointments.
              </p>
              <p className="dashboard-note">
                Verification document upload and availability management will be added in the next
                phase.
              </p>
            </section>
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
