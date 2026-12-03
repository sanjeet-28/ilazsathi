import { Link } from 'react-router';
import { HealthcareImage } from '../components/HealthcareImage';
import { SectionHeading } from '../components/SectionHeading';
import { getHealthcareImageByCategory } from '../lib/healthcareImages';

export function PatientFamilySection() {
  const familyImage = getHealthcareImageByCategory('family-child');
  const generalImage = getHealthcareImageByCategory('general-consultation');
  const seniorImage = getHealthcareImageByCategory('senior-care');

  const careCards = [
    {
      title: 'Child & Family Care',
      description:
        'Supportive paediatric and family consultations designed to keep parents informed and children comfortable.',
      linkLabel: 'Browse Paediatrics',
      to: '/doctors?specialization=paediatrics',
      image: familyImage,
    },
    {
      title: 'Everyday Adult Consultations',
      description:
        'Clear one-on-one medical advice for everyday symptoms, follow-ups, and preventive check-ups.',
      linkLabel: 'Find General Physicians',
      to: '/doctors?specialization=general-physician',
      image: generalImage,
    },
    {
      title: 'Senior & Elderly Care',
      description:
        'Respectful, unhurried care for older adults managing ongoing health needs and routine screenings.',
      linkLabel: 'Explore Doctors',
      to: '/doctors',
      image: seniorImage,
    },
  ];

  return (
    <section id="family-care" className="section section--tint">
      <div className="container">
        <SectionHeading
          eyebrow="Care for Every Generation"
          title="Patient and Family Healthcare"
          description="Illustrative moments showing the kind of respectful, personal care patients and families seek across every stage of life."
        />

        <div className="care-photo-grid">
          {careCards.map((card) => (
            <article key={card.title} className="care-photo-card">
              {card.image && (
                <HealthcareImage
                  src={card.image.src}
                  alt={card.image.alt}
                  className="care-photo-media"
                />
              )}
              <div className="care-photo-body">
                <span className="care-photo-tag">Illustrative Care</span>
                <h3>{card.title}</h3>
                <p>{card.description}</p>
                <Link to={card.to} className="btn btn-outline btn-pill btn-sm">
                  {card.linkLabel}
                </Link>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
