import { useNavigate } from 'react-router';
import { Header } from '../components/Header';
import { HeroSection } from '../sections/HeroSection';
import { SpecialitiesSection } from '../sections/SpecialitiesSection';
import { PatientFamilySection } from '../sections/PatientFamilySection';
import { HowItWorksSection } from '../sections/HowItWorksSection';
import { AboutSection } from '../sections/AboutSection';
import { CommunityHealthcareSection } from '../sections/CommunityHealthcareSection';
import { HealthcareGallerySection } from '../sections/HealthcareGallerySection';
import { ReviewsSection } from '../sections/ReviewsSection';

export function HomePage() {
  const navigate = useNavigate();

  function handleNavigateToDoctorRegister() {
    navigate('/register/doctor');
  }

  return (
    <div className="page">
      <Header />

      <main>
        <HeroSection onDoctorJoin={handleNavigateToDoctorRegister} />
        <SpecialitiesSection />
        <PatientFamilySection />
        <HowItWorksSection />
        <CommunityHealthcareSection />
        <AboutSection />
        <HealthcareGallerySection />
        <ReviewsSection />
      </main>
    </div>
  );
}
