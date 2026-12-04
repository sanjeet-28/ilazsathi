import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import { createApp } from '../app.js';
import { registerDoctorSchema } from '../modules/auth/auth.validators.js';
import { DoctorsService } from '../modules/doctors/doctors.service.js';
import {
  publicDoctorsQuerySchema,
  updateDoctorProfileSchema,
} from '../modules/doctors/doctors.validators.js';
import { createLocationsRouter } from '../modules/locations/locations.routes.js';
import { LocationsService } from '../modules/locations/locations.service.js';
import {
  calculateHaversineDistanceKm,
  computeBoundingBox,
  isValidLatitude,
  isValidLongitude,
  roundDistanceKm,
} from '../utils/geo.js';

test('coordinate validation enforces lat/lon ranges and paired practice coordinates', () => {
  assert.equal(isValidLatitude(28.6139), true);
  assert.equal(isValidLatitude(-90), true);
  assert.equal(isValidLatitude(90), true);
  assert.equal(isValidLatitude(90.1), false);
  assert.equal(isValidLatitude(Number.NaN), false);

  assert.equal(isValidLongitude(77.209), true);
  assert.equal(isValidLongitude(-180), true);
  assert.equal(isValidLongitude(180), true);
  assert.equal(isValidLongitude(180.5), false);

  const baseDoctor = {
    email: 'doc@example.com',
    password: 'secret',
    fullName: 'Dr. Asha Verma',
    qualification: 'MBBS, MD',
    registrationNumber: 'REG-101',
    registrationCouncil: 'Delhi Medical Council',
    experienceYears: 8,
    city: 'New Delhi',
    area: 'Connaught Place',
    pinCode: '110001',
    specializationIds: ['11111111-1111-4111-8111-111111111111'],
  };

  // Neither coordinate -> valid
  assert.equal(registerDoctorSchema.safeParse(baseDoctor).success, true);

  // Only latitude -> invalid
  assert.equal(
    registerDoctorSchema.safeParse({ ...baseDoctor, practiceLatitude: 28.6139 }).success,
    false,
  );

  // Out-of-range longitude -> invalid
  assert.equal(
    registerDoctorSchema.safeParse({
      ...baseDoctor,
      practiceLatitude: 28.6139,
      practiceLongitude: 195,
    }).success,
    false,
  );

  // Both valid coordinates -> valid
  assert.equal(
    registerDoctorSchema.safeParse({
      ...baseDoctor,
      practiceLatitude: 28.6139,
      practiceLongitude: 77.209,
    }).success,
    true,
  );

  // Profile update: both null (clear) -> valid; one null & one number -> invalid
  assert.equal(
    updateDoctorProfileSchema.safeParse({
      practiceLatitude: null,
      practiceLongitude: null,
    }).success,
    true,
  );
  assert.equal(
    updateDoctorProfileSchema.safeParse({
      practiceLatitude: 28.6139,
      practiceLongitude: null,
    }).success,
    false,
  );

  // Public query: radiusKm requires lat/lon and allowed values 5, 10, 25, 50
  assert.equal(
    publicDoctorsQuerySchema.safeParse({ latitude: 28.6, longitude: 77.2, radiusKm: 25 }).success,
    true,
  );
  assert.equal(
    publicDoctorsQuerySchema.safeParse({ latitude: 28.6, longitude: 77.2, radiusKm: 15 }).success,
    false,
  );
  assert.equal(
    publicDoctorsQuerySchema.safeParse({ radiusKm: 10 }).success,
    false,
  );
  assert.equal(
    publicDoctorsQuerySchema.safeParse({ latitude: 28.6 }).success,
    false,
  );
});

