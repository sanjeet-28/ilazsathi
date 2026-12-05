import type { SpecializationDto } from '../types/auth';

/**
 * Single frontend reference list for specializations when backend data is loading/offline.
 * Matches backend/prisma/seed.ts INITIAL_SPECIALIZATIONS.
 */
export const DEFAULT_SPECIALIZATIONS: SpecializationDto[] = [
  { id: 'general-physician', name: 'General Physician', slug: 'general-physician' },
  { id: 'cardiology', name: 'Cardiology', slug: 'cardiology' },
  { id: 'dermatology', name: 'Dermatology', slug: 'dermatology' },
  { id: 'dentistry', name: 'Dentistry', slug: 'dentistry' },
  { id: 'paediatrics', name: 'Paediatrics', slug: 'paediatrics' },
  { id: 'orthopaedics', name: 'Orthopaedics', slug: 'orthopaedics' },
  { id: 'gynaecology', name: 'Gynaecology', slug: 'gynaecology' },
  { id: 'ophthalmology', name: 'Ophthalmology', slug: 'ophthalmology' },
  { id: 'others', name: 'Others', slug: 'others' },
];

export const SPECIALITY_SUMMARIES: Record<string, string> = {
  'general-physician': 'For everyday health concerns and primary care',
  cardiology: 'Heart care, blood pressure, and preventive screening',
  dermatology: 'Skin, hair, and nail consultations',
  dentistry: 'Dental care, oral hygiene, and check-ups',
  paediatrics: 'Care for infants, children, and adolescents',
  orthopaedics: 'Bone, joint, muscle, and mobility care',
  gynaecology: "Women's health and maternity guidance",
  ophthalmology: 'Vision check-ups and eye care consultations',
  others: 'Other medical specialities and general consultations',
};
