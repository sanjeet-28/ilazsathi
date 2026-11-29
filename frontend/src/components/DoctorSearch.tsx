import { useState, type FormEvent } from 'react';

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
  const [fields, setFields] = useState<SearchFields>(INITIAL_FIELDS);
  const [pinError, setPinError] = useState<string>('');
  const [statusMessage, setStatusMessage] = useState<string>('');

  function updateField(name: keyof SearchFields, value: string) {
    setFields((prev) => ({ ...prev, [name]: value }));
    if (name === 'pinCode') {
      setPinError('');
    }
    if (statusMessage) {
      setStatusMessage('');
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedPin = fields.pinCode.trim();

    if (trimmedPin && !/^\d{6}$/.test(trimmedPin)) {
      setPinError('Please enter a valid 6-digit PIN code.');
      setStatusMessage('');
      return;
    }

    setPinError('');
    setStatusMessage(
      'Doctor search is coming soon. Once doctor onboarding and admin verification are connected, you will be able to search verified doctors by speciality, city, area, or PIN code.',
    );
  }

  return (
    <section id="doctor-search" className="search-section" aria-label="Doctor search">
      <div className="container">
        <div className="search-panel">
          <div className="search-panel-header">
            <h2>Search for Doctors</h2>
            <span className="status-pill">Search Preview</span>
          </div>

          <form className="search-form" onSubmit={handleSubmit} noValidate>
            <div className="search-grid">
              <div className="field-group">
                <label htmlFor="search-query">Doctor Name or Speciality</label>
                <input
                  id="search-query"
                  name="query"
                  type="text"
                  placeholder="e.g., General Physician, Cardiology"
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

            {statusMessage && (
              <div className="form-feedback form-feedback--info" role="status">
                {statusMessage}
              </div>
            )}
          </form>
        </div>
      </div>
    </section>
  );
}
