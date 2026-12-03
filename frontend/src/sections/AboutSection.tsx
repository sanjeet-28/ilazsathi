import { HealthcareImage } from '../components/HealthcareImage';
import { SectionHeading } from '../components/SectionHeading';
import { getHealthcareImageByCategory } from '../lib/healthcareImages';

const PILLARS = [
  {
    title: 'Accessible Discovery',
    description:
      'Making it simpler for patients across cities and localities to find relevant healthcare professionals.',
  },
  {
    title: 'Patient-First Clarity',
    description:
      'Presenting clear, uncluttered doctor and clinic information without overwhelming layouts.',
  },
  {
    title: 'Trusted Verification',
    description:
      'Supporting a structured admin verification workflow before any doctor profile appears publicly.',
  },
  {
    title: 'Affordable Healthcare for All',
    description:
      'Focused on transparent consultation details and broader access to everyday medical care.',
  },
] as const;

export function AboutSection() {
  const aboutImage = getHealthcareImageByCategory('digital-consultation');

  return (
    <section id="about" className="section section--white">
      <div className="container">
        <SectionHeading
          eyebrow="About Us"
          title="About ilajsathi.com"
          description="ilajsathi.com is being built to make healthcare discovery more transparent, reliable, and accessible for everyone."
        />

        <div className="about-layout">
          <div className="pillars-grid">
            {PILLARS.map((pillar) => (
              <article key={pillar.title} className="pillar-card">
                <h3>{pillar.title}</h3>
                <p>{pillar.description}</p>
              </article>
            ))}
          </div>

          {aboutImage && (
            <figure className="about-media-card">
              <HealthcareImage
                src={aboutImage.src}
                alt={aboutImage.alt}
                className="about-media-frame"
              />
              <figcaption className="about-media-caption">
                <strong>Transparent Care Planning</strong>
                <span>Illustrative healthcare photograph</span>
              </figcaption>
            </figure>
          )}
        </div>
      </div>
    </section>
  );
}
