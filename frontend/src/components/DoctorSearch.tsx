import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { LocationAutocompleteInput } from './LocationAutocompleteInput';
import {
  LocationDetectionError,
  OSM_ATTRIBUTION,
  SEARCH_RADII_KM,
  detectApproximateIpLocation,
  detectLocationWithOptionalAddress,
  type ApproximateIpLocationResult,
  type NormalizedLocation,
  type SearchRadiusKm,
} from '../services/locationService';

interface SearchFields {
  query: string;
  city: string;
  area: string;
  pinCode: string;
}

const INITIAL_FIELDS: SearchFields = {
  query: '',
  city: '',
  area: '',
  pinCode: '',
};

export function DoctorSearch() {
  const navigate = useNavigate();
  const [fields, setFields] = useState<SearchFields>(INITIAL_FIELDS);
  const [pinError, setPinError] = useState<string>('');
  const [locationQuery, setLocationQuery] = useState('');
  const [selectedLocation, setSelectedLocation] = useState<NormalizedLocation | null>(null);
  const [radiusKm, setRadiusKm] = useState<SearchRadiusKm>(10);
  const [detecting, setDetecting] = useState(false);
  const [detectingIp, setDetectingIp] = useState(false);
  const [locationError, setLocationError] = useState('');
  const [locationNotice, setLocationNotice] = useState('');
  const [canRetryHighAccuracy, setCanRetryHighAccuracy] = useState(false);
  const [showIpFallbackOption, setShowIpFallbackOption] = useState(false);
  const [pendingIpLocation, setPendingIpLocation] = useState<ApproximateIpLocationResult | null>(
    null,
  );
  const [locationSource, setLocationSource] = useState<'gps' | 'autocomplete' | 'ip' | null>(null);

  function updateField(name: keyof SearchFields, value: string) {
    setFields((prev) => ({ ...prev, [name]: value }));
    if (name === 'pinCode') {
      setPinError('');
    }
  }

  async function handleUseCurrentLocation(highAccuracy = false) {
    setDetecting(true);
    setLocationError('');
    setLocationNotice('');
    setCanRetryHighAccuracy(false);
    setPendingIpLocation(null);
    try {
      const result = await detectLocationWithOptionalAddress({ highAccuracy });
      setSelectedLocation(result.location);
      setLocationSource('gps');
      setShowIpFallbackOption(false);
      setLocationQuery(result.addressLookupFailed ? '' : result.location.address);
      if (!result.addressLookupFailed) {
        setFields((prev) => ({
          ...prev,
          city: result.location.city || prev.city,
          area: result.location.area || prev.area,
          pinCode: result.location.pinCode || prev.pinCode,
        }));
      }
      if (result.notice) {
        setLocationNotice(result.notice);
      }
      setPinError('');
    } catch (err) {
      if (err instanceof LocationDetectionError && err.code === 'TIMEOUT' && !highAccuracy) {
        setCanRetryHighAccuracy(true);
      }
      setShowIpFallbackOption(true);
      setLocationError(
        err instanceof Error
          ? err.message
          : 'Device location is currently unavailable. Please enter city or PIN manually.',
      );
    } finally {
      setDetecting(false);
    }
  }

  async function handleUseApproximateIpLocation() {
    setDetectingIp(true);
    setLocationError('');
    setLocationNotice('');
    try {
      const result = await detectApproximateIpLocation();
      setPendingIpLocation(result);
    } catch (err) {
      setLocationError(
        err instanceof Error
          ? err.message
          : 'Approximate internet location lookup failed. Please enter city or PIN manually.',
      );
    } finally {
      setDetectingIp(false);
    }
  }

  function handleConfirmIpLocation() {
    if (!pendingIpLocation) return;
    setSelectedLocation(pendingIpLocation.location);
    setLocationSource('ip');
    setLocationQuery(pendingIpLocation.location.city);
    setFields((prev) => ({
      ...prev,
      city: pendingIpLocation.location.city || prev.city,
      pinCode: pendingIpLocation.location.pinCode || prev.pinCode,
    }));
    setLocationNotice(pendingIpLocation.disclosure);
    setPendingIpLocation(null);
    setShowIpFallbackOption(false);
    setPinError('');
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedPin = fields.pinCode.trim();

    if (trimmedPin && !/^\d{6}$/.test(trimmedPin)) {
      setPinError('Please enter a valid 6-digit PIN code.');
      return;
    }

    setPinError('');
    const params = new URLSearchParams();
    if (fields.query.trim()) params.set('q', fields.query.trim());

    if (selectedLocation) {
      const qs = params.toString();
      navigate(`/doctors${qs ? `?${qs}` : ''}`, {
        state: { nearbyLocation: selectedLocation, radiusKm, locationSource },
      });
      return;
    }

    if (fields.city.trim()) params.set('city', fields.city.trim());
    if (fields.area.trim()) params.set('area', fields.area.trim());
    if (trimmedPin) params.set('pinCode', trimmedPin);

    const qs = params.toString();
    navigate(`/doctors${qs ? `?${qs}` : ''}`);
  }

  return (
    <section id="doctor-search" className="search-section" aria-label="Doctor search">
      <div className="container">
        <div className="search-panel">
          <div className="search-panel-header">
            <h2>Search for Approved Doctors</h2>
            <div className="location-btn-row">
              <button
                type="button"
                className="btn btn-outline btn-pill btn-sm location-gps-btn"
                onClick={() => void handleUseCurrentLocation(false)}
                disabled={detecting}
              >
                {detecting ? 'Detecting location...' : 'Use my current location'}
              </button>
              {canRetryHighAccuracy && !detecting && (
                <button
                  type="button"
                  className="btn btn-outline btn-pill btn-sm"
                  onClick={() => void handleUseCurrentLocation(true)}
                >
                  Retry with higher accuracy
                </button>
              )}
              {showIpFallbackOption && !detecting && (
                <button
                  type="button"
                  className="btn btn-outline btn-pill btn-sm"
                  onClick={() => void handleUseApproximateIpLocation()}
                  disabled={detectingIp}
                >
                  {detectingIp
                    ? 'Checking internet location...'
                    : 'Use approximate location from internet connection'}
                </button>
              )}
            </div>
          </div>

          {pendingIpLocation && (
            <div className="ip-confirm-card" role="region" aria-label="Confirm approximate IP location">
              <div className="ip-confirm-header">
                <span className="status-pill">Approximate IP-based location</span>
                <strong>Detected city: {pendingIpLocation.location.city}</strong>
              </div>
              <p className="ip-disclosure-text">{pendingIpLocation.disclosure}</p>
              <div className="location-btn-row">
                <button
                  type="button"
                  className="btn btn-primary btn-pill btn-sm"
                  onClick={handleConfirmIpLocation}
                >
                  Confirm &amp; Use This Location
                </button>
                <button
                  type="button"
                  className="btn-link-clear"
                  onClick={() => setPendingIpLocation(null)}
                >
                  Cancel / Enter manually
                </button>
              </div>
            </div>
          )}

          <div className="location-assist-row">
            <LocationAutocompleteInput
              id="home-location-suggest"
              label="Search Location (India)"
              placeholder="Type locality, city, or PIN (min 3 chars)"
              value={locationQuery}
              onChange={(val) => {
                setLocationQuery(val);
                if (selectedLocation) setSelectedLocation(null);
              }}
              onSelectLocation={(loc) => {
                setSelectedLocation(loc);
                setLocationSource('autocomplete');
                setPendingIpLocation(null);
                setLocationQuery(loc.address);
                setFields((prev) => ({
                  ...prev,
                  city: loc.city || prev.city,
                  area: loc.area || prev.area,
                  pinCode: loc.pinCode || prev.pinCode,
                }));
                setLocationError('');
                setPinError('');
              }}
            />

            {selectedLocation && (
              <div className="field-group">
                <label htmlFor="home-radius-select">Search Radius</label>
                <select
                  id="home-radius-select"
                  value={radiusKm}
                  onChange={(e) => setRadiusKm(Number(e.target.value) as SearchRadiusKm)}
                >
                  {SEARCH_RADII_KM.map((km) => (
                    <option key={km} value={km}>
                      Within {km} km
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {selectedLocation && (
            <div className="selected-location-bar">
              <span className="selected-location-text">
                <strong>
                  {locationSource === 'ip'
                    ? 'Approximate IP-based location:'
                    : 'Nearby Location:'}
                </strong>{' '}
                {[selectedLocation.area, selectedLocation.city, selectedLocation.pinCode]
                  .filter(Boolean)
                  .join(', ') || 'Current detected location'}
              </span>
              <button
                type="button"
                className="btn-link-clear"
                onClick={() => {
                  setSelectedLocation(null);
                  setLocationSource(null);
                  setLocationQuery('');
                  setLocationNotice('');
                }}
              >
                Use manual filters instead
              </button>
              <span className="osm-attribution-note">{OSM_ATTRIBUTION}</span>
            </div>
          )}

          {locationNotice && (
            <p className="form-feedback form-feedback--info" role="status">
              {locationNotice}
            </p>
          )}

          {locationError && (
            <p className="form-feedback form-feedback--error" role="alert">
              {locationError}
            </p>
          )}

          <form className="search-form" onSubmit={handleSubmit} noValidate>
            <div className="search-grid">
              <div className="field-group">
                <label htmlFor="search-query">Doctor Name</label>
                <input
                  id="search-query"
                  name="query"
                  type="text"
                  placeholder="Search by doctor name"
                  value={fields.query}
                  onChange={(e) => updateField('query', e.target.value)}
                />
              </div>

              <div className="field-group">
                <label htmlFor="search-city">City</label>
                <input
                  id="search-city"
                  name="city"
                  type="text"
                  placeholder="Enter city"
                  value={fields.city}
                  onChange={(e) => updateField('city', e.target.value)}
                />
              </div>

              <div className="field-group">
                <label htmlFor="search-area">Area / Locality</label>
                <input
                  id="search-area"
                  name="area"
                  type="text"
                  placeholder="Enter area or locality"
                  value={fields.area}
                  onChange={(e) => updateField('area', e.target.value)}
                />
              </div>

              <div className="field-group">
                <label htmlFor="search-pin">PIN Code</label>
                <input
                  id="search-pin"
                  name="pinCode"
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  placeholder="6-digit PIN"
                  value={fields.pinCode}
                  aria-invalid={Boolean(pinError)}
                  aria-describedby={pinError ? 'pin-error' : undefined}
                  onChange={(e) => updateField('pinCode', e.target.value)}
                />
              </div>

              <div className="search-submit-wrap">
                <button type="submit" className="btn btn-primary btn-block">
                  Search Doctors
                </button>
              </div>
            </div>

            {pinError && (
              <p id="pin-error" className="form-feedback form-feedback--error" role="alert">
                {pinError}
              </p>
            )}
          </form>
        </div>
      </div>
    </section>
  );
}