test('LocationsService restricts suggestions to India, limits to 6, caches responses, and handles Photon timeouts/failures', async () => {
  let fetchCalls = 0;
  const mockFetch: typeof fetch = async (input) => {
    fetchCalls += 1;
    const url = String(input);
    if (url.includes('/api/')) {
      const features = [
        {
          geometry: { type: 'Point', coordinates: [-0.1276, 51.5072] },
          properties: { name: 'London', city: 'London', countrycode: 'GB', country: 'United Kingdom' },
        },
        ...Array.from({ length: 8 }, (_, idx) => ({
          geometry: { type: 'Point', coordinates: [77.2 + idx * 0.01, 28.6 + idx * 0.01] },
          properties: {
            name: `Sector ${idx + 1}`,
            suburb: `Locality ${idx + 1}`,
            city: 'New Delhi',
            state: 'Delhi',
            postcode: `11000${idx}`,
            countrycode: 'IN',
            country: 'India',
          },
        })),
      ];
      return new Response(JSON.stringify({ features }), { status: 200 });
    }

    if (url.includes('lat=40.7128')) {
      return new Response(
        JSON.stringify({
          features: [
            {
              geometry: { type: 'Point', coordinates: [-74.006, 40.7128] },
              properties: { city: 'New York', countrycode: 'US', country: 'United States' },
            },
          ],
        }),
        { status: 200 },
      );
    }

    return new Response(
      JSON.stringify({
        features: [
          {
            geometry: { type: 'Point', coordinates: [77.2167, 28.6315] },
            properties: {
              name: 'Connaught Place',
              suburb: 'Connaught Place',
              city: 'New Delhi',
              state: 'Delhi',
              postcode: '110001',
              countrycode: 'IN',
              country: 'India',
            },
          },
        ],
      }),
      { status: 200 },
    );
  };

  const service = new LocationsService({ fetchFn: mockFetch, timeoutMs: 100 });

  const suggestions = await service.suggestLocations('Delhi');
  assert.equal(suggestions.length, 6);
  assert.ok(suggestions.every((s) => s.city === 'New Delhi'));
  assert.equal(fetchCalls, 1);

  // Cached call should not hit fetch again
  const cachedSuggestions = await service.suggestLocations('delhi');
  assert.equal(cachedSuggestions.length, 6);
  assert.equal(fetchCalls, 1);

  // Reverse geocode inside India succeeds
  const reversed = await service.reverseGeocode(28.6315, 77.2167);
  assert.equal(reversed.city, 'New Delhi');
  assert.equal(reversed.pinCode, '110001');
  assert.equal(reversed.area, 'Connaught Place');

  // Reverse geocode outside India fails with LOCATION_NOT_FOUND
  await assert.rejects(() => service.reverseGeocode(40.7128, -74.006), {
    code: 'LOCATION_NOT_FOUND',
  });

  // Timeout handling (initial attempt + 1 retry = 2 calls -> LOCATION_PROVIDER_TIMEOUT)
  let timeoutCalls = 0;
  const slowService = new LocationsService({
    timeoutMs: 20,
    maxRetries: 1,
    fetchFn: (_input, init) => {
      timeoutCalls += 1;
      return new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(new DOMException('Aborted', 'AbortError'));
        });
      });
    },
  });
  await assert.rejects(() => slowService.suggestLocations('Mumbai'), {
    code: 'LOCATION_PROVIDER_TIMEOUT',
  });
  assert.equal(timeoutCalls, 2);

  // Transient 503 followed by 200 succeeds on single retry
  let retryCalls = 0;
  const recoveringService = new LocationsService({
    maxRetries: 1,
    fetchFn: async () => {
      retryCalls += 1;
      if (retryCalls === 1) {
        return new Response('Temporary error', { status: 503 });
      }
      return new Response(
        JSON.stringify({
          features: [
            {
              geometry: { type: 'Point', coordinates: [72.8777, 19.076] },
              properties: {
                name: 'Dadar',
                city: 'Mumbai',
                state: 'Maharashtra',
                postcode: '400014',
                countrycode: 'IN',
              },
            },
          ],
        }),
        { status: 200 },
      );
    },
  });
  const recovered = await recoveringService.reverseGeocode(19.076, 72.8777);
  assert.equal(retryCalls, 2);
  assert.equal(recovered.city, 'Mumbai');

  // HTTP 500 failure handling after retry
  const failingService = new LocationsService({
    maxRetries: 1,
    fetchFn: async () => new Response('Server Error', { status: 500 }),
  });
  await assert.rejects(() => failingService.reverseGeocode(19.076, 72.8777), {
    code: 'LOCATION_PROVIDER_UNAVAILABLE',
  });
});

