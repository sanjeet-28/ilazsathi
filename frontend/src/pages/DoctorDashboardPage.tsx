import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { AccountPhotoCard } from '../components/AccountPhotoCard';
import { ChangePasswordCard } from '../components/ChangePasswordCard';
import { ClinicPhotosManager } from '../components/ClinicPhotosManager';
import { EmailVerificationBanner } from '../components/EmailVerificationBanner';
import { Footer } from '../components/Footer';
import { Header } from '../components/Header';
import { OverviewMessagesCard } from '../components/OverviewMessagesCard';
import { PracticeLocationPicker } from '../components/PracticeLocationPicker';
import { RatingSummaryBadge } from '../components/StarRatingInput';
import { VerifiedBadge } from '../components/VerifiedBadge';
import { useAuth } from '../context/AuthContext';
import { ApiClientError } from '../services/apiClient';
import {
  cancelAppointmentRequest,
  decideAppointmentRequest,
  listMyAppointmentsRequest,
  type AppointmentDto,
} from '../services/appointmentService';
import { fetchSpecializationsRequest } from '../services/authService';
import {
  downloadMyDocumentRequest,
  fetchMyDoctorFeedbackRequest,
  getMyAvailabilityRequest,
  getMyDoctorProfileRequest,
  getPublicDoctorPhotoUrl,
  listMyDocumentsRequest,
  resubmitVerificationRequest,
  updateMyAvailabilityRequest,
  updateMyDoctorProfileRequest,
  uploadMyDocumentRequest,
  type AvailabilityWindowDto,
  type DetailedDoctorProfileDto,
  type DoctorDocumentDto,
  type DoctorDocumentType,
  type DoctorPrivateFeedbackResponseDto,
} from '../services/doctorService';
import {
  CHAT_PRIVACY_DISCLOSURE,
  listConversationsRequest,
  startConversationRequest,
  type ConversationSummaryDto,
} from '../services/messagesService';
import type { SpecializationDto } from '../types/auth';
import { formatIstDateTime, formatIstTimeRange, WEEKDAY_NAMES } from '../utils/dateTime';
import { sanitizeDigits } from '../utils/numericInput';
import {
  shouldClearCoordinatesOnAddressEdit,
  type PracticeAddressFields,
} from '../utils/practiceLocationHelpers';

type DoctorSection =
  | 'overview'
  | 'profile'
  | 'verification'
  | 'documents'
  | 'appointments'
  | 'availability'
  | 'messages'
  | 'feedback'
  | 'password';

type AppointmentFilter =
  | 'ALL'
  | 'PENDING'
  | 'CONFIRMED'
  | 'COMPLETED'
  | 'REJECTED'
  | 'CANCELLED';

const VALID_SECTIONS = new Set<DoctorSection>([
  'overview',
  'profile',
  'verification',
  'documents',
  'appointments',
  'availability',
  'messages',
  'feedback',
  'password',
]);

const DOCUMENT_TYPE_LABELS: Record<DoctorDocumentType, string> = {
  MEDICAL_REGISTRATION_CERT: 'Medical Registration Certificate',
  DEGREE_CERTIFICATE: 'Degree Certificate',
  GOVERNMENT_ID: 'Government ID',
  OTHER: 'Other Supporting Document',
};

