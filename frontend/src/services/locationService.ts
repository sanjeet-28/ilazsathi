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

export function detectCurrentBrowserCoordinates(): Promise<{
  latitude: number;
  longitude: number;
}> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(
        new Error(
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
            new Error(
              'Location permission was denied. You can still search manually by city, area, or PIN code.',
            ),
          );
          return;
        }
        if (err.code === err.TIMEOUT) {
          reject(
            new Error(
              'Location detection timed out. Please try again or enter your city or PIN code manually.',
            ),
          );
          return;
        }
        reject(
          new Error(
            'Unable to detect your current position. Please enter your city or PIN code manually.',
          ),
        );
      },
      {
        enableHighAccuracy: false,
        timeout: 10000,
        maximumAge: 60000,
      },
    );
  });
}
