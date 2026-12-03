import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Footer } from '../components/Footer';
import { Header } from '../components/Header';
import { HealthcareImage } from '../components/HealthcareImage';
import { RatingSummaryBadge } from '../components/StarRatingInput';
import { VerifiedBadge } from '../components/VerifiedBadge';
import { getHealthcareImageByCategory } from '../lib/healthcareImages';
import { ApiClientError } from '../services/apiClient';
import { fetchSpecializationsRequest } from '../services/authService';
import {
  getPublicDoctorPhotoUrl,
  searchPublicDoctorsRequest,
  type PublicDoctorListItemDto,
} from '../services/doctorService';
import type { SpecializationDto } from '../types/auth';
import { sanitizeDigits } from '../utils/numericInput';

function getInitials(name: string): string {
  const parts = name
    .replace(/^Dr\.?\s+/i, '')
    .trim()
    .split(/\s+/);
  if (parts.length === 0 || !parts[0]) return 'DR';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function DoctorAvatar({
  doctorId,
  fullName,
  hasProfilePhoto,
}: {
  doctorId: string;
  fullName: string;
  hasProfilePhoto: boolean;
}) {
  const [imgFailed, setImgFailed] = useState(false);

  if (hasProfilePhoto && !imgFailed) {
    return (
      <div className="doctor-avatar">
        <img
          src={getPublicDoctorPhotoUrl(doctorId)}
          alt={`${fullName} profile photo`}
          className="doctor-avatar-img"
          loading="lazy"
          onError={() => setImgFailed(true)}
        />
      </div>
    );
  }

  return (
    <div className="doctor-avatar" aria-hidden="true">
      {getInitials(fullName)}
    </div>
  );
}

export function DoctorsSearchPage() {
  const [searchParams, setSearchParams] = useSearchParams();

  const [q, setQ] = useState(searchParams.get('q') ?? '');
  const [specialization, setSpecialization] = useState(searchParams.get('specialization') ?? '');
  const [city, setCity] = useState(searchParams.get('city') ?? '');
  const [area, setArea] = useState(searchParams.get('area') ?? '');
  const [pinCode, setPinCode] = useState(searchParams.get('pinCode') ?? '');
  const page = Math.max(1, Number(searchParams.get('page') ?? '1') || 1);

  const [specializations, setSpecializations] = useState<SpecializationDto[]>([]);
  const [doctors, setDoctors] = useState<PublicDoctorListItemDto[]>([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 10, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    fetchSpecializationsRequest()
      .then(setSpecializations)
      .catch(() => {});
  }, []);

  const runSearch = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await searchPublicDoctorsRequest({
        q: searchParams.get('q') || undefined,
        specialization: searchParams.get('specialization') || undefined,
        city: searchParams.get('city') || undefined,
        area: searchParams.get('area') || undefined,
        pinCode: searchParams.get('pinCode') || undefined,
        page,
        limit: 10,
      });
      setDoctors(result.doctors);
      setPagination(result.pagination);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load doctors.');
    } finally {
      setLoading(false);
    }
  }, [searchParams, page]);

  useEffect(() => {
    void runSearch();
  }, [runSearch]);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedPin = pinCode.trim();
    if (trimmedPin && !/^\d{6}$/.test(trimmedPin)) {
      setError('PIN Code must be a 6-digit number.');
      return;
    }

    const next = new URLSearchParams();
    if (q.trim()) next.set('q', q.trim());
    if (specialization) next.set('specialization', specialization);
    if (city.trim()) next.set('city', city.trim());
    if (area.trim()) next.set('area', area.trim());
    if (trimmedPin) next.set('pinCode', trimmedPin);
    next.set('page', '1');
    setSearchParams(next);
  }

  function goToPage(targetPage: number) {
    const next = new URLSearchParams(searchParams);
    next.set('page', String(targetPage));
    setSearchParams(next);
  }

  const activeSpecObj = specializations.find((s) => s.slug === specialization || s.id === specialization);
  const headingTitle = activeSpecObj ? activeSpecObj.name : 'Find Approved Doctors';

  return (
    <div className="page">
      <Header />

      <main>
        <section className="directory-banner">
          <div className="container">
            <nav className="breadcrumb-nav" aria-label="Breadcrumb">
              <Link to="/">Home</Link>
              <span aria-hidden="true">&gt;</span>
              <span>{headingTitle}</span>
            </nav>

            <div className="directory-banner-header">
              <div className="directory-icon-circle" aria-hidden="true">
                <svg width="28" height="28" viewBox="0 0 24 24" fill="none">
                  <path
                    d="M12 20C12 20 4.5 15.2 4.5 9.5C4.5 7.1 6.3 5.2 8.7 5.2C10.2 5.2 11.4 6 12 7.1C12.6 6 13.8 5.2 15.3 5.2C17.7 5.2 19.5 7.1 19.5 9.5C19.5 15.2 12 20 12 20Z"
                    stroke="currentColor"
                    strokeWidth="1.9"
                  />
                </svg>
              </div>
              <div>
                <h1>{headingTitle}</h1>
                <p>
                  Only active, administrator-verified doctors appear in public search results.
                </p>
              </div>
            </div>

            <form className="search-panel search-panel--directory" onSubmit={handleSubmit} noValidate>
              <div className="search-grid search-grid--filters">
                <div className="field-group">
                  <label htmlFor="filter-q">Doctor Name</label>
                  <input
                    id="filter-q"
                    type="text"
                    placeholder="Doctor name"
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                  />
                </div>

                <div className="field-group">
                  <label htmlFor="filter-spec">Speciality</label>
                  <select
                    id="filter-spec"
                    value={specialization}
                    onChange={(e) => setSpecialization(e.target.value)}
                  >
                    <option value="">All Specialities</option>
                    {specializations.map((s) => (
                      <option key={s.id} value={s.slug}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="field-group">
                  <label htmlFor="filter-city">City</label>
                  <input
                    id="filter-city"
                    type="text"
                    placeholder="City"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                  />
                </div>

                <div className="field-group">
                  <label htmlFor="filter-area">Area</label>
                  <input
                    id="filter-area"
                    type="text"
                    placeholder="Locality"
                    value={area}
                    onChange={(e) => setArea(e.target.value)}
                  />
                </div>

                <div className="field-group">
                  <label htmlFor="filter-pin">PIN Code</label>
                  <input
                    id="filter-pin"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    placeholder="6-digit PIN"
                    value={pinCode}
                    onChange={(e) => setPinCode(sanitizeDigits(e.target.value, 6))}
                  />
                </div>

                <div className="search-submit-wrap">
                  <button type="submit" className="btn btn-primary btn-pill btn-block">
                    Search
                  </button>
                </div>
              </div>
            </form>
          </div>
        </section>

        <section className="directory-body">
          <div className="container directory-layout">
            <div className="directory-results">
              {error && (
                <div className="form-feedback form-feedback--error" role="alert">
                  {error}
                </div>
              )}

              {loading ? (
                <div className="dashboard-card">
                  <p>Searching verified doctors...</p>
                </div>
              ) : doctors.length === 0 ? (
                <div className="empty-state-card">
                  <div className="empty-state-badge">No Matching Doctors</div>
                  <h3>No Approved Doctors Found</h3>
                  <p>
                    No active, admin-approved doctors match your current filters. Try clearing one
                    or more filters, or check back as verified doctors are onboarded.
                  </p>
                </div>
              ) : (
                <>
                  <p className="results-summary">
                    Showing {doctors.length} of {pagination.total} verified doctor(s)
                  </p>

                  <div className="doctor-listing-stack">
                    {doctors.map((doc) => (
                      <article key={doc.id} className="doctor-listing-card">
                        <div className="doctor-listing-main">
                          <DoctorAvatar
                            doctorId={doc.id}
                            fullName={doc.fullName}
                            hasProfilePhoto={doc.hasProfilePhoto}
                          />

                          <div className="doctor-listing-info">
                            <div className="doctor-name-row">
                              <h2>{doc.fullName}</h2>
                              <VerifiedBadge isVerified={doc.isVerified} />
                            </div>
                            <p className="doctor-qual">{doc.qualification}</p>
                            <p className="doc-sub">
                              {doc.area}, {doc.city} - {doc.pinCode} · {doc.experienceYears} yrs
                              experience
                            </p>
                            <div className="doctor-rating-row">
                              <RatingSummaryBadge
                                averageRating={doc.ratingSummary.averageRating}
                                reviewCount={doc.ratingSummary.reviewCount}
                              />
                            </div>
                            <div className="spec-tag-row">
                              {doc.specializations.map((s) => (
                                <span key={s.specialization.id} className="spec-tag">
                                  {s.specialization.name}
                                </span>
                              ))}
                            </div>
                          </div>
                        </div>

                        <div className="doctor-listing-actions">
                          <div className="doctor-fee-box">
                            <span className="doctor-fee-label">Consultation Fee</span>
                            <strong>
                              {doc.consultationFee !== null
                                ? `INR ${doc.consultationFee}`
                                : 'Consult clinic'}
                            </strong>
                          </div>
                          <Link
                            to={`/doctors/${doc.id}`}
                            className="btn btn-primary btn-pill btn-sm"
                          >
                            Book Appointment
                          </Link>
                        </div>
                      </article>
                    ))}
                  </div>

                  {pagination.totalPages > 1 && (
                    <div className="pagination-bar">
                      <button
                        type="button"
                        className="btn btn-outline btn-pill btn-sm"
                        disabled={pagination.page <= 1}
                        onClick={() => goToPage(pagination.page - 1)}
                      >
                        Previous
                      </button>
                      <span>
                        Page {pagination.page} of {pagination.totalPages}
                      </span>
                      <button
                        type="button"
                        className="btn btn-outline btn-pill btn-sm"
                        disabled={pagination.page >= pagination.totalPages}
                        onClick={() => goToPage(pagination.page + 1)}
                      >
                        Next
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>

            <aside className="directory-sidebar">
              <div className="sidebar-card">
                <h3>About Verified Discovery</h3>
                <p>
                  ilajsathi.com connects patients with doctors whose medical registration
                  documents have been reviewed by a platform administrator.
                </p>
                <ul className="sidebar-checklist">
                  <li>Admin-Verified Credentials</li>
                  <li>Transparent Consultation Fees</li>
                  <li>Asia/Kolkata Slot Scheduling</li>
                </ul>
              </div>

              {(() => {
                const discoveryImage = getHealthcareImageByCategory('womens-care');
                if (!discoveryImage) return null;
                return (
                  <figure className="sidebar-photo-card">
                    <HealthcareImage
                      src={discoveryImage.src}
                      alt={discoveryImage.alt}
                      className="sidebar-photo-frame"
                      width={360}
                      height={202}
                    />
                    <figcaption className="sidebar-photo-caption">
                      Illustrative consultation photograph. Only admin-approved doctor profiles
                      appear in directory results.
                    </figcaption>
                  </figure>
                );
              })()}
            </aside>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
