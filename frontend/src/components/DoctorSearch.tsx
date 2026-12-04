import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { LocationAutocompleteInput } from './LocationAutocompleteInput';
import {
  OSM_ATTRIBUTION,
  SEARCH_RADII_KM,
  detectCurrentBrowserCoordinates,
  reverseGeocodeRequest,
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
  const [locationError, setLocationError] = useState('');

  function updateField(name: keyof SearchFields, value: string) {
    setFields((prev) => ({ ...prev, [name]: value }));
    if (name === 'pinCode') {
      setPinError('');
    }
  }

  async function handleUseCurrentLocation() {
    setDetecting(true);
    setLocationError('');
    try {
      const coords = await detectCurrentBrowserCoordinates();
      const { location } = await reverseGeocodeRequest(coords.latitude, coords.longitude);
      setSelectedLocation(location);
      setLocationQuery(location.address);
      setFields((prev) => ({
        ...prev,
        city: location.city || prev.city,
        area: location.area || prev.area,
        pinCode: location.pinCode || prev.pinCode,
      }));
      setPinError('');
    } catch (err) {
      setLocationError(
        err instanceof Error
          ? err.message
          : 'Unable to detect your current location. Please enter city or PIN manually.',
      );
    } finally {
      setDetecting(false);
    }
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
        state: { nearbyLocation: selectedLocation, radiusKm },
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
            <button
              type="button"
              className="btn btn-outline btn-pill btn-sm location-gps-btn"
              onClick={handleUseCurrentLocation}
              disabled={detecting}
            >
              {detecting ? 'Detecting location...' : 'Use my current location'}
            </button>
          </div>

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
                <strong>Nearby Location:</strong>{' '}
                {[selectedLocation.area, selectedLocation.city, selectedLocation.pinCode]
                  .filter(Boolean)
                  .join(', ')}
              </span>
              <button
                type="button"
                className="btn-link-clear"
                onClick={() => {
                  setSelectedLocation(null);
                  setLocationQuery('');
                }}
              >
                Use manual filters instead
              </button>
              <span className="osm-attribution-note">{OSM_ATTRIBUTION}</span>
            </div>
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
