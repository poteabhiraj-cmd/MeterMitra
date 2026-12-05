import { describe, expect, it } from 'vitest';
import {
  calcFare,
  canComplain,
  evidenceTier,
  timeStringToDate,
  verdict,
} from './fareEngine.js';

describe('Shared Pune Fare Engine (1 Sep 2026)', () => {
  it('4.8 km, 14:38, 0 bags -> total 96, rangeHigh 110', () => {
    const f = calcFare(4.8, timeStringToDate('14:38'), 0);
    expect(f.minFare).toBe(30);
    expect(f.distanceCharge).toBe(66);
    expect(f.nightCharge).toBe(0);
    expect(f.luggage).toBe(0);
    expect(f.total).toBe(96);
    expect(f.rangeLow).toBe(96);
    expect(f.rangeHigh).toBe(110);
    expect(f.isNight).toBe(false);
  });

  it('4.2 km -> total 84, rangeHigh 97', () => {
    const f = calcFare(4.2, timeStringToDate('14:38'), 0);
    expect(f.total).toBe(84);
    expect(f.rangeHigh).toBe(97);
  });

  it('3 km, 01:00, 1 bag -> total 78', () => {
    const f = calcFare(3, timeStringToDate('01:00'), 1);
    expect(f.isNight).toBe(true);
    expect(f.minFare).toBe(30);
    expect(f.distanceCharge).toBe(30);
    expect(f.nightCharge).toBe(15);
    expect(f.luggage).toBe(3);
    expect(f.total).toBe(78);
  });

  it('quote 105 on 96 -> matches; quote 150 on 96 -> above, overBy 40', () => {
    const f = calcFare(4.8, timeStringToDate('14:38'), 0);
    expect(verdict(f, 105, [])).toEqual({ status: 'matches' });
    expect(verdict(f, 150, [])).toEqual({
      status: 'above',
      overBy: 40,
      overPct: 56,
    });
    expect(verdict(f, null, [])).toEqual({ status: 'needs_clarification' });
    expect(verdict(f, 150, ['plate'])).toEqual({
      status: 'needs_clarification',
    });
  });

  it('computes evidenceTier and canComplain gating', () => {
    const f = calcFare(4.8, timeStringToDate('14:38'), 0);
    const above = verdict(f, 150, []);
    const matches = verdict(f, 105, []);

    const strong = evidenceTier({
      vehicle_number: 'MH 12 QX 4567',
      amount_demanded: 150,
      rtoFare: 96,
      needs_retake: false,
    });
    expect(strong).toBe('strong');
    expect(canComplain(above, strong)).toBe(true);
    expect(canComplain(matches, strong)).toBe(false);

    const medium = evidenceTier({
      vehicle_number: 'MH 12 QX 4567',
      amount_demanded: 150,
      rtoFare: null,
      needs_retake: false,
    });
    expect(medium).toBe('medium');
    expect(canComplain(above, medium)).toBe(true);

    const weakRetake = evidenceTier({
      vehicle_number: 'MH 12 QX 4567',
      amount_demanded: 150,
      rtoFare: 96,
      needs_retake: true,
    });
    expect(weakRetake).toBe('weak');
    expect(canComplain(above, weakRetake)).toBe(false);

    const weakMissing = evidenceTier({
      vehicle_number: null,
      amount_demanded: 150,
      rtoFare: 96,
      needs_retake: false,
    });
    expect(weakMissing).toBe('weak');
    expect(canComplain(above, weakMissing)).toBe(false);
  });
});
