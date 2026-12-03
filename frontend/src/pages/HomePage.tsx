import { useNavigate } from 'react-router';
import { Header } from '../components/Header';
import { Footer } from '../components/Footer';
import { HeroSection } from '../sections/HeroSection';
import { SpecialitiesSection } from '../sections/SpecialitiesSection';
import { PatientFamilySection } from '../sections/PatientFamilySection';
import { HowItWorksSection } from '../sections/HowItWorksSection';
import { HelpAdviceSection } from '../sections/HelpAdviceSection';
import { AboutSection } from '../sections/AboutSection';
import { CommunityHealthcareSection } from '../sections/CommunityHealthcareSection';
import { HealthcareGallerySection } from '../sections/HealthcareGallerySection';
import { TrustSection } from '../sections/TrustSection';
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
        <HelpAdviceSection />
        <HealthcareGallerySection />
        <TrustSection />
        <ReviewsSection />
      </main>

      <Footer />
    </div>
  );
}
