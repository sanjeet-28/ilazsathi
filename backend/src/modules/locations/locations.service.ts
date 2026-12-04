import { AppError } from '../../utils/errors.js';
import { isValidLatitude, isValidLongitude } from '../../utils/geo.js';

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

interface PhotonProperties {
  name?: string;
  street?: string;
  housenumber?: string;
  locality?: string;
  suburb?: string;
  district?: string;
  city?: string;
  town?: string;
  village?: string;
  county?: string;
  state_district?: string;
  state?: string;
  postcode?: string;
  country?: string;
  countrycode?: string;
}

interface PhotonFeature {
  type?: string;
  geometry?: {
    type?: string;
    coordinates?: [number, number];
  };
  properties?: PhotonProperties;
}

interface PhotonResponse {
  features?: PhotonFeature[];
}

interface CacheEntry<T> {
  expiresAt: number;
  value: T;
}

export interface LocationServiceOptions {
  baseUrl?: string;
  timeoutMs?: number;
  maxRetries?: number;
  cacheTtlMs?: number;
  maxCacheEntries?: number;
  fetchFn?: typeof fetch;
}

const DEFAULT_PHOTON_BASE_URL = 'https://photon.komoot.io';
const DEFAULT_TIMEOUT_MS = 10_000;
const DEFAULT_MAX_RETRIES = 1;
const DEFAULT_CACHE_TTL_MS = 10 * 60 * 1000;
const DEFAULT_MAX_CACHE_ENTRIES = 500;
const MAX_SUGGESTIONS = 6;
const PHOTON_FETCH_LIMIT = 15;

export function isIndianPhotonFeature(props?: PhotonProperties): boolean {
  if (!props) return false;
  if (typeof props.countrycode === 'string' && props.countrycode.trim().length > 0) {
    return props.countrycode.trim().toUpperCase() === 'IN';
  }
  if (typeof props.country === 'string' && props.country.trim().length > 0) {
    return props.country.trim().toLowerCase() === 'india';
  }
  return false;
}

function extractIndianPinCode(postcode?: string): string {
  if (!postcode) return '';
  const match = postcode.match(/\b(\d{6})\b/);
  return match?.[1] ?? '';
}

function normalizePhotonFeature(feature: PhotonFeature): NormalizedLocation | null {
  const props = feature.properties;
  const coords = feature.geometry?.coordinates;
  if (!props || !Array.isArray(coords) || coords.length < 2) {
    return null;
  }
  if (!isIndianPhotonFeature(props)) {
    return null;
  }

  const lon = Number(coords[0]);
  const lat = Number(coords[1]);
  if (!isValidLatitude(lat) || !isValidLongitude(lon)) {
    return null;
  }

  const city = (
    props.city ||
    props.town ||
    props.village ||
    props.state_district ||
    props.county ||
    ''
  ).trim();

  const rawArea = (
    props.suburb ||
    props.locality ||
    props.district ||
    (props.name && props.name.trim().toLowerCase() !== city.toLowerCase() ? props.name : '') ||
    props.street ||
    ''
  ).trim();

  const state = (props.state || '').trim();
  const pinCode = extractIndianPinCode(props.postcode);

  const streetPart = [props.housenumber, props.street]
    .filter((v): v is string => Boolean(v && v.trim()))
    .join(' ')
    .trim();

  const namePart = props.name?.trim() ?? '';
  const addressParts: string[] = [];
  const seen = new Set<string>();
  const pushUnique = (part: string) => {
    const clean = part.trim();
    if (!clean) return;
    const key = clean.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    addressParts.push(clean);
  };

  pushUnique(namePart);
  pushUnique(streetPart);
  pushUnique(rawArea);
  pushUnique(city);
  pushUnique(state);
  pushUnique(pinCode);

  const address = addressParts.join(', ') || city || state || 'India';

  return {
    address,
    area: rawArea || city,
    city,
    state,
    pinCode,
    coordinates: {
      latitude: Math.round(lat * 1_000_000) / 1_000_000,
      longitude: Math.round(lon * 1_000_000) / 1_000_000,
    },
  };
}

export class LocationsService {
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly maxRetries: number;
  private readonly cacheTtlMs: number;
  private readonly maxCacheEntries: number;
  private readonly fetchFn: typeof fetch;
  private readonly suggestCache = new Map<string, CacheEntry<NormalizedLocation[]>>();
  private readonly reverseCache = new Map<string, CacheEntry<NormalizedLocation>>();

  constructor(options: LocationServiceOptions = {}) {
    this.baseUrl = (options.baseUrl ?? DEFAULT_PHOTON_BASE_URL).replace(/\/+$/, '');
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.maxRetries = options.maxRetries ?? DEFAULT_MAX_RETRIES;
    this.cacheTtlMs = options.cacheTtlMs ?? DEFAULT_CACHE_TTL_MS;
    this.maxCacheEntries = options.maxCacheEntries ?? DEFAULT_MAX_CACHE_ENTRIES;
    this.fetchFn = options.fetchFn ?? fetch;
  }

