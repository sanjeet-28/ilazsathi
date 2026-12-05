import { useEffect, useRef, useState } from 'react';
import {
  OSM_COPYRIGHT_URL,
  OSM_SHORT_ATTRIBUTION,
  suggestLocationsRequest,
  type NormalizedLocation,
} from '../services/locationService';

export interface LocationAutocompleteInputProps {
  id: string;
  label?: string;
  placeholder?: string;
  value: string;
  onChange: (value: string) => void;
  onSelectLocation: (location: NormalizedLocation) => void;
  disabled?: boolean;
  required?: boolean;
  showAttribution?: boolean;
  className?: string;
}

export function LocationAutocompleteInput({
  id,
  label,
  placeholder = 'Search locality, city, or PIN (min 3 chars)',
  value,
  onChange,
  onSelectLocation,
  disabled = false,
  required = false,
  showAttribution = true,
  className = '',
}: LocationAutocompleteInputProps) {
  const [suggestions, setSuggestions] = useState<NormalizedLocation[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const skipNextLookupRef = useRef(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    function handleOutsideClick(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  useEffect(() => {
    if (skipNextLookupRef.current) {
      skipNextLookupRef.current = false;
      return;
    }

    const trimmed = value.trim();
    if (trimmed.length < 3) {
      setSuggestions([]);
      setLoading(false);
      setError('');
      setIsOpen(false);
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setLoading(true);
      setError('');
      try {
        const result = await suggestLocationsRequest(trimmed, controller.signal);
        if (!controller.signal.aborted) {
          setSuggestions(result.suggestions);
          setIsOpen(true);
        }
      } catch (err) {
        if (controller.signal.aborted) return;
        setSuggestions([]);
        setError(
          err instanceof Error
            ? 'Location suggestions unavailable — enter city or PIN manually.'
            : 'Unable to fetch suggestions.',
        );
        setIsOpen(true);
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }, 350);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [value]);

  function handleSelect(loc: NormalizedLocation) {
    skipNextLookupRef.current = true;
    setIsOpen(false);
    setError('');
    onSelectLocation(loc);
  }

  return (
    <div className={`location-autocomplete ${className}`.trim()} ref={containerRef}>
      {label && <label htmlFor={id}>{label}</label>}
      <div className="location-autocomplete-input-wrap">
        <input
          id={id}
          type="text"
          role="combobox"
          aria-expanded={isOpen}
          aria-autocomplete="list"
          aria-controls={`${id}-listbox`}
          placeholder={placeholder}
          value={value}
          disabled={disabled}
          required={required}
          onChange={(e) => onChange(e.target.value)}
          onFocus={() => {
            if (suggestions.length > 0 || error) {
              setIsOpen(true);
            }
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              setIsOpen(false);
            }
          }}
        />
        {loading && (
          <span className="location-autocomplete-spinner" aria-live="polite">
            Searching...
          </span>
        )}
      </div>

      {isOpen && (
        <div className="location-dropdown" role="listbox" id={`${id}-listbox`}>
          {error ? (
            <div className="location-dropdown-status location-dropdown-status--error">{error}</div>
          ) : suggestions.length === 0 ? (
            <div className="location-dropdown-status">
              No matching Indian locations found. You can enter city, area, or PIN manually.
            </div>
          ) : (
            suggestions.map((loc, idx) => (
              <button
                key={`${loc.address}-${loc.coordinates.latitude}-${idx}`}
                type="button"
                role="option"
                aria-selected={false}
                className="location-dropdown-item"
                onClick={() => handleSelect(loc)}
              >
                <span className="location-dropdown-primary">{loc.address}</span>
                <span className="location-dropdown-meta">
                  {[loc.area, loc.city, loc.state, loc.pinCode].filter(Boolean).join(' · ')}
                </span>
              </button>
            ))
          )}
          {showAttribution && (
            <div className="location-dropdown-attribution">
              <a
                href={OSM_COPYRIGHT_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="osm-attribution-link"
              >
                {OSM_SHORT_ATTRIBUTION}
              </a>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
