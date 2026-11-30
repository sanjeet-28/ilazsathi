import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Footer } from '../components/Footer';
import { Header } from '../components/Header';
import { ApiClientError } from '../services/apiClient';
import { fetchSpecializationsRequest } from '../services/authService';
import {
  searchPublicDoctorsRequest,
  type PublicDoctorListItemDto,
} from '../services/doctorService';
import type { SpecializationDto } from '../types/auth';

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
      .catch(() => {
        // Non-fatal if specialization dropdown fails
      });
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

  return (
    <div className="page">
      <Header />

      <main className="dashboard-main">
        <div className="container">
          <div className="dashboard-header">
            <div>
              <p className="section-eyebrow">Verified Directory</p>
              <h1>Find Approved Doctors</h1>
              <p className="field-hint">
                Only active, administrator-verified doctors appear in public search results.
              </p>
            </div>
          </div>

          <div className="search-panel search-panel--spaced">
            <form className="search-form" onSubmit={handleSubmit} noValidate>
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
                  <label htmlFor="filter-spec">Specialization</label>
                  <select
                    id="filter-spec"
                    value={specialization}
                    onChange={(e) => setSpecialization(e.target.value)}
                  >
                    <option value="">All Specializations</option>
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
                    maxLength={6}
                    placeholder="6-digit PIN"
                    value={pinCode}
                    onChange={(e) => setPinCode(e.target.value)}
                  />
                </div>

                <div className="search-submit-wrap">
                  <button type="submit" className="btn btn-primary btn-block">
                    Filter
                  </button>
                </div>
              </div>
            </form>
          </div>

          {error && (
            <div className="form-feedback form-feedback--error" role="alert">
              {error}
            </div>
          )}

          {loading ? (
            <div className="dashboard-card">
              <p>Searching approved doctors...</p>
            </div>
          ) : doctors.length === 0 ? (
            <div className="empty-state-card">
              <div className="empty-state-badge">No Matching Doctors</div>
              <h3>No Approved Doctors Found</h3>
              <p>
                No active, admin-approved doctors match your current filters. Try clearing one or
                more filters, or check back as verified doctors are onboarded.
              </p>
            </div>
          ) : (
            <>
              <p className="results-summary">
                Showing {doctors.length} of {pagination.total} verified doctor(s)
              </p>

              <div className="doctor-results-grid">
                {doctors.map((doc) => (
                  <article key={doc.id} className="doctor-result-card">
                    <div className="card-top-row">
                      <h2>{doc.fullName}</h2>
                      <span className="status-pill status-pill--approved">Verified</span>
                    </div>
                    <p className="doctor-qual">{doc.qualification}</p>
                    <p className="doc-sub">
                      {doc.specializations.map((s) => s.specialization.name).join(', ')} ·{' '}
                      {doc.experienceYears} yrs experience
                    </p>
                    <p className="doc-sub">
                      {doc.area}, {doc.city} - {doc.pinCode}
                    </p>
                    <div className="doctor-card-footer">
                      <span className="doctor-fee">
                        {doc.consultationFee !== null
                          ? `Fee: INR ${doc.consultationFee}`
                          : 'Fee: Consult clinic'}
                      </span>
                      <Link to={`/doctors/${doc.id}`} className="btn btn-primary btn-sm">
                        View Profile &amp; Book
                      </Link>
                    </div>
                  </article>
                ))}
              </div>

              {pagination.totalPages > 1 && (
                <div className="pagination-bar">
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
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
                    className="btn btn-outline btn-sm"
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
      </main>

      <Footer />
    </div>
  );
}
