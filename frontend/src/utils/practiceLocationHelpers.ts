import type { NormalizedLocation } from '../services/locationService';

export interface PracticeAddressFields {
  city: string;
  area: string;
  pinCode: string;
}

export interface PracticeLocationSelectionResult {
  addressText: string;
  fields: PracticeAddressFields;
  latitude: number;
  longitude: number;
}

/**
 * Normalizes a selected Photon autocomplete suggestion into practice form fields
 * and internal coordinates.
 */
export function applyPracticeLocationSuggestion(
  loc: NormalizedLocation,
): PracticeLocationSelectionResult {
  return {
    addressText: loc.address,
    fields: {
      city: loc.city,
      area: loc.area,
      pinCode: loc.pinCode,
    },
    latitude: loc.coordinates.latitude,
    longitude: loc.coordinates.longitude,
  };
}

/**
 * Returns true when a manual edit to City, Area, or PIN Code invalidates
 * previously selected autocomplete coordinates.
 *
 * If the autocomplete result had an empty PIN code and the doctor only fills
 * in the missing PIN code without changing City or Area, existing coordinates
 * remain valid for that locality.
 */
export function shouldClearCoordinatesOnAddressEdit(
  autoFilled: PracticeAddressFields | null,
  editedField: keyof PracticeAddressFields,
  nextValue: string,
): boolean {
  if (!autoFilled) {
    return true;
  }
  if (editedField === 'pinCode' && autoFilled.pinCode === '') {
    return false;
  }
  return nextValue !== autoFilled[editedField];
}
