import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { HealthcareImage } from '../components/HealthcareImage';
import {
  getHealthcareImageByCategory,
  type HealthcareImageAsset,
} from '../lib/healthcareImages';
import { fetchSpecializationsRequest } from '../services/authService';
import type { SpecializationDto } from '../types/auth';

const FALLBACK_SPECIALITIES: SpecializationDto[] = [
  { id: 'general-physician', name: 'General Physician', slug: 'general-physician' },
  { id: 'cardiology', name: 'Cardiology', slug: 'cardiology' },
  { id: 'dermatology', name: 'Dermatology', slug: 'dermatology' },
  { id: 'dentistry', name: 'Dentistry', slug: 'dentistry' },
  { id: 'paediatrics', name: 'Paediatrics', slug: 'paediatrics' },
  { id: 'orthopaedics', name: 'Orthopaedics', slug: 'orthopaedics' },
  { id: 'gynaecology', name: 'Gynaecology', slug: 'gynaecology' },
  { id: 'ophthalmology', name: 'Ophthalmology', slug: 'ophthalmology' },
];

const SPECIALITY_SUMMARIES: Record<string, string> = {
  'general-physician': 'For everyday health concerns and primary care',
  cardiology: 'Heart care, blood pressure, and preventive screening',
  dermatology: 'Skin, hair, and nail consultations',
  dentistry: 'Dental care, oral hygiene, and check-ups',
  paediatrics: 'Care for infants, children, and adolescents',
  orthopaedics: 'Bone, joint, muscle, and mobility care',
  gynaecology: "Women's health and maternity guidance",
  ophthalmology: 'Vision check-ups and eye care consultations',
};

function getSpecialityIcon(slug: string): ReactNode {
  switch (slug) {
    case 'cardiology':
      return (
        <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path
            d="M12 20C12 20 4.5 15.2 4.5 9.5C4.5 7.1 6.3 5.2 8.7 5.2C10.2 5.2 11.4 6 12 7.1C12.6 6 13.8 5.2 15.3 5.2C17.7 5.2 19.5 7.1 19.5 9.5C19.5 15.2 12 20 12 20Z"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinejoin="round"
          />
          <path d="M7.5 12H9.8L11 9.5L13 14.5L14.2 12H16.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'dentistry':
      return (
        <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path
            d="M8 4C5.8 4 4.5 5.8 4.5 8.2C4.5 11.2 6.2 13.5 7 17C7.4 18.8 8.2 20 9.2 20C10.2 20 10.7 16.5 12 16.5C13.3 16.5 13.8 20 14.8 20C15.8 20 16.6 18.8 17 17C17.8 13.5 19.5 11.2 19.5 8.2C19.5 5.8 18.2 4 16 4C14.3 4 13.2 4.8 12 4.8C10.8 4.8 9.7 4 8 4Z"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'dermatology':
      return (
        <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <circle cx="12" cy="12" r="7.5" stroke="currentColor" strokeWidth="1.8" />
          <path
            d="M9 12.5C9.8 14 11 14.5 12 14.5C13 14.5 14.2 14 15 12.5"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'paediatrics':
      return (
        <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <circle cx="12" cy="8.5" r="3.5" stroke="currentColor" strokeWidth="1.8" />
          <path
            d="M6.5 19C7.2 15.8 9.3 14 12 14C14.7 14 16.8 15.8 17.5 19"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'orthopaedics':
      return (
        <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path
            d="M8.5 5.5C7.1 5.5 6 6.6 6 8C6 9 6.6 9.8 7.5 10.2L13.8 16.5C14.2 17.4 15 18 16 18C17.4 18 18.5 16.9 18.5 15.5C18.5 14.5 17.9 13.7 17 13.3L10.7 7C10.3 6.1 9.5 5.5 8.5 5.5Z"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'gynaecology':
      return (
        <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <circle cx="12" cy="9" r="4.5" stroke="currentColor" strokeWidth="1.8" />
          <path
            d="M12 13.5V20M9.5 17.5H14.5"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'ophthalmology':
      return (
        <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path
            d="M3 12C5.2 8.3 8.4 6.5 12 6.5C15.6 6.5 18.8 8.3 21 12C18.8 15.7 15.6 17.5 12 17.5C8.4 17.5 5.2 15.7 3 12Z"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          <circle cx="12" cy="12" r="2.5" stroke="currentColor" strokeWidth="1.8" />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M12 5V19M5 12H19" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );
  }
}

function getSpecialityImage(slug: string): HealthcareImageAsset | undefined {
  switch (slug) {
    case 'general-physician':
      return getHealthcareImageByCategory('general-consultation');
    case 'paediatrics':
      return getHealthcareImageByCategory('family-child');
    case 'cardiology':
      return getHealthcareImageByCategory('senior-care');
    case 'gynaecology':
      return getHealthcareImageByCategory('womens-care');
    default:
      return undefined;
  }
}

export function SpecialitiesSection() {
  const [specialities, setSpecialities] = useState<SpecializationDto[]>(FALLBACK_SPECIALITIES);

  useEffect(() => {
    let active = true;
    fetchSpecializationsRequest()
      .then((items) => {
        if (active && items.length > 0) {
          setSpecialities(items);
        }
      })
      .catch(() => {
        // Keep fallback speciality labels when backend is offline
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <section id="specialities" className="section section--white">
      <div className="container">
        <div className="spec-heading-wrap">
          <div className="spec-heading-rule">
            <span className="rule-line" aria-hidden="true" />
            <span className="hero-pill">Our Specialities</span>
            <span className="rule-line" aria-hidden="true" />
          </div>
          <h2>
            Expert Care Across <span className="text-teal">Multiple Specialities</span>
          </h2>
          <p className="section-description">
            Find and book verified doctors in your preferred speciality
          </p>
        </div>

        <div className="specialities-grid">
          {specialities.map((item) => {
            const specImage = getSpecialityImage(item.slug);
            return (
              <article key={item.id} className="speciality-card">
                {specImage ? (
                  <HealthcareImage
                    src={specImage.src}
                    alt={specImage.alt}
                    className="speciality-thumb"
                    width={320}
                    height={180}
                  />
                ) : (
                  <div className="speciality-circle">{getSpecialityIcon(item.slug)}</div>
                )}
                <h3>{item.name}</h3>
                <p>
                  {SPECIALITY_SUMMARIES[item.slug] ||
                    'Consult admin-verified specialists in this field'}
                </p>
                <Link
                  to={`/doctors?specialization=${encodeURIComponent(item.slug)}`}
                  className="btn btn-primary btn-pill btn-sm"
                >
                  Book Now &rarr;
                </Link>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
