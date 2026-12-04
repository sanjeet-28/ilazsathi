import { apiFetch } from './apiClient';

export interface NormalizedLocation {
  address: string;
  area: string;
  city: string;
  state: string;
  pinCode: string;
  coordinates: {
    latitude: number;
    longitude: number;
  };
}

export type SearchRadiusKm = 5 | 10 | 25 | 50;

export const SEARCH_RADII_KM: SearchRadiusKm[] = [5, 10, 25, 50];

export const OSM_ATTRIBUTION = 'Location data © OpenStreetMap contributors via Photon';

export type LocationDetectionErrorCode =
  | 'UNSUPPORTED'
  | 'PERMISSION_DENIED'
  | 'TIMEOUT'
  | 'POSITION_UNAVAILABLE';

export class LocationDetectionError extends Error {
  readonly code: LocationDetectionErrorCode;

  constructor(code: LocationDetectionErrorCode, message: string) {
    super(message);
    this.name = 'LocationDetectionError';
    this.code = code;
  }
}

export interface DetectedLocationResult {
  location: NormalizedLocation;
  addressLookupFailed: boolean;
  notice: string | null;
}

export async function suggestLocationsRequest(
  query: string,
  signal?: AbortSignal,
): Promise<{ suggestions: NormalizedLocation[]; attribution: string }> {
  const res = await apiFetch<{
    success: boolean;
    data: { suggestions: NormalizedLocation[]; attribution: string };
  }>(`/locations/suggest?q=${encodeURIComponent(query)}`, {
    skipAuth: true,
    skipRetry: true,
    signal,
  });
  return res.data;
}

export async function reverseGeocodeRequest(
  lat: number,
  lon: number,
): Promise<{ location: NormalizedLocation; attribution: string }> {
  const res = await apiFetch<{
    success: boolean;
    data: { location: NormalizedLocation; attribution: string };
  }>(
    `/locations/reverse?lat=${encodeURIComponent(String(lat))}&lon=${encodeURIComponent(String(lon))}`,
    {
      skipAuth: true,
      skipRetry: true,
    },
  );
  return res.data;
}

export function detectCurrentBrowserCoordinates(options?: {
  highAccuracy?: boolean;
}): Promise<{
  latitude: number;
  longitude: number;
}> {
  const highAccuracy = Boolean(options?.highAccuracy);
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(
        new LocationDetectionError(
          'UNSUPPORTED',
          'Browser location detection is not supported on this device. Please enter your city or PIN code manually.',
        ),
      );
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        resolve({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
        });
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          reject(
            new LocationDetectionError(
              'PERMISSION_DENIED',
              'Location permission was denied. Please allow location access in your browser or enter your city, area, or PIN code manually.',
            ),
          );
          return;
        }
        if (err.code === err.TIMEOUT) {
          reject(
            new LocationDetectionError(
              'TIMEOUT',
              'Location detection timed out. You can retry with higher accuracy or enter your city or PIN code manually.',
            ),
          );
          return;
        }
        reject(
          new LocationDetectionError(
            'POSITION_UNAVAILABLE',
            'Device location is currently unavailable. Please enter your city, area, or PIN code manually.',
          ),
        );
      },
      {
        enableHighAccuracy: highAccuracy,
        timeout: 20000,
        maximumAge: highAccuracy ? 0 : 60000,
      },
    );
  });
}

/**
 * Detects browser coordinates and attempts Photon reverse-geocoding.
 * If reverse-geocoding fails, coordinates are preserved so nearby doctor search still works.
 */
export async function detectLocationWithOptionalAddress(options?: {
  highAccuracy?: boolean;
}): Promise<DetectedLocationResult> {
  const coords = await detectCurrentBrowserCoordinates(options);
  try {
    const { location } = await reverseGeocodeRequest(coords.latitude, coords.longitude);
    return {
      location,
      addressLookupFailed: false,
      notice: null,
    };
  } catch {
    return {
      location: {
        address: 'Current detected location',
        area: '',
        city: '',
        state: '',
        pinCode: '',
        coordinates: coords,
      },
      addressLookupFailed: true,
      notice:
        "Your location was detected, but we couldn't retrieve the address. You can still search nearby doctors or enter your city manually.",
    };
  }
}
