import banner from '../assets/ilazsathi_banner.png';

export interface HeroSectionProps {
  onDoctorJoin: () => void;
}

export function HeroSection({ onDoctorJoin }: HeroSectionProps) {
  return (
    <section id="top" className="hero-section">
      <div className="container hero-grid">
        <div className="hero-content">
          <p className="hero-eyebrow">ilajsathi.com</p>
          <h1>Affordable Healthcare for All.</h1>
          <p className="hero-subtitle">
            Find the right healthcare professional with a simpler, more accessible way to discover
            doctors and explore healthcare services.
          </p>
          <p className="hero-context">
            Explore specialities, create your patient or doctor account, and prepare for upcoming
            verified doctor listings and appointment booking.
          </p>

          <div className="hero-actions">
            <a href="#doctor-search" className="btn btn-primary">
              Find Doctors
            </a>
            <a href="#specialities" className="btn btn-outline">
              Explore Specialities
            </a>
            <button type="button" className="btn btn-ghost" onClick={onDoctorJoin}>
              Join as a Doctor
            </button>
          </div>
        </div>

        <div className="hero-media">
          <img
            src={banner}
            alt="Healthcare professionals representing ilajsathi.com"
            className="hero-banner"
          />
        </div>
      </div>
    </section>
  );
}
