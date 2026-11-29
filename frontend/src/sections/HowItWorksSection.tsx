import { SectionHeading } from '../components/SectionHeading';

const STEPS = [
  {
    number: '01',
    title: 'Search',
    description: 'Explore doctors by speciality, city, locality, or PIN code.',
  },
  {
    number: '02',
    title: 'Choose',
    description: 'Review available professional profiles, qualifications, and clinic details.',
  },
  {
    number: '03',
    title: 'Book',
    description: 'Request an appointment with an admin-approved doctor.',
  },
] as const;

export function HowItWorksSection() {
  return (
    <section id="how-it-works" className="section section--white">
      <div className="container">
        <SectionHeading
          eyebrow="Simple Process"
          title="How ilajsathi.com Works"
          description="A straightforward three-step experience designed for patients and families. Appointment booking will become active as backend modules are completed."
        />

        <div className="steps-grid">
          {STEPS.map((step) => (
            <article key={step.number} className="step-card">
              <span className="step-number">{step.number}</span>
              <h3>{step.title}</h3>
              <p>{step.description}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
