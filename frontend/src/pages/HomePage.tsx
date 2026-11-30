import { useNavigate } from 'react-router';
import { Header } from '../components/Header';
import { DoctorSearch } from '../components/DoctorSearch';
import { Footer } from '../components/Footer';
import { HeroSection } from '../sections/HeroSection';
import { SpecialitiesSection } from '../sections/SpecialitiesSection';
import { FindDoctorSection } from '../sections/FindDoctorSection';
import { HowItWorksSection } from '../sections/HowItWorksSection';
import { HelpAdviceSection } from '../sections/HelpAdviceSection';
import { AboutSection } from '../sections/AboutSection';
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
        <DoctorSearch />
        <SpecialitiesSection />
        <FindDoctorSection onDoctorJoin={handleNavigateToDoctorRegister} />
        <HowItWorksSection />
        <HelpAdviceSection />
        <AboutSection />
        <TrustSection />
        <ReviewsSection />
      </main>

      <Footer />
    </div>
  );
}
