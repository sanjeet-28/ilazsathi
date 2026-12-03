import { Link } from 'react-router';

export function ReviewsSection() {
  return (
    <section id="reviews" className="section section--white">
      <div className="container">
        <div className="reviews-header-row">
          <div>
            <span className="hero-pill">Patient Reviews</span>
            <h2>
              Patient Reviews &amp; <span className="text-teal">Feedback</span>
            </h2>
            <p className="section-description">
              Genuine patient feedback will be published here once verified consultations take place.
            </p>
          </div>
        </div>

        <div className="reviews-empty-panel">
          <div className="reviews-empty-content">
            <h3>Authentic Reviews Coming Soon</h3>
            <p>
              To maintain complete transparency, ilajsathi.com never displays sample or fabricated
              testimonials, star ratings, or patient statistics. Verified patient feedback will
              appear here after completed consultations.
            </p>
          </div>
          <div className="reviews-empty-action">
            <Link to="/doctors" className="btn btn-primary btn-pill">
              Browse Verified Doctors &rarr;
            </Link>
          </div>
        </div>

        <div className="trust-strip-4">
          <div className="trust-strip-item">
            <div className="trust-strip-icon" aria-hidden="true">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
                <path
                  d="M12 3L4 6.5V12C4 16.7 7.4 20.9 12 22C16.6 20.9 20 16.7 20 12V6.5L12 3Z"
                  stroke="currentColor"
                  strokeWidth="1.9"
                />
                <path d="M9 12L11 14L15.5 9.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              </svg>
            </div>
            <div>
              <strong>Verified Doctors</strong>
              <span>Admin-Approved Professionals</span>
            </div>
          </div>

          <div className="trust-strip-item">
            <div className="trust-strip-icon" aria-hidden="true">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
                <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.9" />
                <path d="M12 7V12L15 14" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
              </svg>
            </div>
            <div>
              <strong>Asia/Kolkata Slots</strong>
              <span>Clear Appointment Timing</span>
            </div>
          </div>

          <div className="trust-strip-item">
            <div className="trust-strip-icon" aria-hidden="true">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
                <rect x="5" y="11" width="14" height="9" rx="2" stroke="currentColor" strokeWidth="1.9" />
                <path d="M8 11V8C8 5.8 9.8 4 12 4C14.2 4 16 5.8 16 8V11" stroke="currentColor" strokeWidth="1.9" />
              </svg>
            </div>
            <div>
              <strong>Your Data is Safe</strong>
              <span>Private &amp; Protected Records</span>
            </div>
          </div>

          <div className="trust-strip-item">
            <div className="trust-strip-icon" aria-hidden="true">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
                <path
                  d="M12 20C12 20 4.5 15.2 4.5 9.5C4.5 7.1 6.3 5.2 8.7 5.2C10.2 5.2 11.4 6 12 7.1C12.6 6 13.8 5.2 15.3 5.2C17.7 5.2 19.5 7.1 19.5 9.5C19.5 15.2 12 20 12 20Z"
                  stroke="currentColor"
                  strokeWidth="1.9"
                />
              </svg>
            </div>
            <div>
              <strong>Better Healthcare</strong>
              <span>Affordable Access for All</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
