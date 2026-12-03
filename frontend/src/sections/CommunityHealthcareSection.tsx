import { Link } from 'react-router';
import { HealthcareImage } from '../components/HealthcareImage';
import { SectionHeading } from '../components/SectionHeading';
import { getHealthcareImageByCategory } from '../lib/healthcareImages';

export function CommunityHealthcareSection() {
  const campImage = getHealthcareImageByCategory('community-camp');
  const outreachImage = getHealthcareImageByCategory('community-outreach');

  return (
    <section id="community-care" className="section section--tint">
      <div className="container">
        <SectionHeading
          eyebrow="Accessible Care Everywhere"
          title="Community Healthcare Access"
          description="Connecting patients in cities, towns, and local neighbourhoods with verified doctors and transparent clinic information."
        />

        <div className="community-grid">
          <article className="community-card">
            {campImage && (
              <HealthcareImage
                src={campImage.src}
                alt={campImage.alt}
                className="community-card-media"
              />
            )}
            <div className="community-card-body">
              <span className="status-pill">Local Access</span>
              <h3>Reaching Families Closer to Home</h3>
              <p>
                Discover verified doctors by city, locality, or 6-digit PIN code so families can
                plan timely visits without unnecessary travel or guesswork.
              </p>
              <Link to="/doctors" className="btn btn-primary btn-pill btn-sm">
                Search by City or PIN
              </Link>
            </div>
          </article>

          <article className="community-card">
            {outreachImage && (
              <HealthcareImage
                src={outreachImage.src}
                alt={outreachImage.alt}
                className="community-card-media"
              />
            )}
            <div className="community-card-body">
              <span className="status-pill">Senior Support</span>
              <h3>Inclusive Care for Older Adults</h3>
              <p>
                Straightforward appointment slots and clear clinic fees make it easier for families
                to coordinate check-ups for elderly parents and relatives.
              </p>
              <Link to="/doctors" className="btn btn-outline btn-pill btn-sm">
                Browse Verified Doctors
              </Link>
            </div>
          </article>
        </div>
      </div>
    </section>
  );
}
