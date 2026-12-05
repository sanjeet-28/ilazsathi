import { Link } from 'react-router';
import logo from '../assets/ilazsathi_logo.png';

export function Footer() {
  const currentYear = new Date().getFullYear();

  return (
    <footer className="site-footer">
      <div className="container footer-grid">
        <div className="footer-brand">
          <div className="footer-brand-row">
            <img src={logo} alt="ilajsathi.com logo" className="footer-logo" />
            <div>
              <p className="footer-name">ilajsathi.com</p>
              <p className="footer-tagline">Connecting Patients with Verified Doctors</p>
            </div>
          </div>
          <p className="footer-summary">
            Affordable Healthcare for All. Simple, transparent healthcare discovery and appointment
            scheduling.
          </p>
        </div>

        <div className="footer-col">
          <h3>Quick Links</h3>
          <ul>
            <li>
              <Link to="/">Home</Link>
            </li>
            <li>
              <Link to="/doctors">Find Doctors</Link>
            </li>
            <li>
              <a href="/#specialities">Specialities</a>
            </li>
            <li>
              <a href="/#about">About Us</a>
            </li>
          </ul>
        </div>

        <div className="footer-col">
          <h3>Trust &amp; Support</h3>
          <ul>
            <li>
              <a href="/#how-it-works">How It Works</a>
            </li>
            <li>
              <a href="/#trust">Doctor Verification</a>
            </li>
            <li>
              <a href="/#help-advice">Help &amp; Guidance</a>
            </li>
            <li>
              <a href="/#reviews">Patient Feedback</a>
            </li>
          </ul>
        </div>

        <div className="footer-col">
          <h3>Accounts</h3>
          <ul>
            <li>
              <Link to="/login">Sign In</Link>
            </li>
            <li>
              <Link to="/register/patient">Patient Registration</Link>
            </li>
            <li>
              <Link to="/register/doctor">Doctor Registration</Link>
            </li>
            <li>
              <Link to="/verify-email">Verify Email</Link>
            </li>
          </ul>
        </div>
      </div>

      <div className="footer-bottom">
        <div className="container footer-bottom-inner">
          <span>
            Privacy: Messages are accessible to authorized ilajsathi.com administrators for safety,
            moderation and dispute resolution.
          </span>
          <span>&copy; {currentYear} ilajsathi.com. All Rights Reserved.</span>
        </div>
      </div>
    </footer>
  );
}
