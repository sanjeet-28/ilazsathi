import { SectionHeading } from '../components/SectionHeading';

export function HelpAdviceSection() {
  return (
    <section id="help-advice" className="section section--tint">
      <div className="container">
        <SectionHeading
          eyebrow="Patient Support"
          title="Help &amp; Healthcare Guidance"
          description="Clear, accessible information to help patients navigate healthcare discovery with confidence."
        />

        <div className="info-grid">
          <article className="info-card">
            <span className="status-pill">Upcoming Feature</span>
            <h3>Healthcare Awareness &amp; Guides</h3>
            <p>
              General health awareness resources and patient guidance are planned for a future
              update. Content will only be published after proper review.
            </p>
          </article>

          <article className="info-card">
            <span className="status-pill">Upcoming Feature</span>
            <h3>Appointment &amp; Platform Assistance</h3>
            <p>
              Dedicated help resources for finding specialities, managing upcoming appointments, and
              understanding clinic visit details will be added alongside booking features.
            </p>
          </article>
        </div>
      </div>
    </section>
  );
}
