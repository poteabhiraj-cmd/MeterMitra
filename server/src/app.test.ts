import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from './app.js';
import { normalizeMhPlate } from './services/gemini.js';
import {
  clearStandsCache,
  findNearbyStands,
  shouldKeepStandCandidate,
} from './services/stands.js';

describe('MeterMitra Express API', () => {
  const app = createApp();
  let server: ReturnType<typeof app.listen>;
  let baseUrl = '';

  beforeAll(async () => {
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address() as AddressInfo;
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('GET /api/health returns ok and gemini-3.8-flash', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, model: 'gemini-3.8-flash' });
  });

  it('GET /api/geocode/reverse checks Pune bounds and returns label', async () => {
    const inside = await fetch(
      `${baseUrl}/api/geocode/reverse?lat=18.5226&lng=73.8414`,
    );
    expect(inside.status).toBe(200);
    const inJson = (await inside.json()) as { label: string; insidePune: boolean };
    expect(inJson.insidePune).toBe(true);
    expect(inJson.label).toContain('FC Road');

    const outside = await fetch(
      `${baseUrl}/api/geocode/reverse?lat=19.076&lng=72.8777`,
    );
    expect(outside.status).toBe(200);
    const outJson = (await outside.json()) as { insidePune: boolean };
    expect(outJson.insidePune).toBe(false);
  });

  it('POST /api/route returns km, minutes, polyline, summary for FC Road -> Swargate', async () => {
    const res = await fetch(`${baseUrl}/api/route`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        origin: { lat: 18.5226, lng: 73.8414 },
        destination: { lat: 18.5018, lng: 73.8636 },
        mode: 'DRIVE',
      }),
    });
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      km: number;
      minutes: number;
      polyline: string;
      summary: string;
    };
    expect(json.km).toBe(4.8);
    expect(json.minutes).toBe(14);
    expect(json.polyline.length).toBeGreaterThan(5);
    expect(json.summary).toBe('Shivaji Road');
  });

  it('GET /api/stands/nearby from Shivajinagar returns >= 1 stand with walk time and Task 12 shape', async () => {
    const res = await fetch(
      `${baseUrl}/api/stands/nearby?lat=18.5226&lng=73.8414&destLat=18.5018&destLng=73.8636&radius=1500`,
    );
    expect(res.status).toBe(200);
    const stands = (await res.json()) as Array<{
      id: string;
      name: string;
      source: string;
      walkMeters: number;
      walkMinutes: number;
      googleMapsUri: string;
      perSeatFare: number | null;
      isSample: boolean;
      servesDestination: boolean | null;
    }>;
    expect(stands.length).toBeGreaterThanOrEqual(1);
    expect(stands[0].name).toBe('FC Road Shared Stand');
    expect(stands[0].source).toBe('metro_share');
    expect(stands[0].walkMeters).toBe(120);
    expect(stands[0].walkMinutes).toBe(2);
    expect(stands[0].perSeatFare).toBe(25);
    expect(stands[0].isSample).toBe(true);
    expect(stands[0].servesDestination).toBe(true);
    expect(stands[0].googleMapsUri).toContain('google.com/maps');
  });

  it('merges Google Places New results, filters closed/unrelated, and deduplicates within 60 m preferring metro_share', async () => {
    clearStandsCache();
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      const urlStr = String(url);
      if (urlStr.includes('places:searchText')) {
        return new Response(
          JSON.stringify({
            places: [
              {
                id: 'g-dup-fc',
                displayName: { text: 'FC Road Auto Stand Duplicate' },
                location: { latitude: 18.5227, longitude: 73.8415 }, // < 60m from FC Road Shared Stand
                formattedAddress: 'FC Road, Pune',
                googleMapsUri: 'https://maps.google.com/?cid=111',
                businessStatus: 'OPERATIONAL',
              },
              {
                id: 'g-fergusson',
                displayName: { text: 'Fergusson College Gate Rickshaw Stand' },
                location: { latitude: 18.521, longitude: 73.8405 },
                formattedAddress: 'Fergusson College Rd, Pune',
                googleMapsUri: 'https://maps.google.com/?cid=222',
                businessStatus: 'OPERATIONAL',
              },
              {
                id: 'g-closed',
                displayName: { text: 'Old Closed Auto Stand' },
                location: { latitude: 18.523, longitude: 73.842 },
                formattedAddress: 'Pune',
                businessStatus: 'CLOSED_PERMANENTLY',
              },
              {
                id: 'g-cafe',
                displayName: { text: 'Goodluck Cafe' },
                location: { latitude: 18.518, longitude: 73.841 },
                formattedAddress: 'Deccan, Pune',
                businessStatus: 'OPERATIONAL',
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (urlStr.includes('places:searchNearby')) {
        return new Response(
          JSON.stringify({
            places: [
              {
                id: 'g-deccan-taxi',
                displayName: { text: 'Deccan Point' },
                location: { latitude: 18.517, longitude: 73.8425 },
                formattedAddress: 'Deccan Gymkhana, Pune',
                googleMapsUri: 'https://maps.google.com/?cid=333',
                businessStatus: 'OPERATIONAL',
                types: ['taxi_stand'],
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response('{}', { status: 404 });
    });

    try {
      const results = await findNearbyStands(
        {
          user: { lat: 18.5226, lng: 73.8414 },
          dest: { lat: 18.5018, lng: 73.8636 },
          radius: 1500,
        },
        'fake-maps-key',
      );

      expect(results.some((s) => s.id === 'fc-road-shared-stand')).toBe(true);
      expect(results.some((s) => s.id === 'g-dup-fc')).toBe(false);
      expect(results.some((s) => s.id === 'g-closed')).toBe(false);
      expect(results.some((s) => s.id === 'g-cafe')).toBe(false);

      const gmapsStand = results.find((s) => s.id === 'g-fergusson');
      expect(gmapsStand).toBeDefined();
      expect(gmapsStand?.source).toBe('google_maps');
      expect(gmapsStand?.perSeatFare).toBeNull();
      expect(gmapsStand?.servesDestination).toBeNull();
      expect(gmapsStand?.googleMapsUri).toBe('https://maps.google.com/?cid=222');
      expect(
        shouldKeepStandCandidate({
          name: 'Deccan Taxi Point',
          isTaxiStandType: true,
        }),
      ).toBe(true);
      expect(
        shouldKeepStandCandidate({
          name: 'AutoNest Car Detailing, Ceramic Coating and PPF, Wakad Pune',
        }),
      ).toBe(false);
    } finally {
      fetchSpy.mockRestore();
      clearStandsCache();
    }
  });

  it('POST /api/complaint/draft blocks quote within 15% and builds draft when above', async () => {
    const blocked = await fetch(`${baseUrl}/api/complaint/draft`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        extracted: {
          vehicle_number: 'MH 12 QX 4567',
          amount_demanded: 105,
          transcript_summary: 'Asked 105',
          issue_type: 'overcharged',
        },
        from: 'FC Road',
        to: 'Swargate',
        km: 4.8,
        rtoFare: 96,
        rangeHigh: 110,
        gpsLabel: 'FC Road, Shivajinagar',
        timestamp: '05/12/2026, 02:38 PM',
        language: 'en',
        tripTime: '14:38',
      }),
    });
    expect(blocked.status).toBe(400);
    expect(await blocked.json()).toEqual({
      error: 'Amount is within the 15% fair range — no complaint needed',
    });

    const allowed = await fetch(`${baseUrl}/api/complaint/draft`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        extracted: {
          vehicle_number: 'MH 12 QX 4567',
          amount_demanded: 150,
          transcript_summary: 'Asked 150 to Swargate',
          issue_type: 'overcharged',
        },
        from: 'FC Road',
        to: 'Swargate',
        km: 4.8,
        rtoFare: 96,
        rangeHigh: 110,
        gpsLabel: 'FC Road, Shivajinagar',
        timestamp: '05/12/2026, 02:38 PM',
        language: 'en',
        tripTime: '14:38',
      }),
    });
    expect(allowed.status).toBe(200);
    const draftJson = (await allowed.json()) as { draft: string };
    expect(draftJson.draft).toContain('RTO Auto Complaint');
    expect(draftJson.draft).toContain('1. Vehicle No: MH 12 QX 4567');
  });

  it('POST /api/fare/explain returns 2-3 sentence explanation', async () => {
    const res = await fetch(`${baseUrl}/api/fare/explain`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        breakdown: {
          minFare: 30,
          distanceCharge: 66,
          nightCharge: 0,
          luggage: 0,
          total: 96,
          rangeLow: 96,
          rangeHigh: 110,
          isNight: false,
        },
        language: 'en',
      }),
    });
    expect(res.status).toBe(200);
    const json = (await res.json()) as { explanation: string };
    expect(json.explanation).toContain('₹96');
  });

  it('GET /api/places/autocomplete and details resolve Pune places like Loni Kalbhor', async () => {
    const acRes = await fetch(`${baseUrl}/api/places/autocomplete?q=loni`);
    expect(acRes.status).toBe(200);
    const acJson = (await acRes.json()) as {
      suggestions: Array<{ label: string; shortName: string }>;
    };
    expect(acJson.suggestions.some((s) => s.label.includes('Loni Kalbhor'))).toBe(
      true,
    );

    const detRes = await fetch(`${baseUrl}/api/places/details?q=Loni%20Kalbhor`);
    expect(detRes.status).toBe(200);
    const detJson = (await detRes.json()) as {
      label: string;
      lat: number;
      lng: number;
    };
    expect(detJson.label).toContain('Loni Kalbhor');
    expect(detJson.lat).toBeGreaterThan(18.3);
  });

  it('normalizes MH registration plates strictly', () => {
    expect(normalizeMhPlate('mh12qx4567')).toBe('MH 12 QX 4567');
    expect(normalizeMhPlate('MH 14 AB 1234')).toBe('MH 14 AB 1234');
    expect(normalizeMhPlate('KA 01 AB 1234')).toBeNull();
  });
});
