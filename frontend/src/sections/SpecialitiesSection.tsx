import type { ReactNode } from 'react';
import { SectionHeading } from '../components/SectionHeading';

interface SpecialityItem {
  name: string;
  summary: string;
  icon: ReactNode;
}

const SPECIALITIES: SpecialityItem[] = [
  {
    name: 'General Physician',
    summary: 'Primary care for everyday illnesses, fevers, routine check-ups, and referrals.',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="M12 5V19M5 12H19"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </svg>
    ),
  },
  {
    name: 'Dentistry',
    summary: 'Oral health check-ups, dental hygiene, fillings, and preventive care.',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="M8 4C5.8 4 4.5 5.8 4.5 8.2C4.5 11.2 6.2 13.5 7 17C7.4 18.8 8.2 20 9.2 20C10.2 20 10.7 16.5 12 16.5C13.3 16.5 13.8 20 14.8 20C15.8 20 16.6 18.8 17 17C17.8 13.5 19.5 11.2 19.5 8.2C19.5 5.8 18.2 4 16 4C14.3 4 13.2 4.8 12 4.8C10.8 4.8 9.7 4 8 4Z"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
      </svg>
    ),
  },
  {
    name: 'Dermatology',
    summary: 'Care for skin, hair, and nail conditions with clinical evaluation.',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <circle cx="12" cy="12" r="7.5" stroke="currentColor" strokeWidth="1.8" />
        <path
          d="M9 12.5C9.8 14 11 14.5 12 14.5C13 14.5 14.2 14 15 12.5"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
      </svg>
    ),
  },
  {
    name: 'Cardiology',
    summary: 'Heart health consultations, blood pressure care, and preventive screening.',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="M12 20C12 20 4.5 15.2 4.5 9.5C4.5 7.1 6.3 5.2 8.7 5.2C10.2 5.2 11.4 6 12 7.1C12.6 6 13.8 5.2 15.3 5.2C17.7 5.2 19.5 7.1 19.5 9.5C19.5 15.2 12 20 12 20Z"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
      </svg>
    ),
  },
  {
    name: 'Orthopaedics',
    summary: 'Support for bone, joint, muscle, and mobility-related concerns.',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="M8.5 5.5C7.1 5.5 6 6.6 6 8C6 9 6.6 9.8 7.5 10.2L13.8 16.5C14.2 17.4 15 18 16 18C17.4 18 18.5 16.9 18.5 15.5C18.5 14.5 17.9 13.7 17 13.3L10.7 7C10.3 6.1 9.5 5.5 8.5 5.5Z"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
      </svg>
    ),
  },
  {
    name: 'Paediatrics',
    summary: 'Child healthcare, growth monitoring, and family-friendly consultations.',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <circle cx="12" cy="8.5" r="3.5" stroke="currentColor" strokeWidth="1.8" />
        <path
          d="M6.5 19C7.2 15.8 9.3 14 12 14C14.7 14 16.8 15.8 17.5 19"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
      </svg>
    ),
  },
  {
    name: 'Gynaecology',
    summary: "Women's health, maternity guidance, and reproductive wellness care.",
    icon: (
      <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <circle cx="12" cy="9" r="4.5" stroke="currentColor" strokeWidth="1.8" />
        <path
          d="M12 13.5V20M9.5 17.5H14.5"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
      </svg>
    ),
  },
  {
    name: 'Ophthalmology',
    summary: 'Vision check-ups, eye care consultations, and corrective guidance.',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="M3 12C5.2 8.3 8.4 6.5 12 6.5C15.6 6.5 18.8 8.3 21 12C18.8 15.7 15.6 17.5 12 17.5C8.4 17.5 5.2 15.7 3 12Z"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
        <circle cx="12" cy="12" r="2.5" stroke="currentColor" strokeWidth="1.8" />
      </svg>
    ),
  },
];

export function SpecialitiesSection() {
  return (
    <section id="specialities" className="section section--white">
      <div className="container">
        <SectionHeading
          eyebrow="Our Services"
          title="Explore Healthcare Specialities"
          description="Common medical categories planned for discovery on ilajsathi.com. These examples illustrate upcoming speciality directories and do not indicate live doctor availability yet."
        />

        <div className="specialities-grid">
          {SPECIALITIES.map((item) => (
            <article key={item.name} className="speciality-card">
              <div className="speciality-icon">{item.icon}</div>
              <h3>{item.name}</h3>
              <p>{item.summary}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
