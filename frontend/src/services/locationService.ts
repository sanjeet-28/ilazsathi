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
export const OSM_SHORT_ATTRIBUTION = '© OpenStreetMap';
export const OSM_COPYRIGHT_URL = 'https://www.openstreetmap.org/copyright';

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

export interface ApproximateIpLocationResult {
  location: NormalizedLocation;
  source: 'ip';
  disclosure: string;
}

const IP_LOCATION_ENDPOINT = 'https://ipwho.is/';
const IP_LOCATION_CACHE_TTL_MS = 5 * 60 * 1000;
const IP_LOCATION_TIMEOUT_MS = 8000;

let cachedIpLocation: {
  expiresAt: number;
  value: ApproximateIpLocationResult;
} | null = null;

export function clearApproximateIpLocationCache(): void {
  cachedIpLocation = null;
}

interface IpWhoIsResponse {
  success?: unknown;
  country_code?: unknown;
  city?: unknown;
  region?: unknown;
  postal?: unknown;
  latitude?: unknown;
  longitude?: unknown;
  message?: unknown;
}

/**
 * Fetches approximate IP-based location from ipwho.is ONLY when explicitly triggered by the user.
 * Cached in memory only (never persisted) and validated for India (country_code === 'IN').
 */
export async function detectApproximateIpLocation(
  fetchFn: typeof fetch = fetch,
): Promise<ApproximateIpLocationResult> {
  if (cachedIpLocation && Date.now() < cachedIpLocation.expiresAt) {
    return cachedIpLocation.value;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), IP_LOCATION_TIMEOUT_MS);

  try {
    const response = await fetchFn(IP_LOCATION_ENDPOINT, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
      },
      signal: controller.signal,
    });

    if (response.status === 429) {
      throw new Error(
        'Approximate location service rate limit reached. Please wait a moment or enter your city or PIN code manually.',
      );
    }

    if (!response.ok) {
      throw new Error(
        'Approximate internet location lookup is temporarily unavailable. Please enter your city or PIN code manually.',
      );
    }

    const data = (await response.json()) as IpWhoIsResponse;
    if (data.success !== true) {
      throw new Error(
        'Unable to determine approximate location from your internet connection. Please enter your city or PIN code manually.',
      );
    }

    const countryCode =
      typeof data.country_code === 'string' ? data.country_code.trim().toUpperCase() : '';
    if (countryCode !== 'IN') {
      throw new Error(
        'Approximate internet location is outside India or unsupported. Please enter your city or PIN code manually.',
      );
    }

    const city = typeof data.city === 'string' ? data.city.trim() : '';
    const lat = typeof data.latitude === 'number' ? data.latitude : Number.NaN;
    const lon = typeof data.longitude === 'number' ? data.longitude : Number.NaN;

    if (
      !city ||
      !Number.isFinite(lat) ||
      lat < -90 ||
      lat > 90 ||
      !Number.isFinite(lon) ||
      lon < -180 ||
      lon > 180
    ) {
      throw new Error(
        'Approximate internet location returned incomplete data. Please enter your city or PIN code manually.',
      );
    }

    const region = typeof data.region === 'string' ? data.region.trim() : '';
    const postal = typeof data.postal === 'string' ? data.postal.trim() : '';
    const pinCode = /^\d{6}$/.test(postal) ? postal : '';

    const result: ApproximateIpLocationResult = {
      location: {
        address: [city, region, pinCode].filter(Boolean).join(', '),
        area: '',
        city,
        state: region,
        pinCode,
        coordinates: {
          latitude: Math.round(lat * 1_000_000) / 1_000_000,
          longitude: Math.round(lon * 1_000_000) / 1_000_000,
        },
      },
      source: 'ip',
      disclosure:
        'Approximate IP-based location (not GPS). Internet-based location may be inaccurate—please confirm your city before searching.',
    };

    cachedIpLocation = {
      expiresAt: Date.now() + IP_LOCATION_CACHE_TTL_MS,
      value: result,
    };

    return result;
  } catch (err) {
    if (
      (err instanceof DOMException && err.name === 'AbortError') ||
      (err instanceof Error && err.name === 'AbortError')
    ) {
      throw new Error(
        'Approximate internet location lookup timed out. Please enter your city or PIN code manually.',
      );
    }
    if (err instanceof Error) {
      throw err;
    }
    throw new Error(
      'Approximate internet location lookup failed. Please enter your city or PIN code manually.',
    );
  } finally {
    clearTimeout(timer);
  }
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
