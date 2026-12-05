import assert from 'node:assert/strict';
import test from 'node:test';
import { getNotificationTargetUrl } from '../src/services/notificationsService.ts';

test('getNotificationTargetUrl routes each role to the appropriate deep-link page', () => {
  assert.equal(
    getNotificationTargetUrl('PATIENT', 'Appointment', 'a1'),
    '/patient/dashboard?section=appointments',
  );
  assert.equal(getNotificationTargetUrl('PATIENT', 'Conversation', 'c1'), '/messages/c1');
  assert.equal(getNotificationTargetUrl('PATIENT', 'SupportTicket', 't1'), '/support/t1');

  assert.equal(
    getNotificationTargetUrl('DOCTOR', 'DoctorProfile', 'd1'),
    '/doctor/dashboard?section=verification',
  );
  assert.equal(
    getNotificationTargetUrl('DOCTOR', 'Appointment', 'a1'),
    '/doctor/dashboard?section=appointments',
  );

  assert.equal(
    getNotificationTargetUrl('ADMIN', 'SupportTicket', 't1'),
    '/admin/dashboard?tab=support',
  );
  assert.equal(
    getNotificationTargetUrl('ADMIN', 'Conversation', 'c1'),
    '/admin/dashboard?tab=moderation',
  );
  assert.equal(
    getNotificationTargetUrl('ADMIN', 'DoctorProfile', 'd1'),
    '/admin/dashboard?tab=doctors',
  );
});
