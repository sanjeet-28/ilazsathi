import assert from 'node:assert/strict';
import test from 'node:test';
import {
  clearApproximateIpLocationCache,
  detectApproximateIpLocation,
} from '../src/services/locationService';

test('detectApproximateIpLocation validates country_code IN, city, lat/lon, caches in memory, and includes disclosure', async () => {
  clearApproximateIpLocationCache();
  let calls = 0;
  const mockFetch: typeof fetch = async () => {
    calls += 1;
    return new Response(
      JSON.stringify({
        success: true,
        country_code: 'IN',
        city: 'Bengaluru',
        region: 'Karnataka',
        postal: '560001',
        latitude: 12.971599,
        longitude: 77.594566,
      }),
      { status: 200 },
    );
  };

  const first = await detectApproximateIpLocation(mockFetch);
  assert.equal(calls, 1);
  assert.equal(first.source, 'ip');
  assert.equal(first.location.city, 'Bengaluru');
  assert.equal(first.location.pinCode, '560001');
  assert.equal(first.location.coordinates.latitude, 12.971599);
  assert.equal(first.location.coordinates.longitude, 77.594566);
  assert.match(first.disclosure, /approximate ip-based location/i);
  assert.match(first.disclosure, /inaccurate/i);

  // Second call uses in-memory cache without another network request
  const second = await detectApproximateIpLocation(mockFetch);
  assert.equal(calls, 1);
  assert.equal(second.location.city, 'Bengaluru');
});

test('detectApproximateIpLocation rejects non-IN countries, success=false, HTTP 429, and provider errors', async () => {
  clearApproximateIpLocationCache();

  await assert.rejects(
    () =>
      detectApproximateIpLocation(async () =>
        new Response(
          JSON.stringify({
            success: true,
            country_code: 'US',
            city: 'New York',
            latitude: 40.7128,
            longitude: -74.006,
          }),
          { status: 200 },
        ),
      ),
    /outside India/i,
  );

  await assert.rejects(
    () =>
      detectApproximateIpLocation(async () =>
        new Response(JSON.stringify({ success: false }), { status: 200 }),
      ),
    /Unable to determine approximate location/i,
  );

  await assert.rejects(
    () => detectApproximateIpLocation(async () => new Response('Rate limited', { status: 429 })),
    /rate limit/i,
  );

  await assert.rejects(
    () => detectApproximateIpLocation(async () => new Response('Unavailable', { status: 503 })),
    /temporarily unavailable/i,
  );
});
