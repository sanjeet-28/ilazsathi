import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';
import { Footer } from '../components/Footer';
import { Header } from '../components/Header';
import { HealthcareImage } from '../components/HealthcareImage';
import { LocationAutocompleteInput } from '../components/LocationAutocompleteInput';
import { RatingSummaryBadge } from '../components/StarRatingInput';
import { TempLocationDiagnostic } from '../components/TempLocationDiagnostic';
import { VerifiedBadge } from '../components/VerifiedBadge';
import { getHealthcareImageByCategory } from '../lib/healthcareImages';
import { ApiClientError } from '../services/apiClient';
import { fetchSpecializationsRequest } from '../services/authService';
import {
  getPublicDoctorPhotoUrl,
  searchPublicDoctorsRequest,
  type PublicDoctorListItemDto,
} from '../services/doctorService';
import {
  LocationDetectionError,
  OSM_ATTRIBUTION,
  SEARCH_RADII_KM,
  detectApproximateIpLocation,
  detectLocationWithOptionalAddress,
  type ApproximateIpLocationResult,
  type NormalizedLocation,
  type SearchRadiusKm,
} from '../services/locationService';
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
  const routeLocation = useLocation();
  const initialNavState = (routeLocation.state ?? null) as {
    nearbyLocation?: NormalizedLocation;
    radiusKm?: SearchRadiusKm;
    locationSource?: 'gps' | 'autocomplete' | 'ip';
  } | null;

  const [q, setQ] = useState(searchParams.get('q') ?? '');
  const [specialization, setSpecialization] = useState(searchParams.get('specialization') ?? '');
  const [city, setCity] = useState(searchParams.get('city') ?? '');
  const [area, setArea] = useState(searchParams.get('area') ?? '');
  const [pinCode, setPinCode] = useState(searchParams.get('pinCode') ?? '');
  const [locationQuery, setLocationQuery] = useState(
    initialNavState?.nearbyLocation?.address ?? '',
  );
  const [selectedLocation, setSelectedLocation] = useState<NormalizedLocation | null>(
    initialNavState?.nearbyLocation ?? null,
  );
  const [radiusKm, setRadiusKm] = useState<SearchRadiusKm>(
    initialNavState?.radiusKm ?? 10,
  );
  const [detectingLocation, setDetectingLocation] = useState(false);
  const [detectingIp, setDetectingIp] = useState(false);
  const [locationError, setLocationError] = useState('');
  const [locationNotice, setLocationNotice] = useState('');
  const [canRetryHighAccuracy, setCanRetryHighAccuracy] = useState(false);
  const [showIpFallbackOption, setShowIpFallbackOption] = useState(false);
  const [pendingIpLocation, setPendingIpLocation] = useState<ApproximateIpLocationResult | null>(
    null,
  );
  const [locationSource, setLocationSource] = useState<'gps' | 'autocomplete' | 'ip' | null>(
    initialNavState?.locationSource ?? null,
  );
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
        city: selectedLocation ? undefined : searchParams.get('city') || undefined,
        area: selectedLocation ? undefined : searchParams.get('area') || undefined,
        pinCode: selectedLocation ? undefined : searchParams.get('pinCode') || undefined,
        latitude: selectedLocation?.coordinates.latitude,
        longitude: selectedLocation?.coordinates.longitude,
        radiusKm: selectedLocation ? radiusKm : undefined,
        page,
        limit: 10,
      });
      setDoctors(result.doctors);
      setPagination(result.pagination);
    } catch (err) {
      if (selectedLocation) {
        setError(
          err instanceof ApiClientError
            ? `Nearby search unavailable: ${err.message}`
            : 'Nearby doctor search is temporarily unavailable. You can still search by city, area, or PIN code.',
        );
      } else {
        setError(err instanceof ApiClientError ? err.message : 'Unable to load doctors.');
      }
    } finally {
      setLoading(false);
    }
  }, [searchParams, page, selectedLocation, radiusKm]);

  useEffect(() => {
    void runSearch();
  }, [runSearch]);

  async function handleUseCurrentLocation(highAccuracy = false) {
    setDetectingLocation(true);
    setLocationError('');
    setLocationNotice('');
    setCanRetryHighAccuracy(false);
    setPendingIpLocation(null);
    try {
      const result = await detectLocationWithOptionalAddress({ highAccuracy });
      setSelectedLocation(result.location);
      setLocationSource('gps');
      setShowIpFallbackOption(false);
      setLocationQuery(result.addressLookupFailed ? '' : result.location.address);
      if (result.notice) {
        setLocationNotice(result.notice);
      }
      const next = new URLSearchParams();
      if (q.trim()) next.set('q', q.trim());
      if (specialization) next.set('specialization', specialization);
      next.set('page', '1');
      setSearchParams(next);
    } catch (err) {
      if (err instanceof LocationDetectionError && err.code === 'TIMEOUT' && !highAccuracy) {
        setCanRetryHighAccuracy(true);
      }
      setShowIpFallbackOption(true);
      setLocationError(
        err instanceof Error
          ? err.message
          : 'Device location is currently unavailable. Please enter your city or PIN code manually.',
      );
    } finally {
      setDetectingLocation(false);
    }
  }

  async function handleUseApproximateIpLocation() {
    setDetectingIp(true);
    setLocationError('');
    setLocationNotice('');
    try {
      const result = await detectApproximateIpLocation();
      setPendingIpLocation(result);
    } catch (err) {
      setLocationError(
        err instanceof Error
          ? err.message
          : 'Approximate internet location lookup failed. Please enter your city or PIN code manually.',
      );
    } finally {
      setDetectingIp(false);
    }
  }

  function handleConfirmIpLocation() {
    if (!pendingIpLocation) return;
    setSelectedLocation(pendingIpLocation.location);
    setLocationSource('ip');
    setLocationQuery(pendingIpLocation.location.city);
    setLocationNotice(pendingIpLocation.disclosure);
    setPendingIpLocation(null);
    setShowIpFallbackOption(false);
    const next = new URLSearchParams();
    if (q.trim()) next.set('q', q.trim());
    if (specialization) next.set('specialization', specialization);
    next.set('page', '1');
    setSearchParams(next);
  }

  function handleClearNearbyLocation() {
    setSelectedLocation(null);
    setLocationSource(null);
    setPendingIpLocation(null);
    setLocationQuery('');
    setLocationError('');
    setLocationNotice('');
    setCanRetryHighAccuracy(false);
    const next = new URLSearchParams(searchParams);
    next.set('page', '1');
    setSearchParams(next);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedPin = pinCode.trim();
    if (!selectedLocation && trimmedPin && !/^\d{6}$/.test(trimmedPin)) {
      setError('PIN Code must be a 6-digit number.');
      return;
    }

    const next = new URLSearchParams();
    if (q.trim()) next.set('q', q.trim());
    if (specialization) next.set('specialization', specialization);
    if (!selectedLocation) {
      if (city.trim()) next.set('city', city.trim());
      if (area.trim()) next.set('area', area.trim());
      if (trimmedPin) next.set('pinCode', trimmedPin);
    }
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
              <div className="directory-location-toolbar">
                <LocationAutocompleteInput
                  id="directory-location-suggest"
                  label="Nearby Location (India)"
                  placeholder="Search locality, city, or PIN (min 3 chars)"
                  value={locationQuery}
                  onChange={(val) => {
                    setLocationQuery(val);
                    if (selectedLocation) setSelectedLocation(null);
                  }}
                  onSelectLocation={(loc) => {
                    setSelectedLocation(loc);
                    setLocationSource('autocomplete');
                    setPendingIpLocation(null);
                    setLocationQuery(loc.address);
                    setLocationError('');
                  }}
                />

                <div className="field-group">
                  <label htmlFor="directory-radius">Radius</label>
                  <select
                    id="directory-radius"
                    value={radiusKm}
                    disabled={!selectedLocation}
                    onChange={(e) => setRadiusKm(Number(e.target.value) as SearchRadiusKm)}
                  >
                    {SEARCH_RADII_KM.map((km) => (
                      <option key={km} value={km}>
                        Within {km} km
                      </option>
                    ))}
                  </select>
                </div>

                <div className="directory-gps-wrap location-btn-row">
                  <button
                    type="button"
                    className="btn btn-outline btn-pill btn-sm location-gps-btn"
                    onClick={() => void handleUseCurrentLocation(false)}
                    disabled={detectingLocation}
                  >
                    {detectingLocation ? 'Detecting location...' : 'Use my current location'}
                  </button>
                  {canRetryHighAccuracy && !detectingLocation && (
                    <button
                      type="button"
                      className="btn btn-outline btn-pill btn-sm"
                      onClick={() => void handleUseCurrentLocation(true)}
                    >
                      Retry with higher accuracy
                    </button>
                  )}
                  {showIpFallbackOption && !detectingLocation && (
                    <button
                      type="button"
                      className="btn btn-outline btn-pill btn-sm"
                      onClick={() => void handleUseApproximateIpLocation()}
                      disabled={detectingIp}
                    >
                      {detectingIp
                        ? 'Checking internet location...'
                        : 'Use approximate location from internet connection'}
                    </button>
                  )}
                </div>
              </div>

              {pendingIpLocation && (
                <div className="ip-confirm-card" role="region" aria-label="Confirm approximate IP location">
                  <div className="ip-confirm-header">
                    <span className="status-pill">Approximate IP-based location</span>
                    <strong>Detected city: {pendingIpLocation.location.city}</strong>
                  </div>
                  <p className="ip-disclosure-text">{pendingIpLocation.disclosure}</p>
                  <div className="location-btn-row">
                    <button
                      type="button"
                      className="btn btn-primary btn-pill btn-sm"
                      onClick={handleConfirmIpLocation}
                    >
                      Confirm &amp; Use This Location
                    </button>
                    <button
                      type="button"
                      className="btn-link-clear"
                      onClick={() => setPendingIpLocation(null)}
                    >
                      Cancel / Enter manually
                    </button>
                  </div>
                </div>
              )}

              {selectedLocation && (
                <div className="selected-location-bar">
                  <span className="selected-location-text">
                    <strong>
                      {locationSource === 'ip'
                        ? 'Approximate IP-based location:'
                        : 'Searching near:'}
                    </strong>{' '}
                    {[
                      selectedLocation.area,
                      selectedLocation.city,
                      selectedLocation.pinCode,
                    ]
                      .filter(Boolean)
                      .join(', ') || 'Current detected location'}{' '}
                    (within {radiusKm} km)
                  </span>
                  <button
                    type="button"
                    className="btn-link-clear"
                    onClick={handleClearNearbyLocation}
                  >
                    Switch to manual city/PIN
                  </button>
                  <span className="osm-attribution-note">{OSM_ATTRIBUTION}</span>
                </div>
              )}

              {locationNotice && (
                <div className="form-feedback form-feedback--info" role="status">
                  {locationNotice}
                </div>
              )}

              {locationError && (
                <div className="form-feedback form-feedback--error" role="alert">
                  {locationError}
                </div>
              )}

              <TempLocationDiagnostic />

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
                              {doc.distanceKm !== undefined && (
                                <span className="distance-pill">
                                  {doc.distanceKm.toFixed(1)} km away
                                </span>
                              )}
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