  private getCached<T>(cache: Map<string, CacheEntry<T>>, key: string): T | null {
    const entry = cache.get(key);
    if (!entry) return null;
    if (Date.now() >= entry.expiresAt) {
      cache.delete(key);
      return null;
    }
    return entry.value;
  }

  private setCached<T>(cache: Map<string, CacheEntry<T>>, key: string, value: T): void {
    if (cache.size >= this.maxCacheEntries) {
      const oldestKey = cache.keys().next().value;
      if (oldestKey !== undefined) {
        cache.delete(oldestKey);
      }
    }
    cache.set(key, {
      expiresAt: Date.now() + this.cacheTtlMs,
      value,
    });
  }

  private async fetchPhotonJsonOnce(url: string): Promise<{
    data?: PhotonResponse;
    retryableError?: AppError;
  }> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const response = await this.fetchFn(url, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          'User-Agent': 'ilajsathi-api/1.0 (+https://ilajsathi.com)',
        },
        signal: controller.signal,
      });

      if (!response.ok) {
        const isTransient = response.status === 429 || response.status >= 500;
        const err = new AppError(
          503,
          'Address lookup is temporarily unavailable. Please enter your city or PIN code manually.',
          'LOCATION_PROVIDER_UNAVAILABLE',
        );
        if (isTransient) {
          return { retryableError: err };
        }
        throw err;
      }

      const data = (await response.json()) as PhotonResponse;
      return { data };
    } catch (err) {
      if (err instanceof AppError) {
        throw err;
      }
      const isTimeout =
        (err instanceof DOMException && err.name === 'AbortError') ||
        (err instanceof Error && err.name === 'AbortError');
      return {
        retryableError: isTimeout
          ? new AppError(
              504,
              'Address lookup timed out. Please enter your city or PIN code manually.',
              'LOCATION_PROVIDER_TIMEOUT',
            )
          : new AppError(
              503,
              'Address lookup is temporarily unavailable. Please enter your city or PIN code manually.',
              'LOCATION_PROVIDER_UNAVAILABLE',
            ),
      };
    } finally {
      clearTimeout(timer);
    }
  }

  private async fetchPhotonJson(url: string): Promise<PhotonResponse> {
    let lastError: AppError | undefined;
    for (let attempt = 0; attempt <= this.maxRetries; attempt += 1) {
      const outcome = await this.fetchPhotonJsonOnce(url);
      if (outcome.data) {
        return outcome.data;
      }
      lastError = outcome.retryableError;
    }

    throw (
      lastError ??
      new AppError(
        503,
        'Address lookup is temporarily unavailable. Please enter your city or PIN code manually.',
        'LOCATION_PROVIDER_UNAVAILABLE',
      )
    );
  }

  async suggestLocations(query: string): Promise<NormalizedLocation[]> {
    const trimmed = query.trim();
    const cacheKey = trimmed.toLowerCase();
    const cached = this.getCached(this.suggestCache, cacheKey);
    if (cached) {
      return cached;
    }

    const url = `${this.baseUrl}/api/?q=${encodeURIComponent(trimmed)}&limit=${PHOTON_FETCH_LIMIT}&lang=en`;
    const data = await this.fetchPhotonJson(url);
    const features = Array.isArray(data.features) ? data.features : [];

    const suggestions: NormalizedLocation[] = [];
    const seen = new Set<string>();
    for (const feature of features) {
      const normalized = normalizePhotonFeature(feature);
      if (!normalized) continue;
      const dedupeKey = `${normalized.address.toLowerCase()}|${normalized.pinCode}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);
      suggestions.push(normalized);
      if (suggestions.length >= MAX_SUGGESTIONS) {
        break;
      }
    }

    this.setCached(this.suggestCache, cacheKey, suggestions);
    return suggestions;
  }

  async reverseGeocode(lat: number, lon: number): Promise<NormalizedLocation> {
    if (!isValidLatitude(lat) || !isValidLongitude(lon)) {
      throw new AppError(400, 'Invalid coordinates provided', 'INVALID_COORDINATES');
    }

    const cacheKey = `${lat.toFixed(4)},${lon.toFixed(4)}`;
    const cached = this.getCached(this.reverseCache, cacheKey);
    if (cached) {
      return cached;
    }

    const url = `${this.baseUrl}/reverse?lat=${encodeURIComponent(String(lat))}&lon=${encodeURIComponent(String(lon))}&lang=en`;
    const data = await this.fetchPhotonJson(url);
    const features = Array.isArray(data.features) ? data.features : [];

    for (const feature of features) {
      const normalized = normalizePhotonFeature(feature);
      if (normalized) {
        this.setCached(this.reverseCache, cacheKey, normalized);
        return normalized;
      }
    }

    throw new AppError(
      404,
      'No supported Indian location found for these coordinates. Please enter your city or PIN code manually.',
      'LOCATION_NOT_FOUND',
    );
  }
}
