import { describe, expect, it } from 'vitest';
import {
  RTO_HELPLINES,
  buildComplaintMessage,
  normalizePlate,
  validateComplaint,
  whatsappLink,
  type RtoComplaintFormValues,
} from './rtoWhatsApp';

const validForm: RtoComplaintFormValues = {
  name: 'Aarav Kulkarni',
  mobile: '9822012345',
  vehicleNo: 'mh12ab1234',
  issue: 'Overcharging / fare above meter',
  fareDemanded: '120',
  details: 'Asked double fare near station gate.',
  hasPhoto: false,
  confirmed: true,
};

describe('rtoWhatsApp pure module', () => {
  it('stores Pune RTO helpline keyed by city', () => {
    expect(RTO_HELPLINES.pune.displayPhone).toBe('8275330101');
    expect(RTO_HELPLINES.pune.waPhone).toBe('918275330101');
  });

  it('normalizes vehicle plates to MH 12 AB 1234', () => {
    expect(normalizePlate('mh12ab1234')).toBe('MH 12 AB 1234');
    expect(normalizePlate('mh-14-qx-0042')).toBe('MH 14 QX 0042');
    expect(normalizePlate('mh12a1234')).toBe('MH 12 A 1234');
  });

  it('validates Indian mobile, plate regex, optional fare, and genuine confirmation', () => {
    expect(validateComplaint(validForm)).toEqual({ valid: true, errors: {} });

    const invalid = validateComplaint({
      ...validForm,
      name: ' ',
      mobile: '1234567890',
      vehicleNo: 'INVALID12',
      fareDemanded: '-5',
      confirmed: false,
    });
    expect(invalid.valid).toBe(false);
    expect(invalid.errors.name).toBeDefined();
    expect(invalid.errors.mobile).toBeDefined();
    expect(invalid.errors.vehicleNo).toBeDefined();
    expect(invalid.errors.fareDemanded).toBeDefined();
    expect(invalid.errors.confirmed).toBeDefined();
  });

  it('formats exact Pune RTO WhatsApp message and skips missing optional lines', () => {
    const fixedDate = new Date('2026-12-05T12:10:00+05:30');
    const msg = buildComplaintMessage({
      ...validForm,
      pickup: 'Swargate',
      drop: 'Shivajinagar',
      distanceKm: 4.2,
      expectedFare: 62,
      lat: 18.5018,
      lng: 73.8636,
      date: fixedDate,
    });

    expect(msg).toContain('*Auto-rickshaw complaint (via MeterMitra)*');
    expect(msg).toContain('*Name:* Aarav Kulkarni');
    expect(msg).toContain('*Mobile:* 9822012345');
    expect(msg).toContain('*Vehicle No:* MH 12 AB 1234');
    expect(msg).toContain('*Route:* Swargate → Shivajinagar (4.2 km)');
    expect(msg).toContain('*Issue:* Overcharging / fare above meter');
    expect(msg).toContain('*Fare as per RTO chart:* ₹62');
    expect(msg).toContain('*Fare demanded:* ₹120');
    expect(msg).toContain('*Location:* https://maps.google.com/?q=18.50180,73.86360');
    expect(msg).toContain('*Details:* Asked double fare near station gate.');
    expect(msg).toContain('I can share a photo if needed.');

    const noOptional = buildComplaintMessage({
      ...validForm,
      fareDemanded: '',
      details: '',
      hasPhoto: true,
      pickup: 'Swargate',
      drop: 'Shivajinagar',
      distanceKm: 4.2,
      expectedFare: 62,
      lat: null,
      lng: null,
      date: fixedDate,
    });
    expect(noOptional).not.toContain('*Fare demanded:*');
    expect(noOptional).not.toContain('*Details:*');
    expect(noOptional).not.toContain('*Location:*');
    expect(noOptional).toContain('Photo of the vehicle with number plate attached.');
  });

  it('builds wa.me link with encoded complaint text', () => {
    const link = whatsappLink('Hello Pune RTO');
    expect(link).toBe('https://wa.me/918275330101?text=Hello%20Pune%20RTO');
  });
});