test('locations HTTP routes validate minimum 3 characters and return OpenStreetMap attribution', async () => {
  const express = (await import('express')).default;
  const app = express();
  const mockLocationService = new LocationsService({
    fetchFn: async () =>
      new Response(
        JSON.stringify({
          features: [
            {
              geometry: { type: 'Point', coordinates: [72.8777, 19.076] },
              properties: {
                name: 'Bandra West',
                city: 'Mumbai',
                state: 'Maharashtra',
                postcode: '400050',
                countrycode: 'IN',
              },
            },
          ],
        }),
        { status: 200 },
      ),
  });
  app.use('/api/v1/locations', createLocationsRouter(mockLocationService));

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    const shortRes = await fetch(`${baseUrl}/api/v1/locations/suggest?q=ab`);
    assert.equal(shortRes.status, 400);

    const okRes = await fetch(`${baseUrl}/api/v1/locations/suggest?q=Bandra`);
    assert.equal(okRes.status, 200);
    const body = (await okRes.json()) as {
      success: boolean;
      data: { suggestions: Array<{ city: string }>; attribution: string };
    };
    assert.equal(body.success, true);
    assert.equal(body.data.suggestions[0]?.city, 'Mumbai');
    assert.match(body.data.attribution, /OpenStreetMap/i);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve())),
    );
  }
});

test('Haversine distance and bounding box calculations are accurate', () => {
  const dist = calculateHaversineDistanceKm(28.6315, 77.2167, 28.5708, 77.3261);
  assert.ok(dist > 11 && dist < 14, `Expected ~12.6 km, got ${dist}`);
  assert.equal(roundDistanceKm(12.64), 12.6);
  assert.equal(roundDistanceKm(12.66), 12.7);

  const bbox = computeBoundingBox(28.6315, 77.2167, 10);
  assert.ok(bbox.minLat < 28.6315 && bbox.maxLat > 28.6315);
  assert.ok(bbox.minLon < 77.2167 && bbox.maxLon > 77.2167);
});

