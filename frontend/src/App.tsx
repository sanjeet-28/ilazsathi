import { useEffect, useState } from 'react';
import { Header } from './components/Header';
import { DoctorSearch } from './components/DoctorSearch';
import { Footer } from './components/Footer';
import { HeroSection } from './sections/HeroSection';
import { SpecialitiesSection } from './sections/SpecialitiesSection';
import { FindDoctorSection } from './sections/FindDoctorSection';
import { HowItWorksSection } from './sections/HowItWorksSection';
import { HelpAdviceSection } from './sections/HelpAdviceSection';
import { AboutSection } from './sections/AboutSection';
import { TrustSection } from './sections/TrustSection';
import { ReviewsSection } from './sections/ReviewsSection';

export function App() {
  const [upcomingFeature, setUpcomingFeature] = useState<string | null>(null);

  useEffect(() => {
    if (!upcomingFeature) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setUpcomingFeature(null);
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [upcomingFeature]);

  return (
    <div className="page">
      <Header onUpcomingAction={setUpcomingFeature} />

      <main>
        <HeroSection onUpcomingAction={setUpcomingFeature} />
        <DoctorSearch />
        <SpecialitiesSection />
        <FindDoctorSection onUpcomingAction={setUpcomingFeature} />
        <HowItWorksSection />
        <HelpAdviceSection />
        <AboutSection />
        <TrustSection />
        <ReviewsSection />
      </main>

      <Footer onUpcomingAction={setUpcomingFeature} />

      {upcomingFeature && (
        <div
          className="modal-backdrop"
          role="presentation"
          onClick={() => setUpcomingFeature(null)}
        >
          <div
            className="modal-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="upcoming-modal-title"
            onClick={(event) => event.stopPropagation()}
          >
            <span className="status-pill">Upcoming Feature</span>
            <h2 id="upcoming-modal-title">{upcomingFeature}</h2>
            <p>
              This feature is part of our upcoming authentication and onboarding phases. Right now,
              you can explore the ilajsathi.com homepage, planned specialities, and search preview.
            </p>
            <div className="modal-actions">
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => setUpcomingFeature(null)}
              >
                Got it
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
