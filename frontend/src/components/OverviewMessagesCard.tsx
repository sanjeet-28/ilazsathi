import { Link } from 'react-router';
import { getPublicDoctorPhotoUrl } from '../services/doctorService';
import type { ConversationSummaryDto } from '../services/messagesService';
import { formatIstDateTime } from '../utils/dateTime';
import { VerifiedBadge } from './VerifiedBadge';

export interface OverviewMessagesCardProps {
  role: 'PATIENT' | 'DOCTOR';
  conversations: ConversationSummaryDto[];
  unreadCount: number;
  doctorVerified?: boolean;
  onDoctorStartChat?: () => void;
}

export function OverviewMessagesCard({
  role,
  conversations,
  unreadCount,
  doctorVerified = true,
  onDoctorStartChat,
}: OverviewMessagesCardProps) {
  const latest = conversations.slice(0, 3);

  return (
    <section className="dashboard-card overview-messages-card" aria-label="Messages overview">
      <div className="overview-messages-header">
        <div className="overview-messages-title-wrap">
          <span className="overview-messages-icon" aria-hidden="true">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
              <path
                d="M4 12a8 8 0 1 1 3.2 6.4L4 20l1.1-3.3A7.96 7.96 0 0 1 4 12Z"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinejoin="round"
              />
              <circle cx="9.5" cy="12" r="1" fill="currentColor" />
              <circle cx="12" cy="12" r="1" fill="currentColor" />
              <circle cx="14.5" cy="12" r="1" fill="currentColor" />
            </svg>
          </span>
          <div>
            <div className="appt-title-row">
              <h2>Messages</h2>
              {unreadCount > 0 && (
                <span className="overview-unread-pill">{unreadCount} unread</span>
              )}
            </div>
            <p className="doc-sub">
              {role === 'PATIENT'
                ? 'Direct chat with verified doctors'
                : 'Recent patient conversations'}
            </p>
          </div>
        </div>

        <Link to="/messages" className="btn btn-primary btn-sm">
          Open Messages
        </Link>
      </div>

      {role === 'DOCTOR' && !doctorVerified ? (
        <p className="field-hint">
          Patient messaging becomes available once your doctor profile is approved.
        </p>
      ) : latest.length === 0 ? (
        <div className="overview-messages-empty">
          <p className="field-hint">No conversations yet.</p>
          {role === 'PATIENT' ? (
            <Link to="/doctors" className="btn btn-outline btn-sm">
              Start a conversation
            </Link>
          ) : onDoctorStartChat ? (
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={onDoctorStartChat}
            >
              Start a conversation
            </button>
          ) : (
            <Link to="/messages" className="btn btn-outline btn-sm">
              Start a conversation
            </Link>
          )}
        </div>
      ) : (
        <ul className="overview-messages-list">
          {latest.map((conv) => {
            const isPatient = role === 'PATIENT';
            const peerName = isPatient ? conv.doctor.fullName : conv.patient.fullName;
            const showDoctorPhoto = isPatient && conv.doctor.hasProfilePhoto;

            return (
              <li key={conv.id}>
                <Link to={`/messages/${conv.id}`} className="overview-message-row">
                  <div className="overview-message-peer">
                    {showDoctorPhoto ? (
                      <img
                        src={getPublicDoctorPhotoUrl(conv.doctor.id)}
                        alt={peerName}
                        className="overview-message-avatar"
                      />
                    ) : (
                      <div className="overview-message-avatar-placeholder" aria-hidden="true">
                        {peerName.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div className="overview-message-text">
                      <div className="appt-title-row">
                        <strong>{peerName}</strong>
                        {isPatient && <VerifiedBadge isVerified={conv.doctor.isVerified} />}
                        {conv.unreadCount > 0 && (
                          <span className="chat-unread-badge">{conv.unreadCount}</span>
                        )}
                      </div>
                      <span className="overview-message-preview">
                        {conv.lastMessagePreview || 'Open conversation'}
                      </span>
                    </div>
                  </div>
                  {conv.lastMessageAt && (
                    <span className="overview-message-time">
                      {formatIstDateTime(conv.lastMessageAt)}
                    </span>
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
