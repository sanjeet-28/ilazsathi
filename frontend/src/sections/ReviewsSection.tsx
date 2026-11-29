import { SectionHeading } from '../components/SectionHeading';

export function ReviewsSection() {
  return (
    <section id="reviews" className="section section--white">
      <div className="container">
        <SectionHeading
          eyebrow="Patient Feedback"
          title="Verified Consultation Reviews"
          description="Authentic patient feedback will appear here once consultations begin on the platform."
        />

        <div className="empty-state-card empty-state-card--compact">
          <p>
            No sample or placeholder reviews are shown. Patient ratings and feedback will only be
            published after genuine, completed appointments take place on ilajsathi.com.
          </p>
        </div>
      </div>
    </section>
  );
}
