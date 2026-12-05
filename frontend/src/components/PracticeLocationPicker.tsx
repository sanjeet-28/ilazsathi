import { LocationAutocompleteInput } from './LocationAutocompleteInput';
import {
  OSM_COPYRIGHT_URL,
  OSM_SHORT_ATTRIBUTION,
} from '../services/locationService';
import {
  applyPracticeLocationSuggestion,
  type PracticeAddressFields,
} from '../utils/practiceLocationHelpers';

export interface PracticeLocationPickerProps {
  idPrefix: string;
  value: string;
  required?: boolean;
  onChangeValue: (value: string) => void;
  onFillAddress: (fields: PracticeAddressFields) => void;
  onChangeCoordinates: (lat: number | null, lon: number | null) => void;
  error?: string;
}

export function PracticeLocationPicker({
  idPrefix,
  value,
  required = false,
  onChangeValue,
  onFillAddress,
  onChangeCoordinates,
  error,
}: PracticeLocationPickerProps) {
  return (
    <div className="practice-location-box">
      <div className="practice-location-header">
        <div>
          <label className="field-label" htmlFor={`${idPrefix}-practice-autocomplete`}>
            Clinic / Practice Location
          </label>
          <p className="field-hint">
            Search your clinic address, locality, city, or PIN code and select a suggestion to
            auto-fill City, Area / Locality, and PIN Code. You can edit those fields or enter your
            address manually if suggestions are unavailable.
          </p>
        </div>
      </div>

      <LocationAutocompleteInput
        id={`${idPrefix}-practice-autocomplete`}
        placeholder="Search clinic address, locality, city, or PIN code"
        value={value}
        required={required}
        onChange={(nextValue) => {
          onChangeValue(nextValue);
          // Clear stale coordinates if the doctor manually edits the practice address text.
          onChangeCoordinates(null, null);
        }}
        onSelectLocation={(loc) => {
          const selected = applyPracticeLocationSuggestion(loc);
          onChangeValue(selected.addressText);
          onFillAddress(selected.fields);
          onChangeCoordinates(selected.latitude, selected.longitude);
        }}
      />

      {error && (
        <span className="field-error" role="alert">
          {error}
        </span>
      )}

      <div className="osm-attribution-note">
        <a
          href={OSM_COPYRIGHT_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="osm-attribution-link"
        >
          {OSM_SHORT_ATTRIBUTION}
        </a>
      </div>
    </div>
  );
}
