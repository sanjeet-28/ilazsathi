import logo from '../assets/ilazsathi_logo.png';

export interface FooterProps {
  onUpcomingAction: (featureLabel: string) => void;
}

export function Footer({ onUpcomingAction }: FooterProps) {
  const currentYear = new Date().getFullYear();

  return (
    <footer className="site-footer">
      <div className="container footer-grid">
        <div className="footer-brand">
          <div className="footer-brand-row">
            <img src={logo} alt="ilajsathi.com logo" className="footer-logo" />
            <div>
              <p className="footer-name">ilajsathi.com</p>
              <p className="footer-tagline">Affordable Healthcare for All.</p>
            </div>
          </div>
          <p className="footer-summary">
            A healthcare discovery platform focused on transparent, verified doctor listings and
            simpler appointment access.
          </p>
        </div>

        <div className="footer-col">
          <h3>Explore</h3>
          <ul>
            <li>
              <a href="#top">Home</a>
            </li>
            <li>
              <a href="#find-doctors">Find Doctors</a>
            </li>
            <li>
              <a href="#specialities">Specialities</a>
            </li>
            <li>
              <a href="#how-it-works">How It Works</a>
            </li>
          </ul>
        </div>

        <div className="footer-col">
          <h3>Platform</h3>
          <ul>
            <li>
              <a href="#about">About Us</a>
            </li>
            <li>
              <a href="#help-advice">Help &amp; Advice</a>
            </li>
            <li>
              <a href="#trust">Doctor Verification</a>
            </li>
          </ul>
        </div>

        <div className="footer-col">
          <h3>Accounts (Upcoming)</h3>
          <ul>
            <li>
              <button
                type="button"
                className="footer-link-btn"
                onClick={() => onUpcomingAction('Patient Account Registration & Login')}
              >
                Patient Account (Coming Soon)
              </button>
            </li>
            <li>
              <button
                type="button"
                className="footer-link-btn"
                onClick={() => onUpcomingAction('Doctor Registration & Verification')}
              >
                Doctor Registration (Coming Soon)
              </button>
            </li>
          </ul>
        </div>
      </div>

      <div className="footer-bottom">
        <div className="container footer-bottom-inner">
          <span>&copy; {currentYear} ilajsathi.com. All rights reserved.</span>
          <span>Affordable Healthcare for All.</span>
        </div>
      </div>
    </footer>
  );
}
