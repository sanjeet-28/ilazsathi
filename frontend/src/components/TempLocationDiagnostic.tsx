/**
 * TEMPORARY DIAGNOSTIC COMPONENT — Remove after diagnosing device location behavior.
 *
 * Inspects raw browser `navigator.geolocation.getCurrentPosition()` output and
 * Photon reverse-geocoding results separately without persisting coordinates
 * or falling back to IP-based location.
 */
import { useState } from 'react';
import {
  OSM_ATTRIBUTION,
  reverseGeocodeRequest,
  type NormalizedLocation,
} from '../services/locationService';

interface DiagnosticSuccessState {
  latitude: number;
  longitude: number;
  accuracyMeters: number;
  timestampMs: number;
  permissionState: string;
  geolocationSupported: boolean;
  isSecureContext: boolean;
  photonStatus: 'pending' | 'success' | 'error';
  photonLocation: NormalizedLocation | null;
  photonError: string;
}

interface DiagnosticErrorState {
  errorType: 'UNSUPPORTED' | 'PERMISSION_DENIED' | 'POSITION_UNAVAILABLE' | 'TIMEOUT' | 'UNKNOWN';
  errorCode: number | null;
  browserMessage: string;
  permissionState: string;
  geolocationSupported: boolean;
  isSecureContext: boolean;
}

async function queryGeolocationPermissionState(): Promise<string> {
  if (typeof navigator === 'undefined' || !navigator.permissions?.query) {
    return 'Permissions API not supported';
  }
  try {
    const status = await navigator.permissions.query({ name: 'geolocation' });
    return status.state;
  } catch {
    return 'Unable to query permission state';
  }
}

function classifyGeolocationError(
  code: number,
): DiagnosticErrorState['errorType'] {
  if (code === 1) return 'PERMISSION_DENIED';
  if (code === 2) return 'POSITION_UNAVAILABLE';
  if (code === 3) return 'TIMEOUT';
  return 'UNKNOWN';
}

