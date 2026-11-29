import logo from './assets/ilazsathi_logo.png';
import banner from './assets/ilazsathi_banner.png';

export function App() {
  const apiBaseUrl = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api/v1';

  return (
    <div className="page">
      <header className="site-header">
        <div className="container header-inner">
          <a href="/" className="brand">
            <img src={logo} alt="ilajsathi.com logo" className="brand-logo" />
            <div className="brand-text">
              <span className="brand-name">ilajsathi.com</span>
              <span className="brand-tagline">Affordable Healthcare for All.</span>
            </div>
          </a>

          <nav className="header-nav" aria-label="Primary navigation">
            <span className="phase-badge">Foundation Preview (Phase 0)</span>
          </nav>
        </div>
      </header>

      <main>
        <section className="hero">
          <div className="container hero-grid">
            <div className="hero-content">
              <p className="eyebrow">Initial Application Foundation</p>
              <h1>Affordable Healthcare for All.</h1>
              <p className="hero-description">
                Welcome to <strong>ilajsathi.com</strong>. We are building a simple, trustworthy
                healthcare platform to help patients find verified doctors and book appointments
                with confidence.
              </p>

              <div className="search-card" aria-label="Doctor search preview">
                <p className="search-card-title">Find a Doctor (Preview — Coming in Next Phase)</p>
                <div className="search-fields">
                  <div className="field-group">
                    <label htmlFor="location-preview">Location</label>
                    <input
                      id="location-preview"
                      type="text"
                      placeholder="City, area, or PIN code"
                      disabled
                    />
                  </div>
                  <div className="field-group">
                    <label htmlFor="specialty-preview">Doctor or Specialization</label>
                    <input
                      id="specialty-preview"
                      type="text"
                      placeholder="e.g., General Physician, Pediatrics"
                      disabled
                    />
                  </div>
                  <button type="button" className="btn-primary" disabled>
                    Search
                  </button>
                </div>
                <p className="search-note">
                  Search and appointment booking are visual placeholders in Phase 0 and will be
                  connected after database and verification modules are implemented.
                </p>
              </div>
            </div>

            <div className="hero-media">
              <img
                src={banner}
                alt="ilajsathi.com healthcare team banner"
                className="hero-banner"
              />
            </div>
          </div>
        </section>

        <section className="foundation-status">
          <div className="container">
            <div className="status-card">
              <h2>Platform Foundation Ready</h2>
              <p>
                This screen confirms that the React + Vite + TypeScript frontend is running and
                configured to connect with the Express API at <code>{apiBaseUrl}</code>.
              </p>
            </div>
          </div>
        </section>
      </main>

      <footer className="site-footer">
        <div className="container footer-inner">
          <span>ilajsathi.com — Affordable Healthcare for All.</span>
          <span>Phase 0: Project Foundation</span>
        </div>
      </footer>
    </div>
  );
}

export default App;
