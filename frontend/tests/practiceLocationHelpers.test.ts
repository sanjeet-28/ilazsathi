import assert from 'node:assert/strict';
import test from 'node:test';
import {
  OSM_COPYRIGHT_URL,
  OSM_SHORT_ATTRIBUTION,
  type NormalizedLocation,
} from '../src/services/locationService.ts';
import {
  applyPracticeLocationSuggestion,
  shouldClearCoordinatesOnAddressEdit,
} from '../src/utils/practiceLocationHelpers.ts';

test('applyPracticeLocationSuggestion populates city, area, pinCode, and internal coordinates', () => {
  const suggestion: NormalizedLocation = {
    address: 'Saket, New Delhi, Delhi, 110017',
    area: 'Saket',
    city: 'New Delhi',
    state: 'Delhi',
    pinCode: '110017',
    coordinates: {
      latitude: 28.5245,
      longitude: 77.2066,
    },
  };

  const result = applyPracticeLocationSuggestion(suggestion);

  assert.equal(result.addressText, 'Saket, New Delhi, Delhi, 110017');
  assert.deepEqual(result.fields, {
    city: 'New Delhi',
    area: 'Saket',
    pinCode: '110017',
  });
  assert.equal(result.latitude, 28.5245);
  assert.equal(result.longitude, 77.2066);
});

test('shouldClearCoordinatesOnAddressEdit clears stale coordinates when manual edits change the selected address', () => {
  const autoFilled = {
    city: 'New Delhi',
    area: 'Saket',
    pinCode: '110017',
  };

  assert.equal(shouldClearCoordinatesOnAddressEdit(autoFilled, 'city', 'New Delhi'), false);
  assert.equal(shouldClearCoordinatesOnAddressEdit(autoFilled, 'city', 'Noida'), true);
  assert.equal(shouldClearCoordinatesOnAddressEdit(autoFilled, 'area', 'Hauz Khas'), true);
  assert.equal(shouldClearCoordinatesOnAddressEdit(autoFilled, 'pinCode', '110016'), true);
  assert.equal(shouldClearCoordinatesOnAddressEdit(null, 'city', 'New Delhi'), true);
});

test('shouldClearCoordinatesOnAddressEdit preserves coordinates when filling missing PIN code after autocomplete', () => {
  const autoFilledWithoutPin = {
    city: 'Bengaluru',
    area: 'Indiranagar',
    pinCode: '',
  };

  assert.equal(
    shouldClearCoordinatesOnAddressEdit(autoFilledWithoutPin, 'pinCode', '560038'),
    false,
  );
  assert.equal(
    shouldClearCoordinatesOnAddressEdit(autoFilledWithoutPin, 'area', 'Koramangala'),
    true,
  );
});

test('short OpenStreetMap attribution constants are concise and point to OSM copyright', () => {
  assert.equal(OSM_SHORT_ATTRIBUTION, '© OpenStreetMap');
  assert.equal(OSM_COPYRIGHT_URL, 'https://www.openstreetmap.org/copyright');
});
