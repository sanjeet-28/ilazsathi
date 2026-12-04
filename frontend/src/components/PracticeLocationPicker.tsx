import { useState } from 'react';
import { LocationAutocompleteInput } from './LocationAutocompleteInput';
import {
  OSM_ATTRIBUTION,
  detectCurrentBrowserCoordinates,
  reverseGeocodeRequest,
  type NormalizedLocation,
} from '../services/locationService';

export interface PracticeLocationPickerProps {
  idPrefix: string;
  practiceLatitude: number | null;
  practiceLongitude: number | null;
  clinicConfirmed: boolean;
  onFillAddress: (patch: { city?: string; area?: string; pinCode?: string }) => void;
  onChangeCoordinates: (lat: number | null, lon: number | null, confirmed: boolean) => void;
  onChangeConfirmed: (confirmed: boolean) => void;
}

export function PracticeLocationPicker({
  idPrefix,
  practiceLatitude,
  practiceLongitude,
  clinicConfirmed,
  onFillAddress,
  onChangeCoordinates,
  onChangeConfirmed,
}: PracticeLocationPickerProps) {
  const [searchText, setSearchText] = useState('');
  const [detecting, setDetecting] = useState(false);
  const [error, setError] = useState('');
  const [sourceLabel, setSourceLabel] = useState<'autocomplete' | 'gps' | null>(null);

  const hasCoordinates = practiceLatitude !== null && practiceLongitude !== null;

  function applyLocation(loc: NormalizedLocation, source: 'autocomplete' | 'gps') {
    onFillAddress({
      ...(loc.city ? { city: loc.city } : {}),
      ...(loc.area ? { area: loc.area } : {}),
      ...(loc.pinCode ? { pinCode: loc.pinCode } : {}),
    });
    setSearchText(loc.address);
    setSourceLabel(source);
    setError('');
    // Autocomplete selection is an explicit choice; GPS requires explicit checkbox confirmation.
    onChangeCoordinates(
      loc.coordinates.latitude,
      loc.coordinates.longitude,
      source === 'autocomplete',
    );
  }

  async function handleDetectGps() {
    setDetecting(true);
    setError('');
    try {
      const coords = await detectCurrentBrowserCoordinates();
      const { location } = await reverseGeocodeRequest(coords.latitude, coords.longitude);
      applyLocation(location, 'gps');
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to detect location. Please search or enter city, area, and PIN manually.',
      );
    } finally {
      setDetecting(false);
    }
  }

  return (
    <div className="practice-location-box">
      <div className="practice-location-header">
        <div>
          <span className="field-label">Clinic / Practice Location Helper (Optional)</span>
          <p className="field-hint">
            Search your clinic address or detect it via GPS to appear in nearby doctor searches.
            Exact coordinates are never shown publicly.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-outline btn-pill btn-sm location-gps-btn"
          onClick={handleDetectGps}
          disabled={detecting}
        >
          {detecting ? 'Detecting...' : 'Detect clinic via GPS'}
        </button>
      </div>

      <LocationAutocompleteInput
        id={`${idPrefix}-practice-autocomplete`}
        placeholder="Search clinic locality, area, or city (min 3 chars)"
        value={searchText}
        onChange={setSearchText}
        onSelectLocation={(loc) => applyLocation(loc, 'autocomplete')}
      />

      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}

      {hasCoordinates && (
        <div className="practice-coords-status">
          <div className="practice-coords-row">
            <span className="status-pill">
              Practice coordinates ready ({practiceLatitude.toFixed(4)}, {practiceLongitude.toFixed(4)})
            </span>
            <button
              type="button"
              className="btn-link-clear"
              onClick={() => {
                onChangeCoordinates(null, null, false);
                setSourceLabel(null);
              }}
            >
              Clear coordinates
            </button>
          </div>

          {sourceLabel === 'gps' && !clinicConfirmed && (
            <label className="clinic-confirm-checkbox" htmlFor={`${idPrefix}-confirm-clinic`}>
              <input
                id={`${idPrefix}-confirm-clinic`}
                type="checkbox"
                checked={clinicConfirmed}
                onChange={(e) => onChangeConfirmed(e.target.checked)}
              />
              <span>
                I confirm this detected GPS position represents my clinic / practice location.
              </span>
            </label>
          )}

          {sourceLabel === 'gps' && clinicConfirmed && (
            <label className="clinic-confirm-checkbox" htmlFor={`${idPrefix}-confirm-clinic`}>
              <input
                id={`${idPrefix}-confirm-clinic`}
                type="checkbox"
                checked={clinicConfirmed}
                onChange={(e) => onChangeConfirmed(e.target.checked)}
              />
              <span>Clinic / practice location confirmed.</span>
            </label>
          )}

          <p className="osm-attribution-note">{OSM_ATTRIBUTION}</p>
        </div>
      )}
    </div>
  );
}
