import banner from '../assets/ilazsathi_banner.png';

export interface HeroSectionProps {
  onUpcomingAction: (featureLabel: string) => void;
}

export function HeroSection({ onUpcomingAction }: HeroSectionProps) {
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
            Explore specialities, learn how verified doctor listings will work, and prepare for
            upcoming appointment booking on a clean, patient-first platform.
          </p>

          <div className="hero-actions">
            <a href="#doctor-search" className="btn btn-primary">
              Find Doctors
            </a>
            <a href="#specialities" className="btn btn-outline">
              Explore Specialities
            </a>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => onUpcomingAction('Doctor Onboarding & Registration')}
            >
              Join as a Doctor (Coming Soon)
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