function SidebarIcon({ section }: { section: DoctorSection }) {
  switch (section) {
    case 'overview':
      return (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <rect x="3" y="3" width="8" height="8" rx="2" stroke="currentColor" strokeWidth="1.8" />
          <rect x="13" y="3" width="8" height="5" rx="2" stroke="currentColor" strokeWidth="1.8" />
          <rect x="13" y="10" width="8" height="11" rx="2" stroke="currentColor" strokeWidth="1.8" />
          <rect x="3" y="13" width="8" height="8" rx="2" stroke="currentColor" strokeWidth="1.8" />
        </svg>
      );
    case 'profile':
      return (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <circle cx="12" cy="8" r="4" stroke="currentColor" strokeWidth="1.8" />
          <path d="M5 20a7 7 0 0 1 14 0" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );
    case 'verification':
      return (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M12 3l7 3v6c0 4.5-3 7.8-7 9-4-1.2-7-4.5-7-9V6l7-3Z" stroke="currentColor" strokeWidth="1.8" />
          <path d="M9 12l2 2 4-4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'documents':
      return (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Z" stroke="currentColor" strokeWidth="1.8" />
          <path d="M14 3v5h5M9 13h6M9 17h4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );
    case 'appointments':
      return (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <rect x="3" y="5" width="18" height="16" rx="2" stroke="currentColor" strokeWidth="1.8" />
          <path d="M8 3v4M16 3v4M3 10h18" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );
    case 'availability':
      return (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.8" />
          <path d="M12 7v5l3 2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );
    case 'messages':
      return (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M4 12a8 8 0 1 1 3.2 6.4L4 20l1.1-3.3A7.96 7.96 0 0 1 4 12Z" stroke="currentColor" strokeWidth="1.8" />
        </svg>
      );
    case 'feedback':
      return (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M12 3l2.6 5.3 5.9.8-4.2 4.1 1 5.8L12 16.3 6.7 19l1-5.8-4.2-4.1 5.9-.8L12 3Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
        </svg>
      );
    case 'password':
      return (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <rect x="5" y="11" width="14" height="10" rx="2" stroke="currentColor" strokeWidth="1.8" />
          <path d="M8 11V7a4 4 0 0 1 8 0v4" stroke="currentColor" strokeWidth="1.8" />
        </svg>
      );
  }
}

export function DoctorDashboardPage() {
  const { user, logout, refreshProfile, photoNotice, clearPhotoNotice } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const rawSection = searchParams.get('section') as DoctorSection | null;
  const activeSection: DoctorSection =
    rawSection && VALID_SECTIONS.has(rawSection) ? rawSection : 'overview';
  const [drawerOpen, setDrawerOpen] = useState(false);

  function selectSection(section: DoctorSection) {
    setSearchParams(section === 'overview' ? {} : { section });
    setDrawerOpen(false);
  }

  const [profile, setProfile] = useState<DetailedDoctorProfileDto | null>(null);
  const [documents, setDocuments] = useState<DoctorDocumentDto[]>([]);
  const [specializations, setSpecializations] = useState<SpecializationDto[]>([]);
  const [feedbackData, setFeedbackData] = useState<DoctorPrivateFeedbackResponseDto | null>(null);
  const [conversations, setConversations] = useState<ConversationSummaryDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  // Profile edit form state
  const [fullName, setFullName] = useState('');
  const [qualification, setQualification] = useState('');
  const [registrationNumber, setRegistrationNumber] = useState('');
  const [registrationCouncil, setRegistrationCouncil] = useState('');
  const [experienceYears, setExperienceYears] = useState('0');
  const [consultationDurationMin, setConsultationDurationMin] = useState('15');
  const [consultationFee, setConsultationFee] = useState('');
  const [clinicContactPhone, setClinicContactPhone] = useState('');
  const [city, setCity] = useState('');
  const [area, setArea] = useState('');
  const [pinCode, setPinCode] = useState('');
  const [practiceLocationText, setPracticeLocationText] = useState('');
  const [autoFilledAddress, setAutoFilledAddress] = useState<PracticeAddressFields | null>(null);
  const [practiceLatitude, setPracticeLatitude] = useState<number | null>(null);
  const [practiceLongitude, setPracticeLongitude] = useState<number | null>(null);
  const [bio, setBio] = useState('');
  const [selectedSpecIds, setSelectedSpecIds] = useState<string[]>([]);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMessage, setProfileMessage] = useState('');
  const [profileError, setProfileError] = useState('');

  // Document upload state
  const [docType, setDocType] = useState<DoctorDocumentType>('MEDICAL_REGISTRATION_CERT');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [docMessage, setDocMessage] = useState('');
  const [docError, setDocError] = useState('');

  // Resubmit state
  const [resubmitting, setResubmitting] = useState(false);
  const [resubmitMessage, setResubmitMessage] = useState('');
  const [resubmitError, setResubmitError] = useState('');

  // Availability state
  const [windows, setWindows] = useState<AvailabilityWindowDto[]>([]);
  const [newDay, setNewDay] = useState(1);
  const [newStartTime, setNewStartTime] = useState('09:00');
  const [newEndTime, setNewEndTime] = useState('13:00');
  const [newSlotMin, setNewSlotMin] = useState(15);
  const [savingAvail, setSavingAvail] = useState(false);
  const [availMessage, setAvailMessage] = useState('');
  const [availError, setAvailError] = useState('');

  // Appointments state
  const [appointments, setAppointments] = useState<AppointmentDto[]>([]);
  const [apptFilter, setApptFilter] = useState<AppointmentFilter>('ALL');
  const [cancelReasons, setCancelReasons] = useState<Record<string, string>>({});
  const [apptMessage, setApptMessage] = useState('');
  const [apptError, setApptError] = useState('');

  function hydrateForm(doc: DetailedDoctorProfileDto) {
    setFullName(doc.fullName);
    setQualification(doc.qualification);
    setRegistrationNumber(doc.registrationNumber);
    setRegistrationCouncil(doc.registrationCouncil);
    setExperienceYears(String(doc.experienceYears));
    setConsultationDurationMin(String(doc.consultationDurationMin));
    setConsultationFee(doc.consultationFee !== null ? String(doc.consultationFee) : '');
    setClinicContactPhone(doc.clinicContactPhone ?? '');
    setCity(doc.city);
    setArea(doc.area);
    setPinCode(doc.pinCode);
    setPracticeLocationText([doc.area, doc.city, doc.pinCode].filter(Boolean).join(', '));
    setAutoFilledAddress({ city: doc.city, area: doc.area, pinCode: doc.pinCode });
    setPracticeLatitude(doc.practiceLatitude ?? null);
    setPracticeLongitude(doc.practiceLongitude ?? null);
    setBio(doc.bio ?? '');
    setSelectedSpecIds(doc.specializations.map((s) => s.specialization.id));
  }

  useEffect(() => {
    let active = true;
    Promise.all([
      getMyDoctorProfileRequest(),
      listMyDocumentsRequest(),
      fetchSpecializationsRequest(),
      getMyAvailabilityRequest(),
      listMyAppointmentsRequest(),
      fetchMyDoctorFeedbackRequest().catch(() => null),
      listConversationsRequest({ page: 1, limit: 20 })
        .then((r) => r.conversations)
        .catch(() => []),
    ])
      .then(
        ([
          docProfile,
          docFiles,
          specs,
          availWindows,
          appts,
          privateFeedback,
          convItems,
        ]) => {
          if (!active) return;
          setProfile(docProfile);
          hydrateForm(docProfile);
          setDocuments(docFiles);
          setSpecializations(specs);
          setWindows(availWindows);
          setAppointments(appts);
          setFeedbackData(privateFeedback);
          setConversations(convItems);
        },
      )
      .catch((err) => {
        if (!active) return;
        setLoadError(
          err instanceof ApiClientError ? err.message : 'Unable to load doctor dashboard.',
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleLogout() {
    await logout();
    navigate('/login', { replace: true });
  }

  function toggleSpec(id: string) {
    setSelectedSpecIds((prev) => {
      if (prev.includes(id)) return prev.filter((item) => item !== id);
      if (prev.length >= 5) return prev;
      return [...prev, id];
    });
  }

  async function handleProfileSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setProfileMessage('');
    setProfileError('');

    if (city.trim().length < 2 || area.trim().length < 2) {
      setProfileError('City and area/locality must each be at least 2 characters.');
      return;
    }

    if (!/^\d{6}$/.test(pinCode.trim())) {
      setProfileError('PIN Code must be a 6-digit number.');
      return;
    }
    if (selectedSpecIds.length === 0) {
      setProfileError('Please select at least one specialization.');
      return;
    }

    const initialLat = profile?.practiceLatitude ?? null;
    const initialLon = profile?.practiceLongitude ?? null;
    const coordsChanged =
      practiceLatitude !== initialLat || practiceLongitude !== initialLon;

    setSavingProfile(true);
    try {
      const feeValue = consultationFee.trim() ? Number(consultationFee.trim()) : null;
      const updated = await updateMyDoctorProfileRequest({
        fullName: fullName.trim(),
        qualification: qualification.trim(),
        registrationNumber: registrationNumber.trim(),
        registrationCouncil: registrationCouncil.trim(),
        experienceYears: Number(experienceYears),
        consultationDurationMin: Number(consultationDurationMin),
        consultationFee: feeValue,
        clinicContactPhone: clinicContactPhone.trim() ? clinicContactPhone.trim() : null,
        city: city.trim(),
        area: area.trim(),
        pinCode: pinCode.trim(),
        ...(coordsChanged
          ? {
              practiceLatitude,
              practiceLongitude,
            }
          : {}),
        bio: bio.trim() ? bio.trim() : null,
        specializationIds: selectedSpecIds,
      });
      setProfile(updated);
      hydrateForm(updated);
      await refreshProfile();
      setProfileMessage(
        updated.verificationStatus === 'PENDING'
          ? 'Profile saved. Your profile is pending administrator verification.'
          : 'Profile updated successfully.',
      );
    } catch (err) {
      setProfileError(
        err instanceof ApiClientError ? err.message : 'Unable to update profile.',
      );
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleDocumentUpload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setDocMessage('');
    setDocError('');

    if (!selectedFile) {
      setDocError('Please select a PDF, JPEG, or PNG file (max 10 MB).');
      return;
    }

    setUploadingDoc(true);
    try {
      const uploaded = await uploadMyDocumentRequest(docType, selectedFile);
      setDocuments((prev) => [uploaded, ...prev]);
      setSelectedFile(null);
      const fileInput = document.getElementById('doc-file-input') as HTMLInputElement | null;
      if (fileInput) fileInput.value = '';
      setDocMessage('Verification document uploaded securely.');
    } catch (err) {
      setDocError(err instanceof ApiClientError ? err.message : 'Document upload failed.');
    } finally {
      setUploadingDoc(false);
    }
  }

  async function handleResubmit() {
    setResubmitMessage('');
    setResubmitError('');
    setResubmitting(true);
    try {
      const updated = await resubmitVerificationRequest();
      setProfile(updated);
      await refreshProfile();
      setResubmitMessage('Profile resubmitted for administrator review.');
    } catch (err) {
      setResubmitError(
        err instanceof ApiClientError ? err.message : 'Unable to resubmit profile.',
      );
    } finally {
      setResubmitting(false);
    }
  }

  async function handleAddWindow() {
    setAvailMessage('');
    setAvailError('');
    const nextWindows: AvailabilityWindowDto[] = [
      ...windows,
      {
        dayOfWeek: Number(newDay),
        startTime: newStartTime,
        endTime: newEndTime,
        slotDurationMin: Number(newSlotMin),
        isActive: true,
      },
    ];
    setSavingAvail(true);
    try {
      const saved = await updateMyAvailabilityRequest(nextWindows);
      setWindows(saved);
      setAvailMessage('Availability schedule updated.');
    } catch (err) {
      setAvailError(err instanceof ApiClientError ? err.message : 'Invalid availability window.');
    } finally {
      setSavingAvail(false);
    }
  }

  async function handleRemoveWindow(indexToRemove: number) {
    setAvailMessage('');
    setAvailError('');
    const nextWindows = windows.filter((_, idx) => idx !== indexToRemove);
    setSavingAvail(true);
    try {
      const saved = await updateMyAvailabilityRequest(nextWindows);
      setWindows(saved);
      setAvailMessage('Availability window removed.');
    } catch (err) {
      setAvailError(err instanceof ApiClientError ? err.message : 'Unable to remove window.');
    } finally {
      setSavingAvail(false);
    }
  }

  async function handleApptDecision(appointmentId: string, decision: 'CONFIRMED' | 'REJECTED') {
    setApptMessage('');
    setApptError('');
    try {
      const updated = await decideAppointmentRequest(appointmentId, decision);
      setAppointments((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
      setApptMessage(`Appointment ${decision.toLowerCase()}.`);
    } catch (err) {
      setApptError(err instanceof ApiClientError ? err.message : 'Unable to update appointment.');
    }
  }

  async function handleApptCancel(appointmentId: string) {
    setApptMessage('');
    setApptError('');
    const reason = (cancelReasons[appointmentId] ?? '').trim();
    if (reason.length < 3) {
      setApptError('Please enter a cancellation reason (at least 3 characters).');
      return;
    }
    try {
      const updated = await cancelAppointmentRequest(appointmentId, reason);
      setAppointments((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
      setApptMessage('Appointment cancelled.');
    } catch (err) {
      setApptError(err instanceof ApiClientError ? err.message : 'Unable to cancel appointment.');
    }
  }

  async function handleMessagePatient(patientId: string) {
    setApptError('');
    try {
      const conv = await startConversationRequest({ patientId });
      navigate(`/messages/${conv.id}`);
    } catch (err) {
      setApptError(err instanceof ApiClientError ? err.message : 'Unable to open chat.');
    }
  }

  const apptStats = useMemo(() => {
    const nowMs = Date.now();
    const pending = appointments.filter((a) => a.status === 'PENDING');
    const confirmed = appointments.filter((a) => a.status === 'CONFIRMED');
    const upcoming = confirmed
      .filter((a) => new Date(a.scheduledStart).getTime() >= nowMs)
      .sort(
        (a, b) =>
          new Date(a.scheduledStart).getTime() - new Date(b.scheduledStart).getTime(),
      );
    const completed = appointments.filter((a) => a.status === 'COMPLETED');
    const rejectedOrCancelled = appointments.filter(
      (a) => a.status === 'REJECTED' || a.status === 'CANCELLED',
    );
    return { pending, confirmed, upcoming, completed, rejectedOrCancelled };
  }, [appointments]);

  const filteredAppointments = useMemo(() => {
    if (apptFilter === 'ALL') return appointments;
    return appointments.filter((a) => a.status === apptFilter);
  }, [appointments, apptFilter]);

  const unreadMessagesTotal = useMemo(
    () => conversations.reduce((sum, c) => sum + c.unreadCount, 0),
    [conversations],
  );

  const navItems: Array<{
    id: DoctorSection;
    label: string;
    badge?: number;
  }> = [
    { id: 'overview', label: 'Overview' },
    { id: 'profile', label: 'Edit Profile' },
    { id: 'verification', label: 'Verification Status' },
    { id: 'documents', label: 'Documents / Upload ID' },
    { id: 'appointments', label: 'Appointments', badge: apptStats.pending.length },
    { id: 'availability', label: 'Availability' },
    { id: 'messages', label: 'Messages', badge: unreadMessagesTotal },
    { id: 'feedback', label: 'Patient Feedback' },
    { id: 'password', label: 'Change Password' },
  ];

  function renderAppointmentCard(appt: AppointmentDto): ReactNode {
    return (
      <li key={appt.id} className="appt-item">
        <div className="appt-title-row">
          <strong>{appt.patient.fullName}</strong>
          <span className={`status-pill status-pill--${appt.status.toLowerCase()}`}>
            {appt.status}
          </span>
        </div>
        <div className="doc-sub">
          {formatIstDateTime(appt.scheduledStart)} (
          {formatIstTimeRange(appt.scheduledStart, appt.scheduledEnd)})
        </div>
        <div className="doc-sub">Phone: {appt.patient.phone}</div>
        {appt.patientNote && <div className="doc-sub">Reason: {appt.patientNote}</div>}
        {appt.cancellationReason && (
          <div className="doc-sub">Cancellation Note: {appt.cancellationReason}</div>
        )}

        <div className="decision-actions">
          {profile?.isVerified && (
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => void handleMessagePatient(appt.patient.id)}
            >
              Message Patient
            </button>
          )}
          {appt.status === 'PENDING' && (
            <>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => void handleApptDecision(appt.id, 'CONFIRMED')}
              >
                Accept
              </button>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => void handleApptDecision(appt.id, 'REJECTED')}
              >
                Reject
              </button>
            </>
          )}
        </div>

        {(appt.status === 'PENDING' || appt.status === 'CONFIRMED') && (
          <div className="cancel-inline">
            <input
              type="text"
              placeholder="Mandatory cancellation reason"
              value={cancelReasons[appt.id] ?? ''}
              onChange={(e) =>
                setCancelReasons((prev) => ({
                  ...prev,
                  [appt.id]: e.target.value,
                }))
              }
            />
            <button
              type="button"
              className="btn btn-danger btn-sm"
              onClick={() => void handleApptCancel(appt.id)}
            >
              Cancel
            </button>
          </div>
        )}
      </li>
    );
  }

  return (
    <div className="page">
      <Header />

      <main className="dashboard-main">
        <div className="container">
          <div className="dashboard-header">
            <div>
              <p className="section-eyebrow">Doctor Dashboard</p>
              <div className="doctor-name-row">
                <h1>{profile?.fullName || user?.email}</h1>
                <VerifiedBadge isVerified={profile?.isVerified} />
              </div>
            </div>
            <div className="header-actions">
              <button
                type="button"
                className="btn btn-outline doc-sidebar-toggle"
                aria-expanded={drawerOpen}
                onClick={() => setDrawerOpen((prev) => !prev)}
              >
                {drawerOpen ? 'Close Menu' : 'Dashboard Menu'}
              </button>
              <button type="button" className="btn btn-outline" onClick={handleLogout}>
                Log Out
              </button>
            </div>
          </div>

          {loading ? (
            <div className="dashboard-card">
              <p>Loading doctor profile and verification details...</p>
            </div>
          ) : loadError ? (
            <div className="form-feedback form-feedback--error" role="alert">
              {loadError}
            </div>
          ) : profile ? (
            <div className="doc-dash-shell">
              <aside
                className={`doc-sidebar ${drawerOpen ? 'doc-sidebar--open' : ''}`}
                aria-label="Doctor dashboard navigation"
              >
                <nav className="doc-sidebar-nav">
                  {navItems.map((item) => {
                    const active = activeSection === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        className={`doc-sidebar-link ${active ? 'doc-sidebar-link--active' : ''}`}
                        aria-current={active ? 'page' : undefined}
                        onClick={() => selectSection(item.id)}
                      >
                        <SidebarIcon section={item.id} />
                        <span className="doc-sidebar-label">{item.label}</span>
                        {item.badge !== undefined && item.badge > 0 && (
                          <span className="chat-unread-badge">{item.badge}</span>
                        )}
                      </button>
                    );
                  })}
                  <Link to="/notifications" className="doc-sidebar-link">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                      <path
                        d="M15 17h5l-1.4-1.4A2 2 0 0 1 18 14.2V11a6 6 0 1 0-12 0v3.2c0 .5-.2 1-.6 1.4L4 17h5m6 0a3 3 0 1 1-6 0"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                    <span className="doc-sidebar-label">Notifications</span>
                  </Link>
                  <Link to="/support" className="doc-sidebar-link doc-sidebar-link--support">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                      <path
                        d="M4 13a8 8 0 0 1 16 0v4a2 2 0 0 1-2 2h-2v-6h4M4 13v4a2 2 0 0 0 2 2h2v-6H4"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinejoin="round"
                      />
                    </svg>
                    <span className="doc-sidebar-label">Contact ILAJ SATHI Support</span>
                  </Link>
                </nav>
              </aside>

              <div className="doc-dash-content">
                {photoNotice && (
                  <div className="form-feedback form-feedback--info" role="status">
                    <span>{photoNotice}</span>{' '}
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={clearPhotoNotice}
                    >
                      Dismiss
                    </button>
                  </div>
                )}
                <EmailVerificationBanner />

                {activeSection === 'overview' && (
                  <div className="dashboard-stack">
                    <section className="dashboard-card doc-overview-profile-card">
                      <div className="doc-overview-profile-top">
                        <div className="doc-overview-avatar-wrap">
                          {profile.hasProfilePhoto ? (
                            <img
                              src={getPublicDoctorPhotoUrl(profile.id)}
                              alt={`${profile.fullName} profile photo`}
                              className="doc-overview-avatar"
                            />
                          ) : (
                            <div className="doc-overview-avatar-placeholder" aria-hidden="true">
                              {profile.fullName.slice(0, 2).toUpperCase()}
                            </div>
                          )}
                        </div>

                        <div className="doc-overview-profile-meta">
                          <div className="doctor-name-row">
                            <h2>{profile.fullName}</h2>
                            <VerifiedBadge isVerified={profile.isVerified} />
                          </div>
                          <p className="doctor-qual">{profile.qualification}</p>
                          <div className="doctor-showcase-chips doc-overview-chips">
                            {profile.specializations.map((s) => (
                              <span key={s.specialization.id} className="doctor-spec-chip">
                                {s.specialization.name}
                              </span>
                            ))}
                          </div>
                          <div className="doc-overview-badges">
                            <span
                              className={`status-pill status-pill--${profile.verificationStatus.toLowerCase()}`}
                            >
                              Doctor: {profile.verificationStatus}
                            </span>
                            <span className="status-pill">
                              Email: {user?.emailVerifiedAt ? 'Verified' : 'Unverified'}
                            </span>
                          </div>
                        </div>

                        <div className="doc-overview-edit-action">
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={() => selectSection('profile')}
                          >
                            Edit Profile
                          </button>
                        </div>
                      </div>

                      <dl className="profile-dl profile-dl--row">
                        <div>
                          <dt>Experience</dt>
                          <dd>{profile.experienceYears} years</dd>
                        </div>
                        <div>
                          <dt>Clinic Location</dt>
                          <dd>
                            {profile.area}, {profile.city} - {profile.pinCode}
                          </dd>
                        </div>
                        <div>
                          <dt>Consultation Fee</dt>
                          <dd>
                            {profile.consultationFee !== null
                              ? `INR ${profile.consultationFee}`
                              : 'Consult clinic'}{' '}
                            · {profile.consultationDurationMin} mins
                          </dd>
                        </div>
                      </dl>
                    </section>

                    <div className="doc-stats-grid">
                      <div className="doc-stat-card">
                        <span className="doc-stat-label">Pending Requests</span>
                        <strong className="doc-stat-value">{apptStats.pending.length}</strong>
                      </div>
                      <div className="doc-stat-card">
                        <span className="doc-stat-label">Confirmed</span>
                        <strong className="doc-stat-value">{apptStats.confirmed.length}</strong>
                      </div>
                      <div className="doc-stat-card">
                        <span className="doc-stat-label">Upcoming</span>
                        <strong className="doc-stat-value">{apptStats.upcoming.length}</strong>
                      </div>
                      <div className="doc-stat-card">
                        <span className="doc-stat-label">Completed</span>
                        <strong className="doc-stat-value">{apptStats.completed.length}</strong>
                      </div>
                      <div className="doc-stat-card">
                        <span className="doc-stat-label">Rejected / Cancelled</span>
                        <strong className="doc-stat-value">
                          {apptStats.rejectedOrCancelled.length}
                        </strong>
                      </div>
                    </div>

                    <OverviewMessagesCard
                      role="DOCTOR"
                      conversations={conversations}
                      unreadCount={unreadMessagesTotal}
                      doctorVerified={profile.isVerified}
                      onDoctorStartChat={() => selectSection('appointments')}
                    />

                    {apptMessage && (
                      <div className="form-feedback form-feedback--info" role="status">
                        {apptMessage}
                      </div>
                    )}
                    {apptError && (
                      <div className="form-feedback form-feedback--error" role="alert">
                        {apptError}
                      </div>
                    )}

                    <div className="dashboard-grid">
                      <section className="dashboard-card">
                        <div className="card-top-row">
                          <h2>Pending Appointment Requests ({apptStats.pending.length})</h2>
                          <button
                            type="button"
                            className="btn btn-outline btn-sm"
                            onClick={() => {
                              setApptFilter('PENDING');
                              selectSection('appointments');
                            }}
                          >
                            View All
                          </button>
                        </div>
                        {apptStats.pending.length === 0 ? (
                          <p className="field-hint">No pending appointment requests.</p>
                        ) : (
                          <ul className="appt-list">
                            {apptStats.pending.slice(0, 5).map(renderAppointmentCard)}
                          </ul>
                        )}
                      </section>

                      <section className="dashboard-card">
                        <div className="card-top-row">
                          <h2>Upcoming Appointments ({apptStats.upcoming.length})</h2>
                          <button
                            type="button"
                            className="btn btn-outline btn-sm"
                            onClick={() => {
                              setApptFilter('CONFIRMED');
                              selectSection('appointments');
                            }}
                          >
                            View All Appointments
                          </button>
                        </div>
                        {apptStats.upcoming.length === 0 ? (
                          <p className="field-hint">No upcoming confirmed appointments.</p>
                        ) : (
                          <ul className="appt-list">
                            {apptStats.upcoming.slice(0, 5).map(renderAppointmentCard)}
                          </ul>
                        )}
                      </section>
                    </div>
                  </div>
                )}

                {activeSection === 'profile' && (
                  <section className="dashboard-card">
                    <h2>Edit Professional Profile</h2>
                    <AccountPhotoCard
                      hasProfilePhoto={profile.hasProfilePhoto}
                      onPhotoUpdated={async () => {
                        const updated = await getMyDoctorProfileRequest();
                        setProfile(updated);
                        await refreshProfile();
                      }}
                    />

                    {profileMessage && (
                      <div className="form-feedback form-feedback--info" role="status">
                        {profileMessage}
                      </div>
                    )}
                    {profileError && (
                      <div className="form-feedback form-feedback--error" role="alert">
                        {profileError}
                      </div>
                    )}

                    <form className="auth-form" onSubmit={handleProfileSubmit} noValidate>
                      <div className="form-grid-2">
                        <div className="field-group">
                          <label htmlFor="edit-fullName">Full Name</label>
                          <input
                            id="edit-fullName"
                            type="text"
                            value={fullName}
                            onChange={(e) => setFullName(e.target.value)}
                            required
                          />
                        </div>
                        <div className="field-group">
                          <label htmlFor="edit-qualification">Qualification</label>
                          <input
                            id="edit-qualification"
                            type="text"
                            value={qualification}
                            onChange={(e) => setQualification(e.target.value)}
                            required
                          />
                        </div>
                        <div className="field-group">
                          <label htmlFor="edit-regNum">Registration Number</label>
                          <input
                            id="edit-regNum"
                            type="text"
                            value={registrationNumber}
                            onChange={(e) => setRegistrationNumber(e.target.value)}
                            required
                          />
                        </div>
                        <div className="field-group">
                          <label htmlFor="edit-regCouncil">Registration Council</label>
                          <input
                            id="edit-regCouncil"
                            type="text"
                            value={registrationCouncil}
                            onChange={(e) => setRegistrationCouncil(e.target.value)}
                            required
                          />
                        </div>
                        <div className="field-group">
                          <label htmlFor="edit-exp">Experience (Years)</label>
                          <input
                            id="edit-exp"
                            type="text"
                            inputMode="numeric"
                            maxLength={2}
                            value={experienceYears}
                            onChange={(e) => setExperienceYears(sanitizeDigits(e.target.value, 2))}
                            required
                          />
                        </div>
                        <div className="field-group">
                          <label htmlFor="edit-duration">Consultation Duration (min)</label>
                          <input
                            id="edit-duration"
                            type="text"
                            inputMode="numeric"
                            maxLength={3}
                            value={consultationDurationMin}
                            onChange={(e) =>
                              setConsultationDurationMin(sanitizeDigits(e.target.value, 3))
                            }
                            required
                          />
                        </div>
                        <div className="field-group">
                          <label htmlFor="edit-fee">Consultation Fee (Whole INR)</label>
                          <input
                            id="edit-fee"
                            type="text"
                            inputMode="numeric"
                            maxLength={6}
                            value={consultationFee}
                            onChange={(e) => setConsultationFee(sanitizeDigits(e.target.value, 6))}
                          />
                        </div>
                        <div className="field-group">
                          <label htmlFor="edit-clinic-phone">Clinic Contact Phone</label>
                          <input
                            id="edit-clinic-phone"
                            type="tel"
                            maxLength={20}
                            placeholder="+91 98765 43210"
                            value={clinicContactPhone}
                            onChange={(e) => setClinicContactPhone(e.target.value)}
                          />
                          <p className="field-hint">
                            Private until booked: shown only to patients who book an appointment
                            with you. Never displayed publicly.
                          </p>
                        </div>
                      </div>

                      <PracticeLocationPicker
                        idPrefix="edit-doc"
                        value={practiceLocationText}
                        onChangeValue={(nextValue) => {
                          setPracticeLocationText(nextValue);
                          setAutoFilledAddress(null);
                        }}
                        onFillAddress={(fields) => {
                          setCity(fields.city);
                          setArea(fields.area);
                          setPinCode(fields.pinCode);
                          setAutoFilledAddress(fields);
                        }}
                        onChangeCoordinates={(lat, lon) => {
                          setPracticeLatitude(lat);
                          setPracticeLongitude(lon);
                        }}
                      />

                      <div className="form-grid">
                        <div className="field-group">
                          <label htmlFor="edit-city">City</label>
                          <input
                            id="edit-city"
                            type="text"
                            value={city}
                            onChange={(e) => {
                              const nextValue = e.target.value;
                              setCity(nextValue);
                              if (
                                shouldClearCoordinatesOnAddressEdit(
                                  autoFilledAddress,
                                  'city',
                                  nextValue,
                                )
                              ) {
                                setPracticeLatitude(null);
                                setPracticeLongitude(null);
                              }
                            }}
                            required
                          />
                        </div>
                        <div className="field-group">
                          <label htmlFor="edit-area">Area / Locality</label>
                          <input
                            id="edit-area"
                            type="text"
                            value={area}
                            onChange={(e) => {
                              const nextValue = e.target.value;
                              setArea(nextValue);
                              if (
                                shouldClearCoordinatesOnAddressEdit(
                                  autoFilledAddress,
                                  'area',
                                  nextValue,
                                )
                              ) {
                                setPracticeLatitude(null);
                                setPracticeLongitude(null);
                              }
                            }}
                            required
                          />
                        </div>
                        <div className="field-group">
                          <label htmlFor="edit-pin">PIN Code</label>
                          <input
                            id="edit-pin"
                            type="text"
                            inputMode="numeric"
                            maxLength={6}
                            value={pinCode}
                            onChange={(e) => {
                              const nextValue = sanitizeDigits(e.target.value, 6);
                              setPinCode(nextValue);
                              if (
                                shouldClearCoordinatesOnAddressEdit(
                                  autoFilledAddress,
                                  'pinCode',
                                  nextValue,
                                )
                              ) {
                                setPracticeLatitude(null);
                                setPracticeLongitude(null);
                              }
                            }}
                            required
                          />
                        </div>
                      </div>

                      <div className="field-group">
                        <span className="field-label">Specializations (1–5)</span>
                        <div className="spec-checkbox-grid">
                          {specializations.map((spec) => {
                            const checked = selectedSpecIds.includes(spec.id);
                            return (
                              <label
                                key={spec.id}
                                className={`spec-checkbox ${checked ? 'spec-checkbox--checked' : ''}`}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => toggleSpec(spec.id)}
                                />
                                <span>{spec.name}</span>
                              </label>
                            );
                          })}
                        </div>
                      </div>

                      <div className="field-group">
                        <label htmlFor="edit-bio">Professional Bio</label>
                        <textarea
                          id="edit-bio"
                          rows={3}
                          value={bio}
                          onChange={(e) => setBio(e.target.value)}
                        />
                      </div>

                      <button
                        type="submit"
                        className="btn btn-primary"
                        disabled={savingProfile || profile.verificationStatus === 'SUSPENDED'}
                      >
                        {savingProfile ? 'Saving...' : 'Save Profile'}
                      </button>
                    </form>

                    <hr className="section-divider" />

                    <ClinicPhotosManager
                      initialPhotos={profile.clinicPhotos ?? []}
                      disabled={profile.verificationStatus === 'SUSPENDED'}
                    />
                  </section>
                )}

                {activeSection === 'verification' && (
                  <section className="dashboard-card">
                    <div className="card-top-row">
                      <span
                        className={`status-pill status-pill--${profile.verificationStatus.toLowerCase()}`}
                      >
                        Verification: {profile.verificationStatus}
                      </span>
                      {profile.verificationStatus === 'REJECTED' && (
                        <button
                          type="button"
                          className="btn btn-primary"
                          disabled={resubmitting}
                          onClick={handleResubmit}
                        >
                          {resubmitting ? 'Resubmitting...' : 'Resubmit for Verification'}
                        </button>
                      )}
                    </div>

                    <h2>Verification Status &amp; Review History</h2>
                    <p>
                      {profile.verificationStatus === 'APPROVED'
                        ? 'Your profile is approved. Changing qualification, registration number, council, or specializations will require re-verification.'
                        : profile.verificationStatus === 'REJECTED'
                          ? 'Your application was rejected. Please review the notes below, update your details or upload supporting documents, and resubmit.'
                          : profile.verificationStatus === 'SUSPENDED'
                            ? 'Your doctor profile is currently suspended and cannot appear publicly or accept appointments.'
                            : 'Your profile is pending manual administrator review. Upload your medical registration document in the Documents section if you have not already.'}
                    </p>

                    {resubmitMessage && (
                      <div className="form-feedback form-feedback--info" role="status">
                        {resubmitMessage}
                      </div>
                    )}
                    {resubmitError && (
                      <div className="form-feedback form-feedback--error" role="alert">
                        {resubmitError}
                      </div>
                    )}

                    {profile.verificationReviews.length === 0 ? (
                      <p className="field-hint">No administrator review decisions recorded yet.</p>
                    ) : (
                      <div className="review-history">
                        <h3>Previous Verification Decisions</h3>
                        <ul className="review-list">
                          {profile.verificationReviews.map((review) => (
                            <li key={review.id} className="review-item">
                              <div className="review-meta">
                                <strong>{review.decision}</strong>
                                <span>{new Date(review.decidedAt).toLocaleString()}</span>
                              </div>
                              {review.notes && <p>{review.notes}</p>}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </section>
                )}

                {activeSection === 'documents' && (
                  <section className="dashboard-card">
                    <h2>Verification Documents</h2>
                    <p>
                      Upload PDF, JPEG, or PNG documents (maximum 10 MB per file). Documents are
                      reviewed by platform administrators only.
                    </p>

                    {docMessage && (
                      <div className="form-feedback form-feedback--info" role="status">
                        {docMessage}
                      </div>
                    )}
                    {docError && (
                      <div className="form-feedback form-feedback--error" role="alert">
                        {docError}
                      </div>
                    )}

                    <form className="auth-form" onSubmit={handleDocumentUpload}>
                      <div className="form-grid-2">
                        <div className="field-group">
                          <label htmlFor="doc-type-select">Document Type</label>
                          <select
                            id="doc-type-select"
                            value={docType}
                            onChange={(e) => setDocType(e.target.value as DoctorDocumentType)}
                          >
                            {Object.entries(DOCUMENT_TYPE_LABELS).map(([value, label]) => (
                              <option key={value} value={value}>
                                {label}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="field-group">
                          <label htmlFor="doc-file-input">Select Document</label>
                          <input
                            id="doc-file-input"
                            type="file"
                            accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                            onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
                          />
                        </div>
                      </div>

                      <button
                        type="submit"
                        className="btn btn-primary"
                        disabled={uploadingDoc || profile.verificationStatus === 'SUSPENDED'}
                      >
                        {uploadingDoc ? 'Uploading...' : 'Upload Document'}
                      </button>
                    </form>

                    <div className="doc-list-wrap">
                      <h3>Submitted Documents ({documents.length})</h3>
                      {documents.length === 0 ? (
                        <p className="field-hint">No verification documents uploaded yet.</p>
                      ) : (
                        <ul className="doc-list">
                          {documents.map((doc) => (
                            <li key={doc.id} className="doc-item">
                              <div>
                                <strong>{DOCUMENT_TYPE_LABELS[doc.documentType]}</strong>
                                <div className="doc-sub">
                                  {doc.originalFilename} ({Math.ceil(doc.fileSizeBytes / 1024)} KB)
                                  {' — '}
                                  <span>{doc.reviewStatus}</span>
                                </div>
                              </div>
                              <button
                                type="button"
                                className="btn btn-outline btn-sm"
                                onClick={() =>
                                  downloadMyDocumentRequest(doc.id, doc.originalFilename)
                                }
                              >
                                Download
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </section>
                )}

                {activeSection === 'appointments' && (
                  <section className="dashboard-card">
                    <h2>Appointments ({filteredAppointments.length})</h2>
                    <div className="filter-bar" role="tablist" aria-label="Filter appointments">
                      {(
                        [
                          { id: 'ALL', label: `All (${appointments.length})` },
                          { id: 'PENDING', label: `Pending (${apptStats.pending.length})` },
                          { id: 'CONFIRMED', label: `Confirmed (${apptStats.confirmed.length})` },
                          { id: 'COMPLETED', label: `Completed (${apptStats.completed.length})` },
                          { id: 'REJECTED', label: 'Rejected' },
                          { id: 'CANCELLED', label: 'Cancelled' },
                        ] as const
                      ).map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          className={`btn ${apptFilter === tab.id ? 'btn-primary' : 'btn-outline'} btn-sm`}
                          onClick={() => setApptFilter(tab.id)}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>

                    {apptMessage && (
                      <div className="form-feedback form-feedback--info" role="status">
                        {apptMessage}
                      </div>
                    )}
                    {apptError && (
                      <div className="form-feedback form-feedback--error" role="alert">
                        {apptError}
                      </div>
                    )}

                    {filteredAppointments.length === 0 ? (
                      <p className="field-hint">No appointments found for this filter.</p>
                    ) : (
                      <ul className="appt-list">
                        {filteredAppointments.map(renderAppointmentCard)}
                      </ul>
                    )}
                  </section>
                )}

                {activeSection === 'availability' && (
                  <section className="dashboard-card">
                    <h2>Weekly Availability (Asia/Kolkata)</h2>
                    <p className="field-hint">
                      Add one or more non-overlapping time windows per weekday. Only approved,
                      active doctors expose slots publicly.
                    </p>
                    {availMessage && (
                      <div className="form-feedback form-feedback--info" role="status">
                        {availMessage}
                      </div>
                    )}
                    {availError && (
                      <div className="form-feedback form-feedback--error" role="alert">
                        {availError}
                      </div>
                    )}

                    <div className="form-grid-2">
                      <div className="field-group">
                        <label htmlFor="avail-day">Day of Week</label>
                        <select
                          id="avail-day"
                          value={newDay}
                          onChange={(e) => setNewDay(Number(e.target.value))}
                        >
                          {WEEKDAY_NAMES.map((name, idx) => (
                            <option key={name} value={idx}>
                              {name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="field-group">
                        <label htmlFor="avail-slot">Slot Duration (Min)</label>
                        <input
                          id="avail-slot"
                          type="text"
                          inputMode="numeric"
                          maxLength={3}
                          value={String(newSlotMin)}
                          onChange={(e) => {
                            const digits = sanitizeDigits(e.target.value, 3);
                            setNewSlotMin(digits ? Number(digits) : 0);
                          }}
                        />
                      </div>
                      <div className="field-group">
                        <label htmlFor="avail-start">Start Time (IST)</label>
                        <input
                          id="avail-start"
                          type="time"
                          value={newStartTime}
                          onChange={(e) => setNewStartTime(e.target.value)}
                        />
                      </div>
                      <div className="field-group">
                        <label htmlFor="avail-end">End Time (IST)</label>
                        <input
                          id="avail-end"
                          type="time"
                          value={newEndTime}
                          onChange={(e) => setNewEndTime(e.target.value)}
                        />
                      </div>
                    </div>
                    <div className="dashboard-card-actions">
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={savingAvail || profile.verificationStatus === 'SUSPENDED'}
                        onClick={handleAddWindow}
                      >
                        {savingAvail ? 'Saving...' : 'Add Availability Window'}
                      </button>
                    </div>

                    <div className="doc-list-wrap">
                      <h3>Configured Windows ({windows.length})</h3>
                      {windows.length === 0 ? (
                        <p className="field-hint">No availability windows configured yet.</p>
                      ) : (
                        <ul className="doc-list">
                          {windows.map((win, idx) => (
                            <li
                              key={`${win.dayOfWeek}-${win.startTime}-${idx}`}
                              className="doc-item"
                            >
                              <div>
                                <strong>{WEEKDAY_NAMES[win.dayOfWeek]}</strong>
                                <div className="doc-sub">
                                  {win.startTime} – {win.endTime} IST ({win.slotDurationMin}m slots)
                                </div>
                              </div>
                              <button
                                type="button"
                                className="btn btn-outline btn-sm"
                                disabled={savingAvail}
                                onClick={() => handleRemoveWindow(idx)}
                              >
                                Remove
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </section>
                )}

                {activeSection === 'messages' && (
                  <section className="dashboard-card">
                    <div className="card-top-row">
                      <h2>Patient Messages</h2>
                      {profile.isVerified && (
                        <Link to="/messages" className="btn btn-primary btn-sm">
                          Open Full Chat
                        </Link>
                      )}
                    </div>
                    <p className="field-hint">{CHAT_PRIVACY_DISCLOSURE}</p>

                    {!profile.isVerified ? (
                      <div className="form-feedback form-feedback--info" role="status">
                        Messaging is available once your doctor profile is verified and active.
                      </div>
                    ) : conversations.length === 0 ? (
                      <p className="field-hint">
                        No patient conversations yet. You can also start a chat from any
                        appointment record.
                      </p>
                    ) : (
                      <ul className="doc-list">
                        {conversations.map((conv) => (
                          <li key={conv.id} className="doc-item">
                            <div>
                              <div className="appt-title-row">
                                <strong>{conv.patient.fullName}</strong>
                                {conv.unreadCount > 0 && (
                                  <span className="chat-unread-badge">{conv.unreadCount}</span>
                                )}
                              </div>
                              <div className="doc-sub">
                                {conv.lastMessagePreview || 'No messages yet'}
                              </div>
                              {conv.lastMessageAt && (
                                <div className="doc-sub">
                                  {formatIstDateTime(conv.lastMessageAt)}
                                </div>
                              )}
                            </div>
                            <Link
                              to={`/messages/${conv.id}`}
                              className="btn btn-outline btn-sm"
                            >
                              Open Chat
                            </Link>
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>
                )}

                {activeSection === 'feedback' && (
                  <section className="dashboard-card">
                    <div className="card-top-row">
                      <h2>Private Patient Feedback</h2>
                      {feedbackData && (
                        <RatingSummaryBadge
                          averageRating={feedbackData.summary.averageRating}
                          reviewCount={feedbackData.summary.reviewCount}
                        />
                      )}
                    </div>
                    <p className="field-hint">
                      Written feedback from completed appointments is private and visible only to
                      you.
                    </p>

                    {!feedbackData || feedbackData.items.length === 0 ? (
                      <p className="field-hint">No patient reviews received yet.</p>
                    ) : (
                      <ul className="doc-list">
                        {feedbackData.items.map((item) => (
                          <li key={item.id} className="doc-item">
                            <div>
                              <div className="appt-title-row">
                                <strong>&#9733; {item.rating}/5</strong>
                                <span className="doc-sub">
                                  Consultation: {formatIstDateTime(item.appointmentDate)}
                                </span>
                              </div>
                              {item.feedback ? (
                                <p className="feedback-quote">{item.feedback}</p>
                              ) : (
                                <p className="field-hint">
                                  Rating submitted without written feedback.
                                </p>
                              )}
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>
                )}

                {activeSection === 'password' && <ChangePasswordCard />}
              </div>
            </div>
          ) : null}
        </div>
      </main>

      <Footer />
    </div>
  );
}
