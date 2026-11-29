import { SectionHeading } from '../components/SectionHeading';

export interface FindDoctorSectionProps {
  onUpcomingAction: (featureLabel: string) => void;
}

export function FindDoctorSection({ onUpcomingAction }: FindDoctorSectionProps) {
  return (
    <section id="find-doctors" className="section section--tint">
      <div className="container">
        <SectionHeading
          eyebrow="Doctor Discovery"
          title="Find Verified Doctors Near You"
          description="Patients will be able to browse doctor profiles, qualifications, clinic locations, and consultation details once verified doctors are onboarded."
        />

        <div className="empty-state-card">
          <div className="empty-state-badge">Verification-First Directory</div>
          <h3>Verified Doctor Listings Will Appear Here</h3>
          <p>
            To protect patient trust, <strong>only admin-approved doctors</strong> will be listed on
            ilajsathi.com. Doctor onboarding and manual credential verification are scheduled for the
            upcoming backend phases, so no live profiles are displayed yet.
          </p>

          <div className="empty-state-actions">
            <a href="#doctor-search" className="btn btn-outline">
              Preview Search Panel
            </a>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => onUpcomingAction('Doctor Registration & Verification')}
            >
              Doctor Registration (Coming Soon)
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