export function TempLocationDiagnostic() {
  const [loading, setLoading] = useState(false);
  const [successData, setSuccessData] = useState<DiagnosticSuccessState | null>(null);
  const [errorData, setErrorData] = useState<DiagnosticErrorState | null>(null);

  async function handleInspectLocation() {
    setLoading(true);
    setSuccessData(null);
    setErrorData(null);

    const geolocationSupported =
      typeof navigator !== 'undefined' && Boolean(navigator.geolocation);
    const isSecureContext =
      typeof window !== 'undefined' ? Boolean(window.isSecureContext) : false;
    const permissionState = await queryGeolocationPermissionState();

    if (!geolocationSupported) {
      setErrorData({
        errorType: 'UNSUPPORTED',
        errorCode: null,
        browserMessage: 'navigator.geolocation is not available in this browser.',
        permissionState,
        geolocationSupported,
        isSecureContext,
      });
      setLoading(false);
      return;
    }

    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const lat = position.coords.latitude;
        const lon = position.coords.longitude;
        const accuracyMeters = position.coords.accuracy;
        const timestampMs = position.timestamp;

        const latestPermission = await queryGeolocationPermissionState();

        // Show raw device coordinates immediately, even before/if Photon succeeds
        const initialSuccess: DiagnosticSuccessState = {
          latitude: lat,
          longitude: lon,
          accuracyMeters,
          timestampMs,
          permissionState: latestPermission,
          geolocationSupported,
          isSecureContext,
          photonStatus: 'pending',
          photonLocation: null,
          photonError: '',
        };
        setSuccessData(initialSuccess);
        setLoading(false);

        try {
          const { location } = await reverseGeocodeRequest(lat, lon);
          setSuccessData((prev) =>
            prev
              ? {
                  ...prev,
                  photonStatus: 'success',
                  photonLocation: location,
                  photonError: '',
                }
              : prev,
          );
        } catch (err) {
          setSuccessData((prev) =>
            prev
              ? {
                  ...prev,
                  photonStatus: 'error',
                  photonLocation: null,
                  photonError:
                    err instanceof Error
                      ? err.message
                      : 'Photon reverse-geocoding failed.',
                }
              : prev,
          );
        }
      },
      async (err) => {
        const latestPermission = await queryGeolocationPermissionState();
        setErrorData({
          errorType: classifyGeolocationError(err.code),
          errorCode: err.code,
          browserMessage: err.message || '(No browser error message provided)',
          permissionState: latestPermission,
          geolocationSupported,
          isSecureContext,
        });
        setLoading(false);
      },
      {
        enableHighAccuracy: true,
        timeout: 30000,
        maximumAge: 0,
      },
    );
  }

  return (
    <div className="temp-diagnostic-wrap">
      <div className="temp-diagnostic-trigger-row">
        <button
          type="button"
          className="btn btn-outline btn-pill btn-sm temp-diagnostic-btn"
          onClick={() => void handleInspectLocation()}
          disabled={loading}
        >
          {loading ? 'Reading device GPS (up to 30s)...' : 'View My Current Location'}
        </button>
        {(successData || errorData) && (
          <button
            type="button"
            className="btn-link-clear"
            onClick={() => {
              setSuccessData(null);
              setErrorData(null);
            }}
          >
            Close diagnostic
          </button>
        )}
      </div>

      {successData && (
        <div
          className="temp-diagnostic-panel"
          role="region"
          aria-label="Temporary Location Diagnostic"
        >
          <div className="temp-diagnostic-header">
            <span className="temp-diagnostic-badge">Temporary Diagnostic</span>
            <strong>Device Geolocation Result</strong>
          </div>

          <div className="temp-diagnostic-section">
            <h4>1. Device-Provided Coordinates (navigator.geolocation)</h4>
            <dl className="temp-diagnostic-grid">
              <div>
                <dt>Latitude</dt>
                <dd>{successData.latitude}</dd>
              </div>
              <div>
                <dt>Longitude</dt>
                <dd>{successData.longitude}</dd>
              </div>
              <div>
                <dt>GPS Accuracy</dt>
                <dd>{Math.round(successData.accuracyMeters)} metres</dd>
              </div>
              <div>
                <dt>Detection Timestamp</dt>
                <dd>{new Date(successData.timestampMs).toLocaleString()}</dd>
              </div>
              <div>
                <dt>Permission Status</dt>
                <dd>{successData.permissionState}</dd>
              </div>
              <div>
                <dt>Secure Context</dt>
                <dd>{successData.isSecureContext ? 'Yes (HTTPS / localhost)' : 'No'}</dd>
              </div>
            </dl>
          </div>

          <div className="temp-diagnostic-section">
            <h4>2. Approximate Address from Photon (Reverse Geocoding)</h4>
            {successData.photonStatus === 'pending' && (
              <p className="field-hint">Looking up address via Photon...</p>
            )}
            {successData.photonStatus === 'error' && (
              <p className="form-feedback form-feedback--error" role="alert">
                Photon reverse-geocoding failed: {successData.photonError} (Raw device
                coordinates above are unaffected.)
              </p>
            )}
            {successData.photonStatus === 'success' && successData.photonLocation && (
              <>
                <dl className="temp-diagnostic-grid">
                  <div>
                    <dt>Address</dt>
                    <dd>{successData.photonLocation.address || '—'}</dd>
                  </div>
                  <div>
                    <dt>Locality / Area</dt>
                    <dd>{successData.photonLocation.area || '—'}</dd>
                  </div>
                  <div>
                    <dt>City</dt>
                    <dd>{successData.photonLocation.city || '—'}</dd>
                  </div>
                  <div>
                    <dt>State</dt>
                    <dd>{successData.photonLocation.state || '—'}</dd>
                  </div>
                  <div>
                    <dt>PIN Code</dt>
                    <dd>{successData.photonLocation.pinCode || '—'}</dd>
                  </div>
                </dl>
                <p className="osm-attribution-note">{OSM_ATTRIBUTION}</p>
              </>
            )}
          </div>
        </div>
      )}

      {errorData && (
        <div
          className="temp-diagnostic-panel temp-diagnostic-panel--error"
          role="region"
          aria-label="Temporary Location Diagnostic Error"
        >
          <div className="temp-diagnostic-header">
            <span className="temp-diagnostic-badge">Temporary Diagnostic</span>
            <strong>Device Geolocation Failed ({errorData.errorType})</strong>
          </div>
          <dl className="temp-diagnostic-grid">
            <div>
              <dt>Geolocation Error Code</dt>
              <dd>{errorData.errorCode !== null ? String(errorData.errorCode) : 'N/A (Unsupported)'}</dd>
            </div>
            <div>
              <dt>Browser Error Message</dt>
              <dd>{errorData.browserMessage}</dd>
            </div>
            <div>
              <dt>Permission Status</dt>
              <dd>{errorData.permissionState}</dd>
            </div>
            <div>
              <dt>Geolocation Supported</dt>
              <dd>{errorData.geolocationSupported ? 'Yes' : 'No'}</dd>
            </div>
            <div>
              <dt>Secure Context</dt>
              <dd>{errorData.isSecureContext ? 'Yes (HTTPS / localhost)' : 'No'}</dd>
            </div>
          </dl>
        </div>
      )}
    </div>
  );
}
