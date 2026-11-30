import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';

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

  function updateField(name: keyof SearchFields, value: string) {
    setFields((prev) => ({ ...prev, [name]: value }));
    if (name === 'pinCode') {
      setPinError('');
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
            <span className="status-pill">Verified Directory</span>
          </div>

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