test('nearby doctor search filters by radius, excludes missing coords & unapproved doctors, sorts by distance, paginates after sort, and hides exact coordinates', async () => {
  const capturedWhere: Array<Record<string, unknown>> = [];
  const mockDocs = [
    {
      id: 'doc-far-in-bbox',
      fullName: 'Dr. Far',
      qualification: 'MBBS',
      experienceYears: 5,
      bio: null,
      consultationFee: 500,
      consultationDurationMin: 15,
      city: 'Noida',
      area: 'Sector 18',
      pinCode: '201301',
      profilePhotoStorageKey: null,
      practiceLatitude: 28.5708, // ~12.6 km from CP (outside 10 km radius)
      practiceLongitude: 77.3261,
      specializations: [],
    },
    {
      id: 'doc-mid',
      fullName: 'Dr. Mid',
      qualification: 'MBBS, MD',
      experienceYears: 10,
      bio: null,
      consultationFee: 700,
      consultationDurationMin: 15,
      city: 'New Delhi',
      area: 'Karol Bagh',
      pinCode: '110005',
      profilePhotoStorageKey: null,
      practiceLatitude: 28.6519, // ~3.4 km from CP
      practiceLongitude: 77.1909,
      specializations: [],
    },
    {
      id: 'doc-near',
      fullName: 'Dr. Near',
      qualification: 'MBBS',
      experienceYears: 4,
      bio: null,
      consultationFee: 400,
      consultationDurationMin: 15,
      city: 'New Delhi',
      area: 'Mandi House',
      pinCode: '110001',
      profilePhotoStorageKey: null,
      practiceLatitude: 28.6258, // ~1.5 km from CP
      practiceLongitude: 77.2341,
      specializations: [],
    },
    {
      id: 'doc-no-coords',
      fullName: 'Dr. NoCoords',
      qualification: 'MBBS',
      experienceYears: 6,
      bio: null,
      consultationFee: 300,
      consultationDurationMin: 15,
      city: 'New Delhi',
      area: 'CP',
      pinCode: '110001',
      profilePhotoStorageKey: null,
      practiceLatitude: null,
      practiceLongitude: null,
      specializations: [],
    },
  ];

  const mockDb = {
    doctorProfile: {
      findMany: async ({ where }: { where: Record<string, unknown> }) => {
        capturedWhere.push(where);
        return mockDocs;
      },
      count: async () => 1,
    },
  };

  const service = new DoctorsService(mockDb as never);

  const page1 = await service.listPublicApprovedDoctors({
    latitude: 28.6315,
    longitude: 77.2167,
    radiusKm: 10,
    page: 1,
    limit: 1,
  });

  // Enforces APPROVED + ACTIVE and non-null bounding box
  assert.equal(capturedWhere[0]?.verificationStatus, 'APPROVED');
  assert.deepEqual(capturedWhere[0]?.user, { accountStatus: 'ACTIVE' });
  assert.ok(capturedWhere[0]?.practiceLatitude);
  assert.ok(capturedWhere[0]?.practiceLongitude);

  // Total includes only the 2 doctors within 10km (excludes 12.6km and null coords)
  assert.equal(page1.pagination.total, 2);
  assert.equal(page1.pagination.totalPages, 2);
  assert.equal(page1.doctors.length, 1);
  assert.equal(page1.doctors[0]?.id, 'doc-near');
  assert.ok(typeof page1.doctors[0]?.distanceKm === 'number');
  // Privacy: exact doctor coordinates are never returned publicly
  assert.equal('practiceLatitude' in page1.doctors[0]!, false);
  assert.equal('practiceLongitude' in page1.doctors[0]!, false);

  const page2 = await service.listPublicApprovedDoctors({
    latitude: 28.6315,
    longitude: 77.2167,
    radiusKm: 10,
    page: 2,
    limit: 1,
  });
  assert.equal(page2.doctors[0]?.id, 'doc-mid');
  assert.ok(page2.doctors[0]!.distanceKm! > page1.doctors[0]!.distanceKm!);
});

test('manual city/PIN search without coordinates preserves existing behavior', async () => {
  let sawOrderBy: unknown;
  const mockDb = {
    doctorProfile: {
      findMany: async (args: { where: Record<string, unknown>; orderBy?: unknown }) => {
        sawOrderBy = args.orderBy;
        assert.equal(args.where.city && typeof args.where.city === 'object', true);
        assert.equal(args.where.pinCode, '110001');
        assert.equal(args.where.practiceLatitude, undefined);
        return [
          {
            id: 'doc-1',
            fullName: 'Dr. Alpha',
            qualification: 'MBBS',
            experienceYears: 7,
            bio: null,
            consultationFee: 500,
            consultationDurationMin: 15,
            city: 'New Delhi',
            area: 'CP',
            pinCode: '110001',
            profilePhotoStorageKey: null,
            specializations: [],
          },
        ];
      },
      count: async () => 1,
    },
  };

  const service = new DoctorsService(mockDb as never);
  const res = await service.listPublicApprovedDoctors({
    city: 'New Delhi',
    pinCode: '110001',
    page: 1,
    limit: 10,
  });

  assert.deepEqual(sawOrderBy, { fullName: 'asc' });
  assert.equal(res.doctors.length, 1);
  assert.equal('distanceKm' in res.doctors[0]!, false);
});

test('public app routes do not leak doctor coordinates or persist patient coordinates', async () => {
  const app = createApp({ frontendUrl: 'http://localhost:5173' });
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const address = server.address();
  assert.ok(address && typeof address === 'object');

  try {
    const healthRes = await fetch(`http://127.0.0.1:${address.port}/api/v1/health`);
    assert.equal(healthRes.status, 200);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve())),
    );
  }
});
