import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import banner from '../assets/ilazsathi_banner.png';

export interface HeroSectionProps {
  onDoctorJoin: () => void;
}

export function HeroSection({ onDoctorJoin }: HeroSectionProps) {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [locationInput, setLocationInput] = useState('');

  function handleHeroSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const params = new URLSearchParams();
    if (query.trim()) params.set('q', query.trim());

    const loc = locationInput.trim();
    if (loc) {
      if (/^\d{6}$/.test(loc)) {
        params.set('pinCode', loc);
      } else {
        params.set('city', loc);
      }
    }

    const qs = params.toString();
    navigate(`/doctors${qs ? `?${qs}` : ''}`);
  }

  return (
    <>
      <section id="top" className="hero-section">
        <div className="container hero-grid">
          <div className="hero-content">
            <span className="hero-pill">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path
                  d="M12 20C12 20 4.5 15.2 4.5 9.5C4.5 7.1 6.3 5.2 8.7 5.2C10.2 5.2 11.4 6 12 7.1C12.6 6 13.8 5.2 15.3 5.2C17.7 5.2 19.5 7.1 19.5 9.5C19.5 15.2 12 20 12 20Z"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinejoin="round"
                />
              </svg>
              Your Health, Our Priority
            </span>

            <h1>
              Find the Right <span className="text-teal">Doctor</span> for Your Health
            </h1>

            <p className="hero-subtitle">
              Book trusted, admin-verified doctors for affordable and convenient consultations.
            </p>

            <form className="hero-search-bar" onSubmit={handleHeroSearch} role="search">
              <div className="hero-search-field">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <circle cx="11" cy="11" r="7" stroke="currentColor" strokeWidth="2" />
                  <path d="M20 20L16.5 16.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                </svg>
                <input
                  type="text"
                  aria-label="Search by doctor name"
                  placeholder="Search by Doctor name..."
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </div>

              <div className="hero-search-divider" aria-hidden="true" />

              <div className="hero-search-field">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path
                    d="M12 21C12 21 18 15.2 18 10C18 6.7 15.3 4 12 4C8.7 4 6 6.7 6 10C6 15.2 12 21 12 21Z"
                    stroke="currentColor"
                    strokeWidth="2"
                  />
                  <circle cx="12" cy="10" r="2.2" stroke="currentColor" strokeWidth="2" />
                </svg>
                <input
                  type="text"
                  aria-label="City or 6-digit PIN Code"
                  placeholder="City or 6-digit PIN"
                  value={locationInput}
                  onChange={(e) => setLocationInput(e.target.value)}
                />
              </div>

              <button type="submit" className="btn btn-primary btn-pill">
                Search Doctors
              </button>
            </form>
          </div>

          <div className="hero-media">
            <div className="hero-banner-frame">
              <img
                src={banner}
                alt="Healthcare professionals representing ilajsathi.com"
                width={560}
                height={373}
                loading="eager"
                fetchPriority="high"
                className="hero-banner"
              />
            </div>
          </div>
        </div>
      </section>

      <section className="trust-strip" aria-label="Platform highlights">
        <div className="container trust-strip-grid">
          <div className="trust-strip-item">
            <div className="trust-strip-icon" aria-hidden="true">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
                <path
                  d="M12 3L4 6.5V12C4 16.7 7.4 20.9 12 22C16.6 20.9 20 16.7 20 12V6.5L12 3Z"
                  stroke="currentColor"
                  strokeWidth="1.9"
                  strokeLinejoin="round"
                />
                <path
                  d="M9 12L11 14L15.5 9.5"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </div>
            <div>
              <strong>Verified Doctors</strong>
              <span>Admin-Approved Professionals</span>
            </div>
          </div>

          <div className="trust-strip-item">
            <div className="trust-strip-icon" aria-hidden="true">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
                <rect x="3" y="5" width="18" height="16" rx="2" stroke="currentColor" strokeWidth="1.9" />
                <path d="M8 3V7M16 3V7M3 10H21" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
              </svg>
            </div>
            <div>
              <strong>Simple Scheduling</strong>
              <span>Book Slots in Asia/Kolkata Time</span>
            </div>
          </div>

          <div className="trust-strip-item">
            <div className="trust-strip-icon" aria-hidden="true">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
                <path
                  d="M7 6H17M7 10H17M13 10C13 12.2 11.2 14 9 14H8L14 20"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </div>
            <div>
              <strong>Affordable Consultation</strong>
              <span>Transparent Care for All</span>
            </div>
          </div>
        </div>
      </section>

      <section className="doctor-cta-section">
        <div className="container">
          <div className="doctor-cta-banner">
            <div className="doctor-cta-left">
              <div className="doctor-cta-icon" aria-hidden="true">
                <svg width="28" height="28" viewBox="0 0 24 24" fill="none">
                  <circle cx="12" cy="7.5" r="3.5" stroke="currentColor" strokeWidth="1.9" />
                  <path
                    d="M5.5 20C6.2 16 8.8 14 12 14C15.2 14 17.8 16 18.5 20"
                    stroke="currentColor"
                    strokeWidth="1.9"
                    strokeLinecap="round"
                  />
                </svg>
              </div>
              <div>
                <h2>Are you a Doctor?</h2>
                <p>Join ilajsathi.com, verify your credentials, and connect with patients.</p>
              </div>
            </div>
            <button type="button" className="btn btn-cta-white btn-pill" onClick={onDoctorJoin}>
              Register as a Doctor &rarr;
            </button>
          </div>
        </div>
      </section>
    </>
  );
}
