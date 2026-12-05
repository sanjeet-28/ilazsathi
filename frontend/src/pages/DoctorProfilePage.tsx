import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { DoctorProfileCard } from '../components/DoctorProfileCard';
import { Header } from '../components/Header';
import { VerifiedBadge } from '../components/VerifiedBadge';
import { useAuth } from '../context/AuthContext';
import { ApiClientError } from '../services/apiClient';
import {
  createAppointmentRequest,
  type AppointmentDto,
} from '../services/appointmentService';
import {
  fetchPublicDoctorReviewsRequest,
  getPublicClinicPhotoUrl,
  getPublicDoctorByIdRequest,
  getPublicDoctorSlotsRequest,
  type DoctorSlotDto,
  type PublicDoctorDetailDto,
  type PublicDoctorReviewsResponseDto,
} from '../services/doctorService';
import { getTodayIstDateInput, WEEKDAY_NAMES } from '../utils/dateTime';

export function DoctorProfilePage() {
  const { id } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();

  const [doctor, setDoctor] = useState<PublicDoctorDetailDto | null>(null);
  const [loadingDoctor, setLoadingDoctor] = useState(true);
  const [doctorError, setDoctorError] = useState('');

  const [selectedDate, setSelectedDate] = useState(getTodayIstDateInput());
  const [slots, setSlots] = useState<DoctorSlotDto[]>([]);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [selectedSlotStart, setSelectedSlotStart] = useState('');
  const [patientNote, setPatientNote] = useState('');

  const [booking, setBooking] = useState(false);
  const [bookingMessage, setBookingMessage] = useState('');
  const [bookedAppointment, setBookedAppointment] = useState<AppointmentDto | null>(null);
  const [bookingError, setBookingError] = useState('');

  const [reviewsData, setReviewsData] = useState<PublicDoctorReviewsResponseDto | null>(null);
  const [reviewsPage, setReviewsPage] = useState(1);
  const [loadingReviews, setLoadingReviews] = useState(false);

  useEffect(() => {
    if (!id) return;
    let active = true;
    setLoadingDoctor(true);
    getPublicDoctorByIdRequest(id)
      .then((doc) => {
        if (active) setDoctor(doc);
      })
      .catch((err) => {
        if (active) {
          setDoctorError(
            err instanceof ApiClientError ? err.message : 'Doctor profile is unavailable.',
          );
        }
      })
      .finally(() => {
        if (active) setLoadingDoctor(false);
      });
    return () => {
      active = false;
    };
  }, [id]);

  useEffect(() => {
    if (!id || !doctor) return;
    let active = true;
    setLoadingSlots(true);
    setSelectedSlotStart('');
    getPublicDoctorSlotsRequest(id, selectedDate)
      .then((res) => {
        if (active) setSlots(res.slots);
      })
      .catch(() => {
        if (active) setSlots([]);
      })
      .finally(() => {
        if (active) setLoadingSlots(false);
      });
    return () => {
      active = false;
    };
  }, [id, doctor, selectedDate]);

  useEffect(() => {
    if (!id) return;
    let active = true;
    setLoadingReviews(true);
    fetchPublicDoctorReviewsRequest(id, reviewsPage, 10)
      .then((res) => {
        if (active) setReviewsData(res);
      })
      .catch(() => {
        if (active) setReviewsData(null);
      })
      .finally(() => {
        if (active) setLoadingReviews(false);
      });
    return () => {
      active = false;
    };
  }, [id, reviewsPage]);

  async function handleBook(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!id || !selectedSlotStart) return;
    setBookingError('');
    setBookingMessage('');
    setBookedAppointment(null);

    if (!user) {
      navigate('/login', { state: { from: `/doctors/${id}` } });
      return;
    }

    setBooking(true);
    try {
      const created = await createAppointmentRequest({
        doctorId: id,
        scheduledStart: selectedSlotStart,
        ...(patientNote.trim() ? { patientNote: patientNote.trim() } : {}),
      });
      setBookedAppointment(created);
      setBookingMessage(
        'Appointment request submitted (PENDING doctor confirmation). View it in your Patient Dashboard.',
      );
      setSelectedSlotStart('');
      setPatientNote('');
      const refreshed = await getPublicDoctorSlotsRequest(id, selectedDate);
      setSlots(refreshed.slots);
    } catch (err) {
      setBookingError(err instanceof ApiClientError ? err.message : 'Unable to book slot.');
    } finally {
      setBooking(false);
    }
  }

  return (
    <div className="page">
      <Header />

      <main className="dashboard-main">
        <div className="container">
          <div className="breadcrumb-row">
            <Link to="/doctors">&larr; Back to Doctor Search</Link>
          </div>

          {loadingDoctor ? (
            <div className="dashboard-card">
              <p>Loading doctor profile...</p>
            </div>
          ) : doctorError || !doctor ? (
            <div className="form-feedback form-feedback--error" role="alert">
              {doctorError || 'Doctor profile not found.'}
            </div>
          ) : (
            <div className="dashboard-grid">
              <div className="doctor-profile-left-col">
                <DoctorProfileCard
                  doctor={doctor}
                  headingLevel="h1"
                  onBookAppointment={() => {
                    const el = document.getElementById('slot-date');
                    el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                    el?.focus();
                  }}
                />

                <section className="dashboard-card">
                  <h2>About &amp; Schedule</h2>
                  <p>{doctor.bio || 'No biography provided.'}</p>

                  <dl className="profile-dl">
                    <div>
                      <dt>Consultation Fee &amp; Duration</dt>
                      <dd>
                        {doctor.consultationFee !== null
                          ? `INR ${doctor.consultationFee}`
                          : 'Consult clinic'}{' '}
                        · {doctor.consultationDurationMin} mins
                      </dd>
                    </div>
                  </dl>

                  {doctor.clinicPhotos && doctor.clinicPhotos.length > 0 && (
                    <div className="doc-list-wrap">
                      <h3>Clinic &amp; Hospital Photos</h3>
                      <div className="clinic-gallery-grid">
                        {doctor.clinicPhotos.map((cp, idx) => (
                          <img
                            key={cp.id}
                            src={getPublicClinicPhotoUrl(doctor.id, cp.id)}
                            alt={`${doctor.fullName} clinic view ${idx + 1}`}
                            className="clinic-gallery-img"
                            loading="lazy"
                          />
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="doc-list-wrap">
                    <h3>Weekly Schedule (Asia/Kolkata)</h3>
                    {doctor.availabilities.length === 0 ? (
                      <p className="field-hint">No weekly availability windows configured yet.</p>
                    ) : (
                      <ul className="doc-list">
                        {doctor.availabilities.map((w) => (
                          <li key={w.id} className="doc-item">
                            <strong>{WEEKDAY_NAMES[w.dayOfWeek]}</strong>
                            <span>
                              {w.startTime} – {w.endTime} IST ({w.slotDurationMin}m slots)
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <div className="doc-list-wrap">
                    <h3>Patient Reviews &amp; Feedback</h3>
                    {loadingReviews ? (
                      <p className="field-hint">Loading reviews...</p>
                    ) : !reviewsData || reviewsData.items.length === 0 ? (
                      <p className="field-hint">No patient reviews yet.</p>
                    ) : (
                      <>
                        <p className="doc-sub" style={{ marginBottom: '10px' }}>
                          <strong>
                            &#9733; {reviewsData.summary.averageRating?.toFixed(1) ?? '—'}
                          </strong>{' '}
                          ({reviewsData.summary.reviewCount}{' '}
                          {reviewsData.summary.reviewCount === 1 ? 'review' : 'reviews'})
                        </p>
                        <ul className="review-list">
                          {reviewsData.items.map((rev) => (
                            <li key={rev.id} className="review-item">
                              <div className="review-meta">
                                <strong>
                                  {rev.patientName} · &#9733; {rev.rating}/5
                                </strong>
                                <span>
                                  {new Intl.DateTimeFormat('en-IN', {
                                    timeZone: 'Asia/Kolkata',
                                    dateStyle: 'medium',
                                  }).format(new Date(rev.createdAt))}
                                </span>
                              </div>
                              <p>
                                {rev.feedback || (
                                  <span className="field-hint">No written feedback provided.</span>
                                )}
                              </p>
                            </li>
                          ))}
                        </ul>
                        {reviewsData.pagination.totalPages > 1 && (
                          <div className="pagination-bar">
                            <button
                              type="button"
                              className="btn btn-outline btn-sm"
                              disabled={reviewsPage <= 1}
                              onClick={() => setReviewsPage((p) => Math.max(1, p - 1))}
                            >
                              Previous
                            </button>
                            <span>
                              Page {reviewsData.pagination.page} of{' '}
                              {reviewsData.pagination.totalPages}
                            </span>
                            <button
                              type="button"
                              className="btn btn-outline btn-sm"
                              disabled={reviewsPage >= reviewsData.pagination.totalPages}
                              onClick={() => setReviewsPage((p) => p + 1)}
                            >
                              Next
                            </button>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </section>
              </div>

              <section className="dashboard-card">
                <div className="doctor-name-row">
                  <h2>Book an Appointment</h2>
                  <VerifiedBadge isVerified={doctor.isVerified} />
                </div>
                <p className="field-hint">
                  All slot times are shown in <strong>Asia/Kolkata (IST)</strong>. New requests
                  start as <strong>PENDING</strong> until confirmed by the doctor.
                </p>

                <form className="auth-form" onSubmit={handleBook}>
                  <div className="field-group">
                    <label htmlFor="slot-date">Select Date</label>
                    <input
                      id="slot-date"
                      type="date"
                      min={getTodayIstDateInput()}
                      value={selectedDate}
                      onChange={(e) => setSelectedDate(e.target.value)}
                    />
                  </div>

                  <div className="field-group">
                    <span className="field-label">Available Time Slots</span>
                    {loadingSlots ? (
                      <p className="field-hint">Loading slots...</p>
                    ) : slots.length === 0 ? (
                      <p className="field-hint">No slots available on this date.</p>
                    ) : (
                      <div className="slot-grid">
                        {slots.map((slot) => {
                          const selected = selectedSlotStart === slot.scheduledStart;
                          return (
                            <button
                              key={slot.scheduledStart}
                              type="button"
                              disabled={!slot.isAvailable}
                              className={`slot-btn ${selected ? 'slot-btn--selected' : ''}`}
                              onClick={() => setSelectedSlotStart(slot.scheduledStart)}
                            >
                              {slot.labelIst}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div className="field-group">
                    <label htmlFor="patient-note">Visit Reason / Note (Optional)</label>
                    <textarea
                      id="patient-note"
                      rows={2}
                      maxLength={500}
                      placeholder="Brief reason for consultation"
                      value={patientNote}
                      onChange={(e) => setPatientNote(e.target.value)}
                    />
                  </div>

                  {bookingMessage && (
                    <div className="form-feedback form-feedback--info" role="status">
                      <div>
                        {bookingMessage}{' '}
                        <Link to="/patient/dashboard">Go to Patient Dashboard</Link>
                      </div>
                      {bookedAppointment?.doctor.clinicContactPhone && (
                        <div className="doc-sub" style={{ marginTop: '6px' }}>
                          <strong>Doctor Contact Phone:</strong>{' '}
                          <a
                            href={`tel:${bookedAppointment.doctor.clinicContactPhone.replace(/\s+/g, '')}`}
                          >
                            {bookedAppointment.doctor.clinicContactPhone}
                          </a>
                        </div>
                      )}
                    </div>
                  )}
                  {bookingError && (
                    <div className="form-feedback form-feedback--error" role="alert">
                      {bookingError}
                    </div>
                  )}

                  {!user ? (
                    <Link
                      to="/login"
                      state={{ from: `/doctors/${doctor.id}` }}
                      className="btn btn-primary btn-block"
                    >
                      Sign In as Patient to Book
                    </Link>
                  ) : user.role !== 'PATIENT' ? (
                    <p className="field-hint">
                      Only patient accounts can request appointments.
                    </p>
                  ) : !user.emailVerifiedAt ? (
                    <div className="form-feedback form-feedback--error" role="alert">
                      Please verify your email address before booking an appointment.{' '}
                      <Link to="/verify-email">Verify Email</Link>
                    </div>
                  ) : (
                    <button
                      type="submit"
                      className="btn btn-primary btn-block"
                      disabled={!selectedSlotStart || booking}
                    >
                      {booking ? 'Submitting Request...' : 'Request Appointment'}
                    </button>
                  )}
                </form>
              </section>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
