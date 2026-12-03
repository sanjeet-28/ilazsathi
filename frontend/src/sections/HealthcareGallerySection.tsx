import { useState, type KeyboardEvent } from 'react';
import { HealthcareImage } from '../components/HealthcareImage';
import { SectionHeading } from '../components/SectionHeading';
import { HEALTHCARE_IMAGES } from '../lib/healthcareImages';

export function HealthcareGallerySection() {
  const [activeIndex, setActiveIndex] = useState(0);
  const total = HEALTHCARE_IMAGES.length;

  if (total === 0) {
    return null;
  }

  const safeIndex = ((activeIndex % total) + total) % total;
  const activeImage = HEALTHCARE_IMAGES[safeIndex];

  function goToPrevious() {
    setActiveIndex((prev) => (prev - 1 + total) % total);
  }

  function goToNext() {
    setActiveIndex((prev) => (prev + 1) % total);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      goToPrevious();
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      goToNext();
    }
  }

  return (
    <section id="healthcare-gallery" className="section section--white">
      <div className="container">
        <SectionHeading
          eyebrow="Healthcare in Focus"
          title="Healthcare Care &amp; Consultation Gallery"
          description="Illustrative healthcare scenes representing everyday clinic consultations, family care, and community outreach."
          align="center"
        />

        <div
          className="gallery-carousel"
          role="region"
          aria-roledescription="carousel"
          aria-label="Healthcare illustrative image gallery"
          tabIndex={0}
          onKeyDown={handleKeyDown}
        >
          <div className="gallery-stage">
            <HealthcareImage
              src={activeImage.src}
              alt={activeImage.alt}
              className="gallery-main-frame"
            />

            <div className="gallery-overlay-bar">
              <div className="gallery-caption" aria-live="polite">
                <strong>{activeImage.caption}</strong>
                <span>
                  Photo {safeIndex + 1} of {total} · Illustrative healthcare image
                </span>
              </div>

              <div className="gallery-controls">
                <button
                  type="button"
                  className="gallery-nav-btn"
                  onClick={goToPrevious}
                  aria-label="Previous healthcare image"
                >
                  &larr;
                </button>
                <button
                  type="button"
                  className="gallery-nav-btn"
                  onClick={goToNext}
                  aria-label="Next healthcare image"
                >
                  &rarr;
                </button>
              </div>
            </div>
          </div>

          <div className="gallery-thumbs" role="tablist" aria-label="Select healthcare photo">
            {HEALTHCARE_IMAGES.map((image, index) => {
              const isSelected = index === safeIndex;
              return (
                <button
                  key={image.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  aria-label={`View ${image.caption}`}
                  className={`gallery-thumb-btn${isSelected ? ' gallery-thumb-btn--active' : ''}`}
                  onClick={() => setActiveIndex(index)}
                >
                  <HealthcareImage
                    src={image.src}
                    alt=""
                    className="gallery-thumb-frame"
                    width={160}
                    height={90}
                  />
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
