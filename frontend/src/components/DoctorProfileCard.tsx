import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useAuth } from '../context/AuthContext';
import { ApiClientError } from '../services/apiClient';
import { getPublicDoctorPhotoUrl } from '../services/doctorService';
import { startConversationRequest } from '../services/messagesService';
import { RatingSummaryBadge } from './StarRatingInput';
import { VerifiedBadge } from './VerifiedBadge';

export interface DoctorCardData {
  id: string;
  fullName: string;
  qualification: string;
  experienceYears: number;
  consultationFee?: string | number | null;
  city: string;
  area: string;
  pinCode: string;
  isVerified: boolean;
  hasProfilePhoto: boolean;
  distanceKm?: number;
  ratingSummary: {
    averageRating: number | null;
    reviewCount: number;
  };
  specializations: Array<{
    specialization: { id: string; name: string; slug: string };
  }>;
}

export interface DoctorProfileCardProps {
  doctor: DoctorCardData;
  headingLevel?: 'h1' | 'h2';
  onBookAppointment?: () => void;
}

function getInitials(name: string): string {
  const cleaned = name
    .replace(/\([^)]*\)/g, ' ')
    .replace(/^dr\.?\s+/i, '')
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .trim();
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'DR';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0]}${parts[parts.length - 1]![0]}`.toUpperCase();
}

export function DoctorProfileCard({
  doctor,
  headingLevel = 'h2',
  onBookAppointment,
}: DoctorProfileCardProps) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [imgFailed, setImgFailed] = useState(false);
  const [startingChat, setStartingChat] = useState(false);
  const [chatError, setChatError] = useState('');

  const showPhoto = doctor.hasProfilePhoto && !imgFailed;
  const HeadingTag = headingLevel;

  async function handleChatClick() {
    setChatError('');
    if (!user) {
      navigate(`/login?next=${encodeURIComponent(`/doctors/${doctor.id}`)}`);
      return;
    }
    if (user.role !== 'PATIENT') {
      setChatError('Only patient accounts can initiate a chat from doctor cards.');
      return;
    }

    setStartingChat(true);
    try {
      const conversation = await startConversationRequest({ doctorId: doctor.id });
      navigate(`/messages/${conversation.id}`);
    } catch (err) {
      setChatError(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to open chat right now. Please try again.',
      );
    } finally {
      setStartingChat(false);
    }
  }

  function handleUpperCardClick(event: React.MouseEvent<HTMLDivElement>) {
    const target = event.target as HTMLElement;
    if (target.closest('a, button')) return;
    navigate(`/doctors/${doctor.id}`);
  }

  return (
    <article className="doctor-showcase-card">
      <div
        className="doctor-showcase-top doctor-showcase-top--clickable"
        onClick={handleUpperCardClick}
      >
        <Link
          to={`/doctors/${doctor.id}`}
          className="doctor-showcase-photo-wrap"
          aria-label={`View ${doctor.fullName} profile`}
        >
          {showPhoto ? (
            <img
              src={getPublicDoctorPhotoUrl(doctor.id)}
              alt={`${doctor.fullName} profile photo`}
              className="doctor-showcase-photo"
              onError={() => setImgFailed(true)}
            />
          ) : (
            <div
              className="doctor-showcase-placeholder"
              role="img"
              aria-label={`${doctor.fullName} placeholder avatar`}
            >
              <span className="doctor-showcase-initials">{getInitials(doctor.fullName)}</span>
            </div>
          )}
        </Link>

        <div className="doctor-showcase-details">
          <div className="doctor-showcase-name-row">
            <HeadingTag className="doctor-showcase-name">
              <Link to={`/doctors/${doctor.id}`} className="doctor-showcase-link">
                {doctor.fullName}
              </Link>
            </HeadingTag>
            <VerifiedBadge isVerified={doctor.isVerified} />
          </div>

          <p className="doctor-showcase-qual">{doctor.qualification}</p>

          <div className="doctor-showcase-meta-row">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <rect x="3" y="7" width="18" height="13" rx="2" stroke="currentColor" strokeWidth="1.8" />
              <path
                d="M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"
                stroke="currentColor"
                strokeWidth="1.8"
              />
            </svg>
            <span>
              <strong>Experience:</strong> {doctor.experienceYears}{' '}
              {doctor.experienceYears === 1 ? 'Year' : 'Years'}
            </span>
          </div>

          <div className="doctor-showcase-specs-block">
            <div className="doctor-showcase-specs-label">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path
                  d="M6 3v5a4 4 0 0 0 8 0V3M10 12v4a4 4 0 0 0 8 0v-3"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                />
                <circle cx="18" cy="11" r="2" stroke="currentColor" strokeWidth="1.8" />
              </svg>
              <span>Specialisations:</span>
            </div>
            <div className="doctor-showcase-chips">
              {doctor.specializations.map((s) => (
                <span key={s.specialization.id} className="doctor-spec-chip">
                  {s.specialization.name}
                </span>
              ))}
            </div>
          </div>

          <div className="doctor-showcase-rating-bar">
            <RatingSummaryBadge
              averageRating={doctor.ratingSummary.averageRating}
              reviewCount={doctor.ratingSummary.reviewCount}
            />
            <span className="doctor-showcase-fee">
              {doctor.consultationFee !== null && doctor.consultationFee !== undefined
                ? `Fee: ₹${doctor.consultationFee}`
                : 'Fee: Consult clinic'}
            </span>
          </div>
        </div>
      </div>

      <div className="doctor-showcase-location-bar">
        <span className="doctor-showcase-loc-item">
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path
              d="M4 21V7l8-4 8 4v14M9 21v-5h6v5M9 10h1M14 10h1M9 13h1M14 13h1"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <span>
            {doctor.area}, {doctor.city} - {doctor.pinCode}
          </span>
        </span>

        {doctor.distanceKm !== undefined && (
          <span className="doctor-showcase-loc-item doctor-showcase-distance">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path
                d="M12 21s-6-5.33-6-10a6 6 0 1 1 12 0c0 4.67-6 10-6 10Z"
                stroke="currentColor"
                strokeWidth="1.8"
              />
              <circle cx="12" cy="11" r="2.2" fill="currentColor" />
            </svg>
            <span>{doctor.distanceKm.toFixed(1)} km away</span>
          </span>
        )}
      </div>

      <div className="doctor-showcase-actions">
        {onBookAppointment ? (
          <button
            type="button"
            className="btn btn-primary doctor-showcase-btn"
            onClick={onBookAppointment}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <rect x="3" y="5" width="18" height="16" rx="2.5" stroke="currentColor" strokeWidth="1.9" />
              <path d="M8 3v4M16 3v4M3 10h18" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
            </svg>
            <span>Book Appointment</span>
          </button>
        ) : (
          <Link to={`/doctors/${doctor.id}`} className="btn btn-primary doctor-showcase-btn">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <rect x="3" y="5" width="18" height="16" rx="2.5" stroke="currentColor" strokeWidth="1.9" />
              <path d="M8 3v4M16 3v4M3 10h18" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
            </svg>
            <span>Book Appointment</span>
          </Link>
        )}

        <button
          type="button"
          className="btn btn-outline doctor-showcase-btn doctor-showcase-btn--chat"
          disabled={startingChat}
          onClick={() => void handleChatClick()}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path
              d="M4 12a8 8 0 1 1 3.2 6.4L4 20l1.1-3.3A7.96 7.96 0 0 1 4 12Z"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinejoin="round"
            />
            <circle cx="9.5" cy="12" r="1" fill="currentColor" />
            <circle cx="12" cy="12" r="1" fill="currentColor" />
            <circle cx="14.5" cy="12" r="1" fill="currentColor" />
          </svg>
          <span>{startingChat ? 'Opening Chat...' : 'Chat with Doctor'}</span>
        </button>
      </div>

      {chatError && (
        <p className="field-error" role="alert">
          {chatError}
        </p>
      )}
    </article>
  );
}
